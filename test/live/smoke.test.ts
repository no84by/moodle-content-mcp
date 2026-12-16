/**
 * Live smoke test against a shadow or SANDBOX Moodle site running local_contentapi.
 *
 * NEVER point this at a real course. Task 14's dry-run on the live site uses a sandbox course the operator
 * names (created for the purpose), set explicitly in MOODLE_SMOKE_COURSE; there is no default.
 *
 * Skipped unless MOODLE_URL, MOODLE_WS_TOKEN and MOODLE_SMOKE_COURSE are all set (MOODLE_ALLOW_INSECURE=true
 * for plain http). Run:
 *   set -a; . ~/.config/moodle-contentapi/shadow.env; set +a; MOODLE_SMOKE_COURSE=<id> \
 *     npx vitest run --config test/live/vitest.live.config.ts
 *
 * The site needs: the course in `writablecourses`, a mask pattern `ZX-[0-9]{4}` in `maskpatterns`, and a
 * redaction `smoke_synthetic` {"pattern":"/ZX-[0-9]{4}/u","replacement":""} in `redactions`.
 *
 * Safety rules:
 *  - It writes ONLY its own synthetic text (constants below) and never writes back text it read: reads pass
 *    through the mask, so a write-back would replace masked spans with the marker for good.
 *  - It only touches fields whose read text contains no `[MASKED]`; otherwise that case is skipped.
 *  - Lang writes are undone by the server (undo_batch). The redact case is OPT-IN (MOODLE_SMOKE_REDACT=1) and for a
 *    SANDBOX course only: a redaction blanks the text of that field's earlier revisions (plugin spec rev 2.8), so the
 *    field's history is destroyed for good. Afterwards it restores the predecessor text with a `replace` write, only
 *    if that text was read without `[MASKED]`; otherwise the field is left redacted and the test says so (ids only).
 *  - No course text, hits or revision rows are put into an assertion or failure message: assertions compare
 *    hashes, counts, booleans and status codes only.
 *  - A course with fewer fields than a case needs runs a reduced set; the case reports how many it used.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { createMoodleClient, type MoodleClient } from '../../src/client/moodle-client.js';
import { CONTENTAPI_TOOLS } from '../../src/contentapi/tools.js';
import { nullLogger } from '../../src/utils/logger.js';

const COURSE = Number(process.env.MOODLE_SMOKE_COURSE);
const connected = !!process.env.MOODLE_URL && !!process.env.MOODLE_WS_TOKEN;
const live = connected && Number.isInteger(COURSE) && COURSE > 0;
if (connected && !live) {
  process.stderr.write('live smoke skipped: set MOODLE_SMOKE_COURSE to the id of a sandbox course (no default; never a real course).\n');
}
const REDACT = process.env.MOODLE_SMOKE_REDACT === '1';
const MARK = '[MASKED]';
const SEED = 'smoke seed text ' ; // synthetic, written instead of any text read from the site
const CODE = 'ZX-4821'; // synthetic, matches the site's mask pattern and the smoke_synthetic redaction
const HEX40 = /^[0-9a-f]{40}$/;

interface Field { component: string; itemtype: string; itemid: number; field: string }
interface MapField { field: string; languages: string[]; hash: string }
interface Row { component: string; itemtype: string; itemid: number; field: string; text: string; hash: string;
  blocks: Array<{ langs: string[]; hash: string }>; files: unknown[]; shared: boolean; languages: string[] }

describe.skipIf(!live)('live smoke (sandbox course)', () => {
  let client: MoodleClient;
  const run = async (name: string, args: unknown): Promise<any> => {
    const tool = CONTENTAPI_TOOLS.find((t) => t.name === name)!;
    const res = await tool.handler(tool.inputSchema.parse(args), { client, logger: nullLogger });
    expect(res.isError === true, `${name} returned a tool error`).toBe(false);
    return JSON.parse(res.content[0]!.text);
  };
  const ref = (f: Field): Field => ({ component: f.component, itemtype: f.itemtype, itemid: f.itemid, field: f.field });
  const read = async (fs: Field[]): Promise<Row[]> => (await run('get_fields', { items: fs.map(ref) })).data;

  // candidates from the course map: every module field of the test course
  const cand: Array<Field & { languages: string[] }> = [];
  let mapOk = false;
  let hashesOk = true;

  beforeAll(async () => {
    client = createMoodleClient({ url: process.env.MOODLE_URL!, token: process.env.MOODLE_WS_TOKEN!, tokensPerSec: 50 });
    const map = await run('get_course_map', { courseid: COURSE });
    mapOk = map.courseid === COURSE && map.sections.length > 0;
    for (const s of map.sections) {
      for (const m of s.modules) {
        for (const f of m.fields as MapField[]) {
          cand.push({ component: m.component, itemtype: m.itemtype, itemid: m.cmid, field: f.field, languages: f.languages });
          if (!HEX40.test(f.hash)) hashesOk = false;
        }
      }
    }
  });

  it('maps the course', () => {
    expect(mapOk).toBe(true);
    expect(hashesOk).toBe(true);
    expect(cand.length > 0, 'the course has at least one module field').toBe(true);
  });

  it('reads up to 20 fields; masks leave no synthetic code', async () => {
    const want = cand.slice(0, 20);
    if (want.length < 20) process.stderr.write(`reduced set: the course has ${want.length} module fields, 20 wanted.\n`);
    const rows = await read(want);
    expect(rows.length).toBe(want.length);
    expect(rows.every((r) => HEX40.test(r.hash))).toBe(true);
    expect(rows.some((r) => new RegExp('ZX-[0-9]{4}').test(r.text))).toBe(false);
  });

  it('lang write on up to 3 unmasked fields, verify, undo, original hashes back', async (ctx) => {
    const withRo = cand.filter((c) => c.languages.includes('ro')).slice(0, 12);
    // prove each target unmasked before writing: a masked block would be replaced for good
    const three = (await read(withRo)).filter((r) => !r.text.includes(MARK)).slice(0, 3);
    if (three.length === 0) { ctx.skip(); return; }
    if (three.length < 3) process.stderr.write(`reduced set: ${three.length} unmasked ro fields, 3 wanted.\n`);
    const before = three;
    const items = before.map((r) => ({
      ...ref(r), mode: 'lang', lang: 'ro', text: 'smoke', reason: 'task-12 live smoke',
      expectedhash: r.blocks.find((b) => b.langs.includes('ro'))!.hash,
    }));
    const w = await run('update_fields', { items, stoponerror: false });
    const batchid: string = w.batchid;
    let undone = false;
    try {
      expect(w.results.every((r: any) => r.status === 'ok') && w.results.length === three.length).toBe(true);
      const mid = await read(three);
      expect(mid.every((r, i) => r.hash !== before[i]!.hash)).toBe(true);
      const u = await run('undo_batch', { batchid, reason: 'task-12 live smoke undo' });
      undone = true;
      expect(u.results.every((r: any) => r.status === 'ok')).toBe(true);
      const after = await read(three);
      expect(after.every((r, i) => r.hash === before[i]!.hash)).toBe(true);
      const revs = (await run('get_revisions', { filter: { batchid } })).data;
      expect(revs.length).toBe(three.length);
      expect(revs.every((r: any) => r.undoneby !== null)).toBe(true);
      const all = (await run('get_revisions', { filter: { courseid: COURSE } })).data;
      expect(all.filter((r: any) => r.reason === 'task-12 live smoke undo').length).toBeGreaterThanOrEqual(three.length);
    } finally {
      if (!undone) await run('undo_batch', { batchid, reason: 'task-12 live smoke cleanup' });
    }
  });

  it('redacts a synthetic code: matches 1, revision redacted, search finds nothing', async (ctx) => {
    if (!REDACT) {
      process.stderr.write('redact case skipped: set MOODLE_SMOKE_REDACT=1 (sandbox course only; it blanks that field\'s revision text).\n');
      ctx.skip();
      return;
    }
    // a plain page body: single language, no files, and unmasked (proved before anything is written)
    const target = (await read(cand.filter((c) => c.component === 'mod_page' && c.field === 'content' && c.languages.length === 0).slice(0, 10)))
      .find((r) => r.files.length === 0 && r.blocks.length === 0 && !r.text.includes(MARK));
    if (!target) { ctx.skip(); return; }
    const original = target.hash;
    const predecessor = target.text; // proven free of [MASKED] above; used only to restore after the case
    let seedOk = false;
    let seedBatch: string | undefined;
    try {
      // the seed is synthetic only
      const seeded = await run('update_fields', {
        items: [{ ...ref(target), mode: 'replace', text: SEED + CODE, expectedhash: original, reason: 'live smoke seed' }],
      });
      seedBatch = seeded.batchid;
      expect(seeded.results[0].status).toBe('ok');
      seedOk = true;
      const [withCode] = await read([target]);
      expect(withCode!.hash === original).toBe(false);
      expect(withCode!.text.includes(MARK)).toBe(true); // the pattern masks the seeded code on read
      expect(withCode!.text.includes(CODE)).toBe(false);

      const redItem = { ...ref(target), mode: 'redact', redaction: 'smoke_synthetic', expectedhash: withCode!.hash, reason: 'live smoke redact' };
      const dry = await run('update_fields', { items: [redItem], dryrun: true });
      expect(dry.results[0].matches).toBe(1);
      expect(dry.results[0].newhash == null).toBe(true); // rev 2.8: a dry run returns no hash
      expect((await read([target]))[0]!.hash === withCode!.hash).toBe(true); // dry run changed nothing

      const red = await run('update_fields', { items: [redItem] });
      expect(red.results[0].status).toBe('ok');
      expect(red.results[0].matches).toBe(1);
      const revs = (await run('get_revisions', { filter: { batchid: red.batchid } })).data;
      expect(revs.length).toBe(1);
      expect(revs[0].redacted).toBe(1);

      const hits = await run('search_text', { courseid: COURSE, needle: CODE });
      expect(hits.total).toBe(0);
      expect(hits.hits.length).toBe(0);
    } finally {
      // best effort and never throws: restore the predecessor text with a replace write
      if (seedOk) {
        try {
          const [cur] = await read([target]);
          const res = await run('update_fields', {
            items: [{ ...ref(target), mode: 'replace', text: predecessor, expectedhash: cur!.hash, reason: 'live smoke restore' }],
          });
          if (res.results[0].status !== 'ok') throw new Error('not ok');
        } catch {
          process.stderr.write(`redact case: field ${target.component}/${target.itemtype}/${target.itemid}/${target.field} could not be restored and is left redacted (seed batch ${String(seedBatch)}).\n`);
        }
      }
    }
  });
});
