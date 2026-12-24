# Testing

`pnpm verify` runs everything except the app test. It must stay fast enough to run after every change.

| Tests | Prove |
|---|---|
| `script-semantics` | Expressions give the right answers on the emulated CPU |
| `runtime` | Events, motion, collisions, rooms and drawing |
| `compiler` | Mistakes produce the right diagnostic at the right place |
| `coin-quest` | The sample game can be played |
| `performance` | The engine keeps 60 fps at a fixed load, and collision events for absent objects cost next to nothing |
| `repository` | Layering, limits shared with assembly, sample formatting |
| `project-editing` | Saving, loading, and renames that update scripts |
| `scrolling` | The background against the map on every frame; loading and unloading instances; grid steps |
| `scrolling-samples` | Both scrolling samples, played to the end |
| `scripts` | Loops, locals, scripts, random numbers, mirrored sprites, and code spread over banks |
| `release` | Versions only go up, and the changelog covers the current one |
| `power-on` | Samples start the same with junk in every memory, as on a real console |
| `hardware-test` | The game for real consoles reaches each screen and keeps its save |
| `guide` | Every example in `docs/guide` compiles, and tutorials 2 and 3 are built from their own text and played |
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

`pnpm test:app` starts the real Electron app four times with hidden windows. One run makes a game from
nothing through the interface, plays it, saves it, then checks the saved game in the emulator. The
second opens the guide and Coin Quest, the third writes dialogue and a script in Lantern Isle, saves while playing and erases the save, and the fourth does what
`docs/guide/1-first-game.md` says, step by step. Any console error fails the test.

- `BITMAKER_SHOTS=<folder>` saves screenshots, including one at the moment of a failure.
- `BITMAKER_GUIDE_SHOTS=1` takes the guide's pictures again.
- `BITMAKER_APP=<full path of the executable>` tests a packaged app, with a PATH that has no cc65 on it.
- Aim clicks at the middle of cells. The canvas size depends on the window.

## Real console

See [hardware-test.md](../hardware-test.md). `boot(project, frames, { junk: 1 })` starts a ROM with junk in memory.

## Second emulator

jsnes runs in the tests, but Mesen is more accurate. Before finishing a milestone, or after changing
boot, NMI, mapper, scrolling or message code, run `pnpm test:mesen`. It plays every sample in Mesen, without a
window, and two of them again with enough extra code to fill several banks,
then goes through the hardware test. It fails if video memory is written while the picture is drawn or a frame is dropped.

`tests/mesen.ts` runs `Mesen --testrunner game.nes check.lua`; the script's `emu.stop(code)` becomes the
exit code. Do not run Mesen with `--help`: it opens the app instead.
