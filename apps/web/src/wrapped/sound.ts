/**
 * 033 (research R6–R9; data-model.md "Sound states"): the story's music, without React.
 *
 * An `<audio>` element streams the track, routed through a Web Audio gain node so fades work
 * everywhere (iOS ignores an element's own volume). Nothing plays before the visitor's first tap,
 * click or key press in the story (`gesture()`); the Music button calls `toggle()`, and the choice is
 * kept on this device only. The music fades out on the last card, on leaving and on muting, and
 * pauses while the tab is hidden.
 */

export type SoundState = 'none' | 'off' | 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'blocked' | 'error';

/** The music's level once faded in: background, below full volume. */
export const LEVEL = 0.6;
/** Fade lengths, in seconds. */
export const FADE = { in: 2, mute: 0.5, end: 3, leave: 1, resume: 0.5 } as const;
export const STORAGE_KEY = 'wa.wrapped.music';
const STEP_MS = 50;

export interface SoundDeps {
  createAudio(): HTMLAudioElement;
  /** Null where the browser has no Web Audio. */
  createContext(): AudioContext | null;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  doc: {
    readonly visibilityState: DocumentVisibilityState;
    addEventListener(type: 'visibilitychange', listener: () => void): void;
    removeEventListener(type: 'visibilitychange', listener: () => void): void;
  };
}

export interface Sound {
  readonly state: SoundState;
  subscribe(fn: (state: SoundState) => void): () => void;
  /** The visitor's tap, click or key press in the story: starts the music the first time. */
  gesture(): void;
  /** The Music button. */
  toggle(): void;
  /** The story's last card has arrived. */
  lastCard(): void;
  /** The story is closing. */
  dispose(): void;
}

export function browserDeps(): SoundDeps {
  const storage = ((): SoundDeps['storage'] => {
    try {
      return window.localStorage;
    } catch {
      return null; // blocked: the choice is kept for the visit
    }
  })();
  return {
    createAudio: () => new Audio(),
    createContext: () => {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      return Ctx ? new Ctx() : null;
    },
    storage,
    doc: document,
  };
}

export function createSound(music: { url: string } | null, deps: SoundDeps = browserDeps()): Sound {
  const listeners = new Set<(s: SoundState) => void>();
  let memory: string | null = null;
  const read = () => {
    try {
      return deps.storage?.getItem(STORAGE_KEY) ?? memory;
    } catch {
      return memory;
    }
  };
  const remember = (v: 'on' | 'off') => {
    memory = v;
    try {
      deps.storage?.setItem(STORAGE_KEY, v);
    } catch {
      /* blocked: kept for this visit */
    }
  };

  let state: SoundState = !music ? 'none' : read() === 'off' ? 'off' : 'idle';
  let audio: HTMLAudioElement | null = null;
  let ctx: AudioContext | null = null;
  let gain: GainNode | null = null;
  let tried = false;
  let disposed = false;
  let stopTimer: ReturnType<typeof setTimeout> | null = null;
  let stepTimer: ReturnType<typeof setInterval> | null = null;

  const set = (s: SoundState) => {
    if (s === state) return;
    state = s;
    for (const fn of [...listeners]) fn(s);
  };

  const load = () => {
    if (audio || !music) return;
    audio = deps.createAudio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.addEventListener('error', () => {
      if (!disposed) set('error');
    });
    audio.src = music.url;
  };

  /** Built inside a gesture: browsers only let a context start from one. */
  const graph = () => {
    if (ctx || gain || !audio) return;
    try {
      ctx = deps.createContext();
      if (!ctx) return;
      const source = ctx.createMediaElementSource(audio);
      gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(ctx.destination);
    } catch {
      ctx = null;
      gain = null;
    }
  };

  const clearTimers = () => {
    if (stopTimer) clearTimeout(stopTimer);
    if (stepTimer) clearInterval(stepTimer);
    stopTimer = stepTimer = null;
  };

  /** Fades to `target` over `seconds`, then (fading out) pauses and runs `after`. */
  const fade = (target: number, seconds: number, after?: () => void) => {
    clearTimers();
    if (!audio) return;
    if (gain && ctx) {
      const g = gain.gain;
      const t = ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(target, t + seconds);
    } else {
      const el = audio;
      const from = el.volume;
      const steps = Math.max(1, Math.round((seconds * 1000) / STEP_MS));
      let i = 0;
      stepTimer = setInterval(() => {
        i++;
        el.volume = Math.min(1, Math.max(0, from + ((target - from) * i) / steps));
        if (i >= steps && stepTimer) clearInterval(stepTimer);
      }, STEP_MS);
    }
    if (target === 0)
      stopTimer = setTimeout(() => {
        audio?.pause();
        after?.();
      }, seconds * 1000);
  };

  const start = (fadeSeconds: number = FADE.in) => {
    load();
    if (!audio) return;
    graph();
    void ctx?.resume?.().catch(() => {});
    if (!gain) audio.volume = 0;
    else gain.gain.value = 0;
    clearTimers();
    let played: Promise<void> | undefined;
    try {
      played = audio.play();
    } catch (e) {
      played = Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
    Promise.resolve(played).then(
      () => {
        // Turned off (or the story ended) while starting: don't leave it running silently.
        if (disposed || state === 'off' || state === 'ended') {
          if (!disposed) audio?.pause();
          return;
        }
        set('playing');
        fade(LEVEL, fadeSeconds);
      },
      () => {
        if (!disposed && state !== 'error') set('blocked');
      },
    );
  };

  const onVisibility = () => {
    if (deps.doc.visibilityState === 'hidden') {
      if (state === 'playing') {
        clearTimers();
        audio?.pause();
        set('paused');
      }
    } else if (state === 'paused') {
      start(FADE.resume);
    }
  };
  deps.doc.addEventListener('visibilitychange', onVisibility);

  if (state === 'idle') load();

  return {
    get state() {
      return state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    gesture() {
      if (tried || state !== 'idle') return;
      tried = true;
      start();
    },
    toggle() {
      if (state === 'none' || state === 'error' || disposed) return;
      if (state === 'off' || state === 'ended' || state === 'blocked') {
        remember('on');
        tried = true;
        if (state !== 'blocked') set('loading');
        start();
        return;
      }
      remember('off');
      const wasPlaying = state === 'playing';
      set('off');
      if (wasPlaying) fade(0, FADE.mute);
      else {
        clearTimers();
        audio?.pause();
      }
    },
    lastCard() {
      if (state === 'playing') {
        set('ended');
        fade(0, FADE.end);
      } else if (state === 'idle' || state === 'paused' || state === 'loading') {
        tried = true;
        clearTimers();
        audio?.pause();
        set('ended');
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      deps.doc.removeEventListener('visibilitychange', onVisibility);
      listeners.clear();
      const release = () => {
        audio?.pause();
        void ctx?.close?.().catch(() => {});
        audio = null;
        ctx = null;
        gain = null;
      };
      if (state === 'playing') fade(0, FADE.leave, release);
      else {
        clearTimers();
        release();
      }
    },
  };
}
