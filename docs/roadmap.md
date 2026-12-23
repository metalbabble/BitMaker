# Roadmap

**Current milestone: 6.** Update this line when a milestone is finished.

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

## 4. Sound (done)

See [specs/audio.md](specs/audio.md): FamiStudio songs, a sound effect editor, sound in Play, and music in
all three samples. CI runs on Gitea.

## 5. RPG and polish (done)

See [specs/text-and-saves.md](specs/text-and-saves.md): messages and questions, status display, battery
saves, and characters that can be talked to and block a grid step. Lantern Isle is now a small RPG.

Also random numbers, loops, division, local variables and scripts ([specs/script-language.md](specs/script-language.md)),
mirrored sprites, and object code in any bank ([specs/nes-runtime.md](specs/nes-runtime.md#code-in-banks)).

## 6. Release

An app icon, installers and signing for macOS, Windows and Linux, tutorials, a trademark check on the name,
and a test on a real console.

## Later

Free 8-way scrolling, fonts users can edit, several save slots, menus with more than two choices, drum samples, music in several banks, music tracker, assembly actions, object parents, other mappers and consoles.
