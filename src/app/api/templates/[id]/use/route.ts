import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { TemplateError, createNoteFromTemplate, getTemplate } from "@/lib/templates/store";
import { TEMPLATE_LIMITS } from "@/lib/templates/types";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/templates/[id]/use — make a note from a template.
 * Body: { values?: { [label]: answer }, timeZone?, projectId?: string | null, title? }
 *
 * The browser sends its zone: the server runs in UTC, and "today" in a
 * template must be the writer's day, not tomorrow for an evening meeting.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    // An empty body is fine: every blank has a default.
  }

  const template = await getTemplate(user.id, decodeURIComponent(id));
  if (!template) return NextResponse.json({ error: "Template not found" }, { status: 404 });

  const values: Record<string, string> = {};
  if (body.values && typeof body.values === "object") {
    for (const [label, value] of Object.entries(body.values as Record<string, unknown>)) {
      if (typeof value === "string") values[label.slice(0, 120)] = value.slice(0, TEMPLATE_LIMITS.fieldValue);
    }
  }

  try {
    const note = await createNoteFromTemplate(user.id, template, {
      values,
      timeZone: typeof body.timeZone === "string" ? body.timeZone : null,
      projectId:
        body.projectId === null ? null : typeof body.projectId === "string" && body.projectId ? body.projectId : undefined,
      title: typeof body.title === "string" ? body.title : null,
    });
    return NextResponse.json({ note }, { status: 201 });
  } catch (error) {
    if (error instanceof TemplateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Creating a note from a template failed:", error);
    return NextResponse.json({ error: "The note could not be created." }, { status: 500 });
  }
}
