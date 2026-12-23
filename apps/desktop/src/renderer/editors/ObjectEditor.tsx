import { useEffect, useMemo, useState } from 'react';
import type { Action, Button, Diagnostic, GameEvent, GameObject, Project } from '@bitmaker/format';
import { ACTION_GROUPS, ACTIONS, infoFor } from '../actions.ts';
import { insertAction, type Path } from '../actionTree.ts';
import { editResource, store } from '../store.ts';
import { SpriteThumb } from '../ui/Canvas.tsx';
import { Check, Field, namesToOptions, Select } from '../ui/Fields.tsx';
import { VariableTable } from '../ui/VariableTable.tsx';
import { ActionEditor, DRAG_TYPE, pathText } from './ActionList.tsx';

const EVENTS = [
  { value: 'create' as const, label: 'Create' },
  { value: 'step' as const, label: 'Step (every frame)' },
  { value: 'alarm' as const, label: 'Alarm' },
  { value: 'button_held' as const, label: 'Button held' },
  { value: 'button_pressed' as const, label: 'Button pressed' },
  { value: 'button_released' as const, label: 'Button released' },
  { value: 'collision' as const, label: 'Collision with' },
  { value: 'interact' as const, label: 'Interact' },
];
const BUTTONS: Button[] = ['up', 'down', 'left', 'right', 'a', 'b', 'start', 'select'];
const title = (s: string) => s[0]!.toUpperCase() + s.slice(1);

function eventTitle(e: GameEvent): string {
  switch (e.on) {
    case 'create':
      return 'Create';
    case 'step':
      return 'Step';
    case 'interact':
      return 'Interact';
    case 'alarm':
      return `Alarm ${e.alarm}`;
    case 'collision':
      return `Collision with ${e.with}`;
    default:
      return `${title(e.button)} ${e.on.slice('button_'.length)}`;
  }
}
const eventKey = (e: GameEvent) => JSON.stringify({ ...e, actions: undefined });

interface Props {
  project: Project;
  name: string;
  diagnostics: Diagnostic[];
  focusEvent: number | null;
}

