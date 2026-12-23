import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { linkerConfig } from './linker.ts';
import type { Feature } from './text.ts';

const run = promisify(execFile);
const RUNTIME_SOURCES = ['core', 'camera', 'room', 'instances', 'sprites'];
const FEATURE_SOURCES: Record<Feature, string[]> = { MESSAGES: ['digits', 'message'], STATUS: ['digits', 'status'], SAVES: ['save'] };

export interface EngineOptions {
  /** Configures the sound engine, or null to leave it out. */
  sound: string | null;
  features: Feature[];
}

export class ToolchainError extends Error {}

export interface Toolchain {
  /** Folder holding ca65 and ld65. Defaults to BITMAKER_CC65, then PATH. */
  cc65Dir?: string | undefined;
  /** Folder holding the runtime's assembly source. The packaged app keeps its own copy. */
  runtimeDir?: string | undefined;
}

async function invoke(dir: string | undefined, name: string, args: string[]): Promise<void> {
  try {
    await run(dir ? join(dir, name) : name, args);
  } catch (e) {
    const error = e as NodeJS.ErrnoException & { stderr?: string };
    if (error.code === 'ENOENT') {
      throw new ToolchainError(`${name} was not found. Install cc65 or set BITMAKER_CC65 to its bin folder.`);
    }
    throw new ToolchainError(`${name} failed:\n${error.stderr || error.message}`);
  }
}

export interface LinkedRom {
  rom: Uint8Array;
  /** Address of every global label. */
  symbols: Record<string, number>;
  /** Size in bytes of every linked segment. */
  segments: Record<string, number>;
}

/**
 * Assembles generated code with the runtime. Intermediate files stay in `workDir`.
 */
export async function assemble(asm: string, { sound, features }: EngineOptions, workDir: string, toolchain: Toolchain = {}): Promise<LinkedRom> {
  const cc65 = toolchain.cc65Dir ?? process.env['BITMAKER_CC65'];
  const runtime = toolchain.runtimeDir ?? fileURLToPath(new URL('../runtime/', import.meta.url));
  await mkdir(workDir, { recursive: true });
  const at = (file: string) => join(workDir, file);
  await writeFile(at('game.s'), asm);
  await writeFile(at('nes.cfg'), linkerConfig());
  if (sound !== null) await writeFile(at('sound_features.inc'), sound);

  const parts = features.flatMap((f) => FEATURE_SOURCES[f]);
  const names = [...new Set([...RUNTIME_SOURCES, ...parts, ...(sound === null ? [] : ['sound'])])];
  const engine = join(runtime, 'famistudio');
  const options = ['-g', '-I', runtime, '-I', workDir, '--bin-include-dir', engine, ...[...features, ...(sound === null ? [] : ['SOUND'])].flatMap((f) => ['-D', f])];
  const sources = [...names.map((n) => [n, join(runtime, `${n}.s`)] as const), ['game', at('game.s')] as const];
  await Promise.all(sources.map(([name, path]) => invoke(cc65, 'ca65', [...options, '-o', at(`${name}.o`), path])));
  await invoke(cc65, 'ld65', [
    ...['-C', at('nes.cfg'), '-o', at('game.nes'), '-m', at('game.map'), '-Ln', at('game.lbl'), '--dbgfile', at('game.dbg')],
    ...sources.map(([name]) => at(`${name}.o`)),
  ]);

  const symbols: Record<string, number> = {};
  for (const m of (await readFile(at('game.lbl'), 'utf8')).matchAll(/^al ([0-9A-F]+) \.(\S+)$/gm)) {
    symbols[m[2]!] = parseInt(m[1]!, 16);
  }
  const segments: Record<string, number> = {};
  const map = (await readFile(at('game.map'), 'utf8')).split('Segment list:')[1] ?? '';
  for (const m of map.matchAll(/^([A-Z0-9]+) +[0-9A-F]{6} +[0-9A-F]{6} +([0-9A-F]{6}) /gm)) {
    segments[m[1]!] = parseInt(m[2]!, 16);
  }
  return { rom: new Uint8Array(await readFile(at('game.nes'))), symbols, segments };
}
