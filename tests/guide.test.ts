/** The guide in docs/guide is read by beginners, who cannot tell a mistake in it from one of their own. */
import { access, readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import type { HeadlessNes } from '@bitmaker/emulator';
import type { GameEvent, Project } from '@bitmaker/format';
import { compile } from '@bitmaker/compiler';
import { slug, toHtml } from '../apps/desktop/scripts/guide.ts';
import { newProject } from '../apps/desktop/src/renderer/defaults.ts';
import { boot, object, slotsOf } from './helpers.ts';

const GUIDE = fileURLToPath(new URL('../docs/guide/', import.meta.url));
const read = (page: string) => readFile(`${GUIDE}${page}.md`, 'utf8');
const pages = (await readdir(GUIDE)).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));

/** Code blocks, with what follows ``` on the first line: `obj_hero step`, for example. */
const codeIn = (text: string) =>
  [...text.matchAll(/^( *)```(.*)\n([\s\S]*?)^ *```$/gm)].map((m) => ({ use: m[2]!.replace(/^bitscript ?/, ''), code: m[3]!.replaceAll(new RegExp(`^${m[1]}`, 'gm'), '') }));

test('links and pictures lead somewhere', async () => {
  for (const page of pages) {
    for (const [, to] of (await read(page)).matchAll(/\]\(([^)]+)\)/g)) {
      if (to!.startsWith('https://')) continue;
      const [file, heading] = to!.split('#');
      await access(`${GUIDE}${file}`);
      if (heading) expect([...(await readFile(`${GUIDE}${file}`, 'utf8')).matchAll(/^#+ (.*)$/gm)].map((m) => slug(m[1]!)), `${page}: ${to}`).toContain(heading);
    }
  }
});

test('pages become HTML', () => {
  expect(toHtml('1. a\n\n![b](c.png)\n\n2. d')).toBe('<ol><li><p>a</p></li></ol>\n<p><img src="c.png" alt="b"></p>\n<ol start="2"><li><p>d</p></li></ol>');
  expect(toHtml('# A `<b>`\n\n1. One\n2. Two:\n\n   ```\n   x < 1;\n   ```\n\n   more\n\n- a **b** [c](d.md#e)\n\n| | |\n|---|---|\n| `a || b` | c |')).toBe(
    [
      '<h1 id="a-b">A <code>&lt;b&gt;</code></h1>',
      '<ol><li><p>One</p></li><li><p>Two:</p>\n<pre><code>x &lt; 1;</code></pre>\n<p>more</p></li></ol>',
      '<ul><li><p>a <strong>b</strong> <a href="d.html#e">c</a></p></li></ul>',
      '<table><thead><tr><th></th><th></th></tr></thead><tbody><tr><td><code>a || b</code></td><td>c</td></tr></tbody></table>',
    ].join('\n'),
  );
});

/** A new project with sprites, blocks and objects, whose events come from a page's code blocks. */
async function gameFrom(page: string, sprites: string[]): Promise<Project> {
  const p = newProject('Guide');
  for (const [i, name] of sprites.entries()) {
    p.sprites[name] = { width: 16, height: 16, palette: i % 4, frameDuration: 0, frames: [Array.from({ length: 16 }, () => '2'.repeat(16))] };
  }
  for (const { use, code } of codeIn(await read(page))) {
    const [name, on, other] = use.split(' ') as [string, string, string];
    if (name.startsWith('scr_')) p.scripts[name] = { parameters: [], returns: null, code };
    else {
      const actions = [{ do: 'script' as const, code }];
      const event = (on === 'alarm' ? { on, alarm: 0, actions } : on === 'collision' ? { on, with: other, actions } : { on, actions }) as GameEvent;
      const sprite = name.replace('obj_', 'spr_');
      p.objects[name] ??= object({ sprite: p.sprites[sprite] ? sprite : null });
      p.objects[name].events.push(event);
    }
  }
  p.objects = Object.fromEntries(Object.entries(p.objects).sort(([a], [b]) => (a < b ? -1 : 1)));
  return p;
}
const byte = (name: string) => ({ name, type: 'byte' as const, initial: 0 });
const typeOf = (p: Project, name: string) => Object.keys(p.objects).indexOf(name) + 1;
const at = (nes: HeadlessNes, slot: number) => ({ x: nes.peek16('i_x_lo', 'i_x_hi', slot), y: nes.peek16('i_y_lo', 'i_y_hi', slot) });

test('the platform game plays as described', async () => {
  const p = await gameFrom('2-platform-game', ['spr_hero', 'spr_slime', 'spr_flag']);
  p.globals = [byte('level'), byte('score')];
  p.objects['obj_hero']!.tileCollision = p.objects['obj_slime']!.tileCollision = true;
  p.objects['obj_slime']!.variables = [{ name: 'direction', type: 'int', initial: -1 }];
  // Ground with a pit of three blocks, and a step three blocks high
  const level = (instances: { object: string; x: number; y: number }[]) => ({
    ...p.rooms['room_start']!,
    camera: 'horizontal' as const,
    follow: 'obj_hero',
    width: 64,
    tiles: Array.from({ length: 15 }, (_, y) => Array.from({ length: 64 }, (_, x) => (y >= 13 && (x < 30 || x > 32) ? 1 : x > 40 && x < 44 && y >= 10 ? 1 : 0))),
    instances,
  });
  p.rooms = { room_2: level([{ object: 'obj_hero', x: 0, y: 192 }]), room_start: level([{ object: 'obj_hero', x: 16, y: 192 }, { object: 'obj_slime', x: 160, y: 192 }]) };
  const nes = await boot(p, 20);
  const hero = () => at(nes, slotsOf(nes, typeOf(p, 'obj_hero'))[0]!);
  const slimes = () => slotsOf(nes, typeOf(p, 'obj_slime')).length;

  // Walking into the slime starts again; landing on it bounces and scores
  nes.run(50, 'right');
  expect(hero().x).toBeGreaterThan(80);
  for (let i = 0; i < 400 && hero().x > 60; i++) nes.run(1, 'right');
  nes.run(3);
  expect(hero().x).toBe(16);
  for (let i = 0; i < 200 && at(nes, slotsOf(nes, typeOf(p, 'obj_slime'))[0]!).x - hero().x > 52; i++) nes.run(1, 'right');
  nes.run(24, 'right', 'a');
  for (let i = 0; i < 60 && slimes(); i++) nes.run(1, 'right');
  expect(slimes()).toBe(0);
  expect(nes.peek('g_score')).toBe(1);

  // Falling into the pit loses the score, and jumping it leads on, up the step
  for (let i = 0; i < 400 && nes.peek('g_score'); i++) nes.run(1, 'right');
  nes.run(5);
  expect(hero().x).toBe(16);
  nes.run(1);
  while (hero().x < 460) nes.run(1, 'right', ...(at(nes, slotsOf(nes, typeOf(p, 'obj_slime'))[0] ?? 0).x - hero().x < 40 ? (['a'] as const) : []));
  nes.run(60);
  for (let i = 0; i < 40 && hero().x < 462; i++) nes.run(1, 'right');
  nes.run(40, 'right', 'a');
  nes.run(30);
  expect(hero().x).toBeGreaterThan(500);
  while (hero().x < 620) nes.run(1, 'right');
  nes.run(40, 'right', 'a');
  nes.run(20);
  expect(hero().y).toBe(144);
});

test('the role-playing game plays as described', async () => {
  const p = await gameFrom('3-role-playing-game', ['spr_hero', 'spr_villager', 'spr_key', 'spr_stone']);
  p.globals = [byte('quest')];
  p.objects['obj_hero']!.tileCollision = true;
  for (const name of ['obj_villager', 'obj_key', 'obj_stone']) p.objects[name]!.blocksSteps = true;
  p.objects['obj_title']!.events.unshift({ on: 'create', actions: [{ do: 'set_alarm', alarm: 0, frames: '30' }] });
  const place = (name: string, x: number, y: number) => ({ object: name, x: x * 16, y: y * 16 });
  const base = p.rooms['room_start']!;
  p.rooms = {
    room_map: {
      ...base,
      camera: 'grid',
      follow: 'obj_hero',
      width: 32,
      height: 30,
      tiles: Array.from({ length: 30 }, (_, y) => Array.from({ length: 32 }, (_, x) => (x % 31 === 0 || y % 29 === 0 ? 1 : 0))),
      instances: [place('obj_hero', 5, 5), place('obj_villager', 5, 3), place('obj_key', 25, 5), place('obj_stone', 5, 7)],
    },
    room_title: { ...base, instances: [place('obj_title', 0, 0)] },
  };
  p.startRoom = 'room_title';
  const nes = await boot(p, 80);
  const face = (button: 'up' | 'down' | 'right') => (nes.run(3, button), nes.run(20), nes.run(2, 'a'));
  const readAll = (game = nes) => {
    for (let i = 0; i < 12 && game.peek('box_open'); i++) {
      game.run(200);
      game.run(2, 'a');
      game.run(14);
    }
    expect(game.peek('box_open')).toBe(0);
  };
  nes.run(3, 'up'); // to y 4, below the villager
  nes.run(30);
  face('up');
  nes.run(10);
  expect(nes.peek('box_open')).toBe(1);
  readAll();
  expect(nes.peek('g_quest')).toBe(1);
  // The key is at the end of row 5
  nes.run(3, 'down');
  nes.run(30);
  nes.run(19 * 16 + 60, 'right');
  nes.run(2, 'a');
  nes.run(10);
  readAll();
  expect(nes.peek('g_quest')).toBe(2);
  // Far away and back again, the key stays taken
  nes.run(19 * 16 + 60, 'left');
  nes.run(25 * 16, 'right');
  expect(slotsOf(nes, typeOf(p, 'obj_key'))).toEqual([]);
  const hero = () => at(nes, slotsOf(nes, typeOf(p, 'obj_hero'))[0]!);
  while (hero().x > 80) nes.run(1, 'left');
  nes.run(20);
  face('down'); // to y 6, above the stone
  nes.run(30);
  nes.run(2, 'a');
  nes.run(10);
  readAll();

  // Another day
  const again = await boot(p, 80, { save: nes.readSave() });
  expect(again.peek('box_open')).toBe(1);
  readAll(again);
  again.run(20);
  expect(again.peek('g_quest')).toBe(2);
});

test('every example in the script reference is correct', async () => {
  const text = await read('script');
  const p = newProject('Guide');
  p.sprites = { spr_heart: { width: 8, height: 8, palette: 0, frameDuration: 0, frames: [Array(8).fill('1'.repeat(8))] } };
  p.globals = ['score', 'gold'].map(byte);
  p.rooms = { ...p.rooms, room_2: p.rooms['room_start']!, room_over: p.rooms['room_start']! };
  const beep = { channel: 'pulse' as const, pitch: [60], volume: [9], tone: [2] };
  p.sounds = { snd_warning: beep, snd_jump: beep };
  p.songs = { song_level: { format: 'famistudio', source: ['x'] } };
  const blocks = codeIn(text).map((b) => b.code);
  p.scripts = {
    scr_clamp: { parameters: ['value', 'low', 'high'].map((name) => ({ name, type: 'int' as const })), returns: 'int', code: blocks.at(-1)! },
  };
  const inTables = [...text.matchAll(/^\| `([^`]+)`[^|]*\|/gm)].map((m) => m[1]!).filter((c) => c.includes('('));
  const inText = [...text.matchAll(/`([a-z_.]+ ?[+-]?=? ?[a-z_]*\([^`]*\);|[a-z]+ [+-]?= [^`]*;|[a-z_]+\([^`]+\);)`/g)].map((m) => m[1]!);
  expect(inTables.length).toBeGreaterThan(12);
  expect(inText.length).toBeGreaterThan(8);
  const all = [...blocks.slice(0, -1), ...inTables, ...inText].map((c) => c.replace(/\(value\)/, '(vspeed)'));
  const variables = ['direction', 'lives', 'hp', 'score'].map((name) => ({ name, type: 'int' as const, initial: 0 }));
  for (const code of all) {
    const whole = code.startsWith('random(') ? `x = ${code};` : code.trimEnd().endsWith(';') || code.trimEnd().endsWith('}') ? code : `if (${code}) { x = 1; }`;
    const actions = [{ do: 'script' as const, code: whole }];
    p.objects = { obj_a: object({ sprite: 'spr_heart', variables, events: [{ on: 'collision', with: 'obj_star', actions }] }), obj_star: object({ sprite: 'spr_heart', variables }) };
    expect(compile(p).diagnostics.map((d) => d.message), code).toEqual([]);
  }
});
