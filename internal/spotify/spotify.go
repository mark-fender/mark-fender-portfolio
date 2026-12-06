// Package spotify supplies the current track, or the last played track, to the listening route.
//
// # How to read this file (for someone new to Go)
//
//   - Every Go file starts with `package <name>`. All .go files in one folder belong to the same
//     package and can see each other's names. Other code imports this folder and then writes
//     `spotify.New()`, `spotify.CacheSeconds` and so on.
//   - Capital first letter = exported (public, visible outside the package): New, Client, Get,
//     Listening, CacheSeconds. Lowercase = private to this package: track, request, fetch,
//     accessToken. Go has no `export` or `public` keyword; the first letter is the whole rule.
//   - The folder is called `internal`. Go only lets code inside the folder that contains
//     `internal` (here: the whole repository) import it, so nothing outside this project can.
//   - Go has no exceptions and no try/catch. A function that can fail returns an extra `error`
//     value as its last result, and the caller checks `if err != nil { ... }` right away.
//     `nil` is Go's "nothing", like `null` in TypeScript.
//
// # What this file does
//
// The website asks /api/listening every minute. That route (src/app/api/listening/route.go)
// calls Client.Get from this file, which:
//  1. reuses the last answer if it is younger than 30 seconds (so Spotify is not called for
//     every visitor),
//  2. otherwise gets an access token from Spotify (reusing the previous one while it is valid),
//  3. asks Spotify what is playing right now,
//  4. if nothing is playing, asks for the last played track instead,
//  5. returns the result, or nil (sent to the browser as JSON `null`) when Spotify is not set
//     up, has no history, or fails.
//
// This is a translation of the earlier TypeScript version (src/features/off-the-clock/spotify.ts
// before the Go experiment) and keeps the same behaviour.
package spotify

// `import` lists the packages this file uses. All of these come with Go itself (the "standard
// library"), so the project has no third-party Go dependencies to download.
import (
	"context"       // cancellation: lets us stop work when the visitor's request goes away
	"encoding/json" // turning JSON text into Go structs and back
	"fmt"           // formatted strings, like template literals (fmt.Errorf, fmt.Sprintf)
	"log"           // printing errors to the server log, like console.error
	"net/http"      // making HTTP requests (our `fetch`) and the status code constants
	"net/url"       // building the URL-encoded form body for the token request
	"os"            // reading environment variables (os.Getenv = process.env)
	"strconv"       // converting strings to numbers (strconv.Atoi = Number(...))
	"strings"       // string helpers: Join, NewReader
	"sync"          // sync.Mutex, a lock so two requests don't change the cache at once
	"time"          // time.Time (a moment), time.Duration (a length of time)
)

// CacheSeconds is how long one Spotify answer is reused, here and in the route's CDN headers,
// so Spotify sees about two calls a minute however many people have the page open.
//
// `const` declares a constant. It has no type written, so it is an "untyped constant": Go treats
// it as a plain number that takes whatever type the place it is used in needs. That is why
// `CacheSeconds * time.Second` below works without a conversion (it becomes a time.Duration),
// and why the route can print it with %d as an integer. It is exported (capital C) because the
// route in another package reads it.
const CacheSeconds = 30

// Listening is the JSON answer the browser receives. It must match the TypeScript type
// `Listening` in src/features/off-the-clock/spotify.ts, which the NowPlaying component reads.
//
// A `struct` is a fixed set of named fields, like a TypeScript object type. Each line is
// the field name, then its type, then a tag in backticks.
//
// The text in backticks after each field is a "struct tag". The encoding/json package reads it
// to know the JSON key name: field `Title` is written as `"title"`. The tags are needed because
// encoding/json can only see exported (capitalised) fields, while the browser expects lowercase
// keys. So the field is capitalised for Go and the tag gives the lowercase name for JSON.
//
// The resulting JSON looks like:
//
//	{"title":"Says","artist":"Nils Frahm, Ólafur Arnalds","url":"https://open.spotify.com/track/1","playing":true}
type Listening struct {
	Title   string `json:"title"`
	Artist  string `json:"artist"`
	URL     string `json:"url"`
	Playing bool   `json:"playing"` // true = playing now; false = the last played track
}

