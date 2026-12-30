import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AuthVerificationError,
  verifyFirebaseBearerToken,
  type AuthenticatedUser,
} from '../server/authMiddleware.ts';
import { ValidationError } from '../server/briefValidation.ts';
import { GeminiServiceError } from '../server/geminiService.ts';

export const MAX_JSON_BODY_BYTES = 256 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const requestBuckets = new Map<string, number[]>();

export interface ServerlessRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
  headers: IncomingMessage['headers'];
}

export interface ServerlessResponse extends ServerResponse {
  status?: (code: number) => ServerlessResponse;
  json?: (payload: unknown) => ServerlessResponse | void;
}

class PayloadError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'PayloadError';
    this.statusCode = statusCode;
  }
}

export function applySecurityHeaders(res: ServerlessResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');
}

export function sendJson(
  res: ServerlessResponse,
  statusCode: number,
  payload: unknown
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function checkServerlessRateLimit(uid: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (requestBuckets.get(uid) ?? []).filter(
    (ts) => ts > windowStart
  );
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestBuckets.set(uid, timestamps);
    return false;
  }
  timestamps.push(now);
  requestBuckets.set(uid, timestamps);
  if (requestBuckets.size > 1000) {
    for (const [key, list] of requestBuckets.entries()) {
      if (list.every((ts) => ts <= windowStart)) {
        requestBuckets.delete(key);
      }
    }
  }
  return true;
}

export async function readJsonBody(
  req: ServerlessRequest,
  maxBytes = MAX_JSON_BODY_BYTES
): Promise<unknown> {
  // Vercel Node.js runtime often pre-parses JSON bodies onto req.body
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        throw new PayloadError(413, 'Request payload is too large.');
      }
      try {
        return JSON.parse(req.body);
      } catch {
        throw new PayloadError(400, 'Invalid JSON in request body.');
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > maxBytes) {
        throw new PayloadError(413, 'Request payload is too large.');
      }
      try {
        return JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new PayloadError(400, 'Invalid JSON in request body.');
      }
    }
    if (typeof req.body === 'object' && req.body !== null) {
      const serializedSize = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
      if (serializedSize > maxBytes) {
        throw new PayloadError(413, 'Request payload is too large.');
      }
      return req.body;
    }
    throw new PayloadError(400, 'Invalid JSON in request body.');
  }

  const contentLength = req.headers['content-length'];
  if (contentLength) {
    const parsedLen = Number(contentLength);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      throw new PayloadError(413, 'Request payload is too large.');
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.byteLength;
    if (totalBytes > maxBytes) {
      throw new PayloadError(413, 'Request payload is too large.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    throw new PayloadError(400, 'Request body must be a JSON object.');
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new PayloadError(400, 'Invalid JSON in request body.');
  }
}

export function handleServerlessError(
  res: ServerlessResponse,
  error: unknown
): void {
  if (error instanceof AuthVerificationError) {
    sendJson(res, error.statusCode, { error: error.message });
    return;
  }
  if (error instanceof PayloadError) {
    sendJson(res, error.statusCode, { error: error.message });
    return;
  }
  if (error instanceof ValidationError) {
    sendJson(res, error.statusCode, { error: error.message });
    return;
  }
  if (error instanceof GeminiServiceError) {
    sendJson(res, error.statusCode, { error: error.message });
    return;
  }
  console.error(
    'Unhandled Vercel AI API error:',
    error instanceof Error ? error.message : String(error)
  );
  sendJson(res, 500, {
    error: 'An unexpected server error occurred while processing your brief.',
  });
}

/**
 * Shared guard wrapper for all POST `/api/brief/*` Vercel serverless functions:
 * - Applies baseline security headers (no wildcard CORS)
 * - Enforces HTTP POST
 * - Verifies Firebase ID token via Firebase Admin
 * - Applies per-UID sliding-window rate limiting
 * - Safely reads and bounds the JSON request body (<= 256 KB)
 */
export function createAuthenticatedPostHandler(
  handler: (params: {
    user: AuthenticatedUser;
    body: unknown;
  }) => Promise<unknown>
) {
  return async function vercelHandler(
    req: ServerlessRequest,
    res: ServerlessResponse
  ): Promise<void> {
    applySecurityHeaders(res);

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
      return;
    }

    try {
      const rawAuth = req.headers.authorization;
      const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
      const user = await verifyFirebaseBearerToken(authHeader);

      if (!checkServerlessRateLimit(user.uid)) {
        sendJson(res, 429, {
          error: 'Too many AI requests. Please wait a minute before trying again.',
        });
        return;
      }

      const body = await readJsonBody(req);
      const result = await handler({ user, body });
      sendJson(res, 200, result);
    } catch (error) {
      handleServerlessError(res, error);
    }
  };
}
