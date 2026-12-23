import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { z } from 'zod';
import type { Diagnostic } from './diagnostics.ts';
import { GameObject, Identifier, ProjectFile, Room, Sprite, Tileset, type Project } from './schema.ts';

export interface LoadResult {
  /** Null when any file is missing or malformed. */
  project: Project | null;
  diagnostics: Diagnostic[];
}

/** Reads a project folder. Checks each file's shape only; the compiler checks references. */
export async function loadProject(dir: string): Promise<LoadResult> {
  const diagnostics: Diagnostic[] = [];
  const error = (code: string, where: string, message: string) =>
    diagnostics.push({ severity: 'error', code, where, message });

  async function readJson<T>(file: string, schema: z.ZodType<T>): Promise<T | null> {
    let text: string;
    try {
      text = await readFile(join(dir, file), 'utf8');
    } catch {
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

  async function readFolder<T>(folder: string, schema: z.ZodType<T>): Promise<Record<string, T>> {
    let files: string[];
    try {
      files = (await readdir(join(dir, folder))).filter((f) => f.endsWith('.json')).sort();
    } catch {
      return {};
    }
    const out: Record<string, T> = {};
    for (const file of files) {
      const name = basename(file, '.json');
      if (!Identifier.safeParse(name).success) {
        error('invalid-name', `${folder}/${file}`, 'resource file names must be lowercase identifiers');
        continue;
      }
      const value = await readJson(`${folder}/${file}`, schema);
      if (value !== null) out[name] = value;
    }
    return out;
  }

  const file = await readJson('project.json', ProjectFile);
  const sprites = await readFolder('sprites', Sprite);
  const tilesets = await readFolder('tilesets', Tileset);
  const objects = await readFolder('objects', GameObject);
  const rooms = await readFolder('rooms', Room);

  if (file === null || diagnostics.length > 0) return { project: null, diagnostics };
  return { project: { ...file, sprites, tilesets, objects, rooms }, diagnostics };
}
