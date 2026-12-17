/**
 * Independent QA adversarial tests for the roster engine (src/roster).
 * Expected UTC instants come from (a) hand-verified IANA facts, or (b) a brute-force oracle below that
 * derives offsets with Intl `timeZoneName: 'longOffset'` and transition search - NOT the engine's algorithm.
 */
import { describe, expect, it } from 'vitest';
import {
  type RosterConfig,
  type RosterException,
  type RosterRule,
  type ShiftSegment,
  type TimeBlock,
  addDays,
  dayContext,
  dayOfWeek,
  fifoRule,
  findConflicts,
  freeWindows,
  isValidTimeZone,
  onOffCycle,
  shiftsInRange,
  shiftsStartingOn,
  shiftsTouchingDate,
  splitRuleFrom,
  swapShift,
  validateConfig,
  weeklyRule,
  zonedTimeToUtc,
  utcToZoned,
} from '../src/roster';

const H = 3_600_000;
const M = 60_000;
const utc = (y: number, mo: number, d: number, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);
const job = (id: string) => ({ id, name: id });
const seg = (start: string, end: string): ShiftSegment => ({ start, end });
const rule = (id: string, tz: string, anchor: string, cycle: ShiftSegment[][], extra: Partial<RosterRule> = {}, jobId = 'A'): RosterRule => ({
  id, jobId, timeZone: tz, anchorDate: anchor, cycle: cycle.map((segments) => ({ segments })), ...extra,
});
const cfg = (rules: RosterRule[], exceptions: RosterException[] = [], jobs = ['A']): RosterConfig => ({ jobs: jobs.map(job), rules, exceptions });
const daily = (id: string, tz: string, s: ShiftSegment[], jobId = 'A', anchor = '2024-01-01') => rule(id, tz, anchor, [s], {}, jobId);

// ---------------------------------------------------------------- oracle
function offsetMs(ms: number, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' });
  const n = f.formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')!.value; // "GMT+10:30" | "GMT"
  const m = /GMT(?:([+-])(\d{2}):(\d{2}))?/.exec(n)!;
  if (!m[1]) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * M;
}
interface Seg { from: number; to: number; off: number }
const segCache = new Map<string, Seg[]>();
function segments(tz: string): Seg[] {
  const hit = segCache.get(tz);
  if (hit) return hit;
  const lo = utc(2023, 12, 25);
  const hi = utc(2025, 1, 6);
  const out: Seg[] = [];
  let from = lo;
  let off = offsetMs(lo, tz);
  for (let t = lo + H; t <= hi; t += H) {
    const o = offsetMs(t, tz);
    if (o !== off) {
      let a = t - H; // offset(a)=off, offset(t)=o
      let b = t;
      while (b - a > M) {
        const mid = Math.floor((a + b) / 2 / M) * M;
        if (mid <= a) break;
        if (offsetMs(mid, tz) === off) a = mid; else b = mid;
      }
      out.push({ from, to: b, off });
      from = b;
      off = o;
    }
  }
  out.push({ from, to: hi + 1, off });
  segCache.set(tz, out);
  return out;
}
function oracle(date: string, time: string, tz: string): number {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const wall = Date.UTC(y, mo - 1, d, hh, mm);
  const segs = segments(tz);
  for (const s of segs) {
    const cand = wall - s.off;
    if (cand >= s.from && cand < s.to) return cand; // earliest valid (segments are in time order)
  }
  // gap: shift forward by the gap = use the offset in force BEFORE the transition
  for (let i = 0; i < segs.length - 1; i++) {
    if (wall - segs[i]!.off >= segs[i]!.to && wall - segs[i + 1]!.off < segs[i + 1]!.from) return wall - segs[i]!.off;
  }
  throw new Error(`oracle failed ${date} ${time} ${tz}`);
}

// ---------------------------------------------------------------- DST: hand-verified facts
describe('DST hand-verified instants', () => {
  it('New York spring-forward gap 02:30 -> 03:30 EDT', () => {
    expect(zonedTimeToUtc('2024-03-10', '02:30', 'America/New_York')).toBe(utc(2024, 3, 10, 7, 30));
  });
  it('New York fall-back ambiguous 01:30 -> earlier (EDT)', () => {
    expect(zonedTimeToUtc('2024-11-03', '01:30', 'America/New_York')).toBe(utc(2024, 11, 3, 5, 30));
  });
  it('Lord Howe spring gap 02:15 (30-min gap) moved forward by 30 min -> 02:45 +11', () => {
    expect(zonedTimeToUtc('2024-10-06', '02:15', 'Australia/Lord_Howe')).toBe(utc(2024, 10, 5, 15, 45));
    expect(zonedTimeToUtc('2024-10-06', '02:30', 'Australia/Lord_Howe')).toBe(utc(2024, 10, 5, 15, 30));
    expect(zonedTimeToUtc('2024-10-06', '01:59', 'Australia/Lord_Howe')).toBe(utc(2024, 10, 5, 15, 29));
  });
  it('Lord Howe fall-back ambiguous 01:45 -> earlier (+11)', () => {
    expect(zonedTimeToUtc('2025-04-06', '01:45', 'Australia/Lord_Howe')).toBe(utc(2025, 4, 5, 14, 45));
    expect(zonedTimeToUtc('2025-04-06', '02:00', 'Australia/Lord_Howe')).toBe(utc(2025, 4, 5, 15, 30)); // 02:00 +10:30 (only occurrence)
  });
  it('London spring gap 01:30 -> 02:30 BST; autumn ambiguous 01:30 -> BST', () => {
    expect(zonedTimeToUtc('2024-03-31', '01:30', 'Europe/London')).toBe(utc(2024, 3, 31, 1, 30));
    expect(zonedTimeToUtc('2024-10-27', '01:30', 'Europe/London')).toBe(utc(2024, 10, 27, 0, 30));
  });
  it('Sydney (southern hemisphere): DST starts Oct, ends Apr', () => {
    expect(zonedTimeToUtc('2024-10-06', '02:30', 'Australia/Sydney')).toBe(utc(2024, 10, 5, 16, 30)); // 03:30 +11
    expect(zonedTimeToUtc('2024-04-07', '02:30', 'Australia/Sydney')).toBe(utc(2024, 4, 6, 15, 30)); // earlier = +11
  });
  it('no-DST zones are constant', () => {
    expect(zonedTimeToUtc('2024-03-10', '02:30', 'America/Phoenix')).toBe(utc(2024, 3, 10, 9, 30));
    expect(zonedTimeToUtc('2024-07-01', '12:00', 'Asia/Kolkata')).toBe(utc(2024, 7, 1, 6, 30));
    expect(zonedTimeToUtc('2024-07-01', '12:00', 'Asia/Kathmandu')).toBe(utc(2024, 7, 1, 6, 15));
    expect(zonedTimeToUtc('2024-07-01', '12:00', 'Pacific/Kiritimati')).toBe(utc(2024, 6, 30, 22, 0));
    expect(zonedTimeToUtc('2024-07-01', '12:00', 'UTC')).toBe(utc(2024, 7, 1, 12));
  });
  it('Apia skipped 2011-12-30 entirely: 09:00 maps to 19:00Z (=09:00 on 31st +14)', () => {
    expect(zonedTimeToUtc('2011-12-30', '09:00', 'Pacific/Apia')).toBe(utc(2011, 12, 30, 19, 0));
  });
  it('Santiago midnight transitions: 00:00 on 2024-09-08 does not exist; 23:30 on 2024-04-06 ambiguous', () => {
    expect(zonedTimeToUtc('2024-09-08', '00:00', 'America/Santiago')).toBe(oracle('2024-09-08', '00:00', 'America/Santiago'));
    expect(zonedTimeToUtc('2024-04-06', '23:30', 'America/Santiago')).toBe(oracle('2024-04-06', '23:30', 'America/Santiago'));
  });
});

