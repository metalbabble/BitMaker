import { useCallback, useEffect, useRef, useState } from 'react';
import { serializeProject, type Action, type Project, type Song, type Sound } from '@bitmaker/format';
import { bridge, showError } from '../bridge.ts';
import { newProject } from '../defaults.ts';
import { playSoundOf } from './audio.ts';

/** A game that does nothing but play one song or sound, so it is heard exactly as in a real game. */
export function listeningProject(what: { song: Song } | { sound: Sound }): Project {
  const p = newProject('Listen');
  const action: Action = 'song' in what ? { do: 'play_music', song: 'heard' } : { do: 'play_sound', sound: 'heard' };
  const room = p.rooms['room_start']!;
  return {
    ...p,
    ...('song' in what ? { songs: { heard: what.song } } : { sounds: { heard: what.sound } }),
    objects: { obj_player: { sprite: null, tileCollision: false, blocksSteps: false, variables: [], events: [{ on: 'create', actions: [action] }] } },
    rooms: { room_start: { ...room, instances: [{ object: 'obj_player', x: 0, y: 0 }] } },
  };
}

export function useListen() {
  const [playing, setPlaying] = useState(false);
  const stopper = useRef<(() => void) | null>(null);
  /** Changes with every request, so a slow build cannot start after a newer one or after leaving. */
  const latest = useRef(0);

  const stop = useCallback(() => {
    latest.current++;
    stopper.current?.();
    stopper.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => stop, [stop]);

  const listen = useCallback(
    async (what: { song: Song } | { sound: Sound }) => {
      stop();
      const request = latest.current;
      setPlaying(true);
      try {
        const { rom, diagnostics } = await bridge.buildPreview(serializeProject(listeningProject(what)));
        if (request !== latest.current) return;
        if (!rom) throw new Error(diagnostics.find((d) => d.severity === 'error')?.message ?? 'This can’t be played yet.');
        const frames = 'sound' in what ? what.sound.pitch.length + 15 : Infinity;
        stopper.current = playSoundOf(rom, frames, () => {
          if (request === latest.current) setPlaying(false);
        });
      } catch (e) {
        if (request !== latest.current) return;
        setPlaying(false);
        showError(e);
      }
    },
    [stop],
  );
  return { playing, listen, stop };
}
