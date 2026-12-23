import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { linkerConfig } from './linker.ts';

const run = promisify(execFile);
const RUNTIME = fileURLToPath(new URL('../runtime/', import.meta.url));
const RUNTIME_SOURCES = ['core', 'instances', 'sprites'];

export class ToolchainError extends Error {}

/** Folder holding ca65 and ld65: BITMAKER_CC65, or empty to use PATH. */
function tool(name: string): string {
  const dir = process.env['BITMAKER_CC65'];
  return dir ? join(dir, name) : name;
}

async function invoke(name: string, args: string[]): Promise<void> {
  try {
    await run(tool(name), args);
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

/** Assembles generated code with the runtime. Intermediate files stay in `workDir`. */
export async function assemble(asm: string, workDir: string): Promise<LinkedRom> {
  await mkdir(workDir, { recursive: true });
  const at = (file: string) => join(workDir, file);
  await writeFile(at('game.s'), asm);
  await writeFile(at('nes.cfg'), linkerConfig());

  const sources = [...RUNTIME_SOURCES.map((n) => [n, join(RUNTIME, `${n}.s`)] as const), ['game', at('game.s')] as const];
  await Promise.all(sources.map(([name, path]) => invoke('ca65', ['-g', '-I', RUNTIME, '-o', at(`${name}.o`), path])));
  await invoke('ld65', [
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
