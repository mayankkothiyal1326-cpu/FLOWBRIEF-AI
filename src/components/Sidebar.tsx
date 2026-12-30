import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  FolderKanban,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare,
  Pencil,
  Trash2,
  Check,
  X,
  LogOut,
  ChevronDown,
  HelpCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { filterConversations } from '../utils/briefLogic';
import { formatRelativeDate, getInitials } from '../utils/formatters';
import { Logo } from './Logo';
import { ConfirmDialog } from './ConfirmDialog';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const {
    user,
    activeView,
    setActiveView,
    conversations,
    dataLoading,
    dataError,
    retryDataSync,
    activeConversationId,
    startNewBrief,
    openConversation,
    renameConversation,
    deleteConversation,
    projects,
    signOut,
    replayOnboarding,
  } = useApp();

  const [chatQuery, setChatQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const filteredChats = useMemo(
    () => filterConversations(conversations, chatQuery),
    [conversations, chatQuery]
  );

  const handleSelectNewBrief = () => {
    startNewBrief();
    onCloseMobile();
  };

  const handleSelectNav = (view: 'projects' | 'settings') => {
    setActiveView(view);
    onCloseMobile();
  };

  const handleOpenChat = (id: string) => {
    openConversation(id);
    onCloseMobile();
  };

  const startRename = (id: string, title: string) => {
    setEditingId(id);
    setEditingTitle(title);
  };

  const commitRename = async () => {
    if (editingId && editingTitle.trim()) {
      await renameConversation(editingId, editingTitle);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const isCollapsed = !isMobileDrawer && collapsed;

    return (
      <div className="flex flex-col h-full bg-[#0D1222]/78 border-r border-[#273149]">
        {/* Top brand row */}
        <div
          className={`flex items-center h-16 px-3.5 border-b border-[#273149]/80 shrink-0 ${
            isCollapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!isCollapsed && <Logo />}
          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#172033] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#172033] transition-colors shrink-0"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Primary Action + Nav */}
        <div className="p-3 space-y-2 shrink-0">
          <button
            type="button"
            onClick={handleSelectNewBrief}
            title="New Brief"
            aria-label="New Brief"
            className={`w-full h-10 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 text-sm font-semibold text-white transition-opacity flex items-center cursor-pointer ${
              isCollapsed ? 'justify-center px-0' : 'justify-center gap-2 px-3'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            {!isCollapsed && <span className="whitespace-nowrap">New Brief</span>}
          </button>

          <nav className="space-y-0.5 pt-1" aria-label="Workspace navigation">
            <button
              type="button"
              onClick={() => handleSelectNav('projects')}
              title="My Projects"
              aria-label="My Projects"
              aria-current={activeView === 'projects' ? 'page' : undefined}
              className={`w-full h-9 rounded-lg px-2.5 flex items-center gap-2.5 text-sm transition-colors cursor-pointer ${
                isCollapsed ? 'justify-center' : 'justify-between'
              } ${
                activeView === 'projects'
                  ? 'bg-[#172033] text-white font-medium'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-[#172033]/60'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <FolderKanban className="w-4 h-4 shrink-0" />
                {!isCollapsed && (
                  <span className="truncate whitespace-nowrap">My Projects</span>
                )}
              </span>
              {!isCollapsed && projects.length > 0 && (
                <span className="text-xs text-[#A1A1AA] tabular-nums">
                  {projects.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectNav('settings')}
              title="Settings"
              aria-label="Settings"
              aria-current={activeView === 'settings' ? 'page' : undefined}
              className={`w-full h-9 rounded-lg px-2.5 flex items-center gap-2.5 text-sm transition-colors cursor-pointer ${
                isCollapsed ? 'justify-center' : ''
              } ${
                activeView === 'settings'
                  ? 'bg-[#172033] text-white font-medium'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-[#172033]/60'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              {!isCollapsed && (
                <span className="truncate whitespace-nowrap">Settings</span>
              )}
            </button>
          </nav>
        </div>

        {/* Recent Chats */}
        {!isCollapsed ? (
          <div className="flex-1 min-h-0 flex flex-col border-t border-[#273149]/80 pt-3">
            <div className="px-3 mb-2">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-[#A1A1AA]">
                  Recent Chats
                </span>
                <span className="text-xs text-[#A1A1AA] tabular-nums">
                  {conversations.length}
                </span>
              </div>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={chatQuery}
                  onChange={(e) => setChatQuery(e.target.value)}
                  placeholder="Search chats..."
                  aria-label="Search recent chats"
                  className="w-full h-8 rounded-lg bg-[#080B16] border border-[#273149] pl-8 pr-2.5 text-xs text-white placeholder:text-[#64748B] focus:border-[#8B5CF6] transition-colors"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
              {dataLoading && conversations.length === 0 ? (
                <p className="text-xs text-[#64748B] px-2.5 py-4 text-center leading-relaxed">
                  Loading recent chats...
                </p>
              ) : dataError && conversations.length === 0 ? (
                <div className="px-2.5 py-4 text-center space-y-2">
                  <p className="text-xs text-[#FCA5A5] leading-relaxed">
                    Could not load chats.
                  </p>
                  <button
                    type="button"
                    onClick={retryDataSync}
                    className="text-xs font-medium text-[#A78BFA] hover:text-white underline cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : filteredChats.length === 0 ? (
                <p className="text-xs text-[#64748B] px-2.5 py-4 text-center leading-relaxed">
                  {conversations.length === 0
                    ? 'Your brief conversations will save here automatically.'
                    : 'No matching conversations found.'}
                </p>
              ) : (
                filteredChats.map((chat) => {
                  const isActive =
                    activeView === 'brief' && activeConversationId === chat.id;
                  const isEditing = editingId === chat.id;

                  return (
                    <div
                      key={chat.id}
                      className={`group rounded-lg px-2 py-1.5 transition-colors ${
                        isActive ? 'bg-[#172033]' : 'hover:bg-[#172033]/55'
                      }`}
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitRename();
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            aria-label="Rename conversation"
                            autoFocus
                            className="flex-1 min-w-0 h-7 rounded bg-[#080B16] border border-[#8B5CF6] px-2 text-xs text-white"
                          />
                          <button
                            type="submit"
                            aria-label="Save conversation name"
                            className="p-1 text-[#22C55E] hover:bg-[#080B16] rounded"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="p-1 text-[#A1A1AA] hover:text-white rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenChat(chat.id)}
                            className="flex-1 min-w-0 text-left flex items-start gap-2 py-0.5 cursor-pointer"
                          >
                            <MessageSquare
                              className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                                isActive ? 'text-[#8B5CF6]' : 'text-[#64748B]'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-xs truncate ${
                                  isActive
                                    ? 'text-white font-medium'
                                    : 'text-[#E4E4E7]'
                                }`}
                              >
                                {chat.title}
                              </div>
                              <div className="text-[11px] text-[#71717A] tabular-nums mt-0.5">
                                {formatRelativeDate(chat.updatedAt)}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 md:hidden md:group-hover:flex md:group-focus-within:flex shrink-0">
                            <button
                              type="button"
                              onClick={() => startRename(chat.id, chat.title)}
                              aria-label={`Rename chat "${chat.title}"`}
                              className="p-1 text-[#A1A1AA] hover:text-white rounded hover:bg-[#080B16]/70"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({ id: chat.id, title: chat.title })
                              }
                              aria-label={`Delete chat "${chat.title}"`}
                              className="p-1 text-[#A1A1AA] hover:text-[#EF4444] rounded hover:bg-[#080B16]/70"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1" />
        )}

        {/* Profile / Account Menu */}
        {user && (
          <div className="relative border-t border-[#273149]/80 p-2.5 shrink-0">
            {profileMenuOpen && (
              <div
                role="menu"
                className={`absolute bottom-[calc(100%+6px)] z-30 rounded-xl bg-[#172033] border border-[#273149] shadow-xl shadow-black/50 py-1.5 w-56 ${
                  isCollapsed ? 'left-2' : 'left-2.5 right-2.5 w-auto'
                }`}
              >
                <div className="px-3 py-2 border-b border-[#273149]/80">
                  <p className="text-xs font-medium text-white truncate">
                    {user.name}
                  </p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">
                    {user.email || user.phoneNumber || 'Firebase account'}
                  </p>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    handleSelectNav('settings');
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-[#E4E4E7] hover:bg-[#111827] flex items-center gap-2"
                >
                  <Settings className="w-3.5 h-3.5 text-[#A1A1AA]" />
                  Profile & Settings
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    replayOnboarding();
                    onCloseMobile();
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-[#E4E4E7] hover:bg-[#111827] flex items-center gap-2"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-[#A1A1AA]" />
                  Replay Tutorial
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    void signOut();
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-[#FCA5A5] hover:bg-[#111827] flex items-center gap-2"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              aria-label="Account menu"
              className={`w-full rounded-lg p-1.5 hover:bg-[#172033] transition-colors flex items-center gap-2.5 cursor-pointer ${
                isCollapsed ? 'justify-center' : ''
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#8B5CF6]/30 to-[#3B82F6]/30 border border-[#8B5CF6]/40 flex items-center justify-center text-xs font-semibold text-white shrink-0">
                {getInitials(user.name)}
              </div>
              {!isCollapsed && (
                <>
                  <div className="min-w-0 flex-1 text-left">
                    <div className="text-xs font-medium text-white truncate">
                      {user.name}
                    </div>
                    <div className="text-[11px] text-[#A1A1AA] truncate">
                      {user.email || user.phoneNumber || 'Cloud account'}
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#A1A1AA] transition-transform shrink-0 ${
                      profileMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop persistent collapsible sidebar */}
      <aside
        className={`hidden md:block shrink-0 h-full overflow-hidden transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[272px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile slide-in drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete chat history entry?"
        description={
          deleteTarget
            ? `This removes "${deleteTarget.title}" from Recent Chats. Your saved project brief remains in My Projects.`
            : ''
        }
        confirmLabel="Delete chat"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteConversation(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </>
  );
};
