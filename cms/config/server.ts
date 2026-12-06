import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Server => ({
  host: env('HOST', '0.0.0.0'),
  port: env.int('PORT', 1337),
  // Behind Render's proxy: the public URL and trusting X-Forwarded-Proto keep admin logins working.
  // The client IP, which the login rate limits key on, comes from True-Client-IP, set by the
  // Cloudflare edge in front of Render. Render passes a client-sent X-Forwarded-For through, so its
  // first entry is whatever the client chose. Without True-Client-IP every request counts as the
  // proxy's address: the limits stay closed, but failed attempts on the admin email from anyone
  // would then also lock its owner out for five minutes.
  url: env('PUBLIC_URL', ''),
  proxy: { koa: env.bool('IS_PROXIED', false), ipHeader: 'True-Client-IP' },
  app: {
    keys: env.array('APP_KEYS')!,
  },
  webhooks: {
    populateRelations: env.bool('WEBHOOKS_POPULATE_RELATIONS', false),
  },
});

export default config;
