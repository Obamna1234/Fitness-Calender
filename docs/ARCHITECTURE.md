# Architecture

Source of truth for requirements: `docs/MASTER_SPEC.txt` (PDF copy alongside). Agent process: `docs/Multi-Agent_Development_Architecture.docx` (Section 30).

## Layers
```
UI (React Native, per-platform layouts, design system)
   |
Application services (use-cases; no UI, no SQL)
   |
Domain core (pure TypeScript)         <- roster, scheduler, workout, progression, stats, backup format
   |
Ports (interfaces): Repository, Clock, Notifier, FileStore
   |
Adapters: SQLite/SQLCipher, expo-notifications, filesystem
```
Dependencies only point downward. The domain core never imports an adapter.

## Modules (spec section 32)
| Module | Path | Owner agent | Status |
|---|---|---|---|
| Roster engine | `src/roster` | 04 Calendar | M1 in progress |
| Workout scheduling engine | `src/scheduling` | 04 + 05 | planned |
| Workout tracking, timers | `src/workout` | 05 Fitness | planned |
| Exercise library | `src/exercises` | 05 Fitness | planned |
| Statistics / history | `src/stats` | 05 + 06 | planned |
| Database, migrations | `src/db` | 06 Database | planned |
| Backup / restore | `src/backup` | 06 Database | planned |
| Notifications | `src/notifications` | 03 Core | planned |
| Diagnostics (sanitised) | `src/diagnostics` | 03 Core | planned |
| UI, settings, navigation | `app/` | 02 UI/UX + 03 Core | planned |

## Key design rules
1. **Time model.** Calendar dates are `YYYY-MM-DD` strings ("local civil dates"). Shifts are defined by wall-clock times in an IANA time zone and resolved to UTC instants per date, so DST and travel are handled by the zone database, not by adding 24h.
2. **Overnight shifts are one shift** that starts on its *start date* and ends on a later instant. Queries by day return the shift for both days it touches.
3. **Roster = base rule + exceptions.** The base rule is never mutated by one-off changes. Exceptions (leave, swaps, extra shifts, changed hours) are a separate layer applied on top. Edit scopes: this occurrence, this and following (splits the rule at a date), entire schedule.
4. **History is immutable.** Completed workouts store a snapshot of what was done and are never linked by cascading delete to templates.
5. **Never silent changes.** The engine only returns suggestions and conflicts; applying them is always an explicit user action.
6. **Privacy.** No network code, no analytics. Release manifest must not request internet permission.
