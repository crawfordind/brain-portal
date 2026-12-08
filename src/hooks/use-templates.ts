"use client";

import { useQuery } from "@tanstack/react-query";
import type { NoteTemplate } from "@/lib/templates/types";

export interface TemplatesResponse {
  templates: NoteTemplate[];
  /** False until the operator runs the migration: built-ins still work. */
  canSave: boolean;
}

export const TEMPLATES_KEY = ["templates"] as const;

export function useTemplates() {
  return useQuery({
    queryKey: TEMPLATES_KEY,
    queryFn: async (): Promise<TemplatesResponse> => {
      const res = await fetch("/api/templates");
      if (!res.ok) throw new Error("Failed to load templates");
      return res.json();
    },
    staleTime: 60_000,
  });
}

/** The writer's zone, so "today" in a template is their day. */
export function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