// track is the part of a Spotify "track object" that we need. Spotify sends many more fields;
// encoding/json silently ignores any JSON key that has no matching field here, so we only
// declare what we use. A field that is missing from the JSON keeps its "zero value" ("" for a
// string, nil for a slice), instead of being undefined like in JavaScript.
//
// It is lowercase (private) because only this file uses it.
type track struct {
	// "track" for songs. Podcast episodes say "episode"; we skip those.
	Type string `json:"type"`
	Name string `json:"name"`

	// `[]struct{ Name string }` is a slice (Go's resizable array) of small anonymous structs.
	// Spotify sends `"artists": [{"name": "..."}, ...]` and we only keep each artist's name.
	// Writing the struct inline saves declaring a separate named type used in one place only.
	Artists []struct {
		Name string `json:"name"`
	} `json:"artists"`

	// Spotify sends `"external_urls": {"spotify": "https://open.spotify.com/..."}`.
	// An inline struct again, this time a single object rather than a list.
	ExternalURLs struct {
		Spotify string `json:"spotify"`
	} `json:"external_urls"`
}

// listening converts a Spotify track into our own Listening answer.
//
// Syntax: `func (t track) listening(playing bool) *Listening`
//   - `(t track)` before the name is the "receiver": this makes `listening` a method of the
//     track type, called as `someTrack.listening(true)`. `t` plays the role of `this`.
//     It receives a copy of the track, which is fine because it only reads it.
//   - `(playing bool)` is the parameter list: name first, then type (the reverse of TypeScript).
//   - `*Listening` is the return type: a pointer to a Listening. See the end of the function
//     for why it is a pointer.
func (t track) listening(playing bool) *Listening {
	// make([]string, n) creates a slice of n empty strings, sized up front because we know how
	// many artists there are.
	artists := make([]string, len(t.Artists))

	// `for i, artist := range t.Artists` loops over the slice, giving the index `i` and the
	// element `artist` each time, like `t.Artists.forEach((artist, i) => ...)`.
	// `:=` declares a new variable and sets it, with the type worked out by Go (like `const x =`).
	for i, artist := range t.Artists {
		artists[i] = artist.Name
	}

	// `Listening{a, b, c, d}` creates a struct by listing values in field order:
	// Title, Artist, URL, Playing. The `&` in front gives back its address (a pointer).
	//
	// Why a pointer: a pointer can be nil, and encoding/json writes a nil pointer as `null`.
	// That gives us a natural "no track" value: Get returns nil, the browser receives `null`,
	// and the page shows its written fallback text.
	return &Listening{t.Name, strings.Join(artists, ", "), t.ExternalURLs.Spotify, playing}
}

// Client owns the per-process token, result cache and Spotify rate-limit cooldown.
// The mutex also makes concurrent requests share a single Spotify fetch.
//
// One Client is created when the Go server process starts (see the `var listening` line in
// route.go) and lives for as long as the process. Next.js keeps that process running between
// requests, so the fields below remember things from one request to the next. They take the
// place of the module-level `let cached`, `let result` and `let blockedUntil` variables in the
// old TypeScript file.
type Client struct {
	// mu is a lock. Go serves each incoming HTTP request on its own goroutine (a lightweight
	// thread), so several requests can run Get at exactly the same time, truly in parallel.
	// Without a lock, two of them could read and write the fields below at once and corrupt
	// them. Only one goroutine can hold the lock; the others wait in mu.Lock() until it is free.
	// (JavaScript runs one thing at a time, so the TypeScript version did not need this.)
	mu sync.Mutex

	// httpClient sends the HTTP requests to Spotify (our `fetch`). It is a pointer (*http.Client)
	// because the http package's methods work on a shared client, and the tests replace its
	// Transport (the part that actually talks to the network) with a fake.
	httpClient *http.Client

	// now returns the current time. Its type `func() time.Time` means "a function that takes
	// nothing and returns a time.Time". The real program uses time.Now; the tests put in a
	// fake clock they can move forward, so they can check "after 30 seconds" without waiting.
	now func() time.Time

	// The Spotify access token and the moment it stops being valid. "" means "no token yet".
	token      string
	tokenUntil time.Time

	// The last answer and the moment it stops being reused. result can be nil ("no track").
	result      *Listening
	resultUntil time.Time

	// If Spotify answers 429 Too Many Requests, we must not call it again until this moment.
	blockedUntil time.Time

	// Note: a time.Time that was never set is the "zero time" (1 January of year 1). Every real
	// moment is after it, so `now.Before(zeroTime)` is false. That is why a brand-new Client
	// sees "no cached result, not blocked, no valid token" without any extra setup.
}

