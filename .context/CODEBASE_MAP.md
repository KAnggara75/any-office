# Codebase Navigation Map

Module `antigravity-monitor` (Go 1.21, stdlib only) — "Any Office": pixel-art office UI visualizing Antigravity agents. (CONFIRMED: `go.mod`)

## cmd/any-office
- **Responsibility**: Entry point; reads env, starts HTTP server on `127.0.0.1:${MONITOR_PORT:-8765}`.
- **Key Files**: `cmd/any-office/main.go`
- **Env**: `MONITOR_PORT`, `ANTIGRAVITY_LS_ADDRESS`, `ANTIGRAVITY_CSRF_TOKEN` (from `.env` via air)

## internal/server
- **Responsibility**: Routing (`NewMux`), static/asset serving, characters list, agent states, hot-reload SSE.
- **Key Files**: `internal/server/server.go`
- **Notes**: Reads `index.html`, `library.html`, `character.html`, `js/`, `assets/gba` from the CWD on disk (fallback to embedded `index.html`). Reads `/tmp/tmux_agent_state_*.json`.

## internal/proxy
- **Responsibility**: Proxy POST to local Antigravity `product.v1.ConversationService/{ListConversations,GetConversation}` (Connect protocol) with CSRF header.
- **Key Files**: `internal/proxy/conversation.go` (`ConversationHandler`, `WriteJSON`)

## embed.go (package `office`)
- `//go:embed` of `index.html`, `assets/scandi-wood/build/atlas.{png,json}`.

## Frontend: index.html, js/app.js, library.html, character.html
- **Responsibility**: Canvas office rendering, workstations/seats, per-agent model assignment, polling every 3s (`/api/conversations`, `/api/agent-states`), state in `localStorage`.
- **Key Files**: `js/app.js` (~900 lines, untracked at time of scan), `index.html`

## assets/
- `assets/gba/build/*.{png,json}` character sprites; `assets/scandi-wood/build/atlas.*` furniture atlas.

## Tooling
- `.air.toml` (live reload, builds `./cmd/any-office` to `tmp/main`). `antigravity-monitor` is a committed-ignored built binary.
