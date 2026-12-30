import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  FolderOpen,
  Check,
  X,
  ArrowUpDown,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { BriefStatus, ProjectSortOption } from '../types';
import { filterAndSortProjects } from '../utils/briefLogic';
import { formatShortDate } from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';

function statusColor(status: BriefStatus): string {
  if (status === 'Final Brief Ready') return 'text-[#22C55E]';
  if (status === 'Requirements Updated') return 'text-[#3B82F6]';
  return 'text-[#F59E0B]';
}

export const ProjectsPage: React.FC = () => {
  const {
    projects,
    dataLoading,
    dataError,
    retryDataSync,
    openProject,
    renameProject,
    deleteProject,
    startNewBrief,
  } = useApp();

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ProjectSortOption>({
    field: 'updatedAt',
    direction: 'desc',
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const visibleProjects = useMemo(
    () => filterAndSortProjects(projects, query, sort),
    [projects, query, sort]
  );

  const handleSortChange = (value: string) => {
    const [field, direction] = value.split(':') as [
      ProjectSortOption['field'],
      ProjectSortOption['direction'],
    ];
    setSort({ field, direction });
  };

  const startRename = (id: string, title: string) => {
    setEditingId(id);
    setEditingTitle(title);
  };

  const commitRename = async () => {
    if (editingId && editingTitle.trim()) {
      await renameProject(editingId, editingTitle);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            My Projects
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Structured briefs saved locally on this device, separate from chat history.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewBrief}
          className="h-10 px-4 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 text-sm font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Brief
        </button>
      </header>

      {/* Search & Sort toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects by title or status..."
            aria-label="Search projects"
            className="w-full h-10 rounded-lg bg-[#111827] border border-[#273149] pl-9 pr-3 text-sm text-white placeholder:text-[#64748B] focus:border-[#8B5CF6]"
          />
        </div>

        <div className="relative sm:w-56 shrink-0">
          <ArrowUpDown
            className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <select
            value={`${sort.field}:${sort.direction}`}
            onChange={(e) => handleSortChange(e.target.value)}
            aria-label="Sort projects"
            className="w-full h-10 rounded-lg bg-[#111827] border border-[#273149] pl-9 pr-3 text-sm text-white focus:border-[#8B5CF6] cursor-pointer"
          >
            <option value="updatedAt:desc">Last updated (newest)</option>
            <option value="updatedAt:asc">Last updated (oldest)</option>
            <option value="title:asc">Title (A–Z)</option>
            <option value="title:desc">Title (Z–A)</option>
            <option value="status:desc">Status (most complete)</option>
            <option value="status:asc">Status (earliest stage)</option>
          </select>
        </div>
      </div>

      {/* Empty, Loading, Error, or Populated Table/List */}
      {dataLoading && projects.length === 0 ? (
        <div className="rounded-2xl bg-[#111827] border border-[#273149] px-6 py-14 text-center">
          <p className="text-sm text-[#A1A1AA]">Loading your saved projects...</p>
        </div>
      ) : dataError && projects.length === 0 ? (
        <div className="rounded-2xl bg-[#111827] border border-[#EF4444]/40 px-6 py-12 text-center">
          <h2 className="text-base font-semibold text-white">Could not load projects</h2>
          <p className="text-sm text-[#A1A1AA] mt-1.5 max-w-md mx-auto leading-relaxed">
            {dataError}
          </p>
          <button
            type="button"
            onClick={retryDataSync}
            className="mt-5 h-9 px-4 rounded-lg bg-[#172033] hover:bg-[#22304c] border border-[#273149] text-sm font-medium text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl bg-[#111827] border border-[#273149] px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-white">No projects yet</h2>
          <p className="text-sm text-[#A1A1AA] mt-1.5 max-w-sm mx-auto leading-relaxed">
            Create your first project brief to turn a rough idea into structured
            requirements and a client checklist.
          </p>
          <button
            type="button"
            onClick={startNewBrief}
            className="mt-5 h-10 px-5 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Your First Brief
          </button>
        </div>
      ) : visibleProjects.length === 0 ? (
        <div className="rounded-xl bg-[#111827] border border-[#273149] px-6 py-10 text-center">
          <p className="text-sm text-[#A1A1AA]">
            No projects match "{query}". Try a different keyword.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#111827] border border-[#273149] overflow-hidden">
          <div className="hidden md:grid grid-cols-[minmax(0,1fr)_180px_130px_180px] gap-4 px-5 py-3 border-b border-[#273149] text-xs font-medium text-[#A1A1AA]">
            <div>Project Title</div>
            <div>Status</div>
            <div>Last Updated</div>
            <div className="text-right">Actions</div>
          </div>

          <ul className="divide-y divide-[#273149]/80">
            {visibleProjects.map((project) => {
              const isEditing = editingId === project.id;
              return (
                <li
                  key={project.id}
                  className="px-4 sm:px-5 py-3.5 hover:bg-[#172033]/40 transition-colors"
                >
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_180px_130px_180px] gap-3 md:gap-4 items-center">
                    {/* Title */}
                    <div className="min-w-0">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitRename();
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            aria-label="New project title"
                            autoFocus
                            className="flex-1 min-w-0 h-8 rounded-lg bg-[#080B16] border border-[#8B5CF6] px-2.5 text-sm text-white"
                          />
                          <button
                            type="submit"
                            aria-label="Save project title"
                            className="p-1.5 rounded bg-[#8B5CF6] text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="p-1.5 rounded bg-[#172033] text-[#A1A1AA] hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openProject(project.id)}
                          className="text-left text-sm font-medium text-white hover:text-[#A78BFA] transition-colors truncate block max-w-full cursor-pointer"
                        >
                          {project.title}
                        </button>
                      )}
                    </div>

                    {/* Status & Date inline on mobile */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:contents text-xs">
                      <div className={`font-medium ${statusColor(project.status)}`}>
                        {project.status}
                      </div>
                      <div className="text-[#A1A1AA] tabular-nums">
                        {formatShortDate(project.updatedAt)}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center md:justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openProject(project.id)}
                        className="h-8 px-3 rounded-lg bg-[#172033] hover:bg-[#22304c] border border-[#273149] text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => startRename(project.id, project.title)}
                        aria-label={`Rename project "${project.title}"`}
                        className="h-8 w-8 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#172033] inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({ id: project.id, title: project.title })
                        }
                        aria-label={`Delete project "${project.title}"`}
                        className="h-8 w-8 rounded-lg text-[#A1A1AA] hover:text-[#EF4444] hover:bg-[#172033] inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete project?"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}" and its saved brief from this device?`
            : ''
        }
        confirmLabel="Delete project"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteProject(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
