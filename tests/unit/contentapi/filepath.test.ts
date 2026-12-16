import { describe, it, expect } from 'vitest';
import { downloadPath, type FileRow } from '../../../src/contentapi/filepath.js';

const row = (component: string, filearea: string, itemid: number, filepath = '/'): FileRow => ({
  fileid: 1, filename: 'a b.png', filepath, contextid: 5, component, filearea, itemid,
});

describe('downloadPath per file area (Moodle 5.3 pluginfile rules)', () => {
  const cases: Array<[string, FileRow, string]> = [
    ['activity intro: no itemid', row('mod_label', 'intro', 0), '/5/mod_label/intro/a%20b.png'],
    ['url intro: no itemid', row('mod_url', 'intro', 0), '/5/mod_url/intro/a%20b.png'],
    ['assign intro: no itemid', row('mod_assign', 'intro', 0), '/5/mod_assign/intro/a%20b.png'],
    ['intro with subfolder', row('mod_quiz', 'intro', 0, '/sub/'), '/5/mod_quiz/intro/sub/a%20b.png'],
    ['course summary: no itemid', row('course', 'summary', 0), '/5/course/summary/a%20b.png'],
    ['course overviewfiles: no itemid', row('course', 'overviewfiles', 0), '/5/course/overviewfiles/a%20b.png'],
    ['course section: section id', row('course', 'section', 77), '/5/course/section/77/a%20b.png'],
    ['page content: itemid 0', row('mod_page', 'content', 0), '/5/mod_page/content/0/a%20b.png'],
    ['page content with subfolder', row('mod_page', 'content', 0, '/sub/'), '/5/mod_page/content/0/sub/a%20b.png'],
    ['lesson page contents: page id', row('mod_lesson', 'page_contents', 12), '/5/mod_lesson/page_contents/12/a%20b.png'],
    ['lesson page answers: answer id', row('mod_lesson', 'page_answers', 13), '/5/mod_lesson/page_answers/13/a%20b.png'],
    ['assign activityattachment: itemid', row('mod_assign', 'activityattachment', 0), '/5/mod_assign/activityattachment/0/a%20b.png'],
  ];
  for (const [name, f, expected] of cases) it(name, () => expect(downloadPath(f)).toBe(expected));
});
