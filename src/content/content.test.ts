import { existsSync } from 'node:fs';
import type { Locale, Localized } from '@/lib/i18n';
import { describe, expect, it } from 'vitest';
import { getRoles, roleProblems, type Role } from './experience';
import { navLinks, sectionLabel, sections, spyIds } from './nav';
import { formatUpdated, getNowCard } from './now';
import { photos } from './photos';
import { getProjects, projectProblems, type Project } from './projects';
import { getProfile } from './site';
import { getSkillGroups, skillProblems, type SkillGroup } from './skills';
import { getVisited } from './travel';
import { ui } from './ui';

// Vitest reads cms-fixture.json (CMS_SOURCE=fixture), a snapshot of the content in Strapi.

const both = (text: string): Localized => ({ en: text, sk: text });
const role = (company: string, from: [number, number], to: [number, number] | null): Role => ({
  company,
  title: 'Engineer',
  from: { year: from[0], month: from[1] },
  to: to && { year: to[0], month: to[1] },
  description: both('Did things.'),
});

describe('experience', () => {
  it('reads the roles oldest first, ending with the current one', async () => {
    const roles = await getRoles();
    expect(roles.map((r) => r.company)).toEqual([
      'Software AG',
      'Workflows',
      'GlobalLogic',
      'Indra Avitech',
      'Hotovo for Caterpillar',
      'NetCore',
    ]);
    expect(roles.at(-1)!.to).toBeNull();
    expect(roles[0]).toEqual({
      company: 'Software AG',
      title: 'Software Engineer',
      from: { year: 2017, month: 9 },
      to: { year: 2018, month: 9 },
      description: expect.objectContaining({ en: expect.stringContaining('part time') }),
    });
    expect(roles[3]!.points).toHaveLength(3);
    expect(roles.at(-1)!.stack).toContain('Playwright');
  });

  it('accepts roles that follow one another', () => {
    expect(roleProblems([role('A', [2017, 9], [2018, 9]), role('B', [2018, 9], null)])).toEqual([]);
  });

  it('names roles that overlap, run backwards or leave the last one closed', () => {
    expect(
      roleProblems([
        role('A', [2019, 1], [2018, 1]),
        role('B', [2017, 1], null),
        role('C', [2020, 1], [2021, 1]),
      ]),
    ).toEqual([
      'A ends before it starts.',
      'B starts before A ends.',
      'B has no end date, but C follows it.',
      'The last role needs an empty end date: it is the current one.',
    ]);
  });
});

const project = (slug: string, extra: Partial<Project> = {}): Project => ({
  slug,
  title: slug,
  domain: both('Domain'),
  summary: both(`About ${slug}.`),
  tags: [],
  ...extra,
});

describe('projects', () => {
  it('reads the projects in order, the featured one first', async () => {
    const projects = await getProjects();
    expect(projects.map((p) => p.slug)).toEqual([
      'arkmap',
      'cat-ai-assistant',
      'aixm-editor',
      'inveox-samplex',
      'nts-retail-pos',
    ]);
    expect(projects[0]!.featured).toBe(true);
    expect(projects[1]!.link).toEqual({ label: 'cat.com', href: 'https://www.cat.com' });
    expect('featured' in projects[1]!).toBe(false);
  });

  it('needs unique slugs, one featured project and every link label in every summary', () => {
    expect(projectProblems([project('a', { featured: true }), project('b')])).toEqual([]);
    expect(
      projectProblems([
        project('a'),
        project('a', { link: { label: 'example.com', href: 'https://example.com' } }),
      ]),
    ).toEqual([
      'The slug a is used more than once.',
      'Exactly one project must be featured, not 0.',
      'a: the en summary must contain the link label "example.com".',
      'a: the sk summary must contain the link label "example.com".',
    ]);
  });
});

describe('skills', () => {
  it('reads the five groups, each skill once', async () => {
    const groups = await getSkillGroups();
    expect(groups.map((g) => g.id)).toEqual([
      'languages',
      'frameworks',
      'state',
      'styling',
      'tooling',
    ]);
    expect(groups[1]).toEqual({
      id: 'frameworks',
      name: { en: 'Frameworks', sk: 'Frameworky' },
      items: ['React', 'Next.js', 'Angular'],
    });
  });

  it('needs every group once and every skill once', () => {
    const group = (id: SkillGroup['id'], items: string[]): SkillGroup => ({
      id,
      name: both(id),
      items,
    });
    expect(
      skillProblems([
        group('languages', ['TypeScript']),
        group('languages', ['TypeScript']),
        group('frameworks', ['React']),
        group('state', ['Zod']),
        group('styling', ['CSS']),
      ]),
    ).toEqual([
      'The languages group must appear once, not 2 times.',
      'The tooling group must appear once, not 0 times.',
      'TypeScript is listed more than once.',
    ]);
  });
});

