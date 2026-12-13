/**
 * 029 (contracts/ui.md): the story player. One card at a time with a progress bar; Back, Next and
 * Play buttons, the card's halves, swipes and the keyboard move between cards; focus follows the
 * card's heading. Nothing moves on by itself until Play is pressed.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { MotionContext, useMotion } from './count-up.js';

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

  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    // Typing in a field (the link to copy) never moves the story.
    if (target.closest('input, textarea, select')) return;
    const onControl = target.closest('button, a');
    if (e.key === 'ArrowRight') go(index + 1);
    else if (e.key === 'ArrowLeft') go(index - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(last);
    else if (e.key === ' ' && !onControl) setPlaying((p) => !p);
    else return;
    e.preventDefault();
  };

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
  return (
    <MotionContext.Provider value={motion}>
      <div className={`wrap${motion ? ' wrap--animate' : ''}`} role="region" aria-label={label} onKeyDown={onKey}>
        <div className="wrap-progress" aria-hidden="true">
          {cards.map((c, i) => (
            <span key={c.id} className={i < index ? 'wrap-progress--done' : i === index ? (playing ? 'wrap-progress--playing' : 'wrap-progress--now') : ''} />
          ))}
        </div>
        <p className="visually-hidden" aria-live="off">
          Card {index + 1} of {cards.length}
        </p>
        <div key={card.id} className={`wrap-card wrap-card--${card.theme}`} onPointerDown={onDown} onPointerUp={onUp}>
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
