import { useSyncExternalStore } from 'react';

const subscribe = (listener: () => void) => {
  addEventListener('resize', listener);
  return () => removeEventListener('resize', listener);
};

/** Height taken by everything around an editor's canvas: toolbar, tabs, name, tools, hint, status. */
const CHROME = 392;

/** Height left for a canvas that scrolls inside its own frame. */
export const useSpace = (): number => useSyncExternalStore(subscribe, () => innerHeight) - CHROME;

/** The largest scale, in steps, that shows a whole canvas without scrolling. `reserve` is extra height needed. */
export function useFit(height: number, step: number, min: number, max: number, reserve = 0): number {
  const windowHeight = useSyncExternalStore(subscribe, () => innerHeight);
  const scale = Math.floor((windowHeight - CHROME - reserve) / height / step) * step;
  return Math.min(max, Math.max(min, scale));
}
