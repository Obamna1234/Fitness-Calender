import { addDays, compareDates } from './civil-date';
import type { CivilDate } from './civil-date';
import { RosterError } from './errors';
import type { RosterException, RosterRule, ShiftSegment } from './types';

/**
 * "This occurrence and following": ends `rule` the day before `from` and starts a replacement on `from`.
 * Dates before `from` are untouched. Unless `changes.anchorDate` is given, the cycle phase is preserved.
 */
export function splitRuleFrom(
  rule: RosterRule,
  from: CivilDate,
  newRuleId: string,
  changes: Partial<Pick<RosterRule, 'cycle' | 'anchorDate' | 'timeZone' | 'label'>> = {},
): { before: RosterRule; after: RosterRule } {
  if (rule.validFrom && compareDates(from, rule.validFrom) <= 0) {
    throw new RosterError('Split date must be after the rule starts; edit the whole rule instead');
  }
  if (rule.validTo && compareDates(from, rule.validTo) > 0) throw new RosterError('Split date is after the rule ends');
  const before: RosterRule = { ...rule, validTo: addDays(from, -1) };
  const after: RosterRule = { ...rule, ...changes, id: newRuleId, validFrom: from };
  if (rule.validTo) after.validTo = rule.validTo;
  return { before, after };
}

/** A shift swap: give up the shift on `giveUp` and work `segments` on `take` instead. */
export function swapShift(
  idPrefix: string,
  jobId: string,
  giveUp: CivilDate,
  take: CivilDate,
  segments: ShiftSegment[],
): RosterException[] {
  return [
    { id: `${idPrefix}-give`, jobId, action: 'cancel', date: giveUp, reason: 'shift-swap' },
    { id: `${idPrefix}-take`, jobId, action: 'add', date: take, segments, reason: 'shift-swap' },
  ];
}
