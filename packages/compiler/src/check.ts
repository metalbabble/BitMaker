/** Name resolution and type checking: syntax tree in, typed IR out. */
import { GridSpeed, type Button, type Direction, type Project, type Variable, type VariableType } from '@bitmaker/format';
import type { CallExpr, Expr, Pos, Stmt } from './ast.ts';
import type { BuiltinField, IrCall, IrCondition, IrExpr, IrStmt, IrText, Ref, ValueType } from './ir.ts';
import { ScriptError } from './parser.ts';
import { parseText } from './text.ts';

export const BUILTIN_FIELDS: Record<BuiltinField, VariableType> = {
  x: 'int',
  y: 'int',
  hspeed: 'fixed',
  vspeed: 'fixed',
  image_index: 'byte',
  flip_x: 'byte',
  flip_y: 'byte',
};

const BUTTONS: Record<string, Button> = {
  btn_a: 'a',
  btn_b: 'b',
  btn_select: 'select',
  btn_start: 'start',
  btn_up: 'up',
  btn_down: 'down',
  btn_left: 'left',
  btn_right: 'right',
};

const DIRECTIONS: Record<string, Direction> = { dir_left: 'left', dir_right: 'right', dir_up: 'up', dir_down: 'down' };

const CAMERA: Record<string, 'x' | 'y'> = { camera_x: 'x', camera_y: 'y' };

const CONDITION_FUNCTIONS = ['button_held', 'button_pressed', 'button_released', 'tile_solid', 'message_ask', 'save_exists'];
const FUNCTIONS = [
  ...CONDITION_FUNCTIONS,
  ...['floor', 'random', 'grid_move', 'instance_create', 'instance_destroy', 'instance_count', 'alarm_set', 'room_goto', 'interact'],
  ...['music_play', 'music_stop', 'sound_play', 'message_show', 'draw_text', 'draw_number', 'draw_sprite', 'game_save', 'game_load'],
];
const KEYWORDS = ['if', 'else', 'var', 'while', 'repeat', 'for', 'break', 'continue', 'return'];

/** Local variables and parameters that can be in use at once, counting one for each `repeat`. */
export const MAX_LOCALS = 16;

const RESERVED = new Set([
  ...FUNCTIONS,
  ...KEYWORDS,
  ...[BUILTIN_FIELDS, BUTTONS, DIRECTIONS, CAMERA].flatMap((names) => Object.keys(names)),
  'other',
  'global',
  'self',
]);

export function isReservedName(name: string): boolean {
  return RESERVED.has(name);
}

export interface Scope {
  project: Project;
  /** The object running this, or null in a script, which any object can call. */
  self: string | null;
  /** The object type `other` refers to; only collision events have one. */
  other: string | null;
  /** Create events can run before the room is on screen, so nothing there may wait for the player. */
  create: boolean;
  /** Set in scripts: the type of the result, or null for none. */
  returns?: ValueType | null;
  /** Scripts that may wait for the player, so create events cannot call them. */
  waiting: ReadonlySet<string>;
}

interface Local {
  name: string | null;
  type: ValueType;
}

const RANGES: Record<VariableType, [number, number]> = {
  byte: [0, 255],
  int: [-32768, 32767],
  fixed: [-128, 127.99609375],
};

/** Encodes a number as the 16-bit pattern used in the IR, or returns null when out of range. */
export function encodeNumber(value: number, type: VariableType): number | null {
  const [min, max] = RANGES[type];
  if (value < min || value > max || (type !== 'fixed' && !Number.isInteger(value))) return null;
  return (type === 'fixed' ? Math.round(value * 256) : value) & 0xffff;
}

export function rangeText(type: VariableType): string {
  const [min, max] = RANGES[type];
  return type === 'fixed' ? `${min} to just under 128` : `whole numbers from ${min} to ${max}`;
}

