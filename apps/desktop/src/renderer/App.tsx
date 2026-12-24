import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatDiagnostic, parseProject, serializeProject, type Diagnostic, type Project, type ResourceFolder } from '@bitmaker/format';
import { checkForNes, type Budget } from '@bitmaker/target-nes';
import type { Command, OpenedProject } from '../shared/bridge.ts';
import { SAMPLES, type SampleFolder } from '../shared/samples.ts';
import { VERSION } from '../shared/version.ts';
import { bridge, onError, showError } from './bridge.ts';
import { addResource, allNames, FOLDER_INFO, freeName, GAME_INFO, newProject } from './defaults.ts';
import { GlobalsEditor } from './editors/GlobalsEditor.tsx';
import { ObjectEditor } from './editors/ObjectEditor.tsx';
import { PalettesEditor } from './editors/PalettesEditor.tsx';
import { RoomEditor } from './editors/RoomEditor.tsx';
import { ScriptEditor } from './editors/ScriptEditor.tsx';
import { SettingsEditor } from './editors/SettingsEditor.tsx';
import { SongEditor } from './editors/SongEditor.tsx';
import { SoundEditor } from './editors/SoundEditor.tsx';
import { SpriteEditor } from './editors/SpriteEditor.tsx';
import { TilesetEditor } from './editors/TilesetEditor.tsx';
import { PlayWindow } from './play/PlayWindow.tsx';
import { ResourceTree } from './ResourceTree.tsx';
import { StatusPanel, tabFor } from './StatusPanel.tsx';
import { store, tabKey, useEditor, type EditorState, type Tab } from './store.ts';
import { BlockWall } from './ui/BlockWall.tsx';
import { isTyping, NameInput } from './ui/Fields.tsx';

const folderName = (dir: string) => dir.split(/[\\/]/).at(-1) ?? dir;

async function save(): Promise<void> {
  const s = store.get();
  if (!s || s.project === s.saved) return;
  await bridge.save(serializeProject(s.project));
  store.markSaved(s.project);
}

function confirmDiscard(): boolean {
  const s = store.get();
  return !s || s.project === s.saved || confirm('Discard your unsaved changes?');
}

function show(opened: OpenedProject | null): void {
  if (!opened) return;
  const { project, diagnostics } = parseProject(opened.files);
  if (!project) throw new Error(`This project has damaged files:\n${diagnostics.map(formatDiagnostic).join('\n')}`);
  store.load(opened.dir, project, true);
}

async function create(): Promise<void> {
  if (!confirmDiscard()) return;
  const dir = await bridge.chooseNew();
  if (!dir) return;
  store.load(dir, newProject(folderName(dir)), false);
  await save();
}

async function copySample(folder: SampleFolder): Promise<void> {
  if (confirmDiscard()) show(await bridge.copySample(folder));
}

async function open(): Promise<void> {
  if (confirmDiscard()) show(await bridge.open());
}

