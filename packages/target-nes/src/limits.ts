/** NES hardware and runtime limits. The one place these numbers live in TypeScript. */
export const NES = {
  screen: { width: 256, height: 240 },
  tileSize: 8,
  blockSize: 16,
  screenBlocks: { width: 16, height: 15 },
  tilesPerTable: 256,
  spritesPerScreen: 64,
  spritesPerScanline: 8,
  /** Must match runtime/bitmaker.inc. */
  maxInstances: 24,
  userBytesPerInstance: 16,
  /** 16 KB banks, less the 16-byte stub at the end of each. */
  bankBytes: 0x4000 - 16,
  bankCount: 8,
  /** Global variable space reserved in CPU RAM; see docs/specs/nes-runtime.md. */
  globalBytes: 256,
  maxTileCollisionSize: 16,
} as const;

export interface Budget {
  id: string;
  label: string;
  used: number;
  limit: number;
  unit: 'tiles' | 'bytes' | 'blocks';
}
