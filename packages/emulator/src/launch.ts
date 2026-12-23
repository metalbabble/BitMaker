import { spawn } from 'node:child_process';

/**
 * Opens a ROM in an emulator the user has installed. `program` is an executable or, on macOS, an
 * app bundle or app name. Defaults to Mesen.
 */
export function launchEmulator(rom: string, program?: string): Promise<void> {
  const isMacApp = process.platform === 'darwin' && (!program || program.endsWith('.app') || !program.includes('/'));
  const name = program || 'Mesen';
  const [command, args] = isMacApp ? ['open', ['-a', name, rom]] : [name, [rom]];
  return new Promise((done, fail) => {
    const failed = () => fail(new Error(`could not start '${name}'. Choose another emulator, or install Mesen.`));
    const child = spawn(command as string, args as string[], { detached: true, stdio: 'ignore' });
    child.once('error', failed);
    if (isMacApp) {
      // `open` exits straight away and says whether it found the app.
      child.once('exit', (code) => (code === 0 ? done() : failed()));
    } else {
      child.once('spawn', () => {
        child.unref();
        done();
      });
    }
  });
}
