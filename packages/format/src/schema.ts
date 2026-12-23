/**
 * The BitMaker project format. This is the contract between the editor, the compiler and any
 * other tool. Change docs/specs/project-format.md in the same commit as this file.
 */
import { z } from 'zod';

// The editor's content security policy forbids generating code at run time.
z.config({ jitless: true });

export const FORMAT_VERSION = 1;

/** Resource and variable names double as script identifiers. */
export const Identifier = z
  .string()
  .regex(/^[a-z_][a-z0-9_]*$/, 'use lowercase letters, digits and underscores, not starting with a digit')
  .max(32);

/** byte: unsigned 8-bit. int: signed 16-bit. fixed: signed 8.8 fixed point. */
export const VariableType = z.enum(['byte', 'int', 'fixed']);

export const Variable = z.strictObject({
  name: Identifier,
  type: VariableType,
  initial: z.number().default(0),
});

export const Button = z.enum(['a', 'b', 'select', 'start', 'up', 'down', 'left', 'right']);

export const Direction = z.enum(['left', 'right', 'up', 'down']);

/** Pixels per frame of a grid step. Each divides a 16-pixel block evenly. */
export const GridSpeed = z.union([z.literal(1), z.literal(2), z.literal(4)]);

/** Expressions and code are BitScript source text; see docs/specs/script-language.md. */
const Expression = z.string().min(1);

export type Action =
  | { do: 'set_variable'; variable: string; value: string; relative?: boolean | undefined }
  | { do: 'if'; condition: string; then: Action[]; else?: Action[] | undefined }
  | { do: 'repeat'; times: string; then: Action[] }
  | { do: 'script'; code: string }
  | { do: 'call_script'; script: string; args: string[] }
  | { do: 'set_flip'; horizontal?: boolean | undefined; vertical?: boolean | undefined }
  | { do: 'set_motion'; hspeed: string; vspeed: string }
  | { do: 'grid_move'; direction: Direction; speed: GridSpeed }
  | { do: 'create_instance'; object: string; x: string; y: string }
  | { do: 'destroy_instance'; target: 'self' | 'other' }
  | { do: 'set_alarm'; alarm: number; frames: string }
  | { do: 'goto_room'; room: string }
  | { do: 'play_music'; song: string }
  | { do: 'stop_music' }
  | { do: 'play_sound'; sound: string }
  | { do: 'show_message'; text: string }
  | { do: 'ask'; text: string; then: Action[]; else?: Action[] | undefined }
  | { do: 'draw_text'; text: string; x: string; y: string }
  | { do: 'draw_number'; value: string; x: string; y: string }
  | { do: 'draw_sprite'; sprite: string; image: string; x: string; y: string }
  | { do: 'interact' }
  | { do: 'save_game' }
  | { do: 'load_game' };

