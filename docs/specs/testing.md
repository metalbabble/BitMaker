# Testing

`pnpm verify` runs everything. It must stay fast enough to run after every change.

| Tests | Prove |
|---|---|
| `script-semantics` | Expressions give the right answers on the emulated CPU |
| `runtime` | Events, motion, collisions, rooms and drawing |
| `compiler` | Mistakes produce the right diagnostic at the right place |
| `coin-quest` | The sample game can be played |
| `performance` | The engine keeps 60 fps at a fixed load |
| `repository` | Layering, limits shared with assembly, sample formatting |

## Writing a ROM test

`tests/helpers.ts` has `project()` (a valid empty game), `object()`, `script()` and `boot()`, which
builds and starts a ROM. Then `nes.run(frames, 'right')` plays, and `nes.peek('g_score')` reads memory
by assembler label. Globals are `g_<name>`; instance fields are arrays indexed by slot.

- Test what a player or game author would notice, not the generated assembly.
- Prefer putting many cases in one ROM; each build costs a few process launches.
- Use `test.concurrent`: every `boot()` has its own temporary folder.

## Second emulator

jsnes runs in the tests, but Mesen is more accurate. Before finishing a milestone, or after changing
boot, NMI, mapper or scrolling code, check the ROM in Mesen as well. It can run a Lua script without a
window, and the script's `emu.stop(code)` becomes the exit code:

```bash
/Applications/Mesen.app/Contents/MacOS/Mesen --testrunner game.nes check.lua
```

Do not run Mesen with `--help`: it opens the app instead. **Planned:** run this check from `pnpm
verify` when Mesen is installed.
