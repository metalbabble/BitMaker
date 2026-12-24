import { describe, expect, test } from 'vitest';
import type { GameObject } from '@bitmaker/format';
import { checkForNes } from '@bitmaker/target-nes';
import { boot, object, project, room, script, slotsOf } from './helpers.ts';

const counter = { name: 'n', type: 'byte' as const, initial: 0 };
const world = (objects: Record<string, GameObject>, instances: Parameters<typeof room>[0]) =>
  project({ globals: [counter], objects, rooms: { room_a: room(instances) } });

describe.concurrent('events', () => {
  test('button events follow held, pressed and released', async () => {
    const count = (name: string) => script(`global.${name} += 1;`);
    const nes = await boot(
      project({
        globals: ['held', 'pressed', 'released'].map((name) => ({ name, type: 'byte', initial: 0 })),
        objects: {
          obj_a: object({
            events: [
              { on: 'button_held', button: 'a', actions: count('held') },
              { on: 'button_pressed', button: 'a', actions: count('pressed') },
              { on: 'button_released', button: 'a', actions: count('released') },
            ],
          }),
        },
        rooms: { room_a: room([{ object: 'obj_a', x: 0, y: 0 }]) },
      }),
    );
    nes.run(10, 'a');
    nes.run(5);
    nes.run(10, 'b');
    nes.run(5);
    expect([nes.peek('g_held'), nes.peek('g_pressed'), nes.peek('g_released')]).toEqual([10, 1, 1]);
  });

  test('an alarm fires once, after its delay', async () => {
    const nes = await boot(
      world(
        {
          obj_a: object({
            events: [
              { on: 'create', actions: [{ do: 'set_alarm', alarm: 1, frames: '30' }] },
              { on: 'alarm', alarm: 1, actions: script('global.n += 1;') },
            ],
          }),
        },
        [{ object: 'obj_a', x: 0, y: 0 }],
      ),
      25,
    );
    expect(nes.peek('g_n')).toBe(0);
    nes.run(60);
    expect(nes.peek('g_n')).toBe(1);
  });

  test('collision events see other, and can destroy it', async () => {
    const nes = await boot(
      world(
        {
          obj_a: object({
            sprite: 'spr_big',
            events: [{ on: 'collision', with: 'obj_b', actions: script('global.n += other.value; instance_destroy(other);') }],
          }),
          obj_b: object({ sprite: 'spr_small', variables: [{ name: 'value', type: 'byte', initial: 5 }] }),
        },
        [
          { object: 'obj_a', x: 100, y: 100 },
          { object: 'obj_b', x: 115, y: 115 }, // overlaps by one pixel
          { object: 'obj_b', x: 93, y: 93 }, // overlaps by one pixel on the other side
          { object: 'obj_b', x: 116, y: 100 }, // touching, not overlapping
          { object: 'obj_b', x: 100, y: 92 }, // touching, not overlapping
        ],
      ),
    );
    expect(nes.peek('g_n')).toBe(10);
    expect(slotsOf(nes, 2)).toHaveLength(2);
  });

  test('nested creation keeps self, and stops when slots run out', async () => {
    const nes = await boot(
      world(
        {
          obj_a: object({
            events: [{ on: 'create', actions: script('instance_create(x + 8, y, obj_b); x = x + 1;') }],
          }),
          obj_b: object({ events: [{ on: 'step', actions: script('instance_create(x, y, obj_b);') }] }),
        },
        [{ object: 'obj_a', x: 40, y: 50 }],
      ),
      30,
    );
    expect(nes.peek('i_x_lo', slotsOf(nes, 1)[0])).toBe(41);
    expect(nes.peek('i_x_lo', slotsOf(nes, 2)[0])).toBe(48);
    expect(slotsOf(nes, 2)).toHaveLength(23);
  });

  test('changing room replaces every instance', async () => {
    const p = world(
      {
        obj_a: object({ events: [{ on: 'button_pressed', button: 'start', actions: [{ do: 'goto_room', room: 'room_b' }] }] }),
        obj_b: object({ sprite: 'spr_big' }),
      },
      [{ object: 'obj_a', x: 0, y: 0 }],
    );
    p.rooms['room_b'] = room([{ object: 'obj_b', x: 80, y: 80 }]);
    const nes = await boot(p);
    nes.run(10, 'start');
    expect(slotsOf(nes, 1)).toHaveLength(0);
    expect(slotsOf(nes, 2)).toHaveLength(1);
  });
});

