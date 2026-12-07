/**
 * The templates every account starts with.
 *
 * Code, not rows: every self-hoster gets them, and improving one improves it
 * for everyone. A person who wants one changed uses "Customize", which copies
 * it into their own templates (`based_on`) and hides the original for them.
 *
 * Neutral by design (see CLAUDE.md): no names, businesses or places. Italic
 * lines are filler: a hint of what goes in each section, meant to be typed
 * over. Tables use a header row so they stack into cards on a phone.
 */

import { BUILTIN_PREFIX, type NoteTemplate } from "./types";

type Builtin = Pick<NoteTemplate, "name" | "description" | "icon" | "titlePattern" | "body"> & { slug: string };

const BUILTINS: Builtin[] = [
  {
    slug: "weekly-operations-meeting",
    name: "Weekly operations meeting",
    description:
      "Eight standing points for a weekly ops or facilities meeting: safety, status, maintenance, compliance, staffing, supplies, projects and actions.",
    icon: "operations",
    titlePattern: "Ops meeting — {{date}}",
    body: `**{{weekday}}, {{date}}** · Facilitator: {{ask:Facilitator}} · Attendees: {{ask:Attendees}}

## 1. Safety and incidents
_Injuries, near misses, hazards found this week, and any corrective actions still open._

## 2. Last week's action items
_Go through each one: done, moved, or dropped._

- [ ] _Carry over anything not finished_

## 3. Operations status
_What ran to plan, what did not, and why. Numbers against target where you have them._

## 4. Maintenance and work orders
| Asset or area | Issue | Status | Owner | Due |
| --- | --- | --- | --- | --- |
| _e.g. HVAC unit 2_ | _Filter change overdue_ | _Open_ | _Name_ | _Date_ |

## 5. Compliance, inspections and audits
_Inspections coming up, logs or permits due, findings to close._

## 6. Staffing and scheduling
_Coverage gaps, training due, time off, open roles._

## 7. Inventory, supplies and vendors
_Low stock, orders placed, deliveries expected, vendor issues._

## 8. Projects and improvements
_Progress, blockers, and any decisions needed from this group._

## Decisions
- _What was decided, and by whom_

## Action items
- [ ] _Owner · task · due date_

**Next meeting:** {{date+7}}
`,
  },
  {
    slug: "meeting-notes",
    name: "Meeting notes",
    description: "Any meeting: who was there, what was discussed, what was decided and who does what next.",
    icon: "meeting",
    titlePattern: "{{ask:Meeting title|Meeting}} — {{date}}",
    body: `**{{weekday}}, {{date}}** · Attendees: {{ask:Attendees}}

## Purpose
_Why this meeting is happening, in one sentence._

## Agenda
1. _First topic_
2. _Second topic_

## Notes
_Key points, in the order they came up._

## Decisions
- _What was agreed_

## Action items
- [ ] _Owner · task · due date_

## Follow-up
_Anything to send, share or schedule after the meeting._
`,
  },
  {
    slug: "project-brief",
    name: "Project brief",
    description: "Start a project on one page: the goal, scope, milestones, risks and who is involved.",
    icon: "project",
    titlePattern: "{{ask:Project name|New project}} — project brief",
    body: `**Owner:** {{ask:Owner}} · **Started:** {{date}}

## Goal
_What will be true when this is done? One or two sentences._

## Why now
_The problem or opportunity, and what happens if this waits._

## Scope
**In:**
- _What this project covers_

**Out:**
- _What it deliberately does not_

## Success measures
- _How you will know it worked_

## Milestones
| Milestone | Owner | Target date | Status |
| --- | --- | --- | --- |
| _Kickoff_ | _Name_ | {{date:short}} | _Not started_ |
| _First deliverable_ | _Name_ | _Date_ | _Not started_ |

## Risks
- _What could go wrong, and what you will do about it_

## People
_Who decides, who does the work, who needs to be kept informed._

## Open questions
- _Anything still unknown_
`,
  },
  {
    slug: "incident-report",
    name: "Incident report",
    description: "Record what happened, why, and what is being done so it does not happen again.",
    icon: "alert",
    titlePattern: "Incident — {{ask:What happened}} — {{date:iso}}",
    body: `**Reported:** {{date}} at {{time}} · **Location:** {{ask:Location}} · **Reported by:** {{ask:Reported by}}

## Summary
_One paragraph: what happened, the impact, and the current state._

## Timeline
| Time | What happened |
| --- | --- |
| {{time}} | _First sign of the problem_ |

## People and equipment involved
_Who was there, what equipment or area was affected._

## Immediate actions taken
- _What was done right away to make it safe_

## Root cause
_Ask "why" until you reach something you can change._
1. Why did it happen?
2. Why?
3. Why?

## Corrective actions
| Action | Owner | Due | Status |
| --- | --- | --- | --- |
| _What will prevent a repeat_ | _Name_ | {{date+7:short}} | _Open_ |

## Follow-up and sign-off
- [ ] _Actions verified as complete_
- [ ] _Report reviewed by the responsible manager_
`,
  },
  {
    slug: "decision-record",
    name: "Decision record",
    description: "Capture a decision, the options weighed and why one won, so the reasoning is not lost.",
    icon: "decision",
    titlePattern: "Decision — {{ask:Decision}}",
    body: `**Decided:** {{date}} · **Decided by:** {{ask:Decided by}}

## Context
_What prompted this decision, and what constraints apply._

## Options considered
| Option | Pros | Cons | Cost |
| --- | --- | --- | --- |
| _Option A_ | _..._ | _..._ | _..._ |
| _Option B_ | _..._ | _..._ | _..._ |

## Decision
_What was chosen, stated plainly._

## Why
_The deciding reasons. What would have changed the answer?_

## Consequences
- _What this commits you to, and what it rules out_

## Revisit
_Check this decision again on {{date+90}}, or sooner if circumstances change._
`,
  },
];

export const BUILTIN_TEMPLATES: readonly NoteTemplate[] = BUILTINS.map(({ slug, ...t }) => ({
  ...t,
  id: `${BUILTIN_PREFIX}${slug}`,
  builtin: true,
  projectId: null,
  basedOn: null,
  useCount: 0,
  lastUsedAt: null,
  createdAt: null,
  updatedAt: null,
}));

export function findBuiltinTemplate(id: string): NoteTemplate | null {
  return BUILTIN_TEMPLATES.find((t) => t.id === id) ?? null;
}