describe('DST brute-force oracle sweep (every day of 2024, many zones)', () => {
  const zones = [
    'America/New_York', 'America/Los_Angeles', 'America/Santiago', 'America/Havana', 'America/St_Johns', 'America/Sao_Paulo',
    'America/Asuncion', 'Europe/London', 'Europe/Dublin', 'Europe/Berlin', 'Europe/Chisinau', 'Africa/Casablanca', 'Africa/Cairo',
    'Asia/Beirut', 'Asia/Gaza', 'Asia/Tehran', 'Asia/Kolkata', 'Asia/Kathmandu', 'Australia/Sydney', 'Australia/Adelaide',
    'Australia/Lord_Howe', 'Pacific/Auckland', 'Pacific/Chatham', 'Pacific/Apia', 'Antarctica/Troll', 'America/Nuuk', 'UTC',
  ];
  const times = ['00:00', '00:30', '01:00', '01:30', '02:00', '02:30', '03:00', '03:30', '12:00', '23:00', '23:30'];
  for (const tz of zones) {
    it(`zonedTimeToUtc matches oracle: ${tz}`, () => {
      const bad: string[] = [];
      for (let n = 0; n < 366; n++) {
        const date = addDays('2024-01-01', n);
        for (const t of times) {
          const got = zonedTimeToUtc(date, t, tz);
          const want = oracle(date, t, tz);
          if (got !== want) bad.push(`${date} ${t}: got ${new Date(got).toISOString()} want ${new Date(want).toISOString()}`);
        }
      }
      expect(bad.slice(0, 5)).toEqual([]);
    });
  }
  it('every supported zone: no throw, round-trips wall time unless in a gap (mid-2024 + transition months)', () => {
    const all = (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone');
    const problems: string[] = [];
    for (const tz of all) {
      for (const date of ['2024-01-15', '2024-03-10', '2024-03-31', '2024-04-07', '2024-07-01', '2024-09-08', '2024-10-06', '2024-10-27', '2024-11-03']) {
        for (const t of ['00:00', '01:30', '02:30', '12:00']) {
          try {
            const u = zonedTimeToUtc(date, t, tz);
            const back = utcToZoned(u, tz);
            if (back.date === date && back.time === t) continue;
            // otherwise must be a gap: result wall time is later than requested but within 2h... or next day
            const diff = Date.UTC(+back.date.slice(0, 4), +back.date.slice(5, 7) - 1, +back.date.slice(8), +back.time.slice(0, 2), +back.time.slice(3)) -
              Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8), +t.slice(0, 2), +t.slice(3));
            if (!(diff > 0 && diff <= 2 * H)) problems.push(`${tz} ${date} ${t} -> ${back.date} ${back.time}`);
          } catch (e) {
            problems.push(`${tz} ${date} ${t} threw ${(e as Error).message}`);
          }
        }
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });
});

// ---------------------------------------------------------------- overnight shifts & DST
describe('overnight shifts across clock changes', () => {
  const night = [seg('22:00', '06:00')];
  it('NY fall-back night is 9h real time; spring-forward night is 7h', () => {
    const c = cfg([daily('r', 'America/New_York', night)]);
    const [fall] = shiftsStartingOn(c, '2024-11-02');
    expect(fall!.startUtc).toBe(utc(2024, 11, 3, 2, 0));
    expect(fall!.endUtc).toBe(utc(2024, 11, 3, 11, 0));
    expect(fall!.durationMinutes).toBe(540);
    const [spr] = shiftsStartingOn(c, '2024-03-09');
    expect(spr!.startUtc).toBe(utc(2024, 3, 10, 3, 0));
    expect(spr!.endUtc).toBe(utc(2024, 3, 10, 10, 0));
    expect(spr!.durationMinutes).toBe(420);
  });
  it('Sydney southern hemisphere: Apr night 9h, Oct night 7h', () => {
    const c = cfg([daily('r', 'Australia/Sydney', night)]);
    expect(shiftsStartingOn(c, '2024-04-06')[0]!.durationMinutes).toBe(540);
    expect(shiftsStartingOn(c, '2024-10-05')[0]!.durationMinutes).toBe(420);
  });
  it('Lord Howe half-hour shift: Apr night 8.5h, Oct night 7.5h', () => {
    const c = cfg([daily('r', 'Australia/Lord_Howe', night)]);
    const a = shiftsStartingOn(c, '2024-04-06')[0]!;
    expect(a.startUtc).toBe(utc(2024, 4, 6, 11, 0));
    expect(a.endUtc).toBe(utc(2024, 4, 6, 19, 30));
    expect(a.durationMinutes).toBe(510);
    expect(shiftsStartingOn(c, '2024-10-05')[0]!.durationMinutes).toBe(450);
  });
  it('same-day 00:00-06:00 on NY fall-back day is 7h', () => {
    const c = cfg([daily('r', 'America/New_York', [seg('00:00', '06:00')])]);
    const s = shiftsStartingOn(c, '2024-11-03')[0]!;
    expect(s.durationMinutes).toBe(420);
    expect(s.overnight).toBe(false);
  });
  it('no-DST zone: night shift always 8h on transition dates of other zones', () => {
    const c = cfg([daily('r', 'America/Phoenix', night)]);
    for (const d of ['2024-03-09', '2024-11-02']) expect(shiftsStartingOn(c, d)[0]!.durationMinutes).toBe(480);
  });
  it('shift START inside spring gap is flagged dstAdjusted and not a negative/zero shift', () => {
    const c = cfg([daily('r', 'America/New_York', [seg('02:30', '10:30')])]);
    const s = shiftsStartingOn(c, '2024-03-10')[0]!;
    expect(s.dstAdjusted).toBe(true);
    expect(s.startUtc).toBe(utc(2024, 3, 10, 7, 30));
    expect(s.endUtc).toBe(utc(2024, 3, 10, 14, 30));
  });
  it('shift END inside spring gap (overnight 22:00-02:30)', () => {
    const c = cfg([daily('r', 'America/New_York', [seg('22:00', '02:30')])]);
    const s = shiftsStartingOn(c, '2024-03-09')[0]!;
    expect(s.dstAdjusted).toBe(true);
    expect(s.endUtc).toBe(utc(2024, 3, 10, 7, 30));
    expect(s.durationMinutes).toBe(270);
  });
  it('overnight END inside fall-back ambiguity uses the earlier occurrence', () => {
    const c = cfg([daily('r', 'America/New_York', [seg('22:00', '01:30')])]);
    const s = shiftsStartingOn(c, '2024-11-02')[0]!;
    expect(s.endUtc).toBe(utc(2024, 11, 3, 5, 30));
    expect(s.durationMinutes).toBe(210);
    expect(s.dstAdjusted).toBe(false);
  });
  it('BUG: short same-day shift that starts and ends inside/around a spring gap must keep a positive length', () => {
    // 02:30-03:15 on 2024-03-10 NY: 02:30 does not exist; the shift is 45 wall minutes. Engine moves start to 03:30 and
    // clamps end (03:15) to start => 0-minute shift that silently vanishes from conflicts/free-time maths.
    const c = cfg([daily('r', 'America/New_York', [seg('02:30', '03:15')])]);
    const s = shiftsStartingOn(c, '2024-03-10')[0]!;
    // FIXED: engine returns durationMinutes 0 (endUtc clamped to startUtc) for a real, non-empty shift
    expect(s.endUtc).toBeGreaterThan(s.startUtc);
  });
  it('02:10-02:50 entirely inside the gap keeps length (not required to be exact, must be >0)', () => {
    const c = cfg([daily('r', 'America/New_York', [seg('02:10', '02:50')])]);
    const s = shiftsStartingOn(c, '2024-03-10')[0]!;
    expect(s.durationMinutes).toBeGreaterThan(0);
  });
  it('overnight shift across month, year and leap day', () => {
    const c = cfg([daily('r', 'UTC', night)]);
    const ex = (d: string, e: string) => {
      const s = shiftsStartingOn(c, d)[0]!;
      expect(s.endDate).toBe(e);
      expect(s.durationMinutes).toBe(480);
      expect(s.overnight).toBe(true);
    };
    ex('2024-01-31', '2024-02-01');
    ex('2024-02-28', '2024-02-29');
    ex('2024-02-29', '2024-03-01');
    ex('2023-02-28', '2023-03-01');
    ex('2024-12-31', '2025-01-01');
    ex('2099-12-31', '2100-01-01');
    ex('2100-02-28', '2100-03-01'); // 2100 is not a leap year
    ex('2000-02-28', '2000-02-29'); // 2000 is
  });
  it('BUG: overnight shift starting on the last supported date (2200-12-31) must not throw', () => {
    const c = cfg([daily('r', 'UTC', night, 'A', '2200-01-01')]);
    // FIXED: addDays gives 2201-01-01 which parseCivilDate rejects -> RosterError thrown from shiftsStartingOn
    expect(() => shiftsStartingOn(c, '2200-12-31')).not.toThrow();
  });
  it('BUG: dayContext / shiftsTouchingDate on the first supported date (1900-01-01) must not throw', () => {
    const c = cfg([daily('r', 'UTC', [seg('09:00', '17:00')], 'A', '1900-01-01')]);
    // FIXED: they look at 1899-12-31, which isValidCivilDate rejects
    expect(() => dayContext(c, '1900-01-01')).not.toThrow();
    expect(() => shiftsTouchingDate(c, '1900-01-01')).not.toThrow();
  });
  it('BUG: dayContext on 2200-12-31 must not throw (looks ahead to 2201)', () => {
    const c = cfg([daily('r', 'UTC', [seg('09:00', '17:00')], 'A', '2200-01-01')]);
    expect(() => dayContext(c, '2200-12-31')).not.toThrow();
  });
});

// ---------------------------------------------------------------- cycles & dates
describe('cycles, anchors, calendar maths', () => {
  const on = [seg('09:00', '17:00')];
  it('cycle length 1 works every day, before and after anchor', () => {
    const c = cfg([daily('r', 'UTC', on, 'A', '2024-06-15')]);
    for (const d of ['1950-01-01', '2024-06-14', '2024-06-15', '2024-06-16', '2150-05-05']) expect(shiftsStartingOn(c, d)).toHaveLength(1);
  });
  it('cycle length 366 indexes correctly incl. negative offsets', () => {
    const cycle: ShiftSegment[][] = Array.from({ length: 366 }, (_, i) => (i === 365 ? on : []));
    const c = cfg([rule('r', 'UTC', '2024-01-01', cycle)]);
    expect(shiftsStartingOn(c, '2024-12-31')).toHaveLength(1); // day 365 (2024 is leap: index 365 = Dec 31)
    expect(shiftsStartingOn(c, '2023-12-31')).toHaveLength(1); // -1 -> 365
    expect(shiftsStartingOn(c, '2025-01-01')).toHaveLength(0); // 366 -> 0
    expect(shiftsStartingOn(c, '2025-12-31')).toHaveLength(0); // +730 -> 364
    expect(shiftsStartingOn(c, '2026-01-01')).toHaveLength(1); // +731 -> 365
    expect(shiftsStartingOn(c, '2022-12-30')).toHaveLength(1); // -367 -> 365
    expect(validateConfig(c)).toEqual([]);
  });
  it('validation rejects cycle 0 and 367', () => {
    expect(validateConfig(cfg([rule('r', 'UTC', '2024-01-01', [])])).length).toBeGreaterThan(0);
    expect(validateConfig(cfg([rule('r', 'UTC', '2024-01-01', Array.from({ length: 367 }, () => []))])).length).toBeGreaterThan(0);
  });
  it('dates before the anchor continue the cycle backwards (3-day cycle)', () => {
    const c = cfg([rule('r', 'UTC', '2024-01-10', [on, [], []])]);
    const works = (d: string) => shiftsStartingOn(c, d).length === 1;
    expect([works('2024-01-10'), works('2024-01-09'), works('2024-01-08'), works('2024-01-07'), works('2023-12-29'), works('2023-12-30')]).toEqual([true, false, false, true, true, false]);
  });
  it('cycle phase across DST day boundaries stays civil-date based (no off-by-one in 23/25h days)', () => {
    const c = cfg([rule('r', 'America/New_York', '2024-03-01', [on, [], []])]);
    const days = ['2024-03-09', '2024-03-10', '2024-03-11', '2024-03-12', '2024-11-02', '2024-11-03', '2024-11-04'];
    const got = days.map((d) => shiftsStartingOn(c, d).length);
    // epoch days: 3-09 = anchor+8 -> idx 2 ; 3-10 idx0 ; 3-11 idx1; 3-12 idx2; 11-02 = anchor+246 -> 0 ; 11-03 -> 1 ; 11-04 -> 2
    expect(got).toEqual([0, 1, 0, 0, 1, 0, 0]);
  });
  it('dayOfWeek known dates', () => {
    expect(dayOfWeek('2024-01-01')).toBe(0);
    expect(dayOfWeek('2024-02-29')).toBe(3);
    expect(dayOfWeek('1900-01-01')).toBe(0);
    expect(dayOfWeek('2000-01-01')).toBe(5);
    expect(dayOfWeek('2100-03-01')).toBe(0);
  });
  it('weeklyRule Mon-Fri aligned correctly even when startDate is a Sunday/Saturday, in a southern zone', () => {
    const r = weeklyRule({ id: 'w', jobId: 'A', timeZone: 'Australia/Sydney', startDate: '2024-03-10', workingWeekdays: [0, 1, 2, 3, 4], segments: on });
    const c = cfg([r]);
    const week = ['2024-03-04', '2024-03-05', '2024-03-06', '2024-03-07', '2024-03-08', '2024-03-09', '2024-03-10'];
    expect(week.map((d) => shiftsStartingOn(c, d).length)).toEqual([1, 1, 1, 1, 1, 0, 0]);
  });
  it('weeklyRule perWeekday empty array = day off, out-of-range weekday ignored, no throw', () => {
    const r = weeklyRule({ id: 'w', jobId: 'A', timeZone: 'UTC', startDate: '2024-03-04', workingWeekdays: [0, 1, 9], segments: on, perWeekday: { 1: [] } });
    const c = cfg([r]);
    expect(shiftsStartingOn(c, '2024-03-04')).toHaveLength(1);
    expect(shiftsStartingOn(c, '2024-03-05')).toHaveLength(0);
    expect(validateConfig(c)).toEqual([]);
  });
  it('fifoRule 8-6 phase and offDays 0; onOffCycle rejects bad input', () => {
    const r = fifoRule({ id: 'f', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-02-25', onDays: 8, offDays: 6, segments: on });
    const c = cfg([r]);
    expect(shiftsInRange(c, '2024-02-25', '2024-03-09').map((s) => s.startDate)).toHaveLength(8);
  });
  it('fifoRule 8-6 next block starts exactly 14 days later across leap day', () => {
    const r = fifoRule({ id: 'f', jobId: 'A', timeZone: 'UTC', anchorDate: '2024-02-25', onDays: 8, offDays: 6, segments: on });
    const c = cfg([r]);
    expect(shiftsStartingOn(c, '2024-03-10')).toHaveLength(1);
    expect(shiftsStartingOn(c, '2024-03-09')).toHaveLength(0);
    expect(shiftsStartingOn(c, '2024-03-02')).toHaveLength(1);
    expect(shiftsStartingOn(c, '2024-03-03')).toHaveLength(1); // idx 7 = last on day
    expect(shiftsStartingOn(c, '2024-03-04')).toHaveLength(0); // idx 8 = first off day
  });
  it('onOffCycle bad inputs throw', () => {
    expect(() => onOffCycle(0, 3, { segments: [] })).toThrow();
    expect(() => onOffCycle(1.5, 3, { segments: [] })).toThrow();
    expect(() => onOffCycle(3, -1, { segments: [] })).toThrow();
    expect(onOffCycle(3, 0, { segments: [] })).toHaveLength(3);
  });
  it('onOffCycle does not share segment objects between days (mutation isolation)', () => {
    const cy = onOffCycle(2, 1, { segments: [seg('09:00', '17:00')] });
    cy[0]!.segments[0]!.start = '01:00';
    expect(cy[1]!.segments[0]!.start).toBe('09:00');
  });
});

// ---------------------------------------------------------------- rule validity & split
describe('rule validFrom / validTo and splitRuleFrom', () => {
  const on = [seg('09:00', '17:00')];
  it('validFrom and validTo are inclusive; day before/after excluded', () => {
    const c = cfg([daily('r', 'UTC', on, 'A', '2024-01-01').valueOf() as RosterRule].map((r) => ({ ...r, validFrom: '2024-03-10', validTo: '2024-03-12' })));
    const got = ['2024-03-09', '2024-03-10', '2024-03-11', '2024-03-12', '2024-03-13'].map((d) => shiftsStartingOn(c, d).length);
    expect(got).toEqual([0, 1, 1, 1, 0]);
  });
  it('overnight shift on validTo day still completes next day (belongs to start date)', () => {
    const c = cfg([{ ...daily('r', 'UTC', [seg('22:00', '06:00')]), validTo: '2024-03-12' }]);
    const s = shiftsStartingOn(c, '2024-03-12')[0]!;
    expect(s.endDate).toBe('2024-03-13');
    expect(shiftsStartingOn(c, '2024-03-13')).toHaveLength(0);
    // The night from the 12th still shows on the 13th day view
    expect(shiftsTouchingDate(c, '2024-03-13').map((x) => x.startDate)).toEqual(['2024-03-12']);
  });
  it('validFrom == validTo single-day rule', () => {
    const c = cfg([{ ...daily('r', 'UTC', on), validFrom: '2024-05-05', validTo: '2024-05-05' }]);
    expect(shiftsInRange(c, '2024-05-01', '2024-05-10').map((s) => s.startDate)).toEqual(['2024-05-05']);
  });
  it('two adjacent rules (job change at midnight in different zones) never double-count or skip a day', () => {
    const r1 = { ...daily('r1', 'Europe/London', on), validTo: '2024-06-14' };
    const r2 = { ...daily('r2', 'Australia/Perth', on), validFrom: '2024-06-15' };
    const c = cfg([r1, r2]);
    const got = shiftsInRange(c, '2024-06-13', '2024-06-16');
    expect(got.map((s) => [s.startDate, s.ruleId, s.timeZone])).toEqual([
      ['2024-06-13', 'r1', 'Europe/London'],
      ['2024-06-14', 'r1', 'Europe/London'],
      ['2024-06-15', 'r2', 'Australia/Perth'],
      ['2024-06-16', 'r2', 'Australia/Perth'],
    ]);
    expect(validateConfig(c)).toEqual([]);
  });
  it('splitRuleFrom: union of before+after equals original over a long range (phase preserved, before anchor too)', () => {
    const base = rule('r', 'America/New_York', '2024-02-25', [[seg('06:00', '18:00')], [seg('22:00', '06:00')], [], []]);
    const orig = cfg([base]);
    for (const from of ['2024-02-26', '2024-03-10', '2024-11-03', '2023-12-31']) {
      const { before, after } = splitRuleFrom(base, from, 'r2');
      const split = cfg([before, after]);
      const a = shiftsInRange(orig, '2023-11-01', '2025-01-31').map((s) => [s.startUtc, s.endUtc]);
      const b = shiftsInRange(split, '2023-11-01', '2025-01-31').map((s) => [s.startUtc, s.endUtc]);
      expect(b).toEqual(a);
      expect(validateConfig(split)).toEqual([]);
    }
  });
  it('splitRuleFrom boundaries', () => {
    const base = { ...daily('r', 'UTC', on), validFrom: '2024-01-01', validTo: '2024-12-31' };
    expect(() => splitRuleFrom(base, '2024-01-01', 'x')).toThrow();
    expect(() => splitRuleFrom(base, '2023-12-31', 'x')).toThrow();
    expect(() => splitRuleFrom(base, '2025-01-01', 'x')).toThrow();
    expect(() => splitRuleFrom(base, 'garbage', 'x')).toThrow();
    const { before, after } = splitRuleFrom(base, '2024-12-31', 'x');
    expect(before.validTo).toBe('2024-12-30');
    expect(after.validFrom).toBe('2024-12-31');
    expect(after.validTo).toBe('2024-12-31');
  });
  it('splitRuleFrom does not mutate the input rule', () => {
    const base = daily('r', 'UTC', on);
    const snap = JSON.stringify(base);
    splitRuleFrom(base, '2024-05-05', 'x', { timeZone: 'Asia/Tokyo' });
    expect(JSON.stringify(base)).toBe(snap);
  });
  it('splitRuleFrom with timeZone change: shifts before unchanged, from-date uses new zone', () => {
    const base = daily('r', 'UTC', on);
    const { before, after } = splitRuleFrom(base, '2024-05-05', 'x', { timeZone: 'Asia/Tokyo' });
    const c = cfg([before, after]);
    expect(shiftsStartingOn(c, '2024-05-04')[0]!.startUtc).toBe(utc(2024, 5, 4, 9));
    expect(shiftsStartingOn(c, '2024-05-05')[0]!.startUtc).toBe(utc(2024, 5, 5, 0));
  });
  it('splitting twice (chain) still validates and has no overlaps', () => {
    const base = daily('r', 'UTC', on);
    const s1 = splitRuleFrom(base, '2024-05-05', 'r2');
    const s2 = splitRuleFrom(s1.after, '2024-08-01', 'r3');
    expect(validateConfig(cfg([s1.before, s2.before, s2.after]))).toEqual([]);
  });
});

// ---------------------------------------------------------------- exceptions
describe('exceptions', () => {
  const on = [seg('09:00', '17:00')];
  const base = cfg([daily('r', 'UTC', on)]);
  const ex = (e: Partial<RosterException> & { id: string; action: RosterException['action']; date: string }): RosterException => ({ jobId: 'A', ...e });
  it('cancel range is inclusive at both ends; neighbours unaffected', () => {
    const c = { ...base, exceptions: [ex({ id: 'c', action: 'cancel', date: '2024-05-10', endDate: '2024-05-12' })] };
    const got = ['2024-05-09', '2024-05-10', '2024-05-11', '2024-05-12', '2024-05-13'].map((d) => shiftsStartingOn(c, d).length);
    expect(got).toEqual([1, 0, 0, 0, 1]);
  });
  it('cancel with endDate == date, and across year boundary / leap day', () => {
    const c = { ...base, exceptions: [ex({ id: 'c', action: 'cancel', date: '2024-02-28', endDate: '2024-03-01' }), ex({ id: 'd', action: 'cancel', date: '2024-12-30', endDate: '2025-01-02' }), ex({ id: 'e', action: 'cancel', date: '2024-07-01', endDate: '2024-07-01' })] };
    const gone = shiftsInRange(base, '2024-02-27', '2025-01-03').length - shiftsInRange(c, '2024-02-27', '2025-01-03').length;
    expect(gone).toBe(3 + 4 + 1);
    expect(shiftsStartingOn(c, '2024-02-29')).toHaveLength(0);
  });
  it('cancel removes only shifts that START in range: previous night overnight survives, last night in range is removed', () => {
    const c = { ...cfg([daily('r', 'UTC', [seg('22:00', '06:00')])]), exceptions: [ex({ id: 'c', action: 'cancel', date: '2024-05-10' })] };
    expect(shiftsStartingOn(c, '2024-05-09')).toHaveLength(1);
    expect(shiftsStartingOn(c, '2024-05-10')).toHaveLength(0);
    // night of the 9th ends on the 10th and is still in the 10th's day view
    expect(shiftsTouchingDate(c, '2024-05-10').map((s) => s.startDate)).toEqual(['2024-05-09']);
    // night of the 10th was cancelled: not in the 11th's view
    expect(shiftsTouchingDate(c, '2024-05-11').map((s) => s.startDate)).toEqual(['2024-05-11']);
  });
  it('exceptions apply in array order (cancel then add vs add then cancel)', () => {
    const add = ex({ id: 'a', action: 'add', date: '2024-05-10', segments: [seg('18:00', '20:00')] });
    const can = ex({ id: 'c', action: 'cancel', date: '2024-05-10' });
    expect(shiftsStartingOn({ ...base, exceptions: [can, add] }, '2024-05-10').map((s) => s.exceptionId)).toEqual(['a']);
    expect(shiftsStartingOn({ ...base, exceptions: [add, can] }, '2024-05-10')).toHaveLength(0);
  });
  it('replace discards earlier add; later add keeps; replace [] = day off', () => {
    const add = ex({ id: 'a', action: 'add', date: '2024-05-10', segments: [seg('18:00', '20:00')] });
    const rep = ex({ id: 'p', action: 'replace', date: '2024-05-10', segments: [seg('05:00', '06:00')] });
    const off = ex({ id: 'o', action: 'replace', date: '2024-05-10', segments: [] });
    expect(shiftsStartingOn({ ...base, exceptions: [add, rep] }, '2024-05-10').map((s) => s.exceptionId)).toEqual(['p']);
    expect(shiftsStartingOn({ ...base, exceptions: [rep, add] }, '2024-05-10').map((s) => s.exceptionId)).toEqual(['p', 'a']);
    expect(shiftsStartingOn({ ...base, exceptions: [off] }, '2024-05-10')).toHaveLength(0);
  });
  it('exception does not mutate or leak into the permanent roster (rule untouched, other days same)', () => {
    const snap = JSON.stringify(base.rules);
    const c = { ...base, exceptions: [ex({ id: 'c', action: 'cancel', date: '2024-05-10', endDate: '2024-05-20' })] };
    shiftsInRange(c, '2024-05-01', '2024-05-31');
    expect(JSON.stringify(c.rules)).toBe(snap);
    expect(shiftsInRange({ ...base, exceptions: [] }, '2024-05-01', '2024-05-31')).toHaveLength(31);
  });
  it('exception timeZone overrides rule zone (travel) and exception-only zone works with rule validity gap', () => {
    const c = { ...cfg([{ ...daily('r', 'UTC', on), validTo: '2024-05-01' }]), exceptions: [ex({ id: 'a', action: 'add', date: '2024-06-01', segments: on, timeZone: 'Asia/Tokyo' })] };
    const s = shiftsStartingOn(c, '2024-06-01')[0]!;
    expect(s.timeZone).toBe('Asia/Tokyo');
    expect(s.startUtc).toBe(utc(2024, 6, 1, 0));
  });
  it('exception without timeZone on a date outside rule validity falls back to the rule zone (documented fallback)', () => {
    const c = { ...cfg([{ ...daily('r', 'Asia/Tokyo', on), validTo: '2024-05-01' }]), exceptions: [ex({ id: 'a', action: 'add', date: '2024-06-01', segments: on })] };
    expect(shiftsStartingOn(c, '2024-06-01')[0]!.timeZone).toBe('Asia/Tokyo');
  });
  it('exception for unknown jobId is silently ignored by the engine (validation catches it)', () => {
    const c = { ...base, exceptions: [ex({ id: 'a', action: 'add', date: '2024-06-01', segments: on, jobId: 'ZZ' })] };
    expect(shiftsStartingOn(c, '2024-06-01')).toHaveLength(1);
    expect(validateConfig(c).length).toBeGreaterThan(0);
  });
  it('add exception on the DST day in its own zone is dst-adjusted correctly', () => {
    const c = { ...cfg([daily('r', 'America/New_York', on)]), exceptions: [ex({ id: 'a', action: 'add', date: '2024-03-10', segments: [seg('02:30', '04:00')] })] };
    const s = shiftsStartingOn(c, '2024-03-10').find((x) => x.exceptionId === 'a')!;
    expect(s.dstAdjusted).toBe(true);
    expect(s.startUtc).toBe(utc(2024, 3, 10, 7, 30));
  });
  it('swapShift moves a shift: give up day gone, take day gains a shift', () => {
    const c = { ...base, exceptions: swapShift('s', 'A', '2024-05-10', '2024-05-11', [seg('06:00', '08:00')]) };
    expect(shiftsStartingOn(c, '2024-05-10')).toHaveLength(0);
    expect(shiftsStartingOn(c, '2024-05-11')).toHaveLength(2);
    expect(validateConfig(c)).toEqual([]);
  });
  it('BUG: add/replace exception for a job with NO rule and no timeZone passes validateConfig but makes the engine throw', () => {
    const c: RosterConfig = { jobs: [job('A')], rules: [], exceptions: [{ id: 'e', jobId: 'A', action: 'add', date: '2024-05-05', segments: on }] };
    // FIXED: validateConfig returns [] (no issue) but shiftsStartingOn throws "No time zone known"
    expect(validateConfig(c).length === 0 ? (() => { try { shiftsStartingOn(c, '2024-05-05'); return true; } catch { return false; } })() : true).toBe(true);
  });
  it('job with rule-less cancel-only exception does not throw', () => {
    const c: RosterConfig = { jobs: [job('A')], rules: [], exceptions: [{ id: 'e', jobId: 'A', action: 'cancel', date: '2024-05-05' }] };
    expect(() => shiftsStartingOn(c, '2024-05-05')).not.toThrow();
  });
  it('instance keys are unique across rule + exception + multi-job + split output', () => {
    const c: RosterConfig = {
      jobs: [job('A'), job('B')],
      rules: [
        rule('r1', 'UTC', '2024-01-01', [[seg('06:00', '10:00'), seg('14:00', '18:00')]], {}, 'A'),
        rule('r2', 'Asia/Tokyo', '2024-01-01', [[seg('22:00', '06:00')]], {}, 'B'),
      ],
      exceptions: [
        { id: 'x1', jobId: 'A', action: 'add', date: '2024-05-05', segments: [seg('20:00', '21:00'), seg('21:30', '22:00')] },
        { id: 'x2', jobId: 'A', action: 'add', date: '2024-05-05', segments: [seg('23:00', '23:30')] },
      ],
    };
    const keys = shiftsInRange(c, '2024-05-01', '2024-05-31').map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

// ---------------------------------------------------------------- multiple jobs / zones / ordering
describe('multiple jobs in different zones', () => {
  const on = [seg('09:00', '17:00')];
  const c = cfg([daily('rn', 'America/New_York', on, 'N'), daily('rt', 'Asia/Tokyo', on, 'T'), daily('rl', 'Pacific/Kiritimati', [seg('22:00', '06:00')], 'K')], [], ['N', 'T', 'K']);
  it('shiftsStartingOn sorted by UTC start, not by civil clock', () => {
    const got = shiftsStartingOn(c, '2024-07-01');
    expect(got.map((s) => s.jobId)).toEqual(['T', 'K', 'N']); // T 00:00Z; K 22:00+14 = 08:00Z; N 13:00Z
    for (let i = 1; i < got.length; i++) expect(got[i]!.startUtc).toBeGreaterThanOrEqual(got[i - 1]!.startUtc);
  });
  it('shiftsInRange global sort and per-job counts', () => {
    const got = shiftsInRange(c, '2024-07-01', '2024-07-07');
    expect(got).toHaveLength(21);
    for (let i = 1; i < got.length; i++) expect(got[i]!.startUtc).toBeGreaterThanOrEqual(got[i - 1]!.startUtc);
  });
  it('equal UTC start ties break by jobId deterministically', () => {
    const t = cfg([daily('a', 'UTC', on, 'B'), daily('b', 'UTC', on, 'A')], [], ['B', 'A']);
    expect(shiftsStartingOn(t, '2024-07-01').map((s) => s.jobId)).toEqual(['A', 'B']);
  });
  it('shiftsTouchingDate uses each shift\'s own zone day (Kiritimati +14 night shift)', () => {
    // Kiritimati night starting 2024-06-30 22:00 +14 runs until 07-01 06:00 +14: touches civil 07-01 for that job.
    const t = shiftsTouchingDate(c, '2024-07-01').filter((s) => s.jobId === 'K');
    expect(t.map((s) => s.startDate).sort()).toEqual(['2024-06-30', '2024-07-01']);
  });
  it('shiftsTouchingDate: a shift ending exactly at local midnight does not touch the next day; one starting at 00:00 does', () => {
    const e = cfg([daily('r', 'America/New_York', [seg('16:00', '00:00')])]);
    expect(shiftsTouchingDate(e, '2024-05-02').map((s) => s.startDate)).toEqual(['2024-05-02']);
    const z = cfg([daily('r', 'America/New_York', [seg('00:00', '08:00')])]);
    expect(shiftsTouchingDate(z, '2024-05-02').map((s) => s.startDate)).toEqual(['2024-05-02']);
  });
  it('shiftsTouchingDate on the DST fall-back day (25h) includes late-night shifts correctly', () => {
    const e = cfg([daily('r', 'America/New_York', [seg('22:00', '06:00')])]);
    expect(shiftsTouchingDate(e, '2024-11-03').map((s) => s.startDate)).toEqual(['2024-11-02', '2024-11-03']);
  });
  it('split + overnight combo: split segments incl. an overnight one stay separate instances with right indexes', () => {
    const t = cfg([daily('r', 'Europe/Paris', [seg('06:00', '10:00'), seg('14:00', '18:00'), seg('22:00', '02:00')])]);
    const s = shiftsStartingOn(t, '2024-03-30');
    expect(s.map((x) => [x.segmentIndex, x.overnight, x.durationMinutes])).toEqual([[0, false, 240], [1, false, 240], [2, true, 240]]);
    // Paris spring-forward 2024-03-31 02:00->03:00 so the 22:00-02:00 night on the 30th: 02:00 is in the gap -> 03:00 CEST; real 3h
    expect(s[2]!.dstAdjusted).toBe(true);
  });
  it('split segments given out of order in the pattern come back sorted by start but keep segmentIndex of the pattern', () => {
    const t = cfg([daily('r', 'UTC', [seg('14:00', '18:00'), seg('06:00', '10:00')])]);
    const s = shiftsStartingOn(t, '2024-03-30');
    expect(s.map((x) => x.segmentIndex)).toEqual([1, 0]);
  });
  it('overnight shift from a previous day plus a same-day shift is reported as an overlap-free pair when they fit', () => {
    const t = cfg([daily('r', 'UTC', [seg('22:00', '06:00')])]);
    const blocks = shiftsInRange(t, '2024-05-01', '2024-05-10').map((s) => ({ id: s.key, kind: 'work', startUtc: s.startUtc, endUtc: s.endUtc }));
    expect(findConflicts(blocks)).toEqual([]);
    expect(findConflicts(blocks, 60)).toEqual([]); // 16h gaps
    expect(findConflicts(blocks, 17 * 60)).toHaveLength(blocks.length - 1);
  });
});

// ---------------------------------------------------------------- validation holes
describe('validation holes', () => {
  const on = [seg('09:00', '17:00')];
  it('BUG: overlap between an overnight segment and the NEXT day\'s segments (same cycle) is not detected', () => {
    // 22:00-02:00 on day N overlaps 01:00-03:00 on day N+1 for every day of a 1-day cycle
    const c = cfg([rule('r', 'UTC', '2024-01-01', [[seg('22:00', '02:00'), seg('01:00', '03:00')]])]);
    // FIXED: segments are only compared within one day; validateConfig returns []
    expect(validateConfig(c).length).toBeGreaterThan(0);
    const blocks = shiftsInRange(c, '2024-05-01', '2024-05-03').map((s) => ({ id: s.key, kind: 'work', startUtc: s.startUtc, endUtc: s.endUtc }));
    expect(findConflicts(blocks).length).toBeGreaterThan(0); // proves the engine really emits overlapping shifts
  });
  it('BUG: cross-day overlap between consecutive different cycle days (night then early start) is not detected', () => {
    const c = cfg([rule('r', 'UTC', '2024-01-01', [[seg('22:00', '09:00')], [seg('06:00', '14:00')]])]);
    // FIXED: validateConfig returns []
    expect(validateConfig(c).length).toBeGreaterThan(0);
  });
  it('rules for two jobs, one invalid zone / date / time: each reported', () => {
    const c: RosterConfig = {
      jobs: [job('A')],
      rules: [rule('r', 'Not/AZone', '2024-02-30', [[seg('25:00', '09:00')]])],
      exceptions: [],
    };
    const paths = validateConfig(c).map((i) => i.path).join(' ');
    expect(paths).toContain('timeZone');
    expect(paths).toContain('anchorDate');
    expect(paths).toContain('start');
  });
  it('empty-string zone, junk zone and non-string-ish values are rejected, never throw from validateConfig', () => {
    for (const tz of ['', ' ', 'UTC+3', 'Mars/Olympus', 'America/New_York ']) {
      let issues: unknown[] = [];
      expect(() => { issues = validateConfig(cfg([daily('r', tz, on)])); }, tz).not.toThrow();
      // 'UTC+3' / trailing space etc must not slip through and then crash the engine
      if (issues.length === 0) expect(() => shiftsStartingOn(cfg([daily('r', tz, on)]), '2024-01-01'), `zone "${tz}" validated but engine`).not.toThrow();
    }
  });
  it('dates: year 0999 / 10000, Feb 29 on non-leap year, month 13, trailing junk', () => {
    for (const d of ['0999-12-31', '10000-01-01', '2023-02-29', '2024-13-01', '2024-1-1', '2024-01-01T00:00', ' 2024-01-01']) {
      expect(validateConfig(cfg([rule('r', 'UTC', d, [on])])).length, d).toBeGreaterThan(0);
    }
    expect(validateConfig(cfg([rule('r', 'UTC', '2024-02-29', [on])]))).toEqual([]);
  });
  it('validFrom > validTo, same-day, and touching rule ranges', () => {
    expect(validateConfig(cfg([{ ...daily('r', 'UTC', on), validFrom: '2024-05-02', validTo: '2024-05-01' }])).length).toBeGreaterThan(0);
    const a = { ...daily('a', 'UTC', on), validTo: '2024-05-01' };
    const b = { ...daily('b', 'UTC', on), validFrom: '2024-05-01' };
    expect(validateConfig(cfg([a, b])).length).toBeGreaterThan(0); // shared day 05-01
    expect(validateConfig(cfg([a, { ...b, validFrom: '2024-05-02' }]))).toEqual([]);
  });
  it('segments: start==end rejected, "24:00" rejected, "9:00" rejected, 23h59 overnight ok', () => {
    const v = (s: ShiftSegment[]) => validateConfig(cfg([rule('r', 'UTC', '2024-01-01', [s])])).length;
    expect(v([seg('09:00', '09:00')])).toBeGreaterThan(0);
    expect(v([seg('09:00', '24:00')])).toBeGreaterThan(0);
    expect(v([seg('9:00', '10:00')])).toBeGreaterThan(0);
    expect(v([seg('00:01', '00:00')])).toBe(0);
  });
  it('exceptions: replace without segments, cancel with segments, add empty, endDate on add/before date, bad tz', () => {
    const base = cfg([daily('r', 'UTC', on)]);
    const issues = (e: RosterException) => validateConfig({ ...base, exceptions: [e] }).length;
    expect(issues({ id: 'e', jobId: 'A', action: 'replace', date: '2024-05-05' })).toBeGreaterThan(0);
    expect(issues({ id: 'e', jobId: 'A', action: 'cancel', date: '2024-05-05', segments: [] })).toBeGreaterThan(0);
    expect(issues({ id: 'e', jobId: 'A', action: 'add', date: '2024-05-05', segments: [] })).toBeGreaterThan(0);
    expect(issues({ id: 'e', jobId: 'A', action: 'add', date: '2024-05-05', endDate: '2024-05-06', segments: on })).toBeGreaterThan(0);
    expect(issues({ id: 'e', jobId: 'A', action: 'cancel', date: '2024-05-05', endDate: '2024-05-04' })).toBeGreaterThan(0);
    expect(issues({ id: 'e', jobId: 'A', action: 'cancel', date: '2024-05-05', timeZone: 'Nope/Nope' })).toBeGreaterThan(0);
  });
  it('config where everything valid never makes the engine throw over a year (smoke across presets+exceptions)', () => {
    const c: RosterConfig = {
      jobs: [job('A'), job('B')],
      rules: [
        fifoRule({ id: 'f', jobId: 'A', timeZone: 'Australia/Perth', anchorDate: '2024-01-03', onDays: 14, offDays: 7, segments: [seg('06:00', '18:00')] }),
        weeklyRule({ id: 'w', jobId: 'B', timeZone: 'Australia/Lord_Howe', startDate: '2024-01-03', workingWeekdays: [0, 1, 2, 3, 4], segments: [seg('22:00', '06:00')] }),
      ],
      exceptions: [
        { id: 'l', jobId: 'A', action: 'cancel', date: '2024-04-01', endDate: '2024-04-20', reason: 'annual-leave' },
        { id: 'e', jobId: 'B', action: 'add', date: '2024-10-06', segments: [seg('02:00', '02:30')] },
      ],
    };
    expect(validateConfig(c)).toEqual([]);
    const all = shiftsInRange(c, '2024-01-01', '2024-12-31');
    expect(all.length).toBeGreaterThan(300);
    for (const s of all) {
      expect(Number.isFinite(s.startUtc) && Number.isFinite(s.endUtc)).toBe(true);
      expect(s.endUtc).toBeGreaterThanOrEqual(s.startUtc);
      expect(s.durationMinutes).toBeLessThanOrEqual(25 * 60);
    }
  });
});

// ---------------------------------------------------------------- dayContext
describe('dayContext near exceptions', () => {
  const on = [seg('09:00', '17:00')];
  const ex = (e: Omit<RosterException, 'jobId'>): RosterException => ({ jobId: 'A', ...e });
  // 5 on, 2 off starting Mon 2024-05-06 (Mon-Fri on, Sat-Sun off)
  const base = rule('r', 'UTC', '2024-05-06', [on, on, on, on, on, [], []]);
  it('plain block counters', () => {
    const c = cfg([base]);
    const fri = dayContext(c, '2024-05-10');
    expect(fri.status).toBe('working');
    expect(fri.consecutiveWorkDaysBefore).toBe(4);
    expect(fri.daysLeftInBlock).toBe(1);
    const sat = dayContext(c, '2024-05-11');
    expect(sat.status).toBe('off');
    expect(sat.isFirstDayOffAfterWork).toBe(true);
    expect(sat.daysLeftInBlock).toBe(2);
    const sun = dayContext(c, '2024-05-12');
    expect(sun.isFirstDayOffAfterWork).toBe(false);
    expect(sun.daysLeftInBlock).toBe(1);
  });
  it('a cancelled Wednesday splits the block: Thursday has 2 days before, Tuesday has 1 left', () => {
    const c = cfg([base], [ex({ id: 'c', action: 'cancel', date: '2024-05-08' })]);
    const wed = dayContext(c, '2024-05-08');
    expect(wed.status).toBe('off');
    expect(wed.isFirstDayOffAfterWork).toBe(true);
    expect(wed.daysLeftInBlock).toBe(1);
    expect(dayContext(c, '2024-05-07').daysLeftInBlock).toBe(1);
    expect(dayContext(c, '2024-05-09').consecutiveWorkDaysBefore).toBe(0);
    expect(dayContext(c, '2024-05-10').consecutiveWorkDaysBefore).toBe(1);
  });
  it('an added Saturday extends the working block', () => {
    const c = cfg([base], [ex({ id: 'a', action: 'add', date: '2024-05-11', segments: on })]);
    expect(dayContext(c, '2024-05-11').status).toBe('working');
    expect(dayContext(c, '2024-05-11').consecutiveWorkDaysBefore).toBe(5);
    expect(dayContext(c, '2024-05-10').daysLeftInBlock).toBe(2);
    expect(dayContext(c, '2024-05-12').isFirstDayOffAfterWork).toBe(true);
  });
  it('overnight from previous day is reported and follows exceptions', () => {
    const night = rule('r', 'UTC', '2024-05-06', [[seg('22:00', '06:00')]]);
    const plain = dayContext(cfg([night]), '2024-05-10');
    expect(plain.overnightFromPreviousDay.map((s) => s.startDate)).toEqual(['2024-05-09']);
    const cancelled = dayContext(cfg([night], [ex({ id: 'c', action: 'cancel', date: '2024-05-09' })]), '2024-05-10');
    expect(cancelled.overnightFromPreviousDay).toEqual([]);
    const replaced = dayContext(cfg([night], [ex({ id: 'p', action: 'replace', date: '2024-05-09', segments: on })]), '2024-05-10');
    expect(replaced.overnightFromPreviousDay).toEqual([]);
  });
  it('workMinutes sums split shifts and uses real DST duration', () => {
    const c = cfg([daily('r', 'America/New_York', [seg('00:00', '06:00'), seg('20:00', '23:00')])]);
    expect(dayContext(c, '2024-11-03').workMinutes).toBe(420 + 180);
    expect(dayContext(c, '2024-03-10').workMinutes).toBe(300 + 180);
  });
  it('lookLimit caps: all-days-on job with limit 5', () => {
    const c = cfg([daily('r', 'UTC', on)]);
    const d = dayContext(c, '2024-05-10', 5);
    expect(d.consecutiveWorkDaysBefore).toBe(5);
    expect(d.daysLeftInBlock).toBe(5);
    const z = dayContext(c, '2024-05-10', 0);
    expect(z.consecutiveWorkDaysBefore).toBe(0);
    expect(z.daysLeftInBlock).toBe(0);
  });
  it('never-working config: off, 0 before, daysLeft == cap', () => {
    const c = cfg([rule('r', 'UTC', '2024-05-06', [[]])]);
    const d = dayContext(c, '2024-05-10', 30);
    expect([d.status, d.consecutiveWorkDaysBefore, d.isFirstDayOffAfterWork, d.daysLeftInBlock]).toEqual(['off', 0, false, 30]);
  });
  it('multi-job: any job working makes the day working', () => {
    const c = cfg([rule('r1', 'UTC', '2024-05-06', [[]], {}, 'A'), rule('r2', 'UTC', '2024-05-06', [on], {}, 'B')], [], ['A', 'B']);
    expect(dayContext(c, '2024-05-10').status).toBe('working');
  });
  it('status "off" while still inside last night\'s overnight shift (documented behaviour)', () => {
    const night = rule('r', 'UTC', '2024-05-06', [[seg('22:00', '06:00')], []]);
    const d = dayContext(cfg([night]), '2024-05-07'); // off day but the 6th night is still running until 06:00
    expect(d.status).toBe('off');
    expect(d.overnightFromPreviousDay).toHaveLength(1);
    expect(d.isFirstDayOffAfterWork).toBe(true);
  });
});

// ---------------------------------------------------------------- conflicts / free windows
const blk = (id: string, s: number, e: number): TimeBlock => ({ id, kind: 'x', startUtc: s * M, endUtc: e * M });
describe('findConflicts', () => {
  it('touching blocks are not overlaps; with minGap they are insufficient-gap of 0 min', () => {
    const b = [blk('a', 0, 10), blk('b', 10, 20)];
    expect(findConflicts(b)).toEqual([]);
    const g = findConflicts(b, 5);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ type: 'insufficient-gap', minutes: 0 });
  });
  it('gap exactly equal to minGap is OK; 1 minute less is a conflict', () => {
    expect(findConflicts([blk('a', 0, 10), blk('b', 40, 50)], 30)).toEqual([]);
    expect(findConflicts([blk('a', 0, 10), blk('b', 39, 50)], 30)).toHaveLength(1);
  });
  it('nested blocks: outer vs each inner overlap reports inner length; inner pair only gap', () => {
    const r = findConflicts([blk('A', 0, 100), blk('B', 10, 20), blk('C', 30, 40)]);
    expect(r.map((c) => [c.a.id, c.b.id, c.type, c.minutes])).toEqual([['A', 'B', 'overlap', 10], ['A', 'C', 'overlap', 10]]);
    const g = findConflicts([blk('A', 0, 100), blk('B', 10, 20), blk('C', 30, 40)], 15);
    expect(g.map((c) => [c.a.id, c.b.id, c.type]).sort()).toEqual([['A', 'B', 'overlap'], ['A', 'C', 'overlap'], ['B', 'C', 'insufficient-gap']]);
  });
  it('gap check after a long block is not missed when a short block precedes (sorted by start)', () => {
    // A long [0,100]; B short [10,20]; C starts 105 -> gap to A is 5 (<30), gap to B is 85
    const r = findConflicts([blk('A', 0, 100), blk('B', 10, 20), blk('C', 105, 120)], 30);
    expect(r.some((c) => c.a.id === 'A' && c.b.id === 'C' && c.type === 'insufficient-gap' && c.minutes === 5)).toBe(true);
  });
  it('identical blocks and unsorted input; does not mutate input order', () => {
    const input = [blk('z', 50, 60), blk('a', 0, 10), blk('b', 0, 10)];
    const ids = input.map((x) => x.id);
    const r = findConflicts(input);
    expect(input.map((x) => x.id)).toEqual(ids);
    expect(r).toHaveLength(1);
    expect(r[0]!.minutes).toBe(10);
  });
  it('empty and single inputs', () => {
    expect(findConflicts([])).toEqual([]);
    expect(findConflicts([blk('a', 0, 10)], 60)).toEqual([]);
  });
  it('zero-length block: no crash (reporting of 0-min blocks inside another block is a documented oddity)', () => {
    const z0 = findConflicts([blk('A', 0, 20), blk('Z', 0, 0)]);
    const zm = findConflicts([blk('A', 0, 20), blk('Z', 10, 10)]);
    const ze = findConflicts([blk('A', 0, 20), blk('Z', 20, 20)]);
    expect(ze).toEqual([]);
    expect(Array.isArray(z0) && Array.isArray(zm)).toBe(true);
  });
  it('real shifts: overnight vs workout at the end boundary and across DST', () => {
    const c = cfg([daily('r', 'America/New_York', [seg('22:00', '06:00')])]);
    const s = shiftsStartingOn(c, '2024-11-02')[0]!; // ends 11:00Z
    const workout = blk('w', 0, 0);
    workout.startUtc = s.endUtc - 30 * M; workout.endUtc = s.endUtc + 30 * M;
    expect(findConflicts([{ id: 's', kind: 'work', startUtc: s.startUtc, endUtc: s.endUtc }, workout])[0]).toMatchObject({ type: 'overlap', minutes: 30 });
  });
});
describe('freeWindows', () => {
  const R = (a: number, b: number) => [a * M, b * M] as const;
  const fw = (rs: number, re: number, busy: TimeBlock[], min: number) => freeWindows(rs * M, re * M, busy, min).map((w) => [w.startUtc / M, w.endUtc / M]);
  it('empty busy returns the whole range if long enough', () => {
    expect(fw(0, 100, [], 60)).toEqual([[0, 100]]);
    expect(fw(0, 100, [], 101)).toEqual([]);
  });
  it('zero / inverted range returns nothing', () => {
    expect(fw(50, 50, [], 0)).toEqual([]);
    expect(fw(60, 50, [], 0)).toEqual([]);
    expect(fw(60, 50, [blk('a', 0, 100)], 0)).toEqual([]);
  });
  it('busy touching range edges and outside', () => {
    expect(fw(0, 100, [blk('a', -10, 0), blk('b', 100, 110)], 0)).toEqual([[0, 100]]);
    expect(fw(0, 100, [blk('a', -10, 20)], 0)).toEqual([[20, 100]]);
    expect(fw(0, 100, [blk('a', 80, 200)], 0)).toEqual([[0, 80]]);
    expect(fw(0, 100, [blk('a', -5, 500)], 0)).toEqual([]);
  });
  it('adjacent and overlapping busy blocks merge; no zero-length windows', () => {
    expect(fw(0, 100, [blk('a', 10, 20), blk('b', 20, 30), blk('c', 25, 40)], 0)).toEqual([[0, 10], [40, 100]]);
  });
  it('nested + unsorted busy', () => {
    expect(fw(0, 100, [blk('c', 30, 40), blk('a', 10, 90), blk('b', 20, 25)], 5)).toEqual([[0, 10], [90, 100]]);
  });
  it('minMinutes boundary is inclusive', () => {
    expect(fw(0, 100, [blk('a', 10, 20)], 10)).toEqual([[0, 10], [20, 100]]);
    expect(fw(0, 100, [blk('a', 11, 20)], 11)).toEqual([[0, 11], [20, 100]]);
    expect(fw(0, 100, [blk('a', 10, 20)], 11)).toEqual([[20, 100]]);
  });
  it('zero-length busy block: total free time is unchanged', () => {
    const w = fw(0, 100, [blk('z', 50, 50)], 0);
    expect(w.reduce((n, [a, b]) => n + b! - a!, 0)).toBe(100);
  });
  it('does not mutate busy input order', () => {
    const b = [blk('b', 50, 60), blk('a', 10, 20)];
    freeWindows(0, 100 * M, b, 0);
    expect(b.map((x) => x.id)).toEqual(['b', 'a']);
  });
  it('sleep window around a night shift over DST: free time is real elapsed time', () => {
    const c = cfg([daily('r', 'America/New_York', [seg('22:00', '06:00')])]);
    const s = shiftsStartingOn(c, '2024-11-02')[0]!;
    const w = freeWindows(utc(2024, 11, 2, 12), utc(2024, 11, 3, 18), [{ id: 's', kind: 'work', startUtc: s.startUtc, endUtc: s.endUtc }], 0);
    expect(w).toEqual([{ startUtc: utc(2024, 11, 2, 12), endUtc: s.startUtc }, { startUtc: s.endUtc, endUtc: utc(2024, 11, 3, 18) }]);
    expect((w[1]!.endUtc - w[1]!.startUtc) / H).toBe(7);
  });
});

describe('misc', () => {
  it('year of shifts for 3 jobs computes quickly (<4s)', () => {
    const c = cfg([daily('a', 'Europe/London', [seg('06:00', '14:00')], 'A'), daily('b', 'Australia/Lord_Howe', [seg('22:00', '06:00')], 'B'), daily('c', 'America/St_Johns', [seg('09:00', '12:00'), seg('13:00', '17:00')], 'C')], [], ['A', 'B', 'C']);
    const t0 = Date.now();
    const n = shiftsInRange(c, '2024-01-01', '2024-12-31').length;
    expect(n).toBe(366 * 4);
    expect(Date.now() - t0).toBeLessThan(4000);
  });
  it('isValidTimeZone does not accept junk', () => {
    expect(isValidTimeZone('Europe/London')).toBe(true);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('Europe/Londn')).toBe(false);
  });
  it('shiftsInRange with from > to returns empty, from == to returns a single day', () => {
    const c = cfg([daily('r', 'UTC', [seg('09:00', '10:00')])]);
    expect(shiftsInRange(c, '2024-05-05', '2024-05-04')).toEqual([]);
    expect(shiftsInRange(c, '2024-05-05', '2024-05-05')).toHaveLength(1);
  });
  it('invalid date input to engine throws RosterError, not a silent NaN', () => {
    const c = cfg([daily('r', 'UTC', [seg('09:00', '10:00')])]);
    expect(() => shiftsStartingOn(c, '2024-02-30')).toThrow();
    expect(() => zonedTimeToUtc('2024-01-01', '25:00', 'UTC')).toThrow(/Invalid time/);
  });
});
