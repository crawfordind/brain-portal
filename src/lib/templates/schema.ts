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

/** Every column the store reads or writes. */
export const REQUIRED_TEMPLATE_COLUMNS = [
  "id",
  "user_id",
  "name",
  "description",
  "icon",
  "title_pattern",
  "body",
  "project_id",
  "based_on",
  "use_count",
  "last_used_at",
  "created_at",
  "updated_at",
] as const;

/**
 * Columns the existing table lacks. Empty when it matches. Pure, so the
 * decision is unit-tested without a database.
 */
export function missingTemplateColumns(existing: readonly string[]): string[] {
  const have = new Set(existing.map((c) => c.toLowerCase()));
  return REQUIRED_TEMPLATE_COLUMNS.filter((c) => !have.has(c));
}

/**
 * `CREATE TABLE IF NOT EXISTS` does nothing when an older, differently
 * shaped `note_templates` is already there (some databases have one from an
 * earlier template feature), and every save then fails with "no column named
 * icon". When the table exists without the columns this code needs, it is
 * renamed out of the way (`note_templates_legacy_<n>`, rows kept, never
 * dropped) and the current table is created in its place.
 */
async function setAsideIncompatibleTable(db: Client, log: (message: string) => void) {
  const info = await db.execute(`PRAGMA table_info(note_templates)`);
  if (info.rows.length === 0) return; // no table yet
  const missing = missingTemplateColumns(info.rows.map((r) => String(r.name)));
  if (missing.length === 0) return;

  let suffix = 1;
  for (;;) {
    const taken = await db.execute({
      sql: `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`,
      args: [`note_templates_legacy_${suffix}`],
    });
    if (taken.rows.length === 0) break;
    suffix++;
  }
  const legacy = `note_templates_legacy_${suffix}`;
  // Its old index (if any) would keep the name the new one needs.
  await db.execute(`DROP INDEX IF EXISTS idx_note_templates_user`);
  await db.execute(`ALTER TABLE note_templates RENAME TO ${legacy}`);
  log(`↻ note_templates had an older shape (missing ${missing.join(", ")}); kept it as ${legacy}`);
}

export async function applyTemplatesMigration(db: Client, log: (message: string) => void = () => {}) {
  await setAsideIncompatibleTable(db, log);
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
