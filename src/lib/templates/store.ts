/**
 * Note templates: reading, saving, and making a note from one.
 *
 * Used by the API routes and the MCP tools alike, so a template behaves the
 * same whichever way it is used. The rules for what a note says live in the
 * pure engine (`engine.ts`); this file is the SQL around it.
 */

import { query, queryOne } from "@/lib/db/client";
import { processLocally } from "@/lib/processing/local";
import { getNoteAccess } from "@/lib/sharing/access";
import { htmlToMarkdown } from "@/lib/export/markdown-export";
import {
  stampColumns,
  stampPlaceholders,
  stampValues,
  type ProvenanceStamp,
} from "@/lib/provenance";
import { BUILTIN_TEMPLATES, findBuiltinTemplate } from "./builtins";
import { renderTemplate } from "./engine";
import { isMissingTemplatesTable } from "./schema";
import { continueFromPrevious, type Continuation } from "./continue";
import {
  TEMPLATE_ICONS,
  TEMPLATE_LIMITS,
  isBuiltinTemplateId,
  type NoteTemplate,
  type TemplateIcon,
  type TemplateInput,
} from "./types";

export class TemplateError extends Error {
  constructor(message: string, readonly status: number = 400) {
    super(message);
  }
}

export const MIGRATION_HINT =
  "Saving your own templates isn't set up on this server yet. The operator must run `npm run db:migrate`.";

interface TemplateRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  icon: string;
  title_pattern: string;
  body: string;
  project_id: string | null;
  based_on: string | null;
  use_count: number;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

function fromRow(row: TemplateRow): NoteTemplate {
  return {
    id: row.id,
    builtin: false,
    name: row.name,
    description: row.description ?? "",
    icon: (TEMPLATE_ICONS as readonly string[]).includes(row.icon) ? (row.icon as TemplateIcon) : "file",
    titlePattern: row.title_pattern ?? "",
    body: row.body ?? "",
    projectId: row.project_id,
    basedOn: row.based_on,
    useCount: Number(row.use_count ?? 0),
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Every template this account can use: its own first (most recently used,
 * then by name), then the built-ins it has not customised. `saved` is false
 * when the table is missing, so the UI can say why it cannot save.
 */
export async function listTemplates(userId: string): Promise<{ templates: NoteTemplate[]; saved: boolean }> {
  let own: NoteTemplate[] = [];
  let saved = true;
  try {
    const rows = await query<TemplateRow>(
      `SELECT * FROM note_templates WHERE user_id = ?
       ORDER BY (last_used_at IS NULL), last_used_at DESC, lower(name)`,
      [userId]
    );
    own = rows.map(fromRow);
  } catch (error) {
    if (!isMissingTemplatesTable(error)) throw error;
    saved = false;
  }

  const customised = new Set(own.map((t) => t.basedOn).filter(Boolean));
  const builtins = BUILTIN_TEMPLATES.filter((t) => !customised.has(t.id));
  return { templates: [...own, ...builtins], saved };
}

/** One template this account can use, built-in or its own. */
export async function getTemplate(userId: string, id: string): Promise<NoteTemplate | null> {
  if (isBuiltinTemplateId(id)) return findBuiltinTemplate(id);
  try {
    const row = await queryOne<TemplateRow>("SELECT * FROM note_templates WHERE id = ? AND user_id = ?", [id, userId]);
    return row ? fromRow(row) : null;
  } catch (error) {
    if (isMissingTemplatesTable(error)) return null;
    throw error;
  }
}

/** Find a template by id or by name (any case), for an agent saying "the ops meeting one". */
export async function findTemplate(userId: string, idOrName: string): Promise<NoteTemplate | null> {
  const wanted = idOrName.trim();
  if (!wanted) return null;
  const byId = await getTemplate(userId, wanted);
  if (byId) return byId;
  const { templates } = await listTemplates(userId);
  const lower = wanted.toLowerCase();
  return (
    templates.find((t) => t.name.toLowerCase() === lower) ??
    (() => {
      const partial = templates.filter((t) => t.name.toLowerCase().includes(lower));
      return partial.length === 1 ? partial[0] : null;
    })()
  );
}

async function ownedProject(userId: string, projectId: string | null): Promise<{ id: string; name: string } | null> {
  if (!projectId) return null;
  return queryOne<{ id: string; name: string }>("SELECT id, name FROM projects WHERE id = ? AND user_id = ?", [
    projectId,
    userId,
  ]);
}

async function writeGuard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isMissingTemplatesTable(error)) throw new TemplateError(MIGRATION_HINT, 503);
    throw error;
  }
}

