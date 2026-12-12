/**
 * 027 T022 (US3; research R4): frame the chosen photo in the avatar's square. Drag it (mouse, pen
 * or touch; two fingers to zoom), zoom with the slider, the wheel or `+`/`-`, move it with the
 * arrow keys, turn it a quarter (button or `R`) and reset it. The viewport and both previews are
 * drawn from the same frame as the saved pictures, so what is shown is what is saved.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { renditions, type Draw, type Renditions } from './encode.js';
import { drawParams, initialFrame, MAX_ZOOM, MIN_ZOOM, move, reset, rotate, zoomAt, type Frame } from './frame.js';
import { LARGE, SMALL } from './limits.js';

type Picture = { width: number; height: number } & CanvasImageSource;

/** Draws `picture` as framed by `f`, at any size. */
export function frameDraw(picture: Picture, f: Frame): Draw {
  return (ctx, size) => {
    const d = drawParams(f, size);
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(d.cx, d.cy);
    ctx.rotate(d.angle);
    ctx.drawImage(picture, -d.dw / 2, -d.dh / 2, d.dw, d.dh);
    ctx.restore();
  };
}

function Drawing({ draw, size, className, label }: { draw: Draw; size: number; className: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    draw(ctx, size);
  }, [draw, size]);
  return label ? (
    <canvas ref={ref} width={size} height={size} className={className} role="img" aria-label={label} />
  ) : (
    <canvas ref={ref} width={size} height={size} className={className} aria-hidden="true" />
  );
}

const STEP = 0.02;
const ZOOM_STEP = 1.1;
const VIEW = 512;
const percent = (z: number) => `${Math.round(z * 100)}%`;

export function AvatarEditor({
  picture,
  onSave,
  onCancel,
  onError,
}: {
  picture: Picture;
  onSave: (r: Renditions) => Promise<void>;
  onCancel: () => void;
  onError: (e: unknown) => void;
}) {
  const id = useId();
  const [frame, setFrame] = useState<Frame>(() => initialFrame(picture.width, picture.height));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const view = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const draw = useMemo(() => frameDraw(picture, frame), [picture, frame]);

  /** A client point as square units from the viewport's centre. */
  const local = useCallback((x: number, y: number): [number, number] => {
    const r = view.current?.getBoundingClientRect();
    if (!r || !r.width) return [0, 0];
    return [(x - r.left) / r.width - 0.5, (y - r.top) / r.height - 0.5];
  }, []);
  const width = () => view.current?.getBoundingClientRect().width || 1;

  const turn = () => {
    const t = rotate(frame);
    setFrame(t);
    setStatus(`Turned a quarter to the right (${t.rotation}°).`);
  };
  const startAgain = () => {
    setFrame(reset);
    setStatus('Back to the whole photo, centred and unturned.');
  };
  const zoomBy = (k: number) => {
    const z = zoomAt(frame, frame.zoom * k);
    setFrame(z);
    setStatus(`Zoom ${percent(z.zoom)}.`);
  };

  // The wheel needs a listener that can stop the page scrolling (React's is passive).
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const [px, py] = local(e.clientX, e.clientY);
      setFrame((f) => zoomAt(f, f.zoom * Math.exp(-e.deltaY * 0.002), px, py));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [local]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const moved = (e: PointerEvent<HTMLDivElement>) => {
    const ps = pointers.current;
    const before = ps.get(e.pointerId);
    if (!before) return;
    const others = [...ps.entries()].filter(([k]) => k !== e.pointerId).map(([, p]) => p);
    const now = { x: e.clientX, y: e.clientY };
    if (others.length === 0) {
      const w = width();
      setFrame((f) => move(f, (now.x - before.x) / w, (now.y - before.y) / w));
    } else {
      const o = others[0]!;
      const d0 = Math.hypot(before.x - o.x, before.y - o.y);
      const d1 = Math.hypot(now.x - o.x, now.y - o.y);
      const [px, py] = local((now.x + o.x) / 2, (now.y + o.y) / 2);
      if (d0 > 0) setFrame((f) => zoomAt(f, (f.zoom * d1) / d0, px, py));
    }
    ps.set(e.pointerId, now);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => pointers.current.delete(e.pointerId);

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? STEP * 5 : STEP;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (m) setFrame((f) => move(f, m[0], m[1]));
    else if (e.key === '+' || e.key === '=') zoomBy(ZOOM_STEP);
    else if (e.key === '-' || e.key === '_') zoomBy(1 / ZOOM_STEP);
    else if (e.key === 'r' || e.key === 'R') turn();
    else return;
    e.preventDefault();
  };

  const save = async () => {
    setBusy(true);
    setStatus('Saving your photo…');
    try {
      await onSave(await renditions(draw));
    } catch (e) {
      setStatus('');
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="avatar-editor">
      <p id={`${id}-help`} className="field__hint">
        Drag the photo to move it, or use the arrow keys. Zoom with the slider, the mouse wheel, two fingers, or the + and − keys. R turns it.
      </p>
      <div
        ref={view}
        className="avatar-editor__frame"
        tabIndex={0}
        role="group"
        aria-label="Photo frame"
        aria-describedby={`${id}-help`}
        onPointerDown={down}
        onPointerMove={moved}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
      >
        <Drawing draw={draw} size={VIEW} className="avatar-editor__canvas" />
        <span className="avatar-editor__guide" aria-hidden="true" />
      </div>
      <div className="avatar-editor__controls">
        <label htmlFor={`${id}-zoom`}>Zoom</label>
        <input
          id={`${id}-zoom`}
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={frame.zoom}
          aria-valuetext={percent(frame.zoom)}
          onChange={(e) => setFrame((f) => zoomAt(f, Number(e.target.value)))}
        />
        <button type="button" className="btn btn--small" onClick={turn}>
          Turn
        </button>
        <button type="button" className="btn btn--small" onClick={startAgain}>
          Reset
        </button>
      </div>
      <div className="avatar-editor__previews">
        <figure className="avatar-preview">
          <Drawing draw={draw} size={LARGE.size} className="avatar-preview__large" label="As on your entrant page" />
          <figcaption>As on your entrant page</figcaption>
        </figure>
        <figure className="avatar-preview">
          <Drawing draw={draw} size={SMALL.size} className="avatar-preview__small" label="As beside your callsign" />
          <figcaption>As beside your callsign</figcaption>
        </figure>
      </div>
      <div className="row">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void save()}>
          Save photo
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p role="status" aria-live="polite" className="avatar-editor__status">
        {status}
      </p>
    </div>
  );
}
