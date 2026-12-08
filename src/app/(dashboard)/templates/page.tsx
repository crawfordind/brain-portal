"use client";

import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TemplatesView } from "@/components/templates/templates-view";

export default function TemplatesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <TemplatesView />
    </Suspense>
  );
}
