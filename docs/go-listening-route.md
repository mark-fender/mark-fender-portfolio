# The Go listening route

The "Off the clock" section of the site shows what I'm listening to on Spotify. The browser gets
that from `GET /api/listening`. On the `experiment/go-listening-route` branch that endpoint is
written in Go instead of TypeScript, using the experimental Go route support in Next.js 16.5.

This document explains what each piece does, how a request travels through it, and how Next.js
finds, compiles and runs the Go code. The Go files themselves are commented line by line for
readers who don't know Go syntax yet; this page gives the overall picture they fit into.

## The files

| File                                        | What it is                                                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `next.config.js`                            | `experimental: { goRoutes: true }` turns Go routes on. Without it, Next.js ignores `route.go`.                                 |
| `go.mod`                                    | Marks the repository root as a Go module named `github.com/mark-fender/mark-fender-portfolio`. Go's version of `package.json`. |
| `src/app/api/listening/route.go`            | The route handler. A `GET` function that Next.js calls for `GET /api/listening`. Replaces the old `route.ts`.                  |
| `internal/spotify/spotify.go`               | The Spotify client: access token, API calls, 30-second cache, rate-limit cooldown.                                             |
| `src/app/api/listening/route_test.go`       | Go test for the handler (status, headers, `null` body).                                                                        |
| `internal/spotify/spotify_test.go`          | Go tests for the client, using a fake network and a fake clock.                                                                |
| `src/features/off-the-clock/spotify.ts`     | Now only the TypeScript `Listening` type, which must match the JSON the Go code sends.                                         |
| `src/features/off-the-clock/NowPlaying.tsx` | The React component that polls `/api/listening`. Unchanged by the experiment.                                                  |
| `e2e/listening.spec.ts`                     | Playwright test that calls the real endpoint through the running Next.js server.                                               |

Why the client lives in `internal/spotify` and not next to `route.go`: the route folder should
contain only the handler, and the Spotify logic is a separate concern with its own tests. Go
only lets code inside this repository import a folder named `internal`, so the package stays
private to the project.

## The JSON contract

The browser and the Go code agree on this shape (the TypeScript type `Listening` and the Go
struct `spotify.Listening`):

```json
{
  "title": "Says",
  "artist": "Nils Frahm, Ólafur Arnalds",
  "url": "https://open.spotify.com/track/1",
  "playing": true
}
```

`playing: false` means "this is the last track played, nothing is playing now".

When there is nothing to show, the body is `null` and the status is still `200`. That covers
Spotify not being configured (no environment variables), an account with no history, and any
Spotify failure. `NowPlaying` treats `null` as "show the written fallback text", so a Spotify
outage never appears as an error on the page.

## How Next.js loads the Go code

Go is a compiled language. Unlike a `.ts` file, a `.go` file can't be loaded into the Node.js
process that runs Next.js. It has to be compiled into a native program (an executable file for
your operating system and processor), and that program runs as its own separate process. Next.js
handles all of this; there is no extra server to start by hand.

### 1. Discovery

With `goRoutes` on, Turbopack treats `route.go` like `route.ts`: the folder path
`src/app/api/listening` becomes the URL `/api/listening`. Next.js reads the top-level functions
in `route.go` named after HTTP methods. This route defines only `GET`. Next.js then answers
`HEAD` (by running `GET` without sending the body) and `OPTIONS` itself, and returns `405` for
any other method.

The file must be `package route` (any name except `main`), because Next.js writes the `main`
program itself and imports the route folder as an ordinary package. Files ending in `_test.go`
are left out.

### 2. Generated code

Next.js generates a small Go program around the route package: a `main` function that starts
an HTTP server, plus dispatch code that calls `GET` for GET requests. This generated code lives
in a virtual directory during the build; you never see or edit it. (Next.js reserves file names
starting with `zz_next_route_` for it.)

### 3. Compiling

Turbopack runs the Go toolchain (`go` on your `PATH`, or the path in `TURBOPACK_GO`) to compile
the generated program together with `route.go`, the `internal/spotify` package it imports, and
the standard library. Go 1.24 or newer is required for `next dev` and `next build`, but not for
`next start`, which only runs the finished executable.

