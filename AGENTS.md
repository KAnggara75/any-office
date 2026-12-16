# AGENTS.md — Any Office (antigravity-monitor)

Go (stdlib) server + vanilla JS pixel-office UI that visualizes Antigravity agents.

## Context docs
- [.context/CODEBASE_MAP.md](.context/CODEBASE_MAP.md)
- [.context/ARCHITECTURE.md](.context/ARCHITECTURE.md)
- [.context/PROJECT_CONTEXT.md](.context/PROJECT_CONTEXT.md)
- [.context/DECISIONS.md](.context/DECISIONS.md)
- [.context/TODO.md](.context/TODO.md)

## Commands
- Dev: `air` (uses `.air.toml`, `.env`); Build: `go build -o tmp/main ./cmd/any-office`
- Default URL: http://127.0.0.1:8765

## Conventions
- Conventional Commits; prefer stdlib over new dependencies; never commit `.env`.
- Run from repo root (static files are read from CWD).
