import { useEffect, useState } from 'react';
import { Bell, Plus, Trash2 } from 'lucide-react';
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
  onTestReminder?: (values: TodoFormValues) => Promise<void>;
}

export function TaskModal({
  open,
  locale,
  categories,
  initial,
  onClose,
  onSave,
  onDelete,
  onTestReminder,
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

  const handleSave = async () => {
    if (!form) return;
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
    if (!form?.id || !onDelete) return;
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

  return (
    <obox-modal
      open={open && Boolean(form)}
      title={form?.id ? t.modal.editTitle : t.modal.createTitle}
      width={560}
      onobox-cancel={onClose}
    >
      {form && (
        <div className="obox-modal-stack">
          {error && <obox-alert tone="error">{error}</obox-alert>}

          <obox-input
            label={t.modal.titleLabel}
            value={form.title}
            placeholder={t.modal.titlePlaceholder}
            size="md"
            allow-clear
            onobox-input={(e) => {
              const val = String(e.detail?.value ?? '');
              setForm((p) => (p ? { ...p, title: val } : p));
              if (error) setError('');
            }}
            onobox-clear={() => setForm((p) => (p ? { ...p, title: '' } : p))}
          />

          <obox-textarea
            label={t.modal.notesLabel}
            rows={3}
            value={form.notes}
            placeholder={t.modal.notesPlaceholder}
            onobox-input={(e) => {
              const val = String(e.detail?.value ?? '');
              setForm((p) => (p ? { ...p, notes: val } : p));
            }}
          />

          <div className="form-grid-2">
            <obox-select
              label={t.modal.categoryLabel}
              value={form.category}
              size="sm"
              onobox-change={(e) => {
                const val = String(e.detail?.value ?? '');
                setForm((p) => (p ? { ...p, category: val } : p));
              }}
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
            </obox-select>

            <obox-select
              label={t.modal.priorityLabel}
              value={form.priority}
              size="sm"
              onobox-change={(e) => {
                const val = String(e.detail?.value ?? 'medium') as PriorityKey;
                setForm((p) => (p ? { ...p, priority: val } : p));
              }}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {t.priorities[p]}
                </option>
              ))}
            </obox-select>
          </div>

          <div className="form-grid-2">
            <obox-input
              type="date"
              mono
              size="sm"
              label={t.modal.startDateLabel}
              value={form.startDate}
              onobox-input={(e) => {
                const val = String(e.detail?.value ?? '');
                setForm((p) => (p ? { ...p, startDate: val } : p));
              }}
              onobox-change={(e) => {
                const val = String(e.detail?.value ?? '');
                setForm((p) => (p ? { ...p, startDate: val } : p));
              }}
            />

            <obox-input
              type="time"
              mono
              size="sm"
              label={t.modal.dueTimeLabel}
              value={form.dueTime}
              onobox-input={(e) => {
                const val = String(e.detail?.value ?? '');
                setForm((p) => (p ? { ...p, dueTime: val } : p));
              }}
              onobox-change={(e) => {
                const val = String(e.detail?.value ?? '');
                setForm((p) => (p ? { ...p, dueTime: val } : p));
              }}
            />
          </div>

          <div className="form-grid-2">
            <obox-select
              label={t.modal.recurrenceLabel}
              value={form.recurrenceType}
              size="sm"
              onobox-change={(e) => {
                const val = String(e.detail?.value ?? 'none') as RecurrenceType;
                setForm((p) => (p ? { ...p, recurrenceType: val } : p));
              }}
            >
              {RECURRENCES.map((r) => (
                <option key={r} value={r}>
                  {t.recurrence[r]}
                </option>
              ))}
            </obox-select>

            {form.recurrenceType !== 'none' && (
              <obox-input-number
                label={t.modal.intervalLabel}
                min={1}
                max={99}
                step={1}
                size="sm"
                value={form.recurrenceInterval}
                onobox-change={(e) => {
                  const val = Math.max(1, Number(e.detail?.value) || 1);
                  setForm((p) => (p ? { ...p, recurrenceInterval: val } : p));
                }}
              />
            )}
          </div>

          {form.recurrenceType === 'weekly' && (
            <div className="form-field">
              <label className="form-label">{t.modal.weekdaysLabel}</label>
              <div className="weekday-row">
                {t.weekdaysFull.map((label, idx) => {
                  const dayNum = idx + 1;
                  const active = form.recurrenceWeekdays.includes(dayNum);
                  return (
                    <obox-button
                      key={dayNum}
                      variant={active ? 'primary' : 'secondary'}
                      size="xs"
                      onClick={() => toggleWeekday(dayNum)}
                    >
                      {label}
                    </obox-button>
                  );
                })}
              </div>
            </div>
          )}

          {form.recurrenceType !== 'none' && (
            <obox-input
              type="date"
              mono
              size="sm"
              label={t.modal.endDateLabel}
              value={form.recurrenceEndDate}
              onobox-input={(e) => {
                const val = String(e.detail?.value ?? '');
                setForm((p) => (p ? { ...p, recurrenceEndDate: val } : p));
              }}
              onobox-change={(e) => {
                const val = String(e.detail?.value ?? '');
                setForm((p) => (p ? { ...p, recurrenceEndDate: val } : p));
              }}
            />
          )}

          <obox-divider />

          <div className="reminder-box">
            <obox-switch
              checked={form.reminderEnabled}
              label={t.modal.reminderEnable}
              description={t.modal.reminderDesc}
              onobox-change={(e) => {
                const checked = Boolean(e.detail?.checked);
                setForm((p) => (p ? { ...p, reminderEnabled: checked } : p));
              }}
            />
            {form.reminderEnabled && (
              <div className="reminder-sub-row">
                <div className="flex-1-min">
                  <obox-input-number
                    label={t.reminder.leadMinutesLabel}
                    hint={t.reminder.leadMinutesHint}
                    min={0}
                    max={1440}
                    step={5}
                    size="sm"
                    value={form.reminderMinutes}
                    onobox-change={(e) => {
                      const val = Math.max(0, Number(e.detail?.value) || 0);
                      setForm((p) => (p ? { ...p, reminderMinutes: val } : p));
                    }}
                  />
                </div>
                {onTestReminder && (
                  <obox-button
                    variant="secondary"
                    size="sm"
                    onClick={() => void onTestReminder(form)}
                  >
                    <Bell size={13} />
                    {t.reminder.testBtn}
                  </obox-button>
                )}
              </div>
            )}
          </div>

          <obox-divider />

          <div className="form-field">
            <label className="form-label">{t.modal.subtasksLabel}</label>
            <div className="modal-subtasks">
              {form.subtasks.map((sub, idx) => (
                <div key={sub.id} className="modal-sub-row">
                  <obox-checkbox
                    checked={sub.completed}
                    onobox-change={(e) => {
                      const checked = Boolean(e.detail?.checked);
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
                  <div className="flex-1-min">
                    <obox-input
                      size="sm"
                      value={sub.title}
                      onobox-input={(e) => {
                        const val = String(e.detail?.value ?? '');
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
                  </div>
                  <obox-button
                    variant="ghost"
                    size="xs"
                    danger
                    onClick={() =>
                      setForm((p) =>
                        p ? { ...p, subtasks: p.subtasks.filter((_, i) => i !== idx) } : p,
                      )
                    }
                  >
                    <Trash2 size={13} />
                  </obox-button>
                </div>
              ))}
              <div className="modal-sub-add">
                <div className="flex-1-min">
                  <obox-input
                    size="sm"
                    value={subDraft}
                    placeholder={t.modal.subtaskInputPlaceholder}
                    onobox-input={(e) => setSubDraft(String(e.detail?.value ?? ''))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDraftSubtask();
                      }
                    }}
                  />
                </div>
                <obox-button variant="secondary" size="sm" onClick={addDraftSubtask}>
                  <Plus size={13} />
                  {t.modal.addSubtask}
                </obox-button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div slot="footer" className="obox-modal-footer-bar">
        <div>
          {form?.id && onDelete && (
            <obox-button
              variant="danger"
              size="sm"
              disabled={saving}
              onClick={() => void handleDelete()}
            >
              <Trash2 size={13} />
              {confirmDelete ? t.modal.confirmDelete : t.modal.delete}
            </obox-button>
          )}
        </div>
        <div className="modal-footer-right">
          <obox-button variant="secondary" size="sm" disabled={saving} onClick={onClose}>
            {t.modal.cancel}
          </obox-button>
          <obox-button
            variant="primary"
            size="sm"
            loading={saving}
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {t.modal.save}
          </obox-button>
        </div>
      </div>
    </obox-modal>
  );
}
