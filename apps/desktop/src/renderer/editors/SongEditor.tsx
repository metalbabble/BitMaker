import type { Project } from '@bitmaker/format';
import { parseSong, SongError } from '@bitmaker/target-nes';
import { showError } from '../bridge.ts';
import { useListen } from '../play/useListen.ts';
import { chooseSong } from '../chooseSong.ts';
import { editResource } from '../store.ts';

function read(song: Project['songs'][string]) {
  try {
    return parseSong(song);
  } catch (e) {
    if (e instanceof SongError) return null; // shown in the problem list
    throw e;
  }
}

export function SongEditor({ project, name }: { project: Project; name: string }) {
  const song = project.songs[name]!;
  const info = read(song);
  const { playing, listen, stop } = useListen();
  const replace = async () => {
    const chosen = await chooseSong();
    if (!chosen) return;
    stop();
    editResource('songs', name, 'Replace song', () => chosen.song);
  };
  return (
    <div className="page columns">
      <div className="stack">
        <h3>{info?.title ?? name}</h3>
        <div className="toolrow">
          <button className="primary" disabled={!info} onClick={() => (playing ? stop() : void listen({ song }))}>
            {playing ? 'Stop' : 'Listen'}
          </button>
          <button onClick={() => replace().catch(showError)}>Replace with a new export…</button>
        </div>
        {info && (
          <p className="muted">
            Uses {info.bytes} bytes. {info.tempo === 'famitracker' ? 'FamiTracker' : 'FamiStudio'} tempo mode; every song in a game must use the same one.
          </p>
        )}
        <p className="muted">
          Start it with the “Play music” action, or <code>music_play({name});</code> in a script. It keeps playing when the room changes.
        </p>
      </div>
      <section className="stack">
        <h3>Exporting from FamiStudio</h3>
        <ol className="muted steps">
          <li>Write the song without audio expansions or DPCM samples.</li>
          <li>
            Export it as <strong>FamiStudio Music Code</strong>, with the <strong>CA65</strong> format.
          </li>
          <li>
            If the project has several songs, turn on <strong>Separate files</strong>.
          </li>
          <li>Import the .s file here.</li>
        </ol>
      </section>
    </div>
  );
}