export const Action: z.ZodType<Action> = z.lazy(() =>
  z.discriminatedUnion('do', [
    z.strictObject({
      do: z.literal('set_variable'),
      variable: z.string().min(1),
      value: Expression,
      relative: z.boolean().optional(),
    }),
    z.strictObject({
      do: z.literal('if'),
      condition: Expression,
      then: z.array(Action),
      else: z.array(Action).optional(),
    }),
    z.strictObject({ do: z.literal('repeat'), times: Expression, then: z.array(Action) }),
    z.strictObject({ do: z.literal('script'), code: z.string() }),
    z.strictObject({ do: z.literal('call_script'), script: Identifier, args: z.array(Expression) }),
    z.strictObject({ do: z.literal('set_flip'), horizontal: z.boolean().optional(), vertical: z.boolean().optional() }),
    z.strictObject({ do: z.literal('set_motion'), hspeed: Expression, vspeed: Expression }),
    z.strictObject({ do: z.literal('grid_move'), direction: Direction, speed: GridSpeed }),
    z.strictObject({ do: z.literal('create_instance'), object: Identifier, x: Expression, y: Expression }),
    z.strictObject({ do: z.literal('destroy_instance'), target: z.enum(['self', 'other']) }),
    z.strictObject({ do: z.literal('set_alarm'), alarm: z.int().min(0).max(1), frames: Expression }),
    z.strictObject({ do: z.literal('goto_room'), room: Identifier }),
    z.strictObject({ do: z.literal('play_music'), song: Identifier }),
    z.strictObject({ do: z.literal('stop_music') }),
    z.strictObject({ do: z.literal('play_sound'), sound: Identifier }),
    z.strictObject({ do: z.literal('show_message'), text: z.string() }),
    z.strictObject({ do: z.literal('ask'), text: z.string(), then: z.array(Action), else: z.array(Action).optional() }),
    z.strictObject({ do: z.literal('draw_text'), text: z.string(), x: Expression, y: Expression }),
    z.strictObject({ do: z.literal('draw_number'), value: Expression, x: Expression, y: Expression }),
    z.strictObject({ do: z.literal('draw_sprite'), sprite: Identifier, image: Expression, x: Expression, y: Expression }),
    z.strictObject({ do: z.literal('interact') }),
    z.strictObject({ do: z.literal('save_game') }),
    z.strictObject({ do: z.literal('load_game') }),
  ]),
);

const actions = z.array(Action);

export const GameEvent = z.discriminatedUnion('on', [
  z.strictObject({ on: z.literal('create'), actions }),
  z.strictObject({ on: z.literal('step'), actions }),
  z.strictObject({ on: z.literal('alarm'), alarm: z.int().min(0).max(1), actions }),
  z.strictObject({ on: z.literal('button_held'), button: Button, actions }),
  z.strictObject({ on: z.literal('button_pressed'), button: Button, actions }),
  z.strictObject({ on: z.literal('button_released'), button: Button, actions }),
  z.strictObject({ on: z.literal('collision'), with: Identifier, actions }),
  /** Another instance called `interact` while facing this one. */
  z.strictObject({ on: z.literal('interact'), actions }),
]);

export const GameObject = z.strictObject({
  sprite: Identifier.nullable().default(null),
  /** When true, built-in motion stops at solid tiles. */
  tileCollision: z.boolean().default(false),
  /** When true, other instances cannot grid_move onto this one. */
  blocksSteps: z.boolean().default(false),
  variables: z.array(Variable).default([]),
  events: z.array(GameEvent).default([]),
});

/** One string per pixel row; each character is a colour index 0-3. */
const PixelRows = z.array(z.string().regex(/^[0-3]+$/, 'pixel rows may only contain 0-3')).min(1);

export const Sprite = z.strictObject({
  width: z.int().positive(),
  height: z.int().positive(),
  palette: z.int().min(0).max(3),
  /** Game frames each image is shown for; 0 disables automatic animation. */
  frameDuration: z.int().min(0).max(255).default(0),
  frames: z.array(PixelRows).min(1),
});

export const Block = z.strictObject({
  name: Identifier,
  palette: z.int().min(0).max(3),
  solid: z.boolean().default(false),
  pixels: PixelRows,
});

/** A tileset is made of 16x16 blocks, the smallest area that can have its own palette on NES. */
export const Tileset = z.strictObject({ blocks: z.array(Block).min(1) });

export const Camera = z.enum(['fixed', 'horizontal', 'vertical', 'grid']);

export const Room = z.strictObject({
  tileset: Identifier,
  camera: Camera.default('fixed'),
  /** The object a moving camera keeps in view. */
  follow: Identifier.nullable().default(null),
  /** Size in 16x16 blocks. */
  width: z.int().positive(),
  height: z.int().positive(),
  /** One row per block row; numbers index the tileset's blocks. */
  tiles: z.array(z.array(z.int().min(0))),
  /** Positions are in pixels from the room's top-left corner. */
  instances: z
    .array(z.strictObject({ object: Identifier, x: z.int().min(0), y: z.int().min(0) }))
    .default([]),
});

