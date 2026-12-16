# Project TODO & Technical Debt

## 1. Immediate Tasks
- [ ] `internal/server/server.go`: static files resolved relative to CWD; embedded fallback only for `index.html` — binary breaks if run elsewhere.
- [ ] No tests exist (no `_test.go`).

## 2. Existing Code Annotations (TODO / FIXME)
_None found in Go/HTML/JS sources._

## 3. Technical Debt & Structural Improvements
- [ ] Split `js/app.js` (~900 lines) into modules.
- [ ] Ignored errors in `charactersHandler` / `agentStatesHandler`; add logging.
- [ ] `.env` holds CSRF token (gitignored — keep it so); built binary `antigravity-monitor` (10MB) in root.
- [ ] `/tmp/tmux_agent_state_*.json` path hardcoded (macOS/Linux only).
- [ ] Embed `js/`, `assets/gba`, `library.html`, `character.html` to satisfy ADR-002.
