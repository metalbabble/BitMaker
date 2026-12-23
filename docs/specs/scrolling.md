# Cameras and scrolling

Each room picks one camera. Only `fixed` is built; the rest are **Planned** for milestone 3.

| Camera | Room size (blocks) | Moves | Like |
|---|---|---|---|
| `fixed` | 16x15 | Never | Arcade games, flip-screen adventures |
| `horizontal` | up to 256x15 | Left and right, any speed | Super Mario Bros. |
| `vertical` | 16 x up to 240 | Up and down, any speed | Vertical shooters, climbs |
| `grid` | up to 128x128 | Four ways, one 16-pixel step at a time | Final Fantasy, Dragon Quest |

Rooms with different cameras can link to each other.

## Why `grid` is separate

The NES holds two screens of background. Moving on both axes at once means updating rows and columns
together and causes wrong colours at the edges. RPGs of the time avoided this: the hero moves one
whole block at a time along one axis, and the map slides to match. That gives large four-way maps
with a small, predictable cost per frame.

## Planned design

- **Mirroring** is set per room through MMC1: vertical for `horizontal` and `grid`, horizontal for
  `vertical`.
- **Streaming:** the main loop queues one row or column of blocks (tiles and attributes) in a RAM
  buffer, and NMI copies it. A grid step takes 8 or 16 frames, so the work is spread out.
- **Vertical grid steps:** the screen is exactly as tall as the background memory, so the row coming
  in replaces the row going out. It must be written in halves timed to the step and kept inside the
  8 pixels that most TVs hide at the top and bottom. Prototype this first; it is the riskiest part.
- **Collision** reads the room map from ROM with room coordinates, not the background memory.
- **Positions** are already 16-bit. Drawing subtracts the camera position.
- **Grid movement** is a built-in behaviour: script asks for a step (`grid_move(direction)`), and the
  runtime checks the target block, moves the object and scrolls. The camera follows one object.
- **Off-screen instances:** big maps will list more than 24. Instances load as the camera nears them
  and unload when far away.
- **Map storage:** a 128x128 map is 16 KB uncompressed, a whole bank. Compress rows, or build maps
  from 2x2 groups of blocks; decide with measurements.

## Acceptance tests

- Walk a loop around a 64x64 grid map and return: the screen must match a fresh draw exactly.
- Scroll a horizontal room end to end and back at 3 pixels per frame, with the same check.
- No dropped frames with 8 wall-checking objects on screen.
