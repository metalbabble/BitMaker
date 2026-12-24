/**
 * Version numbers and release notes. A version that GitHub has not released yet becomes a release when it reaches main;
 * see docs/releasing.md.
 *
 *   node scripts/release.ts bump <patch|minor|major|1.2.3>   set the version and start its section in CHANGELOG.md
 *   node scripts/release.ts notes                            print the notes for the current version
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const at = (file: string) => fileURLToPath(new URL(`../${file}`, import.meta.url));
const PACKAGES = ['package.json', 'apps/desktop/package.json'];

/** The version after this one, or null if `change` makes no sense or goes backwards. */
export function nextVersion(current: string, change: string): string | null {
  const parts = (v: string) => /^(\d+)\.(\d+)\.(\d+)(-[a-z]+\.\d+)?$/.exec(v);
  const [, major, minor, patch, beta] = parts(current)!;
  if (change === 'major') return `${Number(major) + 1}.0.0`;
  if (change === 'minor') return `${major}.${Number(minor) + 1}.0`;
  if (change === 'patch') return beta ? `${major}.${minor}.${patch}` : `${major}.${minor}.${Number(patch) + 1}`;
  const wanted = parts(change);
  if (!wanted) return null;
  for (let i = 1; i <= 3; i++) {
    const gap = Number(wanted[i]) - Number(parts(current)![i]);
    if (gap !== 0) return gap > 0 ? change : null;
  }
  if (!beta || beta === wanted[4]) return null;
  return !wanted[4] || wanted[4].localeCompare(beta, 'en', { numeric: true }) > 0 ? change : null;
}

/** What CHANGELOG.md says about a version, or null if that is nothing. */
export function changesIn(changelog: string, version: string): string | null {
  const section = changelog.split(/^## /m).find((s) => s.split('\n')[0]!.trim() === version);
  return section?.slice(section.indexOf('\n')).trim() || null;
}

async function main(command: string | undefined, change: string | undefined): Promise<void> {
  const current = (JSON.parse(await readFile(at('package.json'), 'utf8')) as { version: string }).version;
  const changelog = await readFile(at('CHANGELOG.md'), 'utf8');
  if (command === 'notes') {
    const changes = changesIn(changelog, current);
    if (!changes) throw new Error(`CHANGELOG.md says nothing about ${current}.`);
    console.log(`${changes}\n\n${(await readFile(at('docs/download-notes.md'), 'utf8')).trim()}`);
  } else if (command === 'bump' && change) {
    const version = nextVersion(current, change);
    if (!version) throw new Error(`"${change}" is not a version after ${current}. Use patch, minor, major, or a number such as 1.2.3 or 1.2.3-beta.1.`);
    for (const file of PACKAGES) {
      const text = await readFile(at(file), 'utf8');
      await writeFile(at(file), text.replace(`"version": "${current}"`, `"version": "${version}"`));
    }
    await writeFile(at('CHANGELOG.md'), changelog.replace(/^## /m, `## ${version}\n\n\n## `));
    console.log(`${current} is now ${version}. Say what changed in CHANGELOG.md, then commit and push to main.`);
  } else {
    throw new Error('Use: pnpm bump <patch|minor|major|1.2.3>');
  }
}

if (import.meta.main) {
  await main(process.argv[2], process.argv[3]).catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
