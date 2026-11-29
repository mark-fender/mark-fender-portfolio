import { cache } from 'react';
import { z } from 'zod';
import { defaultLocale, locales, type Localized } from '@/lib/i18n';
import { entry, fail, fetchCollection, localized, shared, text } from './cms';

export type YearMonth = { year: number; month: number }; // month 1-12

export type Role = {
  company: string;
  // Job titles stay in English in every language, as on the contracts and CV.
  title: string;
  from: YearMonth;
  to: YearMonth | null; // null: the current role
  description: Localized;
  points?: readonly Localized[];
  stack?: readonly string[];
};

// Strapi dates are whole days; a role only needs the month.
const yearMonth = z.iso.date().transform((date): YearMonth => ({
  year: Number(date.slice(0, 4)),
  month: Number(date.slice(5, 7)),
}));

const schema = entry.extend({
  company: text,
  title: text,
  from: yearMonth,
  to: yearMonth.nullable(),
  description: text,
  points: z.array(z.object({ text })),
  stack: z.array(text).nullable(),
});

const monthIndex = ({ year, month }: YearMonth) => year * 12 + month;

// The timeline draws the roles end to end, oldest first, with only the last one still running.
export const roleProblems = (roles: readonly Role[]): string[] => {
  const problems: string[] = [];
  for (const { company, from, to } of roles)
    if (to && monthIndex(from) > monthIndex(to)) problems.push(`${company} ends before it starts.`);
  for (const [i, role] of roles.entries()) {
    const next = roles[i + 1];
    if (!next) continue;
    if (!role.to) problems.push(`${role.company} has no end date, but ${next.company} follows it.`);
    // A role may start in the month the one before it ended, never earlier.
    else if (monthIndex(next.from) < monthIndex(role.to))
      problems.push(`${next.company} starts before ${role.company} ends.`);
  }
  if (roles.length > 0 && roles.at(-1)!.to !== null)
    problems.push('The last role needs an empty end date: it is the current one.');
  return problems;
};

export const getRoles = cache(async (): Promise<readonly Role[]> => {
  const entries = await fetchCollection('roles', schema, (r) => r.company);
  const problems: string[] = [];
  const roles = entries.map((role): Role => {
    const { company, title, from, to, stack, points } = shared(role);
    for (const locale of locales)
      if (role[locale].points.length !== points.length)
        problems.push(
          `${company} has ${points.length} points in ${defaultLocale} and ${role[locale].points.length} in ${locale}.`,
        );
    return {
      company,
      title,
      from,
      to,
      description: localized(role, (r) => r.description),
      ...(points.length > 0 && {
        points: points.map((_, i) => localized(role, (r) => r.points[i]?.text ?? '')),
      }),
      ...(stack && stack.length > 0 && { stack }),
    };
  });
  fail('roles', [...problems, ...roleProblems(roles)]);
  return roles;
});
