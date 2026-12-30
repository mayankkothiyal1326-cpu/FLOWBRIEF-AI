import type { ConversationRecord } from '../types';
import { safeJsonParse } from '../utils/formatters';
import type { IConversationService } from './interfaces';
import { STORAGE_KEYS } from './storageKeys';

function keyFor(userId: string): string {
  return `${STORAGE_KEYS.conversations}_${userId}`;
}

/**
 * Step 1 LocalStorage Conversation History Service.
 * Replace with FirestoreConversationService in Step 2.
 */
export class LocalConversationService implements IConversationService {
  async listConversations(userId: string): Promise<ConversationRecord[]> {
    return safeJsonParse<ConversationRecord[]>(
      localStorage.getItem(keyFor(userId)),
      []
    );
  }

  async saveConversation(
    userId: string,
    conversation: ConversationRecord
  ): Promise<void> {
    const list = await this.listConversations(userId);
    const exists = list.some((item) => item.id === conversation.id);
    const next = exists
      ? list.map((item) => (item.id === conversation.id ? conversation : item))
      : [conversation, ...list];
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
  }

  async renameConversation(
    userId: string,
    conversationId: string,
    title: string
  ): Promise<void> {
    const trimmed = title.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    const list = await this.listConversations(userId);
    const next = list.map((item) =>
      item.id === conversationId
        ? { ...item, title: trimmed, updatedAt: now }
        : item
    );
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
  }

  async deleteConversation(
    userId: string,
    conversationId: string
  ): Promise<void> {
    const list = (await this.listConversations(userId)).filter(
      (item) => item.id !== conversationId
    );
    localStorage.setItem(keyFor(userId), JSON.stringify(list));
  }

  async clearAllConversations(userId: string): Promise<void> {
    localStorage.removeItem(keyFor(userId));
  }
}
