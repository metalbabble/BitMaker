/** The open project, undo history and which editors are showing. */
import { useSyncExternalStore } from 'react';
import { renameInProject, type Rename } from '@bitmaker/compiler';
import type { Project, ResourceFolder } from '@bitmaker/format';

export type Tab =
  | { kind: 'settings' }
  | { kind: 'palettes' }
  | { kind: 'globals' }
  | { kind: ResourceFolder; name: string };

export const tabKey = (tab: Tab) => ('name' in tab ? `${tab.kind}/${tab.name}` : tab.kind);

export interface EditorState {
  dir: string;
  project: Project;
  /** The project as it is on disk; compared by identity. Null if never saved. */
  saved: Project | null;
  past: { label: string; project: Project }[];
  future: { label: string; project: Project }[];
  tabs: Tab[];
  active: string | null;
  /** Asks the object editor to show an event, after a click on a problem. */
  focusEvent: number | null;
}

const MAX_HISTORY = 200;
/** Edits to the same thing closer together than this become one undo step. */
const MERGE_MS = 1500;

export class Store {
  private state: EditorState | null = null;
  private readonly listeners = new Set<() => void>();
  private lastMerge: { key: string; at: number } | null = null;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly get = () => this.state;

  private set(change: Partial<EditorState>): void {
    if (!this.state) return;
    this.state = { ...this.state, ...change };
    for (const l of this.listeners) l();
  }

  load(dir: string, project: Project, isSaved: boolean): void {
    this.lastMerge = null;
    this.state = {
      dir,
      project,
      saved: isSaved ? project : null,
      past: [],
      future: [],
      tabs: [],
      active: null,
      focusEvent: null,
    };
    this.openTab({ kind: 'rooms', name: project.startRoom });
  }

  /** `merge` names what is being edited, so typing a word is one undo step. */
  edit(label: string, change: (p: Project) => Project, merge?: string): void {
    const s = this.state;
    if (!s) return;
    const project = change(s.project);
    if (project === s.project) return;
    const now = Date.now();
    const joins = merge !== undefined && this.lastMerge?.key === merge && now - this.lastMerge.at < MERGE_MS;
    this.lastMerge = merge === undefined ? null : { key: merge, at: now };
    const past = joins ? s.past : [...s.past, { label, project: s.project }].slice(-MAX_HISTORY);
    this.set({ project, past, future: [] });
  }

  undo(): void {
    const s = this.state;
    const step = s?.past.at(-1);
    if (!s || !step) return;
    this.lastMerge = null;
    this.set({
      project: step.project,
      past: s.past.slice(0, -1),
      future: [{ label: step.label, project: s.project }, ...s.future],
    });
    this.dropMissingTabs();
  }

  redo(): void {
    const s = this.state;
    const step = s?.future[0];
    if (!s || !step) return;
    this.lastMerge = null;
    this.set({
      project: step.project,
      past: [...s.past, { label: step.label, project: s.project }],
      future: s.future.slice(1),
    });
    this.dropMissingTabs();
  }

  markSaved(project: Project): void {
    this.lastMerge = null;
    this.set({ saved: project });
  }

  openTab(tab: Tab, focusEvent: number | null = null): void {
    const s = this.state;
    if (!s) return;
    const key = tabKey(tab);
    const tabs = s.tabs.some((t) => tabKey(t) === key) ? s.tabs : [...s.tabs, tab];
    this.set({ tabs, active: key, focusEvent });
  }

  closeTab(key: string): void {
    const s = this.state;
    if (!s) return;
    const index = s.tabs.findIndex((t) => tabKey(t) === key);
    const tabs = s.tabs.filter((t) => tabKey(t) !== key);
    const neighbour = tabs[Math.min(index, tabs.length - 1)];
    this.set({ tabs, active: s.active === key ? (neighbour ? tabKey(neighbour) : null) : s.active });
  }

  private dropMissingTabs(): void {
    const s = this.state!;
    const tabs = s.tabs.filter((t) => !('name' in t) || Object.hasOwn(s.project[t.kind], t.name));
    const active = tabs.some((t) => tabKey(t) === s.active) ? s.active : tabs[0] ? tabKey(tabs[0]) : null;
    this.set({ tabs, active });
  }

  rename(rename: Rename): void {
    this.edit(`Rename ${rename.from}`, (p) => renameInProject(p, rename));
    const s = this.state!;
    if (rename.kind === 'global' || rename.kind === 'variable' || rename.kind === 'parameter') return;
    const from = `${rename.kind}/${rename.from}`;
    const to: Tab = { kind: rename.kind, name: rename.to };
    this.set({
      tabs: s.tabs.map((t) => (tabKey(t) === from ? to : t)),
      active: s.active === from ? tabKey(to) : s.active,
    });
  }

  removeResource(kind: ResourceFolder, name: string): void {
    this.edit(`Delete ${name}`, (p) => {
      const { [name]: _, ...rest } = p[kind] as Record<string, never>;
      return { ...p, [kind]: rest };
    });
    this.closeTab(`${kind}/${name}`);
  }
}

export const store = new Store();
export const useEditor = () => useSyncExternalStore(store.subscribe, store.get);

/** Replaces one resource. */
export function editResource<K extends ResourceFolder>(
  kind: K,
  name: string,
  label: string,
  change: (value: Project[K][string]) => Project[K][string],
  merge?: string,
): void {
  store.edit(
    label,
    (p) => {
      const before = p[kind][name] as Project[K][string];
      const after = change(before);
      return after === before ? p : { ...p, [kind]: { ...p[kind], [name]: after } };
    },
    merge && `${kind}/${name}/${merge}`,
  );
}
