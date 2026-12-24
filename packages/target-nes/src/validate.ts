/** Hardware rules. The editor runs these as the user works, so keep them fast and pure. */
import type { Diagnostic, Project, Room, Sprite } from '@bitmaker/format';
import type { Graphics } from './graphics.ts';
import { NES, ROOM_SIZES } from './limits.ts';

export interface CrowdedLine {
  y: number;
  /** The stretch of the line that holds too many sprites for one screen. */
  from: number;
  to: number;
  /** Most hardware sprites on one screen's width of this line. */
  count: number;
}

/** How many of the 8x8 pieces in each row of a sprite's first frame have something in them. */
function drawnPerRow(sprite: Sprite): number[] {
  const frame = sprite.frames[0] ?? [];
  return Array.from({ length: Math.ceil(sprite.height / 8) }, (_, row) => {
    const lines = frame.slice(row * 8, row * 8 + 8);
    return Array.from({ length: Math.ceil(sprite.width / 8) }, (_, col) => lines.some((l) => /[1-3]/.test(l.slice(col * 8, col * 8 + 8)))).filter(Boolean).length;
  });
}

/** Room lines where the starting layout can show more sprites than the console draws on a line. */
export function crowdedLines(project: Project, room: Room): CrowdedLine[] {
  const lines = new Map<number, { x: number; end: number; tiles: number }[]>();
  for (const { object, x, y } of room.instances) {
    const name = project.objects[object]?.sprite;
    const sprite = name ? project.sprites[name] : undefined;
    if (!sprite) continue;
    const drawn = drawnPerRow(sprite);
    for (let line = y; line < Math.min(y + sprite.height, room.height * NES.blockSize); line++) {
      const part = { x, end: x + sprite.width, tiles: drawn[(line - y) >> 3] ?? 0 };
      const parts = lines.get(line);
      if (parts) parts.push(part);
      else lines.set(line, [part]);
    }
  }
  const out: CrowdedLine[] = [];
  for (const [y, parts] of [...lines].sort(([a], [b]) => a - b)) {
    if (parts.reduce((sum, p) => sum + p.tiles, 0) <= NES.spritesPerScanline) continue;
    parts.sort((a, b) => a.x - b.x);
    let found: CrowdedLine | null = null;
    for (const first of parts) {
      const seen = parts.filter((p) => p.x >= first.x && p.x < first.x + NES.screen.width);
      const count = seen.reduce((sum, p) => sum + p.tiles, 0);
      if (count <= NES.spritesPerScanline) continue;
      const to = Math.max(...seen.map((p) => p.end));
      found = found
        ? { y, from: found.from, to: Math.max(found.to, to), count: Math.max(found.count, count) }
        : { y, from: first.x, to, count };
    }
    if (found) out.push(found);
  }
  return out;
}

/** The most placed instances the runtime could try to load at once; see LOAD_ in runtime/room.s. */
export function mostLoaded(project: Project, room: Room): number {
  if (room.camera === 'fixed') return room.instances.length;
  const [cols, rows] = [5 + 19 + 1, 5 + 18 + 1];
  const { width, height } = room;
  // After the second loop, counts[y][x] is the number of instances above and to the left, so any rectangle takes four lookups.
  const counts = Array.from({ length: height + 1 }, () => new Uint16Array(width + 1));
  let always = 0;
  for (const i of room.instances) {
    if (project.objects[i.object]?.sprite == null) always++;
    else {
      const row = counts[Math.min(height - 1, i.y >> 4) + 1]!;
      row[Math.min(width - 1, i.x >> 4) + 1]!++;
    }
  }
  for (let y = 1; y <= height; y++) {
    for (let x = 1; x <= width; x++) counts[y]![x]! += counts[y - 1]![x]! + counts[y]![x - 1]! - counts[y - 1]![x - 1]!;
  }
  let most = 0;
  for (let y = 0; y === 0 || y + rows <= height; y++) {
    const [top, bottom] = [counts[y]!, counts[Math.min(height, y + rows)]!];
    for (let x = 0; x === 0 || x + cols <= width; x++) {
      const right = Math.min(width, x + cols);
      most = Math.max(most, bottom[right]! - bottom[x]! - top[right]! + top[x]!);
    }
  }
  return most + always;
}

