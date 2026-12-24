/**
 * Typed, fully resolved program. This is all a target sees of game logic: names are checked,
 * types are explicit, and every numeric expression is a 16-bit value.
 */
import type { Button, Direction, GridSpeed, VariableType } from '@bitmaker/format';

/** int: signed 16-bit. fixed: signed 8.8. Bytes widen to int when read. */
export type ValueType = 'int' | 'fixed';

export type BuiltinField = 'x' | 'y' | 'hspeed' | 'vspeed' | 'image_index' | 'flip_x' | 'flip_y';

export type Ref =
  | { scope: 'global'; name: string; type: VariableType }
  /** Local variables and parameters, numbered from 0. Each is 16 bits. */
  | { scope: 'local'; index: number; name: string; type: ValueType }
  /** Read-only: the room position at the top-left of the screen. */
  | { scope: 'camera'; name: 'x' | 'y'; type: 'int' }
  | { scope: 'self' | 'other'; builtin: true; name: BuiltinField; type: VariableType }
  | { scope: 'self' | 'other'; builtin: false; object: string; name: string; type: VariableType };

/** Words and variables shown in a message box. */
export type IrText = (string | Ref)[];

/**
 * A call starts with its arguments as locals 0, 1 and so on. The caller's first `keep` locals must still
 * hold their values afterwards; the same goes for `create` and `interact`, which run other events.
 */
export interface IrCall {
  script: string;
  args: IrExpr[];
  keep: number;
}

export type IrExpr =
  /** `raw` is the 16-bit pattern, 0-65535. */
  | { kind: 'literal'; type: ValueType; raw: number }
  | { kind: 'ref'; type: ValueType; ref: Ref }
  | { kind: 'binary'; type: ValueType; op: '+' | '-' | '*' | '/' | '%'; left: IrExpr; right: IrExpr }
  /** A whole number from 0 to one below `limit`. */
  | { kind: 'random'; type: 'int'; limit: IrExpr }
  /** How many instances of an object there are now. */
  | { kind: 'instance_count'; type: 'int'; object: string }
  | ({ kind: 'call'; type: ValueType } & IrCall)
  | { kind: 'to_fixed'; type: 'fixed'; operand: IrExpr }
  | { kind: 'floor'; type: 'int'; operand: IrExpr };

export type IrCondition =
  | { kind: 'compare'; op: '==' | '!=' | '<' | '<=' | '>' | '>='; left: IrExpr; right: IrExpr }
  | { kind: 'and' | 'or'; left: IrCondition; right: IrCondition }
  | { kind: 'not'; operand: IrCondition }
  | { kind: 'button'; mode: 'held' | 'pressed' | 'released'; button: Button }
  | { kind: 'tile_solid'; x: IrExpr; y: IrExpr }
  /** Shows a message and waits for yes or no. */
  | { kind: 'ask'; text: IrText }
  | { kind: 'save_exists' };

export type IrStmt =
  | { kind: 'set'; target: Ref; value: IrExpr }
  /** Adds a fixed value to x or y, keeping the sub-pixel part. */
  | { kind: 'move'; target: Ref; value: IrExpr }
  | { kind: 'if'; condition: IrCondition; then: IrStmt[]; else: IrStmt[] }
  /** `step` runs after the body each time, also after `continue`. */
  | { kind: 'while'; condition: IrCondition; body: IrStmt[]; step: IrStmt[] }
  /** Counts down in local `counter`. Does nothing for zero or less. */
  | { kind: 'repeat'; times: IrExpr; counter: number; body: IrStmt[] }
  | { kind: 'break' | 'continue' }
  | { kind: 'return'; value: IrExpr | null }
  | ({ kind: 'call' } & IrCall)
  /** Starts a one-block step, unless one is already under way. */
  | { kind: 'grid_move'; direction: Direction; speed: GridSpeed }
  | { kind: 'create'; object: string; x: IrExpr; y: IrExpr; keep: number }
  | { kind: 'destroy'; who: 'self' | 'other' }
  | { kind: 'alarm'; alarm: number; frames: IrExpr }
  | { kind: 'room'; room: string }
  /** Null stops the music. */
  | { kind: 'music'; song: string | null }
  | { kind: 'sound'; sound: string }
  /** Shows a message and waits until it is closed. */
  | { kind: 'message'; text: IrText }
  /** Drawing lasts one frame, at a position on the screen. */
  | { kind: 'draw_text'; text: string; x: IrExpr; y: IrExpr }
  | { kind: 'draw_number'; value: IrExpr; x: IrExpr; y: IrExpr }
  | { kind: 'draw_sprite'; sprite: string; image: IrExpr; x: IrExpr; y: IrExpr }
  /** Runs the interact event of the instance ahead. */
  | { kind: 'interact'; keep: number }
  | { kind: 'save' }
  | { kind: 'load' };

export interface IrObject {
  name: string;
  /** Includes variable initialisation, before the user's create actions. */
  create: IrStmt[];
  /** Button events (in project order), then step events. */
  step: IrStmt[];
  alarms: [IrStmt[], IrStmt[]];
  interact: IrStmt[];
  collisions: { with: string; body: IrStmt[] }[];
}

export interface IrScript {
  name: string;
  returns: ValueType | null;
  body: IrStmt[];
}

export interface Program {
  scripts: IrScript[];
  objects: IrObject[];
}
