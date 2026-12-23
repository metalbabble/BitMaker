import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { HeadlessNes, SCREEN } from '@bitmaker/emulator';
import { encodePng, launchEmulator } from '@bitmaker/emulator/node';
import { formatDiagnostic, hasErrors, type Diagnostic } from '@bitmaker/format';
import { loadProject } from '@bitmaker/format/node';
import { checkForNes, type Budget } from '@bitmaker/target-nes';
import { buildNesRom, nameRom, ToolchainError } from '@bitmaker/target-nes/node';

const USAGE = `Usage: pnpm bitmaker <command> <project folder> [options]

  check   Report problems and hardware budgets without building
  build   Build <project>/build/game.nes          -o, --out <file>
  play    Build, then open the ROM in an emulator (BITMAKER_EMULATOR, default Mesen)
  shot    Build, run and save a screenshot        -o, --out <file>  --frames <n>
`;

function report(diagnostics: Diagnostic[], budgets: Budget[] = []): void {
  for (const d of diagnostics) console.error(formatDiagnostic(d));
  for (const b of budgets) {
    const percent = Math.round((b.used / b.limit) * 100);
    console.log(`${b.label.padEnd(18)} ${String(b.used).padStart(6)} / ${b.limit} ${b.unit} (${percent}%)`);
  }
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string', short: 'o' }, frames: { type: 'string', default: '60' } },
  });
  const [command, folder] = positionals;
  if (!command || !folder || !['check', 'build', 'play', 'shot'].includes(command)) {
    console.error(USAGE);
    return 2;
  }

  const dir = resolve(folder);
  const { project, diagnostics } = await loadProject(dir);
  if (!project) {
    report(diagnostics);
    return 1;
  }
  if (command === 'check') {
    const result = checkForNes(project);
    report(result.diagnostics, result.budgets);
    return hasErrors(result.diagnostics) ? 1 : 0;
  }

  const buildDir = join(dir, 'build');
  const result = await buildNesRom(project, buildDir);
  report(result.diagnostics, result.budgets);
  if (!result.output) return 1;
  const rom = join(buildDir, 'game.nes');
  console.log(`Built ${rom} (${result.output.rom.length} bytes)`);

  if (command === 'play') await launchEmulator(await nameRom(rom, project.name), process.env['BITMAKER_EMULATOR']);
  if (command === 'build' && values.out) {
    await mkdir(dirname(resolve(values.out)), { recursive: true });
    await copyFile(rom, values.out);
  }
  if (command === 'shot') {
    const nes = new HeadlessNes(result.output.rom);
    nes.run(Number(values.frames));
    const out = values.out ?? join(buildDir, 'shot.png');
    await writeFile(out, encodePng(nes.frame, SCREEN.width, SCREEN.height, 2));
    console.log(`Saved ${out}`);
  }
  return 0;
}

try {
  process.exitCode = await main();
} catch (e) {
  if (!(e instanceof Error)) throw e;
  console.error(e instanceof ToolchainError ? e.message : `error: ${e.message}`);
  process.exitCode = 1;
}
