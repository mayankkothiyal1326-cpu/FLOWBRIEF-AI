import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { Brief, ConversationRecord, ProjectRecord } from '../types';
import {
  clampString,
  dedupeAndSortByUpdatedAt,
  FIREBASE_FIELD_LIMITS,
  stripUndefined,
} from '../utils/firebaseHelpers';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { IConversationService, IProjectService } from './interfaces';

const MAX_LIST_LIMIT = 200;

export interface FirestoreUserProfile {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
  photoURL?: string;
  providers: string[];
  createdAt: string;
  updatedAt: string;
  migratedFromLegacy?: boolean;
}

function userDocRef(uid: string) {
  return doc(db, 'users', uid);
}

function projectsColRef(uid: string) {
  return collection(db, 'users', uid, 'projects');
}

function briefsColRef(uid: string) {
  return collection(db, 'users', uid, 'briefs');
}

function chatsColRef(uid: string) {
  return collection(db, 'users', uid, 'chats');
}

function serializeProject(
  uid: string,
  project: ProjectRecord,
  isNew: boolean
): Record<string, unknown> {
  const payload = stripUndefined({
    id: project.id,
    ownerId: uid,
    title: clampString(project.title.trim() || 'Untitled Project', FIREBASE_FIELD_LIMITS.maxTitleLength),
    status: project.status,
    briefId: project.briefId,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    serverUpdatedAt: serverTimestamp(),
    ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
  });
  return payload;
}

function serializeBrief(
  uid: string,
  brief: Brief,
  isNew: boolean
): Record<string, unknown> {
  return stripUndefined({
    id: brief.id,
    ownerId: uid,
    projectId: brief.projectId,
    title: clampString(brief.title.trim() || 'Untitled Brief', FIREBASE_FIELD_LIMITS.maxTitleLength),
    status: brief.status,
    workflowStep: brief.workflowStep,
    originalRequest: clampString(brief.originalRequest, FIREBASE_FIELD_LIMITS.maxOriginalRequestLength),
    confirmedRequirements: brief.confirmedRequirements.slice(0, FIREBASE_FIELD_LIMITS.maxArrayItems),
    unclearRequirements: brief.unclearRequirements.slice(0, FIREBASE_FIELD_LIMITS.maxArrayItems),
    decisionsStillNeeded: brief.decisionsStillNeeded.slice(0, FIREBASE_FIELD_LIMITS.maxArrayItems),
    deliverablesChecklist: brief.deliverablesChecklist.slice(0, FIREBASE_FIELD_LIMITS.maxArrayItems),
    questionsToAskClient: brief.questionsToAskClient.slice(0, FIREBASE_FIELD_LIMITS.maxArrayItems),
    changeSummaries: brief.changeSummaries.slice(0, 150),
    insights: brief.insights,
    finalBriefNotes: clampString(brief.finalBriefNotes ?? '', FIREBASE_FIELD_LIMITS.maxNotesLength),
    isDemoGenerated: Boolean(brief.isDemoGenerated),
    createdAt: brief.createdAt,
    updatedAt: brief.updatedAt,
    serverUpdatedAt: serverTimestamp(),
    ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
  });
}

function serializeChat(
  uid: string,
  conversation: ConversationRecord,
  isNew: boolean
): Record<string, unknown> {
  return stripUndefined({
    id: conversation.id,
    ownerId: uid,
    projectId: conversation.projectId,
    briefId: conversation.briefId,
    title: clampString(conversation.title.trim() || 'Untitled Chat', FIREBASE_FIELD_LIMITS.maxTitleLength),
    messages: conversation.messages.slice(-FIREBASE_FIELD_LIMITS.maxMessagesPerChat),
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    serverUpdatedAt: serverTimestamp(),
    ...(isNew ? { serverCreatedAt: serverTimestamp() } : {}),
  });
}

function mapProjectDoc(
  data: Record<string, unknown>,
  fallbackId?: string
): ProjectRecord {
  return {
    id: String(data.id ?? fallbackId ?? ''),
    title: String(data.title ?? ''),
    status: data.status as ProjectRecord['status'],
    briefId: String(data.briefId ?? ''),
    createdAt: String(data.createdAt ?? new Date().toISOString()),
    updatedAt: String(data.updatedAt ?? new Date().toISOString()),
  };
}

