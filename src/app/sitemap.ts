import type { MetadataRoute } from 'next';
import { localeUrls } from './siteUrl';

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = localeUrls();
  return Object.values(languages).map((url) => ({
    url,
    lastModified: new Date(),
    alternates: { languages },
  }));
}
