/** Keeps what each game saves, as a cartridge's battery would. */
const keyFor = (dir: string) => `save:${dir}`;

export function loadSave(dir: string): Uint8Array | undefined {
  const text = localStorage.getItem(keyFor(dir));
  return text === null ? undefined : Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

export function storeSave(dir: string, save: Uint8Array): void {
  localStorage.setItem(keyFor(dir), btoa(String.fromCharCode(...save)));
}

export function eraseSave(dir: string): void {
  localStorage.removeItem(keyFor(dir));
}
