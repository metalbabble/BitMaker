/** Loops, local variables, script resources, random numbers and code in several banks. See docs/specs/script-language.md. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { HeadlessNes } from '@bitmaker/emulator';
import type { Project, Script } from '@bitmaker/format';
import { compile, renameInProject } from '@bitmaker/compiler';
import { buildNesRom } from '@bitmaker/target-nes/node';
import { placeCode } from '../packages/target-nes/src/place.ts';
import { boot, object, project, room, script } from './helpers.ts';

type Parameter = `${string}: ${'int' | 'fixed'}`;
const fn = (parameters: Parameter[], returns: Script['returns'], code: string): Script => ({
  parameters: parameters.map((p) => {
    const [name, type] = p.split(': ') as [string, 'int' | 'fixed'];
    return { name, type };
  }),
  returns,
  code,
});
const word = (nes: HeadlessNes, name: string) => ((nes.peek(name) | (nes.peek(name, 1) << 8)) << 16) >> 16;

/** One object running `code` when it is created, with int globals r0 to r9. */
function run(code: string, extra: Partial<Project> = {}): Project {
  return project({
    globals: Array.from({ length: 10 }, (_, i) => ({ name: `r${i}`, type: 'int', initial: 0 })),
    ...extra,
    objects: { obj_a: object({ sprite: 'spr_big', events: [{ on: 'create', actions: script(code) }] }), ...extra.objects },
    rooms: { room_a: room([{ object: 'obj_a', x: 40, y: 40 }]) },
  });
}
const results = async (p: Project, count: number, frames = 20) => {
  const nes = await boot(p, frames);
  return Array.from({ length: count }, (_, i) => word(nes, `g_r${i}`));
};

test('loops, break, continue and local variables', async () => {
  const code = `
    var sum = 0;
    for (var i = 1; i <= 100; i += 1) { sum += i; }
    global.r0 = sum;
    for (var i = 0; i < 10; i += 1) { if (i % 2 == 0) { continue; } if (i == 7) { break; } global.r1 += i; }
    repeat (300) { global.r2 += 1; }
    repeat (0) { global.r3 += 1; }
    repeat (0 - 5) { global.r3 += 1; }
    repeat (5) { repeat (4) { if (global.r4 == 10) { break; } global.r4 += 1; } global.r5 += 1; }
    var n = 1000;
    while (n > 1) { if (n % 2 == 0) { n = n / 2; } else { n = n * 3 + 1; } global.r6 += 1; }
    var f = 0.5;
    repeat (3) { f = f * 1.5; }
    global.r7 = floor(f * 10);
    { var inside = 5; global.r8 = inside; }
    { var inside = 6; global.r8 += inside; }
    while (1) { global.r9 += 1; if (global.r9 == 256) { break; } }`;
  // The loop from 1000 is 111 steps to 1 when 3n+1 stays below 32768.
  expect(await results(run(code), 10)).toEqual([5050, 9, 300, 0, 10, 5, 111, 16, 11, 256]);
});

test('scripts take arguments, give results, and leave the caller\u2019s variables alone', async () => {
  const scripts = {
    scr_add: fn(['a: int', 'b: int'], 'int', 'return a + b;'),
    scr_clamp: fn(['value: int', 'low: int', 'high: int'], 'int', 'if (value < low) { return low; } if (value > high) { return high; } return value;'),
    scr_half: fn(['v: fixed'], 'fixed', 'var other_name = v / 2; return other_name;'),
    // Uses the registers that drawing and wall checks use
    scr_busy: fn(['v: int'], 'int', 'var t = v * 3; if (tile_solid(v, v)) { t += 1000; } return scr_add(t, 1);'),
    scr_nothing: fn([], 'int', 'if (0) { return 5; }'),
    scr_move: fn(['by: int'], null, 'x += by; if (by > 10) { return; } y += by;'),
  };
  const code = `
    var a = 7; var b = 9;
    global.r0 = scr_add(a, scr_add(b, scr_add(1, 2)) * 2) + a * 100 + b;
    global.r1 = scr_clamp(50, 0, a) * 100 + scr_clamp(0 - 5, b, 20) + scr_clamp(5, 0, 9) * 1000;
    global.r2 = floor(scr_half(a) * 10);
    global.r3 = scr_busy(5) - scr_busy(100);
    global.r4 = scr_nothing() + 3;
    scr_move(20); scr_move(3);
    global.r5 = x; global.r6 = y;
    if (tile_solid(scr_add(200, 50), scr_add(50, 50)) && !tile_solid(100, scr_add(50, 50))) { global.r7 = 1; }
    instance_create(scr_add(60, 4), scr_add(a, b), obj_made);
    global.r9 = a * 1000 + b;`;
  // Its create event has locals of its own, in the same place as those above.
  const obj_made = object({ events: [{ on: 'create', actions: script('var q = 1; var w = 2; var e = scr_add(q, w); global.r8 = x * 100 + y + e;') }] });
  const p = run(code, { scripts, objects: { obj_made } });
  expect(await results(p, 10)).toEqual([7 + 24 + 709, 5709, 35, 715, 3, 63, 43, 1, 6419, 7009]);
});

