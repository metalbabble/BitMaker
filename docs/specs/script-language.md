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

`name = expr;`, `+=`, `-=`, `if (...) { } else if (...) { } else { }`, and function calls. Braces and
semicolons are required.

## Expressions

`||`, `&&`, `== !=`, `< <= > >=`, `+ -`, `*`, unary `-` and `!`, and parentheses, loosest first.
`&&` and `||` short-circuit. Conditions and numbers are separate: `x = (y > 3);` is an error, while
`if (lives)` means `lives != 0`.

Two `fixed` values cannot be multiplied yet. Multiplication is a slow routine, so avoid it in the
step events of common objects.

## Names

- `x`, `y`: position, `int`. `x += 0.5` keeps the fraction; `x = ...` clears it.
- `hspeed`, `vspeed`: `fixed`, pixels per frame
- `image_index`: `byte`
- The object's own variables; `global.name`; `other.name` in collision events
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
| `button_held(b)`, `button_pressed(b)`, `button_released(b)` | Conditions |
| `tile_solid(x, y)` | Condition; false outside the room |

## Planned

Local variables, `while` and `repeat`, `/` and `%`, `random(n)`, user-defined scripts with
arguments, and `fixed * fixed`.

## Implementation

`parser.ts` (syntax tree) → `check.ts` (names and types, produces the IR) → `target-nes/codegen.ts`.
`tests/script-semantics.test.ts` runs hundreds of expressions on the emulated CPU; add cases there
for any new operator.
