import type { Action, Button, Diagnostic, Project, Variable } from '@bitmaker/format';
import { hasErrors, RESOURCE_FOLDERS } from '@bitmaker/format';
import type { Pos, Stmt } from './ast.ts';
import { Checker, encodeNumber, isReservedName, rangeText, type Scope } from './check.ts';
import type { IrObject, IrScript, IrStmt, Program } from './ir.ts';
import { lowerAction } from './lower.ts';
import { parseScript, ScriptError } from './parser.ts';

export interface CompileResult {
  /** Null when there are errors. */
  program: Program | null;
  diagnostics: Diagnostic[];
}

/** Checks references and logic, and produces the program a target turns into a ROM. */
export function compile(project: Project): CompileResult {
  const diagnostics: Diagnostic[] = [];
  const error = (code: string, where: string, message: string, pos?: Pos) =>
    diagnostics.push({ severity: 'error', code, where, message, ...pos });

  checkReferences(project, error);
  const { scripts, waiting } = compileScripts(project, error);
  const objects = Object.keys(project.objects).map((name) => compileObject(project, name, waiting, error));
  return { program: hasErrors(diagnostics) ? null : { scripts, objects }, diagnostics };
}

/** `waiting` holds the scripts that can wait for the player, themselves or through another script. */
function compileScripts(project: Project, error: Report): { scripts: IrScript[]; waiting: Set<string> } {
  const calls = new Map<string, Set<string>>();
  const waiting = new Set<string>();
  const scripts = Object.entries(project.scripts).map(([name, script]): IrScript => {
    const where = `scripts/${name}.json`;
    const seen = new Set<string>();
    script.parameters.forEach((p, i) => {
      if (seen.has(p.name)) error('duplicate-name', `${where}#parameters[${i}]`, `'${p.name}' is declared twice`);
      if (isReservedName(p.name)) error('reserved-name', `${where}#parameters[${i}]`, `'${p.name}' is a built-in name`);
      seen.add(p.name);
    });
    const checker = new Checker({ project, self: null, other: null, create: false, returns: script.returns, waiting: new Set() }, script.parameters);
    let body: IrStmt[] = [];
    try {
      body = checker.statements(parseScript(script.code));
    } catch (e) {
      if (!(e instanceof ScriptError)) throw e;
      error(e.code, `${where}#code`, e.message, e.pos);
    }
    calls.set(name, checker.calls);
    if (checker.waits) waiting.add(name);
    return { name, returns: script.returns, body };
  });

  for (const name of calls.keys()) {
    const reached = new Set(calls.get(name));
    for (const next of reached) for (const further of calls.get(next)!) reached.add(further);
    if ([...reached].some((next) => waiting.has(next))) waiting.add(name);
    // The console has little memory for unfinished calls, so a script that calls itself could crash the game.
    if (reached.has(name)) error('recursive-script', `scripts/${name}.json#code`, `${name} calls itself, directly or through other scripts; use a loop instead`);
  }
  return { scripts, waiting };
}

type Report = (code: string, where: string, message: string, pos?: Pos) => void;

function checkReferences(project: Project, error: Report): void {
  if (!Object.hasOwn(project.rooms, project.startRoom)) {
    error('unknown-room', 'project.json#startRoom', `there is no room named '${project.startRoom}'`);
  }
  checkVariables(project.globals, 'project.json#globals', error);

  const owners = new Map<string, string>();
  for (const folder of RESOURCE_FOLDERS) {
    for (const name of Object.keys(project[folder])) {
      const where = `${folder}/${name}.json`;
      const owner = owners.get(name);
      if (owner) error('duplicate-name', where, `'${name}' is already used by ${owner}`);
      if (isReservedName(name)) error('reserved-name', where, `'${name}' is a built-in name`);
      owners.set(name, where);
    }
  }

  for (const [name, object] of Object.entries(project.objects)) {
    const where = `objects/${name}.json`;
    if (object.sprite !== null && !Object.hasOwn(project.sprites, object.sprite)) {
      error('unknown-sprite', `${where}#sprite`, `there is no sprite named '${object.sprite}'`);
    }
    checkVariables(object.variables, `${where}#variables`, error);
    const seen = new Set<string>();
    object.events.forEach((event, i) => {
      const key = JSON.stringify({ ...event, actions: undefined });
      if (seen.has(key)) error('duplicate-event', `${where}#events[${i}]`, 'this object already has this event');
      seen.add(key);
    });
  }

  for (const [name, room] of Object.entries(project.rooms)) {
    const where = `rooms/${name}.json`;
    const tileset = Object.hasOwn(project.tilesets, room.tileset) ? project.tilesets[room.tileset] : undefined;
    if (!tileset) error('unknown-tileset', `${where}#tileset`, `there is no tileset named '${room.tileset}'`);
    if (room.tiles.length !== room.height || room.tiles.some((row) => row.length !== room.width)) {
      error('room-size', `${where}#tiles`, `expected ${room.height} rows of ${room.width} blocks`);
    }
    if (tileset && room.tiles.some((row) => row.some((t) => t >= tileset.blocks.length))) {
      error('unknown-block', `${where}#tiles`, `'${room.tileset}' only has ${tileset.blocks.length} blocks`);
    }
    if (room.follow !== null && !Object.hasOwn(project.objects, room.follow)) {
      error('unknown-object', `${where}#follow`, `there is no object named '${room.follow}'`);
    }
    room.instances.forEach((instance, i) => {
      if (!Object.hasOwn(project.objects, instance.object)) {
        error('unknown-object', `${where}#instances[${i}]`, `there is no object named '${instance.object}'`);
      }
    });
  }
}

