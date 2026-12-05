/**
 * 021 (owner, 2026-12-05: "nice tooltips on everything like we did with War Machines"): an
 * explanation for the element it sits in (its host: a table heading, a fact, a heading or words),
 * adapted from War Machines' InfoTip. There is no visible badge: a transparent button is stretched
 * over the host by CSS, so the tip shows while the mouse is over the host, on keyboard focus (the
 * host is outlined), or by tapping it; tapping elsewhere or Escape closes it. The text is the
 * button's accessible description, so screen readers hear it without opening anything.
 *
 * `floating` places the panel against the window (kept on screen, below the host or above it when
 * there is no room), for hosts inside scrolling tables, which would clip it.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type ReactNode } from 'react';

const GAP = 8;
const MAX_WIDTH = 280;

const focusVisible = (el: Element) => {
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
};

export interface TipTrigger {
  describedBy: string;
  onFocus: (e: FocusEvent<HTMLElement>) => void;
  onBlur: () => void;
}

export function InfoTip({
  label,
  children,
  floating = true,
  trigger,
}: {
  label: string;
  children: ReactNode;
  floating?: boolean;
  /** Render this element (for example a sort button) as the focus target instead of a transparent button. */
  trigger?: (t: TipTrigger) => ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [style, setStyle] = useState<CSSProperties | undefined>(undefined);
  const ref = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  const shown = open || hover || focus;

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setHover(false);
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const place = useCallback(() => {
    const host = (ref.current?.closest<HTMLElement>('[data-tip-host]') ?? ref.current?.parentElement)?.getBoundingClientRect();
    if (!host) return;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const width = Math.min(MAX_WIDTH, Math.max(vw - 2 * GAP, 160));
    const left = Math.max(Math.min(host.left + host.width / 2 - width / 2, vw - width - GAP), GAP);
    const height = pop.current?.offsetHeight ?? 0;
    const below = host.bottom + GAP;
    const top = below + height > vh - GAP && host.top - GAP - height >= GAP ? host.top - GAP - height : below;
    setStyle({ top, left, width });
  }, []);

  // The tip opens while the mouse is anywhere over the element it explains: the nearest ancestor
  // marked `data-tip-host`, else the parent (a table heading, a fact's term).
  useEffect(() => {
    const el = ref.current;
    const host = el ? (el.closest<HTMLElement>('[data-tip-host]') ?? el.parentElement) : null;
    if (!host) return;
    const enter = () => setHover(true);
    const leave = () => setHover(false);
    host.addEventListener('mouseenter', enter);
    host.addEventListener('mouseleave', leave);
    return () => {
      host.removeEventListener('mouseenter', enter);
      host.removeEventListener('mouseleave', leave);
    };
  }, []);

  useLayoutEffect(() => {
    if (!floating || !shown) return;
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [floating, shown, place]);

  const cls = ['infotip', shown ? 'infotip--open' : '', floating ? 'infotip--floating' : '', floating && shown && style ? 'infotip--placed' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <span className={cls} ref={ref}>
      {trigger ? (
        trigger({ describedBy: id, onFocus: (e) => setFocus(focusVisible(e.currentTarget)), onBlur: () => setFocus(false) })
      ) : (
        <button
          ref={btn}
          type="button"
          className="infotip__btn"
          aria-label={`About ${label}`}
          aria-describedby={id}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          onFocus={(e) => setFocus(focusVisible(e.currentTarget))}
          onBlur={() => setFocus(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              setFocus(false);
              setHover(false);
            }
          }}
        />
      )}
      <span role="tooltip" id={id} className="infotip__pop" ref={pop} style={floating ? style : undefined}>
        {children}
      </span>
    </span>
  );
}

/** A table column heading with an explanation (floating: tables scroll sideways on phones). */
export function ColumnHeader({
  label,
  info,
  className,
  sort,
  onSort,
  children,
}: {
  label: string;
  info?: ReactNode;
  className?: string;
  sort?: 'ascending' | 'descending' | undefined;
  /** A sortable heading: its sort button carries the description (no second button over it). */
  onSort?: () => void;
  children?: ReactNode;
}) {
  if (onSort)
    return (
      <th scope="col" className={className} aria-sort={sort} data-tip-host>
        {info ? (
          <InfoTip
            label={label}
            trigger={(t) => (
              <button type="button" className="sort" onClick={onSort} aria-describedby={t.describedBy} onFocus={t.onFocus} onBlur={t.onBlur}>
                {label}
              </button>
            )}
          >
            {info}
          </InfoTip>
        ) : (
          <button type="button" className="sort" onClick={onSort}>
            {label}
          </button>
        )}
      </th>
    );
  return (
    <th scope="col" className={className} aria-sort={sort} aria-label={info ? label : undefined} data-tip-host>
      {children ?? label}
      {info ? <InfoTip label={label}>{info}</InfoTip> : null}
    </th>
  );
}

/** A term (in a list of facts, or inline words) with an explanation. */
export function Explained({ label, info, children }: { label: string; info: ReactNode; children: ReactNode }) {
  return (
    <span className="explained" data-tip-host>
      {children}
      <InfoTip label={label}>{info}</InfoTip>
    </span>
  );
}
