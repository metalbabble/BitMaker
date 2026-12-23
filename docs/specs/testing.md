# Testing

`pnpm verify` runs everything except the app test. It must stay fast enough to run after every change.

| Tests | Prove |
|---|---|
| `script-semantics` | Expressions give the right answers on the emulated CPU |
| `runtime` | Events, motion, collisions, rooms and drawing |
| `compiler` | Mistakes produce the right diagnostic at the right place |
| `coin-quest` | The sample game can be played |
| `performance` | The engine keeps 60 fps at a fixed load |
| `repository` | Layering, limits shared with assembly, sample formatting |
| `project-editing` | Saving, loading, and renames that update scripts |
| `scrolling` | The background against the map on every frame; loading and unloading instances; grid steps |
| `scrolling-samples` | Both scrolling samples, played to the end |
| `scripts` | Loops, locals, scripts, random numbers, mirrored sprites, and code spread over banks |
| `text` | Messages on every camera, questions, status display, talking, saves and damaged saves |
| `sound` | Pitch, loudness and timing of music and effects; reading song files |
| `editor-logic` | Undo, action lists, pixel tools, new resources |

## Writing a ROM test

`tests/helpers.ts` has `project()` (a valid empty game), `object()`, `script()` and `boot()`, which
builds and starts a ROM. Then `nes.run(frames, 'right')` plays, and `nes.peek('g_score')` reads memory
by assembler label. Globals are `g_<name>`; instance fields are arrays indexed by slot.

- Test what a player or game author would notice, not the generated assembly.
- Prefer putting many cases in one ROM; each build costs a few process launches.
- Use `test.concurrent`: every `boot()` has its own temporary folder.

## App test

`pnpm test:app` starts the real Electron app three times with hidden windows. One run makes a game from
nothing through the interface, plays it, saves it, then checks the saved game in the emulator. The
second opens Coin Quest, and the third writes dialogue and a script in Lantern Isle, saves while playing and erases the save. Any console error fails the test.

- `BITMAKER_SHOTS=<folder>` saves screenshots, including one at the moment of a failure.
- `BITMAKER_APP=<full path of the executable>` tests a packaged app, with a PATH that has no cc65 on it.
- Aim clicks at the middle of cells. The canvas size depends on the window.

## Second emulator

jsnes runs in the tests, but Mesen is more accurate. Before finishing a milestone, or after changing
boot, NMI, mapper, scrolling or message code, run `pnpm test:mesen`. It plays every sample in Mesen, without a
window, and two of them again with enough extra code to fill several banks. It fails if video memory is written while the picture is drawn or a frame is dropped.

`tests/mesen.ts` runs `Mesen --testrunner game.nes check.lua`; the script's `emu.stop(code)` becomes the
exit code. Do not run Mesen with `--help`: it opens the app instead.
