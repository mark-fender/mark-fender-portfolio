import type { Locale } from '@/lib/i18n';

// en-GB for a 24-hour clock in English: "14:05 CET". Slovak: "14:05 SEČ".
const clockLocale: Record<Locale, string> = { en: 'en-GB', sk: 'sk-SK' };

const clockFormat = (timeZone: string, locale: Locale) =>
  new Intl.DateTimeFormat(clockLocale[locale], {
    hour: '2-digit',
    minute: '2-digit',
    // h23, not hour12: false, which some engines render as "24:05" just after midnight.
    hourCycle: 'h23',
    timeZone,
    timeZoneName: 'short',
  });

export function formatClock(date: Date, timeZone: string, locale: Locale = 'en'): string {
  return clockFormat(timeZone, locale).format(date);
}

export type ClockParts = { digits: [number, number, number, number]; zone: string };

// HH:MM as four digits for the rolling clock, plus the short zone name beside them.
export function clockParts(date: Date, timeZone: string, locale: Locale = 'en'): ClockParts {
  const parts = clockFormat(timeZone, locale).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  const [h1, h2, m1, m2] = [...`${part('hour')}${part('minute')}`].map(Number);
  return { digits: [h1!, h2!, m1!, m2!], zone: part('timeZoneName') };
}
