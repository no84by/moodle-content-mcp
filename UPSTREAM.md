# Upstream

- Upstream: https://github.com/MarcosNahuel/moodle-mcp (MIT, the fork keeps the upstream copyright lines in LICENSE)
- Baselined at commit d5ca68e8cd1b0ebc861a3f35916cfe9fb5ff7fdd (main, 2026-05-03)
- Baseline check as cloned: `npm ci && npm test && npm run build` green (24 files, 270 tests).

## Trimmed from upstream

Dropped from upstream so a future upstream merge knows what we removed: all tools under
`src/tools/` except `primitive/ws_raw.ts` (secciones, curso, alumnos, gradebook, evaluacion,
comunicacion, calendario, badges, contenido), `src/schemas`, `src/adapters`,
`src/utils/{markdown-to-html,estilo-presets,idempotency}.ts`, `plugin-companion/`, integration
tests and fixtures, `docs/V0.5-ROADMAP.md`, `examples/ficha-clase-ejemplo.md`,
`vitest.integration.config.ts`, and the deps `@google/genai`, `gray-matter`, `marked`, `form-data`.
Kept: REST client (nested-parameter encoding), config, logger, rate limiter, errors, `ws_raw`
(source only, not registered), server bootstrap.

## Additional fork cleanup

Removed as stale upstream material: the upstream README body (its install lines point at another package),
the upstream desktop setup guide, `NOTES.md`, `CHECKLIST.md`, the `integration` and `publish` jobs of
`.github/workflows/ci.yml`. Kept unchanged from upstream: `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md` (generic text, names
upstream), `LICENSE`.
