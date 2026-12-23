import type { Diagnostic, Project } from '@bitmaker/format';
import { checkForNes } from './check.ts';
import type { Budget } from './limits.ts';
import { assemble, type LinkedRom, type Toolchain } from './toolchain.ts';

export interface BuildResult {
  /** Null when there are errors. */
  output: LinkedRom | null;
  diagnostics: Diagnostic[];
  budgets: Budget[];
}

export async function buildNesRom(project: Project, workDir: string, toolchain: Toolchain = {}): Promise<BuildResult> {
  const { asm, units, sound, features, diagnostics, budgets } = checkForNes(project);
  if (asm === null) return { output: null, diagnostics, budgets };
  const { rom, homeless, code } = await assemble(asm, { sound, features, units }, workDir, toolchain);
  budgets.push({ id: 'prg-code', label: 'Code', ...code, unit: 'bytes' });
  for (const { where } of homeless) {
    const message = 'there is no bank with enough space for this code; shorten it, share code through scripts, or make rooms smaller';
    diagnostics.push({ severity: 'error', code: 'too-much-code', where, message });
  }
  return { output: rom, diagnostics, budgets };
}
