/** Pure helpers for importing songs. */
import type { Song } from '@bitmaker/format';
import { parseSong } from '@bitmaker/target-nes';
import { freeName } from './defaults.ts';

/** Turns an exported file into a song, or throws a message for the user. */
export function songFromText(text: string): Song {
  const song: Song = { format: 'famistudio', source: text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/).map((l) => l.trimEnd()) };
  parseSong(song);
  return song;
}

/** A free resource name based on the file's: "Level 1 (final).s" becomes song_level_1_final. */
export function songName(file: string, taken: readonly string[]): string {
  const base = file.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^song_/, '');
  const name = `song_${base || 'new'}`.slice(0, 28).replace(/_+$/, '');
  return taken.includes(name) ? freeName(taken, `${name}_`) : name;
}
