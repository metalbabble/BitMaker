import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchEmulator } from '@bitmaker/emulator/node';
import { parseProject, type ProjectFiles } from '@bitmaker/format';
import { readProjectFiles, writeProjectFiles } from '@bitmaker/format/node';
import { buildNesRom, nameRom, romFileName, type Toolchain } from '@bitmaker/target-nes/node';
import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import type { Bridge, BuildReply, Command, METHODS, OpenedProject } from '../shared/bridge.ts';
import { SAMPLES } from '../shared/samples.ts';
import { VERSION } from '../shared/version.ts';
import { SettingsStore } from './settings.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
/** Set by the automated app test so no window appears on the developer's screen. */
const hidden = process.env['BITMAKER_HIDDEN'] === '1';

const toolchain: Toolchain = app.isPackaged
  ? { cc65Dir: join(process.resourcesPath, 'cc65'), runtimeDir: join(process.resourcesPath, 'runtime') }
  : { runtimeDir: join(app.getAppPath(), '../../packages/target-nes/runtime') };

const samplesDir = app.isPackaged ? join(process.resourcesPath, 'samples') : join(app.getAppPath(), '../../samples');
const guideDir = join(here, '../guide');

/** Far more text than fits in a cartridge. */
const MAX_SONG_FILE = 1_000_000;

const settings = new SettingsStore(join(app.getPath('userData'), 'settings.json'));

/** The folder open in the editor, and its files as last read or written. */
let current: OpenedProject | null = null;
let window: BrowserWindow | null = null;
let guide: BrowserWindow | null = null;
let unsaved = false;

function open(dir: string, files: ProjectFiles): OpenedProject {
  current = { dir, files };
  return current;
}

async function read(dir: string): Promise<OpenedProject> {
  const files = await readProjectFiles(dir);
  if (!files['project.json']) throw new Error(`There is no BitMaker project in ${dir}`);
  await settings.addRecent(dir);
  return open(dir, files);
}

let building: Promise<unknown> = Promise.resolve();

/** Builds one at a time, because they share the project's build folder. */
function build(files: ProjectFiles, folder = 'build'): Promise<BuildReply & { path: string }> {
  const run = async () => {
    if (!current) throw new Error('No project is open');
    const { project, diagnostics } = parseProject(files);
    const dir = join(current.dir, folder);
    const path = join(dir, 'game.nes');
    if (!project) return { rom: null, diagnostics, budgets: [], path };
    const result = await buildNesRom(project, dir, toolchain);
    return { rom: result.output?.rom ?? null, diagnostics: result.diagnostics, budgets: result.budgets, path };
  };
  const next = building.then(run, run);
  building = next;
  return next;
}

/** Asks for a folder for a project that does not exist yet. */
async function chooseEmptyFolder(title: string, defaultPath: string): Promise<string | null> {
  const { filePath, canceled } = await dialog.showSaveDialog(window!, { title, buttonLabel: 'Create', nameFieldLabel: 'Project folder:', defaultPath });
  if (canceled || !filePath) return null;
  const existing = await readdir(filePath).catch(() => []);
  if (existing.some((f) => f !== '.DS_Store')) throw new Error(`${basename(filePath)} already has files in it. Choose a new folder.`);
  return filePath;
}

/** The guide has a window of its own, to read beside the editor. */
async function openGuide(): Promise<void> {
  if (guide) return guide.focus();
  const created = new BrowserWindow({
    width: 760,
    height: 860,
    show: !hidden,
    title: 'BitMaker Guide',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, javascript: false },
  });
  guide = created;
  created.on('closed', () => {
    guide = null;
  });
  created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  created.webContents.on('will-navigate', (event) => {
    if (event.url.startsWith(pathToFileURL(guideDir + sep).href)) return;
    event.preventDefault();
    if (event.url.startsWith('https://')) void shell.openExternal(event.url);
  });
  await created.loadFile(join(guideDir, 'index.html'));
}

