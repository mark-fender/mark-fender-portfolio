// Seeds an empty Strapi with the site's content from seed/content.json, in English and Slovak.
//
//   STRAPI_URL=http://localhost:1337 STRAPI_SEED_TOKEN=<full-access token> npm run seed
//
// The token needs full access (Settings → API Tokens) and is only used here; the site reads with a
// read-only token. Seeding refuses to run against a Strapi that already has projects.
import { readFile } from 'node:fs/promises';

const root = new URL('../seed/', import.meta.url);
const url = process.env.STRAPI_URL?.replace(/\/+$/, '');
const token = process.env.STRAPI_SEED_TOKEN;
if (!url || !token) {
  console.error('Set STRAPI_URL and STRAPI_SEED_TOKEN.');
  process.exit(1);
}

const api = async (method, path, body) => {
  const res = await fetch(`${url}/api/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
};

const content = JSON.parse(await readFile(new URL('content.json', root), 'utf8'));

const existing = await api('GET', 'projects?locale=en&pagination[pageSize]=1');
if (existing.meta.pagination.total > 0) {
  console.error('Strapi already has projects. Seed an empty instance only.');
  process.exit(1);
}

// Splits { en, sk } values into one object per locale; other values are shared by both.
const isLocalized = (v) =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).join() === 'en,sk';
const pick = (value, locale) => {
  if (isLocalized(value)) return value[locale];
  if (Array.isArray(value)) return value.map((v) => pick(v, locale));
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pick(v, locale)]));
  return value;
};

// Creates the English entry, then the Slovak localization of the same document.
const createCollection = async (type, entry) => {
  const { data } = await api('POST', `${type}?locale=en`, { data: pick(entry, 'en') });
  await api('PUT', `${type}/${data.documentId}?locale=sk`, { data: pick(entry, 'sk') });
};
const putSingle = async (type, entry, locales = ['en', 'sk']) => {
  for (const locale of locales)
    await api('PUT', `${type}?locale=${locale}`, { data: pick(entry, locale) });
};

await putSingle('site-profile', content.site);

for (const role of content.roles)
  await createCollection('roles', {
    ...role,
    points: role.points.map((text) => ({ text })),
  });

for (const project of content.projects) await createCollection('projects', project);
for (const group of content.skillGroups) await createCollection('skill-groups', group);

await putSingle('off-the-clock', content.offTheClock);

await api('PUT', 'travel', { data: content.travel });

console.log(
  `Seeded ${content.roles.length} roles, ${content.projects.length} projects and ` +
    `${content.skillGroups.length} skill groups, in en and sk.`,
);
