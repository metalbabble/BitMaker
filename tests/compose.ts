/**
 * Writes small songs in the form FamiStudio exports, for tests and the samples' music.
 * A part is text such as "C4:12 E4:12 -:24": note and length in frames, with `-` for silence.
 * Noise parts use numbers from 0 (rumble) to 15 (hiss) as notes.
 */
import type { Song } from '@bitmaker/format';

export interface Instrument {
  /** Volume per frame, 0-15. The last value holds. */
  volume: number[];
  /** Semitones added per frame, looping. */
  arpeggio?: number[];
  /** 0-3: 12.5%, 25%, 50%, 75%. */
  duty?: number;
}

export interface Tune {
  title: string;
  instruments: Instrument[];
  /** Pulse 1, pulse 2, triangle and noise, each with the number of its instrument. */
  parts: [text: string, instrument: number][];
  loop?: boolean;
}

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function noteNumber(name: string): number {
  const m = /^([A-G])(#?)(\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  return 12 * (Number(m[3]) + 1) + STEPS[m[1]!]! + (m[2] ? 1 : 0);
}

const hex = (values: number[]) => values.map((v) => `$${v.toString(16).padStart(2, '0')}`).join(',');

function track(text: string, instrument: number): string[] {
  const out: string[] = [];
  let chosen = false;
  for (const word of text.trim().split(/\s+/)) {
    const [name = '', length = ''] = word.split(':');
    // The engine's first short note is the C at 65 Hz, note number 36. It plays noise at the pitch (code + 12) % 16.
    const code = name === '-' ? 0 : /^\d+$/.test(name) ? ((Number(name) + 3) % 16) + 1 : noteNumber(name) - 35;
    if (code < 0 || code > 63) throw new Error(`${name} is out of range`);
    const bytes = [code];
    // Only just before a note, as FamiStudio does: a note also restarts the envelopes. Choosing an
    // instrument on a silent channel can leave the engine reading an envelope from the wrong place forever.
    if (code > 0 && !chosen) {
      bytes.unshift(0x80 | (instrument << 1));
      chosen = true;
    }
    // Each wait covers up to 64 more frames.
    for (let left = Number(length) - 1; left > 0; left -= 64) bytes.push(0x81 | ((Math.min(left, 64) - 1) << 1));
    out.push(`\t.byte ${hex(bytes)}`);
  }
  return out;
}

export function compose({ title, instruments, parts, loop = true }: Tune): Song {
  const parted = [...parts, ...Array.from({ length: 5 - parts.length }, (): [string, number] => ['-:64', 0])];
  const env = (i: number, kind: string) => `@env_${kind}${i}`;
  const source = [
    '; Written by BitMaker, in the form FamiStudio exports for its sound engine',
    `; Required flags for ${title}:`,
    '; FAMISTUDIO_USE_RELEASE_NOTES = 1',
    '',
    '.export _music_data_tune:=music_data_tune',
    '',
    'music_data_tune:',
    '\t.byte 1',
    '\t.word @instruments',
    '\t.word @samples-4',
    `; 00 : ${title}`,
    ...parted.map((_, i) => `\t.word @song0ch${i}`),
    '\t.byte .lobyte(@tempo_env_1_mid), .hibyte(@tempo_env_1_mid), 0, 0',
    '',
    '.export music_data_tune',
    '.global FAMISTUDIO_DPCM_PTR',
    '',
    '@instruments:',
    ...instruments.map((_, i) => `\t.word ${env(i, 'v')},${env(i, 'a')},${env(i, 'd')},@env_p ; 0${i} : Sound ${i}`),
    '',
    ...instruments.flatMap(({ volume, arpeggio = [0], duty = 2 }, i) => [
      `${env(i, 'v')}:`,
      `\t.byte ${hex([0, ...volume.map((v) => 0xc0 + v), 0, volume.length])}`,
      `${env(i, 'a')}:`,
      `\t.byte ${hex([...arpeggio.map((v) => 0xc0 + v), 0, 0])}`,
      `${env(i, 'd')}:`,
      `\t.byte ${hex([0xc0 + duty, 0x7f, 0, 0])}`,
    ]),
    '@env_p:',
    '\t.byte $00,$c0,$7f,$00,$01',
    '@samples:',
    '@tempo_env_1_mid:',
    '\t.byte $03,$05,$80',
    ...parted.flatMap(([text, instrument], i) => [
      `@song0ch${i}:`,
      ...(loop ? [`@song0ch${i}loop:`] : []),
      ...track(text, instrument),
      ...(loop ? [] : ['\t.byte $00', `@song0ch${i}loop:`, '\t.byte $ff']),
      '\t.byte $42',
      `\t.word @song0ch${i}loop`,
    ]),
  ];
  return { format: 'famistudio', source };
}
