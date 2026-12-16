/** File row as returned by local_contentapi_get_fields (no URL by design). */
export interface FileRow {
  fileid: number;
  filename: string;
  filesize?: number;
  mimetype?: string;
  filepath: string;
  contextid: number;
  component: string;
  filearea: string;
  itemid: number;
}

/**
 * Areas the plugin reports in files[] and how Moodle's pluginfile callbacks
 * (lib/filelib.php file_pluginfile, mod/<m>/lib.php <m>_pluginfile, 5.3) read
 * the path after the filearea:
 *
 *   component   filearea            itemid segment  source
 *   mod_*       intro               NONE (item 0)   file_pluginfile, generic mod intro
 *   course      summary             NONE (item 0)   file_pluginfile
 *   course      overviewfiles       NONE (item 0)   file_pluginfile
 *   course      section             section id      file_pluginfile (array_shift = sectionid)
 *   mod_page    content             revision (any)  page_pluginfile (first arg is dropped)
 *   mod_lesson  page_contents       page id         lesson_pluginfile
 *   mod_lesson  page_answers|_responses  answer id  lesson_pluginfile
 *   mod_assign  activityattachment  itemid (0)      assign_pluginfile
 *
 * Every area not listed keeps the itemid segment (the Moodle default).
 */
export function hasItemidSegment(f: Pick<FileRow, 'component' | 'filearea'>): boolean {
  if (f.component.startsWith('mod_') && f.filearea === 'intro') return false;
  if (f.component === 'course' && (f.filearea === 'summary' || f.filearea === 'overviewfiles')) return false;
  return true;
}

/**
 * pluginfile path (without host or token) built from the row's own fields:
 * /contextid/component/filearea/[itemid/]<filepath segments>/filename
 * (the itemid segment is left out for the areas hasItemidSegment() lists).
 * The token is added inside the files API at request time and never leaves it.
 */
export function downloadPath(f: FileRow): string {
  const dirs = String(f.filepath ?? '/').split('/').filter(Boolean);
  for (const seg of [...dirs, f.filename]) {
    if (seg === '..' || seg === '.' || seg.includes('\\')) throw new Error('download refused: unsafe path segment in file record.');
  }
  if (!f.filename || String(f.filename).includes('/')) throw new Error('download refused: unsafe file name in file record.');
  const head = hasItemidSegment(f)
    ? [f.contextid, f.component, f.filearea, f.itemid]
    : [f.contextid, f.component, f.filearea];
  const segs = [...head, ...dirs, f.filename];
  return '/' + segs.map((x) => encodeURIComponent(String(x))).join('/');
}
