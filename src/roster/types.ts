import type { CivilDate } from './civil-date';

/** Wall-clock `HH:mm` (24h). If `end <= start` the segment finishes on the following day (overnight). */
export interface ShiftSegment {
  start: string;
  end: string;
  label?: string;
}

/** One day of a roster cycle. No segments = day off. Several segments = split shift. */
export interface DayPattern {
  segments: ShiftSegment[];
}

export interface Job {
  id: string;
  name: string;
  color?: string;
}

/**
 * A repeating roster. Day `n` of the cycle is `cycle[(date - anchorDate) mod cycle.length]`, so it
 * repeats forever in both directions. The rule is never changed by one-off edits (see RosterException).
 */
export interface RosterRule {
  id: string;
  jobId: string;
  timeZone: string;
  anchorDate: CivilDate;
  cycle: DayPattern[];
  /** Inclusive. Used to split a rule for "this and following" edits and for travel / job changes. */
  validFrom?: CivilDate;
  validTo?: CivilDate;
  label?: string;
}

export type ExceptionReason =
  | 'annual-leave'
  | 'sick'
  | 'holiday'
  | 'travel'
  | 'unavailable'
  | 'appointment'
  | 'shift-swap'
  | 'extra-shift'
  | 'changed-hours'
  | 'other';

/**
 * A temporary change layered on top of the rules. Exceptions are applied in array order, so a later
 * exception overrides an earlier one on the same date.
 * - cancel:  remove the job's shifts that START on `date`..`endDate` (inclusive range allowed).
 * - replace: swap the job's shifts starting on `date` for `segments` (empty = day off).
 * - add:     add `segments` on `date` in addition to whatever the roster gives.
 */
export interface RosterException {
  id: string;
  jobId: string;
  action: 'cancel' | 'replace' | 'add';
  date: CivilDate;
  endDate?: CivilDate;
  segments?: ShiftSegment[];
  /** Needed only when the job has no rule covering `date`. */
  timeZone?: string;
  reason?: ExceptionReason;
  note?: string;
}

export interface RosterConfig {
  jobs: Job[];
  rules: RosterRule[];
  exceptions: RosterException[];
}

/** A concrete shift on the timeline. An overnight shift is ONE instance, filed under its start date. */
export interface ShiftInstance {
  key: string;
  jobId: string;
  source: 'rule' | 'exception';
  ruleId?: string;
  exceptionId?: string;
  segmentIndex: number;
  label?: string;
  timeZone: string;
  startDate: CivilDate;
  endDate: CivilDate;
  start: string;
  end: string;
  startUtc: number;
  endUtc: number;
  /** Real elapsed time, so a night shift across a clock change is 7h or 9h, not 8h. */
  durationMinutes: number;
  overnight: boolean;
  /** True if a wall-clock time did not exist (clocks went forward) and was moved. */
  dstAdjusted: boolean;
}
