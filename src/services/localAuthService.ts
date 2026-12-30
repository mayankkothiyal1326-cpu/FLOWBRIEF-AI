import type { DemoUser } from '../types';
import { generateId, safeJsonParse } from '../utils/formatters';
import type { AuthCredentials, IAuthService, SignUpPayload } from './interfaces';
import { STORAGE_KEYS } from './storageKeys';

interface StoredUserRecord {
  user: DemoUser;
  passwordHash: string; // Simple local demo obfuscation — never used in production
}

function demoHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return `demo_${Math.abs(hash).toString(36)}`;
}

function readUsers(): StoredUserRecord[] {
  return safeJsonParse<StoredUserRecord[]>(
    localStorage.getItem(STORAGE_KEYS.users),
    []
  );
}

function writeUsers(users: StoredUserRecord[]): void {
  localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(users));
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Step 1 Local Demo Authentication Service.
 * Clearly scoped to browser LocalStorage. Replace with Firebase Auth in Step 2.
 */
export class LocalAuthService implements IAuthService {
  async getCurrentUser(): Promise<DemoUser | null> {
    const session = safeJsonParse<DemoUser | null>(
      localStorage.getItem(STORAGE_KEYS.session),
      null
    );
    return session;
  }

  async signIn(credentials: AuthCredentials): Promise<DemoUser> {
    await wait(350);
    const email = credentials.email.trim().toLowerCase();
    const users = readUsers();
    const existing = users.find((entry) => entry.user.email === email);

    if (!existing) {
      throw new Error(
        'No local demo account found for this email. Switch to Create Account to set one up.'
      );
    }

    if (existing.passwordHash !== demoHash(credentials.password)) {
      throw new Error('Incorrect password for this local demo account.');
    }

    const updatedUser: DemoUser = { ...existing.user, isNewUser: false };
    const updatedUsers = users.map((entry) =>
      entry.user.id === updatedUser.id ? { ...entry, user: updatedUser } : entry
    );
    writeUsers(updatedUsers);
    localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(updatedUser));
    return updatedUser;
  }

  async signUp(payload: SignUpPayload): Promise<DemoUser> {
    await wait(400);
    const email = payload.email.trim().toLowerCase();
    const users = readUsers();

    if (users.some((entry) => entry.user.email === email)) {
      throw new Error(
        'A local demo account with this email already exists. Please sign in instead.'
      );
    }

    const user: DemoUser = {
      id: generateId('usr'),
      name: payload.name.trim(),
      email,
      createdAt: new Date().toISOString(),
      isDemo: true,
      isNewUser: true,
    };

    users.push({ user, passwordHash: demoHash(payload.password) });
    writeUsers(users);
    localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(user));
    return user;
  }

  async signOut(): Promise<void> {
    await wait(150);
    localStorage.removeItem(STORAGE_KEYS.session);
  }

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    await wait(300);
    const normalized = email.trim().toLowerCase();
    const exists = readUsers().some((entry) => entry.user.email === normalized);
    if (!exists) {
      throw new Error(
        'No local demo account matches that email. No reset email can be sent in Step 1 prototype mode.'
      );
    }
    return {
      message:
        'Demo mode: Email delivery is disabled in Step 1. Your local account exists on this device and will use real Firebase reset emails in Step 2.',
    };
  }

  async updateProfile(userId: string, updates: { name: string }): Promise<DemoUser> {
    await wait(180);
    const users = readUsers();
    const index = users.findIndex((entry) => entry.user.id === userId);
    if (index === -1) {
      throw new Error('Local demo account could not be found.');
    }
    const updatedUser: DemoUser = {
      ...users[index].user,
      name: updates.name.trim(),
    };
    users[index] = { ...users[index], user: updatedUser };
    writeUsers(users);
    localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(updatedUser));
    return updatedUser;
  }

  async deleteAccount(userId: string): Promise<void> {
    await wait(250);
    const users = readUsers().filter((entry) => entry.user.id !== userId);
    writeUsers(users);
    localStorage.removeItem(STORAGE_KEYS.session);
    localStorage.removeItem(`${STORAGE_KEYS.projects}_${userId}`);
    localStorage.removeItem(`${STORAGE_KEYS.briefs}_${userId}`);
    localStorage.removeItem(`${STORAGE_KEYS.conversations}_${userId}`);
    localStorage.removeItem(`${STORAGE_KEYS.onboardingDone}_${userId}`);
  }
}
