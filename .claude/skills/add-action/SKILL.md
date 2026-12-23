---
name: add-action
description: Steps for adding a BitMaker action, event or script function from project format to working ROM. Use when asked to add or change something a game author can do in events.
---

# Add an action, event or script function

Work in this order; each step gives the next something to check against.

1. **Spec.** Describe it in `docs/specs/script-language.md` (function) and
   `docs/specs/events-and-actions.md` (action or event): arguments, types, what happens at the limits,
   and when it takes effect.
2. **Script function.** In `packages/compiler/src/check.ts`, check its arguments and return IR. Reuse
   existing IR where possible; otherwise extend `ir.ts`, in terms any console could support.
3. **NES code.** Handle new IR in `packages/target-nes/src/codegen.ts`. Put anything longer than a few
   instructions in a runtime routine that keeps X, and declare it in `runtime/bitmaker.inc`.
4. **Action.** Add it to `Action` in `packages/format/src/schema.ts` (both the type and the schema) and
   lower it to the script function in `packages/compiler/src/lower.ts`. Describe its form in
   `apps/desktop/src/renderer/actions.ts`, and update `rename.ts` if it holds names or expressions. For an event, extend
   `GameEvent`, `compile.ts` and the dispatch tables.
5. **Tests.** A ROM test for the behaviour (`tests/runtime.test.ts`, or the file for its area), and a case in
   `tests/compiler.test.ts` for each mistake a user can make.
6. **Finish.** Remove any **Planned** mark, run `pnpm verify`, then ask the `spec-guardian` agent to
   review, and `nes-reviewer` if you changed the runtime.
