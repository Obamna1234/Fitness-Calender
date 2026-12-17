import { RosterError } from './errors';
import { compareDates, isValidCivilDate } from './civil-date';
import { isValidTimeZone } from './timezone';
import type { DayPattern, RosterConfig, RosterException, RosterRule, ShiftSegment } from './types';

export interface ValidationIssue {
  path: string;
  message: string;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function minutesOfDay(t: string): number {
  const [h, m] = t.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

function validateSegments(segments: ShiftSegment[], path: string, out: ValidationIssue[]): void {
  const spans: Array<[number, number]> = [];
  segments.forEach((s, i) => {
    const p = `${path}[${i}]`;
    if (!TIME_RE.test(s.start)) out.push({ path: `${p}.start`, message: `"${s.start}" is not a valid HH:mm time` });
    if (!TIME_RE.test(s.end)) out.push({ path: `${p}.end`, message: `"${s.end}" is not a valid HH:mm time` });
    if (TIME_RE.test(s.start) && TIME_RE.test(s.end)) {
      if (s.start === s.end) {
        out.push({ path: p, message: 'Start and end are the same; a segment must have a length' });
        return;
      }
      const a = minutesOfDay(s.start);
      let b = minutesOfDay(s.end);
      if (b <= a) b += 1440;
      spans.push([a, b]);
    }
  });
  spans.sort((x, y) => x[0] - y[0]);
  for (let i = 1; i < spans.length; i++) {
    if (spans[i]![0] < spans[i - 1]![1]) out.push({ path, message: 'Segments on the same day overlap' });
  }
}

function validatePattern(p: DayPattern, path: string, out: ValidationIssue[]): void {
  validateSegments(p.segments, `${path}.segments`, out);
}

/** Shifts on neighbouring days (including the wrap from the last cycle day to the first) must not overlap. */
function validateCrossDay(rule: RosterRule, path: string, out: ValidationIssue[]): void {
  const L = rule.cycle.length;
  const spans: Array<[number, number]> = [];
  for (let copy = 0; copy < 2; copy++) {
    rule.cycle.forEach((day, i) => {
      for (const s of day.segments) {
        if (!TIME_RE.test(s.start) || !TIME_RE.test(s.end) || s.start === s.end) continue;
        const a = (copy * L + i) * 1440 + minutesOfDay(s.start);
        let b = (copy * L + i) * 1440 + minutesOfDay(s.end);
        if (minutesOfDay(s.end) <= minutesOfDay(s.start)) b += 1440;
        spans.push([a, b]);
      }
    });
  }
  spans.sort((x, y) => x[0] - y[0]);
  let maxEnd = -Infinity;
  for (const [a, b] of spans) {
    if (a < maxEnd) {
      out.push({ path, message: 'Shifts on consecutive days overlap (check overnight shifts and the end of the cycle)' });
      return;
    }
    maxEnd = Math.max(maxEnd, b);
  }
}

export function validateRule(rule: RosterRule): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const p = `rule(${rule.id})`;
  if (!isValidTimeZone(rule.timeZone)) out.push({ path: `${p}.timeZone`, message: `Unknown time zone "${rule.timeZone}"` });
  if (!isValidCivilDate(rule.anchorDate)) out.push({ path: `${p}.anchorDate`, message: `Invalid date "${rule.anchorDate}"` });
  if (rule.validFrom !== undefined && !isValidCivilDate(rule.validFrom)) out.push({ path: `${p}.validFrom`, message: 'Invalid date' });
  if (rule.validTo !== undefined && !isValidCivilDate(rule.validTo)) out.push({ path: `${p}.validTo`, message: 'Invalid date' });
  if (rule.validFrom && rule.validTo && isValidCivilDate(rule.validFrom) && isValidCivilDate(rule.validTo) && compareDates(rule.validFrom, rule.validTo) > 0) {
    out.push({ path: p, message: 'validFrom is after validTo' });
  }
  if (rule.cycle.length < 1 || rule.cycle.length > 366) out.push({ path: `${p}.cycle`, message: 'Cycle must be 1-366 days long' });
  rule.cycle.forEach((d, i) => validatePattern(d, `${p}.cycle[${i}]`, out));
  if (rule.cycle.length >= 1 && rule.cycle.length <= 366) validateCrossDay(rule, p, out);
  return out;
}

export function validateException(e: RosterException): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const p = `exception(${e.id})`;
  if (!isValidCivilDate(e.date)) out.push({ path: `${p}.date`, message: `Invalid date "${e.date}"` });
  if (e.endDate !== undefined) {
    if (e.action !== 'cancel') out.push({ path: `${p}.endDate`, message: 'Only cancel exceptions may span a date range' });
    else if (!isValidCivilDate(e.endDate)) out.push({ path: `${p}.endDate`, message: 'Invalid date' });
    else if (isValidCivilDate(e.date) && compareDates(e.endDate, e.date) < 0) out.push({ path: p, message: 'endDate is before date' });
  }
  if (e.action === 'add' && (!e.segments || e.segments.length === 0)) out.push({ path: `${p}.segments`, message: 'An added shift needs at least one segment' });
  if (e.action === 'replace' && !e.segments) out.push({ path: `${p}.segments`, message: 'Replace needs segments (use an empty list for a day off)' });
  if (e.action === 'cancel' && e.segments) out.push({ path: `${p}.segments`, message: 'Cancel must not have segments' });
  if (e.segments) validateSegments(e.segments, `${p}.segments`, out);
  if (e.timeZone !== undefined && !isValidTimeZone(e.timeZone)) out.push({ path: `${p}.timeZone`, message: `Unknown time zone "${e.timeZone}"` });
  return out;
}

