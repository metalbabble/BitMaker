# Sound

**Planned** for milestone 4. Nothing here is built.

- **Music** is composed in FamiStudio (free, MIT-licensed) and imported from its ca65 export. The
  FamiStudio sound engine is linked into the ROM. Confirm its licence terms before adding it.
- **Sound effects** are made in BitMaker: per frame pitch, volume and duty for the pulse and noise
  channels, with presets such as jump, coin, hit and explosion.
- The engine updates once per video frame, from NMI, so slow game frames do not slow the music.
- Music sits in its own bank. NMI must save and restore the mapped bank, including when it
  interrupts a bank switch: MMC1 takes five writes per switch.
- Script and actions: `music_play(song)`, `music_stop()`, `sound_play(effect)`.
