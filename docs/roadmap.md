# Roadmap

**Current milestone: 7.** Milestone 6 only waits for signing and 1.0. Update this line when a milestone is finished.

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

## 6. Release (nearly done)

Built: the icon, licences and notices, samples and a guide with three tutorials in the app, a hardware test game, and a
GitHub workflow that builds and tests on every system, and publishes each new version. See [releasing.md](releasing.md).
The [hardware test](hardware-test.md) passed on a real NES on 24 December 2026.

To do:

- Sign the Mac app, when there is an Apple Developer membership.
- 1.0, when people other than us have made games with it.

## 7. Export and efficiency (built, not released)

- **Export ROM** in the Game menu.
- **Collision events** for absent objects cost about 30 to 45 cycles instead of 440, and the rest stop looking sooner.
- **`instance_count(object)`** in scripts.
- **Sprite tiles** are shared, and blank ones are not drawn. Blast Bot went from 205 tiles to 144.

Before releasing it: the [hardware test](hardware-test.md) on a real NES, because the engine changed.

## Later

Ideas, not agreed designs: work out the details in the spec before building one. **Next up** is in rough order of
priority. Most of it comes from making Blast Bot, a Mega Man style game outside this repository.

Items marked † change the project format. 0.9.0 is released, so they need a new `format` number and a migration
([project-format.md](specs/project-format.md#changing-the-format)), which does not exist yet. Do them together, so that
projects are migrated once.

### Next up

1. **Kinds of block that scripts can read.** † Ladders, water, spikes and ice, without marker objects.
   - Now: scripts can only ask `tile_solid(x, y)`. Blast Bot places invisible objects to mark ladders and water, and each
     uses one of the 24 instances.
   - Done when: a block can be given a kind in the tileset editor, and a script can ask for the kind at a position.
   - To decide: fixed kinds or the user's own, and whether platforms solid only from above belong here.
2. **Palettes per room.** † Levels that do not all share the same colours.
   - Now: the whole game has four background and four sprite palettes.
   - Done when: a room can use its own palettes, and the room, tileset and sprite editors show the right ones.
   - To decide: whether rooms choose from named sets, and whether scripts can change palettes, for fades and flashes.
3. **Hitboxes, and wall checks for larger objects.** † Two parts, which can be done separately.
   - Now: an object's box is its whole sprite, and objects that stop at solid blocks can be at most 16x16. Blast Bot's
     24x24 bosses have the height of the floor written in their scripts.
   - Done when: an object can have a box smaller than its sprite, used for both collisions and walls, and objects larger
     than a block can stop at walls. Larger ones need more than the two corners checked now.

### Smaller additions

Also from Blast Bot. Each is useful alone, and none is urgent.

- **Placed instances that come back** when their place leaves the screen and returns, as a choice per object. Now a
  destroyed one stays away until the room loads again.
- **Values for a new instance**, such as its speed. Now the creator leaves them in global variables.
- **A way to hide an instance**, for blinking after a hit. Now it takes a blank frame.
- **Named constants**, so scripts can say `mode_jump` instead of `2`.
- **Arrays.**

### Other ideas

- **Editor:** folders in the resource tree, to group sprites, objects, rooms and other resources in larger games. To decide:
  where the grouping is saved, since it may change the project format (†).
- **Rooms and cameras:** free 8-way scrolling.
- **Text and saves:** fonts users can edit, several save slots, menus with more than two choices.
- **Sound:** drum samples, music in several banks, a music tracker.
- **Objects and code:** object parents, assembly actions.
- **Platforms:** other mappers and consoles.

Smaller plans for one area are marked **Planned** in its [spec](specs/), such as more events in
[events-and-actions.md](specs/events-and-actions.md#events).