test('random numbers are spread evenly and depend on when buttons are pressed', async () => {
  const p = run('repeat (4000) { var n = random(8); if (n == 0) { global.r0 += 1; } if (n == 7) { global.r1 += 1; } if (n > 7 || n < 0) { global.r2 += 1; } }');
  p.objects['obj_a']!.events.push({ on: 'step', actions: script('global.r3 = random(1000);') });
  const nes = await boot(p, 400);
  for (const name of ['g_r0', 'g_r1']) {
    expect(word(nes, name)).toBeGreaterThan(400);
    expect(word(nes, name)).toBeLessThan(600);
  }
  expect(word(nes, 'g_r2')).toBe(0);
  const seen = new Set(Array.from({ length: 200 }, () => (nes.run(1), word(nes, 'g_r3'))));
  expect(seen.size).toBeGreaterThan(160);

  const after = async (wait: number) => {
    const again = await boot(p, 400 + wait);
    again.run(2, 'a');
    again.run(50 - wait);
    return word(again, 'g_r3');
  };
  expect(new Set(await Promise.all([1, 2, 3, 4, 5].map(after))).size).toBeGreaterThan(3);
});

test('sprites can be mirrored', async () => {
  const size = 24;
  const art = Array.from({ length: 16 }, (_, y) => Array.from({ length: size }, (_, x) => ((x * 5 + y * 3 + ((x * y) >> 3)) % 4 === 0 ? 1 : (x + y) % 3 ? 2 : 0)).join(''));
  const p = run('image_index = 1;', { sprites: { spr_big: { width: size, height: 16, palette: 0, frameDuration: 0, frames: [art.map((r) => r.replaceAll(/./g, '1')), art] } } });
  p.palettes.sprites = [[0x16, 0x2a, 0x30], ...p.palettes.sprites.slice(1)] as Project['palettes']['sprites'];
  p.objects['obj_a']!.events.push(
    { on: 'button_pressed', button: 'a', actions: [{ do: 'set_flip', horizontal: true }] },
    { on: 'button_pressed', button: 'b', actions: [{ do: 'set_flip', vertical: true }] },
    { on: 'button_pressed', button: 'up', actions: [{ do: 'set_flip', horizontal: true, vertical: true }] },
    { on: 'button_pressed', button: 'down', actions: [{ do: 'set_flip' }] },
  );
  const nes = await boot(p, 20);
  const seen = () => Array.from({ length: 16 }, (_, y) => Array.from({ length: size }, (_, x) => nes.pixel(40 + x, 40 + y)));
  const plain = seen();
  expect(new Set(plain.flat()).size).toBe(3);
  const across = plain.map((r) => r.toReversed());
  for (const [button, expected] of [['a', across], ['b', plain.toReversed()], ['up', across.toReversed()], ['down', plain]] as const) {
    nes.run(3, button);
    nes.run(2);
    expect(seen(), button).toEqual(expected);
  }
});

const bulk = (bytes: number) => `if (global.never == 1) { ${'global.never = y;'.repeat(Math.ceil(bytes / 6))} }`;

