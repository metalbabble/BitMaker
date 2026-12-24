# Script

Scripts are small programs. They go in the **Run script** action, or in a script of their own that any object can call.

```
// Two slashes start a note to yourself.
if (hspeed == 0) {
  direction = -direction;
  hspeed = direction * 0.75;
}
```

End every line with a semicolon, and put braces after every `if` and `else`. Mistakes show up as you type, with the line number.

## Variables

| Type | Holds | Use for |
|---|---|---|
| `byte` | 0 to 255 | Counters, yes-or-no |
| `int` | -32768 to 32767 | Larger or negative numbers |
| `fixed` | -128 to 127.99, with fractions | Speeds |

- **Global variables** belong to the game. Make them in **Settings** and write `global.score`.
- **Object variables** belong to one instance. Make them in the object and write `hp`. In a collision, `other.hp` is the other instance's.
- **Local variables** last until the end of the script: `var steps = 0;`

To change one, write `score = 5;`, `score += 1;` or `score -= 1;`. To put a `fixed` value in an `int`, use `floor(value)`.

Every instance also has:

| | |
|---|---|
| `x`, `y` | Position in the room, in pixels |
| `hspeed`, `vspeed` | Pixels moved each frame. Negative is left or up |
| `image_index` | Which frame of the sprite is shown, from 0 |
| `flip_x`, `flip_y` | 1 mirrors the sprite left to right, or upside down |

`camera_x` and `camera_y` are where the screen is in the room. You can read them but not change them.

## Sums and choices

- `+`, `-`, `*`, `/` and `%` (what is left after dividing). `7 / 2` is 3, because both are whole numbers. `7.0 / 2` is 3.5.
- Compare with `==`, `!=`, `<`, `<=`, `>` and `>=`. Join with `&&` (and), `||` (or) and `!` (not).

```
if (lives == 0 && !button_held(btn_b)) { room_goto(room_over); }
else if (lives == 1) { sound_play(snd_warning); }
else { x += 1; }
```

## Loops

```
repeat (3) { instance_create(random(200), 0, obj_star); }
for (var i = 0; i < 5; i += 1) { draw_sprite(16 + i * 10, 16, spr_heart, 0); }
while (tile_solid(x, y)) { y -= 1; }
```

`break;` leaves a loop, and `continue;` goes on to its next round. A loop runs to its end within one frame, so a loop that never ends stops the game.

## Buttons

`button_held(btn_a)`, `button_pressed(btn_a)` and `button_released(btn_a)` go inside an `if`. The buttons are `btn_a`, `btn_b`, `btn_start`, `btn_select`, `btn_up`, `btn_down`, `btn_left` and `btn_right`.

## Things to do

| | |
|---|---|
| `instance_create(x, y, obj_star);` | Makes an instance |
| `instance_destroy();` | Removes this one; `instance_destroy(other);` the other |
| `instance_count(obj_star)` | How many there are now, for limits such as `if (instance_count(obj_shot) < 3)`. In scrolling rooms, only those near the screen count |
| `room_goto(room_2);` | Goes to a room, or starts this one again |
| `alarm_set(0, 60);` | Runs the event **Alarm 0** after 60 frames, one second. There is also alarm 1 |
| `grid_move(dir_left, 1);` | Walks one block at 1, 2 or 4 pixels a frame |
| `tile_solid(x, y)` | In an `if`: is there a solid block here? |
| `random(6)` | A number from 0 to 5 |

## Text

| | |
|---|---|
| `message_show("Hello!");` | A message box. The game waits until it is read |
| `message_ask("Ready?")` | In an `if`: a box with Yes and No |
| `draw_text(16, 16, "SCORE");` | Text on the screen, for one frame, so draw it in **Step** |
| `draw_number(16, 24, global.score);` | The same with a number |
| `draw_sprite(16, 32, spr_heart, 0);` | The same with a frame of a sprite |
| `interact();` | Runs the **Interact** event of what is in front |

In a message, `{global.gold}` shows a variable, and `\n` starts a new line.

## Saves

`game_save();` keeps all global variables and the room. `game_load();` brings them back. `save_exists()` goes in an `if`.

## Sound

`sound_play(snd_jump);`, `music_play(song_level);` and `music_stop();`. Asking for the song that is already playing does nothing, so every room can ask for its song.

To bring in music from FamiStudio, choose **Export Songs/SFX**, then **FamiStudio Music Code**, the **CA65** format and **Separate files**. Then press **+** beside **Music**.

## Your own scripts

A script under **Scripts** can take values and give one back:

```
// scr_clamp, with the parameters value, low and high, and an int result
if (value < low) { return low; }
if (value > high) { return high; }
return value;
```

Then any object can write `x = scr_clamp(x, 0, 240);`. In a script, `x` and `hspeed` are those of the instance that called it. Give it anything else, such as object variables, as values. A script can't call itself.
