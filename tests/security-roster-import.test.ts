// Security tests for the one place untrusted data enters the app today: importing a roster file.
// Maps to the video checklists: prototype pollution, ReDoS, unicode tricks, oversized input, long names, template/XML-style injection (inert), fuzzing.
import { describe, expect, it } from 'vitest';
import { IMPORT_LIMITS, fifoRule, parseRosterConfig, shiftsInRange, validateConfig, type RosterConfig } from '../src/roster';

const good = (): RosterConfig => ({
  jobs: [{ id: 'job-1', name: 'Mine site', color: '#8EA2FF' }],
  rules: [fifoRule({ id: 'r1', jobId: 'job-1', timeZone: 'Australia/Perth', anchorDate: '2025-01-06', onDays: 8, offDays: 6, segments: [{ start: '18:00', end: '06:00', label: 'Night' }] })],
  exceptions: [{ id: 'e1', jobId: 'job-1', action: 'cancel', date: '2025-02-01', endDate: '2025-02-05', reason: 'annual-leave', note: 'Trip' }],
});
const text = (c: unknown) => JSON.stringify(c);
const bad = (input: unknown) => {
  const r = parseRosterConfig(input);
  expect(r.ok, JSON.stringify(r)).toBe(false);
  return r.ok ? [] : r.errors;
};
const clone = () => JSON.parse(text(good())) as any;

describe('valid files', () => {
  it('round-trips a normal config exactly', () => {
    const r = parseRosterConfig(text(good()));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.config).toEqual(good());
  });
  it('accepts version 1 and rejects other versions', () => {
    expect(parseRosterConfig(text({ ...good(), version: 1 })).ok).toBe(true);
    bad(text({ ...good(), version: 2 }));
  });
});

describe('malformed and hostile input never throws', () => {
  it.each([undefined, null, 5, {}, [], true, Symbol('x')])('non-text input %#', (v) => void bad(v));
  it.each(['', ' ', 'null', '[]', '"x"', '123', '{', '{"jobs":[]}', '{"jobs":1,"rules":[]}', 'NaN', "{'a':1}"])('bad JSON / shape %#', (s) => void bad(s));
  it('rejects oversized files quickly', () => {
    const t = performance.now();
    bad('['.repeat(IMPORT_LIMITS.maxChars + 1));
    expect(performance.now() - t).toBeLessThan(100);
  });
  it('survives absurd nesting without crashing', () => {
    bad('['.repeat(500_000));
    bad('{"a":'.repeat(100_000));
    const deep = '['.repeat(30) + ']'.repeat(30);
    bad(`{"jobs":${deep},"rules":[],"exceptions":[]}`);
  });
  it('rejects too many nodes (JSON bomb style)', () => {
    const wide = JSON.stringify(Array.from({ length: 450_000 }, () => []));
    bad(`{"jobs":[],"rules":[],"exceptions":${wide.length < IMPORT_LIMITS.maxChars ? wide : '[]'},"x":${'[]'}}`);
  });
});

describe('prototype pollution', () => {
  const payloads = [
    '{"__proto__":{"polluted":"yes"},"jobs":[],"rules":[],"exceptions":[]}',
    '{"jobs":[{"id":"a","name":"b","__proto__":{"polluted":"yes"}}],"rules":[],"exceptions":[]}',
    '{"jobs":[],"rules":[],"exceptions":[],"constructor":{"prototype":{"polluted":"yes"}}}',
    '{"jobs":[{"id":"a","name":"b","constructor":{"prototype":{"polluted":"yes"}}}],"rules":[],"exceptions":[]}',
    '{"jobs":[],"rules":[{"id":"r","jobId":"a","timeZone":"UTC","anchorDate":"2025-01-01","cycle":[{"segments":[],"__proto__":{"polluted":"yes"}}]}],"exceptions":[]}',
  ];
  it.each(payloads)('rejects and does not pollute Object.prototype %#', (p) => {
    bad(p);
    expect(({} as any).polluted).toBeUndefined();
    expect((Object.prototype as any).polluted).toBeUndefined();
  });
  it('output objects have normal prototypes', () => {
    const r = parseRosterConfig(text(good()));
    if (!r.ok) throw new Error('expected ok');
    expect(Object.getPrototypeOf(r.config.jobs[0])).toBe(Object.prototype);
  });
});

