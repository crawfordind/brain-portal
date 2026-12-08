import {
  AlertTriangle,
  CalendarDays,
  ClipboardCheck,
  FileText,
  FolderKanban,
  Lightbulb,
  Scale,
  Users,
  Wrench,
  MessagesSquare,
  type LucideIcon,
} from "lucide-react";
import type { TemplateIcon as TemplateIconName } from "@/lib/templates/types";

export const TEMPLATE_ICON_COMPONENTS: Record<TemplateIconName, LucideIcon> = {
  file: FileText,
  meeting: MessagesSquare,
  operations: Wrench,
  project: FolderKanban,
  alert: AlertTriangle,
  decision: Scale,
  checklist: ClipboardCheck,
  calendar: CalendarDays,
  people: Users,
  idea: Lightbulb,
};

export const TEMPLATE_ICON_LABELS: Record<TemplateIconName, string> = {
  file: "Document",
  meeting: "Meeting",
  operations: "Operations",
  project: "Project",
  alert: "Incident",
  decision: "Decision",
  checklist: "Checklist",
  calendar: "Calendar",
  people: "People",
  idea: "Idea",
};

export function TemplateIcon({ name, className }: { name: TemplateIconName; className?: string }) {
  const Icon = TEMPLATE_ICON_COMPONENTS[name] ?? FileText;
  return <Icon className={className} aria-hidden />;
}
