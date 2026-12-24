# BitMaker Guide

BitMaker makes games for the Nintendo Entertainment System: real ones, that run on the console itself or in an emulator.

## Start here

1. [Gem Hunt](1-first-game.md): your first game, from an empty project. About 30 minutes.
2. [Platform game](2-platform-game.md): running, jumping, scrolling and enemies.
3. [Role-playing game](3-role-playing-game.md): a map, conversations, a quest and saves.

Or choose **File > New from Sample** and take a finished game apart. The copy is yours to change.

## The parts of a game

- **Sprites** are pictures that move.
- **Tilesets** are collections of blocks, 16 pixels wide and high, that make up the scenery.
- **Objects** are the things in the game: a hero, a coin, an enemy. An object has a sprite, and **events** that say what it does.
- **Rooms** are levels. You paint them with blocks and place objects in them. Each placed object is an **instance**.
- **Scripts** are pieces of code that several objects can share.
- **Music** comes from [FamiStudio](https://famistudio.org), a free program. **Sounds** you make here.
- **Palettes** hold the colours. **Globals** holds the variables that the whole game shares. **Settings** holds the game's name and first room.

An event runs when something happens, such as a button press or two objects touching. It holds a list of **actions**. For anything the actions don't cover, the **Run script** action takes a few lines of [code](script.md).

## Keys

| | |
|---|---|
| Play, and open in an emulator | F5, F6 |
| Undo, redo | Ctrl+Z, Ctrl+Shift+Z (Command on a Mac) |
| In Play: move, A, B | Arrow keys, X, Z |
| In Play: Start, Select | Enter, Shift |

A gamepad works in Play too.

## Look things up

- [Script](script.md): everything the language can do
- [NES limits](limits.md): why there are only so many colours, and how to live with it
- [Real consoles](real-console.md): playing your game on a real NES
