import type { Variable, VariableType } from '@bitmaker/format';
import { freeName } from '../defaults.ts';
import { NameInput, NumberInput, Select } from './Fields.tsx';

const TYPES: { value: VariableType; label: string }[] = [
  { value: 'byte', label: 'byte (0 to 255)' },
  { value: 'int', label: 'int (±32767)' },
  { value: 'fixed', label: 'fixed (fractions)' },
];
const LIMITS = { byte: [0, 255, 1], int: [-32768, 32767, 1], fixed: [-128, 127.99, 0.01] } as const;

interface Props {
  variables: Variable[];
  onChange: (label: string, variables: Variable[]) => void;
  onRename: (from: string, to: string) => void;
}

export function VariableTable({ variables, onChange, onRename }: Props) {
  const names = variables.map((v) => v.name);
  const change = (i: number, v: Variable) => onChange('Change variable', variables.with(i, v));
  return (
    <div className="variables">
      {variables.map((v, i) => {
        const [min, max, step] = LIMITS[v.type];
        return (
          <div className="variable" key={i}>
            <NameInput label="Variable name" value={v.name} taken={names} onCommit={(to) => onRename(v.name, to)} />
            <Select
              label={`Type of ${v.name}`}
              value={v.type}
              options={TYPES}
              onChange={(type) => {
                const [lo, hi, s] = LIMITS[type];
                const initial = Math.min(hi, Math.max(lo, s === 1 ? Math.trunc(v.initial) : v.initial));
                change(i, { ...v, type, initial });
              }}
            />
            <NumberInput label={`Starting value of ${v.name}`} value={v.initial} min={min} max={max} step={step} onCommit={(initial) => change(i, { ...v, initial })} />
            <button className="icon" aria-label={`Delete ${v.name}`} title="Delete" onClick={() => onChange('Delete variable', variables.toSpliced(i, 1))}>
              ×
            </button>
          </div>
        );
      })}
      <button onClick={() => onChange('Add variable', [...variables, { name: freeName(names, 'value_'), type: 'byte', initial: 0 }])}>
        Add variable
      </button>
    </div>
  );
}
