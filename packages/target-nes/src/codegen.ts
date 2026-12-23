/**
 * Generates game.s: data tables plus one routine per event.
 *
 * Conventions in event code (docs/specs/nes-runtime.md): X always holds `self`, 16-bit results
 * go in `acc`, `tmp` is the second operand, and A and Y are free.
 */
import type { IrCondition, IrExpr, IrStmt, IrText, Program, Ref } from '@bitmaker/compiler';
import type { Button, Camera, Diagnostic, Direction, Project, Variable, VariableType } from '@bitmaker/format';
import { CHOSEN, GLYPHS, MORE } from './font.ts';
import { encodePalettes, type Graphics } from './graphics.ts';
import { NES } from './limits.ts';
import { saveSignature } from './saves.ts';
import { effectNumbers, encodeSounds, hasSound, SOUND_CHANNELS } from './sound.ts';
import { encodeGlyphs, encodeMessage, type Usage } from './text.ts';

const PAD_BITS: Record<Button, number> = { a: 128, b: 64, select: 32, start: 16, up: 8, down: 4, left: 2, right: 1 };
const PAD_REGISTER = { held: 'pad', pressed: 'pad_pressed', released: 'pad_released' } as const;
/** Must match the CAMERA_ constants in runtime/bitmaker.inc. */
export const CAMERA_KINDS: Record<Camera, number> = { fixed: 0, horizontal: 1, vertical: 2, grid: 3 };
/** Row in the runtime's grid_move tables; the column is 0, 1 or 2 for speed 1, 2 or 4. */
const DIRECTION_ROWS: Record<Direction, number> = { left: 0, right: 3, up: 6, down: 9 };
const NEGATED = { '==': '!=', '!=': '==', '<': '>=', '>=': '<', '>': '<=', '<=': '>' } as const;

const sizeOf = (type: VariableType) => (type === 'byte' ? 1 : 2);

/** Two assembler operands addressing a 16-bit value, and code that must run before using them. */
interface Operand {
  setup: string[];
  lo: string;
  hi: string;
}

interface Layout {
  /** Byte offsets of each object's variables in its slot. */
  fields: Record<string, Record<string, number>>;
  globalBytes: number;
  largestObject: number;
}

function layOut(variables: Variable[]): { offsets: Record<string, number>; size: number } {
  const offsets: Record<string, number> = {};
  let size = 0;
  for (const v of variables) {
    offsets[v.name] = size;
    size += sizeOf(v.type);
  }
  return { offsets, size };
}

class EventWriter {
  private readonly lines: string[];
  private readonly layout: Layout;
  private readonly numbers: Record<'objects' | 'rooms' | 'songs' | 'sounds' | 'sprites', Map<string, number>>;
  private readonly project: Project;
  private labels = 0;
  /** Encoded text, each once. Messages go in the room banks and labels beside the code. */
  readonly messages = new Map<string, (string | number)[]>();
  readonly drawn = new Map<string, (string | number)[]>();

  constructor(lines: string[], layout: Layout, numbers: EventWriter['numbers'], project: Project) {
    this.project = project;
    this.lines = lines;
    this.layout = layout;
    this.numbers = numbers;
  }

  routine(label: string, body: IrStmt[]): void {
    this.lines.push(`${label}:`);
    this.block(body);
    this.emit('rts');
  }

  private emit(...code: string[]): void {
    for (const line of code) this.lines.push(`    ${line}`);
  }

  private label(): string {
    return `L${this.labels++}`;
  }

  private block(body: IrStmt[]): void {
    for (const s of body) this.statement(s);
  }

