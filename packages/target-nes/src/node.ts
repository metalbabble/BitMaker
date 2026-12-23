import { copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export { buildNesRom, type BuildResult } from './build.ts';
export { ToolchainError, type LinkedRom, type Toolchain } from './toolchain.ts';

/** Copies a ROM beside itself under the game's name, because emulators name save files after the ROM. */
export async function nameRom(rom: string, gameName: string): Promise<string> {
  const name = gameName.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'game';
  const path = join(dirname(rom), `${name}.nes`);
  if (path !== rom) await copyFile(rom, path);
  return path;
}
