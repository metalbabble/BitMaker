/** Checks the picture against the room map while the camera moves. See docs/specs/scrolling.md. */
import { describe, expect, test } from 'vitest';
import type { HeadlessNes, PadButton } from '@bitmaker/emulator';
import type { Block, Camera, Project, Room } from '@bitmaker/format';
import { NES_COLORS } from '@bitmaker/target-nes';
import { boot, object, project, script, slotsOf } from './helpers.ts';

/** Blocks that differ in every quarter and palette, so any misplaced tile or colour shows. */
const blocks: Block[] = Array.from({ length: 16 }, (_, n) => ({
  name: `b${n}`,
  palette: n % 4,
  solid: false,
  pixels: Array.from({ length: 16 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => ((x >> 2) * (n + 1) + (y >> 1) * (n + 3) + (x < 8 ? 1 : 0)) % 4).join(''),
  ),
}));

const PALETTES: Project['palettes'] = {
  backdrop: 0x0f,
  background: [
    [0x01, 0x11, 0x21],
    [0x06, 0x16, 0x26],
    [0x09, 0x19, 0x29],
    [0x04, 0x14, 0x24],
  ],
  sprites: [
    [0x30, 0x30, 0x30],
    [0x30, 0x30, 0x30],
    [0x30, 0x30, 0x30],
    [0x30, 0x30, 0x30],
  ],
};

/** Moves at 3 pixels per frame in the way the arrows point. */
const flier = object({
  events: [
    {
      on: 'step',
      actions: script(`
        hspeed = 0; vspeed = 0;
        if (button_held(btn_left)) { hspeed = -3; } if (button_held(btn_right)) { hspeed = 3; }
        if (button_held(btn_up)) { vspeed = -3; } if (button_held(btn_down)) { vspeed = 3; }`),
    },
  ],
});
const walker = (speed: 1 | 2 | 4) =>
  object({
    events: (['left', 'right', 'up', 'down'] as const).map((direction) => ({
      on: 'button_held' as const,
      button: direction,
      actions: [{ do: 'grid_move' as const, direction, speed }],
    })),
  });

function mapRoom(camera: Camera, width: number, height: number, x: number, y: number): Room {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16;
  return {
    ...{ tileset: 'ts_a', camera, follow: 'obj_hero', width, height },
    tiles: Array.from({ length: height }, () => Array.from({ length: width }, () => random() % blocks.length)),
    instances: [{ object: 'obj_hero', x, y }],
  };
}

const world = (room: Room, hero = flier) =>
  project({ palettes: PALETTES, tilesets: { ts_a: { blocks } }, objects: { obj_hero: structuredClone(hero) }, rooms: { room_a: room } });

const word = (nes: HeadlessNes, name: string) => nes.peek(name) | (nes.peek(name, 1) << 8);
const camera = (nes: HeadlessNes) => ({ x: word(nes, 'cam_x'), y: word(nes, 'cam_y') });

/** The whole room as 0xRRGGBB pixels, made once per room. */
const drawnRooms = new WeakMap<Room, Uint32Array>();
function drawRoom(room: Room): Uint32Array {
  const width = room.width * 16;
  const out = new Uint32Array(width * room.height * 16);
  const colors = blocks.map((b) => [PALETTES.backdrop, ...PALETTES.background[b.palette]!].map((c) => NES_COLORS[c]!));
  room.tiles.forEach((row, ty) =>
    row.forEach((t, tx) =>
      blocks[t]!.pixels.forEach((line, y) => {
        const start = (ty * 16 + y) * width + tx * 16;
        for (let x = 0; x < 16; x++) out[start + x] = colors[t]![Number(line[x])]!;
      }),
    ),
  );
  return out;
}

/** The first pixel in rows `top` to `bottom` that differs from the room map, or null. */
function wrongPixel(nes: HeadlessNes, room: Room, at: { x: number; y: number }, top = 0, bottom = 240): string | null {
  let map = drawnRooms.get(room);
  if (!map) drawnRooms.set(room, (map = drawRoom(room)));
  for (let y = top; y < bottom; y++) {
    const start = (y + at.y) * room.width * 16 + at.x;
    for (let x = 0; x < 256; x++) {
      if (nes.frame[y * 256 + x] !== map[start + x]) return `screen (${x}, ${y}), camera (${at.x}, ${at.y})`;
    }
  }
  return null;
}

/** Holds buttons for a number of frames, checking every picture. */
function travel(nes: HeadlessNes, room: Room, frames: number, held: PadButton[], margin = 0): void {
  for (let i = 0; i < frames; i++) {
    // The game works one frame ahead of the picture.
    const shown = camera(nes);
    nes.run(1, ...held);
    const resting = shown.y % 16 === 0;
    const wrong = resting ? wrongPixel(nes, room, shown) : wrongPixel(nes, room, shown, margin, 240 - margin);
    if (wrong) throw new Error(`frame ${i} holding ${held.join(' ')}: ${wrong}`);
  }
}

