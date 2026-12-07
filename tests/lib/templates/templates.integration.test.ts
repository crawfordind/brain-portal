/**
 * Templates against a real in-memory libsql database, so the actual SQL runs:
 * saving, customising a built-in, making notes, ownership, and the agent path
 * over a real MCP client/server pair.
 */

import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";

const { testDb } = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createClient } = require("@libsql/client");
  return { testDb: createClient({ url: ":memory:" }) };
});

vi.mock("@/lib/db/client", () => {
  const query = async (sql: string, args: unknown[] = []) =>
    (await testDb.execute({ sql, args })).rows.map((r: object) => ({ ...r }));
  const queryOne = async (sql: string, args: unknown[] = []) => (await query(sql, args))[0] ?? null;
  return { db: testDb, query, queryAll: query, queryOne, mutate: queryOne };
});

vi.mock("@/lib/ai/embeddings", () => ({ findSimilarToText: vi.fn(async () => []) }));

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { schema } from "@/lib/db/schema";
import { applyNoteSharingMigration } from "@/lib/sharing/schema";
import { applyTemplatesMigration } from "@/lib/templates/schema";
import {
  createNoteFromTemplate,
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  getTemplate,
  listTemplates,
  templateFromNote,
  updateTemplate,
} from "@/lib/templates/store";
import { findBuiltinTemplate } from "@/lib/templates/builtins";
import { registerAllTools } from "@/mcp/tools";
import { createToolContext } from "@/mcp/guard";
import { resetRateLimits } from "@/mcp/rate-limit";

const OWNER = "owner";
const OTHER = "other";
const OPS = "builtin:weekly-operations-meeting";

const input = (over: Record<string, unknown> = {}) => ({
  name: "Standup",
  description: "",
  icon: "meeting" as const,
  titlePattern: "Standup — {{date:iso}}",
  body: "## Yesterday\n- [ ] {{ask:Owner}}\n",
  projectId: null,
  ...over,
});

beforeAll(async () => {
  const statements = schema
    .replace(/CREATE TRIGGER[\s\S]*?END;/g, "")
    .replace(/^\s*--.*$/gm, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const s of statements) await testDb.execute(s);
  await testDb.execute("ALTER TABLE notes ADD COLUMN share_token TEXT");
  await testDb.execute("ALTER TABLE notes ADD COLUMN shared_at TEXT");
  await applyNoteSharingMigration(testDb);
  // The build runs it every time, so it must be idempotent.
  await applyTemplatesMigration(testDb);
  await applyTemplatesMigration(testDb);
  await testDb.execute("PRAGMA foreign_keys = ON");
});

beforeEach(async () => {
  for (const t of ["note_templates", "note_shares", "notes", "projects", "users"]) {
    await testDb.execute(`DELETE FROM ${t}`);
  }
  await testDb.execute(`INSERT INTO users (id, email) VALUES ('${OWNER}', 'owner@example.com'), ('${OTHER}', 'other@example.com')`);
  await testDb.execute(`INSERT INTO projects (id, user_id, name, slug) VALUES ('p1', '${OWNER}', 'Northwind', 'northwind'), ('p2', '${OTHER}', 'Theirs', 'theirs')`);
});

describe("listing", () => {
  it("offers the five built-ins to a new account", async () => {
    const { templates, saved } = await listTemplates(OWNER);
    expect(saved).toBe(true);
    expect(templates.filter((t) => t.builtin)).toHaveLength(5);
  });

  it("shows only an account's own templates, first", async () => {
    await createTemplate(OWNER, input());
    const mine = await listTemplates(OWNER);
    expect(mine.templates[0].name).toBe("Standup");
    expect((await listTemplates(OTHER)).templates.some((t) => t.name === "Standup")).toBe(false);
  });

  it("customising a built-in puts the copy in its place", async () => {
    const copy = await duplicateTemplate(OWNER, OPS);
    expect(copy.basedOn).toBe(OPS);
    expect(copy.name).toBe("Weekly operations meeting");
    const { templates } = await listTemplates(OWNER);
    expect(templates.some((t) => t.id === OPS)).toBe(false);
    // Deleting the copy brings the original back.
    await deleteTemplate(OWNER, copy.id);
    expect((await listTemplates(OWNER)).templates.some((t) => t.id === OPS)).toBe(true);
  });
});

describe("ownership", () => {
  it("another account can neither read, change nor delete a template", async () => {
    const t = await createTemplate(OWNER, input());
    expect(await getTemplate(OTHER, t.id)).toBeNull();
    await expect(updateTemplate(OTHER, t.id, input({ name: "Mine now" }))).rejects.toMatchObject({ status: 404 });
    expect(await deleteTemplate(OTHER, t.id)).toBe(false);
  });

  it("built-ins cannot be edited or deleted", async () => {
    await expect(updateTemplate(OWNER, OPS, input())).rejects.toMatchObject({ status: 400 });
    await expect(deleteTemplate(OWNER, OPS)).rejects.toMatchObject({ status: 400 });
  });

  it("a default project must belong to the account", async () => {
    const t = await createTemplate(OWNER, input({ projectId: "p2" }));
    expect(t.projectId).toBeNull();
  });
});

