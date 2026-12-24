/** Draws resources/icon.png: a B of red blocks on graph paper, with a pointer placing one of the last, coin-coloured bits. */
import { writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';

const SIZE = 1024;
// The shape Apple uses: an 824-pixel rounded square in the middle.
const [EDGE, CORNER] = [100, 185];
const CELL = 88;
// # is a block, o is one still to be placed
const LETTER = ['####o.', '##..#o', '##..#o', '#####.', '##..##', '##..##', '#####.'];
const [LEFT, TOP] = [191, 204];
const HELD = { x: 670, y: 252, size: 114, shadow: 16 };
const POINTER = { x: 725, y: 321, pixel: 15 };
const ARROW = [
  '#...........',
  '##..........',
  '#W#.........',
  '#WW#........',
  '#WWW#.......',
  '#WWWW#......',
  '#WWWWW#.....',
  '#WWWWWW#....',
  '#WWWWWWW#...',
  '#WWWWWWWW#..',
  '#WWWWW#####.',
  '#WW#WW#.....',
  '#W#.#WW#....',
  '##..#WW#....',
  '#....#WW#...',
  '.....#WW#...',
  '......##....',
];

type Color = [number, number, number];
const mix = (a: Color, b: Color, t: number): Color => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Color;

/** A block with a lit top-left edge and a dark bottom-right one, on an 8x8 grid. */
function block(x: number, y: number, size: number, [light, main, dark]: [Color, Color, Color]): Color {
  const [px, py] = [Math.floor((x * 8) / size), Math.floor((y * 8) / size)];
  if (px === 7 || py === 7) return dark;
  return px === 0 || py === 0 ? light : main;
}

const RED: [Color, Color, Color] = [[255, 122, 110], [196, 32, 42], [112, 10, 24]];
const COIN: [Color, Color, Color] = [[255, 244, 190], [250, 188, 44], [172, 100, 12]];
const PAPER: [Color, Color] = [[255, 253, 246], [241, 230, 210]];
const SHADOW: Color = [90, 26, 16];
const OUTLINE: Color = [42, 5, 9];

/** The paper with its grid, and the letter on it. */
function pageAt(x: number, y: number): Color {
  const [cx, cy] = [Math.floor((x - LEFT) / CELL), Math.floor((y - TOP) / CELL)];
  const [inX, inY] = [x - LEFT - cx * CELL, y - TOP - cy * CELL];
  const cell = LETTER[cy]?.[cx];
  if (cell === '#') return block(inX, inY, CELL, RED);
  const paper = mix(...PAPER, (y - EDGE) / (SIZE - 2 * EDGE));
  const inset = Math.min(inX, inY, CELL - inX, CELL - inY);
  if (cell === 'o' && inset >= 3.5) return inset < 12.5 ? RED[1] : mix(paper, RED[1], 0.12);
  return inset < 2 ? mix(paper, RED[1], 0.24) : paper;
}

function colorAt(x: number, y: number): Color | null {
  const inner = SIZE - EDGE - CORNER;
  const dx = Math.max(EDGE + CORNER - x, x - inner, 0);
  const dy = Math.max(EDGE + CORNER - y, y - inner, 0);
  // A slightly squarer corner than a circle, like the system's own icons
  if (x < EDGE || y < EDGE || x >= SIZE - EDGE || y >= SIZE - EDGE || dx ** 2.4 + dy ** 2.4 > CORNER ** 2.4) return null;
  const arrow = ARROW[Math.floor((y - POINTER.y) / POINTER.pixel)]?.[Math.floor((x - POINTER.x) / POINTER.pixel)];
  if (arrow === '#') return OUTLINE;
  if (arrow === 'W') return [255, 255, 255];
  const [hx, hy] = [x - HELD.x, y - HELD.y];
  const inHeld = (px: number, py: number) => px >= 0 && py >= 0 && px < HELD.size && py < HELD.size;
  if (inHeld(hx, hy)) return block(hx, hy, HELD.size, COIN);
  const page = pageAt(x, y);
  return inHeld(hx - HELD.shadow, hy - HELD.shadow) ? mix(page, SHADOW, 0.4) : page;
}

const SAMPLES = [1 / 6, 1 / 2, 5 / 6];
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0, at = 0; y < SIZE; y++) {
  raw[at++] = 0;
  for (let x = 0; x < SIZE; x++) {
    const hits = SAMPLES.flatMap((sy) => SAMPLES.flatMap((sx) => [colorAt(x + sx, y + sy)])).filter((c) => c !== null);
    for (let i = 0; i < 3; i++) raw[at++] = hits.length ? Math.round(hits.reduce((sum, c) => sum + c[i]!, 0) / hits.length) : 0;
    raw[at++] = Math.round((hits.length / 9) * 255);
  }
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const ends = Buffer.alloc(8);
  ends.writeUInt32BE(data.length, 0);
  ends.writeUInt32BE(crc32(body), 4);
  return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
}
const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header.set([8, 6, 0, 0, 0], 8);
const png = [Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))];
await writeFile(new URL('../resources/icon.png', import.meta.url), Buffer.concat(png));
