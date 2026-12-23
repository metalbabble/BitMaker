import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Project, Room } from '@bitmaker/format';
import { crowdedLines, NES, ROOM_SIZES } from '@bitmaker/target-nes';
import { floodArea, line, rectBetween } from '../pixels.ts';
import { resizeRoom, setCamera, setTiles } from '../rooms.ts';
import { editResource, store } from '../store.ts';
import { blit, blockColors, BlockMap, PixelCanvas, spriteColors, SpriteThumb, Thumb } from '../ui/Canvas.tsx';
import { Check, Field, isTyping, namesToOptions, NumberInput, Select } from '../ui/Fields.tsx';
import { useFit, useSpace } from '../ui/useFit.ts';

const CAMERAS = [
  { value: 'fixed' as const, label: 'Fixed (one screen)' },
  { value: 'horizontal' as const, label: 'Side to side' },
  { value: 'vertical' as const, label: 'Up and down' },
  { value: 'grid' as const, label: 'RPG map (block by block)' },
];
const TOOLS = [
  { id: 'paint', label: 'Paint' },
  { id: 'fill', label: 'Fill' },
  { id: 'rectangle', label: 'Box' },
] as const;
const ZOOMS = [
  { value: 0, label: 'Fit' },
  ...[0.5, 1, 2, 3].map((n) => ({ value: n, label: `${n * 100}%` })),
];
const SNAPS = [1, 4, 8, 16].map((n) => ({ value: n, label: n === 1 ? 'Off' : `${n} px` }));

function sizeOf(project: Project, object: string): { w: number; h: number } {
  const name = project.objects[object]?.sprite;
  const sprite = name ? project.sprites[name] : undefined;
  return { w: sprite?.width ?? 16, h: sprite?.height ?? 16 };
}

