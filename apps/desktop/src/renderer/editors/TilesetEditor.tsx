import { useState } from 'react';
import type { Block, Project } from '@bitmaker/format';
import { blankPixels, freeName } from '../defaults.ts';
import { editResource, store } from '../store.ts';
import { blockColors, Thumb } from '../ui/Canvas.tsx';
import { Check, Field, NameInput } from '../ui/Fields.tsx';
import { PalettePicker } from '../ui/PalettePicker.tsx';
import { PixelEditor } from '../ui/PixelEditor.tsx';

/** Removes a block and renumbers every room that uses the tileset. */
function deleteBlock(p: Project, tileset: string, index: number): Project {
  const rooms = Object.entries(p.rooms).map(([name, room]) => {
    if (room.tileset !== tileset) return [name, room] as const;
    const tiles = room.tiles.map((row) => row.map((t) => (t === index ? 0 : t > index ? t - 1 : t)));
    return [name, { ...room, tiles }] as const;
  });
  const { blocks } = p.tilesets[tileset]!;
  return {
    ...p,
    rooms: Object.fromEntries(rooms),
    tilesets: { ...p.tilesets, [tileset]: { blocks: blocks.toSpliced(index, 1) } },
  };
}

export function TilesetEditor({ project, name }: { project: Project; name: string }) {
  const { blocks } = project.tilesets[name]!;
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, blocks.length - 1);
  const block = blocks[index]!;
  const names = blocks.map((b) => b.name);
  const edit = (label: string, change: (b: Block) => Block) =>
    editResource('tilesets', name, label, (t) => ({ blocks: t.blocks.with(index, change(t.blocks[index]!)) }));
  const add = (from: Block) => {
    editResource('tilesets', name, 'Add block', (t) => ({ blocks: [...t.blocks, { ...from, name: freeName(names, 'block_') }] }));
    setSelected(blocks.length);
  };

  return (
    <div className="page with-side">
      <PixelEditor
        key={index}
        rows={block.pixels}
        colors={blockColors(project.palettes, block.palette)}
        onChange={(pixels, label) => edit(label, (b) => ({ ...b, pixels }))}
      />
      <aside className="side">
        <h3>Blocks</h3>
        <div className="block-list" role="group" aria-label="Blocks">
          {blocks.map((b, i) => (
            <button key={i} aria-pressed={i === index} title={b.name} aria-label={b.name} onClick={() => setSelected(i)}>
              <Thumb rows={b.pixels} colors={blockColors(project.palettes, b.palette)} size={36} />
            </button>
          ))}
        </div>
        <div className="toolrow">
          <button onClick={() => add({ name: '', palette: 0, solid: false, pixels: blankPixels(16, 16) })}>Add block</button>
          <button onClick={() => add(block)}>Duplicate</button>
          <button
            disabled={blocks.length === 1}
            title="Rooms using this block get the first block instead"
            onClick={() => store.edit(`Delete ${block.name}`, (p) => deleteBlock(p, name, index))}
          >
            Delete
          </button>
        </div>
        <Field label="Name">
          <NameInput value={block.name} taken={names} onCommit={(n) => edit('Rename block', (b) => ({ ...b, name: n }))} />
        </Field>
        <Check label="Solid (stops objects that collide with tiles)" checked={block.solid} onChange={(solid) => edit('Change solid', (b) => ({ ...b, solid }))} />
        <h3>Palette</h3>
        <PalettePicker palettes={project.palettes} group="background" value={block.palette} onChange={(palette) => edit('Change palette', (b) => ({ ...b, palette }))} />
      </aside>
    </div>
  );
}
