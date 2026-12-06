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

With `IS_PROXIED=true`, Strapi takes the client IP from the `True-Client-IP` header set by
Cloudflare in front of Render, not from `X-Forwarded-For`, which a client can fake. The admin login
rate limit keys on that IP. Render doesn't document the header, so check it after a deploy: if every
login shares one IP, five wrong passwords from anyone lock the admin email for five minutes.

The CMS holds text only. Images are static files in the site's `public/assets`: the portrait,
and the Off the clock photos with their alt text and captions in `src/content/photos.ts`. Render's
disk is wiped on every deploy, so nothing should be uploaded to the Media Library. Multipart
request bodies are switched off (`config/middlewares.ts`), so uploads, including a custom
admin-panel logo, fail.

The site reads Strapi with an API token and has no end users. On every boot `src/index.ts` turns
off Users & Permissions sign-up and removes all Public and Authenticated role permissions, so a
permission granted in the admin panel lasts only until the next restart. Use an API token instead.

## Publishing

The site picks up a publish through a webhook. Create it once, in Settings → Webhooks:

- **URL:** `https://www.markfender.dev/api/revalidate`
- **Header:** `x-revalidate-secret`, set to the site's `REVALIDATE_SECRET`. Generate it with
  `openssl rand -hex 32` and put the same value in Vercel.
- **Events:** Entry Publish, Unpublish and Delete. Leave Create and Update off, since they fire on
  every draft save.

Save it and press **Trigger** to test it. A 200 means it works. A 401 means the secrets differ, and
a 503 means Vercel has no `REVALIDATE_SECRET`.

A publish marks the cached content stale. The next visit still gets the old page and rebuilds it in
the background, so the edit shows from the visit after.

If that rebuild breaks a content rule (below), the site keeps the last good version and the error
only shows up in Vercel's logs. Strapi still says the entry is published. When an edit doesn't show
up, run the site against the CMS locally (`STRAPI_URL` and `STRAPI_API_TOKEN` in `.env.local`, then
`npm run dev`) and the error will name what to fix.

## Content rules

The site validates everything it reads and fails the build on a mistake, naming the field:

- Skill names must have an icon in `src/features/skills/icons.ts`.
- Visited places must be codes on the globe (`GB-ENG` for England).
- Roles follow one another, and only the last one has no end date.
- Exactly one project is featured. A project's link label must appear in its summary in both languages.
- Every entry needs its Slovak localization.
- No text may still hold a `[placeholder]`: anything in square brackets.
