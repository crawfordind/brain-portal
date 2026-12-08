import { describe, it, expect } from "vitest";
import { BUILTIN_TEMPLATES } from "@/lib/templates/builtins";
import { renderTemplate, templateFields, templateOutline } from "@/lib/templates/engine";
import { markdownToHtml } from "@/lib/markdown/utils";
import { labelHtmlTables, STACK_CLASS } from "@/lib/tables/responsive";
import { normalizeTemplateInput, TEMPLATE_ICONS } from "@/lib/templates/types";

const NOW = new Date("2026-12-07T14:30:00Z");

describe("built-in templates", () => {
  it("ships five, with unique ids", () => {
    expect(BUILTIN_TEMPLATES).toHaveLength(5);
    expect(new Set(BUILTIN_TEMPLATES.map((t) => t.id)).size).toBe(5);
    for (const t of BUILTIN_TEMPLATES) {
      expect(t.id.startsWith("builtin:")).toBe(true);
      expect(TEMPLATE_ICONS).toContain(t.icon);
    }
  });

  it("would each pass the editor's own validation", () => {
    for (const t of BUILTIN_TEMPLATES) expect(normalizeTemplateInput({ ...t }).ok).toBe(true);
  });

  it("the weekly operations meeting has its eight standing points", () => {
    const ops = BUILTIN_TEMPLATES.find((t) => t.id === "builtin:weekly-operations-meeting")!;
    expect(templateOutline(ops.body).filter((h) => /^\d\./.test(h))).toHaveLength(8);
    expect(templateFields(ops).map((f) => f.label)).toEqual(["Facilitator", "Attendees"]);
  });

  it("render with no answers at all, leaving no braces behind", () => {
    for (const t of BUILTIN_TEMPLATES) {
      const r = renderTemplate(t, { now: NOW, timeZone: "UTC" });
      expect(r.title.trim().length).toBeGreaterThan(0);
      expect(r.content).not.toMatch(/\{\{/);
      expect(r.title).not.toMatch(/\{\{|—\s*—/);
    }
  });

  it("their tables stack on a phone and their checkboxes are real", () => {
    for (const t of BUILTIN_TEMPLATES) {
      const html = markdownToHtml(renderTemplate(t, { now: NOW }).content);
      if (html.includes("<table")) expect(labelHtmlTables(html)).toContain(STACK_CLASS);
      if (/- \[ \]/.test(t.body)) expect(html).toContain('data-type="taskItem"');
    }
  });

  it("carry no personal context (CLAUDE.md: seed data ships neutral)", () => {
    const text = JSON.stringify(BUILTIN_TEMPLATES);
    expect(text).not.toMatch(/@(?!example\.com)[a-z0-9-]+\.[a-z]{2,}/i);
    expect(text).not.toMatch(/\/home\//);
  });
});
