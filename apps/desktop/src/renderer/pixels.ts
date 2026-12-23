/** Pure operations on pixel rows ("0"-"3" per pixel). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectBetween(ax: number, ay: number, bx: number, by: number): Rect {
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx) + 1, h: Math.abs(ay - by) + 1 };
}

export function setPixels(rows: readonly string[], points: readonly (readonly [number, number])[], color: number): string[] {
  const grid = rows.map((r) => [...r]);
  for (const [x, y] of points) if (grid[y]?.[x] !== undefined) grid[y]![x] = String(color);
  return grid.map((r) => r.join(''));
}

/** Every pixel on a line, so fast strokes have no gaps. */
export function line(ax: number, ay: number, bx: number, by: number): [number, number][] {
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
  return Array.from({ length: steps + 1 }, (_, i) => [
    Math.round(ax + ((bx - ax) * i) / steps),
    Math.round(ay + ((by - ay) * i) / steps),
  ]);
}

/** Cells connected to (x, y) that hold the same value. Works on pixels and on room blocks. */
export function floodArea(at: (x: number, y: number) => unknown, w: number, h: number, x: number, y: number): [number, number][] {
  const value = at(x, y);
  const seen = new Set<number>([y * w + x]);
  const queue: [number, number][] = [[x, y]];
  for (let i = 0; i < queue.length; i++) {
    const [cx, cy] = queue[i]!;
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as const) {
      const key = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen.has(key) || at(nx, ny) !== value) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return queue;
}

export const copyRect = (rows: readonly string[], r: Rect): string[] =>
  rows.slice(r.y, r.y + r.h).map((row) => row.slice(r.x, r.x + r.w));

export function clearRect(rows: readonly string[], r: Rect): string[] {
  return rows.map((row, y) =>
    y >= r.y && y < r.y + r.h ? row.slice(0, r.x) + '0'.repeat(r.w) + row.slice(r.x + r.w) : row,
  );
}

/** Colour 0 in the pasted piece leaves what is underneath. */
export function paste(rows: readonly string[], piece: readonly string[], x: number, y: number): string[] {
  const grid = rows.map((r) => [...r]);
  piece.forEach((row, dy) =>
    [...row].forEach((c, dx) => {
      if (c !== '0' && grid[y + dy]?.[x + dx] !== undefined) grid[y + dy]![x + dx] = c;
    }),
  );
  return grid.map((r) => r.join(''));
}

export const flipHorizontal = (rows: readonly string[]) => rows.map((r) => [...r].reverse().join(''));
export const flipVertical = (rows: readonly string[]) => [...rows].reverse();

/** Moves the picture, wrapping at the edges. */
export function shift(rows: readonly string[], dx: number, dy: number): string[] {
  const h = rows.length;
  return rows.map((_, y) => {
    const row = rows[(y - dy + h) % h]!;
    const w = row.length;
    return [...row].map((_, x) => row[(x - dx + w) % w]).join('');
  });
}

/** Keeps the top-left corner. */
export const resize = (rows: readonly string[], width: number, height: number): string[] =>
  Array.from({ length: height }, (_, y) => (rows[y] ?? '').slice(0, width).padEnd(width, '0'));
