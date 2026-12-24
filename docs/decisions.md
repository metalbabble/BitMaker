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
17. **Messages wait inside the event that shows them.** Dialogue then reads top to bottom, with no state
    machine in every game. The cost is that nothing else moves meanwhile, as in the RPGs this is modelled on.
18. **The status display is made of sprites.** It works with every camera and needs no scanline timing, which
    MMC1 cannot give. The cost is 8 per line, shared with the game's sprites.
19. **One save, written twice.** Real cartridges lose power mid-write. A signature of the game's globals and
    rooms means an old save is ignored rather than loaded into the wrong variables.
20. **The caller saves its local variables.** They share 32 bytes of fast memory, and a call to a script costs time
    only for the locals in use. Giving each script fixed memory would be quicker, but create events can
    interrupt any code, so two could be using it at once.
21. **Object code is placed by linking twice.** Estimating sizes ourselves could be wrong; the linker cannot be.
    It adds a few hundredths of a second to a build.
22. **Scripts cannot use an object's own variables.** They would mean different things in different objects.
    Parameters say what a script needs, and it stays one copy of code.
23. **The runtime and generated code are 0BSD; the rest stays MIT.** Replaces the open question in 10. The runtime is
    copied into every game, and nobody should owe a notice for a game they made. FamiStudio's engine keeps its own
    terms, which only ask for a notice in copies of its source.
24. **GitHub is the project's home, and builds its releases.** It lends Windows, Linux and Intel Mac machines to public
    projects. A new version number on `main` is what makes a release, so there is no tag to forget or mistype.
25. **The guide is Markdown in `docs/guide`, shown in the app.** It works offline, reads well on a repository's page, and
    always matches the version it came with.
26. **Sprites list their tiles.** Tiles in a row could not be shared between frames. The list costs a byte of the fixed
    bank for each 8x8 piece, and drawing got no slower, because rows off the screen are now skipped whole.
