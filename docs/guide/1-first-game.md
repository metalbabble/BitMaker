# Gem Hunt

In this game you run around a walled garden and collect gems while a ghost patrols. It uses sprites, objects, events and rooms, which is most of BitMaker.

## 1. Make a project

1. Choose **New project**, name the folder `Gem Hunt`, and choose **Create**.
2. The list on the left shows the parts of your game. There is one tileset, `ts_start`, and one empty room, `room_start`.

At the bottom, **Problems** tells you whether the game can be built. It checks all the time, so look there first when something seems wrong.

## 2. Draw the sprites

1. Press **+** beside **Sprites**. Change the name at the top to `spr_hero` and press Enter.
2. Draw a hero. Choose a colour above the picture, then use **Pencil**, **Fill** and **Box**. The chequered colour is transparent.

![The sprite editor with a small hero in it](images/hero.png)

3. Add a second sprite, `spr_gem`. Set its **Width** and **Height** to 8, choose **Palette 3** and draw a gem.
4. Add a third, `spr_ghost`, with **Palette 1**.

A sprite has three colours and transparent, all from one palette. That is how the NES works. You can change the palettes under **Palettes**.

## 3. Make the hero move

1. Press **+** beside **Objects** and name the object `obj_hero`.
2. Set its **Sprite** to `spr_hero`, and tick **Stop at solid blocks**.
3. Under **Events**, choose **Step (every frame)** and press **Add event**. This event runs 60 times a second.
4. On the right, press **Run script**, and type this into it:

   ```bitscript obj_hero step
   hspeed = 0;
   vspeed = 0;
   if (button_held(btn_left)) { hspeed = -1.5; }
   if (button_held(btn_right)) { hspeed = 1.5; }
   if (button_held(btn_up)) { vspeed = -1.5; }
   if (button_held(btn_down)) { vspeed = 1.5; }
   ```

`hspeed` and `vspeed` are how many pixels the object moves each frame, across and down. The script stops the hero, then sets it moving again if a button is held.

## 4. Build the garden

1. Open `room_start`. Choose the block called `wall`, then **Paint**, and draw a wall all the way round the edge. Add a few walls inside.
2. Press **Objects** above the room. Choose `obj_hero` and click in the room to place it.

Press **Play**. The arrow keys move your hero, and walls stop it. Press Escape to come back.

## 5. Add gems

1. Add a sound and name it `snd_gem`. Press **Coin** to start from a ready-made one.
2. Open **Globals**, near the bottom of the list on the left. Press **Add variable** and name it `gems`. Every object can use a global variable, and it lasts for the whole game.
3. Add an object named `obj_gem`, with the sprite `spr_gem`. It needs no events.
4. Open `obj_hero`. Choose **Collision with**, then `obj_gem`, and press **Add event**.
5. Add these actions, by pressing them on the right:
   - **Play sound**: `snd_gem`
   - **Destroy instance**: the other instance. In a collision, "other" is what you ran into.
   - **Set variable**: `global.gems`, value `1`, with **Add** ticked.

![The hero's collision event with three actions](images/collision.png)

6. Go back to `obj_hero`'s **Step** event. After the script, add **Draw number**: number `global.gems`, screen X `16`, screen Y `16`.
7. Place five gems in the room.

Play again. The number in the corner counts your gems.

## 6. Add the ghost

1. Add an object named `obj_ghost`, with the sprite `spr_ghost` and **Stop at solid blocks** ticked.
2. Press **Add variable** and name it `direction`. Set its type to `int` and its starting value to `1`. This is an object variable: every ghost has its own.
3. Give it a **Step** event with this script:

   ```bitscript obj_ghost step
   if (hspeed == 0) { direction = -direction; }
   hspeed = direction;
   ```

   A wall sets `hspeed` to 0, so the ghost turns round whenever it bumps into one.

4. In `obj_hero`, add an event for **Collision with** `obj_ghost`. Add **Set variable** to set `global.gems` to `0`, with **Add** not ticked, and **Go to room** `room_start`. Going to the room you are in starts it again.
5. Place a ghost or two in the room, away from the hero.

![The finished room](images/room.png)

## 7. Win

1. Add a room named `room_win`, and an object named `obj_win` with no sprite.
2. Give `obj_win` a **Create** event with the action **Set alarm**: alarm 0, `30` frames. That is half a second.
3. Give it an **Alarm** event, for alarm 0, with these actions:
   - **Show message**: `You found every gem!`
   - **Set variable**: `global.gems` to `0`
   - **Go to room**: `room_start`
4. Place `obj_win` anywhere in `room_win`.
5. In `obj_hero`, open the collision with `obj_gem`. Add **If** at the end, with the condition `global.gems == 5`, and drag **Go to room** inside it. Choose `room_win`.

Press **Play** and find them all.

![Playing the game](images/play.png)

## What next

- Give the hero a second frame, so that it walks. **Frame duration** sets how fast.
- Draw a new block in `ts_start` for the grass.
- Make a second level, and go there instead of `room_win`.
- Carry on with the [platform game](2-platform-game.md).
