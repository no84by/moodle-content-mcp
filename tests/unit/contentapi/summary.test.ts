import { describe, it, expect } from 'vitest';
import { render } from '../../../src/contentapi/summary.js';

describe('summary', () => {
  it('summary groups by course and lists view urls', () => {
    const out = render(
      {
        batchid: 'b1',
        results: [
          { index: 0, status: 'ok', revisionid: 11, viewurl: 'https://m.test/mod/page/view.php?id=1', message: 'replaced 2', courseid: 5, coursename: 'Course A', displayname: 'Page One' },
          { index: 1, status: 'ok', revisionid: 12, viewurl: 'https://m.test/mod/page/view.php?id=2', message: 'replaced 1', courseid: 6, coursename: 'Course B', displayname: 'Page Two' },
          { index: 2, status: 'conflict', viewurl: 'https://m.test/mod/page/view.php?id=3', message: 'hash changed', courseid: 5, coursename: 'Course A', displayname: 'Page Three' },
        ],
      },
      { 0: 'fix typo' },
    );
    const a = out.indexOf('Course A');
    const b = out.indexOf('Course B');
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBeGreaterThan(a);
    expect(out.indexOf('Page Three')).toBeLessThan(b); // grouped under A
    for (const u of ['id=1', 'id=2', 'id=3']) expect(out).toContain(u);
    expect(out).toContain('revision 11');
    expect(out).toContain('conflict');
    expect(out).toContain('fix typo');
    expect(out).not.toContain('|');
  });
});

describe('summary robustness and plugin row shape', () => {
  it('reads courseid/coursename/displayname/viewurl exactly as the plugin returns them', () => {
    const out = render({
      batchid: 'b9',
      results: [
        { index: 0, status: 'ok', revisionid: 3, message: 'm', viewurl: 'https://m.test/v?id=9', courseid: 4, coursename: 'Course Z', displayname: 'Intro page' },
      ],
    });
    expect(out).toContain('Course Z');
    expect(out).toContain('Intro page');
    expect(out).toContain('id=9');
  });
  it('skips null and non-object rows without throwing', () => {
    const bad = { batchid: 'b', results: [null, 5, 'x', { index: 1, status: 'ok' }] } as never;
    expect(() => render(bad)).not.toThrow();
    expect(render(bad)).toContain('ok');
    expect(() => render(null as never)).not.toThrow();
  });
});

describe('summary reasons and text (m8)', () => {
  it('a single reason string shows on every row', () => {
    const out = render({ batchid: 'b', results: [
      { index: 0, status: 'ok', displayname: 'A', courseid: 1 },
      { index: 1, status: 'ok', displayname: 'B', courseid: 1 },
    ] }, 'because');
    expect(out.match(/reason: because/g)?.length).toBe(2);
  });
  it('newtext and text never appear in the summary', () => {
    const SENTINEL = 'SENTINEL-TEXT-9f3a';
    const out = render({ results: [{ index: 0, status: 'ok', displayname: 'A', courseid: 1, newtext: SENTINEL, text: SENTINEL, oldtext: SENTINEL }] });
    expect(out).not.toContain(SENTINEL);
  });
});