// New creates a ready-to-use Client.
//
// Go has no constructors or `new ClassName()`. A plain function called New that returns a
// pointer to a filled-in struct is the usual replacement.
//
// `&Client{...}` creates a Client and returns its address. Only two fields are set by name; every
// other field starts at its zero value (empty token, nil result, zero times, unlocked mutex).
// It returns a pointer so every caller shares this one Client and its cache, instead of each
// getting its own copy.
func New() *Client {
	return &Client{
		// Give up on any Spotify request that takes longer than 10 seconds. The default
		// http.Client has no timeout at all, which could leave a visitor waiting forever.
		httpClient: &http.Client{Timeout: 10 * time.Second},
		// `time.Now` without parentheses is the function itself, not a call to it. We store the
		// function and call it later as c.now().
		now: time.Now,
	}
}

// Get returns nil when Spotify isn't configured, has no history, or fails.
//
// `(c *Client)` makes Get a method on a *pointer* to Client. Pointer receivers are needed here
// because Get changes the Client's fields (with a copy, the changes would be lost), and because
// a sync.Mutex must never be copied.
//
// `ctx context.Context` carries the cancellation signal of the visitor's request. If the
// visitor closes the tab, ctx is cancelled and any Spotify request made with it stops early.
func (c *Client) Get(ctx context.Context) *Listening {
	// Take the lock. `defer` schedules c.mu.Unlock() to run when Get returns, whichever
	// `return` line that happens on, a bit like a `finally` block. This keeps lock and unlock
	// next to each other and makes it impossible to forget the unlock.
	//
	// The lock is held for the whole function, including the Spotify calls. That is on purpose:
	// if 20 visitors arrive at once, the first one fetches from Spotify while the other 19 wait
	// at Lock(). When they get the lock, the fresh result is already cached, so they return it
	// without calling Spotify. This is the "share a single Spotify fetch" behaviour. The
	// TypeScript version did the same by caching the Promise.
	c.mu.Lock()
	defer c.mu.Unlock()

	now := c.now()

	// Return the cached answer if it is still fresh, or if Spotify told us to back off (429).
	// While blocked we return whatever we had, which after a 429 is nil (JSON null).
	if now.Before(c.resultUntil) || now.Before(c.blockedUntil) {
		return c.result
	}

	// fetch returns two values: the answer and an error. Go functions can return several values
	// and the caller receives them in order.
	value, err := c.fetch(ctx)

	// A disconnected caller must not cache a failure for other visitors.
	//
	// ctx.Err() is not nil when this visitor's request was cancelled (they left the page). Then
	// the fetch most likely failed because of that, not because Spotify is down. Caching that
	// failure would show the fallback text to everyone else for 30 seconds, so we return nil to
	// the visitor who has left anyway, and leave the cache untouched for the next request.
	if ctx.Err() != nil {
		return nil
	}

	// Save the answer for 30 seconds. A failure (nil) is cached too, on purpose: if Spotify is
	// down, we ask again in 30 seconds instead of on every single request.
	c.result = value
	c.resultUntil = now.Add(CacheSeconds * time.Second)
	if err != nil {
		// %v prints a value in its default format; for an error that is its message.
		// The output looks like "spotify: /v1/me/player/currently-playing: 503".
		log.Printf("spotify: %v", err)
	}
	return c.result
}

