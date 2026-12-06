// Package route serves GET /api/listening: the track the site owner is playing on Spotify now,
// or the last one they played, as JSON. The browser's NowPlaying component asks for it every
// minute (src/features/off-the-clock/NowPlaying.tsx).
//
// This file replaces the old route.ts. Next.js finds it the same way it finds route.ts: by its
// name (route.go) and its folder (app/api/listening -> URL /api/listening). Next.js only does
// this because `experimental: { goRoutes: true }` is set in next.config.js.
//
// The rules Next.js sets for this file:
//   - It must be a normal package, not `package main`. Next.js writes its own `main` program
//     that imports this package, so it cannot be one itself. The name `route` is the
//     convention from the Next.js docs.
//   - The handler must be a top-level function named after the HTTP method (GET, POST, ...)
//     with exactly the parameters (http.ResponseWriter, *http.Request) and no return value.
//     Next.js generates code that calls GET for GET requests, and the Go compiler rejects a
//     wrong signature at build time. HEAD and OPTIONS are answered automatically. Any other
//     method (for example POST) gets 405 Method Not Allowed.
//
// The full explanation of how Next.js builds and runs this file is in
// docs/go-listening-route.md.
package route

import (
	"encoding/json" // writes our answer as JSON
	"fmt"           // fmt.Sprintf builds the Cache-Control header text
	"log"           // prints an error to the server log
	"net/http"      // the request and response types the handler receives

	// Our own package from internal/spotify. The path is the module name from go.mod
	// ("github.com/mark-fender/mark-fender-portfolio") followed by the folder. Despite looking
	// like a web address, nothing is downloaded: Go sees that the path is inside this
	// project's own module and reads the folder from disk.
	"github.com/mark-fender/mark-fender-portfolio/internal/spotify"
)

// listening is the one Spotify client for the whole server process.
//
// A `var` at package level (outside any function) is created once, when the Go program starts,
// and lives until the program stops, like a module-level `const` in TypeScript. Next.js starts
// the compiled Go program once and keeps it running, sending it request after request. So every
// request uses this same client, and its 30-second cache and its access token carry over from
// one request to the next. If it were created inside GET, each request would get a fresh, empty
// client and would call Spotify every time.
//
// It is lowercase, so only this package can use it.
var listening = spotify.New()

// GET handles GET /api/listening.
//
//   - w (http.ResponseWriter) is where we write the response: headers first, then the body.
//   - r (*http.Request) is the incoming request. We only use r.Context(), the cancellation
//     signal that fires if the visitor disconnects.
//
// Possible bodies, always with status 200:
//
//	{"title":"...","artist":"...","url":"https://open.spotify.com/track/...","playing":true}
//	null   (Spotify not configured, nothing in the history, or Spotify failed)
//
// The browser treats `null` as "show the written fallback text", so a Spotify problem never
// shows up as an error on the page.
func GET(w http.ResponseWriter, r *http.Request) {
	// Headers must be set before the body is written. Once the first byte of the body goes out,
	// the headers have already been sent and later changes are ignored.
	w.Header().Set("Content-Type", "application/json")

	// Let a CDN (shared cache) in front of the site keep this answer for 30 seconds
	// (s-maxage), then serve the old copy for up to 30 more seconds while it fetches a new one
	// in the background (stale-while-revalidate). The Go client caches for the same 30 seconds,
	// so Spotify is called about twice a minute however many people have the page open.
	//
	// In the format string, `%[1]d` means "argument number 1, written as an integer". Using
	// `[1]` twice puts the same number (spotify.CacheSeconds, which is 30) in both places,
	// giving: "public, s-maxage=30, stale-while-revalidate=30".
	w.Header().Set("Cache-Control", fmt.Sprintf("public, s-maxage=%[1]d, stale-while-revalidate=%[1]d", spotify.CacheSeconds))

	// Reading from the inside out:
	//   1. listening.Get(r.Context()) gets the answer: a *spotify.Listening, or nil.
	//   2. json.NewEncoder(w) makes a JSON writer that writes straight into the response.
	//   3. .Encode(...) writes the JSON followed by a newline. A nil pointer becomes `null`.
	//      Writing the body without setting a status first sends status 200 automatically.
	//
	// `if err := ...; err != nil` runs the statement, then checks the error it returned.
	// Encoding this simple struct cannot really fail, so an error here means the visitor's
	// connection broke while we were writing. The headers are already sent, so the response
	// cannot be changed into an error; logging is all that is left to do.
	if err := json.NewEncoder(w).Encode(listening.Get(r.Context())); err != nil {
		log.Printf("listening response: %v", err)
	}
}
