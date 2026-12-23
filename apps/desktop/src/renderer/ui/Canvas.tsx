import { useEffect, useRef } from 'react';
import type { Palettes, Project } from '@bitmaker/format';
import { NES_COLORS } from '@bitmaker/target-nes';

/** Four 0xRRGGBB colours; null is transparent. */
export type Colors = readonly (number | null)[];

export const spriteColors = (p: Palettes, palette: number): Colors => [null, ...p.sprites[palette]!.map((c) => NES_COLORS[c]!)];
export const blockColors = (p: Palettes, palette: number): Colors =>
  [p.backdrop, ...p.background[palette]!].map((c) => NES_COLORS[c]!);

export const cssColor = (rgb: number) => `#${rgb.toString(16).padStart(6, '0')}`;

/** Draws pixel rows straight into an ImageData buffer, skipping transparent pixels. */
export function blit(image: ImageData, rows: readonly string[], colors: Colors, x0: number, y0: number): void {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const rgb = colors[Number(row[x])];
      const px = x0 + x;
      const py = y0 + y;
      if (rgb == null || px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
      const at = (py * image.width + px) * 4;
      image.data[at] = rgb >> 16;
      image.data[at + 1] = (rgb >> 8) & 255;
      image.data[at + 2] = rgb & 255;
      image.data[at + 3] = 255;
    }
  });
}

interface PixelCanvasProps {
  width: number;
  height: number;
  scale: number;
  paint: (image: ImageData) => void;
  className?: string;
}

/** A canvas at native resolution, enlarged with hard edges. Redraws on every render. */
export function PixelCanvas({ width, height, scale, paint, className }: PixelCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current!.getContext('2d')!;
    const image = context.createImageData(width, height);
    paint(image);
    context.putImageData(image, 0, 0);
  });
  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      className={`pixels ${className ?? ''}`}
      style={{ width: width * scale, height: height * scale }}
    />
  );
}

export function Thumb({ rows, colors, size = 20 }: { rows: readonly string[] | undefined; colors: Colors; size?: number }) {
  const w = rows?.[0]?.length ?? 16;
  const h = rows?.length ?? 16;
  return (
    <span className="thumb checker" style={{ width: size, height: size }}>
      {rows && <PixelCanvas width={w} height={h} scale={size / Math.max(w, h)} paint={(i) => blit(i, rows, colors, 0, 0)} />}
    </span>
  );
}

export function SpriteThumb({ project, name, size }: { project: Project; name: string | null; size?: number }) {
  const sprite = name === null ? undefined : project.sprites[name];
  return (
    <Thumb rows={sprite?.frames[0]} colors={spriteColors(project.palettes, sprite?.palette ?? 0)} {...(size && { size })} />
  );
}
