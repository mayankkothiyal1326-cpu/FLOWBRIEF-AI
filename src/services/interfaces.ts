import type {
  Brief,
  ClarificationQuestion,
  ConversationRecord,
  CreateBriefInput,
  DemoUser,
  ProjectRecord,
} from '../types';

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface SignUpPayload extends AuthCredentials {
  name: string;
}

/**
 * Step 2 swap target: Replace LocalAuthService with FirebaseAuthService.
 */
export interface IAuthService {
  getCurrentUser(): Promise<DemoUser | null>;
  signIn(credentials: AuthCredentials): Promise<DemoUser>;
  signUp(payload: SignUpPayload): Promise<DemoUser>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string): Promise<{ message: string }>;
  updateProfile(userId: string, updates: { name: string }): Promise<DemoUser>;
  deleteAccount(userId: string): Promise<void>;
}

/**
 * Step 2 swap target: Replace LocalProjectService with FirestoreProjectService.
 */
export interface IProjectService {
  listProjects(userId: string): Promise<ProjectRecord[]>;
  listBriefs(userId: string): Promise<Brief[]>;
  getBrief(userId: string, briefId: string): Promise<Brief | null>;
  saveBriefAndProject(
    userId: string,
    brief: Brief,
    project: ProjectRecord
  ): Promise<void>;
  renameProject(userId: string, projectId: string, title: string): Promise<void>;
  deleteProject(userId: string, projectId: string): Promise<void>;
  clearAllProjects(userId: string): Promise<void>;
}

/**
 * Step 2 swap target: Replace LocalConversationService with FirestoreConversationService.
 */
export interface IConversationService {
  listConversations(userId: string): Promise<ConversationRecord[]>;
  saveConversation(userId: string, conversation: ConversationRecord): Promise<void>;
  renameConversation(
    userId: string,
    conversationId: string,
    title: string
  ): Promise<void>;
  deleteConversation(userId: string, conversationId: string): Promise<void>;
  clearAllConversations(userId: string): Promise<void>;
}

/**
 * Step 2 swap target: Replace MockAIService with GeminiBriefService (via server proxy).
 */
export interface IAIService {
  readonly isPrototype: boolean;
  readonly providerLabel: string;
  analyseRequest(input: CreateBriefInput, projectId: string): Promise<Brief>;
  updateBriefWithAnswers(
    brief: Brief,
    answers: ClarificationQuestion[]
  ): Promise<Brief>;
  generateFinalBrief(brief: Brief): Promise<Brief>;
}
