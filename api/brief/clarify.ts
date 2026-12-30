import {
  createAuthenticatedPostHandler,
  updateBriefWithAnswersWithGemini,
  validateClarifyPayload,
} from '../_server.js';

export default createAuthenticatedPostHandler(async ({ body }) => {
  const { brief, updatedQuestions } = validateClarifyPayload(body);
  const updatedBrief = await updateBriefWithAnswersWithGemini(
    brief,
    updatedQuestions
  );
  return { brief: updatedBrief };
});
