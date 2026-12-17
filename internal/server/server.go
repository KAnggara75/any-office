package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	office "antigravity-monitor"
	"antigravity-monitor/internal/local"
	"antigravity-monitor/internal/proxy"
)

// NewMux builds the HTTP handler for the Any Office monitor server.
func NewMux(lsAddr, csrfToken string) http.Handler {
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
		_, _ = w.Write(office.IndexHTML)
	})

	mux.HandleFunc("/library", serveHTML("library.html"))
	mux.HandleFunc("/character", serveHTML("character.html"))

	mux.Handle("/assets/gba/", http.StripPrefix("/assets/gba/", http.FileServer(http.Dir("assets/gba"))))
	mux.Handle("/js/", http.StripPrefix("/js/", http.FileServer(http.Dir("js"))))
	mux.HandleFunc("/assets/atlas.png", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		if data, err := os.ReadFile("assets/scandi-wood/build/atlas.png"); err == nil {
			_, _ = w.Write(data)
			return
		}
		_, _ = w.Write(office.AtlasPNG)
	})
	mux.HandleFunc("/assets/atlas.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(office.AtlasJSON)
	})

	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		proxy.WriteJSON(w, http.StatusOK, map[string]any{
			"ok":        lsAddr != "" && csrfToken != "",
			"lsAddress": lsAddr,
			"runtime":   "go",
		})
	})
	mux.HandleFunc("/api/conversations", proxy.ConversationHandler(client, lsAddr, csrfToken, "ListConversations"))
	mux.HandleFunc("/api/conversation", proxy.ConversationHandler(client, lsAddr, csrfToken, "GetConversation"))
	mux.HandleFunc("/api/characters", charactersHandler)
	mux.HandleFunc("/api/agent-states", agentStatesHandler)
	mux.HandleFunc("/api/last-entry", lastEntryHandler)
	mux.HandleFunc("/api/reload", reloadHandler)

	return mux
}

func serveHTML(path string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if data, err := os.ReadFile(path); err == nil {
			_, _ = w.Write(data)
			return
		}
		http.NotFound(w, r)
	}
}

func charactersHandler(w http.ResponseWriter, r *http.Request) {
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
	proxy.WriteJSON(w, http.StatusOK, items)
}

func agentStatesHandler(w http.ResponseWriter, r *http.Request) {
	matches, _ := filepath.Glob("/tmp/tmux_agent_state_*.json")
	states := make(map[string]string)
	for _, m := range matches {
		if strings.HasSuffix(m, "_global.json") {
			continue
		}
		data, err := os.ReadFile(m)
		if err != nil {
			continue
		}
		var payload struct {
			ConversationID string `json:"conversation_id"`
			AgentState     string `json:"agent_state"`
		}
		if err := json.Unmarshal(data, &payload); err == nil && payload.ConversationID != "" {
			states[payload.ConversationID] = payload.AgentState
		}
	}
	proxy.WriteJSON(w, http.StatusOK, states)
}

func lastEntryHandler(w http.ResponseWriter, r *http.Request) {
	cid := r.URL.Query().Get("id")
	proxy.WriteJSON(w, http.StatusOK, local.LastEntry(cid))
}

func reloadHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	flusher, ok := w.(http.Flusher)
	if !ok {
		return
	}

	latestMod := func() time.Time {
		var latest time.Time
		files := []string{"index.html"}
		if jsFiles, err := filepath.Glob("js/*.js"); err == nil {
			files = append(files, jsFiles...)
		}
		for _, p := range files {
			if info, err := os.Stat(p); err == nil && info.ModTime().After(latest) {
				latest = info.ModTime()
			}
		}
		return latest
	}

	lastMod := latestMod()
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case <-ticker.C:
			if cur := latestMod(); cur.After(lastMod) {
				lastMod = cur
				_, _ = fmt.Fprintf(w, "data: reload\n\n")
				flusher.Flush()
			}
		}
	}
}
