/** Messages, the status display, talking and saves. See docs/specs/text-and-saves.md. */
import { expect, test } from 'vitest';
import type { HeadlessNes } from '@bitmaker/emulator';
import type { Project, Room } from '@bitmaker/format';
import { compile } from '@bitmaker/compiler';
import { checkForNes } from '@bitmaker/target-nes';
import { CHOSEN, GLYPHS, glyphRows, MORE } from '../packages/target-nes/src/font.ts';
import { countPages, layOutMessage } from '../packages/target-nes/src/text.ts';
import { boot, object, project, room, script } from './helpers.ts';

const INK = 0xffffff;
/** The character drawn in the 8x8 square at x, y, or '?' for something else. */
function charAt(nes: HeadlessNes, x: number, y: number): string {
  const rows = Array.from({ length: 8 }, (_, j) =>
    Array.from({ length: 8 }, (_, i) => (nes.pixel(x + i, y + j) >= 0xf00000 && nes.pixel(x + i, y + j) >= (INK & 0xfcfcfc) - 0x20202 ? 1 : 0)).join(''),
  ).join();
  return [...GLYPHS].find((c) => glyphRows(c, 1, 0).join() === rows) ?? '?';
}
const line = (nes: HeadlessNes, x: number, y: number, length: number) =>
  Array.from({ length }, (_, i) => charAt(nes, x + i * 8, y)).join('').trimEnd();
/** The three lines of text in a box whose top left corner is at x, y. */
const boxText = (nes: HeadlessNes, x: number, y: number) => [1, 3, 5].map((l) => line(nes, x + 16, y + l * 8, 24));

/** Two different blocks in a pattern that never lines up with itself, so a wrong tile shows. */
const mixed = (width: number, height: number) =>
  Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => ((x * 7 + y * 5 + ((x * y) >> 2)) % 3 ? 0 : 2)));
function scene(camera: Room['camera'], at: { x: number; y: number }, code: string): Project {
  const [width, height] = { fixed: [16, 15], horizontal: [40, 15], vertical: [16, 40], grid: [40, 40] }[camera] as [number, number];
  const p = project({
    globals: [{ name: 'n', type: 'byte', initial: 0 }, { name: 'gold', type: 'int', initial: -1205 }],
    objects: { obj_hero: object({ sprite: 'spr_small', events: [{ on: 'button_pressed', button: 'a', actions: script(code) }] }) },
  });
  p.tilesets['ts_a']!.blocks.push({ name: 'dots', palette: 2, solid: false, pixels: Array.from({ length: 16 }, (_, i) => (i % 2 ? '1020102010201020' : '0201020102010201')) });
  p.rooms['room_a'] = { ...room([{ object: 'obj_hero', ...at }]), camera, follow: 'obj_hero', width, height, tiles: mixed(width, height) };
  return p;
}

test('wraps words, keeps new lines and splits pages', () => {
  const shown = (text: Parameters<typeof layOutMessage>[0], ask = false) =>
    layOutMessage(text, ask).map((page) => page.map((l) => l.map((a) => (typeof a === 'string' ? a : `{${a.name}}`)).join('')));
  expect(shown(['The quick brown fox jumps over the lazy dog'])).toEqual([['The quick brown fox', 'jumps over the lazy dog']]);
  expect(shown(['a\n\nb\n'])).toEqual([['a', '', 'b']]);
  expect(shown(['1\n2\n3\n4'])).toEqual([['1', '2', '3'], ['4']]);
  expect(shown([`${'x'.repeat(30)} y`])).toEqual([['x'.repeat(24), 'xxxxxx y']]);
  expect(shown([''])).toEqual([['']]);
  // A number counts as its longest form, so 19 letters and an int need two lines.
  expect(shown(['x'.repeat(18), ' ', { scope: 'global', name: 'gold', type: 'int' }])).toEqual([['x'.repeat(18), '{gold}']]);
  expect(shown(['Go?'], true)).toEqual([['Go?', '', '  Yes   No']]);
  expect(countPages('1\n2\n3\n{global.gold}', false, () => 'int')).toBe(2);
  expect(countPages('{gone}', false, () => undefined)).toBeNull();
  expect(shown(['1\n2\n3'], true)).toEqual([['1', '2', '3'], ['', '', '  Yes   No']]);
});

