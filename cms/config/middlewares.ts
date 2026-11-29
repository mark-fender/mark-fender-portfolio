import type { Core } from '@strapi/strapi';

// The admin panel previews media from R2, so its host must be allowed by the CSP.
const mediaHost = (url: string | undefined) => (url ? [new URL(url).origin] : []);

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Middlewares => [
  'strapi::logger',
  'strapi::errors',
  {
    name: 'strapi::security',
    config: {
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'connect-src': ["'self'", 'https:'],
          'img-src': ["'self'", 'data:', 'blob:', ...mediaHost(env('R2_PUBLIC_URL'))],
          'media-src': ["'self'", 'data:', 'blob:', ...mediaHost(env('R2_PUBLIC_URL'))],
          upgradeInsecureRequests: null,
        },
      },
    },
  },
  'strapi::cors',
  'strapi::poweredBy',
  'strapi::query',
  'strapi::body',
  'strapi::session',
  'strapi::favicon',
  'strapi::public',
];

export default config;
