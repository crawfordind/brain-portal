/**
 * Building the next note from the last one (pure, imports nothing).
 *
 * When a template has been used before, the new note starts from where the
 * last one left off: unfinished checklist items and table rows that are not
 * done move into the matching section, finished ones are left behind, and
 * placeholder rows they replace are removed. Rules decide all of that; a
 * model only ever writes the one-line "Last time" context under a heading
 * (`insertSectionContext`), and the note works without it.
 *
 * Both notes are markdown here: the caller converts a saved (HTML) note first.
 */

export interface MdSection {
  heading: string;
  key: string;
  /** Index of the heading line, or -1 for text before the first heading. */
  start: number;
  /** Index one past the section's last line. */
  end: number;
}

export interface CarriedTable {
  header: string[];
  rows: string[][];
}

export interface CarriedSection {
  heading: string;
  key: string;
  tasks: string[];
  tables: CarriedTable[];
}

export interface CarryResult {
  content: string;
  /** Open items moved into the new note. */
  carried: number;
  /** Finished items left behind. */
  dropped: number;
  /** Placeholder lines and rows the carried items replaced. */
  replaced: number;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const TASK = /^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/;
const TABLE_LINE = /^\s*\|.*\|\s*$/;
const SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const STATUS_HEADER = /\b(status|state|done|resolved|progress)\b/i;
const DONE_VALUE =
  /\b(done|complete|completed|closed|resolved|fixed|finished|cancell?ed|n\/a|no longer needed)\b|✅|✔|☑/i;
const OPEN_SINCE = /\s*_?\(open since [^)]*\)_?\s*$/i;

/** A heading's identity across notes: case, numbering and punctuation do not count. */
export function sectionKey(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/\\/g, "")
    .replace(/^\s*(?:\d+|[a-z]|[ivx]+)[.):]\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Italic hints, ellipses and empty cells: what a template puts there for you to type over. */
export function isFiller(text: string): boolean {
  const t = text.replace(OPEN_SINCE, "").trim();
  if (!t || /^[._…\-–—\s]*$/.test(t)) return true;
  // One italic span and nothing else: "_Owner · task · due date_".
  return /^(?:_[^_]+_|\*[^*]+\*)$/.test(t);
}

export function splitSections(md: string): { lines: string[]; sections: MdSection[] } {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const sections: MdSection[] = [];
  let fenced = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) return;
    const m = HEADING.exec(line);
    if (!m) return;
    if (sections.length) sections[sections.length - 1].end = i;
    else if (i > 0) sections.push({ heading: "", key: "", start: -1, end: i });
    sections.push({ heading: m[2], key: sectionKey(m[2]), start: i, end: lines.length });
  });
  if (!sections.length) sections.push({ heading: "", key: "", start: -1, end: lines.length });
  return { lines, sections };
}

function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split(/(?<!\\)\|/).map((c) => c.trim());
}

const headerKey = (header: string[]) => header.map((h) => sectionKey(h)).join("|");

interface TableSpan {
  start: number;
  end: number;
  header: string[];
  rows: Array<{ index: number; cells: string[] }>;
}

function tablesIn(lines: string[], from: number, to: number): TableSpan[] {
  const out: TableSpan[] = [];
  for (let i = from; i < to - 1; i++) {
    if (!TABLE_LINE.test(lines[i]) || !SEPARATOR.test(lines[i + 1])) continue;
    const span: TableSpan = { start: i, end: i + 2, header: cells(lines[i]), rows: [] };
    let j = i + 2;
    while (j < to && TABLE_LINE.test(lines[j])) {
      span.rows.push({ index: j, cells: cells(lines[j]) });
      j++;
    }
    span.end = j;
    out.push(span);
    i = j - 1;
  }
  return out;
}

function rowIsFiller(row: string[]): boolean {
  return row.every((c) => isFiller(c));
}

/**
 * What is still open in a note, section by section. A checklist item is open
 * until ticked; a table row is open while it has a status column whose value
 * is not a finished word. Tables without a status column (attendees, figures)
 * are not work and are never carried.
 */
