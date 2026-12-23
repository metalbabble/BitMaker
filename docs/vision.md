# Vision and V1 scope

## What we are making

GameMaker 6 and 7 let a beginner make something move in minutes, then grow from actions into code
without changing tools. BitMaker brings that to a real console: the output is always a playable NES
ROM.

## Principles

1. **Events first.** Objects react to events. That model carries over from GameMaker nearly intact.
2. **Limits are visible, not surprising.** Tiles, palettes, sprites per line, memory and speed are
   shown while the user works, in plain language, before they become a broken game.
3. **Honest hardware.** If BitMaker accepts it, it runs on a real NES. Differences from GameMaker
   (whole-number variables, a cap on instances) are explained rather than hidden.
4. **No dead ends.** Actions and script mix freely.

## V1 includes

- Editors for sprites, tilesets, palettes, objects, rooms, sound effects and game settings
- Events with actions and BitScript
- Room cameras: fixed, horizontal, vertical, and RPG-style grid scrolling
- Text and dialogue boxes, and battery saves, enough for a small RPG
- Imported FamiStudio music
- Play inside the app, or in an external emulator
- macOS, Windows and Linux

## V1 leaves out

Free 8-way scrolling, a built-in music tracker, raw assembly actions, other consoles, PAL timing,
two players and online features. Nothing in the design should block them.

## Done when

Someone who has never programmed a console can make each of these without leaving BitMaker (except
to compose music): a single-screen arcade game, a side-scrolling platformer, and a small RPG with a
scrolling overworld, a town and a conversation.
