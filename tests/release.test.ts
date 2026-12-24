/** Pushing a new version to main publishes it, so the version and its notes must be right beforehand. */
import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { changesIn, nextVersion } from '../scripts/release.ts';

test('versions only go up', () => {
  const cases: [string, string, string | null][] = [
    ['0.9.0', 'patch', '0.9.1'],
    ['0.9.4', 'minor', '0.10.0'],
    ['0.9.4', 'major', '1.0.0'],
    ['0.9.0', '0.10.0', '0.10.0'],
    ['0.10.0', '0.9.0', null],
    ['0.9.0', '0.9.0', null],
    ['0.9.0', '0.9.0-beta.1', null],
    ['0.9.0', '1.0.0-beta.1', '1.0.0-beta.1'],
    ['1.0.0-beta.9', '1.0.0-beta.10', '1.0.0-beta.10'],
    ['1.0.0-beta.2', '1.0.0-beta.1', null],
    ['1.0.0-beta.2', 'patch', '1.0.0'],
    ['0.9.0', 'v1.0.0', null],
    ['0.9.0', 'latest', null],
  ];
  for (const [from, change, to] of cases) expect(nextVersion(from, change), `${from} ${change}`).toBe(to);
});

test('the changelog says what is new in this version', async () => {
  const read = (file: string) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const { version } = JSON.parse(await read('package.json')) as { version: string };
  expect(changesIn(await read('CHANGELOG.md'), version), `CHANGELOG.md, ${version}`).not.toBeNull();
  expect(changesIn('# Changes\n\n## 1.1.0\n\n\n## 1.0.0\n\n- First\n', '1.1.0')).toBeNull();
  expect(changesIn('# Changes\n\n## 1.1.0\n\n\n## 1.0.0\n\n- First\n', '1.0.0')).toBe('- First');
});
