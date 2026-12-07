/**
 * Tables in a note stack into cards on a narrow screen, and stay editable.
 *
 * The editor's tables are ProseMirror nodes, so the labels cannot be written
 * into the stored HTML (they would go stale the moment a header is renamed).
 * Instead this plugin decorates the live document: the table gets the stack
 * class, its header row is marked, and each body cell carries its column name
 * in `data-label`. Decorations are display-only, never saved, and recomputed
 * only when the document changes. The rules are `planTable` /
 * `labelsForRow` in `src/lib/tables/responsive.ts`, shared with the
 * read-only renderers; the look is `src/styles/tables.css`.
 */

import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import {
  HEAD_ROW_CLASS,
  STACK_CLASS,
  labelsForRow,
  planTable,
} from "@/lib/tables/responsive";

const key = new PluginKey<DecorationSet>("responsiveTables");

function cellColspan(cell: PMNode): number {
  const span = Number(cell.attrs?.colspan ?? 1);
  return Number.isFinite(span) && span > 0 ? span : 1;
}

export function buildTableDecorations(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name !== "table") return true;

    const rows: PMNode[] = [];
    node.forEach((row) => rows.push(row));

    const plan = planTable(
      rows.map((row) => {
        const cells: Array<{ text: string; header: boolean; colspan: number }> = [];
        row.forEach((cell) =>
          cells.push({
            text: cell.textContent,
            header: cell.type.name === "tableHeader",
            colspan: cellColspan(cell),
          })
        );
        return cells;
      })
    );
    if (!plan.stack) return false;

    decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: STACK_CLASS }));

    node.forEach((row, rowOffset, rowIndex) => {
      const rowPos = pos + 1 + rowOffset;
      if (rowIndex === plan.headerRow) {
        decorations.push(Decoration.node(rowPos, rowPos + row.nodeSize, { class: HEAD_ROW_CLASS }));
        return;
      }
      const cells: PMNode[] = [];
      row.forEach((cell) => cells.push(cell));
      const labels = labelsForRow(cells.map((c) => ({ colspan: cellColspan(c) })), plan.labels);
      row.forEach((cell, cellOffset, cellIndex) => {
        const label = labels[cellIndex];
        if (!label) return;
        const cellPos = rowPos + 1 + cellOffset;
        decorations.push(Decoration.node(cellPos, cellPos + cell.nodeSize, { "data-label": label }));
      });
    });

    // Tables do not nest in this schema; nothing inside needs a visit.
    return false;
  });

  return DecorationSet.create(doc, decorations);
}

export const ResponsiveTables = Extension.create({
  name: "responsiveTables",

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_config, state) => buildTableDecorations(state.doc),
          apply: (tr, previous) => (tr.docChanged ? buildTableDecorations(tr.doc) : previous),
        },
        props: {
          decorations(state) {
            return key.getState(state);
          },
        },
      }),
    ];
  },
});
