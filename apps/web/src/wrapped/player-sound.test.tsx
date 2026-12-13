/** 033 T020 (contracts/ui.md "Sound button", "Music behaviour"): the Music button and when the player starts and stops the music. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberYear } from '@worked-all/rules-engine';
import { RouterProvider } from '@sdarc/radio-kit/web';
import { cardsFor } from './cards.js';
import { Player } from './Player.js';
import type { Sound, SoundState } from './sound.js';

const MEMBER: MemberYear = {
  v: 1,
  callsign: 'G4TST',
  contacts: 1234,
  big: { lastYear: 1000, percentile: 70 },
  rhythm: { months: [10, 20, 300, 40, 50, 60, 70, 80, 90, 100, 200, 214], top: 3 },
  personality: { id: 'all-rounder' },
  lines: {},
};
const DATA = { year: 2026, period: { from: 1767225600, to: 1798761600 }, club: { name: 'Test Club' }, avatar: null };
const MUSIC = { url: '/api/v1/wrapped/music?v=1', title: 'Test Tune', artist: 'Test Band', licence: 'Test Licence' };

/** A sound whose state the test sets, recording what the player asks of it. */
function fakeSound(initial: SoundState = 'idle') {
  let state = initial;
  const subs = new Set<(s: SoundState) => void>();
  const calls: string[] = [];
  const sound: Sound = {
    get state() {
      return state;
    },
    subscribe: (fn) => (subs.add(fn), () => subs.delete(fn)),
    gesture: () => calls.push('gesture'),
    toggle: () => calls.push('toggle'),
    lastCard: () => calls.push('lastCard'),
    dispose: () => calls.push('dispose'),
  };
  const become = (s: SoundState) =>
    act(() => {
      state = s;
      for (const fn of subs) fn(s);
    });
  return { sound, calls, become };
}

function show(music: typeof MUSIC | null, f = fakeSound()) {
  const made = vi.fn(() => f.sound);
  const r = render(
    <RouterProvider>
      <Player label="The story" cards={cardsFor(MEMBER, DATA)} music={music} makeSound={made} />
    </RouterProvider>,
  );
  return { ...f, made, root: screen.getByRole('region', { name: 'The story' }), unmount: r.unmount };
}
const button = () => screen.getByRole('button', { name: /^Music/ });

describe('the Music button', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })));
  afterEach(() => vi.unstubAllGlobals());

  it('is not there, and no sound is made, when the installation has no music', () => {
    const { made } = show(null);
    expect(screen.queryByRole('button', { name: /^Music/ })).toBeNull();
    expect(made).not.toHaveBeenCalled();
  });

  it('says the music is on, pressed, in the bar above the card', () => {
    const { root } = show(MUSIC);
    expect(button().textContent).toBe('Music on');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(button().closest('.wrap-bar-top')).not.toBeNull();
    expect(root.getAttribute('data-sound')).toBe('idle');
  });

  it('shows each state in words', () => {
    const f = show(MUSIC);
    f.become('off');
    expect(button().textContent).toBe('Music off');
    expect(button().getAttribute('aria-pressed')).toBe('false');
    f.become('loading');
    expect(button().textContent).toBe('Music loading…');
    f.become('playing');
    expect(button().textContent).toBe('Music on');
    expect(f.root.getAttribute('data-sound')).toBe('playing');
    f.become('ended');
    expect(button().textContent).toBe('Music off');
    f.become('error');
    expect(button().textContent).toBe('Music unavailable');
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(button().hasAttribute('disabled')).toBe(false);
  });

  it('the first key press or click in the story starts the music; Escape and Shift do not', () => {
    const f = show(MUSIC);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Shift' });
    expect(f.calls).toEqual([]);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(f.calls).toEqual(['gesture']);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(f.calls).toEqual(['gesture', 'gesture']);
  });

  it('a click outside the story is not a gesture', () => {
    const f = show(MUSIC);
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    fireEvent.click(outside);
    fireEvent.pointerUp(outside);
    expect(f.calls).toEqual([]);
    outside.remove();
  });

  it('the button toggles the music, and is not itself a gesture; Space on it doesn’t Play', () => {
    const f = show(MUSIC);
    fireEvent.click(button());
    expect(f.calls).toEqual(['toggle']);
    fireEvent.keyDown(button(), { key: ' ' });
    expect(screen.getByRole('button', { name: 'Play' })).toBeDefined();
  });

  it('the last card fades the music out; leaving lets it go', () => {
    const f = show(MUSIC);
    fireEvent.keyDown(document.body, { key: 'End' });
    expect(f.calls).toContain('lastCard');
    f.unmount();
    expect(f.calls.at(-1)).toBe('dispose');
  });
});
