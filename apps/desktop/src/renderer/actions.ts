/** How each action looks in the editor. The form is generated from `fields`. */
import type { Action, Project } from '@bitmaker/format';

export type FieldKind = 'expression' | 'condition' | 'variable' | 'code' | 'object' | 'room' | 'song' | 'sound' | 'sprite' | 'text' | 'message' | 'script' | 'flag' | 'alarm' | 'target' | 'direction' | 'speed';

export interface ActionInfo<A extends Action = Action> {
  title: string;
  hint: string;
  group: (typeof ACTION_GROUPS)[number];
  create(project: Project): A;
  fields: { key: Exclude<keyof A & string, 'do' | 'then' | 'else'>; label: string; kind: FieldKind }[];
}

const first = (record: Record<string, unknown>) => Object.keys(record)[0] ?? '';

export const ACTIONS: { [K in Action['do']]: ActionInfo<Extract<Action, { do: K }>> } = {
  set_motion: {
    title: 'Set speed',
    hint: 'Pixels per frame. Negative is left or up.',
    group: 'Motion',
    create: () => ({ do: 'set_motion', hspeed: '0', vspeed: '0' }),
    fields: [
      { key: 'hspeed', label: 'Horizontal', kind: 'expression' },
      { key: 'vspeed', label: 'Vertical', kind: 'expression' },
    ],
  },
  grid_move: {
    title: 'Move one block',
    hint: 'Walks 16 pixels, as in a role-playing game. Ignored while a step is under way.',
    group: 'Motion',
    create: () => ({ do: 'grid_move', direction: 'right', speed: 1 }),
    fields: [
      { key: 'direction', label: 'Direction', kind: 'direction' },
      { key: 'speed', label: 'Speed', kind: 'speed' },
    ],
  },
  create_instance: {
    title: 'Create instance',
    hint: 'Adds an object to the room.',
    group: 'Instances',
    create: (p) => ({ do: 'create_instance', object: first(p.objects), x: 'x', y: 'y' }),
    fields: [
      { key: 'object', label: 'Object', kind: 'object' },
      { key: 'x', label: 'X', kind: 'expression' },
      { key: 'y', label: 'Y', kind: 'expression' },
    ],
  },
  destroy_instance: {
    title: 'Destroy instance',
    hint: 'Removes this instance, or the other one in a collision.',
    group: 'Instances',
    create: () => ({ do: 'destroy_instance', target: 'self' }),
    fields: [{ key: 'target', label: 'Which', kind: 'target' }],
  },
  set_variable: {
    title: 'Set variable',
    hint: 'Changes a variable. Tick "add" to add to it.',
    group: 'Logic',
    create: (p) => ({ do: 'set_variable', variable: p.globals[0] ? `global.${p.globals[0].name}` : 'x', value: '0' }),
    fields: [
      { key: 'variable', label: 'Variable', kind: 'variable' },
      { key: 'value', label: 'Value', kind: 'expression' },
      { key: 'relative', label: 'Add', kind: 'flag' },
    ],
  },
  if: {
    title: 'If',
    hint: 'Runs the actions inside only when the condition is true.',
    group: 'Logic',
    create: () => ({ do: 'if', condition: 'x > 0', then: [] }),
    fields: [{ key: 'condition', label: 'Condition', kind: 'condition' }],
  },
  repeat: {
    title: 'Repeat',
    hint: 'Runs the actions inside several times, all in the same frame.',
    group: 'Logic',
    create: () => ({ do: 'repeat', times: '3', then: [] }),
    fields: [{ key: 'times', label: 'Times', kind: 'expression' }],
  },
  call_script: {
    title: 'Call script',
    hint: 'Runs one of the project’s scripts, which several objects can share.',
    group: 'Logic',
    create: (p) => ({ do: 'call_script', script: first(p.scripts), args: (Object.values(p.scripts)[0]?.parameters ?? []).map(() => '0') }),
    fields: [{ key: 'script', label: 'Script', kind: 'script' }],
  },
  set_flip: {
    title: 'Flip sprite',
    hint: 'Mirrors the sprite, or turns it back when neither is ticked. Draw one direction and flip it for the other.',
    group: 'Motion',
    create: () => ({ do: 'set_flip', horizontal: true }),
    fields: [
      { key: 'horizontal', label: 'Left to right', kind: 'flag' },
      { key: 'vertical', label: 'Upside down', kind: 'flag' },
    ],
  },
  set_alarm: {
    title: 'Set alarm',
    hint: 'Runs the alarm event later. 60 frames is one second; 0 cancels.',
    group: 'Logic',
    create: () => ({ do: 'set_alarm', alarm: 0, frames: '60' }),
    fields: [
      { key: 'alarm', label: 'Alarm', kind: 'alarm' },
      { key: 'frames', label: 'Frames', kind: 'expression' },
    ],
  },
  script: {
    title: 'Run script',
    hint: 'Write BitScript for anything the other actions cannot do.',
    group: 'Logic',
    create: () => ({ do: 'script', code: '' }),
    fields: [{ key: 'code', label: 'Script', kind: 'code' }],
  },
  show_message: {
    title: 'Show message',
    hint: 'Opens a text box and waits for A. {global.name} shows a variable.',
    group: 'Text',
    create: () => ({ do: 'show_message', text: 'Hello!' }),
    fields: [{ key: 'text', label: 'Message', kind: 'message' }],
  },
  ask: {
    title: 'Ask yes or no',
    hint: 'Shows a message with Yes and No. Runs the actions inside for Yes.',
    group: 'Text',
    create: () => ({ do: 'ask', text: 'Are you sure?', then: [] }),
    fields: [{ key: 'text', label: 'Question', kind: 'message' }],
  },
  draw_text: {
    title: 'Draw text',
    hint: 'Shows words at a place on the screen for one frame. Use it in a step event.',
    group: 'Text',
    create: () => ({ do: 'draw_text', text: 'SCORE', x: '16', y: '16' }),
    fields: [
      { key: 'text', label: 'Text', kind: 'text' },
      { key: 'x', label: 'Screen X', kind: 'expression' },
      { key: 'y', label: 'Screen Y', kind: 'expression' },
    ],
  },
  draw_number: {
    title: 'Draw number',
    hint: 'Shows a number at a place on the screen for one frame. Use it in a step event.',
    group: 'Text',
    create: (p) => ({ do: 'draw_number', value: p.globals[0] ? `global.${p.globals[0].name}` : '0', x: '16', y: '24' }),
    fields: [
      { key: 'value', label: 'Number', kind: 'expression' },
      { key: 'x', label: 'Screen X', kind: 'expression' },
      { key: 'y', label: 'Screen Y', kind: 'expression' },
    ],
  },
  draw_sprite: {
    title: 'Draw sprite',
    hint: 'Shows a sprite at a place on the screen for one frame, such as a heart. Use it in a step event.',
    group: 'Text',
    create: (p) => ({ do: 'draw_sprite', sprite: first(p.sprites), image: '0', x: '16', y: '16' }),
    fields: [
      { key: 'sprite', label: 'Sprite', kind: 'sprite' },
      { key: 'image', label: 'Image', kind: 'expression' },
      { key: 'x', label: 'Screen X', kind: 'expression' },
      { key: 'y', label: 'Screen Y', kind: 'expression' },
    ],
  },
  interact: {
    title: 'Interact ahead',
    hint: 'Runs the Interact event of whatever is one block ahead, such as someone to talk to.',
    group: 'Instances',
    create: () => ({ do: 'interact' }),
    fields: [],
  },
  save_game: {
    title: 'Save game',
    hint: 'Keeps the global variables and the room when the power is off.',
    group: 'Game',
    create: () => ({ do: 'save_game' }),
    fields: [],
  },
  load_game: {
    title: 'Load game',
    hint: 'Brings back the last save. Does nothing without one; test for that with save_exists().',
    group: 'Game',
    create: () => ({ do: 'load_game' }),
    fields: [],
  },
  goto_room: {
    title: 'Go to room',
    hint: 'Changes room on the next frame. Choose this room to restart it.',
    group: 'Game',
    create: (p) => ({ do: 'goto_room', room: first(p.rooms) }),
    fields: [{ key: 'room', label: 'Room', kind: 'room' }],
  },
  play_music: {
    title: 'Play music',
    hint: 'Starts a song. Does nothing if that song is already playing.',
    group: 'Sound',
    create: (p) => ({ do: 'play_music', song: first(p.songs) }),
    fields: [{ key: 'song', label: 'Song', kind: 'song' }],
  },
  stop_music: {
    title: 'Stop music',
    hint: 'Silences the song that is playing.',
    group: 'Sound',
    create: () => ({ do: 'stop_music' }),
    fields: [],
  },
  play_sound: {
    title: 'Play sound',
    hint: 'Plays a sound effect over the music.',
    group: 'Sound',
    create: (p) => ({ do: 'play_sound', sound: first(p.sounds) }),
    fields: [{ key: 'sound', label: 'Sound', kind: 'sound' }],
  },
};

export const ACTION_GROUPS = ['Motion', 'Instances', 'Logic', 'Text', 'Game', 'Sound'] as const;
export const infoFor = (kind: Action['do']) => ACTIONS[kind] as unknown as ActionInfo;
