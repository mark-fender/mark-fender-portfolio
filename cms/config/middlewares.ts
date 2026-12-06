import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Middlewares => [
  'strapi::logger',
  'strapi::errors',
  'strapi::security',
  // Strapi's default reflects any origin with credentials. The admin panel is same-origin and the
  // site reads the CMS server-side, so only the CMS's own origin is allowed.
  {
    name: 'strapi::cors',
    config: { origin: [new URL(env('PUBLIC_URL', '') || 'http://localhost:1337').origin] },
  },
  'strapi::query',
  // Multipart parsing writes every file part to /tmp before authentication, and Strapi only removes
  // a field named `files` when the request succeeds, so anyone could fill the disk. The CMS stores no
  // media. The one admin feature this turns off is uploading a custom admin-panel logo.
  { name: 'strapi::body', config: { multipart: false } },
  'strapi::session',
  'strapi::favicon',
  'strapi::public',
];

export default config;
