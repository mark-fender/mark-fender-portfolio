import type { Core } from '@strapi/strapi';

const allowedMediaTypes = ['image/*'];

const deniedTypes = [
  'image/svg+xml',
  'application/vnd.microsoft.portable-executable',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-executable',
  'application/x-dosexec',
  'application/x-sh',
  'text/x-shellscript',
  'application/x-mach-binary',
];

// Render's disk is wiped on every deploy and restart, so production media lives in Cloudflare R2.
// Without R2_BUCKET (local development) uploads go to public/uploads.
const r2 = ({ env }: Core.Config.Shared.ConfigParams) =>
  env('R2_BUCKET')
    ? {
        provider: 'aws-s3',
        providerOptions: {
          // The public r2.dev or custom domain the files are served from.
          baseUrl: env('R2_PUBLIC_URL'),
          s3Options: {
            credentials: {
              accessKeyId: env('R2_ACCESS_KEY_ID'),
              secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
            },
            endpoint: `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
            region: 'auto',
            forcePathStyle: true,
            // R2 has no ACLs: an explicit undefined stops the provider from sending one.
            params: { ACL: undefined, Bucket: env('R2_BUCKET') },
          },
        },
        actionOptions: { upload: {}, uploadStream: {}, delete: {} },
      }
    : {};

const config = (params: Core.Config.Shared.ConfigParams): Core.Config.Plugin => ({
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
      ...r2(params),
      security: {
        allowedTypes: allowedMediaTypes,
        deniedTypes,
      },
    },
  },
});

export default config;
