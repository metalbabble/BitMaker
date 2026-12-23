import type { Project } from '@bitmaker/format';

/** Identifies what a save holds, so that one from another game or an older version is not loaded. */
export function saveSignature(p: Project): number[] {
  const text = JSON.stringify([p.name, p.globals.map((v) => [v.name, v.type]), Object.keys(p.rooms)]);
  let hash = 0x811c9dc5; // FNV-1a
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return [hash & 255, (hash >> 8) & 255, (hash >> 16) & 255, hash >>> 24];
}
