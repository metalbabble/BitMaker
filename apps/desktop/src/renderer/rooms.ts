/** Pure edits to rooms. */
import type { Camera, Project, Room } from '@bitmaker/format';
import { ROOM_SIZES } from '@bitmaker/target-nes';

export function setTiles(tiles: number[][], cells: readonly (readonly [number, number])[], block: number): number[][] {
  const next = [...tiles];
  const copied = new Set<number>();
  for (const [x, y] of cells) {
    if (next[y]?.[x] === undefined) continue;
    if (!copied.has(y)) next[y] = [...next[y]];
    copied.add(y);
    next[y]![x] = block;
  }
  return next;
}

/** Adds the first block on the right and bottom, or cuts there along with any instances. */
export function resizeRoom(room: Room, width: number, height: number): Room {
  return {
    ...room,
    width,
    height,
    tiles: Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => room.tiles[y]?.[x] ?? 0)),
    instances: room.instances.filter((i) => i.x < width * 16 && i.y < height * 16),
  };
}

/** Switches camera, giving the room a size that camera allows and something to follow. */
export function setCamera(project: Project, room: Room, camera: Camera): Room {
  const size = (now: number, [min, max]: [number, number]) => {
    const fitted = Math.min(max, Math.max(min, now));
    return fitted === min && max > min ? min * 2 : fitted; // room to scroll
  };
  const { width, height } = ROOM_SIZES[camera];
  const next = resizeRoom(room, size(room.width, width), size(room.height, height));
  if (camera === 'fixed') return { ...next, camera, follow: null };
  // The player's object is most likely the one that reacts to buttons.
  const guess = next.instances.find((i) => project.objects[i.object]?.events.some((e) => e.on.startsWith('button_')));
  return { ...next, camera, follow: room.follow ?? guess?.object ?? next.instances[0]?.object ?? null };
}