describe("making notes", () => {
  it("creates a note in the writer's day, with answers filled and its origin recorded", async () => {
    const t = await createTemplate(OWNER, input({ projectId: "p1" }));
    const note = await createNoteFromTemplate(OWNER, t, {
      values: { owner: "Sam" },
      timeZone: "America/Los_Angeles",
      now: new Date("2026-12-08T03:00:00Z"),
    });
    expect(note.title).toBe("Standup — 2026-12-07");
    expect(note.projectId).toBe("p1");
    const row = (await testDb.execute({ sql: "SELECT * FROM notes WHERE id = ?", args: [note.id] })).rows[0];
    expect(row.content).toBe("## Yesterday\n- [ ] Sam\n");
    expect(JSON.parse(String(row.metadata)).template).toEqual({ id: t.id, name: "Standup" });
    expect(row.source_actor).toBeNull(); // the person typing, like any note they make
    const after = await getTemplate(OWNER, t.id);
    expect(after?.useCount).toBe(1);
    expect(after?.lastUsedAt).toBeTruthy();
  });

  it("gives each note from the same day its own slug", async () => {
    const ops = findBuiltinTemplate(OPS)!;
    const now = new Date("2026-12-07T15:00:00Z");
    const a = await createNoteFromTemplate(OWNER, ops, { now });
    const b = await createNoteFromTemplate(OWNER, ops, { now });
    expect(a.slug).not.toBe(b.slug);
    expect(a.title).toBe("Ops meeting — December 7, 2026");
  });

  it("refuses to file a note in someone else's project", async () => {
    await expect(createNoteFromTemplate(OWNER, findBuiltinTemplate(OPS)!, { projectId: "p2" })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("turns a note into a template as markdown, leaving the note alone", async () => {
    await testDb.execute({
      sql: `INSERT INTO notes (id, user_id, title, slug, content, content_plain, project_id) VALUES ('n1', ?, 'Facility walk', 'facility-walk', ?, '', 'p1')`,
      args: [OWNER, '<h2>Roof</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Drains</p></li></ul>'],
    });
    const t = await templateFromNote(OWNER, "n1");
    expect(t.name).toBe("Facility walk");
    expect(t.body).toContain("## Roof");
    expect(t.body).toContain("- [ ] Drains");
    expect(t.basedOn).toBe("n1");
    expect(t.projectId).toBe("p1");
    await expect(templateFromNote(OTHER, "n1")).rejects.toMatchObject({ status: 404 });
  });
});

describe("over MCP", () => {
  async function connect(userId: string, scopes: string[]) {
    resetRateLimits();
    const server = new McpServer({ name: "test", version: "0.0.0" });
    registerAllTools(
      server,
      createToolContext(() => ({ userId, keyId: `k-${userId}`, keyName: "Claude Desktop", scopes, rateLimitPerMinute: 1000 }))
    );
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "c", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    return client;
  }

  async function call(client: Client, name: string, args: Record<string, unknown>) {
    const result = (await client.callTool({ name, arguments: args })) as { content: Array<{ text: string }>; isError?: boolean };
    const text = result.content[0]?.text ?? "";
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text);
    } catch {
      // plain-text error
    }
    return { isError: !!result.isError, text, body };
  }

  it("an agent lists templates and makes a note by name, stamped with who wrote it", async () => {
    const agent = await connect(OWNER, ["notes:read", "notes:write"]);
    const listed = await call(agent, "list_templates", {});
    expect(listed.body.count).toBe(5);

    const made = await call(agent, "create_note_from_template", {
      template: "weekly operations meeting",
      values: { Attendees: "Sam, Alex" },
      time_zone: "UTC",
    });
    expect(made.isError).toBe(false);
    const row = (await testDb.execute({ sql: "SELECT * FROM notes WHERE id = ?", args: [String(made.body.note_id)] })).rows[0];
    expect(String(row.content)).toContain("Attendees: Sam, Alex");
    expect(row.source_actor).toBe("mcp_key");
    expect(row.source_label).toBe("Claude Desktop");
  });

  it("says plainly when no template matches, and needs notes:write to create", async () => {
    const reader = await connect(OWNER, ["notes:read"]);
    expect((await call(reader, "create_note_from_template", { template: "meeting notes" })).isError).toBe(true);
    const writer = await connect(OWNER, ["notes:write"]);
    const missing = await call(writer, "create_note_from_template", { template: "nothing like this" });
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain("list_templates");
  });
});
