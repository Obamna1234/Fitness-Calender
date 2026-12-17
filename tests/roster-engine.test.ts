import { describe, expect, it } from 'vitest';
import {
  type RosterConfig,
  type RosterRule,
  type ShiftSegment,
  ROSTER_PRESETS,
  addDays,
  assertValidConfig,
  dayContext,
  fifoRule,
  findConflicts,
  freeWindows,
  onOffCycle,
  shiftToBlock,
  shiftsInRange,
  shiftsStartingOn,
  shiftsTouchingDate,
  splitRuleFrom,
  swapShift,
  validateConfig,
  weeklyRule,
  WEEK_PRESETS,
  zonedTimeToUtc,
} from '../src/roster';

const DAY: ShiftSegment[] = [{ start: '09:00', end: '17:00' }];
const NIGHT: ShiftSegment[] = [{ start: '18:00', end: '06:00' }];
const job = (id: string) => ({ id, name: id });
const cfg = (rules: RosterRule[], exceptions: RosterConfig['exceptions'] = [], jobs = ['A']): RosterConfig => ({
  jobs: jobs.map(job),
  rules,
  exceptions,
});
const working = (c: RosterConfig, d: string) => shiftsStartingOn(c, d).length > 0;

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

describe('standard weekly rosters', () => {
  it('5-day week has 23 working days in Jan 2024 and none on weekends', () => {
    const c = cfg([weeklyRule({ id: 'r', jobId: 'A', timeZone: 'UTC', startDate: '2024-01-03', workingWeekdays: [...WEEK_PRESETS.standard5], segments: DAY })]);
    const shifts = shiftsInRange(c, '2024-01-01', '2024-01-31');
    expect(shifts).toHaveLength(23);
    expect(working(c, '2024-01-06')).toBe(false);
    expect(working(c, '2024-01-07')).toBe(false);
    expect(working(c, '2024-01-08')).toBe(true);
  });
  it('4-day and 3-day weeks', () => {
    const four = cfg([weeklyRule({ id: 'r', jobId: 'A', timeZone: 'UTC', startDate: '2024-01-01', workingWeekdays: [...WEEK_PRESETS.fourDay], segments: DAY })]);
    const three = cfg([weeklyRule({ id: 'r', jobId: 'A', timeZone: 'UTC', startDate: '2024-01-01', workingWeekdays: [...WEEK_PRESETS.threeDay], segments: DAY })]);
    expect(shiftsInRange(four, '2024-01-01', '2024-01-07')).toHaveLength(4);
    expect(shiftsInRange(three, '2024-01-01', '2024-01-07')).toHaveLength(3);
  });
  it('supports different hours on individual days', () => {
    const c = cfg([
      weeklyRule({
        id: 'r', jobId: 'A', timeZone: 'UTC', startDate: '2024-01-01', workingWeekdays: [0, 1, 2],
        segments: DAY, perWeekday: { 2: [{ start: '07:00', end: '12:00' }], 5: [{ start: '10:00', end: '14:00' }] },
      }),
    ]);
    expect(shiftsStartingOn(c, '2024-01-03')[0]!.durationMinutes).toBe(300); // Wed short day
    expect(shiftsStartingOn(c, '2024-01-06')[0]!.durationMinutes).toBe(240); // Sat extra
  });
});

