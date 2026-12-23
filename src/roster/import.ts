import { RosterError } from './errors';
import { validateConfig } from './validate';
import type { DayPattern, Job, RosterConfig, RosterException, RosterRule, ShiftSegment } from './types';

/**
 * Safe importer for roster files (backup, share, restore). Everything in a file is untrusted:
 * it is size-limited, depth-limited, checked field by field, rebuilt from a whitelist of known fields
 * (so "__proto__" / "constructor" tricks cannot reach real objects), and finally run through validateConfig.
 */
export const IMPORT_LIMITS = {
  maxChars: 2_000_000,
  maxDepth: 12,
  maxNodes: 400_000,
  maxJobs: 20,
  maxRules: 100,
  maxCycle: 366,
  maxSegmentsPerDay: 6,
  maxExceptions: 20_000,
  maxId: 64,
  maxName: 80,
  maxNote: 500,
} as const;

export type ImportResult = { ok: true; config: RosterConfig } | { ok: false; errors: string[] };

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
// control characters, zero-width and bidirectional-override characters (used to disguise text)
const BAD_TEXT_RE = /[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF\uFFF9-\uFFFB\u034F\u115F\u1160\u17B4\u17B5\u2800\u3164\uFE00-\uFE0F\u{E0000}-\u{E007F}]/u;
const REASONS = ['annual-leave', 'sick', 'holiday', 'travel', 'unavailable', 'appointment', 'shift-swap', 'extra-shift', 'changed-hours', 'other'];
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

class Bad extends Error {}
const fail = (m: string): never => {
  throw new Bad(m);
};

const DATE_MIN = '1900-01-01';
const DATE_MAX = '2200-12-31';
type Obj = Record<string, unknown>;
function obj(v: unknown, path: string, allowed: readonly string[]): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(`${path}: expected an object`);
  for (const k of Object.keys(v)) if (!allowed.includes(k)) fail(`${path}: unknown field ${JSON.stringify(k.slice(0, 40))}`);
  return v as Obj;
}
function arr(v: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(v)) return fail(`${path}: expected a list`);
  if (v.length > max) fail(`${path}: too many entries (max ${max})`);
  return v;
}
function text(v: unknown, path: string, max: number, required = true): string {
  if (typeof v !== 'string') return fail(`${path}: expected text`);
  if (required && v.length === 0) fail(`${path}: must not be empty`);
  if (v.length > max) fail(`${path}: too long (max ${max})`);
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(v) || (required && v.trim().length === 0)) fail(`${path}: contains invalid or blank text`);
  if (BAD_TEXT_RE.test(v)) fail(`${path}: contains control, zero-width or direction-override characters`);
  if (v.normalize('NFC') !== v) fail(`${path}: text must be NFC-normalised`);
  return v;
}
const id = (v: unknown, path: string): string => {
  const s = text(v, path, IMPORT_LIMITS.maxId);
  if (!ID_RE.test(s)) fail(`${path}: ids may only use letters, digits, "_" and "-"`);
  return s;
};
const opt = <T>(o: Obj, k: string, f: (v: unknown) => T): T | undefined => (o[k] === undefined ? undefined : f(o[k]));

function segment(v: unknown, path: string): ShiftSegment {
  const o = obj(v, path, ['start', 'end', 'label']);
  const s: ShiftSegment = { start: text(o['start'], `${path}.start`, 5), end: text(o['end'], `${path}.end`, 5) };
  const label = opt(o, 'label', (x) => text(x, `${path}.label`, IMPORT_LIMITS.maxName));
  if (label !== undefined) s.label = label;
  return s;
}
const segments = (v: unknown, path: string): ShiftSegment[] =>
  arr(v, path, IMPORT_LIMITS.maxSegmentsPerDay).map((x, i) => segment(x, `${path}[${i}]`));

function rule(v: unknown, path: string): RosterRule {
  const o = obj(v, path, ['id', 'jobId', 'timeZone', 'anchorDate', 'cycle', 'validFrom', 'validTo', 'label']);
  const r: RosterRule = {
    id: id(o['id'], `${path}.id`),
    jobId: id(o['jobId'], `${path}.jobId`),
    timeZone: text(o['timeZone'], `${path}.timeZone`, 64),
    anchorDate: text(o['anchorDate'], `${path}.anchorDate`, 10),
    cycle: arr(o['cycle'], `${path}.cycle`, IMPORT_LIMITS.maxCycle).map((d, i): DayPattern => {
      const dp = obj(d, `${path}.cycle[${i}]`, ['segments']);
      return { segments: segments(dp['segments'], `${path}.cycle[${i}].segments`) };
    }),
  };
  const from = opt(o, 'validFrom', (x) => text(x, `${path}.validFrom`, 10));
  const to = opt(o, 'validTo', (x) => text(x, `${path}.validTo`, 10));
  const label = opt(o, 'label', (x) => text(x, `${path}.label`, IMPORT_LIMITS.maxName));
  if (from !== undefined) r.validFrom = from;
  if (to !== undefined) r.validTo = to;
  if (label !== undefined) r.label = label;
  return r;
}

