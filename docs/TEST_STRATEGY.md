# Test strategy and gap analysis

Compares the Master Spec section 34 against the five-layer approach in the reference video (CI/CD, unit, integration, end-to-end, performance) and adds what a private, offline, date-heavy app also needs.

Note on the video: it has no audio track and partial captions, so this is based on its on-screen graphics: a CI/CD pipeline (push -> unit -> integration -> e2e -> perf -> ship), unit tests as the cheapest layer, integration tests chaining units, end-to-end tests that drive the real app through every user path, and performance tests with a time budget on a key action.

## 1. What the spec (section 34) covers vs the video

| Layer from the video | In spec section 34? | Gap |
|---|---|---|
| CI/CD pipeline | No | Section 34 says what to test, never that tests must run automatically on every change and block bad merges. |
| Unit tests | Partly (functional, calendar, workout, data lists) | Lists topics but sets no coverage expectation and no rule that every bug fix adds a regression test. |
| Integration tests | No | Nothing tests modules together (roster -> scheduler -> database -> notifications). |
| End-to-end tests | Partly ("interface testing", "reliability testing") | Written as manual checks. Needs automated flows that tap through every user path on emulators and simulators. |
| Performance tests | No (section 31 sets goals, section 34 has no tests) | No budgets for startup, calendar rendering with thousands of events, history queries, memory, battery, install size. |

## 2. Other gaps (not in the video, not in the spec)

1. **Privacy and security tests.** Section 3 says to verify real network behaviour, but section 34 has no test for it. Needed: release manifest must not request internet permission; capture traffic on a device and expect zero requests; dependency audit and licence check; fuzzed and tampered import/backup files (wrong password, truncated, oversized, wrong version).
2. **Migration tests.** Section 33 requires them but 34 only lists backup/restore. Needed: open a database from every previous schema version filled with realistic data, upgrade, and compare every record.
3. **Accessibility checks.** Section 30 requires them but 34 only says "accessibility settings". Needed: automated contrast, label and touch-target checks; largest font size layouts; screen reader walk-through of each main flow.
4. **Localisation tests.** Date/time/unit formats, first day of week, 12/24h, long translations, right-to-left layouts.
5. **Device clock tests.** Time zone changed while the app is open, manual clock change, DST night on a real device, reboot with pending notifications and timers.
6. **App lifecycle tests.** Timer while backgrounded and after the OS kills the app; Android battery optimisation on Samsung/Xiaomi/OPPO; iOS background limits; active workout recovery after a crash.
7. **Install and update tests.** Fresh install, update over an old version with data, low storage, restore a backup on a replacement phone.
8. **Recommendation safety invariants.** Property tests that the scheduler never moves, deletes or overwrites a manual event, never raises difficulty without approval, always returns an explanation, and never changes historical records (spec sections 7, 16, 18).
9. **Exercise library data checks.** Every exercise has muscle groups, equipment and difficulty; every substitution keeps the target muscle group.
10. **Visual regression.** Screenshot comparison per theme (light/dark), phone vs tablet, portrait vs landscape, largest text size.
11. **Randomised tests against an oracle.** Random rosters checked against a slow brute-force implementation (started for time zones in the QA suite).
12. **Quality gates.** Coverage threshold on the domain core, and mutation testing on roster/scheduling so tests are shown to catch real bugs.
13. **Test data.** A generator for realistic multi-year histories (thousands of workouts and events) so large-data tests are repeatable.
14. **Honest reporting.** Section 34 already forbids claiming untested features are tested. Make it checkable: every release has a test report listing what ran, on which device and OS, and what did not.

## 3. Status today

| Test type | Status | Where |
|---|---|---|
| CI pipeline | Added: type check, dependency audit, tests on every push and PR | `.github/workflows/ci.yml` (not yet run on GitHub) |
| Unit (roster engine) | Done, 51 tests + 134 independent adversarial tests | `tests/roster-*.test.ts`, `tests/qa-roster-adversarial.test.ts` |
| Integration (roster modules together) | Done for roster only | `tests/integration-planning.test.ts` |
| User journey | Domain-level only (roster set-up and mid-year change). Not a UI test. | `tests/journey-roster.test.ts` |
| Performance budgets | Done for roster engine (generous budgets) | `tests/performance.test.ts` |
| Static privacy guard | Done: no network APIs in source, no tracking packages, no runtime dependencies. Does not prove device network behaviour. | `tests/privacy-static.test.ts` |
| Dependency audit | 0 known vulnerabilities (dev tools upgraded to clear 6) | CI step |
| End-to-end on emulator/simulator | Not possible: no UI yet | planned M3+ |
| Database, migrations, backup, import fuzzing | Not started | M2, M6 |
| Device clock, lifecycle, install/update | Not started | needs devices |
| Accessibility, localisation, visual regression | Not started | M3+ |
| Mutation testing, coverage gate | Not started | next |
| Real devices (Android, iPhone, tablets) | **Untested** | no devices available to the agents |

## 4. Release gate (proposed definition of done)

A build may be called release-ready only when, for that exact build: CI is green; unit, integration and E2E suites pass; performance budgets pass on a mid-range Android device; migrations from all previous versions pass; the security audit and penetration test have no open high findings; traffic capture shows no network requests; accessibility checks pass; the device matrix report lists what was actually tested; and the user approves the public release.
