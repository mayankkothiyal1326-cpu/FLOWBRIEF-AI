import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyClarificationMerge,
  applyFinalizeMerge,
  buildBriefFromAnalysis,
  validateAnalysePayload,
  validateClarifyPayload,
  validateFinalizePayload,
  ValidationError,
} from './briefValidation.ts';
import type { Brief } from '../src/types/index.ts';

function makeSampleBrief(): Brief {
  return buildBriefFromAnalysis(
    {
      title: 'Cloud Kitchen Portal',
      description:
        'Customers should browse our daily menu and place direct lunch orders with pickup or delivery.',
    },
    'prj_test_001',
    {
      projectSummary: 'A direct lunch ordering site for a cloud kitchen.',
      estimatedComplexity: 'Medium',
      complexityRationale: 'Includes menu browsing and pickup/delivery order flow.',
      potentialRisks: ['Unclear delivery zones could delay orders.'],
      functionalRequirements: ['Browse daily menu', 'Place lunch orders'],
      nonFunctionalRequirements: ['Fast mobile ordering'],
      confirmedRequirements: [
        { text: 'Customers browse the daily menu.', priority: 'High' },
        { text: 'Support pickup and delivery lunch orders.', priority: 'High' },
      ],
      unclearRequirements: [
        { text: 'Payment methods are not yet specified.', priority: 'High' },
        { text: 'Target launch timeline is not yet confirmed.', priority: 'Medium' },
      ],
      decisionsStillNeeded: [
        { text: 'Choose online payments vs cash on delivery.', priority: 'High' },
      ],
      deliverablesChecklist: [
        { text: 'Menu page wireframe', priority: 'High' },
        { text: 'Order confirmation screen', priority: 'Medium' },
      ],
      questionsToAskClient: [
        {
          category: 'Payments',
          question: 'How should customers pay for orders?',
          hint: 'Card, UPI, or cash on delivery',
          derivedRequirementPrefix: 'Payment method',
        },
        {
          category: 'Delivery Radius',
          question: 'Which neighborhoods do you deliver to?',
          hint: 'e.g., within 5 km',
          derivedRequirementPrefix: 'Delivery zone',
        },
      ],
    },
    '2026-12-30T01:00:00.000Z'
  );
}

test('validateAnalysePayload accepts valid input and rejects short/invalid payloads', () => {
  const valid = validateAnalysePayload({
    title: 'Barber Shop Booking',
    description: 'Customers need online haircut appointments and barber selection.',
    projectId: 'prj_barber_1',
  });
  assert.equal(valid.projectId, 'prj_barber_1');
  assert.equal(valid.input.title, 'Barber Shop Booking');

  assert.throws(
    () =>
      validateAnalysePayload({
        title: 'Hi',
        description: 'Customers need online haircut appointments.',
        projectId: 'prj_1',
      }),
    ValidationError
  );

  assert.throws(
    () =>
      validateAnalysePayload({
        title: 'Valid Title',
        description: 'Too short',
        projectId: 'prj_1',
      }),
    ValidationError
  );

  assert.throws(
    () =>
      validateAnalysePayload({
        title: 'Valid Title',
        description: 'A long enough project description for validation.',
        projectId: '../bad/id',
      }),
    ValidationError
  );
});

test('buildBriefFromAnalysis preserves originalRequest verbatim and clears demo flags', () => {
  const rawDesc =
    'Exact user wording: build a tiffin subscription portal for office lunches!';
  const brief = buildBriefFromAnalysis(
    { title: 'Tiffin Hub', description: rawDesc },
    'prj_tiffin_1',
    {
      projectSummary: 'Summary',
      estimatedComplexity: 'Low',
      complexityRationale: 'Simple MVP.',
      potentialRisks: ['Risk'],
      functionalRequirements: ['Subscribe'],
      nonFunctionalRequirements: ['Mobile friendly'],
      confirmedRequirements: [{ text: 'Office lunch subscriptions.', priority: 'High' }],
      unclearRequirements: [],
      decisionsStillNeeded: [],
      deliverablesChecklist: [],
      questionsToAskClient: [
        {
          category: 'Meals',
          question: 'Veg only or mixed?',
          hint: 'e.g., veg and non-veg',
          derivedRequirementPrefix: 'Meal types',
        },
      ],
    },
    '2026-12-30T01:00:00.000Z'
  );

  assert.equal(brief.originalRequest, rawDesc);
  assert.equal(brief.isDemoGenerated, false);
  assert.equal(brief.insights.isDemoEstimate, false);
  assert.equal(brief.status, 'Clarification Pending');
  assert.equal(brief.questionsToAskClient[0].status, 'pending');
});

