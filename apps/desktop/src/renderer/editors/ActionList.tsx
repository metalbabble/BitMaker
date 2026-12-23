import { createContext, useContext, useId, useState, type DragEvent } from 'react';
import { Direction, type Action, type Diagnostic, type GameEvent, type Project } from '@bitmaker/format';
import { countPages } from '@bitmaker/target-nes';
import { infoFor, type ActionInfo, type FieldKind } from '../actions.ts';
import { insertAction, moveAction, removeAction, replaceAction, type Path } from '../actionTree.ts';
import { Check, namesToOptions, Select } from '../ui/Fields.tsx';

const GRID_SPEEDS = [
  { value: 1, label: 'normal' },
  { value: 2, label: 'fast' },
  { value: 4, label: 'very fast' },
];

export const DRAG_TYPE = 'application/x-bitmaker-action';
type Dragged = { add: Action['do'] } | { from: Path };

interface Context {
  project: Project;
  object: string;
  event: GameEvent;
  /** Problems by location below this event, such as `actions[0].then[1]`. */
  problems: Map<string, Diagnostic[]>;
  selected: string | null;
  select: (path: Path | null) => void;
  apply: (label: string, change: (actions: Action[]) => Action[], merge?: string) => void;
}
const EventContext = createContext<Context | null>(null);

