import { useEffect, useId, useState, type ReactNode } from 'react';
import { Identifier } from '@bitmaker/format';

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

interface SelectProps<T extends string | number> {
  value: T;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  label?: string;
}

export function Select<T extends string | number>({ value, options, onChange, label }: SelectProps<T>) {
  const missing = !options.some((o) => o.value === value);
  return (
    <select
      aria-label={label}
      className={missing ? 'invalid' : ''}
      value={String(value)}
      onChange={(e) => onChange(options.find((o) => String(o.value) === e.target.value)!.value)}
    >
      {missing && (
        <option value={String(value)} disabled>
          {value === '' ? 'Choose…' : `${value} (missing)`}
        </option>
      )}
      {options.map((o) => (
        <option key={o.value} value={String(o.value)} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export const namesToOptions = (names: readonly string[]) => names.map((n) => ({ value: n, label: n }));

interface DraftProps {
  value: string;
  /** Returns what is wrong with the text, or null. */
  problem: (text: string) => string | null;
  onCommit: (text: string) => void;
  label?: string;
  className?: string;
}

/** A text box that only applies valid text, on Enter or when focus leaves. */
export function DraftInput({ value, problem, onCommit, label, className }: DraftProps) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const id = useId();
  const error = text === value ? null : problem(text);
  const commit = () => {
    if (text === value) return;
    if (error) setText(value);
    else onCommit(text);
  };
  return (
    <span className={`draft ${className ?? ''}`}>
      <input
        aria-label={label}
        aria-invalid={error !== null}
        aria-describedby={error ? id : undefined}
        className={error ? 'invalid' : ''}
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setText(value);
        }}
      />
      {error && (
        <span id={id} role="alert" className="draft-error">
          {error}
        </span>
      )}
    </span>
  );
}

export function NameInput({ value, taken, onCommit, label }: { value: string; taken: readonly string[]; onCommit: (name: string) => void; label?: string }) {
  const problem = (text: string) => {
    if (!Identifier.safeParse(text).success) return 'Use lowercase letters, digits and _ (32 at most)';
    return taken.includes(text) ? 'That name is already used' : null;
  };
  return <DraftInput value={value} problem={problem} onCommit={onCommit} label={label ?? 'Name'} className="mono" />;
}

interface NumberProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (value: number) => void;
  label?: string;
}

export function NumberInput({ value, min, max, step = 1, onCommit, label }: NumberProps) {
  const problem = (text: string) => {
    const n = Number(text);
    if (text.trim() === '' || !Number.isFinite(n)) return 'Enter a number';
    if (step === 1 && !Number.isInteger(n)) return 'Enter a whole number';
    return n < min || n > max ? `Between ${min} and ${max}` : null;
  };
  return (
    <DraftInput value={String(value)} problem={problem} onCommit={(t) => onCommit(Number(t))} className="number" {...(label && { label })} />
  );
}

export const isTyping = () => {
  const el = document.activeElement;
  return el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type !== 'checkbox');
};