  private statement(s: IrStmt): void {
    switch (s.kind) {
      case 'set': {
        const from = this.load(s.value);
        const to = this.address(s.target);
        this.emit(...new Set([...from.setup, ...to.setup]), `lda ${from.lo}`, `sta ${to.lo}`);
        if (s.target.type !== 'byte') this.emit(`lda ${from.hi}`, `sta ${to.hi}`);
        const sub = subPixel(s.target);
        if (sub) this.emit('lda #0', `sta ${sub}`);
        break;
      }
      case 'move': {
        this.toAcc(s.value);
        const to = this.address(s.target);
        const positive = this.label();
        this.emit(...to.setup, 'lda #0', 'bit acc+1', `bpl ${positive}`, 'lda #$ff');
        this.lines.push(`${positive}:`);
        this.emit('sta tmp', 'clc');
        this.emit(`lda ${subPixel(s.target)}`, 'adc acc', `sta ${subPixel(s.target)}`);
        this.emit(`lda ${to.lo}`, 'adc acc+1', `sta ${to.lo}`);
        this.emit(`lda ${to.hi}`, 'adc tmp', `sta ${to.hi}`);
        break;
      }
      case 'if': {
        const otherwise = this.label();
        this.jump(s.condition, otherwise, false);
        this.block(s.then);
        if (s.else.length > 0) {
          const end = this.label();
          this.emit(`jmp ${end}`);
          this.lines.push(`${otherwise}:`);
          this.block(s.else);
          this.lines.push(`${end}:`);
        } else {
          this.lines.push(`${otherwise}:`);
        }
        break;
      }
      case 'create':
        this.position(s.x, s.y);
        this.emit(`lda #${this.numbers.objects.get(s.object)}`, 'sta arg_type', 'jsr instance_create');
        break;
      case 'grid_move':
        this.emit(`ldy #${DIRECTION_ROWS[s.direction] + Math.log2(s.speed)}`, 'jsr grid_move');
        break;
      case 'destroy':
        this.emit(s.who === 'self' ? 'jsr instance_destroy' : 'jsr instance_destroy_other');
        break;
      case 'alarm': {
        const frames = this.load(s.frames);
        this.emit(...frames.setup, `lda ${frames.lo}`, `sta i_alarm${s.alarm},x`);
        break;
      }
      case 'room':
        this.emit(`lda #${this.numbers.rooms.get(s.room)}`, 'sta room_next');
        break;
      case 'music':
        if (s.song === null) this.emit('jsr music_stop');
        else this.emit(`lda #${this.numbers.songs.get(s.song)}`, 'jsr music_play');
        break;
      case 'sound': {
        const channel = SOUND_CHANNELS.indexOf(this.project.sounds[s.sound]!.channel);
        this.emit(`lda #${this.numbers.sounds.get(s.sound)}`, `sta sound_request+${channel}`);
        break;
      }
      case 'message':
        this.message(s.text, false);
        break;
      case 'draw_text': {
        const label = this.textLabel(this.drawn, 'drawn', [...encodeGlyphs(s.text.replaceAll('\n', ' ')), 0]);
        this.position(s.x, s.y);
        this.emit(`lda #<${label}`, 'sta text_ptr', `lda #>${label}`, 'sta text_ptr+1', 'jsr draw_text');
        break;
      }
      case 'draw_number':
        this.position(s.x, s.y);
        this.toAcc(s.value);
        this.emit('jsr draw_number');
        break;
      case 'draw_sprite':
        this.position(s.x, s.y);
        this.toAcc(s.image);
        this.emit(`ldy #${this.numbers.sprites.get(s.sprite)}`, 'jsr draw_sprite');
        break;
      case 'interact':
        this.emit('jsr interact');
        break;
      case 'save':
        this.emit('jsr game_save');
        break;
      case 'load':
        this.emit('jsr game_load');
        break;
    }
  }

  private textLabel(list: Map<string, (string | number)[]>, prefix: string, bytes: (string | number)[]): string {
    const key = bytes.join();
    if (!list.has(key)) list.set(key, bytes);
    return `${prefix}__${[...list.keys()].indexOf(key)}`;
  }

  private message(text: IrText, asking: boolean): void {
    const bytes = encodeMessage(text, asking, (ref) => {
      const { lo, hi } = this.address(ref);
      return { lo: lo.replace(/,x$/, ''), hi: hi.replace(/,x$/, '') };
    });
    const label = this.textLabel(this.messages, 'text', bytes);
    this.emit(`lda #<${label}`, 'sta text_ptr', `lda #>${label}`, 'sta text_ptr+1', `lda #${label}_bank`, 'sta text_bank');
    this.emit(asking ? 'jsr message_ask' : 'jsr message_show');
  }

  private position(x: IrExpr, y: IrExpr): void {
    for (const [value, register] of [[x, 'px'], [y, 'py']] as const) {
      const from = this.load(value);
      this.emit(...from.setup, `lda ${from.lo}`, `sta ${register}`, `lda ${from.hi}`, `sta ${register}+1`);
    }
  }

