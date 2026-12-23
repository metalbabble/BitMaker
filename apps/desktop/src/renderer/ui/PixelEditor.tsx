import { useEffect, useRef, useState, type PointerEvent } from 'react';
import * as px from '../pixels.ts';
import { blit, cssColor, PixelCanvas, type Colors } from './Canvas.tsx';
import { isTyping } from './Fields.tsx';
import { useFit } from './useFit.ts';

const TOOLS = [
  { id: 'pencil', label: 'Pencil', key: 'b' },
  { id: 'fill', label: 'Fill', key: 'g' },
  { id: 'rectangle', label: 'Box', key: 'u' },
  { id: 'select', label: 'Select', key: 'm' },
] as const;
type Tool = (typeof TOOLS)[number]['id'];

/** Shared by every pixel editor, so you can copy from a sprite to a block. */
let clipboard: string[] | null = null;

interface Drag {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  /** Set while moving a selection. */
  lifted?: { piece: string[]; under: string[]; from: px.Rect };
}

interface Props {
  rows: string[];
  colors: Colors;
  onChange: (rows: string[], label: string) => void;
  /** Height the page needs below the picture. */
  reserve?: number;
}

export function PixelEditor({ rows, colors, onChange, reserve = 0 }: Props) {
  const [tool, setTool] = useState<Tool>('pencil');
  const [color, setColor] = useState(2); // Colour 1 is usually the outline
  const [draft, setDraft] = useState<string[] | null>(null);
  const [selection, setSelection] = useState<px.Rect | null>(null);
  const drag = useRef<Drag | null>(null);
  const surface = useRef<HTMLDivElement>(null);

  const width = rows[0]!.length;
  const height = rows.length;
  const scale = useFit(Math.max(width, height), 1, 6, 48, reserve);
  const shown = draft ?? rows;
  const activeColor = (e: { button: number; buttons: number }) => (e.button === 2 || e.buttons === 2 ? 0 : color);

  useEffect(() => setSelection(null), [width, height]);

  const at = (e: PointerEvent) => {
    const box = surface.current!.getBoundingClientRect();
    const clamp = (n: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(n)));
    return [clamp((e.clientX - box.left) / scale, width), clamp((e.clientY - box.top) / scale, height)] as const;
  };

  const boxPixels = (r: px.Rect) =>
    Array.from({ length: r.w * r.h }, (_, i) => [r.x + (i % r.w), r.y + Math.floor(i / r.w)] as const);

  function down(e: PointerEvent) {
    if (e.button !== 0 && e.button !== 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    if (tool === 'fill') {
      onChange(px.setPixels(rows, px.floodArea((a, b) => rows[b]![a], width, height, x, y), activeColor(e)), 'Fill');
      return;
    }
    drag.current = { startX: x, startY: y, lastX: x, lastY: y };
    if (tool === 'pencil') setDraft(px.setPixels(rows, [[x, y]], activeColor(e)));
    if (tool === 'rectangle') setDraft(px.setPixels(rows, [[x, y]], activeColor(e)));
    if (tool === 'select') {
      const s = selection;
      if (s && x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h) {
        drag.current.lifted = { piece: px.copyRect(rows, s), under: px.clearRect(rows, s), from: s };
      } else setSelection({ x, y, w: 1, h: 1 });
    }
  }

  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const [x, y] = at(e);
    if (x === d.lastX && y === d.lastY) return;
    if (tool === 'pencil') setDraft(px.setPixels(shown, px.line(d.lastX, d.lastY, x, y), activeColor(e)));
    if (tool === 'rectangle') {
      setDraft(px.setPixels(rows, boxPixels(px.rectBetween(d.startX, d.startY, x, y)), activeColor(e)));
    }
    if (tool === 'select') {
      if (d.lifted) {
        const { piece, under, from } = d.lifted;
        const nx = from.x + x - d.startX;
        const ny = from.y + y - d.startY;
        setDraft(px.paste(under, piece, nx, ny));
        setSelection({ ...from, x: nx, y: ny });
      } else setSelection(px.rectBetween(d.startX, d.startY, x, y));
    }
    d.lastX = x;
    d.lastY = y;
  }

  function up() {
    const d = drag.current;
    drag.current = null;
    if (draft) onChange(draft, d?.lifted ? 'Move pixels' : 'Draw');
    setDraft(null);
    // A plain click with the select tool clears the selection.
    if (tool === 'select' && d && !d.lifted && d.lastX === d.startX && d.lastY === d.startY) setSelection(null);
  }

  const whole = { x: 0, y: 0, w: width, h: height };
  /** Applies an operation to the selection, or to the whole picture. */
  function transform(label: string, change: (piece: string[]) => string[]) {
    const r = selection ?? whole;
    onChange(px.paste(px.clearRect(rows, r), change(px.copyRect(rows, r)), r.x, r.y), label);
  }
  const shiftBy = (dx: number, dy: number) => transform('Shift', (p) => px.shift(p, dx, dy));

  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    if (isTyping() || document.querySelector('dialog[open]')) return;
    const command = e.metaKey || e.ctrlKey;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (command && e.key === 'c') clipboard = px.copyRect(rows, selection ?? whole);
    else if (command && e.key === 'x') {
      clipboard = px.copyRect(rows, selection ?? whole);
      onChange(px.clearRect(rows, selection ?? whole), 'Cut');
    } else if (command && e.key === 'v' && clipboard) {
      const x = selection?.x ?? 0;
      const y = selection?.y ?? 0;
      onChange(px.paste(rows, clipboard, x, y), 'Paste');
      setTool('select');
      setSelection({ x, y, w: Math.min(clipboard[0]!.length, width - x), h: Math.min(clipboard.length, height - y) });
    } else if (command) return;
    else if (/^[1-4]$/.test(e.key)) setColor(Number(e.key) - 1);
    else if (e.key === 'Delete' || e.key === 'Backspace') onChange(px.clearRect(rows, selection ?? whole), 'Clear');
    else if (e.key === 'Escape') setSelection(null);
    else if (arrows[e.key]) shiftBy(...arrows[e.key]!);
    else {
      const next = TOOLS.find((t) => t.key === e.key);
      if (!next) return;
      setTool(next.id);
    }
    e.preventDefault();
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey.current(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  return (
    <div className="pixel-editor">
      <div className="toolrow">
        <div className="segmented" role="group" aria-label="Tool">
          {TOOLS.map((t) => (
            <button key={t.id} aria-pressed={tool === t.id} title={`${t.label} (${t.key.toUpperCase()})`} onClick={() => setTool(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="swatches" role="group" aria-label="Colour">
          {colors.map((c, i) => (
            <button
              key={i}
              className={`swatch ${c === null ? 'checker' : ''}`}
              style={c === null ? {} : { background: cssColor(c) }}
              aria-pressed={color === i}
              aria-label={c === null ? 'Transparent' : `Colour ${i}`}
              title={`${c === null ? 'Transparent' : `Colour ${i}`} (${i + 1})`}
              onClick={() => setColor(i)}
            />
          ))}
        </div>
        <button onClick={() => transform('Flip', px.flipHorizontal)}>Flip ↔</button>
        <button onClick={() => transform('Flip', px.flipVertical)}>Flip ↕</button>
      </div>
      <div
        ref={surface}
        data-testid="pixel-surface"
        className="pixel-surface checker"
        style={{ width: width * scale, height: height * scale, ['--cell' as string]: `${scale}px` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onContextMenu={(e) => e.preventDefault()}
      >
        <PixelCanvas width={width} height={height} scale={scale} paint={(image) => blit(image, shown, colors, 0, 0)} />
        <div className="pixel-grid" />
        {selection && (
          <div
            className="selection"
            style={{ left: selection.x * scale, top: selection.y * scale, width: selection.w * scale, height: selection.h * scale }}
          />
        )}
      </div>
      <p className="muted">Right-click erases. Arrow keys shift the picture. Copy and paste work between sprites and blocks.</p>
    </div>
  );
}
