import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAuthForm,
  validateBriefInput,
  computeBriefStatus,
  getChecklistProgress,
  countUnansweredQuestions,
  filterAndSortProjects,
  filterConversations,
  buildMarkdownExport,
} from './briefLogic';
import { MockAIService } from '../services/mockAIService';
import type { ConversationRecord, ProjectRecord } from '../types';

test('validateAuthForm enforces required fields and email format', () => {
  const badSignIn = validateAuthForm('signin', { email: 'not-an-email', password: '' });
  assert.equal(badSignIn.valid, false);
  assert.ok(badSignIn.errors.email);
  assert.ok(badSignIn.errors.password);

  const goodSignUp = validateAuthForm('signup', {
    name: 'Alex Rivera',
    email: 'alex@example.com',
    password: 'password123',
  });
  assert.equal(goodSignUp.valid, true);
  assert.deepEqual(goodSignUp.errors, {});
});

test('validateBriefInput rejects empty or too-short entries', () => {
  const empty = validateBriefInput('', '');
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.title);
  assert.ok(empty.errors.description);

  const ok = validateBriefInput(
    'Client Portal',
    'Build a clean web portal where clients can submit briefs and review milestones.'
  );
  assert.equal(ok.valid, true);
});

test('computeBriefStatus transitions correctly across workflow stages', () => {
  assert.equal(
    computeBriefStatus({
      workflowStep: 'clarify',
      questionsToAskClient: [
        { id: '1', category: 'Scope', question: 'Q?', hint: '', answer: '', status: 'pending' },
      ],
      changeSummaries: [],
    }),
    'Clarification Pending'
  );

  assert.equal(
    computeBriefStatus({
      workflowStep: 'update',
      questionsToAskClient: [
        { id: '1', category: 'Scope', question: 'Q?', hint: '', answer: 'Web only', status: 'answered' },
        { id: '2', category: 'Budget', question: 'B?', hint: '', answer: '', status: 'pending' },
      ],
      changeSummaries: [],
    }),
    'Requirements Updated'
  );

  assert.equal(
    computeBriefStatus({
      workflowStep: 'final',
      questionsToAskClient: [],
      changeSummaries: [],
    }),
    'Final Brief Ready'
  );
});

test('getChecklistProgress computes accurate percentages', () => {
  assert.deepEqual(getChecklistProgress([]), { completed: 0, total: 0, percent: 0 });
  assert.deepEqual(
    getChecklistProgress([
      { id: '1', text: 'A', completed: true, priority: 'High' },
      { id: '2', text: 'B', completed: false, priority: 'Medium' },
      { id: '3', text: 'C', completed: true, priority: 'Low' },
    ]),
    { completed: 2, total: 3, percent: 67 }
  );
});

test('filterAndSortProjects filters by query and sorts reliably', () => {
  const sample: ProjectRecord[] = [
    {
      id: 'p1',
      title: 'Beta Dashboard',
      status: 'Clarification Pending',
      briefId: 'b1',
      createdAt: '2026-01-01T10:00:00Z',
      updatedAt: '2026-01-02T10:00:00Z',
    },
    {
      id: 'p2',
      title: 'Alpha Store',
      status: 'Final Brief Ready',
      briefId: 'b2',
      createdAt: '2026-01-01T10:00:00Z',
      updatedAt: '2026-01-05T10:00:00Z',
    },
  ];

  const byTitle = filterAndSortProjects(sample, '', { field: 'title', direction: 'asc' });
  assert.equal(byTitle[0].title, 'Alpha Store');

  const searched = filterAndSortProjects(sample, 'final', {
    field: 'updatedAt',
    direction: 'desc',
  });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, 'p2');
});

