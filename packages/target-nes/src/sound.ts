/** Encodes songs and sound effects for the sound bank. See docs/specs/audio.md. */
import type { Diagnostic, Project, Song, Sound } from '@bitmaker/format';
import { parseSong, SongError, type ParsedSong } from './famistudio.ts';
import { NES } from './limits.ts';

/** Effects on different channels play together. The order must match runtime/sound.s. */
export const SOUND_CHANNELS = ['pulse', 'noise'] as const satisfies readonly Sound['channel'][];

/** Notes the pulse channels can play, as the lowest and highest note numbers. */
export const PULSE_NOTES = { min: 33, max: 107 } as const;
const CPU_HZ = 1789773;
export const noteFrequency = (note: number) => 440 * 2 ** ((note - 69) / 12);

export const hasSound = (p: Project) => Object.keys(p.songs).length + Object.keys(p.sounds).length > 0;
export const effectNumbers = (resources: Record<string, unknown>) => new Map(Object.keys(resources).map((name, i) => [name, i + 1]));

// The editor checks the project after every edit, and songs are large and rarely change.
const parsed = new WeakMap<Song, ParsedSong | SongError>();
function read(song: Song): ParsedSong | SongError {
  let result = parsed.get(song);
  if (!result) {
    try {
      result = parseSong(song);
    } catch (e) {
      if (!(e instanceof SongError)) throw e;
      result = e;
    }
    parsed.set(song, result);
  }
  return result;
}
const songsOf = (p: Project) => Object.values(p.songs).map(read).filter((s): s is ParsedSong => !(s instanceof SongError));

/** Every engine feature that music without expansion audio or samples can use. */
const ALL_FEATURES = [
  ...['RELEASE_NOTES', 'VOLUME_TRACK', 'VOLUME_SLIDES', 'PITCH_TRACK', 'SLIDE_NOTES', 'NOISE_SLIDE_NOTES', 'VIBRATO', 'ARPEGGIO'],
  ...['DUTYCYCLE_EFFECT', 'PHASE_RESET', 'INSTRUMENT_EXTENDED_RANGE'],
].map((f) => `USE_${f}`);
/** Features the engine refuses to assemble without another one. */
const NEEDS: Record<string, string> = { USE_NOISE_SLIDE_NOTES: 'USE_SLIDE_NOTES', USE_VOLUME_SLIDES: 'USE_VOLUME_TRACK' };

/** Settings for the sound engine: only what the songs need, to save space and time. */
export function soundFeatures(p: Project): string {
  const songs = songsOf(p);
  const on = new Set<string>();
  for (const s of songs) {
    for (const f of s.features ?? ALL_FEATURES) {
      on.add(f);
      if (NEEDS[f]) on.add(NEEDS[f]);
    }
    if (s.tempo === 'famitracker') {
      on.add('USE_FAMITRACKER_TEMPO');
      if (!s.features) on.add('USE_FAMITRACKER_DELAYED_NOTES_OR_CUTS');
    }
  }
  return [...on].map((f) => `FAMISTUDIO_${f} = 1\n`).join('');
}

/** Engine effect data: bytes from $80 set a sound register, others wait that many frames, 0 ends. */
function encodeSound(sound: Sound): number[] {
  const out: number[] = [];
  let before: number[] = [];
  let wait = 0;
  const flush = () => {
    if (wait > 0) out.push(wait);
    wait = 0;
  };
  sound.pitch.forEach((pitch, i) => {
    const volume = sound.volume[i]!;
    const tone = sound.tone[i]!;
    let registers: [register: number, value: number][];
    if (sound.channel === 'pulse') {
      const period = Math.round(CPU_HZ / (16 * noteFrequency(pitch))) - 1;
      registers = [[3, (tone << 6) | 0x30 | volume], [4, period & 255], [5, period >> 8]];
    } else {
      registers = [[9, 0x30 | volume], [10, ((tone & 1) << 7) | (15 - pitch)]];
    }
    const changed = registers.filter(([, value], r) => before[r] !== value);
    if (changed.length > 0) {
      flush();
      for (const [register, value] of changed) out.push(0x80 | register, value);
      before = registers.map(([, value]) => value);
    }
    wait++;
  });
  flush();
  return [...out, 0];
}

