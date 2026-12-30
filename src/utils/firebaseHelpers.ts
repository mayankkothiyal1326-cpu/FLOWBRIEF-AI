import type { Brief, ConversationRecord, ProjectRecord } from '../types';

export const FIREBASE_FIELD_LIMITS = {
  maxTitleLength: 200,
  maxDisplayNameLength: 120,
  maxEmailLength: 254,
  maxPhoneLength: 24,
  maxPhotoUrlLength: 1000,
  maxOriginalRequestLength: 20000,
  maxNotesLength: 20000,
  maxArrayItems: 100,
  maxMessagesPerChat: 250,
  maxIdLength: 128,
} as const;

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function isValidDocumentId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= FIREBASE_FIELD_LIMITS.maxIdLength &&
    SAFE_ID_PATTERN.test(id)
  );
}

/**
 * Normalizes a phone number into E.164 format (+countrycode and digits).
 * Rejects numbers outside ITU-T E.164 length bounds (8–15 digits).
 */
export function normalizePhoneNumber(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return null;
  const normalized = cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function isValidOtpCode(code: string): boolean {
  return /^\d{6}$/.test(code.trim());
}

/**
 * Recursively strips `undefined` object properties because Cloud Firestore
 * throws on `undefined` field values inside maps and arrays.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        out[key] = stripUndefined(val);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Clamps string fields cleanly without losing meaningful content.
 */
export function clampString(value: string, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.length > maxLength ? value.slice(0, maxLength) : value;
}

/**
 * Human-friendly error mapper for Firebase Authentication error codes.
 */
export function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const fallbackMessage =
    error instanceof Error && error.message
      ? error.message
      : 'Authentication failed. Please try again.';

  switch (code) {
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support for help.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing authentication.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open. Please finish or close it first.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console. Add this app domain under Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Console yet. Enable it under Authentication → Sign-in method.';
    case 'auth/invalid-phone-number':
      return 'Enter a valid phone number including country code (e.g., +91 9876543210 or +1 4155550199).';
    case 'auth/invalid-verification-code':
      return 'Invalid 6-digit OTP code. Please check the code and try again.';
    case 'auth/code-expired':
      return 'This OTP code has expired. Tap Resend OTP to request a new code.';
    case 'auth/captcha-check-failed':
      return 'Security verification (reCAPTCHA) failed. Please refresh and try again.';
    case 'auth/missing-phone-number':
      return 'Enter your phone number with country code first.';
    case 'auth/quota-exceeded':
      return 'SMS quota limit reached for this Firebase project. Please try again later or use Google/Email sign-in.';
    case 'auth/billing-not-enabled':
      return 'Phone SMS requires billing enabled or test phone numbers configured in Firebase Console.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign back in before deleting your account.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    default:
      return fallbackMessage;
  }
}

export interface LegacyUserEntry {
  user?: {
    id?: string;
    email?: string;
  };
}

export interface LegacyLocalBundle {
  matchedLegacyUserIds: string[];
  projects: ProjectRecord[];
  briefs: Brief[];
  conversations: ConversationRecord[];
}

/**
 * Pure selector that identifies which legacy LocalStorage records belong to
 * the newly authenticated Firebase user without ever grabbing another user's data.
 */
