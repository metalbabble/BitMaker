# BitMaker

A desktop game maker, in the spirit of GameMaker 6 and 7, whose games are real NES ROMs.

You make sprites, tiles, objects and rooms, describe behaviour with events and actions (or a small
script language), and BitMaker compiles the lot into a `.nes` file for an emulator or a real console.

**Status: early.** The compiler and NES runtime work for single-screen games. There is no editor
yet; projects are folders of JSON. See the [roadmap](docs/roadmap.md).

## Try it

Needs Node 24+, pnpm, and [cc65](https://cc65.github.io/) (`brew install cc65`).

```bash
pnpm install
```

```bash
pnpm bitmaker play samples/coin-quest
```

`play` opens the ROM in Mesen; set `BITMAKER_EMULATOR` to use another emulator. Other commands are
`check`, `build` and `shot` (screenshot).

## How it fits together

| Package | Job |
|---|---|
| `packages/format` | Project file schemas, loading and saving |
| `packages/compiler` | Actions and scripts to a typed program, independent of any console |
| `packages/target-nes` | Hardware rules, graphics, code generation and the 6502 runtime |
| `packages/emulator` | Headless emulator for tests and screenshots |
| `packages/cli` | The `bitmaker` command |
| `apps/desktop` | The Electron editor (planned) |

Start with [docs/architecture.md](docs/architecture.md). Released under the [MIT license](LICENSE).
