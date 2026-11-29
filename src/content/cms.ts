import { cache } from 'react';
import { z } from 'zod';
import { defaultLocale, locales, type Locale, type Localized } from '@/lib/i18n';
import { strapiGet } from '@/lib/strapi';
import queries from './cms-queries.json';

// Editorial content comes from Strapi (cms/ in this repo) at build time and after a publish.
// CMS_SOURCE=fixture reads the snapshot in cms-fixture.json instead, so tests and CI never depend
// on a live CMS. `npm run cms:snapshot` refreshes it from Strapi.

export const CMS_TAG = 'cms';

export type Resource = keyof typeof queries;
type Variant = Locale | 'shared';

const fromFixture = () => process.env.CMS_SOURCE === 'fixture';

const env = (name: string) => {
  const value = process.env[name];
  if (!value)
    throw new Error(
      `${name} is not set. Set it to read the CMS, or set CMS_SOURCE=fixture to read the snapshot.`,
    );
  return value;
};

// One request per resource and locale per render, however many components ask.
const load = cache(async (resource: Resource, variant: Variant): Promise<unknown> => {
  if (fromFixture()) {
    const { default: fixture } = await import('./cms-fixture.json', { with: { type: 'json' } });
    const body = (fixture as Record<string, Record<string, unknown> | undefined>)[resource]?.[
      variant
    ];
    if (body === undefined)
      throw new Error(
        `cms-fixture.json has no ${resource} (${variant}): run npm run cms:snapshot.`,
      );
    return body;
  }
  const params = [variant !== 'shared' && `locale=${variant}`, queries[resource].query]
    .filter(Boolean)
    .join('&');
  return strapiGet(params ? `${resource}?${params}` : resource, {
    baseUrl: env('STRAPI_URL'),
    token: env('STRAPI_API_TOKEN'),
    tags: [CMS_TAG],
  });
});

// Fails with every problem in the entry, each named by its path.
export const parse = <T extends z.ZodType>(schema: T, body: unknown, what: string): z.output<T> => {
  const result = schema.safeParse(body);
  if (!result.success)
    throw new Error(`The CMS ${what} is not valid:\n${z.prettifyError(result.error)}`);
  return result.data;
};

export const fail = (what: string, problems: readonly string[]) => {
  if (problems.length > 0)
    throw new Error(`The CMS ${what} breaks the content rules:\n- ${problems.join('\n- ')}`);
};

// "[Book title]": text still waiting to be written. A publish goes live without a deploy, so the
// check runs on every read rather than in a test.
export const hasPlaceholder = (value: string) => /\[[^\]]*\]/.test(value);
const filledIn = (value: string) => !hasPlaceholder(value);
const PLACEHOLDER = 'still has a [placeholder] in it';

// Text that must say something: an empty translation fails the build.
export const text = z.string().trim().min(1).refine(filledIn, PLACEHOLDER);

// Text that may be left empty, like a project's client.
export const optionalText = z.string().trim().refine(filledIn, PLACEHOLDER).nullable();

// Every Strapi document has an id shared by its translations.
export const entry = z.object({ documentId: text });
type Entry = z.ZodType<{ documentId: string }>;

// A single type answers { data: entry }.
const single = <T extends z.ZodType>(schema: T, body: unknown, what: string): z.output<T> =>
  parse(schema, parse(z.object({ data: z.unknown() }), body, what).data, what);
const collection = <T extends z.ZodType>(item: T) =>
  z.object({
    data: z.array(item),
    meta: z.object({ pagination: z.object({ total: z.number() }) }),
  });

// A single type that is not translated: one entry for every language.
export const fetchShared = async <T extends z.ZodType>(resource: Resource, schema: T) =>
  single(schema, await load(resource, 'shared'), resource);

// A translated single type, one entry per language.
export const fetchSingle = async <T extends Entry>(
  resource: Resource,
  schema: T,
): Promise<Localized<z.output<T>>> => {
  const pairs = await Promise.all(
    locales.map(
      async (locale) =>
        [locale, single(schema, await load(resource, locale), `${resource} (${locale})`)] as const,
    ),
  );
  return Object.fromEntries(pairs) as Localized<z.output<T>>;
};

// A translated collection in the default language's order, each entry with its translations.
// Every entry must exist in every language.
export const fetchCollection = async <T extends Entry>(
  resource: Resource,
  schema: T,
  name: (entry: z.output<T>) => string,
): Promise<Localized<z.output<T>>[]> => {
  const byLocale = Object.fromEntries(
    await Promise.all(
      locales.map(async (locale) => {
        const { data, meta } = parse(
          collection(schema),
          await load(resource, locale),
          `${resource} (${locale})`,
        );
        if (meta.pagination.total > data.length)
          throw new Error(
            `The CMS has ${meta.pagination.total} ${resource} in ${locale}, more than one page: raise pagination[pageSize] in cms-queries.json.`,
          );
        return [locale, data] as const;
      }),
    ),
  ) as Localized<z.output<T>[]>;

  const ids = new Set(byLocale[defaultLocale].map((e) => e.documentId));
  const problems: string[] = [];
  for (const locale of locales)
    for (const other of byLocale[locale])
      if (!ids.has(other.documentId))
        problems.push(`"${name(other)}" exists in ${locale} but not in ${defaultLocale}.`);

  const entries = byLocale[defaultLocale].flatMap((first) => {
    const translations = locales.map(
      (locale) =>
        [locale, byLocale[locale].find((e) => e.documentId === first.documentId)] as const,
    );
    const missing = translations.filter(([, t]) => !t).map(([locale]) => locale);
    if (missing.length > 0) {
      problems.push(`"${name(first)}" has no ${missing.join(', ')} translation.`);
      return [];
    }
    return [Object.fromEntries(translations) as Localized<z.output<T>>];
  });
  fail(resource, problems);
  return entries;
};

// One field of a translated entry, side by side: { en, sk }.
export const localized = <T>(entry: Localized<T>, field: (value: T) => string): Localized =>
  Object.fromEntries(locales.map((locale) => [locale, field(entry[locale])])) as Localized;

// The fields that are not translated are the same in every language; take them from the default.
export const shared = <T>(entry: Localized<T>): T => entry[defaultLocale];
