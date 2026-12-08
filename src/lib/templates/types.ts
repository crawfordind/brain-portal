/**
 * Note templates: shared vocabulary.
 *
 * Imports nothing, so the browser, the API routes and the MCP tools share it
 * (same reasoning as `chat/item-types.ts`).
 *
 * A template is a title pattern and a body. Built-in templates live in code
 * (`builtins.ts`) so every self-hoster gets them and they improve with the
 * code; a person's own templates are rows in `note_templates`. Both render
 * through the same engine (`engine.ts`).
 */

export const TEMPLATE_ICONS = [
  "file",
  "meeting",
  "operations",
  "project",
  "alert",
  "decision",
  "checklist",
  "calendar",
  "people",
  "idea",
] as const;

export type TemplateIcon = (typeof TEMPLATE_ICONS)[number];

export interface NoteTemplate {
  /** `builtin:<slug>` for built-ins, a hex id for a person's own. */
  id: string;
  builtin: boolean;
  name: string;
  description: string;
  icon: TemplateIcon;
  /** The new note's title, with variables, e.g. `Ops meeting — {{date}}`. */
  titlePattern: string;
  /** Markdown (or note HTML, for a template saved from a note), with variables. */
  body: string;
  /** Where notes from this template are filed by default. */
  projectId: string | null;
  /** The built-in or note this template was made from. */
  basedOn: string | null;
  useCount: number;
  lastUsedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

/** A blank the person fills in when using a template: `{{ask:Attendees}}`. */
export interface TemplateField {
  /** Lower-cased label: one answer fills every blank with that name. */
  key: string;
  label: string;
  defaultValue: string;
}

export interface TemplateInput {
  name: string;
  description: string;
  icon: TemplateIcon;
  titlePattern: string;
  body: string;
  projectId: string | null;
}

export const TEMPLATE_LIMITS = {
  name: 80,
  description: 240,
  titlePattern: 200,
  body: 100_000,
  fieldValue: 2_000,
} as const;

export const BUILTIN_PREFIX = "builtin:";

export function isBuiltinTemplateId(id: string): boolean {
  return id.startsWith(BUILTIN_PREFIX);
}

/** Validate and tidy what a person typed into the template editor. */
export function normalizeTemplateInput(
  raw: Record<string, unknown>
): { ok: true; value: TemplateInput } | { ok: false; error: string } {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const name = str(raw.name).replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, error: "Give the template a name." };
  if (name.length > TEMPLATE_LIMITS.name) {
    return { ok: false, error: `Keep the name under ${TEMPLATE_LIMITS.name} characters.` };
  }

  const description = str(raw.description).trim();
  if (description.length > TEMPLATE_LIMITS.description) {
    return { ok: false, error: `Keep the description under ${TEMPLATE_LIMITS.description} characters.` };
  }

  const titlePattern = str(raw.titlePattern).replace(/[\r\n]+/g, " ").trim();
  if (titlePattern.length > TEMPLATE_LIMITS.titlePattern) {
    return { ok: false, error: `Keep the note title under ${TEMPLATE_LIMITS.titlePattern} characters.` };
  }

  const body = str(raw.body).replace(/\r\n/g, "\n");
  if (!body.trim()) return { ok: false, error: "A template needs some content." };
  if (body.length > TEMPLATE_LIMITS.body) {
    return { ok: false, error: "That template is too long to save." };
  }

  const icon = (TEMPLATE_ICONS as readonly string[]).includes(str(raw.icon))
    ? (raw.icon as TemplateIcon)
    : "file";
  const projectId = str(raw.projectId).trim() || null;

  return { ok: true, value: { name, description, icon, titlePattern, body, projectId } };
}
