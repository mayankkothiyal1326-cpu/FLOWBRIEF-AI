import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';

/**
 * Firebase Web Client Configuration for FLOWBRIEF AI.
 * Supports VITE_FIREBASE_* environment variable overrides while defaulting
 * to the project web configuration provided by the owner.
 */
const firebaseConfig = {
  apiKey:
    'AIzaSyBROQ2SDTHNSWkkhL0JxLOyJjztmpOXask',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'flowbrief-ai.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'flowbrief-ai',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    'flowbrief-ai.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '839135914186',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:839135914186:web:307cb7135ef7506bd6ac33',
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-4KXFP2DTM2',
};
console.log('FLOWBRIEF Firebase Runtime Check:', {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  apiKeyConfigured: Boolean(firebaseConfig.apiKey),
});

// Centralized singleton initialization to prevent duplicate Firebase apps
export const firebaseApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(firebaseApp);
export const db: Firestore = getFirestore(firebaseApp);

// Explicitly persist Firebase Auth state across page refreshes
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Could not configure local auth persistence:', err);
});

// Initialize Analytics safely only when supported by the runtime environment
let analyticsInstance: Analytics | null = null;
if (typeof window !== 'undefined') {
  isAnalyticsSupported()
    .then((supported) => {
      if (supported && !analyticsInstance) {
        analyticsInstance = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {
      // Analytics is optional; ignore blocked/unsupported browser contexts
    });
}

export function getFirebaseAnalytics(): Analytics | null {
  return analyticsInstance;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatUserFacingFirestoreError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  let msg = raw;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      msg = parsed.error;
    }
  } catch {
    // plain error string
  }

  const lower = msg.toLowerCase();
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'Cloud database permission denied. Please make sure the generated firestore.rules are published in Firebase Console and you are signed in.';
  }
  if (lower.includes('client is offline') || lower.includes('unavailable') || lower.includes('network')) {
    return 'Unable to reach Cloud Firestore. Please check your internet connection and verify Firestore Database is created in Firebase Console.';
  }
  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
    return 'Firebase Firestore quota exceeded for today. Please try again after the daily reset.';
  }
  if (lower.includes('not found') && lower.includes('database')) {
    return 'Firestore Database has not been created yet in Firebase Console. Create a Firestore database in project "flowbrief-ai".';
  }
  if (lower.includes('requires an index') || lower.includes('failed-precondition')) {
    return 'Cloud database query needs an index update. Please refresh the page and try again.';
  }
  return msg || 'Cloud database operation failed. Please try again.';
}

let connectionCheckStarted = false;

/**
 * Lightweight startup connectivity check catching misconfigured or offline Firestore early.
 */
export async function testConnection(): Promise<void> {
  if (connectionCheckStarted || typeof window === 'undefined') return;
  connectionCheckStarted = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration (client is offline).');
    }
  }
}
