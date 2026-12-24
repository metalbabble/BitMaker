import {
  FORMAT_VERSION,
  RESOURCE_FOLDERS,
  type GameObject,
  type Project,
  type ResourceFolder,
  type Room,
  type Sound,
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
        [0x01, 0x11, 0x30],
      ],
      sprites: [
        [0x0f, 0x16, 0x36],
        [0x0f, 0x12, 0x32],
        [0x0f, 0x1a, 0x3a],
        [0x07, 0x28, 0x38],
      ],
    },
    text: { palette: 3, paper: 1, ink: 3, spritePalette: 0 },
    sprites: {},
    tilesets: { ts_start: starterTileset() },
    objects: {},
    rooms: { room_start: emptyRoom('ts_start') },
    scripts: {},
    songs: {},
    sounds: {},
  };
}

/** The editors under Game in the tree, in order. */
export const GAME_INFO = { palettes: 'Palettes', globals: 'Globals', settings: 'Settings' };

export const FOLDER_INFO: Record<ResourceFolder, { title: string; one: string; prefix: string }> = {
  sprites: { title: 'Sprites', one: 'sprite', prefix: 'spr_' },
  tilesets: { title: 'Tilesets', one: 'tileset', prefix: 'ts_' },
  objects: { title: 'Objects', one: 'object', prefix: 'obj_' },
  rooms: { title: 'Rooms', one: 'room', prefix: 'room_' },
  scripts: { title: 'Scripts', one: 'script', prefix: 'scr_' },
  songs: { title: 'Music', one: 'song', prefix: 'song_' },
  sounds: { title: 'Sounds', one: 'sound', prefix: 'snd_' },
};

export const allNames = (p: Project): string[] =>
  RESOURCE_FOLDERS.flatMap((folder) => Object.keys(p[folder]));

export function freeName(taken: readonly string[], base: string): string {
  for (let i = 1; ; i++) if (!taken.includes(`${base}${i}`)) return `${base}${i}`;
}

/** Adds a resource, keeping names in order. */
export function putResource<K extends ResourceFolder>(p: Project, kind: K, name: string, value: Project[K][string]): Project {
  const entries = [...Object.entries(p[kind]), [name, value] as const].sort(([a], [b]) => (a < b ? -1 : 1));
  return { ...p, [kind]: Object.fromEntries(entries) };
}

/** Adds a copy, or a blank resource. Songs cannot be blank: they are imported. */
export function addResource(p: Project, kind: ResourceFolder, name: string, copyOf?: string): Project {
  if (copyOf !== undefined) return putResource(p, kind, name, p[kind][copyOf]!);
  switch (kind) {
    case 'sprites': {
      const blank: Sprite = { width: 16, height: 16, palette: 0, frameDuration: 8, frames: [blankPixels(16, 16)] };
      return putResource(p, kind, name, blank);
    }
    case 'tilesets':
      return putResource(p, kind, name, starterTileset());
    case 'objects': {
      const blank: GameObject = { sprite: null, tileCollision: false, blocksSteps: false, variables: [], events: [] };
      return putResource(p, kind, name, blank);
    }
    case 'rooms':
      return putResource(p, kind, name, emptyRoom(Object.keys(p.tilesets)[0] ?? ''));
    case 'scripts':
      return putResource(p, kind, name, { parameters: [], returns: null, code: '' });
    case 'sounds': {
      const blip: Sound = { channel: 'pulse', pitch: Array(12).fill(72), volume: [14, 14, 13, 12, 11, 10, 8, 7, 5, 4, 2, 1], tone: Array(12).fill(2) };
      return putResource(p, kind, name, blip);
    }
    case 'songs':
      throw new Error('songs are imported, not created');
  }
}