export function openItems(md: string): { sections: CarriedSection[]; dropped: number } {
  const { lines, sections } = splitSections(md);
  const result: CarriedSection[] = [];
  let dropped = 0;
  for (const s of sections) {
    const from = s.start + 1;
    const tasks: string[] = [];
    for (let i = from; i < s.end; i++) {
      const m = TASK.exec(lines[i]);
      if (!m || m[1].length > 0 || isFiller(m[3])) continue;
      if (m[2] === " ") tasks.push(m[3].trim());
      else dropped++;
    }
    const tables: CarriedTable[] = [];
    for (const t of tablesIn(lines, from, s.end)) {
      const status = t.header.findIndex((h) => STATUS_HEADER.test(h));
      if (status < 0) continue;
      const rows: string[][] = [];
      for (const r of t.rows) {
        if (rowIsFiller(r.cells)) continue;
        if (DONE_VALUE.test(r.cells[status] ?? "")) dropped++;
        else rows.push(r.cells);
      }
      if (rows.length) tables.push({ header: t.header, rows });
    }
    if (tasks.length || tables.length) result.push({ heading: s.heading, key: s.key, tasks, tables });
  }
  return { sections: result, dropped };
}

/** "last week s action items" follows up "action items"; keys are letters, digits and spaces only. */
export function isFollowUpOf(key: string, of: string): boolean {
  return new RegExp(`^(?:last|previous|prior|open|outstanding|carried over)\\b.*\\b${of}$`).test(key);
}

const norm = (t: string) => sectionKey(t.replace(OPEN_SINCE, ""));

function withSince(text: string, since: string | null): string {
  if (!since || OPEN_SINCE.test(text)) return text;
  return `${text} _(open since ${since})_`;
}

const row = (c: string[]) => `| ${c.join(" | ")} |`;

/**
 * Put the previous note's open items into the new note. Items go to the
 * section with the same heading (numbering and case ignored); a checklist's
 * placeholder items and a table's placeholder rows make way for them. Items
 * whose section no longer exists are kept under "Carried over" at the end,
 * so nothing open is ever lost by renaming a heading.
 */
