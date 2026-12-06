// Tests for spotify.go. Run them with `npm run test:go`, which adds `-race` (see below).
//
// How these tests work without touching the real Spotify:
//   - Fake network: an http.Client sends requests through its Transport. setup() swaps in a
//     fake Transport that answers from a list of prepared replies and records which URLs were
//     requested. Nothing goes over the internet.
//   - Fake clock: Client.now is replaced by a function returning a time the test controls, so
//     a test can jump 30 seconds ahead instantly to check cache expiry.
//
// This file is in the same package as spotify.go (`package spotify`), so it can reach private
// fields such as c.now and c.httpClient. A test in another package could not.
//
// About `-race`: npm run test:go runs `go test -race`, which turns on Go's race detector. It
// watches memory while the tests run and fails if two goroutines touch the same variable at the
// same time without a lock. TestCurrentTrackAndConcurrentCache starts 20 goroutines at once,
// so this proves the mutex in Client really protects its fields.
package spotify

import (
	"context"       // context.Background(): a context that is never cancelled
	"encoding/json" // json.Marshal, to check the exact JSON the browser receives
	"errors"        // errors.New, to create simple error values
	"io"            // io.NopCloser, to build a fake response body
	"net/http"      // http.Request, http.Response, http.Header
	"strings"       // strings.NewReader, to turn a string into a readable body
	"sync"          // sync.WaitGroup, to wait for many goroutines to finish
	"testing"       // the test framework
	"time"          // time.Date, time.Second, ...
)

// transportFunc lets a plain function act as an http.Client's Transport.
//
// `type transportFunc func(...)` declares a new named type whose underlying type is a function
// type. Because it is a named type, it can have methods.
//
// http.Client needs its Transport to be an http.RoundTripper, which is an *interface*: anything
// that has a method `RoundTrip(*http.Request) (*http.Response, error)`. Go interfaces are
// satisfied implicitly: there is no `implements` keyword. A type counts as a RoundTripper simply
// because it has that method.
//
// The method below gives transportFunc that method, and all it does is call the function
// itself. So `transportFunc(func(r *http.Request) (...) {...})` turns any matching function
// into a Transport. (The standard library uses the same trick for http.HandlerFunc.)
type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// reply is one prepared answer from the fake Spotify.
//   - status: the HTTP status code. 0 is special: it means "no response at all" and makes the
//     fake transport return a network error, as if the server were offline.
//   - body: the response body text.
//   - retry: the value of the Retry-After header (only matters for 429 answers).
//
// `body, retry string` declares two fields of the same type on one line.
type reply struct {
	status      int
	body, retry string
}

// Sample Spotify answers. Text in backticks is a "raw string": backslashes and double quotes
// inside it need no escaping, which makes it handy for JSON.
const tokenJSON = `{"access_token":"at","expires_in":3600}`
const currentJSON = `{"is_playing":true,"item":{"type":"track","name":"Says","artists":[{"name":"Nils Frahm"},{"name":"Ólafur Arnalds"}],"external_urls":{"spotify":"https://open.spotify.com/track/1"}}}`
const recentJSON = `{"items":[{"track":{"name":"Ambre","artists":[{"name":"Nils Frahm"}],"external_urls":{"spotify":"https://open.spotify.com/track/2"}}}]}`

