import { useState } from 'react';
import type { Project } from '@bitmaker/format';
import { store } from '../store.ts';
import { DraftInput, Field, namesToOptions, Select } from '../ui/Fields.tsx';
import { VariableTable } from '../ui/VariableTable.tsx';
import { bridge, showError } from '../bridge.ts';

export function SettingsEditor({ project }: { project: Project }) {
  const [emulator, setEmulator] = useState<string | null>(null);
  return (
    <div className="page columns">
      <div className="stack">
        <h3>Game</h3>
        <Field label="Name">
          <DraftInput label="Game name" value={project.name} problem={(t) => (t.trim() ? null : 'Enter a name')} onCommit={(name) => store.edit('Rename game', (p) => ({ ...p, name }))} />
        </Field>
        <Field label="First room">
          <Select label="First room" value={project.startRoom} options={namesToOptions(Object.keys(project.rooms))} onChange={(startRoom) => store.edit('Change start room', (p) => ({ ...p, startRoom }))} />
        </Field>
        <h3>External emulator</h3>
        <p className="muted">“Open in emulator” uses {emulator ?? 'your chosen emulator, or Mesen if you haven’t chosen one'}.</p>
        <button onClick={() => bridge.chooseEmulator().then((e) => e && setEmulator(e)).catch(showError)}>Choose emulator…</button>
      </div>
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