function exception(v: unknown, path: string): RosterException {
  const o = obj(v, path, ['id', 'jobId', 'action', 'date', 'endDate', 'segments', 'timeZone', 'reason', 'note']);
  const action = o['action'];
  if (action !== 'cancel' && action !== 'replace' && action !== 'add') fail(`${path}.action: must be cancel, replace or add`);
  const e: RosterException = {
    id: id(o['id'], `${path}.id`),
    jobId: id(o['jobId'], `${path}.jobId`),
    action: action as RosterException['action'],
    date: text(o['date'], `${path}.date`, 10),
  };
  const endDate = opt(o, 'endDate', (x) => text(x, `${path}.endDate`, 10));
  const segs = opt(o, 'segments', (x) => segments(x, `${path}.segments`));
  const tz = opt(o, 'timeZone', (x) => text(x, `${path}.timeZone`, 64));
  const note = opt(o, 'note', (x) => text(x, `${path}.note`, IMPORT_LIMITS.maxNote, false));
  const reason = opt(o, 'reason', (x) => {
    const s = text(x, `${path}.reason`, 32);
    if (!REASONS.includes(s)) fail(`${path}.reason: unknown reason`);
    return s as NonNullable<RosterException['reason']>;
  });
  if (endDate !== undefined) e.endDate = endDate;
  if (segs !== undefined) e.segments = segs;
  if (tz !== undefined) e.timeZone = tz;
  if (note !== undefined) e.note = note;
  if (reason !== undefined) e.reason = reason;
  return e;
}

/** Walks the raw parsed value without recursion: depth, node count and forbidden keys. */
function scan(root: unknown): void {
  const stack: Array<[unknown, number]> = [[root, 0]];
  let nodes = 0;
  while (stack.length > 0) {
    const [v, depth] = stack.pop()!;
    if (typeof v !== 'object' || v === null) continue;
    if (++nodes > IMPORT_LIMITS.maxNodes) fail('File is too complex');
    if (depth > IMPORT_LIMITS.maxDepth) fail('File is nested too deeply');
    if (!Array.isArray(v)) for (const k of Object.keys(v)) if (FORBIDDEN_KEYS.has(k)) fail(`Forbidden field name "${k}"`);
    for (const child of Array.isArray(v) ? v : Object.values(v)) stack.push([child, depth + 1]);
  }
}

export function parseRosterConfig(input: unknown): ImportResult {
  try {
    if (typeof input !== 'string') return fail('Input must be text');
    if (input.length > IMPORT_LIMITS.maxChars) return fail('File is too large');
    let raw: unknown;
    try {
      raw = JSON.parse(input);
    } catch {
      return fail('File is not valid JSON');
    }
    scan(raw);
    const top = obj(raw, 'file', ['version', 'jobs', 'rules', 'exceptions']);
    if (top['version'] !== undefined && top['version'] !== 1) fail('file.version: unsupported version');
    const jobs: Job[] = arr(top['jobs'], 'jobs', IMPORT_LIMITS.maxJobs).map((j, i) => {
      const o = obj(j, `jobs[${i}]`, ['id', 'name', 'color']);
      const job: Job = { id: id(o['id'], `jobs[${i}].id`), name: text(o['name'], `jobs[${i}].name`, IMPORT_LIMITS.maxName) };
      const color = opt(o, 'color', (x) => {
        const s = text(x, `jobs[${i}].color`, 7);
        if (!COLOR_RE.test(s)) fail(`jobs[${i}].color: expected #RRGGBB`);
        return s;
      });
      if (color !== undefined) job.color = color;
      return job;
    });
    const config: RosterConfig = {
      jobs,
      rules: arr(top['rules'], 'rules', IMPORT_LIMITS.maxRules).map((r, i) => rule(r, `rules[${i}]`)),
      exceptions: arr(top['exceptions'] ?? [], 'exceptions', IMPORT_LIMITS.maxExceptions).map((e, i) => exception(e, `exceptions[${i}]`)),
    };
    const inWindow = (d: string | undefined): boolean => d === undefined || (d >= DATE_MIN && d <= DATE_MAX);
    for (const r of config.rules) if (![r.anchorDate, r.validFrom, r.validTo].every(inWindow)) fail('rules: dates must be between 1900 and 2200');
    const perDay = new Map<string, number>();
    for (const e of config.exceptions ?? []) {
      if (![e.date, e.endDate].every(inWindow)) fail('exceptions: dates must be between 1900 and 2200');
      if (e.action !== 'cancel') {
        const key = `${e.jobId}|${e.date}`;
        const n = (perDay.get(key) ?? 0) + (e.segments?.length ?? 0);
        if (n > IMPORT_LIMITS.maxSegmentsPerDay) fail('exceptions: too many shifts on one day');
        perDay.set(key, n);
      }
    }
    const issues = validateConfig(config);
    if (issues.length > 0) return { ok: false, errors: issues.slice(0, 50).map((i) => `${i.path}: ${i.message}`) };
    return { ok: true, config };
  } catch (e) {
    if (e instanceof Bad || e instanceof RosterError) return { ok: false, errors: [e.message.slice(0, 200)] };
    return { ok: false, errors: ['File could not be read'] }; // never leak internals
  }
}
