# ADR 0001 - Technology stack

Status: Accepted (provisional, review at M1 exit). Owner: Project Manager / Lead Architect.
Spec reference: Master Spec section 32.

## Decision
- **UI shell:** React Native with Expo (development builds, not Expo Go), TypeScript strict.
- **Domain core:** plain TypeScript in `src/` with **no React Native, no Node-only and no network dependencies**. Roster engine, scheduler, progression, statistics and backup format live here and are unit-tested on any machine.
- **Storage (planned, M2):** SQLite via `expo-sqlite` with SQLCipher encryption at rest, behind a repository interface so the engine never touches SQL.
- **Notifications (planned):** local-only `expo-notifications`.

## Options compared
| Option | Offline/privacy | Android+iOS+tablet | Future desktop | Testability here | Risk |
|---|---|---|---|---|---|
| React Native + Expo | Good; no mandatory services | Good, per-platform UI possible | React Native Windows/macOS exist but are less mature | Domain core runs in plain Node | Native modules and Expo SDK upgrade churn |
| Flutter | Good | Good, one renderer | Strong desktop support | Needs Dart toolchain | Non-native widgets need extra care to "feel native" |
| Kotlin Multiplatform | Good | Shared logic, native UI per platform | Compose Desktop | Needs JVM/Gradle | Two UIs to build; slower for a small team |
| Fully native | Best | Two codebases | Separate again | n/a | Double the cost |

## Why
Flutter and KMP are both credible. React Native + Expo was chosen because the domain logic (the hard, high-risk part: rosters, DST, recurrence) can be written once in TypeScript and verified quickly in CI, and the UI can use native platform components. The spec says the app must feel native, which favours RN over a custom renderer.

## Caveats (honest)
- This comparison is reasoned from known characteristics, not from benchmarks run for this project. It must be validated by a spike on real devices (encrypted SQLite, background timers, scheduled notifications) before M2.
- If the spike fails (e.g. SQLCipher or exact-timer reliability), fall back to Flutter or KMP. Because the domain core is dependency-free TypeScript, the rosters/scheduling rules and test vectors remain reusable as a specification.

## Consequences
- Every dependency needs an entry in `docs/DEPENDENCIES.md` (purpose, privacy, licence, maintenance).
- No analytics/crash-reporting SDKs. Android `INTERNET` permission must be absent from release builds (verified by build-manifest check).
