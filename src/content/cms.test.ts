import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { strapiGet } from '@/lib/strapi';
import { entry, fetchCollection, fetchShared, fetchSingle, media, parse, text } from './cms';

vi.mock('@/lib/strapi', () => ({ strapiGet: vi.fn() }));
const get = vi.mocked(strapiGet);

// Answers each request by its locale, like Strapi does.
const respond = (byLocale: Record<string, unknown>) =>
  get.mockImplementation(async (path) => {
    const locale = /locale=(\w+)/.exec(path)?.[1] ?? 'shared';
    return byLocale[locale];
  });

const list = (...data: unknown[]) => ({ data, meta: { pagination: { total: data.length } } });
const schema = entry.extend({ name: text });

describe('reading Strapi', () => {
  beforeEach(() => {
    vi.stubEnv('CMS_SOURCE', '');
    vi.stubEnv('STRAPI_URL', 'https://cms.example.com');
    vi.stubEnv('STRAPI_API_TOKEN', 'read-token');
    get.mockReset();
  });

  it('asks for each locale with the query from cms-queries.json, tagged for revalidation', async () => {
    respond({ en: list(), sk: list() });
    await fetchCollection('projects', schema, (p) => p.name);
    expect(get).toHaveBeenCalledWith('projects?locale=en&sort=order:asc&pagination[pageSize]=100', {
      baseUrl: 'https://cms.example.com',
      token: 'read-token',
      tags: ['cms'],
    });
    expect(get).toHaveBeenCalledWith(
      'projects?locale=sk&sort=order:asc&pagination[pageSize]=100',
      expect.anything(),
    );
  });

  it('pairs each entry with its translation, in the default language’s order', async () => {
    respond({
      en: list({ documentId: 'a', name: 'One' }, { documentId: 'b', name: 'Two' }),
      sk: list({ documentId: 'b', name: 'Dva' }, { documentId: 'a', name: 'Jeden' }),
    });
    await expect(fetchCollection('projects', schema, (p) => p.name)).resolves.toEqual([
      { en: { documentId: 'a', name: 'One' }, sk: { documentId: 'a', name: 'Jeden' } },
      { en: { documentId: 'b', name: 'Two' }, sk: { documentId: 'b', name: 'Dva' } },
    ]);
  });

  it('names entries that are missing a translation', async () => {
    respond({
      en: list({ documentId: 'a', name: 'One' }),
      sk: list({ documentId: 'c', name: 'Tri' }),
    });
    await expect(fetchCollection('projects', schema, (p) => p.name)).rejects.toThrow(
      'The CMS projects breaks the content rules:\n- "Tri" exists in sk but not in en.\n- "One" has no sk translation.',
    );
  });

  it('refuses a collection longer than one page', async () => {
    respond({
      en: { data: [], meta: { pagination: { total: 101 } } },
      sk: list(),
    });
    await expect(fetchCollection('roles', schema, (r) => r.name)).rejects.toThrow(
      'The CMS has 101 roles in en, more than one page',
    );
  });

  it('reads a translated single type in each language', async () => {
    respond({
      en: { data: { documentId: 'x', name: 'Hello' } },
      sk: { data: { documentId: 'x', name: 'Ahoj' } },
    });
    await expect(fetchSingle('site-profile', schema)).resolves.toEqual({
      en: { documentId: 'x', name: 'Hello' },
      sk: { documentId: 'x', name: 'Ahoj' },
    });
  });

  it('reads an untranslated single type once, without a locale', async () => {
    respond({ shared: { data: { visited: ['SK'] } } });
    await expect(
      fetchShared('travel', z.object({ visited: z.array(z.string()) })),
    ).resolves.toEqual({ visited: ['SK'] });
    expect(get).toHaveBeenCalledWith('travel', expect.anything());
  });

  it('says which field is wrong, and where', async () => {
    respond({
      en: { data: { documentId: 'x', name: '  ' } },
      sk: { data: { documentId: 'x', name: 'Ahoj' } },
    });
    await expect(fetchSingle('site-profile', schema)).rejects.toThrow(
      /The CMS site-profile \(en\) is not valid:\n.*\n.*at name/,
    );
  });

  it('makes local uploads absolute and leaves R2 URLs alone', () => {
    const image = (url: string) => parse(media, { url, width: 4, height: 3 }, 'image');
    expect(image('/uploads/a.jpg')).toEqual({
      src: 'https://cms.example.com/uploads/a.jpg',
      width: 4,
      height: 3,
    });
    expect(image('https://media.example.com/a.jpg').src).toBe('https://media.example.com/a.jpg');
  });

  it('explains a missing setting', async () => {
    vi.stubEnv('STRAPI_API_TOKEN', '');
    await expect(fetchShared('travel', z.object({}))).rejects.toThrow(
      'STRAPI_API_TOKEN is not set. Set it to read the CMS, or set CMS_SOURCE=fixture',
    );
  });
});

describe('reading the fixture', () => {
  it('leaves fixture media in public/', () => {
    expect(parse(media, { url: '/assets/cms/a.jpg', width: 1, height: 1 }, 'image').src).toBe(
      '/assets/cms/a.jpg',
    );
  });

  it('names a resource the snapshot lacks', async () => {
    await expect(fetchSingle('travel', schema)).rejects.toThrow(
      'cms-fixture.json has no travel (en): run npm run cms:snapshot.',
    );
  });
});
