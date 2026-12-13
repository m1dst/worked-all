/**
 * 029 (contracts/ui.md): the story player. One card at a time with a progress bar; Back, Next and
 * Play buttons, the card's halves, swipes and the keyboard move between cards; focus follows the
 * card's heading. Nothing moves on by itself until Play is pressed.
 */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { MotionContext, useMotion } from './count-up.js';
import { FINALE } from './motion.js';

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

export function Player({ label, cards, start = 0, onShare }: { label: string; cards: Card[]; start?: number; onShare?: (card: Card) => void }) {
  const motion = useMotion();
  const [index, setIndex] = useState(Math.min(start, cards.length - 1));
  const [playing, setPlaying] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const down = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const last = cards.length - 1;
  // 033 (R4): the finale plays the first time its card arrives in this visit, then shows settled.
  const finaleShown = useRef(false);
  const finale = useRef<string | null>(null);

  const go = (i: number) => {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(last, i)));
  };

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
    const t = setTimeout(() => setIndex((i) => Math.min(last, i + 1)), PLAY_MS);
    return () => clearTimeout(t);
  }, [playing, index, last]);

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
  return (
    <MotionContext.Provider value={motion}>
      <div className={`wrap${motion ? ' wrap--animate' : ''}`} role="region" aria-label={label} ref={root}>
        <div className="wrap-progress" aria-hidden="true">
          {cards.map((c, i) => (
            <span key={c.id} className={i < index ? 'wrap-progress--done' : i === index ? (playing ? 'wrap-progress--playing' : 'wrap-progress--now') : ''} />
          ))}
        </div>
        <p className="visually-hidden" aria-live="off">
          Card {index + 1} of {cards.length}
        </p>
        <div
          key={card.id}
          className={`wrap-card wrap-card--${card.theme}${finaleNow ? ' wrap-card--finale' : ''}`}
          data-card={card.id}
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