export class Checker {
  private readonly scope: Scope;
  private readonly locals: Local[];
  private loops = 0;
  /** Scripts called from what was checked. */
  readonly calls = new Set<string>();
  /** Whether what was checked can wait for the player. */
  waits = false;

  constructor(scope: Scope, parameters: { name: string; type: ValueType }[] = []) {
    this.scope = scope;
    this.locals = [...parameters];
  }

  /** Local variables declared in `body` end with it. */
  statements(body: Stmt[]): IrStmt[] {
    const outer = this.locals.length;
    const out = body.flatMap((s) => this.statement(s));
    this.locals.length = outer;
    return out;
  }

  private addLocal(name: string | null, type: ValueType, pos: Pos): number {
    if (this.locals.length >= MAX_LOCALS) {
      throw new ScriptError(`at most ${MAX_LOCALS} local variables, parameters and repeats can be in use at once`, pos, 'too-many-locals');
    }
    return this.locals.push({ name, type }) - 1;
  }

  private loop<T>(check: () => T): T {
    this.loops++;
    const result = check();
    this.loops--;
    return result;
  }

  private statement(s: Stmt): IrStmt | IrStmt[] {
    switch (s.kind) {
      case 'block':
        return this.statements(s.body);
      case 'var': {
        if (isReservedName(s.name)) throw new ScriptError(`'${s.name}' is a built-in name`, s.pos, 'reserved-name');
        const own = this.scope.self !== null && this.scope.project.objects[this.scope.self]!.variables.some((v) => v.name === s.name);
        if (own || this.locals.some((l) => l.name === s.name)) {
          throw new ScriptError(`there already is a variable '${s.name}' here`, s.pos, 'duplicate-name');
        }
        const value = this.number(s.value);
        const index = this.addLocal(s.name, value.type, s.pos);
        return { kind: 'set', target: { scope: 'local', index, name: s.name, type: value.type }, value };
      }
      case 'while': {
        const condition = this.condition(s.condition);
        return this.loop(() => ({ kind: 'while', condition, body: this.statements(s.body), step: this.statements(s.step) }));
      }
      case 'repeat': {
        const times = this.valueFor(s.times, 'int', s.times.pos);
        const counter = this.addLocal(null, 'int', s.pos);
        const body = this.loop(() => this.statements(s.body));
        this.locals.pop();
        return { kind: 'repeat', times, counter, body };
      }
      case 'break':
      case 'continue':
        if (this.loops === 0) throw new ScriptError(`${s.kind} only works inside a loop in the same script`, s.pos, 'not-in-loop');
        return { kind: s.kind };
      case 'return': {
        const { returns } = this.scope;
        if (returns === undefined) throw new ScriptError('return only works in script resources, not in events', s.pos, 'script-return');
        if (returns === null && s.value) throw new ScriptError('this script is set to give no result', s.pos, 'script-return');
        if (returns !== null && !s.value) throw new ScriptError(`this script must return a value (${returns})`, s.pos, 'script-return');
        return { kind: 'return', value: s.value && this.valueFor(s.value, returns!, s.value.pos) };
      }
      case 'if':
        return {
          kind: 'if',
          condition: this.condition(s.condition),
          then: this.statements(s.then),
          else: this.statements(s.else),
        };
      case 'call':
        return this.callStatement(s.call);
      case 'assign': {
        const target = this.resolve(s.target);
        if (target.scope === 'camera') {
          throw new ScriptError(`${s.target.name} can only be read; the camera follows the object chosen in the room`, s.pos, 'read-only');
        }
        if (s.op === '=') return { kind: 'set', target, value: this.valueFor(s.value, target.type, s.pos) };
        const value: Expr = s.op === '+=' ? s.value : { kind: 'unary', op: '-', operand: s.value, pos: s.pos };
        if (target.scope !== 'global' && target.scope !== 'local' && target.builtin && (target.name === 'x' || target.name === 'y')) {
          const delta = this.number(value);
          if (delta.type === 'fixed') return { kind: 'move', target, value: delta };
        }
        const sum: Expr = { kind: 'binary', op: '+', left: s.target, right: value, pos: s.pos };
        return { kind: 'set', target, value: this.valueFor(sum, target.type, s.pos) };
      }
    }
  }

