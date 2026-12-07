/**
 * The template engine: turns a template into a note's title and body.
 *
 * Pure (no I/O, no clock of its own), so the browser's live preview, the API
 * route that creates the note and the MCP tool all produce exactly the same
 * note from the same inputs. Unit-tested.
 *
 * Syntax, all inside double braces:
 *
 *   {{date}}            December 7, 2026 (the writer's day, in their zone)
 *   {{date:iso}}        2026-12-07
 *   {{date:short}}      Dec 7
 *   {{date+7}}          a week from today (any whole number of days, + or -)
 *   {{weekday}}         Monday
 *   {{time}}            9:05 AM
 *   {{week}}            49 (ISO week number)
 *   {{week_start}}      the Monday of this week
 *   {{month}} {{year}}  December, 2026
 *   {{project}}         the project the note is filed under
 *   {{ask:Attendees}}   a blank the person fills in; same label, same answer
 *   {{ask:Room|Main}}   ... with a suggested answer
 *
 * Anything else in braces is left exactly as written, so a template can talk
 * about `{{this}}` without it vanishing.
 *
 * Bodies are markdown or HTML. Answers typed into an HTML body are escaped;
 * the person's own text should never become markup by accident.
 */

import type { NoteTemplate, TemplateField } from "./types";

export interface RenderContext {
  /** The moment the note is made. */
  now: Date;
  /** The writer's IANA zone; dates are their calendar day, not the server's. */
  timeZone?: string | null;
  /** Answers to `{{ask:...}}`, keyed by label (any case). */
  values?: Record<string, string | undefined>;
  /** The project's name, for `{{project}}`. */
  projectName?: string | null;
}

export interface RenderedTemplate {
  title: string;
  content: string;
}

const TOKEN_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;
const ASK_RE = /^ask\s*:\s*([^|]+?)\s*(?:\|\s*([\s\S]*?)\s*)?$/i;
const DATE_RE = /^date\s*(?:([+-])\s*(\d{1,4}))?\s*(?::\s*(iso|short|long))?$/i;

export function fieldKey(label: string): string {
  return label.replace(/\s+/g, " ").trim().toLowerCase();
}

/** The blanks a template asks for, in the order they first appear. */
export function templateFields(template: Pick<NoteTemplate, "titlePattern" | "body">): TemplateField[] {
  const seen = new Map<string, TemplateField>();
  for (const text of [template.titlePattern, template.body]) {
    for (const match of text.matchAll(TOKEN_RE)) {
      const ask = match[1].match(ASK_RE);
      if (!ask) continue;
      const label = ask[1].replace(/\s+/g, " ").trim();
      const key = fieldKey(label);
      if (!key) continue;
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, { key, label, defaultValue: (ask[2] ?? "").trim() });
      } else if (!existing.defaultValue && ask[2]) {
        existing.defaultValue = ask[2].trim();
      }
    }
  }
  return [...seen.values()];
}

/** True when a body is HTML (a note saved as a template) rather than markdown. */
export function isHtmlBody(body: string): boolean {
  const t = body.trimStart();
  return t.startsWith("<") && !t.startsWith("< ");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ─── Dates in the writer's zone ─────────────────────────

interface LocalParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
}

function validZone(zone: string | null | undefined): string {
  if (!zone) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
}

function localParts(now: Date, zone: string): LocalParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour") % 24, minute: get("minute") };
}

/** A calendar day as a UTC-midnight Date, so day arithmetic ignores zones. */
function calendarDay(parts: LocalParts, offsetDays = 0): Date {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day + offsetDays));
}

function formatDay(day: Date, style: "iso" | "short" | "long"): string {
  if (style === "iso") return day.toISOString().slice(0, 10);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: style === "short" ? "short" : "long",
    day: "numeric",
    ...(style === "long" ? { year: "numeric" as const } : {}),
  }).format(day);
}

