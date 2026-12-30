import React, { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { validateBriefInput } from '../utils/briefLogic';
import formNeuralBg from '../assets/images/form_neural_bg_1798560571877.jpg';

export const CreateBriefView: React.FC = () => {
  const { generateInitialBrief, isGenerating } = useApp();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateBriefInput(title, description);
    setErrors(validation.errors);
    if (!validation.valid) return;

    await generateInitialBrief({ title, description });
  };

  return (
    <div className="relative flex-1 flex flex-col justify-center items-center px-4 sm:px-8 py-6 sm:py-8">
      <div className="w-full max-w-[680px] space-y-5 animate-view-enter">
        <div className="text-center">
          <h1 className="text-3xl sm:text-[38px] font-bold tracking-[-0.025em] leading-[1.15] text-white">
            Create Your Brief
          </h1>
          <p className="text-sm sm:text-[15px] text-[#A1A1AA] mt-2 max-w-lg mx-auto leading-relaxed">
            Turn rough ideas and client messages into structured, shareable project
            briefs with clear requirements and follow-up questions.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="relative overflow-hidden rounded-2xl bg-[#080B16] border border-[#2C3A5B] shadow-2xl shadow-black/55 p-5 sm:p-7 transition-colors hover:border-[#3D4E78]"
        >
          {/* Custom AI neural-network background strictly scoped to the form container */}
          <div
            className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat scale-[1.01]"
            style={{ backgroundImage: `url(${formNeuralBg})` }}
            aria-hidden="true"
          />
          {/* Subtle dark navy readability overlay with restrained ambient edge glow */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 80% 70% at 50% 48%, rgba(8,11,22,0.70) 0%, rgba(8,11,22,0.48) 60%, rgba(8,11,22,0.60) 100%)',
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#8B5CF6]/70 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-x-16 bottom-0 h-px bg-gradient-to-r from-transparent via-[#3B82F6]/45 to-transparent"
            aria-hidden="true"
          />

          {/* Existing form content layered cleanly above the background */}
          <div className="relative z-10 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="onboarding-project-title"
                className="block text-sm font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]"
              >
                Project Title
              </label>
              <input
                id="onboarding-project-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) setErrors((prev) => ({ ...prev, title: '' }));
                }}
                placeholder="e.g., Spice Route Cloud Kitchen or Client Onboarding Portal"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'brief-title-error' : undefined}
                disabled={isGenerating}
                className="w-full h-11 rounded-xl bg-[#0B1020]/88 backdrop-blur-[2px] border border-[#2F3D5E] px-4 text-[15px] text-white placeholder:text-[#7B8AA5] hover:border-[#435680] focus:border-[#8B5CF6] focus:shadow-[0_0_0_3px_rgba(139,92,246,0.22)] transition-all disabled:opacity-60"
              />
              {errors.title && (
                <p id="brief-title-error" className="text-xs text-[#EF4444]">
                  {errors.title}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="onboarding-project-description"
                  className="block text-sm font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]"
                >
                  Project Description
                </label>
                <span className="text-xs text-[#C4CBDA] tabular-nums">
                  {description.length} chars
                </span>
              </div>
              <textarea
                id="onboarding-project-description"
                rows={6}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (errors.description) {
                    setErrors((prev) => ({ ...prev, description: '' }));
                  }
                }}
                placeholder="Describe what you want to build, who will use it, and any rough notes or goals. Unclear details are completely fine — you will get tailored questions right after analysis."
                aria-invalid={Boolean(errors.description)}
                aria-describedby={
                  errors.description ? 'brief-description-error' : undefined
                }
                disabled={isGenerating}
                className="w-full rounded-xl bg-[#0B1020]/88 backdrop-blur-[2px] border border-[#2F3D5E] px-4 py-3 text-[15px] text-white placeholder:text-[#7B8AA5] hover:border-[#435680] focus:border-[#8B5CF6] focus:shadow-[0_0_0_3px_rgba(139,92,246,0.22)] transition-all resize-y min-h-[144px] leading-relaxed disabled:opacity-60"
              />
              {errors.description && (
                <p
                  id="brief-description-error"
                  className="text-xs text-[#EF4444]"
                >
                  {errors.description}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2.5 border-t border-[#324163]/70">
              <p className="text-xs text-[#B8C0D2]">
                Cloud-synced brief · Saved privately to your Firebase account
              </p>
              <button
                id="onboarding-generate-brief"
                type="submit"
                disabled={isGenerating}
                className="h-11 px-6 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] text-sm font-semibold text-white transition-all duration-150 hover:shadow-[0_8px_28px_rgba(139,92,246,0.40)] active:opacity-95 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-65 disabled:shadow-none cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Analysing...
                  </>
                ) : (
                  <>
                    Generate Brief
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
