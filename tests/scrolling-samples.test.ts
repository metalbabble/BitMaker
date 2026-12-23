/** Plays the scrolling samples from start to finish. */
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import type { HeadlessNes, PadButton } from '@bitmaker/emulator';
import type { Project, Room } from '@bitmaker/format';
import { loadProject } from '@bitmaker/format/node';
import { checkForNes } from '@bitmaker/target-nes';
import { boot, slotsOf } from './helpers.ts';

async function start(sample: string) {
  const { project, diagnostics } = await loadProject(fileURLToPath(new URL(`../samples/${sample}`, import.meta.url)));
  expect(diagnostics).toEqual([]);
  expect(checkForNes(project!).diagnostics).toEqual([]);
  return { project: project!, nes: await boot(project!) };
}
const typeOf = (p: Project, name: string) => Object.keys(p.objects).indexOf(name) + 1;
const find = (nes: HeadlessNes, type: number) => {
  const [slot] = slotsOf(nes, type);
  return slot === undefined ? null : { x: nes.peek16('i_x_lo', 'i_x_hi', slot), y: nes.peek16('i_y_lo', 'i_y_hi', slot) };
};
const solidIn = (p: Project, room: Room) => (x: number, y: number) =>
  p.tilesets[room.tileset]!.blocks[room.tiles[y >> 4]?.[x >> 4] ?? 0]!.solid;

test.concurrent('Sky Hop: the hills lead to the tower, and the tower to the flag', async () => {
  const { project, nes } = await start('sky-hop');
  const [hero, climber, slime] = ['obj_hero', 'obj_climber', 'obj_slime'].map((n) => typeOf(project, n)) as [number, number, number];
  const hills = solidIn(project, project.rooms['room_hills']!);

  // Run right, jumping over walls, pits and slimes, but back away while there is nowhere to land.
  let jump = 0;
  let furthest = 0;
  for (let i = 0; i < 4000 && find(nes, hero); i++) {
    const { x, y } = find(nes, hero)!;
    furthest = Math.max(furthest, x);
    const slimeAhead = slotsOf(nes, slime).some((s) => {
      const gap = nes.peek16('i_x_lo', 'i_x_hi', s) - x;
      return gap > 0 && gap < 40;
    });
    const standing = hills(x + 1, y + 16) || hills(x + 14, y + 16);
    const canLand = [60, 72, 84].every((ahead) => hills(x + ahead, 13 * 16));
    const wait = jump === 0 && slimeAhead && !canLand;
    if (jump === 0 && standing && !wait && (slimeAhead || hills(x + 26, y + 8) || !hills(x + 18, 13 * 16))) jump = 40;
    nes.run(1, wait ? 'left' : 'right', ...(jump > 4 ? (['a'] as PadButton[]) : []));
    if (jump > 0) jump--;
  }
  expect(find(nes, hero), `reached ${furthest}`).toBeNull();
  expect(find(nes, climber)).not.toBeNull();

  // Climb: platforms are three rows apart, on alternate sides.
  const flag = project.rooms['room_tower']!.instances.find((i) => i.object === 'obj_flag')!;
  let highest = 960;
  for (let i = 0; i < 60 && find(nes, climber); i++) {
    const { x, y } = find(nes, climber)!;
    highest = Math.min(highest, y);
    if (y <= flag.y) {
      nes.run(60, x < flag.x ? 'right' : 'left');
      break;
    }
    const side: PadButton = x < 112 ? 'right' : 'left';
    const edge = side === 'right' ? 98 : 142;
    for (let n = 0; n < 60 && Math.abs((find(nes, climber)?.x ?? edge) - edge) > 1; n++) {
      nes.run(1, find(nes, climber)!.x < edge ? 'right' : 'left');
    }
    nes.run(45, side, 'a');
    nes.run(10);
  }
  expect(highest).toBeLessThan(200);
  expect(find(nes, hero), 'the flag leads back to the hills').not.toBeNull();
});

test.concurrent('Lantern Isle: hear of the lantern, fetch it from the cave, save, and continue another day', async () => {
  const { project, nes } = await start('lantern-isle');
  const [traveller, explorer] = [typeOf(project, 'obj_traveller'), typeOf(project, 'obj_explorer')];
  const island = project.rooms['room_island']!;
  const ground = solidIn(project, island);
  const blocking = island.instances.filter((i) => project.objects[i.object]!.blocksSteps);
  const solid = (x: number, y: number) => ground(x, y) || blocking.some((i) => i.x === x && i.y === y);
  const at = (name: string) => island.instances.find((i) => i.object === name)!;
  const [from, to] = [at('obj_traveller'), at('obj_cave')];

  // Shortest path over open ground.
  const ways: [PadButton, number, number][] = [['left', -16, 0], ['right', 16, 0], ['up', 0, -16], ['down', 0, 16]];
  const paths = new Map<string, PadButton[]>([[`${from.x},${from.y}`, []]]);
  const queue = [{ x: from.x, y: from.y }];
  for (const p of queue) {
    for (const [button, dx, dy] of ways) {
      const next = { x: p.x + dx, y: p.y + dy };
      if (paths.has(`${next.x},${next.y}`) || solid(next.x, next.y)) continue;
      paths.set(`${next.x},${next.y}`, [...paths.get(`${p.x},${p.y}`)!, button]);
      queue.push(next);
    }
  }
  const path = paths.get(`${to.x},${to.y}`)!;
  expect(path.length).toBeGreaterThan(20);
  /** Reads a message to its end and closes it. */
  const next = (game = nes) => {
    game.run(170);
    expect(game.peek('box_open')).toBe(1);
    game.run(2, 'a');
    game.run(12);
  };
  const face = (button: PadButton) => (nes.run(3, button), nes.run(5), nes.run(2, 'a'));
  next();
  face('left');
  next(); // the keeper has lost his lantern
  next(); // yes, we will look for it
  next();
  expect(nes.peek('box_open')).toBe(0);
  for (const button of path) {
    nes.run(3, button);
    nes.run(16);
  }
  nes.run(15);
  expect(find(nes, explorer)).toEqual({ x: 112, y: 192 });
  nes.run(9 * 16 + 4, 'up');
  expect(nes.peek('g_lantern')).toBe(1);
  next();
  const cave = nes.peek('room_now');
  for (let i = 0; i < 240 && nes.peek('room_now') === cave; i++) nes.run(1, 'down');
  nes.run(15);
  expect(find(nes, traveller)).toEqual({ x: to.x, y: to.y + 16 });

  // Back to the keeper. The first step of the way there led into the cave from below or beside it.
  const opposite = { left: 'right', right: 'left', up: 'down', down: 'up' } as Record<PadButton, PadButton>;
  expect(path.at(-1)).toBe('up');
  for (const button of path.slice(0, -1).reverse()) {
    nes.run(3, opposite[button]);
    nes.run(16);
  }
  expect(find(nes, traveller)).toEqual({ x: from.x, y: from.y });
  face('left');
  next();
  expect(nes.peek('g_lantern')).toBe(2);

  // The stone is two blocks to the right of where we started.
  nes.run(3, 'right');
  nes.run(16);
  face('right');
  next();
  next();
  const again = await boot(project, 20, { save: nes.readSave() });
  next(again); // continue
  again.run(40);
  expect(again.peek('g_lantern')).toBe(2);
  const stone = at('obj_stone');
  expect(find(again, traveller)).toEqual({ x: stone.x, y: stone.y + 16 });
  expect(again.peek('box_open')).toBe(0);
});
