"use client";

/**
 * Making or changing a template. The body is markdown with a handful of
 * blanks and dates (see `src/lib/templates/engine.ts`); the Insert row writes
 * them for you, so nobody has to remember the syntax, and Preview shows the
 * note exactly as "Use template" would make it today.
 */

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckSquare, Heading2, Loader2, Table2, TextCursorInput, Type } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MarkdownRenderer } from "@/components/markdown/markdown-renderer";
import { useProjects } from "@/hooks/use-projects";
import { TEMPLATES_KEY, browserTimeZone } from "@/hooks/use-templates";
import { TEMPLATE_VARIABLES, renderTemplate, templateFields } from "@/lib/templates/engine";
import {
  TEMPLATE_ICONS,
  TEMPLATE_LIMITS,
  normalizeTemplateInput,
  type NoteTemplate,
  type TemplateIcon as TemplateIconName,
} from "@/lib/templates/types";
import { TemplateIcon, TEMPLATE_ICON_LABELS } from "./template-icon";

const STARTER_BODY = `## First section
_A hint of what goes here. Type over it when you use the template._

## Action items
- [ ] _Owner · task · due date_
`;

/** Building blocks for the Insert row: what a person would otherwise have to type. */
const BLOCKS: Array<{ label: string; icon: typeof Heading2; text: string }> = [
  { label: "Section", icon: Heading2, text: "\n## New section\n_What goes here_\n" },
  { label: "Filler", icon: Type, text: "_A hint to type over_" },
  { label: "Checklist", icon: CheckSquare, text: "\n- [ ] _First item_\n- [ ] _Second item_\n" },
  {
    label: "Table",
    icon: Table2,
    text: "\n| Item | Owner | Status | Due |\n| --- | --- | --- | --- |\n| _..._ | _..._ | _..._ | _..._ |\n",
  },
];

