import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { NES } from './limits.ts';
import { linkerConfig } from './linker.ts';
import { placeCode, type CodeUnit } from './place.ts';
import type { Feature } from './text.ts';

const run = promisify(execFile);
const RUNTIME_SOURCES = ['core', 'camera', 'room', 'instances', 'sprites'];
const FEATURE_SOURCES: Record<Feature, string[]> = { MESSAGES: ['digits', 'message'], STATUS: ['digits', 'status'], SAVES: ['save'], MATH: ['math'], BLANKS: [] };

export interface EngineOptions {
  /** Configures the sound engine, or null to leave it out. */
  sound: string | null;
  features: Feature[];
  /** Code segments to find a bank for. */
  units: CodeUnit[];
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

export interface Assembled {
  /** Null when some code fits nowhere. */
  rom: LinkedRom | null;
  homeless: CodeUnit[];
  /** Bytes of code and tables, and the space there is for them. */
  code: { used: number; limit: number };
}

/**
 * Assembles generated code with the runtime. Intermediate files stay in `workDir`.
 */
export async function assemble(asm: string, { sound, features, units }: EngineOptions, workDir: string, toolchain: Toolchain = {}): Promise<Assembled> {
  const cc65 = toolchain.cc65Dir ?? process.env['BITMAKER_CC65'];
  const runtime = toolchain.runtimeDir ?? fileURLToPath(new URL('../runtime/', import.meta.url));
  await mkdir(workDir, { recursive: true });
  const at = (file: string) => join(workDir, file);
  await writeFile(at('game.s'), asm);
  if (sound !== null) await writeFile(at('sound_features.inc'), sound);

  const parts = features.flatMap((f) => FEATURE_SOURCES[f]);
  const names = [...new Set([...RUNTIME_SOURCES, ...parts, ...(sound === null ? [] : ['sound'])])];
  const engine = join(runtime, 'famistudio');
  const options = ['-g', '-I', runtime, '-I', workDir, '--bin-include-dir', engine, ...[...features, ...(sound === null ? [] : ['SOUND'])].flatMap((f) => ['-D', f])];
  const sources = [...names.map((n) => [n, join(runtime, `${n}.s`)] as const), ['game', at('game.s')] as const];
  await Promise.all(sources.map(([name, path]) => invoke(cc65, 'ca65', [...options, '-o', at(`${name}.o`), path])));
  /** Links to files with this name and returns the size in bytes of every segment. */
  const link = async (name: string, banks: Map<string, number | null>, extra: string[]): Promise<Record<string, number>> => {
    await writeFile(at(`${name}.cfg`), linkerConfig(banks));
    await invoke(cc65, 'ld65', ['-C', at(`${name}.cfg`), '-o', at(`${name}.nes`), '-m', at(`${name}.map`), ...extra, ...sources.map(([n]) => at(`${n}.o`))]);
    const segments: Record<string, number> = {};
    const map = (await readFile(at(`${name}.map`), 'utf8')).split('Segment list:')[1] ?? '';
    for (const m of map.matchAll(/^([A-Z0-9]+) +[0-9A-F]{6} +[0-9A-F]{6} +([0-9A-F]{6}) /gm)) segments[m[1]!] = parseInt(m[2]!, 16);
    return segments;
  };

  // Only the linker knows how big the code is, so link once to measure it and again with every piece in place.
  let sizes: Record<string, number>;
  try {
    sizes = await link('sizes', new Map(units.map((u) => [u.segment, null])), []);
  } catch (e) {
    // A piece can be too big even to measure.
    const over = new Set([...String((e as Error).message).matchAll(/Segment '(\w+)' overflows/g)].map((m) => m[1]!));
    if (!(e instanceof ToolchainError) || over.size === 0) throw e;
    const known = units.filter((u) => over.has(u.segment));
    const homeless = known.length > 0 ? known : [{ segment: 'CODE', where: 'project.json' }];
    return { rom: null, homeless, code: { used: NES.bankBytes, limit: NES.bankBytes } };
  }
  const { CODE = 0, RODATA = 0, TILES = 0 } = sizes;
  const free = Array.from({ length: NES.bankCount }, (_, bank) => {
    if (bank === NES.bankCount - 1) return NES.bankBytes - CODE - RODATA;
    if (bank === NES.soundBank && sound !== null) return 0;
    return NES.bankBytes - (sizes[`ROOMS${bank}`] ?? 0) - (bank === 0 ? TILES : 0);
  });
  const { banks, homeless } = placeCode(units, sizes, free);
  const fixed = CODE + RODATA;
  const code = {
    used: fixed + units.reduce((sum, u) => sum + (sizes[u.segment] ?? 0), 0),
    limit: fixed + free.reduce((sum, bytes) => sum + bytes, 0),
  };
  if (homeless.length > 0) return { rom: null, homeless, code };
  const segments = await link('game', banks, ['-Ln', at('game.lbl'), '--dbgfile', at('game.dbg')]);

  const symbols: Record<string, number> = {};
  for (const m of (await readFile(at('game.lbl'), 'utf8')).matchAll(/^al ([0-9A-F]+) \.(\S+)$/gm)) {
    symbols[m[2]!] = parseInt(m[1]!, 16);
  }
  return { rom: { rom: new Uint8Array(await readFile(at('game.nes'))), symbols, segments }, homeless, code };
}