export const pathText = (path: Path): string =>
  `actions${path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${p}`)).join('')}`;

export function ActionEditor(props: Context) {
  return (
    <EventContext value={props}>
      <ActionList actions={props.event.actions} base={[]} />
    </EventContext>
  );
}

function ActionList({ actions, base }: { actions: Action[]; base: Path }) {
  return (
    <div className="action-list">
      {actions.map((action, i) => (
        <div key={i}>
          <DropZone path={[...base, i]} />
          <ActionCard action={action} path={[...base, i]} count={actions.length} />
        </div>
      ))}
      <DropZone path={[...base, actions.length]} empty={actions.length === 0} />
    </div>
  );
}

function DropZone({ path, empty = false }: { path: Path; empty?: boolean }) {
  const { apply, project, select } = useContext(EventContext)!;
  const [over, setOver] = useState(false);
  const accepts = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE);
  return (
    <div
      className={`drop-zone ${over ? 'over' : ''} ${empty ? 'empty' : ''}`}
      data-testid={`drop-${pathText(path)}`}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!accepts(e)) return;
        e.preventDefault();
        const dragged = JSON.parse(e.dataTransfer.getData(DRAG_TYPE)) as Dragged;
        if ('add' in dragged) {
          apply('Add action', (a) => insertAction(a, path, infoFor(dragged.add).create(project)));
          select(path);
        } else {
          apply('Move action', (a) => moveAction(a, dragged.from, path));
          select(null);
        }
      }}
    >
      {empty && 'Drag actions here'}
    </div>
  );
}

function ActionCard({ action, path, count }: { action: Action; path: Path; count: number }) {
  const context = useContext(EventContext)!;
  const { apply, problems, selected, select, project, object } = context;
  const info = infoFor(action.do);
  const key = pathText(path);
  const index = path.at(-1) as number;
  const parent = path.slice(0, -1);
  const found = problems.get(key) ?? [];
  const typeOf = (scope: 'self' | 'global', name: string) =>
    (scope === 'global' ? project.globals : project.objects[object]!.variables).find((v) => v.name === name)?.type;
  const pages = action.do === 'show_message' || action.do === 'ask' ? countPages(action.text, action.do === 'ask', typeOf) : null;
  const set = (field: string, value: unknown) =>
    apply('Change action', (a) => replaceAction(a, path, { ...action, [field]: value } as Action), `${key}.${field}`);

  const setScript = (name: string) =>
    apply('Change action', (a) => replaceAction(a, path, { do: 'call_script', script: name, args: project.scripts[name]!.parameters.map(() => '0') }));
  const otherwise = action.do === 'if' || action.do === 'ask' ? action.else : null;
  const script = action.do === 'call_script' ? project.scripts[action.script] : undefined;

  return (
    <div
      className={`action ${selected === key ? 'selected' : ''} ${found.length ? 'has-problem' : ''}`}
      data-testid={`action-${key}`}
      onClick={(e) => {
        e.stopPropagation();
        select(path);
      }}
    >
      <div className="action-head">
        <span
          className="grip"
          draggable
          title="Drag to move"
          aria-hidden
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ from: path } satisfies Dragged));
            e.dataTransfer.effectAllowed = 'move';
          }}
        >
          ⠿
        </span>
        <strong>{info.title}</strong>
        <span className="action-fields">
          {info.fields
            .filter((f) => f.kind !== 'code' && f.kind !== 'message')
            .map((f) => (
              <ActionField key={f.key} field={f} action={action} onChange={(v) => (f.kind === 'script' ? setScript(String(v)) : set(f.key, v))} />
            ))}
          {action.do === 'call_script' &&
            action.args.map((arg, i) => (
              <ExpressionInput
                key={i}
                label={script?.parameters[i]?.name ?? `Extra ${i + 1}`}
                kind="expression"
                value={arg}
                onChange={(v) => set('args', action.args.with(i, v))}
                context={context}
              />
            ))}
          {action.do === 'call_script' && script && script.parameters.length !== action.args.length && (
            <button onClick={() => set('args', script.parameters.map((_, i) => action.args[i] ?? '0'))}>Match parameters</button>
          )}
        </span>
        <span className="action-tools">
          <button className="icon" aria-label="Move up" title="Move up" disabled={index === 0} onClick={() => apply('Move action', (a) => moveAction(a, path, [...parent, index - 1]))}>
            ↑
          </button>
          <button className="icon" aria-label="Move down" title="Move down" disabled={index === count - 1} onClick={() => apply('Move action', (a) => moveAction(a, path, [...parent, index + 2]))}>
            ↓
          </button>
          <button
            className="icon"
            aria-label="Delete action"
            title="Delete"
            onClick={(e) => {
              e.stopPropagation();
              apply('Delete action', (a) => removeAction(a, path));
              select(null);
            }}
          >
            ×
          </button>
        </span>
      </div>
      {action.do === 'script' && (
        <textarea
          className="code"
          aria-label="Script"
          aria-invalid={found.length > 0}
          spellCheck={false}
          rows={Math.min(24, Math.max(3, action.code.split('\n').length + 1))}
          value={action.code}
          onChange={(e) => set('code', e.target.value)}
        />
      )}
      {(action.do === 'show_message' || action.do === 'ask') && (
        <textarea
          className="message"
          aria-label={info.fields[0]!.label}
          aria-invalid={found.length > 0}
          rows={Math.max(2, action.text.split('\n').length)}
          value={action.text}
          onChange={(e) => set('text', e.target.value)}
        />
      )}
      {pages !== null && pages > 1 && <p className="muted">Takes {pages} boxes. The player presses A between them.</p>}
      {found.map((d, i) => (
        <p key={i} className="problem-text">
          {d.line !== undefined && action.do === 'script' && `Line ${d.line}: `}
          {d.message}
        </p>
      ))}
      {'then' in action && (
        <div className="branches">
          <ActionList actions={action.then} base={[...path, 'then']} />
          {otherwise === null ? null : otherwise ? (
            <>
              <div className="else-row">
                <strong>Otherwise</strong>
                {otherwise.length === 0 && (
                  <button onClick={() => apply('Remove otherwise', (a) => replaceAction(a, path, { ...action, else: undefined } as Action))}>
                    Remove
                  </button>
                )}
              </div>
              <ActionList actions={otherwise} base={[...path, 'else']} />
            </>
          ) : (
            <button className="quiet" onClick={() => apply('Add otherwise', (a) => replaceAction(a, path, { ...action, else: [] } as Action))}>
              Add “otherwise”
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ActionField({ field, action, onChange }: { field: ActionInfo['fields'][number]; action: Action; onChange: (v: unknown) => void }) {
  const context = useContext(EventContext)!;
  const { project, event } = context;
  const value = (action as unknown as Record<string, unknown>)[field.key];
  const kind: FieldKind = field.kind;
  switch (kind) {
    case 'flag':
      return <Check label={field.label} checked={value === true} onChange={(v) => onChange(v || undefined)} />;
    case 'object':
      return <Select label={field.label} value={String(value)} options={namesToOptions(Object.keys(project.objects))} onChange={onChange} />;
    case 'room':
      return <Select label={field.label} value={String(value)} options={namesToOptions(Object.keys(project.rooms))} onChange={onChange} />;
    case 'sprite':
      return <Select label={field.label} value={String(value)} options={namesToOptions(Object.keys(project.sprites))} onChange={onChange} />;
    case 'text':
      return (
        <label className="inline">
          {field.label}
          <input aria-label={field.label} value={String(value)} onChange={(e) => onChange(e.target.value)} />
        </label>
      );
    case 'script':
      return <Select label={field.label} value={String(value)} options={namesToOptions(Object.keys(project.scripts))} onChange={onChange} />;
    case 'song':
      return <Select label={field.label} value={String(value)} options={namesToOptions(Object.keys(project.songs))} onChange={onChange} />;
    case 'sound':
      return <Select label={field.label} value={String(value)} options={namesToOptions(Object.keys(project.sounds))} onChange={onChange} />;
    case 'alarm':
      return <Select label={field.label} value={Number(value)} options={[0, 1].map((n) => ({ value: n, label: String(n) }))} onChange={onChange} />;
    case 'direction':
      return <Select label={field.label} value={String(value)} options={namesToOptions(Direction.options)} onChange={onChange} />;
    case 'speed':
      return <Select label={field.label} value={Number(value)} options={GRID_SPEEDS} onChange={onChange} />;
    case 'target':
      return (
        <Select
          label={field.label}
          value={String(value)}
          options={[
            { value: 'self', label: 'this instance' },
            { value: 'other', label: 'the other instance', disabled: event.on !== 'collision' },
          ]}
          onChange={onChange}
        />
      );
    default:
      return <ExpressionInput label={field.label} kind={kind} value={String(value ?? '')} onChange={onChange} context={context} />;
  }
}

function ExpressionInput({ label, kind, value, onChange, context }: { label: string; kind: FieldKind; value: string; onChange: (v: string) => void; context: Context }) {
  const id = useId();
  const { project, object, event } = context;
  const suggestions = [
    ...(project.objects[object]?.variables.map((v) => v.name) ?? []),
    ...project.globals.map((v) => `global.${v.name}`),
    ...(event.on === 'collision' ? (project.objects[event.with]?.variables.map((v) => `other.${v.name}`) ?? []) : []),
    ...['x', 'y', 'hspeed', 'vspeed', 'image_index', 'flip_x', 'flip_y'],
    ...(kind === 'variable' ? [] : ['camera_x', 'camera_y']),
  ];
  return (
    <label className={`inline ${kind === 'condition' ? 'grow' : ''}`}>
      {label}
      <input
        aria-label={label}
        className={`mono ${kind}`}
        spellCheck={false}
        value={value}
        // The format does not allow empty expressions, so keep a space until something is typed.
        onChange={(e) => onChange(e.target.value === '' ? ' ' : e.target.value.trimStart())}
        {...(kind === 'variable' && { list: id })}
      />
      {kind === 'variable' && (
        <datalist id={id}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </label>
  );
}
