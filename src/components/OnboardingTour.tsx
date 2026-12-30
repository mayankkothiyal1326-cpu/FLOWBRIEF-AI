import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, X, ArrowDown } from 'lucide-react';

interface OnboardingStep {
  targetId: string;
  title: string;
  body: string;
}

const STEPS: OnboardingStep[] = [
  {
    targetId: 'onboarding-project-title',
    title: '1. Project Title',
    body: 'Give your idea a clear working name so it stays easy to find in My Projects and Recent Chats.',
  },
  {
    targetId: 'onboarding-project-description',
    title: '2. Project Description',
    body: 'Paste rough notes, client messages, or vague ideas. You do not need perfect structure yet.',
  },
  {
    targetId: 'onboarding-generate-brief',
    title: '3. Generate Brief',
    body: 'Run the local prototype analysis to separate confirmed facts, missing details, and client questions.',
  },
];

interface OnboardingTourProps {
  open: boolean;
  onComplete: () => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  open,
  onComplete,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const measure = useCallback(() => {
    if (!open) return;
    const step = STEPS[stepIndex];
    const el = document.getElementById(step.targetId);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const nextRect = el.getBoundingClientRect();
      setRect(nextRect);
    } else {
      setRect(null);
    }
  }, [open, stepIndex]);

  useEffect(() => {
    if (!open) {
      setStepIndex(0);
      return;
    }
    const timer = setTimeout(measure, 120);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, measure]);

  if (!open) return null;

  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  // Position tooltip smartly below or above the highlighted element
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 900;
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const cardWidth = Math.min(340, viewportWidth - 32);

  let cardTop = 140;
  let cardLeft = (viewportWidth - cardWidth) / 2;
  let showAbove = false;

  if (rect) {
    const spaceBelow = viewportHeight - rect.bottom;
    showAbove = spaceBelow < 210 && rect.top > 200;
    cardTop = showAbove
      ? Math.max(16, rect.top - 178)
      : Math.min(viewportHeight - 190, rect.bottom + 18);
    cardLeft = Math.max(
      16,
      Math.min(viewportWidth - cardWidth - 16, rect.left + rect.width / 2 - cardWidth / 2)
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-auto"
      role="dialog"
      aria-modal="false"
      aria-label="Getting started tutorial"
    >
      {/* Transparent click-away layer (cutout shadow provides dimming without dimming the highlighted control) */}
      <div
        className="fixed inset-0 bg-transparent"
        onClick={onComplete}
      />

      {/* Highlight cutout frame */}
      {rect && (
        <div
          className="fixed rounded-xl border-2 border-[#8B5CF6] shadow-[0_0_0_9999px_rgba(8,11,22,0.72)] pointer-events-none transition-all duration-200"
          style={{
            top: Math.max(4, rect.top - 6),
            left: Math.max(4, rect.left - 6),
            width: rect.width + 12,
            height: rect.height + 12,
          }}
          aria-hidden="true"
        />
      )}

      {/* Arrow indicator */}
      {rect && (
        <div
          className="fixed pointer-events-none flex items-center justify-center text-[#A78BFA] transition-all duration-200"
          style={{
            left: Math.max(
              24,
              Math.min(viewportWidth - 48, rect.left + rect.width / 2 - 12)
            ),
            top: showAbove ? rect.top - 34 : rect.bottom + 8,
          }}
          aria-hidden="true"
        >
          <ArrowDown
            className={`w-5 h-5 transition-transform ${showAbove ? 'rotate-0' : 'rotate-180'}`}
          />
        </div>
      )}

      {/* Tutorial Callout */}
      <div
        className="fixed z-50 rounded-xl bg-[#172033] border border-[#8B5CF6]/70 shadow-2xl shadow-black/70 p-4 transition-all duration-200"
        style={{
          top: rect
            ? showAbove
              ? Math.max(16, rect.top - 190)
              : Math.min(viewportHeight - 190, rect.bottom + 32)
            : cardTop,
          left: cardLeft,
          width: cardWidth,
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#A78BFA]">
              Step {stepIndex + 1} of {STEPS.length}
            </p>
            <h3 className="text-sm font-semibold text-white mt-0.5">
              {step.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onComplete}
            aria-label="Skip tutorial"
            className="text-[#A1A1AA] hover:text-white p-1 rounded transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#A1A1AA] mt-2 leading-relaxed">{step.body}</p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onComplete}
            className="text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors px-2 py-1.5"
          >
            Skip tour
          </button>

          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onComplete();
              } else {
                setStepIndex((prev) => prev + 1);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white transition-colors whitespace-nowrap"
          >
            {isLast ? 'Finish' : 'Next'}
            {!isLast && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
