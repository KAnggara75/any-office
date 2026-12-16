# Project Context

- **Purpose**: Personal local dashboard rendering Antigravity agents/conversations as characters in a pixel-art office (Source: developer).
- **Boundary**: In scope: UI + thin proxy. External: Antigravity Language Server (`ANTIGRAVITY_LS_ADDRESS`, CSRF token).
- **Actors**: Single local user; Antigravity agents.
- **Glossary**: Workstation = desk+chair+seat; Agent state = value from tmux state JSON written by Antigravity CLI statusline/hooks (developer-confirmed).
- **Runtime**: Go 1.21, macOS/Linux (`/tmp` path), port 8765, loopback only.
- **Conventions**: Conventional Commits; stdlib-only; `air` for dev.
- **Known limitations**: Static files read from CWD (see ADR-002); no tests; no auth (by design).
