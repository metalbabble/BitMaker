# Decisions

Newest last. To change one, add a new entry that says which it replaces.

1. **Electron, TypeScript and React.** One language for editor, compiler and tests, and types keep
   agent-written code honest. Larger downloads are the cost.
2. **A folder of JSON files, not one binary project file.** Works with version control, and tools and
   agents can read it.
3. **Generate assembly for ca65 rather than C or our own assembler.** cc65's C compiler is too slow
   for an engine on this CPU, while ca65 is mature and zlib-licensed. Users can read the output.
4. **MMC1 with CHR RAM.** V1 needs horizontal rooms, vertical rooms and RPG maps, so mirroring must
   change per room, which simpler boards cannot do. It also has save RAM. Final Fantasy used this
   board. MMC3's scanline interrupts would help status bars; revisit if V1 needs them.
5. **Actions lower to script.** One set of rules, one code generator, and any action can be shown as
   code.
6. **All arithmetic is 16-bit for now.** Simple and predictable. Narrowing to 8 bits where safe is the
   first optimisation to make if event code is too slow.
7. **A fixed pool of 24 instances shared by all objects.** Fits RAM and CPU time. Per-object pools
   would waste slots.
8. **jsnes in tests and in the app, Mesen as the reference.** jsnes is Apache-2.0 and embeds easily.
   Mesen is GPL, so we launch it but never bundle it.
9. **RPG scrolling is its own camera, not free 8-way scrolling.** Matches how those games worked and
   costs far less.
10. **MIT licence, including the runtime.** The runtime is copied into every game, so before the first
    release decide whether to drop the attribution requirement for it (for example with 0BSD).
11. **cc65 ships as separate programs beside the app.** It is zlib-licensed and needs only system
    libraries. Each platform is packaged on that platform, using its own copy.
12. **The editor checks the whole project after every edit.** It is simple and always right. If large
    projects make typing feel slow, move the check to a worker before trying to make it incremental.
13. **Rooms are stored uncompressed, one per bank at most.** Wall checks and scrolling need any block at
    once, and seven banks hold about 112 KB. This caps a map at 128x120. Compression into PRG RAM is
    possible later without changing the project format.
14. **All cameras share one engine.** Fixed rooms use the same loading and drawing code, so there is one
    path to test.
15. **Songs are parsed, not assembled as they come.** Imported files are the only assembly users share, and
    ca65 can read other files. Accepting only data tables costs little, because that is all exports hold.
16. **Engine, songs and effects share one bank.** NMI then needs one bank switch and the code bank stays
    free. It limits a game to about 12.8 KB of sound.
