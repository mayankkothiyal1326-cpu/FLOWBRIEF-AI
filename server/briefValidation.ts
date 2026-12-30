import { randomUUID } from 'node:crypto';
import type {
  Brief,
  BriefStatus,
  ChangeSummaryEntry,
  ChecklistItem,
  ClarificationQuestion,
  ComplexityLevel,
  CreateBriefInput,
  DecisionItem,
  Priority,
  RequirementItem,
  UnclearItem,
} from '../src/types/index.ts';

export const SERVER_LIMITS = {
  maxTitleLength: 200,
  minTitleLength: 3,
  maxDescriptionLength: 20000,
  minDescriptionLength: 15,
  maxItemTextLength: 1500,
  maxNotesLength: 20000,
  maxArrayItems: 100,
  maxIdLength: 128,
} as const;

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export class ValidationError extends Error {
  readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export interface GeminiAnalysisOutput {
  projectSummary: string;
  estimatedComplexity: string;
  complexityRationale: string;
  potentialRisks: string[];
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  confirmedRequirements: Array<{ text: string; priority: string }>;
  unclearRequirements: Array<{ text: string; priority: string }>;
  decisionsStillNeeded: Array<{ text: string; priority: string }>;
  deliverablesChecklist: Array<{ text: string; priority: string }>;
  questionsToAskClient: Array<{
    category: string;
    question: string;
    hint: string;
    derivedRequirementPrefix: string;
  }>;
}

export interface GeminiClarifyOutput {
  requirementUpdates: Array<{
    questionId: string;
    text: string;
    priority: string;
  }>;
  resolvedUnclearIds: string[];
  changeSummaryNotes: string[];
}

export interface GeminiFinalizeOutput {
  finalBriefNotes: string;
  changeSummaryDescription: string;
}

function makeServerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function normalizePriority(value: unknown, fallback: Priority = 'Medium'): Priority {
  if (value === 'High' || value === 'Medium' || value === 'Low') return value;
  const lower = typeof value === 'string' ? value.toLowerCase() : '';
  if (lower.includes('high')) return 'High';
  if (lower.includes('low')) return 'Low';
  return fallback;
}

function normalizeComplexity(value: unknown): ComplexityLevel {
  if (value === 'Low' || value === 'Medium' || value === 'High') return value;
  const lower = typeof value === 'string' ? value.toLowerCase() : '';
  if (lower.includes('high')) return 'High';
  if (lower.includes('low')) return 'Low';
  return 'Medium';
}

function isSafeId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= SERVER_LIMITS.maxIdLength &&
    SAFE_ID_PATTERN.test(value)
  );
}

export function computeBriefStatusServer(brief: Brief): BriefStatus {
  if (brief.workflowStep === 'final' && brief.status === 'Final Brief Ready') {
    return 'Final Brief Ready';
  }
  const hasAnswered = brief.questionsToAskClient.some(
    (q) => q.status === 'answered' && q.answer.trim().length > 0
  );
  const allAnswered =
    brief.questionsToAskClient.length > 0 &&
    brief.questionsToAskClient.every(
      (q) => q.status === 'answered' && q.answer.trim().length > 0
    );

  if (brief.workflowStep === 'update' && (hasAnswered || allAnswered)) {
    return 'Requirements Updated';
  }
  if (brief.questionsToAskClient.some((q) => q.status === 'pending')) {
    return 'Clarification Pending';
  }
  return 'Initial Analysis';
}

function sanitizeStringArray(value: unknown, maxItems = 25, maxLen = 500): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => clampText(item, maxLen))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

function validateQuestionArray(raw: unknown): ClarificationQuestion[] {
  if (!Array.isArray(raw)) {
    throw new ValidationError('questionsToAskClient must be an array.');
  }
  if (raw.length > SERVER_LIMITS.maxArrayItems) {
    throw new ValidationError('Too many clarification questions.');
  }
  return raw.map((item, idx) => {
    if (!isPlainObject(item)) {
      throw new ValidationError(`Invalid question entry at index ${idx}.`);
    }
    const id = isSafeId(item.id) ? item.id : makeServerId('q');
    const answer = clampText(item.answer, SERVER_LIMITS.maxItemTextLength);
    return {
      id,
      category: clampText(item.category, 120) || 'General',
      question: clampText(item.question, 600),
      hint: clampText(item.hint, 400),
      answer,
      status: answer.length > 0 ? 'answered' : 'pending',
      ...(typeof item.derivedRequirementPrefix === 'string' &&
      item.derivedRequirementPrefix.trim()
        ? { derivedRequirementPrefix: clampText(item.derivedRequirementPrefix, 120) }
        : {}),
    };
  });
}

