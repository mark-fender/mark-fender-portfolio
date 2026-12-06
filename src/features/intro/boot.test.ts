import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INTRO_CLEANUP_MS,
  INTRO_HANDOFF_MS,
  INTRO_HERO_DELAY_MS,
  INTRO_STORAGE_KEY,
  introBoot,
  introBootScript,
} from './boot';

const boot = () =>
  introBoot(INTRO_STORAGE_KEY, INTRO_CLEANUP_MS, INTRO_HERO_DELAY_MS, INTRO_HANDOFF_MS);

const SKIP_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

const setup = ({
  reducedMotion = false,
  played = false,
  storageThrows = false,
}: { reducedMotion?: boolean; played?: boolean; storageThrows?: boolean } = {}) => {
  const attrs = new Map<string, string>();
  const props = new Map<string, string>();
  const listeners = new Map<string, EventListener>();
  const documentElement = {
    setAttribute: (name: string, value: string) => attrs.set(name, value),
    removeAttribute: (name: string) => attrs.delete(name),
    hasAttribute: (name: string) => attrs.has(name),
    style: {
      setProperty: (name: string, value: string) => props.set(name, value),
      removeProperty: (name: string) => props.delete(name),
    },
  };
  const storage = {
    getItem: vi.fn((key: string) => {
      if (storageThrows) throw new Error('SecurityError');
      return played && key === INTRO_STORAGE_KEY ? '1' : null;
    }),
    setItem: vi.fn(),
  };
  vi.stubGlobal('document', { documentElement });
  vi.stubGlobal('sessionStorage', storage);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' && reducedMotion,
  }));
  vi.stubGlobal('addEventListener', (type: string, fn: EventListener) => listeners.set(type, fn));
  vi.stubGlobal('removeEventListener', (type: string, fn: EventListener) => {
    if (listeners.get(type) === fn) listeners.delete(type);
  });
  return { attrs, props, listeners, storage };
};

describe('introBoot', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays on a first visit', () => {
    const { attrs, storage } = setup();
    boot();
    expect(attrs.get('data-intro')).toBe('');
    expect(storage.setItem).toHaveBeenCalledWith('intro-played', '1');
  });

  it('does not play with reduced motion', () => {
    const { attrs, storage } = setup({ reducedMotion: true });
    boot();
    expect(attrs.has('data-intro')).toBe(false);
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('does not play when already played', () => {
    const { attrs } = setup({ played: true });
    boot();
    expect(attrs.has('data-intro')).toBe(false);
  });

  it('does not play when storage throws', () => {
    const { attrs, listeners } = setup({ storageThrows: true });
    expect(() => boot()).not.toThrow();
    expect(attrs.has('data-intro')).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it('a key press skips', () => {
    const { attrs, props, listeners } = setup();
    boot();
    expect([...listeners.keys()].sort()).toEqual([...SKIP_EVENTS].sort());
    vi.advanceTimersByTime(400);
    listeners.get('keydown')!(new Event('keydown'));
    expect(attrs.get('data-intro-skip')).toBe('');
    expect(props.get('--intro-offset')).toBe('0.4s');
    expect(listeners.size).toBe(0);
  });

  it('cleans up after the intro', () => {
    const { attrs, props, listeners } = setup();
    boot();
    vi.advanceTimersByTime(300);
    listeners.get('wheel')!(new Event('wheel'));
    vi.advanceTimersByTime(INTRO_CLEANUP_MS - 300 - 1);
    expect(attrs.has('data-intro')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(attrs.has('data-intro')).toBe(false);
    expect(attrs.has('data-intro-skip')).toBe(false);
    expect(props.has('--intro-offset')).toBe(false);
  });

  it('removes the skip listeners at cleanup when nothing skipped', () => {
    const { listeners } = setup();
    boot();
    vi.advanceTimersByTime(INTRO_CLEANUP_MS);
    expect(listeners.size).toBe(0);
  });

  it('a skip after the hero has started keeps its offset', () => {
    const { props, listeners } = setup();
    boot();
    vi.advanceTimersByTime(1400);
    listeners.get('pointerdown')!(new Event('pointerdown'));
    expect(props.get('--intro-offset')).toBe('1.15s');
  });

  it('stops listening once the hand-off ends', () => {
    const { attrs, listeners } = setup();
    boot();
    vi.advanceTimersByTime(INTRO_HANDOFF_MS - 1);
    expect(listeners.size).toBe(4);
    vi.advanceTimersByTime(1);
    expect(listeners.size).toBe(0);
    expect(attrs.has('data-intro')).toBe(true);
    expect(attrs.has('data-intro-skip')).toBe(false);
  });

  it('the serialized script runs', () => {
    const { attrs } = setup();
    new Function(introBootScript)();
    expect(attrs.get('data-intro')).toBe('');
  });
});
