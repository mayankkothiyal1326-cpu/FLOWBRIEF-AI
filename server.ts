import 'dotenv/config';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getFirebaseAdminStatus,
  requireFirebaseAuth,
  type AuthenticatedRequest,
} from './server/authMiddleware.ts';
import {
  ValidationError,
  validateAnalysePayload,
  validateClarifyPayload,
  validateFinalizePayload,
} from './server/briefValidation.ts';
import {
  analyseRequestWithGemini,
  GeminiServiceError,
  generateFinalBriefWithGemini,
  isGeminiConfigured,
  updateBriefWithAnswersWithGemini,
} from './server/geminiService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Lightweight per-user in-memory sliding-window rate limiter for AI routes.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const requestBuckets = new Map<string, number[]>();

function checkRateLimit(uid: string): boolean {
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
  // Periodically prune stale buckets if map grows large
  if (requestBuckets.size > 1000) {
    for (const [key, list] of requestBuckets.entries()) {
      if (list.every((ts) => ts <= windowStart)) {
        requestBuckets.delete(key);
      }
    }
  }
  return true;
}

function enforceRateLimit(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const uid = req.authUser?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!checkRateLimit(uid)) {
    res.status(429).json({
      error: 'Too many AI requests. Please wait a minute before trying again.',
    });
    return;
  }
  next();
}

function handleApiError(res: Response, error: unknown): void {
  if (error instanceof ValidationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof GeminiServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  console.error(
    'Unhandled AI API error:',
    error instanceof Error ? error.message : String(error)
  );
  res.status(500).json({
    error: 'An unexpected server error occurred while processing your brief.',
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Baseline security headers compatible with AI Studio iframe hosting
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '256kb' }));

  // Handle malformed JSON request bodies cleanly
  app.use(
    (err: unknown, _req: Request, res: Response, next: NextFunction): void => {
      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: unknown }).type === 'entity.parse.failed'
      ) {
        res.status(400).json({ error: 'Invalid JSON in request body.' });
        return;
      }
      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: unknown }).type === 'entity.too.large'
      ) {
        res.status(413).json({ error: 'Request payload is too large.' });
        return;
      }
      next(err);
    }
  );

  // Non-sensitive readiness check endpoint (never leaks keys or secrets)
  app.get('/api/health', (_req, res) => {
    const authStatus = getFirebaseAdminStatus();
    res.json({
      ok: true,
      geminiConfigured: isGeminiConfigured(),
      firebaseAdminProjectId: authStatus.projectId,
      firebaseAdminCredentialMode: authStatus.credentialMode,
      firebaseAdminCredentialsConfigured: authStatus.adminCredentialsConfigured,
      firebaseRevocationCheckEnabled: authStatus.revocationCheckEnabled,
    });
  });

  // Protected Gemini AI API routes (Firebase Auth ID token required)
  app.post(
    '/api/brief/analyse',
    requireFirebaseAuth,
    enforceRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { input, projectId } = validateAnalysePayload(req.body);
        const brief = await analyseRequestWithGemini(input, projectId);
        res.json({ brief });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  app.post(
    '/api/brief/clarify',
    requireFirebaseAuth,
    enforceRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { brief, updatedQuestions } = validateClarifyPayload(req.body);
        const updatedBrief = await updateBriefWithAnswersWithGemini(
          brief,
          updatedQuestions
        );
        res.json({ brief: updatedBrief });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  app.post(
    '/api/brief/finalize',
    requireFirebaseAuth,
    enforceRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { brief } = validateFinalizePayload(req.body);
        const finalizedBrief = await generateFinalBriefWithGemini(brief);
        res.json({ brief: finalizedBrief });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  // Return clean JSON 404 for unknown /api/* routes instead of SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
        return;
      }
      res.status(503).send('Application build not found. Run npm run build first.');
    });
  }

  const server = app.listen(PORT, HOST, () => {
    const authStatus = getFirebaseAdminStatus();
    console.log(
      `FLOWBRIEF AI server running on http://${HOST}:${PORT} (${IS_PRODUCTION ? 'production' : 'development'}) | geminiConfigured=${isGeminiConfigured()} | firebaseAuthMode=${authStatus.credentialMode}`
    );
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start FLOWBRIEF AI server:', err);
  process.exit(1);
});