test('filterConversations searches title and message contents', () => {
  const convs: ConversationRecord[] = [
    {
      id: 'c1',
      projectId: 'p1',
      briefId: 'b1',
      title: 'Mobile Habit Tracker',
      messages: [
        { id: 'm1', role: 'user', label: 'Request', content: 'Add daily reminders', timestamp: '2026-01-01T00:00:00Z' },
      ],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
    },
    {
      id: 'c2',
      projectId: 'p2',
      briefId: 'b2',
      title: 'Coffee Shop Store',
      messages: [
        { id: 'm2', role: 'user', label: 'Request', content: 'Sell roasted beans online', timestamp: '2026-01-03T00:00:00Z' },
      ],
      createdAt: '2026-01-03T00:00:00Z',
      updatedAt: '2026-01-03T00:00:00Z',
    },
  ];

  assert.equal(filterConversations(convs, 'reminders').length, 1);
  assert.equal(filterConversations(convs, 'reminders')[0].id, 'c1');
  assert.equal(filterConversations(convs, '')[0].id, 'c2');
});

test('MockAIService preserves original request, keeps unanswered questions pending, and exports valid markdown', async () => {
  const ai = new MockAIService();
  const originalText = 'We need an online store for ceramic mugs with clean checkout.';
  const initial = await ai.analyseRequest(
    { title: 'Ceramic Mug Shop', description: originalText },
    'prj_test'
  );

  assert.equal(initial.originalRequest, originalText);
  assert.equal(initial.isDemoGenerated, true);
  assert.equal(initial.insights.isDemoEstimate, true);
  assert.ok(initial.questionsToAskClient.length >= 3);
  assert.equal(countUnansweredQuestions(initial.questionsToAskClient), initial.questionsToAskClient.length);

  // Answer only the first question
  const partialAnswers = initial.questionsToAskClient.map((q, idx) =>
    idx === 0 ? { ...q, answer: 'Stripe cards and Apple Pay in USD only.' } : q
  );
  const updated = await ai.updateBriefWithAnswers(initial, partialAnswers);

  assert.equal(updated.originalRequest, originalText);
  assert.equal(updated.status, 'Requirements Updated');
  assert.equal(
    countUnansweredQuestions(updated.questionsToAskClient),
    initial.questionsToAskClient.length - 1
  );
  assert.ok(
    updated.confirmedRequirements.some((r) => r.text.includes('Stripe cards and Apple Pay'))
  );

  const finalized = await ai.generateFinalBrief(updated);
  assert.equal(finalized.status, 'Final Brief Ready');
  assert.equal(finalized.originalRequest, originalText);

  const markdown = buildMarkdownExport(finalized);
  assert.ok(markdown.includes('## 1. Confirmed Requirements'));
  assert.ok(markdown.includes('## 2. Unclear Requirements / Missing Details'));
  assert.ok(markdown.includes('## 3. Decisions Still Needed'));
  assert.ok(markdown.includes('## 4. Original Request'));
  assert.ok(markdown.includes('## 5. Deliverables Checklist'));
  assert.ok(markdown.includes('## 6. Questions to Ask the Client'));
  assert.ok(markdown.includes(originalText));
});

test('MockAIService generates distinct project-specific questions and skips already-provided details', async () => {
  const ai = new MockAIService();

  const kitchen = await ai.analyseRequest(
    {
      title: 'Spice Route Cloud Kitchen',
      description: 'We need a website for our cloud kitchen offering home delivery in the city.',
    },
    'prj_kitchen'
  );

  const barber = await ai.analyseRequest(
    {
      title: 'Downtown Barber Shop',
      description: 'A website for our barber shop to attract local clients and manage haircuts.',
    },
    'prj_barber'
  );

  const novel = await ai.analyseRequest(
    {
      title: 'Drone Roof Inspection Log',
      description: 'Keep inspection photos and notes organized for each roof site visit.',
    },
    'prj_novel'
  );

  for (const brief of [kitchen, barber, novel]) {
    assert.ok(
      brief.questionsToAskClient.length >= 3 && brief.questionsToAskClient.length <= 6,
      `Expected 3-6 questions for "${brief.title}", got ${brief.questionsToAskClient.length}`
    );
  }

  const kitchenQs = kitchen.questionsToAskClient.map((q) => q.question.toLowerCase());
  const barberQs = barber.questionsToAskClient.map((q) => q.question.toLowerCase());
  const novelQs = novel.questionsToAskClient.map((q) => q.question.toLowerCase());

  // Questions must differ across project types
  assert.notDeepEqual(kitchenQs, barberQs);
  assert.notDeepEqual(barberQs, novelQs);

  // Domain relevance
  assert.ok(kitchenQs.some((q) => /kitchen|food|order|deliver/.test(q)));
  assert.ok(barberQs.some((q) => /barber|appointment|service|price/.test(q)));
  assert.ok(novelQs.some((q) => /drone|roof|inspection/.test(q)));

  // Anti-repetition: user already mentioned home delivery for cloud kitchen
  assert.ok(
    !kitchenQs.some((q) => q.includes('do you need home delivery, pickup, or both')),
    'Should not re-ask whether home delivery is needed when already stated'
  );
});