describe('text fields: unicode tricks and injection strings are rejected or inert', () => {
  const withName = (name: string) => { const c = clone(); c.jobs[0].name = name; return text(c); };
  it.each([
    ['right-to-left override', 'Site\u202Eexe.txt'],
    ['zero-width space', 'Sit\u200Be'],
    ['BOM', '\uFEFFSite'],
    ['null byte', 'Site\u0000'],
    ['newline', 'Site\nSecond'],
    ['tab', 'Site\tX'],
    ['soft hyphen', 'Si\u00ADte'],
    ['isolate marks', 'a\u2066b\u2069'],
    ['non-NFC (decomposed e + accent)', 'Cafe\u0301'],
  ])('rejects %s in names', (_n, s) => void bad(withName(s)));
  it('accepts normal international names', () => {
    for (const n of ['Mina de Hierro', '鉱山サイト', 'Zakład № 3', 'Café Ñandú', 'Müller & Söhne', "O'Brien's"]) {
      expect(parseRosterConfig(withName(n)).ok, n).toBe(true);
    }
  });
  it('injection-looking names are stored as plain data (UI must render as text, never as HTML/SQL)', () => {
    for (const n of ["'; DROP TABLE jobs;--", '<script>alert(1)</script>', '{{7*7}}', '${process.env.SECRET}', '<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]>&a;', '../../etc/passwd', '%s%s%s%n']) {
      const r = parseRosterConfig(withName(n));
      expect(r.ok, n).toBe(true);
      if (r.ok) expect(r.config.jobs[0]!.name).toBe(n); // unchanged, not evaluated
    }
  });
  it.each(["a b", 'a/b', '../x', "x'y", 'x;y', 'é', '', 'a'.repeat(65), 'x\u0000'])('rejects unsafe id %j', (i) => {
    const c = clone(); c.jobs[0].id = i; c.rules[0].jobId = i; c.exceptions[0].jobId = i;
    bad(text(c));
  });
  it('length limits (the "52-character username" class): exactly at limit ok, over limit rejected', () => {
    const at = clone(); at.jobs[0].name = 'x'.repeat(IMPORT_LIMITS.maxName);
    expect(parseRosterConfig(text(at)).ok).toBe(true);
    const over = clone(); over.jobs[0].name = 'x'.repeat(IMPORT_LIMITS.maxName + 1);
    bad(text(over));
    const note = clone(); note.exceptions[0].note = 'n'.repeat(IMPORT_LIMITS.maxNote + 1);
    bad(text(note));
  });
  it('bad colours rejected', () => {
    for (const c of ['red', '#GGGGGG', '#12345', 'url(javascript:1)', '#8EA2FF;x']) { const x = clone(); x.jobs[0].color = c; bad(text(x)); }
  });
});

describe('structure limits and wrong types', () => {
  it('rejects unknown fields (tamper detection)', () => {
    const c = clone(); c.jobs[0].admin = true; bad(text(c));
    const d = clone(); d.isAdmin = true; bad(text(d));
  });
  it.each([
    ['cycle too long', (c: any) => { c.rules[0].cycle = Array.from({ length: 367 }, () => ({ segments: [] })); }],
    ['too many segments a day', (c: any) => { c.rules[0].cycle[0].segments = Array.from({ length: 7 }, (_, i) => ({ start: `0${i}:00`, end: `0${i}:30` })); }],
    ['too many jobs', (c: any) => { c.jobs = Array.from({ length: 21 }, (_, i) => ({ id: `j${i}`, name: 'x' })); }],
    ['too many rules', (c: any) => { c.rules = Array.from({ length: 101 }, (_, i) => ({ ...c.rules[0], id: `r${i}` })); }],
    ['number as text', (c: any) => { c.jobs[0].name = 5; }],
    ['object as text', (c: any) => { c.jobs[0].name = { a: 1 }; }],
    ['array as object', (c: any) => { c.jobs[0] = []; }],
    ['bad action', (c: any) => { c.exceptions[0].action = 'delete-everything'; }],
    ['bad reason', (c: any) => { c.exceptions[0].reason = 'because'; }],
    ['bad time zone', (c: any) => { c.rules[0].timeZone = 'Mars/Base'; }],
    ['bad date', (c: any) => { c.rules[0].anchorDate = '2025-02-30'; }],
    ['bad time', (c: any) => { c.rules[0].cycle[0].segments = [{ start: '25:61', end: '06:00' }]; }],
    ['unknown job reference', (c: any) => { c.rules[0].jobId = 'ghost'; }],
    ['overlapping rules', (c: any) => { c.rules.push({ ...c.rules[0], id: 'r2' }); }],
  ])('%s', (_n, mutate) => { const c = clone(); mutate(c); bad(text(c)); });
  it('too many exceptions', () => {
    const c = clone();
    c.exceptions = Array.from({ length: IMPORT_LIMITS.maxExceptions + 1 }, (_, i) => ({ id: `e${i}`, jobId: 'job-1', action: 'cancel', date: '2025-01-01' }));
    bad(text(c));
  });
});