export function carryForward(
  previousMd: string,
  nextMd: string,
  options: { since?: string | null } = {}
): CarryResult {
  const since = options.since ?? null;
  const { sections: open, dropped } = openItems(previousMd);
  const { lines, sections } = splitSections(nextMd);
  let carried = 0;
  let replaced = 0;

  // Edits are collected per line and applied bottom-up, so indices stay valid.
  const removals = new Set<number>();
  const insertAfter = new Map<number, string[]>();
  const add = (at: number, text: string[]) => insertAfter.set(at, [...(insertAfter.get(at) ?? []), ...text]);
  const orphans: CarriedSection[] = [];

  for (const prev of open) {
    // "Action items" left open land in "Last week's action items" when the
    // note has one: that is the section whose job is going through them.
    const followUp = prev.key
      ? sections.find((s) => s.start >= 0 && s.key !== prev.key && isFollowUpOf(s.key, prev.key))
      : undefined;
    const target = followUp ?? sections.find((s) => s.start >= 0 && s.key === prev.key);
    if (!target) {
      orphans.push(prev);
      continue;
    }
    const from = target.start + 1;
    let lastContent = target.start;
    for (let i = from; i < target.end; i++) if (lines[i].trim()) lastContent = i;

    if (prev.tasks.length) {
      const existing = new Set<string>();
      let anchor = -1;
      for (let i = from; i < target.end; i++) {
        const m = TASK.exec(lines[i]);
        if (!m || m[1].length > 0) continue;
        if (isFiller(m[3])) {
          removals.add(i);
          replaced++;
        } else existing.add(norm(m[3]));
        anchor = i;
      }
      const fresh = prev.tasks.filter((t) => !existing.has(norm(t)));
      carried += fresh.length;
      const text = fresh.map((t) => `- [ ] ${withSince(t, since)}`);
      if (anchor >= 0) add(anchor, text);
      else if (text.length) add(lastContent, ["", ...text]);
    }

    const here = tablesIn(lines, from, target.end);
    for (const table of prev.tables) {
      const match = here.find((t) => headerKey(t.header) === headerKey(table.header));
      const status = table.header.findIndex((h) => STATUS_HEADER.test(h));
      if (match) {
        const existing = new Set(match.rows.filter((r) => !rowIsFiller(r.cells)).map((r) => norm(r.cells[0] ?? "")));
        for (const r of match.rows) {
          if (rowIsFiller(r.cells)) {
            removals.add(r.index);
            replaced++;
          }
        }
        const fresh = table.rows.filter((r) => !existing.has(norm(r[0] ?? "")));
        carried += fresh.length;
        add(match.end - 1, fresh.map((r) => row(r.map((c, i) => (i === status ? withSince(c, since) : c)))));
      } else {
        carried += table.rows.length;
        add(lastContent, ["", row(table.header), row(table.header.map(() => "---")), ...table.rows.map(row)]);
      }
    }
  }

  const out: string[] = [];
  lines.forEach((line, i) => {
    if (!removals.has(i)) out.push(line);
    const extra = insertAfter.get(i);
    if (extra) out.push(...extra);
  });

  if (orphans.length) {
    while (out.length && !out[out.length - 1].trim()) out.pop();
    out.push("", "## Carried over", "_Still open from last time, under headings this note no longer has._");
    for (const o of orphans) {
      if (o.heading) out.push("", `### ${o.heading}`);
      out.push("");
      for (const t of o.tasks) out.push(`- [ ] ${withSince(t, since)}`);
      carried += o.tasks.length;
      for (const t of o.tables) {
        if (o.tasks.length) out.push("");
        out.push(row(t.header), row(t.header.map(() => "---")), ...t.rows.map(row));
        carried += t.rows.length;
      }
    }
    out.push("");
  }

  return { content: out.join("\n"), carried, dropped, replaced };
}

/**
 * The sections of a note worth summarising: those with something written
 * beyond the template's own hints. Returned as heading + text.
 */
export function writtenSections(md: string): Array<{ heading: string; key: string; text: string }> {
  const { lines, sections } = splitSections(md);
  const out: Array<{ heading: string; key: string; text: string }> = [];
  for (const s of sections) {
    if (s.start < 0) continue;
    const body = lines.slice(s.start + 1, s.end);
    const real = body.filter((l) => {
      const t = l.trim();
      if (!t || SEPARATOR.test(t) || /^>\s*\*\*Last time/i.test(t)) return false;
      const task = TASK.exec(l);
      if (task) return !isFiller(task[3]);
      if (TABLE_LINE.test(l)) return !rowIsFiller(cells(l));
      return !isFiller(t.replace(/^[-*+]\s+|^\d+[.)]\s+/, ""));
    });
    if (real.length) out.push({ heading: s.heading, key: s.key, text: body.join("\n").trim() });
  }
  return out;
}

/**
 * Put one line of context under each heading that has one, as a quote, so it
 * reads as background rather than as this week's notes. A section that
 * already starts with a "Last time" line keeps it.
 */
export function insertSectionContext(md: string, contexts: Map<string, string>): { content: string; added: number } {
  if (!contexts.size) return { content: md, added: 0 };
  const { lines, sections } = splitSections(md);
  const out: string[] = [];
  let added = 0;
  const at = new Map<number, string>();
  for (const s of sections) {
    const text = contexts.get(s.key)?.replace(/\s+/g, " ").trim();
    if (s.start < 0 || !text) continue;
    const next = lines.slice(s.start + 1, s.end).find((l) => l.trim());
    if (next && /^>\s*\*\*Last time/i.test(next.trim())) continue;
    at.set(s.start, text);
  }
  lines.forEach((line, i) => {
    out.push(line);
    const text = at.get(i);
    if (text) {
      out.push(`> **Last time:** ${text}`, "");
      added++;
    }
  });
  return { content: out.join("\n"), added };
}
