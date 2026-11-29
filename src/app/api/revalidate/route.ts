import { createHash, timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { CMS_TAG } from '@/content/cms';

// Strapi calls this from a webhook when an entry is published, unpublished or deleted, sending
// REVALIDATE_SECRET in the x-revalidate-secret header. The cached CMS responses are marked stale:
// the next visit still gets the old page and rebuilds it in the background, so the edit shows
// from the visit after.

const HEADER = 'x-revalidate-secret';

// Hashing first gives both sides the same length, so the comparison takes the same time whatever
// was sent.
const digest = (value: string) => createHash('sha256').update(value).digest();
const matches = (sent: string, secret: string) => timingSafeEqual(digest(sent), digest(secret));

export const POST = async (request: Request) => {
  const secret = process.env.REVALIDATE_SECRET;
  // Without a secret anyone could flush the cache, so the route stays shut.
  if (!secret) return Response.json({ revalidated: false }, { status: 503 });
  if (!matches(request.headers.get(HEADER) ?? '', secret))
    return Response.json({ revalidated: false }, { status: 401 });
  revalidateTag(CMS_TAG, 'max');
  return Response.json({ revalidated: true });
};