  private callStatement(c: CallExpr): IrStmt {
    switch (c.name) {
      case 'grid_move': {
        const [direction, speed] = this.args(c, 2);
        const to = direction!.kind === 'name' && direction!.scope === 'self' ? DIRECTIONS[direction!.name] : undefined;
        if (!to) throw new ScriptError('expected a direction such as dir_left', direction!.pos, 'script-argument');
        const pixels = GridSpeed.safeParse(speed!.kind === 'number' ? speed!.value : null);
        if (!pixels.success) throw new ScriptError('the speed of a grid step must be 1, 2 or 4', speed!.pos, 'script-argument');
        return { kind: 'grid_move', direction: to, speed: pixels.data };
      }
      case 'instance_create': {
        const [x, y, object] = this.args(c, 3);
        return {
          kind: 'create',
          object: this.resourceName(object!, this.scope.project.objects, 'object'),
          x: this.valueFor(x!, 'int', x!.pos),
          y: this.valueFor(y!, 'int', y!.pos),
          keep: this.locals.length,
        };
      }
      case 'instance_destroy': {
        if (c.args.length === 0) return { kind: 'destroy', who: 'self' };
        const [who] = this.args(c, 1);
        if (who!.kind !== 'name' || who!.name !== 'other') {
          throw new ScriptError('instance_destroy takes no argument, or other', c.pos, 'script-argument');
        }
        this.requireOther(c.pos);
        return { kind: 'destroy', who: 'other' };
      }
      case 'alarm_set': {
        const [alarm, frames] = this.args(c, 2);
        if (alarm!.kind !== 'number' || (alarm!.value !== 0 && alarm!.value !== 1)) {
          throw new ScriptError('the alarm number must be 0 or 1', c.pos, 'script-argument');
        }
        return { kind: 'alarm', alarm: alarm!.value, frames: this.valueFor(frames!, 'byte', frames!.pos) };
      }
      case 'room_goto': {
        const [room] = this.args(c, 1);
        return { kind: 'room', room: this.resourceName(room!, this.scope.project.rooms, 'room') };
      }
      case 'music_play': {
        const [song] = this.args(c, 1);
        return { kind: 'music', song: this.resourceName(song!, this.scope.project.songs, 'song') };
      }
      case 'music_stop':
        this.args(c, 0);
        return { kind: 'music', song: null };
      case 'sound_play': {
        const [sound] = this.args(c, 1);
        return { kind: 'sound', sound: this.resourceName(sound!, this.scope.project.sounds, 'sound') };
      }
      case 'message_show':
        return { kind: 'message', text: this.message(c) };
      case 'draw_text': {
        const [x, y, text] = this.args(c, 3);
        const parts = this.text(text!);
        if (parts.some((p) => typeof p !== 'string')) {
          throw new ScriptError('draw_text cannot show variables; use draw_number for the number', text!.pos, 'script-argument');
        }
        return { kind: 'draw_text', text: parts.join(''), ...this.position(x!, y!) };
      }
      case 'draw_number': {
        const [x, y, value] = this.args(c, 3);
        return { kind: 'draw_number', value: this.valueFor(value!, 'int', value!.pos), ...this.position(x!, y!) };
      }
      case 'draw_sprite': {
        const [x, y, sprite, image] = this.args(c, 4);
        return {
          kind: 'draw_sprite',
          sprite: this.resourceName(sprite!, this.scope.project.sprites, 'sprite'),
          image: this.valueFor(image!, 'byte', image!.pos),
          ...this.position(x!, y!),
        };
      }
      case 'interact':
        this.args(c, 0);
        this.notInCreate(c);
        return { kind: 'interact', keep: this.locals.length };
      case 'game_save':
        this.args(c, 0);
        return { kind: 'save' };
      case 'game_load':
        this.args(c, 0);
        return { kind: 'load' };
    }
    if (c.name === 'floor' || c.name === 'random' || c.name === 'instance_count' || isConditionFunction(c.name)) {
      throw new ScriptError(`${c.name} gives a result, so use it in an expression or condition`, c.pos, 'script-argument');
    }
    return { kind: 'call', ...this.scriptCall(c) };
  }

