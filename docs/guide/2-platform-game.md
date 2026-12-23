# Platform game

Here you make a level wider than the screen, with running, jumping and enemies to land on. It takes the basics of [Gem Hunt](1-first-game.md) as known. The sample **Sky Hop** is a larger game made the same way.

## 1. Sprites and variables

1. Make a new project with three sprites of 16 by 16: `spr_hero`, `spr_slime` and `spr_flag`. Draw the hero looking right.
2. In **Settings**, add a global variable named `score`.

## 2. Running and jumping

Make `obj_hero`, with its sprite and **Stop at solid blocks**. Give it a **Step** event with this script:

```bitscript obj_hero step
// Run, and look the way we go
hspeed = 0;
if (button_held(btn_left) && x > 0) { hspeed = -1.5; flip_x = 1; }
if (button_held(btn_right)) { hspeed = 1.5; flip_x = 0; }

// Is there ground just below either foot?
var on_ground = 0;
if (vspeed >= 0 && (tile_solid(x + 1, y + 16) || tile_solid(x + 14, y + 16))) { on_ground = 1; }

// Jump. Letting go early makes a lower jump.
if (on_ground && button_pressed(btn_a)) { vspeed = -5.5; }
if (button_released(btn_a) && vspeed < -2) { vspeed = -2; }

// Gravity
vspeed += 0.25;
if (vspeed > 5) { vspeed = 5; }

// Fell into a pit
if (y > 240) { global.score = 0; room_goto(room_start); }

draw_number(16, 16, global.score);
```

- **Gravity** adds a little to `vspeed` every frame, so the hero falls faster and faster. The ground sets `vspeed` back to 0.
- `var` makes a variable that lasts only until the script ends.
- `flip_x` mirrors the sprite, so you only draw one direction.

## 3. A wide level

1. Open `room_start`. Set **Camera** to **Side to side**, **Camera follows** to `obj_hero`, and **Width in blocks** to 64.
2. Paint two rows of `wall` along the bottom. Leave gaps of two or three blocks to jump over.
3. Add platforms. The hero can jump three blocks high.
4. Place the hero near the left end.

Play. The room scrolls as you run.

## 4. Enemies

Make `obj_slime`, with its sprite and **Stop at solid blocks**. Add an object variable named `direction`, of type `int` and starting value `-1`. Its **Step** event:

```bitscript obj_slime step
// Turn at walls and before ledges
if (hspeed == 0) { direction = -direction; }
if (direction > 0 && !tile_solid(x + 16, y + 16)) { direction = -1; }
if (direction < 0 && !tile_solid(x - 1, y + 16)) { direction = 1; }
hspeed = direction * 0.5;
```

In `obj_hero`, add an event for **Collision with** `obj_slime`:

```bitscript obj_hero collision obj_slime
if (vspeed > 0.5) {
  // Landed on it: bounce
  instance_destroy(other);
  global.score += 1;
  vspeed = -3.5;
} else {
  global.score = 0;
  room_goto(room_start);
}
```

Place slimes standing on the ground. Only things near the screen move, so a slime waits until you come close.

## 5. The end of the level

Make `obj_flag` with its sprite, and place it at the right-hand end. In `obj_hero`, add an event for **Collision with** `obj_flag`, with **Go to room** to a second level.

## 6. Two levels, one hero

`obj_hero` works in any room, but the lines about pits and slimes always go back to `room_start`. Store the level in a global variable, and share the choice in a script:

1. In **Settings**, add a global variable named `level`.
2. Press **+** beside **Scripts** and name it `scr_restart`:

   ```bitscript scr_restart
   global.score = 0;
   if (global.level == 0) { room_goto(room_start); }
   if (global.level == 1) { room_goto(room_2); }
   ```

3. In `obj_hero`, use `scr_restart();` in both places instead of the two lines there.
4. Before the flag's **Go to room**, set `global.level` to `1`.

## What next

- Sound: **Jump** and **Hit** are ready-made sounds.
- Music: open **Sky Hop** to hear a song, and see [Sound](script.md#sound).
- Climbing: set a room's camera to **Up and down**.
- Carry on with the [role-playing game](3-role-playing-game.md).
