/**
 * 029 (contracts/ui.md): the story player. One card at a time with a progress bar; Back, Next and
 * Play buttons, the card's halves, swipes and the keyboard move between cards; focus follows the
 * card's heading. Nothing moves on by itself until Play is pressed.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { MotionContext, useMotion } from './count-up.js';
import { FINALE, transitionFor } from './motion.js';
import { createSound, type Sound, type SoundState } from './sound.js';
import { SoundButton } from './SoundButton.js';

export interface Card {
  id: string;
  /** 1–15: which gradient the card uses (theme.css --wa-wrap-N-*). */
  theme: number;
  title: ReactNode;
  body: ReactNode;
  /** The headline as plain words, for the card's share picture (when the title isn't plain text). */
  headline?: string;
}

export const PLAY_MS = 6000;
const SWIPE_PX = 40;
/** 033 (R5): the longest a leaving card stays behind the arriving one. */
export const GHOST_MS = 700;

/** Where the story is, where it came from and which way it went (`n` counts the moves). */
interface Position {
  index: number;
  from: number | null;
  direction: 'forward' | 'back';
  n: number;
}

/** Keys that never start the music: Escape, and modifiers pressed alone. */
const NOT_A_GESTURE = new Set(['Escape', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab']);

export function Player({
  label,
  cards,
  start = 0,
  onShare,
  music = null,
  makeSound = createSound,
}: {
  label: string;
  cards: Card[];
  start?: number;
  onShare?: (card: Card) => void;
  /** 033: the installation's soundtrack, or null for none (no Music button). */
  music?: { url: string } | null;
  makeSound?: (music: { url: string } | null) => Sound;
}) {
  const motion = useMotion();
  const [pos, setPos] = useState<Position>(() => ({ index: Math.max(0, Math.min(start, cards.length - 1)), from: null, direction: 'forward', n: 0 }));
  const index = pos.index;
  // The move whose ghost has finished (its animation ended or GHOST_MS passed).
  const [ghostDone, setGhostDone] = useState(0);
  const [playing, setPlaying] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const down = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const last = cards.length - 1;
  // 033 (R4): the finale plays the first time its card arrives in this visit, then shows settled.
  const finaleShown = useRef(false);
  const finale = useRef<string | null>(null);

  /** Moves to the card `to` gives; every move, however quick, takes effect at once (FR-005). */
  const step = useCallback(
    (to: (i: number) => number) =>
      setPos((p) => {
        const next = Math.max(0, Math.min(last, to(p.index)));
        if (next === p.index) return p;
        return { index: next, from: p.index, direction: next > p.index ? 'forward' : 'back', n: p.n + 1 };
      }),
    [last],
  );
  const go = (i: number) => {
    setPlaying(false);
    step(() => i);
  };

  const ghostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pos.n === 0) return;
    const n = pos.n;
    const done = () => setGhostDone(n);
    const t = setTimeout(done, GHOST_MS);
    // The ghost's own animation ending (not one inside it) removes it straight away.
    const el = ghostRef.current;
    const ended = (e: Event) => {
      if (e.target === el) done();
    };
    el?.addEventListener('animationend', ended);
    return () => {
      clearTimeout(t);
      el?.removeEventListener('animationend', ended);
    };
  }, [pos.n]);

  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    heading.current?.focus();
  }, [index]);

  useEffect(() => {
    if (!playing) return;
    if (index >= last) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => step((i) => i + 1), PLAY_MS);
    return () => clearTimeout(t);
  }, [playing, index, last, step]);

  // Keys work from anywhere on the page (focus starts on the page, not in the player), except in a
  // field or with a modifier held; Home, End and Space only when focus is in the player or on the
  // page itself, so they still scroll and press buttons elsewhere.
  const root = useRef<HTMLDivElement>(null);
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const target = e.target as HTMLElement;
    if (target.closest?.('input, textarea, select, [contenteditable]')) return;
    const ours = target === document.body || target === document.documentElement || !!root.current?.contains(target);
    const onControl = target.closest?.('button, a');
    if (e.key === 'ArrowRight') go(index + 1);
    else if (e.key === 'ArrowLeft') go(index - 1);
    else if (e.key === 'Home' && ours) go(0);
    else if (e.key === 'End' && ours) go(last);
    else if (e.key === ' ' && ours && !onControl) setPlaying((p) => !p);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey.current(e);
    document.addEventListener('keydown', listen);
    return () => document.removeEventListener('keydown', listen);
  }, []);

  // 033 (R6–R9): the music. Made when the story opens (loading only if wanted), started by the
  // visitor's first tap, click or key press in the story, faded out on the last card and on leaving.
  const musicUrl = music?.url ?? null;
  const sound = useRef<Sound | null>(null);
  const [soundState, setSoundState] = useState<SoundState>(musicUrl ? 'idle' : 'none');
  useEffect(() => {
    if (!musicUrl) {
      setSoundState('none');
      return;
    }
    const s = makeSound({ url: musicUrl });
    sound.current = s;
    setSoundState(s.state);
    const off = s.subscribe(setSoundState);
    const inStory = (t: EventTarget | null) => t instanceof Node && !!root.current?.contains(t) && !(t instanceof Element && t.closest('.wrap-sound'));
    const tapped = (e: Event) => {
      if (inStory(e.target)) s.gesture();
    };
    const pressed = (e: KeyboardEvent) => {
      if (NOT_A_GESTURE.has(e.key)) return;
      const t = e.target as Element | null;
      if (t?.closest?.('input, textarea, select, [contenteditable], .wrap-sound')) return;
      s.gesture();
    };
    document.addEventListener('pointerup', tapped, true);
    document.addEventListener('click', tapped, true);
    document.addEventListener('keydown', pressed, true);
    return () => {
      document.removeEventListener('pointerup', tapped, true);
      document.removeEventListener('click', tapped, true);
      document.removeEventListener('keydown', pressed, true);
      off();
      s.dispose();
      sound.current = null;
    };
    // makeSound is fixed for a player's life; a new track version makes a new sound.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musicUrl]);
  useEffect(() => {
    if (index === last) sound.current?.lastCard();
  }, [index, last]);

  const onDown = (e: PointerEvent) => {
    down.current = { x: e.clientX, y: e.clientY };
    swiped.current = false;
  };
  const onUp = (e: PointerEvent) => {
    const d = down.current;
    down.current = null;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - d.y)) return;
    swiped.current = true;
    go(dx < 0 ? index + 1 : index - 1);
  };
  const half = (step: number) => () => {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    go(index + step);
  };

  const card = cards[index]!;
  if (finale.current !== card.id) finale.current = null;
  if (motion && FINALE.has(card.id) && !finaleShown.current) {
    finaleShown.current = true;
    finale.current = card.id;
  }
  const finaleNow = finale.current === card.id;
  const moving = motion && pos.from !== null;
  const ghost = moving && ghostDone !== pos.n ? cards[pos.from!] : undefined;
  return (
    <MotionContext.Provider value={motion}>
      <div
        className={`wrap${motion ? ' wrap--animate' : ''}`}
        role="region"
        aria-label={label}
        ref={root}
        data-sound={soundState === 'none' ? undefined : soundState}
      >
        <div className="wrap-bar-top">
          <div className="wrap-progress" aria-hidden="true">
            {cards.map((c, i) => (
              <span key={c.id} className={i < index ? 'wrap-progress--done' : i === index ? (playing ? 'wrap-progress--playing' : 'wrap-progress--now') : ''} />
            ))}
          </div>
          <SoundButton state={soundState} onToggle={() => sound.current?.toggle()} />
        </div>
        <p className="visually-hidden" aria-live="off">
          Card {index + 1} of {cards.length}
        </p>
        <div className="wrap-stage">
          <div
            key={card.id}
            className={`wrap-card wrap-card--${card.theme}${finaleNow ? ' wrap-card--finale' : ''}`}
            data-card={card.id}
            data-transition={moving ? transitionFor(card.id) : undefined}
            data-direction={moving ? pos.direction : undefined}
            onPointerDown={onDown}
            onPointerUp={onUp}
          >
            <div className="wrap-half wrap-half--back" aria-hidden="true" onClick={half(-1)} />
            <div className="wrap-half wrap-half--next" aria-hidden="true" onClick={half(1)} />
            <div className="wrap-card-content">
              <h2 ref={heading} tabIndex={-1} className="wrap-title">
                {card.title}
              </h2>
              {card.body}
            </div>
          </div>
          {ghost && (
            // 033 (R5): the card just left, fading behind the new one. Hidden from everyone but the
            // eye, never focusable or clickable, gone when its animation ends or after GHOST_MS.
            <div
              key={`ghost-${pos.n}`}
              className={`wrap-card wrap-card--${ghost.theme} wrap-ghost`}
              data-card={ghost.id}
              data-transition={transitionFor(card.id)}
              data-direction={pos.direction}
              aria-hidden="true"
              inert
              ref={ghostRef}
            >
              <MotionContext.Provider value={false}>
                <div className="wrap-card-content">
                  <p className="wrap-title">{ghost.title}</p>
                  {ghost.body}
                </div>
              </MotionContext.Provider>
            </div>
          )}
        </div>
        <div className="wrap-controls">
          <button type="button" className="wrap-button" onClick={() => go(index - 1)} disabled={index === 0}>
            Back
          </button>
          <button type="button" className="wrap-button" onClick={() => setPlaying((p) => !p)} disabled={!playing && index === last}>
            {playing ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="wrap-button" onClick={() => go(index + 1)} disabled={index === last}>
            Next
          </button>
          {onShare && (
            <button
              type="button"
              className="wrap-button"
              onClick={() => {
                setPlaying(false);
                onShare(card);
              }}
            >
              Share this card
            </button>
          )}
        </div>
      </div>
    </MotionContext.Provider>
  );
}