export function TemplateEditor({ template }: { template?: NoteTemplate }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: projects } = useProjects();
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [icon, setIcon] = useState<TemplateIconName>(template?.icon ?? "file");
  const [titlePattern, setTitlePattern] = useState(template?.titlePattern ?? "");
  const [projectId, setProjectId] = useState(template?.projectId ?? "");
  const [body, setBody] = useState(template?.body ?? STARTER_BODY);
  const [saving, setSaving] = useState(false);
  const [askLabel, setAskLabel] = useState("");

  const fields = useMemo(() => templateFields({ titlePattern, body }), [titlePattern, body]);
  const preview = useMemo(() => {
    // Show each blank with its own name, so the preview says where answers land.
    const values = Object.fromEntries(fields.map((f) => [f.label, f.defaultValue || `[${f.label}]`]));
    return renderTemplate(
      { name: name || "Untitled template", titlePattern, body },
      {
        now: new Date(),
        timeZone: browserTimeZone(),
        values,
        projectName: projects?.find((p) => p.id === projectId)?.name ?? null,
      }
    );
  }, [name, titlePattern, body, fields, projects, projectId]);

  const insert = (text: string) => {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const next = body.slice(0, start) + text + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const caret = start + text.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const insertAsk = () => {
    const label = askLabel.replace(/[{}|]/g, "").trim();
    if (!label) {
      toast.error("Name the blank first, e.g. Attendees");
      return;
    }
    insert(`{{ask:${label}}}`);
    setAskLabel("");
  };

  const save = async () => {
    const input = normalizeTemplateInput({ name, description, icon, titlePattern, body, projectId });
    if (!input.ok) {
      toast.error(input.error);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(template ? `/api/templates/${encodeURIComponent(template.id)}` : "/api/templates", {
        method: template ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input.value),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The template could not be saved.");
      queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY });
      toast.success(template ? "Template saved" : "Template created", {
        action: {
          label: "Use it",
          onClick: () => router.push(`/templates?use=${encodeURIComponent(data.template.id)}`),
        },
      });
      router.push("/templates");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The template could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" asChild className="min-h-11 min-w-11 md:min-h-9 md:min-w-9">
          <Link href="/templates" aria-label="Back to templates">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <h1 className="flex-1 text-2xl font-semibold tracking-tight">
          {template ? "Edit template" : "New template"}
        </h1>
        <Button onClick={save} disabled={saving} className="min-h-11 md:min-h-9">
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tpl-name">Name</Label>
          <Input
            id="tpl-name"
            value={name}
            maxLength={TEMPLATE_LIMITS.name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Weekly team meeting"
            className="min-h-11 text-base md:min-h-9 md:text-sm"
            autoFocus={!template}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Icon</Label>
          <Select value={icon} onValueChange={(v) => setIcon(v as TemplateIconName)}>
            <SelectTrigger className="min-h-11 w-full md:min-h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TEMPLATE_ICONS.map((i) => (
                <SelectItem key={i} value={i}>
                  <span className="flex items-center gap-2">
                    <TemplateIcon name={i} className="h-4 w-4" />
                    {TEMPLATE_ICON_LABELS[i]}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="tpl-description">Description</Label>
          <Input
            id="tpl-description"
            value={description}
            maxLength={TEMPLATE_LIMITS.description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="When to use it, in a sentence"
            className="min-h-11 text-base md:min-h-9 md:text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tpl-title">Title of each new note</Label>
          <Input
            id="tpl-title"
            value={titlePattern}
            maxLength={TEMPLATE_LIMITS.titlePattern}
            onChange={(e) => setTitlePattern(e.target.value)}
            placeholder={`${name || "Template name"} — {{date}}`}
            className="min-h-11 text-base md:min-h-9 md:text-sm"
          />
          <p className="text-xs text-muted-foreground">Today it would be: {preview.title}</p>
        </div>
        <div className="space-y-1.5">
          <Label>File new notes in</Label>
          <Select value={projectId || "none"} onValueChange={(v) => setProjectId(v === "none" ? "" : v)}>
            <SelectTrigger className="min-h-11 w-full md:min-h-9">
              <SelectValue placeholder="No project" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No project</SelectItem>
              {(projects ?? []).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Tabs defaultValue="write" className="space-y-3">
        <TabsList>
          <TabsTrigger value="write" className="min-h-10">Write</TabsTrigger>
          <TabsTrigger value="preview" className="min-h-10">Preview</TabsTrigger>
        </TabsList>

        <TabsContent value="write" className="space-y-3">
          <div className="space-y-2 rounded-lg border p-3">
            <p className="bp-eyebrow text-muted-foreground">Insert</p>
            <div className="flex flex-wrap gap-2">
              {BLOCKS.map((b) => (
                <Button
                  key={b.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 md:min-h-8"
                  onClick={() => insert(b.text)}
                >
                  <b.icon className="mr-1.5 h-4 w-4" />
                  {b.label}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {TEMPLATE_VARIABLES.filter((v) => !v.token.startsWith("{{ask")).map((v) => (
                <Button
                  key={v.token}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 border border-dashed md:min-h-8"
                  title={`${v.token} → ${v.example}`}
                  onClick={() => insert(v.token)}
                >
                  {v.label}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <TextCursorInput className="h-4 w-4 text-muted-foreground" aria-hidden />
              <Input
                value={askLabel}
                onChange={(e) => setAskLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    insertAsk();
                  }
                }}
                placeholder="Blank to fill in, e.g. Attendees"
                aria-label="Name of a blank to fill in"
                className="min-h-11 max-w-xs flex-1 text-base md:min-h-8 md:text-sm"
              />
              <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-8" onClick={insertAsk}>
                Add blank
              </Button>
            </div>
            {fields.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Asks for: {fields.map((f) => f.label).join(", ")}
              </p>
            )}
          </div>

          <Textarea
            ref={bodyRef}
            variant="boxed"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            aria-label="Template content"
            spellCheck
            className="min-h-[50dvh] font-mono text-base leading-6 md:text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Markdown: <code>##</code> for a section, <code>- [ ]</code> for a checkbox, <code>_text_</code> for
            filler in italics. Blanks look like <code>{"{{ask:Attendees}}"}</code>; add{" "}
            <code>{"|answer"}</code> for a suggested answer.
          </p>
        </TabsContent>

        <TabsContent value="preview">
          <div className="rounded-lg border p-4">
            <h2 className="mb-3 text-xl font-semibold tracking-tight">{preview.title}</h2>
            <MarkdownRenderer content={preview.content} />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
