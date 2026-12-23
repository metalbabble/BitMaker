# Cameras and scrolling

Each room picks one camera.

| Camera | Room size (blocks) | Moves | Like |
|---|---|---|---|
| `fixed` | 16x15 | Never | Arcade games, flip-screen adventures |
| `horizontal` | 16-256 x 15 | Left and right | Super Mario Bros. |
| `vertical` | 16 x 15-240 | Up and down | Vertical shooters, climbs |
| `grid` | 16-128 x 15-120 | Four ways, one axis at a time, resting on whole blocks | Final Fantasy, Dragon Quest |

Rooms with different cameras can link to each other. Limits live in `ROOM_SIZES` in `limits.ts`.

## Following

- A room's `follow` names an object. The camera centres the first instance of it and stops at the
  room's edges. If that instance goes away, another of the same object takes over; if there is none,
  the camera waits.
- The camera moves at most 8 pixels per frame (`grid`: 4). A faster object is caught up with later.
- To scroll by itself, a room can follow an object that has no sprite and a constant speed.
- Scripts can read `camera_x` and `camera_y`, but not set them.

## Why `grid` is separate

The NES holds two screens of background. Moving on both axes at once means updating rows and columns
together and causes wrong colours at the edges. RPGs of the time avoided this: the hero moves one
whole block at a time along one axis, and the map slides to match. That gives large four-way maps
with a small, predictable cost per frame.

`grid_move(direction, speed)` starts such a step. It sets the speed for 16, 8 or 4 frames, so normal
motion does the moving and the wall check. It does nothing while a step is under way. Scripts that
also set `hspeed` or `vspeed` will disturb it. A step also stops for
objects with `blocksSteps`; see [text-and-saves.md](text-and-saves.md#talking).

If the followed object moves freely instead, the camera still works, but trails it block by block.

## How it works

`camera.s` moves the camera and queues video writes; `room.s` loads rooms and instances.

- **Ring buffer.** Background memory holds 32 columns or 30 rows of blocks. Map column `c` always goes
  to column `c mod 32`, and row `r` to `r mod 30`. When a new column or row comes into view, it is read
  from the map, queued in `vram_buf`, and written by NMI in the blank that moves the picture.
- **Mirroring** is set per room: horizontal for `vertical`, vertical for the rest.
- **Vertical grid steps.** With this mirroring the screen is as tall as background memory, so the row
  coming in replaces the row going out. It is swapped in three parts: upper tiles 4 pixels into a
  block, colours at 8, lower tiles at 12. What is wrong stays within 8 pixels of the top and bottom
  during a step, and there is nothing wrong at rest. TVs hide those pixels, and so does Play; some
  emulators show them. What is loaded depends only on `cam_y`, so turning back is safe.
- **Maps** are stored uncompressed, one byte per block, so a wall check is a table lookup. A room and
  its instances must fit in one 16 KB bank. Seven banks hold rooms; bank 0 shares with tile graphics.
- **Collision** reads the map through `row_lo`/`row_hi`, never background memory.

## Instances

A scrolling room can place 200 instances, though only 24 can be active.

- An instance loads when its place comes within about 3-5 blocks of the screen, and is removed when it
  is more than 128 pixels outside.
- A removed instance comes back at its starting place, with fresh variables, once that place has been
  off screen. A destroyed one does not come back until the room is loaded again.
- Objects without a sprite, and the followed object, are always active. Use one for score keeping.
- Instances created by script are removed too when far away, so bullets clean up after themselves.
- `fixed` rooms load everything and remove nothing.

**Planned:** a setting to keep an object active everywhere.

## Tests

- `tests/scrolling.test.ts` compares every pixel of every frame with the map: end to end and back at 3
  pixels per frame, loops round a grid map at each speed, and the corners of the largest rooms.
- `tests/scrolling-samples.test.ts` plays both scrolling samples through.
- `tests/performance.test.ts`: 8 wall-checking objects in a scrolling room, with no dropped frames.
- `pnpm test:mesen` checks that video writes finish in time.
