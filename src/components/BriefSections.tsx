import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Lock,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import type {
  Brief,
  ChecklistItem,
  ClarificationQuestion,
  DecisionItem,
  Priority,
  RequirementItem,
  UnclearItem,
} from '../types';
import { generateId, safeJsonParse } from '../utils/formatters';
import { getChecklistProgress } from '../utils/briefLogic';
import { DeliverablesChecklist } from './DeliverablesChecklist';

interface BriefSectionsProps {
  brief: Brief;
  editMode: boolean;
  isGenerating: boolean;
  onUpdateBrief: (next: Brief) => void;
  onSubmitAllAnswers: (questions: ClarificationQuestion[]) => Promise<void>;
}

function answerDraftStorageKey(briefId: string): string {
  return `flowbrief_answer_drafts_v1_${briefId}`;
}

const PRIORITIES: Priority[] = ['High', 'Medium', 'Low'];

function priorityColor(p: Priority): string {
  if (p === 'High') return 'text-[#F87171]';
  if (p === 'Medium') return 'text-[#FBBF24]';
  return 'text-[#93C5FD]';
}

interface ExpandablePanelProps {
  id: string;
  title: string;
  meta: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const ExpandablePanel: React.FC<ExpandablePanelProps> = ({
  id,
  title,
  meta,
  open,
  onToggle,
  children,
}) => {
  return (
    <section
      className="rounded-xl bg-[#111827] border border-[#273149] overflow-hidden"
      aria-labelledby={`${id}-heading`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`${id}-content`}
        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#172033]/55 transition-colors cursor-pointer"
      >
        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h3
            id={`${id}-heading`}
            className="text-sm font-semibold text-white tracking-wide"
          >
            {title}
          </h3>
          <span className="text-xs text-[#A1A1AA] tabular-nums">{meta}</span>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-[#A1A1AA] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={`${id}-content`}
          className="px-4 sm:px-5 pb-4 pt-2 border-t border-[#273149]/80"
        >
          {children}
        </div>
      )}
    </section>
  );
};

