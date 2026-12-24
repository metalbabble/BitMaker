# BitMaker

Desktop game maker (GameMaker 6/7 style) that compiles projects to NES ROMs. TypeScript monorepo,
run directly by Node with no build step, plus a 6502 runtime assembled with ca65.

## Commands

- `pnpm verify`: typecheck and all tests. Takes a few seconds; run it before saying work is done.
- `pnpm vitest run tests/runtime.test.ts`: one test file.
- `pnpm test:app`: builds the desktop app and drives it with its window hidden. Takes about 30 seconds;
  run it after changing `apps/desktop` or anything it uses. `BITMAKER_SHOTS=<folder>` keeps
  screenshots: look at them after changing the interface.
- `pnpm test:mesen`: plays the samples in Mesen, if installed. Run it after changing boot, NMI, mapper
  scrolling or message box code.
- `pnpm app`: open the editor. `pnpm package`: build an installer for this platform.
- `pnpm bump patch`: set a new version. Pushing one to `main` publishes a release, so only when asked.
- `pnpm bitmaker check|build|play|shot samples/coin-quest`: use the compiler.
  `shot -o <file.png>` saves a screenshot; look at it after any change to drawing.

## Specs

Each spec is the source of truth for its area. Read it before changing that area, and update it in
the same change. Sections marked **Planned** are agreed designs that are not built; do not describe
them as working.

| Area | Spec |
|---|---|
| Goals and V1 scope | `docs/vision.md` |
| Packages and data flow | `docs/architecture.md` |
| Project files | `docs/specs/project-format.md` |
| Events, order, actions | `docs/specs/events-and-actions.md` |
| BitScript | `docs/specs/script-language.md` |
| Memory map, engine, limits | `docs/specs/nes-runtime.md` |
| Cameras and scrolling | `docs/specs/scrolling.md` |
| Sound | `docs/specs/audio.md` |
| Messages, status display, talking, saves | `docs/specs/text-and-saves.md` |
| Desktop editor | `docs/specs/editor.md` |
| Guide for game makers, shown in the app | `docs/guide` |
| Real console test | `docs/hardware-test.md` |
| Packages, signing, releases | `docs/releasing.md` |
| How we test | `docs/specs/testing.md` |
| Why things are this way | `docs/decisions.md` |
| Order of work, current milestone | `docs/roadmap.md` |

## Rules

1. **The project format is the contract.** The editor and compiler only meet there. Change the
   spec, `packages/format/src/schema.ts`, the sample and the tests together.
2. **Respect the layers:** `format` ← `compiler` ← `target-nes` ← apps. `compiler` must stay free of
   NES knowledge. Code for
   Node lives behind each package's `/node` entry; the editor window may only use the main entries.
   `tests/repository.test.ts` enforces this.
3. **One path for logic.** Actions lower to the script syntax tree. Never give an action its own
   code generation.
4. **Report, don't crash.** Anything a user can get wrong becomes a `Diagnostic` with a stable code
   and a `where`. Exceptions are for bugs in BitMaker.
5. **Prove behaviour on the emulated CPU.** Runtime and codegen changes need a test that builds a
   ROM and checks memory or pixels. Comparing generated assembly text is not a test.
6. **Hardware numbers live in `packages/target-nes/src/limits.ts`** (mirrored in
   `runtime/bitmaker.inc`), not scattered through the code.
7. **Stay in the current milestone.** Note other ideas in the roadmap instead of building them.
8. **Editor changes go through `store.edit`**, as pure functions from project to project, so undo
   always works. Never re-check hardware rules in the UI; show what `checkForNes` reports.
9. **Permissive licences only** (MIT, BSD, zlib, Apache-2.0). No GPL code in the app or the
   runtime, because the runtime ships inside users' games.
10. **Keep the guide true.** When a label, action, script function or limit changes, change `docs/guide` too.

## Conventions

- Only erasable TypeScript: no enums, namespaces or constructor parameter properties.
- Relative imports end in `.ts`. Packages import each other as `@bitmaker/<name>`.
- `apps/desktop/src/main` must not await `app.whenReady()` at the top level: the app never starts.
- `packages/target-nes/runtime/famistudio` is third-party and stays unmodified; its README says how to
  update it. Only NMI may call it.
- Event code can be in any bank. Runtime routines it calls must not assume the room's bank is mapped; see
  "Code in banks" in `docs/specs/nes-runtime.md`.
- Assembly: X holds the current instance in event code; document which registers a routine keeps.
- Decisions that are hard to reverse get an entry in `docs/decisions.md`.
