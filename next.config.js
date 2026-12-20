const isDev = process.env.NODE_ENV === 'development';

// A static CSP, so pages stay prerendered: a nonce would force dynamic rendering, and hashes cannot
// cover Next's inline RSC payload scripts, which change with every daily ISR rebuild.
// shortcut: script-src and style-src allow 'unsafe-inline' for those payload scripts, next-themes'
// theme script and motion's inline style attributes, so an injected inline <script> would still run.
// The policy blocks scripts, styles, fonts, images and requests from any other origin, inline event
// handler attributes, plugins, <base> rewrites, off-site form posts and framing.
// Revisit with nonces if the site gains third-party scripts.
const policy = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'unsafe-inline'"],
  'script-src-attr': ["'none'"],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'"],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
};

const additions = [
  // React's dev debugging uses eval, and Vercel Analytics loads its debug scripts from a CDN in dev.
  isDev && { 'script-src': ["'unsafe-eval'", 'https://va.vercel-scripts.com'] },
  // Preview deployments get the Vercel Toolbar (comments). Origins from
  // https://vercel.com/docs/vercel-toolbar/managing-toolbar
  process.env.VERCEL_ENV === 'preview' && {
    'script-src': ['https://vercel.live'],
    'style-src': ['https://vercel.live'],
    'img-src': ['https://vercel.live', 'https://vercel.com', 'data:', 'blob:'],
    'font-src': ['https://vercel.live', 'https://assets.vercel.com'],
    'connect-src': ['https://vercel.live', 'wss://ws-us3.pusher.com'],
    'frame-src': ['https://vercel.live'],
  },
];

for (const addition of additions.filter(Boolean))
  for (const [directive, sources] of Object.entries(addition))
    policy[directive] = [...(policy[directive] ?? []), ...sources];

const contentSecurityPolicy = [
  ...Object.entries(policy).map(([directive, sources]) => `${directive} ${sources.join(' ')}`),
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Superseded by frame-ancestors above; kept for browsers without CSP Level 2.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

/** @type {import('next').NextConfig} */
module.exports = {
  poweredByHeader: false,
  experimental: { goRoutes: true },
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
};
