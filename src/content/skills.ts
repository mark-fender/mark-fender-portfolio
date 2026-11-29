import { cache } from 'react';
import { z } from 'zod';
import type { Localized } from '@/lib/i18n';
import { entry, fail, fetchCollection, localized, shared, text } from './cms';

// The Skills graph lays out these five groups, so they are fixed in code; the CMS edits their names
// and skills. Every skill needs an icon in features/skills/icons.ts.
export const skillGroupIds = ['languages', 'frameworks', 'state', 'styling', 'tooling'] as const;
export type SkillGroupId = (typeof skillGroupIds)[number];

export type SkillGroup = { id: SkillGroupId; name: Localized; items: readonly string[] };

const schema = entry.extend({
  key: z.enum(skillGroupIds),
  name: text,
  items: z.array(text).min(1),
});

export const skillProblems = (groups: readonly SkillGroup[]): string[] => {
  const problems: string[] = [];
  const ids = groups.map((g) => g.id);
  for (const id of skillGroupIds) {
    const count = ids.filter((i) => i === id).length;
    if (count !== 1) problems.push(`The ${id} group must appear once, not ${count} times.`);
  }
  const names = groups.flatMap((g) => g.items);
  for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i)))
    problems.push(`${name} is listed more than once.`);
  return problems;
};

export const getSkillGroups = cache(async (): Promise<readonly SkillGroup[]> => {
  const entries = await fetchCollection('skill-groups', schema, (g) => g.key);
  const groups = entries.map((group): SkillGroup => {
    const { key, items } = shared(group);
    return { id: key, name: localized(group, (g) => g.name), items };
  });
  fail('skill groups', skillProblems(groups));
  return groups;
});