describe('FIFO / DIDO cycles', () => {
  it('14 on / 14 off repeats forever, forwards and backwards', () => {
    const c = cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-01-01', onDays: 14, offDays: 14, segments: DAY })]);
    expect(working(c, '2024-01-01')).toBe(true);
    expect(working(c, '2024-01-14')).toBe(true);
    expect(working(c, '2024-01-15')).toBe(false);
    expect(working(c, '2024-01-28')).toBe(false);
    expect(working(c, '2024-01-29')).toBe(true);
    expect(working(c, '2023-12-31')).toBe(false); // before the anchor: last off day of previous cycle
    expect(working(c, '2023-12-17')).toBe(true);
    expect(working(c, '2023-12-18')).toBe(false);
    expect(working(c, '2030-06-15')).toBe(working(c, addDays('2030-06-15', 28)));
  });
  it('every preset yields the right counts over one full cycle', () => {
    for (const p of ROSTER_PRESETS) {
      const c = cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-02-10', onDays: p.onDays, offDays: p.offDays, segments: DAY })]);
      const len = p.onDays + p.offDays;
      expect(shiftsInRange(c, '2024-02-10', addDays('2024-02-10', len - 1)), p.id).toHaveLength(p.onDays);
      // second cycle identical
      expect(shiftsInRange(c, addDays('2024-02-10', len), addDays('2024-02-10', 2 * len - 1)), p.id).toHaveLength(p.onDays);
    }
  });
  it('periodicity holds for a custom rotation (4 days, 4 nights, 4 off)', () => {
    const cycle = [...Array(4).fill({ segments: DAY }), ...Array(4).fill({ segments: NIGHT }), ...Array(4).fill({ segments: [] })];
    const c = cfg([{ id: 'r', jobId: 'A', timeZone: 'Australia/Perth', anchorDate: '2024-05-01', cycle }]);
    for (let n = -50; n < 200; n += 7) {
      const d = addDays('2024-05-01', n);
      const a = shiftsStartingOn(c, d).map((s) => [s.start, s.end]);
      const b = shiftsStartingOn(c, addDays(d, 12 * 9)).map((s) => [s.start, s.end]);
      expect(a).toEqual(b);
    }
  });
  it('works for off days = 0 (continuous) and rejects bad counts', () => {
    expect(onOffCycle(3, 0, { segments: DAY })).toHaveLength(3);
    expect(() => onOffCycle(0, 5, { segments: DAY })).toThrow();
    expect(() => onOffCycle(2.5, 1, { segments: DAY })).toThrow();
  });
});

describe('overnight shifts', () => {
  const c = cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'Australia/Sydney', anchorDate: '2024-03-01', onDays: 3, offDays: 4, segments: NIGHT })]);
  it('is one shift that ends the next day', () => {
    const [s] = shiftsStartingOn(c, '2024-03-02');
    expect(s!.overnight).toBe(true);
    expect(s!.startDate).toBe('2024-03-02');
    expect(s!.endDate).toBe('2024-03-03');
    expect(s!.durationMinutes).toBe(720);
  });
  it('is filed under its start date but shows on both days in a day view', () => {
    expect(shiftsStartingOn(c, '2024-03-03').map((s) => s.startDate)).toEqual(['2024-03-03']); // the next night's shift
    expect(shiftsTouchingDate(c, '2024-03-03')).toHaveLength(2); // last night's tail + tonight's start
  });
  it('the day after the last night shift still shows its tail but is a day off', () => {
    const ctx = dayContext(c, '2024-03-04'); // nights on 1st,2nd,3rd; 4th is off
    expect(ctx.status).toBe('off');
    expect(ctx.overnightFromPreviousDay).toHaveLength(1);
    expect(shiftsTouchingDate(c, '2024-03-04')).toHaveLength(1);
    expect(shiftsTouchingDate(c, '2024-03-05')).toHaveLength(0);
  });
  it('uses real elapsed time across clock changes', () => {
    const ny = cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'America/New_York', anchorDate: '2024-03-09', onDays: 1, offDays: 1, segments: [{ start: '22:00', end: '06:00' }] })]);
    expect(shiftsStartingOn(ny, '2024-03-09')[0]!.durationMinutes).toBe(420); // spring forward: 7h
    const ny2 = cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'America/New_York', anchorDate: '2024-11-02', onDays: 1, offDays: 1, segments: [{ start: '22:00', end: '06:00' }] })]);
    expect(shiftsStartingOn(ny2, '2024-11-02')[0]!.durationMinutes).toBe(540); // fall back: 9h
  });
  it('flags a shift whose start falls in the spring-forward gap', () => {
    const ny = cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'America/New_York', anchorDate: '2024-03-10', onDays: 1, offDays: 1, segments: [{ start: '02:30', end: '10:00' }] })]);
    const [s] = shiftsStartingOn(ny, '2024-03-10');
    expect(s!.dstAdjusted).toBe(true);
    expect(s!.startUtc).toBe(Date.UTC(2024, 2, 10, 7, 30));
  });
  it('daytime shifts keep the same wall-clock start across DST', () => {
    const ny = cfg([weeklyRule({ id: 'r', jobId: 'A', timeZone: 'America/New_York', startDate: '2024-03-04', workingWeekdays: [0, 1, 2, 3, 4, 5, 6], segments: DAY })]);
    const before = shiftsStartingOn(ny, '2024-03-09')[0]!;
    const after = shiftsStartingOn(ny, '2024-03-11')[0]!;
    expect(before.startUtc).toBe(Date.UTC(2024, 2, 9, 14));
    expect(after.startUtc).toBe(Date.UTC(2024, 2, 11, 13));
  });
});

