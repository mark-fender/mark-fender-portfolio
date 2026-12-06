export const INTRO_STORAGE_KEY = 'intro-played';
// Every entrance that waits on --intro-offset has finished by then (the last contour draw ends at ~4.8 s).
export const INTRO_CLEANUP_MS = 5000;

// Runs as a blocking script in <head>, before first paint: it decides whether the intro plays and
// marks <html> with data-intro. Serialized with toString(), so it must not use imports or outer
// variables, and only syntax every supported browser parses.
export function introBoot(key: string, cleanupMs: number): void {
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
  // The hero entrance waits on --intro-offset; a skip moves its start to now.
  function skip() {
    stopListening();
    const seconds = Math.round((performance.now() - start) / 10) / 100;
    root.style.setProperty('--intro-offset', `${seconds}s`);
    root.setAttribute('data-intro-skip', '');
  }
  events.forEach((type) => addEventListener(type, skip, { capture: true, passive: true }));
  root.setAttribute('data-intro', '');
  setTimeout(() => {
    stopListening();
    root.removeAttribute('data-intro');
    root.removeAttribute('data-intro-skip');
    root.style.removeProperty('--intro-offset');
  }, cleanupMs);
}

export const introBootScript = `(${introBoot.toString()})(${JSON.stringify(INTRO_STORAGE_KEY)},${INTRO_CLEANUP_MS})`;
