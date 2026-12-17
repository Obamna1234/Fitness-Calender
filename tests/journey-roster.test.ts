// End-to-end style user journey at the domain level (spec section 36, steps 2 and 9).
// A true on-device E2E (tap through the UI) is not possible yet: there is no UI.
import { describe, expect, it } from 'vitest';
import { assertValidConfig, dayContext, fifoRule, shiftsInRange, splitRuleFrom, type RosterConfig } from '../src/roster';

describe('journey: new FIFO worker sets up and later changes their roster', () => {
  it('runs the whole story', () => {
    // Step 2: set up roster (8 on / 6 off, night shifts, Perth)
    const cfg: RosterConfig = { jobs: [{ id: 'j', name: 'Mine' }], rules: [fifoRule({ id: 'r1', jobId: 'j', timeZone: 'Australia/Perth', anchorDate: '2025-01-06', onDays: 8, offDays: 6, segments: [{ start: '18:00', end: '06:00' }] })], exceptions: [] };
    assertValidConfig(cfg);
    // Home screen: what is today?
    expect(dayContext(cfg, '2025-01-06').status).toBe('working');
    expect(dayContext(cfg, '2025-01-14')).toMatchObject({ status: 'off', isFirstDayOffAfterWork: true, consecutiveWorkDaysBefore: 8, daysLeftInBlock: 6 });
    // The calendar for a quarter renders without gaps in time order
    const q = shiftsInRange(cfg, '2025-01-01', '2025-03-31');
    expect(q.length).toBeGreaterThan(40);
    // Step 9: roster changes mid-year (company moves to 2 weeks on / 1 week off); history is preserved
    const snapshot = shiftsInRange(cfg, '2025-01-01', '2025-03-31').map((s) => s.startUtc);
    const { before, after } = splitRuleFrom(cfg.rules[0]!, '2025-04-01', 'r2', { anchorDate: '2025-04-01', cycle: fifoRule({ id: 'x', jobId: 'j', timeZone: 'Australia/Perth', anchorDate: '2025-04-01', onDays: 14, offDays: 7, segments: [{ start: '06:00', end: '18:00' }] }).cycle });
    const next: RosterConfig = { ...cfg, rules: [before, after] };
    assertValidConfig(next);
    expect(shiftsInRange(next, '2025-01-01', '2025-03-31').map((s) => s.startUtc)).toEqual(snapshot);
    expect(shiftsInRange(next, '2025-04-01', '2025-04-14')).toHaveLength(14);
    expect(dayContext(next, '2025-04-15').status).toBe('off');
  });
});
