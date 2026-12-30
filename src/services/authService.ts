import {
  createUserWithEmailAndPassword,
  deleteUser,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
  type ConfirmationResult,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import type { DemoUser } from '../types';
import {
  isValidOtpCode,
  mapFirebaseAuthError,
  normalizePhoneNumber,
} from '../utils/firebaseHelpers';
import { auth } from './firebase';
import {
  deleteAllUserFirestoreData,
  getUserProfile,
  updateUserDisplayName,
  upsertUserProfile,
} from './firestoreService';
import type { AuthCredentials, IAuthService, SignUpPayload } from './interfaces';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let recaptchaVerifier: RecaptchaVerifier | null = null;
let recaptchaContainerId: string | null = null;
let pendingConfirmation: ConfirmationResult | null = null;

function deriveDisplayName(fbUser: User, preferredName?: string): string {
  const trimmed = preferredName?.trim();
  if (trimmed) return trimmed;
  if (fbUser.displayName?.trim()) return fbUser.displayName.trim();
  if (fbUser.email) {
    const localPart = fbUser.email.split('@')[0]?.replace(/[._-]+/g, ' ').trim();
    if (localPart) return localPart;
  }
  if (fbUser.phoneNumber) {
    return fbUser.phoneNumber;
  }
  return 'FLOWBRIEF User';
}

function mapFirebaseUser(
  fbUser: User,
  overrides?: { name?: string; createdAt?: string; isNewUser?: boolean }
): DemoUser {
  const createdAt =
    overrides?.createdAt ||
    (fbUser.metadata.creationTime
      ? new Date(fbUser.metadata.creationTime).toISOString()
      : new Date().toISOString());

  return {
    id: fbUser.uid,
    name: deriveDisplayName(fbUser, overrides?.name),
    email: fbUser.email ?? '',
    phoneNumber: fbUser.phoneNumber ?? undefined,
    photoURL: fbUser.photoURL ?? undefined,
    providers: fbUser.providerData.map((p) => p.providerId),
    createdAt,
    isDemo: false,
    isNewUser: Boolean(overrides?.isNewUser),
  };
}

async function syncUserProfileToFirestore(
  fbUser: User,
  preferredName?: string,
  isNewUserHint = false
): Promise<DemoUser> {
  const mapped = mapFirebaseUser(fbUser, {
    name: preferredName,
    isNewUser: isNewUserHint,
  });

  try {
    const existing = await getUserProfile(fbUser.uid);
    const displayName =
      preferredName?.trim() ||
      existing?.displayName ||
      mapped.name;

    const saved = await upsertUserProfile({
      uid: fbUser.uid,
      displayName,
      email: fbUser.email ?? existing?.email ?? '',
      phoneNumber: fbUser.phoneNumber ?? existing?.phoneNumber,
      photoURL: fbUser.photoURL ?? existing?.photoURL,
      providers: fbUser.providerData.map((p) => p.providerId),
      createdAt: existing?.createdAt ?? mapped.createdAt,
    });

    return {
      ...mapped,
      name: saved.displayName,
      email: saved.email,
      phoneNumber: saved.phoneNumber,
      photoURL: saved.photoURL,
      providers: saved.providers,
      createdAt: saved.createdAt,
      isNewUser: !existing || isNewUserHint,
    };
  } catch (err) {
    // Allow auth session to proceed even if Firestore rules/DB are not yet set up
    console.warn('Could not sync user profile to Firestore:', err);
    return mapped;
  }
}

export function clearRecaptcha(): void {
  if (recaptchaVerifier) {
    try {
      recaptchaVerifier.clear();
    } catch {
      // ignore if DOM container already unmounted
    }
    recaptchaVerifier = null;
    recaptchaContainerId = null;
  }
}

function getOrCreateRecaptcha(containerId: string): RecaptchaVerifier {
  if (recaptchaVerifier && recaptchaContainerId === containerId) {
    return recaptchaVerifier;
  }
  clearRecaptcha();
  const container = document.getElementById(containerId);
  if (!container) {
    throw new Error('reCAPTCHA container is not ready. Please try again.');
  }
  recaptchaVerifier = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
    callback: () => {
      // reCAPTCHA solved automatically
    },
    'expired-callback': () => {
      clearRecaptcha();
    },
  });
  recaptchaContainerId = containerId;
  return recaptchaVerifier;
}