function mapBriefDoc(
  data: Record<string, unknown>,
  fallbackId?: string
): Brief {
  return {
    id: String(data.id ?? fallbackId ?? ''),
    projectId: String(data.projectId ?? ''),
    title: String(data.title ?? ''),
    status: data.status as Brief['status'],
    workflowStep: data.workflowStep as Brief['workflowStep'],
    originalRequest: String(data.originalRequest ?? ''),
    confirmedRequirements: Array.isArray(data.confirmedRequirements)
      ? (data.confirmedRequirements as Brief['confirmedRequirements'])
      : [],
    unclearRequirements: Array.isArray(data.unclearRequirements)
      ? (data.unclearRequirements as Brief['unclearRequirements'])
      : [],
    decisionsStillNeeded: Array.isArray(data.decisionsStillNeeded)
      ? (data.decisionsStillNeeded as Brief['decisionsStillNeeded'])
      : [],
    deliverablesChecklist: Array.isArray(data.deliverablesChecklist)
      ? (data.deliverablesChecklist as Brief['deliverablesChecklist'])
      : [],
    questionsToAskClient: Array.isArray(data.questionsToAskClient)
      ? (data.questionsToAskClient as Brief['questionsToAskClient'])
      : [],
    changeSummaries: Array.isArray(data.changeSummaries)
      ? (data.changeSummaries as Brief['changeSummaries'])
      : [],
    insights: (data.insights ?? {
      projectSummary: '',
      estimatedComplexity: 'Medium',
      complexityRationale: '',
      potentialRisks: [],
      functionalRequirements: [],
      nonFunctionalRequirements: [],
      isDemoEstimate: false,
    }) as Brief['insights'],
    finalBriefNotes: String(data.finalBriefNotes ?? ''),
    isDemoGenerated: Boolean(data.isDemoGenerated),
    createdAt: String(data.createdAt ?? new Date().toISOString()),
    updatedAt: String(data.updatedAt ?? new Date().toISOString()),
  };
}

function mapChatDoc(
  data: Record<string, unknown>,
  fallbackId?: string
): ConversationRecord {
  return {
    id: String(data.id ?? fallbackId ?? ''),
    projectId: String(data.projectId ?? ''),
    briefId: String(data.briefId ?? ''),
    title: String(data.title ?? ''),
    messages: Array.isArray(data.messages)
      ? (data.messages as ConversationRecord['messages'])
      : [],
    createdAt: String(data.createdAt ?? new Date().toISOString()),
    updatedAt: String(data.updatedAt ?? new Date().toISOString()),
  };
}

/**
 * Deletes every document in a user-owned subcollection in safe batches (<= 400).
 */
