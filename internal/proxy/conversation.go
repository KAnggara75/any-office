package proxy

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"

	"antigravity-monitor/internal/local"
)

// ConversationHandler proxies POST requests to the local Antigravity ConversationService.
func ConversationHandler(client *http.Client, lsAddr, csrfToken, method string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			WriteJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		if lsAddr == "" || csrfToken == "" {
			if method == "ListConversations" {
				WriteJSON(w, http.StatusOK, local.ListConversations())
				return
			}
			WriteJSON(w, http.StatusInternalServerError, map[string]string{
				"error": "ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN not set in environment",
			})
			return
		}

		body, err := io.ReadAll(r.Body)
		if err != nil {
			WriteJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		if len(body) == 0 {
			body = []byte("{}")
		}

		url := fmt.Sprintf("http://%s/product.v1.ConversationService/%s", lsAddr, method)
		req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, url, bytes.NewReader(body))
		if err != nil {
			WriteJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Connect-Protocol-Version", "1")
		req.Header.Set("x-antigravity-csrf-token", csrfToken)

		resp, err := client.Do(req)
		if err != nil {
			if method == "ListConversations" {
				WriteJSON(w, http.StatusOK, local.ListConversations())
				return
			}
			WriteJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		defer resp.Body.Close()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, resp.Body)
	}
}

// WriteJSON encodes payload as JSON with the given HTTP status code.
func WriteJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
