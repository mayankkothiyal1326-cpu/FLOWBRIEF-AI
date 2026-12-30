import { validateAnalysePayload } from '../../server/briefValidation.ts';
import { analyseRequestWithGemini } from '../../server/geminiService.ts';
import { createAuthenticatedPostHandler } from '../_utils.ts';

export default createAuthenticatedPostHandler(async ({ body }) => {
  const { input, projectId } = validateAnalysePayload(body);
  const brief = await analyseRequestWithGemini(input, projectId);
  return { brief };
});
