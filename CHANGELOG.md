# Changelog

All notable changes to `moodle-content-mcp`, a fork of [moodle-mcp](https://github.com/MarcosNahuel/moodle-mcp)
(MIT) that talks to the `local_contentapi` Moodle plugin. The upstream history before the fork (wrapper 0.5.x and its
own plugin) is in the upstream repository. Follows [Keep a Changelog](https://keepachangelog.com/).

## [0.1.0] - 2026-10-27

Git tag `contentapi-v0.1.0` (the plain `vX.Y.Z` tags in this repository belong to the upstream project and stay untouched).

### Added
- Sixteen tools for `local_contentapi` v0.1: `get_course_map`, `get_fields`, `search_text`, `get_lesson`,
  `get_revisions`, `get_revision`, `mlang_inspect`, `update_fields`, `undo_batch`, `undo_last`, `rollback`,
  `purge_revisions`, `purge_course_cache`, `upload_file`, `new_module`, `download_file`; the `content_workflow` prompt.
- File handling: uploads and downloads confined to a root directory (realpath, no symlinks, no hidden files),
  50 MB size cap, no redirects, the token is added inside the files API and never returned.
- `update_fields`, `undo_batch`, `undo_last` and `rollback` return the plugin envelope unchanged (top-level
  `batchid`/`results`) plus a plain-text summary grouped by course; error codes get a short hint; URLs carrying
  `token=`, `wstoken` or `pluginfile.php` are never echoed. Lists come wrapped (`get_fields`, `get_revisions` -> `{data:[...]}`).
- `new_module` for Moodle 5.3: sends `targetsectionid` (accepts `sectionid`, or `sectionnum` resolved via
  `get_course_map`; optional `targetcmid`), parses the new cmid from the returned course state (`cmid: null` when
  ambiguous). Only `subsection` quick-creates.
- Tool descriptions state the hash rule (lang write = `blocks[].hash`, replace = field hash) and `stoponerror:false`;
  schema fields carry descriptions (`mode`, `lang`, `createother`, `redaction`, `draftitemid`, `expectedhash`, `force`, `filter`).
- Tests for tool round trips, summaries, files, file paths per area, prompt text and the client; live smoke test
  (`test/live`, opt-in, needs `MOODLE_SMOKE_COURSE`).

### Changed
- Trimmed from upstream: the 40 Spanish tools, the companion plugin and their dependencies (see UPSTREAM.md).
- Writes are never retried (a lost response must not repeat an undo or a module creation); the error says the request
  may have been applied. Reads keep the retry.
- `download_file` leaves out the itemid segment for `mod_*/intro` and `course/summary|overviewfiles`, as Moodle's pluginfile callbacks expect.
- Moodle `debuginfo` is no longer passed to tool responses (it can carry SQL parameters).
- `content_workflow` follows the plugin's rules: map, get_fields, mlang_inspect, dry run with the right hash, re-read, undo by batch id.
- CI runs install, typecheck, unit tests and build only. It never publishes; tags do not release.
- README holds only this fork's content. Install is clone-and-build.
- `download_file`: `destdir` is optional (default: the download directory); `destdir` and the file name are validated before the fetch; a failure to create the target file is reported with its error code, not as "already exists".
- `upload_file`: an `upload.php` error object is reported by `errorcode`.
- Invalid tool arguments are logged as error kind plus issue paths, never the received values.
- `undo_batch`/`undo_last` summaries show the reason on every row.

### Removed
- Upstream README, `examples/`, `NOTES.md`, `CHECKLIST.md`, the integration job and the npm publish job.

### Notes
- No module-delete tool exists (the list stays at 16); a created subsection is removed with `core_course_delete_modules` outside the server.
- No client-side hashing exists; hashes are compared only.