  private address(ref: Ref): Operand {
    if (ref.scope === 'global') return { setup: [], lo: `g_${ref.name}`, hi: `g_${ref.name}+1` };
    if (ref.scope === 'camera') return { setup: [], lo: `cam_${ref.name}`, hi: `cam_${ref.name}+1` };
    const setup = ref.scope === 'other' ? ['ldy other'] : [];
    const index = ref.scope === 'other' ? 'y' : 'x';
    if (ref.builtin) {
      if (ref.name === 'image_index') return { setup, lo: `i_image,${index}`, hi: '#0' };
      return { setup, lo: `i_${ref.name}_lo,${index}`, hi: `i_${ref.name}_hi,${index}` };
    }
    const offset = this.layout.fields[ref.object]![ref.name]!;
    const at = (byte: number) => `i_user+${(offset + byte) * NES.maxInstances},${index}`;
    return { setup, lo: at(0), hi: at(1) };
  }

  /** The operand for a value that needs no code to compute, or null. */
  private direct(e: IrExpr): Operand | null {
    if (e.kind === 'literal') return { setup: [], lo: `#${e.raw & 0xff}`, hi: `#${e.raw >> 8}` };
    if (e.kind !== 'ref') return null;
    const operand = this.address(e.ref);
    return e.ref.type === 'byte' ? { ...operand, hi: '#0' } : operand;
  }

  private load(e: IrExpr): Operand {
    const direct = this.direct(e);
    if (direct) return direct;
    this.toAcc(e);
    return { setup: [], lo: 'acc', hi: 'acc+1' };
  }

  private toAcc(e: IrExpr): void {
    const direct = this.direct(e);
    if (direct) {
      this.emit(...direct.setup, `lda ${direct.lo}`, 'sta acc', `lda ${direct.hi}`, 'sta acc+1');
      return;
    }
    switch (e.kind) {
      case 'to_fixed':
        this.toAcc(e.operand);
        this.emit('lda acc', 'sta acc+1', 'lda #0', 'sta acc');
        break;
      case 'floor': {
        const positive = this.label();
        this.toAcc(e.operand);
        this.emit('ldy #0', 'lda acc+1', 'sta acc', `bpl ${positive}`, 'dey');
        this.lines.push(`${positive}:`);
        this.emit('sty acc+1');
        break;
      }
      case 'binary': {
        const right = this.pair(e.left, e.right);
        if (e.op === '*') {
          this.emit(...right.setup, `lda ${right.lo}`, 'sta tmp', `lda ${right.hi}`, 'sta tmp+1', 'jsr mul16');
        } else {
          const [carry, op] = e.op === '+' ? ['clc', 'adc'] : ['sec', 'sbc'];
          this.emit(...right.setup, carry, 'lda acc', `${op} ${right.lo}`, 'sta acc');
          this.emit('lda acc+1', `${op} ${right.hi}`, 'sta acc+1');
        }
        break;
      }
    }
  }

  /** Leaves `left` in acc and returns an operand for `right`. */
  private pair(left: IrExpr, right: IrExpr): Operand {
    const direct = this.direct(right);
    if (direct) {
      this.toAcc(left);
      return direct;
    }
    this.toAcc(right);
    this.emit('lda acc', 'pha', 'lda acc+1', 'pha');
    this.toAcc(left);
    this.emit('pla', 'sta tmp+1', 'pla', 'sta tmp');
    return { setup: [], lo: 'tmp', hi: 'tmp+1' };
  }

