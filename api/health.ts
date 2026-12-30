import { getFirebaseAdminStatus } from '../server/authMiddleware.ts';
import { isGeminiConfigured } from '../server/geminiService.ts';
import {
  applySecurityHeaders,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from './_utils.ts';

export default function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): void {
  applySecurityHeaders(res);

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
    return;
  }

  const authStatus = getFirebaseAdminStatus();
  sendJson(res, 200, {
    ok: true,
    runtime: 'vercel-serverless',
    geminiConfigured: isGeminiConfigured(),
    firebaseAdminProjectId: authStatus.projectId,
    firebaseAdminCredentialMode: authStatus.credentialMode,
    firebaseAdminCredentialsConfigured: authStatus.adminCredentialsConfigured,
    firebaseRevocationCheckEnabled: authStatus.revocationCheckEnabled,
  });
}
