# Roadmap

**Current milestone: 2.** Update this line when a milestone is finished.

## 1. Thin slice (done)

Project files compile to a working ROM from the command line: fixed rooms, sprites, events, actions,
BitScript, tile and object collisions. Sample: Coin Quest.

## 2. Editor

The app described in [specs/editor.md](specs/editor.md), able to build Coin Quest from nothing.

1. App shell, open and save, resource tree, Play in the app and externally
2. Room, sprite, tileset and palette editors
3. Object editor with actions and script
4. Problems panel, budget meters, undo everywhere
5. Bundle cc65 for each platform

## 3. Scrolling

See [specs/scrolling.md](specs/scrolling.md). Cheaper wall checks first, then `horizontal`,
`vertical`, `grid`, and activating instances near the camera. Samples: a platformer and an overworld.

## 4. Sound

See [specs/audio.md](specs/audio.md). Includes the first real use of ROM bank switching.

## 5. RPG and polish

Text and dialogue boxes, status display, battery saves, remaining script features, sprite flipping,
object code in several banks. Sample: a small RPG.

## 6. Release

Installers and signing for macOS, Windows and Linux, tutorials, CI, a trademark check on the name,
and a test on a real console.

## Later

Free 8-way scrolling, music tracker, assembly actions, object parents, other mappers and consoles.
