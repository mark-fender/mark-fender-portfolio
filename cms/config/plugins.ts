import type { Core } from '@strapi/strapi';

// The site's images are static files in its repository, so the CMS stores no media. Uploads stay
// restricted to images in case one is added by hand; Render's disk would lose it on the next deploy.
const config = (): Core.Config.Plugin => ({
  'users-permissions': {
    config: {
      jwtManagement: 'refresh',
      sessions: {
        httpOnly: true,
      },
    },
  },
  upload: {
    config: {
      security: {
        allowedTypes: ['image/*'],
        deniedTypes: ['image/svg+xml'],
      },
    },
  },
});

export default config;
