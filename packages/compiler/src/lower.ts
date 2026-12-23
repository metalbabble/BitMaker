/** Turns editor actions into the same syntax tree that scripts parse to. */
import type { Action } from '@bitmaker/format';
import type { Expr, Pos, Stmt } from './ast.ts';
import { parseExpression, parseScript, ScriptError } from './parser.ts';

const START: Pos = { line: 1, column: 1 };
const name = (text: string): Expr => ({ kind: 'name', scope: 'self', name: text, pos: START, namePos: START });
const number = (value: number): Expr => ({ kind: 'number', value, fixed: false, pos: START });
const text = (value: string): Expr => ({ kind: 'string', value, raw: '', pos: START });
const call = (fn: string, ...args: Expr[]): Stmt => ({
  kind: 'call',
  call: { kind: 'call', name: fn, args, pos: START },
  pos: START,
});

function assign(variable: string, op: '=' | '+=', value: string): Stmt {
  const target = parseExpression(variable);
  if (target.kind !== 'name') throw new ScriptError(`'${variable}' is not a variable`, START);
  return { kind: 'assign', target, op, value: parseExpression(value), pos: START };
}

/** `nested` lowers child actions, so the caller can attach positions to them. */
export function lowerAction(action: Action, nested: (actions: Action[], branch: 'then' | 'else') => Stmt[]): Stmt[] {
  switch (action.do) {
    case 'set_variable':
      return [assign(action.variable, action.relative ? '+=' : '=', action.value)];
    case 'if':
      return [
        {
          kind: 'if',
          condition: parseExpression(action.condition),
          then: nested(action.then, 'then'),
          else: nested(action.else ?? [], 'else'),
          pos: START,
        },
      ];
    case 'ask':
      return [
        {
          kind: 'if',
          condition: { kind: 'call', name: 'message_ask', args: [text(action.text)], pos: START },
          then: nested(action.then, 'then'),
          else: nested(action.else ?? [], 'else'),
          pos: START,
        },
      ];
    case 'repeat':
      return [{ kind: 'repeat', times: parseExpression(action.times), body: nested(action.then, 'then'), pos: START }];
    // A block, so its local variables end with the action.
    case 'script':
      return [{ kind: 'block', body: parseScript(action.code), pos: START }];
    case 'call_script':
      return [call(action.script, ...action.args.map(parseExpression))];
    case 'set_flip':
      return [assign('flip_x', '=', action.horizontal ? '1' : '0'), assign('flip_y', '=', action.vertical ? '1' : '0')];
    case 'set_motion':
      return [assign('hspeed', '=', action.hspeed), assign('vspeed', '=', action.vspeed)];
    case 'grid_move':
      return [call('grid_move', name(`dir_${action.direction}`), number(action.speed))];
    case 'create_instance':
      return [call('instance_create', parseExpression(action.x), parseExpression(action.y), name(action.object))];
    case 'destroy_instance':
      return [action.target === 'other' ? call('instance_destroy', name('other')) : call('instance_destroy')];
    case 'set_alarm':
      return [call('alarm_set', number(action.alarm), parseExpression(action.frames))];
    case 'goto_room':
      return [call('room_goto', name(action.room))];
    case 'play_music':
      return [call('music_play', name(action.song))];
    case 'stop_music':
      return [call('music_stop')];
    case 'play_sound':
      return [call('sound_play', name(action.sound))];
    case 'show_message':
      return [call('message_show', text(action.text))];
    case 'draw_text':
      return [call('draw_text', parseExpression(action.x), parseExpression(action.y), text(action.text))];
    case 'draw_number':
      return [call('draw_number', ...[action.x, action.y, action.value].map(parseExpression))];
    case 'draw_sprite': {
      const [x, y, image] = [action.x, action.y, action.image].map(parseExpression) as [Expr, Expr, Expr];
      return [call('draw_sprite', x, y, name(action.sprite), image)];
    }
    case 'interact':
      return [call('interact')];
    case 'save_game':
      return [call('game_save')];
    case 'load_game':
      return [call('game_load')];
  }
}