export const BriefSections: React.FC<BriefSectionsProps> = ({
  brief,
  editMode,
  isGenerating,
  onUpdateBrief,
  onSubmitAllAnswers,
}) => {
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({
    confirmed: true,
    unclear: true,
    decisions: true,
    original: true,
    deliverables: true,
    questions: true,
  });

  const [newReqText, setNewReqText] = useState('');
  const [newReqPriority, setNewReqPriority] = useState<Priority>('Medium');

  // Preserve typed answers before submission (synced to LocalStorage per brief)
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>(() => {
    const saved = safeJsonParse<Record<string, string>>(
      typeof window !== 'undefined'
        ? localStorage.getItem(answerDraftStorageKey(brief.id))
        : null,
      {}
    );
    const initial: Record<string, string> = {};
    for (const q of brief.questionsToAskClient) {
      initial[q.id] = q.id in saved ? saved[q.id] : q.answer;
    }
    return initial;
  });

  useEffect(() => {
    const saved = safeJsonParse<Record<string, string>>(
      typeof window !== 'undefined'
        ? localStorage.getItem(answerDraftStorageKey(brief.id))
        : null,
      {}
    );
    const merged: Record<string, string> = {};
    for (const q of brief.questionsToAskClient) {
      merged[q.id] = q.id in saved ? saved[q.id] : q.answer;
    }
    setAnswerDrafts(merged);
  }, [brief.id, brief.questionsToAskClient]);

  const handleDraftAnswerChange = (questionId: string, value: string) => {
    setAnswerDrafts((prev) => {
      const next = { ...prev, [questionId]: value };
      try {
        localStorage.setItem(
          answerDraftStorageKey(brief.id),
          JSON.stringify(next)
        );
      } catch {
        // Ignore storage quota issues for unsaved drafts
      }
      return next;
    });
  };

  const handleSubmitAnswers = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: ClarificationQuestion[] = brief.questionsToAskClient.map((q) => ({
      ...q,
      answer: (answerDrafts[q.id] ?? '').trim(),
    }));
    await onSubmitAllAnswers(payload);
    try {
      localStorage.removeItem(answerDraftStorageKey(brief.id));
    } catch {
      // Ignore storage cleanup errors
    }
  };

  const toggle = (key: string) => {
    setOpenMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const updateRequirement = (
    id: string,
    patch: Partial<RequirementItem>
  ) => {
    onUpdateBrief({
      ...brief,
      confirmedRequirements: brief.confirmedRequirements.map((r) =>
        r.id === id ? { ...r, ...patch } : r
      ),
    });
  };

  const addRequirement = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newReqText.trim();
    if (!trimmed) return;
    onUpdateBrief({
      ...brief,
      confirmedRequirements: [
        ...brief.confirmedRequirements,
        {
          id: generateId('req'),
          text: trimmed,
          priority: newReqPriority,
          source: 'manual',
        },
      ],
    });
    setNewReqText('');
  };

  const deleteRequirement = (id: string) => {
    onUpdateBrief({
      ...brief,
      confirmedRequirements: brief.confirmedRequirements.filter(
        (r) => r.id !== id
      ),
    });
  };

  const updateUnclear = (id: string, patch: Partial<UnclearItem>) => {
    onUpdateBrief({
      ...brief,
      unclearRequirements: brief.unclearRequirements.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  };

  const updateDecision = (id: string, patch: Partial<DecisionItem>) => {
    onUpdateBrief({
      ...brief,
      decisionsStillNeeded: brief.decisionsStillNeeded.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  };

  const updateChecklist = (items: ChecklistItem[]) => {
    onUpdateBrief({ ...brief, deliverablesChecklist: items });
  };

  const checklistProgress = getChecklistProgress(brief.deliverablesChecklist);
  const pendingQuestions = brief.questionsToAskClient.filter(
    (q) => q.status === 'pending' || !q.answer.trim()
  ).length;
  const openUnclear = brief.unclearRequirements.filter((u) => !u.resolved).length;
  const openDecisions = brief.decisionsStillNeeded.filter((d) => !d.resolved).length;
  const hasUnsubmittedChanges = brief.questionsToAskClient.some(
    (q) => (answerDrafts[q.id] ?? '').trim() !== q.answer.trim()
  );
  const filledDraftCount = brief.questionsToAskClient.filter(
    (q) => (answerDrafts[q.id] ?? '').trim().length > 0
  ).length;

  return (
    <div className="space-y-3">
      {/* 1. CONFIRMED REQUIREMENTS */}
      <ExpandablePanel
        id="section-confirmed"
        title="1. Confirmed Requirements"
        meta={`${brief.confirmedRequirements.length} item${brief.confirmedRequirements.length === 1 ? '' : 's'}`}
        open={openMap.confirmed}
        onToggle={() => toggle('confirmed')}
      >
        {brief.confirmedRequirements.length === 0 ? (
          <p className="text-sm text-[#A1A1AA] py-2">
            No confirmed requirements yet.
          </p>
        ) : (
          <ul className="divide-y divide-[#273149]/70">
            {brief.confirmedRequirements.map((req) => (
              <li key={req.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start gap-2.5">
                <div className="flex-1 min-w-0">
                  {editMode ? (
                    <input
                      type="text"
                      value={req.text}
                      onChange={(e) =>
                        updateRequirement(req.id, { text: e.target.value })
                      }
                      aria-label="Edit confirmed requirement"
                      className="w-full h-9 rounded-lg bg-[#080B16] border border-[#273149] focus:border-[#8B5CF6] px-3 text-sm text-white"
                    />
                  ) : (
                    <p className="text-sm text-[#F4F4F5] leading-relaxed">
                      {req.text}
                    </p>
                  )}
                  <p className="text-[11px] text-[#71717A] mt-0.5">
                    {req.source === 'original'
                      ? 'From original request'
                      : req.source === 'clarification'
                        ? 'Confirmed via clarification'
                        : 'Added manually'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    value={req.priority}
                    onChange={(e) =>
                      updateRequirement(req.id, {
                        priority: e.target.value as Priority,
                      })
                    }
                    aria-label={`Priority for requirement`}
                    className={`h-7 rounded-md bg-[#080B16] border border-[#273149] px-2 text-xs font-medium cursor-pointer ${priorityColor(req.priority)}`}
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p} className="text-white bg-[#111827]">
                        {p}
                      </option>
                    ))}
                  </select>
                  {editMode && (
                    <button
                      type="button"
                      onClick={() => deleteRequirement(req.id)}
                      aria-label="Remove requirement"
                      className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#EF4444] hover:bg-[#172033]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {editMode && (
          <form
            onSubmit={addRequirement}
            className="flex flex-col sm:flex-row gap-2 pt-3 mt-1 border-t border-[#273149]/80"
          >
            <input
              type="text"
              value={newReqText}
              onChange={(e) => setNewReqText(e.target.value)}
              placeholder="Add a confirmed requirement..."
              aria-label="New confirmed requirement"
              className="flex-1 h-9 rounded-lg bg-[#080B16] border border-[#273149] px-3 text-sm text-white placeholder:text-[#64748B]"
            />
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={newReqPriority}
                onChange={(e) => setNewReqPriority(e.target.value as Priority)}
                aria-label="New requirement priority"
                className="h-9 rounded-lg bg-[#080B16] border border-[#273149] px-2.5 text-xs text-white"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!newReqText.trim()}
                className="h-9 px-3 rounded-lg bg-[#172033] hover:bg-[#22304c] border border-[#273149] text-xs font-medium text-white inline-flex items-center gap-1 disabled:opacity-45"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </form>
        )}
      </ExpandablePanel>

      {/* 2. UNCLEAR REQUIREMENTS / MISSING DETAILS */}
      <ExpandablePanel
        id="section-unclear"
        title="2. Unclear Requirements / Missing Details"
        meta={`${openUnclear} open · ${brief.unclearRequirements.length} total`}
        open={openMap.unclear}
        onToggle={() => toggle('unclear')}
      >
        <ul className="divide-y divide-[#273149]/70">
          {brief.unclearRequirements.map((item) => (
            <li key={item.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start gap-2.5">
              <div className="flex-1 min-w-0">
                {editMode ? (
                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) =>
                      updateUnclear(item.id, { text: e.target.value })
                    }
                    aria-label="Edit unclear requirement"
                    className="w-full h-9 rounded-lg bg-[#080B16] border border-[#273149] px-3 text-sm text-white"
                  />
                ) : (
                  <p
                    className={`text-sm leading-relaxed ${
                      item.resolved ? 'text-[#71717A] line-through' : 'text-[#F4F4F5]'
                    }`}
                  >
                    {item.text}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() =>
                    updateUnclear(item.id, { resolved: !item.resolved })
                  }
                  className={`mt-1 inline-flex items-center gap-1 text-xs cursor-pointer ${
                    item.resolved ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                  }`}
                >
                  {item.resolved ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Addressed (click to reopen)
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5" />
                      Needs detail (click to mark addressed)
                    </>
                  )}
                </button>
              </div>
              <select
                value={item.priority}
                onChange={(e) =>
                  updateUnclear(item.id, { priority: e.target.value as Priority })
                }
                aria-label="Priority for unclear item"
                className={`h-7 rounded-md bg-[#080B16] border border-[#273149] px-2 text-xs font-medium shrink-0 self-start cursor-pointer ${priorityColor(item.priority)}`}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p} className="text-white bg-[#111827]">
                    {p}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </ExpandablePanel>

      {/* 3. DECISIONS STILL NEEDED */}
      <ExpandablePanel
        id="section-decisions"
        title="3. Decisions Still Needed"
        meta={`${openDecisions} open · ${brief.decisionsStillNeeded.length} total`}
        open={openMap.decisions}
        onToggle={() => toggle('decisions')}
      >
        <ul className="divide-y divide-[#273149]/70">
          {brief.decisionsStillNeeded.map((item) => (
            <li key={item.id} className="py-2.5 flex flex-col gap-2">
              <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
                <div className="flex-1 min-w-0">
                  {editMode ? (
                    <input
                      type="text"
                      value={item.text}
                      onChange={(e) =>
                        updateDecision(item.id, { text: e.target.value })
                      }
                      aria-label="Edit decision needed"
                      className="w-full h-9 rounded-lg bg-[#080B16] border border-[#273149] px-3 text-sm text-white"
                    />
                  ) : (
                    <p
                      className={`text-sm leading-relaxed ${
                        item.resolved ? 'text-[#71717A] line-through' : 'text-[#F4F4F5]'
                      }`}
                    >
                      {item.text}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      updateDecision(item.id, { resolved: !item.resolved })
                    }
                    className={`mt-1 inline-flex items-center gap-1 text-xs cursor-pointer ${
                      item.resolved ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                    }`}
                  >
                    {item.resolved ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Decided (click to reopen)
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        Open decision (click to mark decided)
                      </>
                    )}
                  </button>
                </div>
                <select
                  value={item.priority}
                  onChange={(e) =>
                    updateDecision(item.id, {
                      priority: e.target.value as Priority,
                    })
                  }
                  aria-label="Priority for decision"
                  className={`h-7 rounded-md bg-[#080B16] border border-[#273149] px-2 text-xs font-medium shrink-0 self-start cursor-pointer ${priorityColor(item.priority)}`}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p} className="text-white bg-[#111827]">
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              {item.resolved && editMode && (
                <input
                  type="text"
                  value={item.resolutionNote ?? ''}
                  onChange={(e) =>
                    updateDecision(item.id, { resolutionNote: e.target.value })
                  }
                  placeholder="Optional note recording the final decision..."
                  aria-label="Decision resolution note"
                  className="w-full h-8 rounded-lg bg-[#080B16] border border-[#273149] px-3 text-xs text-white placeholder:text-[#64748B]"
                />
              )}
            </li>
          ))}
        </ul>
      </ExpandablePanel>

      {/* 4. ORIGINAL REQUEST (STRICTLY READ-ONLY) */}
      <ExpandablePanel
        id="section-original"
        title="4. Original Request"
        meta="Locked verbatim"
        open={openMap.original}
        onToggle={() => toggle('original')}
      >
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Preserved exactly as submitted and never overwritten by updates.</span>
          </div>
          <div className="rounded-lg bg-[#0D1222] border border-[#273149] p-3.5 text-sm text-[#E4E4E7] leading-relaxed whitespace-pre-wrap">
            {brief.originalRequest}
          </div>
        </div>
      </ExpandablePanel>

      {/* 5. DELIVERABLES CHECKLIST */}
      <ExpandablePanel
        id="section-deliverables"
        title="5. Deliverables Checklist"
        meta={`${checklistProgress.completed}/${checklistProgress.total} completed`}
        open={openMap.deliverables}
        onToggle={() => toggle('deliverables')}
      >
        <DeliverablesChecklist
          items={brief.deliverablesChecklist}
          onChange={updateChecklist}
        />
      </ExpandablePanel>

      {/* 6. QUESTIONS TO ASK THE CLIENT (DIRECT INLINE ANSWERS) */}
      <ExpandablePanel
        id="section-questions"
        title="6. Questions to Ask the Client"
        meta={`${pendingQuestions} pending · ${brief.questionsToAskClient.length} total`}
        open={openMap.questions}
        onToggle={() => toggle('questions')}
      >
        <form onSubmit={handleSubmitAnswers} className="space-y-4 pt-1">
          <div className="space-y-3.5">
            {brief.questionsToAskClient.map((q, index) => {
              const draftValue = answerDrafts[q.id] ?? '';
              const isSubmittedAnswered =
                q.status === 'answered' && q.answer.trim().length > 0;
              const hasDraftEdit = draftValue.trim() !== q.answer.trim();
              const inputId = `client-question-${q.id}`;

              return (
                <div
                  key={q.id}
                  className="rounded-lg bg-[#0D1222] border border-[#273149] p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#A78BFA]">
                      {q.category}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs ${
                        hasDraftEdit
                          ? 'text-[#3B82F6]'
                          : isSubmittedAnswered
                            ? 'text-[#22C55E]'
                            : 'text-[#F59E0B]'
                      }`}
                    >
                      {hasDraftEdit ? (
                        <>Draft not submitted</>
                      ) : isSubmittedAnswered ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Answered
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          Pending
                        </>
                      )}
                    </span>
                  </div>

                  <label
                    htmlFor={inputId}
                    className="block text-sm font-medium text-[#F4F4F5] leading-snug"
                  >
                    Question {index + 1}: {q.question}
                  </label>

                  <textarea
                    id={inputId}
                    rows={2}
                    value={draftValue}
                    onChange={(e) =>
                      handleDraftAnswerChange(q.id, e.target.value)
                    }
                    placeholder={q.hint || 'Type your answer here...'}
                    disabled={isGenerating}
                    className="w-full rounded-lg bg-[#080B16] border border-[#273149] px-3 py-2 text-sm text-white placeholder:text-[#64748B] focus:border-[#8B5CF6] transition-colors resize-y min-h-[64px] leading-relaxed disabled:opacity-60"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[#273149]/80">
            <p className="text-xs text-[#A1A1AA] tabular-nums">
              {filledDraftCount} of {brief.questionsToAskClient.length} answered
              {hasUnsubmittedChanges ? ' · Unsubmitted edits saved locally' : ''}
            </p>
            <button
              type="submit"
              disabled={isGenerating}
              className="h-10 px-5 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 active:opacity-90 text-sm font-semibold text-white transition-opacity inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Updating Brief...
                </>
              ) : (
                <>
                  Submit All Answers
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </ExpandablePanel>
    </div>
  );
};
