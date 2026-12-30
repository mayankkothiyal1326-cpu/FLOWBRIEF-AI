import type {
  IAIService,
  IAuthService,
  IConversationService,
  IProjectService,
} from './interfaces';
import { firebaseAuthService } from './authService';
import {
  FirestoreConversationService,
  FirestoreProjectService,
} from './firestoreService';
import { GeminiBriefService } from './geminiBriefService';

/**
 * Centralized Service Registry.
 * Auth and Persistence connect to real Firebase Authentication and Cloud Firestore.
 * AI generation routes strictly through the authenticated server-side Gemini proxy.
 */
export const services: {
  auth: IAuthService;
  projects: IProjectService;
  conversations: IConversationService;
  ai: IAIService;
} = {
  auth: firebaseAuthService,
  projects: new FirestoreProjectService(),
  conversations: new FirestoreConversationService(),
  ai: new GeminiBriefService(),
};
