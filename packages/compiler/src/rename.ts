/** Renames that also update every reference, including names inside script text. */
import type { Action, GameEvent, Project, ResourceFolder, Variable } from '@bitmaker/format';
import type { Expr, Pos, Stmt } from './ast.ts';
import { parseExpression, parseScript, ScriptError } from './parser.ts';

export type Rename = { from: string; to: string } & (
  | { kind: ResourceFolder | 'global' }
  | { kind: 'variable'; object: string }
);

type Role = 'objects' | 'rooms' | 'songs' | 'sounds' | 'self' | 'other' | 'global';

/** Calls whose first argument names a resource. */
const RESOURCE_CALLS: Record<string, Role> = { room_goto: 'rooms', music_play: 'songs', sound_play: 'sounds' };

interface Occurrence {
  role: Role;
  name: string;
  pos: Pos;
}

function inExpression(e: Expr, out: Occurrence[]): void {
  switch (e.kind) {
    case 'name':
      out.push({ role: e.scope, name: e.name, pos: e.namePos });
      break;
    case 'unary':
      inExpression(e.operand, out);
      break;
    case 'binary':
      inExpression(e.left, out);
      inExpression(e.right, out);
      break;
    case 'call':
      e.args.forEach((arg, i) => {
        const role = e.name === 'instance_create' && i === 2 ? 'objects' : (RESOURCE_CALLS[e.name] ?? null);
        if (role && arg.kind === 'name') out.push({ role, name: arg.name, pos: arg.namePos });
        else inExpression(arg, out);
      });
  }
}

function inStatements(body: Stmt[], out: Occurrence[]): void {
  for (const s of body) {
    if (s.kind === 'call') inExpression(s.call, out);
    else if (s.kind === 'assign') {
      inExpression(s.target, out);
      inExpression(s.value, out);
    } else {
      inExpression(s.condition, out);
      inStatements(s.then, out);
      inStatements(s.else, out);
    }
  }
}

/** Text that does not parse is returned unchanged; the user already sees an error for it. */
function renameInText(source: string, kind: 'script' | 'expression', role: Role, from: string, to: string): string {
  const found: Occurrence[] = [];
  try {
    if (kind === 'script') inStatements(parseScript(source), found);
    else inExpression(parseExpression(source), found);
  } catch (e) {
    if (e instanceof ScriptError) return source;
    throw e;
  }
  const lines = source.split('\n');
  const hits = found.filter((o) => o.role === role && o.name === from);
  // Work backwards so earlier columns stay valid.
  for (const { pos } of hits.sort((a, b) => b.pos.line - a.pos.line || b.pos.column - a.pos.column)) {
    const line = lines[pos.line - 1]!;
    const start = pos.column - 1;
    lines[pos.line - 1] = line.slice(0, start) + to + line.slice(start + from.length);
  }
  return lines.join('\n');
}

function renameInAction(action: Action, role: Role, from: string, to: string): Action {
  const expression = (text: string) => renameInText(text, 'expression', role, from, to);
  const list = (actions: Action[]) => actions.map((a) => renameInAction(a, role, from, to));
  const resource = (name: string, kind: Role) => (kind === role && name === from ? to : name);
  switch (action.do) {
    case 'set_variable':
      return { ...action, variable: expression(action.variable), value: expression(action.value) };
    case 'if':
      return {
        ...action,
        condition: expression(action.condition),
        then: list(action.then),
        ...(action.else && { else: list(action.else) }),
      };
    case 'script':
      return { ...action, code: renameInText(action.code, 'script', role, from, to) };
    case 'set_motion':
      return { ...action, hspeed: expression(action.hspeed), vspeed: expression(action.vspeed) };
    case 'create_instance':
      return {
        ...action,
        object: resource(action.object, 'objects'),
        x: expression(action.x),
        y: expression(action.y),
      };
    case 'set_alarm':
      return { ...action, frames: expression(action.frames) };
    case 'goto_room':
      return { ...action, room: resource(action.room, 'rooms') };
    case 'play_music':
      return { ...action, song: resource(action.song, 'songs') };
    case 'play_sound':
      return { ...action, sound: resource(action.sound, 'sounds') };
    case 'destroy_instance':
    case 'stop_music':
    case 'grid_move':
      return action;
  }
}

const mapValues = <T>(record: Record<string, T>, f: (value: T, key: string) => T): Record<string, T> =>
  Object.fromEntries(Object.entries(record).map(([k, v]) => [k, f(v, k)]));

function renameKey<T>(record: Record<string, T>, from: string, to: string): Record<string, T> {
  const entries = Object.entries(record).map(([k, v]): [string, T] => [k === from ? to : k, v]);
  return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
}

const renameVariable = (list: Variable[], from: string, to: string) =>
  list.map((v) => (v.name === from ? { ...v, name: to } : v));

export function renameInProject(project: Project, rename: Rename): Project {
  const { from, to } = rename;
  const inEvents = (roleFor: (event: GameEvent, object: string) => Role | null) =>
    mapValues(project.objects, (object, name) => ({
      ...object,
      events: object.events.map((event) => {
        const role = roleFor(event, name);
        if (!role) return event;
        return { ...event, actions: event.actions.map((a) => renameInAction(a, role, from, to)) };
      }),
    }));

  switch (rename.kind) {
    case 'sprites':
      return {
        ...project,
        sprites: renameKey(project.sprites, from, to),
        objects: mapValues(project.objects, (o) => (o.sprite === from ? { ...o, sprite: to } : o)),
      };
    case 'tilesets':
      return {
        ...project,
        tilesets: renameKey(project.tilesets, from, to),
        rooms: mapValues(project.rooms, (r) => (r.tileset === from ? { ...r, tileset: to } : r)),
      };
    case 'rooms':
      return {
        ...project,
        startRoom: project.startRoom === from ? to : project.startRoom,
        rooms: renameKey(project.rooms, from, to),
        objects: inEvents(() => 'rooms'),
      };
    case 'songs':
      return { ...project, songs: renameKey(project.songs, from, to), objects: inEvents(() => 'songs') };
    case 'sounds':
      return { ...project, sounds: renameKey(project.sounds, from, to), objects: inEvents(() => 'sounds') };
    case 'objects': {
      const objects = mapValues(inEvents(() => 'objects'), (o) => ({
        ...o,
        events: o.events.map((e) => (e.on === 'collision' && e.with === from ? { ...e, with: to } : e)),
      }));
      return {
        ...project,
        objects: renameKey(objects, from, to),
        rooms: mapValues(project.rooms, (r) => ({
          ...r,
          follow: r.follow === from ? to : r.follow,
          instances: r.instances.map((i) => (i.object === from ? { ...i, object: to } : i)),
        })),
      };
    }
    case 'global':
      return { ...project, globals: renameVariable(project.globals, from, to), objects: inEvents(() => 'global') };
    case 'variable': {
      const { object } = rename;
      const own = inEvents((_, name) => (name === object ? 'self' : null));
      // An object can collide with itself, so `other.` is a second pass.
      const both = mapValues(own, (o) => ({
        ...o,
        events: o.events.map((e) =>
          e.on === 'collision' && e.with === object
            ? { ...e, actions: e.actions.map((a) => renameInAction(a, 'other', from, to)) }
            : e,
        ),
      }));
      return {
        ...project,
        objects: mapValues(both, (o, name) =>
          name === object ? { ...o, variables: renameVariable(o.variables, from, to) } : o,
        ),
      };
    }
  }
}
