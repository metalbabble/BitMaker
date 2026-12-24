import type { Camera } from '@bitmaker/format';

/** NES hardware and runtime limits. The one place these numbers live in TypeScript. */
export const NES = {
  screen: { width: 256, height: 240 },
  tileSize: 8,
  blockSize: 16,
  screenBlocks: { width: 16, height: 15 },
  tilesPerTable: 256,
  /** Image numbers are one byte. */
  framesPerSprite: 255,
  spritesPerScreen: 64,
  spritesPerScanline: 8,
  /** Must match runtime/bitmaker.inc. */
  maxInstances: 24,
  userBytesPerInstance: 16,
  /** Instances placed in one scrolling room. Must match MAX_PLACED in runtime/bitmaker.inc. */
  maxPlacedInstances: 200,
  /** 16 KB banks, less the 16-byte stub at the end of each. */
  bankBytes: 0x4000 - 16,
  bankCount: 8,
  /** Banks 0-6 hold tile graphics and rooms; a room must fit in one bank. */
  roomBanks: 7,
  /** Holds the sound engine, songs and effects, and no rooms, in games with sound. Must match runtime/bitmaker.inc. */
  soundBank: 6,
  /** Room kept for the sound engine with every feature on; tests/sound.test.ts checks it. */
  soundEngineBytes: 3200,
  tileGraphicsBytes: 0x2000,
  /** Global variable space reserved in CPU RAM; see docs/specs/nes-runtime.md. */
  globalBytes: 256,
  maxTileCollisionSize: 16,
  /** Battery-backed memory kept for saves, at the end of PRG RAM. Must match runtime/save.s. */
  saveAddress: 0x7c00,
} as const;

/** Allowed room sizes in blocks. A 128x120 map with 200 instances exactly fits a bank. */
export const ROOM_SIZES: Record<Camera, { width: [min: number, max: number]; height: [min: number, max: number] }> = {
  fixed: { width: [16, 16], height: [15, 15] },
  horizontal: { width: [16, 256], height: [15, 15] },
  vertical: { width: [16, 16], height: [15, 240] },
  grid: { width: [16, 128], height: [15, 120] },
};

export interface Budget {
  id: string;
  label: string;
  used: number;
  limit: number;
  unit: 'tiles' | 'bytes' | 'blocks';
}
