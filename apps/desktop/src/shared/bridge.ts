/** Everything the renderer can ask the main process to do. */
import type { Diagnostic, ProjectFiles } from '@bitmaker/format';
import type { Budget } from '@bitmaker/target-nes';
import type { SampleFolder } from './samples.ts';

export interface OpenedProject {
  dir: string;
  files: ProjectFiles;
}

export interface BuildReply {
  rom: Uint8Array | null;
  diagnostics: Diagnostic[];
  budgets: Budget[];
}

/** A sample's command is its folder's name. */
export const COMMANDS = ['new', 'open', 'save', 'save-and-close', 'undo', 'redo', 'play', 'play-external', 'export-rom'] as const;
export type Command = (typeof COMMANDS)[number] | SampleFolder;

export interface Bridge {
  recent(): Promise<string[]>;
  /** Asks where to put a new project. Nothing is written until the first save. */
  chooseNew(): Promise<string | null>;
  /** Asks where to put a copy of a sample, and opens the copy. */
  copySample(folder: SampleFolder): Promise<OpenedProject | null>;
  open(): Promise<OpenedProject | null>;
  openRecent(dir: string): Promise<OpenedProject>;
  /** Saves to the open project's folder. */
  save(files: ProjectFiles): Promise<void>;
  /** Builds what is on screen, saved or not. */
  build(files: ProjectFiles): Promise<BuildReply>;
  /** Builds a small game made to hear one song or sound, apart from the real game's files. */
  buildPreview(files: ProjectFiles): Promise<BuildReply>;
  /** Asks for a song exported from FamiStudio. Null if cancelled. */
  chooseSongFile(): Promise<{ name: string; text: string } | null>;
  playExternal(files: ProjectFiles): Promise<BuildReply>;
  /** Builds what is on screen, then asks where to save the ROM. Cancelling saves nothing. */
  exportRom(files: ProjectFiles): Promise<BuildReply>;
  /** Returns the chosen emulator's name, or null if cancelled. */
  chooseEmulator(): Promise<string | null>;
  openGuide(): Promise<void>;
  setUnsaved(unsaved: boolean): void;
  onCommand(listener: (command: Command) => void): () => void;
}

export const METHODS = [
  'recent',
  'chooseNew',
  'copySample',
  'open',
  'openRecent',
  'save',
  'build',
  'buildPreview',
  'chooseSongFile',
  'playExternal',
  'exportRom',
  'chooseEmulator',
  'openGuide',
] as const satisfies readonly (keyof Bridge)[];
