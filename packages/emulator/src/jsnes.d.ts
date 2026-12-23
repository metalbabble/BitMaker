// jsnes 3.1's own types use extensionless imports, which NodeNext resolution rejects.
declare module 'jsnes' {
  export class NES {
    constructor(options: { onFrame?: (buffer: Uint32Array) => void; emulateSound?: boolean; sampleRate?: number; onAudioSample?: (left: number, right: number) => void });
    loadROM(data: Uint8Array): void;
    frame(): void;
    buttonDown(controller: 1 | 2, button: number): void;
    buttonUp(controller: 1 | 2, button: number): void;
  }
  export const Controller: Record<
    `BUTTON_${'A' | 'B' | 'SELECT' | 'START' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'}`,
    number
  >;
}
