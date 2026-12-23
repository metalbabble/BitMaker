import { useEffect, useRef, useState } from 'react';
import { HeadlessNes, SCREEN, type PadButton } from '@bitmaker/emulator';
import { AudioOut } from './audio.ts';
import { eraseSave, loadSave, storeSave } from './saves.ts';

const KEYS: Record<string, PadButton> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyX: 'a',
  KeyZ: 'b',
  Enter: 'start',
  ShiftLeft: 'select',
  ShiftRight: 'select',
};
/** Standard gamepad layout. */
const PAD: Record<number, PadButton> = { 0: 'b', 1: 'a', 8: 'select', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const FRAME_MS = 1000 / 60.0988;

function gamepadButtons(): Set<PadButton> {
  const held = new Set<PadButton>();
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    for (const [i, button] of Object.entries(PAD)) if (pad.buttons[Number(i)]?.pressed) held.add(button);
    const [x = 0, y = 0] = pad.axes;
    if (x < -0.5) held.add('left');
    if (x > 0.5) held.add('right');
    if (y < -0.5) held.add('up');
    if (y > 0.5) held.add('down');
  }
  return held;
}

export function PlayWindow({ rom, dir, onClose }: { rom: Uint8Array; dir: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [run, setRun] = useState(0);
  const [muted, setMuted] = useState(false);
  const audio = useRef<AudioOut | null>(null);
  const [hasSaves, setHasSaves] = useState(false);
  const erasing = useRef(false);
  const [crash, setCrash] = useState<string | null>(null);

  useEffect(() => {
    dialog.current!.showModal();
    // Not a button, or Space would press it during play.
    canvas.current!.focus();
  }, []);

  useEffect(() => {
    setCrash(null);
    const speaker = new AudioOut();
    audio.current = speaker;
    speaker.muted = muted;
    const nes = new HeadlessNes(rom, {}, { hideEdges: true, sound: speaker.sound, save: loadSave(dir) });
    setHasSaves(nes.hasSaves);
    let frames = 0;
    const keep = () => nes.hasSaves && storeSave(dir, nes.readSave());
    const context = canvas.current!.getContext('2d')!;
    const image = context.createImageData(SCREEN.width, SCREEN.height);
    const out = new Uint32Array(image.data.buffer);
    const keys = new Set<PadButton>();
    let down = new Set<PadButton>();
    let request = 0;
    let last = performance.now();
    let owed = 0;

    const onKey = (e: KeyboardEvent) => {
      const button = KEYS[e.code];
      if (!button || e.metaKey || e.ctrlKey) return;
      if (e.type === 'keydown') keys.add(button);
      else keys.delete(button);
      e.preventDefault();
    };
    const release = () => keys.clear();

    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      owed += now - last;
      last = now;
      // After a pause (such as a hidden window), carry on rather than racing to catch up.
      if (owed > 100) owed = FRAME_MS;
      if (owed < FRAME_MS) return;
      const held = new Set([...keys, ...gamepadButtons()]);
      for (const b of held) if (!down.has(b)) nes.press(b);
      for (const b of down) if (!held.has(b)) nes.release(b);
      down = held;
      try {
        while (owed >= FRAME_MS) {
          nes.run(1);
          speaker.flush();
          if (++frames % 60 === 0) keep();
          owed -= FRAME_MS;
        }
      } catch (e) {
        cancelAnimationFrame(request);
        setCrash((e as Error).message);
        return;
      }
      // 0xRRGGBB to little-endian RGBA bytes.
      nes.frame.forEach((p, i) => {
        out[i] = 0xff000000 | ((p & 255) << 16) | (p & 0xff00) | (p >> 16);
      });
      context.putImageData(image, 0, 0);
    };
    request = requestAnimationFrame(tick);
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKey);
    addEventListener('blur', release);
    return () => {
      cancelAnimationFrame(request);
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
      removeEventListener('blur', release);
      speaker.close();
      if (erasing.current) eraseSave(dir);
      else keep();
      erasing.current = false;
    };
  }, [rom, dir, run]);

  useEffect(() => {
    if (audio.current) audio.current.muted = muted;
  }, [muted]);

  return (
    <dialog ref={dialog} className="play" aria-label="Play" onClose={onClose}>
      <canvas ref={canvas} tabIndex={-1} data-testid="play-screen" className="pixels" width={SCREEN.width} height={SCREEN.height} />
      {crash && <p className="problem-text">The game stopped: {crash}</p>}
      <div className="play-bar">
        <span>
          <kbd>↑↓←→</kbd> Move <kbd>X</kbd> A <kbd>Z</kbd> B <kbd>Enter</kbd> Start <kbd>Shift</kbd> Select
        </span>
        {hasSaves && (
          <button
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              erasing.current = true;
              setRun((r) => r + 1);
            }}
          >
            Erase save
          </button>
        )}
        <button tabIndex={-1} aria-pressed={muted} onMouseDown={(e) => e.preventDefault()} onClick={() => setMuted((m) => !m)}>
          Mute
        </button>
        <button tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => setRun((r) => r + 1)}>
          Restart
        </button>
        <button tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => dialog.current!.close()}>
          Close (Esc)
        </button>
      </div>
    </dialog>
  );
}
