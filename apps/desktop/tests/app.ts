/**
 * Drives the real Electron app: makes a game from nothing, plays, saves and reopens it.
 * Run with `pnpm test:app`. Set BITMAKER_SHOTS to a folder to keep screenshots.
 */
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compose } from '../../../tests/compose.ts';
import { HeadlessNes } from '@bitmaker/emulator';
import { loadProject } from '@bitmaker/format/node';
import { buildNesRom } from '@bitmaker/target-nes/node';
import electronPath from 'electron';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';

const appDir = fileURLToPath(new URL('..', import.meta.url));
const work = await mkdtemp(join(tmpdir(), 'bitmaker-app-'));
const shots = process.env['BITMAKER_SHOTS'];
/** Run against a packaged app instead of the development build. */
const packaged = process.env['BITMAKER_APP'];

async function launch(userData: string): Promise<{ app: ElectronApplication; page: Page; problems: string[] }> {
  const app = await _electron.launch({
    executablePath: packaged ?? (electronPath as unknown as string),
    args: [...(packaged ? [] : [appDir]), `--user-data-dir=${join(work, userData)}`],
    // A packaged app must not need tools from PATH.
    env: { ...process.env, BITMAKER_HIDDEN: '1', ...(packaged && { PATH: '/usr/bin:/bin' }) } as Record<string, string>,
    timeout: 8_000,
  });
  // Closing with unsaved edits asks a question nobody can see: answer "Don't Save".
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 2;
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(5_000);
  const problems: string[] = [];
  page.on('console', (m) => {
    // This test reads the Play canvas back, which Chromium comments on.
    if (m.text().includes('willReadFrequently')) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  return { app, page, problems };
}

const answerDialog = (app: ElectronApplication, method: 'showSaveDialog' | 'showOpenDialog', path: string) =>
  app.evaluate(
    ({ dialog }, [name, p]) => {
      (dialog as unknown as Record<string, unknown>)[name!] = async () => ({ canceled: false, filePath: p, filePaths: [p] });
    },
    [method, path] as const,
  );
const command = (app: ElectronApplication, name: string) =>
  app.evaluate(({ BrowserWindow }, n) => BrowserWindow.getAllWindows()[0]!.webContents.send('command', n), name);

const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: join(shots, `${name}.png`) });
};
const button = (page: Page, name: string, exact = true) => page.getByRole('button', { name, exact });

async function drag(page: Page, testId: string, from: [number, number], to: [number, number]) {
  const box = (await page.getByTestId(testId).boundingBox())!;
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 4 });
  await page.mouse.up();
}

async function rename(page: Page, kind: string, name: string) {
  const input = page.getByLabel(`Name of this ${kind}`);
  await input.fill(name);
  await input.press('Enter');
  await page.locator('.tree-item[aria-current=true]', { hasText: name }).waitFor();
}

/** A hash of the Play window's picture, or of its first `height` lines. */
const picture = (page: Page, height = 240) =>
  page.getByTestId('play-screen').evaluate((c, height) => {
    const { data } = (c as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 256, height);
    let hash = 0;
    const colors = new Set<number>();
    for (let i = 0; i < data.length; i += 4) {
      const p = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
      colors.add(p);
      hash = (hash * 31 + p) | 0;
    }
    return { hash, colors: colors.size };
  }, height);

/** Waits until a message has been typed out. Leaves out the lines with the blinking arrow. */
async function settled(page: Page) {
  let last = await picture(page, 205);
  for (let same = 0, tries = 0; same < 4 && tries < 60; tries++) {
    await page.waitForTimeout(100);
    const now = await picture(page, 205);
    same = now.colors > 3 && now.hash === last.hash ? same + 1 : 0;
    last = now;
  }
  return last;
}

const tune = compose({ title: 'Level One', instruments: [{ volume: [12, 8, 4] }], parts: [['C4:20 E4:20 G4:20', 0]] });

