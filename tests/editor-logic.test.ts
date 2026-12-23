import { resizeRoom, setCamera, setTiles } from '../apps/desktop/src/renderer/rooms.ts';
import { beforeEach, expect, test } from 'vitest';
import type { Action } from '@bitmaker/format';
import { checkForNes } from '@bitmaker/target-nes';
import { insertAction, moveAction, removeAction, type Path } from '../apps/desktop/src/renderer/actionTree.ts';
import { ACTIONS } from '../apps/desktop/src/renderer/actions.ts';
import { addResource, newProject, putResource } from '../apps/desktop/src/renderer/defaults.ts';
import { clearRect, copyRect, floodArea, line, paste, resize, setPixels, shift } from '../apps/desktop/src/renderer/pixels.ts';
import { songFromText, songName } from '../apps/desktop/src/renderer/songs.ts';
import { drawLine, noteName, PRESETS, setChannel, setLength } from '../apps/desktop/src/renderer/sounds.ts';
import { compose } from './compose.ts';
import { editResource, Store, store } from '../apps/desktop/src/renderer/store.ts';

test('a new project, and every kind of new resource, builds cleanly', () => {
  let p = newProject('Test');
  expect(checkForNes(p).diagnostics).toEqual([]);
  p = addResource(p, 'sprites', 'spr_a');
  p = addResource(p, 'scripts', 'scr_a');
  p = addResource(p, 'tilesets', 'ts_a');
  p = addResource(p, 'objects', 'obj_a');
  p = addResource(p, 'rooms', 'room_a');
  p = addResource(p, 'sounds', 'snd_a');
  p = putResource(p, 'songs', 'song_a', songFromText(compose({ title: 'A', instruments: [{ volume: [9] }], parts: [['C4:9', 0]] }).source.join('\r\n')));
  const actions = Object.values(ACTIONS).map((info) => info.create(p) as Action);
  p.objects['obj_a'] = { ...p.objects['obj_a']!, events: [{ on: 'step', actions }] };
  expect(checkForNes(p).diagnostics).toEqual([]);
});

const repeat = (then: Action[]): Action => ({ do: 'repeat', times: '3', then });
const say = (code: string): Action => ({ do: 'script', code });
const when = (then: Action[], otherwise?: Action[]): Action => ({
  do: 'if',
  condition: 'x > 0',
  then,
  ...(otherwise && { else: otherwise }),
});
/** Shows a tree compactly: a[b c|d] */
const show = (list: Action[]): string =>
  list
    .map((a) => (a.do === 'script' ? a.code : a.do === 'if' ? `[${show(a.then)}|${show(a.else ?? [])}]` : a.do === 'repeat' ? `(${show(a.then)})` : a.do))
    .join(' ');

const tree = [say('a'), when([say('b'), say('c')], [say('d')]), say('e')];
test.each<[Path, Path, string]>([
  [[0], [3], '[b c|d] e a'],
  [[2], [0], 'e a [b c|d]'],
  [[0], [1], 'a [b c|d] e'],
  [[0], [1, 'then', 1], '[b a c|d] e'],
  [[1, 'then', 0], [1, 'then', 2], 'a [c b|d] e'],
  [[1, 'then', 1], [1, 'else', 0], 'a [b|c d] e'],
  [[1, 'else', 0], [0], 'd a [b c|] e'],
  [[1], [1, 'then', 0], 'a [b c|d] e'],
])('moving action %j to %j', (from, to, expected) => {
  expect(show(moveAction(tree, from, to))).toBe(expected);
});

test('inserting and removing nested actions', () => {
  expect(show(insertAction([when([])], [0, 'else', 0], say('n')))).toBe('[|n]');
  expect(show(removeAction(tree, [1, 'then', 0]))).toBe('a [c|d] e');
  expect(show(moveAction([say('a'), repeat([say('b'), say('c')])], [0], [1, 'then', 1]))).toBe('(b a c)');
});

test('pixel operations', () => {
  const rows = ['0000', '0110', '0110', '0000'];
  expect(floodArea((x, y) => rows[y]![x], 4, 4, 1, 1)).toHaveLength(4);
  expect(floodArea((x, y) => rows[y]![x], 4, 4, 0, 0)).toHaveLength(12);
  expect(line(0, 0, 3, 1)).toHaveLength(4);
  expect(setPixels(['00'], [[1, 0], [9, 9]], 3)).toEqual(['03']);
  const piece = copyRect(rows, { x: 1, y: 1, w: 2, h: 2 });
  expect(paste(clearRect(rows, { x: 1, y: 1, w: 2, h: 2 }), piece, 3, 3)).toEqual(['0000', '0000', '0000', '0001']);
  expect(shift(['10', '00'], -1, 1)).toEqual(['00', '01']);
  expect(resize(['12', '30'], 3, 1)).toEqual(['120']);
});

beforeEach(() => store.load('/x', newProject('Test'), true));

