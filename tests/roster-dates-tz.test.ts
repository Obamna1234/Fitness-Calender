import { describe, expect, it } from 'vitest';
import { addDays, dayOfWeek, diffDays, isValidCivilDate, mod, tzOffsetMs, utcToZoned, zonedTimeToUtc } from '../src/roster';

const iso = (ms: number) => new Date(ms).toISOString();

describe('civil dates', () => {
  it('handles leap years', () => {
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
    expect(addDays('2023-02-28', 1)).toBe('2023-03-01');
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
  });
  it('rejects impossible dates', () => {
    for (const bad of ['2023-02-29', '2024-13-01', '2024-00-10', '2024-1-1', 'abc', '0999-01-01']) {
      expect(isValidCivilDate(bad)).toBe(false);
    }
    expect(isValidCivilDate('2024-02-29')).toBe(true);
  });
  it('computes weekday (0 = Monday)', () => {
    expect(dayOfWeek('2024-01-01')).toBe(0); // Monday
    expect(dayOfWeek('2024-01-07')).toBe(6); // Sunday
    expect(dayOfWeek('1970-01-01')).toBe(3); // Thursday
    expect(dayOfWeek('2023-12-31')).toBe(6);
  });
  it('diffDays and mod behave across negatives', () => {
    expect(diffDays('2024-03-01', '2024-02-01')).toBe(29);
    expect(diffDays('2023-12-31', '2024-01-01')).toBe(-1);
    expect(mod(-1, 28)).toBe(27);
  });
});

describe('time zones', () => {
  it('knows winter and summer offsets', () => {
    expect(tzOffsetMs(Date.UTC(2024, 0, 15, 12), 'America/New_York')).toBe(-5 * 3_600_000);
    expect(tzOffsetMs(Date.UTC(2024, 6, 15, 12), 'America/New_York')).toBe(-4 * 3_600_000);
    expect(tzOffsetMs(Date.UTC(2024, 0, 15, 12), 'Australia/Perth')).toBe(8 * 3_600_000);
    expect(tzOffsetMs(Date.UTC(2024, 0, 15, 12), 'Asia/Kolkata')).toBe(5.5 * 3_600_000);
  });
  it('resolves ordinary times', () => {
    expect(iso(zonedTimeToUtc('2024-01-15', '09:00', 'America/New_York'))).toBe('2024-01-15T14:00:00.000Z');
    expect(iso(zonedTimeToUtc('2024-07-15', '09:00', 'America/New_York'))).toBe('2024-07-15T13:00:00.000Z');
    expect(iso(zonedTimeToUtc('2024-07-15', '00:00', 'UTC'))).toBe('2024-07-15T00:00:00.000Z');
  });
  it('moves a non-existent (spring-forward) time forward', () => {
    expect(iso(zonedTimeToUtc('2024-03-10', '02:30', 'America/New_York'))).toBe('2024-03-10T07:30:00.000Z'); // 03:30 EDT
    expect(iso(zonedTimeToUtc('2024-03-31', '01:30', 'Europe/London'))).toBe('2024-03-31T01:30:00.000Z'); // 02:30 BST
  });
  it('uses the earlier occurrence of an ambiguous (fall-back) time', () => {
    expect(iso(zonedTimeToUtc('2024-11-03', '01:30', 'America/New_York'))).toBe('2024-11-03T05:30:00.000Z'); // EDT
  });
  it('southern hemisphere DST (Sydney)', () => {
    expect(iso(zonedTimeToUtc('2024-01-15', '09:00', 'Australia/Sydney'))).toBe('2024-01-14T22:00:00.000Z'); // AEDT +11
    expect(iso(zonedTimeToUtc('2024-07-15', '09:00', 'Australia/Sydney'))).toBe('2024-07-14T23:00:00.000Z'); // AEST +10
  });
  it('round-trips', () => {
    const u = zonedTimeToUtc('2024-06-01', '17:45', 'Europe/Paris');
    expect(utcToZoned(u, 'Europe/Paris')).toEqual({ date: '2024-06-01', time: '17:45' });
  });
  it('rejects unknown zones', () => {
    expect(() => zonedTimeToUtc('2024-01-01', '09:00', 'Mars/Olympus')).toThrow(/Unknown time zone/);
  });
});