  /** Jumps to `target` when the condition equals `when`; otherwise falls through. */
  private jump(c: IrCondition, target: string, when: boolean): void {
    switch (c.kind) {
      case 'not':
        this.jump(c.operand, target, !when);
        return;
      case 'and':
      case 'or': {
        // Either side alone decides the result when it equals this value.
        const decisive = c.kind === 'or';
        if (when === decisive) {
          this.jump(c.left, target, when);
          this.jump(c.right, target, when);
        } else {
          const skip = this.label();
          this.jump(c.left, skip, decisive);
          this.jump(c.right, target, when);
          this.lines.push(`${skip}:`);
        }
        return;
      }
      case 'button':
        this.emit(`lda ${PAD_REGISTER[c.mode]}`, `and #${PAD_BITS[c.button]}`, `${when ? 'jne' : 'jeq'} ${target}`);
        return;
      case 'ask':
        this.message(c.text, true);
        this.emit(`${when ? 'jcs' : 'jcc'} ${target}`);
        return;
      case 'save_exists':
        this.emit('jsr save_exists', `${when ? 'jcs' : 'jcc'} ${target}`);
        return;
      case 'tile_solid':
        this.position(c.x, c.y);
        this.emit('jsr solid_at', `${when ? 'jcs' : 'jcc'} ${target}`);
        return;
      case 'compare': {
        let op = when ? c.op : NEGATED[c.op];
        let { left, right } = c;
        if (op === '>' || op === '<=') {
          [left, right] = [right, left];
          op = op === '>' ? '<' : '>=';
        }
        const r = this.pair(left, right);
        this.emit(...r.setup, 'lda acc', `cmp ${r.lo}`);
        const skip = this.label();
        if (op === '==') {
          this.emit(`bne ${skip}`, 'lda acc+1', `cmp ${r.hi}`, `jeq ${target}`);
        } else if (op === '!=') {
          this.emit(`jne ${target}`, 'lda acc+1', `cmp ${r.hi}`, `jne ${target}`);
        } else {
          this.emit('lda acc+1', `sbc ${r.hi}`, `bvc ${skip}`, 'eor #$80');
          this.lines.push(`${skip}:`);
          // BVC leaves N from SBC; EOR updates it. Either way N now means left < right.
          this.emit(`${op === '<' ? 'jmi' : 'jpl'} ${target}`);
          return;
        }
        this.lines.push(`${skip}:`);
      }
    }
  }
}

function subPixel(ref: Ref): string | null {
  if (ref.scope === 'global' || ref.scope === 'camera' || !ref.builtin || (ref.name !== 'x' && ref.name !== 'y')) return null;
  return `i_${ref.name}_sub,${ref.scope === 'other' ? 'y' : 'x'}`;
}

/** Puts each room and message in the first bank with space, largest first. */
function packBanks(sizes: number[], roomBanks: number): { banks: number[]; homeless: number | null } {
  const free = new Array<number>(roomBanks).fill(NES.bankBytes);
  free[0]! -= NES.tileGraphicsBytes;
  const banks = sizes.map(() => 0);
  let homeless: number | null = null;
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b]! - sizes[a]!);
  for (const i of order) {
    const bank = free.findIndex((bytes) => bytes >= sizes[i]!);
    if (bank < 0) homeless ??= i;
    else {
      banks[i] = bank;
      free[bank]! -= sizes[i]!;
    }
  }
  return { banks, homeless };
}

export interface GeneratedCode {
  asm: string;
  diagnostics: Diagnostic[];
  globalBytes: number;
  largestObject: number;
  /** Bytes used by tile graphics, rooms and messages. */
  dataBytes: number;
  roomBanks: number;
}

