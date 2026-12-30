import type { DemoUser } from '../types';
import { safeJsonParse } from '../utils/formatters';
import {
  selectLegacyDataForUser,
  shouldOverwriteWithLocal,
  type LegacyUserEntry,
} from '../utils/firebaseHelpers';
import {
  FirestoreConversationService,
  FirestoreProjectService,
  markMigrationComplete,
} from './firestoreService';
import { STORAGE_KEYS } from './storageKeys';

const MIGRATION_MARKER_PREFIX = 'flowbrief_migrated_v1_';

export interface MigrationResult {
  ran: boolean;
  migratedProjects: number;
  migratedBriefs: number;
  migratedChats: number;
  skippedNewerRemote: number;
  failed: boolean;
  errorMessage?: string;
}

function migrationMarkerKey(uid: string): string {
  return `${MIGRATION_MARKER_PREFIX}${uid}`;
}

/**
 * Safely migrates legacy Step 1 LocalStorage records into Cloud Firestore
 * strictly for the matching authenticated Firebase user:
 * - Never deletes or overwrites LocalStorage (keeps full recovery copy).
 * - Never overwrites newer Firestore documents.
 * - Prevents duplicate migration with a per-user completion flag.
 */
export async function migrateLocalDataToFirestore(
  user: DemoUser
): Promise<MigrationResult> {
  if (typeof window === 'undefined' || !user?.id) {
    return {
      ran: false,
      migratedProjects: 0,
      migratedBriefs: 0,
      migratedChats: 0,
      skippedNewerRemote: 0,
      failed: false,
    };
  }

  const markerKey = migrationMarkerKey(user.id);
  if (localStorage.getItem(markerKey) === 'done') {
    return {
      ran: false,
      migratedProjects: 0,
      migratedBriefs: 0,
      migratedChats: 0,
      skippedNewerRemote: 0,
      failed: false,
    };
  }

  const legacyUsers = safeJsonParse<LegacyUserEntry[]>(
    localStorage.getItem(STORAGE_KEYS.users),
    []
  );

  const bundle = selectLegacyDataForUser({
    firebaseUid: user.id,
    firebaseEmail: user.email,
    legacyUsers,
    readItem: (key) => localStorage.getItem(key),
    keys: {
      projects: STORAGE_KEYS.projects,
      briefs: STORAGE_KEYS.briefs,
      conversations: STORAGE_KEYS.conversations,
    },
  });

  if (
    bundle.projects.length === 0 &&
    bundle.briefs.length === 0 &&
    bundle.conversations.length === 0
  ) {
    localStorage.setItem(markerKey, 'done');
    return {
      ran: false,
      migratedProjects: 0,
      migratedBriefs: 0,
      migratedChats: 0,
      skippedNewerRemote: 0,
      failed: false,
    };
  }

  const projectService = new FirestoreProjectService();
  const chatService = new FirestoreConversationService();

  let migratedProjects = 0;
  let migratedBriefs = 0;
  let migratedChats = 0;
  let skippedNewerRemote = 0;

  try {
    const [remoteProjects, remoteBriefs, remoteChats] = await Promise.all([
      projectService.listProjects(user.id),
      projectService.listBriefs(user.id),
      chatService.listConversations(user.id),
    ]);

    const remoteProjectMap = new Map(remoteProjects.map((p) => [p.id, p]));
    const remoteBriefMap = new Map(remoteBriefs.map((b) => [b.id, b]));
    const remoteChatMap = new Map(remoteChats.map((c) => [c.id, c]));

    const localBriefMap = new Map(bundle.briefs.map((b) => [b.id, b]));

    for (const localProject of bundle.projects) {
      const localBrief = localBriefMap.get(localProject.briefId);
      if (!localBrief) continue;

      const remoteProject = remoteProjectMap.get(localProject.id);
      const remoteBrief = remoteBriefMap.get(localBrief.id);

      const shouldWriteProject = shouldOverwriteWithLocal(
        localProject.updatedAt,
        remoteProject?.updatedAt
      );
      const shouldWriteBrief = shouldOverwriteWithLocal(
        localBrief.updatedAt,
        remoteBrief?.updatedAt
      );

      if (!shouldWriteProject && !shouldWriteBrief) {
        skippedNewerRemote += 1;
        continue;
      }

      await projectService.saveBriefAndProject(
        user.id,
        localBrief,
        localProject
      );
      migratedProjects += 1;
      migratedBriefs += 1;
    }

    for (const localChat of bundle.conversations) {
      const remoteChat = remoteChatMap.get(localChat.id);
      if (!shouldOverwriteWithLocal(localChat.updatedAt, remoteChat?.updatedAt)) {
        skippedNewerRemote += 1;
        continue;
      }
      await chatService.saveConversation(user.id, localChat);
      migratedChats += 1;
    }

    await markMigrationComplete(user.id);
    localStorage.setItem(markerKey, 'done');

    return {
      ran: true,
      migratedProjects,
      migratedBriefs,
      migratedChats,
      skippedNewerRemote,
      failed: false,
    };
  } catch (error) {
    // Do NOT set completion marker on failure so retry remains possible safely,
    // and never touch original LocalStorage entries.
    const errorMessage =
      error instanceof Error ? error.message : 'Local data migration failed.';
    console.warn('LocalStorage → Firestore migration paused safely:', errorMessage);
    return {
      ran: true,
      migratedProjects,
      migratedBriefs,
      migratedChats,
      skippedNewerRemote,
      failed: true,
      errorMessage,
    };
  }
}
