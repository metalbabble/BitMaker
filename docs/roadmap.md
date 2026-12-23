# Roadmap

**Current milestone: 4.** Update this line when a milestone is finished.

## 1. Thin slice (done)

Project files compile to a working ROM from the command line: fixed rooms, sprites, events, actions,
BitScript, tile and object collisions. Sample: Coin Quest.

## 2. Editor (done, except Windows and Linux packages)

The desktop app in [specs/editor.md](specs/editor.md): every editor, undo, problems, budgets, Play and
external emulators, and a macOS package with cc65 inside.

Left over: build and test the Windows and Linux packages on those systems. Do it with CI in milestone
6, or sooner if someone needs them.

## 3. Scrolling (done)

See [specs/scrolling.md](specs/scrolling.md): `horizontal`, `vertical` and `grid` cameras, instances that
load near the screen, cheaper wall checks that stop flush, and rooms spread over seven ROM banks.
Samples: Sky Hop (platformer) and Lantern Isle (overworld).

## 4. Sound

See [specs/audio.md](specs/audio.md). Rooms already keep their own bank mapped while they run, so music
needs a way to switch banks from NMI and back. NMI also has only about 3 scanlines to spare after a
column upload, so play sound after the video writes.

## 5. RPG and polish

Text and dialogue boxes, status display, battery saves, remaining script features, sprite flipping,
object code in several banks, characters that block a grid step. Sample: a small RPG.

## 6. Release

An app icon, installers and signing for macOS, Windows and Linux, tutorials, CI, a trademark check on the name,
and a test on a real console.

## Later

Free 8-way scrolling, music tracker, assembly actions, object parents, other mappers and consoles.
