import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { validateAuthForm } from '../utils/briefLogic';
import { Logo } from './Logo';
import { AmbientBackdrop } from './AmbientBackdrop';

type AuthMode = 'signin' | 'signup' | 'forgot';

export const AuthScreen: React.FC = () => {
  const {
    signIn,
    signUp,
    signInWithGoogle,
    requestPasswordReset,
  } = useApp();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setFieldErrors({});
    setFormError(null);
    setInfoNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isGoogleLoading) return;
    setFormError(null);
    setInfoNotice(null);

    const validation = validateAuthForm(mode, { name, email, password });
    setFieldErrors(validation.errors);
    if (!validation.valid) return;

    setIsSubmitting(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else if (mode === 'signup') {
        await signUp(name, email, password);
      } else {
        const msg = await requestPasswordReset(email);
        setInfoNotice(msg);
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Something went wrong. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isSubmitting || isGoogleLoading) return;
    setFormError(null);
    setInfoNotice(null);
    setIsGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In failed. Please try again.'
      );
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#080B16] flex flex-col justify-center items-center px-4 py-6 relative overflow-hidden">
      <AmbientBackdrop />

      <div className="relative z-10 w-full max-w-[440px]">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-5">
          <Logo variant="full" showTagline />
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl bg-[#111827] border border-[#273149] shadow-2xl shadow-black/50 p-6 sm:p-7">
          {/* Mode Tabs */}
          {mode === 'signin' || mode === 'signup' ? (
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0D1222] border border-[#273149] mb-5"
              role="tablist"
              aria-label="Authentication mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-[#172033] text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[#172033] text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>
          ) : (
            <div className="mb-5">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="inline-flex items-center gap-1.5 text-sm text-[#A1A1AA] hover:text-white transition-colors mb-3 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Sign In
              </button>
              <h1 className="text-xl font-semibold text-white">Reset password</h1>
              <p className="text-sm text-[#A1A1AA] mt-1">
                Enter your email address to receive a Firebase password reset link.
              </p>
            </div>
          )}

          {/* Alerts */}
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-3.5 py-2.5 mb-4 text-sm text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {infoNotice && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg bg-[#3B82F6]/10 border border-[#3B82F6]/30 px-3.5 py-2.5 mb-4 text-sm text-[#BFDBFE]"
            >
              <CheckCircle2 className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
              <span>{infoNotice}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-medium text-white mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErrors.name) {
                      setFieldErrors((prev) => ({ ...prev, name: '' }));
                    }
                  }}
                  placeholder="Alex Rivera"
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={
                    fieldErrors.name ? 'auth-name-error' : undefined
                  }
                  disabled={isSubmitting || isGoogleLoading}
                  className="w-full h-11 rounded-lg bg-[#0D1222] border border-[#273149] px-3.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#8B5CF6] transition-colors disabled:opacity-60"
                />
                {fieldErrors.name && (
                  <p
                    id="auth-name-error"
                    className="mt-1.5 text-xs text-[#EF4444]"
                  >
                    {fieldErrors.name}
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-white mb-1.5"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: '' }));
                  }
                }}
                placeholder="you@studio.com"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email ? 'auth-email-error' : undefined
                }
                disabled={isSubmitting || isGoogleLoading}
                className="w-full h-11 rounded-lg bg-[#0D1222] border border-[#273149] px-3.5 text-sm text-white placeholder:text-[#64748B] focus:border-[#8B5CF6] transition-colors disabled:opacity-60"
              />
              {fieldErrors.email && (
                <p
                  id="auth-email-error"
                  className="mt-1.5 text-xs text-[#EF4444]"
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>

            {(mode === 'signin' || mode === 'signup') && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-sm font-medium text-white"
                  >
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'signin' ? 'current-password' : 'new-password'
                    }
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({ ...prev, password: '' }));
                      }
                    }}
                    placeholder={
                      mode === 'signup' ? 'At least 6 characters' : 'Enter password'
                    }
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password ? 'auth-password-error' : undefined
                    }
                    disabled={isSubmitting || isGoogleLoading}
                    className="w-full h-11 rounded-lg bg-[#0D1222] border border-[#273149] pl-3.5 pr-11 text-sm text-white placeholder:text-[#64748B] focus:border-[#8B5CF6] transition-colors disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p
                    id="auth-password-error"
                    className="mt-1.5 text-xs text-[#EF4444]"
                  >
                    {fieldErrors.password}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || isGoogleLoading}
              className="w-full h-11 mt-2 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 active:opacity-90 text-sm font-semibold text-white transition-opacity flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'signin'
                ? isSubmitting
                  ? 'Signing in...'
                  : 'Sign In'
                : mode === 'signup'
                  ? isSubmitting
                    ? 'Creating account...'
                    : 'Create Account'
                  : isSubmitting
                    ? 'Sending reset email...'
                    : 'Send Reset Link'}
            </button>
          </form>

          {(mode === 'signin' || mode === 'signup') && (
            <>
              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#273149]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-[#111827] px-3 text-[#A1A1AA]">or</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isSubmitting || isGoogleLoading}
                className="w-full h-11 rounded-lg bg-[#172033] hover:bg-[#1e2940] border border-[#273149] text-sm font-medium text-white transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
              >
                {isGoogleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <svg
                    className="w-4 h-4 shrink-0"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M12 5c1.6 0 3.05.55 4.19 1.64l3.14-3.14C17.45 1.72 14.97.7 12 .7 7.36.7 3.36 3.36 1.41 7.24l3.66 2.84C5.93 7.2 8.71 5 12 5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62l3.7 2.87c2.16-1.99 3.76-4.92 3.76-8.68z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.07 14.92a7.17 7.17 0 0 1 0-4.54L1.41 7.54a11.3 11.3 0 0 0 0 10.22l3.66-2.84z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23.3c3.06 0 5.63-1.01 7.5-2.75l-3.7-2.87c-1.03.69-2.34 1.1-3.8 1.1-3.29 0-6.07-2.2-7.06-5.16l-3.66 2.84C3.36 20.64 7.36 23.3 12 23.3z"
                    />
                  </svg>
                )}
                <span>
                  {isGoogleLoading ? 'Connecting Google...' : 'Continue with Google'}
                </span>
              </button>
            </>
          )}
        </div>

        <p className="text-center text-xs text-[#A1A1AA] mt-5">
          Secured by Firebase Authentication & Cloud Firestore
        </p>
      </div>
    </div>
  );
};