test('applyClarificationMerge preserves originalRequest, manual edits, pending decisions, and checklist state', () => {
  const base = makeSampleBrief();
  base.confirmedRequirements.push({
    id: 'req_manual_1',
    text: 'Manually added: Support corporate invoice receipts.',
    priority: 'High',
    source: 'manual',
  });
  base.deliverablesChecklist[0].completed = true;

  const paymentQ = base.questionsToAskClient[0];
  const deliveryQ = base.questionsToAskClient[1];
  const paymentUnclear = base.unclearRequirements[0];
  const timelineUnclear = base.unclearRequirements[1];

  const updated = applyClarificationMerge(
    base,
    [
      { ...paymentQ, answer: 'Accept UPI and credit cards online.' },
      { ...deliveryQ, answer: '' },
    ],
    {
      requirementUpdates: [
        {
          questionId: paymentQ.id,
          text: 'Payments: Accept UPI and credit cards online at checkout.',
          priority: 'High',
        },
      ],
      resolvedUnclearIds: [paymentUnclear.id, 'nonexistent_id'],
      changeSummaryNotes: ['Updated payment requirement from client answer.'],
    },
    '2026-12-30T02:00:00.000Z'
  );

  // Original request preserved verbatim
  assert.equal(updated.originalRequest, base.originalRequest);
  // Manual edit preserved intact
  assert.ok(
    updated.confirmedRequirements.some(
      (r) =>
        r.id === 'req_manual_1' &&
        r.source === 'manual' &&
        r.text === 'Manually added: Support corporate invoice receipts.'
    )
  );
  // Pending decision preserved intact
  assert.deepEqual(updated.decisionsStillNeeded, base.decisionsStillNeeded);
  // Checklist completion state preserved intact
  assert.equal(updated.deliverablesChecklist[0].completed, true);
  // Answered question added as clarification requirement; unanswered stays pending
  assert.ok(
    updated.confirmedRequirements.some(
      (r) =>
        r.relatedQuestionId === paymentQ.id &&
        r.text.includes('UPI and credit cards')
    )
  );
  assert.equal(updated.questionsToAskClient[0].status, 'answered');
  assert.equal(updated.questionsToAskClient[1].status, 'pending');
  // Only matched unclear item marked resolved
  assert.equal(
    updated.unclearRequirements.find((u) => u.id === paymentUnclear.id)?.resolved,
    true
  );
  assert.equal(
    updated.unclearRequirements.find((u) => u.id === timelineUnclear.id)?.resolved,
    false
  );
  assert.equal(updated.status, 'Requirements Updated');
});

test('applyFinalizeMerge preserves every existing section verbatim and marks Final Brief Ready', () => {
  const base = makeSampleBrief();
  base.confirmedRequirements.push({
    id: 'req_manual_keep',
    text: 'Keep this manual requirement untouched.',
    priority: 'Medium',
    source: 'manual',
  });

  const finalized = applyFinalizeMerge(
    base,
    {
      finalBriefNotes:
        'Executive summary covering confirmed scope and 2 pending client questions.',
      changeSummaryDescription: 'Final brief generated via Gemini AI.',
    },
    '2026-12-30T03:00:00.000Z'
  );

  assert.equal(finalized.originalRequest, base.originalRequest);
  assert.deepEqual(finalized.confirmedRequirements, base.confirmedRequirements);
  assert.deepEqual(finalized.unclearRequirements, base.unclearRequirements);
  assert.deepEqual(finalized.decisionsStillNeeded, base.decisionsStillNeeded);
  assert.deepEqual(finalized.deliverablesChecklist, base.deliverablesChecklist);
  assert.deepEqual(finalized.questionsToAskClient, base.questionsToAskClient);
  assert.equal(finalized.status, 'Final Brief Ready');
  assert.equal(finalized.workflowStep, 'final');
  assert.equal(finalized.changeSummaries[0].type, 'finalized');
});

test('validateClarifyPayload and validateFinalizePayload reject invalid brief payloads', () => {
  const base = makeSampleBrief();
  const validClarify = validateClarifyPayload({
    brief: base,
    updatedQuestions: base.questionsToAskClient,
  });
  assert.equal(validClarify.brief.id, base.id);

  const validFinalize = validateFinalizePayload({ brief: base });
  assert.equal(validFinalize.brief.projectId, base.projectId);

  assert.throws(
    () => validateClarifyPayload({ brief: { ...base, originalRequest: '' }, updatedQuestions: [] }),
    ValidationError
  );
  assert.throws(() => validateFinalizePayload({ brief: null }), ValidationError);
});
