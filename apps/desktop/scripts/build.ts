/** Bundles the main process, preload script and renderer into dist/. */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build, type InlineConfig, type Plugin } from 'vite';
import { buildGuide } from './guide.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { version: string };
/** Lets the app say which version it is; declared in src/shared/version.ts. */
const define = { __BITMAKER_VERSION__: JSON.stringify(version) };

/** Folders of the packages from npm that end up in the app. */
const packages = new Set<string>();
const listPackages = (): Plugin => ({
  name: 'list-packages',
  generateBundle(_, bundle) {
    for (const chunk of Object.values(bundle)) {
      for (const id of chunk.type === 'chunk' ? chunk.moduleIds : []) {
        const found = /^\0?(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id);
        if (found) packages.add(found[1]!);
      }
    }
  },
});

/** Their licences ask to be passed on with the app. */
async function writeNotices(): Promise<void> {
  const parts = await Promise.all(
    [...packages].map(async (dir) => {
      const { name, version } = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as { name: string; version: string };
      const file = (await readdir(dir)).find((f) => /^(licen[cs]e|copying)/i.test(f));
      if (!file) throw new Error(`${name} has no licence file to pass on`);
      return `${name} ${version}\n\n${(await readFile(join(dir, file), 'utf8')).trim()}\n`;
    }),
  );
  const intro = `BitMaker is made with the work of others. Their notices follow.

Electron and Chromium: LICENSE.electron.txt and LICENSES.chromium.html.
cc65 (ca65 and ld65): cc65/LICENSE.
FamiStudio sound engine: runtime/famistudio.
`;
  await writeFile(join(root, 'dist/THIRD-PARTY.txt'), [intro, ...parts.sort()].join(`\n${'-'.repeat(78)}\n\n`));
}

const node = (name: 'main' | 'preload', format: 'es' | 'cjs', file: string): InlineConfig => ({
  root,
  configFile: false,
  logLevel: 'warn',
  define,
  plugins: [listPackages()],
  ssr: { noExternal: true, external: ['electron'] },
  build: {
    ssr: `src/${name}/${name}.ts`,
    outDir: `dist/${name}`,
    emptyOutDir: true,
    minify: false,
    rollupOptions: { external: ['electron'], output: { format, entryFileNames: file } },
  },
});

await Promise.all([
  build(node('main', 'es', 'main.js')),
  // Sandboxed preload scripts must be a single CommonJS file.
  build(node('preload', 'cjs', 'preload.cjs')),
  build({
    root: `${root}src/renderer`,
    base: './',
    configFile: false,
    logLevel: 'warn',
    define,
    plugins: [react(), listPackages()],
    build: { outDir: `${root}dist/renderer`, emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  }),
]);
await Promise.all([writeNotices(), buildGuide(join(root, '../../docs/guide'), join(root, 'dist/guide'))]);
