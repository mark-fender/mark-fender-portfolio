export const INTRO_STORAGE_KEY = 'intro-played';
// Every entrance that waits on --intro-offset has finished by then (the last contour draw ends at ~4.8 s).
export const INTRO_CLEANUP_MS = 5000;
// Mirror tokens.css: --intro-hero-delay, and --intro-exit-delay + --intro-exit (overlay gone).
export const INTRO_HERO_DELAY_MS = 1150;
export const INTRO_HANDOFF_MS = 1650;

// Runs as a blocking script in <head>, before first paint: it decides whether the intro plays and
// marks <html> with data-intro. Serialized with toString(), so it must not use imports or outer
// variables, and only syntax every supported browser parses.
export function introBoot(
  key: string,
  cleanupMs: number,
  heroDelayMs: number,
  handoffMs: number,
): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    // Storage blocked: never risk replaying the intro on every load.
    return;
  }
  const root = document.documentElement;
  const start = performance.now();
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  const stopListening = () => {
    events.forEach((type) => removeEventListener(type, skip, true));
  };
  // The hero entrance waits on --intro-offset; a skip moves its start to now. Never later than
  // its planned start: an entrance already under way would rewind to its first frame.
  function skip() {
    stopListening();
    const elapsed = Math.min(performance.now() - start, heroDelayMs);
    const seconds = Math.round(elapsed / 10) / 100;
    root.style.setProperty('--intro-offset', `${seconds}s`);
    root.setAttribute('data-intro-skip', '');
  }
  events.forEach((type) => addEventListener(type, skip, { capture: true, passive: true }));
  root.setAttribute('data-intro', '');
  // Once the overlay is gone there is nothing left to skip.
  setTimeout(stopListening, handoffMs);
  setTimeout(() => {
    stopListening();
    root.removeAttribute('data-intro');
    root.removeAttribute('data-intro-skip');
    root.style.removeProperty('--intro-offset');
  }, cleanupMs);
}

export const introBootScript = `(${introBoot.toString()})(${JSON.stringify(INTRO_STORAGE_KEY)},${INTRO_CLEANUP_MS},${INTRO_HERO_DELAY_MS},${INTRO_HANDOFF_MS})`;
