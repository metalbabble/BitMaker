import { useEffect, useState } from 'react';
import type { Project, Sprite } from '@bitmaker/format';
import * as px from '../pixels.ts';
import { editResource } from '../store.ts';
import { blit, PixelCanvas, spriteColors, Thumb } from '../ui/Canvas.tsx';
import { Field, NumberInput, Select } from '../ui/Fields.tsx';
import { PalettePicker } from '../ui/PalettePicker.tsx';
import { PixelEditor } from '../ui/PixelEditor.tsx';

const SIZES = [8, 16, 24, 32, 40, 48, 56, 64].map((n) => ({ value: n, label: String(n) }));

export function SpriteEditor({ project, name }: { project: Project; name: string }) {
  const sprite = project.sprites[name]!;
  const [selected, setFrame] = useState(0);
  const frame = Math.min(selected, sprite.frames.length - 1);
  const colors = spriteColors(project.palettes, sprite.palette);
  const edit = (label: string, change: (s: Sprite) => Sprite) => editResource('sprites', name, label, change);
  const setSize = (width: number, height: number) =>
    edit('Resize sprite', (s) => ({ ...s, width, height, frames: s.frames.map((f) => px.resize(f, width, height)) }));
  const moveFrame = (by: number) => {
    edit('Move frame', (s) => {
      const frames = [...s.frames];
      const [moved] = frames.splice(frame, 1);
      frames.splice(frame + by, 0, moved!);
      return { ...s, frames };
    });
    setFrame(frame + by);
  };
  const hardware = (sprite.width / 8) * (sprite.height / 8);

  return (
    <div className="page with-side">
      <div className="stack">
        <PixelEditor
          rows={sprite.frames[frame]!}
          colors={colors}
          reserve={110}
          onChange={(rows, label) => edit(label, (s) => ({ ...s, frames: s.frames.with(frame, rows) }))}
        />
        <div className="frames" role="group" aria-label="Frames">
          {sprite.frames.map((f, i) => (
            <button key={i} aria-pressed={i === frame} aria-label={`Frame ${i + 1}`} onClick={() => setFrame(i)}>
              <Thumb rows={f} colors={colors} size={40} />
              {i + 1}
            </button>
          ))}
        </div>
        <div className="toolrow">
          <button
            onClick={() => {
              edit('Add frame', (s) => ({ ...s, frames: s.frames.toSpliced(frame + 1, 0, s.frames[frame]!) }));
              setFrame(frame + 1);
            }}
          >
            Add frame
          </button>
          <button disabled={frame === 0} onClick={() => moveFrame(-1)}>
            Move left
          </button>
          <button disabled={frame === sprite.frames.length - 1} onClick={() => moveFrame(1)}>
            Move right
          </button>
          <button
            disabled={sprite.frames.length === 1}
            onClick={() => edit('Delete frame', (s) => ({ ...s, frames: s.frames.toSpliced(frame, 1) }))}
          >
            Delete frame
          </button>
        </div>
      </div>
      <aside className="side">
        <Preview sprite={sprite} colors={colors} />
        <div className="pair">
          <Field label="Width">
            <Select label="Width" value={sprite.width} options={SIZES} onChange={(w) => setSize(w, sprite.height)} />
          </Field>
          <Field label="Height">
            <Select label="Height" value={sprite.height} options={SIZES} onChange={(h) => setSize(sprite.width, h)} />
          </Field>
        </div>
        <p className="muted">
          Uses {hardware} of the NES’s 64 hardware sprites, {sprite.width / 8} across. More than 8 across on one screen line will flicker.
        </p>
        <h3>Palette</h3>
        <PalettePicker palettes={project.palettes} group="sprites" value={sprite.palette} onChange={(palette) => edit('Change palette', (s) => ({ ...s, palette }))} />
        <Field label="Frame duration" hint="Game frames per picture (60 is one second). 0 turns automatic animation off.">
          <NumberInput
            label="Frame duration"
            value={sprite.frameDuration}
            min={0}
            max={255}
            onCommit={(frameDuration) => edit('Change animation speed', (s) => ({ ...s, frameDuration }))}
          />
        </Field>
      </aside>
    </div>
  );
}

function Preview({ sprite, colors }: { sprite: Sprite; colors: ReturnType<typeof spriteColors> }) {
  const [tick, setTick] = useState(0);
  const running = sprite.frameDuration > 0 && sprite.frames.length > 1;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setTick((t) => t + 1), (sprite.frameDuration * 1000) / 60);
    return () => clearInterval(timer);
  }, [running, sprite.frameDuration]);
  const rows = sprite.frames[running ? tick % sprite.frames.length : 0]!;
  return (
    <div className="preview checker">
      <PixelCanvas width={sprite.width} height={sprite.height} scale={3} paint={(image) => blit(image, rows, colors, 0, 0)} />
    </div>
  );
}
