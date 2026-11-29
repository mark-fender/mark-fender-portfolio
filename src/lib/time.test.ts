import { describe, expect, it } from 'vitest';
import type { Locale } from '@/lib/i18n';
import { clockParts, formatClock } from '@/lib/time';

describe('formatClock', () => {
  it('formats HH:MM with the short zone name', () => {
    expect(formatClock(new Date('2026-11-08T13:05:00Z'), 'Europe/Bratislava')).toBe('14:05 CET');
    expect(formatClock(new Date('2026-07-01T13:05:00Z'), 'Europe/Bratislava')).toBe('15:05 CEST');
  });

  it('names the zone in Slovak on the Slovak page', () => {
    expect(formatClock(new Date('2026-11-08T13:05:00Z'), 'Europe/Bratislava', 'sk')).toBe(
      '14:05 SEČ',
    );
  });
});

describe('clockParts', () => {
  const at = (iso: string, locale: Locale = 'en') =>
    clockParts(new Date(iso), 'Europe/Bratislava', locale);

  it('splits Bratislava winter time (CET) into digits', () => {
    expect(at('2026-11-08T09:59:00Z')).toEqual({ digits: [1, 0, 5, 9], zone: 'CET' });
  });

  it('splits Bratislava summer time (CEST) into digits', () => {
    expect(at('2026-07-01T13:05:00Z')).toEqual({ digits: [1, 5, 0, 5], zone: 'CEST' });
  });

  it('keeps the zone of Bratislava whatever zone the visitor is in', () => {
    // 23:30 UTC is already the next day in Bratislava.
    expect(at('2026-11-08T23:30:00Z').digits).toEqual([0, 0, 3, 0]);
  });

  it('shows midnight as 00, never 24', () => {
    expect(at('2026-11-08T23:00:00Z').digits).toEqual([0, 0, 0, 0]);
  });

  it('names the zone in Slovak', () => {
    expect(at('2026-07-01T13:05:00Z', 'sk')).toEqual({ digits: [1, 5, 0, 5], zone: 'SELČ' });
  });
});
