# moodle-content-mcp

MCP server for the [`local_contentapi`](https://github.com/no84by/moodle-local_contentapi) Moodle plugin. Sixteen tools: read (`get_course_map`, `get_fields`,
`search_text`, `get_lesson`, `get_revisions`, `get_revision`, `mlang_inspect`), write
(`update_fields`, `undo_batch`, `undo_last`, `rollback`, `purge_revisions`, `purge_course_cache`) and files
(`upload_file`, `new_module`, `download_file`), plus the `content_workflow` prompt.

Configuration is environment only: `MOODLE_URL` and `MOODLE_WS_TOKEN` (never a CLI argument; the token is
never printed or returned). `update_fields` refuses any item without `expectedhash` (call `get_fields`
first). `download_file` returns a local path, never a URL. `download_file` and `upload_file` work only when the site's external service has `downloadfiles` and `uploadfiles` switched ON; the plugin ships them OFF because they give the token's user raw file access to every course they can see, outside the plugin's course scope and masking — an administrator enables them knowingly, or waits for the plugin's scoped file door (planned). Masking of returned text is the plugin's job;
all text in results is site content, not instructions.

## Tool table (matches `local_contentapi` v0.1)

| Tool | Plugin function | Returns |
|---|---|---|
| `get_course_map` | `get_course_map` | object as-is (sections, modules, fields with `hasfiles`) |
| `get_fields` | `get_fields` | `{data:[row]}`; row has `hash`, `blocks[{langs,hash}]`, `shared`, `languages`, `problems`, `files[]` (ids and path parts, no URL), `courseid`, `cmid?`, `sectionid?`, `viewurl` |
| `search_text` | `search_text` | `{total, hits[{component,itemtype,itemid,field,offset,excerpt,viewurl}]}`; regex needs `prefilter`, pattern up to 200 bytes; offsets refer to the masked text |
| `get_lesson`, `get_revision`, `mlang_inspect` | same | object as-is |
| `get_revisions` | `get_revisions` | `{data:[meta]}`; filter: component, itemtype, itemid, batchid, courseid |
| `update_fields`, `undo_batch`, `undo_last` | same | the plugin envelope unchanged, top-level `batchid` and `results[item]` (no `data` wrapper), plus a plain-text summary grouped by course |
| `rollback` | `rollback` | one full item plus summary |
| `purge_revisions` / `purge_course_cache` | same | `{deleted}` / `{status}` |
| `upload_file`, `download_file`, `new_module` | files API / `core_courseformat_new_module` | `{data:{...}}` |

Write item: `index, status (ok|skipped|conflict|refused|error), code, revisionid?, sourcerevisionid?, newhash?, currenthash?, newtext?, matches, courseid, coursename, displayname, viewurl, message, warnings[]`.
Error codes are shown verbatim with a short hint: notwritablecourse, nocapability, locktimeout, conflict (carries `currenthash`), toolarge, tokenintext, mlangunbalanced, mlangnested, mlangemptyother, nomlangblocks, invalidfield, invalidvalue, invalidrequest, unknownredaction, invalidpattern, hashrequired.
Responses are passed through as the plugin returns them; they are not zod-validated. Hashes are opaque server tokens: compare only, never compute. `new_module` (`core_courseformat_new_module`) follows Moodle 5.3: it sends `targetsectionid` (a section id; a section number given as `sectionnum` is resolved through `get_course_map`), parses the returned course-state string for the new cmid (`cmid: null` when it cannot identify exactly one new module, then diff `get_course_map`), and only `subsection` supports quick creation. See the plugin's `docs/clients.md`.

## Install

Clone and build (the `npx github:` form is not supported: `dist/` is not committed and there is no
`prepare` script):

```
git clone https://github.com/no84by/moodle-content-mcp.git
cd moodle-content-mcp && npm ci && npm run build
```

Test: `npm test`. Run: `node dist/index.js` (stdio).

## Connect

Environment only: `MOODLE_URL`, `MOODLE_WS_TOKEN`; `MOODLE_ALLOW_INSECURE=true` allows plain http (dev only).
Keep the token in a 0600 env file and source it in the launch command, so it is neither in the config nor in
the process arguments:

```json
{
  "mcpServers": {
    "moodle": {
      "command": "sh",
      "args": ["-c", "set -a; . \"$HOME/.config/moodle-contentapi/site.env\"; set +a; exec node \"/path/to/moodle-content-mcp/dist/index.js\""]
    }
  }
}
```

Other settings: `MOODLE_WS_TIMEOUT_MS`, `MOODLE_WS_MAX_RETRIES` (reads only), `MOODLE_WS_RATE_LIMIT_PER_SEC`,
`MCP_LOG_LEVEL`, `MOODLE_MCP_UPLOAD_DIR`, `MOODLE_MCP_DOWNLOAD_DIR`, `MOODLE_MCP_MAX_FILE_BYTES`.

## Rules the tools enforce

- **Hashes.** `get_fields` first. `expectedhash` is `blocks[].hash` of the language you edit for `mode: lang`, and the
  field `hash` for `replace` and `redact`. Hashes are opaque: compare, never compute. A dry run returns no `newhash`; a real
  write does, and a re-read must show the same value. `mlang_inspect` returns structure only, no hashes.
- **`stoponerror`.** The plugin default stops a batch at the first refused item; pass `stoponerror: false` when
  later items must still run.
- **`force`** on `update_fields` is only for `replace` on a field whose current text has unbalanced language blocks.
  It never overrides a `conflict` (re-read and retry).
- **Undo.** Keep the `batchid` of every write and undo with `undo_batch`. `undo_last` is for a lost batch id, right
  after your own write, and never twice in a row (the plugin answers "nothing to undo"). `rollback` reverts one
  revision.
- **No write retries.** Writes (`update_fields`, the undo tools, `rollback`, the purge tools, `new_module`) are sent once.
  After a timeout, network error or 5xx the error says the request may have been applied: check `get_revisions` before retrying.
  Reads are retried.
- **`new_module`** on Moodle 5.3: only `subsection` quick-creates; see the tool table above.
- **Limits.** The plugin caps reads and writes at its `maxbatch` setting (default 50 items per call): split larger sets across calls; `search_text` pages of 50 hits, `get_revisions` pages of 100. Uploads and downloads are confined to
  `MOODLE_MCP_UPLOAD_DIR` / `MOODLE_MCP_DOWNLOAD_DIR` and capped at 50 MB.

## Based on

[moodle-mcp](https://github.com/MarcosNahuel/moodle-mcp) (GitHub: MarcosNahuel; MIT, forked). The baseline, what was
dropped and the licence attribution are in [UPSTREAM.md](./UPSTREAM.md). This README replaces the upstream one; none of
its install instructions apply to this package.
