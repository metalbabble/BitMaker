import { expect, test } from 'vitest';
import { boot, object, project, room, script } from './helpers.ts';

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
