/** Runs script on the emulated CPU and compares results with the same maths done here. */
import { expect, test } from 'vitest';
import { boot, object, project, room, script } from './helpers.ts';

type Case = [source: string, expected: number];

/** a=300 b=-7 c=200(byte) f=1.5 g=-2.25 */
const INT_CASES: Case[] = [
  ['a + b', 293],
  ['a - b', 307],
  ['b - a', -307],
  ['a * b', -2100],
  ['b * b', 49],
  ['c + 100', 300],
  ['c * 3', 600],
  ['-a', -300],
  ['a - (b - c)', 507],
  ['(a + b) * (c - 190)', 2930],
  ['a - (b * (c + 1) - 5)', 1712],
  ['1 + 2 * 3', 7],
  ['10 - 3 - 2', 5],
  ['a / b', -42],
  ['a % b', 6],
  ['b / 2', -3],
  ['b % 4', -3],
  ['-a / b', 42],
  ['c / 7 * 7 + c % 7', 200],
  ['a / (a - 300)', 0],
  ['a % (a - 300)', 0],
  ['32767 / 2', 16383],
  ['(-32767 - 1) / -1', -32768],
  ['(-32767 - 1) / (b + 8)', -32768],
  ['(-32767 - 1) % 10', -8],
  ['5 / (-32767 - 1)', 0],
  ['100 - a / 7 % 5 * 2', 96],
  ['floor(a / f)', 29],
  ['floor(f * g * 8)', -27],
  ['floor(f / g * 100)', -67],
  ['floor(g / 2 * 8)', -9],
  ['floor(f % 1 * 4)', 2],
  ['random(1)', 0],
  ['random(0)', 0],
  ['random(b)', 0],
  ['floor(f)', 1],
  ['floor(g)', -3],
  ['floor(f + g)', -1],
  ['floor(f * 3)', 4],
  ['floor(b * g)', 15],
  ['floor(f + 2)', 3],
];

const values: Record<string, number> = { a: 300, b: -7, c: 200, f: 1.5, g: -2.25 };
const operands = ['a', 'b', 'c', '0', '-7', '-300', '32767', '-32768', '300'];
const compare: Record<string, (l: number, r: number) => boolean> = {
  '==': (l, r) => l === r,
  '!=': (l, r) => l !== r,
  '<': (l, r) => l < r,
  '<=': (l, r) => l <= r,
  '>': (l, r) => l > r,
  '>=': (l, r) => l >= r,
};
const valueOf = (s: string) => values[s] ?? Number(s);
const COMPARISONS: [string, boolean][] = [
  ...operands.flatMap((l) =>
    operands.flatMap((r) =>
      Object.entries(compare).map(([op, f]): [string, boolean] => [`${l} ${op} ${r}`, f(valueOf(l), valueOf(r))]),
    ),
  ),
  ['f > g', true],
  ['f < 1', false],
  ['f == 1.5', true],
  ['g < 0', true],
  ['a > 0 && b > 0', false],
  ['a > 0 && b < 0', true],
  ['a < 0 || b < 0', true],
  ['a < 0 || b > 0', false],
  ['!(a < 0 || b > 0)', true],
  ['!(a > 0 && b < 0)', false],
  ['(a < 0 || b < 0) && c == 200', true],
  ['a < 0 || b > 0 || c == 200', true],
  ['a', true],
  ['a - 300', false],
];

/** Puts the operands in instance variables, runs `code` in a create event and returns the emulator. */
async function run(globals: string[], code: string) {
  return boot(
    project({
      globals: globals.map((name) => ({ name, type: 'int', initial: 0 })),
      objects: {
        obj_a: object({
          variables: [
            { name: 'a', type: 'int', initial: 300 },
            { name: 'b', type: 'int', initial: -7 },
            { name: 'c', type: 'byte', initial: 200 },
            { name: 'f', type: 'fixed', initial: 1.5 },
            { name: 'g', type: 'fixed', initial: -2.25 },
          ],
          events: [{ on: 'create', actions: script(code) }],
        }),
      },
      rooms: { room_a: room([{ object: 'obj_a', x: 0, y: 0 }]) },
    }),
  );
}

test('arithmetic matches', async () => {
  const names = INT_CASES.map((_, i) => `r${i}`);
  const nes = await run(names, INT_CASES.map(([source], i) => `global.r${i} = ${source};`).join('\n'));
  const actual = INT_CASES.map(([source], i) => [source, (nes.peek16(`g_r${i}`, `g_r${i}`, 0) & 0xff) | (nes.peek(`g_r${i}`, 1) << 8)]);
  expect(actual).toEqual(INT_CASES.map(([source, v]) => [source, v & 0xffff]));
});

// Each ROM checks 100 conditions; they build and run at the same time.
const chunks = Array.from({ length: Math.ceil(COMPARISONS.length / 100) }, (_, i) => COMPARISONS.slice(i * 100, i * 100 + 100));
test.concurrent.each(chunks.map((c, i) => [i, c] as const))('conditions match, part %i', async (_, cases) => {
  const code = cases.map(([source], i) => `if (${source}) { global.r${i} = 1; } else { global.r${i} = 2; }`).join('\n');
  const nes = await run(cases.map((_, i) => `r${i}`), code);
  const actual = cases.map(([source], i) => [source, nes.peek(`g_r${i}`)]);
  expect(actual).toEqual(cases.map(([source, v]) => [source, v ? 1 : 2]));
});

test('fixed products, quotients and remainders match', async () => {
  const numbers = [0, 1, -1, 1.5, -2.25, 0.00390625, -0.00390625, 11.25, -11.3125, 100.5, -127.99609375, -128];
  const pairs = numbers.flatMap((p) => numbers.map((q) => [p, q] as const));
  const trunc = (v: number) => Math.trunc(v) & 0xffff;
  const results = pairs.map(([p, q]) => [trunc(p * q * 256), q === 0 ? 0 : trunc((p / q) * 256), q === 0 ? 0 : ((p % q) * 256) & 0xffff]);
  const size = 36; // pairs per ROM: globals hold 128 numbers
  await Promise.all(
    Array.from({ length: pairs.length / size }, async (_, part) => {
      const mine = pairs.slice(part * size, (part + 1) * size);
      const names = mine.flatMap((_, i) => ['m', 'd', 'r'].map((k) => `${k}${i}`));
      const code = mine.map(([p, q], i) => `hspeed = ${p}; vspeed = ${q}; global.m${i} = hspeed * vspeed; global.d${i} = hspeed / vspeed; global.r${i} = hspeed % vspeed;`);
      const p = project({
        globals: names.map((name) => ({ name, type: 'fixed', initial: 0 })),
        objects: { obj_a: object({ events: [{ on: 'create', actions: script(code.join('\n')) }] }) },
        rooms: { room_a: room([{ object: 'obj_a', x: 0, y: 0 }]) },
      });
      const nes = await boot(p, 30);
      const read = (name: string) => nes.peek(name) | (nes.peek(name, 1) << 8);
      expect(mine.map((pair, i) => [pair, ['m', 'd', 'r'].map((k) => read(`g_${k}${i}`))])).toEqual(
        mine.map((pair, i) => [pair, results[part * size + i]]),
      );
    }),
  );
});