test.concurrent.each([
  ['fixed', { x: 40, y: 40 }, 16, 160],
  ['fixed', { x: 40, y: 180 }, 16, 16],
  ['horizontal', { x: 300, y: 40 }, 12, 160],
  ['vertical', { x: 40, y: 397 }, 16, 147],
  ['grid', { x: 336, y: 336 }, 16, 160],
  ['grid', { x: 624, y: 624 }, 16, 16],
] as const)('a message on a %s camera at %o is readable, and the map is untouched afterwards', async (camera, at, x, y) => {
  const nes = await boot(scene(camera, at, 'message_show("Gold: {global.gold}\\nHi there! (~@#)"); global.n += 1;'), 20);
  const before = nes.frame.slice();
  nes.run(2, 'a');
  nes.run(100);
  expect(boxText(nes, x, y)).toEqual(['Gold: -1205', 'Hi there! (~@#)', '']);
  const more = new Set(Array.from({ length: 40 }, () => (nes.run(1), charAt(nes, x + 16 + 23 * 8, y + 48))));
  expect([...more].sort()).toEqual([' ', MORE]);
  expect(nes.peek('g_n')).toBe(0);
  // Nothing outside the box changes, except the hero if it is beside the box.
  const outside = (f: Uint32Array) => f.filter((_, i) => (i >> 8) < y || (i >> 8) >= y + 64 || (i & 255) < x || (i & 255) >= x + 224);
  expect(outside(nes.frame)).toEqual(outside(before));
  nes.run(2, 'a');
  nes.run(20);
  expect(nes.peek('g_n')).toBe(1);
  expect(nes.frame).toEqual(before);
});

test('sprites level with the box are hidden, and the game waits', async () => {
  const p = scene('fixed', { x: 40, y: 40 }, 'message_show("x");');
  p.objects['obj_mover'] = object({ sprite: 'spr_big', events: [{ on: 'create', actions: script('hspeed = 1;') }] });
  p.rooms['room_a']!.instances.push({ object: 'obj_mover', x: 8, y: 180 });
  p.palettes.sprites = [[0x0f, 0x16, 0x30].with(0, 0x2a), ...p.palettes.sprites.slice(1)] as Project['palettes']['sprites'];
  const nes = await boot(p, 20);
  const green = () => nes.frame.filter((c) => ((c >> 8) & 255) > 0xb0 && c >> 16 < 0x80).length;
  expect(green()).toBe(256);
  nes.run(2, 'a');
  nes.run(30);
  const x = nes.peek('i_x_lo', 1);
  expect(green()).toBe(0);
  nes.run(30);
  expect(nes.peek('i_x_lo', 1)).toBe(x);
  nes.run(2, 'a');
  nes.run(30);
  expect(green()).toBe(256);
  expect(nes.peek('i_x_lo', 1)).toBeGreaterThan(x);
});

test('questions, pages, and the press that closes a box', async () => {
  const ask = 'if (message_ask("Page one is this\\none\\nhere\\nOK?") && gold == 0) { global.n = 1; } else { global.n = 2; }';
  const p = scene('fixed', { x: 40, y: 40 }, ask.replace('gold', 'global.gold'));
  p.globals[1]!.initial = 0;
  // Counts presses of A that reach other objects.
  p.objects['obj_other'] = object({ variables: [{ name: 'presses', type: 'byte', initial: 0 }], events: [{ on: 'button_pressed', button: 'a', actions: script('presses += 1;') }] });
  p.rooms['room_a']!.instances.push({ object: 'obj_other', x: 0, y: 0 });
  const nes = await boot(p, 20);
  const press = (b: 'a' | 'b' | 'right' | 'left', wait = 60) => (nes.run(2, b), nes.run(wait));
  for (const [keys, result] of [[['a'], 1], [['b'], 2], [['right', 'a'], 2], [['right', 'left', 'a'], 1]] as const) {
    press('a', 80);
    expect(boxText(nes, 16, 160)).toEqual(['Page one is this', 'one', 'here']);
    press('a');
    expect(boxText(nes, 16, 160)).toEqual(['OK?', '', `${CHOSEN} Yes   No`]);
    for (const key of keys) press(key, 10);
    nes.run(10);
    expect(nes.peek('g_n')).toBe(result);
  }
  expect(nes.peek('i_user', 1)).toBe(0);
});