  private scriptCall(c: CallExpr): IrCall {
    const { scripts } = this.scope.project;
    if (!Object.hasOwn(scripts, c.name)) throw new ScriptError(`there is no function or script named '${c.name}'`, c.pos, 'unknown-function');
    if (this.scope.waiting.has(c.name)) this.notInCreate(c);
    this.calls.add(c.name);
    const { parameters } = scripts[c.name]!;
    const args = this.args(c, parameters.length).map((arg, i) => this.valueFor(arg, parameters[i]!.type, arg.pos));
    return { script: c.name, args, keep: this.locals.length };
  }

  private position(x: Expr, y: Expr): { x: IrExpr; y: IrExpr } {
    return { x: this.valueFor(x, 'int', x.pos), y: this.valueFor(y, 'int', y.pos) };
  }

  private notInCreate(c: CallExpr): void {
    this.waits = true;
    if (!this.scope.create) return;
    const message = `${c.name} cannot be used in a create event, because the room may not be on screen yet; use alarm_set(0, 1) and the alarm event`;
    throw new ScriptError(message, c.pos, 'message-in-create');
  }

  private message(c: CallExpr): IrText {
    const [text] = this.args(c, 1);
    this.notInCreate(c);
    return this.text(text!);
  }

  private text(e: Expr): IrText {
    if (e.kind !== 'string') throw new ScriptError('expected text in double quotes', e.pos, 'script-argument');
    const bad = /[^ -~\n]/u.exec(e.value);
    if (bad) throw new ScriptError(`the font has no '${bad[0]}'; use plain English letters, digits and punctuation`, e.pos, 'text-character');
    const parts = parseText(e.value);
    if (!parts) throw new ScriptError('braces show a variable, as in {global.gold}', e.pos, 'text-variable');
    return parts.map((p) => {
      if (typeof p === 'string') return p;
      const ref = this.resolve({ kind: 'name', ...p, pos: e.pos, namePos: e.pos });
      if (ref.type === 'fixed') throw new ScriptError(`text can only show whole numbers; '${p.name}' is fixed`, e.pos, 'text-variable');
      return ref;
    });
  }

  private args(c: CallExpr, count: number): Expr[] {
    if (c.args.length !== count) {
      throw new ScriptError(`${c.name} takes ${count} argument(s), not ${c.args.length}`, c.pos, 'script-argument');
    }
    return c.args;
  }

  private resourceName(e: Expr, resources: Record<string, unknown>, kind: string): string {
    if (e.kind === 'name' && e.scope === 'self' && Object.hasOwn(resources, e.name)) return e.name;
    const shown = e.kind === 'name' ? `'${e.name}' is not` : 'this is not';
    throw new ScriptError(`${shown} the name of a ${kind}`, e.pos, `unknown-${kind}`);
  }

  private requireOther(pos: Pos): string {
    if (this.scope.self === null) {
      throw new ScriptError("scripts cannot use 'other'; pass what they need as an argument", pos, 'no-other');
    }
    if (this.scope.other === null) {
      throw new ScriptError("'other' is only available in collision events", pos, 'no-other');
    }
    return this.scope.other;
  }

