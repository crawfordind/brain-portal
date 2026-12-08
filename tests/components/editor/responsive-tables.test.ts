import { describe, it, expect, afterEach } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import { ResponsiveTables } from "@/components/editor/extensions/responsive-tables";
import { HEAD_ROW_CLASS, STACK_CLASS } from "@/lib/tables/responsive";

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

function make(content: string) {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, Table.configure({ resizable: true }), TableRow, TableHeader, TableCell, ResponsiveTables],
    content,
  });
  return editor;
}

const TABLE =
  "<table><tr><th>Asset</th><th>Status</th><th>Owner</th></tr><tr><td>Boiler</td><td>Open</td><td>Sam</td></tr></table>";

describe("ResponsiveTables (editor)", () => {
  it("labels each body cell with its column while the table stays editable", () => {
    const dom = make(TABLE).view.dom;
    expect(dom.querySelector(`.${STACK_CLASS}`)).not.toBeNull();
    expect(dom.querySelector(`tr.${HEAD_ROW_CLASS}`)).not.toBeNull();
    const labels = [...dom.querySelectorAll("td")].map((td) => td.getAttribute("data-label"));
    expect(labels).toEqual(["Asset", "Status", "Owner"]);
  });

  it("follows a renamed header, and never writes labels into the saved note", () => {
    const e = make(TABLE);
    let from = -1;
    e.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === "Owner") from = pos;
    });
    e.chain().insertContentAt({ from, to: from + "Owner".length }, "Lead").run();
    const labels = [...e.view.dom.querySelectorAll("td")].map((td) => td.getAttribute("data-label"));
    expect(labels).toEqual(["Asset", "Status", "Lead"]);
    expect(e.getHTML()).not.toContain("data-label");
    expect(e.getHTML()).not.toContain(STACK_CLASS);
  });

  it("leaves a two-column table as a grid", () => {
    const dom = make("<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>").view.dom;
    expect(dom.querySelector(`.${STACK_CLASS}`)).toBeNull();
  });
});