// setup builds a Client wired to a fake Spotify and a fake clock. Every test starts with it.
//
// `replies ...reply` is a variadic parameter: the caller can pass any number of reply values,
// and inside the function `replies` is a slice ([]reply) of them. The fake Spotify answers
// requests with these replies in order, one per request.
//
// It returns three things:
//   - the Client to test,
//   - *time.Time: a pointer to the fake clock's time. The test moves time forward by writing
//     through the pointer, e.g. `*now = now.Add(30 * time.Second)`.
//   - *[]string: a pointer to the list of requested URLs, so the test can check which Spotify
//     calls were made, and how many.
//
// Both are pointers because the test must see the same variables that setup's functions keep
// changing. Returning `now` or `paths` themselves would hand back copies taken at return time,
// which would never change afterwards.
func setup(t *testing.T, replies ...reply) (*Client, *time.Time, *[]string) {
	// t.Helper() marks this as a helper, so a failure is reported at the line in the test that
	// called setup, not at a line inside setup.
	t.Helper()

	// Give the client credentials, so it believes Spotify is configured.
	t.Setenv("SPOTIFY_CLIENT_ID", "id")
	t.Setenv("SPOTIFY_CLIENT_SECRET", "secret")
	t.Setenv("SPOTIFY_REFRESH_TOKEN", "rt")

	// The fake clock starts at a fixed moment. The function below returns `now` each time it
	// is called. It is a closure: it uses the variable `now` itself, not a copy, so when a test
	// changes `now` through the returned pointer, the client's clock changes too.
	now := time.Date(2026, 11, 24, 12, 0, 0, 0, time.UTC)
	paths := []string{} // an empty slice of strings, filled by the fake transport below
	c := New()
	c.now = func() time.Time { return now }

	// Replace the part of the HTTP client that talks to the network. Every request the client
	// makes now runs this function instead.
	c.httpClient.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
		// Record the request path and query, e.g. "/v1/me/player/currently-playing".
		// append returns a new slice (it may have had to grow), so the result is stored back
		// into `paths`.
		paths = append(paths, r.URL.RequestURI())

		// Check that the client sends correct requests. t.Error marks the test as failed but
		// lets it continue, so all problems are reported at once.
		if r.URL.Host == "accounts.spotify.com" {
			// The token request: Basic auth with the client ID and secret...
			id, secret, ok := r.BasicAuth()
			if !ok || id != "id" || secret != "secret" {
				t.Error("incorrect token credentials")
			}
			// ...sent as a POST with a URL-encoded form...
			if r.Method != "POST" || r.Header.Get("Content-Type") != "application/x-www-form-urlencoded" {
				t.Error("incorrect token request")
			}
			// ...that asks to exchange the refresh token.
			if err := r.ParseForm(); err != nil || r.Form.Get("grant_type") != "refresh_token" || r.Form.Get("refresh_token") != "rt" {
				t.Error("incorrect refresh form")
			}
		} else if r.URL.Host != "api.spotify.com" || r.Header.Get("Authorization") != "Bearer at" {
			// Any other request must go to the player API with the token from tokenJSON ("at").
			t.Error("incorrect Spotify API request")
		}

		// More requests than prepared replies means the client called Spotify when it should
		// have used its cache or waited out a cooldown.
		if len(replies) == 0 {
			t.Error("unexpected Spotify request")
			return nil, errors.New("unexpected request")
		}

		// Take the first reply off the list. `replies[1:]` is everything from index 1 on (a
		// "slice expression", like .slice(1) in JavaScript).
		next := replies[0]
		replies = replies[1:]

		// Status 0 simulates a network failure: no response, only an error.
		if next.status == 0 {
			return nil, errors.New("offline")
		}

		// Build the fake response. Body must be an io.ReadCloser (something you can read and
		// close). strings.NewReader can be read but has no Close, and io.NopCloser adds a Close
		// that does nothing.
		return &http.Response{StatusCode: next.status, Header: http.Header{"Retry-After": []string{next.retry}}, Body: io.NopCloser(strings.NewReader(next.body))}, nil
	})
	return c, &now, &paths
}

// TestMissingCredentials: if any one of the three environment variables is empty, Get returns
// nil and makes no request at all.
func TestMissingCredentials(t *testing.T) {
	// A "table-driven" test: loop over the cases and run each as a subtest.
	// `[]string{...}` is a slice literal, like an array literal in JavaScript.
	for _, name := range []string{"SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN"} {
		// t.Run runs a named subtest, so a failure says which variable was being tested.
		t.Run(name, func(t *testing.T) {
			c, _, paths := setup(t) // no replies: any request would fail the test
			t.Setenv(name, "")      // blank out the one variable under test
			// `*paths` reads the slice the pointer points to.
			if got := c.Get(context.Background()); got != nil || len(*paths) != 0 {
				t.Fatalf("got %v, requests %v", got, *paths)
			}
		})
	}
}