describe('site profile', () => {
  it('reads the profile and links to socials over https', async () => {
    const profile = await getProfile();
    expect(profile).toMatchObject({
      city: 'Košice',
      country: 'SK',
      timeZone: 'Europe/Bratislava',
      stack: ['React', 'TypeScript', 'MobX-State-Tree'],
    });
    expect(profile.headline.sk).toBe('Tvorím zložitý softvér, ktorý sa jednoducho používa.');
    expect(profile.socials.map((s) => s.label)).toEqual(['LinkedIn', 'GitHub', 'Instagram']);
  });
});

describe('off the clock', () => {
  it('reads the Now items in both languages', async () => {
    const card = await getNowCard();
    expect(card.items.map((i) => i.id)).toEqual(['learning', 'reading', 'listening']);
    expect(card.items[1]!.href).toMatch(/^https:\/\/www\.goodreads\.com\//);
    expect('href' in card.items[0]!).toBe(false);
    expect(card.updated).toEqual({ en: 'Nov 2026', sk: 'nov 2026' });
  });

  it('describes every static photo, which must be in public/, in both languages', () => {
    for (const { src, alt, caption, focus } of photos) {
      expect(existsSync(new URL(`../../public${src}`, import.meta.url)), src).toBe(true);
      for (const text of [alt.en, alt.sk, caption.en, caption.sk]) expect(text, src).not.toBe('');
      expect(focus, src).toMatch(/^\d{1,3}% \d{1,3}%$/);
    }
  });

  it('writes the month the card was updated in each language', () => {
    expect(formatUpdated('2027-01-31', 'en')).toBe('Jan 2027');
    expect(formatUpdated('2027-05-01', 'sk')).toBe('máj 2027');
  });
});

describe('travel', () => {
  it('reads the visited places', async () => {
    const visited = await getVisited();
    expect(visited).toContain('GB-ENG');
    expect(new Set(visited).size).toBe(visited.length);
  });
});

describe('nav', () => {
  it('derives the header links from the page sections', () => {
    expect(navLinks('en').map((l) => l.hash)).toEqual([
      '#home',
      '#projects',
      '#experience',
      '#skills',
      '#game',
      '#travel',
      '#off-the-clock',
      '#contact',
    ]);
  });

  it('points every link at a section', () => {
    const ids = new Set<string>(['home', ...sections.map((s) => s.id)]);
    for (const { hash } of navLinks('en')) expect(ids.has(hash.slice(1)), hash).toBe(true);
  });

  it('watches only sections that have a nav link', () => {
    for (const id of spyIds)
      expect(
        navLinks('en').some((l) => l.hash === `#${id}`),
        id,
      ).toBe(true);
  });

  it('labels a section in each language', () => {
    expect(sectionLabel('projects', 'en')).toBe('Projects');
    expect(sectionLabel('contact', 'sk')).toBe('Kontakt');
  });

  // The header stays on one line only while the eight labels are short.
  it('keeps the Slovak nav no longer than the English one', () => {
    const length = (locale: Locale) => navLinks(locale).reduce((n, l) => n + l.name.length, 0);
    expect(length('sk')).toBeLessThanOrEqual(length('en'));
  });
});

// Every string in a piece of content, with the path to it: "experience.roles.one".
const strings = (value: unknown, path = ''): [string, string][] => {
  if (typeof value === 'string') return [[path, value]];
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
  return [];
};

describe('translations', () => {
  it('gives every interface string in both languages, none of them empty', () => {
    const paths = (locale: Locale) => strings(ui[locale]).map(([p]) => p);
    // Slovak may add a `few` plural form; nothing else may differ.
    expect(paths('sk').filter((p) => !p.endsWith('.few'))).toEqual(paths('en'));
    for (const [path, text] of strings(ui.sk)) expect(text, path).not.toBe('');
  });

  it('keeps the same {slots} in both languages', () => {
    const slots = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const en = new Map(strings(ui.en));
    for (const [path, text] of strings(ui.sk))
      if (en.has(path)) expect(slots(text), path).toEqual(slots(en.get(path)!));
  });

  it('labels every section in both languages', () => {
    for (const [path, text] of strings(sections)) expect(text, path).not.toBe('');
  });
});

// Every string in a piece of content that still has a [placeholder] in it.
const placeholders = (value: unknown): string[] => {
  if (typeof value === 'string') return value.includes('[') ? [value] : [];
  if (value && typeof value === 'object') return Object.values(value).flatMap(placeholders);
  return [];
};

describe('placeholders', () => {
  it('finds bracketed text and nothing else', () => {
    expect(placeholders({ roles: [{ company: 'NetCore', stack: ['React'] }] })).toEqual([]);
    expect(placeholders({ now: [{ label: 'Reading', value: '[Book placeholder]' }] })).toEqual([
      '[Book placeholder]',
    ]);
  });
});

// Before a production deploy, refresh the snapshot and set CONTENT_STRICT=1: no [placeholder] may
// ship. `npm run cms:snapshot && CONTENT_STRICT=1 npm test`
describe.runIf(process.env.CONTENT_STRICT)('strict', () => {
  it('has no [placeholder] text left', async () => {
    const content = await Promise.all([
      getRoles(),
      getProjects(),
      getProfile(),
      getSkillGroups(),
      getNowCard(),
    ]);
    expect(placeholders({ content, sections, photos })).toEqual([]);
  });
});
