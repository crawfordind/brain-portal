import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { normalizeTemplateInput } from "@/lib/templates/types";
import {
  TemplateError,
  createTemplate,
  duplicateTemplate,
  listTemplates,
  templateFromNote,
} from "@/lib/templates/store";

/** GET /api/templates — built-in templates plus this account's own. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { templates, saved } = await listTemplates(user.id);
  return NextResponse.json({ templates, canSave: saved });
}

/**
 * POST /api/templates — save a template. Three ways in:
 *   { name, description, icon, titlePattern, body, projectId }  a new one
 *   { fromNoteId }                                               from a note
 *   { duplicateOf }                                              copy (or customise a built-in)
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    if (typeof body.fromNoteId === "string" && body.fromNoteId) {
      const template = await templateFromNote(user.id, body.fromNoteId);
      return NextResponse.json({ template }, { status: 201 });
    }
    if (typeof body.duplicateOf === "string" && body.duplicateOf) {
      const template = await duplicateTemplate(user.id, body.duplicateOf);
      return NextResponse.json({ template }, { status: 201 });
    }
    const input = normalizeTemplateInput(body);
    if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });
    const template = await createTemplate(user.id, input.value);
    return NextResponse.json({ template }, { status: 201 });
  } catch (error) {
    if (error instanceof TemplateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Template save failed:", error);
    return NextResponse.json({ error: "The template could not be saved." }, { status: 500 });
  }
}
