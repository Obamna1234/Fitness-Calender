// Repository-level security checks drawn from the vibe-coding security checklists: secrets, unsafe APIs, weak randomness, dependencies.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|js|jsx)$/.test(p) ? [p] : []; });
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 200 * 1024 * 1024 });

const SECRET_PATTERNS: Array<[string, RegExp]> = [
  ['AWS access key', /AKIA[0-9A-Z]{16}/],
  ['OpenAI/Anthropic style key', /sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/],
  ['GitHub token', /gh[pousr]_[A-Za-z0-9]{36,}/],
  ['Slack token', /xox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Google API key', /AIza[0-9A-Za-z_-]{35}/],
  ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY/],
  ['Hard-coded password/secret assignment', /(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i],
  ['Bearer token literal', /Bearer\s+[A-Za-z0-9._-]{30,}/],
];
// files that legitimately describe these patterns (the spec, this test)
const SKIP = [/^docs\/MASTER_SPEC\.txt$/, /^docs\/.*\.(pdf|docx)$/, /^tests\/security-static\.test\.ts$/, /^package-lock\.json$/];

describe('secrets', () => {
  const tracked = git('ls-files').split('\n').filter(Boolean).filter((f) => !SKIP.some((r) => r.test(f)));
  it('no secret patterns in any tracked file', () => {
    const hits: string[] = [];
    for (const f of tracked) {
      if (/\.(png|jpg|gif|pdf|docx|zip)$/i.test(f)) continue;
      const t = readFileSync(f, 'utf8');
      for (const [name, re] of SECRET_PATTERNS) if (re.test(t)) hits.push(`${f}: ${name}`);
    }
    expect(hits).toEqual([]);
  });
  it('no secret patterns anywhere in git history ("old parts" of the repo)', () => {
    const log = git('log', '--all', '-p', '--no-color', '--', '.', ':(exclude)docs/MASTER_SPEC.txt', ':(exclude)tests/security-static.test.ts', ':(exclude)package-lock.json');
    const hits = SECRET_PATTERNS.filter(([, re]) => re.test(log)).map(([n]) => n);
    expect(hits).toEqual([]);
  });
  it('.env files are ignored and never tracked', () => {
    expect(readFileSync('.gitignore', 'utf8')).toMatch(/^\.env/m);
    expect(tracked.filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !/\.example$/.test(f))).toEqual([]);
    expect(tracked.filter((f) => /\.(pem|p12|pfx|jks|keystore)$/.test(f))).toEqual([]);
  });
});

describe('unsafe APIs in source', () => {
  const files = walk('src');
  const banned: Array<[string, RegExp]> = [
    ['eval', /\beval\s*\(/], ['new Function', /new\s+Function\s*\(/], ['innerHTML', /\.innerHTML\s*=/], ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
    ['document.write', /document\.write\s*\(/], ['setTimeout with string', /setTimeout\s*\(\s*['"`]/], ['child_process', /child_process/], ['Math.random (use a CSPRNG for anything security related)', /Math\.random\s*\(/],
    ['console.log of data (may leak health data)', /console\.(log|debug|info)\s*\(/],
  ];
  it.each(banned)('no %s', (_n, re) => {
    const hits = files.filter((f) => re.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});

describe('dependencies', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as Record<string, Record<string, string> | undefined>;
  const all = { ...(pkg['dependencies'] ?? {}), ...(pkg['devDependencies'] ?? {}) };
  it('no wildcard, "latest", git or URL versions', () => {
    expect(Object.entries(all).filter(([, v]) => /^(\*|latest|x|)$/.test(v) || /^(git|http|file|github:)/.test(v) || v.includes('/'))).toEqual([]);
  });
  it('a lockfile is committed so builds are reproducible', () => {
    expect(existsSync('package-lock.json')).toBe(true);
    expect(git('ls-files', 'package-lock.json').trim()).toBe('package-lock.json');
  });
});
