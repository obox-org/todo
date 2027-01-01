import { useEffect, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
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

  const handleSave = async () => {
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
    <obox-modal
      open={open}
      title={initial ? t.categoryActions.editTitle : t.categoryActions.createTitle}
      width={440}
      onobox-cancel={onClose}
    >
      <div className="obox-modal-stack">
        {error && <obox-alert tone="error">{error}</obox-alert>}

        <obox-input
          label={t.categoryActions.nameLabel}
          value={name}
          placeholder={t.categoryActions.namePlaceholder}
          maxlength={32}
          allow-clear
          size="md"
          onobox-input={(e) => {
            setName(String(e.detail?.value ?? ''));
            if (error) setError('');
          }}
          onobox-clear={() => setName('')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSave();
            }
          }}
        />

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
              <obox-tag tone="warning">
                {t.categoryActions.unfinishedHint(unfinishedCount)}
              </obox-tag>
            )}
          </div>
        </div>
      </div>

      <div slot="footer" className="obox-modal-footer-bar">
        <div>
          {initial && onDelete && (
            <obox-button
              variant="danger"
              size="sm"
              disabled={saving}
              onClick={() => void handleDelete()}
            >
              <Trash2 size={13} />
              {confirmDelete ? t.categoryActions.confirmDelete : t.categoryActions.delete}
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
