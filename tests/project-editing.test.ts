/** Saving, loading and renaming, as the editor uses them. */
import { fileURLToPath } from 'node:url';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { renameInProject } from '@bitmaker/compiler';
import { HeadlessNes } from '@bitmaker/emulator';
import { parseProject, serializeProject, type Project } from '@bitmaker/format';
import { readProjectFiles, writeProjectFiles } from '@bitmaker/format/node';
import { checkForNes, NES_COLORS } from '@bitmaker/target-nes';
import { buildNesRom } from '@bitmaker/target-nes/node';
import { object, project, room, script } from './helpers.ts';

const SAMPLE = fileURLToPath(new URL('../samples/coin-quest', import.meta.url));

test('loading and saving the sample changes nothing', async () => {
  const files = await readProjectFiles(SAMPLE);
  expect(serializeProject(parseProject(files).project!)).toEqual(files);
});

test('saving deletes only files the project used to have', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bitmaker-save-'));
  try {
    const before = serializeProject(project());
    await writeProjectFiles(dir, before, {});
    await writeFile(join(dir, 'sprites', 'mine.json'), 'not from the editor');
    const { ['sprites/spr_big.json']: _, ...after } = before;
    await writeProjectFiles(dir, after, before);
    expect((await readdir(join(dir, 'sprites'))).sort()).toEqual(['mine.json', 'spr_small.json']);
    await expect(writeProjectFiles(dir, { '../escape.json': '' }, {})).rejects.toThrow('refusing');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

/** Uses the same word in every role a rename has to tell apart. */
const tangled = (): Project => {
  const p = project({
    globals: [{ name: 'hp', type: 'byte', initial: 0 }],
    objects: {
      obj_a: object({
        sprite: 'spr_big',
        variables: [{ name: 'hp', type: 'byte', initial: 3 }],
        events: [
          {
            on: 'collision',
            with: 'obj_b',
            actions: [
              ...script('// hp\nhp = other.hp + global.hp; hp += 1;\nif (hp > 3) { instance_create(x, hp, obj_b); room_goto(room_a); }'),
              { do: 'if', condition: 'hp == instance_count(obj_b)', then: [{ do: 'goto_room', room: 'room_a' }] },
            ],
          },
        ],
      }),
      obj_b: object({ sprite: 'spr_small', variables: [{ name: 'hp', type: 'byte', initial: 1 }] }),
    },
  });
  p.rooms['room_a'] = room([{ object: 'obj_b', x: 50, y: 50 }]);
  return p;
};
const code = (p: Project) => {
  const action = p.objects['obj_a']!.events[0]!.actions[0]!;
  return action.do === 'script' ? action.code : '';
};

test('renaming updates exactly the right names', () => {
  const p = tangled();
  expect(checkForNes(p).diagnostics).toEqual([]);

  const own = renameInProject(p, { kind: 'variable', object: 'obj_a', from: 'hp', to: 'health' });
  expect(code(own)).toBe(
    '// hp\nhealth = other.hp + global.hp; health += 1;\nif (health > 3) { instance_create(x, health, obj_b); room_goto(room_a); }',
  );
  expect(own.objects['obj_b']!.variables[0]!.name).toBe('hp');
  const other = renameInProject(p, { kind: 'variable', object: 'obj_b', from: 'hp', to: 'health' });
  expect(code(other)).toContain('hp = other.health + global.hp; hp += 1;');

  const steps = [
    { kind: 'global', from: 'hp', to: 'score' },
    { kind: 'objects', from: 'obj_b', to: 'obj_z' },
    { kind: 'rooms', from: 'room_a', to: 'room_z' },
    { kind: 'sprites', from: 'spr_big', to: 'spr_z' },
    { kind: 'tilesets', from: 'ts_a', to: 'ts_z' },
  ] as const;
  const all = steps.reduce<Project>((q, step) => renameInProject(q, step), other);
  expect(checkForNes(all).diagnostics).toEqual([]);
  const text = JSON.stringify(all);
  for (const { from } of steps.slice(1)) expect(text).not.toContain(from);
});

test('text that does not parse is left alone by a rename', () => {
  const p = tangled();
  p.objects['obj_a']!.events[0]!.actions[0] = { do: 'script', code: 'hp = = 1;' };
  expect(code(renameInProject(p, { kind: 'variable', object: 'obj_a', from: 'hp', to: 'health' }))).toBe('hp = = 1;');
});

test('editor colours match the emulator', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bitmaker-color-'));
  try {
    const p = project();
    p.palettes.backdrop = 0x21;
    const { output } = await buildNesRom(p, dir);
    const nes = new HeadlessNes(output!.rom);
    nes.run(10);
    expect(nes.pixel(80, 80)).toBe(NES_COLORS[0x21]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