export function selectLegacyDataForUser(params: {
  firebaseUid: string;
  firebaseEmail?: string | null;
  legacyUsers: LegacyUserEntry[];
  readItem: (key: string) => string | null;
  keys: {
    projects: string;
    briefs: string;
    conversations: string;
  };
}): LegacyLocalBundle {
  const normalizedEmail = (params.firebaseEmail ?? '').trim().toLowerCase();
  const matchedIds = new Set<string>();

  if (params.firebaseUid) {
    matchedIds.add(params.firebaseUid);
  }

  if (normalizedEmail) {
    for (const entry of params.legacyUsers) {
      const id = entry?.user?.id;
      const email = (entry?.user?.email ?? '').trim().toLowerCase();
      if (id && email && email === normalizedEmail) {
        matchedIds.add(id);
      }
    }
  }

  const projectMap = new Map<string, ProjectRecord>();
  const briefMap = new Map<string, Brief>();
  const conversationMap = new Map<string, ConversationRecord>();

  const parseArray = <T,>(raw: string | null): T[] => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  };

  for (const legacyId of matchedIds) {
    for (const p of parseArray<ProjectRecord>(
      params.readItem(`${params.keys.projects}_${legacyId}`)
    )) {
      if (p?.id && isValidDocumentId(p.id)) {
        const existing = projectMap.get(p.id);
        if (!existing || shouldOverwriteWithLocal(p.updatedAt, existing.updatedAt)) {
          projectMap.set(p.id, p);
        }
      }
    }
    for (const b of parseArray<Brief>(
      params.readItem(`${params.keys.briefs}_${legacyId}`)
    )) {
      if (b?.id && isValidDocumentId(b.id)) {
        const existing = briefMap.get(b.id);
        if (!existing || shouldOverwriteWithLocal(b.updatedAt, existing.updatedAt)) {
          briefMap.set(b.id, b);
        }
      }
    }
    for (const c of parseArray<ConversationRecord>(
      params.readItem(`${params.keys.conversations}_${legacyId}`)
    )) {
      if (c?.id && isValidDocumentId(c.id)) {
        const existing = conversationMap.get(c.id);
        if (!existing || shouldOverwriteWithLocal(c.updatedAt, existing.updatedAt)) {
          conversationMap.set(c.id, c);
        }
      }
    }
  }

  return {
    matchedLegacyUserIds: Array.from(matchedIds),
    projects: Array.from(projectMap.values()),
    briefs: Array.from(briefMap.values()),
    conversations: Array.from(conversationMap.values()),
  };
}

/**
 * Returns true strictly when the local record has a valid timestamp newer than
 * the remote Firestore record (or when the remote record does not exist).
 */
export function shouldOverwriteWithLocal(
  localUpdatedAt: string | undefined,
  remoteUpdatedAt: string | undefined
): boolean {
  if (!remoteUpdatedAt) return true;
  const localMs = localUpdatedAt ? Date.parse(localUpdatedAt) : NaN;
  const remoteMs = Date.parse(remoteUpdatedAt);
  if (Number.isNaN(remoteMs)) return true;
  if (Number.isNaN(localMs)) return false;
  return localMs > remoteMs;
}

/**
 * Pure newest-first sorter by ISO `updatedAt` timestamp with deterministic
 * tie-breaking by `id`. Never mutates the input array and safely handles
 * missing or invalid date strings.
 */
export function sortByUpdatedAtDesc<T extends { id?: string; updatedAt?: string }>(
  items: readonly T[]
): T[] {
  return [...items].sort((a, b) => {
    const aMs = a.updatedAt ? Date.parse(a.updatedAt) : NaN;
    const bMs = b.updatedAt ? Date.parse(b.updatedAt) : NaN;
    const aValid = !Number.isNaN(aMs);
    const bValid = !Number.isNaN(bMs);

    if (aValid && bValid && aMs !== bMs) {
      return bMs - aMs;
    }
    if (aValid && !bValid) return -1;
    if (!aValid && bValid) return 1;

    return (a.id ?? '').localeCompare(b.id ?? '');
  });
}

/**
 * Deduplicates items by `id` (keeping the record with the newest valid
 * `updatedAt` timestamp) and returns them sorted newest-first.
 */
export function dedupeAndSortByUpdatedAt<
  T extends { id: string; updatedAt?: string },
>(items: readonly T[]): T[] {
  const byId = new Map<string, T>();
  for (const item of items) {
    if (!item?.id) continue;
    const existing = byId.get(item.id);
    if (!existing || shouldOverwriteWithLocal(item.updatedAt, existing.updatedAt)) {
      byId.set(item.id, item);
    }
  }
  return sortByUpdatedAtDesc(Array.from(byId.values()));
}