function validateBriefObject(raw: unknown): Brief {
  if (!isPlainObject(raw)) {
    throw new ValidationError('A valid brief object is required.');
  }
  if (!isSafeId(raw.id)) {
    throw new ValidationError('Brief id is missing or invalid.');
  }
  if (!isSafeId(raw.projectId)) {
    throw new ValidationError('Brief projectId is missing or invalid.');
  }
  const title = clampText(raw.title, SERVER_LIMITS.maxTitleLength);
  if (!title) {
    throw new ValidationError('Brief title is required.');
  }
  const originalRequest =
    typeof raw.originalRequest === 'string'
      ? raw.originalRequest.slice(0, SERVER_LIMITS.maxDescriptionLength)
      : '';
  if (!originalRequest.trim()) {
    throw new ValidationError('Brief originalRequest is required.');
  }

  const confirmedRequirements: RequirementItem[] = Array.isArray(raw.confirmedRequirements)
    ? raw.confirmedRequirements
        .filter(isPlainObject)
        .slice(0, SERVER_LIMITS.maxArrayItems)
        .map((r) => ({
          id: isSafeId(r.id) ? r.id : makeServerId('req'),
          text: clampText(r.text, SERVER_LIMITS.maxItemTextLength),
          priority: normalizePriority(r.priority),
          source: (
            r.source === 'original' || r.source === 'clarification' || r.source === 'manual'
              ? r.source
              : 'manual'
          ) as RequirementItem['source'],
          ...(isSafeId(r.relatedQuestionId)
            ? { relatedQuestionId: r.relatedQuestionId }
            : {}),
        }))
        .filter((r) => r.text.length > 0)
    : [];

  const unclearRequirements: UnclearItem[] = Array.isArray(raw.unclearRequirements)
    ? raw.unclearRequirements
        .filter(isPlainObject)
        .slice(0, SERVER_LIMITS.maxArrayItems)
        .map((u) => ({
          id: isSafeId(u.id) ? u.id : makeServerId('unc'),
          text: clampText(u.text, SERVER_LIMITS.maxItemTextLength),
          priority: normalizePriority(u.priority),
          resolved: Boolean(u.resolved),
        }))
        .filter((u) => u.text.length > 0)
    : [];

  const decisionsStillNeeded: DecisionItem[] = Array.isArray(raw.decisionsStillNeeded)
    ? raw.decisionsStillNeeded
        .filter(isPlainObject)
        .slice(0, SERVER_LIMITS.maxArrayItems)
        .map((d) => ({
          id: isSafeId(d.id) ? d.id : makeServerId('dec'),
          text: clampText(d.text, SERVER_LIMITS.maxItemTextLength),
          priority: normalizePriority(d.priority),
          resolved: Boolean(d.resolved),
          ...(typeof d.resolutionNote === 'string'
            ? { resolutionNote: clampText(d.resolutionNote, SERVER_LIMITS.maxItemTextLength) }
            : {}),
        }))
        .filter((d) => d.text.length > 0)
    : [];

  const deliverablesChecklist: ChecklistItem[] = Array.isArray(raw.deliverablesChecklist)
    ? raw.deliverablesChecklist
        .filter(isPlainObject)
        .slice(0, SERVER_LIMITS.maxArrayItems)
        .map((c) => ({
          id: isSafeId(c.id) ? c.id : makeServerId('chk'),
          text: clampText(c.text, SERVER_LIMITS.maxItemTextLength),
          completed: Boolean(c.completed),
          priority: normalizePriority(c.priority),
        }))
        .filter((c) => c.text.length > 0)
    : [];

  const questionsToAskClient = validateQuestionArray(raw.questionsToAskClient ?? []);

  const changeSummaries: ChangeSummaryEntry[] = Array.isArray(raw.changeSummaries)
    ? raw.changeSummaries
        .filter(isPlainObject)
        .slice(0, 150)
        .map((ch) => ({
          id: isSafeId(ch.id) ? ch.id : makeServerId('chg'),
          timestamp:
            typeof ch.timestamp === 'string' && ch.timestamp.length >= 10
              ? ch.timestamp.slice(0, 64)
              : new Date().toISOString(),
          type: (
            ch.type === 'added' ||
            ch.type === 'resolved' ||
            ch.type === 'updated' ||
            ch.type === 'finalized'
              ? ch.type
              : 'updated'
          ) as ChangeSummaryEntry['type'],
          description: clampText(ch.description, 1000),
        }))
        .filter((ch) => ch.description.length > 0)
    : [];

  const rawInsights = isPlainObject(raw.insights) ? raw.insights : {};
  const now = new Date().toISOString();

  return {
    id: raw.id,
    projectId: raw.projectId,
    title,
    status:
      raw.status === 'Initial Analysis' ||
      raw.status === 'Clarification Pending' ||
      raw.status === 'Requirements Updated' ||
      raw.status === 'Final Brief Ready'
        ? raw.status
        : 'Initial Analysis',
    workflowStep:
      raw.workflowStep === 'analyse' ||
      raw.workflowStep === 'clarify' ||
      raw.workflowStep === 'update' ||
      raw.workflowStep === 'final'
        ? raw.workflowStep
        : 'clarify',
    originalRequest,
    confirmedRequirements,
    unclearRequirements,
    decisionsStillNeeded,
    deliverablesChecklist,
    questionsToAskClient,
    changeSummaries,
    insights: {
      projectSummary: clampText(rawInsights.projectSummary, 2000),
      estimatedComplexity: normalizeComplexity(rawInsights.estimatedComplexity),
      complexityRationale: clampText(rawInsights.complexityRationale, 1000),
      potentialRisks: sanitizeStringArray(rawInsights.potentialRisks, 20, 500),
      functionalRequirements: sanitizeStringArray(
        rawInsights.functionalRequirements,
        25,
        500
      ),
      nonFunctionalRequirements: sanitizeStringArray(
        rawInsights.nonFunctionalRequirements,
        25,
        500
      ),
      isDemoEstimate: Boolean(rawInsights.isDemoEstimate),
    },
    finalBriefNotes: clampText(raw.finalBriefNotes, SERVER_LIMITS.maxNotesLength),
    isDemoGenerated: Boolean(raw.isDemoGenerated),
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt.length >= 10
        ? raw.createdAt.slice(0, 64)
        : now,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.length >= 10
        ? raw.updatedAt.slice(0, 64)
        : now,
  };
}

