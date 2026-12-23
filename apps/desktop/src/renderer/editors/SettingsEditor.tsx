import { useState } from 'react';
import type { Project, TextStyle } from '@bitmaker/format';
import { glyphRows } from '@bitmaker/target-nes';
import { store } from '../store.ts';
import { blit, blockColors, PixelCanvas } from '../ui/Canvas.tsx';
import { DraftInput, Field, namesToOptions, Select } from '../ui/Fields.tsx';
import { VariableTable } from '../ui/VariableTable.tsx';
import { bridge, showError } from '../bridge.ts';

/** A line of text as pixel rows, with a blank border. */
function sample(text: string, { ink, paper }: TextStyle): string[] {
  const letters = [...text].map((c) => glyphRows(c, ink, paper));
  const edge = String(paper).repeat(8);
  const blank = String(paper).repeat((text.length + 2) * 8);
  return [...Array<string>(4).fill(blank), ...Array.from({ length: 8 }, (_, y) => edge + letters.map((l) => l[y]).join('') + edge), ...Array<string>(4).fill(blank)];
}

function TextSettings({ project }: { project: Project }) {
  const { text } = project;
  const rows = sample('Hello, hero! 123', text);
  const field = (key: keyof TextStyle, label: string, values: number[]) => (
    <Field label={label}>
      <Select label={label} value={text[key]} options={values.map((n) => ({ value: n, label: String(n) }))} onChange={(n) => store.edit('Change text colours', (p) => ({ ...p, text: { ...p.text, [key]: n } }))} />
    </Field>
  );
  return (
    <>
      <h3>Text</h3>
      <PixelCanvas width={rows[0]!.length} height={rows.length} scale={2} paint={(image) => blit(image, rows, blockColors(project.palettes, text.palette), 0, 0)} />
      <div className="pair">
        {field('palette', 'Message box palette', [0, 1, 2, 3])}
        {field('spritePalette', 'Status text palette', [0, 1, 2, 3])}
        {field('paper', 'Box colour', [0, 1, 2, 3])}
        {field('ink', 'Letter colour', [1, 2, 3])}
      </div>
      <p className="muted">Colours are numbered within the palette; 0 is the backdrop. Status text is a sprite palette and has no box.</p>
    </>
  );
}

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
        <TextSettings project={project} />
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
