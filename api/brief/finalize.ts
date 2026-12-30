import { validateFinalizePayload } from '../../server/briefValidation.ts';
import { generateFinalBriefWithGemini } from '../../server/geminiService.ts';
import { createAuthenticatedPostHandler } from '../_utils.ts';

export default createAuthenticatedPostHandler(async ({ body }) => {
  const { brief } = validateFinalizePayload(body);
  const finalizedBrief = await generateFinalBriefWithGemini(brief);
  return { brief: finalizedBrief };
});
