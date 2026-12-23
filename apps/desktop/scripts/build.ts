/** Bundles the main process, preload script and renderer into dist/. */
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build, type InlineConfig } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

const node = (name: 'main' | 'preload', format: 'es' | 'cjs', file: string): InlineConfig => ({
  root,
  configFile: false,
  logLevel: 'warn',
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
    plugins: [react()],
    build: { outDir: `${root}dist/renderer`, emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  }),
]);
