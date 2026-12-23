import { resizeRoom, setCamera, setTiles } from '../apps/desktop/src/renderer/rooms.ts';
import { beforeEach, expect, test } from 'vitest';
import type { Action } from '@bitmaker/format';
import { checkForNes } from '@bitmaker/target-nes';
import { insertAction, moveAction, removeAction, type Path } from '../apps/desktop/src/renderer/actionTree.ts';
import { ACTIONS } from '../apps/desktop/src/renderer/actions.ts';
import { addResource, newProject } from '../apps/desktop/src/renderer/defaults.ts';
import { clearRect, copyRect, floodArea, line, paste, resize, setPixels, shift } from '../apps/desktop/src/renderer/pixels.ts';
import { editResource, Store, store } from '../apps/desktop/src/renderer/store.ts';

test('a new project, and every kind of new resource, builds cleanly', () => {
  let p = newProject('Test');
  expect(checkForNes(p).diagnostics).toEqual([]);
  p = addResource(p, 'sprites', 'spr_a');
  p = addResource(p, 'tilesets', 'ts_a');
  p = addResource(p, 'objects', 'obj_a');
  p = addResource(p, 'rooms', 'room_a');
  const actions = Object.values(ACTIONS).map((info) => info.create(p) as Action);
  p.objects['obj_a'] = { ...p.objects['obj_a']!, events: [{ on: 'step', actions }] };
  expect(checkForNes(p).diagnostics).toEqual([]);
});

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
    .map((a) => (a.do === 'script' ? a.code : a.do === 'if' ? `[${show(a.then)}|${show(a.else ?? [])}]` : a.do))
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