export function validateConfig(config: RosterConfig): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const jobIds = new Set(config.jobs.map((j) => j.id));
  if (jobIds.size !== config.jobs.length) out.push({ path: 'jobs', message: 'Duplicate job ids' });
  const seen = new Set<string>();
  for (const r of config.rules) {
    if (seen.has(r.id)) out.push({ path: `rule(${r.id})`, message: 'Duplicate rule id' });
    seen.add(r.id);
    if (!jobIds.has(r.jobId)) out.push({ path: `rule(${r.id}).jobId`, message: `Unknown job "${r.jobId}"` });
    out.push(...validateRule(r));
  }
  const exIds = new Set<string>();
  for (const e of config.exceptions) {
    if (exIds.has(e.id)) out.push({ path: `exception(${e.id})`, message: 'Duplicate exception id' });
    exIds.add(e.id);
    if (!jobIds.has(e.jobId)) out.push({ path: `exception(${e.id}).jobId`, message: `Unknown job "${e.jobId}"` });
    out.push(...validateException(e));
    if ((e.action === 'add' || e.action === 'replace') && e.segments && e.segments.length > 0 && !e.timeZone && !config.rules.some((r) => r.jobId === e.jobId)) {
      out.push({ path: `exception(${e.id}).timeZone`, message: 'Needs a timeZone because the job has no roster rule' });
    }
  }
  // Rules of the same job must not cover the same date.
  for (const jobId of jobIds) {
    const rs = config.rules.filter((r) => r.jobId === jobId && [r.validFrom, r.validTo].every((d) => d === undefined || isValidCivilDate(d)));
    for (let i = 0; i < rs.length; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i]!;
        const b = rs[j]!;
        const aFrom = a.validFrom ?? '0000-00-00';
        const aTo = a.validTo ?? '9999-99-99';
        const bFrom = b.validFrom ?? '0000-00-00';
        const bTo = b.validTo ?? '9999-99-99';
        if (aFrom <= bTo && bFrom <= aTo) out.push({ path: `job(${jobId})`, message: `Rules "${a.id}" and "${b.id}" overlap in time` });
      }
    }
  }
  return out;
}

/** Throws a RosterError listing every problem. Use at the boundary where user input enters the engine. */
export function assertValidConfig(config: RosterConfig): void {
  const issues = validateConfig(config);
  if (issues.length > 0) throw new RosterError(issues.map((i) => `${i.path}: ${i.message}`).join('\n'));
}
