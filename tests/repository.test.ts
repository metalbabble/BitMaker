/** Guards rules from CLAUDE.md that would otherwise rely on people remembering them. */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { stringifyResource } from '@bitmaker/format';
import { loadProject } from '@bitmaker/format/node';
import { encodeAttributes, encodeTile, NES } from '@bitmaker/target-nes';

const ROOT = new URL('..', import.meta.url).pathname;

/** What each package may import from the others. */
const ALLOWED: Record<string, string[]> = {
  format: [],
  compiler: ['format'],
  'target-nes': ['format', 'compiler'],
  emulator: [],
  cli: ['format', 'compiler', 'target-nes', 'emulator'],
};

test('packages only import the layers below them', async () => {
  expect((await readdir(join(ROOT, 'packages'))).filter((n) => !n.startsWith('.')).sort()).toEqual(Object.keys(ALLOWED).sort());
  for (const [name, allowed] of Object.entries(ALLOWED)) {
    const dir = join(ROOT, 'packages', name, 'src');
    for (const file of await readdir(dir, { recursive: true })) {
      if (!file.endsWith('.ts')) continue;
      const source = await readFile(join(dir, file), 'utf8');
      const imports = [...source.matchAll(/from '@bitmaker\/([^'/]+)[^']*'/g)].map((m) => m[1]!);
      expect(imports.filter((i) => !allowed.includes(i)), `${name}/${file}`).toEqual([]);
      expect(source, `${name}/${file} must not reach into another package by path`).not.toMatch(/from '\.\.\/\.\.\//);
    }
  }
});

test('the editor window stays in the browser sandbox', async () => {
  const dir = join(ROOT, 'apps/desktop/src/renderer');
  for (const file of await readdir(dir, { recursive: true })) {
    if (!/\.tsx?$/.test(file)) continue;
    const source = await readFile(join(dir, file), 'utf8');
    expect(source, file).not.toMatch(/from '(node:|electron|@bitmaker\/[^']+\/node)/);
  }
});

test('TypeScript and assembly agree on limits', async () => {
  const inc = await readFile(join(ROOT, 'packages/target-nes/runtime/bitmaker.inc'), 'utf8');
  const constant = (name: string) => Number(new RegExp(`^${name}\\s*=\\s*(\\d+)`, 'm').exec(inc)?.[1]);
  expect(constant('MAX_INSTANCES')).toBe(NES.maxInstances);
  expect(constant('USER_BYTES')).toBe(NES.userBytesPerInstance);
});

test('sample files are in canonical form', async () => {
  const dir = join(ROOT, 'samples');
  const files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.json') && !f.includes('build/'));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const text = await readFile(join(dir, file), 'utf8');
    expect(text, file).toBe(stringifyResource(JSON.parse(text)));
  }
});

test('malformed files are reported with their location', async () => {
  const { project, diagnostics } = await loadProject(join(ROOT, 'tests/fixtures/malformed'));
  expect(project).toBeNull();
  expect(diagnostics.map((d) => `${d.code} ${d.where}`)).toEqual([
    'invalid-field project.json#startRoom',
    'invalid-json objects/obj_broken.json',
  ]);
});

test('tile and attribute encoding', () => {
  expect([...encodeTile(['01230000'], 0, 0)]).toEqual([0b01010000, 0, 0, 0, 0, 0, 0, 0, 0b00110000, 0, 0, 0, 0, 0, 0, 0]);
  const blocks = new Array<number>(240).fill(0);
  blocks[0] = 1;
  blocks[1] = 2;
  blocks[16] = 3;
  blocks[17] = 1;
  expect(encodeAttributes(blocks)[0]).toBe(0b01111001);
  expect(encodeAttributes(blocks)).toHaveLength(64);
});
