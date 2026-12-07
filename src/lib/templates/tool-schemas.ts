/**
 * Input shapes for the template MCP tools, shared by the registrations
 * (`src/mcp/tools/templates.ts`) and the catalog (`src/lib/mcp/catalog.ts`),
 * so the two cannot drift.
 */

import { z } from "zod";

export const listTemplatesShape = {};

export const createNoteFromTemplateShape = {
  template: z
    .string()
    .min(1)
    .describe(
      'Which template: its id from list_templates, or its name as the user says it ("weekly operations meeting", "meeting notes"). A unique part of a name also works.'
    ),
  values: z
    .record(z.string(), z.string())
    .optional()
    .describe(
      'Answers for the template\'s blanks, keyed by the blank\'s label from list_templates, e.g. { "Attendees": "Sam, Alex" }. Blanks left out use their suggested answer or stay empty.'
    ),
  project_id: z.string().optional().describe("File the note in this project instead of the template's default."),
  title: z.string().optional().describe("Use this title instead of the template's."),
  time_zone: z
    .string()
    .optional()
    .describe('The user\'s IANA time zone (e.g. "America/New_York"), so {{date}} is their day. Defaults to their saved notification zone, else UTC.'),
};
