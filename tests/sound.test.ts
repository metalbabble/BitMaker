import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Project, Song, Sound } from '@bitmaker/format';
import { loadProject } from '@bitmaker/format/node';
import { checkForNes, NES, parseSong } from '@bitmaker/target-nes';
import { buildNesRom } from '@bitmaker/target-nes/node';
import { expect, test } from 'vitest';
import { compose } from './compose.ts';
import { boot, object, project, room, script } from './helpers.ts';

const RATE = 48_000;
const steady = { volume: [15] };

/** Boots a game whose one object has this code, and returns a way to listen to it. */
async function listen(overrides: Partial<Project>, create: string, step = '') {
  let heard: number[] = [];
  const obj_a = object({ events: [{ on: 'create', actions: script(create) }, { on: 'step', actions: script(step) }] });
  const p = project({ objects: { obj_a }, rooms: { room_a: room([{ object: 'obj_a', x: 0, y: 0 }]) }, ...overrides });
  const nes = await boot(p, 10, { sound: { rate: RATE, onSample: (s) => heard.push(s) } });
  return {
    nes,
    /** Runs the game and measures the pitch and loudness of what it plays. */
    hear(frames: number, ...held: Parameters<typeof nes.run>[1][]) {
      heard = [];
      nes.run(frames, ...held);
      const mean = heard.reduce((a, b) => a + b, 0) / heard.length;
      const loudness = Math.sqrt(heard.reduce((sum, s) => sum + (s - mean) ** 2, 0) / heard.length);
      const rises = heard.flatMap((s, i) => (i > 0 && heard[i - 1]! < mean && s >= mean ? [i] : []));
      const pitch = rises.length < 2 ? 0 : (RATE * (rises.length - 1)) / (rises.at(-1)! - rises[0]!);
      return { pitch, loudness };
    },
  };
}

const tune = (note: string, extra: Partial<Parameters<typeof compose>[0]> = {}): Song =>
  compose({ title: 'Test', instruments: [steady], parts: [[`${note}:200`, 0]], ...extra });
const beep = (pitch: number, frames = 30, channel: Sound['channel'] = 'pulse'): Sound => ({
  channel,
  pitch: Array(frames).fill(pitch),
  volume: Array(frames).fill(15),
  tone: Array(frames).fill(channel === 'pulse' ? 2 : 0),
});
/** Within a quarter of a semitone. */
const near = (heard: number, expected: number) => expect(Math.abs(12 * Math.log2(heard / expected))).toBeLessThan(0.25);
const SILENT = 0.002;

test.concurrent('a song plays the notes that were written', async () => {
  const song = tune('A4', { parts: [['A4:20 A5:200', 0]] });
  const game = await listen({ songs: { song_a: song } }, 'music_play(song_a);');
  near(game.hear(6).pitch, 440);
  game.hear(14);
  near(game.hear(20).pitch, 880);
});

test.concurrent('higher noise notes in a song sound higher', async () => {
  const drums = compose({ title: 'Noise', instruments: [steady], parts: [['-:200', 0], ['-:200', 0], ['-:200', 0], ['0:20 3:20 6:20 9:20', 0]] });
  const game = await listen({ songs: { song_a: drums } }, 'music_play(song_a);');
  const heard: number[] = [];
  for (let i = 0; i < 4; i++) {
    heard.push(game.hear(10).pitch);
    game.hear(10);
  }
  expect(heard).toEqual([...heard].sort((a, b) => a - b));
  expect(heard[3]).toBeGreaterThan(heard[0]! * 10);
});

test.concurrent('music stops, starts again and switches between songs', async () => {
  const game = await listen(
    { songs: { song_a: tune('A4'), song_b: tune('A5') } },
    'music_play(song_a);',
    `if (button_pressed(btn_a)) { music_play(song_b); }
     if (button_pressed(btn_b)) { music_stop(); }
     if (button_pressed(btn_up)) { music_stop(); music_play(song_a); }`,
  );
  near(game.hear(20).pitch, 440);
  game.hear(2, 'a');
  near(game.hear(20).pitch, 880);
  game.hear(3, 'b');
  game.hear(10);
  expect(game.hear(10).loudness).toBeLessThan(SILENT);
  game.hear(2, 'up');
  near(game.hear(20).pitch, 440);
});

