import { useEffect, useState } from 'react';
import { Bell, Plus, Trash2, X } from 'lucide-react';
import { getCopy } from '../i18n';
import type {
  CategoryKey,
  LocaleCode,
  PriorityKey,
  RecurrenceType,
  SubtaskItem,
  TodoFormValues,
} from '../types';

interface TaskModalProps {
  open: boolean;
  locale: LocaleCode;
  initial: TodoFormValues | null;
  onClose: () => void;
  onSave: (values: TodoFormValues) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const CATEGORIES: CategoryKey[] = ['work', 'personal', 'study', 'health', 'other'];
const PRIORITIES: PriorityKey[] = ['high', 'medium', 'low'];
const RECURRENCES: RecurrenceType[] = ['none', 'daily', 'weekly', 'monthly'];

export function TaskModal({
  open,
  locale,
  initial,
  onClose,
  onSave,
  onDelete,
}: TaskModalProps) {
  const t = getCopy(locale);
  const [form, setForm] = useState<TodoFormValues>({
    title: '',
    notes: '',
    category: 'work',
    priority: 'medium',
    startDate: '',
    dueTime: '',
    recurrenceType: 'none',
    recurrenceInterval: 1,
    recurrenceWeekdays: [],
    recurrenceEndDate: '',
    reminderEnabled: false,
    reminderMinutes: 10,
    subtasks: [],
  });
  const [subDraft, setSubDraft] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (open && initial) {
      setForm({
        ...initial,
        subtasks: initial.subtasks.map((s) => ({ ...s })),
        recurrenceWeekdays: [...initial.recurrenceWeekdays],
      });
      setSubDraft('');
      setErrorMsg('');
      setConfirmDelete(false);
    }
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleWeekday = (day: number) => {
    setForm((prev) => {
      const exists = prev.recurrenceWeekdays.includes(day);
      const next = exists
        ? prev.recurrenceWeekdays.filter((d) => d !== day)
        : [...prev.recurrenceWeekdays, day].sort((a, b) => a - b);
      return { ...prev, recurrenceWeekdays: next };
    });
  };

  const addDraftSubtask = () => {
    const title = subDraft.trim();
    if (!title) return;
    const item: SubtaskItem = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      completed: false,
    };
    setForm((prev) => ({ ...prev, subtasks: [...prev.subtasks, item] }));
    setSubDraft('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setErrorMsg(t.modal.titleRequired);
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await onSave({ ...form, title: form.title.trim() });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!form.id || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await onDelete(form.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <form className="modal-dialog" onSubmit={(e) => void handleSubmit(e)}>
        <div className="modal-header">
          <h2 className="modal-title">{form.id ? t.modal.editTitle : t.modal.createTitle}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {errorMsg && <div className="form-error">{errorMsg}</div>}

          <div className="form-field">
            <label className="form-label">{t.modal.titleLabel}</label>
            <input
              type="text"
              className="form-input"
              autoFocus
              value={form.title}
              placeholder={t.modal.titlePlaceholder}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            />
          </div>

          <div className="form-field">
            <label className="form-label">{t.modal.notesLabel}</label>
            <textarea
              className="form-textarea"
              rows={3}
              value={form.notes}
              placeholder={t.modal.notesPlaceholder}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label">{t.modal.categoryLabel}</label>
              <select
                className="form-select"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as CategoryKey }))}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t.categories[c]}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">{t.modal.priorityLabel}</label>
              <select
                className="form-select"
                value={form.priority}
                onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value as PriorityKey }))}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t.priorities[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label">{t.modal.startDateLabel}</label>
              <input
                type="date"
                className="form-input mono"
                value={form.startDate}
                onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label className="form-label">{t.modal.dueTimeLabel}</label>
              <input
                type="time"
                className="form-input mono"
                value={form.dueTime}
                onChange={(e) => setForm((p) => ({ ...p, dueTime: e.target.value }))}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label">{t.modal.recurrenceLabel}</label>
              <select
                className="form-select"
                value={form.recurrenceType}
                onChange={(e) =>
                  setForm((p) => ({ ...p, recurrenceType: e.target.value as RecurrenceType }))
                }
              >
                {RECURRENCES.map((r) => (
                  <option key={r} value={r}>
                    {t.recurrence[r]}
                  </option>
                ))}
              </select>
            </div>
            {form.recurrenceType !== 'none' && (
              <div className="form-field">
                <label className="form-label">{t.modal.intervalLabel}</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  className="form-input mono"
                  value={form.recurrenceInterval}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      recurrenceInterval: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                />
              </div>
            )}
          </div>

          {form.recurrenceType === 'weekly' && (
            <div className="form-field">
              <label className="form-label">{t.modal.weekdaysLabel}</label>
              <div className="weekday-row">
                {t.weekdaysShort.map((label, idx) => {
                  const dayNum = idx + 1;
                  const active = form.recurrenceWeekdays.includes(dayNum);
                  return (
                    <button
                      key={dayNum}
                      type="button"
                      className={`weekday-btn ${active ? 'active' : ''}`}
                      onClick={() => toggleWeekday(dayNum)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {form.recurrenceType !== 'none' && (
            <div className="form-field">
              <label className="form-label">{t.modal.endDateLabel}</label>
              <input
                type="date"
                className="form-input mono"
                value={form.recurrenceEndDate}
                onChange={(e) => setForm((p) => ({ ...p, recurrenceEndDate: e.target.value }))}
              />
            </div>
          )}

          <div className="form-field">
            <label className="form-label">{t.modal.reminderLabel}</label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={form.reminderEnabled}
                onChange={(e) => setForm((p) => ({ ...p, reminderEnabled: e.target.checked }))}
              />
              <Bell size={13} />
              <span>{t.modal.reminderEnable}</span>
            </label>
          </div>

          <div className="form-field">
            <label className="form-label">{t.modal.subtasksLabel}</label>
            <div className="modal-subtasks">
              {form.subtasks.map((sub, idx) => (
                <div key={sub.id} className="modal-sub-row">
                  <input
                    type="checkbox"
                    checked={sub.completed}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setForm((p) => ({
                        ...p,
                        subtasks: p.subtasks.map((s, i) =>
                          i === idx ? { ...s, completed: checked } : s,
                        ),
                      }));
                    }}
                  />
                  <input
                    type="text"
                    className="form-input sm"
                    value={sub.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((p) => ({
                        ...p,
                        subtasks: p.subtasks.map((s, i) => (i === idx ? { ...s, title: val } : s)),
                      }));
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn danger sm"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        subtasks: p.subtasks.filter((_, i) => i !== idx),
                      }))
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <div className="modal-sub-add">
                <input
                  type="text"
                  className="form-input sm"
                  value={subDraft}
                  placeholder={t.modal.subtaskInputPlaceholder}
                  onChange={(e) => setSubDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDraftSubtask();
                    }
                  }}
                />
                <button type="button" className="btn sm" onClick={addDraftSubtask}>
                  <Plus size={13} />
                  {t.modal.addSubtask}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <div>
            {form.id && onDelete && (
              <button
                type="button"
                className={`btn danger ${confirmDelete ? 'confirm' : ''}`}
                disabled={saving}
                onClick={() => void handleDelete()}
              >
                <Trash2 size={13} />
                {confirmDelete ? t.modal.confirmDelete : t.modal.delete}
              </button>
            )}
          </div>
          <div className="modal-footer-right">
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              {t.modal.cancel}
            </button>
            <button type="submit" className="btn primary" disabled={saving}>
              {t.modal.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
