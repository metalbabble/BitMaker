# Sound

Games play one song and up to two sound effects at once. Songs are imported from
[FamiStudio](https://famistudio.org); effects are drawn in the editor.

| Script | Action | Does |
|---|---|---|
| `music_play(song);` | Play music | Starts a song. Nothing happens if it is already playing, so every room can ask for it |
| `music_stop();` | Stop music | Silence. Playing the same song afterwards starts it again |
| `sound_play(sound);` | Play sound | Plays an effect, replacing any on the same channel |

Music carries on when the room changes. Requests take effect on the next frame; if several ask for
music in one frame, the last wins.

## Songs

A song resource keeps the lines of FamiStudio's export as they were: "FamiStudio Music Code", CA65
format. The CA65 text is data tables only, and `famistudio.ts` accepts nothing else, then writes them
out again with its own labels. So a downloaded project cannot run assembler commands in a build.

- One song per file ("Separate files" in FamiStudio). Songs do not share instruments.
- 2A03 channels only. Expansion audio is an error.
- DPCM samples are left out, with a warning. **Planned** for later.
- Every song in a game must use the same tempo mode, FamiStudio's or FamiTracker's.
- The engine's features are switched on by the export's "Required flags" comment, or all of them
  when it is missing.

## Effects

`channel` is `pulse` or `noise`. `pitch`, `volume` and `tone` hold one number per frame, up to 120.

| | pulse | noise |
|---|---|---|
| `pitch` | Note number 33-107 (A1-B7); 60 is middle C | 0 (rumble) to 15 (hiss) |
| `tone` | 0-3: 12.5%, 25%, 50%, 75% wave | 0 hiss, 1 metallic |
| Shares its channel with | the music's second pulse | the music's noise |

One pulse and one noise effect can play together. On a shared channel the louder of music and effect
is heard, frame by frame, so quiet effects can be lost under loud music.

## How it works

`runtime/sound.s` configures and calls the FamiStudio engine, an unmodified copy in
`runtime/famistudio/` (its README has the version and licence).

- The engine, songs and effects share ROM bank 6 (`soundBank`), leaving about 12.8 KB for songs and
  effects. Games without sound do not contain the engine, and use the bank for rooms.
- All engine calls happen in NMI, after the video writes. Game code only sets `song_request` or
  `sound_request`. So music keeps time when the game is slow, and the engine is never interrupted by itself.
- NMI maps the sound bank, then puts back `prg_bank`. The main loop must switch banks with
  `MAIN_MMC1_WRITE`, which sets `mapper_busy`: if NMI finds it set, sound waits one frame.
- NMI stays on while rooms load, with `frame_ready` 0 so it leaves the PPU alone.
- The engine takes about 7-13% of each frame. With busy music, 7 moving, wall-checking objects still
  run at full speed in a scrolling room, instead of 8.
- Its variables are in cartridge RAM, and 8 bytes of zero page.

Song data must choose an instrument only just before a note. Choosing one on a silent channel can
freeze the engine. FamiStudio does this right; `tests/compose.ts` must too.

## In the editor

Listen builds a small game that plays only that song or effect (`listeningProject`), in
`build/preview`, so it sounds as it will in the game. `play/audio.ts` plays the emulator's samples.

## Tests

`tests/sound.test.ts` measures the pitch and loudness of what the emulated console plays.
`tests/compose.ts` writes songs in FamiStudio's format. The format was taken from FamiStudio's exporter
and demo songs; no file from the FamiStudio app itself is in the tests yet.
