/**
 * Plain-text summary of a write result: per course, then per item.
 * Rows are the plugin's result_format structure; course and item names come
 * from the row itself (courseid, coursename, displayname), no extra calls.
 */
export interface SummaryRow {
  index: number;
  status: string;
  code?: string | null;
  revisionid?: number | null;
  sourcerevisionid?: number | null;
  newhash?: string | null;
  currenthash?: string | null;
  newtext?: string | null;
  matches?: number;
  courseid?: number;
  coursename?: string;
  displayname?: string;
  viewurl?: string;
  message?: string;
  warnings?: string[];
  [k: string]: unknown;
}

/** Short human hint per plugin error code; the code itself is always shown verbatim. */
export const CODE_HINTS: Record<string, string> = {
  notwritablecourse: 'this course is not writable with this account',
  nocapability: 'the account lacks the required capability',
  locktimeout: 'the field is busy; retry shortly',
  conflict: 'the field changed since you read it - call get_fields again, then retry with the new hash',
  toolarge: 'the text is too large',
  tokenintext: 'the text contains something that looks like a token; remove it',
  mlangunbalanced: 'unbalanced language blocks',
  mlangnested: 'nested language blocks are not allowed',
  mlangemptyother: 'a language block would leave the other language empty',
  nomlangblocks: 'the field has no language blocks to edit',
  invalidfield: 'unknown or unwritable field',
  invalidvalue: 'a value is not valid',
  invalidrequest: 'the request is malformed',
  unknownredaction: 'unknown named redaction',
  invalidpattern: 'the pattern is not valid',
  hashrequired: 'expectedhash is required; read the field with get_fields first',
};

/** Never echo anything that looks like a tokenised or pluginfile URL. */
function safeUrl(u: unknown): string | undefined {
  if (typeof u !== 'string' || !u) return undefined;
  return /token=|wstoken|pluginfile\.php/i.test(u) ? undefined : u;
}

export interface SummaryResult {
  batchid?: string;
  results?: SummaryRow[];
  [k: string]: unknown;
}

/** One string applies to every row; an array or record is per row index. */
export type Reasons = string | Record<number, string> | string[] | undefined;

function reasonFor(reasons: Reasons, index: number): string | undefined {
  if (!reasons) return undefined;
  if (typeof reasons === 'string') return reasons;
  return Array.isArray(reasons) ? reasons[index] : reasons[index];
}

export function render(result: SummaryResult, reasons?: Reasons): string {
  try {
    return renderUnsafe(result, reasons);
  } catch {
    return '';
  }
}

function renderUnsafe(result: SummaryResult, reasons?: Reasons): string {
  const raw = Array.isArray(result?.results) ? result.results : [];
  const rows = raw.filter((r): r is SummaryRow => r !== null && typeof r === 'object');
  const groups = new Map<string, SummaryRow[]>();
  for (const r of rows) {
    const key = r.coursename ?? (r.courseid !== undefined ? `Course ${r.courseid}` : 'Course (unknown)');
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  const lines: string[] = [];
  if (result.batchid) lines.push(`Batch ${result.batchid}: ${rows.length} item(s)`);
  for (const [course, list] of groups) {
    lines.push('', course);
    for (const r of list) {
      const name = r.displayname ?? `item ${r.index}`;
      const reason = reasonFor(reasons, r.index);
      const code = r.code ? `${r.code}${CODE_HINTS[r.code] ? ` (${CODE_HINTS[r.code]})` : ''}` : undefined;
      const what =
        [r.message, code ? `code: ${code}` : undefined, reason ? `reason: ${reason}` : undefined]
          .filter(Boolean)
          .join('; ') || '-';
      lines.push(`  ${name} - ${r.status} - ${what}`);
      const view = safeUrl(r.viewurl);
      if (view) lines.push(`    view: ${view}`);
      if (r.revisionid != null) lines.push(`    revision ${r.revisionid}`);
      if (r.sourcerevisionid != null) lines.push(`    undid revision ${r.sourcerevisionid}`);
      if (r.currenthash) lines.push(`    current hash on the site: ${r.currenthash} (information only; re-read with get_fields before retrying)`);
      for (const w of Array.isArray(r.warnings) ? r.warnings : []) lines.push(`    warning: ${w}`);
    }
  }
  return lines.join('\n').trimStart();
}