- **`next dev`** compiles each Go route on its own. Editing a `.go` file recompiles that route on
  the next request. A compile error is shown as an error instead of serving the old version.
- **`next build`** compiles every Go route in the app into one executable. In this project the
  output is:

  ```text
  .next/server/go-routes-<hash>                          the compiled program (~9 MB)
  .next/server/app/api/listening/route.native.json       says which program serves this route
  ```

  `route.native.json` is small:

  ```json
  {
    "executable": "go-routes-504b7c9e…",
    "goos": "darwin",
    "goarch": "arm64",
    "config": {},
    "route": "/api/listening"
  }
  ```

  `goos` and `goarch` record that the program was built for macOS on Apple Silicon. Go routes are
  built for the machine that runs the build, so the build machine must match the server.

### 4. Running a request

Here is what happens when the browser asks for `/api/listening`:

```text
Browser                 Next.js (Node.js)                       Go process
   |                          |                                      |
   |  GET /api/listening      |                                      |
   |------------------------->|                                      |
   |                          | routing, rewrites, proxy.ts          |
   |                          | finds route.native.json:             |
   |                          | "this route is Go"                   |
   |                          |                                      |
   |                          | first Go request only:               |
   |                          | start the executable as a child      |
   |                          | process with a random secret token   |
   |                          | ------------------------------------>| starts, runs package-level
   |                          |                                      | vars (spotify.New()), opens
   |                          |      "ready on port N" (stdout)      | an HTTP server on 127.0.0.1
   |                          | <------------------------------------|
   |                          |                                      |
   |                          | forwards the request over local HTTP |
   |                          | to 127.0.0.1:N, adding the token and |
   |                          | x-matched-path: /api/listening       |
   |                          | ------------------------------------>| checks the token, picks the
   |                          |                                      | route, calls GET(w, r)
   |                          |          JSON response               |
   |                          | <------------------------------------|
   |      JSON response       |                                      |
   |<-------------------------|                                      |
```

Some details:

- **The Go process is started once and kept running.** Later requests reuse it. This is why
  `var listening = spotify.New()` in `route.go` works as a cache: that line runs once when the
  process starts, and the same client (with its cached answer and access token) serves every
  request after that. In production one process serves every Go route in the app.
- **The token** is a random secret Next.js passes to the process in an environment variable
  when it starts it. Next.js sends it with each forwarded request, so the Go server only accepts
  requests that came through Next.js.
- **Environment variables** reach Go because the child process inherits the Node.js process's
  environment. Next.js loads `.env.local` into that environment at startup, so
  `os.Getenv("SPOTIFY_CLIENT_ID")` in Go sees the same values `process.env` did in the old
  TypeScript version. (The `env` option in `next.config.js` does not apply to Go.)
- **Logs**: Go's `log.Printf` writes to the process's error output, which Next.js passes through
  to its own terminal, so `spotify: …` messages appear next to the normal Next.js logs.
- **Disconnects**: if the visitor goes away, Next.js cancels the forwarded request, and in Go
  `r.Context()` is cancelled. The Spotify client passes that context to its HTTP calls, so they
  stop early.
- **Crashes**: if the process exits, Next.js starts a new one on a later request.

## What the Go code does

`GET` in `route.go` sets two headers, calls `listening.Get(r.Context())` and writes the result as
JSON. All the logic is in `Client.Get` in `internal/spotify/spotify.go`:

```text
Get(ctx)
 |
 |-- take the lock (other requests wait here)
 |
 |-- cached answer younger than 30 s, or inside a 429 cooldown?
 |      yes -> return the cached answer (may be nil)
 |
 |-- fetch(ctx)
 |     |-- accessToken(ctx)
 |     |     |-- any SPOTIFY_* variable missing?  -> "" (not configured, not an error)
 |     |     |-- token still valid?               -> reuse it
 |     |     '-- POST accounts.spotify.com/api/token with the refresh token
 |     |           -> keep the new token until 60 s before it expires
 |     |
 |     |-- GET /v1/me/player/currently-playing
 |     |     '-- 200 + playing + item is a song?  -> { ..., playing: true }
 |     |
 |     '-- GET /v1/me/player/recently-played?limit=1
 |           |-- empty list                       -> nil
 |           '-- otherwise                        -> { ..., playing: false }
 |
 |-- did this visitor disconnect meanwhile?
 |      yes -> return nil, change nothing in the cache
 |
 '-- cache the answer (even nil) for 30 s, log the error if any, return it
```