export function ObjectEditor({ project, name, diagnostics, focusEvent }: Props) {
  const object = project.objects[name]!;
  const [chosen, setChosen] = useState(focusEvent ?? 0);
  const [path, setPath] = useState<Path | null>(null);
  useEffect(() => {
    if (focusEvent !== null) setChosen(focusEvent);
  }, [focusEvent]);

  const index = Math.min(chosen, object.events.length - 1);
  const event = object.events[index];
  const edit = (label: string, change: (o: GameObject) => GameObject, merge?: string) => editResource('objects', name, label, change, merge);
  const file = `objects/${name}.json`;
  const eventProblems = (i: number) => diagnostics.filter((d) => d.where.startsWith(`${file}#events[${i}]`));

  const problems = useMemo(() => {
    const map = new Map<string, Diagnostic[]>();
    const prefix = `${file}#events[${index}].`;
    for (const d of diagnostics) {
      if (!d.where.startsWith(prefix)) continue;
      const key = d.where.slice(prefix.length);
      map.set(key, [...(map.get(key) ?? []), d]);
    }
    return map;
  }, [diagnostics, file, index]);

  const apply = (label: string, change: (a: Action[]) => Action[], merge?: string) =>
    edit(
      label,
      (o) => ({ ...o, events: o.events.map((e, i) => (i === index ? { ...e, actions: change(e.actions) } : e)) }),
      merge && `event${index}/${merge}`,
    );

  /** Adds after the selected action, or at the end. */
  function addAction(kind: Action['do']) {
    if (!event) return;
    const at: Path = path ? [...path.slice(0, -1), (path.at(-1) as number) + 1] : [event.actions.length];
    apply('Add action', (a) => insertAction(a, at, infoFor(kind).create(project)));
    setPath(at);
  }

  return (
    <div className="object-editor">
      <aside className="object-props">
        <Field label="Sprite">
          <span className="row">
            <SpriteThumb project={project} name={object.sprite} size={32} />
            <Select
              label="Sprite"
              value={object.sprite ?? '-'}
              options={[{ value: '-', label: 'No sprite' }, ...namesToOptions(Object.keys(project.sprites))]}
              onChange={(s) => edit('Change sprite', (o) => ({ ...o, sprite: s === '-' ? null : s }))}
            />
          </span>
        </Field>
        <Check label="Stop at solid blocks" checked={object.tileCollision} onChange={(tileCollision) => edit('Change tile collision', (o) => ({ ...o, tileCollision }))} />
        <Check label="Block grid steps" checked={object.blocksSteps} onChange={(blocksSteps) => edit('Change blocking', (o) => ({ ...o, blocksSteps }))} />
        <h3>Variables</h3>
        <p className="muted">Every instance has its own copy. Up to 16 bytes: a byte uses 1, others 2.</p>
        <VariableTable
          variables={object.variables}
          onChange={(label, variables) => edit(label, (o) => ({ ...o, variables }))}
          onRename={(from, to) => store.rename({ kind: 'variable', object: name, from, to })}
        />
      </aside>

      <section className="event-column">
        <h3>Events</h3>
        <div className="event-list" role="group" aria-label="Events">
          {object.events.map((e, i) => (
            <button
              key={eventKey(e)}
              aria-pressed={i === index}
              onClick={() => {
                setChosen(i);
                setPath(null);
              }}
            >
              {eventTitle(e)}
              {eventProblems(i).length > 0 && <span className="dot" title="This event has problems" />}
            </button>
          ))}
          {object.events.length === 0 && <p className="muted">Events are when things happen. Add one to begin.</p>}
        </div>
        <AddEvent
          project={project}
          object={object}
          onAdd={(e) => {
            edit(`Add ${eventTitle(e)} event`, (o) => ({ ...o, events: [...o.events, e] }));
            setChosen(object.events.length);
            setPath(null);
          }}
        />
        {event && (
          <button onClick={() => edit(`Delete ${eventTitle(event)} event`, (o) => ({ ...o, events: o.events.toSpliced(index, 1) }))}>
            Delete event
          </button>
        )}
      </section>

      <section className="action-column" onClick={() => setPath(null)}>
        <h3>{event ? `Actions: ${eventTitle(event)}` : 'Actions'}</h3>
        {event &&
          [...(problems.get('with') ?? []), ...diagnostics.filter((d) => d.where === `${file}#events[${index}]`)].map((d, i) => (
            <p key={i} className="problem-text">
              {d.message}
            </p>
          ))}
        {event ? (
          <ActionEditor
            key={eventKey(event)}
            project={project}
            object={name}
            event={event}
            problems={problems}
            selected={path && pathText(path)}
            select={setPath}
            apply={apply}
          />
        ) : (
          <p className="muted">Add an event on the left, then say what should happen.</p>
        )}
      </section>

      <aside className="action-palette" aria-label="Add an action">
        {ACTION_GROUPS.map((group) => (
          <div key={group}>
            <h3>{group}</h3>
            {Object.entries(ACTIONS)
              .filter(([, info]) => info.group === group)
              .map(([kind, info]) => (
                <button
                  key={kind}
                  draggable={event !== undefined}
                  disabled={!event}
                  title={info.hint}
                  onClick={() => addAction(kind as Action['do'])}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ add: kind }));
                    e.dataTransfer.effectAllowed = 'copyMove';
                  }}
                >
                  {info.title}
                </button>
              ))}
          </div>
        ))}
        <p className="muted">Click to add, or drag into place.</p>
      </aside>
    </div>
  );
}

function AddEvent({ project, object, onAdd }: { project: Project; object: GameObject; onAdd: (e: GameEvent) => void }) {
  const [on, setOn] = useState<GameEvent['on']>('create');
  const [button, setButton] = useState<Button>('a');
  const [alarm, setAlarm] = useState(0);
  const objects = Object.keys(project.objects);
  const [other, setOther] = useState('');
  const withObject = objects.includes(other) ? other : (objects[0] ?? '');
  const event: GameEvent =
    on === 'collision'
      ? { on, with: withObject, actions: [] }
      : on === 'alarm'
        ? { on, alarm, actions: [] }
        : on === 'create' || on === 'step' || on === 'interact'
          ? { on, actions: [] }
          : { on, button, actions: [] };
  const exists = object.events.some((e) => eventKey(e) === eventKey(event));
  return (
    <div className="add-event">
      <Select label="New event" value={on} options={EVENTS} onChange={setOn} />
      {on.startsWith('button_') && <Select label="Button" value={button} options={BUTTONS.map((b) => ({ value: b, label: title(b) }))} onChange={setButton} />}
      {on === 'alarm' && <Select label="Alarm number" value={alarm} options={[0, 1].map((n) => ({ value: n, label: `Alarm ${n}` }))} onChange={setAlarm} />}
      {on === 'collision' && <Select label="Other object" value={withObject} options={namesToOptions(objects)} onChange={setOther} />}
      <button disabled={exists} title={exists ? 'This object already has that event' : ''} onClick={() => onAdd(event)}>
        Add event
      </button>
    </div>
  );
}
