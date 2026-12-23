import type { Diagnostic, Project } from '@bitmaker/format';
import { checkForNes } from './check.ts';
import { NES, type Budget } from './limits.ts';
import { assemble, type LinkedRom, type Toolchain } from './toolchain.ts';

export interface BuildResult {
  /** Null when there are errors. */
  output: LinkedRom | null;
  diagnostics: Diagnostic[];
  budgets: Budget[];
}

export async function buildNesRom(project: Project, workDir: string, toolchain: Toolchain = {}): Promise<BuildResult> {
  const { asm, sound, features, diagnostics, budgets } = checkForNes(project);
  if (asm === null) return { output: null, diagnostics, budgets };
  const output = await assemble(asm, { sound, features }, workDir, toolchain);
  const { CODE = 0, RODATA = 0 } = output.segments;
  budgets.push({ id: 'prg-code', label: 'Code bank', used: CODE + RODATA, limit: NES.bankBytes, unit: 'bytes' });
  return { output, diagnostics, budgets };
}