test('MockAIService preserves manual confirmed requirements when submitting inline answers', async () => {
  const ai = new MockAIService();
  const initial = await ai.analyseRequest(
    {
      title: 'Corner Barber Studio',
      description: 'Need a simple site for our barber shop.',
    },
    'prj_preserve'
  );

  const withManual = {
    ...initial,
    confirmedRequirements: [
      ...initial.confirmedRequirements,
      {
        id: 'req_manual_1',
        text: 'Must display shop phone number in the footer.',
        priority: 'Low' as const,
        source: 'manual' as const,
      },
    ],
  };

  const answers = withManual.questionsToAskClient.map((q, idx) =>
    idx === 0 ? { ...q, answer: 'Yes, online booking is required.' } : q
  );

  const updated = await ai.updateBriefWithAnswers(withManual, answers);
  assert.ok(
    updated.confirmedRequirements.some((r) => r.id === 'req_manual_1'),
    'Manual confirmed requirement must remain preserved after submitting answers'
  );
  assert.equal(updated.originalRequest, initial.originalRequest);
});

test('buildBriefPdfString generates valid multi-page A4 PDF with cover page and all 6 mandatory sections', async () => {
  const { buildBriefPdfString } = await import('./pdfGenerator');
  const ai = new MockAIService();

  // Short description scenario
  const shortBrief = await ai.analyseRequest(
    {
      title: 'Neighborhood Barber Shop',
      description: 'Simple website for our barber shop with opening hours and services.',
    },
    'prj_pdf_short'
  );

  // Answer first question only, add a manual requirement, mark one deliverable done
  const answered = await ai.updateBriefWithAnswers(
    {
      ...shortBrief,
      confirmedRequirements: [
        ...shortBrief.confirmedRequirements,
        {
          id: 'req_m_pdf',
          text: 'Display walk-in wait policy prominently on the homepage.',
          priority: 'Medium',
          source: 'manual',
        },
      ],
      deliverablesChecklist: shortBrief.deliverablesChecklist.map((d, idx) =>
        idx === 0 ? { ...d, completed: true } : d
      ),
    },
    shortBrief.questionsToAskClient.map((q, idx) =>
      idx === 0 ? { ...q, answer: 'Yes, clients should pick a preferred barber.' } : q
    )
  );

  const pdf = buildBriefPdfString(answered);

  // Valid PDF 1.4 framing & embedded official logo Image XObjects
  assert.ok(pdf.startsWith('%PDF-1.4\n'));
  assert.ok(pdf.endsWith('%%EOF'));
  assert.ok(pdf.includes('/MediaBox [0 0 595.28 841.89]'), 'Expected A4 MediaBox');
  assert.ok(pdf.includes('/ImLogoCream'), 'Expected official logo XObject on cover page');
  assert.ok(pdf.includes('/ImMarkWhite'), 'Expected official mark XObject in headers/footers');
  assert.ok(pdf.includes('/Subtype /Image'), 'Expected embedded raster Image XObject');
  assert.ok(pdf.includes('/Filter /DCTDecode'), 'Expected JPEG DCTDecode filter');

  // Verify xref table offsets point precisely at each object header
  const startXrefMatch = pdf.match(/startxref\n(\d+)\n%%EOF$/);
  assert.ok(startXrefMatch, 'Missing startxref offset');
  const xrefPos = Number(startXrefMatch[1]);
  assert.equal(pdf.slice(xrefPos, xrefPos + 5), 'xref\n');

  const countMatch = pdf.match(/\/Count (\d+)/);
  assert.ok(countMatch, 'Missing /Count');
  const pageCount = Number(countMatch[1]);
  assert.ok(pageCount >= 2, `Expected cover + content pages (>=2), got ${pageCount}`);

  // No empty content streams
  const streamMatches = [...pdf.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)];
  assert.equal(streamMatches.length, pageCount, 'Every page must have a content stream');
  for (const [, lenStr, body] of streamMatches) {
    assert.equal(Number(lenStr), body.length, 'Stream /Length must match exact byte length');
    assert.ok(body.trim().length > 100, 'Content stream must not be blank');
  }

  // Cover page & all mandatory sections present
  for (const expected of [
    'FLOWBRIEF AI',
    'Turn Vague Ideas into Clear Project Briefs.',
    'PROJECT REQUIREMENTS BRIEF',
    'Executive Summary',
    'Confirmed Requirements',
    'Unclear Requirements / Missing Details',
    'Decisions Still Needed',
    'Original Request',
    'Deliverables Checklist',
    'Questions to Ask the Client',
    'Display walk-in wait policy prominently on the homepage.',
    'QUESTION:',
    'CLIENT ANSWER:',
    'Yes, clients should pick a preferred barber.',
    '(Pending)',
  ]) {
    assert.ok(pdf.includes(expected), `PDF missing expected content: ${expected}`);
  }

  // Never hallucinate ANYONE or ANY as placeholder answers
  assert.ok(!pdf.includes('(ANYONE)'));
  assert.ok(!pdf.includes('(ANY)'));
});

