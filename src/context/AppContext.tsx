import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { services } from '../services';
import {
  firebaseAuthService,
  subscribeToAuthState,
} from '../services/authService';
import { formatUserFacingFirestoreError, testConnection } from '../services/firebase';
import {
  subscribeToUserBriefs,
  subscribeToUserChats,
  subscribeToUserProjects,
} from '../services/firestoreService';
import { migrateLocalDataToFirestore } from '../services/migrationService';
import { STORAGE_KEYS } from '../services/storageKeys';
import type {
  AppView,
  Brief,
  ClarificationQuestion,
  ConversationMessage,
  ConversationRecord,
  CreateBriefInput,
  DemoUser,
  ProjectRecord,
} from '../types';
import { generateId } from '../utils/formatters';
import { dedupeAndSortByUpdatedAt } from '../utils/firebaseHelpers';
import type { ToastMessage } from '../components/Toast';

interface AppContextValue {
  user: DemoUser | null;
  authReady: boolean;
  dataLoading: boolean;
  dataError: string | null;
  retryDataSync: () => void;
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  projects: ProjectRecord[];
  briefs: Brief[];
  conversations: ConversationRecord[];
  activeBriefId: string | null;
  activeConversationId: string | null;
  activeBrief: Brief | null;
  activeConversation: ConversationRecord | null;
  isGenerating: boolean;
  showOnboarding: boolean;
  completeOnboarding: () => void;
  replayOnboarding: () => void;
  toasts: ToastMessage[];
  pushToast: (tone: ToastMessage['tone'], message: string) => void;
  dismissToast: (id: string) => void;

  // Auth actions (Firebase Authentication)
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendPhoneOtp: (phoneNumber: string, containerId?: string) => Promise<string>;
  verifyPhoneOtp: (otpCode: string, displayName?: string) => Promise<void>;
  resetPhoneOtpSession: () => void;
  requestPasswordReset: (email: string) => Promise<string>;
  signOut: () => Promise<void>;
  updateProfileName: (name: string) => Promise<void>;
  deleteAccount: () => Promise<void>;

  // Brief & workflow actions
  startNewBrief: () => void;
  generateInitialBrief: (input: CreateBriefInput) => Promise<void>;
  submitClarifications: (questions: ClarificationQuestion[]) => Promise<void>;
  generateFinalBrief: () => Promise<void>;
  saveBriefChanges: (updatedBrief: Brief, silent?: boolean) => Promise<void>;

