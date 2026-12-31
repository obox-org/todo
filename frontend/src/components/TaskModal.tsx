import { useEffect, useState } from 'react';
import { Bell, Plus, Trash2, X } from 'lucide-react';
import { getCategoryDisplayName, getCopy } from '../i18n';
import type {
  CategoryItem,
  LocaleCode,
  PriorityKey,
  RecurrenceType,
  TodoFormValues,
} from '../types';

const PRIORITIES: PriorityKey[] = ['high', 'medium', 'low'];
const RECURRENCES: RecurrenceType[] = ['none', 'daily', 'weekly', 'monthly'];

interface TaskModalProps {
  open: boolean;
  locale: LocaleCode;
  categories: CategoryItem[];
  initial: TodoFormValues | null;
  onClose: () => void;
  onSave: (values: TodoFormValues) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

export function TaskModal({
  open,
  locale,
  categories,
  initial,
  onClose,
  onSave,
  onDelete,
}: TaskModalProps) {
  const t = getCopy(locale);
  const [form, setForm] = useState<TodoFormValues | null>(null);
  const [subDraft, setSubDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (open && initial) {
      const fallbackCat = categories[0]?.id ?? 'other';
      const validCat = categories.some((c) => c.id === initial.category)
        ? initial.category
        : initial.category || fallbackCat;
      setForm({
        ...initial,
        category: validCat,
        subtasks: initial.subtasks ? initial.subtasks.map((s) => ({ ...s })) : [],
        recurrenceWeekdays: initial.recurrenceWeekdays ? [...initial.recurrenceWeekdays] : [],
      });
      setSubDraft('');
      setError('');
      setConfirmDelete(false);
    }
  }, [open, initial, categories]);

  if (!open || !form) return null;

  const toggleWeekday = (day: number) => {
    setForm((prev) => {
      if (!prev) return prev;
      const set = new Set(prev.recurrenceWeekdays);
      if (set.has(day)) set.delete(day);
      else set.add(day);
      return { ...prev, recurrenceWeekdays: Array.from(set).sort((a, b) => a - b) };
    });
  };

  const addDraftSubtask = () => {
    const trimmed = subDraft.trim();
    if (!trimmed) return;
    setForm((prev) =>
      prev
        ? {
            ...prev,
            subtasks: [
              ...prev.subtasks,
              { id: `draft-${Date.now()}-${Math.random()}`, title: trimmed, completed: false },
            ],
          }
        : prev,
    );
    setSubDraft('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setError(t.modal.titleRequired);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({ ...form, title: form.title.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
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
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const selectedCat = categories.find((c) => c.id === form.category);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div className="modal-header">
          <h2 className="modal-title">{form.id ? t.modal.editTitle : t.modal.createTitle}</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="form-error">{error}</div>}

          <div className="form-field">
            <label className="form-label">{t.modal.titleLabel}</label>
            <input
              type="text"
              className="form-input"
              value={form.title}
              placeholder={t.modal.titlePlaceholder}
              autoFocus
              onChange={(e) => setForm((p) => (p ? { ...p, title: e.target.value } : p))}
            />
          </div>

          <div className="form-field">
            <label className="form-label">{t.modal.notesLabel}</label>
            <textarea
              className="form-textarea"
              rows={3}
              value={form.notes}
              placeholder={t.modal.notesPlaceholder}
              onChange={(e) => setForm((p) => (p ? { ...p, notes: e.target.value } : p))}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label">
                {t.modal.categoryLabel}
                {selectedCat && (
                  <span
                    className="cat-dot inline-dot"
                    style={{ backgroundColor: selectedCat.color }}
                  />
                )}
              </label>
              <select
                className="form-select"
                value={form.category}
                onChange={(e) => setForm((p) => (p ? { ...p, category: e.target.value } : p))}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getCategoryDisplayName(c, c.id, locale)}
                  </option>
                ))}
                {!categories.some((c) => c.id === form.category) && form.category && (
                  <option value={form.category}>
                    {getCategoryDisplayName(undefined, form.category, locale)}
                  </option>
                )}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label">{t.modal.priorityLabel}</label>
              <select
                className="form-select"
                value={form.priority}
                onChange={(e) =>
                  setForm((p) => (p ? { ...p, priority: e.target.value as PriorityKey } : p))
                }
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
                onChange={(e) => setForm((p) => (p ? { ...p, startDate: e.target.value } : p))}
              />
            </div>

            <div className="form-field">
              <label className="form-label">{t.modal.dueTimeLabel}</label>
              <input
                type="time"
                className="form-input mono"
                value={form.dueTime}
                onChange={(e) => setForm((p) => (p ? { ...p, dueTime: e.target.value } : p))}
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
                  setForm((p) =>
                    p ? { ...p, recurrenceType: e.target.value as RecurrenceType } : p,
                  )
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
                    setForm((p) =>
                      p
                        ? {
                            ...p,
                            recurrenceInterval: Math.max(1, Number(e.target.value) || 1),
                          }
                        : p,
                    )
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
                onChange={(e) =>
                  setForm((p) => (p ? { ...p, recurrenceEndDate: e.target.value } : p))
                }
              />
            </div>
          )}

          <div className="form-field">
            <label className="form-label">{t.modal.reminderLabel}</label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={form.reminderEnabled}
                onChange={(e) =>
                  setForm((p) => (p ? { ...p, reminderEnabled: e.target.checked } : p))
                }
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
                      setForm((p) =>
                        p
                          ? {
                              ...p,
                              subtasks: p.subtasks.map((s, i) =>
                                i === idx ? { ...s, completed: checked } : s,
                              ),
                            }
                          : p,
                      );
                    }}
                  />
                  <input
                    type="text"
                    className="form-input sm"
                    value={sub.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((p) =>
                        p
                          ? {
                              ...p,
                              subtasks: p.subtasks.map((s, i) =>
                                i === idx ? { ...s, title: val } : s,
                              ),
                            }
                          : p,
                      );
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn danger sm"
                    onClick={() =>
                      setForm((p) =>
                        p ? { ...p, subtasks: p.subtasks.filter((_, i) => i !== idx) } : p,
                      )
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
