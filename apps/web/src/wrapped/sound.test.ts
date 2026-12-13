/** 033 T019 (data-model.md "Sound states"; research R6–R9): the story's music, with fake audio, context, storage and page. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSound, FADE, LEVEL, STORAGE_KEY, type SoundDeps } from './sound.js';

const MUSIC = { url: '/api/v1/wrapped/music?v=1' };

function fakes(opts: { context?: boolean; storage?: 'ok' | 'throws'; play?: 'ok' | 'reject' } = {}) {
  const store = new Map<string, string>();
  const audios: FakeAudio[] = [];
  const ramps: [number, number][] = [];
  const contexts: { resume: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }[] = [];
  const docListeners = new Map<string, () => void>();
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (t: string, f: () => void) => docListeners.set(t, f),
    removeEventListener: (t: string) => docListeners.delete(t),
  };
  class FakeAudio {
    src = '';
    loop = false;
    preload = '';
    volume = 1;
    paused = true;
    listeners = new Map<string, () => void>();
    play = vi.fn(() => {
      if (opts.play === 'reject') return Promise.reject(new Error('NotAllowedError'));
      this.paused = false;
      return Promise.resolve();
    });
    pause = vi.fn(() => {
      this.paused = true;
    });
    addEventListener(t: string, f: () => void) {
      this.listeners.set(t, f);
    }
    removeAttribute() {
      this.src = '';
    }
    load() {}
  }
  const deps: SoundDeps = {
    createAudio: () => {
      const a = new FakeAudio();
      audios.push(a);
      return a as unknown as HTMLAudioElement;
    },
    createContext:
      opts.context === false
        ? () => null
        : () => {
            let value = 0;
            const ctx = {
              currentTime: 0,
              destination: {},
              resume: vi.fn(() => Promise.resolve()),
              close: vi.fn(() => Promise.resolve()),
              createMediaElementSource: () => ({ connect: () => {} }),
              createGain: () => ({
                connect: () => {},
                gain: {
                  get value() {
                    return value;
                  },
                  set value(v: number) {
                    value = v;
                  },
                  cancelScheduledValues: () => {},
                  setValueAtTime: (v: number) => {
                    value = v;
                  },
                  linearRampToValueAtTime: (v: number, t: number) => {
                    ramps.push([v, t]);
                    value = v;
                  },
                },
              }),
            };
            contexts.push(ctx);
            return ctx as unknown as AudioContext;
          },
    storage:
      opts.storage === 'throws'
        ? {
            getItem: () => {
              throw new Error('blocked');
            },
            setItem: () => {
              throw new Error('blocked');
            },
          }
        : { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    doc,
  };
  const setVisibility = (v: DocumentVisibilityState) => {
    doc.visibilityState = v;
    docListeners.get('visibilitychange')?.();
  };
  return { deps, store, audios, ramps, contexts, setVisibility };
}
const flush = () => vi.advanceTimersByTimeAsync(0);

describe('the story’s music', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('none: no music set, nothing made', () => {
    const f = fakes();
    const s = createSound(null, f.deps);
    expect(s.state).toBe('none');
    s.gesture();
    s.toggle();
    expect(f.audios).toHaveLength(0);
    expect(s.state).toBe('none');
  });

  it('off: chosen off on this device, nothing loads until the button', async () => {
    const f = fakes();
    f.store.set(STORAGE_KEY, 'off');
    const s = createSound(MUSIC, f.deps);
    expect(s.state).toBe('off');
    s.gesture();
    expect(f.audios).toHaveLength(0);
    s.toggle();
    expect(f.store.get(STORAGE_KEY)).toBe('on');
    await flush();
    expect(f.audios).toHaveLength(1);
    expect(s.state).toBe('playing');
  });

  it('idle, then playing on the first gesture: fades in to the level over 2 s', async () => {
    const f = fakes();
    const s = createSound(MUSIC, f.deps);
    expect(s.state).toBe('idle');
    const [a] = f.audios;
    expect(a).toMatchObject({ src: MUSIC.url, loop: true, preload: 'auto' });
    expect(a!.play).not.toHaveBeenCalled();
    s.gesture();
    expect(f.contexts[0]!.resume).toHaveBeenCalled();
    expect(a!.play).toHaveBeenCalledTimes(1);
    await flush();
    expect(s.state).toBe('playing');
    expect(f.ramps.at(-1)).toEqual([LEVEL, FADE.in]);
    s.gesture();
    expect(a!.play).toHaveBeenCalledTimes(1);
  });

  it('the button fades it out in half a second and remembers; again turns it back on', async () => {
    const f = fakes();
    const s = createSound(MUSIC, f.deps);
    s.gesture();
    await flush();
    s.toggle();
    expect(s.state).toBe('off');
    expect(f.store.get(STORAGE_KEY)).toBe('off');
    expect(f.ramps.at(-1)).toEqual([0, FADE.mute]);
    expect(f.audios[0]!.paused).toBe(false);
    await vi.advanceTimersByTimeAsync(FADE.mute * 1000);
    expect(f.audios[0]!.paused).toBe(true);
    s.toggle();
    await flush();
    expect(s.state).toBe('playing');
    expect(f.store.get(STORAGE_KEY)).toBe('on');
  });

  it('the last card fades it out over 3 s; the button plays it again', async () => {
    const f = fakes();
    const s = createSound(MUSIC, f.deps);
    s.gesture();
    await flush();
    s.lastCard();
    expect(s.state).toBe('ended');
    expect(f.ramps.at(-1)).toEqual([0, FADE.end]);
    await vi.advanceTimersByTimeAsync(FADE.end * 1000);
    expect(f.audios[0]!.paused).toBe(true);
    s.gesture();
    expect(s.state).toBe('ended');
    s.toggle();
    await flush();
    expect(s.state).toBe('playing');
  });

  it('pauses while the tab is hidden and carries on when it is back', async () => {
    const f = fakes();
    const s = createSound(MUSIC, f.deps);
    s.gesture();
    await flush();
    f.setVisibility('hidden');
    expect(s.state).toBe('paused');
    expect(f.audios[0]!.paused).toBe(true);
    f.setVisibility('visible');
    await flush();
    expect(s.state).toBe('playing');
    expect(f.ramps.at(-1)).toEqual([LEVEL, FADE.resume]);
  });

  it('a hidden tab before the first gesture changes nothing', () => {
    const f = fakes();
    const s = createSound(MUSIC, f.deps);
    f.setVisibility('hidden');
    f.setVisibility('visible');
    expect(s.state).toBe('idle');
  });

  it('blocked when the browser refuses to play; the button tries again', async () => {
    const f = fakes({ play: 'reject' });
    const s = createSound(MUSIC, f.deps);
    s.gesture();
    await flush();
    expect(s.state).toBe('blocked');
    s.toggle();
    expect(f.audios[0]!.play).toHaveBeenCalledTimes(2);
  });

  it('error when the track fails to load', () => {
    const f = fakes();
    const s = createSound(MUSIC, f.deps);
    f.audios[0]!.listeners.get('error')!();
    expect(s.state).toBe('error');
    s.gesture();
    s.toggle();
    expect(s.state).toBe('error');
  });

  it('leaving fades out over 1 s, then lets go of the audio and the context', async () => {
    const f = fakes();
    const s = createSound(MUSIC, f.deps);
    s.gesture();
    await flush();
    s.dispose();
    expect(f.ramps.at(-1)).toEqual([0, FADE.leave]);
    await vi.advanceTimersByTimeAsync(FADE.leave * 1000);
    expect(f.audios[0]!.paused).toBe(true);
    expect(f.contexts[0]!.close).toHaveBeenCalled();
    // Gone: hiding the tab afterwards touches nothing.
    const pauses = f.audios[0]!.pause.mock.calls.length;
    f.setVisibility('hidden');
    expect(f.audios[0]!.pause).toHaveBeenCalledTimes(pauses);
  });

  it('tells subscribers each change', async () => {
    const f = fakes();
    const s = createSound(MUSIC, f.deps);
    const seen: string[] = [];
    const off = s.subscribe((st) => seen.push(st));
    s.gesture();
    await flush();
    s.toggle();
    off();
    s.toggle();
    expect(seen).toEqual(['playing', 'off']);
  });

  it('keeps the choice for the visit when storage is blocked', async () => {
    const f = fakes({ storage: 'throws' });
    const s = createSound(MUSIC, f.deps);
    expect(s.state).toBe('idle');
    s.gesture();
    await flush();
    s.toggle();
    expect(s.state).toBe('off');
  });

  it('without Web Audio, steps the element’s own volume', async () => {
    const f = fakes({ context: false });
    const s = createSound(MUSIC, f.deps);
    s.gesture();
    await flush();
    expect(s.state).toBe('playing');
    expect(f.audios[0]!.volume).toBe(0);
    await vi.advanceTimersByTimeAsync(FADE.in * 1000);
    expect(f.audios[0]!.volume).toBeCloseTo(LEVEL);
  });
});
