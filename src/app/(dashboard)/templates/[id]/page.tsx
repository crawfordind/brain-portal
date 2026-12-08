"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TemplateEditor } from "@/components/templates/template-editor";
import type { NoteTemplate } from "@/lib/templates/types";

export default function EditTemplatePage() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ["templates", id],
    queryFn: async (): Promise<NoteTemplate | null> => {
      const res = await fetch(`/api/templates/${encodeURIComponent(id)}`);
      if (!res.ok) return null;
      return (await res.json()).template;
    },
  });

  if (isLoading) return <Skeleton className="h-96" />;
  if (!data || data.builtin) {
    return (
      <div className="space-y-3 py-12 text-center">
        <p className="text-muted-foreground">
          {data?.builtin ? "Built-in templates can't be edited. Customize it to make your own copy." : "Template not found."}
        </p>
        <Button asChild variant="outline">
          <Link href="/templates">Back to templates</Link>
        </Button>
      </div>
    );
  }
  // Keyed so navigating between templates resets the form.
  return <TemplateEditor key={data.id} template={data} />;
}
