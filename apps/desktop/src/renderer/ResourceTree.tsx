import type { Project, ResourceFolder } from '@bitmaker/format';
import { addResource, allNames, FOLDER_INFO, freeName } from './defaults.ts';
import { store, tabKey, type Tab } from './store.ts';
import { blockColors, SpriteThumb, Thumb } from './ui/Canvas.tsx';

function Icon({ project, kind, name }: { project: Project; kind: ResourceFolder; name: string }) {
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
        const { title, one, prefix } = FOLDER_INFO[kind];
        return (
          <section key={kind}>
            <header>
              <h2>{title}</h2>
              <button
                className="icon"
                aria-label={`Add ${one}`}
                title={`Add ${one}`}
                onClick={() => {
                  const name = freeName(allNames(project), prefix);
                  store.edit(`Add ${name}`, (p) => addResource(p, kind, name));
                  store.openTab({ kind, name });
                }}
              >
                +
              </button>
            </header>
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
