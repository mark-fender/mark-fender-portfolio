import { cache } from 'react';
import { z } from 'zod';
import { defaultLocale, locales, type Locale, type Localized } from '@/lib/i18n';
import { entry, fail, fetchSingle, localized, shared, text } from './cms';

export const nowIds = ['learning', 'reading', 'listening'] as const;
export type NowId = (typeof nowIds)[number];

export type NowItem = { id: NowId; label: Localized; value: Localized; href?: string };

// The Now card. The photos beside it are static: see photos.ts.
export type NowCard = { items: readonly NowItem[]; updated: Localized };

const schema = entry.extend({
  items: z.array(
    z.object({
      key: z.enum(nowIds),
      label: text,
      value: text,
      href: z.url({ protocol: /^https$/ }).nullable(),
    }),
  ),
  updated: z.iso.date(),
});

// "Nov 2026" and "nov 2026": the month and year are formatted apart, since Slovak's short
// month-and-year format is "11/2026".
export const formatUpdated = (date: string, locale: Locale) => {
  const day = new Date(`${date}T00:00:00Z`);
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(day);
  return `${month} ${day.getUTCFullYear()}`;
};

export const getNowCard = cache(async (): Promise<NowCard> => {
  const card = await fetchSingle('off-the-clock', schema);
  const { items, updated } = shared(card);

  // The keys and links are taken from the default language; a translation must keep the keys.
  const problems: string[] = [];
  for (const locale of locales) {
    const keys = card[locale].items.map((i) => i.key).join(', ');
    if (keys !== items.map((i) => i.key).join(', '))
      problems.push(`The Now items in ${locale} (${keys}) differ from ${defaultLocale}.`);
  }
  const ids = items.map((i) => i.key);
  for (const id of new Set(ids.filter((k, i) => ids.indexOf(k) !== i)))
    problems.push(`The Now item ${id} appears more than once.`);
  fail('off the clock card', problems);

  return {
    items: items.map(({ key, href }, i): NowItem => ({
      id: key,
      label: localized(card, (c) => c.items[i]!.label),
      value: localized(card, (c) => c.items[i]!.value),
      ...(href && { href }),
    })),
    updated: Object.fromEntries(
      locales.map((locale) => [locale, formatUpdated(updated, locale)]),
    ) as Localized,
  };
});
