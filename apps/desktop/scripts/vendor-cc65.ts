/**
 * Copies this machine's ca65 and ld65 into vendor/ so the packaged app can include them. Package
 * each platform on that platform. BITMAKER_CC65 names the folder to copy from; otherwise PATH.
 */
import { execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, chmod, copyFile, mkdir, realpath, rm } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const extension = process.platform === 'win32' ? '.exe' : '';
const folders = process.env['BITMAKER_CC65'] ? [process.env['BITMAKER_CC65']] : (process.env['PATH'] ?? '').split(delimiter);

async function firstThatExists(paths: string[]): Promise<string | null> {
  for (const path of paths) {
    try {
      await access(path, constants.R_OK);
      return await realpath(path);
    } catch {
      // Try the next one.
    }
  }
  return null;
}

/** Homebrew builds cc65 for the macOS it runs on, so its programs do not start on older ones. */
function checkSystem(name: string, program: string): void {
  const needs = /minos (\d+)/.exec(execFileSync('otool', ['-l', program], { encoding: 'utf8' }))?.[1];
  const plist = fileURLToPath(new URL('../node_modules/electron/dist/Electron.app/Contents/Info.plist', import.meta.url));
  const electron = execFileSync('plutil', ['-extract', 'LSMinimumSystemVersion', 'raw', plist], { encoding: 'utf8' }).trim();
  if (Number(needs) <= parseInt(electron)) return;
  const message = `${name} needs macOS ${needs}, but the app itself runs on ${electron}. Releases use a cc65 built for older systems; see docs/releasing.md.`;
  if (process.env['BITMAKER_RELEASE']) throw new Error(message);
  console.warn(`Note: ${message}`);
}

const target = fileURLToPath(new URL('../vendor/cc65/', import.meta.url));
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });

let bin = '';
for (const name of ['ca65', 'ld65']) {
  const source = await firstThatExists(folders.map((f) => join(f, name + extension)));
  if (!source) throw new Error(`${name} was not found. Install cc65 or set BITMAKER_CC65 to its bin folder.`);
  await copyFile(source, join(target, name + extension));
  await chmod(join(target, name + extension), 0o755);
  bin = dirname(source);
  if (process.platform === 'darwin') checkSystem(name, join(target, name));
}
const license = await firstThatExists([join(bin, 'LICENSE'), join(bin, '../LICENSE'), join(bin, '../share/doc/cc65/LICENSE'), '/usr/share/doc/cc65/copyright']);
if (!license) throw new Error('cc65’s LICENSE was not found next to its programs; it must ship with them.');
await copyFile(license, join(target, 'LICENSE'));
