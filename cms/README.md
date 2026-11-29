# CMS

Strapi 5 Community Edition. It holds the site's editorial content: the profile, roles, projects,
skills, the Off the clock card and photos, and visited places. Interface copy and navigation stay in
`src/content/` in the site.

## Local

```sh
cp .env.example .env   # then replace the tobemodified secrets
npm install
npm run develop        # http://localhost:1337/admin, SQLite in .tmp/data.db
```

Seed an empty instance with the site's content (both languages and the images in `seed/images`):

```sh
STRAPI_URL=http://localhost:1337 STRAPI_SEED_TOKEN=<full-access token> npm run seed
```

Create the token in Settings → API Tokens. The site itself reads with a separate **read-only** token.

## Production

| Piece    | Service                              |
| -------- | ------------------------------------ |
| App      | Render free web service, `render.yaml` at the repo root |
| Database | Neon Postgres, pooled connection string, `sslmode=require` |
| Media    | Cloudflare R2 bucket with public access |

Render's disk is wiped on every deploy, so uploads must go to R2 (set `R2_*`). The free instance
sleeps after about 15 minutes; the site retries while it wakes.

## Content rules

The site validates everything it reads and fails the build on a mistake, naming the field:

- Skill names must have an icon in `src/features/skills/icons.ts`.
- Visited places must be codes on the globe (`GB-ENG` for England).
- Roles follow one another, and only the last one has no end date.
- Exactly one project is featured. A project's link label must appear in its summary in both languages.
- Every entry needs its Slovak localization.
