/** Plays the sample game. */
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { loadProject } from '@bitmaker/format/node';
import { boot, slotsOf } from './helpers.ts';

const COIN = 1;
const HERO = 2;

async function start() {
  const { project, diagnostics } = await loadProject(fileURLToPath(new URL('../samples/coin-quest', import.meta.url)));
  expect(diagnostics).toEqual([]);
  return boot(project!);
}

test.concurrent('walking into a coin collects it', async () => {
  const nes = await start();
  expect(slotsOf(nes, COIN)).toHaveLength(5);
  expect(nes.peek('g_coins_left')).toBe(5);
  nes.run(60, 'right');
  expect(slotsOf(nes, COIN)).toHaveLength(4);
  expect(nes.peek('g_coins_left')).toBe(4);
  expect(nes.peek('g_score')).toBe(1);
});

test.concurrent('walls stop the hero', async () => {
  const nes = await start();
  nes.run(60, 'left', 'up');
  const hero = slotsOf(nes, HERO)[0]!;
  expect(nes.peek('i_x_lo', hero)).toBeLessThan(18);
  expect(nes.peek('i_x_lo', hero)).toBeGreaterThanOrEqual(16);
  expect(nes.peek('i_y_lo', hero)).toBeGreaterThanOrEqual(16);
});

test.concurrent('slimes patrol between walls', async () => {
  const nes = await start();
  const slime = slotsOf(nes, 3)[0]!;
  const seen: number[] = [];
  for (let i = 0; i < 60; i++) {
    nes.run(10);
    seen.push(nes.peek('i_x_lo', slime));
  }
  expect(Math.min(...seen)).toBeLessThan(30);
  expect(Math.max(...seen)).toBeGreaterThan(210);
});

test.concurrent('the game keeps up with 60 frames per second', async () => {
  const nes = await start();
  const before = nes.peek('frame_count');
  nes.run(100);
  expect((nes.peek('frame_count') - before) & 0xff).toBe(100);
});
