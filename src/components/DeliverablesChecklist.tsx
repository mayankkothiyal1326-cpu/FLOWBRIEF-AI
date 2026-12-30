import React, { useState } from 'react';
import { Check, Plus, Pencil, Trash2, X } from 'lucide-react';
import type { ChecklistItem, Priority } from '../types';
import { generateId } from '../utils/formatters';
import { getChecklistProgress } from '../utils/briefLogic';

interface DeliverablesChecklistProps {
  items: ChecklistItem[];
  onChange: (nextItems: ChecklistItem[]) => void;
}

const PRIORITIES: Priority[] = ['High', 'Medium', 'Low'];

function priorityTextColor(priority: Priority): string {
  if (priority === 'High') return 'text-[#F87171]';
  if (priority === 'Medium') return 'text-[#FBBF24]';
  return 'text-[#93C5FD]';
}

export const DeliverablesChecklist: React.FC<DeliverablesChecklistProps> = ({
  items,
  onChange,
}) => {
  const [newText, setNewText] = useState('');
  const [newPriority, setNewPriority] = useState<Priority>('Medium');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editingPriority, setEditingPriority] = useState<Priority>('Medium');

  const progress = getChecklistProgress(items);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) return;
    onChange([
      ...items,
      {
        id: generateId('chk'),
        text: trimmed,
        completed: false,
        priority: newPriority,
      },
    ]);
    setNewText('');
  };

  const toggleItem = (id: string) => {
    onChange(
      items.map((item) =>
        item.id === id ? { ...item, completed: !item.completed } : item
      )
    );
  };

  const startEdit = (item: ChecklistItem) => {
    setEditingId(item.id);
    setEditingText(item.text);
    setEditingPriority(item.priority);
  };

  const saveEdit = () => {
    if (!editingId || !editingText.trim()) return;
    onChange(
      items.map((item) =>
        item.id === editingId
          ? { ...item, text: editingText.trim(), priority: editingPriority }
          : item
      )
    );
    setEditingId(null);
    setEditingText('');
  };

  const deleteItem = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const updatePriority = (id: string, priority: Priority) => {
    onChange(
      items.map((item) => (item.id === id ? { ...item, priority } : item))
    );
  };

  return (
    <div className="space-y-4">
      {/* Progress strip */}
      <div className="flex items-center justify-between gap-4 text-xs text-[#A1A1AA]">
        <span className="tabular-nums">
          {progress.completed} of {progress.total} completed ({progress.percent}%)
        </span>
        <div className="flex-1 max-w-[180px] h-1.5 rounded-full bg-[#080B16] overflow-hidden">
          <div
            className="h-full bg-[#22C55E] transition-all duration-200"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </div>

      {/* Checklist items */}
      {items.length === 0 ? (
        <p className="text-sm text-[#A1A1AA] py-2">
          No deliverables yet. Add your first deliverable item below.
        </p>
      ) : (
        <ul className="divide-y divide-[#273149]/80">
          {items.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <li key={item.id} className="py-2.5 flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  role="checkbox"
                  aria-checked={item.completed}
                  aria-label={
                    item.completed
                      ? `Mark "${item.text}" incomplete`
                      : `Mark "${item.text}" complete`
                  }
                  className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    item.completed
                      ? 'bg-[#22C55E] border-[#22C55E] text-[#080B16]'
                      : 'bg-[#080B16] border-[#384664] hover:border-[#8B5CF6]'
                  }`}
                >
                  {item.completed && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                </button>

                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveEdit();
                    }}
                    className="flex-1 flex flex-col sm:flex-row gap-2 min-w-0"
                  >
                    <input
                      type="text"
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      aria-label="Edit deliverable text"
                      autoFocus
                      className="flex-1 min-w-0 h-9 rounded-lg bg-[#080B16] border border-[#8B5CF6] px-3 text-sm text-white"
                    />
                    <select
                      value={editingPriority}
                      onChange={(e) =>
                        setEditingPriority(e.target.value as Priority)
                      }
                      aria-label="Edit deliverable priority"
                      className="h-9 rounded-lg bg-[#080B16] border border-[#273149] px-2.5 text-xs text-white"
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="submit"
                        aria-label="Save deliverable edit"
                        className="h-9 px-3 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-medium text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel deliverable edit"
                        className="h-9 px-2.5 rounded-lg bg-[#172033] text-[#A1A1AA] hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-sm leading-relaxed break-words ${
                          item.completed
                            ? 'line-through text-[#71717A]'
                            : 'text-[#F4F4F5]'
                        }`}
                      >
                        {item.text}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        value={item.priority}
                        onChange={(e) =>
                          updatePriority(item.id, e.target.value as Priority)
                        }
                        aria-label={`Priority for "${item.text}"`}
                        className={`h-7 rounded-md bg-[#080B16] border border-[#273149] px-2 text-xs font-medium cursor-pointer ${priorityTextColor(item.priority)}`}
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p} className="text-white bg-[#111827]">
                            {p}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        aria-label={`Edit deliverable "${item.text}"`}
                        className="p-1.5 rounded-md text-[#A1A1AA] hover:text-white hover:bg-[#172033] transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteItem(item.id)}
                        aria-label={`Delete deliverable "${item.text}"`}
                        className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#EF4444] hover:bg-[#172033] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Add item form */}
      <form
        onSubmit={handleAdd}
        className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#273149]/80"
      >
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Add a deliverable item..."
          aria-label="New deliverable item"
          className="flex-1 min-w-0 h-10 rounded-lg bg-[#080B16] border border-[#273149] px-3 text-sm text-white placeholder:text-[#64748B] focus:border-[#8B5CF6]"
        />
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={newPriority}
            onChange={(e) => setNewPriority(e.target.value as Priority)}
            aria-label="Priority for new deliverable"
            className="h-10 rounded-lg bg-[#080B16] border border-[#273149] px-2.5 text-xs text-white"
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={!newText.trim()}
            className="h-10 px-4 rounded-lg bg-[#172033] hover:bg-[#1f2c45] border border-[#273149] text-sm font-medium text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </form>
    </div>
  );
};
