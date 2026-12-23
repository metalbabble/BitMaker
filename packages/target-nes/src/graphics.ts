import type { Palettes, Project, Sprite } from '@bitmaker/format';
import { NES } from './limits.ts';

/** Encodes the 8x8 tile at (tx, ty), in tiles, as 16 bytes of 2-bitplane NES data. */
export function encodeTile(rows: readonly string[], tx: number, ty: number): Uint8Array {
  const out = new Uint8Array(16);
  for (let y = 0; y < 8; y++) {
    const row = rows[ty * 8 + y] ?? '';
    for (let x = 0; x < 8; x++) {
      const color = Number(row[tx * 8 + x] ?? 0);
      out[y]! |= (color & 1) << (7 - x);
      out[y + 8]! |= (color >> 1) << (7 - x);
    }
  }
  return out;
}

/** A 256-tile pattern table. Keeps counting past the end so budgets can report the overflow. */
class PatternTable {
  readonly tiles: Uint8Array[] = [];
  private readonly known = new Map<string, number>();

  add(tile: Uint8Array): number {
    return this.tiles.push(tile) - 1;
  }

  addUnique(tile: Uint8Array): number {
    const key = tile.join();
    let index = this.known.get(key);
    if (index === undefined) {
      index = this.add(tile);
      this.known.set(key, index);
    }
    return index;
  }

  bytes(): Uint8Array {
    const out = new Uint8Array(NES.tilesPerTable * 16);
    this.tiles.slice(0, NES.tilesPerTable).forEach((tile, i) => out.set(tile, i * 16));
    return out;
  }
}

export interface PackedSprite {
  name: string;
  sprite: Sprite;
  baseTile: number;
  cols: number;
  rows: number;
}

export interface PackedBlock {
  /** Top left, top right, bottom left, bottom right. */
  tiles: [number, number, number, number];
  palette: number;
  solid: boolean;
}

export interface Graphics {
  chr: Uint8Array;
  sprites: PackedSprite[];
  /** Every tileset's blocks in one list. */
  blocks: PackedBlock[];
  /** Index in `blocks` of each tileset's first block. */
  tilesetStart: Record<string, number>;
  backgroundTiles: number;
  spriteTiles: number;
}

export function packGraphics(project: Project): Graphics {
  const background = new PatternTable();
  const foreground = new PatternTable();

  const blocks: PackedBlock[] = [];
  const tilesetStart: Record<string, number> = {};
  for (const [name, tileset] of Object.entries(project.tilesets)) {
    tilesetStart[name] = blocks.length;
    for (const block of tileset.blocks) {
      const tile = (x: number, y: number) => background.addUnique(encodeTile(block.pixels, x, y));
      blocks.push({
        tiles: [tile(0, 0), tile(1, 0), tile(0, 1), tile(1, 1)],
        palette: block.palette,
        solid: block.solid,
      });
    }
  }

  // The drawing code steps through consecutive tiles, so sprite tiles are not shared yet.
  const sprites = Object.entries(project.sprites).map(([name, sprite]): PackedSprite => {
    const cols = sprite.width / 8;
    const rows = sprite.height / 8;
    const baseTile = foreground.tiles.length;
    for (const frame of sprite.frames) {
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) foreground.add(encodeTile(frame, x, y));
    }
    return { name, sprite, baseTile, cols, rows };
  });

  const chr = new Uint8Array(NES.tilesPerTable * 16 * 2);
  chr.set(background.bytes(), 0);
  chr.set(foreground.bytes(), NES.tilesPerTable * 16);
  return {
    chr,
    sprites,
    blocks,
    tilesetStart,
    backgroundTiles: background.tiles.length,
    spriteTiles: foreground.tiles.length,
  };
}

/** The 32 bytes written to PPU palette memory. */
export function encodePalettes(p: Palettes): number[] {
  return [...p.background, ...p.sprites].flatMap((colors) => [p.backdrop, ...colors]);
}

/** Packs block palettes (one screen, row by row) into the 64-byte attribute table. */
export function encodeAttributes(palettes: readonly number[]): number[] {
  const at = (x: number, y: number) => palettes[y * NES.screenBlocks.width + x] ?? 0;
  const out: number[] = [];
  for (let y = 0; y < 16; y += 2) {
    for (let x = 0; x < 16; x += 2) {
      out.push(at(x, y) | (at(x + 1, y) << 2) | (at(x, y + 1) << 4) | (at(x + 1, y + 1) << 6));
    }
  }
  return out;
}