export function validateForNes(project: Project, graphics: Graphics): Diagnostic[] {
  const out: Diagnostic[] = [];
  const report = (severity: Diagnostic['severity'], code: string, where: string, message: string) =>
    out.push({ severity, code, where, message });
  const checkPixels = (rows: string[], width: number, height: number, where: string) => {
    if (rows.length !== height || rows.some((r) => r.length !== width)) {
      report('error', 'pixel-size', where, `expected ${height} rows of ${width} pixels`);
    }
  };

  const { palettes } = project;
  for (const color of [palettes.backdrop, ...palettes.background.flat(), ...palettes.sprites.flat()]) {
    if (color === 0x0d) {
      report('warning', 'unsafe-color', 'project.json#palettes', 'colour $0D can upset some TVs; use $0F for black');
      break;
    }
  }

  for (const [name, sprite] of Object.entries(project.sprites)) {
    const where = `sprites/${name}.json`;
    if (sprite.width % 8 || sprite.height % 8 || sprite.width > 64 || sprite.height > 64) {
      report('error', 'sprite-size', where, 'sprite sizes must be multiples of 8, up to 64x64');
    }
    if (sprite.frames.length > NES.framesPerSprite) {
      report('error', 'too-many-frames', where, `a sprite can have ${NES.framesPerSprite} frames, not ${sprite.frames.length}`);
    }
    sprite.frames.forEach((f, i) => checkPixels(f, sprite.width, sprite.height, `${where}#frames[${i}]`));
  }
  for (const [name, tileset] of Object.entries(project.tilesets)) {
    tileset.blocks.forEach((b, i) => checkPixels(b.pixels, 16, 16, `tilesets/${name}.json#blocks[${i}]`));
  }

  for (const [name, object] of Object.entries(project.objects)) {
    const sprite = object.sprite === null ? undefined : project.sprites[object.sprite];
    const where = `objects/${name}.json#tileCollision`;
    if (!object.tileCollision) continue;
    if (!sprite) report('error', 'tile-collision-size', where, 'an object needs a sprite to collide with tiles');
    else if (Math.max(sprite.width, sprite.height) > NES.maxTileCollisionSize) {
      report('error', 'tile-collision-size', where, 'objects that collide with tiles can be at most 16x16 pixels');
    }
  }

  for (const [name, room] of Object.entries(project.rooms)) {
    const where = `rooms/${name}.json`;
    const sizes = ROOM_SIZES[room.camera];
    const range = ([min, max]: [number, number]) => (min === max ? `${min}` : `${min} to ${max}`);
    const fits = (n: number, [min, max]: [number, number]) => n >= min && n <= max;
    if (!fits(room.width, sizes.width) || !fits(room.height, sizes.height)) {
      const message = `rooms with a ${room.camera} camera must be ${range(sizes.width)} blocks wide and ${range(sizes.height)} high`;
      report('error', 'room-size', where, message);
      continue;
    }
    const scrolls = room.camera !== 'fixed';
    const most = mostLoaded(project, room);
    if (scrolls && room.instances.length > NES.maxPlacedInstances) {
      const message = `a scrolling room can hold ${NES.maxPlacedInstances} instances`;
      report('error', 'too-many-instances', `${where}#instances`, message);
    } else if (most > NES.maxInstances) {
      const message = scrolls
        ? `up to ${most} instances are near the screen at once; only ${NES.maxInstances} can be active, so some will appear late`
        : `a room can hold ${NES.maxInstances} instances at once`;
      report(scrolls ? 'warning' : 'error', 'too-many-instances', `${where}#instances`, message);
    }
    if (scrolls && room.follow === null) {
      report('warning', 'no-follow', `${where}#follow`, 'choose an object for the camera to follow, or it will not move');
    }
    const followed = room.instances.findIndex((i) => i.object === room.follow);
    if (scrolls && room.follow !== null && followed < 0) {
      report('warning', 'no-follow', `${where}#instances`, `the camera follows '${room.follow}', which is not in this room`);
    }
    if (room.camera === 'grid' && followed >= 0) {
      const { x, y } = room.instances[followed]!;
      if (x % NES.blockSize || y % NES.blockSize) {
        const message = 'place this instance on a whole block, because the camera moves in whole blocks';
        report('warning', 'off-grid', `${where}#instances[${followed}]`, message);
      }
    }
    room.instances.forEach((instance, i) => {
      if (instance.x >= room.width * NES.blockSize || instance.y >= room.height * NES.blockSize) {
        const message = scrolls ? 'this instance starts outside the room' : 'this instance starts off screen';
        report('warning', 'off-screen', `${where}#instances[${i}]`, message);
      }
    });
    const crowded = crowdedLines(project, room)[0];
    if (crowded) {
      const message = `line ${crowded.y} starts with ${crowded.count} hardware sprites on one screen; more than 8 will flicker`;
      report('warning', 'scanline-limit', where, message);
    }
  }

  const limit = (used: number, max: number, code: string, what: string) => {
    if (used > max) report('error', code, 'project.json', `${what}: ${used} used, ${max} available`);
  };
  limit(graphics.backgroundTiles, NES.tilesPerTable, 'too-many-tiles', 'background tiles');
  limit(graphics.spriteTiles, NES.tilesPerTable, 'too-many-tiles', 'sprite tiles');
  limit(graphics.blocks.length, 256, 'too-many-blocks', 'blocks in all tilesets');
  limit(Object.keys(project.objects).length, 255, 'too-many-objects', 'objects');
  limit(Object.keys(project.rooms).length, 254, 'too-many-rooms', 'rooms');
  return out;
}
