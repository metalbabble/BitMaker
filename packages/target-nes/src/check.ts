import { compile } from '@bitmaker/compiler';
import { hasErrors, type Project } from '@bitmaker/format';
import { generate } from './codegen.ts';
import { packGraphics } from './graphics.ts';
import { NES, type Budget } from './limits.ts';
import { validateForNes } from './validate.ts';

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
      {
        id: 'data',
        label: 'Rooms and tiles',
        used: code.dataBytes,
        limit: NES.roomBanks * NES.bankBytes,
        unit: 'bytes',
      },
      { id: 'instance', label: 'Largest object', used: code.largestObject, limit: NES.userBytesPerInstance, unit: 'bytes' },
    );
  }
  return { asm: code && !hasErrors(diagnostics) ? code.asm : null, diagnostics, budgets };
}
