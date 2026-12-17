// Integration tests: several roster modules working together, the way the workout scheduler will use them.
import { describe, expect, it } from 'vitest';
import {
  type RosterConfig,
  type TimeBlock,
  addDays,
  assertValidConfig,
  dayContext,
  fifoRule,
  findConflicts,
  freeWindows,
  shiftToBlock,
  shiftsStartingOn,
  shiftsTouchingDate,
  splitRuleFrom,
  swapShift,
  zonedTimeToUtc,
} from '../src/roster';

const TZ = 'Australia/Perth';
const nights = [{ start: '18:00', end: '06:00' }];
const config = (): RosterConfig => ({
  jobs: [{ id: 'mine', name: 'Mine site' }],
  rules: [fifoRule({ id: 'r1', jobId: 'mine', timeZone: TZ, anchorDate: '2024-06-01', onDays: 14, offDays: 14, segments: nights })],
  exceptions: [],
});
const block = (id: string, kind: string, date: string, from: string, to: string): TimeBlock => ({
  id, kind, startUtc: zonedTimeToUtc(date, from, TZ), endUtc: zonedTimeToUtc(date, to, TZ),
});

describe('integration: roster -> day context -> free windows', () => {
  it('a night-shift worker has no daytime window on a working day once sleep is blocked, but does on day 15', () => {
    const c = config();
    assertValidConfig(c);
    const day = '2024-06-05';
    const shifts = shiftsTouchingDate(c, day).map(shiftToBlock);
    const sleep = block('sleep', 'sleep', day, '08:00', '16:00');
    const free = freeWindows(zonedTimeToUtc(day, '06:00', TZ), zonedTimeToUtc(day, '18:00', TZ), [...shifts, sleep], 60);
    expect(free).toEqual([{ startUtc: zonedTimeToUtc(day, '06:00', TZ), endUtc: zonedTimeToUtc(day, '08:00', TZ) },
      { startUtc: zonedTimeToUtc(day, '16:00', TZ), endUtc: zonedTimeToUtc(day, '18:00', TZ) }]);
    const off = '2024-06-20'; // day 20 of 28: off block
    expect(dayContext(c, off).status).toBe('off');
    const offFree = freeWindows(zonedTimeToUtc(off, '06:00', TZ), zonedTimeToUtc(off, '22:00', TZ), shiftsTouchingDate(c, off).map(shiftToBlock), 120);
    expect(offFree.length).toBe(1);
  });

  it('a workout placed in a shift is flagged, one placed on a rest day is not', () => {
    const c = config();
    const bad = block('gym', 'workout', '2024-06-03', '19:00', '20:00');
    const good = block('gym2', 'workout', '2024-06-20', '10:00', '11:00');
    const shiftBlocks = (d: string) => shiftsTouchingDate(c, d).map(shiftToBlock);
    expect(findConflicts([...shiftBlocks('2024-06-03'), bad])).toHaveLength(1);
    expect(findConflicts([...shiftBlocks('2024-06-20'), good])).toHaveLength(0);
  });

  it('a roster change with leave and a swap re-evaluates conflicts without touching manual events', () => {
    const c = config();
    const manual = block('gym', 'workout', '2024-06-03', '19:00', '20:00'); // user's own event
    const before = findConflicts([...shiftsTouchingDate(c, '2024-06-03').map(shiftToBlock), manual]);
    expect(before).toHaveLength(1);
    c.exceptions.push({ id: 'leave', jobId: 'mine', action: 'cancel', date: '2024-06-03', reason: 'sick' });
    const after = findConflicts([...shiftsTouchingDate(c, '2024-06-03').map(shiftToBlock), manual]);
    // tail of the 2 June shift ends 06:00; nothing overlaps the 19:00 workout any more
    expect(after).toHaveLength(0);
    expect(manual.startUtc).toBe(zonedTimeToUtc('2024-06-03', '19:00', TZ)); // never mutated
  });

  it('changing roster halfway keeps past days identical and moves only future days', () => {
    const c = config();
    const past = (cfg: RosterConfig) => Array.from({ length: 30 }, (_, i) => shiftsStartingOn(cfg, addDays('2024-06-01', i)).map((s) => s.key.replace(/:.*/, '')));
    const before = past(c);
    const { before: r1, after: r2 } = splitRuleFrom(c.rules[0]!, '2024-07-01', 'r2', { cycle: fifoRule({ id: 'x', jobId: 'mine', timeZone: TZ, anchorDate: '2024-07-01', onDays: 7, offDays: 7, segments: nights }).cycle, anchorDate: '2024-07-01' });
    const changed: RosterConfig = { ...c, rules: [r1, r2] };
    assertValidConfig(changed);
    expect(past(changed)).toEqual(before);
    expect(dayContext(changed, '2024-07-08').status).toBe('off'); // new 7/7 pattern
  });

  it('swap + extra shift keep exception layer separate and valid', () => {
    const c = config();
    c.exceptions.push(...swapShift('s', 'mine', '2024-06-02', '2024-06-20', nights));
    assertValidConfig(c);
    expect(shiftsStartingOn(c, '2024-06-02')).toHaveLength(0);
    expect(shiftsStartingOn(c, '2024-06-20')[0]?.source).toBe('exception');
    expect(c.rules).toHaveLength(1);
  });
});
