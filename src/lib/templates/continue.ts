/**
 * "Pick up where the last one left off" for templates used more than once.
 *
 * The rules in `carry.ts` move open items forward and leave finished ones
 * behind; that part needs no model and always runs. The model is asked one
 * thing only: a line of background per section, read from the last note
 * ("Last time: wet floor at dock 3, mat ordered"). If no AI is available, or
 * it is slow or fails, the note is made without those lines and the result
 * says why, rather than failing or waiting.
 */

import { queryOne } from "@/lib/db/client";
import { completeMessages } from "@/lib/ai/client";
import { escapePromptContent, truncateForPrompt } from "@/lib/agents/prompt";
import { htmlToMarkdown } from "@/lib/export/markdown-export";
import { parseDbTimestamp } from "@/lib/stream/grouping";
import { diagnoseError } from "@/lib/system-health/diagnose";
import { carryForward, insertSectionContext, openItems, sectionKey, writtenSections } from "./carry";
import { isHtmlBody } from "./engine";
import type { NoteTemplate } from "./types";

export interface PreviousNote {
  id: string;
  slug: string;
  title: string;
  content: string;
  createdAt: string;
}

export interface Continuation {
  from: { id: string; slug: string; title: string; createdAt: string };
  carried: number;
  dropped: number;
  /** The "Last time" lines: how many were added, or why there are none. */
  context: { status: "added" | "none" | "skipped"; added: number; reason?: string };
}

const CONTEXT_TIMEOUT_MS = 20_000;
const MAX_PROMPT_CHARS = 12_000;

/**
 * The newest live note made from this template (or from the built-in it was
 * customised from, so customising one does not lose the thread).
 */
export async function findPreviousNote(userId: string, template: NoteTemplate): Promise<PreviousNote | null> {
  const ids = [template.id, template.basedOn].filter((v): v is string => Boolean(v));
  const row = await queryOne<{ id: string; slug: string; title: string; content: string; created_at: string }>(
    `SELECT id, slug, title, content, created_at FROM notes
      WHERE user_id = ?
        AND COALESCE(is_archived, 0) = 0
        AND (CASE WHEN json_valid(metadata) THEN json_extract(metadata, '$.template.id') END)
            IN (${ids.map(() => "?").join(", ")})
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId, ...ids]
  ).catch(() => null);
  if (!row) return null;
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title ?? ""),
    content: String(row.content ?? ""),
    createdAt: String(row.created_at ?? ""),
  };
}

export const toMarkdown = (content: string) => (isHtmlBody(content) ? htmlToMarkdown(content) : content);

function shortDate(raw: string, timeZone?: string): string | null {
  const date = parseDbTimestamp(raw);
  if (!date) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
  }
}

const SYSTEM = `You help someone prepare the next instance of a recurring note (a weekly meeting, a report).
You are given the previous note, split into sections. For each section, write ONE short line of background
that would help them work through that section this time: what was decided, what is still pending, a number
to compare against, who owes what. At most 25 words. Only facts written in the previous note; never invent.
Do not repeat open checklist items or table rows word for word: those are copied over separately.
Use an empty string for a section with nothing useful. Reply with JSON only:
{"sections":[{"heading":"<heading exactly as given>","context":"<one line or empty>"}]}`;

/** Parse the model's answer into heading key → line, ignoring anything malformed. */
export function readContextAnswer(raw: string, known: Map<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return out;
  }
  const list = (parsed as { sections?: unknown })?.sections;
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    const heading = typeof item?.heading === "string" ? item.heading : "";
    const context = typeof item?.context === "string" ? item.context.replace(/\s+/g, " ").trim() : "";
    // Matched by key, so "Safety and incidents" finds "1. Safety and incidents".
    const key = sectionKey(heading);
    if (!key || !known.has(key) || !context || out.has(key)) continue;
    const words = context.split(" ");
    out.set(key, words.length > 40 ? `${words.slice(0, 40).join(" ")}…` : context);
  }
  return out;
}

async function sectionContexts(
  userId: string,
  templateName: string,
  previous: string
): Promise<{ contexts: Map<string, string>; status: Continuation["context"]["status"]; reason?: string }> {
  const sections = writtenSections(previous);
  if (!sections.length) return { contexts: new Map(), status: "none" };
  const known = new Map(sections.map((s) => [s.key, s.heading]));
  const body = sections.map((s) => `## ${s.heading}\n${s.text}`).join("\n\n");
  const prompt = `Template: ${escapePromptContent(templateName)}

<original_content>
${escapePromptContent(truncateForPrompt(body, MAX_PROMPT_CHARS))}
</original_content>`;

  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Timed out waiting for the model")), CONTEXT_TIMEOUT_MS);
    });
    const result = await Promise.race([
      completeMessages(
        [
          { role: "system", content: SYSTEM },
          { role: "user", content: prompt },
        ],
        { slot: "fast", userId, purpose: "Template: last-time context", maxTokens: 1200, temperature: 0.2 }
      ),
      timeout,
    ]).finally(() => clearTimeout(timer));
    const contexts = readContextAnswer(result.content || "", known);
    return { contexts, status: contexts.size ? "added" : "none" };
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    const reason = /timed out/i.test(raw) ? "The model took too long." : diagnoseError(raw).title;
    return { contexts: new Map(), status: "skipped", reason };
  }
}

/**
 * Build the new note's body on top of the previous one. `rendered` is the
 * template as rendered for today; the return value is what to save.
 */
export async function continueFromPrevious(
  userId: string,
  template: NoteTemplate,
  rendered: string,
  options: { timeZone?: string; useAi?: boolean; previous?: PreviousNote | null } = {}
): Promise<{ content: string; continuation: Continuation | null }> {
  const previous = options.previous === undefined ? await findPreviousNote(userId, template) : options.previous;
  if (!previous) return { content: rendered, continuation: null };

  const prevMd = toMarkdown(previous.content);
  const nextMd = toMarkdown(rendered);
  const since = shortDate(previous.createdAt, options.timeZone);
  const carried = carryForward(prevMd, nextMd, { since });

  const ai =
    options.useAi === false
      ? { contexts: new Map<string, string>(), status: "skipped" as const, reason: "Turned off for this note." }
      : await sectionContexts(userId, template.name, prevMd);
  const withContext = insertSectionContext(carried.content, ai.contexts);

  const link = `_Follows on from [${previous.title.replace(/[[\]]/g, "")}](/notes/${encodeURIComponent(previous.slug)})._`;
  return {
    content: `${link}\n\n${withContext.content}`,
    continuation: {
      from: { id: previous.id, slug: previous.slug, title: previous.title, createdAt: previous.createdAt },
      carried: carried.carried,
      dropped: carried.dropped,
      context: { status: withContext.added ? "added" : ai.status, added: withContext.added, reason: ai.reason },
    },
  };
}

/** What using the template now would pick up, without a model call: for the dialog. */
export async function previewContinuation(
  userId: string,
  template: NoteTemplate
): Promise<{ from: Continuation["from"]; openItems: number } | null> {
  const previous = await findPreviousNote(userId, template);
  if (!previous) return null;
  const { sections } = openItems(toMarkdown(previous.content));
  const count = sections.reduce((n, s) => n + s.tasks.length + s.tables.reduce((m, t) => m + t.rows.length, 0), 0);
  return {
    from: { id: previous.id, slug: previous.slug, title: previous.title, createdAt: previous.createdAt },
    openItems: count,
  };
}
