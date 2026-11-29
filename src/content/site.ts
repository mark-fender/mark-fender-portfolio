import { cache } from 'react';
import { z } from 'zod';
import type { Localized } from '@/lib/i18n';
import { entry, fetchSingle, localized, media, shared, text, type Media } from './cms';

// Who the site is for. It stays in code: static metadata and the site URL are read where nothing
// can wait for the CMS. Everything else about the profile is edited in Strapi.
export const site = {
  name: 'Marek Lipčák',
  // Footer wordmark: the handle, so the name isn't repeated once more at the foot of the page.
  wordmark: 'markfender',
  url: 'https://www.markfender.dev/',
  role: 'Frontend Software Engineer',
} as const;

// Each label needs an icon in features/contact/icons.ts; the CMS offers the same three.
export const socialLabels = ['LinkedIn', 'GitHub', 'Instagram'] as const;
export type SocialLabel = (typeof socialLabels)[number];
export type Social = { label: SocialLabel; href: string };

export type Profile = {
  city: string;
  country: string;
  timeZone: string;
  headline: Localized;
  intro: Localized;
  // Page description and share card. Keep it to one sentence without numbers that go stale.
  description: Localized;
  stack: readonly string[];
  xpYears: number;
  portrait: Media;
  socials: readonly Social[];
};

const isTimeZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

const schema = entry.extend({
  city: text,
  country: z.string().regex(/^[A-Z]{2}$/, 'a two-letter country code'),
  timeZone: text.refine(isTimeZone, 'an IANA time zone, like Europe/Bratislava'),
  headline: text,
  intro: text,
  description: text,
  stack: z.array(text).min(1),
  xpYears: z.number().int().nonnegative(),
  portrait: media,
  socials: z.array(
    z.object({
      label: z.enum(socialLabels),
      // ASCII only: the links go into JSON-LD and headers as they are.
      href: z.string().regex(/^https:\/\/[\x21-\x7e]+$/, 'an https URL in ASCII'),
    }),
  ),
});

export const getProfile = cache(async (): Promise<Profile> => {
  const profile = await fetchSingle('site-profile', schema);
  const { city, country, timeZone, stack, xpYears, portrait, socials } = shared(profile);
  return {
    city,
    country,
    timeZone,
    headline: localized(profile, (p) => p.headline),
    intro: localized(profile, (p) => p.intro),
    description: localized(profile, (p) => p.description),
    stack,
    xpYears,
    portrait,
    socials: socials.map(({ label, href }) => ({ label, href })),
  };
});