/** The bank of each object and then each script, read from the ROM. */
async function banksOf(p: Project): Promise<number[]> {
  const dir = await mkdtemp(join(tmpdir(), 'bitmaker-test-'));
  const { output } = await buildNesRom(p, dir);
  await rm(dir, { recursive: true });
  const read = (table: string, i: number) => output!.rom[16 + 7 * 0x4000 + output!.symbols[table]! - 0xc000 + i]!;
  return [...Object.keys(p.objects).map((_, i) => read('obj_bank', i + 1)), ...Object.keys(p.scripts).map((_, i) => read('script_bank', i))];
}

test('code in many banks reaches walls, messages, scripts and other objects', async () => {
  const p = run('', { globals: [{ name: 'never', type: 'byte', initial: 0 }, ...['made', 'walls', 'talked', 'hits', 'answer'].map((name) => ({ name, type: 'int' as const, initial: 0 }))] });
  p.scripts = {
    scr_far: fn(['v: int'], 'int', `${bulk(9000)} if (tile_solid(0, 0)) { return scr_near(v) + 1; } return 0;`),
    scr_near: fn(['v: int'], 'int', `${bulk(7000)} return v * 2;`),
  };
  p.sprites['spr_big']!.frames[0] = p.sprites['spr_big']!.frames[0]!.map(() => '2'.repeat(16));
  // Every object has too much code to share a bank with another.
  p.objects = {
    obj_a: object({
      sprite: 'spr_big',
      tileCollision: true,
      events: [
        { on: 'create', actions: script(`${bulk(9000)} hspeed = 2; instance_create(100, 200, obj_b); global.answer = scr_far(20);`) },
        { on: 'step', actions: script('if (tile_solid(x + 16, y)) { global.walls = x; }') },
        { on: 'button_pressed', button: 'a', actions: script('message_show("Hello"); global.talked += 1; if (tile_solid(0, 0)) { global.talked += 1; }') },
        { on: 'collision', with: 'obj_c', actions: script('global.hits += scr_far(1);') },
      ],
    }),
    obj_b: object({ sprite: 'spr_big', events: [{ on: 'create', actions: script(`${bulk(9000)} global.made += scr_far(3); instance_create(120, 44, obj_c);`) }] }),
    obj_c: object({ sprite: 'spr_small', events: [{ on: 'create', actions: script(`${bulk(9000)} global.made += 100; if (tile_solid(0, 0)) { global.made += 1000; }`) }] }),
  };
  const banks = await banksOf(p);
  expect(new Set(banks).size, `banks ${banks}`).toBeGreaterThan(3);
  const nes = await boot(p, 20);
  expect(['made', 'answer'].map((n) => word(nes, `g_${n}`))).toEqual([1107, 41]);
  nes.run(100);
  // Stopped by the wall on the right, having passed the small one on the way.
  expect([word(nes, 'g_walls'), nes.peek('i_x_lo', 0)]).toEqual([224, 224]);
  expect(word(nes, 'g_hits')).toBeGreaterThan(9);
  const before = nes.frame.slice();
  nes.run(2, 'a');
  nes.run(60);
  expect(nes.frame).not.toEqual(before);
  nes.run(2, 'a');
  nes.run(20);
  expect(word(nes, 'g_talked')).toBe(2);
  expect(nes.frame).toEqual(before);
});

test('code goes in the fixed bank first, and too much is reported', async () => {
  const units = ['A', 'B', 'C', 'D'].map((segment) => ({ segment, where: segment }));
  const { banks, homeless } = placeCode(units, { A: 50, B: 80, C: 40, D: 200 }, [100, 85, 0, 100]);
  expect([...banks]).toEqual([['A', 3], ['B', 1], ['C', 3]]);
  expect(homeless).toEqual([units[3]]);

  // More than a bank, and more than the processor can address
  await Promise.all(
    [17000, 40000, 70000].map(async (bytes) => {
      const p = run(bulk(bytes), { globals: [{ name: 'never', type: 'byte', initial: 0 }] });
      const dir = await mkdtemp(join(tmpdir(), 'bitmaker-test-'));
      const { output, diagnostics } = await buildNesRom(p, dir);
      await rm(dir, { recursive: true });
      expect(output).toBeNull();
      expect(diagnostics.map((d) => [d.code, d.where])).toEqual([['too-much-code', 'objects/obj_a.json']]);
    }),
  );
});

