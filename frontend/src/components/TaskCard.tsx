import { useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Pencil,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { getCopy } from '../i18n';
import type { LocaleCode, TodoOccurrence } from '../types';

interface TaskCardProps {
  item: TodoOccurrence;
  locale: LocaleCode;
  onToggleOccurrence: (item: TodoOccurrence) => void;
  onEdit: (item: TodoOccurrence) => void;
  onTriggerReminder: (item: TodoOccurrence) => void;
  onAddSubtask: (todoId: string, title: string) => Promise<void>;
  onToggleSubtask: (subtaskId: string, completed: boolean) => Promise<void>;
  onDeleteSubtask: (subtaskId: string) => Promise<void>;
}

const CATEGORY_COLORS: Record<string, string> = {
  work: '#3b82f6',
  personal: '#8b5cf6',
  study: '#06b6d4',
  health: '#10b981',
  other: '#94a3b8',
};

const PRIORITY_COLORS: Record<string, string> = {
  high: '#ef4444',
  medium: '#f59e0b',
  low: '#10b981',
};

export function TaskCard({
  item,
  locale,
  onToggleOccurrence,
  onEdit,
  onTriggerReminder,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
}: TaskCardProps) {
  const t = getCopy(locale);
  const [expanded, setExpanded] = useState(item.subtasks.length > 0 && !item.completed);
  const [newSubTitle, setNewSubTitle] = useState('');
  const doneSubs = item.subtasks.filter((s) => s.completed).length;
  const catColor = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
  const priColor = PRIORITY_COLORS[item.priority] ?? PRIORITY_COLORS.medium;

  const handleAddSub = async () => {
    const trimmed = newSubTitle.trim();
    if (!trimmed) return;
    setNewSubTitle('');
    await onAddSubtask(item.todoId, trimmed);
  };

  return (
    <article className={`task-card ${item.completed ? 'is-completed' : ''}`}>
      <div className="task-card-main">
        <button
          type="button"
          className={`task-checkbox ${item.completed ? 'checked' : ''}`}
          style={!item.completed ? { borderColor: priColor } : undefined}
          aria-label={item.title}
          onClick={() => onToggleOccurrence(item)}
        >
          {item.completed && <Check size={11} strokeWidth={2.8} />}
        </button>

        <div className="task-body" onClick={() => onEdit(item)}>
          <div className="task-title-line">
            <span className="task-title">{item.title}</span>
            {item.priority === 'high' && !item.completed && (
              <span
                className="priority-indicator"
                style={{ color: priColor }}
                title={t.priorities[item.priority]}
              >
                ●
              </span>
            )}
          </div>

          <div className="task-meta-line">
            <span className="meta-item">
              <span className="cat-dot" style={{ backgroundColor: catColor }} />
              {t.categories[item.category]}
            </span>

            {item.dueTime && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-item mono">
                  <Clock size={11} />
                  {item.dueTime}
                </span>
              </>
            )}

            {item.recurrenceType !== 'none' && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-item">
                  <Repeat size={11} />
                  {t.recurrence[item.recurrenceType]}
                </span>
              </>
            )}

            {item.reminderEnabled && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-item accent" title={t.card.remindNow}>
                  <Bell size={11} />
                </span>
              </>
            )}

            {item.subtasks.length > 0 && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-item mono">
                  {doneSubs}/{item.subtasks.length}
                </span>
              </>
            )}
          </div>

          {item.notes && <p className="task-notes">{item.notes}</p>}
        </div>

        <div className="task-actions">
          <button
            type="button"
            className={`icon-btn ${expanded ? 'active-subtle' : ''}`}
            title={t.card.subtasks}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            title={t.card.remindNow}
            onClick={() => onTriggerReminder(item)}
          >
            <Bell size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title={t.card.edit}
            onClick={() => onEdit(item)}
          >
            <Pencil size={13} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="subtasks-panel">
          {item.subtasks.map((sub) => (
            <div key={sub.id} className={`subtask-row ${sub.completed ? 'done' : ''}`}>
              <button
                type="button"
                className={`sub-check ${sub.completed ? 'checked' : ''}`}
                onClick={() => void onToggleSubtask(sub.id, !sub.completed)}
              >
                {sub.completed && <Check size={10} strokeWidth={2.6} />}
              </button>
              <span className="sub-title">{sub.title}</span>
              <button
                type="button"
                className="icon-btn danger sm sub-del-btn"
                onClick={() => void onDeleteSubtask(sub.id)}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          <div className="subtask-add-row">
            <input
              type="text"
              className="subtask-input"
              value={newSubTitle}
              placeholder={t.card.addSubtaskPlaceholder}
              onChange={(e) => setNewSubTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleAddSub();
                }
              }}
            />
            <button
              type="button"
              className="btn sm"
              disabled={!newSubTitle.trim()}
              onClick={() => void handleAddSub()}
            >
              <Plus size={12} />
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
