import React from 'react';

interface LogoProps {
  compact?: boolean;
  showTagline?: boolean;
  variant?: 'inline' | 'full';
  size?: 'sm' | 'md';
}

export const Logo: React.FC<LogoProps> = ({
  compact = false,
  showTagline = false,
  variant = 'inline',
  size = 'md',
}) => {
  if (variant === 'full') {
    return (
      <div className="flex flex-col items-center text-center select-none">
        <div className="rounded-2xl bg-[#FFF9EF] border border-[#E8DEC9]/90 shadow-lg shadow-black/35 px-5 py-3 inline-flex items-center justify-center">
          <img
            src="/assets/flowbrief-logo-transparent.png"
            alt="FLOWBRIEF AI — Artificial Intelligence"
            className="w-[116px] h-auto object-contain block"
          />
        </div>
        {showTagline && (
          <p className="text-sm text-[#A1A1AA] mt-3">
            Turn Vague Ideas into Clear Project Briefs.
          </p>
        )}
      </div>
    );
  }

  const boxSize = size === 'sm' ? 'w-7 h-7 rounded-md p-[3px]' : 'w-8 h-8 rounded-lg p-[3px]';

  return (
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${boxSize} bg-[#FFF9EF] border border-[#E8DEC9]/80 shadow-sm flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <img
          src="/assets/flowbrief-mark-transparent.png"
          alt="FLOWBRIEF AI logo"
          className="w-full h-full object-contain block"
        />
      </div>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="font-semibold tracking-tight text-[15px] text-white whitespace-nowrap">
            FLOWBRIEF AI
          </div>
          {showTagline && (
            <p className="text-xs text-[#A1A1AA] whitespace-nowrap mt-0.5">
              Turn Vague Ideas into Clear Project Briefs.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