Every Spotify response goes through `request`, which also:

- forgets the access token on `401 Unauthorized`, so the next fetch gets a new one;
- on `429 Too Many Requests`, stops all Spotify calls for the number of seconds in the
  `Retry-After` header (60 if the header is missing or not a number).

### Why there is a lock

Node.js runs JavaScript on one thread, so two requests can never change the cache at the same
instant. A Go HTTP server handles every request on its own goroutine (a lightweight thread), and
those really do run at the same time. Without protection, two requests could write the cache
fields at once and corrupt them.

`sync.Mutex` is a lock. `Get` takes it at the start and holds it until it returns, including
during the Spotify calls. That has a useful side effect: if 20 visitors arrive at once, the first
fetches from Spotify while the other 19 wait. When they get the lock, the fresh answer is cached,
so they return it without calling Spotify. Only one Spotify fetch happens. The TypeScript version
got the same effect by caching the `Promise` itself.

### The caches, from the browser inwards

| Layer                 | How long                                                                      | Purpose                                                                                        |
| --------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Browser polling       | every 60 s, only when the section is near the viewport and the tab is visible | `NowPlaying.tsx`; keeps request volume low.                                                    |
| CDN (`Cache-Control`) | 30 s, then 30 s more stale while refreshing                                   | A CDN in front of the site can answer without reaching the server.                             |
| `Client.result`       | 30 s (`CacheSeconds`)                                                         | The CDN can be bypassed (a new query string skips it), so the server limits Spotify calls too. |
| `Client.token`        | Spotify's lifetime minus 60 s (about 59 min)                                  | Avoid asking for a new access token on every fetch.                                            |
| `Client.blockedUntil` | `Retry-After` seconds, or 60                                                  | Obey Spotify's rate limit.                                                                     |

`spotify.CacheSeconds` is used for both the CDN header and the in-process cache, so the two can't
drift apart.

## What changed compared with the TypeScript version

The behaviour is the same. The differences are in how Go expresses it, plus two small additions:

| TypeScript (before)                                         | Go (now)                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| Module-level `let cached`, `let result`, `let blockedUntil` | Fields of one `Client` struct, created once by `spotify.New()`       |
| Concurrent callers share the cached `Promise`               | Concurrent callers wait on a `sync.Mutex`, then read the cache       |
| `try { ... } catch (error) { ... }`                         | Every call returns an `error` value, checked with `if err != nil`    |
| `fetch(...)`                                                | `http.Client.Do(...)`, now with a 10-second timeout (new)            |
| Token response used as is                                   | Rejected if the token is empty or `expires_in` is not positive (new) |
| `Response.json(value)`                                      | `json.NewEncoder(w).Encode(value)`                                   |
| `null` for "no track"                                       | a `nil` `*Listening` pointer, which encodes as `null`                |
| Vitest with mocked `fetch` and fake timers                  | `go test` with a fake `http.RoundTripper` and a fake `now` function  |

## Go syntax you'll meet in these files

A cheat sheet from the TypeScript side. Each item is also explained where it first appears in
the code.

