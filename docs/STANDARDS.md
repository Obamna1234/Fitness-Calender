# Shared project standards

- **Language:** TypeScript strict. No `any` without a comment explaining why.
- **Naming:** files `kebab-case.ts`; types `PascalCase`; functions/variables `camelCase`; DB tables/columns `snake_case`; dates `YYYY-MM-DD`, times `HH:mm`, instants ISO-8601 UTC.
- **Domain core purity:** no I/O, no `Date.now()` (inject a `Clock`), no globals.
- **Dependencies:** each addition recorded in `docs/DEPENDENCIES.md` with purpose, privacy impact, licence and maintenance. Default answer is no.
- **Testing:** every domain function has unit tests; bug fixes add a regression test; DST, overnight, leap-year and multi-job cases are mandatory for anything date related. Do not claim a feature is tested unless the test exists and was run.
- **Security:** no secrets/keys/credentials in source or logs; inputs from files (import, backup) are validated, never trusted.
- **Git:** one branch per agent task (`agent/<role>/<task>`), small PRs, review by a different agent before merge, `main` always green.
- **Docs:** architectural changes need an ADR in `docs/adr/`; progress goes in `docs/PROJECT_TRACKER.md`.
- **UX copy:** encouraging, never guilt-inducing about rest days or missed workouts. Readiness output is not medical advice. Calories are labelled estimates.
