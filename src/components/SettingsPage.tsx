import React, { useState } from 'react';
import {
  Info,
  LogOut,
  Trash2,
  FolderKanban,
  MessageSquare,
  Save,
  HelpCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatShortDate, getInitials } from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

export const SettingsPage: React.FC = () => {
  const {
    user,
    projects,
    conversations,
    updateProfileName,
    setActiveView,
    clearAllProjects,
    clearAllConversations,
    signOut,
    deleteAccount,
    replayOnboarding,
  } = useApp();

  const [name, setName] = useState(user?.name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  const [confirmClearProjects, setConfirmClearProjects] = useState(false);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!user) return null;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setNameError('Name must be at least 2 characters.');
      return;
    }
    setNameError(null);
    setSavingName(true);
    try {
      await updateProfileName(trimmed);
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          Profile & Settings
        </h1>
        <p className="text-sm text-[#A1A1AA] mt-1">
          Manage your Firebase account, cloud-synced projects, and chat history.
        </p>
      </header>

      {/* Cloud Sync Notice */}
      <div className="flex items-start gap-2.5 rounded-xl bg-[#0D1222] border border-[#273149] px-4 py-3 text-xs text-[#A1A1AA] leading-relaxed">
        <Info className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
        <span>
          <strong className="text-white font-medium">Firebase Cloud Sync Active:</strong>{' '}
          Your profile, projects, briefs, and chat history are stored privately in
          Cloud Firestore under your authenticated account.
        </span>
      </div>

      {/* Profile Information */}
      <section className="rounded-2xl bg-[#111827] border border-[#273149] p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-4">
          <div
            className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#8B5CF6]/30 to-[#3B82F6]/30 border border-[#8B5CF6]/40 flex items-center justify-center text-xl font-semibold text-white shrink-0"
            aria-label="Profile photo placeholder"
          >
            {getInitials(user.name)}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white truncate">
              {user.name}
            </h2>
            <p className="text-sm text-[#A1A1AA] truncate">
              {user.email || user.phoneNumber || 'Authenticated user'}
            </p>
            <p className="text-xs text-[#71717A] mt-0.5 tabular-nums">
              Firebase account · Created {formatShortDate(user.createdAt)}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveName} className="space-y-4 pt-4 border-t border-[#273149]/80">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-name"
                className="block text-sm font-medium text-white mb-1.5"
              >
                Display Name
              </label>
              <input
                id="settings-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                className="w-full h-10 rounded-lg bg-[#0D1222] border border-[#273149] px-3 text-sm text-white focus:border-[#8B5CF6]"
              />
              {nameError && (
                <p className="mt-1 text-xs text-[#EF4444]">{nameError}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="settings-email"
                className="block text-sm font-medium text-white mb-1.5"
              >
                {user.email ? 'Email Address' : 'Phone Number'}
              </label>
              <input
                id="settings-email"
                type="text"
                value={user.email || user.phoneNumber || '—'}
                readOnly
                className="w-full h-10 rounded-lg bg-[#080B16] border border-[#273149] px-3 text-sm text-[#A1A1AA] cursor-not-allowed"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={replayOnboarding}
              className="text-xs font-medium text-[#A1A1AA] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Replay onboarding tutorial
            </button>

            <button
              type="submit"
              disabled={savingName || name.trim() === user.name}
              className="h-9 px-4 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingName ? 'Saving...' : 'Save Name'}
            </button>
          </div>
        </form>
      </section>

      {/* Data Management */}
      <section className="rounded-2xl bg-[#111827] border border-[#273149] divide-y divide-[#273149]/80">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <FolderKanban className="w-5 h-5 text-[#A1A1AA] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-white">Manage Projects</h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5 tabular-nums">
                {projects.length} saved project{projects.length === 1 ? '' : 's'} synced
                to Cloud Firestore.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('projects')}
              className="h-9 px-3 rounded-lg bg-[#172033] hover:bg-[#22304c] border border-[#273149] text-xs font-medium text-white cursor-pointer"
            >
              View Projects
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearProjects(true)}
              disabled={projects.length === 0}
              className="h-9 px-3 rounded-lg bg-[#172033] hover:bg-[#EF4444]/20 border border-[#273149] text-xs font-medium text-[#FCA5A5] disabled:opacity-40 cursor-pointer"
            >
              Clear All
            </button>
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <MessageSquare className="w-5 h-5 text-[#A1A1AA] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-white">Manage History</h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5 tabular-nums">
                {conversations.length} saved conversation
                {conversations.length === 1 ? '' : 's'} in Recent Chats.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmClearHistory(true)}
            disabled={conversations.length === 0}
            className="h-9 px-3 rounded-lg bg-[#172033] hover:bg-[#EF4444]/20 border border-[#273149] text-xs font-medium text-[#FCA5A5] disabled:opacity-40 shrink-0 self-start sm:self-auto cursor-pointer"
          >
            Clear History
          </button>
        </div>
      </section>

      {/* Account Actions */}
      <section className="rounded-2xl bg-[#111827] border border-[#273149] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Session & Account</h2>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Sign out cleanly or permanently remove your Firebase account and cloud data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void signOut()}
            className="h-9 px-3.5 rounded-lg bg-[#172033] hover:bg-[#22304c] border border-[#273149] text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteAccount(true)}
            className="h-9 px-3.5 rounded-lg bg-[#EF4444]/15 hover:bg-[#EF4444]/25 border border-[#EF4444]/40 text-xs font-medium text-[#FCA5A5] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Account
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearProjects}
        title="Clear all saved projects?"
        description="This permanently deletes all saved project briefs from your Cloud Firestore account."
        confirmLabel="Clear projects"
        destructive
        onCancel={() => setConfirmClearProjects(false)}
        onConfirm={async () => {
          await clearAllProjects();
          setConfirmClearProjects(false);
        }}
      />

      <ConfirmDialog
        open={confirmClearHistory}
        title="Clear all chat history?"
        description="This removes every entry in Recent Chats. Your saved projects in My Projects remain intact."
        confirmLabel="Clear history"
        destructive
        onCancel={() => setConfirmClearHistory(false)}
        onConfirm={async () => {
          await clearAllConversations();
          setConfirmClearHistory(false);
        }}
      />

      <ConfirmDialog
        open={confirmDeleteAccount}
        title="Delete account and cloud data?"
        description={`This permanently removes "${user.email || user.phoneNumber || user.name}", all saved projects, briefs, and chat history from Firebase.`}
        confirmLabel="Delete account"
        destructive
        busy={deleting}
        onCancel={() => setConfirmDeleteAccount(false)}
        onConfirm={async () => {
          setDeleting(true);
          try {
            await deleteAccount();
          } finally {
            setDeleting(false);
            setConfirmDeleteAccount(false);
          }
        }}
      />
    </div>
  );
};
