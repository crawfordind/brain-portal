/**
 * A database that already had a differently shaped `note_templates` (from an
 * earlier template feature) used to keep it: `CREATE TABLE IF NOT EXISTS` did
 * nothing, and every save failed with "table note_templates has no column
 * named icon". The migration now sets such a table aside and creates the
 * current one.
 */

import { describe, it, expect } from "vitest";
import { createClient } from "@libsql/client";
import { applyTemplatesMigration, missingTemplateColumns, REQUIRED_TEMPLATE_COLUMNS } from "@/lib/templates/schema";

async function columns(db: ReturnType<typeof createClient>, table: string) {
  return (await db.execute(`PRAGMA table_info(${table})`)).rows.map((r) => String(r.name));
}

async function tables(db: ReturnType<typeof createClient>) {
  return (await db.execute(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)).rows.map((r) =>
    String(r.name)
  );
}

async function freshDb() {
  const db = createClient({ url: ":memory:" });
  await db.execute(`CREATE TABLE users (id TEXT PRIMARY KEY)`);
  await db.execute(`CREATE TABLE projects (id TEXT PRIMARY KEY)`);
  await db.execute(`INSERT INTO users (id) VALUES ('u1')`);
  return db;
}

describe("missingTemplateColumns", () => {
  it("is empty for the current shape", () => {
    expect(missingTemplateColumns([...REQUIRED_TEMPLATE_COLUMNS])).toEqual([]);
  });

  it("names what an older table lacks", () => {
    expect(missingTemplateColumns(["id", "user_id", "name", "content", "created_at"])).toEqual(
      expect.arrayContaining(["icon", "title_pattern", "body", "based_on"])
    );
  });
});

describe("applyTemplatesMigration on an old table", () => {
  it("keeps the old rows aside and creates a table a save can use", async () => {
    const db = await freshDb();
    await db.execute(`CREATE TABLE note_templates (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
      content TEXT NOT NULL, created_at TEXT
    )`);
    await db.execute(`CREATE INDEX idx_note_templates_user ON note_templates(user_id)`);
    await db.execute(`INSERT INTO note_templates (id, user_id, name, content) VALUES ('t1', 'u1', 'Old one', 'body')`);

    const log: string[] = [];
    await applyTemplatesMigration(db, (m) => log.push(m));

    expect(await columns(db, "note_templates")).toEqual(expect.arrayContaining([...REQUIRED_TEMPLATE_COLUMNS]));
    expect(await tables(db)).toContain("note_templates_legacy_1");
    const kept = await db.execute(`SELECT name FROM note_templates_legacy_1`);
    expect(kept.rows[0].name).toBe("Old one");
    expect(log.join("\n")).toMatch(/older shape/);

    // The insert the store makes, which used to fail.
    await db.execute({
      sql: `INSERT INTO note_templates (user_id, name, description, icon, title_pattern, body, project_id, based_on)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: ["u1", "Standup", "", "meeting", "Standup", "## Notes", null, null],
    });
    expect((await db.execute(`SELECT COUNT(*) AS n FROM note_templates`)).rows[0].n).toBe(1);
  });

  it("leaves a current table and its rows alone, run after run", async () => {
    const db = await freshDb();
    await applyTemplatesMigration(db);
    await db.execute(`INSERT INTO note_templates (user_id, name) VALUES ('u1', 'Mine')`);
    await applyTemplatesMigration(db);
    await applyTemplatesMigration(db);
    expect((await tables(db)).filter((t) => t.startsWith("note_templates_legacy"))).toEqual([]);
    expect((await db.execute(`SELECT name FROM note_templates`)).rows[0].name).toBe("Mine");
  });

  it("never overwrites an earlier set-aside table", async () => {
    const db = await freshDb();
    await db.execute(`CREATE TABLE note_templates_legacy_1 (id TEXT)`);
    await db.execute(`CREATE TABLE note_templates (id TEXT PRIMARY KEY, name TEXT)`);
    await applyTemplatesMigration(db);
    expect(await tables(db)).toEqual(expect.arrayContaining(["note_templates_legacy_1", "note_templates_legacy_2"]));
  });
});
