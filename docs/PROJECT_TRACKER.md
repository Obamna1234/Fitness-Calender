# Project tracker (maintained by Project Manager)

Last updated: 2026-12-17

## Milestones
| ID | Milestone | Status |
|---|---|---|
| M0 | Foundation: spec, ADR, architecture, standards, agent roles, tracker | Done (this PR) |
| M1 | Roster engine (rules, exceptions, overnight, DST, multi-job, conflicts) | Done, independently reviewed (this PR) |
| M2 | Spike on real devices: encrypted SQLite, timers, notifications; DB schema + migrations | Not started |
| M3 | App shell, design system, dashboard, calendar views | Not started |
| M4 | Exercise library, workout builder, live session, timers | Not started |
| M5 | Intelligent workout scheduling, readiness, progression, stats | Not started |
| M6 | Backup/restore, diagnostics, accessibility, i18n | Not started |
| M7 | Security audit + penetration test, device matrix, performance, release prep | Not started |

## Task board
| Task | Agent | Status | Depends on | Notes |
|---|---|---|---|---|
| Spec, ADR, architecture, standards | 01 PM | Done | - | |
| Roster engine + tests | 04 Calendar | Done | - | 51 tests |
| Independent review of roster engine | 09 QA | Done | roster engine | 134 adversarial tests; 4 bugs found, fixed and re-verified (range edges, gap zero-length shift, validation holes x2) |
| Device spike (encrypted SQLite, timers) | 06 / 03 | Blocked | needs real devices or emulators | Cannot be done in the cloud workspace |

## Open risks
- Stack choice unvalidated on devices (ADR 0001 caveat).
- Exact background timers and scheduled notifications vary by Android manufacturer (battery optimisation).
- No Android/iOS devices available to the agents in this environment: device compatibility is **untested** and must be reported as such.

## Test status
198 automated tests pass (`npm test`), Node 22 only. Covers the roster engine only (unit, integration, journey, performance, static privacy guard). See `docs/TEST_STRATEGY.md` for the gap analysis against spec section 34. Nothing else in the spec has been built or tested.

## Vulnerabilities
None identified yet; no security audit has been performed.

## Known limitations (roster engine)
- Time zone behaviour verified on Node 22 `Intl` only; Hermes (React Native) `Intl` support for `timeZone` must be checked in the M2 device spike.
- Ambiguous fall-back times use the first occurrence; shifts ending in the repeated hour are 1h shorter than continuous.
- A shift starting inside a spring-forward gap is moved forward and keeps its nominal length; flagged with `dstAdjusted`.
- `splitRuleFrom` with a new cycle of a different length but no `anchorDate` keeps the old anchor; callers should normally pass `anchorDate = from`.
- Rules or exceptions for unknown jobs are ignored by the engine; `validateConfig` reports them, so callers must validate at the input boundary.
- Verified against a brute-force oracle for 2024 only.

## Security pass (branch security-and-mobile-testing)
- Safe importer `parseRosterConfig` + 86 security tests; 284 tests total passing, `npm audit` 0.
- Independent pen-test agent report: fixed date-edge throws (imports limited to 1900-2200), blank/invisible text, error message flooding, shifts-per-day cap, `shiftsInRange` capped at 25 years.
- **Open (known):** exception lookup is O(jobs x exceptions) per day (1 s/year at the extreme 20k-exception limit); skipped local days (Pacific/Apia 2011-12-30) can duplicate an instant and are not flagged `dstAdjusted`. Fix before release.
- Not run: mobile agent tools, E2E, device tests (no device here). See docs/MOBILE_AGENT_TESTING.md.

## Injury-aware training (branch security-and-mobile-testing)
- `src/training/` engine: red-flag screening, per-region allowed load, exercise verdicts (ok/modify/avoid/medical first), cautious dose, pain check. 305 tests passing.
- Sources and design assumptions: `docs/INJURY_GUIDANCE.md`. **Clinician review required before release.**
- CI: `persist-credentials: false` added to checkout (CLAUDE.md rule 3).
- Decisions from owner (23 Dec 2026): React Native + Expo; black and orange theme with dark and light modes; injuries entered at start-up and editable later.
