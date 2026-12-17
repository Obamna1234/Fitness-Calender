import { RosterError } from './errors';
import { type CivilDate, parseCivilDate } from './civil-date';

const DAY = 86_400_000;
const fmtCache = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    formatter(tz);
    return true;
  } catch {
    return false;
  }
}

function parts(utcMs: number, tz: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of formatter(tz).formatToParts(new Date(utcMs))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

/** Offset of `tz` from UTC at the given instant, in ms (positive east of UTC). */
export function tzOffsetMs(utcMs: number, tz: string): number {
  const p = parts(utcMs, tz) as { year: number; month: number; day: number; hour: number; minute: number; second: number };
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * Convert a wall-clock date + `HH:mm` in `tz` to a UTC instant (ms).
 * - Ambiguous times (clocks go back): the EARLIER occurrence is used.
 * - Non-existent times (clocks go forward): the time is moved forward by the gap.
 */
export function zonedTimeToUtc(date: CivilDate, time: string, tz: string): number {
  if (!isValidTimeZone(tz)) throw new RosterError(`Unknown time zone: "${tz}"`);
  const { y, m, d } = parseCivilDate(date);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RosterError(`Invalid time: "${time}" (expected HH:mm)`);
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const before = tzOffsetMs(guess - DAY, tz);
  const after = tzOffsetMs(guess + DAY, tz);
  const valid: number[] = [];
  for (const o of new Set([before, after])) {
    const utc = guess - o;
    if (tzOffsetMs(utc, tz) === o) valid.push(utc);
  }
  if (valid.length > 0) return Math.min(...valid);
  return guess - before; // inside a spring-forward gap
}

/** Wall-clock date and `HH:mm` of an instant in `tz`. */
export function utcToZoned(utcMs: number, tz: string): { date: CivilDate; time: string } {
  const p = parts(utcMs, tz) as { year: number; month: number; day: number; hour: number; minute: number };
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return { date: `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
}
