# Test on a real console

`tests/hardware-test` is a BitMaker project that shows, on one cartridge, everything emulators can get wrong. Run it
before a release, and after changing boot, NMI, mapper, scrolling, sound or save code.

```bash
pnpm hardware-test
```

This writes `tests/hardware-test/build/game.nes`. Copy it to the flash cartridge's card and start it. Each screen
says what it should look like. START goes to the next, SELECT to the one before, and A closes messages.

| Screen | Right | If not, look at |
|---|---|---|
| Start | Starts every time, 10 times out of 10, from off and with Reset | `reset` in `core.s` |
| 1 Picture | Four rows of bars: blue, red, green, brown. Balls red, blue, green, yellow. Lamps for up, down, left, right, select, start, B, A, each lit only while held. A chimes, B hisses | `room.s`, `sprites.s`, `read_pad`, `sound.s` |
| 2 Across | Glides both ways. Posts are whole; no flicker or wrong colours at the left and right edges | `camera.s`, NMI |
| 3 Down | The same, up and down. Trees are whole | mirroring in `load_room` |
| 4 Map | Goes round in a square. Colours stay right in the middle of the picture | attributes in `camera.s` |
| 5 Busy | Music keeps an even speed. Eight balls bounce smoothly | speed; MMC1 writes that NMI interrupts |
| 6 Save | After saving and turning the console off and on, it comes back here with the same number | `save.s`, the battery flag |

Many flash cartridges write saves to the card only when Reset is pressed. Press it before turning the power off, or
screen 6 fails through no fault of the game.

Wrong colours in the top or bottom 8 pixels, only while screen 4 is moving, are normal: see [specs/scrolling.md](specs/scrolling.md).

## Results

| Date | Console | Cartridge | Version | Result |
|---|---|---|---|---|
| 2026-12-24 | NES, on a CRT TV | Flash cartridge | 0.9.0 | All six screens right, about 10 runs, saves kept. A larger game, Blast Bot, was also played |
