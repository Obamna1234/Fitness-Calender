// Performance budgets. Budgets are deliberately generous (CI machines vary): they catch order-of-magnitude regressions, not 10% drifts.
import { describe, expect, it } from 'vitest';
import { dayContext, fifoRule, findConflicts, shiftToBlock, shiftsInRange, shiftsTouchingDate, type RosterConfig } from '../src/roster';

const time = (fn: () => void): number => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};
const big = (): RosterConfig => ({
  jobs: ['A', 'B', 'C'].map((id) => ({ id, name: id })),
  rules: ['A', 'B', 'C'].map((id, i) =>
    fifoRule({ id: `r${id}`, jobId: id, timeZone: ['Australia/Perth', 'America/New_York', 'Europe/London'][i]!, anchorDate: '2024-01-01', onDays: 14, offDays: 14, segments: [{ start: '18:00', end: '06:00' }] }),
  ),
  exceptions: Array.from({ length: 500 }, (_, i) => ({ id: `e${i}`, jobId: 'A', action: 'cancel' as const, date: `2025-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}` })),
});

describe('performance budgets', () => {
  const c = big();
  it('month view (what the calendar screen renders) < 100 ms', () => {
    shiftsInRange(c, '2025-01-01', '2025-01-31'); // warm-up (Intl formatter creation)
    const ms = time(() => shiftsInRange(c, '2025-06-01', '2025-06-30'));
    expect(ms).toBeLessThan(100);
  });
  it('one day view and day context < 50 ms', () => {
    expect(time(() => shiftsTouchingDate(c, '2025-06-15'))).toBeLessThan(50);
    expect(time(() => dayContext(c, '2025-06-15'))).toBeLessThan(50);
  });
  it('5 years x 3 jobs with 500 exceptions < 6 s (stats / export scale)', () => {
    let n = 0;
    const ms = time(() => { n = shiftsInRange(c, '2024-01-01', '2028-12-31').length; });
    expect(n).toBeGreaterThan(2000);
    expect(ms).toBeLessThan(6000);
  });
  it('conflict detection over 10,000 blocks < 500 ms', () => {
    const blocks = shiftsInRange(c, '2024-01-01', '2028-12-31').map(shiftToBlock);
    const many = Array.from({ length: 10_000 }, (_, i) => blocks[i % blocks.length]!).map((b, i) => ({ ...b, id: `${b.id}#${i}`, startUtc: b.startUtc + i * 7 * 86_400_000 }));
    expect(time(() => findConflicts(many))).toBeLessThan(500);
  });
});
