package route

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"

	"github.com/mark-fender/mark-fender-portfolio/internal/spotify"
)

var listening = spotify.New()

func GET(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", fmt.Sprintf("public, s-maxage=%[1]d, stale-while-revalidate=%[1]d", spotify.CacheSeconds))
	if err := json.NewEncoder(w).Encode(listening.Get(r.Context())); err != nil {
		log.Printf("listening response: %v", err)
	}
}