export function generate(project: Project, program: Program, graphics: Graphics, used: Usage): GeneratedCode {
  const diagnostics: Diagnostic[] = [];
  const lines: string[] = ['; Generated by BitMaker. Do not edit.', '.include "bitmaker.inc"', ''];

  const layout: Layout = { fields: {}, globalBytes: layOut(project.globals).size, largestObject: 0 };
  for (const [name, object] of Object.entries(project.objects)) {
    const { offsets, size } = layOut(object.variables);
    layout.fields[name] = offsets;
    layout.largestObject = Math.max(layout.largestObject, size);
    if (size > NES.userBytesPerInstance) {
      const message = `variables use ${size} bytes; each instance has ${NES.userBytesPerInstance}`;
      diagnostics.push({ severity: 'error', code: 'too-many-variables', where: `objects/${name}.json#variables`, message });
    }
  }
  if (layout.globalBytes > NES.globalBytes) {
    const message = `globals use ${layout.globalBytes} bytes; ${NES.globalBytes} are available`;
    diagnostics.push({ severity: 'error', code: 'too-many-variables', where: 'project.json#globals', message });
  }

  // Object numbers start at 1 because type 0 marks a free slot. Sprite 0 means "no sprite".
  const objects = new Map(program.objects.map((o, i) => [o.name, i + 1]));
  const roomNames = Object.keys(project.rooms);
  const rooms = new Map(roomNames.map((name, i) => [name, i]));
  // Songs and sounds also start at 1, because 0 means nothing was asked for.
  const songs = effectNumbers(project.songs);
  const sounds = effectNumbers(project.sounds);
  const spriteNumber = new Map(graphics.sprites.map((s, i) => [s.name, i + 1]));

  const table = (name: string, values: (string | number)[]) => {
    lines.push(`${name}:`);
    for (let i = 0; i < values.length; i += 16) lines.push(`    .byte ${values.slice(i, i + 16).join(', ')}`);
  };
  const pointers = (name: string, labels: string[]) => {
    table(`${name}_lo`, labels.map((l) => `<${l}`));
    table(`${name}_hi`, labels.map((l) => `>${l}`));
  };

  lines.push('.segment "GLOBALS"', 'globals:');
  for (const v of project.globals) lines.push(`g_${v.name}: .res ${sizeOf(v.type)}`, `.export g_${v.name}`);

  lines.push('', '.segment "CODE"');
  const writer = new EventWriter(lines, layout, { objects, rooms, songs, sounds, sprites: spriteNumber }, project);
  writer.routine(
    'game_init',
    project.globals.map((v) => ({
      kind: 'set',
      target: { scope: 'global', name: v.name, type: v.type },
      value: {
        kind: 'literal',
        type: v.type === 'fixed' ? 'fixed' : 'int',
        raw: (v.type === 'fixed' ? Math.round(v.initial * 256) : v.initial) & 0xffff,
      },
    })),
  );
  const event = (label: string, body: IrStmt[]): string => {
    if (body.length === 0) return 'nothing';
    writer.routine(label, body);
    return label;
  };
  const handlers = program.objects.map((o) => ({
    create: event(`${o.name}__create`, o.create),
    step: event(`${o.name}__step`, o.step),
    alarm0: event(`${o.name}__alarm0`, o.alarms[0]),
    alarm1: event(`${o.name}__alarm1`, o.alarms[1]),
    interact: event(`${o.name}__interact`, o.interact),
  }));
  const collisions = program.objects.flatMap((o) =>
    o.collisions
      .filter((c) => c.body.length > 0)
      .map((c) => ({
        a: objects.get(o.name)!,
        b: objects.get(c.with)!,
        label: event(`${o.name}__collision__${c.with}`, c.body),
      })),
  );

  lines.push('', '.segment "RODATA"');
  lines.push(`start_room = ${rooms.get(project.startRoom)}`);
  for (const kind of ['create', 'step', 'alarm0', 'alarm1', 'interact'] as const) {
    pointers(`evt_${kind}`, ['nothing', ...handlers.map((h) => h[kind])]);
  }
  table('col_a', [...collisions.map((c) => c.a), 0]);
  table('col_b', [...collisions.map((c) => c.b), 0]);
  pointers('col', [...collisions.map((c) => c.label), 'nothing']);

  const perObject = program.objects.map((o) => {
    const object = project.objects[o.name]!;
    const sprite = object.sprite === null ? undefined : project.sprites[object.sprite];
    return {
      sprite: object.sprite === null ? 0 : spriteNumber.get(object.sprite)!,
      // Must match the OBJ_ constants in runtime/bitmaker.inc.
      flags: (object.tileCollision ? 1 : 0) | (object.blocksSteps ? 2 : 0) | (o.interact.length > 0 ? 4 : 0),
      w: sprite?.width ?? 0,
      h: sprite?.height ?? 0,
      right: Math.max(0, (sprite?.width ?? 0) - 1),
      bottom: Math.max(0, (sprite?.height ?? 0) - 1),
    };
  });
  for (const key of ['sprite', 'flags', 'w', 'h', 'right', 'bottom'] as const) table(`obj_${key}`, [0, ...perObject.map((o) => o[key])]);

  const perSprite = graphics.sprites.map((s) => ({
    base: s.baseTile,
    frames: s.sprite.frames.length,
    frame_tiles: s.cols * s.rows,
    duration: s.sprite.frameDuration,
    cols: s.cols,
    rows: s.rows,
    palette: s.sprite.palette,
  }));
  for (const key of ['base', 'frames', 'frame_tiles', 'duration', 'cols', 'rows', 'palette'] as const) {
    table(`spr_${key}`, [0, ...perSprite.map((s) => s[key])]);
  }

  (['tl', 'tr', 'bl', 'br'] as const).forEach((corner, i) => {
    table(`block_${corner}`, graphics.blocks.map((b) => b.tiles[i]!));
  });
  table('block_solid', graphics.blocks.map((b) => (b.solid ? 1 : 0)));
  table('block_palette', graphics.blocks.map((b) => b.palette));
  if (used.features.has('MESSAGES')) {
    lines.push(`box_block = ${graphics.boxStart}`, `glyph_more = ${GLYPHS.indexOf(MORE)}`, `glyph_chosen = ${GLYPHS.indexOf(CHOSEN)}`);
    lines.push('.export box_block, glyph_more, glyph_chosen, message_glyphs');
    table('message_glyphs', graphics.messageGlyphs);
  }
  if (used.features.has('STATUS')) {
    lines.push(`status_palette = ${project.text.spritePalette}`, '.export status_palette, status_glyphs');
    table('status_glyphs', graphics.statusGlyphs);
  }
  if (used.features.has('SAVES')) {
    lines.push(`global_bytes = ${layout.globalBytes}`, '.export global_bytes, globals, save_signature');
    table('save_signature', saveSignature(project));
  }
  [...writer.drawn.values()].forEach((bytes, i) => table(`drawn__${i}`, bytes));
  table('palette_data', encodePalettes(project.palettes));

  const encodedRooms = roomNames.map((name) => {
    const room = project.rooms[name]!;
    const start = graphics.tilesetStart[room.tileset]!;
    // The runtime finds the followed instance at the front of the list.
    const first = room.instances.findIndex((i) => i.object === room.follow);
    const placed = first > 0 ? [room.instances[first]!, ...room.instances.toSpliced(first, 1)] : room.instances;
    return [
      ...[room.width - 1, room.height - 1, CAMERA_KINDS[room.camera]],
      ...[room.follow === null ? 0 : objects.get(room.follow)!, placed.length],
      ...room.tiles.flat().map((t) => t + start),
      ...placed.map((i) => objects.get(i.object)!),
      ...placed.map((i) => i.x & 255),
      ...placed.map((i) => i.x >> 8),
      ...placed.map((i) => i.y & 255),
      ...placed.map((i) => i.y >> 8),
    ];
  });
  const roomBanks = hasSound(project) ? NES.soundBank : NES.roomBanks;
  const messages = [...writer.messages.values()];
  const banked = [...encodedRooms, ...messages];
  const { banks, homeless } = packBanks(banked.map((r) => r.length), roomBanks);
  if (homeless !== null) {
    const message = 'the rooms and messages do not fit in the cartridge; make some smaller or remove some';
    const where = homeless < roomNames.length ? `rooms/${roomNames[homeless]}.json` : 'project.json';
    diagnostics.push({ severity: 'error', code: 'too-much-data', where, message });
  }
  // Two underscores keep a room named 'lo' apart from the table of low bytes.
  pointers('room', roomNames.map((name) => `room__${name}`));
  table('room_bank', banks.slice(0, roomNames.length));
  roomNames.forEach((name, i) => {
    lines.push('', `.segment "ROOMS${banks[i]}"`);
    table(`room__${name}`, encodedRooms[i]!);
  });

  messages.forEach((bytes, i) => {
    const bank = banks[roomNames.length + i]!;
    lines.push('', `.segment "ROOMS${bank}"`, `text__${i}_bank = ${bank}`);
    table(`text__${i}`, bytes);
  });

  if (hasSound(project)) lines.push('', '.segment "SOUND"', ...encodeSounds(project));

  lines.push('', '.segment "TILES"');
  table('chr_data', [...graphics.chr]);
  lines.push('');
  return {
    asm: lines.join('\n'),
    diagnostics,
    globalBytes: layout.globalBytes,
    largestObject: layout.largestObject,
    roomBanks,
    dataBytes: NES.tileGraphicsBytes + banked.reduce((sum, r) => sum + r.length, 0),
  };
}
