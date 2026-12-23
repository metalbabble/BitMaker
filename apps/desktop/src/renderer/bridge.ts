import type { Bridge } from '../shared/bridge.ts';

declare global {
  interface Window {
    bitmaker: Bridge;
  }
}

export const bridge: Bridge = window.bitmaker;

let report: (message: string) => void = () => {};
export const onError = (listener: typeof report) => {
  report = listener;
};
/** Shows a failure to the user. Electron wraps errors from the main process in extra text. */
export function showError(e: unknown): void {
  const text = e instanceof Error ? e.message : String(e);
  report(text.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, ''));
}
