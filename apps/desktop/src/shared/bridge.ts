/** Everything the renderer can ask the main process to do. */
import type { Diagnostic, ProjectFiles } from '@bitmaker/format';
import type { Budget } from '@bitmaker/target-nes';

export interface OpenedProject {
  dir: string;
  files: ProjectFiles;
}

export interface BuildReply {
  rom: Uint8Array | null;
  diagnostics: Diagnostic[];
  budgets: Budget[];
}

export const COMMANDS = ['new', 'open', 'save', 'save-and-close', 'undo', 'redo', 'play', 'play-external'] as const;
export type Command = (typeof COMMANDS)[number];

export interface Bridge {
  recent(): Promise<string[]>;
  /** Asks where to put a new project. Nothing is written until the first save. */
  chooseNew(): Promise<string | null>;
  open(): Promise<OpenedProject | null>;
  openRecent(dir: string): Promise<OpenedProject>;
  /** Saves to the open project's folder. */
  save(files: ProjectFiles): Promise<void>;
  /** Builds what is on screen, saved or not. */
  build(files: ProjectFiles): Promise<BuildReply>;
  playExternal(files: ProjectFiles): Promise<BuildReply>;
  /** Returns the chosen emulator's name, or null if cancelled. */
  chooseEmulator(): Promise<string | null>;
  setUnsaved(unsaved: boolean): void;
  onCommand(listener: (command: Command) => void): () => void;
}

export const METHODS = [
  'recent',
  'chooseNew',
  'open',
  'openRecent',
  'save',
  'build',
  'playExternal',
  'chooseEmulator',
] as const satisfies readonly (keyof Bridge)[];