// TestCurrentTrackAndConcurrentCache checks three things:
//  1. 20 simultaneous requests cause only one token call and one player call, and all 20 get
//     the right track (the mutex makes them share one fetch).
//  2. The JSON matches exactly what the browser's TypeScript code expects.
//  3. The cache lasts exactly 30 seconds, and the token is reused after it expires.
func TestCurrentTrackAndConcurrentCache(t *testing.T) {
	// Prepared replies: token, current track, and a second current track for after the cache
	// expires. If the cache did not work, the 20 requests would run out of replies.
	c, now, paths := setup(t, reply{200, tokenJSON, ""}, reply{200, currentJSON, ""}, reply{200, currentJSON, ""})

	// A WaitGroup counts running goroutines: Add(1) before starting each one, Done() when it
	// finishes, and Wait() blocks until the count is back to zero.
	var wg sync.WaitGroup
	// `for range 20` repeats 20 times (Go 1.22+). There is no loop variable because none is
	// needed.
	for range 20 {
		wg.Add(1)
		// `go func() {...}()` starts the function on a new goroutine and moves on immediately
		// without waiting for it. All 20 calls to Get therefore run at the same time.
		go func() {
			defer wg.Done()
			got := c.Get(context.Background())
			// Structs can be compared with `!=` when all their fields can; it compares field by
			// field. `*got` reads the Listening the pointer points to. The parentheses around
			// the struct literal are required: without them, Go would read the `{` as the
			// start of the if block.
			//
			// t.Errorf (not t.Fatalf) because Fatal may only be called from the test's own
			// goroutine, not from one it started.
			if got == nil || *got != (Listening{"Says", "Nils Frahm, Ólafur Arnalds", "https://open.spotify.com/track/1", true}) {
				t.Errorf("got %+v", got)
			}
		}()
	}
	wg.Wait()

	// json.Marshal turns a value into JSON bytes. This checks the field names and order the
	// browser receives.
	encoded, err := json.Marshal(c.Get(context.Background()))
	if err != nil || string(encoded) != `{"title":"Says","artist":"Nils Frahm, Ólafur Arnalds","url":"https://open.spotify.com/track/1","playing":true}` {
		t.Fatalf("listening JSON contract: %s, %v", encoded, err)
	}

	// Move the clock to one nanosecond before the 30 seconds are up: still cached, so still
	// only 2 requests in total (token and current track).
	// `now` is a *time.Time here. `now.Add(...)` works directly on the pointer (Go dereferences
	// it automatically for method calls), and `*now = ...` writes the new time into the clock.
	*now = now.Add(30*time.Second - time.Nanosecond)
	c.Get(context.Background())
	if len(*paths) != 2 {
		t.Fatalf("cache missed: %v", *paths)
	}

	// Exactly 30 seconds: the cache has expired, so there is a 3rd request. It must go straight
	// to currently-playing, because the token is still valid and must be reused.
	*now = now.Add(time.Nanosecond)
	c.Get(context.Background())
	if len(*paths) != 3 || (*paths)[2] != "/v1/me/player/currently-playing" {
		t.Fatalf("result expired without reusing token: %v", *paths)
	}
}

// TestRecentFallback: whenever /currently-playing has no usable song, the client asks for the
// last played track instead. Each body below is one such case:
//   - "" sent with status 204: nothing is playing,
//   - is_playing false: paused,
//   - item null: nothing to show,
//   - type "episode": a podcast, which we don't show,
//   - item {}: an item without a type.
func TestRecentFallback(t *testing.T) {
	for _, body := range []string{"", `{"is_playing":false}`, `{"is_playing":true,"item":null}`, `{"is_playing":true,"item":{"type":"episode"}}`, `{"is_playing":true,"item":{}}`} {
		t.Run(body, func(t *testing.T) {
			status := 200
			if body == "" {
				status = 204
			}
			c, _, paths := setup(t, reply{200, tokenJSON, ""}, reply{status, body, ""}, reply{200, recentJSON, ""})
			got := c.Get(context.Background())
			// playing is false, because this is the last played track, not the current one.
			if got == nil || *got != (Listening{"Ambre", "Nils Frahm", "https://open.spotify.com/track/2", false}) {
				t.Fatalf("got %+v", got)
			}
			// The 3rd request (index 2) must be the recently-played call.
			if (*paths)[2] != "/v1/me/player/recently-played?limit=1" {
				t.Fatal(*paths)
			}
		})
	}
}

