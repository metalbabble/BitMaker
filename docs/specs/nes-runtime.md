# NES runtime

The 6502 engine in `packages/target-nes/runtime`, linked with generated `game.s`.

## Cartridge

MMC1 (mapper 1), 128 KB PRG ROM, 8 KB CHR RAM, 8 KB PRG RAM. See decision 4 in
[../decisions.md](../decisions.md).

| Bank | Address | Holds |
|---|---|---|
| 0 | $8000 | Tile graphics, used only at boot, rooms, messages and object code |
| 1-5 | $8000 | Rooms, messages and object code |
| 6 | $8000 | The sound engine, songs and effects, or rooms in a game without sound |
| 7 | $C000, always mapped | Runtime, tables, scripts and object code |

MMC1 may start with any bank at $C000, so every bank ends with a 16-byte stub that resets the
mapper. The current room's bank is at $8000 while the engine runs, because wall checks
and scrolling read the map; event code may have its own bank there instead. NMI maps the sound bank and then restores `prg_bank`. The main loop must set
`prg_bank` first and switch with `MAIN_MMC1_WRITE`, or NMI could cut in halfway; see [audio.md](audio.md).

## Code in banks

Each script, and all events of each object, is one piece of code in its own segment (`SCRIPT0`, `OBJ1`...).
Only the linker knows sizes, so `toolchain.ts` links twice: once to measure the pieces, then with each in the bank
that `place.ts` chose. Bank 7 fills up first, scripts before objects, because calls there need no switch.
The rest goes where rooms left space. A piece must fit in one bank: `too-much-code`.

- `call_banked` maps an event's bank and calls it. `obj_bank` and `script_bank` say where code is.
- Event code may only use the runtime (bank 7), its own bank and RAM. A routine that events call and that reads
  the map must map the room first and put the caller's bank back, as `tile_solid` and `message` do. The engine
  itself calls `solid_at`.
- The main loop calls `map_room` after running events. `instance_create`, `interact` and `call_script` put
  the caller's bank back.
- A 0 in the high byte of an event table means there is no such event.

## RAM

| Address | Use |
|---|---|
| $0000-$00FF | Zero page: expression registers, 16 local variables, `self`, `other`, controller, pointers |
| $0100-$01FF | Stack |
| $0200-$02FF | Sprite (OAM) buffer |
| $0300-$07FF | Instance slots, then globals (up to 256 bytes) |
| $6000-$7BFF | PRG RAM (segment `WRAM`): video queue, map row addresses, placed instances, message box rows. Not cleared at boot |
| $7C00-$7FFF | Two copies of the save; see [text-and-saves.md](text-and-saves.md). Marked battery-backed only in games that save |

## Instances

There are 24 slots stored as parallel arrays (`i_type`, `i_x_lo`, ...) so a slot number in X reaches
any field. `i_type` is 0 when free, otherwise the object's number starting at 1. Each slot has 16
bytes for the object's own variables.

`type_count` holds how many slots each type has now. `instance_create` and `free_slot` keep it, so nothing else may
write `i_type`, except `load_room`, which clears both. Collision events for absent objects are skipped with it, and
scripts read it with `instance_count`.

## Sprites

Each sprite has a list of tile numbers, `spr_tiles`: every frame, row by row. When any sprite in the game has a blank
8x8 piece, `BLANKS` is defined and sprite tile 0 is the blank one, which is never drawn.

## Rules for event code

- X is always the current slot (`self`). Runtime routines called from event code keep it.
- `acc` and `tmp` are 16-bit scratch registers. A and Y are free.
- Local variables are words at `locals`, numbered from 0. Everything shares them, so a call to a script,
  `instance_create` or `interact` first pushes the ones in use, and pulls them back afterwards. Arguments
  arrive in locals 0 and up; results in `acc`.
- `other` is only meaningful in collision events; reach it with `ldy other`.
- Long branches use the `jeq`/`jne` macros, because event bodies can be any size.

## Frame

The main loop runs game logic, fills the OAM buffer, sets `frame_ready` and waits. NMI copies OAM, writes
the video queue and sets the scroll only when `frame_ready` is set, so a slow frame repeats the last picture rather than
showing a half-finished one. Rooms load with the display off.

A message runs this loop itself, from inside an event, without the game logic; `message.s` keeps `self`
and `other` for the event that is waiting. Engine files for messages, the status display and saves are only
assembled when a game uses them (`FEATURES` in `src/text.ts`, passed as `-D`).

## Video queue

`vram_buf` holds entries of PPU_CTRL value, address high, address low, count and data, ending with 0.
`run_camera` rebuilds it each frame. The longest, a background column, ends about 17 of the 20 lines of
vertical blank after OAM DMA, so nothing else of size fits in the same frame. Sound plays after it.

## Hardware limits

| Limit | Value | When exceeded |
|---|---|---|
| Background tiles | 256 | Error. Identical tiles are shared. |
| Sprite tiles | 256 | Error. Identical tiles are shared, and all blank ones count as one. |
| Frames in a sprite | 255 | Error |
| Sprites on screen | 64 (8x8 each) | Extra ones are not drawn that frame |
| Sprites per scanline | 8 | Warning for a room's starting layout; draw order rotates, so they flicker |
| Background palettes | One per 16x16 block | Built into the format |
| Instances | 24 active, 200 placed in a scrolling room | Error in a fixed room, warning in a scrolling one; ignored at run time |

## Speed

Measured in `HeadlessNes` with 16x16 objects running a small step event and one collision pair:

| Objects | Result |
|---|---|
| 24 moving freely | 60 fps |
| 14 stopping at solid blocks | 60 fps |
| 16 stopping at solid blocks | 30 fps |

Solid block checks are the main cost. `tests/performance.test.ts` guards 12. A collision event costs about 30 cycles a
frame while its object has no instances, and 45 while only the other one is absent; the same file guards that too.
`cyclesOf` in `tests/helpers.ts` measures any engine routine.
