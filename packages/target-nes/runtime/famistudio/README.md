# FamiStudio sound engine 4.5.0

Unmodified copy of `SoundEngine/famistudio_ca65.s`, with the two note tables a plain NES needs, from
https://github.com/BleuBleu/FamiStudio at commit `d032007655c60c91116a48088a0ea866ea04a246`.

Copyright Mathieu Gauthier. The notice at the top of `famistudio_ca65.s` permits copying and must stay
there. The FamiStudio project itself is MIT-licensed; see `LICENSE`.

Do not edit these files. `../sound.s` configures and calls the engine. To update, replace all of them
from one commit, change this file, and run `pnpm verify` and `pnpm test:mesen`.
