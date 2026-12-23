/** Hardware rules. The editor will run these as the user works, so keep them fast and pure. */
import type { Diagnostic, Project, Room } from '@bitmaker/format';
import type { Graphics } from './graphics.ts';
import { NES } from './limits.ts';

/** How many hardware sprites a room's starting layout puts on each screen line. */
export function spritesPerLine(project: Project, room: Room): number[] {
  const lines = new Array<number>(NES.screen.height).fill(0);
  for (const instance of room.instances) {
    const name = project.objects[instance.object]?.sprite;
    const sprite = name ? project.sprites[name] : undefined;
    if (!sprite) continue;
    const end = Math.min(instance.y + sprite.height, lines.length);
    for (let y = instance.y; y < end; y++) lines[y]! += sprite.width / 8;
  }
  return lines;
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
    if (room.camera !== 'fixed') {
      report('error', 'not-implemented', `${where}#camera`, `the '${room.camera}' camera is planned but not built yet`);
      continue;
    }
    if (room.width !== NES.screenBlocks.width || room.height !== NES.screenBlocks.height) {
      report('error', 'room-size', where, 'rooms with a fixed camera must be 16x15 blocks');
    }
    if (room.instances.length > NES.maxInstances) {
      report('error', 'too-many-instances', `${where}#instances`, `a room can hold ${NES.maxInstances} instances at once`);
    }
    room.instances.forEach((instance, i) => {
      if (instance.x >= NES.screen.width || instance.y >= NES.screen.height) {
        report('warning', 'off-screen', `${where}#instances[${i}]`, 'this instance starts off screen');
      }
    });
    const perLine = spritesPerLine(project, room);
    const line = perLine.findIndex((n) => n > NES.spritesPerScanline);
    if (line >= 0) {
      report('warning', 'scanline-limit', where, `line ${line} starts with ${perLine[line]} hardware sprites; more than 8 will flicker`);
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
