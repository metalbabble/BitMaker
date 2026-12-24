# NES limits

The NES is from 1983. Its limits give its games their look. BitMaker shows how much you have used under **NES limits**, and says under **Problems** when something won't fit.

## Colours

- The console can show about 54 colours, in fixed shades.
- A sprite uses one palette: three colours and transparent. There are four sprite palettes.
- A block uses one of four background palettes: three colours and the **backdrop**, which all palettes share.

Changing a palette changes everything that uses it. Two sprites on top of each other make a thing with six colours.

## Pictures

- 256 background tiles and 256 sprite tiles, of 8 by 8 pixels, for the whole game. Repeated tiles count once, and so do blank ones.
- A sprite of 16 by 16 takes 4 tiles for each frame. Mirroring with **Flip sprite** takes none.

## Things on screen

- At most 24 instances at a time. In scrolling rooms, only those near the screen count.
- At most 64 sprite tiles on screen, and 8 side by side on one line. Blank ones don't count. Any more flicker, as in many games of the time. Numbers and text drawn on the screen count too.
- TVs often hide the outer 8 pixels, so keep scores away from the edge.

## Speed

The console does about 30,000 steps of work for each frame. If a game does more, it slows down.

- About 8 instances that move and stop at walls can run at full speed in a scrolling room, fewer with long scripts.
- `*`, `/`, `%` and `random` are slow. Once in a while is fine; many times a frame is not.

## Sound

Music has four voices: two pulse, one triangle and one noise. Sounds you make use the second pulse or the noise voice, so the music gives way while they play.
