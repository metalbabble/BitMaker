# Text, status display and saves

## Messages

| Script | Action | Does |
|---|---|---|
| `message_show("text");` | Show message | Opens a box, types the text, waits for A, closes |
| `if (message_ask("text")) { }` | Ask yes or no | The same, then a Yes/No choice. B means No |

- The game stops while a box is open: no events, movement or alarms. Music goes on. The event carries on
  with its next line when the box closes, so several messages can follow each other.
- The box covers 14x4 blocks: near the bottom, or near the top when the instance running the event is in the
  lower half of the screen. Sprites level with the box are hidden while it is open.
- Text is wrapped to 3 lines of 24 characters when the game is built, with more pages as needed.
  `\n` in script, or a new line in an action, starts a new line. A question needs its last line for the answers. Holding A or B types faster.
- `{gold}` or `{global.gold}` shows a `byte` or `int` variable. Write `other.` values to a variable first.
- Characters: printable ASCII, except `{` and `}`.
- Not in create events, which can run before the room is on screen: `message-in-create`. Use
  `alarm_set(0, 1);` and the alarm event.
- The press that closes a box does not count as pressed for the events after it.

## Status display

| Script | Action |
|---|---|
| `draw_text(x, y, "text");` | Draw text |
| `draw_number(x, y, value);` | Draw number |
| `draw_sprite(x, y, sprite, image);` | Draw sprite |

Positions are on the screen, not in the room. Things are drawn for one frame, so call these in step
events. An object without a sprite is a good home, as it is always active.

They use hardware sprites, because the background moves with the camera. That costs one of the 64
sprites per character, and only 8 fit on a line, counting everything else there. Status sprites come first, so
other sprites flicker instead. At most 32 are drawn; the rest are left out.

## Talking

An object with **Blocks grid steps** (`blocksSteps`) stops other instances from stepping onto it.
`interact();` runs the `interact` event of the instance one block ahead of this one, in the direction it last
tried to `grid_move`; at first, down. Nothing happens during a step or if nothing there has that event.

A step only checks where instances are now, so two that step into one empty block in the same frame can
still meet.

## Saves

| Script | Action | Does |
|---|---|---|
| `game_save();` | Save game | Stores all global variables and the current room |
| `game_load();` | Load game | Brings them back and goes to that room. Does nothing without a save |
| `save_exists()` | | Condition |

There is one save. Instances are not saved: keep what matters in globals, and use it in create events.
A save only loads in a game with the same name, globals and rooms, so changing those discards it.

## Settings

`project.json` has `text`: `palette` (background palette of the box), `paper` and `ink` (its colours 0-3), and
`spritePalette` (for the status display, which uses the same `ink` with no paper).

## How it works

Each part is only in games that use it.

- **Tiles.** Only characters a game uses take tiles: background tiles for messages, sprite tiles for the
  status display. The font is `font.ts`. **Planned:** fonts users can edit.
- **Box.** Nine extra blocks draw the border. `message.s` points the rows of the map under the box at
  copies in PRG RAM with those blocks in them, and `queue_row` draws them, one block row per frame, inside the
  usual video budget. Closing puts the pointers back and draws the rows again. This works with every camera.
- **Waiting.** `message_show` runs its own small frame loop inside the event. It must keep `self` and `other`.
- **Text** lives in the room banks. `text.ts` writes it: 0 end, 1 new line, 2 new page, 3 number,
  then characters from 4.
- **Saves** are at $7C00 and $7E00 (`saveAddress`), two copies: a 4-byte signature of the game, room, globals
  and a checksum. They are written one after the other, so turning the console off halfway leaves one good copy.
  The ROM header marks the battery.

Play keeps each project's save in the editor's own storage, and has an Erase save button.
