// Saves Strapi's answers to the site's queries in src/content/cms-fixture.json. With
// CMS_SOURCE=fixture the site reads that file instead of Strapi, so tests and CI run offline.
// Run with `npm run cms:snapshot` (reads STRAPI_URL and STRAPI_API_TOKEN from .env.local).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';

const root = new URL('../', import.meta.url);
const OUT = fileURLToPath(new URL('src/content/cms-fixture.json', root));
const LOCALES = ['en', 'sk'];
// Bookkeeping that changes on every save and that the site never reads.
const VOLATILE = new Set(['id', 'createdAt', 'updatedAt', 'publishedAt']);

const url = process.env.STRAPI_URL?.replace(/\/+$/, '');
const token = process.env.STRAPI_API_TOKEN;
if (!url || !token) {
  console.error('Set STRAPI_URL and STRAPI_API_TOKEN (a read-only token).');
  process.exit(1);
}

const queries = JSON.parse(readFileSync(new URL('src/content/cms-queries.json', root), 'utf8'));

const clean = (value) => {
  if (Array.isArray(value)) return value.map(clean);
  if (value === null || typeof value !== 'object') return value;
  const out = {};
  for (const [key, v] of Object.entries(value)) if (!VOLATILE.has(key)) out[key] = clean(v);
  return out;
};

const get = async (path) => {
  const res = await fetch(`${url}/api/${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`GET /api/${path}: ${res.status}`);
  return clean(await res.json());
};

const fixture = {};
for (const [resource, { localized, query }] of Object.entries(queries)) {
  fixture[resource] = {};
  for (const variant of localized ? LOCALES : ['shared']) {
    const params = [localized && `locale=${variant}`, query].filter(Boolean).join('&');
    fixture[resource][variant] = await get(params ? `${resource}?${params}` : resource);
  }
}

const options = { ...(await resolveConfig(OUT)), filepath: OUT };
writeFileSync(OUT, await format(JSON.stringify(fixture), options));
process.stdout.write(
  `Saved ${Object.keys(fixture).length} resources to src/content/cms-fixture.json.\n`,
);
