import { describe, it, expect } from "vitest";
import { renderTemplate, templateFields, templateOutline, isHtmlBody } from "@/lib/templates/engine";
import { normalizeTemplateInput } from "@/lib/templates/types";

// Monday 7 December 2026, 14:30 UTC.
const NOW = new Date("2026-12-07T14:30:00Z");
const tpl = (titlePattern: string, body: string) => ({ name: "Test", titlePattern, body });

describe("dates", () => {
  it("fills dates in the writer's zone, not the server's", () => {
    // 01:30 on the 8th in UTC is still the evening of the 7th in New York.
    const late = new Date("2026-12-08T01:30:00Z");
    const r = renderTemplate(tpl("{{date:iso}}", "{{weekday}} {{time}}"), { now: late, timeZone: "America/New_York" });
    expect(r.title).toBe("2026-12-07");
    expect(r.content).toBe("Monday 8:30 PM");
  });

  it("supports formats, offsets, the week and its Monday", () => {
    const r = renderTemplate(
      tpl("t", "{{date}}|{{date:short}}|{{date+7}}|{{date-1:iso}}|{{week}}|{{week_start}}|{{month}} {{year}}"),
      { now: NOW, timeZone: "UTC" }
    );
    expect(r.content).toBe(
      "December 7, 2026|Dec 7|December 14, 2026|2026-12-06|50|December 7, 2026|December 2026"
    );
  });

  it("falls back to UTC for an unknown zone instead of failing", () => {
    expect(renderTemplate(tpl("{{date:iso}}", "x"), { now: NOW, timeZone: "Mars/Olympus" }).title).toBe("2026-12-07");
  });

  it("shows midnight and noon as 12", () => {
    expect(renderTemplate(tpl("t", "{{time}}"), { now: new Date("2026-12-07T00:05:00Z") }).content).toBe("12:05 AM");
    expect(renderTemplate(tpl("t", "{{time}}"), { now: new Date("2026-12-07T12:00:00Z") }).content).toBe("12:00 PM");
  });
});

describe("blanks", () => {
  it("lists each blank once, in order, with its suggested answer", () => {
    const fields = templateFields(tpl("{{ask:Meeting|Weekly}}", "{{ask:Attendees}} {{ask:meeting}} {{ ask : Room | Main }}"));
    expect(fields.map((f) => [f.label, f.defaultValue])).toEqual([
      ["Meeting", "Weekly"],
      ["Attendees", ""],
      ["Room", "Main"],
    ]);
  });

  it("fills every blank with the same label, in any case, from one answer", () => {
    const r = renderTemplate(tpl("{{ask:Site}} review", "At {{ask:site}}; {{ask:Lead|TBD}}"), {
      now: NOW,
      values: { SITE: "Plant 2" },
    });
    expect(r.title).toBe("Plant 2 review");
    expect(r.content).toBe("At Plant 2; TBD");
  });

  it("escapes answers in an HTML body but not in markdown", () => {
    const values = { Name: "<b>A & B</b>" };
    expect(renderTemplate(tpl("t", "<p>{{ask:Name}}</p>"), { now: NOW, values }).content).toBe(
      "<p>&lt;b&gt;A &amp; B&lt;/b&gt;</p>"
    );
    expect(renderTemplate(tpl("t", "Hi {{ask:Name}}"), { now: NOW, values }).content).toBe("Hi <b>A & B</b>");
  });
});

describe("titles", () => {
  it("tidies separators left by an empty blank", () => {
    const r = renderTemplate(tpl("Incident — {{ask:What}} — {{date:iso}}", "x"), { now: NOW });
    expect(r.title).toBe("Incident — 2026-12-07");
    expect(renderTemplate(tpl("{{ask:Who}} — notes", "x"), { now: NOW }).title).toBe("notes");
  });

  it("uses the name and date when there is no pattern, and the name if all else is empty", () => {
    expect(renderTemplate({ name: "Standup", titlePattern: "", body: "x" }, { now: NOW, timeZone: "UTC" }).title).toBe(
      "Standup — December 7, 2026"
    );
    expect(renderTemplate({ name: "Standup", titlePattern: "{{ask:X}}", body: "x" }, { now: NOW }).title).toBe("Standup");
  });

  it("fills the project name and leaves unknown braces exactly as written", () => {
    const r = renderTemplate(tpl("{{project}} sync", "{{this}} stays"), { now: NOW, projectName: "Northwind" });
    expect(r.title).toBe("Northwind sync");
    expect(r.content).toBe("{{this}} stays");
  });
});

describe("outline and body kind", () => {
  it("reads section headings from markdown, skipping code", () => {
    expect(templateOutline("# A\ntext\n## **B**\n```\n## not\n```\n### C")).toEqual(["A", "B", "C"]);
  });

  it("reads headings from HTML and tells the two apart", () => {
    expect(templateOutline("<h2>One</h2><p>x</p><h3><em>Two</em></h3>")).toEqual(["One", "Two"]);
    expect(isHtmlBody("<p>x</p>")).toBe(true);
    expect(isHtmlBody("## x")).toBe(false);
  });
});

describe("normalizeTemplateInput", () => {
  it("requires a name and content, and tidies the rest", () => {
    expect(normalizeTemplateInput({ body: "x" })).toMatchObject({ ok: false });
    expect(normalizeTemplateInput({ name: "A" })).toMatchObject({ ok: false });
    const ok = normalizeTemplateInput({ name: "  Weekly   sync ", body: "## A\r\n", icon: "nope", titlePattern: "a\nb" });
    expect(ok).toEqual({
      ok: true,
      value: { name: "Weekly sync", description: "", icon: "file", titlePattern: "a b", body: "## A\n", projectId: null },
    });
  });
});
