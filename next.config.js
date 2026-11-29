// shortcut: no CSP; next-themes' inline script and framer inline styles need a nonce, which forces dynamic rendering. Revisit if the site gains third-party scripts.
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

// CMS images: from Strapi itself when it stores uploads locally, from the R2 bucket in production.
const mediaPatterns = [process.env.STRAPI_URL, process.env.CMS_MEDIA_URL]
  .filter(Boolean)
  .map((url) => new URL(url))
  .map(({ protocol, hostname, port }) => ({
    protocol: protocol.replace(':', ''),
    hostname,
    port,
    pathname: '/**',
  }));

/** @type {import('next').NextConfig} */
module.exports = {
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
  images: {
    remotePatterns: mediaPatterns,
    // A local Strapi is on localhost, which the optimizer refuses by default. Development only.
    dangerouslyAllowLocalIP: process.env.NODE_ENV === 'development',
  },
};
