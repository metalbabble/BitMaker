import { spawn } from 'node:child_process';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { encodePng, HeadlessNes, SCREEN } from '@bitmaker/emulator';
import { formatDiagnostic, hasErrors, loadProject, type Diagnostic } from '@bitmaker/format';
import { buildNesRom, checkForNes, ToolchainError, type Budget } from '@bitmaker/target-nes';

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

function openEmulator(rom: string): Promise<void> {
  const custom = process.env['BITMAKER_EMULATOR'];
  const [command, args] = custom
    ? [custom, [rom]]
    : process.platform === 'darwin'
      ? ['open', ['-a', 'Mesen', rom]]
      : ['Mesen', [rom]];
  return new Promise((done, fail) => {
    const child = spawn(command, args as string[], { detached: true, stdio: 'ignore' });
    child.once('error', () => fail(new Error(`could not start '${command}'; set BITMAKER_EMULATOR to an emulator`)));
    child.once('spawn', () => {
      child.unref();
      done();
    });
  });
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

  if (command === 'play') await openEmulator(rom);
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