test.concurrent('a collision event that makes and destroys instances still meets every other one', async () => {
  const nes = await boot(
    world(
      {
        obj_a: object({
          sprite: 'spr_big',
          events: [{ on: 'collision', with: 'obj_b', actions: script('global.n += 1; instance_destroy(other); if (global.n == 1) { instance_create(100, 100, obj_b); }') }],
        }),
        obj_b: object({ sprite: 'spr_small' }),
      },
      [{ object: 'obj_b', x: 100, y: 100 }, { object: 'obj_a', x: 100, y: 100 }, { object: 'obj_b', x: 104, y: 100 }, { object: 'obj_b', x: 104, y: 104 }],
    ),
  );
  expect(nes.peek('g_n')).toBe(4);
  expect(slotsOf(nes, 2)).toHaveLength(0);
});

describe.concurrent('motion', () => {
  const mover = (code: string, tileCollision = false) =>
    object({ sprite: 'spr_big', tileCollision, events: [{ on: 'create', actions: script(code) }] });

  test('keeps sub-pixel position in both directions', async () => {
    const at = { object: 'obj_a', x: 100, y: 100 };
    const nes = await boot(world({ obj_a: mover('hspeed = 0.25; vspeed = -0.75;') }, [at]), 20);
    const position = () => [nes.peek('i_x_lo'), nes.peek('i_y_lo')] as const;
    const [x, y] = position();
    nes.run(40);
    expect(position()).toEqual([x + 10, y - 30]);
  });

  test('x += keeps the fraction', async () => {
    const o = object({ events: [{ on: 'step', actions: script('x += 0.5; y -= 0.5;') }] });
    const nes = await boot(world({ obj_a: o }, [{ object: 'obj_a', x: 100, y: 100 }]), 20);
    const x = nes.peek('i_x_lo');
    const y = nes.peek('i_y_lo');
    nes.run(40);
    expect([nes.peek('i_x_lo'), nes.peek('i_y_lo')]).toEqual([x + 20, y - 20]);
  });

  test.for([
    ['hspeed = 1;', 'i_x_lo', 224],
    ['hspeed = -1;', 'i_x_lo', 16],
    ['vspeed = 1;', 'i_y_lo', 208],
    ['vspeed = -1;', 'i_y_lo', 16],
  ] as const)('stops flush against a wall: %s', async ([code, axis, expected], { expect }) => {
    const nes = await boot(world({ obj_a: mover(code, true) }, [{ object: 'obj_a', x: 100, y: 100 }]), 200);
    expect(nes.peek(axis)).toBe(expected);
    expect(nes.peek('i_hspeed_hi') | nes.peek('i_vspeed_hi')).toBe(0);
  });
});

