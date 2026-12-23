/** The folders in samples/, in the order to try them. */
export const SAMPLES = [
  { folder: 'coin-quest', title: 'Coin Quest', about: 'Collect the coins on one screen' },
  { folder: 'sky-hop', title: 'Sky Hop', about: 'A scrolling platform game' },
  { folder: 'lantern-isle', title: 'Lantern Isle', about: 'A small role-playing game' },
] as const;
export type SampleFolder = (typeof SAMPLES)[number]['folder'];
