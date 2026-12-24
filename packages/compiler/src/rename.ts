/** Renames that also update every reference, including names inside script text. */
import type { Action, GameEvent, Project, ResourceFolder, Variable } from '@bitmaker/format';
import type { Expr, Pos, Stmt } from './ast.ts';
import { parseExpression, parseScript, ScriptError } from './parser.ts';
import { renameInMessage } from './text.ts';

export type Rename = { from: string; to: string } & (
  | { kind: ResourceFolder | 'global' }
  | { kind: 'variable'; object: string }
  | { kind: 'parameter'; script: string }
);

type Role = 'sprites' | 'objects' | 'rooms' | 'scripts' | 'songs' | 'sounds' | 'self' | 'other' | 'global';

/** Calls that name a resource, and in which argument. */
const RESOURCE_CALLS: Record<string, { role: Role; at: number }> = {
  room_goto: { role: 'rooms', at: 0 },
  music_play: { role: 'songs', at: 0 },
  sound_play: { role: 'sounds', at: 0 },
  instance_create: { role: 'objects', at: 2 },
  instance_count: { role: 'objects', at: 0 },
  draw_sprite: { role: 'sprites', at: 2 },
};

type Occurrence = { pos: Pos } & ({ role: Role; name: string } | { role: 'text'; raw: string });

function inExpression(e: Expr, out: Occurrence[]): void {
  switch (e.kind) {
    case 'name':
      out.push({ role: e.scope, name: e.name, pos: e.namePos });
      break;
    case 'string':
      out.push({ role: 'text', raw: e.raw, pos: e.pos });
      break;
    case 'unary':
      inExpression(e.operand, out);
      break;
    case 'binary':
      inExpression(e.left, out);
      inExpression(e.right, out);
      break;
    case 'call':
      out.push({ role: 'scripts', name: e.name, pos: e.pos });
      e.args.forEach((arg, i) => {
        const resource = RESOURCE_CALLS[e.name];
        if (resource?.at === i && arg.kind === 'name') out.push({ role: resource.role, name: arg.name, pos: arg.namePos });
        else inExpression(arg, out);
      });
  }
}

function inStatements(body: Stmt[], out: Occurrence[]): void {
  for (const s of body) {
    switch (s.kind) {
      case 'call':
        inExpression(s.call, out);
        break;
      case 'assign':
        inExpression(s.target, out);
        inExpression(s.value, out);
        break;
      case 'var':
        inExpression(s.value, out);
        break;
      case 'return':
        if (s.value) inExpression(s.value, out);
        break;
      case 'block':
        inStatements(s.body, out);
        break;
      case 'if':
        inExpression(s.condition, out);
        inStatements(s.then, out);
        inStatements(s.else, out);
        break;
      case 'while':
        inExpression(s.condition, out);
        inStatements(s.step, out);
        inStatements(s.body, out);
        break;
      case 'repeat':
        inExpression(s.times, out);
        inStatements(s.body, out);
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
  const inText = (text: string) => (role === 'self' || role === 'global' ? renameInMessage(text, role, from, to) : text);
  const hits = found.flatMap((o) => {
    if (o.role === 'text') return [{ pos: o.pos, old: o.raw, now: inText(o.raw) }];
    return o.role === role && o.name === from ? [{ pos: o.pos, old: from, now: to }] : [];
  });
  // Work backwards so earlier columns stay valid.
  for (const { pos, old, now } of hits.sort((a, b) => b.pos.line - a.pos.line || b.pos.column - a.pos.column)) {
    const line = lines[pos.line - 1]!;
    const start = pos.column - 1;
    lines[pos.line - 1] = line.slice(0, start) + now + line.slice(start + old.length);
  }
  return lines.join('\n');
}

function renameInAction(action: Action, role: Role, from: string, to: string): Action {
  const expression = (text: string) => renameInText(text, 'expression', role, from, to);
  const text = (value: string) => (role === 'self' || role === 'global' ? renameInMessage(value, role, from, to) : value);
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
    case 'repeat':
      return { ...action, times: expression(action.times), then: list(action.then) };
    case 'call_script':
      return { ...action, script: resource(action.script, 'scripts'), args: action.args.map(expression) };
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
    case 'show_message':
      return { ...action, text: text(action.text) };
    case 'ask':
      return { ...action, text: text(action.text), then: list(action.then), ...(action.else && { else: list(action.else) }) };
    case 'draw_text':
      return { ...action, x: expression(action.x), y: expression(action.y) };
    case 'draw_number':
      return { ...action, value: expression(action.value), x: expression(action.x), y: expression(action.y) };
    case 'draw_sprite':
      return {
        ...action,
        sprite: resource(action.sprite, 'sprites'),
        image: expression(action.image),
        x: expression(action.x),
        y: expression(action.y),
      };
    case 'set_flip':
    case 'interact':
    case 'save_game':
    case 'load_game':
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

  // Scripts can name anything except an object's own variables.
  const inScripts = (role: Role) => mapValues(project.scripts, (s) => ({ ...s, code: renameInText(s.code, 'script', role, from, to) }));

  switch (rename.kind) {
    case 'sprites':
      return {
        ...project,
        sprites: renameKey(project.sprites, from, to),
        scripts: inScripts('sprites'),
        objects: mapValues(inEvents(() => 'sprites'), (o) => (o.sprite === from ? { ...o, sprite: to } : o)),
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
        scripts: inScripts('rooms'),
        objects: inEvents(() => 'rooms'),
      };
    case 'songs':
      return { ...project, songs: renameKey(project.songs, from, to), scripts: inScripts('songs'), objects: inEvents(() => 'songs') };
    case 'sounds':
      return { ...project, sounds: renameKey(project.sounds, from, to), scripts: inScripts('sounds'), objects: inEvents(() => 'sounds') };
    case 'scripts':
      return { ...project, scripts: renameKey(inScripts('scripts'), from, to), objects: inEvents(() => 'scripts') };
    case 'parameter':
      return {
        ...project,
        scripts: mapValues(project.scripts, (s, name) =>
          name === rename.script
            ? { ...s, parameters: s.parameters.map((p) => (p.name === from ? { ...p, name: to } : p)), code: renameInText(s.code, 'script', 'self', from, to) }
            : s,
        ),
      };
    case 'objects': {
      const objects = mapValues(inEvents(() => 'objects'), (o) => ({
        ...o,
        events: o.events.map((e) => (e.on === 'collision' && e.with === from ? { ...e, with: to } : e)),
      }));
      return {
        ...project,
        objects: renameKey(objects, from, to),
        scripts: inScripts('objects'),
        rooms: mapValues(project.rooms, (r) => ({
          ...r,
          follow: r.follow === from ? to : r.follow,
          instances: r.instances.map((i) => (i.object === from ? { ...i, object: to } : i)),
        })),
      };
    }
    case 'global':
      return { ...project, globals: renameVariable(project.globals, from, to), scripts: inScripts('global'), objects: inEvents(() => 'global') };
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
