'use client';
import { useState, useSyncExternalStore } from 'react';
import type { Locale } from '@/lib/i18n';
import { clockParts, formatClock } from '@/lib/time';
import { cn } from '@/lib/utils';

const MINUTE_MS = 60_000;
// Two runs of 0–9: a digit that wraps (9→0, 59→00) rolls on into the second run instead of
// back through every digit, then snaps to the same digit in the first run.
const DIGITS = Array.from({ length: 20 }, (_, i) => i % 10);

// One timer for every clock on the page, set to each minute boundary, so they all change together.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
const schedule = () => {
  timer = setTimeout(
    () => {
      listeners.forEach((notify) => notify());
      schedule();
    },
    MINUTE_MS - (Date.now() % MINUTE_MS),
  );
};
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  if (listeners.size === 1) schedule();
  return () => {
    listeners.delete(notify);
    if (!listeners.size) clearTimeout(timer);
  };
};
const currentMinute = () => Math.floor(Date.now() / MINUTE_MS);

// A column of digits clipped to one line; only a digit that changes moves.
const Digit = ({ value }: { value: number }) => {
  // The row in the column; `snap` moves to it without a transition.
  const [at, setAt] = useState({ row: value, snap: false });
  const shown = at.row % 10;
  if (value !== shown) setAt({ row: value < shown ? value + 10 : value, snap: false });
  return (
    <span className='inline-block h-[1lh] overflow-hidden align-top'>
      <span
        onTransitionEnd={() => at.row >= 10 && setAt({ row: at.row - 10, snap: true })}
        className={cn(
          'flex flex-col',
          !at.snap && 'transition-transform duration-520 ease-out-strong',
        )}
        style={{ transform: `translateY(${-at.row * 5}%)` }}>
        {DIGITS.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </span>
    </span>
  );
};

const LocalTime = ({ timeZone, locale }: { timeZone: string; locale: Locale }) => {
  const minute = useSyncExternalStore(subscribe, currentMinute, () => null);
  // The server can't know the visitor's time. The columns mount fresh on the client, so the
  // first real time shows without a roll; later changes transition.
  if (minute === null) return <time className='tabular-nums'>--:--</time>;
  const date = new Date(minute * MINUTE_MS);
  const {
    digits: [h1, h2, m1, m2],
    zone,
  } = clockParts(date, timeZone, locale);
  return (
    <time className='tabular-nums'>
      {/* Read once in place; not a live region, which would speak every minute. */}
      <span className='sr-only'>{formatClock(date, timeZone, locale)}</span>
      <span aria-hidden className='whitespace-nowrap'>
        <Digit value={h1} />
        <Digit value={h2} />:
        <Digit value={m1} />
        <Digit value={m2} /> {zone}
      </span>
    </time>
  );
};
export default LocalTime;
