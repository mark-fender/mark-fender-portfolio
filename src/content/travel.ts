import { cache } from 'react';
import { z } from 'zod';
import { fail, fetchShared } from './cms';

// Highlighted on the Travel globe, as the map's codes: the UK is split, so England is 'GB-ENG', and
// 'PT' includes Madeira and the Azores. The Travel feature checks every code against the map.
const schema = z.object({
  visited: z.array(z.string().regex(/^[A-Z]{2,3}(-[A-Z]{2,3})?$/, 'a map code like SK or GB-ENG')),
});

export const getVisited = cache(async (): Promise<readonly string[]> => {
  const { visited } = await fetchShared('travel', schema);
  fail(
    'travel',
    [...new Set(visited.filter((c, i) => visited.indexOf(c) !== i))].map(
      (code) => `${code} is listed more than once.`,
    ),
  );
  return visited;
});
