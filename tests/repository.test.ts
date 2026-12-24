/** Guards rules from CLAUDE.md that would otherwise rely on people remembering them. */
import { fileURLToPath } from 'node:url';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { stringifyResource } from '@bitmaker/format';
import { loadProject } from '@bitmaker/format/node';
import { encodeTile, NES } from '@bitmaker/target-nes';
import { SAMPLES } from '../apps/desktop/src/shared/samples.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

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
  expect(constant('MAX_PLACED')).toBe(NES.maxPlacedInstances);
});

test('sample files are in canonical form', async () => {
  for (const dir of [join(ROOT, 'samples'), join(ROOT, 'tests/hardware-test')]) {
    const files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.json') && !/\bbuild\b/.test(f));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = await readFile(join(dir, file), 'utf8');
      expect(text, file).toBe(stringifyResource(JSON.parse(text)));
    }
  }
});

test('the app offers every sample, and versions agree', async () => {
  const folders = (await readdir(join(ROOT, 'samples'))).filter((n) => !n.startsWith('.'));
  expect(SAMPLES.map((s) => s.folder).sort()).toEqual(folders.sort());
  const version = async (file: string) => (JSON.parse(await readFile(join(ROOT, file), 'utf8')) as { version: string }).version;
  expect(await version('apps/desktop/package.json')).toBe(await version('package.json'));
});

test('the engine needs no files from cc65, which the app does not ship', async () => {
  const runtime = join(ROOT, 'packages/target-nes/runtime');
  for (const file of (await readdir(runtime)).filter((f) => /\.(s|inc)$/.test(f))) {
    expect((await readFile(join(runtime, file), 'utf8')).match(/^\s*\.macpack.*/m), file).toBeNull();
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

test('tile encoding', () => {
  expect([...encodeTile(['01230000'], 0, 0)]).toEqual([0b01010000, 0, 0, 0, 0, 0, 0, 0, 0b00110000, 0, 0, 0, 0, 0, 0, 0]);
});
