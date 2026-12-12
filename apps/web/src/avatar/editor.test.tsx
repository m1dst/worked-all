/** 027 T022 (US3; FR-005, FR-006): the photo editor's controls, and what you see is what is saved. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AvatarEditor } from './AvatarEditor.js';
import type { Draw } from './encode.js';

const { saved } = vi.hoisted(() => ({ saved: [] as Draw[] }));
vi.mock('./encode.js', () => ({
  renditions: vi.fn(async (draw: Draw) => {
    saved.push(draw);
    return { type: 'image/webp', large: 'data:image/webp;base64,AA==', small: 'data:image/webp;base64,AA==' };
  }),
}));

type Op = [string, ...number[]];
/** A 2D context that records the frame's drawing operations; `clearRect` starts a new drawing. */
function recorder(onClear: (ops: Op[]) => void = () => {}) {
  const ops: Op[] = [];
  const ctx = {
    save: () => {},
    restore: () => {},
    clearRect: () => {
      ops.length = 0;
      onClear(ops);
    },
    set imageSmoothingQuality(_: string) {},
    translate: (x: number, y: number) => ops.push(['translate', x, y]),
    rotate: (a: number) => ops.push(['rotate', a]),
    drawImage: (_p: unknown, ...n: number[]) => ops.push(['drawImage', ...n]),
  };
  return { ops, ctx: ctx as unknown as CanvasRenderingContext2D };
}

/** Each canvas's latest drawing, by its size. */
let drawn: Map<number, Op[]>;
const original = { getContext: HTMLCanvasElement.prototype.getContext, rect: HTMLElement.prototype.getBoundingClientRect };
beforeEach(() => {
  drawn = new Map();
  saved.length = 0;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    const size = this.width;
    return recorder((ops) => drawn.set(size, ops)).ctx;
  } as unknown as HTMLCanvasElement['getContext'];
  HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 320, height: 320, right: 320, bottom: 320, x: 0, y: 0, toJSON: () => ({}) });
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = original.getContext;
  HTMLElement.prototype.getBoundingClientRect = original.rect;
  vi.restoreAllMocks();
});

const picture = { width: 1600, height: 900 } as unknown as ImageBitmap;
const translate = (size: number) =>
  drawn
    .get(size)!
    .find((o) => o[0] === 'translate')!
    .slice(1) as number[];
const angle = (size: number) => drawn.get(size)!.find((o) => o[0] === 'rotate')![1];

function setup(onSave = vi.fn(async () => {})) {
  const onCancel = vi.fn();
  const onError = vi.fn();
  render(<AvatarEditor picture={picture} onSave={onSave} onCancel={onCancel} onError={onError} />);
  return { onSave, onCancel, onError, frame: screen.getByRole('group', { name: 'Photo frame' }) };
}

describe('AvatarEditor', () => {
  it('labels every control and shows both previews, centred to begin with', () => {
    const { frame } = setup();
    expect(frame.tabIndex).toBe(0);
    expect(frame.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Zoom' })).toBeTruthy();
    for (const name of ['Turn', 'Reset', 'Save photo', 'Cancel']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'As on your entrant page' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'As beside your callsign' })).toBeTruthy();
    expect(translate(256)).toEqual([128, 128]);
    expect(translate(64)).toEqual([32, 32]);
  });

  it('moves with the arrow keys and zooms with + and −, announcing the zoom', async () => {
    const user = userEvent.setup();
    const { frame } = setup();
    frame.focus();
    await user.keyboard('{ArrowRight}');
    expect(translate(256)[0]).toBeCloseTo(128 + 0.02 * 256);
    await user.keyboard('+');
    expect(screen.getByRole('status').textContent).toBe('Zoom 110%.');
    await user.keyboard('-');
    expect(screen.getByRole('status').textContent).toBe('Zoom 100%.');
    await user.keyboard('{ArrowUp}');
    expect(translate(256)[1]).toBe(128);
  });

  it('turns with the button and R, and Reset puts it back', async () => {
    const user = userEvent.setup();
    const { frame } = setup();
    await user.click(screen.getByRole('button', { name: 'Turn' }));
    expect(angle(256)).toBeCloseTo(Math.PI / 2);
    expect(screen.getByRole('status').textContent).toBe('Turned a quarter to the right (90°).');
    frame.focus();
    await user.keyboard('r');
    expect(angle(64)).toBeCloseTo(Math.PI);
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(angle(256)).toBe(0);
    expect(screen.getByRole('status').textContent).toMatch(/centred and unturned/);
  });

  it('zooms with the slider and moves by dragging', () => {
    const { frame } = setup();
    fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '2' } });
    expect(screen.getByRole('slider', { name: 'Zoom' }).getAttribute('aria-valuetext')).toBe('200%');
    const d0 = drawn.get(256)!.find((o) => o[0] === 'drawImage')!;
    expect(d0[4]).toBeCloseTo(512);
    fireEvent.pointerDown(frame, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(frame, { pointerId: 1, clientX: 132, clientY: 116 });
    fireEvent.pointerUp(frame, { pointerId: 1 });
    expect(translate(256)[0]).toBeCloseTo(128 + (32 / 320) * 256);
    expect(translate(256)[1]).toBeCloseTo(128 + (16 / 320) * 256);
  });

  it('saves exactly the framing shown in the previews', async () => {
    const user = userEvent.setup();
    const { frame, onSave } = setup();
    frame.focus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}+r');
    await user.click(screen.getByRole('button', { name: 'Save photo' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    for (const size of [256, 64]) {
      const r = recorder();
      saved[0]!(r.ctx, size);
      expect(r.ops).toEqual(drawn.get(size));
    }
  });

  it('passes failures to the page and lets Cancel close', async () => {
    const user = userEvent.setup();
    const { onError, onCancel } = setup(vi.fn(async () => Promise.reject(new Error('nope'))));
    await user.click(screen.getByRole('button', { name: 'Save photo' }));
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'nope' }));
    await act(async () => {});
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