/** A song made in another program, kept exactly as it was exported. The target reads it. */
export const Song = z.strictObject({
  format: z.literal('famistudio'),
  /** Lines of the exported file. */
  source: z.array(z.string()).min(1),
});

/** A sound effect. The three lists hold one number per frame, 60 frames per second, and are equally long. */
export const Sound = z
  .strictObject({
    channel: z.enum(['pulse', 'noise']),
    /** pulse: note number, where 60 is middle C. noise: 0 (rumble) to 15 (hiss). */
    pitch: z.array(z.int().min(0).max(127)).min(1).max(120),
    volume: z.array(z.int().min(0).max(15)),
    /** pulse: 0-3 for 12.5%, 25%, 50% and 75% waves. noise: 0 or 1 for a metallic buzz. */
    tone: z.array(z.int().min(0).max(3)),
  })
  .refine((s) => s.volume.length === s.pitch.length && s.tone.length === s.pitch.length, 'pitch, volume and tone must be equally long');

/** A piece of BitScript that events and other scripts can call. */
export const Script = z.strictObject({
  parameters: z.array(z.strictObject({ name: Identifier, type: z.enum(['int', 'fixed']) })).max(8).default([]),
  /** The type of its result, or null when it has none. */
  returns: z.enum(['int', 'fixed']).nullable().default(null),
  code: z.string(),
});

const MasterColor = z.int().min(0).max(0x3f);
const Palette = z.tuple([MasterColor, MasterColor, MasterColor]);
const PaletteGroup = z.tuple([Palette, Palette, Palette, Palette]);

/** Colours are NES master palette indexes. Colour 0 of every palette is the shared backdrop. */
export const Palettes = z.strictObject({
  backdrop: MasterColor,
  background: PaletteGroup,
  sprites: PaletteGroup,
});

/** Colours of the message box and the status display. */
export const TextStyle = z.strictObject({
  /** Background palette of the message box. */
  palette: z.int().min(0).max(3).default(0),
  /** Colours of that palette, 0-3, for behind the letters and the letters themselves. */
  paper: z.int().min(0).max(3).default(1),
  ink: z.int().min(1).max(3).default(3),
  /** Sprite palette of the status display. */
  spritePalette: z.int().min(0).max(3).default(0),
});

export const ProjectFile = z.strictObject({
  format: z.literal(FORMAT_VERSION),
  name: z.string().min(1),
  target: z.literal('nes'),
  startRoom: Identifier,
  globals: z.array(Variable).default([]),
  palettes: Palettes,
  text: TextStyle.prefault({}),
});

export type Variable = z.infer<typeof Variable>;
export type VariableType = z.infer<typeof VariableType>;
export type Button = z.infer<typeof Button>;
export type Direction = z.infer<typeof Direction>;
export type GridSpeed = z.infer<typeof GridSpeed>;
export type Camera = z.infer<typeof Camera>;
export type GameEvent = z.infer<typeof GameEvent>;
export type GameObject = z.infer<typeof GameObject>;
/** An object as written in a file, where fields with defaults may be left out. */
export type GameObjectInput = z.input<typeof GameObject>;
export type Sprite = z.infer<typeof Sprite>;
export type Block = z.infer<typeof Block>;
export type Tileset = z.infer<typeof Tileset>;
export type Room = z.infer<typeof Room>;
export type Song = z.infer<typeof Song>;
export type Sound = z.infer<typeof Sound>;
export type Script = z.infer<typeof Script>;
export type Palettes = z.infer<typeof Palettes>;
export type TextStyle = z.infer<typeof TextStyle>;
export type ProjectFile = z.infer<typeof ProjectFile>;

/** A whole project in memory. Resource maps are keyed by name, in sorted order. */
export interface Project extends ProjectFile {
  sprites: Record<string, Sprite>;
  tilesets: Record<string, Tileset>;
  objects: Record<string, GameObject>;
  rooms: Record<string, Room>;
  scripts: Record<string, Script>;
  songs: Record<string, Song>;
  sounds: Record<string, Sound>;
}