// request sends one HTTP request to Spotify and decodes the JSON answer into dest.
// It returns the HTTP status code and an error. It is shared by the token request and the two
// player requests, so the 401 and 429 handling lives in one place (like `check` in the old
// TypeScript file).
//
// `dest any`: `any` means "a value of any type" (like `unknown` in TypeScript). The caller
// passes a pointer to the struct it wants filled in, for example `&body`, and json.Decode
// writes the answer into that struct. This is how one function can fill different shapes.
//
// It changes c.token and c.blockedUntil without taking the lock itself. That is safe only
// because its callers run inside Get, which already holds the lock.
func (c *Client) request(req *http.Request, dest any) (int, error) {
	// Send the request. This is where the network is actually used.
	res, err := c.httpClient.Do(req)
	if err != nil {
		// No response at all: offline, DNS failure, timeout or cancelled. 0 = "no status".
		return 0, err
	}
	// The response body is a stream that must be closed to free the connection for reuse.
	// `defer` closes it when request returns, after we have read it.
	defer res.Body.Close()

	// 401 Unauthorized: the token was revoked or expired early. Forget it, so the next fetch
	// asks Spotify for a new one.
	if res.StatusCode == http.StatusUnauthorized {
		c.token = ""
	}

	// 429 Too Many Requests: Spotify says how many seconds to wait in the Retry-After header.
	if res.StatusCode == http.StatusTooManyRequests {
		// strconv.Atoi turns text into an int and fails on anything that is not a whole number
		// (an empty header, or the date form Retry-After can also use).
		//
		// `seconds, err := ...` declares a new `err` that only exists inside this `if` block.
		// It hides the outer `err` for these few lines, which is harmless here.
		seconds, err := strconv.Atoi(res.Header.Get("Retry-After"))
		if err != nil || seconds <= 0 {
			seconds = 60 // header missing, unreadable or nonsense: wait a minute
		}
		// time.Duration(seconds) converts the int into a Duration. Go never converts number
		// types silently, so `seconds * time.Second` would not compile: seconds is an `int`
		// variable, while time.Second is a `time.Duration`. (The untyped constant CacheSeconds
		// in Get did not need this.)
		c.blockedUntil = c.now().Add(time.Duration(seconds) * time.Second)
	}

	// Any status outside 200-299 is a failure. fmt.Errorf builds an error value with a message:
	// %s inserts a string and %d an integer, giving e.g. "/api/token: 400".
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return res.StatusCode, fmt.Errorf("%s: %d", req.URL.Path, res.StatusCode)
	}

	// 204 No Content: success with no body (Spotify sends it from /currently-playing when
	// nothing is playing). There is no JSON to read, so dest keeps its zero values.
	if res.StatusCode == http.StatusNoContent {
		return res.StatusCode, nil
	}

	// Read the JSON from the body and fill dest. Decode returns an error if the JSON is
	// broken, and that becomes our error result. (nil means success.)
	return res.StatusCode, json.NewDecoder(res.Body).Decode(dest)
}