  private resolve(e: Extract<Expr, { kind: 'name' }>): Ref {
    const { project } = this.scope;
    const find = (list: Variable[]) => list.find((v) => v.name === e.name);
    if (e.scope === 'global') {
      const v = find(project.globals);
      if (!v) throw new ScriptError(`there is no global variable '${e.name}'`, e.pos, 'unknown-variable');
      return { scope: 'global', name: v.name, type: v.type };
    }
    if (e.scope === 'self') {
      const index = this.locals.findIndex((l) => l.name === e.name);
      if (index >= 0) return { scope: 'local', index, name: e.name, type: this.locals[index]!.type };
    }
    const camera = e.scope === 'self' && Object.hasOwn(CAMERA, e.name) ? CAMERA[e.name] : undefined;
    if (camera) return { scope: 'camera', name: camera, type: 'int' };
    const object = e.scope === 'other' ? this.requireOther(e.pos) : this.scope.self;
    if (Object.hasOwn(BUILTIN_FIELDS, e.name)) {
      const field = e.name as BuiltinField;
      return { scope: e.scope, builtin: true, name: field, type: BUILTIN_FIELDS[field] };
    }
    if (object === null) {
      throw new ScriptError(`there is no variable '${e.name}' here; scripts cannot use an object's own variables, so pass them as arguments`, e.pos, 'unknown-variable');
    }
    const v = find(project.objects[object]!.variables);
    if (!v) throw new ScriptError(`${object} has no variable '${e.name}'`, e.pos, 'unknown-variable');
    return { scope: e.scope, builtin: false, object, name: v.name, type: v.type };
  }

  /** Checks an expression that will be stored as `type`. */
  private valueFor(e: Expr, type: VariableType, pos: Pos): IrExpr {
    const constant = constantOf(e);
    if (constant !== null) {
      const raw = encodeNumber(constant.value, type);
      if (raw === null) {
        throw new ScriptError(`${constant.value} does not fit; ${type} holds ${rangeText(type)}`, pos, 'number-range');
      }
      return { kind: 'literal', type: type === 'fixed' ? 'fixed' : 'int', raw };
    }
    const value = this.number(e);
    if (type === 'fixed') return toFixed(value);
    if (value.type === 'fixed') {
      throw new ScriptError(`this is a fixed-point value; use floor(...) to store it as ${type}`, pos, 'type-mismatch');
    }
    return value;
  }

  private number(e: Expr): IrExpr {
    const constant = constantOf(e);
    if (constant !== null) {
      const type = constant.fixed ? 'fixed' : 'int';
      const raw = encodeNumber(constant.value, type);
      if (raw === null) {
        throw new ScriptError(`${constant.value} does not fit; ${type} holds ${rangeText(type)}`, e.pos, 'number-range');
      }
      return { kind: 'literal', type, raw };
    }
    switch (e.kind) {
      case 'string':
        throw new ScriptError('expected a number, not text', e.pos, 'type-mismatch');
      case 'name': {
        const ref = this.resolve(e);
        return { kind: 'ref', type: ref.type === 'fixed' ? 'fixed' : 'int', ref };
      }
      case 'unary':
        if (e.op === '-') {
          const operand = this.number(e.operand);
          return { kind: 'binary', type: operand.type, op: '-', left: { kind: 'literal', type: operand.type, raw: 0 }, right: operand };
        }
        break;
      case 'binary':
        if (e.op === '/' || e.op === '%') {
          if (constantOf(e.right)?.value === 0) throw new ScriptError('this divides by zero', e.pos, 'divide-by-zero');
          let left = this.number(e.left);
          let right = this.number(e.right);
          if (right.type === 'fixed') left = toFixed(left);
          else if (e.op === '%' && left.type === 'fixed') right = toFixed(right);
          return { kind: 'binary', type: left.type, op: e.op, left, right };
        }
        if (e.op === '+' || e.op === '-' || e.op === '*') {
          let left = this.number(e.left);
          let right = this.number(e.right);
          // An int times a fixed needs no conversion, which keeps the full range of the int.
          if (e.op !== '*' && left.type !== right.type) {
            left = toFixed(left);
            right = toFixed(right);
          }
          const type = left.type === 'fixed' || right.type === 'fixed' ? 'fixed' : 'int';
          return { kind: 'binary', type, op: e.op, left, right };
        }
        break;
      case 'call':
        if (e.name === 'floor') {
          const operand = this.number(this.args(e, 1)[0]!);
          return operand.type === 'int' ? operand : { kind: 'floor', type: 'int', operand };
        }
        if (e.name === 'random') {
          const [limit] = this.args(e, 1);
          return { kind: 'random', type: 'int', limit: this.valueFor(limit!, 'int', limit!.pos) };
        }
        if (e.name === 'instance_count') {
          const [object] = this.args(e, 1);
          return { kind: 'instance_count', type: 'int', object: this.resourceName(object!, this.scope.project.objects, 'object') };
        }
        if (!isConditionFunction(e.name)) {
          const returns = Object.hasOwn(this.scope.project.scripts, e.name) ? this.scope.project.scripts[e.name]!.returns : undefined;
          if (returns) return { kind: 'call', type: returns, ...this.scriptCall(e) };
          const known = returns === null || FUNCTIONS.includes(e.name);
          const message = known ? `${e.name} does not give a result` : `there is no function or script named '${e.name}'`;
          throw new ScriptError(message, e.pos, 'unknown-function');
        }
        break;
    }
    throw new ScriptError('expected a number, not a true/false condition', e.pos, 'type-mismatch');
  }

