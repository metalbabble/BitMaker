import { expect, test } from 'vitest';
import { compose } from './compose.ts';
import { boot, cyclesOf, object, project, room, script } from './helpers.ts';

/** Frames of game logic completed in 100 video frames. */
async function speed(count: number, tileCollision: boolean): Promise<number> {
  const mover = object({
    sprite: 'spr_big',
    tileCollision,
    events: [
      { on: 'create', actions: script('hspeed = 0.5; vspeed = 0.25;') },
      { on: 'step', actions: script('if (hspeed == 0) { hspeed = -0.5; } if (vspeed == 0) { vspeed = -0.25; }') },
    ],
  });
  const target = object({
    sprite: 'spr_big',
    events: [{ on: 'collision', with: 'obj_mover', actions: script('image_index = 0;') }],
  });
  const instances = Array.from({ length: count }, (_, i) => ({
    object: i === 0 ? 'obj_target' : 'obj_mover',
    x: 24 + (i % 6) * 32,
    y: 24 + Math.floor(i / 6) * 40,
  }));
  const nes = await boot(
    project({ objects: { obj_mover: mover, obj_target: target }, rooms: { room_a: room(instances) } }),
  );
  const before = nes.peek('frame_count');
  nes.run(100);
  return (nes.peek('frame_count') - before) & 0xff;
}

test.concurrent('12 moving, wall-checking 16x16 objects run at full speed', async () => {
  expect(await speed(12, true)).toBe(100);
});

/** Every channel starts a note every few frames, which is busier than most music. */
const song_busy = compose({
  title: 'Busy',
  instruments: [{ volume: [15, 12, 9, 6], arpeggio: [0, 4, 7] }],
  parts: [['C4:4 E4:4', 0], ['G4:3 A4:3', 0], ['C3:5 G3:5', 0], ['4:2 9:2', 0]],
});

test.concurrent.each([
  [8, false],
  [7, true],
])('%i moving, wall-checking objects run at full speed while the room scrolls (music: %s)', async (count, music) => {
  const p = project({
    objects: {
      obj_hero: object({ sprite: 'spr_big', tileCollision: true, events: [{ on: 'create', actions: script(`hspeed = 3; ${music ? 'music_play(song_busy);' : ''}`) }] }),
      obj_mover: object({
        sprite: 'spr_big',
        tileCollision: true,
        events: [
          { on: 'create', actions: script('hspeed = 3; vspeed = 1;') },
          { on: 'step', actions: script('if (vspeed == 0) { vspeed = -1; }') },
          { on: 'collision', with: 'obj_hero', actions: script('image_index = 0;') },
        ],
      }),
    },
  });
  if (music) p.songs = { song_busy };
  const base = room([]);
  p.rooms['room_a'] = {
    ...{ ...base, camera: 'horizontal', follow: 'obj_hero', width: 60 },
    tiles: base.tiles.map((_, y) => Array.from({ length: 60 }, () => (y === 0 || y === 14 ? 1 : 0))),
    instances: [
      { object: 'obj_hero', x: 32, y: 100 },
      ...Array.from({ length: count - 1 }, (_, i) => ({ object: 'obj_mover', x: 20 + i * 24, y: 30 + i * 20 })),
      // Far instances that must be checked every frame.
      ...Array.from({ length: 60 }, () => ({ object: 'obj_mover', x: 900, y: 100 })),
    ],
  };
  const nes = await boot(p);
  const before = nes.peek('frame_count');
  nes.run(100);
  expect(nes.peek('cam_x') | (nes.peek('cam_x', 1) << 8)).toBeGreaterThan(150);
  expect((nes.peek('frame_count') - before) & 0xff).toBe(100);
});

test.concurrent('collision events cost next to nothing while either object is absent', async () => {
  const events = 40;
  const names = Array.from({ length: events }, (_, i) => `obj_x${i}`);
  const cost = async (hero: boolean) => {
    const obj_hero = object({ sprite: 'spr_big', events: names.map((name) => ({ on: 'collision', with: name, actions: script('image_index = 0;') })) });
    const others = Object.fromEntries(names.map((name) => [name, object({ sprite: 'spr_small' })]));
    const instances = hero ? [{ object: 'obj_hero', x: 100, y: 100 }] : names.slice(0, 20).map((name) => ({ object: name, x: 100, y: 100 }));
    const nes = await boot(project({ objects: { obj_hero, ...others }, rooms: { room_a: room(instances) } }));
    return cyclesOf(nes, 'run_collisions') / events;
  };
  expect(await cost(true)).toBeLessThan(60);
  expect(await cost(false)).toBeLessThan(60);
});
