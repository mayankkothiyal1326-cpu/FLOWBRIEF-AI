import {
  createAuthenticatedPostHandler,
  generateFinalBriefWithGemini,
  validateFinalizePayload,
} from '../_server.js';

export default createAuthenticatedPostHandler(async ({ body }) => {
  const { brief } = validateFinalizePayload(body);
  const finalizedBrief = await generateFinalBriefWithGemini(brief);
  return { brief: finalizedBrief };
});