function isoWeek(day: Date): number {
  const d = new Date(day.getTime());
  const weekday = d.getUTCDay() || 7; // Monday 1 .. Sunday 7
  d.setUTCDate(d.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

// ─── Rendering ──────────────────────────────────────────

function resolveToken(
  raw: string,
  ctx: { parts: LocalParts; answers: Map<string, string>; fields: Map<string, TemplateField>; projectName: string }
): string | null {
  const token = raw.trim();

  const ask = token.match(ASK_RE);
  if (ask) {
    const key = fieldKey(ask[1]);
    const answer = ctx.answers.get(key);
    if (answer !== undefined && answer.trim() !== "") return answer.trim();
    return ctx.fields.get(key)?.defaultValue ?? (ask[2] ?? "").trim();
  }

  const date = token.match(DATE_RE);
  if (date) {
    const offset = date[2] ? Number(date[2]) * (date[1] === "-" ? -1 : 1) : 0;
    const style = (date[3]?.toLowerCase() ?? "long") as "iso" | "short" | "long";
    return formatDay(calendarDay(ctx.parts, offset), style);
  }

  const today = calendarDay(ctx.parts);
  switch (token.toLowerCase()) {
    case "today":
      return formatDay(today, "long");
    case "weekday":
      return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(today);
    case "time": {
      const h = ctx.parts.hour;
      const m = String(ctx.parts.minute).padStart(2, "0");
      return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? "AM" : "PM"}`;
    }
    case "week":
      return String(isoWeek(today));
    case "week_start": {
      const weekday = today.getUTCDay() || 7;
      return formatDay(calendarDay(ctx.parts, 1 - weekday), "long");
    }
    case "month":
      return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" }).format(today);
    case "year":
      return String(ctx.parts.year);
    case "project":
      return ctx.projectName;
    default:
      return null;
  }
}

function fill(
  text: string,
  ctx: Parameters<typeof resolveToken>[1],
  escape: boolean
): string {
  return text.replace(TOKEN_RE, (whole, inner: string) => {
    const value = resolveToken(inner, ctx);
    if (value === null) return whole;
    return escape ? escapeHtml(value) : value;
  });
}

/** Make a note from a template. Same inputs, same note, wherever it runs. */
export function renderTemplate(
  template: Pick<NoteTemplate, "name" | "titlePattern" | "body">,
  context: RenderContext
): RenderedTemplate {
  const zone = validZone(context.timeZone);
  const answers = new Map<string, string>();
  for (const [label, value] of Object.entries(context.values ?? {})) {
    if (typeof value === "string") answers.set(fieldKey(label), value);
  }
  const fields = new Map(templateFields(template).map((f) => [f.key, f]));
  const ctx = {
    parts: localParts(context.now, zone),
    answers,
    fields,
    projectName: (context.projectName ?? "").trim(),
  };

  const pattern = template.titlePattern.trim() || `${template.name} — {{date}}`;
  const title =
    fill(pattern, ctx, false)
      .replace(/\s+/g, " ")
      // A blank left empty should not leave "Incident — — " behind.
      .replace(/\s*[—–](?:\s*[—–])+\s*/g, " — ")
      .replace(/\s*[—–-]\s*$/, "")
      .replace(/^\s*[—–-]\s*/, "")
      .trim() || template.name;

  const content = fill(template.body, ctx, isHtmlBody(template.body));
  return { title, content };
}

/** The variables offered in the editor's "Insert" menu, with what each gives. */
export const TEMPLATE_VARIABLES: ReadonlyArray<{ token: string; label: string; example: string }> = [
  { token: "{{date}}", label: "Today's date", example: "December 7, 2026" },
  { token: "{{weekday}}", label: "Day of the week", example: "Monday" },
  { token: "{{time}}", label: "Time", example: "9:05 AM" },
  { token: "{{date+7}}", label: "A week from today", example: "December 14, 2026" },
  { token: "{{week_start}}", label: "Monday of this week", example: "December 7, 2026" },
  { token: "{{week}}", label: "Week number", example: "50" },
  { token: "{{project}}", label: "Project name", example: "Operations" },
  { token: "{{ask:Attendees}}", label: "A blank to fill in", example: "asks when used" },
];

/** The section headings of a template, for a card's summary ("8 sections"). */
export function templateOutline(body: string): string[] {
  const headings: string[] = [];
  if (isHtmlBody(body)) {
    for (const m of body.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)) {
      const text = m[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
      if (text) headings.push(text);
    }
  } else {
    let fenced = false;
    for (const line of body.split("\n")) {
      if (/^\s*```/.test(line)) fenced = !fenced;
      if (fenced) continue;
      const m = line.match(/^#{1,3}\s+(.+?)\s*#*\s*$/);
      if (m) headings.push(m[1].replace(/[*_`]/g, "").trim());
    }
  }
  return headings;
}
