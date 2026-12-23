import { describe, expect, test } from 'vitest';
import type { GameObject } from '@bitmaker/format';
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
