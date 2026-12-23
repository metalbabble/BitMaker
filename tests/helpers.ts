import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HeadlessNes, type NesOptions } from '@bitmaker/emulator';
import { formatDiagnostic, GameObject, TextStyle, type GameObjectInput, type Project } from '@bitmaker/format';
import { buildNesRom } from '@bitmaker/target-nes/node';

const solid = (size: number, color: string) => Array.from({ length: size }, () => color.repeat(size));

/** Parses an object with defaults filled in. */
export const object = (o: GameObjectInput) => GameObject.parse(o);

export const script = (code: string) => [{ do: 'script' as const, code }];

/** A small valid project: one 16x15 room with a solid border, and a 16x16 and an 8x8 sprite. */
export function project(overrides: Partial<Project> = {}): Project {
  const palette: [number, number, number] = [0x0f, 0x16, 0x30];
  const group: Project['palettes']['background'] = [palette, palette, palette, palette];
  return {
    format: 1,
    name: 'Test',
    target: 'nes',
    startRoom: 'room_a',
    globals: [],
    palettes: { backdrop: 0x0f, background: group, sprites: group },
    text: TextStyle.parse({}),
    sprites: {
      spr_big: { width: 16, height: 16, palette: 0, frameDuration: 0, frames: [solid(16, '1')] },
      spr_small: { width: 8, height: 8, palette: 1, frameDuration: 0, frames: [solid(8, '2')] },
    },
    tilesets: {
      ts_a: {
        blocks: [
          { name: 'empty', palette: 0, solid: false, pixels: solid(16, '0') },
          { name: 'wall', palette: 1, solid: true, pixels: solid(16, '3') },
        ],
      },
    },
    objects: {},
    rooms: { room_a: room([]) },
    scripts: {},
    songs: {},
    sounds: {},
    ...overrides,
  };
}

export function room(instances: { object: string; x: number; y: number }[]): Project['rooms'][string] {
  const edge = (x: number, y: number) => (x === 0 || x === 15 || y === 0 || y === 14 ? 1 : 0);
  return {
    tileset: 'ts_a',
    camera: 'fixed',
    follow: null,
    width: 16,
    height: 15,
    tiles: Array.from({ length: 15 }, (_, y) => Array.from({ length: 16 }, (_, x) => edge(x, y))),
    instances,
  };
}

/** Builds a project and boots it. Fails the test when the build reports errors. */
export async function boot(p: Project, frames = 10, options: NesOptions = {}): Promise<HeadlessNes> {
  const dir = await mkdtemp(join(tmpdir(), 'bitmaker-test-'));
  try {
    const { output, diagnostics } = await buildNesRom(p, dir);
    if (!output) throw new Error(diagnostics.map(formatDiagnostic).join('\n'));
    const nes = new HeadlessNes(output.rom, output.symbols, options);
    nes.run(frames);
    return nes;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Slots in use whose type is the nth object (1-based, in name order). */
export function slotsOf(nes: HeadlessNes, type: number): number[] {
  return Array.from({ length: 24 }, (_, i) => i).filter((i) => nes.peek('i_type', i) === type);
}