// TestFailuresReturnNull: every kind of failure gives nil (JSON null), and the client makes
// exactly the requests needed to reach that failure, then stops.
func TestFailuresReturnNull(t *testing.T) {
	// A map from case name to the replies for that case. `map[string][]reply` means "keys are
	// strings, values are slices of reply". Inside the literal, `{{400, `{}`, ""}}` is a slice
	// holding one reply; Go lets you leave out the type name `reply` there.
	cases := map[string][]reply{
		"token denied":         {{400, `{}`, ""}},
		"offline":              {{0, "", ""}},
		"invalid token JSON":   {{200, `{`, ""}},
		"empty token":          {{200, `{}`, ""}},
		"invalid current JSON": {{200, tokenJSON, ""}, {200, `{`, ""}},
		"current unavailable":  {{200, tokenJSON, ""}, {503, "", ""}},
		"recent unavailable":   {{200, tokenJSON, ""}, {204, "", ""}, {503, "", ""}},
		"invalid recent JSON":  {{200, tokenJSON, ""}, {204, "", ""}, {200, `{`, ""}},
		"no history":           {{200, tokenJSON, ""}, {204, "", ""}, {200, `{"items":[]}`, ""}},
	}
	// Ranging over a map gives each key and value. Go visits map entries in a random order on
	// purpose, which also shows that no case depends on another.
	for name, replies := range cases {
		t.Run(name, func(t *testing.T) {
			c, _, paths := setup(t, replies...) // `replies...` spreads the slice into the variadic parameter
			if c.Get(context.Background()) != nil {
				t.Fatal("expected null")
			}
			// One request per prepared reply: none skipped, and none extra (an extra one would
			// already have failed in the fake transport).
			if len(*paths) != len(replies) {
				t.Fatalf("failed result was not cached: %v", *paths)
			}
		})
	}
}

// TestTokenRefresh: the client gets a new access token in two situations:
//   - "expiry": the token is older than its lifetime minus 60 seconds (3600 - 60 = 3540 s),
//   - "revoked": Spotify answered 401, so the token was thrown away.
//
// In both, the 2nd Get must make a new token request (path index 2 is /api/token) before
// asking for the track again.
func TestTokenRefresh(t *testing.T) {
	for _, revoked := range []bool{false, true} {
		// `map[bool]string{...}[revoked]` creates a tiny map and looks up `revoked` in it at
		// once, a compact way to turn false/true into the subtest names "expiry"/"revoked".
		t.Run(map[bool]string{false: "expiry", true: "revoked"}[revoked], func(t *testing.T) {
			// Assign three variables at once. Defaults are for the "expiry" case: the first
			// track request succeeds, then 3540 seconds pass.
			status, body, elapsed := 200, currentJSON, 3540*time.Second
			if revoked {
				// The first track request gets 401, then only 30 seconds pass (enough for the
				// result cache to expire, but the token would still be valid by time).
				status, body, elapsed = 401, "", 30*time.Second
			}
			c, now, paths := setup(t, reply{200, tokenJSON, ""}, reply{status, body, ""}, reply{200, tokenJSON, ""}, reply{200, currentJSON, ""})
			c.Get(context.Background())
			*now = now.Add(elapsed)
			if c.Get(context.Background()) == nil || len(*paths) != 4 || (*paths)[2] != "/api/token" {
				t.Fatalf("token was not refreshed: %v", *paths)
			}
		})
	}
}

// TestRateLimitCooldown: after a 429 on the token request, the client stays quiet for the time
// in the Retry-After header, or 60 seconds when the header is missing, unreadable, zero or
// negative. After that it recovers.
func TestRateLimitCooldown(t *testing.T) {
	for _, retry := range []string{"120", "", "invalid", "0", "-1"} {
		t.Run(retry, func(t *testing.T) {
			c, now, paths := setup(t, reply{429, "", retry}, reply{200, tokenJSON, ""}, reply{200, currentJSON, ""})
			if c.Get(context.Background()) != nil {
				t.Fatal("expected null on 429")
			}
			delay := 60 * time.Second
			if retry == "120" {
				delay = 120 * time.Second
			}
			// One nanosecond before the cooldown ends: the 30-second cache has long expired,
			// but the client must still not call Spotify (still only the 1 request).
			*now = now.Add(delay - time.Nanosecond)
			if c.Get(context.Background()) != nil || len(*paths) != 1 {
				t.Fatal("retried before cooldown ended")
			}
			// Cooldown over: the client fetches again and gets a track.
			*now = now.Add(time.Nanosecond)
			if c.Get(context.Background()) == nil {
				t.Fatal("did not recover after cooldown")
			}
		})
	}
}

