import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Save,
  Download,
  FileText,
  Pencil,
  ChevronDown,
  History,
  Info,
  Clock,
  Check,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Brief } from '../types';
import { buildMarkdownExport } from '../utils/briefLogic';
import { formatRelativeDate, slugifyFilename } from '../utils/formatters';
import { downloadBriefPdf, downloadTextFile } from '../utils/pdfGenerator';
import { BriefSections } from './BriefSections';
import { Logo } from './Logo';

export const BriefWorkspace: React.FC = () => {
  const {
    activeBrief,
    isGenerating,
    submitClarifications,
    generateFinalBrief,
    saveBriefChanges,
    pushToast,
  } = useApp();

  const [draftBrief, setDraftBrief] = useState<Brief | null>(activeBrief);
  const [editMode, setEditMode] = useState(false);
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [showChanges, setShowChanges] = useState(true);
  const [showInsights, setShowInsights] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setDraftBrief(activeBrief);
    setHasUnsaved(false);
  }, [activeBrief]);

  if (!draftBrief) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <p className="text-sm text-[#A1A1AA]">
          Select a project or create a new brief to begin.
        </p>
      </div>
    );
  }

  const handleLocalUpdate = (next: Brief) => {
    setDraftBrief(next);
    setHasUnsaved(true);
    // Persist checklist & priority updates immediately to keep LocalStorage synced
    void saveBriefChanges(next, true).then(() => setHasUnsaved(false));
  };

  const handleManualSave = async () => {
    await saveBriefChanges(draftBrief, false);
    setHasUnsaved(false);
  };

  const handleCopy = async () => {
    const md = buildMarkdownExport(draftBrief);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      pushToast('success', 'Brief copied to clipboard as Markdown.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast(
        'error',
        'Clipboard access was blocked by the browser. Use Export Markdown instead.'
      );
    }
  };

  const handleExportMarkdown = () => {
    const md = buildMarkdownExport(draftBrief);
    const filename = `${slugifyFilename(draftBrief.title)}-brief.md`;
    downloadTextFile(md, filename, 'text/markdown;charset=utf-8');
    pushToast('success', `Downloaded ${filename}`);
  };

  const handleExportPdf = () => {
    try {
      const filename = downloadBriefPdf(draftBrief);
      pushToast('success', `Downloaded ${filename}`);
    } catch {
      pushToast('error', 'Failed to generate PDF export.');
    }
  };

  const statusTone =
    draftBrief.status === 'Final Brief Ready'
      ? 'text-[#22C55E]'
      : draftBrief.status === 'Requirements Updated'
        ? 'text-[#3B82F6]'
        : 'text-[#F59E0B]';

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 animate-view-enter">
      {/* Header + Status */}
      <header className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0 flex-1 flex items-start gap-3">
            <div className="pt-0.5 hidden sm:block shrink-0">
              <Logo compact size="sm" />
            </div>
            <div className="min-w-0 flex-1">
            {editMode ? (
              <input
                type="text"
                value={draftBrief.title}
                onChange={(e) =>
                  handleLocalUpdate({ ...draftBrief, title: e.target.value })
                }
                aria-label="Edit project title"
                className="w-full h-11 rounded-lg bg-[#0D1222] border border-[#8B5CF6] px-3 text-xl font-semibold text-white"
              />
            ) : (
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white break-words">
                {draftBrief.title}
              </h1>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-y-1 text-xs text-[#A1A1AA]">
              <span className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${statusTone}`}>
                {draftBrief.status === 'Final Brief Ready' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                {draftBrief.status}
              </span>
              <span className="whitespace-nowrap">
                <span className="mx-2 text-[#4B5563]" aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Updated {formatRelativeDate(draftBrief.updatedAt)}
                </span>
              </span>
              <span className="whitespace-nowrap">
                <span className="mx-2 text-[#4B5563]" aria-hidden="true">·</span>
                <span>Demo prototype brief</span>
              </span>
              {hasUnsaved && (
                <span className="whitespace-nowrap text-[#F59E0B]">
                  <span className="mx-2 text-[#4B5563]" aria-hidden="true">·</span>
                  Saving...
                </span>
              )}
            </div>
            </div>
          </div>

          {/* Primary Actions Bar */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEditMode((prev) => !prev)}
              className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                editMode
                  ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white'
                  : 'bg-[#111827] border-[#273149] text-[#E4E4E7] hover:bg-[#172033]'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              {editMode ? 'Done Editing' : 'Edit'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="h-9 px-3 rounded-lg bg-[#111827] border border-[#273149] hover:bg-[#172033] text-xs font-medium text-[#E4E4E7] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#22C55E]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>

            <button
              type="button"
              onClick={() => void handleManualSave()}
              className="h-9 px-3 rounded-lg bg-[#111827] border border-[#273149] hover:bg-[#172033] text-xs font-medium text-[#E4E4E7] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>

            <button
              type="button"
              onClick={handleExportMarkdown}
              className="h-9 px-3 rounded-lg bg-[#111827] border border-[#273149] hover:bg-[#172033] text-xs font-medium text-[#E4E4E7] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Export MD
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              className="h-9 px-3.5 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:shadow-[0_6px_20px_rgba(139,92,246,0.32)] hover:-translate-y-0.5 active:translate-y-0 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export PDF
            </button>
          </div>
        </div>
      </header>

      {/* Final brief banner note (only when finalized) */}
      {draftBrief.status === 'Final Brief Ready' && draftBrief.finalBriefNotes && (
        <div className="rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/30 px-4 py-3 text-sm text-[#DCFCE7] flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <strong className="font-semibold text-white">Final Brief Ready:</strong>{' '}
            {draftBrief.finalBriefNotes}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="space-y-6">
        {/* Mandatory 6 Brief Sections (with inline Q&A in Section 6) */}
        <BriefSections
          brief={draftBrief}
          editMode={editMode}
          isGenerating={isGenerating}
          onUpdateBrief={handleLocalUpdate}
          onSubmitAllAnswers={submitClarifications}
        />

        {/* Final Brief action bar */}
        <div className="rounded-xl bg-[#0D1222] border border-[#273149] px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Ready to finalize this brief?
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Submit your inline answers above first if needed, then assemble the
              final brief snapshot.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void generateFinalBrief()}
            disabled={isGenerating}
            className="h-9 px-4 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 text-xs font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {draftBrief.status === 'Final Brief Ready'
              ? 'Refresh Final Brief'
              : 'Generate Final Brief'}
          </button>
        </div>

          {/* AI Change Summary */}
          <section className="rounded-xl bg-[#111827] border border-[#273149] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowChanges((prev) => !prev)}
              aria-expanded={showChanges}
              className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#172033]/55 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-white">
                <History className="w-4 h-4 text-[#A1A1AA]" />
                Change Summary
                <span className="text-xs font-normal text-[#A1A1AA] tabular-nums">
                  ({draftBrief.changeSummaries.length})
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#A1A1AA] transition-transform ${
                  showChanges ? 'rotate-180' : ''
                }`}
              />
            </button>
            {showChanges && (
              <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-[#273149]/80">
                <ul className="space-y-2">
                  {draftBrief.changeSummaries.map((entry) => (
                    <li
                      key={entry.id}
                      className="text-xs leading-relaxed text-[#E4E4E7] flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-2.5"
                    >
                      <span className="text-[#71717A] tabular-nums shrink-0 font-mono text-[11px]">
                        {formatRelativeDate(entry.timestamp)}
                      </span>
                      <span>{entry.description}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Optional AI Insights (Clearly Labeled Demo Estimates) */}
          <section className="rounded-xl bg-[#111827] border border-[#273149] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowInsights((prev) => !prev)}
              aria-expanded={showInsights}
              className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#172033]/55 transition-colors cursor-pointer"
            >
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-white">
                <span>Optional Insights</span>
                <span className="text-xs font-normal text-[#A1A1AA]">
                  Demo prototype estimates
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#A1A1AA] transition-transform ${
                  showInsights ? 'rotate-180' : ''
                }`}
              />
            </button>
            {showInsights && (
              <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-[#273149]/80 space-y-4">
                <div className="flex items-start gap-2 rounded-lg bg-[#0D1222] border border-[#273149] px-3 py-2 text-xs text-[#A1A1AA]">
                  <Info className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
                  <span>
                    These insights are rule-based demo estimates generated locally in
                    Step 1. Real Gemini AI analysis will replace them in Step 2.
                  </span>
                </div>

                <div>
                  <h3 className="text-xs font-medium text-[#A1A1AA] mb-1">
                    Project Summary
                  </h3>
                  <p className="text-sm text-[#E4E4E7] leading-relaxed">
                    {draftBrief.insights.projectSummary}
                  </p>
                </div>

                <div>
                  <h3 className="text-xs font-medium text-[#A1A1AA] mb-1">
                    Estimated Complexity
                  </h3>
                  <p className="text-sm text-white font-medium">
                    {draftBrief.insights.estimatedComplexity}
                    <span className="font-normal text-[#A1A1AA]">
                      {' '}
                      — {draftBrief.insights.complexityRationale}
                    </span>
                  </p>
                </div>

                <div className="grid sm:grid-cols-3 gap-4 pt-1">
                  <div>
                    <h3 className="text-xs font-medium text-[#A1A1AA] mb-1.5">
                      Potential Risks
                    </h3>
                    <ul className="space-y-1.5 text-xs text-[#E4E4E7] leading-relaxed list-disc pl-4">
                      {draftBrief.insights.potentialRisks.map((risk, idx) => (
                        <li key={idx}>{risk}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-medium text-[#A1A1AA] mb-1.5">
                      Functional Requirements
                    </h3>
                    <ul className="space-y-1.5 text-xs text-[#E4E4E7] leading-relaxed list-disc pl-4">
                      {draftBrief.insights.functionalRequirements.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-medium text-[#A1A1AA] mb-1.5">
                      Non-functional Requirements
                    </h3>
                    <ul className="space-y-1.5 text-xs text-[#E4E4E7] leading-relaxed list-disc pl-4">
                      {draftBrief.insights.nonFunctionalRequirements.map(
                        (item, idx) => (
                          <li key={idx}>{item}</li>
                        )
                      )}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </section>
      </div>
    </div>
  );
};