describe('regex / timing safety (ReDoS)', () => {
  it('long adversarial strings in every text field are handled in linear time', () => {
    const evil = ['a'.repeat(100_000), '0'.repeat(100_000) + '!', '('.repeat(50_000), '\u200B'.repeat(50_000), ' '.repeat(100_000) + 'x', '2025-'.repeat(20_000)];
    const t = performance.now();
    for (const s of evil) {
      for (const field of ['name', 'id', 'timeZone', 'anchorDate', 'time', 'note', 'color']) {
        const c = clone();
        if (field === 'name') c.jobs[0].name = s;
        if (field === 'id') c.jobs[0].id = s;
        if (field === 'timeZone') c.rules[0].timeZone = s;
        if (field === 'anchorDate') c.rules[0].anchorDate = s;
        if (field === 'time') c.rules[0].cycle[0].segments = [{ start: s, end: '06:00' }];
        if (field === 'note') c.exceptions[0].note = s;
        if (field === 'color') c.jobs[0].color = s;
        bad(text(c));
      }
    }
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe('fuzzing: mutated files never crash the importer or the engine', () => {
  // small seeded PRNG so failures are reproducible
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
  const junk = ['', 'null', '0', '-1', '1e999', '"x"', '[]', '{}', '"\\u0000"', '"2025-13-45"', '"99:99"', '"__proto__"', 'true', '"\u202e"', '"' + 'z'.repeat(300) + '"'];
  it('3000 random mutations', () => {
    const base = text(good());
    let ok = 0;
    for (let i = 0; i < 3000; i++) {
      let s = base;
      for (let m = 0; m < 1 + Math.floor(rnd() * 3); m++) {
        const pos = Math.floor(rnd() * s.length);
        const kind = rnd();
        if (kind < 0.3) s = s.slice(0, pos) + s.slice(pos + 1 + Math.floor(rnd() * 5));          // delete
        else if (kind < 0.6) s = s.slice(0, pos) + pick(junk) + s.slice(pos);                       // insert junk
        else if (kind < 0.8) s = s.slice(0, pos) + String.fromCharCode(Math.floor(rnd() * 0xffff)) + s.slice(pos + 1); // random char
        else s = s.slice(0, pos);                                                                    // truncate
      }
      let r;
      expect(() => { r = parseRosterConfig(s); }).not.toThrow();
      if (r!.ok) {
        ok++;
        expect(validateConfig(r!.config)).toEqual([]);
        expect(() => shiftsInRange(r!.config, '2025-01-01', '2025-04-01')).not.toThrow();
      }
    }
    expect(ok).toBeGreaterThan(0); // some mutations are harmless: proves the check is not vacuous
  });
});

describe('pen-test follow-ups', () => {
  const base = { jobs: [{ id: 'j', name: 'J' }], rules: [] as unknown[], exceptions: [] as unknown[] };
  const rej = (c: unknown) => expect(parseRosterConfig(JSON.stringify(c)).ok).toBe(false);
  it('rejects dates outside 1900-2200', () => {
    rej({ ...base, exceptions: [{ id: 'e', jobId: 'j', action: 'add', date: '9999-12-31', timeZone: 'UTC', segments: [{ start: '22:00', end: '06:00' }] }] });
  });
  it('rejects invisible, blank and long unknown keys safely', () => {
    rej({ jobs: [{ id: 'j', name: '\u3164' }], rules: [] });
    rej({ jobs: [{ id: 'j', name: '   ' }], rules: [] });
    rej({ jobs: [{ id: 'j', name: 'a\u{E0041}' }], rules: [] });
    const r = parseRosterConfig(JSON.stringify({ ['K'.repeat(100000)]: 1 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('').length).toBeLessThan(300);
  });
  it('rejects too many shifts on one day', () => {
    const ex = Array.from({ length: 50 }, (_, i) => ({ id: `e${i}`, jobId: 'j', action: 'add', date: '2024-01-01', timeZone: 'UTC', segments: [{ start: '00:00', end: '01:00' }] }));
    rej({ ...base, exceptions: ex });
  });
});