describe('split shifts and multiple jobs', () => {
  it('split shift gives two instances', () => {
    const c = cfg([weeklyRule({ id: 'r', jobId: 'A', timeZone: 'UTC', startDate: '2024-01-01', workingWeekdays: [0], segments: [{ start: '06:00', end: '10:00' }, { start: '15:00', end: '19:00' }] })]);
    const s = shiftsStartingOn(c, '2024-01-01');
    expect(s.map((x) => x.segmentIndex)).toEqual([0, 1]);
    expect(findConflicts(s.map(shiftToBlock))).toHaveLength(0);
  });
  it('two jobs coexist; cancelling one leaves the other', () => {
    const c = cfg(
      [
        weeklyRule({ id: 'ra', jobId: 'A', timeZone: 'UTC', startDate: '2024-01-01', workingWeekdays: [0, 1, 2, 3, 4], segments: DAY }),
        weeklyRule({ id: 'rb', jobId: 'B', timeZone: 'UTC', startDate: '2024-01-01', workingWeekdays: [5, 6], segments: [{ start: '10:00', end: '14:00' }] }),
      ],
      [{ id: 'leave', jobId: 'A', action: 'cancel', date: '2024-01-01', endDate: '2024-01-07', reason: 'annual-leave' }],
      ['A', 'B'],
    );
    const week = shiftsInRange(c, '2024-01-01', '2024-01-07');
    expect(week.every((s) => s.jobId === 'B')).toBe(true);
    expect(week).toHaveLength(2);
  });
  it('detects two jobs that clash', () => {
    const c = cfg(
      [
        weeklyRule({ id: 'ra', jobId: 'A', timeZone: 'UTC', startDate: '2024-01-01', workingWeekdays: [0], segments: DAY }),
        weeklyRule({ id: 'rb', jobId: 'B', timeZone: 'UTC', startDate: '2024-01-01', workingWeekdays: [0], segments: [{ start: '16:00', end: '20:00' }] }),
      ],
      [],
      ['A', 'B'],
    );
    const conflicts = findConflicts(shiftsStartingOn(c, '2024-01-01').map(shiftToBlock));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ type: 'overlap', minutes: 60 });
  });
});

