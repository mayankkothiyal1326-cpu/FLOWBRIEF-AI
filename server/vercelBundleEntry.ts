/**
 * Single bundle entry point for Vercel serverless functions (`api/_server.js`).
 * Bundled via `esbuild` (`npm run build:api`) with npm packages kept external so
 * deployed Vercel API routes never depend on relative `.ts` imports
 * pointing outside the `/api` directory.
 */
export {
  AuthVerificationError,
  getFirebaseAdminStatus,
  verifyFirebaseBearerToken,
  type AuthenticatedUser,
} from './authMiddleware.ts';
export {
  ValidationError,
  validateAnalysePayload,
  validateClarifyPayload,
  validateFinalizePayload,
} from './briefValidation.ts';
export {
  GeminiServiceError,
  analyseRequestWithGemini,
  generateFinalBriefWithGemini,
  isGeminiConfigured,
  updateBriefWithAnswersWithGemini,
} from './geminiService.ts';
export {
  applySecurityHeaders,
  createAuthenticatedPostHandler,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../api/_utils.ts';
