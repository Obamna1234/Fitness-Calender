import { RosterError } from './errors';

/** A calendar date with no time zone, formatted `YYYY-MM-DD`. Valid years: 1000-9999 (use roughly 1900-2200 in practice; the wide range keeps neighbour-day arithmetic safe at the edges). */
export type CivilDate = string;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function isValidCivilDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1000 || y > 9999) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function assertCivilDate(s: string): void {
  if (!isValidCivilDate(s)) throw new RosterError(`Invalid date: "${s}" (expected a real YYYY-MM-DD date)`);
}

export function parseCivilDate(s: CivilDate): { y: number; m: number; d: number } {
  assertCivilDate(s);
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  return { y, m, d };
}

/** Days since 1970-01-01. */
export function toEpochDay(s: CivilDate): number {
  const { y, m, d } = parseCivilDate(s);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function fromEpochDay(n: number): CivilDate {
  const t = new Date(n * MS_PER_DAY);
  const y = String(t.getUTCFullYear()).padStart(4, '0');
  const m = String(t.getUTCMonth() + 1).padStart(2, '0');
  const d = String(t.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(s: CivilDate, n: number): CivilDate {
  return fromEpochDay(toEpochDay(s) + n);
}

/** a - b in whole days. */
export function diffDays(a: CivilDate, b: CivilDate): number {
  return toEpochDay(a) - toEpochDay(b);
}

export function compareDates(a: CivilDate, b: CivilDate): number {
  return a < b ? -1 : a > b ? 1 : 0; // ISO dates sort lexicographically
}

/** Mathematical modulo (always >= 0). */
export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** 0 = Monday ... 6 = Sunday. */
export function dayOfWeek(s: CivilDate): number {
  return mod(toEpochDay(s) + 3, 7); // 1970-01-01 was a Thursday
}

/** Inclusive range of dates. */
export function datesInRange(from: CivilDate, to: CivilDate): CivilDate[] {
  const out: CivilDate[] = [];
  const end = toEpochDay(to);
  for (let n = toEpochDay(from); n <= end; n++) out.push(fromEpochDay(n));
  return out;
}
