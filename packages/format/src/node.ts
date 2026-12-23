import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseProject, RESOURCE_FOLDERS, type LoadResult, type ProjectFiles } from './files.ts';

/** The only paths a save may touch. Keeps a bad name from reaching outside the project folder. */
const SAFE_PATH = new RegExp(`^(project|(${RESOURCE_FOLDERS.join('|')})/[a-z_][a-z0-9_]*)\\.json$`);

/** Reads every project file in a folder. Missing files are simply left out. */
export async function readProjectFiles(dir: string): Promise<ProjectFiles> {
  const paths = ['project.json'];
  for (const folder of RESOURCE_FOLDERS) {
    const names = await readdir(join(dir, folder)).catch(() => []);
    paths.push(...names.filter((n) => n.endsWith('.json')).map((n) => `${folder}/${n}`));
  }
  const files: ProjectFiles = {};
  await Promise.all(
    paths.map(async (path) => {
      const text = await readFile(join(dir, path), 'utf8').catch(() => null);
      if (text !== null) files[path] = text;
    }),
  );
  return files;
}

export async function loadProject(dir: string): Promise<LoadResult> {
  return parseProject(await readProjectFiles(dir));
}

/**
 * Writes changed files. Files in `previous` (what was last loaded or saved) that are gone from
 * `files` are deleted; anything else in the folder is left alone.
 */
export async function writeProjectFiles(dir: string, files: ProjectFiles, previous: ProjectFiles): Promise<void> {
  const removed = Object.keys(previous).filter((path) => !Object.hasOwn(files, path));
  for (const path of [...Object.keys(files), ...removed]) {
    if (!SAFE_PATH.test(path)) throw new Error(`refusing to write '${path}'`);
  }
  for (const [path, text] of Object.entries(files)) {
    if (previous[path] === text) continue;
    const target = join(dir, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(`${target}.tmp`, text);
    await rename(`${target}.tmp`, target);
  }
  for (const path of removed) await rm(join(dir, path), { force: true });
}
