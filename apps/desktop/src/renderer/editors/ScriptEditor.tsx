import type { Diagnostic, Project, Script } from '@bitmaker/format';
import { freeName } from '../defaults.ts';
import { editResource, store } from '../store.ts';
import { Field, NameInput, Select } from '../ui/Fields.tsx';

const TYPES = [
  { value: 'int' as const, label: 'int (whole number)' },
  { value: 'fixed' as const, label: 'fixed (fractions)' },
];

/** How a call to the script looks, for people and for the action's label. */
export const signature = (name: string, script: Script) => `${name}(${script.parameters.map((p) => p.name).join(', ')})`;

export function ScriptEditor({ project, name, diagnostics }: { project: Project; name: string; diagnostics: Diagnostic[] }) {
  const script = project.scripts[name]!;
  const { parameters } = script;
  const names = parameters.map((p) => p.name);
  const edit = (label: string, change: Partial<Script>, merge?: string) => editResource('scripts', name, label, (s) => ({ ...s, ...change }), merge);
  const problems = diagnostics.filter((d) => d.where.startsWith(`scripts/${name}.json`));
  return (
    <div className="page columns script-editor">
      <div className="stack">
        <h3>Parameters</h3>
        <p className="muted">Values the caller passes in. Calls that are already there need changing when you add or remove one.</p>
        <div className="variables">
          {parameters.map((p, i) => (
            <div className="variable" key={i}>
              <NameInput label="Parameter name" value={p.name} taken={names} onCommit={(to) => store.rename({ kind: 'parameter', script: name, from: p.name, to })} />
              <Select label={`Type of ${p.name}`} value={p.type} options={TYPES} onChange={(type) => edit('Change parameter', { parameters: parameters.with(i, { ...p, type }) })} />
              <button className="icon" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => edit('Delete parameter', { parameters: parameters.toSpliced(i, 1) })}>
                ×
              </button>
            </div>
          ))}
          <button disabled={parameters.length >= 8} onClick={() => edit('Add parameter', { parameters: [...parameters, { name: freeName(names, 'value_'), type: 'int' }] })}>
            Add parameter
          </button>
        </div>
        <Field label="Result">
          <Select
            label="Result"
            value={script.returns ?? 'none'}
            options={[{ value: 'none' as const, label: 'none' }, ...TYPES]}
            onChange={(r) => edit('Change result', { returns: r === 'none' ? null : r })}
          />
        </Field>
        <p className="muted">
          {script.returns ? (
            <>
              End with <code>return value;</code> and use it like a number: <code>x = {signature(name, script)};</code>
            </>
          ) : (
            <>
              Use the “Call script” action, or <code>{signature(name, script)};</code> in code.
            </>
          )}
        </p>
        <p className="muted">
          <code>x</code>, <code>hspeed</code> and the other built-in names belong to the instance that calls it.
        </p>
      </div>
      <section className="stack">
        <h3>Code</h3>
        <textarea
          className="code"
          aria-label="Code"
          aria-invalid={problems.length > 0}
          spellCheck={false}
          rows={Math.min(30, Math.max(12, script.code.split('\n').length + 1))}
          value={script.code}
          onChange={(e) => edit('Change code', { code: e.target.value }, 'code')}
        />
        {problems.map((d, i) => (
          <p key={i} className="problem-text">
            {d.line !== undefined && `Line ${d.line}: `}
            {d.message}
          </p>
        ))}
      </section>
    </div>
  );
}
