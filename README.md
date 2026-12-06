My personal web developer portfolio built with Next.js.

Live at [markfender.dev](https://www.markfender.dev/), in English and Slovak (`/sk`).

## Go listening-route experiment

This branch enables `experimental.goRoutes` in Next.js 16.5. `src/app/api/listening/route.go`
serves the existing listening JSON contract using `internal/spotify`, with no external Go
dependencies. The browser still polls the same `/api/listening` URL.

Install Go 1.24 or newer and keep it on `PATH` for development and builds (or set `TURBOPACK_GO`
to its executable). The Spotify variables below are unchanged. Missing credentials or Spotify
failures return JSON `null`, so the page shows its written fallback.

The Go client keeps the 30-second result cache, shared concurrent fetches, access-token reuse,
401 invalidation and the 429 `Retry-After` cooldown. HTTP requests have a 10-second timeout. The
route sends CDN cache headers for the same 30 seconds (`spotify.CacheSeconds`).

`npm run test:go` runs the Go tests with the race detector; `npm run check` includes it.

This is an experiment, not a production deployment change. Go routes require Turbopack.
Self-host with `npm run build` and `npm start` on the same OS and architecture, keeping the
complete `.next` directory and executable permissions. `output: 'standalone'` also works: it
copies the Go executable into `.next/standalone`, and `node server.js` serves the route without
Go installed (verified on macOS arm64). Static export is unsupported. Adapter deployments need explicit support for `runtime: 'go'`; Vercel
deployment has not been verified. See the
[Next.js Go route documentation](https://nextjs.org/docs/app/api-reference/file-conventions/route-go).

How the route works, how Next.js compiles and runs the Go code, and a Go syntax primer:
[docs/go-listening-route.md](docs/go-listening-route.md).

## What's on the page

- **Projects** and **Experience**: the work I've done and the roles I've had, with a timeline.
- **Skills**: grouped skills drawn as a graph.
- **Game**: Untangle the network, five small levels where you drag nodes until no lines cross.
- **Travel**: a globe of the countries I've been to.
- **Off the clock**: a Now card (what I'm learning, reading and listening to, with the last track
  from Spotify) and a few photos.
- **Contact**: a form that emails me through Resend.

## Stack

- Next.js 16 (App Router) with React 19 and TypeScript
- Tailwind CSS 4, Radix UI and Motion
- Strapi 5 Community Edition as the CMS, in [`cms/`](cms/README.md)
- Vitest for unit tests, Playwright for end-to-end tests
- Hosted on Vercel; the CMS runs on Render with Neon Postgres

## Where the content lives

| Content                                                        | Where                                        |
| -------------------------------------------------------------- | -------------------------------------------- |
| Profile, roles, projects, skills, the Now card, visited places | Strapi, edited in its admin panel            |
| Name, role, site URL, interface copy, navigation               | `src/content/` in code                       |
| Portrait and photos, with their alt text and captions          | `public/assets/` and `src/content/photos.ts` |

The site reads Strapi when it builds. Publishing in Strapi calls a webhook
(`POST /api/revalidate`), which marks the cached content stale, so an edit shows from the second
visit after it, without a redeploy. Setting up the webhook is in
[`cms/README.md`](cms/README.md#publishing).

Everything read from Strapi is validated, and a mistake fails the build with a message naming it:
a skill without an icon, a country that isn't on the globe, roles that overlap, a missing Slovak
translation, a leftover `[placeholder]`. The full list is in
[`cms/README.md`](cms/README.md#content-rules). After a publish the rebuild runs in the background,
so a mistake there keeps the last good page live and shows only in Vercel's logs.

## Getting started

You need Node 24.

```sh
npm install
CMS_SOURCE=fixture npm run dev   # http://localhost:3000
```

`CMS_SOURCE=fixture` reads `src/content/cms-fixture.json`, a snapshot of the CMS, so the site runs
without Strapi or any keys. To read the real CMS, put `STRAPI_URL` and `STRAPI_API_TOKEN` in
`.env.local` and run `npm run dev`. To run Strapi itself locally, see [`cms/README.md`](cms/README.md).

### Environment variables

All of them are optional when `CMS_SOURCE=fixture` is set; a missing integration falls back
quietly (the contact form reports an error or limits per server instance, the Now card shows its
written value).

| Variable                                                              | Used for                                                                         |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `STRAPI_URL`, `STRAPI_API_TOKEN`                                      | Reading the CMS. The token is read-only.                                         |
| `REVALIDATE_SECRET`                                                   | The secret Strapi's webhook sends in the `x-revalidate-secret` header.           |
| `CMS_SOURCE`                                                          | `fixture` reads the snapshot in place of Strapi.                                 |
| `RESEND_API_KEY`, `RESEND_EMAIL_DOMAIN`, `MY_EMAIL`                   | Sending the contact form.                                                        |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN`                                | The contact form's shared rate limit (Upstash Redis). Or `UPSTASH_REDIS_REST_*`. |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN` | The last played track. `npm run spotify:auth` gets the refresh token.            |
| `NEXT_PUBLIC_SITE_URL`                                                | Overrides `https://www.markfender.dev/` in metadata, the sitemap and robots.txt. |

Put local values in `.env.local`, which is gitignored. Never commit real values.

## Scripts

| Command                 | What it does                                                                |
| ----------------------- | --------------------------------------------------------------------------- |
| `npm run dev`           | Starts the dev server.                                                      |
| `npm run build`         | Builds for production. Needs the CMS, or `CMS_SOURCE=fixture`.              |
| `npm run check`         | Lint, formatting, typecheck, unit and Go tests, coverage and e2e tests.     |
| `npm test`              | Unit tests (Vitest), against the CMS snapshot.                              |
| `npm run test:coverage` | Unit tests with coverage thresholds.                                        |
| `npm run test:go`       | Go tests for the listening route, with the race detector.                   |
| `npm run test:e2e`      | Builds from the snapshot and runs the Playwright tests, desktop and mobile. |
| `npm run screenshots`   | The screenshot tests, run separately.                                       |
| `npm run typecheck`     | Type checks with TypeScript 7.                                              |
| `npm run lint`          | ESLint, including the import rules between layers.                          |
| `npm run cms:snapshot`  | Saves the CMS's current content to `src/content/cms-fixture.json`.          |
| `npm run build:world`   | Rebuilds the globe's map data from Natural Earth (needs network).           |
| `npm run spotify:auth`  | Gets a Spotify refresh token for the Now card.                              |

Git hooks run lint, formatting and the typecheck before each commit, and the unit and e2e tests
before each push.

## Project structure

```
src/
  app/            routes: /[lang] pages, the share image, /api/listening, /api/revalidate
  features/       one folder per page section, each with an index.ts
  components/     shared UI
  content/        content: the CMS reads, the interface copy, navigation and photos
  design-system/  tokens and motion
  lib/            i18n, the Strapi client and other helpers
cms/              the Strapi CMS (its own README)
e2e/              Playwright tests
scripts/          one-off scripts: map data, Spotify auth, CMS snapshot
```

Imports go one way: `app` → `features` → `components` → `design-system`, `hooks`, `lib`. ESLint
enforces it. Content may import types from a feature, nothing else from one.

## Updating content

1. Edit and publish in the Strapi admin panel. The site picks it up through the webhook.
2. Before a production deploy, check the copy in code for leftover placeholders:
   `CONTENT_STRICT=1 npm test`. The CMS content is checked every time it is read.

Interface copy, navigation and photos change in code, like any other change.
