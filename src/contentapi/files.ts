import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { redactToken } from '../client/moodle-client.js';

export interface FilesApi {
  /** Upload a local file to the user's draft area. */
  upload(path: string): Promise<{ draftitemid: number; filename: string }>;
  /** Download a pluginfile path into destdir; returns the local path only. */
  download(filepath: string, filename: string, destdir: string): Promise<string>;
}

export interface FilesApiOptions {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  /** Only files under this directory can be uploaded. Env MOODLE_MCP_UPLOAD_DIR. */
  uploadRoot?: string;
  /** Downloads are only written under this directory. Env MOODLE_MCP_DOWNLOAD_DIR. */
  downloadRoot?: string;
  /** Size cap for uploads and downloads. Env MOODLE_MCP_MAX_FILE_BYTES, default 50 MB. */
  maxBytes?: number;
  timeoutMs?: number;
}

const DEFAULT_BASE = join(homedir(), '.local', 'share', 'moodle-content-mcp');

function within(root: string, p: string): boolean {
  return p === root || p.startsWith(root + sep);
}

/** Realpath of the nearest existing ancestor of p, joined with the missing tail. */
async function realish(p: string): Promise<string> {
  const tail: string[] = [];
  let cur = resolve(p);
  for (;;) {
    try {
      return join(await realpath(cur), ...tail.reverse());
    } catch {
      tail.push(basename(cur));
      const up = dirname(cur);
      if (up === cur) throw new Error('path cannot be resolved');
      cur = up;
    }
  }
}

export function createFilesApi(opts: FilesApiOptions): FilesApi {
  const base = opts.baseUrl.replace(/\/+$/, '');
  const fetchFn = opts.fetch ?? fetch;
  const uploadRoot = opts.uploadRoot ?? process.env.MOODLE_MCP_UPLOAD_DIR ?? join(DEFAULT_BASE, 'uploads');
  const downloadRoot = opts.downloadRoot ?? process.env.MOODLE_MCP_DOWNLOAD_DIR ?? join(DEFAULT_BASE, 'downloads');
  const maxBytes = opts.maxBytes ?? (Number(process.env.MOODLE_MCP_MAX_FILE_BYTES) || 50 * 1024 * 1024);
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const tooBig = () => new Error(`file refused: larger than the ${maxBytes} byte limit (MOODLE_MCP_MAX_FILE_BYTES).`);
  const clean = (m: string): string => redactToken(m, opts.token);

  return {
    async upload(path) {
      let root: string;
      let real: string;
      try {
        root = await realpath(uploadRoot);
        real = await realpath(resolve(root, path));
      } catch {
        throw new Error(`upload refused: file not found under the upload directory (${uploadRoot}). The user must place files there first.`);
      }
      if (!within(root, real) || real === root) {
        throw new Error('upload refused: the file is outside the upload directory. The user must place files there first.');
      }
      const rel = relative(root, real);
      if (rel.split(sep).some((seg) => seg.startsWith('.'))) {
        throw new Error('upload refused: hidden files and directories are not allowed.');
      }
      const st = await lstat(resolve(root, path));
      const st2 = await lstat(real);
      if (st.isSymbolicLink() || !st2.isFile()) {
        throw new Error('upload refused: only regular files (not symlinks) can be uploaded.');
      }
      if (st2.size > maxBytes) throw tooBig();
      const bytes = await readFile(real);
      const filename = basename(real);
      const form = new FormData();
      form.set('token', opts.token);
      form.set('filearea', 'draft');
      form.set('itemid', '0');
      form.set('file_1', new Blob([bytes]), filename);
      let res: Response;
      try {
        res = await fetchFn(`${base}/webservice/upload.php`, { method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        throw new Error(clean(`upload failed: ${(e as Error).message}`));
      }
      if (!res.ok) throw new Error(`upload failed: HTTP ${res.status}`);
      const json = (await res.json().catch(() => null)) as unknown;
      const err = json as { error?: unknown; errorcode?: unknown } | null;
      if (err && !Array.isArray(err) && typeof err === 'object' && (err.error !== undefined || err.errorcode !== undefined)) {
        throw new Error(`upload failed: the site refused the file (errorcode ${String(err.errorcode ?? 'unknown').replace(/[^\w.-]/g, '_')})`);
      }
      if (!Array.isArray(json) || json.length === 0 || typeof json[0]?.itemid !== 'number') {
        throw new Error('upload failed: unexpected response from the site');
      }
      return { draftitemid: json[0].itemid as number, filename: String(json[0].filename ?? filename) };
    },

    async download(filepath, filename, destdir) {
      await mkdir(downloadRoot, { recursive: true });
      const root = await realpath(downloadRoot);
      const dir = await realish(resolve(root, destdir));
      if (!within(root, dir)) {
        throw new Error('download refused: destdir is outside the download directory.');
      }
      const safe = basename(filename).replace(/[^\w.\- ]/g, '_');
      if (!safe || safe.startsWith('.')) {
        throw new Error('download refused: file name is empty or hidden.');
      }
      const path = filepath.startsWith('/') ? filepath : `/${filepath}`;
      const url = `${base}/webservice/pluginfile.php${path}?token=${encodeURIComponent(opts.token)}`;
      let res: Response;
      try {
        res = await fetchFn(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        throw new Error(clean(`download failed: ${(e as Error).message}`));
      }
      if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
      const declared = Number(res.headers.get('content-length') ?? 0);
      if (declared > maxBytes) throw tooBig();
      let body: Buffer;
      try {
        const chunks: Buffer[] = [];
        let total = 0;
        const reader = res.body?.getReader();
        if (reader) {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > maxBytes) { await reader.cancel(); throw tooBig(); }
            chunks.push(Buffer.from(value));
          }
        }
        body = Buffer.concat(chunks);
      } catch (e) {
        throw new Error(clean((e as Error).message));
      }
      await mkdir(dir, { recursive: true });
      if (!within(root, await realpath(dir))) {
        throw new Error('download refused: destdir is outside the download directory.');
      }
      const target = join(dir, safe);
      let fh;
      try {
        fh = await open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === 'EEXIST') throw new Error('download refused: the target file already exists.');
        throw new Error(`download refused: cannot create the target file (${code ?? 'error'}).`);
      }
      try {
        await fh.writeFile(body);
      } finally {
        await fh.close();
      }
      return target;
    },
  };
}
