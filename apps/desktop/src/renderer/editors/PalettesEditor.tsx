import { useState } from 'react';
import type { Project } from '@bitmaker/format';
import { NES_COLORS } from '@bitmaker/target-nes';
import { store } from '../store.ts';
import { cssColor } from '../ui/Canvas.tsx';

type Slot = { group: 'backdrop' } | { group: 'background' | 'sprites'; palette: number; color: number };

/** Colours that are just more copies of black, or unsafe on some TVs. */
const HIDDEN = new Set([0x0d, 0x0e, 0x1d, 0x1e, 0x1f, 0x2e, 0x2f, 0x3e, 0x3f]);

const hex = (n: number) => `$${n.toString(16).toUpperCase().padStart(2, '0')}`;

function valueAt(p: Project, s: Slot): number {
  return s.group === 'backdrop' ? p.palettes.backdrop : p.palettes[s.group][s.palette]![s.color]!;
}

function withColor(p: Project, s: Slot, value: number): Project {
  if (valueAt(p, s) === value) return p;
  const palettes = structuredClone(p.palettes);
  if (s.group === 'backdrop') palettes.backdrop = value;
  else palettes[s.group][s.palette]![s.color] = value;
  return { ...p, palettes };
}

function usersOf(p: Project, group: 'background' | 'sprites', palette: number): string[] {
  if (group === 'sprites') {
    const names = Object.entries(p.sprites).filter(([, s]) => s.palette === palette).map(([n]) => n);
    return p.text.spritePalette === palette ? ['status text', ...names] : names;
  }
  const names = Object.values(p.tilesets).flatMap((t) => t.blocks.filter((b) => b.palette === palette).map((b) => b.name));
  return p.text.palette === palette ? ['message box', ...names] : names;
}

export function PalettesEditor({ project }: { project: Project }) {
  const [slot, setSlot] = useState<Slot>({ group: 'background', palette: 0, color: 0 });
  const current = valueAt(project, slot);
  const same = (s: Slot) => JSON.stringify(s) === JSON.stringify(slot);
  const chip = (s: Slot, label: string) => (
    <button
      key={label}
      className="swatch large"
      aria-pressed={same(s)}
      aria-label={label}
      title={`${label}: ${hex(valueAt(project, s))}`}
      style={{ background: cssColor(NES_COLORS[valueAt(project, s)]!) }}
      onClick={() => setSlot(s)}
    />
  );
  const group = (name: 'background' | 'sprites', title: string) => (
    <section>
      <h3>{title}</h3>
      {[0, 1, 2, 3].map((palette) => {
        const users = usersOf(project, name, palette).join(', ') || 'Not used';
        return (
          <div className="palette-row" key={palette}>
            <span className="palette-number">{palette}</span>
            {[0, 1, 2].map((color) => chip({ group: name, palette, color }, `${title} ${palette}, colour ${color + 1}`))}
            <span className="muted ellipsis" title={users}>
              {users}
            </span>
          </div>
        );
      })}
    </section>
  );
  return (
    <div className="page columns">
      <div className="stack">
        <section>
          <h3>Backdrop</h3>
          <div className="palette-row">
            {chip({ group: 'backdrop' }, 'Backdrop')}
            <span className="muted">Shared by all palettes, and see-through in sprites.</span>
          </div>
        </section>
        {group('background', 'Background')}
        {group('sprites', 'Sprites')}
      </div>
      <section>
        <h3>NES colours</h3>
        <div className="nes-colors" role="group" aria-label="NES colours">
          {NES_COLORS.map((rgb, i) =>
            HIDDEN.has(i) ? (
              <span key={i} />
            ) : (
              <button
                key={i}
                className="swatch large"
                aria-pressed={i === current}
                aria-label={`NES colour ${hex(i)}`}
                title={hex(i)}
                style={{ background: cssColor(rgb) }}
                onClick={() => store.edit('Change colour', (p) => withColor(p, slot, i), `palette/${JSON.stringify(slot)}`)}
              />
            ),
          )}
        </div>
        <p className="muted">
          The console can show these colours and no others. Pick a slot on the left, then its colour here. Real TVs vary a little.
        </p>
      </section>
    </div>
  );
}
