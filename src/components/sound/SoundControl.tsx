import { useEffect, useRef, useState } from 'react';
import type { SoundSettings } from './player';

interface SoundControlProps {
  settings: SoundSettings;
  change: (settings: SoundSettings) => void;
  preview: () => void;
}

export function SoundControl({ settings, change, preview }: SoundControlProps) {
  const [open, setOpen] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const effectsOff = settings.effectsMuted || settings.effects === 0;
  const musicOff = settings.musicMuted || settings.music === 0;
  const silent = effectsOff && musicOff;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      if (!control.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [open]);

  return (
    <div
      className="sound-control"
      ref={control}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className="button-ghost button-small"
        aria-label={silent ? '音量設定（すべてオフ）' : '音量設定'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M3 9h4l5-4v14l-5-4H3z" />
          <path d={silent ? 'M16 9l6 6m0-6-6 6' : 'M15 8q4 4 0 8M18 5q7 7 0 14'} />
        </svg>
        音量
      </button>
      {open && (
        <section className="sound-panel" aria-label="サウンド設定">
          {(['effects', 'music'] as const).map((channel) => {
            const title = channel === 'effects' ? '効果音' : 'BGM';
            const muteKey = channel === 'effects' ? 'effectsMuted' : 'musicMuted';
            return (
              <div className="sound-channel" key={channel}>
                <strong>{title}</strong>
                <label>
                  <input
                    type="checkbox"
                    aria-label={title + 'をミュート'}
                    checked={settings[muteKey]}
                    onChange={(event) => change({ ...settings, [muteKey]: event.target.checked })}
                  />
                  ミュート
                </label>
                <input
                  type="range"
                  aria-label={title + 'の音量'}
                  min={0}
                  max={100}
                  value={settings[channel]}
                  onChange={(event) =>
                    change({ ...settings, [channel]: event.target.valueAsNumber })
                  }
                />
                <span>{settings[channel]}%</span>
              </div>
            );
          })}
          <span className="muted">BGM は優勝発表で切り替わります。</span>
          <button
            type="button"
            className="button-secondary button-small"
            disabled={effectsOff}
            onClick={preview}
          >
            効果音を試す
          </button>
        </section>
      )}
    </div>
  );
}
