# Roadmap

**Current milestone: 3.** Update this line when a milestone is finished.

## 1. Thin slice (done)

Project files compile to a working ROM from the command line: fixed rooms, sprites, events, actions,
BitScript, tile and object collisions. Sample: Coin Quest.

## 2. Editor (done, except Windows and Linux packages)

The desktop app in [specs/editor.md](specs/editor.md): every editor, undo, problems, budgets, Play and
external emulators, and a macOS package with cc65 inside.

Left over: build and test the Windows and Linux packages on those systems. Do it with CI in milestone
6, or sooner if someone needs them.

## 3. Scrolling

See [specs/scrolling.md](specs/scrolling.md). Cheaper wall checks first, then `horizontal`,
`vertical`, `grid`, and activating instances near the camera. Samples: a platformer and an overworld.

## 4. Sound

See [specs/audio.md](specs/audio.md). Includes the first real use of ROM bank switching.

## 5. RPG and polish

Text and dialogue boxes, status display, battery saves, remaining script features, sprite flipping,
object code in several banks. Sample: a small RPG.

## 6. Release

An app icon, installers and signing for macOS, Windows and Linux, tutorials, CI, a trademark check on the name,
and a test on a real console.

## Later

Free 8-way scrolling, music tracker, assembly actions, object parents, other mappers and consoles.
