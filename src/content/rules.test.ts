import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strapiGet } from '@/lib/strapi';
import fixture from './cms-fixture.json';
import { getRoles } from './experience';
import { getNowCard } from './now';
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

  it('needs the Now items to match across languages', async () => {
    serve((c) => {
      const sk = c['off-the-clock']!.sk!.data as Row;
      (sk.items as Row[]).reverse();
      const en = c['off-the-clock']!.en!.data as Row;
      (en.items as Row[])[2]!.key = 'learning';
    });
    await expect(getNowCard()).rejects.toThrow(
      [
        'The Now items in sk (listening, reading, learning) differ from en.',
        'The Now item learning appears more than once.',
      ].join('\n- '),
    );
  });

  it('lists each visited place once', async () => {
    serve((c) => {
      (c.travel!.shared!.data as { visited: string[] }).visited.push('SK');
    });
    await expect(getVisited()).rejects.toThrow('SK is listed more than once.');
  });

  it('tells two roles at the same company apart', async () => {
    serve((c) => {
      for (const locale of ['en', 'sk']) {
        const [first, second] = rows(c.roles![locale]!);
        second!.company = first!.company;
      }
    });
    const roles = await getRoles();
    expect(roles[0]!.company).toBe(roles[1]!.company);
    expect(roles[0]!.id).not.toBe(roles[1]!.id);
  });

  it('refuses text with a [placeholder] still in it', async () => {
    serve((c) => {
      (rows(c.projects!.sk!)[0]!.summary as string) += ' [Add the client quote]';
      rows(c.projects!.en!)[1]!.client = '[Client]';
    });
    await expect(getProjects()).rejects.toThrow('still has a [placeholder] in it');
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
