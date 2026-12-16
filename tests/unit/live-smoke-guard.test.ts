import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const src = readFileSync(new URL('../../test/live/smoke.test.ts', import.meta.url), 'utf8');

describe('live smoke test safety (R47)', () => {
  it('requires MOODLE_SMOKE_COURSE and has no default course', () => {
    expect(src).toMatch(/Number\(process\.env\.MOODLE_SMOKE_COURSE\)/);
    expect(src).not.toMatch(/\?\?\s*26/);
    expect(src).not.toMatch(/SMOKE_COURSE\s*\?\?/);
  });
  it('never writes back text it read', () => {
    expect(src).not.toMatch(/originalText/);
    expect(src).not.toMatch(/text:\s*(r|target|cur|withCode)\b[!.]*\.?text/);
    expect(src).toMatch(/SEED \+ CODE/);
    expect(src).not.toMatch(/force:\s*true/); // no rollback-force cleanup
  });
  it('redact case is opt-in', () => {
    expect(src).toMatch(/MOODLE_SMOKE_REDACT === '1'/);
    expect(src).toMatch(/if \(!REDACT\)/);
  });
  it('checks unmasked before writing, and keeps text out of assertion output', () => {
    expect(src).toMatch(/!r\.text\.includes\(MARK\)/);
    expect(src).not.toMatch(/toHaveLength/);
  });
  it('header names the sandbox rule', () => {
    expect(src).toMatch(/NEVER point this at a real course/);
  });
  it('is skipped (not failed) when MOODLE_URL is set but the course is not', () => {
    const r = spawnSync('npx', ['vitest', 'run', '--config', 'test/live/vitest.live.config.ts'], {
      env: { ...process.env, MOODLE_URL: 'http://127.0.0.1:1', MOODLE_WS_TOKEN: 'x', MOODLE_SMOKE_COURSE: '' },
      encoding: 'utf8',
    });
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toMatch(/skipped/);
    expect(r.stderr).toMatch(/set MOODLE_SMOKE_COURSE/);
  }, 60_000);
});