export function App() {
  const state = useEditor();
  const [error, setError] = useState<string | null>(null);
  const [rom, setRom] = useState<Uint8Array | null>(null);
  const [busy, setBusy] = useState(false);
  /** ROM bank sizes, which are only known after a build. */
  const [built, setBuilt] = useState<Budget[]>([]);

  useEffect(() => onError(setError), []);

  const unsaved = state !== null && state.project !== state.saved;
  useEffect(() => {
    bridge.setUnsaved(unsaved);
    document.title = state ? `${state.project.name}${unsaved ? ' (edited)' : ''} – BitMaker` : 'BitMaker';
  }, [state?.project.name, unsaved, state === null]);

  /** Builds the game, then plays it here, opens it in an emulator or saves it as a file. */
  const build = useCallback(async (method: 'build' | 'playExternal' | 'exportRom') => {
    const s = store.get();
    if (!s) return;
    setBusy(true);
    try {
      const reply = await bridge[method](serializeProject(s.project));
      setBuilt(reply.budgets.filter((b) => b.id.startsWith('prg-')));
      if (!reply.rom) {
        const first = reply.diagnostics.find((d) => d.severity === 'error');
        throw new Error(`The game can’t be built yet. ${first ? first.message : ''}\nSee Problems below.`);
      }
      setError(null);
      if (method === 'build') setRom(reply.rom);
    } finally {
      setBusy(false);
    }
  }, []);

  const run = useRef<(command: Command) => void>(() => {});
  run.current = (command) => {
    const commands: Record<Command, () => unknown> = {
      new: create,
      'coin-quest': () => copySample('coin-quest'),
      'sky-hop': () => copySample('sky-hop'),
      'lantern-isle': () => copySample('lantern-isle'),
      open,
      save: () => {
        // Apply a half-typed name or number first.
        (document.activeElement as HTMLElement | null)?.blur();
        return save();
      },
      'save-and-close': async () => {
        (document.activeElement as HTMLElement | null)?.blur();
        await save();
        bridge.setUnsaved(false);
        window.close();
      },
      // Text boxes have their own undo.
      undo: () => (isTyping() ? document.execCommand('undo') : store.undo()),
      redo: () => (isTyping() ? document.execCommand('redo') : store.redo()),
      play: () => !rom && !busy && build('build'),
      'play-external': () => !rom && !busy && build('playExternal'),
      'export-rom': () => {
        // The game's name, which may be half typed, becomes the file's name.
        (document.activeElement as HTMLElement | null)?.blur();
        return !rom && !busy && build('exportRom');
      },
    };
    Promise.resolve()
      .then(commands[command])
      .catch(showError);
  };
  useEffect(() => bridge.onCommand((c) => run.current(c)), []);
  const command = (c: Command) => () => run.current(c);

  return (
    <>
      {state ? (
        <Workspace state={state} unsaved={unsaved} busy={busy} built={built} command={command} />
      ) : (
        <Welcome command={command} />
      )}
      {rom && <PlayWindow rom={rom} dir={state!.dir} onClose={() => setRom(null)} />}
      {error && (
        <div className="toast" role="alert">
          <span>{error}</span>
          <button onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}
    </>
  );
}

function Welcome({ command }: { command: (c: Command) => () => void }) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => void bridge.recent().then(setRecent, showError), []);
  return (
    <main className="welcome">
      <BlockWall />
      <h1>
        BitMaker <small className="muted">{VERSION}</small>
      </h1>
      <p>Make games for the NES.</p>
      <div className="row">
        <button className="primary" onClick={command('new')}>
          New project
        </button>
        <button onClick={command('open')}>Open project</button>
        <button onClick={() => bridge.openGuide().catch(showError)}>Guide</button>
      </div>
      <section>
        <h2>Start from a sample</h2>
        {SAMPLES.map((s) => (
          <button key={s.folder} className="recent" onClick={command(s.folder)}>
            <strong>{s.title}</strong>
            <span className="muted">{s.about}</span>
          </button>
        ))}
      </section>
      {recent.length > 0 && (
        <section>
          <h2>Recent</h2>
          {recent.map((dir) => (
            <button key={dir} className="recent" onClick={() => bridge.openRecent(dir).then(show).catch(showError)}>
              <strong>{folderName(dir)}</strong>
              <span className="muted ellipsis">{dir}</span>
            </button>
          ))}
        </section>
      )}
    </main>
  );
}

interface WorkspaceProps {
  state: EditorState;
  unsaved: boolean;
  busy: boolean;
  built: Budget[];
  command: (c: Command) => () => void;
}

