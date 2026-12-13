/** 029: big figures count up from zero, unless the browser asks for reduced motion. */
import { createContext, useContext, useEffect, useState } from 'react';

export const MotionContext = createContext(true);

/** True when the browser hasn't asked for reduced motion. */
export function useMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const get = () => typeof window.matchMedia !== 'function' || !window.matchMedia(query).matches;
  const [motion, setMotion] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = () => setMotion(!mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return motion;
}

export const fmt = (n: number) => n.toLocaleString('en-GB');

const DURATION_MS = 1200;

/**
 * A figure that counts up when shown. Screen readers get the final figure once; the moving digits
 * are hidden from them.
 */
export function CountUp({ value }: { value: number }) {
  const motion = useContext(MotionContext);
  const [shown, setShown] = useState(motion ? 0 : value);
  useEffect(() => {
    if (!motion || typeof requestAnimationFrame !== 'function') {
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / DURATION_MS);
      setShown(Math.round(value * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, motion]);
  if (!motion) return <span className="wrap-figure">{fmt(value)}</span>;
  return (
    <span className="wrap-figure">
      <span aria-hidden="true">{fmt(shown)}</span>
      <span className="visually-hidden">{fmt(value)}</span>
    </span>
  );
}
