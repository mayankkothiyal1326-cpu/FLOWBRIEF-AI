import { validateClarifyPayload } from '../../server/briefValidation.ts';
import { updateBriefWithAnswersWithGemini } from '../../server/geminiService.ts';
import { createAuthenticatedPostHandler } from '../_utils.ts';

export default createAuthenticatedPostHandler(async ({ body }) => {
  const { brief, updatedQuestions } = validateClarifyPayload(body);
  const updatedBrief = await updateBriefWithAnswersWithGemini(
    brief,
    updatedQuestions
  );
  return { brief: updatedBrief };
});