test('text can show the variables of the instance', async () => {
  const p = scene('fixed', { x: 40, y: 40 }, 'message_show("{price},{x},{big}");');
  p.objects['obj_hero']!.variables = [{ name: 'price', type: 'byte', initial: 250 }, { name: 'big', type: 'int', initial: 10203 }];
  p.rooms['room_a']!.instances.unshift({ object: 'obj_hero', x: 200, y: 20 });
  p.objects['obj_hero']!.events[0]!.actions.unshift(...script('if (x == 200) { instance_destroy(); }'));
  const nes = await boot(p, 20);
  nes.run(2, 'a');
  nes.run(100);
  // The first instance shows its message too, then the second.
  expect(boxText(nes, 16, 160)[0]).toBe('250,200,10203');
  nes.run(2, 'a');
  nes.run(4);
  nes.run(100);
  expect(boxText(nes, 16, 160)[0]).toBe('');
});

test('the status display shows text, numbers and sprites, also during a message', async () => {
  const code = 'draw_text(20, 24, "HP"); draw_number(44, 24, global.gold); draw_number(180, 100, 0); draw_number(100, 100, 32767); draw_sprite(60, 50, spr_big, 0); draw_sprite(250, 50, spr_big, 0); draw_text(300, 0, "no"); draw_sprite(60, 80, spr_big, 1);';
  const p = scene('horizontal', { x: 300, y: 40 }, 'message_show("x");');
  p.objects['obj_status'] = object({ events: [{ on: 'step', actions: script(code) }] });
  p.rooms['room_a']!.instances.push({ object: 'obj_status', x: 0, y: 0 });
  p.rooms['room_a']!.tiles = p.rooms['room_a']!.tiles.map((row) => row.map(() => 0));
  const nes = await boot(p, 20);
  const check = () => {
    expect(line(nes, 20, 24, 2)).toBe('HP');
    expect(line(nes, 44, 24, 5)).toBe('-1205');
    expect(line(nes, 180, 100, 2)).toBe('0');
    expect(line(nes, 100, 100, 5)).toBe('32767');
  };
  check();
  const oam = Array.from({ length: 24 }, (_, i) => nes.peek(0x200, i * 4 + 3));
  // Two letters, eleven digits, then the sprite: four tiles, and two at the right edge.
  expect(oam.slice(13, 19)).toEqual([60, 68, 60, 68, 250, 250]);
  nes.run(2, 'a');
  for (let i = 0; i < 60; i++) {
    nes.run(1);
    check();
  }
});

test('the status display takes nothing away from the rest of the picture', async () => {
  const picture = async (code: string) => {
    const p = scene('fixed', { x: 40, y: 60 }, '');
    p.objects['obj_status'] = object({ events: [{ on: 'step', actions: script(code) }] });
    const others = Array.from({ length: 12 }, (_, i) => ({ object: 'obj_hero', x: 16 + i * 18, y: 80 + i * 10 }));
    p.rooms['room_a']!.instances.push(...others, { object: 'obj_status', x: 0, y: 0 });
    return (await boot(p, 20)).frame.slice(40 * 256);
  };
  const [without, one, full] = await Promise.all([picture(''), picture('draw_number(20, 20, 0);'), picture('draw_text(8, 8, "abcdefgh"); draw_text(8, 24, "abcdefgh"); draw_text(8, 16, "abcdefgh"); draw_text(8, 30, "abcdefghi");')]);
  expect(one).toEqual(without);
  expect(full).toEqual(without);
});