export function encodeSounds(p: Project): string[] {
  const out: string[] = [];
  const bytes = (values: (string | number)[]) => {
    for (let i = 0; i < values.length; i += 16) out.push(`    .byte ${values.slice(i, i + 16).join(', ')}`);
  };
  const songs = Object.keys(p.songs);
  out.push('.export song_lo, song_hi, sound_list');
  out.push('song_lo:');
  bytes([...songs.map((n) => `<song__${n}`), 0]);
  out.push('song_hi:');
  bytes([...songs.map((n) => `>song__${n}`), 0]);
  out.push('sound_list:', '    .word sound_table', 'sound_table:');
  for (const name of Object.keys(p.sounds)) out.push(`    .word sound__${name}`);
  for (const [name, sound] of Object.entries(p.sounds)) {
    out.push(`sound__${name}:`);
    bytes(encodeSound(sound));
  }
  for (const [name, song] of Object.entries(p.songs)) {
    const s = read(song);
    if (!(s instanceof SongError)) out.push(...s.write(`song__${name}`));
  }
  return out;
}

/** Bytes used by songs, effects and their tables, without the engine. */
export function soundBytes(p: Project): number {
  const songs = songsOf(p).reduce((sum, s) => sum + s.bytes + 2, 0);
  return Object.values(p.sounds).reduce((sum, s) => sum + encodeSound(s).length + 2, songs + 4);
}

export function validateSound(p: Project): Diagnostic[] {
  const out: Diagnostic[] = [];
  const report = (severity: Diagnostic['severity'], code: string, where: string, message: string) =>
    out.push({ severity, code, where, message });

  const tempos = new Map<ParsedSong['tempo'], string>();
  for (const [name, song] of Object.entries(p.songs)) {
    const where = `songs/${name}.json`;
    const s = read(song);
    if (s instanceof SongError) {
      report('error', 'bad-song', where, s.message);
      continue;
    }
    if (s.usesSamples) report('warning', 'song-samples', where, 'this song uses DPCM samples, which are not supported yet and will be silent');
    const other = [...tempos].find(([tempo]) => tempo !== s.tempo)?.[1];
    if (other) report('error', 'mixed-tempo', where, `this song and '${other}' use different tempo modes; pick the same one for both in FamiStudio's project settings`);
    if (!tempos.has(s.tempo)) tempos.set(s.tempo, name);
  }
  for (const [name, sound] of Object.entries(p.sounds)) {
    const where = `sounds/${name}.json`;
    const [min, max] = sound.channel === 'pulse' ? [PULSE_NOTES.min, PULSE_NOTES.max] : [0, 15];
    if (sound.pitch.some((n) => n < min || n > max)) report('error', 'sound-pitch', `${where}#pitch`, `${sound.channel} pitches must be from ${min} to ${max}`);
    if (sound.channel === 'noise' && sound.tone.some((t) => t > 1)) report('error', 'sound-tone', `${where}#tone`, 'the tone of a noise sound must be 0 or 1');
  }
  const limit = (used: number, max: number, code: string, what: string) => {
    if (used > max) report('error', code, 'project.json', `${what}: ${used} used, ${max} available`);
  };
  limit(Object.keys(p.songs).length, 254, 'too-many-songs', 'songs');
  limit(Object.keys(p.sounds).length, 127, 'too-many-sounds', 'sound effects');
  if (hasSound(p)) limit(soundBytes(p), NES.bankBytes - NES.soundEngineBytes, 'too-much-sound', 'bytes of music and sounds');
  return out;
}
