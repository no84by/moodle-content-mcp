import { describe, it, expect } from 'vitest';
import { chmodSync, mkdtempSync, writeFileSync, symlinkSync, readFileSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFilesApi } from '../../../src/contentapi/files.js';

function setup() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'files-')));
  const up = join(base, 'up'); const down = join(base, 'down'); const out = join(base, 'out');
  for (const d of [up, down, out]) mkdirSync(d);
  writeFileSync(join(out, 'secret.txt'), 'secret');
  const sent: string[] = [];
  const f = (async (_u: string, init?: { body?: FormData }) => {
    if (init?.body) { sent.push('up'); return new Response(JSON.stringify([{ itemid: 5, filename: 'ok.txt' }])); }
    return new Response('bytes');
  }) as unknown as typeof fetch;
  const api = createFilesApi({ baseUrl: 'https://m.test', token: 'T', fetch: f, uploadRoot: up, downloadRoot: down });
  return { base, up, down, out, api, sent };
}

describe('upload confinement', () => {
  it('uploads a regular file under the root', async () => {
    const s = setup(); writeFileSync(join(s.up, 'ok.txt'), 'x');
    expect(await s.api.upload(join(s.up, 'ok.txt'))).toEqual({ draftitemid: 5, filename: 'ok.txt' });
    expect(await s.api.upload('ok.txt')).toMatchObject({ draftitemid: 5 });
  });
  it('rejects traversal, absolute outside, symlink out, symlink in, dotfile', async () => {
    const s = setup();
    writeFileSync(join(s.up, '.hidden'), 'x');
    writeFileSync(join(s.up, 'real.txt'), 'x');
    symlinkSync(join(s.out, 'secret.txt'), join(s.up, 'link.txt'));
    symlinkSync(join(s.up, 'real.txt'), join(s.up, 'inlink.txt'));
    for (const p of ['../out/secret.txt', join(s.out, 'secret.txt'), 'link.txt', 'inlink.txt', '.hidden']) {
      await expect(s.api.upload(p)).rejects.toThrow(/upload refused/);
    }
    expect(s.sent).toHaveLength(0);
  });
});

describe('download confinement', () => {
  it('writes under the root and never overwrites', async () => {
    const s = setup();
    const p = await s.api.download('/1/a/b/0/f.txt', 'f.txt', 'sub');
    expect(p).toBe(join(s.down, 'sub', 'f.txt'));
    expect(readFileSync(p, 'utf8')).toBe('bytes');
    await expect(s.api.download('/1/a/b/0/f.txt', 'f.txt', 'sub')).rejects.toThrow(/already exists/);
  });
  it('rejects traversal, absolute outside, symlinked dir out, dotfile name, symlink target', async () => {
    const s = setup();
    symlinkSync(s.out, join(s.down, 'escape'));
    await expect(s.api.download('/p', 'f.txt', '../out')).rejects.toThrow(/outside/);
    await expect(s.api.download('/p', 'f.txt', s.out)).rejects.toThrow(/outside/);
    await expect(s.api.download('/p', 'f.txt', 'escape')).rejects.toThrow(/outside/);
    await expect(s.api.download('/p', '.bashrc', '.')).rejects.toThrow(/hidden/);
    symlinkSync(join(s.out, 'secret.txt'), join(s.down, 'tgt.txt'));
    await expect(s.api.download('/p', 'tgt.txt', '.')).rejects.toThrow(/already exists/);
    expect(readFileSync(join(s.out, 'secret.txt'), 'utf8')).toBe('secret');
  });
});

describe('limits and redirects', () => {
  it('refuses oversize upload and download, and sets redirect:error plus a signal', async () => {
    const s = setup();
    const calls: Array<{ redirect?: string; signal?: unknown }> = [];
    const f = (async (_u: string, init?: { redirect?: string; signal?: unknown; body?: unknown }) => {
      calls.push({ redirect: init?.redirect, signal: init?.signal });
      return new Response('abcdefghij', { status: 200 });
    }) as unknown as typeof fetch;
    const api = createFilesApi({ baseUrl: 'https://m.test', token: 'T', fetch: f, uploadRoot: s.up, downloadRoot: s.down, maxBytes: 5 });
    writeFileSync(join(s.up, 'big.txt'), 'abcdefghij');
    await expect(api.upload('big.txt')).rejects.toThrow(/limit/);
    await expect(api.download('/p', 'f.txt', '.')).rejects.toThrow(/limit/);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.redirect).toBe('error');
    expect(calls[0]!.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('validation order and error reporting (m5, m6)', () => {
  it('validates destdir and file name before any fetch', async () => {
    const s = setup();
    let fetched = 0;
    const f = (async () => { fetched++; return new Response('x'); }) as unknown as typeof fetch;
    const api = createFilesApi({ baseUrl: 'https://m.test', token: 'T', fetch: f, uploadRoot: s.up, downloadRoot: s.down });
    await expect(api.download('/p', 'f.txt', '../out')).rejects.toThrow(/outside/);
    await expect(api.download('/p', '.hidden', '.')).rejects.toThrow(/hidden/);
    expect(fetched).toBe(0);
  });
  it('reports a non-EEXIST open failure as such, not as "already exists"', async () => {
    const s = setup();
    mkdirSync(join(s.down, 'sub'));
    chmodSync(join(s.down, 'sub'), 0o500); // not writable: EACCES
    await expect(s.api.download('/p', 'f.txt', 'sub')).rejects.toThrow(/cannot create the target file \(EACCES\)/);
    chmodSync(join(s.down, 'sub'), 0o700);
  });
  it('returns the errorcode of an upload.php error object', async () => {
    const s = setup(); writeFileSync(join(s.up, 'ok.txt'), 'x');
    const f = (async () => new Response(JSON.stringify({ error: 'text with details', errorcode: 'filesizeexceeded' }))) as unknown as typeof fetch;
    const api = createFilesApi({ baseUrl: 'https://m.test', token: 'T', fetch: f, uploadRoot: s.up, downloadRoot: s.down });
    const e = await api.upload('ok.txt').catch((x: Error) => x);
    expect((e as Error).message).toContain('filesizeexceeded');
    expect((e as Error).message).not.toContain('text with details');
  });
});
