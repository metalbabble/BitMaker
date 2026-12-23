import { HeadlessNes } from '@bitmaker/emulator';

/** Never let more than this much sound wait to be heard, in seconds. */
const MOST_QUEUED = 0.2;
/** Head start after a gap, so a slow frame does not cause another. */
const HEAD_START = 0.05;

/** Plays the emulator's samples, one short buffer per frame, each starting where the last one ends. */
export class AudioOut {
  private readonly context = new AudioContext();
  private readonly volume = this.context.createGain();
  private samples: number[] = [];
  private next = 0;

  constructor() {
    this.volume.connect(this.context.destination);
    void this.context.resume();
  }

  /** The `sound` option for HeadlessNes. */
  readonly sound = { rate: this.context.sampleRate, onSample: (s: number) => void this.samples.push(s) };

  set muted(value: boolean) {
    this.volume.gain.value = value ? 0 : 1;
  }

  /** Seconds of sound still to be heard. */
  get queued(): number {
    return Math.max(0, this.next - this.context.currentTime);
  }

  /** Queues what the emulator made since the last call. */
  flush(): void {
    const { samples, context } = this;
    this.samples = [];
    if (samples.length === 0 || this.queued > MOST_QUEUED) return;
    if (this.queued === 0) this.next = context.currentTime + HEAD_START;
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(Float32Array.from(samples), 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.volume);
    source.start(this.next);
    this.next += buffer.duration;
  }

  close(): void {
    void this.context.close();
  }
}

/** Plays a ROM's sound without a picture. Returns a function that stops it. */
export function playSoundOf(rom: Uint8Array, frames: number, onEnd: () => void): () => void {
  const audio = new AudioOut();
  const nes = new HeadlessNes(rom, {}, { sound: audio.sound });
  let left = frames;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    audio.close();
    onEnd();
  };
  const timer = setInterval(() => {
    while (left > 0 && audio.queued < MOST_QUEUED / 2) {
      nes.run(1);
      audio.flush();
      left--;
    }
    if (left <= 0 && audio.queued === 0) stop();
  }, 15);
  return stop;
}
