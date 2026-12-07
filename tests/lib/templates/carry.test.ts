import { describe, expect, it } from "vitest";
import {
  carryForward,
  insertSectionContext,
  isFiller,
  openItems,
  sectionKey,
  writtenSections,
} from "@/lib/templates/carry";
import { findBuiltinTemplate } from "@/lib/templates/builtins";
import { renderTemplate } from "@/lib/templates/engine";
import { htmlToMarkdown } from "@/lib/export/markdown-export";
import { markdownToHtml } from "@/lib/markdown/utils";

const ops = findBuiltinTemplate("builtin:weekly-operations-meeting")!;
const render = (iso: string) =>
  renderTemplate(ops, { now: new Date(iso), timeZone: "UTC", values: { Facilitator: "Sam", Attendees: "Team" } })
    .content;

/** Last week's meeting, as someone actually filled it in. */
function lastWeek(): string {
  return render("2026-11-30T09:00:00Z")
    .replace(
      "_Injuries, near misses, hazards found this week, and any corrective actions still open._",
      "Wet floor near dock 3; mat ordered."
    )
    .replace(
      "| _e.g. HVAC unit 2_ | _Filter change overdue_ | _Open_ | _Name_ | _Date_ |",
      [
        "| HVAC unit 2 | Filter change overdue | Open | Lee | Dec 4 |",
        "| Dock door | Sensor fault | Done | Ana | Dec 1 |",
        "| Boiler | Annual service | In progress | Lee | Dec 12 |",
      ].join("\n")
    )
    .replace(
      "- [ ] _Owner · task · due date_",
      ["- [ ] Lee · get roof quote · Fri", "- [x] Ana · post holiday rota · Wed", "- [ ] Sam · renew fire permit"].join(
        "\n"
      )
    );
}

describe("sectionKey", () => {
  it("ignores numbering, case and punctuation", () => {
    expect(sectionKey("4. Maintenance and work orders")).toBe("maintenance and work orders");
    expect(sectionKey("4\\. Maintenance and Work Orders")).toBe("maintenance and work orders");
    expect(sectionKey("Last week's action items")).toBe("last week s action items");
  });
});

describe("isFiller", () => {
  it("knows a hint from real text", () => {
    expect(isFiller("_Owner · task · due date_")).toBe(true);
    expect(isFiller("*hint*")).toBe(true);
    expect(isFiller("")).toBe(true);
    expect(isFiller("Lee · get roof quote")).toBe(false);
    expect(isFiller("_draft_ then send")).toBe(false);
  });
});

describe("openItems", () => {
  it("keeps unticked items and unfinished rows, and counts what was finished", () => {
    const { sections, dropped } = openItems(lastWeek());
    const actions = sections.find((s) => s.key === "action items")!;
    expect(actions.tasks).toEqual(["Lee · get roof quote · Fri", "Sam · renew fire permit"]);
    const maint = sections.find((s) => s.key === "maintenance and work orders")!;
    expect(maint.tables[0].rows.map((r) => r[0])).toEqual(["HVAC unit 2", "Boiler"]);
    expect(dropped).toBe(2); // the posted rota and the fixed dock door
  });

  it("never carries a template's own placeholders", () => {
    expect(openItems(render("2026-11-30T09:00:00Z")).sections).toEqual([]);
  });

  it("does not treat a table without a status column as work", () => {
    expect(openItems("## Team\n| Name | Role |\n| --- | --- |\n| Ana | Lead |\n").sections).toEqual([]);
  });
});

describe("carryForward", () => {
  const next = render("2026-12-07T09:00:00Z");

  it("moves open actions into last week's action items, replacing the placeholder", () => {
    const { content, carried, replaced } = carryForward(lastWeek(), next, { since: "Nov 30" });
    const section = content.split("## 2. Last week's action items")[1].split("## 3.")[0];
    expect(section).toContain("- [ ] Lee · get roof quote · Fri _(open since Nov 30)_");
    expect(section).toContain("- [ ] Sam · renew fire permit _(open since Nov 30)_");
    expect(section).not.toContain("_Carry over anything not finished_");
    expect(content).not.toContain("post holiday rota");
    // This week's own action list is left blank for this week.
    expect(content.split("## Action items")[1]).toContain("- [ ] _Owner · task · due date_");
    expect(carried).toBe(4);
    expect(replaced).toBe(2);
  });

  it("moves unfinished rows into the same table and drops finished ones", () => {
    const { content } = carryForward(lastWeek(), next, { since: "Nov 30" });
    const section = content.split("## 4. Maintenance and work orders")[1].split("## 5.")[0];
    expect(section).toContain("| HVAC unit 2 | Filter change overdue | Open _(open since Nov 30)_ | Lee | Dec 4 |");
    expect(section).toContain("| Boiler |");
    expect(section).not.toContain("Dock door");
    expect(section).not.toContain("_e.g. HVAC unit 2_");
    // Still a well-formed table: header, separator, rows.
    const rows = section.trim().split("\n").filter((l) => l.startsWith("|"));
    expect(rows).toHaveLength(4);
  });

  it("keeps the original date when an item goes round again", () => {
    const week2 = carryForward(lastWeek(), next, { since: "Nov 30" }).content;
    const week3 = carryForward(week2, render("2026-12-14T09:00:00Z"), { since: "Dec 7" }).content;
    expect(week3).toContain("Sam · renew fire permit _(open since Nov 30)_");
    expect(week3).not.toContain("Dec 7)");
    expect(week3.match(/renew fire permit/g)).toHaveLength(1);
  });

  it("keeps items whose heading is gone under Carried over", () => {
    const prev = "## Vendors\n- [ ] Call the linen supplier\n";
    const { content, carried } = carryForward(prev, "## Agenda\n_Hint_\n");
    expect(content).toContain("## Carried over");
    expect(content).toContain("### Vendors");
    expect(content).toContain("- [ ] Call the linen supplier");
    expect(carried).toBe(1);
  });

  it("changes nothing when the last note had nothing open", () => {
    expect(carryForward(render("2026-11-30T09:00:00Z"), next).content).toBe(next);
  });

  it("reads a note the editor saved as HTML", () => {
    const html = markdownToHtml(lastWeek());
    const { content, carried } = carryForward(htmlToMarkdown(html), next, { since: "Nov 30" });
    expect(carried).toBe(4);
    expect(content).toContain("Sam · renew fire permit");
    expect(content).toContain("| Boiler |");
  });
});

describe("writtenSections", () => {
  it("lists only sections with something written beyond the hints", () => {
    const keys = writtenSections(lastWeek()).map((s) => s.key);
    expect(keys).toContain("safety and incidents");
    expect(keys).toContain("maintenance and work orders");
    expect(keys).toContain("action items");
    expect(keys).not.toContain("staffing and scheduling");
  });
});

describe("insertSectionContext", () => {
  it("puts one quoted line under the matching heading, once", () => {
    const ctx = new Map([["safety and incidents", "Wet floor at dock 3; a mat was ordered."]]);
    const once = insertSectionContext(render("2026-12-07T09:00:00Z"), ctx);
    expect(once.added).toBe(1);
    expect(once.content).toContain(
      "## 1. Safety and incidents\n> **Last time:** Wet floor at dock 3; a mat was ordered.\n"
    );
    expect(insertSectionContext(once.content, ctx).added).toBe(0);
  });
});