// TestNetworkFailureRecovers: a network error gives nil, and the client tries again once the
// 30-second cache has expired.
func TestNetworkFailureRecovers(t *testing.T) {
	c, now, _ := setup(t, reply{0, "", ""}, reply{200, tokenJSON, ""}, reply{200, currentJSON, ""})
	if c.Get(context.Background()) != nil {
		t.Fatal("expected null offline")
	}
	*now = now.Add(30 * time.Second)
	if c.Get(context.Background()) == nil {
		t.Fatal("did not recover")
	}
}

// TestCancelledFetchDoesNotCacheNull: if a visitor disconnects while the client is talking to
// Spotify, that visitor gets nil, but the failure is not cached. The very next visitor, with
// no clock change at all, gets the real track straight away.
//
// It runs once for each of the three Spotify calls, cancelling the visitor during that call.
func TestCancelledFetchDoesNotCacheNull(t *testing.T) {
	for _, path := range []string{"/api/token", "/v1/me/player/currently-playing", "/v1/me/player/recently-played"} {
		t.Run(path, func(t *testing.T) {
			// Build the reply list this case needs. To reach recently-played, currently-playing
			// must first answer 204 (nothing playing).
			replies := []reply{{200, tokenJSON, ""}}
			if path == "/v1/me/player/recently-played" {
				replies = append(replies, reply{204, "", ""})
			}
			replies = append(replies, reply{200, currentJSON, ""})
			c, _, _ := setup(t, replies...)

			// context.WithCancel makes a context plus a `cancel` function. Calling cancel() is
			// what happens when a visitor disconnects. `defer cancel()` makes sure it is
			// called when the test ends either way, which is the standard habit.
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()

			// Wrap the fake transport from setup in another one. The first request to `path`
			// cancels the context and fails the way a real cancelled request does. Every other
			// request is passed on to setup's fake transport as usual.
			transport := c.httpClient.Transport
			cancelled := false
			c.httpClient.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
				if r.URL.Path == path && !cancelled {
					cancelled = true
					cancel()
					return nil, r.Context().Err() // context.Canceled
				}
				return transport.RoundTrip(r)
			})

			// The visitor who disconnected gets nil...
			if c.Get(ctx) != nil {
				t.Fatal("expected null for cancelled fetch")
			}
			// ...and the next visitor gets the track immediately, proving nil was not cached.
			got := c.Get(context.Background())
			if got == nil || *got != (Listening{"Says", "Nils Frahm, Ólafur Arnalds", "https://open.spotify.com/track/1", true}) {
				t.Fatalf("healthy caller did not recover immediately: %+v", got)
			}
		})
	}
}

// TestPlaybackRateLimitCooldown: a 429 on one of the player endpoints (not the token endpoint)
// also pauses all calls for the Retry-After time (120 s here), even though the 30-second
// result cache expires sooner. Afterwards the client recovers using the token it already has,
// so only one new request is made.
func TestPlaybackRateLimitCooldown(t *testing.T) {
	for _, recent := range []bool{false, true} {
		t.Run(map[bool]string{false: "current", true: "recent"}[recent], func(t *testing.T) {
			// "current": the 429 comes from currently-playing.
			// "recent": currently-playing answers 204, and the 429 comes from recently-played.
			replies := []reply{{200, tokenJSON, ""}}
			if recent {
				replies = append(replies, reply{204, "", ""})
			}
			replies = append(replies, reply{429, "", "120"}, reply{200, currentJSON, ""})
			c, now, paths := setup(t, replies...)
			if c.Get(context.Background()) != nil {
				t.Fatal("expected null on 429")
			}
			calls := len(*paths)

			// 60 seconds later: the result cache has expired, but the cooldown has not.
			// No new request may be made.
			*now = now.Add(60 * time.Second)
			if c.Get(context.Background()) != nil || len(*paths) != calls {
				t.Fatal("ignored playback cooldown")
			}

			// 120 seconds after the 429: allowed again. Exactly one request (the track), with no
			// new token request, because the token is still valid.
			*now = now.Add(60 * time.Second)
			if c.Get(context.Background()) == nil || len(*paths) != calls+1 {
				t.Fatal("did not recover with cached token")
			}
		})
	}
}
