/**
 * Typed, fully resolved program. This is all a target sees of game logic: names are checked,
 * types are explicit, and every numeric expression is a 16-bit value.
 */
import type { Button, Direction, GridSpeed, VariableType } from '@bitmaker/format';

/** int: signed 16-bit. fixed: signed 8.8. Bytes widen to int when read. */
export type ValueType = 'int' | 'fixed';

export type BuiltinField = 'x' | 'y' | 'hspeed' | 'vspeed' | 'image_index';

export type Ref =
  | { scope: 'global'; name: string; type: VariableType }
  /** Read-only: the room position at the top-left of the screen. */
  | { scope: 'camera'; name: 'x' | 'y'; type: 'int' }
  | { scope: 'self' | 'other'; builtin: true; name: BuiltinField; type: VariableType }
  | { scope: 'self' | 'other'; builtin: false; object: string; name: string; type: VariableType };

export type IrExpr =
  /** `raw` is the 16-bit pattern, 0-65535. */
  | { kind: 'literal'; type: ValueType; raw: number }
  | { kind: 'ref'; type: ValueType; ref: Ref }
  | { kind: 'binary'; type: ValueType; op: '+' | '-' | '*'; left: IrExpr; right: IrExpr }
  | { kind: 'to_fixed'; type: 'fixed'; operand: IrExpr }
  | { kind: 'floor'; type: 'int'; operand: IrExpr };

export type IrCondition =
  | { kind: 'compare'; op: '==' | '!=' | '<' | '<=' | '>' | '>='; left: IrExpr; right: IrExpr }
  | { kind: 'and' | 'or'; left: IrCondition; right: IrCondition }
  | { kind: 'not'; operand: IrCondition }
  | { kind: 'button'; mode: 'held' | 'pressed' | 'released'; button: Button }
  | { kind: 'tile_solid'; x: IrExpr; y: IrExpr };

export type IrStmt =
  | { kind: 'set'; target: Ref; value: IrExpr }
  /** Adds a fixed value to x or y, keeping the sub-pixel part. */
  | { kind: 'move'; target: Ref; value: IrExpr }
  | { kind: 'if'; condition: IrCondition; then: IrStmt[]; else: IrStmt[] }
  /** Starts a one-block step, unless one is already under way. */
  | { kind: 'grid_move'; direction: Direction; speed: GridSpeed }
  | { kind: 'create'; object: string; x: IrExpr; y: IrExpr }
  | { kind: 'destroy'; who: 'self' | 'other' }
  | { kind: 'alarm'; alarm: number; frames: IrExpr }
  | { kind: 'room'; room: string }
  /** Null stops the music. */
  | { kind: 'music'; song: string | null }
  | { kind: 'sound'; sound: string };

export interface IrObject {
  name: string;
  /** Includes variable initialisation, before the user's create actions. */
  create: IrStmt[];
  /** Button events (in project order), then step events. */
  step: IrStmt[];
  alarms: [IrStmt[], IrStmt[]];
  collisions: { with: string; body: IrStmt[] }[];
}

export interface Program {
  objects: IrObject[];
}
