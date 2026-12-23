import { NES } from './limits.ts';

/** ld65 configuration for a 128 KB MMC1 cartridge. Memory map: docs/specs/nes-runtime.md. */
export function linkerConfig(): string {
  const banks = Array.from({ length: NES.bankCount }, (_, i) => i);
  const last = NES.bankCount - 1;
  const size = (n: number) => `$${n.toString(16)}`;
  return `MEMORY {
  ZP:  start = $0000, size = $0100, type = rw;
  HDR: start = $0000, size = $0010, file = %O, fill = yes;
${banks
  .map((i) => {
    const start = i === last ? '$c000' : '$8000';
    return `  PRG${i}: start = ${start}, size = ${size(NES.bankBytes)}, file = %O, fill = yes, fillval = $ff;
  VEC${i}: start = $fff0, size = $0010, file = %O, fill = yes;`;
  })
  .join('\n')}
  OAMRAM: start = $0200, size = $0100, type = rw;
  RAM: start = $0300, size = $0500, type = rw;
}
SEGMENTS {
  ZEROPAGE: load = ZP, type = zp;
  HEADER: load = HDR, type = ro;
  TILES: load = PRG0, type = ro;
  ROOMS: load = PRG0, type = ro;
  CODE: load = PRG${last}, type = ro;
  RODATA: load = PRG${last}, type = ro;
${banks.map((i) => `  STUB${i}: load = VEC${i}, type = ro;`).join('\n')}
  OAM: load = OAMRAM, type = bss;
  BSS: load = RAM, type = bss;
  GLOBALS: load = RAM, type = bss, optional = yes;
}
`;
}