export function subscribeToAuthState(
  callback: (user: DemoUser | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser) {
      callback(null);
      return;
    }
    const synced = await syncUserProfileToFirestore(fbUser);
    callback(synced);
  });
}

export class FirebaseAuthService implements IAuthService {
  async getCurrentUser(): Promise<DemoUser | null> {
    const fbUser = auth.currentUser;
    if (!fbUser) return null;
    return syncUserProfileToFirestore(fbUser);
  }

  async signIn(credentials: AuthCredentials): Promise<DemoUser> {
    try {
      const result = await signInWithEmailAndPassword(
        auth,
        credentials.email.trim(),
        credentials.password
      );
      return await syncUserProfileToFirestore(result.user, undefined, false);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }

  async signUp(payload: SignUpPayload): Promise<DemoUser> {
    try {
      const trimmedName = payload.name.trim();
      const result = await createUserWithEmailAndPassword(
        auth,
        payload.email.trim(),
        payload.password
      );
      if (trimmedName) {
        await firebaseUpdateProfile(result.user, { displayName: trimmedName });
      }
      return await syncUserProfileToFirestore(result.user, trimmedName, true);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }

  async signInWithGoogle(): Promise<DemoUser> {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const isNew =
        result.user.metadata.creationTime === result.user.metadata.lastSignInTime;
      return await syncUserProfileToFirestore(
        result.user,
        result.user.displayName ?? undefined,
        isNew
      );
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }

  async sendPhoneOtp(
    rawPhoneNumber: string,
    recaptchaContainer = 'firebase-recaptcha-container'
  ): Promise<{ normalizedPhone: string }> {
    const normalizedPhone = normalizePhoneNumber(rawPhoneNumber);
    if (!normalizedPhone) {
      throw new Error(
        'Enter a valid phone number including country code (e.g., +91 9876543210 or +1 4155550199).'
      );
    }
    try {
      // Reset verifier on resend/retry so expired tokens never block subsequent requests
      clearRecaptcha();
      const verifier = getOrCreateRecaptcha(recaptchaContainer);
      await verifier.render();
      pendingConfirmation = await signInWithPhoneNumber(
        auth,
        normalizedPhone,
        verifier
      );
      return { normalizedPhone };
    } catch (error) {
      clearRecaptcha();
      throw new Error(mapFirebaseAuthError(error));
    }
  }

  async verifyPhoneOtp(otpCode: string, displayName?: string): Promise<DemoUser> {
    if (!isValidOtpCode(otpCode)) {
      throw new Error('Enter the 6-digit OTP code sent to your phone.');
    }
    if (!pendingConfirmation) {
      throw new Error('Your OTP session expired. Please request a new code.');
    }
    try {
      const result = await pendingConfirmation.confirm(otpCode.trim());
      pendingConfirmation = null;
      clearRecaptcha();
      const trimmedName = displayName?.trim();
      if (trimmedName && !result.user.displayName) {
        await firebaseUpdateProfile(result.user, { displayName: trimmedName });
      }
      const isNew =
        result.user.metadata.creationTime === result.user.metadata.lastSignInTime;
      return await syncUserProfileToFirestore(
        result.user,
        trimmedName || result.user.displayName || undefined,
        isNew
      );
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }

  resetPhoneOtpSession(): void {
    pendingConfirmation = null;
    clearRecaptcha();
  }

  async signOut(): Promise<void> {
    pendingConfirmation = null;
    clearRecaptcha();
    try {
      await firebaseSignOut(auth);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return {
        message:
          'Password reset email sent. Check your inbox (and spam folder) for the reset link.',
      };
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }

  async updateProfile(
    userId: string,
    updates: { name: string }
  ): Promise<DemoUser> {
    const current = auth.currentUser;
    if (!current || current.uid !== userId) {
      throw new Error('You must be signed in to update your profile.');
    }
    try {
      const trimmedName = updates.name.trim();
      await firebaseUpdateProfile(current, { displayName: trimmedName });
      await updateUserDisplayName(userId, trimmedName);
      return await syncUserProfileToFirestore(current, trimmedName, false);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }

  async deleteAccount(userId: string): Promise<void> {
    const current = auth.currentUser;
    if (!current || current.uid !== userId) {
      throw new Error('You must be signed in to delete your account.');
    }
    try {
      await deleteAllUserFirestoreData(userId);
      await deleteUser(current);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  }
}

export const firebaseAuthService = new FirebaseAuthService();
