// Tests for route.go. Run them with `npm run test:go` (or `go test ./src/app/api/listening`).
//
// Go's rules for tests:
//   - A file whose name ends in _test.go is only compiled by `go test`. It is left out of the
//     normal build, and Next.js leaves it out of the compiled route too.
//   - Every function named TestXxx that takes `t *testing.T` is a test. `go test` finds and runs
//     them; there is no describe/it registration as in Vitest.
//   - This file is in the same package (`route`) as route.go, so it can call GET directly.
//
// These tests call GET as an ordinary Go function, without Next.js. That works because the
// route folder is a plain Go package. The e2e test in e2e/listening.spec.ts covers the full path
// through the running Next.js server.
package route

import (
	"net/http/httptest" // fake requests and responses for testing handlers without a server
	"testing"           // the test framework: testing.T, t.Fatal, t.Setenv, ...
)

// TestUnavailableListening checks the answer when Spotify is not configured: status 200, the
// JSON body `null`, a JSON content type and the 30-second CDN cache header. This is what the
// browser sees in development without Spotify credentials, and in the e2e tests.
func TestUnavailableListening(t *testing.T) {
	// t.Setenv sets an environment variable for this test only and restores the old value when
	// the test ends. One missing credential is enough to make the Spotify client return nil
	// without contacting Spotify.
	t.Setenv("SPOTIFY_REFRESH_TOKEN", "")

	// httptest.NewRecorder is a fake http.ResponseWriter that keeps everything written to it
	// (status, headers, body) so the test can inspect it afterwards.
	response := httptest.NewRecorder()

	// Call the handler directly with a fake GET request for /api/listening.
	GET(response, httptest.NewRequest("GET", "/api/listening", nil))

	// json.Encoder ends its output with a newline, hence "null\n" rather than "null".
	// t.Fatalf fails the test with a formatted message and stops it.
	if response.Code != 200 || response.Body.String() != "null\n" {
		t.Fatalf("got %d %s", response.Code, response.Body)
	}
	if response.Header().Get("Content-Type") != "application/json" {
		t.Fatal("missing JSON content type")
	}
	if response.Header().Get("Cache-Control") != "public, s-maxage=30, stale-while-revalidate=30" {
		t.Fatal("missing bounded CDN cache")
	}
}