  private condition(e: Expr): IrCondition {
    if (e.kind === 'unary' && e.op === '!') return { kind: 'not', operand: this.condition(e.operand) };
    if (e.kind === 'binary') {
      switch (e.op) {
        case '&&':
        case '||':
          return { kind: e.op === '&&' ? 'and' : 'or', left: this.condition(e.left), right: this.condition(e.right) };
        case '==':
        case '!=':
        case '<':
        case '<=':
        case '>':
        case '>=': {
          let left = this.number(e.left);
          let right = this.number(e.right);
          if (left.type !== right.type) {
            left = toFixed(left);
            right = toFixed(right);
          }
          return { kind: 'compare', op: e.op, left, right };
        }
      }
    }
    if (e.kind === 'call' && isConditionFunction(e.name)) {
      if (e.name === 'tile_solid') {
        const [x, y] = this.args(e, 2);
        return { kind: 'tile_solid', x: this.valueFor(x!, 'int', x!.pos), y: this.valueFor(y!, 'int', y!.pos) };
      }
      if (e.name === 'message_ask') return { kind: 'ask', text: this.message(e) };
      if (e.name === 'save_exists') {
        this.args(e, 0);
        return { kind: 'save_exists' };
      }
      const [arg] = this.args(e, 1);
      const button = arg!.kind === 'name' ? BUTTONS[arg!.name] : undefined;
      if (!button) throw new ScriptError('expected a button such as btn_a', arg!.pos, 'script-argument');
      return { kind: 'button', mode: e.name.slice('button_'.length) as 'held' | 'pressed' | 'released', button };
    }
    const value = this.number(e);
    return { kind: 'compare', op: '!=', left: value, right: { kind: 'literal', type: value.type, raw: 0 } };
  }
}

function isConditionFunction(name: string): boolean {
  return CONDITION_FUNCTIONS.includes(name);
}

function toFixed(e: IrExpr): IrExpr {
  if (e.type === 'fixed') return e;
  if (e.kind === 'literal') return { kind: 'literal', type: 'fixed', raw: (e.raw << 8) & 0xffff };
  return { kind: 'to_fixed', type: 'fixed', operand: e };
}

/** Folds literals and negated literals, so -1.5 is one constant. */
function constantOf(e: Expr): { value: number; fixed: boolean } | null {
  if (e.kind === 'number') return { value: e.value, fixed: e.fixed };
  if (e.kind === 'unary' && e.op === '-') {
    const inner = constantOf(e.operand);
    return inner && { value: -inner.value, fixed: inner.fixed };
  }
  return null;
}
