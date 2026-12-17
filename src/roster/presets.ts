import { addDays, dayOfWeek } from './civil-date';
import type { CivilDate } from './civil-date';
import type { DayPattern, RosterRule, ShiftSegment } from './types';

export interface RosterPreset {
  id: string;
  label: string;
  onDays: number;
  offDays: number;
}

/** Common FIFO/DIDO rotations from the spec. Users can still build any custom cycle. */
export const ROSTER_PRESETS: readonly RosterPreset[] = [
  { id: '8-6', label: '8 days on / 6 days off', onDays: 8, offDays: 6 },
  { id: '7-7', label: '7 days on / 7 days off', onDays: 7, offDays: 7 },
  { id: '2w-1w', label: '2 weeks on / 1 week off', onDays: 14, offDays: 7 },
  { id: '2w-2w', label: '2 weeks on / 2 weeks off', onDays: 14, offDays: 14 },
  { id: '3w-1w', label: '3 weeks on / 1 week off', onDays: 21, offDays: 7 },
  { id: '4w-2w', label: '4 weeks on / 2 weeks off', onDays: 28, offDays: 14 },
];

export function onOffCycle(onDays: number, offDays: number, onPattern: DayPattern): DayPattern[] {
  if (!Number.isInteger(onDays) || !Number.isInteger(offDays) || onDays < 1 || offDays < 0) {
    throw new RangeError('onDays must be >= 1 and offDays >= 0 (whole numbers)');
  }
  return [
    ...Array.from({ length: onDays }, () => ({ segments: onPattern.segments.map((s) => ({ ...s })) })),
    ...Array.from({ length: offDays }, () => ({ segments: [] })),
  ];
}

export interface FifoRuleInput {
  id: string;
  jobId: string;
  timeZone: string;
  /** First day of the first "on" block. */
  anchorDate: CivilDate;
  onDays: number;
  offDays: number;
  segments: ShiftSegment[];
  label?: string;
}

export function fifoRule(input: FifoRuleInput): RosterRule {
  const rule: RosterRule = {
    id: input.id,
    jobId: input.jobId,
    timeZone: input.timeZone,
    anchorDate: input.anchorDate,
    cycle: onOffCycle(input.onDays, input.offDays, { segments: input.segments }),
  };
  if (input.label !== undefined) rule.label = input.label;
  return rule;
}

export interface WeeklyRuleInput {
  id: string;
  jobId: string;
  timeZone: string;
  /** Any date; the rule is aligned to the Monday on or before it. */
  startDate: CivilDate;
  /** 0 = Monday ... 6 = Sunday. */
  workingWeekdays: number[];
  segments: ShiftSegment[];
  /** Different hours on individual weekdays. */
  perWeekday?: Record<number, ShiftSegment[]>;
  label?: string;
}

export function weeklyRule(input: WeeklyRuleInput): RosterRule {
  const anchor = addDays(input.startDate, -dayOfWeek(input.startDate));
  const cycle: DayPattern[] = Array.from({ length: 7 }, (_, wd) => {
    const custom = input.perWeekday?.[wd];
    if (custom) return { segments: custom.map((s) => ({ ...s })) };
    return { segments: input.workingWeekdays.includes(wd) ? input.segments.map((s) => ({ ...s })) : [] };
  });
  const rule: RosterRule = { id: input.id, jobId: input.jobId, timeZone: input.timeZone, anchorDate: anchor, cycle };
  if (input.label !== undefined) rule.label = input.label;
  return rule;
}

export const WEEK_PRESETS = {
  standard5: [0, 1, 2, 3, 4],
  fourDay: [0, 1, 2, 3],
  threeDay: [0, 2, 4],
} as const;
