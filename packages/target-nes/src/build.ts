import { compile } from '@bitmaker/compiler';
import { hasErrors, type Diagnostic, type Project } from '@bitmaker/format';
import { generate } from './codegen.ts';
import { packGraphics } from './graphics.ts';
import { NES, type Budget } from './limits.ts';
import { assemble, type LinkedRom } from './toolchain.ts';
import { validateForNes } from './validate.ts';

export interface BuildResult {
  /** Null when there are errors. */
  output: LinkedRom | null;
  diagnostics: Diagnostic[];
  budgets: Budget[];
}

/** Everything except assembling: fast enough to run while the user edits. */
export function checkForNes(project: Project) {
  const { program, diagnostics } = compile(project);
  const graphics = packGraphics(project);
  diagnostics.push(...validateForNes(project, graphics));
  const code = program && !hasErrors(diagnostics) ? generate(project, program, graphics) : null;
  if (code) diagnostics.push(...code.diagnostics);
  const budgets: Budget[] = [
    { id: 'bg-tiles', label: 'Background tiles', used: graphics.backgroundTiles, limit: NES.tilesPerTable, unit: 'tiles' },
    { id: 'sprite-tiles', label: 'Sprite tiles', used: graphics.spriteTiles, limit: NES.tilesPerTable, unit: 'tiles' },
    { id: 'blocks', label: 'Blocks', used: graphics.blocks.length, limit: 256, unit: 'blocks' },
  ];
  if (code) {
    budgets.push(
      { id: 'globals', label: 'Global variables', used: code.globalBytes, limit: NES.globalBytes, unit: 'bytes' },
      { id: 'instance', label: 'Largest object', used: code.largestObject, limit: NES.userBytesPerInstance, unit: 'bytes' },
    );
  }
  return { asm: code && !hasErrors(diagnostics) ? code.asm : null, diagnostics, budgets };
}

export async function buildNesRom(project: Project, workDir: string): Promise<BuildResult> {
  const { asm, diagnostics, budgets } = checkForNes(project);
  if (asm === null) return { output: null, diagnostics, budgets };
  const output = await assemble(asm, workDir);
  const { CODE = 0, RODATA = 0, TILES = 0, ROOMS = 0 } = output.segments;
  budgets.push(
    { id: 'prg-code', label: 'Code bank', used: CODE + RODATA, limit: NES.bankBytes, unit: 'bytes' },
    { id: 'prg-data', label: 'Data bank', used: TILES + ROOMS, limit: NES.bankBytes, unit: 'bytes' },
  );
  return { output, diagnostics, budgets };
}
