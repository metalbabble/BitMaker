# NES runtime

The 6502 engine in `packages/target-nes/runtime`, linked with generated `game.s`.

## Cartridge

MMC1 (mapper 1), 128 KB PRG ROM, 8 KB CHR RAM, 8 KB PRG RAM. See decision 4 in
[../decisions.md](../decisions.md).

| Bank | Address | Holds |
|---|---|---|
| 0 | $8000 | Tile graphics and room data |
| 1-6 | $8000 | Unused. **Planned:** object code, more rooms, music |
| 7 | $C000, always mapped | Runtime, event code, tables |

MMC1 may start with any bank at $C000, so every bank ends with a 16-byte stub that resets the
mapper. Bank 0 is always mapped at $8000 today; anything that switches banks must restore it, and
the NMI must not depend on it.

## RAM

| Address | Use |
|---|---|
| $0000-$00FF | Zero page: expression registers, `self`, `other`, controller, pointers |
| $0100-$01FF | Stack |
| $0200-$02FF | Sprite (OAM) buffer |
| $0300-$07FF | Instance slots, then globals (up to 256 bytes) |
| $6000-$7FFF | PRG RAM. **Planned:** saves and large buffers |

## Instances

There are 24 slots stored as parallel arrays (`i_type`, `i_x_lo`, ...) so a slot number in X reaches
any field. `i_type` is 0 when free, otherwise the object's number starting at 1. Each slot has 16
bytes for the object's own variables.

## Rules for event code

- X is always the current slot (`self`). Runtime routines called from event code keep it.
- `acc` and `tmp` are 16-bit scratch registers. A and Y are free.
- `other` is only meaningful in collision events; reach it with `ldy other`.
- Long branches use the `jeq`/`jne` macros, because event bodies can be any size.

## Frame

The main loop runs game logic, fills the OAM buffer, sets `frame_ready` and waits. NMI copies OAM and
sets the scroll only when `frame_ready` is set, so a slow frame repeats the last picture rather than
showing a half-finished one. Rooms load with the display off.

## Hardware limits

| Limit | Value | When exceeded |
|---|---|---|
| Background tiles | 256 | Error. Identical tiles are shared. |
| Sprite tiles | 256 | Error. Not shared yet. |
| Sprites on screen | 64 (8x8 each) | Extra ones are not drawn that frame |
| Sprites per scanline | 8 | Warning for a room's starting layout; draw order rotates, so they flicker |
| Background palettes | One per 16x16 block | Built into the format |
| Instances | 24 | Error in a room; ignored at run time |

## Speed

Measured in `HeadlessNes` with 16x16 objects running a small step event and one collision pair:

| Objects | Result |
|---|---|
| 24 moving freely | 60 fps |
| 14 stopping at solid blocks | 60 fps |
| 16 stopping at solid blocks | 30 fps |

Solid block checks are the main cost. `tests/performance.test.ts` guards 12. Scrolling will need
part of this time, so checking only the leading edge is part of that milestone.
