import { useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ListChecks,
  Pencil,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { getCategoryDisplayName, getCopy } from '../i18n';
import type { CategoryItem, LocaleCode, TodoOccurrence } from '../types';

const PRIORITY_COLORS: Record<string, string> = {
  high: '#ef4444',
  medium: '#f59e0b',
  low: '#10b981',
};

interface TaskCardProps {
  item: TodoOccurrence;
  locale: LocaleCode;
  categoryMap: Map<string, CategoryItem>;
  isOverdue?: boolean;
  onToggleOccurrence: (item: TodoOccurrence) => void;
  onEdit: (item: TodoOccurrence) => void;
  onTriggerReminder: (item: TodoOccurrence) => void;
  onAddSubtask: (todoId: string, title: string) => Promise<void>;
  onToggleSubtask: (subtaskId: string, completed: boolean) => Promise<void>;
  onDeleteSubtask: (subtaskId: string) => Promise<void>;
}

export function TaskCard({
  item,
  locale,
  categoryMap,
  isOverdue = false,
  onToggleOccurrence,
  onEdit,
  onTriggerReminder,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
}: TaskCardProps) {
  const t = getCopy(locale);
  const [expanded, setExpanded] = useState(false);
  const [newSubTitle, setNewSubTitle] = useState('');

  const cat = categoryMap.get(item.category);
  const catColor = cat?.color || '#94a3b8';
  const catLabel = getCategoryDisplayName(cat, item.category, locale);
  const doneSub = item.subtasks.filter((s) => s.completed).length;

  const handleAddSub = async () => {
    const trimmed = newSubTitle.trim();
    if (!trimmed) return;
    setNewSubTitle('');
    await onAddSubtask(item.todoId, trimmed);
  };

  return (
    <article
      className={`task-card ${item.completed ? 'is-completed' : ''} ${isOverdue ? 'is-overdue' : ''}`}
    >
      <div className="task-card-main">
        <button
          type="button"
          className={`task-checkbox ${item.completed ? 'checked' : ''}`}
          style={{ borderColor: item.completed ? undefined : PRIORITY_COLORS[item.priority] }}
          onClick={() => onToggleOccurrence(item)}
          aria-label={item.title}
        >
          {item.completed && <Check size={11} strokeWidth={2.8} />}
        </button>

        <div className="task-body" onClick={() => onEdit(item)}>
          <div className="task-title-line">
            <span
              className="priority-indicator"
              style={{ color: PRIORITY_COLORS[item.priority] }}
              title={t.priorities[item.priority]}
            >
              ●
            </span>
            <span className="task-title">{item.title}</span>
            {isOverdue && <obox-tag tone="danger">{t.card.overdueTag}</obox-tag>}
          </div>

          <div className="task-meta-line">
            <span className="meta-item">
              <span className="cat-dot" style={{ backgroundColor: catColor }} />
              {catLabel}
            </span>
            {isOverdue && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-item overdue-date mono">{item.date}</span>
              </>
            )}
            <span className="meta-sep">·</span>
            <span className="meta-item mono">
              <Clock size={11} />
              {item.dueTime || t.card.allDay}
            </span>
            {item.recurrenceType !== 'none' && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-item accent">
                  <Repeat size={11} />
                  {t.recurrence[item.recurrenceType]}
                </span>
              </>
            )}
            {item.reminderEnabled && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-item accent" title={t.modal.reminderLabel}>
                  <Bell size={11} />
                </span>
              </>
            )}
            {item.subtasks.length > 0 && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-item mono">
                  <ListChecks size={11} />
                  {doneSub}/{item.subtasks.length}
                </span>
              </>
            )}
          </div>

          {item.notes && <p className="task-notes">{item.notes}</p>}
        </div>

        <div className="task-actions">
          <obox-tooltip content={t.card.subtasks} placement="top">
            <obox-button
              variant={expanded ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </obox-button>
          </obox-tooltip>
          <obox-tooltip content={t.card.remindNow} placement="top">
            <obox-button variant="ghost" size="xs" onClick={() => onTriggerReminder(item)}>
              <Bell size={13} />
            </obox-button>
          </obox-tooltip>
          <obox-tooltip content={t.card.edit} placement="top">
            <obox-button variant="ghost" size="xs" onClick={() => onEdit(item)}>
              <Pencil size={13} />
            </obox-button>
          </obox-tooltip>
        </div>
      </div>

      {expanded && (
        <div className="subtasks-panel">
          {item.subtasks.map((sub) => (
            <div key={sub.id} className={`subtask-row ${sub.completed ? 'done' : ''}`}>
              <obox-checkbox
                checked={sub.completed}
                onobox-change={(e) => void onToggleSubtask(sub.id, Boolean(e.detail?.checked))}
              />
              <span className="sub-title">{sub.title}</span>
              <obox-button
                variant="ghost"
                size="xs"
                danger
                className="sub-del-btn"
                onClick={() => void onDeleteSubtask(sub.id)}
              >
                <Trash2 size={12} />
              </obox-button>
            </div>
          ))}
          <div className="subtask-add-row">
            <div className="flex-1-min">
              <obox-input
                size="sm"
                value={newSubTitle}
                placeholder={t.card.addSubtaskPlaceholder}
                onobox-input={(e) => setNewSubTitle(String(e.detail?.value ?? ''))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddSub();
                  }
                }}
              />
            </div>
            <obox-button
              variant="secondary"
              size="sm"
              disabled={!newSubTitle.trim()}
              onClick={() => void handleAddSub()}
            >
              <Plus size={12} />
            </obox-button>
          </div>
        </div>
      )}
    </article>
  );
}
