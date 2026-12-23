/** A real console switches on with junk in every memory chip; emulators usually clear it. */
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { loadProject } from '@bitmaker/format/node';
import { boot } from './helpers.ts';

const SAMPLES = fileURLToPath(new URL('../samples/', import.meta.url));
const names = (await readdir(SAMPLES)).filter((n) => !n.startsWith('.'));

test.concurrent.each(names)('%s starts the same whatever is in memory', async (name) => {
  const project = (await loadProject(`${SAMPLES}${name}`)).project!;
  const machines = await Promise.all([undefined, 1, 99].map((junk) => boot(project, 0, { junk })));
  for (let i = 0; i < 40; i++) {
    // The first pictures may be cut short, as the game is still starting
    for (const nes of machines) nes.run(10, ...(i % 5 === 4 ? (['a'] as const) : i % 2 ? (['right'] as const) : (['down'] as const)));
    if (i < 2) continue;
    for (const nes of machines.slice(1)) expect(Buffer.from(nes.frame.buffer).equals(Buffer.from(machines[0]!.frame.buffer)), `frame ${i * 10 + 10}`).toBe(true);
  }
});
