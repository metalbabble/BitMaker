# Project format

Version 1. Defined by `packages/format/src/schema.ts`; this page explains it.

A project is a folder. One file per resource keeps version control diffs small.

```
project.json          name, start room, globals, palettes, text
sprites/<name>.json
tilesets/<name>.json
objects/<name>.json
rooms/<name>.json
scripts/<name>.json
songs/<name>.json
sounds/<name>.json
build/                output; not part of the project
```

- A resource's name is its file name. Names are lowercase identifiers, unique across all
  resource types, because scripts refer to them directly. Built-in script names are reserved.
- Unknown fields are errors, so typing mistakes do not pass silently.
- Files are saved by `stringifyResource`, so saving without changes produces no diff.
- Saving writes only files that changed, and deletes only files the project itself used to have. Other
  files in the folder are left alone.

## project.json

| Field | Meaning |
|---|---|
| `format` | `1` |
| `target` | `"nes"` |
| `startRoom` | Room shown first |
| `globals` | Variables read in scripts as `global.name` |
| `palettes` | `backdrop`, plus four `background` and four `sprites` palettes of three colours |
| `text` | Colours of messages and the status display; see [text-and-saves.md](text-and-saves.md#settings). Optional |

Colours are NES palette numbers, 0-63. Colour 0 of every palette is the backdrop, and is
transparent in sprites.

Variables are `{ name, type, initial }`, where type is `byte`, `int` or `fixed`
(see [script-language.md](script-language.md)).

## Sprites

`width` and `height` (multiples of 8, up to 64), `palette` 0-3, `frameDuration` (game frames per
image, 0 for no automatic animation) and `frames`. A frame is one string per pixel row with
characters `0`-`3`.

## Tilesets

A list of 16x16 `blocks`, each with a `name`, `palette`, `solid` flag and `pixels`. Blocks are 16x16
because that is the smallest area the NES can give its own background palette.

## Objects

`sprite` (or null), `tileCollision` (built-in motion stops at solid blocks), `blocksSteps` (other
instances cannot `grid_move` onto it; off if left out), `variables` and
`events`. An object may have each event once. See [events-and-actions.md](events-and-actions.md).

## Rooms

`tileset`, `camera` (`fixed`, `horizontal`, `vertical` or `grid`), `follow` (the object a moving camera
keeps in view, or null), `width` and `height` in blocks, `tiles` (rows of block numbers) and
`instances` (`object`, `x`, `y` in pixels). Sizes for each camera are in [scrolling.md](scrolling.md).

## Scripts

`parameters` (up to 8, each with `name` and `type`, `int` or `fixed`), `returns` (`int`, `fixed` or null) and
`code`. See [script-language.md](script-language.md#scripts).

## Songs and sounds

A song has `format` (`famistudio`) and `source`, the lines of the exported file. A sound has `channel`
and equally long `pitch`, `volume` and `tone` lists. See [audio.md](audio.md).

## Changing the format

While BitMaker is unreleased, change version 1 in place and update the samples. After the first
release, every change raises `format` and comes with a migration that runs on load.
