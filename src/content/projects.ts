import { cache } from 'react';
import { z } from 'zod';
import type { Localized } from '@/lib/i18n';
import { entry, fail, fetchCollection, localized, shared, text } from './cms';

export type Project = {
  slug: string;
  title: string;
  domain: Localized;
  client?: string;
  summary: Localized;
  tags: readonly string[];
  // The project I work on now: olive label. Order it first so it tops the deck.
  featured?: true;
  // Turns the first `label` in the summary into a link to `href`. Every language's summary
  // must contain the label.
  link?: { label: string; href: string };
};

const schema = entry.extend({
  slug: text,
  title: text,
  domain: text,
  client: z.string().trim().nullable(),
  summary: text,
  tags: z.array(text),
  featured: z.boolean().nullable(),
  linkLabel: z.string().trim().nullable(),
  linkHref: z.url({ protocol: /^https$/ }).nullable(),
});

export const projectProblems = (projects: readonly Project[]): string[] => {
  const problems: string[] = [];
  const slugs = projects.map((p) => p.slug);
  for (const slug of new Set(slugs.filter((s, i) => slugs.indexOf(s) !== i)))
    problems.push(`The slug ${slug} is used more than once.`);
  const featured = projects.filter((p) => p.featured).length;
  if (featured !== 1) problems.push(`Exactly one project must be featured, not ${featured}.`);
  for (const { slug, summary, link } of projects)
    if (link)
      for (const [locale, text] of Object.entries(summary))
        if (!text.includes(link.label))
          problems.push(
            `${slug}: the ${locale} summary must contain the link label "${link.label}".`,
          );
  return problems;
};

export const getProjects = cache(async (): Promise<readonly Project[]> => {
  const entries = await fetchCollection('projects', schema, (p) => p.title);
  const problems: string[] = [];
  const projects = entries.map((project): Project => {
    const { slug, title, client, tags, featured, linkLabel, linkHref } = shared(project);
    if (Boolean(linkLabel) !== Boolean(linkHref))
      problems.push(`${slug}: a link needs both linkLabel and linkHref.`);
    return {
      slug,
      title,
      domain: localized(project, (p) => p.domain),
      ...(client && { client }),
      summary: localized(project, (p) => p.summary),
      tags,
      ...(featured && { featured: true as const }),
      ...(linkLabel && linkHref && { link: { label: linkLabel, href: linkHref } }),
    };
  });
  fail('projects', [...problems, ...projectProblems(projects)]);
  return projects;
});
