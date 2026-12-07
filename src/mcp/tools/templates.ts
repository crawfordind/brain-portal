/**
 * MCP Tools: note templates.
 *
 * "Start my ops meeting notes" is `create_note_from_template` with
 * `template: "weekly operations meeting"`. Same store and engine as the web
 * app (`src/lib/templates/*`); no SQL of its own beyond reading the user's
 * saved time zone.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { queryOne } from "@/lib/db/client";
import { absoluteUrl } from "@/lib/app-url";
import { errorResult, type ToolContext } from "../guard";
import { templateFields, templateOutline } from "@/lib/templates/engine";
import {
  TemplateError,
  createNoteFromTemplate,
  findTemplate,
  listTemplates,
} from "@/lib/templates/store";
import { createNoteFromTemplateShape, listTemplatesShape } from "@/lib/templates/tool-schemas";

function json(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

async function savedTimeZone(userId: string): Promise<string | null> {
  try {
    const row = await queryOne<{ timezone: string | null }>(
      "SELECT timezone FROM notification_preferences WHERE user_id = ?",
      [userId]
    );
    return row?.timezone ?? null;
  } catch {
    return null;
  }
}

export function registerTemplateTools(server: McpServer, ctx: ToolContext) {
  server.tool(
    "list_templates",
    "List the note templates this account can use (built-in and its own), with each template's sections and the blanks it asks for.",
    listTemplatesShape,
    async () => {
      const guard = ctx.guard("notes:read");
      if (!guard.ok) return errorResult(guard);
      const { templates } = await listTemplates(guard.userId);
      return json({
        count: templates.length,
        templates: templates.map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description,
          builtin: t.builtin,
          title_pattern: t.titlePattern,
          sections: templateOutline(t.body),
          blanks: templateFields(t).map((f) => ({ label: f.label, suggested: f.defaultValue || null })),
          project_id: t.projectId,
        })),
      });
    }
  );

  server.tool(
    "create_note_from_template",
    'Create a note from a template, e.g. "start this week\'s ops meeting notes". Dates in the template are filled in for today in the user\'s zone; answers fill its blanks. Returns the new note\'s id and link.',
    createNoteFromTemplateShape,
    async (params) => {
      const guard = ctx.guard("notes:write");
      if (!guard.ok) return errorResult(guard);
      const userId = guard.userId;

      const template = await findTemplate(userId, params.template);
      if (!template) {
        return fail(`No template matches "${params.template}". Call list_templates to see the ones available.`);
      }

      try {
        const note = await createNoteFromTemplate(userId, template, {
          values: params.values,
          projectId: params.project_id,
          title: params.title,
          timeZone: params.time_zone || (await savedTimeZone(userId)),
          stamp: ctx.provenance(),
          continuePrevious: params.continue_previous !== false,
        });
        const c = note.continuation;
        return json({
          success: true,
          note_id: note.id,
          slug: note.slug,
          title: note.title,
          template: { id: template.id, name: template.name },
          open_url: absoluteUrl(`/notes/${note.slug}`),
          continued_from: c ? { note_id: c.from.id, title: c.from.title } : null,
          carried_over: c?.carried ?? 0,
          left_behind_finished: c?.dropped ?? 0,
          last_time_context: c ? c.context : null,
          message:
            `Created "${note.title}" from the "${template.name}" template.` +
            (c ? ` Built on "${c.from.title}": ${c.carried} open item(s) carried over, ${c.dropped} finished left behind.` : ""),
        });
      } catch (error) {
        if (error instanceof TemplateError) return fail(error.message);
        throw error;
      }
    }
  );
}
