/**
 * Schema for a person's own note templates. Additive only: one table and an
 * index. Takes a client rather than importing one, so `scripts/migrate.ts`
 * and the tests run exactly this code (same pattern as `whiteboards/schema.ts`).
 *
 * Built-in templates are not rows (see `builtins.ts`), so an instance that has
 * not run the migration still offers them; only saving one's own needs this.
 *
 *   - `project_id` is `ON DELETE SET NULL`: deleting a project must not take
 *     the templates that filed notes into it.
 *   - `based_on` names the built-in (`builtin:<slug>`) or note it was made
 *     from. A built-in copied this way is hidden for that person, so
 *     "Customize" reads as editing it.
 */

import type { Client } from "@libsql/client";

export const TEMPLATE_STATEMENTS: Array<{ label: string; sql: string }> = [
  {
    label: "note_templates",
    sql: `CREATE TABLE IF NOT EXISTS note_templates (
      id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'file',
      title_pattern TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      based_on TEXT,
      use_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
  },
  {
    label: "idx_note_templates_user",
    sql: `CREATE INDEX IF NOT EXISTS idx_note_templates_user ON note_templates(user_id, updated_at DESC)`,
  },
];

export async function applyTemplatesMigration(db: Client, log: (message: string) => void = () => {}) {
  for (const { label, sql } of TEMPLATE_STATEMENTS) {
    await db.execute(sql);
    log(`✓ ${label}`);
  }
}

/** The table is missing: the operator has not run `npm run db:migrate` yet. */
export function isMissingTemplatesTable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /no such table:?\s*note_templates/i.test(message);
}