describe.concurrent('the background matches the map on every frame', () => {
  test('horizontal, end to end and back at 3 pixels per frame', async () => {
    const room = mapRoom('horizontal', 67, 15, 0, 100);
    const nes = await boot(world(room));
    travel(nes, room, 5, []);
    travel(nes, room, 345, ['right']);
    expect(camera(nes).x).toBe(67 * 16 - 256);
    travel(nes, room, 100, ['left']);
    travel(nes, room, 40, ['right']);
    travel(nes, room, 290, ['left']);
    expect(camera(nes).x).toBe(0);
  });

  test('vertical, bottom to top and back', async () => {
    const room = mapRoom('vertical', 16, 64, 100, 1000);
    const nes = await boot(world(room));
    expect(camera(nes).y).toBe(64 * 16 - 240);
    travel(nes, room, 330, ['up']);
    expect(camera(nes).y).toBe(0);
    travel(nes, room, 100, ['down']);
    travel(nes, room, 30, ['up']);
    travel(nes, room, 270, ['down']);
    expect(camera(nes).y).toBe(64 * 16 - 240);
  });

  test.each([1, 2, 4] as const)('grid, walking a loop at speed %i', async (speed) => {
    const room = mapRoom('grid', 47, 41, 16 * 9, 16 * 8);
    const nes = await boot(world(room, walker(speed)));
    const start = camera(nes);
    const step = 16 / speed;
    const loop: [PadButton, number][] = [['right', 21], ['down', 19], ['left', 3], ['up', 2], ['left', 18], ['down', 1], ['up', 18]];
    // Errors in the 8 pixels TVs hide are expected during a vertical step, never at rest.
    for (const [button, blocks] of loop) travel(nes, room, blocks * step, [button], 8);
    travel(nes, room, 20, [], 8);
    expect(camera(nes)).toEqual(start);
  });

  test('grid, following an object that moves freely in both directions', async () => {
    const room = mapRoom('grid', 40, 40, 160, 160);
    const nes = await boot(world(room));
    travel(nes, room, 60, ['right', 'down'], 8);
    travel(nes, room, 50, ['left', 'down'], 8);
    travel(nes, room, 60, ['up'], 8);
    travel(nes, room, 60, [], 8);
  });

  test('the largest rooms, seen from their far corners', async () => {
    for (const [kind, w, h] of [['horizontal', 256, 15], ['vertical', 16, 240], ['grid', 128, 120]] as const) {
      const room = mapRoom(kind, w, h, w * 16 - 16, h * 16 - 16);
      const nes = await boot(world(room), 20);
      travel(nes, room, 3, []);
      expect(camera(nes), kind).toEqual({ x: w * 16 - 256, y: h * 16 - 240 });
    }
  });
});

/** A horizontal room with a hero on the left and other objects along the way. */
function corridor(others: Room['instances'], objects: Project['objects'], width = 80): Project {
  const room = mapRoom('horizontal', width, 15, 32, 100);
  const p = world({ ...room, instances: [...others, ...room.instances] });
  // obj_a and obj_b come before obj_hero, so their types are 1 and up.
  return { ...p, globals: [{ name: 'n', type: 'byte', initial: 0 }], objects: { ...objects, ...p.objects } };
}

describe.concurrent('placed instances', () => {
  const thing = object({ sprite: 'spr_big', events: [{ on: 'create', actions: script('global.n += 1;') }] });

  test('load near the screen, unload far away, and come back in their place', async () => {
    const nes = await boot(corridor([{ object: 'obj_a', x: 640, y: 50 }], { obj_a: thing }));
    expect(slotsOf(nes, 1)).toHaveLength(0);
    nes.run(145, 'right');
    const [slot] = slotsOf(nes, 1);
    expect(nes.peek16('i_x_lo', 'i_x_hi', slot)).toBe(640);
    nes.run(230, 'right');
    expect(slotsOf(nes, 1)).toHaveLength(0);
    nes.run(230, 'left');
    expect(slotsOf(nes, 1)).toHaveLength(1);
    expect(nes.peek('g_n')).toBe(2);
  });

  test('do not come back once destroyed, until the room is loaded again', async () => {
    const fleeting = object({
      sprite: 'spr_big',
      events: [
        { on: 'create', actions: script('global.n += 1; alarm_set(0, 5);') },
        { on: 'alarm', alarm: 0, actions: script('instance_destroy();') },
      ],
    });
    const p = corridor([{ object: 'obj_a', x: 640, y: 50 }], { obj_a: fleeting });
    p.objects['obj_hero']!.events.push({ on: 'button_pressed', button: 'a', actions: script('room_goto(room_a);') });
    const nes = await boot(p);
    nes.run(360, 'right');
    nes.run(230, 'left');
    expect(nes.peek('g_n')).toBe(1);
    nes.run(2, 'a');
    nes.run(145, 'right');
    expect(nes.peek('g_n')).toBe(2);
  });

  test('that wander off do not reappear while their starting place is in view', async () => {
    const runner = object({ sprite: 'spr_big', events: [{ on: 'create', actions: script('global.n += 1; hspeed = 8;') }] });
    const nes = await boot(corridor([{ object: 'obj_a', x: 100, y: 50 }], { obj_a: runner }));
    nes.run(120);
    expect(slotsOf(nes, 1)).toHaveLength(0);
    expect(nes.peek('g_n')).toBe(1);
  });

  test('without a sprite are always active', async () => {
    const keeper = object({ events: [{ on: 'step', actions: script('global.n = 7;') }] });
    const nes = await boot(corridor([{ object: 'obj_a', x: 1200, y: 0 }], { obj_a: keeper }));
    expect(nes.peek('g_n')).toBe(7);
    nes.run(100, 'right');
    expect(slotsOf(nes, 1)).toHaveLength(1);
  });

  test('200 of them take turns in 24 slots', async () => {
    const many = Array.from({ length: 199 }, (_, i) => ({ object: 'obj_a', x: 60 + i * 20, y: 20 + (i % 5) * 30 }));
    const nes = await boot(corridor(many, { obj_a: thing }, 256));
    const seen = new Set<number>();
    for (let i = 0; i < 130; i++) {
      nes.run(10, 'right');
      const left = camera(nes).x;
      const xs = slotsOf(nes, 1).map((s) => nes.peek16('i_x_lo', 'i_x_hi', s));
      xs.forEach((x) => seen.add(x));
      const visible = many.filter((m) => m.x > left && m.x < left + 240).map((m) => m.x);
      expect(xs, `camera ${left}`).toEqual(expect.arrayContaining(visible));
    }
    expect(seen.size).toBe(199);
  });
});

