import type { Project, ResourceFolder } from '@bitmaker/format';
import { showError } from './bridge.ts';
import { addResource, allNames, FOLDER_INFO, freeName, putResource } from './defaults.ts';
import { chooseSong } from './chooseSong.ts';
import { songName } from './songs.ts';
import { store, tabKey, type Tab } from './store.ts';
import { blockColors, SpriteThumb, Thumb } from './ui/Canvas.tsx';

async function importSong(): Promise<void> {
  const chosen = await chooseSong();
  const s = store.get();
  if (!chosen || !s) return;
  const name = songName(chosen.file, allNames(s.project));
  store.edit(`Import ${name}`, (p) => putResource(p, 'songs', name, chosen.song));
  store.openTab({ kind: 'songs', name });
}

function add(project: Project, kind: ResourceFolder): void {
  const name = freeName(allNames(project), FOLDER_INFO[kind].prefix);
  store.edit(`Add ${name}`, (p) => addResource(p, kind, name));
  store.openTab({ kind, name });
}

function Icon({ project, kind, name }: { project: Project; kind: ResourceFolder; name: string }) {
  const glyph = { songs: '♫', sounds: '♪', scripts: 'ƒ' }[kind as string];
  if (glyph) return <span className="tree-glyph" aria-hidden="true">{glyph}</span>;
  if (kind === 'sprites') return <SpriteThumb project={project} name={name} />;
  if (kind === 'objects') return <SpriteThumb project={project} name={project.objects[name]!.sprite} />;
  const room = kind === 'rooms' ? project.rooms[name]! : null;
  const blocks = project.tilesets[room ? room.tileset : name]?.blocks;
  const block = blocks?.[room ? (room.tiles[7]?.[7] ?? 0) : blocks.length - 1];
  return <Thumb rows={block?.pixels} colors={blockColors(project.palettes, block?.palette ?? 0)} />;
}

export function ResourceTree({ project, active, problems }: { project: Project; active: string | null; problems: Set<string> }) {
  const item = (tab: Tab, label: string, icon?: React.ReactNode) => {
    const key = tabKey(tab);
    return (
      <button key={key} className="tree-item" aria-current={active === key} onClick={() => store.openTab(tab)}>
        {icon}
        <span className="ellipsis">{label}</span>
        {problems.has(key) && <span className="dot" title="Has problems" />}
      </button>
    );
  };
  return (
    <nav className="tree" aria-label="Resources">
      {(Object.keys(FOLDER_INFO) as ResourceFolder[]).map((kind) => {
        const { title, one } = FOLDER_INFO[kind];
        const label = kind === 'songs' ? 'Import song' : `Add ${one}`;
        return (
          <section key={kind}>
            <header>
              <h2>{title}</h2>
              <button
                className="icon"
                aria-label={label}
                title={label}
                onClick={() => (kind === 'songs' ? importSong().catch(showError) : add(project, kind))}
              >
                +
              </button>
            </header>
            {kind === 'songs' && Object.keys(project.songs).length === 0 && <p className="muted tree-note">Import songs made in FamiStudio.</p>}
            {Object.keys(project[kind]).map((name) => item({ kind, name }, name, <Icon project={project} kind={kind} name={name} />))}
          </section>
        );
      })}
      <section>
        <header>
          <h2>Game</h2>
        </header>
        {item({ kind: 'palettes' }, 'Palettes')}
        {item({ kind: 'settings' }, 'Settings')}
      </section>
    </nav>
  );
}