export function RoomEditor({ project, name }: { project: Project; name: string }) {
  const room = project.rooms[name]!;
  const tileset = project.tilesets[room.tileset];
  const objects = Object.keys(project.objects);

  const [layer, setLayer] = useState<'blocks' | 'objects'>('blocks');
  const [tool, setTool] = useState<(typeof TOOLS)[number]['id']>('paint');
  const [block, setBlock] = useState(1);
  const [chosenObject, setObject] = useState('');
  const object = objects.includes(chosenObject) ? chosenObject : (objects[0] ?? '');
  const [snap, setSnap] = useState(room.camera === 'grid' ? 16 : 8);
  const [zoom, setZoom] = useState(0);
  const [grid, setGrid] = useState(true);
  const [draft, setDraft] = useState<Room | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; grabX: number; grabY: number } | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const fit = useFit(NES.screen.height, 0.5, 1.5, 4);
  const space = useSpace();
  const scale = zoom || fit;
  const scrolls = room.camera !== 'fixed';
  const sizes = ROOM_SIZES[room.camera];
  const mostInstances = scrolls ? NES.maxPlacedInstances : NES.maxInstances;

  const shown = draft ?? room;
  const width = room.width * 16;
  const height = room.height * 16;
  const instance = selected === null ? undefined : shown.instances[selected];
  const crowded = crowdedLines(project, shown);
  const edit = (label: string, change: (r: Room) => Room, merge?: string) => editResource('rooms', name, label, change, merge);

  const position = (e: PointerEvent) => {
    const box = surface.current!.getBoundingClientRect();
    return { x: Math.floor((e.clientX - box.left) / scale), y: Math.floor((e.clientY - box.top) / scale) };
  };
  const clampCell = (p: { x: number; y: number }) => ({
    x: Math.min(room.width - 1, Math.max(0, Math.floor(p.x / 16))),
    y: Math.min(room.height - 1, Math.max(0, Math.floor(p.y / 16))),
  });
  const snapped = (x: number, y: number) => ({
    x: Math.min(width - 1, Math.max(0, Math.round(x / snap) * snap)),
    y: Math.min(height - 1, Math.max(0, Math.round(y / snap) * snap)),
  });

  function down(e: PointerEvent) {
    if (e.button !== 0 && e.button !== 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = position(e);
    if (layer === 'blocks') {
      const c = clampCell(p);
      const value = e.button === 2 ? 0 : block;
      if (tool === 'fill') {
        const cells = floodArea((x, y) => room.tiles[y]![x], room.width, room.height, c.x, c.y);
        edit('Fill blocks', (r) => ({ ...r, tiles: setTiles(r.tiles, cells, value) }));
        return;
      }
      drag.current = { ...c, startX: c.x, startY: c.y, grabX: value, grabY: 0 };
      setDraft({ ...room, tiles: setTiles(room.tiles, [[c.x, c.y]], value) });
      return;
    }
    // The last instance is drawn on top, so look for it first.
    const hit = room.instances.findLastIndex((i) => {
      const { w, h } = sizeOf(project, i.object);
      return p.x >= i.x && p.y >= i.y && p.x < i.x + w && p.y < i.y + h;
    });
    if (e.button === 2) {
      if (hit >= 0) remove(hit);
      return;
    }
    if (hit >= 0) {
      const i = room.instances[hit]!;
      setSelected(hit);
      drag.current = { ...p, startX: p.x, startY: p.y, grabX: p.x - i.x, grabY: p.y - i.y };
      return;
    }
    if (!object || room.instances.length >= mostInstances) return;
    const at = { x: Math.floor(p.x / snap) * snap, y: Math.floor(p.y / snap) * snap };
    setSelected(room.instances.length);
    setDraft({ ...room, instances: [...room.instances, { object, ...at }] });
    drag.current = { ...p, startX: p.x, startY: p.y, grabX: p.x - at.x, grabY: p.y - at.y };
  }

  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = position(e);
    if (layer === 'blocks') {
      const c = clampCell(p);
      if (c.x === d.x && c.y === d.y) return;
      const box = rectBetween(d.startX, d.startY, c.x, c.y);
      const cells =
        tool === 'paint'
          ? line(d.x, d.y, c.x, c.y)
          : Array.from({ length: box.w * box.h }, (_, i) => [box.x + (i % box.w), box.y + Math.floor(i / box.w)] as const);
      setDraft({ ...room, tiles: setTiles(tool === 'paint' ? shown.tiles : room.tiles, cells, d.grabX) });
      drag.current = { ...d, ...c };
      return;
    }
    if (selected === null || (Math.abs(p.x - d.startX) < 2 && Math.abs(p.y - d.startY) < 2 && !draft)) return;
    const at = snapped(p.x - d.grabX, p.y - d.grabY);
    setDraft({ ...shown, instances: shown.instances.with(selected, { ...shown.instances[selected]!, ...at }) });
  }

  function up() {
    drag.current = null;
    if (!draft) return;
    const { tiles, instances } = draft;
    const label = layer === 'blocks' ? 'Paint blocks' : instances.length > room.instances.length ? 'Add instance' : 'Move instance';
    edit(label, (r) => ({ ...r, tiles, instances }));
    setDraft(null);
  }

  function remove(index: number) {
    edit('Delete instance', (r) => ({ ...r, instances: r.instances.toSpliced(index, 1) }));
    setSelected(null);
  }
  const moveTo = (x: number, y: number) =>
    selected !== null && edit('Move instance', (r) => ({ ...r, instances: r.instances.with(selected, { ...r.instances[selected]!, x, y }) }), 'nudge');

  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    if (isTyping() || document.querySelector('dialog[open]') || layer !== 'objects' || !instance || selected === null) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (e.key === 'Delete' || e.key === 'Backspace') remove(selected);
    else if (arrows[e.key]) {
      const [dx, dy] = arrows[e.key]!;
      moveTo(Math.min(width - 1, Math.max(0, instance.x + dx)), Math.min(height - 1, Math.max(0, instance.y + dy)));
    } else return;
    e.preventDefault();
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey.current(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  return (
    <div className="page with-side">
      <div className="stack">
        <div className="toolrow">
          <div className="segmented" role="group" aria-label="Layer">
            <button aria-pressed={layer === 'blocks'} onClick={() => setLayer('blocks')}>
              Blocks
            </button>
            <button aria-pressed={layer === 'objects'} onClick={() => setLayer('objects')}>
              Objects
            </button>
          </div>
          {layer === 'blocks' ? (
            <div className="segmented" role="group" aria-label="Tool">
              {TOOLS.map((t) => (
                <button key={t.id} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          ) : (
            <label className="inline">
              Snap <Select label="Snap" value={snap} options={SNAPS} onChange={setSnap} />
            </label>
          )}
          <Check label="Grid" checked={grid} onChange={setGrid} />
          {scrolls && (
            <label className="inline">
              Zoom <Select label="Zoom" value={zoom} options={ZOOMS} onChange={setZoom} />
            </label>
          )}
        </div>
        <div className="room-view" style={scrolls ? { maxHeight: Math.max(space, NES.screen.height * fit + 16) } : {}}>
        <div
          ref={surface}
          data-testid="room-surface"
          className="room-surface"
          style={{ width: width * scale, height: height * scale, ['--cell' as string]: `${16 * scale}px` }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onContextMenu={(e) => e.preventDefault()}
        >
          <BlockMap tiles={shown.tiles} blocks={tileset?.blocks} palettes={project.palettes} scale={scale} />
          {grid && <div className="room-grid" />}
          {crowded.map(({ y, from, to }) => (
            <div key={y} className="crowded" style={{ top: y * scale, height: scale, left: from * scale, width: (to - from) * scale }} />
          ))}
          {shown.instances.map((i, n) => {
            const { w, h } = sizeOf(project, i.object);
            const sprite = project.sprites[project.objects[i.object]?.sprite ?? ''];
            return (
              <div
                key={n}
                className={`instance ${n === selected && layer === 'objects' ? 'selected' : ''} ${sprite ? '' : 'bare'}`}
                style={{ left: i.x * scale, top: i.y * scale, width: w * scale, height: h * scale }}
              >
                {sprite ? (
                  <PixelCanvas
                    width={w}
                    height={h}
                    scale={scale}
                    paint={(image) => blit(image, sprite.frames[0]!, spriteColors(project.palettes, sprite.palette), 0, 0)}
                  />
                ) : (
                  '?'
                )}
              </div>
            );
          })}
        </div>
        </div>
        <p className="muted">
          {crowded.length > 0
            ? 'Striped lines have more than 8 hardware sprites side by side, so some will flicker there.'
            : layer === 'blocks'
              ? scrolls ? 'Right-click paints the first block. The camera shows 16 x 15 blocks at a time.' : 'Right-click paints the first block. TVs may hide the outer 8 pixels.'
              : 'Click to place, drag to move, right-click or Delete to remove.'}
        </p>
      </div>
      <aside className="side">
        {layer === 'blocks' ? (
          <>
            <h3>Block</h3>
            <div className="block-list" role="group" aria-label="Block to paint">
              {tileset?.blocks.map((b, i) => (
                <button key={i} aria-pressed={i === block} title={b.name} aria-label={b.name} onClick={() => setBlock(i)}>
                  <Thumb rows={b.pixels} colors={blockColors(project.palettes, b.palette)} size={36} />
                </button>
              ))}
            </div>
            {tileset && (
              <p className="muted">
                {tileset.blocks[block]?.name}
                {tileset.blocks[block]?.solid && ', solid'}
              </p>
            )}
          </>
        ) : (
          <>
            <h3>Object to place</h3>
            {objects.length === 0 && <p className="muted">Add an object first, then place it here.</p>}
            <div className="object-list" role="group" aria-label="Object to place">
              {objects.map((o) => (
                <button key={o} aria-pressed={o === object} onClick={() => setObject(o)}>
                  <SpriteThumb project={project} name={project.objects[o]!.sprite} />
                  {o}
                </button>
              ))}
            </div>
            <p className="muted">
              {room.instances.length} of {mostInstances} instances placed.{' '}
              {scrolls
                ? `Up to ${NES.maxInstances} can be active near the screen.`
                : 'Ones created during play share the same limit.'}
            </p>
            {instance && selected !== null && (
              <>
                <h3>{instance.object}</h3>
                <div className="pair">
                  <Field label="X">
                    <NumberInput label="X" value={instance.x} min={0} max={width - 1} onCommit={(x) => moveTo(x, instance.y)} />
                  </Field>
                  <Field label="Y">
                    <NumberInput label="Y" value={instance.y} min={0} max={height - 1} onCommit={(y) => moveTo(instance.x, y)} />
                  </Field>
                </div>
                <button onClick={() => remove(selected)}>Delete instance</button>
              </>
            )}
          </>
        )}
        <h3>Room</h3>
        <Field label="Tileset">
          <Select label="Tileset" value={room.tileset} options={namesToOptions(Object.keys(project.tilesets))} onChange={(t) => edit('Change tileset', (r) => ({ ...r, tileset: t }))} />
        </Field>
        <Field label="Camera">
          <Select
            label="Camera"
            value={room.camera}
            options={CAMERAS}
            onChange={(camera) => {
              store.edit('Change camera', (p) => ({ ...p, rooms: { ...p.rooms, [name]: setCamera(p, p.rooms[name]!, camera) } }));
              if (camera === 'grid') setSnap(16);
              setSelected(null);
            }}
          />
        </Field>
        {scrolls && (
          <>
            <Field label="Camera follows">
              <Select label="Camera follows" value={room.follow ?? ''} options={namesToOptions(objects)} onChange={(follow) => edit('Change followed object', (r) => ({ ...r, follow }))} />
            </Field>
            <div className="pair">
              {(['width', 'height'] as const).map((side) => {
                const [min, max] = sizes[side];
                if (min === max) return null;
                const label = side === 'width' ? 'Width in blocks' : 'Height in blocks';
                return (
                  <Field key={side} label={label}>
                    <NumberInput
                      label={label}
                      value={room[side]}
                      min={min}
                      max={max}
                      onCommit={(n) => {
                        edit('Resize room', (r) => (side === 'width' ? resizeRoom(r, n, r.height) : resizeRoom(r, r.width, n)));
                        setSelected(null);
                      }}
                    />
                  </Field>
                );
              })}
            </div>
            <p className="muted">A screen is 16 x 15 blocks. Making a room smaller removes what no longer fits.</p>
          </>
        )}
        <Check
          label="The game starts here"
          checked={project.startRoom === name}
          disabled={project.startRoom === name}
          onChange={() => store.edit('Change start room', (p) => ({ ...p, startRoom: name }))}
        />
      </aside>
    </div>
  );
}