describe.concurrent('moving in a scrolling room', () => {
  test('grid steps cover whole blocks and stop at walls', async () => {
    const room = mapRoom('grid', 40, 40, 160, 160);
    const p = world(room, { ...walker(1), sprite: 'spr_big', tileCollision: true });
    p.tilesets['ts_a'] = { blocks: blocks.map((b, i) => ({ ...b, solid: i === 15 })) };
    room.tiles = room.tiles.map((r, y) => r.map((_, x) => (y === 10 && x === 13 ? 15 : 0)));
    p.rooms['room_a'] = room;
    const nes = await boot(p);
    const at = () => [nes.peek16('i_x_lo', 'i_x_hi'), nes.peek16('i_y_lo', 'i_y_hi')];
    nes.run(3, 'right');
    expect(at()[0]).toBeGreaterThan(160);
    nes.run(20);
    expect(at()).toEqual([176, 160]); // A tap still finishes the block
    nes.run(80, 'right');
    expect(at()).toEqual([192, 160]);
    nes.run(16, 'down');
    nes.run(20);
    expect(at()).toEqual([192, 176]);
  });

  test('walls work beyond the first screen, and scripts can read the camera', async () => {
    const p = corridor([], {}, 60);
    p.tilesets['ts_a'] = { blocks: blocks.map((b, i) => ({ ...b, solid: i === 15 })) };
    const room = p.rooms['room_a']!;
    room.tiles = room.tiles.map((r) => r.map((_, x) => (x === 50 ? 15 : 0)));
    const hero = p.objects['obj_hero']!;
    hero.sprite = 'spr_big';
    hero.tileCollision = true;
    hero.events.push({ on: 'button_held', button: 'a', actions: script('if (camera_x == 664) { global.n = 1; }') });
    const nes = await boot(p);
    nes.run(300, 'right', 'a');
    expect(nes.peek16('i_x_lo', 'i_x_hi')).toBe(50 * 16 - 16);
    expect(camera(nes).x).toBe(50 * 16 - 16 - 120);
    expect(nes.peek('g_n')).toBe(1);
  });

  test('rooms with different cameras and sizes link to each other', async () => {
    const rooms: Record<string, Room> = {
      room_a: mapRoom('horizontal', 200, 15, 1600, 100),
      room_b: mapRoom('vertical', 16, 240, 100, 1600),
      room_c: mapRoom('grid', 100, 100, 800, 800),
      room_d: { ...mapRoom('fixed', 16, 15, 100, 100), follow: null },
    };
    const p = world(rooms['room_a']!);
    p.rooms = rooms;
    p.globals = [{ name: 'n', type: 'byte', initial: 0 }];
    p.objects['obj_hero']!.events.push({
      on: 'button_pressed',
      button: 'a',
      actions: script(`
        global.n += 1;
        if (global.n == 4) { global.n = 0; room_goto(room_a); }
        if (global.n == 1) { room_goto(room_b); }
        if (global.n == 2) { room_goto(room_c); }
        if (global.n == 3) { room_goto(room_d); }`),
    });
    const nes = await boot(p);
    for (const name of ['room_a', 'room_b', 'room_c', 'room_d', 'room_a']) {
      travel(nes, rooms[name]!, 3, []);
      nes.run(1, 'a');
      nes.run(15);
    }
  });
});