test('buildBriefPdfString handles very long original requests and many requirements across multiple pages without empty streams', async () => {
  const { buildBriefPdfString } = await import('./pdfGenerator');
  const ai = new MockAIService();

  const longParagraph =
    'We are launching a multi-city catering and corporate lunch ordering portal where office managers can schedule recurring weekly meals, manage dietary restrictions per employee, upload approved purchase orders, and receive consolidated monthly invoices with department cost codes.';
  const longDescription = Array.from({ length: 22 }, (_, i) => `Paragraph ${i + 1}: ${longParagraph}`).join('\n\n');

  const base = await ai.analyseRequest(
    {
      title: 'Enterprise Multi-City Corporate Catering & Recurring Lunch Portal with Billing Controls',
      description: longDescription,
    },
    'prj_pdf_long'
  );

  const manyRequirements = Array.from({ length: 16 }, (_, i) => ({
    id: `req_bulk_${i}`,
    text: `Requirement ${i + 1}: Support automated menu cutoff reminders and exportable invoice summaries for team ${i + 1}.`,
    priority: (i % 3 === 0 ? 'High' : i % 3 === 1 ? 'Medium' : 'Low') as 'High' | 'Medium' | 'Low',
    source: (i % 2 === 0 ? 'original' : 'manual') as 'original' | 'manual',
  }));

  const pdf = buildBriefPdfString({
    ...base,
    confirmedRequirements: [...base.confirmedRequirements, ...manyRequirements],
  });

  const countMatch = pdf.match(/\/Count (\d+)/);
  assert.ok(countMatch);
  const pageCount = Number(countMatch[1]);
  assert.ok(pageCount >= 4, `Expected long brief to span at least 4 A4 pages, got ${pageCount}`);
  assert.ok(pdf.includes('ORIGINAL REQUEST \\(CONTINUED\\)') || pdf.includes('ORIGINAL REQUEST (CONTINUED)'));
  assert.ok(pdf.includes('Requirement 16:'));
  assert.ok(pdf.includes(`Page ${pageCount} of ${pageCount}`));

  const streamMatches = [...pdf.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)];
  assert.equal(streamMatches.length, pageCount);
  for (const [, lenStr, body] of streamMatches) {
    assert.equal(Number(lenStr), body.length);
    assert.ok(body.trim().length > 100);
  }
});

