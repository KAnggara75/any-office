# Architecture Decision Records (append-only)

## ADR-001: Local-only, loopback-bound personal dashboard
- **Status**: Accepted
- **Date**: 2026-12-16
- **Source**: Developer interview; `cmd/any-office/main.go`
- **Context**: Server proxies to the Antigravity language server using a CSRF token.
- **Decision**: Personal tool bound to `127.0.0.1` only; no auth layer.
- **Consequences**: Simple; must not be exposed remotely.

## ADR-002: Ship as self-contained binary
- **Status**: Accepted
- **Date**: 2026-12-16
- **Source**: Developer interview
- **Context**: Currently only `index.html` and atlas are embedded; `js/`, `assets/gba`, `library.html`, `character.html` are read from CWD.
- **Decision**: Target a self-contained binary (embedded assets).
- **Consequences**: Gap — embed all static assets (tracked in TODO).