test('undo and redo restore exact projects, and typing is one step', () => {
  const start = store.get()!.project;
  const type = (name: string) => store.edit('Rename game', (p) => ({ ...p, name }), 'name');
  type('A');
  type('Ab');
  store.edit('Backdrop', (p) => ({ ...p, palettes: { ...p.palettes, backdrop: 1 } }));
  const end = store.get()!.project;
  expect(store.get()!.past).toHaveLength(2);
  store.undo();
  expect(store.get()!.project.name).toBe('Ab');
  store.undo();
  expect(store.get()!.project).toBe(start);
  expect(store.get()!.project).toBe(store.get()!.saved);
  store.redo();
  store.redo();
  expect(store.get()!.project).toBe(end);
});

test('an edit that changes nothing is not a step', () => {
  editResource('rooms', 'room_start', 'Nothing', (r) => r);
  expect(store.get()!.past).toHaveLength(0);
});

test('tabs follow renames, deletes and undo', () => {
  store.rename({ kind: 'rooms', from: 'room_start', to: 'room_b' });
  expect(store.get()!.active).toBe('rooms/room_b');
  expect(store.get()!.project.startRoom).toBe('room_b');
  store.undo();
  expect(store.get()!.tabs).toEqual([]);
  store.openTab({ kind: 'tilesets', name: 'ts_start' });
  store.removeResource('tilesets', 'ts_start');
  expect(store.get()!.tabs).toEqual([]);
  expect(new Store().get()).toBeNull();
});

test('changing camera gives a legal size and something to follow, and cutting a room drops what falls outside', () => {
  let p = addResource(newProject('Test'), 'objects', 'obj_rock');
  p = addResource(p, 'objects', 'obj_hero');
  p.objects['obj_hero']!.events = [{ on: 'button_held', button: 'left', actions: [] }];
  const room = {
    ...p.rooms['room_start']!,
    instances: [
      { object: 'obj_rock', x: 0, y: 0 },
      { object: 'obj_hero', x: 32, y: 32 },
    ],
  };
  for (const camera of ['horizontal', 'vertical', 'grid'] as const) {
    const next = setCamera(p, room, camera);
    expect(next.follow).toBe('obj_hero');
    expect(checkForNes({ ...p, rooms: { room_start: next } }).diagnostics, camera).toEqual([]);
    expect(setCamera(p, next, 'fixed')).toEqual(room);
  }
  const wide = resizeRoom({ ...room, tiles: setTiles(room.tiles, [[3, 2]], 1) }, 40, 20);
  expect(wide.tiles).toHaveLength(20);
  expect(wide.tiles[2]!.slice(2, 5)).toEqual([0, 1, 0]);
  expect(resizeRoom(wide, 40, 2).instances).toEqual([room.instances[0]]);
});

test('every sound preset is one the console can play, on either channel and at any length', () => {
  for (const { name, sound } of PRESETS) {
    const p = newProject('Test');
    const other = setChannel(sound, sound.channel === 'pulse' ? 'noise' : 'pulse');
    p.sounds = { snd_a: sound, snd_b: other, snd_c: setLength(sound, 120), snd_d: setLength(sound, 1) };
    expect(checkForNes(p).diagnostics, name).toEqual([]);
  }
});

test('drawing a sound fills in the frames between two points', () => {
  const flat = [0, 0, 0, 0, 0];
  expect(drawLine(flat, { frame: 1, value: 2 }, { frame: 3, value: 6 })).toEqual([0, 2, 4, 6, 0]);
  expect(drawLine(flat, { frame: 3, value: 6 }, { frame: 1, value: 2 })).toEqual([0, 2, 4, 6, 0]);
  expect(drawLine(flat, { frame: 2, value: 0 }, { frame: 2, value: 0 })).toBe(flat);
  expect([60, 69, 33].map(noteName)).toEqual(['C4', 'A4', 'A1']);
});

test('imported songs get usable names, and other files are refused', () => {
  expect(songName('Level 1 (final).s', [])).toBe('song_level_1_final');
  expect(songName('song_boss.s', ['song_boss'])).toBe('song_boss_1');
  expect(songName('曲.s', [])).toBe('song_new');
  expect(() => songFromText('int main() {}')).toThrow(/FamiStudio/);
});

test('renaming songs and sounds updates actions and scripts', () => {
  const s = new Store();
  let p = addResource(addResource(newProject('Test'), 'sounds', 'snd_a'), 'objects', 'obj_a');
  p = putResource(p, 'songs', 'song_a', compose({ title: 'A', instruments: [{ volume: [9] }], parts: [['C4:9', 0]] }));
  p = addResource(p, 'sprites', 'spr_a');
  const actions: Action[] = [{ do: 'play_music', song: 'song_a' }, { do: 'play_sound', sound: 'snd_a' }, say('music_play(song_a); sound_play(snd_a);')];
  p.objects['obj_a'] = { ...p.objects['obj_a']!, events: [{ on: 'create', actions }] };
  s.load('/x', p, true);
  s.rename({ kind: 'songs', from: 'song_a', to: 'song_b' });
  s.rename({ kind: 'sounds', from: 'snd_a', to: 'snd_b' });
  const after = s.get()!.project;
  expect(after.objects['obj_a']!.events[0]!.actions).toEqual([
    { do: 'play_music', song: 'song_b' },
    { do: 'play_sound', sound: 'snd_b' },
    say('music_play(song_b); sound_play(snd_b);'),
  ]);
  expect(checkForNes(after).diagnostics).toEqual([]);
});
