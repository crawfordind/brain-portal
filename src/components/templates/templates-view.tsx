"use client";

/**
 * `/templates`: every template this account can use, and the way to make
 * more. Built-ins come with the app; "Customize" copies one into the person's
 * own templates and that copy takes its place. `?use=<id>` opens a template's
 * dialog straight away (the command palette and "New note" link here).
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Pencil, Copy, Trash2, Plus, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { PageHeader, SectionHeading } from "@/components/layout/page-header";
import { TEMPLATES_KEY, useTemplates } from "@/hooks/use-templates";
import { templateFields, templateOutline } from "@/lib/templates/engine";
import type { NoteTemplate } from "@/lib/templates/types";
import { TemplateIcon } from "./template-icon";
import { UseTemplateDialog } from "./use-template-dialog";

export function TemplatesView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { data, isLoading } = useTemplates();
  const [using, setUsing] = useState<NoteTemplate | null>(null);

  const templates = useMemo(() => data?.templates ?? [], [data]);
  const own = templates.filter((t) => !t.builtin);
  const builtins = templates.filter((t) => t.builtin);
  const canSave = data?.canSave ?? true;
  const projectId = searchParams.get("projectId");

  // `?use=<id>` opens that template's dialog once the list has loaded.
  const useParam = searchParams.get("use");
  useEffect(() => {
    if (!useParam || templates.length === 0) return;
    const match = templates.find((t) => t.id === useParam);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opening a dialog from the URL once data arrives
    if (match) setUsing(match);
  }, [useParam, templates]);

  const copy = async (template: NoteTemplate) => {
    const res = await fetch("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ duplicateOf: template.id }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(body.error || "Could not copy that template.");
      return;
    }
    queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY });
    router.push(`/templates/${body.template.id}`);
  };

  const remove = async (template: NoteTemplate) => {
    const ok = await confirm({
      title: `Delete "${template.name}"?`,
      description: template.basedOn?.startsWith("builtin:")
        ? "Your changes are lost and the original built-in template comes back. Notes already made from it are not affected."
        : "Notes already made from it are not affected.",
      destructive: true,
      confirmLabel: "Delete",
    });
    if (!ok) return;
    const res = await fetch(`/api/templates/${encodeURIComponent(template.id)}`, { method: "DELETE" });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      toast.error(body.error || "Could not delete that template.");
      return;
    }
    queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY });
    toast.success("Template deleted");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Templates"
        summary={
          isLoading
            ? "Loading…"
            : own.length > 0
              ? `${own.length} of yours · ${builtins.length} built in`
              : "Start a note with its structure already in place"
        }
        actions={
          canSave ? (
            <Button asChild className="min-h-11 md:min-h-9">
              <Link href="/templates/new">
                <Plus className="mr-1.5 h-4 w-4" />
                New template
              </Link>
            </Button>
          ) : null
        }
      />

      {!canSave && (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          The built-in templates work now. Saving your own needs a one-time database update on this server
          (<code>npm run db:migrate</code>).
        </p>
      )}

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : (
        <>
          {own.length > 0 && (
            <section className="space-y-2">
              <SectionHeading label="Yours" count={own.length} tone="accent" />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {own.map((t) => (
                  <TemplateCard
                    key={t.id}
                    template={t}
                    onUse={() => setUsing(t)}
                    menu={
                      <>
                        <DropdownMenuItem asChild>
                          <Link href={`/templates/${t.id}`}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Edit
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => copy(t)}>
                          <Copy className="mr-2 h-4 w-4" />
                          Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => remove(t)} className="text-destructive focus:text-destructive">
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </>
                    }
                  />
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <SectionHeading label="Built in" count={builtins.length} tone="calm" />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {builtins.map((t) => (
                <TemplateCard
                  key={t.id}
                  template={t}
                  onUse={() => setUsing(t)}
                  menu={
                    canSave ? (
                      <DropdownMenuItem onClick={() => copy(t)}>
                        <Wand2 className="mr-2 h-4 w-4" />
                        Customize
                      </DropdownMenuItem>
                    ) : null
                  }
                />
              ))}
            </div>
          </section>
        </>
      )}

      <UseTemplateDialog
        template={using}
        open={using !== null}
        onOpenChange={(open) => {
          if (open) return;
          setUsing(null);
          if (useParam) router.replace("/templates");
        }}
        defaultProjectId={projectId}
      />
    </div>
  );
}

function TemplateCard({
  template,
  onUse,
  menu,
}: {
  template: NoteTemplate;
  onUse: () => void;
  menu: React.ReactNode;
}) {
  const sections = templateOutline(template.body).length;
  const blanks = templateFields(template).length;
  const meta = [
    sections ? `${sections} section${sections === 1 ? "" : "s"}` : null,
    blanks ? `${blanks} to fill in` : null,
    template.useCount ? `used ${template.useCount}×` : null,
  ].filter(Boolean);

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <TemplateIcon name={template.icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-tight">{template.name}</h3>
          {meta.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{meta.join(" · ")}</p>}
        </div>
        {menu && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="-mr-2 -mt-1 min-h-11 min-w-11 md:min-h-9 md:min-w-9"
                aria-label={`More for ${template.name}`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">{menu}</DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {template.description && (
        <p className="line-clamp-3 text-sm text-muted-foreground">{template.description}</p>
      )}
      <Button onClick={onUse} variant="secondary" className="mt-auto min-h-11 w-full md:min-h-9">
        Use template
      </Button>
    </Card>
  );
}