function checkVariables(variables: Variable[], where: string, error: Report): void {
  const seen = new Set<string>();
  variables.forEach((v, i) => {
    if (seen.has(v.name)) error('duplicate-name', `${where}[${i}]`, `'${v.name}' is declared twice`);
    if (isReservedName(v.name)) error('reserved-name', `${where}[${i}]`, `'${v.name}' is a built-in name`);
    if (encodeNumber(v.initial, v.type) === null) {
      error('number-range', `${where}[${i}].initial`, `${v.initial} does not fit; ${v.type} holds ${rangeText(v.type)}`);
    }
    seen.add(v.name);
  });
}

function compileObject(project: Project, name: string, waiting: ReadonlySet<string>, error: Report): IrObject {
  const object = project.objects[name]!;
  const out: IrObject = { name, create: [], step: [], alarms: [[], []], interact: [], collisions: [] };

  // Slots are reused, so every variable must be set when an instance is created.
  for (const v of object.variables) {
    out.create.push({
      kind: 'set',
      target: { scope: 'self', builtin: false, object: name, name: v.name, type: v.type },
      value: { kind: 'literal', type: v.type === 'fixed' ? 'fixed' : 'int', raw: encodeNumber(v.initial, v.type) ?? 0 },
    });
  }

  const compileBody = (actions: Action[], where: string, other: string | null, create = false): IrStmt[] => {
    const scope: Scope = { project, self: name, other, create, waiting };
    const lowerList = (list: Action[], path: string): Stmt[] =>
      list.flatMap((action, i) => {
        const here = `${path}[${i}]`;
        try {
          const body = lowerAction(action, (nested, branch) => lowerList(nested, `${here}.${branch}`));
          // Check each action by itself so an error points at the action that caused it.
          // Nested actions were already checked and reported by their own call.
          if (!('then' in action)) new Checker(scope).statements(body);
          else new Checker(scope).statements(body.map((s) => (s.kind === 'if' ? { ...s, then: [], else: [] } : s.kind === 'repeat' ? { ...s, body: [] } : s)));
          return body;
        } catch (e) {
          if (!(e instanceof ScriptError)) throw e;
          error(e.code, here, e.message, e.pos);
          return [];
        }
      });
    return new Checker(scope).statements(lowerList(actions, where));
  };

  const steps: IrStmt[] = [];
  object.events.forEach((event, i) => {
    const eventPath = `objects/${name}.json#events[${i}]`;
    const path = `${eventPath}.actions`;
    if (event.on === 'collision') {
      const other = event.with;
      if (!Object.hasOwn(project.objects, other)) {
        error('unknown-object', `${eventPath}.with`, `there is no object named '${other}'`);
        return;
      }
      for (const side of new Set([name, other])) {
        if (project.objects[side]!.sprite === null) {
          error('collision-needs-sprite', eventPath, `'${side}' needs a sprite to take part in collisions`);
        }
      }
      out.collisions.push({ with: other, body: compileBody(event.actions, path, other) });
      return;
    }
    const body = compileBody(event.actions, path, null, event.on === 'create');
    switch (event.on) {
      case 'create':
        out.create.push(...body);
        break;
      case 'step':
        steps.push(...body);
        break;
      case 'alarm':
        out.alarms[event.alarm as 0 | 1].push(...body);
        break;
      case 'interact':
        out.interact.push(...body);
        break;
      default:
        out.step.push(buttonTest(event.on, event.button, body));
    }
  });
  out.step.push(...steps);
  return out;
}

function buttonTest(on: 'button_held' | 'button_pressed' | 'button_released', button: Button, body: IrStmt[]): IrStmt {
  const mode = on.slice('button_'.length) as 'held' | 'pressed' | 'released';
  return { kind: 'if', condition: { kind: 'button', mode, button }, then: body, else: [] };
}
