import {
  FORMAT_VERSION,
  type GameObject,
  type Project,
  type ResourceFolder,
  type Room,
  type Sprite,
  type Tileset,
} from '@bitmaker/format';

export const blankPixels = (width: number, height: number): string[] =>
  Array.from({ length: height }, () => '0'.repeat(width));

const emptyRoom = (tileset: string): Room => ({
  tileset,
  camera: 'fixed',
  follow: null,
  width: 16,
  height: 15,
  tiles: Array.from({ length: 15 }, () => new Array<number>(16).fill(0)),
  instances: [],
});

const starterTileset = (): Tileset => ({
  blocks: [
    { name: 'empty', palette: 0, solid: false, pixels: blankPixels(16, 16) },
    {
      name: 'wall',
      palette: 1,
      solid: true,
      pixels: Array.from({ length: 16 }, (_, y) =>
        Array.from({ length: 16 }, (_, x) => {
          if (y % 8 === 7 || (x + (y < 8 ? 0 : 4)) % 8 === 7) return '1';
          return y % 8 === 0 ? '3' : '2';
        }).join(''),
      ),
    },
  ],
});

export function newProject(name: string): Project {
  return {
    format: FORMAT_VERSION,
    name,
    target: 'nes',
    startRoom: 'room_start',
    globals: [],
    palettes: {
      backdrop: 0x0f,
      background: [
        [0x00, 0x10, 0x30],
        [0x07, 0x17, 0x27],
        [0x0a, 0x1a, 0x2a],
        [0x01, 0x11, 0x21],
      ],
      sprites: [
        [0x0f, 0x16, 0x36],
        [0x0f, 0x12, 0x32],
        [0x0f, 0x1a, 0x3a],
        [0x07, 0x28, 0x38],
      ],
    },
    sprites: {},
    tilesets: { ts_start: starterTileset() },
    objects: {},
    rooms: { room_start: emptyRoom('ts_start') },
  };
}

export const FOLDER_INFO: Record<ResourceFolder, { title: string; one: string; prefix: string }> = {
  sprites: { title: 'Sprites', one: 'sprite', prefix: 'spr_' },
  tilesets: { title: 'Tilesets', one: 'tileset', prefix: 'ts_' },
  objects: { title: 'Objects', one: 'object', prefix: 'obj_' },
  rooms: { title: 'Rooms', one: 'room', prefix: 'room_' },
};

export const allNames = (p: Project): string[] =>
  [p.sprites, p.tilesets, p.objects, p.rooms].flatMap((r) => Object.keys(r));

export function freeName(taken: readonly string[], base: string): string {
  for (let i = 1; ; i++) if (!taken.includes(`${base}${i}`)) return `${base}${i}`;
}

export function addResource(p: Project, kind: ResourceFolder, name: string, copyOf?: string): Project {
  const add = <T>(record: Record<string, T>, value: T) =>
    Object.fromEntries([...Object.entries(record), [name, value] as const].sort(([a], [b]) => (a < b ? -1 : 1)));
  const source = copyOf === undefined ? undefined : p[kind][copyOf];
  switch (kind) {
    case 'sprites': {
      const blank: Sprite = { width: 16, height: 16, palette: 0, frameDuration: 8, frames: [blankPixels(16, 16)] };
      return { ...p, sprites: add(p.sprites, (source as Sprite | undefined) ?? blank) };
    }
    case 'tilesets':
      return { ...p, tilesets: add(p.tilesets, (source as Tileset | undefined) ?? starterTileset()) };
    case 'objects': {
      const blank: GameObject = { sprite: null, tileCollision: false, variables: [], events: [] };
      return { ...p, objects: add(p.objects, (source as GameObject | undefined) ?? blank) };
    }
    case 'rooms': {
      const blank = emptyRoom(Object.keys(p.tilesets)[0] ?? '');
      return { ...p, rooms: add(p.rooms, (source as Room | undefined) ?? blank) };
    }
  }
}
