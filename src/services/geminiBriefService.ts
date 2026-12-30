import type {
  Brief,
  ClarificationQuestion,
  CreateBriefInput,
} from '../types';
import { auth } from './firebase';
import type { IAIService } from './interfaces';

interface ApiBriefResponse {
  brief: Brief;
}

interface ApiErrorResponse {
  error?: string;
}

async function getIdTokenOrThrow(forceRefresh = false): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to generate or update project briefs with Gemini AI.');
  }
  return currentUser.getIdToken(forceRefresh);
}

async function postBriefApi(
  endpoint: '/api/brief/analyse' | '/api/brief/clarify' | '/api/brief/finalize',
  payload: unknown
): Promise<Brief> {
  const send = async (forceRefresh: boolean): Promise<Response> => {
    const idToken = await getIdTokenOrThrow(forceRefresh);
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
  };

  let response = await send(false);
  // If an ID token expired between client check and server verification, refresh once.
  if (response.status === 401 && auth.currentUser) {
    response = await send(true);
  }

  let data: ApiBriefResponse & ApiErrorResponse;
  try {
    data = (await response.json()) as ApiBriefResponse & ApiErrorResponse;
  } catch {
    throw new Error(
      response.ok
        ? 'Received an unexpected response from the AI server. Please try again.'
        : `AI request failed (${response.status}). Please try again.`
    );
  }

  if (!response.ok) {
    throw new Error(
      data?.error || `AI request failed (${response.status}). Please try again.`
    );
  }

  if (!data?.brief || typeof data.brief.id !== 'string') {
    throw new Error('The AI server returned an incomplete brief response.');
  }

  return data.brief;
}

/**
 * Production Gemini AI adapter communicating strictly with the authenticated
 * server-side proxy endpoints (`/api/brief/*`). Never exposes API keys to the
 * browser and never falls back silently to mock/heuristic outputs.
 */
export class GeminiBriefService implements IAIService {
  readonly isPrototype = false;
  readonly providerLabel = 'Gemini AI (Server Proxy)';

  async analyseRequest(input: CreateBriefInput, projectId: string): Promise<Brief> {
    return postBriefApi('/api/brief/analyse', {
      title: input.title,
      description: input.description,
      projectId,
    });
  }

  async updateBriefWithAnswers(
    brief: Brief,
    updatedQuestions: ClarificationQuestion[]
  ): Promise<Brief> {
    return postBriefApi('/api/brief/clarify', {
      brief,
      updatedQuestions,
    });
  }

  async generateFinalBrief(brief: Brief): Promise<Brief> {
    return postBriefApi('/api/brief/finalize', {
      brief,
    });
  }
}
