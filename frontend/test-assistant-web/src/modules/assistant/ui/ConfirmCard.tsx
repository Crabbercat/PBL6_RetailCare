import { AlertTriangle, ArrowRight, Check, Pencil, X } from 'lucide-react';
import { useState } from 'react';
import type { ActionField, PendingAction } from '../contract';

export interface ConfirmCardProps {
  action: PendingAction;
  onConfirm(editedArgs?: Record<string, unknown>): void | Promise<void>;
  onCancel(): void;
}

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });

type Row = Record<string, unknown>;

/** List fields are edited as one line per item: values separated by " | ". */
function listToText(value: unknown): string {
  return Array.isArray(value) ? (value as Row[]).map((row) => Object.values(row).join(' | ')).join('\n') : '';
}

function textToList(text: string, template: unknown): Row[] {
  const sample = Array.isArray(template) && template.length ? (template[0] as Row) : {};
  const keys = Object.keys(sample);
  return text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const parts = line.split('|').map((part) => part.trim());
    return Object.fromEntries(keys.map((key, i) => [key, typeof sample[key] === 'number' ? Number(parts[i]) : parts[i] ?? '']));
  });
}

function display(field: ActionField): string {
  if (field.value === null || field.value === undefined || field.value === '') return '—';
  if (field.type === 'money' && typeof field.value === 'number') return money.format(field.value);
  if (field.type === 'enum') return field.options?.find((option) => option.value === field.value)?.label ?? String(field.value);
  if (field.type === 'list') return listToText(field.value);
  return String(field.value);
}

/**
 * Confirmation card (detailed-spec 5.5). Content comes from PendingAction only,
 * never from chat text, and onConfirm is only called from a button click.
 */
export function ConfirmCard({ action, onConfirm, onCancel }: ConfirmCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const draftValue = (field: ActionField) => draft[field.key] ?? (field.type === 'list' ? listToText(field.value) : String(field.value ?? ''));

  function editedArgs(): Record<string, unknown> | undefined {
    const changes: Record<string, unknown> = {};
    for (const field of action.fields) {
      if (!field.editable || draft[field.key] === undefined) continue;
      const raw = draft[field.key];
      if (field.type === 'number' || field.type === 'money') changes[field.key] = raw.trim() === '' ? undefined : Number(raw);
      else if (field.type === 'list') changes[field.key] = textToList(raw, field.value);
      else changes[field.key] = raw.trim() === '' && !field.required ? undefined : raw;
    }
    return Object.keys(changes).length ? changes : undefined;
  }

  async function confirm() {
    for (const field of action.fields) {
      if (field.required && field.editable && draft[field.key] !== undefined && draft[field.key].trim() === '') {
        setError(`${field.label} là bắt buộc`);
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(editedArgs());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  const expires = new Date(action.expiresAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

  return (
    <section className="ra-card" aria-label={`Xác nhận: ${action.title}`}>
      <header className="ra-card__head">
        <strong>{action.title}</strong>
        <span className="ra-card__target">{action.target}</span>
      </header>

      {action.statusChange && (
        <p className="ra-card__status">
          {action.statusChange.from} <ArrowRight size={14} aria-label="sang" /> <strong>{action.statusChange.to}</strong>
        </p>
      )}

      <dl className="ra-card__fields">
        {action.fields.map((field) => (
          <div key={field.key} className="ra-card__field">
            <dt>{field.label}{field.required && editing && field.editable ? ' *' : ''}</dt>
            <dd>
              {editing && field.editable ? (
                field.type === 'enum' ? (
                  <select value={draftValue(field)} onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })}>
                    {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                ) : field.type === 'longtext' || field.type === 'list' ? (
                  <textarea rows={field.type === 'list' ? 3 : 2} value={draftValue(field)} onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })} />
                ) : (
                  <input
                    type={field.type === 'number' || field.type === 'money' ? 'number' : 'text'}
                    min={field.type === 'money' ? 0 : undefined}
                    value={draftValue(field)}
                    onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })}
                  />
                )
              ) : (
                <span className="ra-card__value">{display(field)}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {action.irreversible && (
        <p className="ra-card__warning"><AlertTriangle size={16} /> Thao tác này không thể hoàn tác.</p>
      )}
      {error && <p className="ra-card__error" role="alert">{error}</p>}

      <footer className="ra-card__actions">
        <button type="button" className="ra-btn ra-btn--primary" disabled={busy} onClick={() => void confirm()}>
          <Check size={16} /> Xác nhận
        </button>
        {!editing && action.fields.some((field) => field.editable) && (
          <button type="button" className="ra-btn" disabled={busy} onClick={() => setEditing(true)}><Pencil size={16} /> Sửa</button>
        )}
        <button type="button" className="ra-btn" disabled={busy} onClick={onCancel}><X size={16} /> Huỷ</button>
        <span className="ra-card__expires">Hết hạn lúc {expires}</span>
      </footer>
    </section>
  );
}