export async function createTemplate(
  userId: string,
  input: TemplateInput,
  basedOn: string | null = null
): Promise<NoteTemplate> {
  const project = await ownedProject(userId, input.projectId);
  return writeGuard(async () => {
    const row = await queryOne<TemplateRow>(
      `INSERT INTO note_templates (user_id, name, description, icon, title_pattern, body, project_id, based_on)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
      [userId, input.name, input.description, input.icon, input.titlePattern, input.body, project?.id ?? null, basedOn]
    );
    if (!row) throw new TemplateError("The template could not be saved.", 500);
    return fromRow(row);
  });
}

export async function updateTemplate(userId: string, id: string, input: TemplateInput): Promise<NoteTemplate> {
  if (isBuiltinTemplateId(id)) {
    throw new TemplateError("Built-in templates can't be changed. Customize it to make your own copy.");
  }
  const project = await ownedProject(userId, input.projectId);
  return writeGuard(async () => {
    const row = await queryOne<TemplateRow>(
      `UPDATE note_templates
       SET name = ?, description = ?, icon = ?, title_pattern = ?, body = ?, project_id = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?
       RETURNING *`,
      [input.name, input.description, input.icon, input.titlePattern, input.body, project?.id ?? null, id, userId]
    );
    if (!row) throw new TemplateError("Template not found.", 404);
    return fromRow(row);
  });
}

export async function deleteTemplate(userId: string, id: string): Promise<boolean> {
  if (isBuiltinTemplateId(id)) throw new TemplateError("Built-in templates can't be deleted.");
  return writeGuard(async () => {
    const row = await queryOne<{ id: string }>(
      "DELETE FROM note_templates WHERE id = ? AND user_id = ? RETURNING id",
      [id, userId]
    );
    return Boolean(row);
  });
}

/**
 * A copy of a built-in (or another of one's own templates) to change freely.
 * A copied built-in is hidden from the list, so the copy takes its place.
 */
export async function duplicateTemplate(userId: string, id: string): Promise<NoteTemplate> {
  const source = await getTemplate(userId, id);
  if (!source) throw new TemplateError("Template not found.", 404);
  return createTemplate(
    userId,
    {
      name: source.builtin ? source.name : `${source.name} (copy)`.slice(0, TEMPLATE_LIMITS.name),
      description: source.description,
      icon: source.icon,
      titlePattern: source.titlePattern,
      body: source.body,
      projectId: source.projectId,
    },
    source.builtin ? source.id : source.basedOn
  );
}

/**
 * Turn an existing note into a template: its text becomes the body (as
 * markdown, so it is easy to edit), its title the template's name. Any note
 * the person can open may be used; the note itself is not changed.
 */
export async function templateFromNote(userId: string, noteIdOrSlug: string): Promise<NoteTemplate> {
  const access = await getNoteAccess(noteIdOrSlug, userId);
  if (!access) throw new TemplateError("Note not found.", 404);
  const note = access.note;
  const raw = String(note.content ?? "");
  let body = raw;
  if (raw.trimStart().startsWith("<")) {
    try {
      body = htmlToMarkdown(raw);
    } catch {
      body = raw;
    }
  }
  if (!body.trim()) throw new TemplateError("That note is empty, so there is nothing to make a template from.");
  const name = (String(note.title ?? "").trim() || "Untitled template").slice(0, TEMPLATE_LIMITS.name);
  return createTemplate(
    userId,
    {
      name,
      description: "",
      icon: "file",
      titlePattern: `${name} — {{date}}`.slice(0, TEMPLATE_LIMITS.titlePattern),
      body: body.slice(0, TEMPLATE_LIMITS.body),
      projectId: access.role === "owner" ? (note.project_id ?? null) : null,
    },
    String(note.id)
  );
}

// ─── Using a template ────────────────────────────────────

export interface UseTemplateOptions {
  values?: Record<string, string | undefined>;
  timeZone?: string | null;
  /** Override the template's default project; `null` files it nowhere. */
  projectId?: string | null;
  /** The title the person edited in the dialog, if they did. */
  title?: string | null;
  now?: Date;
  /** Who wrote it, for MCP keys. Omitted for the person themself. */
  stamp?: ProvenanceStamp;
  /**
   * Build on the last note made from this template: open items carried over,
   * finished ones left behind (see `continue.ts`). On unless set false.
   */
  continuePrevious?: boolean;
  /** Ask the model for a "Last time" line per section. On unless set false. */
  useAi?: boolean;
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 100) || "note"
  );
}

async function uniqueSlug(userId: string, base: string): Promise<string> {
  const rows = await query<{ slug: string }>("SELECT slug FROM notes WHERE user_id = ? AND slug LIKE ?", [
    userId,
    `${base}%`,
  ]);
  const taken = new Set(rows.map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Make a note from a template and return it. The note is an ordinary note:
 * the sweeper indexes it like any other (see *Content Processing Queue*), and
 * `metadata.template` records where it came from.
 */
export async function createNoteFromTemplate(
  userId: string,
  template: NoteTemplate,
  options: UseTemplateOptions = {}
): Promise<{
  id: string;
  slug: string;
  title: string;
  projectId: string | null;
  continuation: Continuation | null;
}> {
  const requestedProject = options.projectId === undefined ? template.projectId : options.projectId;
  const project = await ownedProject(userId, requestedProject ?? null);
  if (requestedProject && !project && options.projectId) {
    throw new TemplateError("Project not found.", 404);
  }

  const rendered = renderTemplate(template, {
    now: options.now ?? new Date(),
    timeZone: options.timeZone,
    values: options.values,
    projectName: project?.name ?? null,
  });
  const title = (options.title ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || rendered.title;
  const slug = await uniqueSlug(userId, slugify(title));
  const built =
    options.continuePrevious === false
      ? { content: rendered.content, continuation: null }
      : await continueFromPrevious(userId, template, rendered.content, {
          timeZone: options.timeZone ?? undefined,
          useAi: options.useAi,
        });
  const content = built.content;
  const local = processLocally(content);
  const metadata = JSON.stringify({
    template: {
      id: template.id,
      name: template.name,
      ...(built.continuation ? { continued_from: built.continuation.from.id } : {}),
    },
  });

  // Only columns every database has (the base schema). The sweeper indexes
  // the note from its content, so no processing flag is needed here.
  const columns = ["user_id", "project_id", "title", "slug", "content", "content_plain", "note_type", "word_count", "metadata"];
  const values: Array<string | number | null> = [
    userId,
    project?.id ?? null,
    title,
    slug,
    content,
    local.contentPlain,
    "note",
    local.structure.wordCount,
    metadata,
  ];
  let sql = `INSERT INTO notes (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) RETURNING id, slug`;
  if (options.stamp) {
    sql = `INSERT INTO notes (${columns.join(", ")}, ${stampColumns()}) VALUES (${columns
      .map(() => "?")
      .join(", ")}, ${stampPlaceholders()}) RETURNING id, slug`;
    values.push(...stampValues(options.stamp));
  }

  const note = await queryOne<{ id: string; slug: string }>(sql, values);
  if (!note) throw new TemplateError("The note could not be created.", 500);

  if (!template.builtin) {
    // Best-effort: a usage count is never worth failing the note for.
    await queryOne(
      `UPDATE note_templates SET use_count = use_count + 1, last_used_at = datetime('now') WHERE id = ? AND user_id = ?`,
      [template.id, userId]
    ).catch(() => null);
  }

  return {
    id: String(note.id),
    slug: String(note.slug),
    title,
    projectId: project?.id ?? null,
    continuation: built.continuation,
  };
}
