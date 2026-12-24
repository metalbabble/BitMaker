# Roadmap

**Current milestone: 6.** Update this line when a milestone is finished.

## 1. Thin slice (done)

Project files compile to a working ROM from the command line: fixed rooms, sprites, events, actions,
BitScript, tile and object collisions. Sample: Coin Quest.

## 2. Editor (done)

The desktop app in [specs/editor.md](specs/editor.md): every editor, undo, problems, budgets, Play and
external emulators, and a macOS package with cc65 inside.

## 3. Scrolling (done)

See [specs/scrolling.md](specs/scrolling.md): `horizontal`, `vertical` and `grid` cameras, instances that
load near the screen, cheaper wall checks that stop flush, and rooms spread over seven ROM banks.
Samples: Sky Hop (platformer) and Lantern Isle (overworld).

## 4. Sound (done)

See [specs/audio.md](specs/audio.md): FamiStudio songs, a sound effect editor, sound in Play, and music in
all three samples. CI runs on GitHub.

## 5. RPG and polish (done)

See [specs/text-and-saves.md](specs/text-and-saves.md): messages and questions, status display, battery
saves, and characters that can be talked to and block a grid step. Lantern Isle is now a small RPG.

Also random numbers, loops, division, local variables and scripts ([specs/script-language.md](specs/script-language.md)),
mirrored sprites, and object code in any bank ([specs/nes-runtime.md](specs/nes-runtime.md#code-in-banks)).

## 6. Release (waiting for the steps below)

Built: the icon, licences and notices, samples and a guide with three tutorials in the app, a hardware test game, and a
GitHub workflow that builds, tests, signs and drafts a release for every system. See [releasing.md](releasing.md).
The [hardware test](hardware-test.md) passed on a real NES on 24 December 2026.

To do, in this order:

1. Run the workflow on GitHub for the first time. Until then the Windows, Linux and Intel Mac packages are untested.
2. Add the Apple certificate and key, and check that the signed app opens on another Mac.
3. Publish 0.9.0, a beta. When people other than us have made games with it, 1.0.

## Later

Ideas, not agreed designs: work out the details in the spec before building one. **Next up** is in rough order of
priority. Most of it comes from making Blast Bot, a Mega Man style game outside this repository.

Items marked † change the project format. Once a version is released, such changes need a new `format` number and a
migration ([project-format.md](specs/project-format.md#changing-the-format)), so they are cheaper before then.

### Next up

1. **Export ROM.** Save the finished `.nes` wherever the user chooses.
   - Now: Play leaves `build/game.nes` in the project's folder, and Open in Emulator puts a copy with the game's name
     beside it. Nothing in the app asks where to save.
   - Done when: **Game > Export ROM…** builds the game, suggests its name, saves it, and reports problems as Play does. The
     guide's page on real consoles uses it.
2. **Cheaper collision events.** Skip a pair when either object has no instances.
   - Now: `run_collisions` looks through all 24 slots for every collision event in the game. Blast Bot measured about 440
     cycles per event per frame, even with neither object in the room, so 15 events took over a fifth of the frame.
   - Done when: events for absent objects cost next to nothing, and `tests/performance.test.ts` guards it.
3. **Kinds of block that scripts can read.** † Ladders, water, spikes and ice, without marker objects.
   - Now: scripts can only ask `tile_solid(x, y)`. Blast Bot places invisible objects to mark ladders and water, and each
     uses one of the 24 instances.
   - Done when: a block can be given a kind in the tileset editor, and a script can ask for the kind at a position.
   - To decide: fixed kinds or the user's own, and whether platforms solid only from above belong here.
4. **Palettes per room.** † Levels that do not all share the same colours.
   - Now: the whole game has four background and four sprite palettes.
   - Done when: a room can use its own palettes, and the room, tileset and sprite editors show the right ones.
   - To decide: whether rooms choose from named sets, and whether scripts can change palettes, for fades and flashes.
5. **Hitboxes, and wall checks for larger objects.** † Two parts, which can be done separately.
   - Now: an object's box is its whole sprite, and objects that stop at solid blocks can be at most 16x16. Blast Bot's
     24x24 bosses have the height of the floor written in their scripts.
   - Done when: an object can have a box smaller than its sprite, used for both collisions and walls, and objects larger
     than a block can stop at walls. Larger ones need more than the two corners checked now.
6. **Shared sprite tiles.** Count identical and blank tiles once, as background tiles already are.
   - Now: every 8x8 piece of every frame takes one of the 256 tiles, and blank pieces also use up hardware sprites when
     drawn. Blast Bot, a small game, uses 205.
   - Done when: repeated tiles are stored once and blank ones are not drawn, with no loss of speed. Drawing now relies on a
     frame's tiles being consecutive, so it will need a table.

### Smaller additions

Also from Blast Bot. Each is useful alone, and none is urgent.

- **Placed instances that come back** when their place leaves the screen and returns, as a choice per object. Now a
  destroyed one stays away until the room loads again.
- **`instance_count(object)`**, for limits such as three shots at once.
- **Values for a new instance**, such as its speed. Now the creator leaves them in global variables.
- **A way to hide an instance**, for blinking after a hit. Now it takes a blank frame, which uses tiles.
- **Named constants**, so scripts can say `mode_jump` instead of `2`.
- **Arrays.**

### Other ideas

- **Rooms and cameras:** free 8-way scrolling.
- **Text and saves:** fonts users can edit, several save slots, menus with more than two choices.
- **Sound:** drum samples, music in several banks, a music tracker.
- **Objects and code:** object parents, assembly actions.
- **Platforms:** other mappers and consoles.

Smaller plans for one area are marked **Planned** in its [spec](specs/), such as more events in
[events-and-actions.md](specs/events-and-actions.md#events).
