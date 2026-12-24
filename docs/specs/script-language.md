# BitScript

A small language that looks like GML and maps closely onto what a NES does well.

```
// Turn around at walls.
if (hspeed == 0) {
  direction = -direction;
  hspeed = direction * 0.75;
}
```

## Types

| Type | Range | Use for |
|---|---|---|
| `byte` | 0 to 255 | Counters, flags, timers |
| `int` | -32768 to 32767 | Larger or negative numbers |
| `fixed` | -128 to just under 128, in steps of 1/256 | Speeds |

Variables are declared in the editor, not in code. `byte` widens to `int` when read. An `int` mixed
with a `fixed` becomes `fixed`. Storing a `fixed` in a whole-number variable needs `floor(...)`.
Constants are range-checked when compiling; arithmetic wraps when running, including `int` to
`fixed` conversion.

## Statements

`name = expr;`, `+=`, `-=`, `if (...) { } else if (...) { } else { }`, loops, and function calls. Braces and
semicolons are required.

```
var total = 0;
for (var i = 0; i < 4; i += 1) { total += i; }
while (total > 100) { total -= 10; }
repeat (3) { total += random(6) + 1; }
```

- `var` makes a local variable. Its type is that of its first value, `int` or `fixed`, so write `var speed = 1.0;`
  for a fixed one. It lasts until the end of the `{ }` it is in, or of the script or Run script action.
  It cannot have the name of another variable in reach.
- At most 16 locals, parameters and running `repeat`s can be in use at once.
- `repeat` works out its count once; zero or less does nothing. `break` leaves the innermost loop and
  `continue` starts its next round.
- A loop runs within one frame. One that never ends stops the game.

## Expressions

`||`, `&&`, `== !=`, `< <= > >=`, `+ -`, `* / %`, unary `-` and `!`, and parentheses, loosest first.
`&&` and `||` short-circuit. Conditions and numbers are separate: `x = (y > 3);` is an error, while
`if (lives)` means `lives != 0`.

- Division and products of two `fixed` values round toward zero. `7 / 2` is `3`; write `7.0 / 2` for `3.5`.
- `%` is the remainder and has the sign of the left side: `-7 % 4` is `-3`.
- Dividing by a variable that is 0 gives 0, and so does `%`. Dividing by the constant 0 is an error.
- Some operations are slow. Of the 29,780 cycles in a frame, `+` takes about 50, calling a small script 250, `*` 600
  (850 for two `fixed`), and `/`, `%` and `random` 1,200 (1,800 to divide `fixed` by `fixed`). Avoid the slow ones in
  the step events of common objects.
- The order in which two sides of an operator are worked out is not fixed. Do not rely on it when a script
  changes something the other side reads.

## Names

- `x`, `y`: position, `int`. `x += 0.5` keeps the fraction; `x = ...` clears it.
- `hspeed`, `vspeed`: `fixed`, pixels per frame
- `image_index`: `byte`
- `flip_x`, `flip_y`: `byte`; the sprite is mirrored left to right, or upside down, when not 0
- Local variables; the object's own variables; `global.name`; `other.name` in collision events
- `camera_x`, `camera_y`: top-left of the screen in the room, `int`, read-only
- `dir_left dir_right dir_up dir_down`
- `btn_a btn_b btn_select btn_start btn_up btn_down btn_left btn_right`

## Text

Text in double quotes can only be given to functions that show it. `\n` starts a new line, and `\"` and `\\` are a
quote and a backslash. In messages, `{name}` or `{global.name}` shows a variable; renaming the variable updates it.

## Functions

| Function | |
|---|---|
| `instance_create(x, y, object);` | |
| `instance_destroy();` / `instance_destroy(other);` | |
| `instance_count(object)` | How many instances there are now, as an `int`. In scrolling rooms, only those near the screen exist |
| `alarm_set(0 or 1, frames);` | 0 cancels the alarm |
| `grid_move(direction, 1 or 2 or 4);` | Steps one 16-pixel block at that many pixels per frame |
| `music_play(song);` `music_stop();` | See [audio.md](audio.md) |
| `sound_play(sound);` | |
| `room_goto(room);` | |
| `message_show("text");` | These are explained in [text-and-saves.md](text-and-saves.md) |
| `message_ask("text")` | Condition: true for Yes |
| `draw_text(x, y, "text");` `draw_number(x, y, value);` `draw_sprite(x, y, sprite, image);` | On the screen, for one frame |
| `interact();` | |
| `game_save();` `game_load();` | |
| `save_exists()` | Condition |
| `floor(value)` | Rounds down to an `int` |
| `random(n)` | A whole number from 0 to `n - 1`; 0 if `n` is not positive |
| `button_held(b)`, `button_pressed(b)`, `button_released(b)` | Conditions |
| `tile_solid(x, y)` | Condition; false outside the room |

Random numbers change every frame and whenever a button is pressed, so they depend on the player. With exactly the
same input, a game always goes the same way.

## Scripts

A script resource is code that any event or script can call: `scr_hurt(3);`, or `x = scr_clamp(x, 0, 200);`
if it gives a result.

- It has up to 8 parameters, each `int` or `fixed`, passed by value.
- `return value;` ends it with a result of the type chosen for the script. Without a result, `return;` ends it.
  A script with a result that reaches its end gives 0.
- `x`, `hspeed` and the other built-in names mean the instance that called it, and `global.` works. An object's
  own variables and `other` do not, because any object can call a script: pass them as arguments.
- A script cannot call itself, directly or through others: `recursive-script`. The console has only 256 bytes for
  unfinished calls.
- One that shows a message, or calls one that does, cannot be called in create events.

## Planned

`*=` and `/=`, and results that are true or false. Until then, return 1 or 0, which works as a condition.

## Implementation

`parser.ts` (syntax tree) → `check.ts` (names and types, produces the IR) → `target-nes/codegen.ts`.
`tests/script-semantics.test.ts` runs hundreds of expressions on the emulated CPU; add cases there
for any new operator. `walk.ts` visits compiled code to find out what a game uses.
