# Desktop editor

**Planned** for milestone 2. Nothing here is built.

## Shape

Like GameMaker 6/7: a resource tree on the left, editors opening in the main area, and a toolbar
with Save, Check and Play. A panel along the bottom lists problems, and clicking one opens the
resource at the right place. Budget meters are always visible.

## Editors

| Editor | Must have |
|---|---|
| Sprite | Pencil, fill, select, frames with preview, NES palettes only |
| Tileset | 16x16 blocks, palette and solid per block, shared tile count |
| Palette | The NES's 64 colours; shows every resource using a palette |
| Object | Sprite, variables, event list, action list with drag and drop, script editor |
| Room | Paint blocks, place instances on a grid, camera and size, overlay for crowded scanlines |
| Settings | Name, start room, globals |

## Structure

- Electron, React and Vite, in `apps/desktop`.
- Main process: files, `buildNesRom`, external emulator. Renderer: `contextIsolation` and `sandbox`
  on, no Node access, typed preload bridge.
- The open project is one immutable `Project` value. Every edit is a command, which gives undo and
  redo across all editors.
- `checkForNes` runs shortly after each edit. Do not re-implement its rules in the UI.
- Renaming a resource updates every reference, including inside scripts, using the parser rather
  than text search.
- Action forms are generated from one description per action, so a new action does not need a new
  form.

## Play

- **Built in:** runs the ROM with jsnes in a window, with keyboard and gamepad input.
- **External:** opens the ROM in the configured emulator. Mesen is suggested for its accuracy.

cc65 ships inside the app, so users install nothing.
