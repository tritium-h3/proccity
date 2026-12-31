# The server

- `server.ts`: **the only listener.** Express serves the built frontend from `dist/`
  (`server/web.ts`: dotfiles ignored, nothing outside `dist/`, a 503 "Building…" page while
  `index.html` is missing) plus the placeholder `/api/health`, over HTTPS (`server/tls.ts`, pages' cert and key;
  a bad cert falls back to plain HTTP rather than a crash loop), with a 301 redirect from
  HTTP (`server/redirect.ts`). `config.ts`: hosts, ports and TLS paths. **Never expose
  `vite dev`:** after the 2026-11-22 cryptominer incident in pages (source, `/@fs/` and the
  transform pipeline were public), proccity serves a build. Design:
  `docs/superpowers/specs/2026-11-22-production-serving-design.md`.
- `server/requestLog.ts`: one journal line per finished request, in the fixed format the
  `telescreen` daily security review (`~/projects/telescreen`) parses:
  `[req] <socket-ip> <METHOD> <status> <path> <bytes> <ms>`. No query string, control
  characters escaped, path capped at 300 chars, successful `/assets/*` hits skipped. A
  deliberate copy of pages' module; keep the format stable or update telescreen with it.
