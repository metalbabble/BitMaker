# BitMaker

A desktop game maker, in the spirit of GameMaker 6 and 7, whose games are real NES ROMs.

You make sprites, tiles, objects and rooms, describe behaviour with events and actions (or a small
script language), and BitMaker compiles the lot into a `.nes` file for an emulator or a real console.

![The hero, two ghosts and some gems from the first tutorial](docs/guide/images/play.png)

**Status: beta.** You can make single-screen games, platformers and small role-playing games, with
music from FamiStudio, sound effects, dialogue, a status display, battery saves and scripts of your own.
The [guide](docs/guide/index.md) starts with three tutorials. It is also in the app, under Help.
What comes next is in the [roadmap](docs/roadmap.md).

## Try it

Download it for macOS, Windows or Linux from [releases](https://github.com/metalbabble/BitMaker/releases/latest). It has
everything it needs.

To run it from this repository instead, you need Node 24+, pnpm, and [cc65](https://cc65.github.io/) (`brew install cc65`).

```bash
pnpm install
```

```bash
pnpm app
```

Then start from a sample, or a new project. The first launch downloads Electron.

There is also a command line: `pnpm bitmaker play samples/coin-quest` opens the ROM in Mesen (set
`BITMAKER_EMULATOR` to use another emulator). Other commands are `check`, `build` and `shot`
(screenshot).

`pnpm package` makes an installer for the platform you are on, with cc65 included. See
[releasing](docs/releasing.md).

## How it fits together

| Package | Job |
|---|---|
| `packages/format` | Project file schemas, loading and saving |
| `packages/compiler` | Actions and scripts to a typed program, independent of any console |
| `packages/target-nes` | Hardware rules, graphics, code generation and the 6502 runtime |
| `packages/emulator` | Headless emulator for tests and screenshots |
| `packages/cli` | The `bitmaker` command |
| `apps/desktop` | The Electron editor |

Start with [docs/architecture.md](docs/architecture.md).

## Licence

BitMaker is under the [MIT license](LICENSE). The engine that goes into your games is under
[0BSD](packages/target-nes/runtime/LICENSE), so your games owe nothing, not even a credit. Games with sound include
the FamiStudio sound engine, which has [its own permissive notice](packages/target-nes/runtime/famistudio/README.md).

NES is a trademark of Nintendo. BitMaker is not connected to Nintendo, nor to GameMaker.
