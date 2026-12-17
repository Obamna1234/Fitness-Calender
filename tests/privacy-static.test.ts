// Static privacy guard (spec section 3). This does NOT replace verifying real network behaviour on a device build.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') || p.endsWith('.tsx') ? [p] : [];
  });
const FORBIDDEN_CODE = [/\bfetch\s*\(/, /XMLHttpRequest/, /\bWebSocket\b/, /\bnavigator\.sendBeacon/, /from ['"]node:(http|https|net|dgram|tls)['"]/, /require\(['"](http|https|net)['"]\)/, /\bEventSource\b/];
const FORBIDDEN_DEPS = /(analytics|telemetry|sentry|crashlytics|firebase|amplitude|mixpanel|segment|appsflyer|adjust|admob|bugsnag|datadog|posthog|facebook|branch\.io)/i;

describe('privacy guard', () => {
  it('no network APIs anywhere in src/', () => {
    for (const f of walk('src')) {
      const text = readFileSync(f, 'utf8');
      for (const re of FORBIDDEN_CODE) expect(re.test(text), `${f} matches ${re}`).toBe(false);
    }
  });
  it('no analytics / tracking / ad packages declared', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as Record<string, Record<string, string> | undefined>;
    const names = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {}), ...Object.keys(pkg.optionalDependencies ?? {})];
    expect(names.filter((n) => FORBIDDEN_DEPS.test(n))).toEqual([]);
  });
  it('the domain core has no runtime dependencies', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies?: object };
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
  });
});
