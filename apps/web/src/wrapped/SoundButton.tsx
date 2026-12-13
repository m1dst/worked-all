/** 033 (contracts/ui.md "Sound button"; WCAG 1.4.2): the story's Music button, its state in words. */
import type { SoundState } from './sound.js';

const LABEL: Record<Exclude<SoundState, 'none'>, string> = {
  off: 'Music off',
  idle: 'Music on',
  playing: 'Music on',
  paused: 'Music on',
  blocked: 'Music on',
  loading: 'Music loading…',
  error: 'Music unavailable',
};

export function SoundButton({ state, onToggle }: { state: SoundState; onToggle: () => void }) {
  if (state === 'none') return null;
  const error = state === 'error';
  const on = !error && state !== 'off';
  return (
    <button
      type="button"
      className="btn wrap-sound"
      aria-pressed={error ? undefined : on}
      aria-disabled={error ? true : undefined}
      onClick={() => {
        if (!error) onToggle();
      }}
    >
      {LABEL[state]}
    </button>
  );
}
