# BitMaker

A desktop game maker, in the spirit of GameMaker 6 and 7, whose games are real NES ROMs.

You make sprites, tiles, objects and rooms, describe behaviour with events and actions (or a small
script language), and BitMaker compiles the lot into a `.nes` file for an emulator or a real console.

**Status: early.** You can make and play scrolling games in the editor, from platformers to RPG
overworlds. Games have music from
FamiStudio, sound effects, dialogue, a status display and battery saves, and
scripts of your own. See the [roadmap](docs/roadmap.md).

## Try it

Needs Node 24+, pnpm, and [cc65](https://cc65.github.io/) (`brew install cc65`).

```bash
pnpm install
```

```bash
pnpm app
```

Then open one of the `samples` (`coin-quest`, `sky-hop` or `lantern-isle`), or start a new project. The first launch downloads Electron.

There is also a command line: `pnpm bitmaker play samples/coin-quest` opens the ROM in Mesen (set
`BITMAKER_EMULATOR` to use another emulator). Other commands are `check`, `build` and `shot`
(screenshot).

`pnpm package` makes an installer for the platform you are on, with cc65 included.

## How it fits together

| Package | Job |
|---|---|
| `packages/format` | Project file schemas, loading and saving |
| `packages/compiler` | Actions and scripts to a typed program, independent of any console |
| `packages/target-nes` | Hardware rules, graphics, code generation and the 6502 runtime |
| `packages/emulator` | Headless emulator for tests and screenshots |
| `packages/cli` | The `bitmaker` command |
| `apps/desktop` | The Electron editor |

Start with [docs/architecture.md](docs/architecture.md). Released under the [MIT license](LICENSE). Games
with sound include the FamiStudio sound engine, which has [its own permissive notice](packages/target-nes/runtime/famistudio/README.md).
