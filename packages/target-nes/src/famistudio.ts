/**
 * Reads the ca65 code that FamiStudio exports for its sound engine. Only labels and data tables are
 * accepted, and they are written out again, so nothing from the file is assembled as it stands.
 */
import type { Song } from '@bitmaker/format';

/** What is wrong with a song file, in words for the user. */
export class SongError extends Error {}

export interface ParsedSong {
  /** From the file's comments, or null. */
  title: string | null;
  /** Engine features the song needs, or null when the file does not say. */
  features: string[] | null;
  tempo: 'famistudio' | 'famitracker';
  /** The song plays drum samples, which BitMaker leaves out. */
  usesSamples: boolean;
  bytes: number;
  /** Assembly for the song's data. Every label starts with `prefix`; the header is `prefix` itself. */
  write(prefix: string): string[];
}

/** 2A03 channels: two pulses, triangle, noise and samples. */
const CHANNELS = 5;
const LABEL = /^@?[A-Za-z_][A-Za-z0-9_]*$/;
const NUMBER = /^(?:\$[0-9a-fA-F]{1,4}|\d{1,5})$/;
/** Samples are not supported, so their address does not matter. */
const SAMPLE_BASE = 'FAMISTUDIO_DPCM_PTR';

type Part = { kind: 'number'; text: string } | { kind: 'label'; label: string; half: '<' | '>' | ''; offset: string };
type Line = { kind: 'label'; label: string } | { kind: 'data'; size: 1 | 2; parts: Part[] };

const valueOf = (text: string) => (text.startsWith('$') ? parseInt(text.slice(1), 16) : Number(text));

function parsePart(text: string, size: 1 | 2): Part | null {
  if (NUMBER.test(text)) return valueOf(text) < (size === 1 ? 256 : 65536) ? { kind: 'number', text } : null;
  const sample = /^(\$[0-9a-fA-F]{1,2})\+\.(?:lobyte|hibyte)\((\w+)\)$/.exec(text);
  if (sample) return size === 1 && sample[2] === SAMPLE_BASE ? { kind: 'number', text: sample[1]! } : null;
  const half = /^\.(lobyte|hibyte)\((.+)\)$/.exec(text);
  if (half) return size === 1 && LABEL.test(half[2]!) ? { kind: 'label', label: half[2]!, half: half[1] === 'lobyte' ? '<' : '>', offset: '' } : null;
  const plain = /^([^+-]+)((?:[+-]\d{1,3})?)$/.exec(text);
  return size === 2 && plain && LABEL.test(plain[1]!) ? { kind: 'label', label: plain[1]!, half: '', offset: plain[2]! } : null;
}

export function parseSong(song: Song): ParsedSong {
  const features: string[] = [];
  let title: string | null = null;
  let sawFlags = false;
  const lines: Line[] = [];
  song.source.forEach((raw, i) => {
    const semicolon = raw.indexOf(';');
    const comment = semicolon < 0 ? '' : raw.slice(semicolon + 1).trim();
    const code = (semicolon < 0 ? raw : raw.slice(0, semicolon)).trim();
    if (comment.startsWith('Required flags')) sawFlags = true;
    const flag = /^FAMISTUDIO_(\w+)\s*=\s*\d+$/.exec(comment);
    if (flag) features.push(flag[1]!);
    title ??= /^00 : (.+)$/.exec(comment)?.[1] ?? null;
    if (code === '' || /^\.(export|global)\b/.test(code)) return;
    const label = /^([^\s:]+):$/.exec(code)?.[1];
    if (label && LABEL.test(label)) {
      lines.push({ kind: 'label', label });
      return;
    }
    const data = /^\.(byte|word)\s+(.+)$/.exec(code);
    const size = data?.[1] === 'word' ? 2 : 1;
    const parts = data?.[2]!.split(',').map((p) => parsePart(p.trim(), size));
    if (!parts || parts.includes(null)) {
      if (features.some((f) => f.startsWith('EXP_'))) return; // reported below, more helpfully
      throw new SongError(`line ${i + 1} is not something FamiStudio exports: ${raw.trim().slice(0, 60)}`);
    }
    lines.push({ kind: 'data', size, parts: parts as Part[] });
  });

  const expansion = features.find((f) => f.startsWith('EXP_'));
  if (expansion) {
    throw new SongError(`this song uses extra sound hardware (${expansion.slice(4).split('_')[0]}); turn off audio expansions in FamiStudio's project settings`);
  }

  // The header: song count, instruments, samples, then one address per channel and the tempo.
  const [first, count] = lines;
  if (first?.kind !== 'label' || first.label.startsWith('@') || count?.kind !== 'data' || count.parts[0]?.kind !== 'number') {
    throw new SongError('this is not a FamiStudio export; export "FamiStudio Music Code" with the CA65 format');
  }
  const songs = valueOf(count.parts[0].text);
  if (songs !== 1) throw new SongError(`this file holds ${songs} songs; export again with "Separate files" on, so each song has its own file`);

  const labels = new Set<string>();
  for (const l of lines) {
    if (l.kind !== 'label') continue;
    if (labels.has(l.label)) throw new SongError(`the label ${l.label} appears twice`);
    if (l !== first && !l.label.startsWith('@')) throw new SongError('this file holds more than one song export');
    labels.add(l.label);
  }
  for (const l of lines) {
    for (const p of l.kind === 'data' ? l.parts : []) {
      if (p.kind === 'label' && !labels.has(p.label)) throw new SongError(`the file refers to ${p.label}, which it does not contain`);
    }
  }

  // The tempo comes after three pointers' worth of header and the channel list.
  const second = lines.findIndex((l, i) => i > 0 && l.kind === 'label');
  const header = lines.slice(1, second < 0 ? undefined : second).flatMap((l) => (l.kind === 'data' ? [l] : []));
  const sizeOf = (list: Line[]) => list.reduce((sum, l) => sum + (l.kind === 'data' ? l.size * l.parts.length : 0), 0);
  const tempoLine = header.at(-1);
  if (sizeOf(header) !== 5 + CHANNELS * 2 + 4 || !tempoLine) {
    throw new SongError('the song header is not the expected size; use FamiStudio 4 and export for the "FamiStudio" engine');
  }
  const samples = lines.findIndex((l) => l.kind === 'label' && l.label === '@samples');
  const kept = features.filter((f) => f.startsWith('USE_') && !/DPCM|DELTA_COUNTER/.test(f));
  return {
    title,
    features: sawFlags ? kept : null,
    tempo: tempoLine.size === 2 ? 'famitracker' : 'famistudio',
    usesSamples: samples >= 0 && lines[samples + 1]?.kind === 'data',
    bytes: sizeOf(lines),
    write(prefix) {
      const rename = (label: string) => (label.startsWith('@') ? `${prefix}__${label.slice(1)}` : prefix);
      return lines.map((l) => {
        if (l.kind === 'label') return `${rename(l.label)}:`;
        const parts = l.parts.map((p) => (p.kind === 'number' ? p.text : `${p.half}(${rename(p.label)}${p.offset})`));
        return `    ${l.size === 1 ? '.byte' : '.word'} ${parts.join(', ')}`;
      });
    },
  };
}
