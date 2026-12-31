import { useEffect, useState } from 'react';
import { Check, Palette, Trash2, X } from 'lucide-react';
import { getCopy } from '../i18n';
import {
  CATEGORY_COLOR_PRESETS,
  type CategoryItem,
  type LocaleCode,
} from '../types';

interface CategoryModalProps {
  open: boolean;
  locale: LocaleCode;
  initial: CategoryItem | null;
  unfinishedCount: number;
  onClose: () => void;
  onSave: (values: { id?: string; name: string; color: string }) => Promise<void>;
  onDelete?: (category: CategoryItem) => Promise<boolean>;
}

export function CategoryModal({
  open,
  locale,
  initial,
  unfinishedCount,
  onClose,
  onSave,
  onDelete,
}: CategoryModalProps) {
  const t = getCopy(locale);
  const [name, setName] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_PRESETS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? '');
    setColor(initial?.color || CATEGORY_COLOR_PRESETS[0]);
    setError('');
    setConfirmDelete(false);
  }, [open, initial]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t.categoryActions.nameRequired);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({ id: initial?.id, name: trimmed, color });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initial || !onDelete) return;
    if (unfinishedCount > 0) {
      setError(t.categoryActions.deleteBlocked(initial.name, unfinishedCount));
      return;
    }
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const deleted = await onDelete(initial);
      if (deleted) {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal-dialog modal-dialog-sm"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div className="modal-header">
          <div className="modal-title-row">
            <Palette size={15} className="modal-title-ico" />
            <h2 className="modal-title">
              {initial ? t.categoryActions.editTitle : t.categoryActions.createTitle}
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="form-error">{error}</div>}

          <div className="form-field">
            <label className="form-label">{t.categoryActions.nameLabel}</label>
            <input
              type="text"
              className="form-input"
              value={name}
              placeholder={t.categoryActions.namePlaceholder}
              autoFocus
              maxLength={32}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
            />
          </div>

          <div className="form-field">
            <label className="form-label">{t.categoryActions.colorLabel}</label>
            <div className="color-swatch-grid">
              {CATEGORY_COLOR_PRESETS.map((hex) => {
                const active = color.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    className={`color-swatch ${active ? 'active' : ''}`}
                    style={{ backgroundColor: hex }}
                    title={hex}
                    onClick={() => setColor(hex)}
                  >
                    {active && <Check size={12} strokeWidth={2.8} color="#ffffff" />}
                  </button>
                );
              })}
              <label className="color-custom-picker" title={t.categoryActions.customColor}>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                />
                <span className="color-custom-swatch" style={{ backgroundColor: color }} />
                <span className="mono color-custom-hex">{color.toUpperCase()}</span>
              </label>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label">{t.categoryActions.previewLabel}</label>
            <div className="category-preview-box">
              <span className="cat-dot lg" style={{ backgroundColor: color }} />
              <span className="category-preview-name">
                {name.trim() || t.categoryActions.namePlaceholder}
              </span>
              {initial && unfinishedCount > 0 && (
                <span className="category-preview-hint mono">
                  {t.categoryActions.unfinishedHint(unfinishedCount)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <div>
            {initial && onDelete && (
              <button
                type="button"
                className={`btn danger ${confirmDelete ? 'confirm' : ''}`}
                disabled={saving}
                onClick={() => void handleDelete()}
              >
                <Trash2 size={13} />
                {confirmDelete ? t.categoryActions.confirmDelete : t.categoryActions.delete}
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
