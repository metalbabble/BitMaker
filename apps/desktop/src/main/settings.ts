import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export interface Settings {
  recent: string[];
  emulator: string | null;
}

const MAX_RECENT = 8;

export class SettingsStore {
  private readonly file: string;
  private value: Settings = { recent: [], emulator: null };

  constructor(file: string) {
    this.file = file;
  }

  async load(): Promise<void> {
    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8')) as Partial<Settings>;
      this.value = {
        recent: Array.isArray(saved.recent) ? saved.recent.filter((r) => typeof r === 'string') : [],
        emulator: typeof saved.emulator === 'string' ? saved.emulator : null,
      };
    } catch {
      // First run, or a damaged file: start from the defaults.
    }
  }

  get current(): Settings {
    return this.value;
  }

  addRecent(dir: string): Promise<void> {
    return this.update({ recent: [dir, ...this.value.recent.filter((r) => r !== dir)].slice(0, MAX_RECENT) });
  }

  async update(change: Partial<Settings>): Promise<void> {
    this.value = { ...this.value, ...change };
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(this.value, null, 2));
  }
}
