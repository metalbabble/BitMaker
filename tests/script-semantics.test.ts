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
