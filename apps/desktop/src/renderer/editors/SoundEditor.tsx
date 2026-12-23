import { useRef, useState } from 'react';
import type { Project, Sound } from '@bitmaker/format';
import { useListen } from '../play/useListen.ts';
import { drawLine, noteName, PITCH_RANGE, PRESETS, setChannel, setLength, TONES } from '../sounds.ts';
import { editResource } from '../store.ts';
import { Field, NumberInput, Select } from '../ui/Fields.tsx';

type LaneKey = 'pitch' | 'volume' | 'tone';

const CHANNELS = [
  { value: 'pulse', label: 'Pulse (notes, beeps)' },
  { value: 'noise', label: 'Noise (hits, explosions)' },
] as const;

export function SoundEditor({ project, name }: { project: Project; name: string }) {
  const sound = project.sounds[name]!;
  const { playing, listen, stop } = useListen();
  const edit = (label: string, change: (s: Sound) => Sound, merge?: string) => editResource('sounds', name, label, change, merge);
  const [low, high] = PITCH_RANGE[sound.channel];
  const tones = TONES[sound.channel];
  const lane = (key: LaneKey, label: string, min: number, max: number, height: number, show: (value: number) => string) => (
    <Lane
      name={key}
      label={label}
      values={sound[key]}
      min={min}
      max={max}
      height={height}
      show={show}
      onChange={(values, drag) => edit(`Draw ${key}`, (s) => ({ ...s, [key]: values }), `${key}-${drag}`)}
    />
  );
  return (
    <div className="page with-side">
      <div className="stack">
        <div className="toolrow">
          <button className="primary" onClick={() => (playing ? stop() : void listen({ sound }))}>
            {playing ? 'Stop' : 'Listen'}
          </button>
          <span className="muted">Draw in the boxes below. Each column is one frame; 60 make a second.</span>
        </div>
        {lane('pitch', 'Pitch', low, high, 190, (v) => (sound.channel === 'pulse' ? noteName(v) : String(v)))}
        {lane('volume', 'Volume', 0, 15, 110, String)}
        {lane('tone', 'Tone', 0, tones.length - 1, 64, (v) => tones[v] ?? String(v))}
      </div>
      <aside className="side">
        <h3>Start from</h3>
        <div className="presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.name}
              onClick={() => {
                edit(`Use ${preset.name}`, () => preset.sound);
                void listen({ sound: preset.sound });
              }}
            >
              {preset.name}
            </button>
          ))}
        </div>
        <Field label="Channel" hint="One pulse and one noise sound can play at once.">
          <Select label="Channel" value={sound.channel} options={CHANNELS} onChange={(channel) => edit('Change channel', (s) => setChannel(s, channel))} />
        </Field>
        <Field label="Length" hint="In frames, up to 120 (two seconds).">
          <NumberInput label="Length" value={sound.pitch.length} min={1} max={120} onCommit={(n) => edit('Change length', (s) => setLength(s, n))} />
        </Field>
        <p className="muted">
          Play it with the “Play sound” action, or <code>sound_play({name});</code> in a script. Louder music on the same channel can cover a quiet sound.
        </p>
      </aside>
    </div>
  );
}

interface LaneProps {
  name: LaneKey;
  label: string;
  values: number[];
  min: number;
  max: number;
  height: number;
  show: (value: number) => string;
  /** `drag` is different for every drag, so each one is a single undo step. */
  onChange: (values: number[], drag: number) => void;
}

/** A row of bars, one per frame, drawn with the mouse. */
function Lane({ name, label, values, min, max, height, show, onChange }: LaneProps) {
  const [over, setOver] = useState<number | null>(null);
  const drag = useRef<{ id: number; last: { frame: number; value: number } } | null>(null);
  const drags = useRef(0);
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const within = (n: number, most: number) => Math.min(most, Math.max(0, n));
    return {
      frame: within(Math.floor(((e.clientX - box.left) / box.width) * values.length), values.length - 1),
      value: max - within(Math.floor(((e.clientY - box.top) / box.height) * (max - min + 1)), max - min),
    };
  };
  const draw = (e: React.PointerEvent<HTMLDivElement>) => {
    const to = point(e);
    setOver(to.frame);
    if (!drag.current) return;
    const next = drawLine(values, drag.current.last, to);
    drag.current.last = to;
    if (next !== values) onChange(next, drag.current.id);
  };
  return (
    <div className="lane">
      <div className="lane-label">
        <h3>{label}</h3>
        <span className="muted mono">{over !== null && over < values.length ? `${over + 1}: ${show(values[over]!)}` : ''}</span>
      </div>
      <div
        className="lane-bars"
        data-testid={`lane-${name}`}
        role="img"
        aria-label={`${label} for each frame: ${values.map(show).join(', ')}`}
        style={{ height }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: Date.now() + drags.current++, last: point(e) };
          draw(e);
        }}
        onPointerMove={draw}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => setOver(null)}
      >
        {values.map((v, i) => (
          <span key={i} data-over={i === over} style={{ height: `${((v - min + 1) / (max - min + 1)) * 100}%` }} />
        ))}
      </div>
    </div>
  );
}
