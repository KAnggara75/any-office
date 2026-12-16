package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

//go:embed index.html
var indexHTML []byte

//go:embed assets/scandi-wood/build/atlas.png
var atlasPNG []byte

//go:embed assets/scandi-wood/build/atlas.json
var atlasJSON []byte

func main() {
	port := os.Getenv("MONITOR_PORT")
	if port == "" {
		port = "8765"
	}
	lsAddr := os.Getenv("ANTIGRAVITY_LS_ADDRESS")
	csrfToken := os.Getenv("ANTIGRAVITY_CSRF_TOKEN")

	client := &http.Client{Timeout: 5 * time.Second}

	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if data, err := os.ReadFile("index.html"); err == nil {
			_, _ = w.Write(data)
			return
		}
		_, _ = w.Write(indexHTML)
	})

	mux.HandleFunc("/library", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if data, err := os.ReadFile("library.html"); err == nil {
			_, _ = w.Write(data)
			return
		}
		http.NotFound(w, r)
	})

	mux.Handle("/assets/gba/", http.StripPrefix("/assets/gba/", http.FileServer(http.Dir("assets/gba"))))

	mux.HandleFunc("/character", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if data, err := os.ReadFile("character.html"); err == nil {
			_, _ = w.Write(data)
			return
		}
		http.NotFound(w, r)
	})

	mux.HandleFunc("/api/characters", func(w http.ResponseWriter, r *http.Request) {
		type charItem struct {
			Category string `json:"category"`
			Name     string `json:"name"`
			Path     string `json:"path"`
		}
		var items []charItem
		_ = filepath.WalkDir("assets/gba", func(p string, d os.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			if strings.HasSuffix(strings.ToLower(d.Name()), ".png") {
				rel, _ := filepath.Rel("assets/gba", p)
				parts := strings.Split(filepath.ToSlash(rel), "/")
				cat := "Other"
				if len(parts) > 1 {
					cat = parts[0]
				}
				items = append(items, charItem{
					Category: cat,
					Name:     strings.TrimSuffix(d.Name(), filepath.Ext(d.Name())),
					Path:     "/assets/gba/" + filepath.ToSlash(rel),
				})
			}
			return nil
		})
		writeJSON(w, http.StatusOK, items)
	})

	mux.HandleFunc("/api/reload", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		flusher, ok := w.(http.Flusher)
		if !ok {
			return
		}

		var lastMod time.Time
		if info, err := os.Stat("index.html"); err == nil {
			lastMod = info.ModTime()
		}

		ticker := time.NewTicker(500 * time.Millisecond)
		defer ticker.Stop()

		for {
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
				if info, err := os.Stat("index.html"); err == nil && info.ModTime().After(lastMod) {
					lastMod = info.ModTime()
					_, _ = fmt.Fprintf(w, "data: reload\n\n")
					flusher.Flush()
				}
			}
		}
	})

	mux.HandleFunc("/assets/atlas.png", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(atlasPNG)
	})
	mux.HandleFunc("/assets/atlas.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(atlasJSON)
	})
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":        lsAddr != "" && csrfToken != "",
			"lsAddress": lsAddr,
			"runtime":   "go",
		})
	})

	mux.HandleFunc("/api/conversations", proxyHandler(client, lsAddr, csrfToken, "ListConversations"))
	mux.HandleFunc("/api/conversation", proxyHandler(client, lsAddr, csrfToken, "GetConversation"))

	addr := "127.0.0.1:" + port
	fmt.Printf("Antigravity Monitor (Go) running at http://%s\n", addr)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Fatal(err)
	}
}

func proxyHandler(client *http.Client, lsAddr, csrfToken, method string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		if lsAddr == "" || csrfToken == "" {
			writeJSON(w, http.StatusInternalServerError, map[string]string{
				"error": "ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN not set in environment",
			})
			return
		}

		body, err := io.ReadAll(r.Body)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		if len(body) == 0 {
			body = []byte("{}")
		}

		url := fmt.Sprintf("http://%s/product.v1.ConversationService/%s", lsAddr, method)
		req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, url, bytes.NewReader(body))
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Connect-Protocol-Version", "1")
		req.Header.Set("x-antigravity-csrf-token", csrfToken)

		resp, err := client.Do(req)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		defer resp.Body.Close()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, resp.Body)
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
