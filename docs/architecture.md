# Architecture

```
project folder (JSON)
   │  format: load, check shape
   ▼
Project ──► compiler: lower actions, parse scripts, resolve names, check types
   │                    │
   │                    ▼
   │              Program (typed IR)
   ▼                    ▼
target-nes: hardware rules + graphics packing + code generation
   │
   ▼
game.s + runtime/*.s ──► ca65 / ld65 ──► game.nes, labels, sizes
```

## Packages

| Package | May import | Notes |
|---|---|---|
| `format` | nothing | Schemas (zod), `parseProject`, `serializeProject`, `Diagnostic` |
| `compiler` | `format` | `compile(project)` returns a `Program`; `renameInProject` updates every reference. Knows no console. |
| `target-nes` | `format`, `compiler` | `checkForNes` (fast, no tools) and `buildNesRom` |
| `emulator` | nothing | `HeadlessNes`, wrapping jsnes; also starts external emulators |
| `cli`, `apps/desktop` | all | Anything reusable belongs in a package |

`format`, `target-nes` and `emulator` have two entries. The main one is safe in a browser; `/node`
(such as `@bitmaker/target-nes/node`) needs Node for files and programs.

`tests/repository.test.ts` enforces all of this.

## Two ways to run the compiler

- `checkForNes(project)` takes no files or tools. The editor calls it after every edit to show
  problems and budgets.
- `buildNesRom(project, dir)` also assembles, and adds ROM bank sizes to the budgets.

## Diagnostics

Every user mistake is `{ severity, code, message, where, line?, column? }`. `where` is
`file#path.to[0].field`, which the editor turns into a jump link. Codes are stable: tests and the
editor depend on them. An error blocks the ROM; a warning does not.

## The IR

`packages/compiler/src/ir.ts` is all a target sees of game logic. Names are resolved, types are
explicit and numbers are 16-bit. A new console would be a new `target-*` package that reads the same
IR. We have one target, so there is deliberately no plugin interface yet.

## Desktop app

Electron with React. The main process owns files, builds and external emulators. The renderer is
sandboxed and talks to it through the typed bridge in `apps/desktop/src/shared/bridge.ts`. See [specs/editor.md](specs/editor.md).
