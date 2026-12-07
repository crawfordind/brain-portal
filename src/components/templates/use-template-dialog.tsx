"use client";

/**
 * Using a template: fill in its blanks, check the title, pick a project, and
 * get a note. One screen, every field optional, so the common case is a
 * single tap on "Create note".
 */

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProjects } from "@/hooks/use-projects";
import { TEMPLATES_KEY, browserTimeZone } from "@/hooks/use-templates";
import { renderTemplate, templateFields, templateOutline } from "@/lib/templates/engine";
import type { NoteTemplate } from "@/lib/templates/types";
import { TemplateIcon } from "./template-icon";

interface PreviousSummary {
  from: { id: string; slug: string; title: string; createdAt: string };
  openItems: number;
}

interface ContinuationResult {
  carried: number;
  dropped: number;
  context: { status: "added" | "none" | "skipped"; added: number; reason?: string };
}

/** One line for the toast: what was carried, and whether the AI lines made it. */
function continuationSummary(c: ContinuationResult | null | undefined): string | undefined {
  if (!c) return undefined;
  const parts = [
    c.carried ? `${c.carried} open item${c.carried === 1 ? "" : "s"} carried over` : "Nothing open to carry over",
  ];
  if (c.dropped) parts.push(`${c.dropped} finished left behind`);
  if (c.context.status === "added") parts.push(`context added to ${c.context.added} section${c.context.added === 1 ? "" : "s"}`);
  if (c.context.status === "skipped" && c.context.reason) parts.push(`no AI context: ${c.context.reason}`);
  return parts.join(" · ") + ".";
}

interface UseTemplateDialogProps {
  template: NoteTemplate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** File the note here unless the person picks otherwise (e.g. from a project). */
  defaultProjectId?: string | null;
}

export function UseTemplateDialog({ template, open, onOpenChange, defaultProjectId }: UseTemplateDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[100dvh] overflow-y-auto sm:max-w-lg">
        {template && (
          // Keyed so a different template starts with fresh answers.
          <UseTemplateForm
            key={template.id}
            template={template}
            defaultProjectId={defaultProjectId}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function UseTemplateForm({
  template,
  defaultProjectId,
  onDone,
}: {
  template: NoteTemplate;
  defaultProjectId?: string | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: projects } = useProjects();
  const fields = useMemo(() => templateFields(template), [template]);
  const outline = useMemo(() => templateOutline(template.body), [template.body]);

  const [values, setValues] = useState<Record<string, string>>({});
  const [title, setTitle] = useState<string | null>(null); // null = follow the template
  const [projectId, setProjectId] = useState<string>(defaultProjectId ?? template.projectId ?? "");
  const [creating, setCreating] = useState(false);
  const [buildOn, setBuildOn] = useState(true);

  // The last note made from this template, if any: the new one builds on it.
  const { data: previous } = useQuery({
    queryKey: [...TEMPLATES_KEY, template.id, "previous"],
    queryFn: async (): Promise<PreviousSummary | null> => {
      const res = await fetch(`/api/templates/${encodeURIComponent(template.id)}/use`);
      if (!res.ok) return null;
      return ((await res.json()) as { previous: PreviousSummary | null }).previous;
    },
    staleTime: 30_000,
  });
  const continuing = Boolean(previous) && buildOn;

  const projectName = projects?.find((p) => p.id === projectId)?.name ?? null;
  const suggestedTitle = useMemo(
    () =>
      renderTemplate(template, {
        now: new Date(),
        timeZone: browserTimeZone(),
        values,
        projectName,
      }).title,
    [template, values, projectName]
  );

  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(template.id)}/use`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          values,
          timeZone: browserTimeZone(),
          projectId: projectId || null,
          title: title ?? undefined,
          continuePrevious: buildOn,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The note could not be created.");
      queryClient.invalidateQueries({ queryKey: ["notes"] });
      queryClient.invalidateQueries({ queryKey: ["stream"] });
      queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY });
      toast.success(`Created "${data.note.title}"`, { description: continuationSummary(data.note.continuation) });
      onDone();
      router.push(`/notes/${data.note.slug}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The note could not be created.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
      className="space-y-5"
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <TemplateIcon name={template.icon} className="h-5 w-5 text-primary" />
          {template.name}
        </DialogTitle>
        <DialogDescription>
          {outline.length > 0
            ? `${outline.length} section${outline.length === 1 ? "" : "s"}: ${outline.slice(0, 4).join(", ")}${outline.length > 4 ? "…" : ""}`
            : template.description || "A new note from this template."}
        </DialogDescription>
      </DialogHeader>

      {fields.length > 0 && (
        <div className="space-y-3">
          {fields.map((field, i) => (
            <div key={field.key} className="space-y-1.5">
              <Label htmlFor={`tpl-field-${field.key}`}>{field.label}</Label>
              <Input
                id={`tpl-field-${field.key}`}
                value={values[field.label] ?? ""}
                placeholder={field.defaultValue || "Optional"}
                onChange={(e) => setValues((v) => ({ ...v, [field.label]: e.target.value }))}
                className="min-h-11 text-base md:min-h-9 md:text-sm"
                autoFocus={i === 0}
              />
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="tpl-title">Note title</Label>
        <Input
          id="tpl-title"
          value={title ?? suggestedTitle}
          onChange={(e) => setTitle(e.target.value)}
          className="min-h-11 text-base md:min-h-9 md:text-sm"
          autoFocus={fields.length === 0}
        />
      </div>

      <div className="space-y-1.5">
        <Label>Project</Label>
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

      {previous && (
        <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
          <div className="flex items-start gap-3">
            <History className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0 flex-1 space-y-0.5">
              <Label htmlFor="tpl-build-on" className="font-medium">
                Pick up where the last one left off
              </Label>
              <p className="text-sm text-muted-foreground">
                From <span className="font-medium text-foreground">{previous.from.title}</span>.{" "}
                {previous.openItems > 0
                  ? `${previous.openItems} open item${previous.openItems === 1 ? "" : "s"} carry over; finished ones are left behind.`
                  : "Nothing was left open."}{" "}
                AI adds a short &ldquo;Last time&rdquo; note under each section.
              </p>
            </div>
            <Switch id="tpl-build-on" checked={buildOn} onCheckedChange={setBuildOn} className="mt-0.5" />
          </div>
        </div>
      )}

      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" onClick={onDone} className="min-h-11 md:min-h-9">
          Cancel
        </Button>
        <Button type="submit" disabled={creating} className="min-h-11 md:min-h-9">
          {creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {creating && continuing ? "Reading last time…" : "Create note"}
        </Button>
      </DialogFooter>
    </form>
  );
}
