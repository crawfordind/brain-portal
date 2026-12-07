import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { normalizeTemplateInput } from "@/lib/templates/types";
import { TemplateError, deleteTemplate, getTemplate, updateTemplate } from "@/lib/templates/store";

type Params = { params: Promise<{ id: string }> };

function fail(error: unknown, fallback: string) {
  if (error instanceof TemplateError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(fallback, error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

export async function GET(_request: NextRequest, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const template = await getTemplate(user.id, decodeURIComponent(id));
  if (!template) return NextResponse.json({ error: "Template not found" }, { status: 404 });
  return NextResponse.json({ template });
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const input = normalizeTemplateInput(body);
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });
  try {
    const template = await updateTemplate(user.id, decodeURIComponent(id), input.value);
    return NextResponse.json({ template });
  } catch (error) {
    return fail(error, "The template could not be saved.");
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  try {
    const removed = await deleteTemplate(user.id, decodeURIComponent(id));
    if (!removed) return NextResponse.json({ error: "Template not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return fail(error, "The template could not be deleted.");
  }
}
