import { expect, test } from 'vitest';
import { parseExpression, parseScript } from '@bitmaker/compiler';
import type { Project } from '@bitmaker/format';
import { checkForNes } from '@bitmaker/target-nes';
import { object, project, room, script } from './helpers.ts';

const codes = (p: Project) => checkForNes(p).diagnostics.map((d) => d.code);
const withStep = (code: string) =>
  project({
    globals: [{ name: 'score', type: 'byte', initial: 0 }],
    objects: { obj_a: object({ sprite: 'spr_big', events: [{ on: 'step', actions: script(code) }] }) },
  });

test('the test project itself is clean', () => {
  expect(checkForNes(project()).diagnostics).toEqual([]);
});

test('operator precedence', () => {
  expect(parseExpression('1 + 2 * 3 < 4 && a')).toMatchObject({
    op: '&&',
    left: { op: '<', left: { op: '+', right: { op: '*' } } },
    right: { name: 'a' },
  });
});

test('syntax errors carry a position', () => {
  expect(() => parseScript('x = 1;\n  y = ;')).toThrowError(expect.objectContaining({ pos: { line: 2, column: 7 } }));
});

test.each([
  ['x = 1', 'script-syntax'],
  ['speed = 1;', 'unknown-variable'],
  ['global.lives = 1;', 'unknown-variable'],
  ['other.x = 1;', 'no-other'],
  ['instance_destroy(other);', 'no-other'],
  ['explode();', 'unknown-function'],
  ['room_goto(room_z);', 'unknown-room'],
  ['instance_create(0, 0, obj_z);', 'unknown-object'],
  ['x = instance_count(obj_z);', 'unknown-object'],
  ['instance_count(obj_a);', 'script-argument'],
  ['alarm_set(2, 10);', 'script-argument'],
  ['alarm_set(0, 300);', 'number-range'],
  ['global.score = -1;', 'number-range'],
  ['hspeed = 200;', 'number-range'],
  ['x = hspeed;', 'type-mismatch'],
  ['x = x < 3;', 'type-mismatch'],
])('%s reports %s once', (code, expected) => {
  expect(codes(withStep(code))).toEqual([expected]);
});

test('errors inside nested actions point at the action', () => {
  const p = project({
    objects: {
      obj_a: object({
        events: [
          {
            on: 'step',
            actions: [{ do: 'if', condition: 'x > 0', then: [{ do: 'goto_room', room: 'nowhere' }] }],
          },
        ],
      }),
    },
  });
  expect(checkForNes(p).diagnostics).toMatchObject([
    { code: 'unknown-room', where: 'objects/obj_a.json#events[0].actions[0].then[0]' },
  ]);
});

test('hardware rules', () => {
  const p = project({ objects: { obj_a: object({ sprite: 'spr_big' }) } });
  p.rooms['room_a'] = room(Array.from({ length: 5 }, (_, i) => ({ object: 'obj_a', x: 20 + i * 20, y: 50 })));
  expect(codes(p)).toEqual(['scanline-limit']);
  p.rooms['room_a'].camera = 'grid';
  expect(codes(p)).toEqual(['no-follow', 'scanline-limit']);
  p.rooms['room_a'].width = 200;
  expect(codes(p)).toEqual(['room-size', 'room-size']);

  // Blank pieces are not drawn, so five sprites with an empty half are not too many for a line.
  const half = project({ objects: { obj_a: object({ sprite: 'spr_big' }) } });
  half.sprites['spr_big']!.frames = [Array.from({ length: 16 }, () => '0'.repeat(8) + '1'.repeat(8))];
  half.rooms['room_a'] = room(Array.from({ length: 5 }, (_, i) => ({ object: 'obj_a', x: 20 + i * 20, y: 50 })));
  expect(codes(half)).toEqual([]);

  const long = project();
  long.sprites['spr_small']!.frames = Array.from({ length: 256 }, () => long.sprites['spr_small']!.frames[0]!);
  expect(codes(long)).toEqual(['too-many-frames']);

  const big = project();
  big.sprites['spr_big']!.width = 12;
  expect(codes(big)).toContain('sprite-size');

  const vars = Array.from({ length: 9 }, (_, i) => ({ name: `v${i}`, type: 'int' as const, initial: 0 }));
  expect(codes(project({ objects: { obj_a: object({ variables: vars }) } }))).toEqual(['too-many-variables']);
});
