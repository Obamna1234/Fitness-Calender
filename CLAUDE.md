# CLAUDE.md: rules for every chat working in this repo

New app: Fitness Calender, repo Obamna1234/Fitness-Calender. These are the owner's rules and are non-negotiable. Read this file and every file in `.github/workflows/` before writing or changing any workflow, then tell the owner the plan first.

## Security rules (non-negotiable)

1. Never create or change a workflow, script or file that outputs, uploads, prints, logs, encrypts-and-uploads or "backs up" any secret (signing keys, keystore passwords, API keys, tokens). This applies to artifacts, release assets, logs, issues, comments and commits, even password-protected or "temporary" ones. The repo is public, so anyone signed in to GitHub can download Actions artifacts and read logs. A "key backup" workflow leaked the owner's SEVBY key this way on 1 Nov 2026.
2. The owner makes signing keys on their own computer and adds them personally to a protected GitHub environment called `release` (deployment branches: `main` and tags `v*`). Names: `FITNESSCALENDER_KEYSTORE_BASE64`, `FITNESSCALENDER_KEYSTORE_PASSWORD`, `FITNESSCALENDER_KEY_ALIAS`, `FITNESSCALENDER_KEY_PASSWORD`. Never ask the owner to paste a key or password into the chat. Never put signing keys in repository-level secrets.
3. Only the release/signing job uses `environment: release`, and only for builds of `main` or version tags. Never pass secrets to other branches or pull requests: no `pull_request_target`, no `secrets: inherit`. Every checkout uses `persist-credentials: false`.
4. In the build, decode the key into `$RUNNER_TEMP` (never the repo folder) and never echo or cat it. Upload nothing except the finished app files.
5. `.gitignore` must contain `*.jks`, `*.keystore`, `*.p12`, `*.b64` and `.env` files. Never commit them.
6. Releases publish only after every build and test has passed on that exact commit. Ask the owner before any version change. Publish only after the owner says "release it". Every release gets an independent security review.
7. If the owner asks for a key back: GitHub never shows saved secrets again; the owner's own copies are the only ones.

## Project rules
- Offline-first, no tracking, no network code in `src/` (enforced by `tests/privacy-static.test.ts`).
- Spec: `docs/MASTER_SPEC.txt`. Standards: `docs/STANDARDS.md`. Tests: `docs/TEST_STRATEGY.md`, `docs/APP_TESTING_PLAYBOOK.md`.
- Run `npm run typecheck` and `npm test` before every commit. Do not claim a check passed unless it was run.
- Public releases need the owner's approval.
