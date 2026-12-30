import type { NextFunction, Request, Response } from 'express';
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App as FirebaseAdminApp,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  emailVerified?: boolean;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export type FirebaseAdminCredentialMode =
  | 'service-account-json'
  | 'application-default-credentials'
  | 'project-id-public-certs';

const DEFAULT_PROJECT_ID = 'flowbrief-ai';

let cachedAdminApp: FirebaseAdminApp | null = null;
let cachedCredentialMode: FirebaseAdminCredentialMode = 'project-id-public-certs';
let initError: string | null = null;

function resolveProjectId(): string {
  const fromEnv =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GCLOUD_PROJECT?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    DEFAULT_PROJECT_ID;
  return fromEnv;
}

function getOrInitAdminApp(): {
  app: FirebaseAdminApp;
  mode: FirebaseAdminCredentialMode;
} {
  if (cachedAdminApp) {
    return { app: cachedAdminApp, mode: cachedCredentialMode };
  }
  if (initError) {
    throw new Error(initError);
  }

  const existingApps = getApps();
  if (existingApps.length > 0) {
    cachedAdminApp = getApp();
    return { app: cachedAdminApp, mode: cachedCredentialMode };
  }

  const projectId = resolveProjectId();
  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();

  if (serviceAccountRaw) {
    try {
      const parsed = JSON.parse(serviceAccountRaw) as ServiceAccount;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.privateKey !== 'string' &&
          typeof (parsed as { private_key?: unknown }).private_key !== 'string'
      ) {
        initError =
          'FIREBASE_SERVICE_ACCOUNT_JSON is missing required service account fields.';
        throw new Error(initError);
      }
      cachedAdminApp = initializeApp({
        credential: cert(parsed),
        projectId: parsed.projectId || projectId,
      });
      cachedCredentialMode = 'service-account-json';
      return { app: cachedAdminApp, mode: cachedCredentialMode };
    } catch (err) {
      initError =
        err instanceof Error && err.message.includes('missing required')
          ? err.message
          : 'FIREBASE_SERVICE_ACCOUNT_JSON could not be parsed as valid JSON.';
      throw new Error(initError);
    }
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    cachedAdminApp = initializeApp({
      credential: applicationDefault(),
      projectId,
    });
    cachedCredentialMode = 'application-default-credentials';
    return { app: cachedAdminApp, mode: cachedCredentialMode };
  }

  // Fallback for standard RS256 ID-token signature verification against Google's
  // public x509 certificates for this project. Full Admin privileges (including
  // checkRevoked: true and server-side Firestore/Auth writes) require setting
  // FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.
  cachedAdminApp = initializeApp({ projectId });
  cachedCredentialMode = 'project-id-public-certs';
  return { app: cachedAdminApp, mode: cachedCredentialMode };
}

export function getFirebaseAdminStatus(): {
  projectId: string;
  credentialMode: FirebaseAdminCredentialMode;
  adminCredentialsConfigured: boolean;
  revocationCheckEnabled: boolean;
  initError: string | null;
} {
  try {
    const { mode } = getOrInitAdminApp();
    const adminCredentialsConfigured =
      mode === 'service-account-json' ||
      mode === 'application-default-credentials';
    const revocationCheckEnabled =
      adminCredentialsConfigured &&
      process.env.FIREBASE_CHECK_REVOKED === 'true';

    return {
      projectId: resolveProjectId(),
      credentialMode: mode,
      adminCredentialsConfigured,
      revocationCheckEnabled,
      initError: null,
    };
  } catch (err) {
    return {
      projectId: resolveProjectId(),
      credentialMode: cachedCredentialMode,
      adminCredentialsConfigured: false,
      revocationCheckEnabled: false,
      initError: err instanceof Error ? err.message : 'Firebase Admin init error.',
    };
  }
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  if (!token || token.length > 4096) return null;
  return token;
}

export class AuthVerificationError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'AuthVerificationError';
    this.statusCode = statusCode;
  }
}

/**
 * Shared Firebase ID-token verification used by both the Express dev server
 * (`server.ts`) and Vercel serverless functions (`api/brief/*.ts`).
 */
export async function verifyFirebaseBearerToken(
  authorizationHeader: string | undefined
): Promise<AuthenticatedUser> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) {
    throw new AuthVerificationError(
      401,
      'Authentication required. Please sign in to use Gemini AI features.'
    );
  }

  let app: FirebaseAdminApp;
  let mode: FirebaseAdminCredentialMode;
  try {
    const initialized = getOrInitAdminApp();
    app = initialized.app;
    mode = initialized.mode;
  } catch (err) {
    console.error(
      'Firebase Admin configuration error:',
      err instanceof Error ? err.message : String(err)
    );
    throw new AuthVerificationError(
      503,
      'Server authentication is not properly configured. Contact the administrator.'
    );
  }

  const shouldCheckRevoked =
    (mode === 'service-account-json' ||
      mode === 'application-default-credentials') &&
    process.env.FIREBASE_CHECK_REVOKED === 'true';

  try {
    const decoded = await getAuth(app).verifyIdToken(token, shouldCheckRevoked);
    if (!decoded?.uid) {
      throw new AuthVerificationError(
        401,
        'Invalid authentication token. Please sign in again.'
      );
    }

    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : undefined,
      emailVerified: Boolean(decoded.email_verified),
    };
  } catch (err) {
    if (err instanceof AuthVerificationError) throw err;

    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';

    if (code === 'auth/id-token-expired') {
      throw new AuthVerificationError(
        401,
        'Your session token expired. Please try again to refresh your sign-in.'
      );
    }
    if (code === 'auth/id-token-revoked') {
      throw new AuthVerificationError(
        401,
        'Your session was revoked. Please sign in again.'
      );
    }
    throw new AuthVerificationError(
      401,
      'Invalid or expired authentication token. Please sign in again.'
    );
  }
}

/**
 * Express middleware enforcing Firebase Authentication on protected API routes.
 * Verifies the Firebase ID token from `Authorization: Bearer <idToken>`.
 */
export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    req.authUser = await verifyFirebaseBearerToken(req.headers.authorization);
    next();
  } catch (err) {
    if (err instanceof AuthVerificationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(401).json({
      error: 'Invalid or expired authentication token. Please sign in again.',
    });
  }
}
