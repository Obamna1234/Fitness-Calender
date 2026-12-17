# Dependency register

| Package | Scope | Purpose | Privacy | Licence | Notes |
|---|---|---|---|---|---|
| typescript | dev | type checking | none | Apache-2.0 | |
| vitest | dev | tests | none (dev only) | MIT | kept current; `npm audit` runs in CI |
| vite | dev | vitest's bundler | none (dev only) | MIT | |
| @types/node | dev | Node type definitions for tests | none | MIT | |

Runtime dependencies of the domain core: **none** (uses the built-in `Intl` for time-zone resolution).
