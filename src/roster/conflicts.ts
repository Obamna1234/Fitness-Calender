import type { ShiftInstance } from './types';

/** Anything that occupies time: a shift, sleep, appointment or workout. */
export interface TimeBlock {
  id: string;
  kind: string;
  label?: string;
  startUtc: number;
  endUtc: number;
}

export interface Conflict {
  type: 'overlap' | 'insufficient-gap';
  a: TimeBlock;
  b: TimeBlock;
  /** Minutes of overlap, or minutes of gap for insufficient-gap. */
  minutes: number;
}

export function shiftToBlock(s: ShiftInstance): TimeBlock {
  const b: TimeBlock = { id: s.key, kind: 'work', startUtc: s.startUtc, endUtc: s.endUtc };
  if (s.label !== undefined) b.label = s.label;
  return b;
}

/**
 * Finds overlapping blocks, and (if `minGapMinutes` > 0) blocks that are too close together.
 * Only reports; it never moves or deletes anything.
 */
export function findConflicts(blocks: readonly TimeBlock[], minGapMinutes = 0): Conflict[] {
  const sorted = [...blocks].sort((x, y) => x.startUtc - y.startUtc || x.endUtc - y.endUtc);
  const gapMs = minGapMinutes * 60_000;
  const out: Conflict[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (b.startUtc >= a.endUtc + gapMs) break; // sorted by start, so no later block can conflict with a
      if (b.startUtc < a.endUtc) {
        out.push({ type: 'overlap', a, b, minutes: Math.round((Math.min(a.endUtc, b.endUtc) - b.startUtc) / 60_000) });
      } else {
        out.push({ type: 'insufficient-gap', a, b, minutes: Math.round((b.startUtc - a.endUtc) / 60_000) });
      }
    }
  }
  return out;
}

export interface Window {
  startUtc: number;
  endUtc: number;
}

/** Free gaps of at least `minMinutes` inside [rangeStart, rangeEnd) once `busy` blocks are removed. */
export function freeWindows(rangeStartUtc: number, rangeEndUtc: number, busy: readonly TimeBlock[], minMinutes: number): Window[] {
  const sorted = [...busy].sort((a, b) => a.startUtc - b.startUtc);
  const out: Window[] = [];
  let cursor = rangeStartUtc;
  const emit = (end: number) => {
    if (end - cursor >= minMinutes * 60_000) out.push({ startUtc: cursor, endUtc: end });
  };
  for (const b of sorted) {
    if (b.endUtc <= cursor) continue;
    if (b.startUtc >= rangeEndUtc) break;
    if (b.startUtc > cursor) emit(Math.min(b.startUtc, rangeEndUtc));
    cursor = Math.max(cursor, b.endUtc);
  }
  if (cursor < rangeEndUtc) emit(rangeEndUtc);
  return out;
}
