/** The game people run on a real console; see docs/hardware-test.md. Here only: does it get to every test, and keep its save? */
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import type { HeadlessNes } from '@bitmaker/emulator';
import { loadProject } from '@bitmaker/format/node';
import { boot } from './helpers.ts';

test('the hardware test visits every room and remembers its save', async () => {
  const project = (await loadProject(fileURLToPath(new URL('./hardware-test', import.meta.url)))).project!;
  const rooms = Object.keys(project.rooms);
  const room = (nes: HeadlessNes) => rooms[nes.peek('room_now')];
  const close = (nes: HeadlessNes) => {
    for (let i = 0; i < 12 && nes.peek('box_open'); i++) {
      nes.run(200);
      nes.run(2, 'a');
      nes.run(14);
    }
  };
  const nes = await boot(project, 80, { junk: 3 });
  const seen = [];
  for (let i = 0; i < 6; i++) {
    expect(nes.peek('box_open'), `message ${i + 1}`).toBe(1);
    close(nes);
    seen.push(room(nes));
    if (i < 5) nes.run(2, 'start');
    nes.run(60);
  }
  expect(seen).toEqual(['room_picture', 'room_across', 'room_down', 'room_map', 'room_busy', 'room_save']);
  expect(nes.peek('g_saves')).toBe(1);

  const again = await boot(project, 100, { junk: 4, save: nes.readSave() });
  expect(room(again)).toBe('room_save');
  expect(again.peek('g_saves')).toBe(1);
});