export function validateAnalysePayload(body: unknown): {
  input: CreateBriefInput;
  projectId: string;
} {
  if (!isPlainObject(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  const title = clampText(body.title, SERVER_LIMITS.maxTitleLength + 1);
  const description =
    typeof body.description === 'string' ? body.description.trim() : '';
  const projectId = body.projectId;

  if (title.length < SERVER_LIMITS.minTitleLength) {
    throw new ValidationError(
      `Project title must be at least ${SERVER_LIMITS.minTitleLength} characters.`
    );
  }
  if (title.length > SERVER_LIMITS.maxTitleLength) {
    throw new ValidationError(
      `Project title must be at most ${SERVER_LIMITS.maxTitleLength} characters.`
    );
  }
  if (description.length < SERVER_LIMITS.minDescriptionLength) {
    throw new ValidationError(
      `Project description must be at least ${SERVER_LIMITS.minDescriptionLength} characters.`
    );
  }
  if (description.length > SERVER_LIMITS.maxDescriptionLength) {
    throw new ValidationError(
      `Project description must be at most ${SERVER_LIMITS.maxDescriptionLength} characters.`
    );
  }
  if (!isSafeId(projectId)) {
    throw new ValidationError('A valid projectId is required.');
  }

  return {
    input: { title, description },
    projectId,
  };
}

export function validateClarifyPayload(body: unknown): {
  brief: Brief;
  updatedQuestions: ClarificationQuestion[];
} {
  if (!isPlainObject(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  const brief = validateBriefObject(body.brief);
  const updatedQuestions = validateQuestionArray(body.updatedQuestions);
  return { brief, updatedQuestions };
}

export function validateFinalizePayload(body: unknown): { brief: Brief } {
  if (!isPlainObject(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  return { brief: validateBriefObject(body.brief) };
}

/**
 * Pure builder turning validated Gemini analysis JSON into a strict Brief record
 * while keeping the user's originalRequest verbatim and marking real AI output.
 */
export function buildBriefFromAnalysis(
  input: CreateBriefInput,
  projectId: string,
  analysis: GeminiAnalysisOutput,
  now = new Date().toISOString()
): Brief {
  const title = input.title.trim();
  const originalRequest = input.description.trim();

  const confirmedRequirements: RequirementItem[] = (
    Array.isArray(analysis.confirmedRequirements)
      ? analysis.confirmedRequirements
      : []
  )
    .map((item) => ({
      id: makeServerId('req'),
      text: clampText(item?.text, SERVER_LIMITS.maxItemTextLength),
      priority: normalizePriority(item?.priority, 'Medium'),
      source: 'original' as const,
    }))
    .filter((item) => item.text.length > 0)
    .slice(0, 30);

  if (confirmedRequirements.length === 0) {
    confirmedRequirements.push({
      id: makeServerId('req'),
      text: `Project title and core focus: "${title}".`,
      priority: 'High',
      source: 'original',
    });
  }

  const unclearRequirements: UnclearItem[] = (
    Array.isArray(analysis.unclearRequirements)
      ? analysis.unclearRequirements
      : []
  )
    .map((item) => ({
      id: makeServerId('unc'),
      text: clampText(item?.text, SERVER_LIMITS.maxItemTextLength),
      priority: normalizePriority(item?.priority, 'Medium'),
      resolved: false,
    }))
    .filter((item) => item.text.length > 0)
    .slice(0, 20);

  const decisionsStillNeeded: DecisionItem[] = (
    Array.isArray(analysis.decisionsStillNeeded)
      ? analysis.decisionsStillNeeded
      : []
  )
    .map((item) => ({
      id: makeServerId('dec'),
      text: clampText(item?.text, SERVER_LIMITS.maxItemTextLength),
      priority: normalizePriority(item?.priority, 'Medium'),
      resolved: false,
    }))
    .filter((item) => item.text.length > 0)
    .slice(0, 20);

  const deliverablesChecklist: ChecklistItem[] = (
    Array.isArray(analysis.deliverablesChecklist)
      ? analysis.deliverablesChecklist
      : []
  )
    .map((item) => ({
      id: makeServerId('chk'),
      text: clampText(item?.text, SERVER_LIMITS.maxItemTextLength),
      completed: false,
      priority: normalizePriority(item?.priority, 'Medium'),
    }))
    .filter((item) => item.text.length > 0)
    .slice(0, 25);

  const questionsToAskClient: ClarificationQuestion[] = (
    Array.isArray(analysis.questionsToAskClient)
      ? analysis.questionsToAskClient
      : []
  )
    .map((q) => ({
      id: makeServerId('q'),
      category: clampText(q?.category, 100) || 'Scope',
      question: clampText(q?.question, 500),
      hint: clampText(q?.hint, 300),
      derivedRequirementPrefix: clampText(q?.derivedRequirementPrefix, 100),
      answer: '',
      status: 'pending' as const,
    }))
    .filter((q) => q.question.length > 0)
    .slice(0, 6);

  const summaryEntry: ChangeSummaryEntry = {
    id: makeServerId('chg'),
    timestamp: now,
    type: 'added',
    description: `Initial Gemini AI analysis created for "${title}" with ${confirmedRequirements.length} confirmed requirement(s) and ${questionsToAskClient.length} tailored question(s).`,
  };

  const brief: Brief = {
    id: makeServerId('brf'),
    projectId,
    title,
    status: 'Initial Analysis',
    workflowStep: 'clarify',
    // Strictly verbatim user request — never rewritten by the model.
    originalRequest,
    confirmedRequirements,
    unclearRequirements,
    decisionsStillNeeded,
    deliverablesChecklist,
    questionsToAskClient,
    changeSummaries: [summaryEntry],
    insights: {
      projectSummary: clampText(analysis.projectSummary, 2000),
      estimatedComplexity: normalizeComplexity(analysis.estimatedComplexity),
      complexityRationale: clampText(analysis.complexityRationale, 1000),
      potentialRisks: sanitizeStringArray(analysis.potentialRisks, 15, 500),
      functionalRequirements: sanitizeStringArray(
        analysis.functionalRequirements,
        20,
        500
      ),
      nonFunctionalRequirements: sanitizeStringArray(
        analysis.nonFunctionalRequirements,
        20,
        500
      ),
      isDemoEstimate: false,
    },
    finalBriefNotes: '',
    isDemoGenerated: false,
    createdAt: now,
    updatedAt: now,
  };

  brief.status = computeBriefStatusServer(brief);
  return brief;
}

/**
 * Deterministic preservation merge for clarification updates.
 * Guarantees originalRequest, manual/original requirements, pending decisions,
 * deliverables checklist state, and prior history are NEVER lost or rewritten.
 */
export function applyClarificationMerge(
  originalBrief: Brief,
  updatedQuestions: ClarificationQuestion[],
  geminiOutput: GeminiClarifyOutput,
  now = new Date().toISOString()
): Brief {
  const prevById = new Map(
    originalBrief.questionsToAskClient.map((q) => [q.id, q])
  );

  // Merge inline answers onto the original questions list so question text,
  // IDs, and order remain intact even if the client submits partial objects.
  const updatedById = new Map(updatedQuestions.map((q) => [q.id, q]));
  const nextQuestions: ClarificationQuestion[] =
    originalBrief.questionsToAskClient.map((existingQ) => {
      const incoming = updatedById.get(existingQ.id);
      if (!incoming) return existingQ;
      const trimmed = incoming.answer.trim();
      return {
        ...existingQ,
        answer: trimmed,
        status: trimmed.length > 0 ? 'answered' : 'pending',
      };
    });

  // Also include any valid extra question present in updatedQuestions
  for (const incoming of updatedQuestions) {
    if (!prevById.has(incoming.id)) {
      const trimmed = incoming.answer.trim();
      nextQuestions.push({
        ...incoming,
        answer: trimmed,
        status: trimmed.length > 0 ? 'answered' : 'pending',
      });
    }
  }

  const changedAnsweredQuestions = nextQuestions.filter((q) => {
    const prevAnswer = prevById.get(q.id)?.answer.trim() ?? '';
    return q.status === 'answered' && q.answer !== prevAnswer;
  });

  const clearedQuestions = nextQuestions.filter((q) => {
    const prev = prevById.get(q.id);
    const prevAnswer = prev?.answer.trim() ?? '';
    return q.status === 'pending' && prev?.status === 'answered' && prevAnswer.length > 0;
  });

  const aiUpdateByQuestionId = new Map<
    string,
    { text: string; priority: Priority }
  >();
  if (Array.isArray(geminiOutput.requirementUpdates)) {
    for (const upd of geminiOutput.requirementUpdates) {
      if (upd && typeof upd.questionId === 'string') {
        const cleaned = clampText(upd.text, SERVER_LIMITS.maxItemTextLength);
        if (cleaned) {
          aiUpdateByQuestionId.set(upd.questionId, {
            text: cleaned,
            priority: normalizePriority(upd.priority, 'High'),
          });
        }
      }
    }
  }

  // Clone existing confirmedRequirements so every manual & original entry is preserved verbatim.
  const nextConfirmed: RequirementItem[] = originalBrief.confirmedRequirements.map(
    (item) => ({ ...item })
  );
  const newChanges: ChangeSummaryEntry[] = [];

  for (const q of changedAnsweredQuestions) {
    const aiText = aiUpdateByQuestionId.get(q.id);
    const prefix = q.derivedRequirementPrefix || q.category;
    const requirementText = aiText?.text || `${prefix}: ${q.answer}`;
    const priority = aiText?.priority || 'High';

    const existingIdx = nextConfirmed.findIndex(
      (r) => r.relatedQuestionId === q.id && r.source === 'clarification'
    );
    if (existingIdx >= 0) {
      nextConfirmed[existingIdx] = {
        ...nextConfirmed[existingIdx],
        text: requirementText,
        priority,
      };
      newChanges.push({
        id: makeServerId('chg'),
        timestamp: now,
        type: 'updated',
        description: `Updated confirmed requirement for "${q.category}".`,
      });
    } else {
      nextConfirmed.push({
        id: makeServerId('req'),
        text: requirementText,
        priority,
        source: 'clarification',
        relatedQuestionId: q.id,
      });
      newChanges.push({
        id: makeServerId('chg'),
        timestamp: now,
        type: 'added',
        description: `Added confirmed requirement from "${q.category}".`,
      });
    }
  }

  for (const q of clearedQuestions) {
    newChanges.push({
      id: makeServerId('chg'),
      timestamp: now,
      type: 'updated',
      description: `Cleared answer for "${q.category}" and marked it back as pending.`,
    });
  }

  // Only allow Gemini to mark EXISTING unclear item IDs as resolved (never delete or overwrite text).
  const allowedResolvedIds = new Set(
    Array.isArray(geminiOutput.resolvedUnclearIds)
      ? geminiOutput.resolvedUnclearIds.filter((id): id is string => typeof id === 'string')
      : []
  );

  const nextUnclear: UnclearItem[] = originalBrief.unclearRequirements.map((item) => {
    const shouldResolve = item.resolved || allowedResolvedIds.has(item.id);
    if (shouldResolve && !item.resolved) {
      newChanges.push({
        id: makeServerId('chg'),
        timestamp: now,
        type: 'resolved',
        description: `Marked unclear item as addressed: "${item.text}".`,
      });
    }
    return { ...item, resolved: shouldResolve };
  });

  if (Array.isArray(geminiOutput.changeSummaryNotes)) {
    for (const note of geminiOutput.changeSummaryNotes.slice(0, 3)) {
      const cleaned = clampText(note, 500);
      if (cleaned && newChanges.length === 0) {
        newChanges.push({
          id: makeServerId('chg'),
          timestamp: now,
          type: 'updated',
          description: cleaned,
        });
      }
    }
  }

  const pendingCount = nextQuestions.filter((q) => q.status === 'pending').length;
  if (newChanges.length === 0) {
    newChanges.push({
      id: makeServerId('chg'),
      timestamp: now,
      type: 'updated',
      description: `Saved clarification answers. ${pendingCount} question(s) remain pending.`,
    });
  } else if (pendingCount > 0) {
    newChanges.push({
      id: makeServerId('chg'),
      timestamp: now,
      type: 'updated',
      description: `${pendingCount} unanswered question(s) remain pending.`,
    });
  }

  const updated: Brief = {
    ...originalBrief,
    // Strictly preserved verbatim:
    originalRequest: originalBrief.originalRequest,
    decisionsStillNeeded: originalBrief.decisionsStillNeeded.map((d) => ({ ...d })),
    deliverablesChecklist: originalBrief.deliverablesChecklist.map((c) => ({ ...c })),
    insights: {
      ...originalBrief.insights,
      isDemoEstimate: originalBrief.insights.isDemoEstimate,
    },
    confirmedRequirements: nextConfirmed,
    unclearRequirements: nextUnclear,
    questionsToAskClient: nextQuestions,
    changeSummaries: [...newChanges, ...originalBrief.changeSummaries].slice(0, 150),
    workflowStep: 'update',
    updatedAt: now,
  };

  updated.status = computeBriefStatusServer(updated);
  return updated;
}

/**
 * Deterministic preservation merge for finalizing a brief.
 * Preserves every existing section verbatim and records only the Gemini-generated
 * executive summary notes plus the finalized status/audit entry.
 */
export function applyFinalizeMerge(
  originalBrief: Brief,
  output: GeminiFinalizeOutput,
  now = new Date().toISOString()
): Brief {
  const pendingCount = originalBrief.questionsToAskClient.filter(
    (q) => q.status === 'pending' || !q.answer.trim()
  ).length;
  const unresolvedDecisions = originalBrief.decisionsStillNeeded.filter(
    (d) => !d.resolved
  ).length;

  const finalNotes = clampText(output.finalBriefNotes, SERVER_LIMITS.maxNotesLength);
  if (!finalNotes) {
    throw new Error('Gemini returned an empty final brief summary.');
  }

  const entryDescription =
    clampText(output.changeSummaryDescription, 500) ||
    `Final brief assembled via Gemini AI (${pendingCount} question(s) pending, ${unresolvedDecisions} decision(s) open).`;

  const entry: ChangeSummaryEntry = {
    id: makeServerId('chg'),
    timestamp: now,
    type: 'finalized',
    description: entryDescription,
  };

  return {
    ...originalBrief,
    // Strictly preserved verbatim:
    originalRequest: originalBrief.originalRequest,
    confirmedRequirements: originalBrief.confirmedRequirements.map((r) => ({ ...r })),
    unclearRequirements: originalBrief.unclearRequirements.map((u) => ({ ...u })),
    decisionsStillNeeded: originalBrief.decisionsStillNeeded.map((d) => ({ ...d })),
    deliverablesChecklist: originalBrief.deliverablesChecklist.map((c) => ({ ...c })),
    questionsToAskClient: originalBrief.questionsToAskClient.map((q) => ({ ...q })),
    insights: { ...originalBrief.insights },
    workflowStep: 'final',
    status: 'Final Brief Ready',
    finalBriefNotes: finalNotes,
    changeSummaries: [entry, ...originalBrief.changeSummaries].slice(0, 150),
    updatedAt: now,
  };
}
