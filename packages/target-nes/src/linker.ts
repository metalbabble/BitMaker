import { NES } from './limits.ts';

/**
 * ld65 configuration for a 128 KB MMC1 cartridge. Memory map: docs/specs/nes-runtime.md. Each code segment
 * goes in the bank given, or, when that is null, in a place of its own so that it can be measured.
 */
export function linkerConfig(code: Map<string, number | null>): string {
  const banks = Array.from({ length: NES.bankCount }, (_, i) => i);
  const last = NES.bankCount - 1;
  const size = (n: number) => `$${n.toString(16)}`;
  return `MEMORY {
  ZP:  start = $0000, size = $0100, type = rw;
  HDR: start = $0000, size = $0010, file = %O, fill = yes;
${banks
  .map((i) => {
    const start = i === last ? '$c000' : '$8000';
    return `  PRG${i}: start = ${start}, size = ${size(NES.bankBytes)}, file = %O, fill = yes, fillval = $ff, bank = ${i};
  VEC${i}: start = $fff0, size = $0010, file = %O, fill = yes;`;
  })
  .join('\n')}
${[...code].flatMap(([name, bank]) => (bank === null ? [`  M${name}: start = $8000, size = $8000, file = "", bank = 0;\n`] : [])).join('')}  OAMRAM: start = $0200, size = $0100, type = rw;
  RAM: start = $0300, size = $0500, type = rw;
  WRAM: start = $6000, size = ${size(NES.saveAddress - 0x6000)}, type = rw;
}
SEGMENTS {
  ZEROPAGE: load = ZP, type = zp;
  HEADER: load = HDR, type = ro;
  TILES: load = PRG0, type = ro;
${banks
  .slice(0, NES.roomBanks)
  .map((i) => `  ROOMS${i}: load = PRG${i}, type = ro, optional = yes;`)
  .join('\n')}
  SOUND: load = PRG${NES.soundBank}, type = ro, optional = yes;
  CODE: load = PRG${last}, type = ro;
  RODATA: load = PRG${last}, type = ro;
${[...code].map(([name, bank]) => `  ${name}: load = ${bank === null ? `M${name}` : `PRG${bank}`}, type = ro;`).join('\n')}
${banks.map((i) => `  STUB${i}: load = VEC${i}, type = ro;`).join('\n')}
  OAM: load = OAMRAM, type = bss;
  BSS: load = RAM, type = bss;
  WRAM: load = WRAM, type = bss;
  GLOBALS: load = RAM, type = bss, optional = yes;
}
`;
}
