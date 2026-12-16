# Architecture

```mermaid
graph TD
    Browser[Browser: index.html + js/app.js] -->|poll 3s| Mux[internal/server NewMux]
    Browser -->|SSE /api/reload| Mux
    Mux --> Proxy[internal/proxy ConversationHandler]
    Proxy -->|Connect JSON + CSRF| LS[Antigravity Language Server]
    Mux -->|read| TMP[/tmp/tmux_agent_state_*.json/]
    Mux -->|serve| Static[assets/gba, js, atlas embed]
```

## Request flow (CONFIRMED)
- `/api/conversations` & `/api/conversation` → POST-only proxy to `http://$LS/product.v1.ConversationService/<Method>`; body passthrough, 5s client timeout; 500 if env missing, 502 on upstream failure.
- `/api/agent-states` → globs `/tmp/tmux_agent_state_*.json` (skips `_global`), maps `conversation_id → agent_state`.
- `/api/characters` → walks `assets/gba` for PNGs. `/api/health` → env status.
- `/api/reload` → SSE; polls `index.html` mtime every 500ms (dev hot reload).

## Concurrency
- net/http per-request goroutines; no shared mutable state server-side. SSE loop exits on `r.Context().Done()`.

## Errors / Observability
- JSON `{"error":...}` via `proxy.WriteJSON`. Errors on file/glob mostly ignored (`_`). No structured logging, metrics, or tracing (CONFIRMED absent).

## Boundaries
- No DB. Client state (seats, models, floor) in browser `localStorage`. Binds loopback only.
- Pattern: simple handler-based server, no layered/DDD (INFERRED).