async function makeGameFromNothing() {
  const dir = join(work, 'My Game');
  const { app, page, problems } = await launch('user-1');
  try {
    await answerDialog(app, 'showSaveDialog', dir);
    await button(page, 'New project').click();
    await page.getByText('None. Your game is ready to play.').waitFor();

    // Sprites
    await button(page, 'Add sprite').click();
    await rename(page, 'sprite', 'spr_hero');
    await button(page, 'Colour 2').click();
    await button(page, 'Fill').click();
    await page.getByTestId('pixel-surface').click();
    await button(page, 'Pencil').click();
    await button(page, 'Colour 3').click();
    await drag(page, 'pixel-surface', [100, 100], [240, 100]);
    await button(page, 'Add frame').click();
    await button(page, 'Frame 2').waitFor();
    await button(page, 'Add sprite').click();
    await rename(page, 'sprite', 'spr_gem');
    await page.getByLabel('Width').selectOption('8');
    await page.getByLabel('Height').selectOption('8');
    await button(page, 'Fill').click();
    await page.getByTestId('pixel-surface').click();
    await button(page, 'Palette 1').click();

    // Undo reaches the picture, and redo brings it back
    const undoable = page.locator('.toolbar').getByRole('button', { name: 'Undo' });
    assert.equal(await undoable.getAttribute('title'), 'Undo: Change palette');
    await command(app, 'undo');
    await page.waitForFunction(() => document.querySelector('.toolbar button[title="Undo: Fill"]'));
    await command(app, 'redo');
    await page.waitForFunction(() => document.querySelector('.toolbar button[title="Undo: Change palette"]'));

    // A global variable
    await button(page, 'Settings').click();
    await button(page, 'Add variable').click();
    await page.getByLabel('Variable name').fill('score');
    await page.getByLabel('Variable name').press('Enter');

    // A sound: start from a preset, then draw a rising pitch, which is one undo step
    await button(page, 'Add sound').click();
    await rename(page, 'sound', 'snd_gem');
    await button(page, 'Coin').click();
    await button(page, 'Stop').waitFor();
    await button(page, 'Listen').waitFor();
    const lane = page.getByTestId('lane-pitch');
    const drawnBefore = await lane.getAttribute('aria-label');
    const laneBox = (await lane.boundingBox())!;
    await drag(page, 'lane-pitch', [4, laneBox.height - 6], [laneBox.width - 4, 10]);
    const drawn = await lane.getAttribute('aria-label');
    assert.match(drawn!, /^Pitch for each frame: [AB]#?1, .*, [FG]#?7$/);
    await command(app, 'undo');
    await page.waitForFunction((t) => document.querySelector('[data-testid=lane-pitch]')!.getAttribute('aria-label') === t, drawnBefore);
    await command(app, 'redo');
    await page.waitForFunction((t) => document.querySelector('[data-testid=lane-pitch]')!.getAttribute('aria-label') === t, drawn);
    await shot(page, 'sound');

    // A song: other files are refused with a reason, and a real export plays
    const songFile = join(work, 'Level 1.s');
    await writeFile(songFile, 'not a song');
    await answerDialog(app, 'showOpenDialog', songFile);
    await button(page, 'Import song').click();
    await page.getByRole('alert').filter({ hasText: 'line 1 is not something FamiStudio exports' }).waitFor();
    await button(page, 'Dismiss').click();
    await writeFile(songFile, tune.source.join('\r\n'));
    await button(page, 'Import song').click();
    await page.getByRole('heading', { name: 'Level One' }).waitFor();
    await button(page, 'Listen').click();
    await page.waitForTimeout(300);
    await shot(page, 'song');
    await button(page, 'Stop').click();

    // Objects
    await button(page, 'Add object').click();
    await rename(page, 'object', 'obj_gem');
    await page.getByLabel('Sprite', { exact: true }).selectOption('spr_gem');
    await button(page, 'Add object').click();
    await rename(page, 'object', 'obj_hero');
    await page.getByLabel('Sprite', { exact: true }).selectOption('spr_hero');
    await page.getByLabel('Stop at solid blocks').check();
    await page.getByLabel('New event').selectOption('step');
    await button(page, 'Add event').click();
    await button(page, 'Run script').click();
    const code = page.getByLabel('Script', { exact: true });

    // A mistake shows up beside the action and in the problem list
    await code.fill('hspeed = 0;\nif (button_held(btn_right)) { hspeeed = 1.5; }');
    await page.locator('.action .problem-text', { hasText: "Line 2: obj_hero has no variable 'hspeeed'" }).waitFor();
    await page.locator('.problem', { hasText: 'obj_hero' }).waitFor();
    await shot(page, 'object-error');
    await code.fill('hspeed = 0;\nif (button_held(btn_right)) { hspeed = 1.5; }');
    await page.getByText('None. Your game is ready to play.').waitFor();

    // Collision, with actions placed by drag and drop, one inside another
    await page.getByLabel('New event').selectOption('collision');
    await page.getByLabel('Other object').selectOption('obj_gem');
    await button(page, 'Add event').click();
    await button(page, 'If').dragTo(page.getByTestId('drop-actions[0]'));
    await page.getByLabel('Condition').fill('global.score < 9');
    await button(page, 'Set variable').dragTo(page.getByTestId('drop-actions[0].then[0]'));
    await page.getByTestId('action-actions[0].then[0]').getByLabel('Value').fill('1');
    await page.getByTestId('action-actions[0].then[0]').getByLabel('Add').check();
    await button(page, 'Destroy instance').dragTo(page.getByTestId('drop-actions[0]'));
    await page.getByLabel('Which').selectOption('other');
    await button(page, 'Play sound').dragTo(page.getByTestId('drop-actions[0]'));
    await page.getByLabel('Sound', { exact: true }).selectOption('snd_gem');
    // Move it after the If with the keyboard-friendly button
    await page.getByTestId('action-actions[1]').getByRole('button', { name: 'Move down' }).click();
    await page.getByTestId('action-actions[2]').getByText('Destroy instance').waitFor();
    await shot(page, 'object');

    // The room: a wall to stop at, a hero and two gems
    await page.locator('.tree-item', { hasText: 'room_start' }).click();
    await button(page, 'Box').click();
    await button(page, 'wall').click();
    // Aim for the middle of cells: the size on screen depends on the window.
    const roomScale = (await page.getByTestId('room-surface').boundingBox())!.width / 256;
    await drag(page, 'room-surface', [168 * roomScale, 8 * roomScale], [168 * roomScale, 232 * roomScale]); // column 10
    await page.getByRole('group', { name: 'Layer' }).getByRole('button', { name: 'Objects' }).click();
    await button(page, 'obj_hero').last().click();
    const room = page.getByTestId('room-surface');
    await room.click({ position: { x: 34 * roomScale, y: 98 * roomScale } });
    await button(page, 'obj_gem').last().click();
    await room.click({ position: { x: 82 * roomScale, y: 98 * roomScale } });
    await room.click({ position: { x: 122 * roomScale, y: 106 * roomScale } });
    await page.getByText('3 of 24 instances placed').waitFor();
    await shot(page, 'room');

    // Renaming an object updates the events that mention it
    await page.locator('.tree-item', { hasText: 'obj_gem' }).click();
    await rename(page, 'object', 'obj_jewel');
    await page.getByText('None. Your game is ready to play.').waitFor();

    // Play it
    await button(page, 'Play').click();
    await page.getByTestId('play-screen').waitFor();
    await page.waitForTimeout(400);
    const before = await picture(page);
    assert.ok(before.colors >= 4, `expected a picture, got ${before.colors} colours`);
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(400);
    await shot(page, 'play');
    await page.keyboard.up('ArrowRight');
    assert.notEqual((await picture(page)).hash, before.hash, 'the picture should change while moving');
    await page.keyboard.press('Escape');
    await page.getByTestId('play-screen').waitFor({ state: 'detached' });

    await command(app, 'save');
    await page.waitForFunction(() => !document.title.includes('edited'));
    assert.deepEqual(problems, [], 'the app logged problems');
  } catch (e) {
    await shot(page, 'failure');
    throw e;
  } finally {
    await app.close();
  }

  // What was saved is a real game: the hero collects both gems and stops at the wall.
  const { project, diagnostics } = await loadProject(dir);
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(Object.keys(project!.objects), ['obj_hero', 'obj_jewel']);
  assert.deepEqual(Object.keys(project!.sounds), ['snd_gem']);
  assert.deepEqual(project!.songs, { song_level_1: tune });
  const { output } = await buildNesRom(project!, join(work, 'check'));
  const nes = new HeadlessNes(output!.rom, output!.symbols);
  nes.run(10);
  nes.run(150, 'right');
  assert.equal(nes.peek('g_score'), 2);
  const hero = Array.from({ length: 24 }, (_, i) => i).find((i) => nes.peek('i_type', i) === 1)!;
  const x = nes.peek('i_x_lo', hero);
  assert.ok(x > 142 && x <= 144, `the hero should stop at the wall, not at ${x}`);
}

/** Lantern Isle: messages in the editor, a question answered while playing, and a save that is kept until erased. */
async function talkAndSave() {
  const dir = join(work, 'lantern-isle');
  await cp(join(appDir, '../../samples/lantern-isle'), dir, { recursive: true, filter: (f) => !f.endsWith('/build') });
  const { app, page, problems } = await launch('user-3');
  try {
    await answerDialog(app, 'showOpenDialog', dir);
    await button(page, 'Open project').click();
    await page.locator('.tree-item', { hasText: 'Settings' }).click();
    await shot(page, 'settings');
    await page.locator('.tree-item', { hasText: 'obj_keeper' }).click();
    assert.ok(await page.getByLabel('Block grid steps').isChecked());
    await shot(page, 'dialogue');

    // A new conversation
    await page.locator('.tree-item', { hasText: 'obj_cave' }).click();
    await page.getByLabel('New event').selectOption('interact');
    await button(page, 'Add event').click();
    await button(page, 'Ask yes or no').click();
    await page.getByLabel('Question').fill('{global.nothing}?');
    await page.locator('.action .problem-text', { hasText: 'nothing' }).waitFor();
    await page.getByLabel('Question').fill('Go in?\nIt is dark.\nReally?');
    await page.getByText('Takes 2 boxes.').waitFor();
    await button(page, 'Show message').dragTo(page.getByTestId('drop-actions[0].then[0]'));
    await page.getByTestId('action-actions[0].then[0]').getByLabel('Message').fill('Brave!');
    await page.getByText('None. Your game is ready to play.').waitFor();
    await shot(page, 'question');

    // A script of our own, called from an action
    await button(page, 'Add script').click();
    await rename(page, 'script', 'scr_twice');
    await button(page, 'Add parameter').click();
    await page.getByLabel('Parameter name').fill('amount');
    await page.getByLabel('Parameter name').press('Enter');
    await page.getByLabel('Code', { exact: true }).fill('return amount * 2;');
    await page.locator('.script-editor .problem-text', { hasText: 'set to give no result' }).waitFor();
    await page.getByLabel('Result').selectOption('int');
    await page.getByText('None. Your game is ready to play.').waitFor();
    await shot(page, 'script');
    await page.locator('.tree-item', { hasText: 'obj_cave' }).click();
    await button(page, 'Repeat').click();
    await button(page, 'Call script').dragTo(page.getByTestId('drop-actions[1].then[0]'));
    const called = page.getByTestId('action-actions[1].then[0]');
    await called.getByLabel('Script', { exact: true }).selectOption('scr_twice');
    await called.getByLabel('amount').fill('scr_twice(random(6) + 1)');
    await page.getByText('None. Your game is ready to play.').waitFor();
    await shot(page, 'call-script');

    // Save at the stone, and find the save again after closing the window
    const press = async (key: string, wait: number) => {
      await page.keyboard.down(key);
      await page.waitForTimeout(60);
      await page.keyboard.up(key);
      await page.waitForTimeout(wait);
    };
    const play = async () => {
      await button(page, 'Play').click();
      await page.getByTestId('play-screen').waitFor();
      return settled(page);
    };
    const stop = async () => {
      await page.keyboard.press('Escape');
      await page.getByTestId('play-screen').waitFor({ state: 'detached' });
    };
    const first = await play();
    await shot(page, 'play-message');
    await press('KeyX', 500);
    await press('ArrowRight', 500);
    await press('ArrowRight', 300);
    await press('KeyX', 300);
    await settled(page);
    await shot(page, 'play-question');
    await press('KeyX', 300);
    await settled(page);
    await stop();
    const second = await play();
    await shot(page, 'play-welcome-back');
    assert.notEqual(second.hash, first.hash, 'the game should offer to continue');
    await button(page, 'Erase save').click();
    await page.waitForTimeout(200);
    assert.equal((await settled(page)).hash, first.hash, 'without a save the game starts as it did');
    await stop();
    assert.equal((await play()).hash, first.hash, 'the save stays erased');
    await stop();

    // Every limit shows without scrolling, wrapping or touching its number, even in the smallest window
    const resize = (size: [number, number] | null) =>
      app.evaluate(({ BrowserWindow }, s) => {
        const window = BrowserWindow.getAllWindows()[0]!;
        const before = window.getSize() as [number, number];
        window.setSize(...(s ?? (window.getMinimumSize() as [number, number])));
        return before;
      }, size);
    const cramped = () =>
      page.locator('.meters').evaluate((meters) => {
        const wrong = [...meters.children].filter((m) => m.scrollWidth > m.clientWidth || m.clientHeight > 26).map((m) => m.textContent);
        if (meters.scrollHeight > meters.clientHeight) wrong.push('the list scrolls');
        return meters.children.length === 8 ? wrong : ['expected 8 limits'];
      });
    assert.deepEqual(await cramped(), []);
    const size = await resize(null);
    await page.waitForFunction((width) => innerWidth < width, size[0]);
    assert.deepEqual(await cramped(), []);
    await shot(page, 'smallest');
    await resize(size);
    assert.deepEqual(problems, [], 'the app logged problems');
  } catch (e) {
    await shot(page, 'failure-talk');
    throw e;
  } finally {
    await app.close();
  }
}

async function openTheSample() {
  const dir = join(work, 'coin-quest');
  await cp(join(appDir, '../../samples/coin-quest'), dir, { recursive: true, filter: (f) => !f.endsWith('/build') });
  const { app, page, problems } = await launch('user-2');
  try {
    await answerDialog(app, 'showOpenDialog', dir);
    await button(page, 'Open project').click();
    for (const [name, wait] of [
      ['room_garden', 'room-surface'],
      ['spr_hero', 'pixel-surface'],
      ['ts_garden', 'pixel-surface'],
    ] as const) {
      await page.locator('.tree-item', { hasText: name }).click();
      await page.getByTestId(wait).waitFor();
      await shot(page, `sample-${name}`);
      // The grid covers the picture and nothing else
      const surface = page.getByTestId(wait);
      const box = (await surface.boundingBox())!;
      assert.deepEqual(await surface.locator('.pixel-grid, .room-grid').boundingBox(), box, `${name}: grid`);
      if (wait === 'pixel-surface') {
        const cell = box.width / 16;
        await button(page, 'Select').click();
        await drag(page, wait, [2.5 * cell, 3.5 * cell], [5.5 * cell, 4.5 * cell]);
        const expected = { x: box.x + 2 * cell, y: box.y + 3 * cell, width: 4 * cell, height: 2 * cell };
        assert.deepEqual(await surface.locator('.selection').boundingBox(), expected, `${name}: selection`);
      }
    }
    await page.locator('.tree-item', { hasText: 'Palettes' }).click();
    await shot(page, 'sample-palettes');
    await page.locator('.tree-item', { hasText: 'obj_hero' }).click();
    await page.locator('.event-list').getByRole('button', { name: 'Collision with obj_coin' }).click();
    await shot(page, 'sample-object');
    if (shots) {
      await page.emulateMedia({ colorScheme: 'dark' });
      await shot(page, 'sample-object-dark');
    }
    // Looking around must not count as editing.
    assert.equal(await page.title(), 'Coin Quest – BitMaker');

    // Turn the fixed room into a large map, and paint far from the first screen
    await page.locator('.tree-item', { hasText: 'room_garden' }).click();
    await page.getByLabel('Camera', { exact: true }).selectOption('grid');
    assert.equal(await page.getByLabel('Camera follows').inputValue(), 'obj_hero');
    for (const [label, size] of [['Width in blocks', '128'], ['Height in blocks', '120']] as const) {
      await page.getByLabel(label).fill(size);
      await page.getByLabel(label).press('Enter');
    }
    await page.getByLabel('Zoom').selectOption('1');
    const view = page.locator('.room-view');
    await view.evaluate((v) => v.scrollTo(v.scrollWidth, v.scrollHeight));
    await button(page, 'Box').click();
    const box = (await view.boundingBox())!;
    const started = Date.now();
    await page.mouse.move(box.x + 60, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 180, box.y + 140, { steps: 12 });
    await page.mouse.up();
    const took = Date.now() - started;
    assert.ok(took < 1500, `painting on the largest map took ${took} ms for 12 moves`);
    if (shots) console.log(`12 paint moves on a 128x120 map: ${took} ms`);
    await shot(page, 'room-large');
    await page.getByLabel('Zoom').selectOption('0.5');
    await shot(page, 'room-large-zoomed-out');
    await page.locator('.problem', { hasText: 'Error' }).waitFor({ state: 'detached' });
    await button(page, 'Play').click();
    await page.getByTestId('play-screen').waitFor();
    await page.waitForTimeout(300);
    assert.ok((await picture(page)).colors >= 4);
    await shot(page, 'play-large');
    assert.deepEqual(problems, [], 'the app logged problems');
  } catch (e) {
    await shot(page, 'failure-sample');
    throw e;
  } finally {
    await app.close();
  }
}

try {
  const results = await Promise.allSettled([makeGameFromNothing(), openTheSample(), talkAndSave()]);
  const failures = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
  for (const f of failures) console.error(f);
  if (failures.length) process.exitCode = 1;
  else console.log('App tests passed');
} finally {
  await rm(work, { recursive: true, force: true });
}
