/**
 * 027 (T019; T022 adds moving, zooming and turning): the chosen photo framed in the avatar's
 * square, previewed at both sizes exactly as it will be saved, with Save and Cancel.
 */
import { useEffect, useRef, useState } from 'react';
import { renditions, type Draw, type Renditions } from './encode.js';
import { LARGE, SMALL } from './limits.js';

/** Fills the square with the middle of the picture (the editor's starting frame). */
export function coverDraw(picture: { width: number; height: number } & CanvasImageSource): Draw {
  return (ctx, size) => {
    const s = Math.max(size / picture.width, size / picture.height);
    const w = picture.width * s;
    const h = picture.height * s;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(picture, (size - w) / 2, (size - h) / 2, w, h);
  };
}

function Preview({ draw, size, label, className }: { draw: Draw; size: number; label: string; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    draw(ctx, size);
  }, [draw, size]);
  return (
    <figure className="avatar-preview">
      <canvas ref={ref} width={size} height={size} className={className} role="img" aria-label={label} />
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export function AvatarEditor({
  picture,
  onSave,
  onCancel,
  onError,
}: {
  picture: { width: number; height: number } & CanvasImageSource;
  onSave: (r: Renditions) => Promise<void>;
  onCancel: () => void;
  onError: (e: unknown) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [draw] = useState(() => coverDraw(picture));
  const save = async () => {
    setBusy(true);
    try {
      await onSave(await renditions(draw));
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="avatar-editor">
      <div className="avatar-editor__previews">
        <Preview draw={draw} size={LARGE.size} label="As on your entrant page" className="avatar-preview__large" />
        <Preview draw={draw} size={SMALL.size} label="As beside your callsign" className="avatar-preview__small" />
      </div>
      <div className="row">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void save()}>
          Save photo
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p role="status" className="avatar-editor__status">
        {busy ? 'Saving your photo…' : ''}
      </p>
    </div>
  );
}