test('mistakes are explained', () => {
  const codes = (code: string, scripts: Record<string, Script> = {}, create = true) => {
    const p = run('', { scripts });
    p.objects['obj_a'] = object({ variables: [{ name: 'hp', type: 'byte', initial: 0 }], events: [{ on: create ? 'create' : 'step', actions: script(code) }] });
    return compile(p).diagnostics.map((d) => `${d.where.split(/[/.]/)[1]} ${d.code}`);
  };
  const scr = (code: string, returns: Script['returns'] = null, parameters: Parameter[] = []) => ({ scr_a: fn(parameters, returns, code) });
  expect(codes('x = 5 / 0;')).toEqual(['obj_a divide-by-zero']);
  expect(codes('break;')).toEqual(['obj_a not-in-loop']);
  expect(codes('return;')).toEqual(['obj_a script-return']);
  expect(codes('var hp = 1;')).toEqual(['obj_a duplicate-name']);
  expect(codes('var x = 1;')).toEqual(['obj_a reserved-name']);
  expect(codes('var n = 1; var n = 2;')).toEqual(['obj_a duplicate-name']);
  expect(codes('if (x) { var n = 1; } x = n;')).toEqual(['obj_a unknown-variable']);
  expect(codes(Array.from({ length: 17 }, (_, i) => `var n${i} = 0;`).join(''))).toEqual(['obj_a too-many-locals']);
  expect(codes('scr_b();')).toEqual(['obj_a unknown-function']);
  expect(codes('random(5);')).toEqual(['obj_a script-argument']);
  expect(codes('scr_a();', scr('x = v;', null, ['v: int']))).toEqual(['obj_a script-argument']);
  expect(codes('x = scr_a();', scr(''))).toEqual(['obj_a unknown-function']);
  expect(codes('x = scr_a();', scr('return 0.5;', 'fixed'))).toEqual(['obj_a type-mismatch']);
  expect(codes('', scr('return;', 'int'))).toEqual(['scr_a script-return']);
  expect(codes('', scr('return 1;'))).toEqual(['scr_a script-return']);
  expect(codes('', scr('hp = 1;'))).toEqual(['scr_a unknown-variable']);
  expect(codes('', scr('other.x = 1;'))).toEqual(['scr_a no-other']);
  expect(codes('', scr('', null, ['v: int', 'v: int']))).toEqual(['scr_a duplicate-name']);
  expect(codes('', { ...scr('scr_b();'), scr_b: fn([], null, 'scr_a();') })).toEqual(['scr_a recursive-script', 'scr_b recursive-script']);
  // A script that waits for the player, through another, cannot run before the room is on screen.
  const talk = { ...scr('scr_b();'), scr_b: fn([], null, 'message_show("Hi");') };
  expect(codes('scr_a();', talk)).toEqual(['obj_a message-in-create']);
  expect(codes('scr_a();', talk, false)).toEqual([]);
});

test('renames reach into scripts', () => {
  const p = run('scr_a(1); repeat (2) { var t = scr_a(3); }', { scripts: { scr_a: fn(['v: int'], 'int', 'var w = v; global.r0 = v; message_show("{v} {global.r0}"); return w;') } });
  p.objects['obj_a']!.events[0]!.actions.push({ do: 'repeat', times: 'global.r0', then: [{ do: 'call_script', script: 'scr_a', args: ['global.r0'] }] });
  let q = renameInProject(p, { kind: 'scripts', from: 'scr_a', to: 'scr_long' });
  q = renameInProject(q, { kind: 'parameter', script: 'scr_long', from: 'v', to: 'value' });
  q = renameInProject(q, { kind: 'global', from: 'r0', to: 'score' });
  expect(q.scripts).toEqual({ scr_long: fn(['value: int'], 'int', 'var w = value; global.score = value; message_show("{value} {global.score}"); return w;') });
  expect(q.objects['obj_a']!.events[0]!.actions).toEqual([
    ...script('scr_long(1); repeat (2) { var t = scr_long(3); }'),
    { do: 'repeat', times: 'global.score', then: [{ do: 'call_script', script: 'scr_long', args: ['global.score'] }] },
  ]);
});
