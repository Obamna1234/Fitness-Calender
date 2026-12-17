import { RosterError } from './errors';
import { type CivilDate, addDays, compareDates, datesInRange, diffDays, mod } from './civil-date';
import { utcToZoned, zonedTimeToUtc } from './timezone';
import type { RosterConfig, RosterException, RosterRule, ShiftInstance, ShiftSegment } from './types';

function ruleApplies(rule: RosterRule, date: CivilDate): boolean {
  if (rule.validFrom && compareDates(date, rule.validFrom) < 0) return false;
  if (rule.validTo && compareDates(date, rule.validTo) > 0) return false;
  return true;
}

function exceptionCovers(e: RosterException, date: CivilDate): boolean {
  if (e.action === 'cancel') return compareDates(date, e.date) >= 0 && compareDates(date, e.endDate ?? e.date) <= 0;
  return e.date === date;
}

function zoneFor(config: RosterConfig, jobId: string, date: CivilDate, e?: RosterException): string {
  if (e?.timeZone) return e.timeZone;
  const rules = config.rules.filter((r) => r.jobId === jobId);
  const rule = rules.find((r) => ruleApplies(r, date)) ?? rules[0];
  if (!rule) throw new RosterError(`No time zone known for job "${jobId}" on ${date}; give the exception a timeZone`);
  return rule.timeZone;
}

function makeInstance(
  jobId: string,
  date: CivilDate,
  seg: ShiftSegment,
  index: number,
  tz: string,
  source: 'rule' | 'exception',
  ownerId: string,
): ShiftInstance {
  const overnight = seg.end <= seg.start;
  const endDate = overnight ? addDays(date, 1) : date;
  const startUtc = zonedTimeToUtc(date, seg.start, tz);
  let endUtc = zonedTimeToUtc(endDate, seg.end, tz);
  const startBack = utcToZoned(startUtc, tz).time;
  const endBack = utcToZoned(endUtc, tz).time;
  const dstAdjusted = startBack !== seg.start || endBack !== seg.end;
  if (endUtc <= startUtc) {
    // Only possible when the start was pushed forward out of a clock-change gap: keep the nominal length.
    const [sh, sm] = seg.start.split(':').map(Number) as [number, number];
    const [eh, em] = seg.end.split(':').map(Number) as [number, number];
    let nominal = eh * 60 + em - (sh * 60 + sm);
    if (nominal <= 0) nominal += 1440;
    endUtc = startUtc + nominal * 60_000;
  }
  const inst: ShiftInstance = {
    key: `${jobId}|${date}|${index}|${source}:${ownerId}`,
    jobId,
    source,
    segmentIndex: index,
    timeZone: tz,
    startDate: date,
    endDate,
    start: seg.start,
    end: seg.end,
    startUtc,
    endUtc,
    durationMinutes: Math.round((endUtc - startUtc) / 60_000),
    overnight,
    dstAdjusted,
  };
  if (source === 'rule') inst.ruleId = ownerId;
  else inst.exceptionId = ownerId;
  if (seg.label !== undefined) inst.label = seg.label;
  return inst;
}

/** What the permanent roster says for one job on one date (no exceptions applied). */
function baseShifts(config: RosterConfig, jobId: string, date: CivilDate): ShiftInstance[] {
  const out: ShiftInstance[] = [];
  for (const rule of config.rules) {
    if (rule.jobId !== jobId || !ruleApplies(rule, date)) continue;
    const pattern = rule.cycle[mod(diffDays(date, rule.anchorDate), rule.cycle.length)]!;
    pattern.segments.forEach((seg, i) => out.push(makeInstance(jobId, date, seg, i, rule.timeZone, 'rule', rule.id)));
  }
  return out;
}

/** Shifts that START on `date` (roster + exceptions), across all jobs, sorted by start time. */
export function shiftsStartingOn(config: RosterConfig, date: CivilDate): ShiftInstance[] {
  const out: ShiftInstance[] = [];
  for (const job of config.jobs) {
    let list = baseShifts(config, job.id, date);
    for (const e of config.exceptions) {
      if (e.jobId !== job.id || !exceptionCovers(e, date)) continue;
      if (e.action === 'cancel') list = [];
      else {
        const tz = zoneFor(config, job.id, date, e);
        const added = (e.segments ?? []).map((s, i) => makeInstance(job.id, date, s, i, tz, 'exception', e.id));
        list = e.action === 'replace' ? added : list.concat(added);
      }
    }
    out.push(...list);
  }
  return out.sort((a, b) => a.startUtc - b.startUtc || a.jobId.localeCompare(b.jobId));
}

/** Shifts starting in the inclusive date range, sorted by start time. */
export function shiftsInRange(config: RosterConfig, from: CivilDate, to: CivilDate): ShiftInstance[] {
  if (diffDays(to, from) > 366 * 25) throw new RosterError('Date range too large (max 25 years)');
  return datesInRange(from, to)
    .flatMap((d) => shiftsStartingOn(config, d))
    .sort((a, b) => a.startUtc - b.startUtc || a.jobId.localeCompare(b.jobId));
}

/**
 * Shifts that occupy any part of the calendar day `date` in their own time zone, including an overnight
 * shift that started the evening before. Use this to draw a day view.
 */
export function shiftsTouchingDate(config: RosterConfig, date: CivilDate): ShiftInstance[] {
  const candidates = [...shiftsStartingOn(config, addDays(date, -1)), ...shiftsStartingOn(config, date)];
  return candidates.filter((s) => {
    const dayStart = zonedTimeToUtc(date, '00:00', s.timeZone);
    const dayEnd = zonedTimeToUtc(addDays(date, 1), '00:00', s.timeZone);
    return s.startUtc < dayEnd && s.endUtc > dayStart;
  });
}

export interface DayContext {
  date: CivilDate;
  status: 'working' | 'off';
  /** Shifts that start today. */
  shifts: ShiftInstance[];
  /** Overnight shifts from yesterday that are still running today. */
  overnightFromPreviousDay: ShiftInstance[];
  /** Sum of today's shift lengths. */
  workMinutes: number;
  /** Consecutive working days immediately before today (capped at `lookLimit`). */
  consecutiveWorkDaysBefore: number;
  /** Today is off and the previous day was a working day. */
  isFirstDayOffAfterWork: boolean;
  /** If off: off days from today until the next working day. If working: working days from today. Capped. */
  daysLeftInBlock: number;
}

/** Summary used by the workout scheduler to judge fatigue, recovery and long free blocks. */
export function dayContext(config: RosterConfig, date: CivilDate, lookLimit = 60): DayContext {
  const shifts = shiftsStartingOn(config, date);
  const working = shifts.length > 0;
  let before = 0;
  while (before < lookLimit && shiftsStartingOn(config, addDays(date, -(before + 1))).length > 0) before++;
  let left = 0;
  while (left < lookLimit && (shiftsStartingOn(config, addDays(date, left)).length > 0) === working) left++;
  const prev = shiftsStartingOn(config, addDays(date, -1)).filter((s) => s.overnight);
  return {
    date,
    status: working ? 'working' : 'off',
    shifts,
    overnightFromPreviousDay: prev,
    workMinutes: shifts.reduce((n, s) => n + s.durationMinutes, 0),
    consecutiveWorkDaysBefore: before,
    isFirstDayOffAfterWork: !working && before > 0,
    daysLeftInBlock: left,
  };
}
