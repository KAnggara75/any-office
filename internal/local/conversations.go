package local

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

var tagRe = regexp.MustCompile(`<[^>]+>`)

type Conversation struct {
	ID          string      `json:"id"`
	Annotations Annotations `json:"annotations"`
	State       State       `json:"state"`
}

type Annotations struct {
	Title string `json:"title"`
}

type State struct {
	Summary    string `json:"summary"`
	RunState   string `json:"runState"`
	UpdateTime string `json:"updateTime"`
}

// ListConversations reads local Antigravity conversations from ~/.gemini/antigravity-cli
// (and ~/.gemini/antigravity) without needing ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN.
func ListConversations() map[string]any {
	home, err := os.UserHomeDir()
	if err != nil {
		return map[string]any{"conversations": []Conversation{}}
	}

	liveStates, liveTitles := readLiveStates()
	seen := make(map[string]bool)
	var list []Conversation

	for _, appDir := range []string{"antigravity-cli", "antigravity"} {
		convDir := filepath.Join(home, ".gemini", appDir, "conversations")
		entries, err := os.ReadDir(convDir)
		if err != nil {
			continue
		}
		for _, e := range entries {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".db") {
				continue
			}
			cid := strings.TrimSuffix(e.Name(), ".db")
			if seen[cid] {
				continue
			}
			seen[cid] = true

			info, err := e.Info()
			if err != nil {
				continue
			}
			title := liveTitles[cid]
			if title == "" {
				title = readTitle(filepath.Join(home, ".gemini", appDir, "brain", cid, ".system_generated", "logs", "transcript.jsonl"))
			}
			if title == "" {
				title = "(Untitled)"
			}
			runState := "RUN_STATE_IDLE"
			if st := liveStates[cid]; st == "working" {
				runState = "RUN_STATE_RUNNING"
			}
			list = append(list, Conversation{
				ID:          cid,
				Annotations: Annotations{Title: title},
				State: State{
					Summary:    title,
					RunState:   runState,
					UpdateTime: info.ModTime().UTC().Format(time.RFC3339Nano),
				},
			})
		}
	}

	sort.Slice(list, func(i, j int) bool {
		return list[i].State.UpdateTime > list[j].State.UpdateTime
	})

	return map[string]any{"conversations": list}
}

func readTitle(transcriptPath string) string {
	f, err := os.Open(transcriptPath)
	if err != nil {
		return ""
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	for sc.Scan() {
		var row struct {
			Type    string `json:"type"`
			Content string `json:"content"`
		}
		if err := json.Unmarshal(sc.Bytes(), &row); err == nil && row.Type == "USER_INPUT" {
			txt := tagRe.ReplaceAllString(row.Content, " ")
			txt = strings.Join(strings.Fields(txt), " ")
			if len(txt) > 55 {
				txt = txt[:55]
			}
			return txt
		}
	}
	return ""
}

func readLiveStates() (map[string]string, map[string]string) {
	matches, _ := filepath.Glob("/tmp/tmux_agent_state_*.json")
	states := make(map[string]string)
	titles := make(map[string]string)
	for _, m := range matches {
		if strings.HasSuffix(m, "_global.json") {
			continue
		}
		data, err := os.ReadFile(m)
		if err != nil {
			continue
		}
		var payload struct {
			ConversationID    string `json:"conversation_id"`
			ConversationTitle string `json:"conversation_title"`
			AgentState        string `json:"agent_state"`
		}
		if err := json.Unmarshal(data, &payload); err == nil && payload.ConversationID != "" {
			states[payload.ConversationID] = payload.AgentState
			if payload.ConversationTitle != "" {
				titles[payload.ConversationID] = payload.ConversationTitle
			}
		}
	}
	return states, titles
}

// LastEntry returns the last JSONL entry from transcript.jsonl for a conversation ID.
func LastEntry(cid string) map[string]any {
	home, err := os.UserHomeDir()
	if err != nil || cid == "" {
		return map[string]any{"error": "invalid conversation id"}
	}
	for _, appDir := range []string{"antigravity-cli", "antigravity"} {
		p := filepath.Join(home, ".gemini", appDir, "brain", cid, ".system_generated", "logs", "transcript.jsonl")
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		var lastLine, lastMeaningful string
		sc := bufio.NewScanner(f)
		sc.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
		for sc.Scan() {
			t := strings.TrimSpace(sc.Text())
			if t == "" {
				continue
			}
			lastLine = t
			var peek struct {
				Type string `json:"type"`
			}
			if json.Unmarshal([]byte(t), &peek) == nil && (peek.Type == "AGENT_RESPONSE" || peek.Type == "USER_INPUT") {
				lastMeaningful = t
			}
		}
		f.Close()
		chosen := lastMeaningful
		if chosen == "" {
			chosen = lastLine
		}
		if chosen == "" {
			continue
		}
		var entry map[string]any
		if err := json.Unmarshal([]byte(chosen), &entry); err == nil {
			if c, ok := entry["content"].(string); ok {
				c = tagRe.ReplaceAllString(c, " ")
				entry["content"] = strings.Join(strings.Fields(c), " ")
			}
			entry["conversationId"] = cid
			return entry
		}
	}
	return map[string]any{"conversationId": cid, "error": "transcript not found"}
}
