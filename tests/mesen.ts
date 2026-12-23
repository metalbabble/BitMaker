/**
 * Plays every sample in Mesen, which is more accurate than jsnes, and checks two things jsnes cannot:
 * video memory is never written while the picture is being drawn, and no frame is dropped.
 * Run with `pnpm test:mesen`. Set BITMAKER_EMULATOR if Mesen is somewhere unusual.
 */
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Project } from '@bitmaker/format';
import { loadProject } from '@bitmaker/format/node';
import { buildNesRom } from '@bitmaker/target-nes/node';

const mesen = process.env['BITMAKER_EMULATOR'] ?? '/Applications/Mesen.app/Contents/MacOS/Mesen';
const samples = fileURLToPath(new URL('../samples/', import.meta.url));
const tests = fileURLToPath(new URL('.', import.meta.url));
const FAILURES: Record<number, string> = {
  200: 'wrote to video memory while the picture was being drawn',
  201: 'dropped a frame',
  202: 'hardly drew anything',
};

interface Play {
  frames: number;
  /** Presses Start every 8 seconds, which moves the hardware test on. */
  buttons: boolean;
}

/** Walks about, pressing A now and then to close messages. The exit code is a failure above, or how far into vertical blank writes went. */
const script = (frameCount: number, { frames, buttons }: Play) => `
local buttons = ${buttons}
local frames, late, writes, last, lag, previous, on = 0, 0, 0, 0, 0, nil, false
emu.addEventCallback(function()
  local phase, back = frames % 160, frames % 320 < 150
  local go = frames > 20
  emu.setInput({ right = go and phase < 80, down = go and phase < 80, left = go and phase >= 80 and back, up = go and phase >= 80 and back, a = frames % 24 < 3, start = buttons and frames % 480 > 476 }, 0)
end, emu.eventType.inputPolled)
emu.addMemoryCallback(function(_, value) on = (value & 24) ~= 0 end, emu.callbackType.write, 0x2001, 0x2001)
emu.addMemoryCallback(function()
  if frames <= 20 or not on then return end
  local line = emu.getState()["ppu.scanline"]
  writes = writes + 1
  if line < 240 or line >= 261 then late = late + 1 end
  if line > last then last = line end
end, emu.callbackType.write, 0x2005, 0x2007)
emu.addEventCallback(function()
  frames = frames + 1
  local now = emu.read(${frameCount}, emu.memType.nesInternalRam)
  if frames > 20 and on and previous and (now - previous) % 256 ~= 1 then lag = lag + 1 end
  previous = now
  if frames < ${frames} then return end
  if late > 0 then emu.stop(200) elseif lag > 0 then emu.stop(201) elseif writes < 1000 then emu.stop(202) else emu.stop(last - 240) end
end, emu.eventType.endFrame)
`;

/** Adds code that never runs to every object and script, so that they are spread over many banks. */
function bulky(project: Project): Project {
  const p = structuredClone(project);
  const code = (times: number) => `if (x == -32768) { ${'y = x;'.repeat(times)} }`;
  for (const o of Object.values(p.objects)) for (const e of o.events) e.actions.push({ do: 'script', code: code(Math.ceil(350 / o.events.length)) });
  for (const s of Object.values(p.scripts)) s.code = `${code(350)}\n${s.code}`;
  return p;
}

async function check(sample: string, work: string, change = (p: Project) => p, folder = samples, play: Play = { frames: 700, buttons: false }): Promise<string | null> {
  const { project } = await loadProject(join(folder, sample));
  const name = `${sample}${change === bulky ? ', code in many banks' : ''}`;
  const dir = join(work, name.replaceAll(/\W+/g, '-'));
  const { output, budgets, diagnostics } = await buildNesRom(change(project!), dir);
  if (!output) throw new Error(`${name}: ${diagnostics.map((d) => d.message).join('; ')}`);
  if (change === bulky && budgets.find((b) => b.id === 'prg-code')!.used < 30_000) throw new Error(`${name}: too little code to test anything`);
  await writeFile(join(dir, 'check.lua'), script(output!.symbols['frame_count']!, play));
  const code = await new Promise<number | null>((resolve) => {
    const child = execFile(mesen, ['--testrunner', join(dir, 'game.nes'), join(dir, 'check.lua')], { timeout: 40_000 });
    child.on('exit', resolve);
  });
  const failure = code === null ? 'did not finish' : (FAILURES[code] ?? (code > 20 ? `exited with ${code}` : null));
  console.log(`${name}: ${failure ?? `ok, video writes end ${code} of 20 lines into vertical blank`}`);
  return failure;
}

await access(mesen).catch(() => {
  console.error(`Mesen was not found at ${mesen}`);
  process.exit(1);
});
const work = await mkdtemp(join(tmpdir(), 'bitmaker-mesen-'));
try {
  const names = (await readdir(samples)).filter((n) => !n.startsWith('.'));
  const results = await Promise.all([...names.map((n) => check(n, work)), check('sky-hop', work, bulky), check('lantern-isle', work, bulky), check('hardware-test', work, undefined, tests, { frames: 3400, buttons: true })]);
  if (results.some((r) => r !== null)) process.exitCode = 1;
} finally {
  await rm(work, { recursive: true, force: true });
}
