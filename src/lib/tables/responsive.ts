/**
 * Tables that read on a phone.
 *
 * A note's table, a chat answer's table and a shared page's table were all
 * drawn as a plain grid. On a phone a five-column table squeezes every cell to
 * a word or two per line, which is unreadable. The fix needs no choice from
 * the user: when a table's container is narrow, each row becomes a small card,
 * its first cell as the card's heading and every other cell indented beneath
 * it with its column name beside it. The CSS is in `src/styles/tables.css`
 * (a container query, so a chat bubble on a desktop also stacks).
 *
 * What this module does is the part CSS cannot: give every body cell the name
 * of its column (`data-label`), and decide which tables should stack at all.
 *
 *   - A table stacks only when it has a header row (or the labels would be
 *     missing) and at least `STACK_MIN_COLUMNS` columns. Two columns already
 *     fit a phone, and stacking them would only make them longer.
 *   - `colspan` advances the column index, so a merged cell does not shift
 *     every label after it.
 *
 * Imports nothing, so the editor, the browser renderers and the server
 * (shared pages) all run the same rules. Regex-based on purpose: it runs on
 * the server, where there is no DOM, like `src/lib/lenses/blocks.ts`.
 */

/** Fewer columns than this fit a phone as they are. */
export const STACK_MIN_COLUMNS = 3;

/** On the table (or the editor's table wrapper): this one may stack. */
export const STACK_CLASS = "bp-table-stack";
/** On the header row: hidden once stacked, since every cell carries its label. */
export const HEAD_ROW_CLASS = "bp-table-head";
/** On any element holding rendered tables: the container the query measures. */
export const ADAPT_CLASS = "bp-tables-adapt";

export interface TableCellInfo {
  text: string;
  header: boolean;
  colspan?: number;
}

export interface TablePlan {
  /** Whether the table should become cards on a narrow screen. */
  stack: boolean;
  /** Index of the header row, or -1. */
  headerRow: number;
  /** Column names by column index. */
  labels: string[];
  /** Number of columns, counting colspans. */
  columns: number;
}

function cleanLabel(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Decide how a table behaves when narrow, from its rows' cells. */
export function planTable(rows: TableCellInfo[][]): TablePlan {
  const columns = rows.reduce(
    (max, cells) => Math.max(max, cells.reduce((n, c) => n + Math.max(1, c.colspan ?? 1), 0)),
    0
  );

  // A header row is the first row, made only of header cells.
  const first = rows[0];
  const headerRow = first && first.length > 0 && first.every((c) => c.header) ? 0 : -1;

  const labels: string[] = [];
  if (headerRow === 0) {
    let col = 0;
    for (const cell of first) {
      const span = Math.max(1, cell.colspan ?? 1);
      for (let i = 0; i < span; i++) labels[col + i] = cleanLabel(cell.text);
      col += span;
    }
  }

  const named = labels.filter(Boolean).length;
  const stack = headerRow === 0 && rows.length > 1 && columns >= STACK_MIN_COLUMNS && named > 0;
  return { stack, headerRow, labels, columns };
}

/** The label for each cell of a body row, by position, honouring colspan. */
export function labelsForRow(cells: Array<{ colspan?: number }>, labels: string[]): string[] {
  const out: string[] = [];
  let col = 0;
  for (const cell of cells) {
    out.push(labels[col] ?? "");
    col += Math.max(1, cell.colspan ?? 1);
  }
  return out;
}

// ─── HTML ──────────────────────────────────────────────

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&nbsp;": " ",
};

function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/g, (m) => ENTITIES[m] ?? m);
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Add a class to an opening tag, keeping any it already has. */
export function addClassToTag(openTag: string, cls: string): string {
  const quoted = openTag.match(/\sclass\s*=\s*(["'])(.*?)\1/i);
  if (quoted) {
    const existing = quoted[2].split(/\s+/);
    if (existing.includes(cls)) return openTag;
    return openTag.replace(quoted[0], ` class=${quoted[1]}${[quoted[2], cls].filter(Boolean).join(" ")}${quoted[1]}`);
  }
  return openTag.replace(/\s*(\/?)>$/, ` class="${cls}"$1>`);
}

function setAttr(openTag: string, name: string, value: string): string {
  const without = openTag.replace(new RegExp(`\\s${name}\\s*=\\s*(["']).*?\\1`, "i"), "");
  return without.replace(/\s*(\/?)>$/, ` ${name}="${escapeAttr(value)}"$1>`);
}

function colspanOf(attrs: string): number {
  const m = attrs.match(/\bcolspan\s*=\s*["']?(\d+)/i);
  const n = m ? parseInt(m[1], 10) : 1;
  return Number.isFinite(n) && n > 0 ? n : 1;
}

const TABLE_RE = /(<table\b[^>]*>)([\s\S]*?)(<\/table>)/gi;
const ROW_RE = /(<tr\b[^>]*>)([\s\S]*?)(<\/tr>)/gi;
const CELL_RE = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;

/**
 * Mark up every table in a piece of HTML so it can stack on a narrow screen:
 * a class on tables that should, a class on their header row, and each body
 * cell's column name in `data-label`.
 *
 * Run it *after* sanitising: the sanitiser strips `data-*` attributes. The
 * labels it writes are escaped attribute text taken from header cells.
 */
export function labelHtmlTables(html: string): string {
  if (!html || !/<table\b/i.test(html)) return html;

  return html.replace(TABLE_RE, (_whole, open: string, inner: string, close: string) => {
    const rows: Array<{ cells: Array<{ tag: string; attrs: string; body: string }> }> = [];
    for (const r of inner.matchAll(ROW_RE)) {
      const cells: Array<{ tag: string; attrs: string; body: string }> = [];
      for (const c of r[2].matchAll(CELL_RE)) {
        cells.push({ tag: c[1].toLowerCase(), attrs: c[2], body: c[3] });
      }
      rows.push({ cells });
    }

    const plan = planTable(
      rows.map((r) =>
        r.cells.map((c) => ({ text: htmlToText(c.body), header: c.tag === "th", colspan: colspanOf(c.attrs) }))
      )
    );
    if (!plan.stack) return `${open}${inner}${close}`;

    let rowIndex = 0;
    const labelled = inner.replace(ROW_RE, (_r, rowOpen: string, rowInner: string, rowClose: string) => {
      const index = rowIndex++;
      if (index === plan.headerRow) return `${addClassToTag(rowOpen, HEAD_ROW_CLASS)}${rowInner}${rowClose}`;

      const spans: Array<{ colspan: number }> = [];
      for (const c of rowInner.matchAll(CELL_RE)) spans.push({ colspan: colspanOf(c[2]) });
      const labels = labelsForRow(spans, plan.labels);

      let cellIndex = 0;
      const cells = rowInner.replace(/<(td|th)\b[^>]*>/gi, (cellOpen) => {
        const label = labels[cellIndex++] ?? "";
        return label ? setAttr(cellOpen, "data-label", label) : cellOpen;
      });
      return `${rowOpen}${cells}${rowClose}`;
    });

    return `${addClassToTag(open, STACK_CLASS)}${labelled}${close}`;
  });
}
