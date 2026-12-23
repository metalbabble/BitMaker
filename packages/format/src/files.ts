import type { z } from 'zod';
import type { Diagnostic } from './diagnostics.ts';
import { GameObject, Identifier, ProjectFile, Room, Script, Song, Sound, Sprite, Tileset, type Project } from './schema.ts';
import { stringifyResource } from './stringify.ts';

/** File contents by path relative to the project folder, such as `sprites/spr_hero.json`. */
export type ProjectFiles = Record<string, string>;

export const RESOURCE_FOLDERS = ['sprites', 'tilesets', 'objects', 'rooms', 'scripts', 'songs', 'sounds'] as const;
export type ResourceFolder = (typeof RESOURCE_FOLDERS)[number];

export interface LoadResult {
  /** Null when any file is missing or malformed. */
  project: Project | null;
  diagnostics: Diagnostic[];
}

/** Checks each file's shape only; the compiler checks references between them. */
export function parseProject(files: ProjectFiles): LoadResult {
  const diagnostics: Diagnostic[] = [];
  const error = (code: string, where: string, message: string) =>
    diagnostics.push({ severity: 'error', code, where, message });

  function read<T>(file: string, schema: z.ZodType<T>): T | null {
    const text = files[file];
    if (text === undefined) {
      error('missing-file', file, 'file could not be read');
      return null;
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (e) {
      error('invalid-json', file, (e as Error).message);
      return null;
    }
    const parsed = schema.safeParse(json);
    if (parsed.success) return parsed.data;
    for (const issue of parsed.error.issues) {
      const path = issue.path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`)).join('');
      error('invalid-field', path ? `${file}#${path.replace(/^\./, '')}` : file, issue.message);
    }
    return null;
  }

  function readFolder<T>(folder: ResourceFolder, schema: z.ZodType<T>): Record<string, T> {
    const out: Record<string, T> = {};
    for (const file of Object.keys(files).filter((f) => f.startsWith(`${folder}/`)).sort()) {
      const name = file.slice(folder.length + 1).replace(/\.json$/, '');
      if (!Identifier.safeParse(name).success) {
        error('invalid-name', file, 'resource file names must be lowercase identifiers');
        continue;
      }
      const value = read(file, schema);
      if (value !== null) out[name] = value;
    }
    return out;
  }

  const file = read('project.json', ProjectFile);
  const sprites = readFolder('sprites', Sprite);
  const tilesets = readFolder('tilesets', Tileset);
  const objects = readFolder('objects', GameObject);
  const rooms = readFolder('rooms', Room);
  const scripts = readFolder('scripts', Script);
  const songs = readFolder('songs', Song);
  const sounds = readFolder('sounds', Sound);

  if (file === null || diagnostics.length > 0) return { project: null, diagnostics };
  return { project: { ...file, sprites, tilesets, objects, rooms, scripts, songs, sounds }, diagnostics };
}

/** The opposite of `parseProject`, in canonical form. */
export function serializeProject(project: Project): ProjectFiles {
  const { sprites, tilesets, objects, rooms, scripts, songs, sounds, ...file } = project;
  const files: ProjectFiles = { 'project.json': stringifyResource(file) };
  for (const [folder, resources] of Object.entries({ sprites, tilesets, objects, rooms, scripts, songs, sounds })) {
    for (const [name, value] of Object.entries(resources)) files[`${folder}/${name}.json`] = stringifyResource(value);
  }
  return files;
}
