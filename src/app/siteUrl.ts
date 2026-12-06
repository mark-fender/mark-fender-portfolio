import { localePath, locales, type Localized } from '@/lib/i18n';
import { site } from '@/content/site';

// `||`, not `??`: an empty NEXT_PUBLIC_SITE_URL falls back too.
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || site.url;

export const absoluteUrl = (path: string) => new URL(path, siteUrl).href;

export const localeUrls = () =>
  Object.fromEntries(locales.map((l) => [l, absoluteUrl(localePath(l))])) as Localized;