test.concurrent('asking for the song that is playing does not restart it', async () => {
  const song = tune('A4', { parts: [['A4:30 A5:200', 0]] });
  const game = await listen({ songs: { song_a: song } }, '', 'music_play(song_a);');
  game.hear(40);
  near(game.hear(20).pitch, 880);
});

test.concurrent('a song that does not loop ends in silence', async () => {
  const game = await listen({ songs: { song_a: tune('A4', { parts: [['A4:30', 0]], loop: false }) } }, 'music_play(song_a);');
  expect(game.hear(10).loudness).toBeGreaterThan(SILENT);
  game.hear(30);
  expect(game.hear(100).loudness).toBeLessThan(SILENT);
});

test.concurrent('a sound effect plays its pitch, then stops', async () => {
  const game = await listen({ sounds: { snd_a: beep(81) } }, '', 'if (button_pressed(btn_a)) { sound_play(snd_a); }');
  expect(game.hear(5).loudness).toBeLessThan(SILENT);
  game.hear(2, 'a');
  near(game.hear(20).pitch, 880);
  game.hear(20);
  expect(game.hear(10).loudness).toBeLessThan(SILENT);
});

test.concurrent('the lowest and highest pulse notes sound right', async () => {
  for (const [note, hertz] of [[33, 55], [107, 3951]] as const) {
    const game = await listen({ sounds: { snd_a: beep(note, 60) } }, 'sound_play(snd_a);');
    near(game.hear(30).pitch, hertz);
  }
});

test.concurrent('an effect interrupts the music on its channel and the music carries on', async () => {
  const song = compose({ title: 'Two', instruments: [{ volume: [8] }], parts: [['-:200', 0], ['A4:200', 0]] });
  const game = await listen({ songs: { song_a: song }, sounds: { snd_a: beep(93, 20) } }, 'music_play(song_a);', 'if (button_pressed(btn_a)) { sound_play(snd_a); }');
  near(game.hear(10).pitch, 440);
  game.hear(2, 'a');
  near(game.hear(10).pitch, 1760);
  game.hear(12);
  near(game.hear(10).pitch, 440);
});

test.concurrent('a pulse and a noise effect play at the same time', async () => {
  const sounds = { snd_a: beep(81, 60), snd_b: beep(8, 60, 'noise') };
  const one = (await listen({ sounds }, 'sound_play(snd_a);')).hear(20).loudness;
  const both = (await listen({ sounds }, 'sound_play(snd_a); sound_play(snd_b);')).hear(20).loudness;
  expect(both).toBeGreaterThan(one * 1.1);
});

/** Frames from the start of a song to its second note, with this code running every step. */
async function framesToSecondNote(step: string): Promise<number> {
  const song = tune('A4', { parts: [['A4:120 A5:200', 0]] });
  const obj_a = object({ events: [{ on: 'create', actions: script('music_play(song_a);') }, { on: 'step', actions: script(step) }] });
  const p = project({ objects: { obj_a }, rooms: { room_a: room([{ object: 'obj_a', x: 0, y: 0 }]) }, songs: { song_a: song } });
  const heard: number[] = [];
  const nes = await boot(p, 0, { sound: { rate: RATE, onSample: (s) => heard.push(s) } });
  let start = -1;
  for (let frame = 0; frame < 250; frame++) {
    heard.length = 0;
    nes.run(1);
    const middle = (Math.max(...heard) + Math.min(...heard)) / 2;
    const rises = heard.filter((s, i) => i > 0 && heard[i - 1]! < middle && s >= middle).length;
    if (start < 0 && Math.max(...heard) - Math.min(...heard) > 0.05) start = frame;
    if (start >= 0 && frame > start + 5 && rises >= 12) return frame - start;
  }
  throw new Error('the second note never came');
}

test.concurrent('music keeps time while the game does nothing but load rooms', async () => {
  const quiet = await framesToSecondNote('');
  expect(Math.abs(quiet - 120)).toBeLessThanOrEqual(6);
  // A frame is lost each time NMI catches the main loop in the middle of a bank switch, which is rare.
  expect(Math.abs((await framesToSecondNote('room_goto(room_a);')) - quiet)).toBeLessThanOrEqual(1);
});