async function deleteCollectionDocs(
  uid: string,
  subcollection: 'projects' | 'briefs' | 'chats'
): Promise<void> {
  const path = `users/${uid}/${subcollection}`;
  const colRef = collection(db, 'users', uid, subcollection);
  const q = query(colRef, where('ownerId', '==', uid), limit(MAX_LIST_LIMIT));
  try {
    const snapshot = await getDocs(q);
    if (snapshot.empty) return;
    const docs = snapshot.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const snap of docs.slice(i, i + 400)) {
        batch.delete(snap.ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getUserProfile(
  uid: string
): Promise<FirestoreUserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(userDocRef(uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid ?? uid),
      displayName: String(data.displayName ?? 'FLOWBRIEF User'),
      email: String(data.email ?? ''),
      phoneNumber: data.phoneNumber ? String(data.phoneNumber) : undefined,
      photoURL: data.photoURL ? String(data.photoURL) : undefined,
      providers: Array.isArray(data.providers)
        ? data.providers.map((p) => String(p))
        : [],
      createdAt: String(data.createdAt ?? new Date().toISOString()),
      updatedAt: String(data.updatedAt ?? new Date().toISOString()),
      migratedFromLegacy: Boolean(data.migratedFromLegacy),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function upsertUserProfile(
  profile: Omit<FirestoreUserProfile, 'updatedAt'> & { updatedAt?: string }
): Promise<FirestoreUserProfile> {
  const path = `users/${profile.uid}`;
  const now = profile.updatedAt ?? new Date().toISOString();
  try {
    const existing = await getDoc(userDocRef(profile.uid));
    const displayName = clampString(
      profile.displayName.trim() || 'FLOWBRIEF User',
      FIREBASE_FIELD_LIMITS.maxDisplayNameLength
    );

    if (!existing.exists()) {
      const payload = stripUndefined({
        uid: profile.uid,
        displayName,
        email: clampString(profile.email ?? '', FIREBASE_FIELD_LIMITS.maxEmailLength),
        phoneNumber: profile.phoneNumber
          ? clampString(profile.phoneNumber, FIREBASE_FIELD_LIMITS.maxPhoneLength)
          : undefined,
        photoURL: profile.photoURL
          ? clampString(profile.photoURL, FIREBASE_FIELD_LIMITS.maxPhotoUrlLength)
          : undefined,
        providers: profile.providers.slice(0, 10),
        createdAt: profile.createdAt || now,
        updatedAt: now,
        serverCreatedAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
        ...(profile.migratedFromLegacy !== undefined
          ? { migratedFromLegacy: profile.migratedFromLegacy }
          : {}),
      });
      await setDoc(userDocRef(profile.uid), payload);
      return {
        uid: profile.uid,
        displayName,
        email: profile.email ?? '',
        phoneNumber: profile.phoneNumber,
        photoURL: profile.photoURL,
        providers: profile.providers.slice(0, 10),
        createdAt: profile.createdAt || now,
        updatedAt: now,
        migratedFromLegacy: profile.migratedFromLegacy,
      };
    }

    const existingData = existing.data();
    const updatePayload = stripUndefined({
      displayName,
      email: clampString(
        profile.email || String(existingData.email ?? ''),
        FIREBASE_FIELD_LIMITS.maxEmailLength
      ),
      phoneNumber:
        profile.phoneNumber !== undefined
          ? clampString(profile.phoneNumber, FIREBASE_FIELD_LIMITS.maxPhoneLength)
          : existingData.phoneNumber
            ? String(existingData.phoneNumber)
            : undefined,
      photoURL:
        profile.photoURL !== undefined
          ? clampString(profile.photoURL, FIREBASE_FIELD_LIMITS.maxPhotoUrlLength)
          : existingData.photoURL
            ? String(existingData.photoURL)
            : undefined,
      providers: profile.providers.slice(0, 10),
      updatedAt: now,
      serverUpdatedAt: serverTimestamp(),
      ...(profile.migratedFromLegacy !== undefined
        ? { migratedFromLegacy: profile.migratedFromLegacy }
        : {}),
    });
    await updateDoc(userDocRef(profile.uid), updatePayload);
    return {
      uid: profile.uid,
      displayName,
      email: String(updatePayload.email ?? ''),
      phoneNumber: updatePayload.phoneNumber as string | undefined,
      photoURL: updatePayload.photoURL as string | undefined,
      providers: profile.providers.slice(0, 10),
      createdAt: String(existingData.createdAt ?? profile.createdAt ?? now),
      updatedAt: now,
      migratedFromLegacy: Boolean(
        profile.migratedFromLegacy ?? existingData.migratedFromLegacy
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserDisplayName(
  uid: string,
  displayName: string
): Promise<string> {
  const path = `users/${uid}`;
  const trimmed = clampString(
    displayName.trim(),
    FIREBASE_FIELD_LIMITS.maxDisplayNameLength
  );
  const now = new Date().toISOString();
  try {
    await updateDoc(userDocRef(uid), {
      displayName: trimmed,
      updatedAt: now,
      serverUpdatedAt: serverTimestamp(),
    });
    return trimmed;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAllUserFirestoreData(uid: string): Promise<void> {
  await deleteCollectionDocs(uid, 'projects');
  await deleteCollectionDocs(uid, 'briefs');
  await deleteCollectionDocs(uid, 'chats');
  const path = `users/${uid}`;
  try {
    await deleteDoc(userDocRef(uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Real-time subscriptions (strictly scoped to users/{uid}/... with limit & error handler).
 */
export function subscribeToUserProjects(
  uid: string,
  onData: (projects: ProjectRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `users/${uid}/projects`;
  // Keep ownerId filter required by firestore.rules and sort newest-first in JS
  // so no composite index is required on (ownerId, updatedAt).
  const q = query(
    projectsColRef(uid),
    where('ownerId', '==', uid),
    limit(MAX_LIST_LIMIT)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        dedupeAndSortByUpdatedAt(
          snapshot.docs.map((d) => mapProjectDoc(d.data(), d.id))
        )
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeToUserBriefs(
  uid: string,
  onData: (briefs: Brief[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `users/${uid}/briefs`;
  const q = query(
    briefsColRef(uid),
    where('ownerId', '==', uid),
    limit(MAX_LIST_LIMIT)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        dedupeAndSortByUpdatedAt(
          snapshot.docs.map((d) => mapBriefDoc(d.data(), d.id))
        )
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeToUserChats(
  uid: string,
  onData: (chats: ConversationRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `users/${uid}/chats`;
  const q = query(
    chatsColRef(uid),
    where('ownerId', '==', uid),
    limit(MAX_LIST_LIMIT)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        dedupeAndSortByUpdatedAt(
          snapshot.docs.map((d) => mapChatDoc(d.data(), d.id))
        )
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export class FirestoreProjectService implements IProjectService {
  async listProjects(userId: string): Promise<ProjectRecord[]> {
    const path = `users/${userId}/projects`;
    try {
      const q = query(
        projectsColRef(userId),
        where('ownerId', '==', userId),
        limit(MAX_LIST_LIMIT)
      );
      const snapshot = await getDocs(q);
      return dedupeAndSortByUpdatedAt(
        snapshot.docs.map((d) => mapProjectDoc(d.data(), d.id))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  async listBriefs(userId: string): Promise<Brief[]> {
    const path = `users/${userId}/briefs`;
    try {
      const q = query(
        briefsColRef(userId),
        where('ownerId', '==', userId),
        limit(MAX_LIST_LIMIT)
      );
      const snapshot = await getDocs(q);
      return dedupeAndSortByUpdatedAt(
        snapshot.docs.map((d) => mapBriefDoc(d.data(), d.id))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  async getBrief(userId: string, briefId: string): Promise<Brief | null> {
    const path = `users/${userId}/briefs/${briefId}`;
    try {
      const snap = await getDoc(doc(db, 'users', userId, 'briefs', briefId));
      if (!snap.exists()) return null;
      return mapBriefDoc(snap.data(), snap.id);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  async saveBriefAndProject(
    userId: string,
    brief: Brief,
    project: ProjectRecord
  ): Promise<void> {
    const path = `users/${userId}/projects/${project.id}`;
    const projectRef = doc(db, 'users', userId, 'projects', project.id);
    const briefRef = doc(db, 'users', userId, 'briefs', brief.id);
    try {
      const [existingProj, existingBrief] = await Promise.all([
        getDoc(projectRef),
        getDoc(briefRef),
      ]);

      const batch = writeBatch(db);

      if (existingProj.exists()) {
        batch.update(projectRef, {
          title: clampString(
            project.title.trim() || 'Untitled Project',
            FIREBASE_FIELD_LIMITS.maxTitleLength
          ),
          status: project.status,
          updatedAt: project.updatedAt,
          serverUpdatedAt: serverTimestamp(),
        });
      } else {
        batch.set(projectRef, serializeProject(userId, project, true));
      }

      if (existingBrief.exists()) {
        batch.update(
          briefRef,
          stripUndefined({
            title: clampString(
              brief.title.trim() || 'Untitled Brief',
              FIREBASE_FIELD_LIMITS.maxTitleLength
            ),
            status: brief.status,
            workflowStep: brief.workflowStep,
            confirmedRequirements: brief.confirmedRequirements.slice(
              0,
              FIREBASE_FIELD_LIMITS.maxArrayItems
            ),
            unclearRequirements: brief.unclearRequirements.slice(
              0,
              FIREBASE_FIELD_LIMITS.maxArrayItems
            ),
            decisionsStillNeeded: brief.decisionsStillNeeded.slice(
              0,
              FIREBASE_FIELD_LIMITS.maxArrayItems
            ),
            deliverablesChecklist: brief.deliverablesChecklist.slice(
              0,
              FIREBASE_FIELD_LIMITS.maxArrayItems
            ),
            questionsToAskClient: brief.questionsToAskClient.slice(
              0,
              FIREBASE_FIELD_LIMITS.maxArrayItems
            ),
            changeSummaries: brief.changeSummaries.slice(0, 150),
            insights: brief.insights,
            finalBriefNotes: clampString(
              brief.finalBriefNotes ?? '',
              FIREBASE_FIELD_LIMITS.maxNotesLength
            ),
            updatedAt: brief.updatedAt,
            serverUpdatedAt: serverTimestamp(),
          })
        );
      } else {
        batch.set(briefRef, serializeBrief(userId, brief, true));
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async renameProject(
    userId: string,
    projectId: string,
    title: string
  ): Promise<void> {
    const trimmed = clampString(
      title.trim(),
      FIREBASE_FIELD_LIMITS.maxTitleLength
    );
    if (!trimmed) return;
    const now = new Date().toISOString();
    const path = `users/${userId}/projects/${projectId}`;
    const projectRef = doc(db, 'users', userId, 'projects', projectId);

    try {
      const snap = await getDoc(projectRef);
      if (!snap.exists()) return;
      const briefId = String(snap.data().briefId ?? '');

      const batch = writeBatch(db);
      batch.update(projectRef, {
        title: trimmed,
        updatedAt: now,
        serverUpdatedAt: serverTimestamp(),
      });
      if (briefId) {
        const briefRef = doc(db, 'users', userId, 'briefs', briefId);
        const briefSnap = await getDoc(briefRef);
        if (briefSnap.exists()) {
          batch.update(briefRef, {
            title: trimmed,
            updatedAt: now,
            serverUpdatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async deleteProject(userId: string, projectId: string): Promise<void> {
    const path = `users/${userId}/projects/${projectId}`;
    const projectRef = doc(db, 'users', userId, 'projects', projectId);
    try {
      const snap = await getDoc(projectRef);
      const batch = writeBatch(db);
      if (snap.exists()) {
        const briefId = String(snap.data().briefId ?? '');
        if (briefId) {
          batch.delete(doc(db, 'users', userId, 'briefs', briefId));
        }
        batch.delete(projectRef);
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async clearAllProjects(userId: string): Promise<void> {
    await deleteCollectionDocs(userId, 'projects');
    await deleteCollectionDocs(userId, 'briefs');
  }
}

export class FirestoreConversationService implements IConversationService {
  async listConversations(userId: string): Promise<ConversationRecord[]> {
    const path = `users/${userId}/chats`;
    try {
      const q = query(
        chatsColRef(userId),
        where('ownerId', '==', userId),
        limit(MAX_LIST_LIMIT)
      );
      const snapshot = await getDocs(q);
      return dedupeAndSortByUpdatedAt(
        snapshot.docs.map((d) => mapChatDoc(d.data(), d.id))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  async saveConversation(
    userId: string,
    conversation: ConversationRecord
  ): Promise<void> {
    const path = `users/${userId}/chats/${conversation.id}`;
    const chatRef = doc(db, 'users', userId, 'chats', conversation.id);
    try {
      const existing = await getDoc(chatRef);
      if (existing.exists()) {
        await updateDoc(
          chatRef,
          stripUndefined({
            title: clampString(
              conversation.title.trim() || 'Untitled Chat',
              FIREBASE_FIELD_LIMITS.maxTitleLength
            ),
            messages: conversation.messages.slice(
              -FIREBASE_FIELD_LIMITS.maxMessagesPerChat
            ),
            updatedAt: conversation.updatedAt,
            serverUpdatedAt: serverTimestamp(),
          })
        );
      } else {
        await setDoc(chatRef, serializeChat(userId, conversation, true));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async renameConversation(
    userId: string,
    conversationId: string,
    title: string
  ): Promise<void> {
    const trimmed = clampString(
      title.trim(),
      FIREBASE_FIELD_LIMITS.maxTitleLength
    );
    if (!trimmed) return;
    const now = new Date().toISOString();
    const path = `users/${userId}/chats/${conversationId}`;
    try {
      await updateDoc(doc(db, 'users', userId, 'chats', conversationId), {
        title: trimmed,
        updatedAt: now,
        serverUpdatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async deleteConversation(
    userId: string,
    conversationId: string
  ): Promise<void> {
    const path = `users/${userId}/chats/${conversationId}`;
    try {
      await deleteDoc(doc(db, 'users', userId, 'chats', conversationId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async clearAllConversations(userId: string): Promise<void> {
    await deleteCollectionDocs(userId, 'chats');
  }
}

export async function markMigrationComplete(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(userDocRef(uid), {
      migratedFromLegacy: true,
      updatedAt: new Date().toISOString(),
      serverUpdatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
