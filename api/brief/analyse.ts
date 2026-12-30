import {
  analyseRequestWithGemini,
  createAuthenticatedPostHandler,
  validateAnalysePayload,
} from '../_server.js';

export default createAuthenticatedPostHandler(async ({ body }) => {
  const { input, projectId } = validateAnalysePayload(body);
  const brief = await analyseRequestWithGemini(input, projectId);
  return { brief };
});
