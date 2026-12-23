# Events and actions

## Events

| Event | Fields | Runs |
|---|---|---|
| `create` | | When an instance appears, after its variables get their initial values |
| `step` | | Every frame |
| `alarm` | `alarm` 0-1 | When that alarm reaches zero |
| `button_held` / `button_pressed` / `button_released` | `button` | Controller 1 |
| `collision` | `with` (object) | Every frame while the two sprites' boxes overlap |

**Planned:** `destroy`, `animation_end`, `room_start`, `outside_room`.

## Order in one frame

1. Change room, if the previous frame asked to
2. Read the controller
3. Alarms
4. For each instance: button events in the order they are listed, then step
5. Motion: x by `hspeed`, then y by `vspeed`, with solid block checks
6. Collisions
7. Animation
8. Camera, then instances load or unload near the screen (scrolling rooms)
9. Draw

Instances run in slot order. A new instance takes the lowest free slot, so it may or may not get a
step in the frame it was created.

## Behaviour worth knowing

- `instance_destroy` frees the slot at once, but the rest of the event still runs.
- Only the object that lists a collision event runs it. The other object is `other`.
- Changing room removes every instance; globals stay. `goto_room` takes effect next frame.
- When all 24 slots are in use, creating an instance does nothing.
- With `tileCollision`, an object that moves into a solid block is placed against its edge, and that
  axis's speed becomes 0. Only blocks it newly enters are checked, so an object that starts inside a
  wall can leave it, and speeds above 16 can jump over a block.
- In scrolling rooms, instances far from the screen are removed; see [scrolling.md](scrolling.md).

## Actions

| Action (`do`) | Same as in script |
|---|---|
| `set_variable` | `variable = value;` or `+=` when `relative` |
| `if` | `if (condition) { ... } else { ... }` |
| `script` | The code itself |
| `set_motion` | `hspeed = ...; vspeed = ...;` |
| `grid_move` | `grid_move(dir_left, 1);` |
| `play_music` | `music_play(song_level);` |
| `stop_music` | `music_stop();` |
| `play_sound` | `sound_play(snd_jump);` |
| `create_instance` | `instance_create(x, y, object);` |
| `destroy_instance` | `instance_destroy();` or `instance_destroy(other);` |
| `set_alarm` | `alarm_set(alarm, frames);` |
| `goto_room` | `room_goto(room);` |

Number fields hold BitScript expressions as text, so `"x + 8"` works anywhere `"8"` does.

Every action lowers to the script syntax tree in `packages/compiler/src/lower.ts`. If an action
cannot be written as script, add the script function first. The `add-action` skill lists the steps.