| Go                                    | Meaning, in TypeScript terms                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| `package spotify`                     | Every file names its package. One folder = one package.                             |
| `Get` vs `fetch`                      | Capital first letter = exported. Lowercase = private to the package.                |
| `x := 5`                              | Declare and set, type inferred. Like `let x = 5`.                                   |
| `var x int`                           | Declare with a type and its zero value (`0`, `""`, `false`, `nil`).                 |
| `func add(a int, b int) int`          | Name first, type second. The return type goes after the parameters.                 |
| `func f() (int, error)`               | Returns two values. The caller writes `n, err := f()`.                              |
| `_`                                   | Throw a value away: `_, err := f()`.                                                |
| `if err != nil { return nil, err }`   | Go's error handling. No exceptions, no try/catch.                                   |
| `if v, err := f(); err != nil { }`    | Run a statement, then test. `v` and `err` exist only inside the `if`.               |
| `type T struct { Name string }`       | An object type with fixed fields.                                                   |
| `` `json:"name"` ``                   | Struct tag: tells `encoding/json` the JSON key for that field.                      |
| `func (c *Client) Get()`              | A method on `Client`. `c` is like `this`. `*Client` means it can change the struct. |
| `*T`, `&x`, `*p`                      | A pointer type, "address of x", "the value p points to". A pointer can be `nil`.    |
| `[]string`                            | A slice: Go's growable array. `append(s, x)` returns the new slice.                 |
| `map[string]int`                      | A map/record. Iteration order is random on purpose.                                 |
| `for i, v := range list`              | `list.forEach((v, i) => ...)`, but a real loop (`break` and `return` work).         |
| `any`                                 | Any type at all, like `unknown`.                                                    |
| `defer f()`                           | Run `f()` when the current function returns, like a `finally` block.                |
| `go f()`                              | Run `f()` concurrently on a new goroutine, without waiting.                         |
| `const X = 30`                        | An untyped constant: it takes the number type the context needs.                    |
| `time.Duration(n) * time.Second`      | Explicit conversion. Go never mixes number types silently.                          |
| Interfaces (e.g. `http.RoundTripper`) | Satisfied implicitly: having the right methods is enough. No `implements`.          |

In doc comments, a line starting with `# ` is a heading for `go doc` (as in
`internal/spotify/spotify.go`), and lines indented by a tab are shown as code.

## Running it

You need Go 1.24 or newer. Check with `go version`. If `go` is not on your `PATH`, set
`TURBOPACK_GO` to the path of the `go` executable.

| Command                                                 | What it does                                                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `npm run dev`                                           | Starts Next.js; the Go route is compiled on the first request to `/api/listening`.                  |
| `npm run test:go`                                       | `go test -race ./internal/... ./src/app/api/listening`: the Go tests, with the race detector.       |
| `npm run check`                                         | The full check, which includes `test:go`.                                                           |
| `go test -v -run TestRecentFallback ./internal/spotify` | One test, with each subtest's name and result printed.                                              |
| `go doc -all ./internal/spotify`                        | The package documentation, generated from the comments.                                             |
| `gofmt -l internal src/app`                             | Lists Go files that aren't in standard formatting (empty output = all fine). `gofmt -w` fixes them. |

The `-race` flag turns on Go's race detector, which fails a test if two goroutines touch the same
data at the same time without a lock. `TestCurrentTrackAndConcurrentCache` starts 20 goroutines
at once, so this flag is what proves the lock works.

Without the `SPOTIFY_*` variables in `.env.local` the endpoint returns `null` and the page shows
the fallback text, which is also what the e2e tests expect. See the root README for setting up
the Spotify variables.

To try the endpoint directly while `npm run dev` is running:

```sh
curl -i http://localhost:3000/api/listening
```

## Deployment and limits

This is an experiment and is not deployed. What the Next.js documentation says about running Go
routes in production:

- `next build` must use Turbopack (the default). Webpack is not supported.
- Self-hosting with `next build` and `next start` works if the whole `.next` folder is kept and
  the executable keeps its permission to run. The build machine's operating system and processor
  must match the server's, because the executable is built for the machine that builds it.
- Hosting platforms that use a Next.js adapter need explicit support for `runtime: 'go'`. Vercel
  deployment has not been verified for this branch.
- Static export (`output: 'export'`) can't include Go routes.
- `output: 'standalone'` works. The build copies the Go executable into `.next/standalone` with
  its run permission. Verified on macOS arm64: the standalone folder, moved to another location
  and started with `node server.js` with no Go on `PATH`, answered `GET` (200, the JSON and cache
  headers above), `HEAD` (200), `POST` (405) and `OPTIONS` (204, `Allow: GET, HEAD, OPTIONS`).
  That check ran without Spotify credentials, so it didn't exercise a live Spotify call.

Full reference: `node_modules/next/dist/docs/app/api-reference/file-conventions/route-go.md`, or
the [Next.js Go route documentation](https://nextjs.org/docs/app/api-reference/file-conventions/route-go).
