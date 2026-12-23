import { contextBridge, ipcRenderer } from 'electron';
import { METHODS, type Bridge, type Command } from '../shared/bridge.ts';

const methods = Object.fromEntries(
  METHODS.map((name) => [name, (...args: unknown[]) => ipcRenderer.invoke(name, ...args)]),
) as unknown as Omit<Bridge, 'setUnsaved' | 'onCommand'>;

const bridge: Bridge = {
  ...methods,
  setUnsaved: (unsaved) => ipcRenderer.send('unsaved', unsaved),
  onCommand: (listener) => {
    const handler = (_: unknown, command: Command) => listener(command);
    ipcRenderer.on('command', handler);
    return () => ipcRenderer.off('command', handler);
  },
};

contextBridge.exposeInMainWorld('bitmaker', bridge);
