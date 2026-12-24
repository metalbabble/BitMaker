# Desktop editor

The Electron app in `apps/desktop`.

## Shape

Like GameMaker 6/7: a resource tree on the left, editors in tabs in the main area, and a toolbar with
Save, Undo, Redo, Open in emulator and Play. The bottom panel lists problems (click one to go to it)
and shows how much of each NES limit is used. ROM bank sizes appear there after the first build.

## Editors

| Editor | Does |
|---|---|
| Sprite | Pencil, fill, box, select and move, copy and paste, flip, shift; frames with a live preview |
| Tileset | The same pixel tools on 16x16 blocks; palette and solid per block |
| Palettes | The NES colours, and what uses each palette (a long list is shortened; point at it to see it all) |
| Object | Sprite, tile collision, blocking grid steps, variables, events, and nested actions placed by click or drag |
| Script | Parameters, result and code, with problems below it |
| Song | Import from FamiStudio, listen, replace with a new export |
| Sound | Presets; draw pitch, volume and tone per frame; listen |
| Room | Paint, fill and box for blocks; place and move instances with snapping; crowded scanlines striped; camera, followed object, size and zoom |
| Globals | Global variables: name, type and starting value |
| Settings | Name, first room, text colours, external emulator |

Changing camera also gives the room a size that camera allows. Making a room smaller cuts off blocks and
instances; undo brings them back. `BlockMap` redraws only the blocks that changed, which keeps painting
quick on the largest map.

## State

- The open project is one immutable `Project` in `store.ts`. Every change goes through
  `store.edit(label, change, merge?)`, which gives undo across all editors. `merge` joins quick edits
  to the same thing, such as typing, into one step.
- A drag is a local draft, committed when the pointer is released.
- "Unsaved" means the project is not the same object as the last one saved, so undoing back to it
  counts as saved.
- Names and numbers apply on Enter or when focus leaves, and only if valid. Script and expressions
  apply as you type, with problems shown beside the action.
- Renames use `renameInProject`, which parses scripts, so only real references change.
- Deleting a resource does not touch what used it. The problems list shows what to fix, and undo
  brings it back.

## Actions

`actions.ts` describes each action's title, group and fields; the forms are generated from it. A new
action needs an entry there and no new form. Any action with `then` and `else` lists nests others. Messages say
how many boxes they take, counted by the same code that lays them out for the ROM. `actionTree.ts` holds the pure edits to nested lists.

## Main process

- It owns files, dialogs, builds and external emulators. `contextIsolation` and `sandbox` are on, and
  navigation and new windows are blocked.
- The renderer never passes a path to write to. Main remembers the open folder, `openRecent` only
  accepts folders in its own list, and `writeProjectFiles` refuses unexpected file names.
- Builds go to `<project>/build`, one at a time, and use what is on screen, saved or not.

## Play

- **Built in:** jsnes in a dialog, at the console's 60.1 frames per second, with keyboard and gamepad.
  The outer 8 pixels are hidden, as on most TVs. Has sound, with a Mute button.
  Each project's save is kept in local storage under its folder, until Erase save.
- **External:** opens the ROM in the chosen emulator, or Mesen. The ROM is named after the game, because
  emulators name saves after the ROM.
- **Export ROM** (Game menu) builds first and reports problems as Play does, then asks where to save. It suggests the
  game's name in the project's folder. Cancelling saves nothing.

## Packaging

`pnpm package` builds the app and its installer, for the system it runs on; `pnpm --filter @bitmaker/desktop
package:folder` skips the installer. The package holds this machine's ca65 and ld65, the runtime, the samples, the
guide and everyone's licences. The icon is drawn by `scripts/icon.ts`. Signing, Windows, Linux and releases:
[releasing.md](../releasing.md).

## Samples, version and guide

- **New from Sample** copies a sample into a new folder and opens the copy. `src/shared/samples.ts` lists them.
- **The start screen** has the icon's crumbling blocks down its left edge. They are decoration: hidden from screen readers
  and never under the content.
- **The version** is beside the name on the start screen and in About BitMaker (the app menu on macOS, Help elsewhere).
- **Help > BitMaker Guide** (F1) opens `docs/guide` in a window of its own. `scripts/guide.ts` makes its pages when
  the app is built, and knows only the Markdown those pages use. The window runs no scripts, and only opens
  `https` links, in the browser.
- The guide is for game makers and the specs are for people working on BitMaker. When a label, action or script
  function changes, change both. Tests check the guide's code, links and first tutorial.

## Planned

Save as, script highlighting and completion, reordering blocks, and room previews in the tree.
