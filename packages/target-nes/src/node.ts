import { copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export { buildNesRom, type BuildResult } from './build.ts';
export { ToolchainError, type LinkedRom, type Toolchain } from './toolchain.ts';

/** A file name for a game's ROM, without characters that some systems refuse. */
export function romFileName(gameName: string): string {
  return `${gameName.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'game'}.nes`;
}

/** Copies a ROM beside itself under the game's name, because emulators name save files after the ROM. */
export async function nameRom(rom: string, gameName: string): Promise<string> {
  const path = join(dirname(rom), romFileName(gameName));
  if (path !== rom) await copyFile(rom, path);
  return path;
}