const handlers: Pick<Bridge, (typeof METHODS)[number]> = {
  recent: async () => settings.current.recent,

  chooseNew: async () => {
    const dir = await chooseEmptyFolder('New project', 'My Game');
    if (dir) open(dir, {});
    return dir;
  },

  copySample: async (folder) => {
    const sample = SAMPLES.find((s) => s.folder === folder);
    if (!sample) throw new Error('There is no such sample');
    const dir = await chooseEmptyFolder(`Copy ${sample.title}`, `My ${sample.title}`);
    if (!dir) return null;
    await writeProjectFiles(dir, await readProjectFiles(join(samplesDir, sample.folder)), {});
    return read(dir);
  },

  openGuide,

  open: async () => {
    const { filePaths } = await dialog.showOpenDialog(window!, {
      title: 'Open project',
      message: 'Choose a BitMaker project folder',
      properties: ['openDirectory'],
    });
    return filePaths[0] ? read(filePaths[0]) : null;
  },

  openRecent: async (dir) => {
    if (!settings.current.recent.includes(dir)) throw new Error('That project is not in the recent list');
    try {
      return await read(dir);
    } catch (e) {
      await settings.update({ recent: settings.current.recent.filter((r) => r !== dir) });
      throw e;
    }
  },

  save: async (files) => {
    if (!current) throw new Error('No project is open');
    const { dir, files: previous } = current;
    await writeProjectFiles(dir, files, previous);
    open(dir, files);
    await settings.addRecent(dir);
  },

  build: async (files) => {
    const { path: _, ...reply } = await build(files);
    return reply;
  },

  buildPreview: async (files) => {
    const { path: _, ...reply } = await build(files, join('build', 'preview'));
    return reply;
  },

  chooseSongFile: async () => {
    const { filePaths } = await dialog.showOpenDialog(window!, {
      title: 'Import a song',
      message: 'Choose a .s file exported from FamiStudio',
      filters: [{ name: 'FamiStudio Music Code (CA65)', extensions: ['s', 'asm'] }],
      properties: ['openFile'],
    });
    const file = filePaths[0];
    if (!file) return null;
    if ((await stat(file)).size > MAX_SONG_FILE) throw new Error(`${basename(file)} is too large to be a song`);
    return { name: basename(file), text: await readFile(file, 'utf8') };
  },

  playExternal: async (files) => {
    const { path, ...reply } = await build(files);
    if (reply.rom) await launchEmulator(await nameRom(path, parseProject(files).project!.name), settings.current.emulator ?? undefined);
    return reply;
  },

  exportRom: async (files) => {
    // Builds first, so that problems show before a question about where to save.
    const { path: _, ...reply } = await build(files);
    if (!reply.rom || !current) return reply;
    const { filePath, canceled } = await dialog.showSaveDialog(window!, {
      title: 'Export ROM',
      buttonLabel: 'Export',
      defaultPath: join(current.dir, romFileName(parseProject(files).project!.name)),
      filters: [{ name: 'NES ROM', extensions: ['nes'] }],
    });
    if (!canceled && filePath) await writeFile(filePath, reply.rom);
    return reply;
  },

  chooseEmulator: async () => {
    const { filePaths } = await dialog.showOpenDialog(window!, {
      title: 'Choose an emulator',
      message: 'Choose the emulator to open games in',
      ...(process.platform === 'darwin' && { defaultPath: '/Applications' }),
      properties: ['openFile'],
    });
    if (!filePaths[0]) return null;
    await settings.update({ emulator: filePaths[0] });
    return basename(filePaths[0]).replace(/\.(app|exe)$/, '');
  },
};

function menu(): Menu {
  const send = (command: Command) => () => window?.webContents.send('command', command);
  const mac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Project…', accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: 'New from Sample', submenu: SAMPLES.map((s) => ({ label: `${s.title}…`, click: send(s.folder) })) },
        { label: 'Open Project…', accelerator: 'CmdOrCtrl+O', click: send('open') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: send('save') },
        { type: 'separator' },
        { role: mac ? 'close' : 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: 'Redo', accelerator: 'CmdOrCtrl+Shift+Z', click: send('redo') },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Game',
      submenu: [
        { label: 'Play', accelerator: 'F5', click: send('play') },
        { label: 'Open in Emulator', accelerator: 'F6', click: send('play-external') },
        { label: 'Choose Emulator…', click: () => void handlers.chooseEmulator() },
        { type: 'separator' },
        { label: 'Export ROM…', click: send('export-rom') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'BitMaker Guide', accelerator: 'F1', click: () => void openGuide() }, ...(mac ? [] : [{ label: 'About BitMaker', click: () => app.showAboutPanel() }])] },
  ];
  return Menu.buildFromTemplate(template);
}

function createWindow(): void {
  const created = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    show: !hidden,
    webPreferences: {
      preload: join(here, '../preload/preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: !hidden,
      // Play can start from the menu, which Chromium does not count as a click.
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  window = created;
  current = null;
  unsaved = false;
  created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  created.webContents.on('will-navigate', (event) => event.preventDefault());
  created.on('close', (event) => {
    if (!unsaved) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(created, {
      type: 'warning',
      message: 'Save your changes before closing?',
      detail: 'Your changes will be lost if you don’t save them.',
      buttons: ['Save', 'Cancel', 'Don’t Save'],
      defaultId: 0,
      cancelId: 1,
    });
    if (choice === 0) created.webContents.send('command', 'save-and-close' satisfies Command);
    if (choice === 2) created.destroy();
  });
  created.on('closed', () => {
    window = null;
    guide?.close();
  });
  void created.loadFile(join(here, '../renderer/index.html'));
}

for (const [name, handler] of Object.entries(handlers)) {
  ipcMain.handle(name, (_, ...args: unknown[]) => (handler as (...a: unknown[]) => unknown)(...args));
}
ipcMain.on('unsaved', (_, value: boolean) => {
  unsaved = value;
  window?.setDocumentEdited(value);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (!window) createWindow();
});

// Not a top-level await: Electron only becomes ready once this module has finished loading.
void app.whenReady().then(async () => {
  await settings.load();
  app.setAboutPanelOptions({
    applicationName: 'BitMaker',
    applicationVersion: VERSION,
    // macOS would repeat the version in brackets
    version: '',
    copyright: 'Copyright © 2026 metalbabble.com. MIT License.',
    website: 'https://github.com/metalbabble/BitMaker',
  });
  Menu.setApplicationMenu(menu());
  createWindow();
});
