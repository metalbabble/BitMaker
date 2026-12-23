import type { Palettes } from '@bitmaker/format';
import { blockColors, cssColor, spriteColors } from './Canvas.tsx';

interface Props {
  palettes: Palettes;
  group: 'sprites' | 'background';
  value: number;
  onChange: (palette: number) => void;
}

export function PalettePicker({ palettes, group, value, onChange }: Props) {
  const colorsOf = group === 'sprites' ? spriteColors : blockColors;
  return (
    <div className="palette-picker" role="group" aria-label="Palette">
      {[0, 1, 2, 3].map((i) => (
        <button key={i} aria-pressed={value === i} aria-label={`Palette ${i}`} onClick={() => onChange(i)}>
          <span className="palette-number">{i}</span>
          {colorsOf(palettes, i).map((c, j) => (
            <span key={j} className={`chip ${c === null ? 'checker' : ''}`} style={c === null ? {} : { background: cssColor(c) }} />
          ))}
        </button>
      ))}
    </div>
  );
}
