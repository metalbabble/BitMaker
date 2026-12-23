import { Controller, NES } from 'jsnes';

const BUTTONS = {
  a: Controller.BUTTON_A,
  b: Controller.BUTTON_B,
  select: Controller.BUTTON_SELECT,
  start: Controller.BUTTON_START,
  up: Controller.BUTTON_UP,
  down: Controller.BUTTON_DOWN,
  left: Controller.BUTTON_LEFT,
  right: Controller.BUTTON_RIGHT,
} as const;

export type PadButton = keyof typeof BUTTONS;

export const SCREEN = { width: 256, height: 240 } as const;

/** Where BitMaker games keep saves; see docs/specs/text-and-saves.md. */
const SAVE_START = 0x7c00;
const SAVE_END = 0x8000;

export interface NesOptions {
  /** Blanks the outer 8 pixels, as most TVs do. */
  hideEdges?: boolean;
  /** What `readSave` returned earlier, as if the cartridge were put back in. */
  save?: Uint8Array | undefined;
  /** Fills all memory with junk made from this number first, as a real console does when switched on. */
  junk?: number | undefined;
  /** Receives every sound sample, from -1 to 1. Without it no sound is made, which is faster. */
  sound?: { rate: number; onSample: (sample: number) => void };
}

/** Runs a ROM without drawing it anywhere, for tests, screenshots and the editor's Play window. */
export class HeadlessNes {
  /** 256x240 pixels, 0xRRGGBB. */
  readonly frame = new Uint32Array(SCREEN.width * SCREEN.height);
  private readonly nes: NES;
  private readonly battery: boolean;
  private readonly symbols: Record<string, number>;

  constructor(rom: Uint8Array, symbols: Record<string, number> = {}, { hideEdges = false, save, junk, sound }: NesOptions = {}) {
    this.symbols = symbols;
    this.nes = new NES({
      emulateSound: sound !== undefined,
      ...(sound && { sampleRate: sound.rate, onAudioSample: (left, right) => sound.onSample((left + right) / 2) }),
      onFrame: (buffer) => {
        // jsnes delivers 0xBBGGRR.
        for (let i = 0; i < buffer.length; i++) {
          const p = buffer[i]!;
          this.frame[i] = ((p & 0xff) << 16) | (p & 0xff00) | ((p >> 16) & 0xff);
        }
      },
    });
    this.nes.loadROM(rom);
    this.battery = (rom[6]! & 2) !== 0;
    if (junk !== undefined) this.fillWithJunk(junk);
    if (this.battery) save?.forEach((byte, i) => (this.memory[SAVE_START + i] = byte));
    (this.nes as unknown as { ppu: { clipToTvSize: boolean } }).ppu.clipToTvSize = hideEdges;
  }

  private fillWithJunk(seed: number): void {
    let state = seed;
    const next = () => ((state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff) >> 16) & 0xff;
    for (let i = 0; i < 0x800; i++) this.memory[i] = next();
    for (let i = 0x6000; i < 0x8000; i++) this.memory[i] = next();
    const { ppu } = this.nes as unknown as { ppu: { spriteMem: Uint8Array; writeMem(address: number, value: number): void } };
    for (let i = 0; i < 0x3000; i++) ppu.writeMem(i, next());
    for (let i = 0x3f00; i < 0x3f20; i++) ppu.writeMem(i, next() & 0x3f);
    for (let i = 0; i < 0x100; i++) ppu.spriteMem[i] = next();
  }

  /** Runs whole video frames with these buttons held, then releases them. */
  run(frames: number, ...held: PadButton[]): void {
    for (const b of held) this.press(b);
    for (let i = 0; i < frames; i++) this.nes.frame();
    for (const b of held) this.release(b);
  }

  press(button: PadButton): void {
    this.nes.buttonDown(1, BUTTONS[button]);
  }

  release(button: PadButton): void {
    this.nes.buttonUp(1, BUTTONS[button]);
  }

  /** Whether the game keeps saves when the power is off. */
  get hasSaves(): boolean {
    return this.battery;
  }

  /** A copy of the memory that a cartridge battery keeps. */
  readSave(): Uint8Array {
    return Uint8Array.from(Array.prototype.slice.call(this.memory, SAVE_START, SAVE_END));
  }

  private get memory(): number[] | Uint8Array {
    return (this.nes as unknown as { cpu: { mem: number[] | Uint8Array } }).cpu.mem;
  }

  /** Reads CPU RAM by address or assembler label. */
  peek(at: number | string, offset = 0): number {
    const base = typeof at === 'number' ? at : this.symbols[at];
    if (base === undefined) throw new Error(`no symbol named '${at}'`);
    const address = base + offset;
    if (address >= 0x800) throw new Error(`$${address.toString(16)} is not in CPU RAM`);
    return this.memory[address]!;
  }

  peek16(lo: number | string, hi: number | string, offset = 0): number {
    return this.peek(lo, offset) | (this.peek(hi, offset) << 8);
  }

  pixel(x: number, y: number): number {
    return this.frame[y * SCREEN.width + x]!;
  }
}
