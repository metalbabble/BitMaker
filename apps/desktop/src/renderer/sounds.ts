/** Pure helpers for making and changing sound effects. */
import type { Sound } from '@bitmaker/format';
import { PULSE_NOTES } from '@bitmaker/target-nes';

export const PITCH_RANGE = { pulse: [PULSE_NOTES.min, PULSE_NOTES.max], noise: [0, 15] } as const;
export const TONES = {
  pulse: ['Thin', 'Bright', 'Full', 'Bright (inverted)'],
  noise: ['Hiss', 'Metallic'],
} as const;

const make = (channel: Sound['channel'], frames: number, at: (i: number, t: number) => [pitch: number, volume: number, tone: number]): Sound => {
  const steps = Array.from({ length: frames }, (_, i) => at(i, i / (frames - 1)).map(Math.round));
  return { channel, pitch: steps.map((s) => s[0]!), volume: steps.map((s) => s[1]!), tone: steps.map((s) => s[2]!) };
};

export const PRESETS: { name: string; sound: Sound }[] = [
  { name: 'Jump', sound: make('pulse', 14, (_, t) => [57 + 19 * t, 13 - 8 * t, 1]) },
  { name: 'Coin', sound: make('pulse', 26, (i, t) => [i < 5 ? 83 : 88, i < 5 ? 13 : 14 - 13 * t, 2]) },
  { name: 'Laser', sound: make('pulse', 16, (_, t) => [98 - 45 * t, 14 - 9 * t, 0]) },
  { name: 'Power up', sound: make('pulse', 36, (i, t) => [60 + [0, 4, 7, 12][Math.floor(i / 2) % 4]! + 12 * Math.floor(i / 12), 14 - 7 * t, 2]) },
  { name: 'Blip', sound: make('pulse', 4, () => [84, 11, 1]) },
  { name: 'Hit', sound: make('noise', 12, (_, t) => [11 - 5 * t, 15 - 13 * t, 0]) },
  { name: 'Explosion', sound: make('noise', 44, (_, t) => [7 - 6 * t, 15 - 14 * t, 0]) },
  { name: 'Step', sound: make('noise', 4, (i) => [9, 9 - 2 * i, 0]) },
];

const resizeList = (list: number[], length: number) => Array.from({ length }, (_, i) => list[Math.min(i, list.length - 1)]!);

/** Longer sounds hold their last frame. */
export const setLength = (s: Sound, frames: number): Sound => ({
  ...s,
  pitch: resizeList(s.pitch, frames),
  volume: resizeList(s.volume, frames),
  tone: resizeList(s.tone, frames),
});

/** Keeps the shape of the pitch line, stretched to what the other channel can play. */
export function setChannel(s: Sound, channel: Sound['channel']): Sound {
  if (channel === s.channel) return s;
  const [fromLow, fromHigh] = PITCH_RANGE[s.channel];
  const [toLow, toHigh] = PITCH_RANGE[channel];
  const pitch = s.pitch.map((p) => Math.round(toLow + ((p - fromLow) / (fromHigh - fromLow)) * (toHigh - toLow)));
  return { ...s, channel, pitch, tone: s.tone.map(() => (channel === 'pulse' ? 2 : 0)) };
}

/** Sets the frames between two points of a drag to a straight line. */
export function drawLine(list: number[], from: { frame: number; value: number }, to: { frame: number; value: number }): number[] {
  const out = [...list];
  const steps = Math.max(1, Math.abs(to.frame - from.frame));
  for (let i = 0; i <= steps; i++) {
    out[from.frame + Math.round(((to.frame - from.frame) * i) / steps)] = Math.round(from.value + ((to.value - from.value) * i) / steps);
  }
  return out.every((v, i) => v === list[i]) ? list : out;
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = (note: number) => `${NOTES[note % 12]}${Math.floor(note / 12) - 1}`;
