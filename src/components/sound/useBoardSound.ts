import { useEffect, useRef, useState } from 'react';
import { motionCue, musicScene, resultCue, type SoundFrame } from './cues';
import { readSoundSettings, saveSoundSettings, SoundPlayer, type SoundSettings } from './player';

export function useBoardSound(frame: SoundFrame) {
  const [settings, setSettings] = useState(readSoundSettings);
  const [player] = useState(() => new SoundPlayer(settings));
  const previous = useRef(frame);
  const music = musicScene(frame);

  useEffect(() => {
    const unlock = () => player.unlock();
    const stop = () => player.stopAll();
    const onVisibilityChange = () => {
      if (document.hidden) stop();
      else player.resumeMusic();
    };
    document.addEventListener('pointerdown', unlock, true);
    document.addEventListener('keydown', unlock, true);
    document.addEventListener('click', unlock, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', onVisibilityChange);
    return () => {
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('keydown', unlock, true);
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', onVisibilityChange);
      player.dispose();
    };
  }, [player]);

  useEffect(() => {
    player.setMusic(music);
  }, [music, player]);

  useEffect(() => {
    const before = previous.current;
    previous.current = frame;
    const motion = motionCue(before, frame);
    if (motion === 'stop') player.stop('motion');
    else if (motion) player.play(motion, 'motion');
    if (frame.selected && frame.selected !== before.selected) player.play('select', 'selection');
    const result = resultCue(before.panel, frame.panel);
    if (result) player.play(result, 'result');
  }, [frame, player]);

  function change(next: SoundSettings) {
    player.configure(next);
    setSettings(next);
    saveSoundSettings(next);
  }

  return { settings, change, preview: () => player.play('select', 'selection') };
}