/** A hero that walks and talks, one block to the left of `obj_npc`. */
function village(npc: Parameters<typeof object>[0]): Project {
  const p = scene('grid', { x: 96, y: 96 }, 'interact();');
  const move = (['left', 'right', 'up', 'down'] as const).map((direction) => ({
    on: 'button_held' as const,
    button: direction,
    actions: [{ do: 'grid_move' as const, direction, speed: 4 as const }],
  }));
  p.objects['obj_hero']!.events.push(...move);
  p.objects['obj_hero']!.sprite = 'spr_big';
  p.objects['obj_npc'] = object({ sprite: 'spr_big', ...npc });
  p.rooms['room_a']!.instances.push({ object: 'obj_npc', x: 112, y: 96 }, { object: 'obj_npc', x: 400, y: 400 });
  return p;
}
const position = (nes: HeadlessNes) => [nes.peek16('i_x_lo', 'i_x_hi'), nes.peek16('i_y_lo', 'i_y_hi')];

test('characters block grid steps and answer when faced', async () => {
  const p = village({ blocksSteps: true, events: [{ on: 'interact', actions: script('message_show("Hello"); global.n += 1; instance_destroy();') }] });
  const nes = await boot(p, 20);
  nes.run(2, 'a'); // facing down, at nobody
  nes.run(30);
  expect(nes.peek('g_n')).toBe(0);
  nes.run(12, 'right');
  expect(position(nes)).toEqual([96, 96]);
  nes.run(2, 'a');
  nes.run(60);
  expect(boxText(nes, 16, 160)[0]).toBe('Hello');
  nes.run(2, 'a');
  nes.run(20);
  expect(nes.peek('g_n')).toBe(1);
  nes.run(4, 'right');
  nes.run(8);
  expect(position(nes)).toEqual([112, 96]);
  // From every side, and only by those next to it
  nes.run(12, 'up');
  nes.run(8);
  expect(position(nes)[1]).toBeLessThan(96);
});

test('objects that do not block steps can be walked onto', async () => {
  const nes = await boot(village({}), 20);
  nes.run(3, 'right');
  nes.run(8);
  expect(position(nes)).toEqual([112, 96]);
});

const saver = () => {
  const p = scene('fixed', { x: 40, y: 40 }, 'game_save();');
  p.globals.push({ name: 'found', type: 'byte', initial: 0 });
  p.objects['obj_hero']!.events.push(
    { on: 'button_pressed', button: 'b', actions: script('game_load();') },
    { on: 'button_pressed', button: 'right', actions: script('global.n += 7; global.gold -= 300; room_goto(room_b);') },
    { on: 'step', actions: script('if (save_exists()) { global.found = 1; } else { global.found = 0; }') },
  );
  p.rooms['room_b'] = room([{ object: 'obj_hero', x: 80, y: 80 }]);
  return p;
};
const values = (nes: HeadlessNes) => [nes.peek('g_n'), nes.peek16('g_gold', 'g_gold', 0) & 255, nes.peek('room_now'), nes.peek('g_found')];

test('saves bring back globals and the room, and survive one bad copy', async () => {
  const nes = await boot(saver(), 20);
  expect(nes.hasSaves).toBe(true);
  const press = (n: HeadlessNes, b: 'a' | 'b' | 'right') => (n.run(2, b), n.run(10));
  press(nes, 'b');
  expect([nes.peek('g_n'), nes.peek('room_now'), nes.peek('g_found')]).toEqual([0, 0, 0]);
  press(nes, 'right');
  press(nes, 'a');
  const saved = values(nes);
  expect([saved[0], saved[2], saved[3]]).toEqual([7, 1, 1]);
  const save = nes.readSave();

  const load = async (change: (s: Uint8Array) => void, p = saver()) => {
    const copy = save.slice();
    change(copy);
    const again = await boot(p, 20, { save: copy });
    press(again, 'b');
    return again;
  };
  expect(values(await load(() => {}))).toEqual(saved);
  expect(values(await load((s) => (s[0x100]! ^= 1)))).toEqual(saved); // the globals of the first copy
  expect(values(await load((s) => (s[0x200]! ^= 1)))).toEqual(saved); // the signature of the second
  const lost = await load((s) => ((s[0x100]! ^= 1), (s[0x306]! ^= 4), (s[0x206]! ^= 1)));
  expect([lost.peek('g_n'), lost.peek('g_found')]).toEqual([0, 0]);
  // A save from before a global was added is not loaded.
  const changed = saver();
  changed.globals.push({ name: 'later', type: 'byte', initial: 0 });
  expect((await load(() => {}, changed)).peek('g_n')).toBe(0);
});

