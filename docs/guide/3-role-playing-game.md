# Role-playing game

This game has a map that scrolls both ways, someone to talk to, a small quest, and a save. The sample **Lantern Isle** is a larger one.

## 1. The map

1. Make a new project with four sprites of 16 by 16: `spr_hero`, `spr_villager`, `spr_key` and `spr_stone`.
2. Rename `room_start` to `room_map`.
3. Make `obj_hero` with its sprite, and **Stop at solid blocks** ticked.
4. Open `room_map`. Set **Camera** to **RPG map (block by block)**, **Camera follows** to `obj_hero`, and make it 32 blocks wide and 30 high.
5. In `ts_start`, add blocks for grass, trees and water. Tick **Solid** for those you can't walk through. Paint the map, with something solid all the way round.

## 2. Walking

Role-playing games of the time moved one block at a time. `obj_hero`'s **Step** event:

```bitscript obj_hero step
if (button_held(btn_left)) { grid_move(dir_left, 1); }
if (button_held(btn_right)) { grid_move(dir_right, 1); }
if (button_held(btn_up)) { grid_move(dir_up, 1); }
if (button_held(btn_down)) { grid_move(dir_down, 1); }
if (button_pressed(btn_a)) { interact(); }
```

`grid_move` is ignored while a step is under way. Place the hero with **Snap** set to 16 px, so that it stands exactly on a block. `interact` talks to whatever is in front of the hero.

## 3. Someone to talk to

1. In **Settings**, add a global variable named `quest`. It is 0 at first, 1 when you have promised to help, 2 when you have the key, and 3 at the end.
2. Make `obj_villager`, with its sprite and **Block grid steps** ticked. That stops the hero from walking through it.
3. Add an **Interact** event with this script:

   ```bitscript obj_villager interact
   if (global.quest == 0) {
     if (message_ask("I lost my key by the lake. Will you look for it?")) {
       message_show("Thank you! I will wait here.");
       global.quest = 1;
     } else {
       message_show("Oh. I see.");
     }
   } else if (global.quest == 1) {
     message_show("It must be somewhere near the water.");
   } else if (global.quest == 2) {
     message_show("My key! You are a true friend.");
     global.quest = 3;
   } else {
     message_show("Lovely day, isn't it?");
   }
   ```

4. Place the villager, also with **Snap** at 16 px.

The game waits while a message is on screen, so a conversation is simply one line after another. Long messages are split into pages for you.

## 4. The key

Make `obj_key`, with its sprite and **Block grid steps** ticked. Its events are **Create** and **Interact**:

```bitscript obj_key create
// Already taken
if (global.quest > 1) { instance_destroy(); }
```

```bitscript obj_key interact
if (global.quest == 0) {
  message_show("A rusty key. Whose is it?");
} else {
  message_show("You found the key!");
  global.quest = 2;
  instance_destroy();
}
```

The Create event matters because things far from the screen are removed and made again when you come back. Anything that should last belongs in a global variable.

## 5. Saving

Make `obj_stone`, with its sprite and **Block grid steps** ticked. Its **Interact** event:

```bitscript obj_stone interact
if (message_ask("Save your game?")) {
  game_save();
  message_show("Saved.");
}
```

A save holds the global variables and the current room. On a cartridge, a battery keeps it.

## 6. A title screen

1. Add a room named `room_title`, and in **Settings** make it the **First room**.
2. Make `obj_title`, without a sprite, and place it in `room_title`. Its **Create** event has one action, **Set alarm**: alarm 0, `30` frames.
3. Its **Alarm** event, for alarm 0:

   ```bitscript obj_title alarm
   if (save_exists() && message_ask("Continue your game?")) {
     game_load();
   } else {
     room_goto(room_map);
   }
   ```

Messages can't be shown in Create events, because the room isn't on screen yet. That is why this one uses an alarm.

Play, save at the stone, press Escape and play again. The game remembers. **Erase save**, under the picture, starts afresh.

## What next

- Where the hero stands isn't saved. Keep it in two global variables of type `int`, and set `x` and `y` from them in the hero's **Create** event. **Lantern Isle** does this.
- Doors: an object with an **Interact** event, or a **Collision** event, that goes to another room.
- People who walk about: see `scr_wander` in **Lantern Isle**.
