# CMS

Strapi 5 Community Edition. It holds the site's editorial content: the profile, roles, projects,
skills, the Now card and visited places. Interface copy, navigation and images stay in the site.

## Local

Create `.env` with fresh secrets. Locally that is all it needs: the database defaults to SQLite in
`.tmp/data.db`, and the server to `0.0.0.0:1337`.

```sh
cat > .env <<EOF
APP_KEYS=$(openssl rand -base64 16),$(openssl rand -base64 16)
API_TOKEN_SALT=$(openssl rand -base64 16)
ADMIN_JWT_SECRET=$(openssl rand -base64 16)
TRANSFER_TOKEN_SALT=$(openssl rand -base64 16)
JWT_SECRET=$(openssl rand -base64 16)
ENCRYPTION_KEY=$(openssl rand -base64 16)
EOF
npm install
npm run develop        # http://localhost:1337/admin
```

To use Neon instead, add `DATABASE_CLIENT=postgres`, `DATABASE_SSL=true`, and `DATABASE_URL_UNPOOLED`
(the direct string) or `DATABASE_URL` (pooled). `render.yaml` lists every variable production
sets. `.env` is gitignored; never put real values in a tracked file.

Seed an empty instance with the site's content, in both languages:

```sh
STRAPI_URL=http://localhost:1337 STRAPI_SEED_TOKEN=<full-access token> npm run seed
```

Create the token in Settings → API Tokens. The site itself reads with a separate **read-only** token.

## Production

| Piece    | Service                              |
| -------- | ------------------------------------ |
| App      | Render free web service, `render.yaml` at the repo root |
| Database | Neon Postgres: the direct string (no `-pooler`) in `DATABASE_URL_UNPOOLED`, the pooled `DATABASE_URL` as fallback |

The free instance sleeps after about 15 minutes; the site retries while it wakes.

The CMS holds text only. Images are static files in the site's `public/assets`: the portrait,
and the Off the clock photos with their alt text and captions in `src/content/photos.ts`. Render's
disk is wiped on every deploy, so nothing should be uploaded to the Media Library.

## Content rules

The site validates everything it reads and fails the build on a mistake, naming the field:

- Skill names must have an icon in `src/features/skills/icons.ts`.
- Visited places must be codes on the globe (`GB-ENG` for England).
- Roles follow one another, and only the last one has no end date.
- Exactly one project is featured. A project's link label must appear in its summary in both languages.
- Every entry needs its Slovak localization.
