# App Testing Playbook (give this whole file to your AI chat at the start of any new app)

## Instructions to the AI
Build and test the app to the standard below. Do not claim a check passed unless you ran it and saw it pass. At the end, report: what was run, what passed, what could not be run (and why), and what remains risky. Never put keys, tokens or passwords in code, logs, chat or git. Ask me before any public release.

## 0. Before writing code
- Write down: what the app must do, what data it holds, whether it uses a network or accounts, which platforms. This decides which sections below apply.
- Pick the stack, record it in an ADR. Pin dependency versions. Commit the lockfile.
- Set up git, `.gitignore` (`.env`, keys, keystores), and CI on the first day.

## 1. Test layers (the order real teams use)
1. **Static checks**: type check, lint, formatter. Run on every commit.
2. **Unit tests**: pure logic, many small tests, include edge cases (empty, huge, negative, leap day, time zone, DST, Unicode).
3. **Integration tests**: modules together, real database (in memory or temp file), real file import/export.
4. **End-to-end (E2E)**: the real app on an emulator/real device, clicking every path (Maestro, or an AI agent through mobile-mcp). Cover first launch, main journey, kill and relaunch, offline.
5. **Performance budgets**: write numbers (e.g. screen opens < 1 s, list of 10k items < 100 ms), test them in CI. Slow checkout/startup loses users.
6. **Regression**: every bug found gets a test first, then a fix.
7. **Independent QA pass**: someone (or a separate agent) who did not write the code tries to break it.
8. **Mutation/coverage** (optional, for core logic): coverage report; mutation testing to prove tests catch changes.

## 2. CI/CD gates (must be green to merge)
Install from lockfile, type check, tests, dependency audit, secret scan (full git history), build. Release job separate and manual.

## 3. Security checklist (from pen-test and "vibe-coded app" lists)
Always:
- Secrets: none in code or git history; `.env` ignored; scan history.
- Dependencies: audit clean, update regularly, remove unused.
- Untrusted input (forms, files, imports, deep links, clipboard): validate with a whitelist, length limits, depth/size limits, reject `__proto__`/`constructor`/`prototype`, reject control/zero-width/bidi characters, normalise Unicode, treat strings as inert (no eval, no `new Function`, no `innerHTML`, no string `setTimeout`, no shell).
- Regex: no user-controlled regex; test slow inputs (ReDoS).
- Randomness: cryptographic RNG for tokens/salts, never `Math.random`.
- Logging: no personal data or secrets in logs.
- Debug mode off in release; no test endpoints.
If there is a server or accounts, also test:
- Auth on every route; users see only their own data (log in as two users, swap IDs: IDOR); admin routes locked.
- Passwords hashed (argon2/bcrypt), login rate limit (about 5 tries), 2FA codes single-use and expiring.
- Sessions/JWT: fixed algorithm, expiry, signature checked.
- CORS locked to known origins; security headers (CSP, HSTS, X-Content-Type-Options, frame protection).
- Database: row-level rules/RLS, views included; parameterised queries; no secrets in client bundle.
- XSS, SQL/NoSQL/template/command injection, XXE (disable external entities), SSRF, request smuggling, cache poisoning, WebSocket origin checks, GraphQL depth/alias limits, HTTP/2 rapid reset protections (use patched servers/CDN), constant-time comparisons, authenticated encryption (AEAD, no unauthenticated CBC).
- Rate limiting and body size limits on every endpoint.
- Run a full audit of the app **and** git history before launch.

## 4. Privacy and data
- List every permission and every outbound connection. Offline-first apps: test that no network code exists (static scan) and no INTERNET permission in the release manifest.
- No analytics/trackers unless approved. Data export and delete work.
- Encrypted storage for sensitive data; backups encrypted with authenticated encryption; tampered backup rejected safely.

## 5. Data and lifecycle
Database migrations up and from every old version; interrupted write (kill during save); restore a backup; huge data; corrupted file; low disk; clock changed; time zone changed; DST; app killed and restored; upgrade over an old install.

## 6. Device and UX
Small phone, large phone, tablet, landscape/portrait, split screen, dark mode, large font, screen reader labels, touch targets 44 px+, colour contrast 4.5:1, keyboard shown/hidden, slow device, low battery mode, notifications allowed/denied, language and right-to-left, long names, empty and error states.

## 7. Visual checks
Screenshot tests of key screens; compare on change.

## 8. Release gate (all must be true)
- Every test layer green, audit 0 critical/high, secret scan clean.
- Release build tested on real devices, debug off, version bumped, rollback plan, changelog.
- Store/privacy documents match what the app does.
- Known limits listed honestly. User approves release.

## 9. Mobile agent/E2E tools
Maestro (YAML flows, start here), mobile-mcp (AI agent drives device), mobile-use, mobilerun. They need an emulator or phone. Keep model API keys in environment variables only. Check each tool's licence and what data it sends before use.

## 10. Report format
Table of: check, how run, result, not run + reason. Do not hide untested items.