describe.concurrent('drawing', () => {
  test('draws blocks and sprites where the room puts them', async () => {
    const nes = await boot(world({ obj_a: object({ sprite: 'spr_big' }) }, [{ object: 'obj_a', x: 100, y: 100 }]));
    const wall = nes.pixel(128, 12);
    const floor = nes.pixel(80, 80);
    expect(wall).not.toBe(floor);
    expect(nes.pixel(128, 226)).toBe(wall);
    // Sprite colour 1 is $0F (black) like the backdrop, so check hardware sprites instead.
    const oam = Array.from({ length: 64 }, (_, i) => [0, 1, 2, 3].map((b) => nes.peek('oam', i * 4 + b)));
    const visible = oam.filter(([y]) => y !== 0xff).map(([y, , , x]) => [x, y]);
    expect(visible.sort()).toEqual([[100, 107], [100, 99], [108, 107], [108, 99]].sort());
  });

  /** What the sprites on screen look like: position, pixels and attributes of each, whatever its tile number. */
  const drawn = (nes: Awaited<ReturnType<typeof boot>>) =>
    Array.from({ length: 64 }, (_, i) => [0, 1, 2, 3].map((b) => nes.peek('oam', i * 4 + b))).filter(([y]) => y! < 0xef);

  test('repeated tiles are stored once, and blank ones are neither drawn nor counted', async () => {
    const [ink, none] = ['1'.repeat(8), '0'.repeat(8)];
    // 24x24: a ring of the same tile round a blank middle, then the same with a blank top row
    const row = (tiles: string) => Array.from({ length: 8 }, () => [...tiles].map((t) => (t === '#' ? ink : none)).join(''));
    const spr_ring = { width: 24, height: 24, palette: 0, frameDuration: 0, frames: [['###', '#.#', '###'], ['...', '#.#', '###']].map((f) => f.flatMap(row)) };
    const p = world({ obj_a: object({ sprite: 'spr_ring', events: [{ on: 'button_pressed', button: 'a', actions: script('image_index = 1;') }] }) }, [{ object: 'obj_a', x: 100, y: 100 }]);
    p.sprites = { spr_ring };
    expect(checkForNes(p).budgets.find((b) => b.id === 'sprite-tiles')!.used).toBe(2);
    const nes = await boot(p);
    const ring = drawn(nes);
    expect(ring).toHaveLength(8);
    expect(ring.some(([y, , , x]) => y === 107 && x === 108)).toBe(false);
    nes.run(3, 'a');
    expect(drawn(nes)).toHaveLength(5);
  });

  test('images far into a long animation find their tiles', async () => {
    // 40 frames of 16x32 are 320 pieces, more than one byte can count, but only 41 different tiles
    const tile = (n: number) => Array.from({ length: 8 }, (_, y) => (y === 0 ? '3'.repeat(8) : [...(n + 1).toString(2).padStart(8, '0')].join('')));
    const frames = Array.from({ length: 40 }, (_, n) => [...tile(n).map((r) => r + r), ...Array.from({ length: 24 }, () => '2'.repeat(16))]);
    const p = world({ obj_a: object({ sprite: 'spr_long', events: [{ on: 'step', actions: script('image_index = 39; draw_sprite(200, 100, spr_long, 39);') }] }) }, [{ object: 'obj_a', x: 100, y: 100 }]);
    p.sprites = { spr_long: { width: 16, height: 32, palette: 0, frameDuration: 0, frames } };
    p.palettes.sprites = [[0x16, 0x2a, 0x30], ...p.palettes.sprites.slice(1)] as typeof p.palettes.sprites;
    expect(checkForNes(p).budgets.find((b) => b.id === 'sprite-tiles')!.used).toBe(41);
    const nes = await boot(p);
    const seen = (x: number) => Array.from({ length: 32 }, (_, y) => Array.from({ length: 16 }, (_, dx) => nes.pixel(x + dx, 100 + y)));
    // Colour 0 is the backdrop, so compare shapes: where frame 39 has something, and which colour.
    const colours = [nes.pixel(80, 80), 0, 0, 0];
    frames[39]!.forEach((r, y) => [...r].forEach((c, x) => (colours[Number(c)] ||= seen(100)[y]![x]!)));
    const expected = frames[39]!.map((r) => [...r].map((c) => colours[Number(c)]));
    expect(new Set(colours).size).toBe(4);
    expect(seen(100)).toEqual(expected);
    expect(seen(200)).toEqual(expected);
  });

  test.each([
    ['nothing else', ''],
    ['the status display', 'draw_sprite(16, 16, spr_hole, 0);'],
    ['messages', 'if (button_pressed(btn_start)) { message_show("Hi"); }'],
    ['both', 'draw_sprite(16, 16, spr_hole, 0); if (button_pressed(btn_start)) { message_show("Hi"); }'],
  ])('blank tiles work in a game with %s', async (_, code) => {
    const half = Array.from({ length: 8 }, () => '0'.repeat(8) + '1'.repeat(8));
    const p = world({ obj_a: object({ sprite: 'spr_hole', events: [{ on: 'step', actions: script(code) }] }) }, [{ object: 'obj_a', x: 100, y: 100 }]);
    p.sprites = { spr_hole: { width: 16, height: 8, palette: 0, frameDuration: 0, frames: [half] } };
    const nes = await boot(p);
    const expected = code.includes('draw_sprite') ? [[24, 15], [108, 99]] : [[108, 99]];
    expect(drawn(nes).map(([y, , , x]) => [x, y])).toEqual(expected);
  });

  test('crowded scanlines rotate instead of hiding the same sprites', async () => {
    const instances = Array.from({ length: 10 }, (_, i) => ({ object: 'obj_a', x: 24 + i * 16, y: 100 }));
    const nes = await boot(world({ obj_a: object({ sprite: 'spr_small' }) }, instances));
    const seen = new Set<number>();
    const backdrop = nes.pixel(80, 80);
    for (let f = 0; f < 32; f++) {
      nes.run(1);
      for (const { x } of instances) if (nes.pixel(x + 4, 104) !== backdrop) seen.add(x);
    }
    expect(seen.size).toBe(10);
  });
});