test('a full page of globals can be saved, and none at all', async () => {
  const full = saver();
  full.globals.push(...Array.from({ length: 126 }, (_, i) => ({ name: `v${i}`, type: 'int' as const, initial: i * 200 })));
  full.objects['obj_hero']!.events[2]!.actions = script('global.v125 = 1; room_goto(room_b);');
  const nes = await boot(full, 20);
  nes.run(2, 'a');
  nes.run(5);
  nes.run(2, 'right');
  nes.run(5);
  expect(nes.peek16('g_v125', 'g_v125') & 255).toBe(1);
  nes.run(2, 'b');
  nes.run(5);
  expect(nes.peek('g_v125') | (nes.peek('g_v125', 1) << 8)).toBe(25000);
  expect(nes.peek('room_now')).toBe(0);

  const none = scene('fixed', { x: 40, y: 40 }, 'game_save(); game_load();');
  none.globals = [];
  const empty = await boot(none, 20);
  empty.run(2, 'a');
  empty.run(10);
  expect(empty.peek('room_now')).toBe(0);
});

test('games can use any mix of messages, status display and saves', async () => {
  const parts = ['message_show("a");', 'draw_text(20, 20, "a");', 'game_save();'];
  await Promise.all(
    Array.from({ length: 8 }, async (_, mix) => {
      const p = scene('fixed', { x: 40, y: 40 }, `${parts.filter((_, i) => mix & (1 << i)).join(' ')} global.n = 1;`);
      const nes = await boot(p, 20);
      nes.run(2, 'a');
      nes.run(60);
      nes.run(2, 'a');
      nes.run(20);
      expect(nes.peek('g_n'), `mix ${mix}`).toBe(1);
      expect(nes.hasSaves).toBe(mix >= 4);
    }),
  );
});

test('only games that use text pay for it', () => {
  const tiles = (code: string) => {
    const { diagnostics, budgets, features } = checkForNes(scene('fixed', { x: 40, y: 40 }, code));
    expect(diagnostics).toEqual([]);
    return { features, ...Object.fromEntries(budgets.map((b) => [b.id, b.used])) } as Record<string, unknown>;
  };
  const plain = tiles('');
  expect(plain['features']).toEqual([]);
  const text = tiles('message_show("aab");');
  // a, b, the space, the arrow and eight pieces of border; the space is also the inside of the box.
  expect(Number(text['bg-tiles']) - Number(plain['bg-tiles'])).toBe(12);
  expect(Number(text['blocks']) - Number(plain['blocks'])).toBe(9);
  expect(text['sprite-tiles']).toBe(plain['sprite-tiles']);
  expect(Number(tiles('draw_text(0, 0, "a b");')['sprite-tiles']) - Number(plain['sprite-tiles'])).toBe(2);
});

test('mistakes in text are explained', () => {
  const codes = (code: string, on: 'create' | 'step' = 'step') => {
    const p = project({
      globals: [{ name: 'speed', type: 'fixed', initial: 0 }],
      objects: { obj_a: object({ events: [{ on, actions: script(code) }] }) },
    });
    return compile(p).diagnostics.map((d) => d.code);
  };
  expect(codes('message_show("caf\u00e9");')).toEqual(['text-character']);
  expect(codes('message_show("{global.gone}");')).toEqual(['unknown-variable']);
  expect(codes('message_show("{global.speed}");')).toEqual(['text-variable']);
  expect(codes('message_show("{");')).toEqual(['text-variable']);
  expect(codes('message_show("open);')).toEqual(['script-syntax']);
  expect(codes('message_show(3);')).toEqual(['script-argument']);
  expect(codes('draw_text(0, 0, "{x}");')).toEqual(['script-argument']);
  expect(codes('x = "a";')).toEqual(['type-mismatch']);
  expect(codes('message_show("Hi");', 'create')).toEqual(['message-in-create']);
  expect(codes('if (message_ask("Hi")) { }', 'create')).toEqual(['message-in-create']);
  expect(codes('message_show("say \\"hi\\" \\\\ // not a comment");')).toEqual([]);
});