// accessToken returns a Spotify access token, asking Spotify for a new one only when needed.
//
// Spotify uses OAuth: a long-lived "refresh token" (stored in the SPOTIFY_REFRESH_TOKEN
// environment variable, created once with `npm run spotify:auth`) is exchanged for a short-lived
// "access token" (valid about an hour) that the player endpoints accept.
//
// Results:
//   - ("", nil): Spotify is not configured. This is not an error, so nothing is logged.
//   - ("", err): asking Spotify for a token failed.
//   - (token, nil): a usable token.
func (c *Client) accessToken(ctx context.Context) (string, error) {
	// Read three environment variables in one line: Go can assign several variables at once.
	// os.Getenv returns "" when a variable is not set.
	id, secret, refresh := os.Getenv("SPOTIFY_CLIENT_ID"), os.Getenv("SPOTIFY_CLIENT_SECRET"), os.Getenv("SPOTIFY_REFRESH_TOKEN")
	if id == "" || secret == "" || refresh == "" {
		return "", nil
	}

	// Reuse the token we already have while it is still valid.
	if c.token != "" && c.now().Before(c.tokenUntil) {
		return c.token, nil
	}

	// Build the form body `grant_type=refresh_token&refresh_token=...`.
	// url.Values is a map from a key to a list of values (map[string][]string), because a form
	// can repeat a key. `{"refresh_token"}` is a one-item list. Encode() produces the text and
	// takes care of escaping, like `new URLSearchParams({...}).toString()`.
	form := url.Values{"grant_type": {"refresh_token"}, "refresh_token": {refresh}}

	// Prepare (not send yet) a POST request. "WithContext" ties it to ctx, so it is abandoned if
	// the visitor's request is cancelled. strings.NewReader turns the string into the stream
	// type that a request body must be.
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://accounts.spotify.com/api/token", strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}

	// SetBasicAuth adds `Authorization: Basic base64(id:secret)`, the same header the
	// TypeScript version built by hand with Buffer.from(...).toString('base64').
	req.SetBasicAuth(id, secret)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	// `var body struct {...}` declares a variable whose type is an anonymous struct written in
	// place: the two fields we need from Spotify's answer. It starts empty ("" and 0).
	var body struct {
		Token     string `json:"access_token"`
		ExpiresIn int    `json:"expires_in"` // lifetime in seconds, usually 3600
	}

	// `if x, err := f(); err != nil { ... }` runs f, then checks the condition. Variables declared
	// this way only exist inside the if. `_` throws away a result we don't need (the status).
	// `&body` passes a pointer, so request can fill in our `body` variable.
	if _, err := c.request(req, &body); err != nil {
		return "", err
	}
	// Spotify answered 200 but without a usable token: treat it as a failure.
	if body.Token == "" || body.ExpiresIn <= 0 {
		return "", fmt.Errorf("invalid token response")
	}

	// Remember the token. It is considered expired 60 seconds early, so we never send a token
	// that runs out while the request is on its way.
	c.token = body.Token
	c.tokenUntil = c.now().Add(time.Duration(body.ExpiresIn-60) * time.Second)
	return c.token, nil
}

// fetch asks Spotify for the current track, falling back to the last played one.
// It returns (nil, nil) when Spotify is not configured or there is no listening history, which
// are not errors, and (nil, err) when something failed.
func (c *Client) fetch(ctx context.Context) (*Listening, error) {
	token, err := c.accessToken(ctx)
	// Stop here if getting a token failed (err is set) or Spotify is not configured
	// (token is "" and err is nil). Either way we return nil and pass err along.
	if err != nil || token == "" {
		return nil, err
	}

	// `get` is a function stored in a variable, like `const get = (path, dest) => ...` in
	// TypeScript. It is a closure: it can use `ctx` and `token` from the surrounding function,
	// so the two calls below only pass what differs. It is defined inside fetch because nothing
	// else needs it.
	get := func(path string, dest any) (int, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.spotify.com/v1/me/player"+path, nil)
		if err != nil {
			return 0, err
		}
		req.Header.Set("Authorization", "Bearer "+token)
		return c.request(req, dest)
	}

	// The shape of the /currently-playing answer that we care about.
	// Item is a *pointer* to a track so it can be nil: Spotify sends `"item": null` for some
	// states, and nil lets us tell "no item" apart from "an item with empty fields".
	// (This local variable is named `now` like the clock field c.now, but they are unrelated.)
	var now struct {
		Playing bool   `json:"is_playing"`
		Item    *track `json:"item"`
	}
	status, err := get("/currently-playing", &now)
	if err != nil {
		return nil, err
	}

	// Use the current track only when all of these hold:
	//   - status 200 (204 means nothing is playing, and `now` stayed empty),
	//   - Spotify says it is playing (not paused),
	//   - there is an item,
	//   - and the item is a song ("track"), not a podcast episode or an ad.
	// `now.Item.Type` is safe because `&&` stops at the first false part, so it is only read
	// when Item is not nil.
	if status == http.StatusOK && now.Playing && now.Item != nil && now.Item.Type == "track" {
		return now.Item.listening(true), nil
	}

	// Otherwise ask for the single most recently played track.
	// Spotify's answer looks like `{"items": [{"track": {...}}]}`.
	var recent struct {
		Items []struct {
			Track track `json:"track"`
		} `json:"items"`
	}
	if _, err := get("/recently-played?limit=1", &recent); err != nil {
		return nil, err
	}
	// No history at all (a new account): nothing to show, but nothing went wrong either.
	if len(recent.Items) == 0 {
		return nil, nil
	}
	return recent.Items[0].Track.listening(false), nil
}