function Workspace({ state, unsaved, busy, built, command }: WorkspaceProps) {
  const { project } = state;
  const checked = useMemo(() => checkForNes(project), [project]);
  const problems = useMemo(() => new Set(checked.diagnostics.map((d) => tabKey(tabFor(d)))), [checked]);
  const active = state.tabs.find((t) => tabKey(t) === state.active);
  const undoLabel = state.past.at(-1)?.label;
  const redoLabel = state.future[0]?.label;
  return (
    <div className="workspace">
      <header className="toolbar">
        <strong className="project-name">{project.name}</strong>
        <button disabled={!unsaved} onClick={command('save')}>
          Save
        </button>
        <button disabled={!undoLabel} title={undoLabel && `Undo: ${undoLabel}`} onClick={() => store.undo()}>
          Undo
        </button>
        <button disabled={!redoLabel} title={redoLabel && `Redo: ${redoLabel}`} onClick={() => store.redo()}>
          Redo
        </button>
        <span className="spacer" />
        <button disabled={busy} title="F6" onClick={command('play-external')}>
          Open in emulator
        </button>
        <button className="primary" disabled={busy} title="F5" onClick={command('play')}>
          {busy ? 'Building…' : 'Play'}
        </button>
      </header>
      <ResourceTree project={project} active={state.active} problems={problems} />
      <main className="main">
        <div className="tabs" role="tablist">
          {state.tabs.map((t) => {
            const key = tabKey(t);
            const label = 'name' in t ? t.name : GAME_INFO[t.kind];
            return (
              <div key={key} className="tab" role="presentation" data-active={key === state.active}>
                <button role="tab" aria-selected={key === state.active} onClick={() => store.openTab(t)}>
                  {label}
                </button>
                <button className="icon" aria-label={`Close ${label}`} onClick={() => store.closeTab(key)}>
                  ×
                </button>
              </div>
            );
          })}
        </div>
        {active ? (
          <div className="editor" key={state.active}>
            {'name' in active && <ResourceHeader project={project} kind={active.kind} name={active.name} />}
            <Editor tab={active} project={project} diagnostics={checked.diagnostics} focusEvent={state.focusEvent} />
          </div>
        ) : (
          <p className="nothing muted">Choose something on the left to edit it.</p>
        )}
      </main>
      <StatusPanel diagnostics={checked.diagnostics} budgets={[...checked.budgets, ...built]} />
    </div>
  );
}

function ResourceHeader({ project, kind, name }: { project: Project; kind: ResourceFolder; name: string }) {
  const { one } = FOLDER_INFO[kind];
  const names = allNames(project);
  return (
    <div className="resource-header">
      <NameInput label={`Name of this ${one}`} value={name} taken={names} onCommit={(to) => store.rename({ kind, from: name, to })} />
      <button
        onClick={() => {
          const copy = freeName(names, `${name.replace(/_?\d+$/, '').slice(0, 28)}_`);
          store.edit(`Duplicate ${name}`, (p) => addResource(p, kind, copy, name));
          store.openTab({ kind, name: copy });
        }}
      >
        Duplicate
      </button>
      <button onClick={() => store.removeResource(kind, name)}>Delete {one}</button>
    </div>
  );
}

function Editor({ tab, project, diagnostics, focusEvent }: { tab: Tab; project: Project; diagnostics: Diagnostic[]; focusEvent: number | null }) {
  switch (tab.kind) {
    case 'settings':
      return <SettingsEditor project={project} />;
    case 'globals':
      return <GlobalsEditor project={project} />;
    case 'palettes':
      return <PalettesEditor project={project} />;
    case 'sprites':
      return <SpriteEditor project={project} name={tab.name} />;
    case 'tilesets':
      return <TilesetEditor project={project} name={tab.name} />;
    case 'objects':
      return <ObjectEditor project={project} name={tab.name} diagnostics={diagnostics} focusEvent={focusEvent} />;
    case 'rooms':
      return <RoomEditor project={project} name={tab.name} />;
    case 'scripts':
      return <ScriptEditor project={project} name={tab.name} diagnostics={diagnostics} />;
    case 'songs':
      return <SongEditor project={project} name={tab.name} />;
    case 'sounds':
      return <SoundEditor project={project} name={tab.name} />;
  }
}
