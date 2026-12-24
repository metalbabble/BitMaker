import type { Palettes, Project, Sprite } from '@bitmaker/format';
import { glyphRows, GLYPHS } from './font.ts';
import { NES } from './limits.ts';
import { NOTHING_USED, type Usage } from './text.ts';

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

const isBlank = (tile: Uint8Array) => tile.every((byte) => byte === 0);

/** The 8x8 pieces of one frame, row by row. */
function encodeFrame(sprite: Sprite, frame: readonly string[]): Uint8Array[] {
  const [cols, rows] = [sprite.width / 8, sprite.height / 8];
  const out: Uint8Array[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out.push(encodeTile(frame, x, y));
  return out;
}

/** A 256-tile pattern table. Keeps counting past the end so budgets can report the overflow. */
class PatternTable {
  readonly tiles: Uint8Array[] = [];
  private readonly known = new Map<string, number>();

  addUnique(tile: Uint8Array): number {
    const key = tile.join();
    let index = this.known.get(key);
    if (index === undefined) {
      index = this.tiles.push(tile) - 1;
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
  /** Tile of each 8x8 piece: frame by frame, row by row. */
  tiles: number[];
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
  /** Index in `blocks` of the nine blocks that draw the message box. */
  boxStart: number;
  /** Tile of each character in the font's order, or 0 when the game does not use it. */
  messageGlyphs: number[];
  statusGlyphs: number[];
  backgroundTiles: number;
  spriteTiles: number;
  /** Some sprite has empty pieces. They are all tile 0, which is not drawn. */
  blanks: boolean;
}

/** Tiles of the box's border, clockwise from the top left. A thin line with cut corners. */
function borderTiles(ink: number, paper: number) {
  const draw = (at: (x: number, y: number) => boolean) => {
    const rows = Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => (at(x, y) ? ink : paper)).join(''));
    return encodeTile(rows, 0, 0);
  };
  const corner = (right: boolean, bottom: boolean) =>
    draw((x, y) => {
      const [a, b] = [right ? 7 - x : x, bottom ? 7 - y : y];
      return (a >= 4 && b === 3) || (a === 3 && b >= 4);
    });
  return {
    tl: corner(false, false),
    tr: corner(true, false),
    bl: corner(false, true),
    br: corner(true, true),
    top: draw((_, y) => y === 3),
    bottom: draw((_, y) => y === 4),
    left: draw((x) => x === 3),
    right: draw((x) => x === 4),
    blank: draw(() => false),
  };
}

export function packGraphics(project: Project, used: Usage = NOTHING_USED): Graphics {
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

  const { palette, paper, ink } = project.text;
  const boxStart = blocks.length;
  if (used.features.has('MESSAGES')) {
    const t = borderTiles(ink, paper);
    for (const tiles of [
      [t.tl, t.top, t.left, t.blank],
      [t.top, t.top, t.blank, t.blank],
      [t.top, t.tr, t.blank, t.right],
      [t.left, t.blank, t.left, t.blank],
      [t.blank, t.blank, t.blank, t.blank],
      [t.blank, t.right, t.blank, t.right],
      [t.left, t.blank, t.bl, t.bottom],
      [t.blank, t.blank, t.bottom, t.bottom],
      [t.blank, t.right, t.bottom, t.br],
    ]) {
      blocks.push({ tiles: tiles.map((tile) => background.addUnique(tile)) as PackedBlock['tiles'], palette, solid: false });
    }
  }
  const glyphs = (chars: Set<string>, colour: number, table: PatternTable) =>
    [...GLYPHS].map((c) => (chars.has(c) ? table.addUnique(encodeTile(glyphRows(c, ink, colour), 0, 0)) : 0));
  const messageGlyphs = glyphs(used.message, paper, background);

  const pieces = Object.values(project.sprites).flatMap((s) => s.frames.flatMap((f) => encodeFrame(s, f)));
  const blanks = pieces.some(isBlank);
  if (blanks) foreground.addUnique(new Uint8Array(16));
  const sprites = Object.entries(project.sprites).map(([name, sprite]): PackedSprite => {
    const cols = sprite.width / 8;
    const rows = sprite.height / 8;
    const tiles = sprite.frames.flatMap((frame) => encodeFrame(sprite, frame).map((tile) => foreground.addUnique(tile)));
    return { name, sprite, tiles, cols, rows };
  });

  const statusGlyphs = glyphs(used.status, 0, foreground);

  const chr = new Uint8Array(NES.tilesPerTable * 16 * 2);
  chr.set(background.bytes(), 0);
  chr.set(foreground.bytes(), NES.tilesPerTable * 16);
  return {
    chr,
    sprites,
    blocks,
    tilesetStart,
    boxStart,
    messageGlyphs,
    statusGlyphs,
    backgroundTiles: background.tiles.length,
    spriteTiles: foreground.tiles.length,
    blanks,
  };
}

/** The 32 bytes written to PPU palette memory. */
export function encodePalettes(p: Palettes): number[] {
  return [...p.background, ...p.sprites].flatMap((colors) => [p.backdrop, ...colors]);
}
