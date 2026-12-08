import { describe, it, expect } from "vitest";
import { markdownToHtml } from "@/lib/markdown/utils";

describe("markdownToHtml task lists", () => {
  it("writes checkboxes the way the editor reads them, keeping their state", () => {
    const html = markdownToHtml("- [ ] call the vendor\n- [x] **order filters**\n");
    expect(html).toContain('<ul data-type="taskList">');
    expect(html).toContain('<li data-type="taskItem" data-checked="false"><p>call the vendor</p></li>');
    expect(html).toContain('<li data-type="taskItem" data-checked="true"><p><strong>order filters</strong></p></li>');
    expect(html).not.toContain("<input");
  });

  it("keeps a nested list outside the item's paragraph", () => {
    const html = markdownToHtml("- [ ] parent\n  - [ ] child\n");
    expect(html).toContain('<p>parent</p><ul data-type="taskList">');
  });

  it("keeps state as text in a list that mixes tasks and bullets", () => {
    const html = markdownToHtml("- [x] done\n- plain\n");
    expect(html).toContain("[x] done");
    expect(html).not.toContain("taskItem");
  });

  it("leaves ordinary lists alone", () => {
    expect(markdownToHtml("- a\n- b\n")).toBe("<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n");
  });
});