describe('temporary exceptions', () => {
  const base = () => cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-01-01', onDays: 7, offDays: 7, segments: DAY })]);

  it('annual leave removes only the covered days and never changes the rule', () => {
    const c = deepFreeze({ ...base(), exceptions: [{ id: 'l', jobId: 'A', action: 'cancel' as const, date: '2024-01-03', endDate: '2024-01-05' }] });
    expect(shiftsInRange(c, '2024-01-01', '2024-01-07').map((s) => s.startDate)).toEqual(['2024-01-01', '2024-01-02', '2024-01-06', '2024-01-07']);
    expect(working(base(), '2024-01-04')).toBe(true); // original roster still intact
  });
  it('changed hours replace the day only', () => {
    const c = { ...base(), exceptions: [{ id: 'h', jobId: 'A', action: 'replace' as const, date: '2024-01-02', segments: [{ start: '12:00', end: '20:00' }] }] };
    expect(shiftsStartingOn(c, '2024-01-02')[0]!.start).toBe('12:00');
    expect(shiftsStartingOn(c, '2024-01-03')[0]!.start).toBe('09:00');
  });
  it('an extra shift can be added on a day off, using the roster time zone', () => {
    const c = { ...base(), exceptions: [{ id: 'x', jobId: 'A', action: 'add' as const, date: '2024-01-10', segments: [{ start: '08:00', end: '12:00' }], reason: 'extra-shift' as const }] };
    expect(working(base(), '2024-01-10')).toBe(false);
    const [s] = shiftsStartingOn(c, '2024-01-10');
    expect(s!.source).toBe('exception');
    expect(s!.durationMinutes).toBe(240);
  });
  it('replace with empty segments makes a working day a day off', () => {
    const c = { ...base(), exceptions: [{ id: 'o', jobId: 'A', action: 'replace' as const, date: '2024-01-02', segments: [] }] };
    expect(working(c, '2024-01-02')).toBe(false);
  });
  it('a later exception overrides an earlier one on the same date', () => {
    const c = {
      ...base(),
      exceptions: [
        { id: 'l', jobId: 'A', action: 'cancel' as const, date: '2024-01-01', endDate: '2024-01-07' },
        { id: 'back', jobId: 'A', action: 'replace' as const, date: '2024-01-03', segments: [{ start: '10:00', end: '14:00' }] },
      ],
    };
    expect(shiftsInRange(c, '2024-01-01', '2024-01-07').map((s) => s.startDate)).toEqual(['2024-01-03']);
  });
  it('swap helper gives up one day and takes another', () => {
    const c = { ...base(), exceptions: swapShift('sw', 'A', '2024-01-02', '2024-01-09', DAY) };
    expect(working(c, '2024-01-02')).toBe(false);
    expect(working(c, '2024-01-09')).toBe(true);
  });
  it('leave starting after a night shift does not remove the shift already started', () => {
    const c = cfg(
      [fifoRule({ id: 'r', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-01-01', onDays: 7, offDays: 7, segments: NIGHT })],
      [{ id: 'l', jobId: 'A', action: 'cancel', date: '2024-01-05', endDate: '2024-01-10' }],
    );
    expect(shiftsTouchingDate(c, '2024-01-05').map((s) => s.startDate)).toEqual(['2024-01-04']);
  });
  it('exception without any rule for the job needs a time zone', () => {
    const c: RosterConfig = { jobs: [job('A')], rules: [], exceptions: [{ id: 'x', jobId: 'A', action: 'add', date: '2024-01-10', segments: DAY }] };
    expect(() => shiftsStartingOn(c, '2024-01-10')).toThrow(/time zone/);
    c.exceptions[0]!.timeZone = 'UTC';
    expect(shiftsStartingOn(c, '2024-01-10')).toHaveLength(1);
  });
});

describe('editing a recurring roster', () => {
  const rule = fifoRule({ id: 'r1', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-01-01', onDays: 7, offDays: 7, segments: DAY });
  it('"this and following" leaves the past untouched and keeps cycle phase', () => {
    const before = cfg([rule]);
    const { before: r1, after: r2 } = splitRuleFrom(rule, '2024-02-01', 'r2', { cycle: onOffCycle(7, 7, { segments: [{ start: '06:00', end: '14:00' }] }) });
    const after = cfg([r1, r2]);
    assertValidConfig(after);
    const pastBefore = shiftsInRange(before, '2024-01-01', '2024-01-31');
    const pastAfter = shiftsInRange(after, '2024-01-01', '2024-01-31');
    expect(pastAfter.map((s) => [s.startDate, s.start, s.end])).toEqual(pastBefore.map((s) => [s.startDate, s.start, s.end]));
    const future = shiftsInRange(after, '2024-02-01', '2024-02-29');
    expect(future.every((s) => s.start === '06:00')).toBe(true);
    // same working days as before the edit (phase preserved)
    expect(future.map((s) => s.startDate)).toEqual(shiftsInRange(before, '2024-02-01', '2024-02-29').map((s) => s.startDate));
  });
  it('can re-anchor the cycle from the split date (roster changed halfway through)', () => {
    const { before: r1, after: r2 } = splitRuleFrom(rule, '2024-01-10', 'r2', { anchorDate: '2024-01-10' });
    const c = cfg([r1, r2]);
    expect(working(c, '2024-01-09')).toBe(false);
    expect(working(c, '2024-01-10')).toBe(true); // new block starts exactly on the split date
    expect(working(c, '2024-01-16')).toBe(true);
    expect(working(c, '2024-01-17')).toBe(false);
  });
  it('time zone change via split (travel / relocation)', () => {
    const r = weeklyRule({ id: 'r', jobId: 'A', timeZone: 'Australia/Perth', startDate: '2024-01-01', workingWeekdays: [0, 1, 2, 3, 4], segments: DAY });
    const { before, after } = splitRuleFrom(r, '2024-02-05', 'r2', { timeZone: 'Australia/Sydney' });
    const c = cfg([before, after]);
    expect(shiftsStartingOn(c, '2024-02-02')[0]!.startUtc).toBe(zonedTimeToUtc('2024-02-02', '09:00', 'Australia/Perth'));
    expect(shiftsStartingOn(c, '2024-02-05')[0]!.startUtc).toBe(zonedTimeToUtc('2024-02-05', '09:00', 'Australia/Sydney'));
  });
  it('refuses to split at or before the rule start', () => {
    expect(() => splitRuleFrom(rule, '2024-01-01', 'r2')).not.toThrow(); // no validFrom set, so allowed
    const bounded = { ...rule, validFrom: '2024-01-01' };
    expect(() => splitRuleFrom(bounded, '2024-01-01', 'r2')).toThrow();
  });
});

describe('day context for the workout scheduler', () => {
  const c = cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-01-01', onDays: 7, offDays: 7, segments: DAY })]);
  it('first day off after a 7-day block', () => {
    const ctx = dayContext(c, '2024-01-08');
    expect(ctx).toMatchObject({ status: 'off', consecutiveWorkDaysBefore: 7, isFirstDayOffAfterWork: true, daysLeftInBlock: 7 });
  });
  it('mid-block off day is not "first"', () => {
    expect(dayContext(c, '2024-01-10').isFirstDayOffAfterWork).toBe(false);
    expect(dayContext(c, '2024-01-10').daysLeftInBlock).toBe(5);
  });
  it('working day reports hours and remaining days', () => {
    expect(dayContext(c, '2024-01-03')).toMatchObject({ status: 'working', workMinutes: 480, consecutiveWorkDaysBefore: 2, daysLeftInBlock: 5 });
  });
  it('caps the look-back for always-on rosters', () => {
    const always = cfg([fifoRule({ id: 'r', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-01-01', onDays: 1, offDays: 0, segments: DAY })]);
    expect(dayContext(always, '2024-06-01', 30).consecutiveWorkDaysBefore).toBe(30);
  });
});

describe('free windows and gaps', () => {
  it('finds gaps around busy blocks', () => {
    const h = (n: number) => n * 3_600_000;
    const busy = [
      { id: 'w', kind: 'work', startUtc: h(9), endUtc: h(17) },
      { id: 'a', kind: 'appt', startUtc: h(12), endUtc: h(13) }, // inside work
    ];
    expect(freeWindows(h(6), h(22), busy, 60)).toEqual([
      { startUtc: h(6), endUtc: h(9) },
      { startUtc: h(17), endUtc: h(22) },
    ]);
    expect(freeWindows(h(6), h(22), busy, 240)).toEqual([{ startUtc: h(17), endUtc: h(22) }]);
  });
  it('flags insufficient time between commitments', () => {
    const m = (n: number) => n * 60_000;
    const blocks = [
      { id: 'w', kind: 'work', startUtc: 0, endUtc: m(60) },
      { id: 'g', kind: 'workout', startUtc: m(70), endUtc: m(130) },
      { id: 'x', kind: 'appt', startUtc: m(500), endUtc: m(560) },
    ];
    expect(findConflicts(blocks, 30)).toEqual([expect.objectContaining({ type: 'insufficient-gap', minutes: 10 })]);
    expect(findConflicts(blocks, 0)).toHaveLength(0);
  });
});

describe('validation', () => {
  const ok = fifoRule({ id: 'r', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-01-01', onDays: 2, offDays: 2, segments: DAY });
  it('accepts a good config', () => expect(validateConfig(cfg([ok]))).toEqual([]));
  it('catches bad times, zero-length and overlapping segments', () => {
    const bad = cfg([{ ...ok, cycle: [{ segments: [{ start: '25:00', end: '10:00' }] }, { segments: [{ start: '09:00', end: '09:00' }] }, { segments: [{ start: '08:00', end: '12:00' }, { start: '11:00', end: '15:00' }] }] }]);
    const msgs = validateConfig(bad).map((i) => i.message).join(' | ');
    expect(msgs).toMatch(/not a valid HH:mm/);
    expect(msgs).toMatch(/must have a length/);
    expect(msgs).toMatch(/overlap/);
  });
  it('catches unknown zone, bad dates, empty cycle, unknown job, overlapping rules', () => {
    const issues = validateConfig(
      cfg([
        { ...ok, timeZone: 'Nope/Zone' },
        { ...ok, id: 'r2', anchorDate: '2024-02-30', cycle: [] },
        { ...ok, id: 'r3', jobId: 'ghost' },
      ]),
    ).map((i) => i.message);
    expect(issues.some((m) => /Unknown time zone/.test(m))).toBe(true);
    expect(issues.some((m) => /Invalid date/.test(m))).toBe(true);
    expect(issues.some((m) => /Cycle must be/.test(m))).toBe(true);
    expect(issues.some((m) => /Unknown job/.test(m))).toBe(true);
    expect(issues.some((m) => /overlap in time/.test(m))).toBe(true);
  });
  it('validates exceptions', () => {
    const issues = validateConfig(
      cfg([ok], [
        { id: 'e1', jobId: 'A', action: 'add', date: '2024-01-01' },
        { id: 'e2', jobId: 'A', action: 'replace', date: '2024-01-01', endDate: '2024-01-03', segments: [] },
        { id: 'e3', jobId: 'A', action: 'cancel', date: '2024-01-05', endDate: '2024-01-01' },
      ]),
    ).map((i) => i.message);
    expect(issues.some((m) => /at least one segment/.test(m))).toBe(true);
    expect(issues.some((m) => /Only cancel/.test(m))).toBe(true);
    expect(issues.some((m) => /endDate is before/.test(m))).toBe(true);
  });
  it('assertValidConfig throws with all problems listed', () => {
    expect(() => assertValidConfig(cfg([{ ...ok, timeZone: 'Nope/Zone', cycle: [] }]))).toThrow(/Unknown time zone[\s\S]*Cycle must be/);
  });
});

describe('scale', () => {
  it('expands 5 years of three jobs correctly', () => {
    const c = cfg(
      ['A', 'B', 'C'].map((j, i) => fifoRule({ id: `r${j}`, jobId: j, timeZone: 'UTC', anchorDate: addDays('2024-01-01', i), onDays: 14, offDays: 14, segments: DAY })),
      [],
      ['A', 'B', 'C'],
    );
    const all = shiftsInRange(c, '2024-01-01', '2028-12-31');
    // 1827 days, each job works exactly half of whole 28-day cycles; sanity bounds rather than exact count
    expect(all.length).toBeGreaterThan(2700);
    expect(all.length).toBeLessThan(2850);
    const sorted = all.every((s, i) => i === 0 || all[i - 1]!.startUtc <= s.startUtc);
    expect(sorted).toBe(true);
  });
});
