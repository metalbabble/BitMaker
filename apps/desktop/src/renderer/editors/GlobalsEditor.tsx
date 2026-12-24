import type { Project } from '@bitmaker/format';
import { store } from '../store.ts';
import { VariableTable } from '../ui/VariableTable.tsx';

export function GlobalsEditor({ project }: { project: Project }) {
  return (
    <div className="page columns">
      <section>
        <h3>Global variables</h3>
        <p className="muted">Shared by every object and kept between rooms, such as the score. Write global.name in scripts.</p>
        <VariableTable
          variables={project.globals}
          onChange={(label, globals) => store.edit(label, (p) => ({ ...p, globals }))}
          onRename={(from, to) => store.rename({ kind: 'global', from, to })}
        />
      </section>
    </div>
  );
}
