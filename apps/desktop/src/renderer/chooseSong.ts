import type { Song } from '@bitmaker/format';
import { bridge } from './bridge.ts';
import { songFromText } from './songs.ts';

/** Asks for an exported file. Null if cancelled. */
export async function chooseSong(): Promise<{ file: string; song: Song } | null> {
  const chosen = await bridge.chooseSongFile();
  return chosen && { file: chosen.name, song: songFromText(chosen.text) };
}