  // Navigation & CRUD
  openProject: (projectId: string) => void;
  openConversation: (conversationId: string) => void;
  renameProject: (projectId: string, title: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  clearAllProjects: () => Promise<void>;
  renameConversation: (conversationId: string, title: string) => Promise<void>;
  deleteConversation: (conversationId: string) => Promise<void>;
  clearAllConversations: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function onboardingKey(userId: string): string {
  return `${STORAGE_KEYS.onboardingDone}_${userId}`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('create');
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeBriefId, setActiveBriefId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [syncEpoch, setSyncEpoch] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const userRef = useRef<DemoUser | null>(null);
  const migratedUidRef = useRef<string | null>(null);
  const listenerErrorShownRef = useRef<string | null>(null);

  userRef.current = user;

  const retryDataSync = useCallback(() => {
    listenerErrorShownRef.current = null;
    setDataError(null);
    setSyncEpoch((prev) => prev + 1);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (tone: ToastMessage['tone'], message: string) => {
      const id = generateId('tst');
      setToasts((prev) => [...prev.slice(-2), { id, tone, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4800);
    },
    []
  );

  // Startup Firestore connectivity probe
  useEffect(() => {
    void testConnection();
  }, []);

  // Subscribe to real Firebase Auth state changes for persistence across refreshes
  useEffect(() => {
    const unsubscribe = subscribeToAuthState((nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        migratedUidRef.current = null;
        listenerErrorShownRef.current = null;
        setProjects([]);
        setBriefs([]);
        setConversations([]);
        setDataLoading(false);
        setDataError(null);
        setActiveBriefId(null);
        setActiveConversationId(null);
        setShowOnboarding(false);
        setActiveView('create');
      } else {
        const alreadyDone = localStorage.getItem(onboardingKey(nextUser.id)) === 'true';
        const autostartSkip =
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).get('autostart') === '1';
        setShowOnboarding(!alreadyDone && !autostartSkip && nextUser.isNewUser);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Safe one-time LocalStorage → Firestore migration + live real-time listeners
  const uid = user?.id;
  useEffect(() => {
    if (!authReady || !uid) return;

    let cancelled = false;
    const loaded = { projects: false, briefs: false, chats: false };
    const markLoaded = (key: keyof typeof loaded) => {
      if (cancelled) return;
      loaded[key] = true;
      if (loaded.projects && loaded.briefs && loaded.chats) {
        setDataLoading(false);
      }
    };

    setDataLoading(true);
    setDataError(null);

    const handleListenerError = (
      key: keyof typeof loaded,
      error: Error
    ) => {
      if (cancelled) return;
      const msg = formatUserFacingFirestoreError(error);
      setDataError(msg);
      markLoaded(key);
      if (listenerErrorShownRef.current !== msg) {
        listenerErrorShownRef.current = msg;
        pushToast('error', msg);
      }
    };

    const unsubProjects = subscribeToUserProjects(
      uid,
      (nextProjects) => {
        if (cancelled) return;
        setProjects(nextProjects);
        setDataError(null);
        listenerErrorShownRef.current = null;
        markLoaded('projects');
      },
      (error) => handleListenerError('projects', error)
    );
    const unsubBriefs = subscribeToUserBriefs(
      uid,
      (nextBriefs) => {
        if (cancelled) return;
        setBriefs(nextBriefs);
        setDataError(null);
        listenerErrorShownRef.current = null;
        markLoaded('briefs');
      },
      (error) => handleListenerError('briefs', error)
    );
    const unsubChats = subscribeToUserChats(
      uid,
      (nextChats) => {
        if (cancelled) return;
        setConversations(nextChats);
        setDataError(null);
        listenerErrorShownRef.current = null;
        markLoaded('chats');
      },
      (error) => handleListenerError('chats', error)
    );

    // Run idempotent legacy migration once per authenticated user session
    const currentUser = userRef.current;
    if (currentUser && migratedUidRef.current !== uid) {
      migratedUidRef.current = uid;
      void (async () => {
        const result = await migrateLocalDataToFirestore(currentUser);
        if (cancelled) return;
        if (result.failed && result.errorMessage) {
          pushToast(
            'info',
            'Saved local data was kept safely on this device while cloud sync waits for Firestore setup.'
          );
        } else if (
          result.ran &&
          (result.migratedProjects > 0 || result.migratedChats > 0)
        ) {
          pushToast(
            'success',
            `Synced ${result.migratedProjects} local project(s) and ${result.migratedChats} chat(s) to your cloud account.`
          );
        }
      })();
    }

    return () => {
      cancelled = true;
      unsubProjects();
      unsubBriefs();
      unsubChats();
    };
  }, [authReady, uid, syncEpoch, pushToast]);

  const completeOnboarding = useCallback(() => {
    setShowOnboarding(false);
    if (user) {
      localStorage.setItem(onboardingKey(user.id), 'true');
    }
  }, [user]);

  const replayOnboarding = useCallback(() => {
    setActiveView('create');
    setActiveBriefId(null);
    setActiveConversationId(null);
    setShowOnboarding(true);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const loggedIn = await services.auth.signIn({ email, password });
      setUser(loggedIn);
      setActiveView('create');
      pushToast('success', `Signed in as ${loggedIn.name}.`);
    },
    [pushToast]
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const created = await services.auth.signUp({ name, email, password });
      setUser(created);
      setActiveView('create');
      pushToast('success', 'Account created and signed in.');
    },
    [pushToast]
  );

  const signInWithGoogle = useCallback(async () => {
    const loggedIn = await firebaseAuthService.signInWithGoogle();
    setUser(loggedIn);
    setActiveView('create');
    pushToast('success', `Signed in with Google (${loggedIn.name}).`);
  }, [pushToast]);

  const sendPhoneOtp = useCallback(
    async (phoneNumber: string, containerId?: string): Promise<string> => {
      const { normalizedPhone } = await firebaseAuthService.sendPhoneOtp(
        phoneNumber,
        containerId
      );
      pushToast('info', `OTP verification code sent to ${normalizedPhone}.`);
      return normalizedPhone;
    },
    [pushToast]
  );

  const verifyPhoneOtp = useCallback(
    async (otpCode: string, displayName?: string) => {
      const loggedIn = await firebaseAuthService.verifyPhoneOtp(
        otpCode,
        displayName
      );
      setUser(loggedIn);
      setActiveView('create');
      pushToast('success', `Phone verified. Signed in as ${loggedIn.name}.`);
    },
    [pushToast]
  );

  const resetPhoneOtpSession = useCallback(() => {
    firebaseAuthService.resetPhoneOtpSession();
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const result = await services.auth.requestPasswordReset(email);
    return result.message;
  }, []);

  const signOut = useCallback(async () => {
    await services.auth.signOut();
    setUser(null);
    setProjects([]);
    setBriefs([]);
    setConversations([]);
    setActiveBriefId(null);
    setActiveConversationId(null);
    setShowOnboarding(false);
    setActiveView('create');
  }, []);

  const updateProfileName = useCallback(
    async (name: string) => {
      if (!user) return;
      try {
        const updated = await services.auth.updateProfile(user.id, { name });
        setUser(updated);
        pushToast('success', 'Profile name updated.');
      } catch (err) {
        pushToast('error', formatUserFacingFirestoreError(err));
      }
    },
    [user, pushToast]
  );

  const deleteAccount = useCallback(async () => {
    if (!user) return;
    try {
      await services.auth.deleteAccount(user.id);
      setUser(null);
      setProjects([]);
      setBriefs([]);
      setConversations([]);
      setActiveBriefId(null);
      setActiveConversationId(null);
      setShowOnboarding(false);
      setActiveView('create');
      pushToast('info', 'Account and cloud data deleted.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Unable to delete account.'
      );
      throw err;
    }
  }, [user, pushToast]);

  const startNewBrief = useCallback(() => {
    setActiveBriefId(null);
    setActiveConversationId(null);
    setActiveView('create');
  }, []);

  const generateInitialBrief = useCallback(
    async (input: CreateBriefInput) => {
      if (!user) return;
      setIsGenerating(true);
      try {
        const projectId = generateId('prj');
        const brief = await services.ai.analyseRequest(input, projectId);
        const now = brief.createdAt;

        const project: ProjectRecord = {
          id: projectId,
          title: brief.title,
          status: brief.status,
          briefId: brief.id,
          createdAt: now,
          updatedAt: now,
        };

        const messages: ConversationMessage[] = [
          {
            id: generateId('msg'),
            role: 'user',
            label: 'Original Request',
            content: brief.originalRequest,
            timestamp: now,
          },
          {
            id: generateId('msg'),
            role: 'assistant',
            label: 'Initial Analysis (Demo Prototype)',
            content: `Created draft brief for "${brief.title}" with ${brief.confirmedRequirements.length} confirmed requirement(s) and ${brief.questionsToAskClient.length} clarification question(s) pending.`,
            timestamp: now,
          },
        ];

        const conversation: ConversationRecord = {
          id: generateId('cnv'),
          projectId,
          briefId: brief.id,
          title: brief.title,
          messages,
          createdAt: now,
          updatedAt: now,
        };

        await Promise.all([
          services.projects.saveBriefAndProject(user.id, brief, project),
          services.conversations.saveConversation(user.id, conversation),
        ]);

        setProjects((prev) => dedupeAndSortByUpdatedAt([project, ...prev]));
        setBriefs((prev) => dedupeAndSortByUpdatedAt([brief, ...prev]));
        setConversations((prev) =>
          dedupeAndSortByUpdatedAt([conversation, ...prev])
        );
        setActiveBriefId(brief.id);
        setActiveConversationId(conversation.id);
        setActiveView('brief');

        if (showOnboarding) {
          completeOnboarding();
        }
        pushToast('success', 'Brief generated and saved to your cloud account.');
      } catch (err) {
        pushToast('error', formatUserFacingFirestoreError(err));
      } finally {
        setIsGenerating(false);
      }
    },
    [user, showOnboarding, completeOnboarding, pushToast]
  );

  const saveBriefChanges = useCallback(
    async (updatedBrief: Brief, silent = false) => {
      if (!user) return;
      const now = new Date().toISOString();
      const normalized: Brief = { ...updatedBrief, updatedAt: now };

      const existingProject = projects.find(
        (p) => p.id === normalized.projectId
      );
      const nextProject: ProjectRecord = existingProject
        ? {
            ...existingProject,
            title: normalized.title,
            status: normalized.status,
            updatedAt: now,
          }
        : {
            id: normalized.projectId,
            title: normalized.title,
            status: normalized.status,
            briefId: normalized.id,
            createdAt: normalized.createdAt,
            updatedAt: now,
          };

      try {
        await services.projects.saveBriefAndProject(
          user.id,
          normalized,
          nextProject
        );

        setBriefs((prev) => dedupeAndSortByUpdatedAt([normalized, ...prev]));
        setProjects((prev) => dedupeAndSortByUpdatedAt([nextProject, ...prev]));

        if (!silent) {
          pushToast('success', 'Brief saved to Cloud Firestore.');
        }
      } catch (err) {
        pushToast('error', formatUserFacingFirestoreError(err));
      }
    },
    [user, projects, pushToast]
  );

  const submitClarifications = useCallback(
    async (questions: ClarificationQuestion[]) => {
      if (!user || !activeBriefId) return;
      const current = briefs.find((b) => b.id === activeBriefId);
      if (!current) return;

      setIsGenerating(true);
      try {
        const updated = await services.ai.updateBriefWithAnswers(
          current,
          questions
        );
        await saveBriefChanges(updated, true);

        const conv = conversations.find((c) => c.briefId === updated.id);
        if (conv) {
          const answeredNow = updated.questionsToAskClient.filter(
            (q) => q.status === 'answered'
          );
          const pendingNow = updated.questionsToAskClient.filter(
            (q) => q.status === 'pending'
          );
          const nextMessages: ConversationMessage[] = [
            ...conv.messages,
            {
              id: generateId('msg'),
              role: 'user',
              label: 'Clarification Answers Submitted',
              content:
                answeredNow.length > 0
                  ? answeredNow
                      .map((q) => `${q.category}: ${q.answer}`)
                      .join(' | ')
                  : 'Submitted without new answers.',
              timestamp: updated.updatedAt,
            },
            {
              id: generateId('msg'),
              role: 'assistant',
              label: 'Requirements Updated (Demo)',
              content: `Confirmed requirements updated. ${pendingNow.length} question(s) remain pending.`,
              timestamp: updated.updatedAt,
            },
          ];
          const updatedConv: ConversationRecord = {
            ...conv,
            messages: nextMessages,
            updatedAt: updated.updatedAt,
          };
          await services.conversations.saveConversation(user.id, updatedConv);
          setConversations((prev) =>
            prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
          );
        }

        pushToast('success', 'Brief updated with your clarification answers.');
      } catch (err) {
        pushToast('error', formatUserFacingFirestoreError(err));
      } finally {
        setIsGenerating(false);
      }
    },
    [user, activeBriefId, briefs, conversations, saveBriefChanges, pushToast]
  );

  const generateFinalBrief = useCallback(async () => {
    if (!user || !activeBriefId) return;
    const current = briefs.find((b) => b.id === activeBriefId);
    if (!current) return;

    setIsGenerating(true);
    try {
      const finalized = await services.ai.generateFinalBrief(current);
      await saveBriefChanges(finalized, true);

      const conv = conversations.find((c) => c.briefId === finalized.id);
      if (conv) {
        const updatedConv: ConversationRecord = {
          ...conv,
          messages: [
            ...conv.messages,
            {
              id: generateId('msg'),
              role: 'assistant',
              label: 'Final Brief Ready (Demo)',
              content: finalized.finalBriefNotes,
              timestamp: finalized.updatedAt,
            },
          ],
          updatedAt: finalized.updatedAt,
        };
        await services.conversations.saveConversation(user.id, updatedConv);
        setConversations((prev) =>
          prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
        );
      }

      pushToast('success', 'Final brief snapshot saved and ready for export.');
    } catch (err) {
      pushToast('error', formatUserFacingFirestoreError(err));
    } finally {
      setIsGenerating(false);
    }
  }, [user, activeBriefId, briefs, conversations, saveBriefChanges, pushToast]);

  const openProject = useCallback(
    (projectId: string) => {
      const project = projects.find((p) => p.id === projectId);
      if (!project) return;
      setActiveBriefId(project.briefId);
      const conv = conversations.find((c) => c.projectId === projectId);
      setActiveConversationId(conv?.id ?? null);
      setActiveView('brief');
    },
    [projects, conversations]
  );

  const openConversation = useCallback(
    (conversationId: string) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      setActiveConversationId(conv.id);
      setActiveBriefId(conv.briefId);
      setActiveView('brief');
    },
    [conversations]
  );

  const renameProject = useCallback(
    async (projectId: string, title: string) => {
      if (!user || !title.trim()) return;
      try {
        await services.projects.renameProject(user.id, projectId, title);
        const now = new Date().toISOString();
        const trimmed = title.trim();
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId ? { ...p, title: trimmed, updatedAt: now } : p
          )
        );
        setBriefs((prev) =>
          prev.map((b) =>
            b.projectId === projectId
              ? { ...b, title: trimmed, updatedAt: now }
              : b
          )
        );
        pushToast('success', 'Project renamed.');
      } catch (err) {
        pushToast('error', formatUserFacingFirestoreError(err));
      }
    },
    [user, pushToast]
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      if (!user) return;
      const project = projects.find((p) => p.id === projectId);
      try {
        await services.projects.deleteProject(user.id, projectId);
        setProjects((prev) => prev.filter((p) => p.id !== projectId));
        setBriefs((prev) => prev.filter((b) => b.projectId !== projectId));
        if (project && activeBriefId === project.briefId) {
          setActiveBriefId(null);
          setActiveView('projects');
        }
        pushToast('info', 'Project deleted from your cloud account.');
      } catch (err) {
        pushToast('error', formatUserFacingFirestoreError(err));
      }
    },
    [user, projects, activeBriefId, pushToast]
  );

  const clearAllProjects = useCallback(async () => {
    if (!user) return;
    try {
      await services.projects.clearAllProjects(user.id);
      setProjects([]);
      setBriefs([]);
      if (activeView === 'brief') {
        setActiveBriefId(null);
        setActiveView('create');
      }
      pushToast('info', 'All saved cloud projects cleared.');
    } catch (err) {
      pushToast('error', formatUserFacingFirestoreError(err));
    }
  }, [user, activeView, pushToast]);

  const renameConversation = useCallback(
    async (conversationId: string, title: string) => {
      if (!user || !title.trim()) return;
      try {
        await services.conversations.renameConversation(
          user.id,
          conversationId,
          title
        );
        const now = new Date().toISOString();
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? { ...c, title: title.trim(), updatedAt: now }
              : c
          )
        );
        pushToast('success', 'Conversation renamed.');
      } catch (err) {
        pushToast('error', formatUserFacingFirestoreError(err));
      }
    },
    [user, pushToast]
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      if (!user) return;
      try {
        await services.conversations.deleteConversation(user.id, conversationId);
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversationId === conversationId) {
          setActiveConversationId(null);
        }
        pushToast('info', 'Chat history entry removed.');
      } catch (err) {
        pushToast('error', formatUserFacingFirestoreError(err));
      }
    },
    [user, activeConversationId, pushToast]
  );

  const clearAllConversations = useCallback(async () => {
    if (!user) return;
    try {
      await services.conversations.clearAllConversations(user.id);
      setConversations([]);
      setActiveConversationId(null);
      pushToast('info', 'All chat history cleared.');
    } catch (err) {
      pushToast('error', formatUserFacingFirestoreError(err));
    }
  }, [user, pushToast]);

  const activeBrief = useMemo(
    () => briefs.find((b) => b.id === activeBriefId) ?? null,
    [briefs, activeBriefId]
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const value: AppContextValue = {
    user,
    authReady,
    dataLoading,
    dataError,
    retryDataSync,
    activeView,
    setActiveView,
    projects,
    briefs,
    conversations,
    activeBriefId,
    activeConversationId,
    activeBrief,
    activeConversation,
    isGenerating,
    showOnboarding,
    completeOnboarding,
    replayOnboarding,
    toasts,
    pushToast,
    dismissToast,
    signIn,
    signUp,
    signInWithGoogle,
    sendPhoneOtp,
    verifyPhoneOtp,
    resetPhoneOtpSession,
    requestPasswordReset,
    signOut,
    updateProfileName,
    deleteAccount,
    startNewBrief,
    generateInitialBrief,
    submitClarifications,
    generateFinalBrief,
    saveBriefChanges,
    openProject,
    openConversation,
    renameProject,
    deleteProject,
    clearAllProjects,
    renameConversation,
    deleteConversation,
    clearAllConversations,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within AppProvider');
  }
  return ctx;
}