test('games without sound do not carry the engine, and its size fits what is set aside', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bitmaker-test-'));
  try {
    const quiet = await buildNesRom(project(), join(dir, 'a'));
    expect(quiet.output!.segments['SOUND'] ?? 0).toBe(0);
    // Without the "Required flags" comment every feature is switched on.
    for (const tempo of ['famistudio', 'famitracker']) {
      const source = tune('A4').source.filter((l) => !l.includes('Required')).map((l) =>
        tempo === 'famitracker' && l.includes('.lobyte(@tempo') ? '\t.word 307,256' : l,
      );
      const p = project({ songs: { song_a: { format: 'famistudio', source } }, sounds: { snd_a: beep(60) } });
      const { output, budgets } = await buildNesRom(p, join(dir, tempo));
      const engine = output!.segments['SOUND']! - budgets.find((b) => b.id === 'sound')!.used;
      expect(engine).toBeLessThanOrEqual(NES.soundEngineBytes);
      expect(engine).toBeGreaterThan(2000);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('song files are read strictly', () => {
  const good = tune('A4').source;
  const read = (change: (lines: string[]) => string[]) => () => parseSong({ format: 'famistudio', source: change([...good]) });
  expect(parseSong({ format: 'famistudio', source: good })).toMatchObject({
    title: 'Test',
    tempo: 'famistudio',
    features: ['USE_RELEASE_NOTES'],
    usesSamples: false,
  });
  expect(read((l) => [...l, '\t.incbin "/etc/passwd"'])).toThrow(/is not something FamiStudio exports/);
  expect(read((l) => [...l, '\t.byte $00 + foo'])).toThrow(/is not something/);
  expect(read((l) => l.map((x) => (x === '\t.byte 1' ? '\t.byte 2' : x)))).toThrow(/holds 2 songs/);
  expect(read((l) => l.filter((x) => x !== '@samples:'))).toThrow(/@samples/);
  expect(read(() => ['hello'])).toThrow(/FamiStudio/);
  expect(read((l) => ['; FAMISTUDIO_EXP_VRC6 = 1', ...l])).toThrow(/VRC6/);
  const drums = good.map((l) => (l === '@samples:' ? '@samples:\n\t.byte $00+.lobyte(FAMISTUDIO_DPCM_PTR),$3f,$09,$34 ; 04 Kick: C' : l)).flatMap((l) => l.split('\n'));
  expect(parseSong({ format: 'famistudio', source: drums }).usesSamples).toBe(true);
});

test('problems with songs and sounds are reported', () => {
  const codes = (p: Partial<Project>) => checkForNes(project(p)).diagnostics.map((d) => `${d.severity} ${d.code} ${d.where}`);
  expect(codes({ songs: { song_a: { format: 'famistudio', source: ['nonsense'] } } })).toEqual(['error bad-song songs/song_a.json']);
  const tracker: Song = { format: 'famistudio', source: tune('A4').source.map((l) => (l.includes('.lobyte(@tempo') ? '\t.word 307,256' : l)) };
  expect(codes({ songs: { song_a: tune('A4'), song_b: tracker } })).toEqual(['error mixed-tempo songs/song_b.json']);
  expect(codes({ sounds: { snd_a: beep(20) } })).toEqual(['error sound-pitch sounds/snd_a.json#pitch']);
  const long = compose({ title: 'Long', instruments: [steady], parts: [[Array(9000).fill('A4:2').join(' '), 0]] });
  expect(codes({ songs: { song_a: long } })).toEqual(['error too-much-sound project.json']);
});

test.concurrent('resources named like the build’s own tables still build', async () => {
  const p = project({ songs: { lo: tune('A4'), hi: tune('A5') }, sounds: { list: beep(60), table: beep(61) } });
  p.rooms = { lo_room: room([]) };
  p.startRoom = 'lo_room';
  await boot(p, 2);
});

test.concurrent.each(['coin-quest', 'sky-hop', 'lantern-isle'])('%s keeps playing music past its first loop', async (sample) => {
  const { project: p } = await loadProject(fileURLToPath(new URL(`../samples/${sample}`, import.meta.url)));
  const heard: number[] = [];
  const nes = await boot(p!, 0, { sound: { rate: 8000, onSample: (s) => heard.push(s) } });
  nes.run(1500);
  const before = nes.peek('frame_count');
  heard.length = 0;
  nes.run(60);
  expect((nes.peek('frame_count') - before) & 0xff).toBe(60);
  expect(Math.max(...heard) - Math.min(...heard)).toBeGreaterThan(0.05);
});