test.concurrent('fast objects stop flush against walls on every side', async () => {
  const at = async (code: string) => {
    const hero = object({ sprite: 'spr_big', tileCollision: true, events: [{ on: 'create', actions: script(code) }] });
    const nes = await boot(world({ obj_a: hero }, [{ object: 'obj_a', x: 101, y: 90 }]), 100);
    return [nes.peek('i_x_lo'), nes.peek('i_y_lo')];
  };
  // The wall is one block thick all round a 256x240 room.
  expect(await at('hspeed = 7;')).toEqual([224, 90]);
  expect(await at('hspeed = -7;')).toEqual([16, 90]);
  expect(await at('vspeed = 2.75;')).toEqual([101, 208]);
  expect(await at('vspeed = -2.75;')).toEqual([101, 16]);
});

describe.concurrent('instance_count', () => {
  const byte = (name: string) => ({ name, type: 'byte' as const, initial: 0 });

  test('follows creation and destruction at once, even when an event destroys twice', async () => {
    const code = `
      global.before = instance_count(obj_b);
      instance_create(100, 100, obj_b);
      instance_create(150, 100, obj_b);
      global.created = instance_count(obj_b);
      instance_destroy();
      instance_destroy();
      global.rest = instance_count(obj_a);
    `;
    const nes = await boot(
      project({
        globals: ['before', 'created', 'rest', 'after', 'own'].map(byte),
        objects: {
          obj_a: object({ events: [{ on: 'alarm', alarm: 0, actions: script(code) }, { on: 'create', actions: script('alarm_set(0, 5);') }] }),
          obj_b: object({ sprite: 'spr_small', events: [{ on: 'create', actions: script('global.own = instance_count(obj_b);') }] }),
          obj_watch: object({ events: [{ on: 'step', actions: script('global.after = instance_count(obj_a) * 10 + instance_count(obj_b);') }] }),
        },
        rooms: { room_a: room([{ object: 'obj_a', x: 0, y: 0 }, { object: 'obj_a', x: 0, y: 0 }, { object: 'obj_b', x: 50, y: 50 }, { object: 'obj_watch', x: 0, y: 0 }]) },
      }),
      30,
      { junk: 1 },
    );
    // The second obj_a ran last: 3 were there, and it made 2 more.
    expect(['before', 'created', 'rest', 'after', 'own'].map((n) => nes.peek(`g_${n}`))).toEqual([3, 5, 0, 5, 5]);
    expect(slotsOf(nes, 2)).toHaveLength(5);
  });

  test('a limit such as three shots at once holds, and creating in a full room does not count', async () => {
    const nes = await boot(
      project({
        globals: [byte('shots'), byte('stars')],
        objects: {
          obj_hero: object({
            events: [{ on: 'step', actions: script('if (instance_count(obj_shot) < 3) { instance_create(8, 8, obj_shot); } instance_create(9, 9, obj_star); global.shots = instance_count(obj_shot); global.stars = instance_count(obj_star);') }],
          }),
          obj_shot: object({}),
          obj_star: object({}),
        },
        rooms: { room_a: room([{ object: 'obj_hero', x: 0, y: 0 }]) },
      }),
      60,
    );
    expect([nes.peek('g_shots'), nes.peek('g_stars')]).toEqual([3, 20]);
  });

  test('starts again in each room, and leaves out instances far from the screen', async () => {
    const far = Array.from({ length: 6 }, (_, i) => ({ object: 'obj_b', x: 100 + i * 160, y: 100 }));
    const wide = room([]);
    const p = project({
      globals: [byte('seen')],
      objects: {
        obj_hero: object({
          sprite: 'spr_small',
          events: [
            { on: 'step', actions: script('global.seen = instance_count(obj_b);') },
            { on: 'button_held', button: 'right', actions: script('x += 4;') },
            { on: 'button_pressed', button: 'start', actions: script('room_goto(room_b);') },
          ],
        }),
        obj_b: object({ sprite: 'spr_small' }),
      },
    });
    p.rooms['room_a'] = {
      ...wide,
      camera: 'horizontal',
      follow: 'obj_hero',
      width: 64,
      tiles: wide.tiles.map(() => Array.from({ length: 64 }, () => 0)),
      instances: [{ object: 'obj_hero', x: 20, y: 50 }, ...far],
    };
    p.rooms['room_b'] = room([{ object: 'obj_hero', x: 20, y: 50 }, { object: 'obj_b', x: 50, y: 50 }]);
    const nes = await boot(p);
    const active = () => slotsOf(nes, 2).length;
    const seen = new Set<number>();
    for (let i = 0; i < 24; i++) {
      nes.run(10, 'right');
      nes.run(8); // time for the far ones to go
      expect(nes.peek('g_seen')).toBe(active());
      seen.add(active());
    }
    expect(seen.size).toBeGreaterThan(1);
    nes.run(10, 'start');
    expect(nes.peek('g_seen')).toBe(1);
  });
});
