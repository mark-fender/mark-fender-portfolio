import { getListening, LISTENING_CACHE_S } from '@/features/off-the-clock';

// The CDN keeps each answer as long as the server does, so Spotify sees about two calls a minute
// however many people have the page open.
export const GET = async () =>
  Response.json(await getListening(), {
    headers: {
      'Cache-Control': `public, s-maxage=${LISTENING_CACHE_S}, stale-while-revalidate=${LISTENING_CACHE_S}`,
    },
  });
