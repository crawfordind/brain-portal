import { describe, it, expect } from "vitest";
import {
  HEAD_ROW_CLASS,
  STACK_CLASS,
  addClassToTag,
  labelHtmlTables,
  labelsForRow,
  planTable,
} from "@/lib/tables/responsive";

const cell = (text: string, header = false, colspan?: number) => ({ text, header, colspan });

describe("planTable", () => {
  it("stacks a table with a header row and three or more columns", () => {
    const plan = planTable([
      [cell("Asset", true), cell("Status", true), cell("Owner", true)],
      [cell("Boiler"), cell("Open"), cell("Sam")],
    ]);
    expect(plan.stack).toBe(true);
    expect(plan.labels).toEqual(["Asset", "Status", "Owner"]);
    expect(plan.headerRow).toBe(0);
  });

  it("leaves two-column tables alone: they already fit a phone", () => {
    expect(planTable([[cell("Key", true), cell("Value", true)], [cell("a"), cell("b")]]).stack).toBe(false);
  });

  it("never stacks a table without a header row, which would have no labels", () => {
    expect(planTable([[cell("a"), cell("b"), cell("c")], [cell("d"), cell("e"), cell("f")]]).stack).toBe(false);
  });

  it("never stacks a header with no rows under it", () => {
    expect(planTable([[cell("A", true), cell("B", true), cell("C", true)]]).stack).toBe(false);
  });

  it("spreads a spanning header over the columns it covers", () => {
    const plan = planTable([
      [cell("Item", true), cell("Dates", true, 2)],
      [cell("x"), cell("start"), cell("end")],
    ]);
    expect(plan.columns).toBe(3);
    expect(plan.labels).toEqual(["Item", "Dates", "Dates"]);
  });
});

describe("labelsForRow", () => {
  it("shifts by colspan so a merged cell does not mislabel the rest", () => {
    expect(labelsForRow([{ colspan: 2 }, {}], ["A", "B", "C"])).toEqual(["A", "C"]);
  });
});

describe("labelHtmlTables", () => {
  const table = `<table>
<thead><tr><th>Asset</th><th>Issue</th><th>Owner</th></tr></thead>
<tbody><tr><td>Boiler</td><td>Leak</td><td>Sam</td></tr></tbody>
</table>`;

  it("labels every body cell with its column and marks the table and header row", () => {
    const out = labelHtmlTables(table);
    expect(out).toContain(`<table class="${STACK_CLASS}">`);
    expect(out).toContain(`<tr class="${HEAD_ROW_CLASS}">`);
    expect(out).toContain('<td data-label="Asset">Boiler</td>');
    expect(out).toContain('<td data-label="Owner">Sam</td>');
  });

  it("escapes header text used as a label", () => {
    const out = labelHtmlTables(
      `<table><tr><th>A &amp; "B"</th><th><em>C</em></th><th>D</th></tr><tr><td>1</td><td>2</td><td>3</td></tr></table>`
    );
    expect(out).toContain('data-label="A &amp; &quot;B&quot;"');
    expect(out).toContain('data-label="C"');
  });

  it("keeps a table's existing class and returns untouched HTML when nothing should stack", () => {
    expect(addClassToTag('<table class="x">', STACK_CLASS)).toBe(`<table class="x ${STACK_CLASS}">`);
    const small = "<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>";
    expect(labelHtmlTables(small)).toBe(small);
    expect(labelHtmlTables("<p>no tables</p>")).toBe("<p>no tables</p>");
  });

  it("handles several tables in one document independently", () => {
    const out = labelHtmlTables(`${table}<p>between</p><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`);
    expect(out.match(new RegExp(STACK_CLASS, "g"))).toHaveLength(1);
  });
});
