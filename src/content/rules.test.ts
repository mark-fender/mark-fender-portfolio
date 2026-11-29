import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strapiGet } from '@/lib/strapi';
import fixture from './cms-fixture.json';
import { getRoles } from './experience';
import { getOffTheClock } from './now';
import { getProjects } from './projects';
import { getVisited } from './travel';

// What an editor can get wrong in Strapi that the schemas alone don't catch. Each case serves the
// snapshot with one thing broken.

vi.mock('@/lib/strapi', () => ({ strapiGet: vi.fn() }));

type Body = { data: unknown };
const clone = <T>(value: T): T => structuredClone(value);

const serve = (edit: (content: Record<string, Record<string, Body>>) => void) => {
  const content = clone(fixture) as unknown as Record<string, Record<string, Body>>;
  edit(content);
  vi.mocked(strapiGet).mockImplementation(async (path) => {
    const [resource] = path.split('?');
    const locale = /locale=(\w+)/.exec(path)?.[1] ?? 'shared';
    return content[resource!]![locale];
  });
};

type Row = Record<string, unknown>;
const rows = (body: Body) => body.data as Row[];

beforeEach(() => {
  vi.stubEnv('CMS_SOURCE', '');
  vi.stubEnv('STRAPI_URL', 'https://cms.example.com');
  vi.stubEnv('STRAPI_API_TOKEN', 'token');
});

describe('content rules', () => {
  it('serves the snapshot unchanged without complaint', async () => {
    serve(() => {});
    await expect(getRoles()).resolves.toHaveLength(6);
  });

  it('needs the same number of points in every language', async () => {
    serve((c) => {
      const indra = rows(c.roles!.sk!).find((r) => r.company === 'Indra Avitech')!;
      (indra.points as unknown[]).pop();
    });
    await expect(getRoles()).rejects.toThrow('Indra Avitech has 3 points in en and 2 in sk.');
  });

  it('needs a project link to have both a label and an address', async () => {
    serve((c) => {
      for (const locale of ['en', 'sk']) rows(c.projects![locale]!)[1]!.linkHref = null;
    });
    await expect(getProjects()).rejects.toThrow(
      'cat-ai-assistant: a link needs both linkLabel and linkHref.',
    );
  });

  it('needs the Now items and photos to match across languages', async () => {
    serve((c) => {
      const sk = c['off-the-clock']!.sk!.data as Row;
      (sk.items as Row[]).reverse();
      (sk.photos as unknown[]).pop();
      const en = c['off-the-clock']!.en!.data as Row;
      (en.items as Row[])[2]!.key = 'learning';
    });
    await expect(getOffTheClock()).rejects.toThrow(
      [
        'The Now items in sk (listening, reading, learning) differ from en.',
        'sk has 2 photos, en 3.',
        'The Now item learning appears more than once.',
      ].join('\n- '),
    );
  });

  it('uses a default focus when a photo has none', async () => {
    serve((c) => {
      for (const locale of ['en', 'sk'])
        ((c['off-the-clock']![locale]!.data as Row).photos as Row[])[0]!.focus = null;
    });
    expect((await getOffTheClock()).photos[0]!.focus).toBe('50% 50%');
  });

  it('lists each visited place once', async () => {
    serve((c) => {
      (c.travel!.shared!.data as { visited: string[] }).visited.push('SK');
    });
    await expect(getVisited()).rejects.toThrow('SK is listed more than once.');
  });

  it('rejects a time zone that does not exist', async () => {
    serve((c) => {
      for (const locale of ['en', 'sk'])
        (c['site-profile']![locale]!.data as Row).timeZone = 'Europe/Kosice';
    });
    const { getProfile } = await import('./site');
    await expect(getProfile()).rejects.toThrow('an IANA time zone');
  });
});
