# Design direction (draft for review)

Mockups: the "Fitness Calender - design direction" canvas (7 boards: direction, Today dark and light, Calendar, Roster setup, Live workout, Progress). These are static concept mockups, not built screens.

## Principles
1. **Calm by default.** Dark ink, one mint accent, lots of space. No flames, confetti or streaks. Rest days look like part of the plan.
2. **Time is the hero.** Each screen starts from the user's day: shift, sleep, free window. Suggestions sit on the timeline so the reason is visible.
3. **Suggest, never push.** Recommendations explain themselves and wait for a tap. Nothing moves or deletes without the user.

## Look
- Dark (default) and warm light themes, plus follow-system. Tokens: ink #0D1015, surface #151922, mint #5EEAD4 (workouts), indigo #8EA2FF (shifts), sand #F0C987 (rest). Light: paper #F6F4EF, teal #0F766E, indigo #4054D6, brown #8A5A00.
- Space Grotesk for headings and numbers, Inter for text, tabular figures on timers.
- Shape before colour: shift = striped bar, workout = solid dot, recovery = hollow ring (dashed on day view). Works for colour-blind users and in sunlight.
- 44 px minimum touch targets; text contrast 4.5:1 or better (a measured 2.4:1 issue on the calendar shift block was fixed).

## Ideas not yet mocked up
- Tablet layout: calendar on the left, day timeline and suggestions on the right; landscape workout with timer beside the sets.
- One-handed live workout: primary action in the thumb zone, haptic tick on set complete, big steppers, optional wake-lock.
- Roster "what if": drag a day on the roster view and preview which workouts would be affected before saving.
- Night-shift mode: sleep window drawn on the day timeline and dimmed screens during it; suggestions avoid it.
- Conflict chips: a small warning shape (triangle plus text) on clashing events, with "Move" and "Keep" options, never auto-resolved.
- Empty and first-run states that need no account: 3 steps (roster, goal and level, equipment), each skippable.
- Optional exercise demo packs shown as a storage meter, so install size stays small.
- Motion: 150-250 ms ease-out, respects Reduce Motion.

## Open questions for the owner
- Accent colour: mint is proposed; alternatives are warm amber or soft violet.
- Dark as default, or follow the system?
- Tab bar contents: Today, Calendar, Train, Progress, You (proposed).
