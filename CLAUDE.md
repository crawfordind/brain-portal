# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Open Source: No Personal Context

Brain Portal is public (AGPL) and self-hosted by many people. Everything
committed must work for, and read correctly to, any of them.

- **No personal names, agents, businesses or paths** in code, prompts, UI
  text, comments, tests, fixtures or docs. Prompts and copy say "the user";
  fixtures use neutral data (`owner@example.com`, "Northwind"). A name a
  deployment wants shown is configuration (e.g. `AGENT_DISPLAY_NAME`), never a
  literal. Copyright and `package.json` author lines are normal attribution
  and stay.
- **No machine-specific paths** (`/home/<someone>/...`). Use repo-relative
  paths and placeholders (`<profile>`, `<your-domain>`, `<your-app>`).
- **Integrations are optional layers, not replacements.** A feature that
  depends on one operator's infrastructure (a private agent, a tunnel, a paid
  service) ships behind configuration, with the existing path as the default
  and an honest "not configured" state. Never remove a path other self-hosters
  rely on to suit one deployment, and never fall back silently from a provider
  an operator chose to one they did not.
- **Seed data ships empty.** Personal lists live in gitignored files with a
  committed `*.example.json` (see `ventures.seed.json`).

## Build & Development Commands

```bash
npm run dev          # Start development server on port 3000
npm run build        # Production build
npm run lint         # Run ESLint
npm run typecheck    # TypeScript type checking (tsc --noEmit)
npm run db:migrate   # Run database migrations (tsx scripts/migrate.ts)
npm run user:create  # Create an account (signups are closed by default)
npm run migrate:chat-item-context  # Allow 'item' as a chat context type
npm run migrate:provenance         # Record who wrote each row, and which run
npm run migrate:agent-runtime      # Delegated-task runtime (also runs in db:migrate)
npm run migrate:note-sharing       # Account-to-account note sharing (also runs in db:migrate)

# MCP Server
npm run mcp:start    # Start MCP server (requires env vars)
npm run mcp:migrate  # Create mcp_api_keys table
npm run mcp:keygen   # Generate API key: npx tsx scripts/generate-mcp-key.ts <email>

# File storage (Cloudflare R2)
npm run r2:cors      # Once per bucket: let browsers upload files over 4 MB directly

# Testing
npm test             # Run tests once
npm run test:watch   # Run tests in watch mode
npm run test:coverage # Generate coverage report
```

## Key Features

### Command-First Interface
- **UnifiedSearch** (Cmd+K): Primary interaction point for all actions
  - Search notes, tasks, projects, captures
  - Run commands (create, navigate, actions)
  - Keyboard shortcuts: Cmd/Ctrl+K (focus search; it was advertised long before
    anything listened for it), Cmd+Shift+C (Quick Capture), Cmd+Shift+D (Daily Note)
  - Quick Actions: Shown by default when search is empty for discoverability
  - Mobile-optimized: 56px touch targets, full-screen overlay
- **Search previews are text, never HTML** (`src/lib/search/snippet.ts`, pure,
  unit-tested). `/api/search` returns `content` as cleaned plain text and
  `snippet` with matches wrapped in two control characters (not `<mark>`), from
  FTS5 `snippet()` or `buildSnippet`. Render with `SearchSnippet` /
  `HighlightedText` (`src/components/search/`), which build React text nodes,
  so a note containing markup cannot inject it. The dropdown used to print a
  note's stored TipTap HTML verbatim.

### Dashboard (`/` → `StreamPage`): the brain, full screen

Home is one thing: the Mind map, filling the screen under a floating glass
header (`AgenticLayout` drops the content column and padding on `/`). Everything
else that used to stack above it lives where it fits:

| Was on the home page | Now |
|------|-----|
| Brain Bar (full width) | `BrainComposer`: a + that pops over with **Speak** or **Type**. On phones and tablets it *is* the dock's centre orb while you are on `/` (elsewhere the orb is Stream); on desktop it floats bottom right |
| Voice intro card | the composer's *Speak* (also sets voice `onboardingComplete`) |
| Needs you pills, People card | Operations › Today (`NeedsYou`, `CrmPulseCard`, server data in the page) |
| Overdue / due / review / people | lights in the brain, ranked with everything else |
| List view, filter chips, density | Operations › Activity (`StreamFeed`) |

- **The greeting, date and "N done"** are an overlay at the top of the brain,
  with the Moment / Today / Life control and the ranked-list button.
- **The page server component reads only `getStreamStats`** (for "N done");
  the brain loads its own items client-side.
- **Immersive mode** (`useImmersive`, on by default, `localStorage` per
  device): the header slides up out of view on `/` and the greeting overlay
  takes its place. A toggle beside Moment / Today / Life turns it off. Focus
  inside the header (keyboard) or a pointer at the top edge brings it back.
- **The floating mic (`VoiceFAB`) stays mounted on `/` but is not drawn**, so
  recognition and shortcuts still work through the composer.
- **Mobile text is 14px or larger** on this screen (card meta, labels,
  composer), inputs 16px (iOS zooms smaller ones), targets 44px or larger.

#### The Mind map (the home screen)

The stream is drawn as a neural network inside a softly firing brain, ranked
by **how much each item needs the user now**, not by when it was touched. Code:
`src/lib/stream/mind.ts` (pure, unit-tested), `src/components/stream/mind/`
(`mind-scene.ts` is three.js, `mind-view.tsx` owns data, overlays and actions).

- **Three scales, one control.** *Moment* is the single most important item,
  at the centre with a warm aura. *Today* is the next six on a close shell.
  *Life* is everything else, gathered around project hubs and a **People**
  hub. The buttons, the wheel and a pinch step between the three
  (`onZoomStep`); there is no free zoom. The canvas owns every touch
  (`touch-action: none`), since the page has nothing to scroll.
- **The cortex**: a few thousand motes on a stylised brain (hemispheres,
  fissure, temporal lobes, cerebellum), generated deterministically, lit by a
  slow activity wave and the odd spark. It fades back in Moment view.
- **People are lights.** `getCrmPulse` returns `people` (up to 8: follow-ups
  due, contacts to sort, recently spoken to); the view maps them to `person`
  items (`personToMindItem`). `scorePerson` ranks a due follow-up like due
  work. People open their contact; they cannot be completed or archived here.
- **Overlays set the camera.** The view measures the top and bottom overlays
  and calls `scene.setInsets`, which offsets the projection so the brain
  centres in the visible space and fits each scale to it.
- **Labels never pile up**: items win over hubs, and a label that would
  overlap one already placed is hidden for that frame. Hub names show in Life
  view on screens 640px and wider.
- **The rules rank; nothing guesses.** `scoreMindItem` adds signals (waiting
  for review, overdue, due today, reminder due, priority, freshly captured,
  new since last visit) and the card shows the strongest one as the reason.
  Date-only due dates compare as calendar days in the viewer's zone.
- **Connections mean something**: item to project hub (person to People),
  items from one run, items sharing a tag (capped at two per item), the moment
  to today's shell. Only an otherwise unconnected node gets a faint link to its
  nearest neighbour. Positions are seeded from ids.
- **Data** is three reads: recent live items and due-soonest tasks/reminders
  from `GET /api/stream`, and `GET /api/crm/pulse` (a failure there leaves the
  rest). The query key starts with `"stream"`, so every invalidation refreshes
  it; a voice capture finishing refreshes it too.
- **Calm by construction.** Nodes breathe on a ~6s cycle, pathways fire every
  7-16s, the brain drifts when idle. `prefers-reduced-motion` stops all of it;
  the loop pauses off-screen and in hidden tabs.
- **Acting**: the card (collapsible to one line) offers Done / Dismiss / Open /
  Ask / Archive through the same endpoints as the list, optimistic with
  rollback. Finishing the moment lets the next item glide into the centre.
- **Without the canvas**: arrow keys walk the ranking, Enter opens, Escape
  returns to the moment, +/- change scale; the card is a live region; the
  ranked list is always in the DOM, opens as a sheet, and is the page when
  WebGL is unavailable.
- three.js is loaded with a dynamic `import()`, never in the first bundle.

#### Reading the stream: density and time buckets

Operations › Activity (`/operations/activity`). The feed is a list of short rows at a density the viewer chooses, grouped by
when things happened. One flat chronological list of identical 88px cards showed
about seven items on a 1080p screen and four on a phone.

- **Density** (`src/lib/stream/density.ts`, `useStreamDensity`): `compact`
  (one line) / `cozy` (plus a preview line) / `comfortable` (the original card).
  Rows get shorter by *removing* elements — never by type below 12px or a touch
  target below 44px. At compact the 44px action buttons overflow the 40px row
  through negative margin, so the target is full size while the row stays short.
  Actions are always visible; they used to be `md:group-hover:opacity-100`,
  which made every capability a hover-only secret on the one device that hovers.
- **Buckets** (`src/lib/stream/grouping.ts`, pure and unit-tested): Now (<1h) /
  Earlier today / Yesterday / This week / Earlier, with sticky headings.
  Calendar days, not rolling 24-hour windows — except that recency wins, so
  something written at 23:50 and read at 00:10 is "Now", not "Yesterday".
- **`parseDbTimestamp` is how stream timestamps must be read.** SQLite's
  `datetime('now')` yields `YYYY-MM-DD HH:MM:SS` with no zone marker and is UTC
  by definition; `new Date()` reads that shape as *local*, skewing every
  timestamp by the viewer's offset. Use this, not the `Date` constructor.
- **"Since you were last here"** is a divider drawn at the one point where new
  meets old, and only when both exist. `users` has no `last_seen_at`, so the
  anchor is `localStorage`, read once per page load and immediately overwritten
  — re-reading it while the page is open would make the boundary creep upward
  under the reader.
- **Density and last-visit are `localStorage`, deliberately.** Density is a
  property of the screen, not the account; syncing it would make a phone and a
  desktop fight. Both read through `useSyncExternalStore`, so neither needs a
  `setState` in an effect.
- **`contentWidthClass`** (`src/lib/navigation.ts`) gives the dashboard route
  `max-w-6xl` while prose keeps the `max-w-4xl` reading measure. The global cap
  was discarding ~41% of a 1920px display on the one page that is a list, not
  prose.

#### Acting on a stream row

The feed's row actions are optimistic React Query mutations that roll back and
toast on failure, then invalidate `["stream"]` on settle — the filter chips read
a server-computed `counts` that an optimistic patch cannot keep honest. Paging
is `useInfiniteQuery`; the hand-rolled version closed over its own `offset`, so
two quick "Load more" clicks could append the same page twice.

- **Archive routes through `PATCH /api/stream/[id]`**, not through the source
  table's own endpoint. A stream id is only unique *within* its table and the
  feed does not know which table a row came from, so the route attempts all five
  candidates (`captures`, `tasks`, `notes`, `reminders`, `insights`) in one
  `db.batch` and decides on summed `rowsAffected`. It previously judged success
  from `mutate()` — which returns `rows[0] ?? null`, and an `UPDATE` without
  `RETURNING` has no rows — so it answered `{success:true}` to every id,
  including ids that did not exist.
- **`agent_tasks` is deliberately not archivable.** Archiving agent output would
  mean rejecting it, which is a review decision with its own endpoint and side
  effects; the Archive item is hidden on `agent_output` rows and the route 404s
  rather than pretending.
- **Reminders dismiss via `PATCH /api/reminders/[id]`** (`status: "dismissed"`,
  which also stamps `dismissed_at`). Archive reaches the same state.

Design and the rest of the roadmap: `docs/plans/2026-09-14-stream-dashboard-v2-design.md`.

### Project Dashboard (`/projects`)

The Projects page opens on a project manager's dashboard; the old list is the
last tab. The open tab is the URL hash (`/projects#timeline`).

| Tab | Shows |
|-----|-------|
| Overview | one-sentence verdict, KPI tiles, portfolio health table (worst first) |
| Timeline | Gantt: planned span with completed share, dashed forecast past plan, due-date diamonds, today line |
| Look-ahead | workload heatmap (projects × next 8 weeks), everything overdue or due in 30 days |
| Throughput | added vs completed per week, burn-up (scope vs done), last 12 weeks |
| All projects | the pinned / tree / shared / archived list |

- **Pure core** (`src/lib/projects/dashboard.ts`, unit-tested): one
  `buildProjectDashboard(projects, tasks, today)` call computes everything.
  `GET /api/projects/dashboard` only loads rows (owned, non-completed,
  non-archived projects) and the user's `today`. No tables, no migration.
- **No invented dates.** A plan ends at the latest open task's due date; no due
  dates means no plan end, shown as such.
- **Forecasts need evidence.** Pace = completions in the last 28 days ÷ 4.
  Zero pace means "no recent pace", never a projection.
- **Health always carries its reason** (`assessPmHealth`): any blocked task
  (`metadata.ops.blocked_by`), ≥3 or ≥25% of open work overdue, or a forecast
  >7 days past plan is *At risk*; anything late, stale (14d) or paceless is
  *Watch*.
- **Charts are hand-drawn** (no chart library), coloured by the `.pm-viz`
  roles in `globals.css` (validated categorical pairs, fixed status colours,
  each status shown with an icon and a word). At-risk rows offer **Send to
  <agent>** for a recovery plan.

### Settings (`/settings`)

One section at a time, chosen from named groups (Account, Preferences, AI,
Advanced). Desktop: a sticky sidebar with search beside the open section.
Phone: the same list as the whole page, each row opening its section with a
back button. It replaced one column of fourteen cards.

- **The section is the URL hash** (`/settings#notifications`). Hashes were
  already how email footers, the share dialog and the OpenRouter callback linked
  here, so they still land on the right section. Old names map through
  `LEGACY_ALIASES`; an unknown hash shows the list rather than a guess.
- **`src/lib/settings/sections.ts`** (pure, imports nothing, unit-tested) is
  the table of contents: ids, groups, descriptions, search keywords,
  `resolveSectionId`, `searchSections`. Add a section there, then give it an
  icon and a renderer in `settings-shell.tsx`.
- **Draw new sections with `SettingsGroup` / `SettingsRow`**
  (`settings-primitives.tsx`) so they read like the others.
- **Only real settings.** The old page had Auto-save, Spell check, "Auto-generate
  insights" and "Weekly review reminders" switches wired to nothing. Spell
  check is now real (`useEditorSpellcheck`, per device, applied to the editor's
  DOM node), auto-save is described rather than offered, and the other two are
  gone. Appearance also exposes stream density (`useStreamDensity`).

### Operations Control Center (`/operations`)

A decision-and-execution layer over records Brain Portal already owns. It is
**not** a second task system: every row is a `tasks`, `projects`, `entities` or
`captures` row, and nothing is copied. Code: `src/lib/operations/`,
`src/components/operations/`, `/api/operations/*`, MCP module `operations`.

| View | Answers |
|------|---------|
| Today (`/operations`) | overdue/due today, blocked, decisions, waiting on, promises, this week, untriaged captures, failing automations. Bounded: each item once, each section capped. |
| Portfolio | projects by venture, lane state, health, next move, owner, next date; *suggests* dormancy |
| Follow-through | full lists of decisions, waiting on, commitments, blocked |
| People | per contact: what you owe them, what they owe you, stage, last touch |
| Intake | captures with a rule-based proposal; captured → proposed → confirmed |
| Automations | queues, heartbeat rules, skills; n8n shown as **not connected** |
| Activity | the stream as a chronological list with filters (was the home page's List view) |

- **No migration.** Operational facts live in JSON already on every row:
  `tasks.metadata.ops` (`kind` action/decision/waiting/commitment, `owner`,
  `counterparty` + `counterparty_entity_id`, `expected_at`, `blocked_by`,
  `direction`, `why`, `options`, `consequence`, `source`) and
  `projects.metadata.ops.lane_state`. **Absent means ordinary**: a task with no
  `ops` is a confirmed action the user owns, which is what every existing task
  is. `src/lib/operations/types.ts` imports nothing so the browser, routes and
  MCP share it.
- **`projects.status` is never rewritten.** Lane state is read from it
  (planning → future, stalled → blocked, completed/archived → reference) and
  labelled "from status" until the user chooses one.
- **Proposals are computed, never stored** (`triage.ts`, pure, rules not a
  model, each with its reasons). Only Confirm writes a task, which carries
  `ops.source` back to the capture; the capture is marked processed with a
  `metadata.triage` note. `reopen` undoes confirm/file/dismiss (a confirmed
  task is cancelled, not deleted).
- **Every write returns the previous state** and the UI's toast offers an exact
  Undo. Writes use `PATCH /api/operations/items/[id]`, not `PUT
  /api/tasks/[id]`, so a relabel never triggers delegation side effects; a
  completion still spawns the next occurrence of a recurring task.
- **Counterparty names link to a contact only on an exact, unique match.** Two
  "Will"s means no link, never a guess.
- **Automation status needs evidence.** A job that leaves no rows is
  `unknown`; nothing is shown healthy on faith. Only failing/degraded reach the
  home screen.
- **MCP tools**: `operations_overview`, `list_operational_items`,
  `set_operational_state`, `create_operational_item`, `get_portfolio`,
  `list_relationships`, `list_intake`, `triage_capture`,
  `get_automation_health` (input shapes shared with the catalog via
  `src/lib/operations/tool-schemas.ts`).
- Navigation: sidebar *Today* group, and the dock's "Ops" button left of the
  centred Stream orb.

### Navigation

One table, every surface: `src/lib/nav-destinations.ts` (pure, imports
nothing, unit-tested) lists each destination's label, href, group
(Today / Library / System), one-line description and badge. The sidebar, the
phone dock and its menu all read it, and `activeDestinationId(pathname)`
decides the single "you are here" entry (a pattern wins, so
`/projects/x/whiteboard` is Whiteboards; then the longest prefix). Add a
destination there, then give it an icon in `NAV_ICONS`
(`src/components/layout/nav-shared.tsx`). Badges come from one hook,
`useNavBadges` (over `useReviewCount`, `useCrmAttentionCount`,
`useInboxCount`), so counts can never disagree between surfaces.

- **Desktop, 1024px+** (`agentic-sidebar.tsx`): full (256px: icon, name,
  count, group headings, pinned notes) or a rail (72px: icons with counts and
  tooltips). `auto` is the rail below 1280px and full above; the footer toggle
  picks one per device (`localStorage`, like stream density). Width is CSS
  from `data-mode`, so the first paint is already right.
- **Phone and tablet, below 1024px** (`agentic-bottom-nav.tsx`): a floating
  glass dock, Tasks | Ops | (Stream) | Notes | Menu, with Stream as a glowing
  orb in the centre. On the stream itself the orb is the + (`BrainComposer`,
  speak or type), and Stop while voice records. It stays a centred pill on a tablet. **Menu** is a Radix
  sheet (focus trap, Escape, focus return) with search, the destinations the
  dock lacks as tiles, Settings, Light/Dark, Sign out. The Menu button pulses
  a dot when a queue behind it has work. The header names the current section
  (`sectionTitle`), so a phone always says where you are.
- **Look** (`src/styles/nav.css`): glass, a glowing active bar that glides
  (framer-motion `layoutId`), a neural brand mark (`NeuralMark`) whose
  pathways fire and whose core breathes, the Mind map's warm aura on the orb.
  All from theme tokens; every animation stops under `prefers-reduced-motion`,
  and forced-colours mode keeps edges visible.
- **Accessible by default**: a Skip to content link, `aria-current="page"`,
  labels that say what a count counts ("Review, 3 items to review",
  `accessibleNavLabel`), labels 12px or larger, targets 44px or larger.
- **The mobile nav sits below every overlay** (`z-40`, like the header;
  sheets and dialogs are `z-50`+).
- **Anything pinned to the bottom on mobile offsets from `--mobile-nav-height`**
  (`src/styles/safe-area.css`: the dock plus the home-indicator inset), e.g.
  `bottom-[calc(var(--mobile-nav-height)+0.75rem)] lg:bottom-6`, never a fixed
  `bottom-20`. Full-height layouts use `dvh`, not `vh`/`h-screen`, which on iOS
  Safari is taller than the visible screen.
- The menu's search row dispatches `brain:open-search`, which `UnifiedSearch`
  answers exactly like Cmd+K.
- `GET /api/crm/pulse` exists so those client badges can read the same summary
  the dashboard renders server-side.

### Gestures and surfaces (one language across the app)

Acting on a thing is a swipe, the way Apple Mail, Gmail and Reminders work,
and every page reuses the stream's look. Code: `src/lib/gestures/swipe.ts`
(pure thresholds, unit-tested), `src/components/ui/swipeable-row.tsx`,
`src/components/ui/swipe-deck.tsx`, `src/hooks/use-card-swipe.ts`,
`src/hooks/use-touch-first.ts`, `src/styles/surfaces.css`,
`src/components/layout/page-header.tsx`.

| Gesture | Means | Where |
|---------|-------|-------|
| Row, swipe right | the leading action: Done (or Reopen / Dismiss) | task rows, stream rows, Operations rows |
| Row, swipe left | trailing actions: Tomorrow, Archive, Ask, Close, Delete | same |
| Short swipe | opens the row and shows the actions as buttons | |
| Long or fast swipe | commits the first action on that side; colour fills, icon grows, a haptic tick | |
| Deck, swipe sideways | next / previous card (native scroll snap) | Tasks › "Right now" |
| Mind card, left / right / down / up | next / previous / tuck away / open | home |

- **Every swipe action is reachable another way.** A swipe is invisible, so
  each one is also a button on a mouse screen or an item in the row's ⋯ menu
  on a touch screen. Add a swipe action, add its menu item.
- **Touch and pen only.** `useTouchFirst` (`(pointer: coarse)`) decides; a
  mouse drag over text is a selection, so desktop rows keep their buttons.
  Server render and first paint are the desktop markup.
- **Lists still scroll**: the axis locks after 8px, diagonal counts as
  vertical, and rows use `touch-action: pan-y`. One row open at a time;
  scrolling closes it. A drag never also fires the row's tap.
- **Portal events are ignored.** React bubbles dialog events through the
  tree, so a drag inside a dialog opened from a row must not swipe the row
  (the `contains(e.target)` guard).
- **Swiped writes are undoable.** Tasks: optimistic with rollback and an
  Undo toast; Operations: its existing Undo. A row's first left action must
  be safe (Tomorrow, Archive); Delete asks first.
- **Drag never re-renders a list**: the row moves through refs and data
  attributes (`data-side`, `data-armed`, `--swipe-progress`).
- **One-time hint**: the first row of a list may pass `hint`; one row per
  device ever nudges itself (`localStorage` `bp:swipe-hint-seen`).
- **Surfaces**: `Card` is `.bp-surface` (hairline rim, top highlight, soft
  lift). `.bp-focus` is the Mind map's warm aura for the one item that matters
  most on a page. Both are in `@layer components`, so a utility class on a
  `Card` still overrides them.
- **Headers**: page titles are `text-2xl font-semibold tracking-tight`, with
  one line under them saying what matters now ("2 overdue · 3 due today"),
  not what the page is (`PageHeader`). Groups inside a page use
  `SectionHeading` (dot, eyebrow, count, pathway divider).
- **"Right now" on Tasks** (`TaskFocusDeck`, ranked by `rankFocusTasks` in
  `src/lib/tasks/focus.ts`): overdue, due today, urgent, started; each card
  states its reason. Nothing pressing means no deck. Delegated work is left
  to Review.

### Editor
- **Centered Cursor**: Keeps cursor visible while typing (like VS Code)
- **Markdown Support**: TipTap editor with markdown shortcuts
- **Sticky Toolbar**: Always accessible on mobile
- **Sketch & Handwriting**: PenTool toolbar button opens a OneNote-style drawing pad

### Hand Drawing & Handwriting Recognition
A canvas-based sketch pad with OneNote-style tools plus AI handwriting transcription ("ink to text").

- **Tools** (`src/components/sketch/sketch-pad.tsx`): pen (pressure-sensitive via PointerEvents),
  highlighter, stroke-eraser, line/rectangle/ellipse shapes, color palette + custom color,
  stroke-size slider, undo/redo, clear, and blank/grid/ruled backgrounds. High-DPI aware.
- **Dialog** (`src/components/sketch/sketch-dialog.tsx`): wraps the pad, calls recognition,
  and on save uploads the sketch + inserts it into the note (optionally with the transcription).
- **Recognition** (`src/lib/ai/handwriting.ts`): `recognizeHandwriting()` sends the rasterized
  PNG to an OpenRouter vision model (`OPENROUTER_VISION_MODEL`, defaults to `OPENROUTER_MODEL`)
  and returns `{ hasText, text, markdown, description, confidence }`.
- **API** (`POST /api/ink/recognize`): body `{ image: dataURL, recognize?, persist?, strokes?, noteId?, projectId? }`.
  Recognizes synchronously; when `persist` is true, stores the sketch as an **image attachment**
  with `extracted_text` = transcription and `metadata.ink` = vector strokes (re-editable), through
  the same `createAttachment` as every upload. It is found by full-text search over the
  transcription (attachments have no embeddings; see *Uploads*). No new DB table — reuses `attachments`.
  A drawing whose request would pass 4 MB is saved without its strokes rather than not at all.
- **Editor integration**: the PenTool button inserts a `<figure>` (image) plus, optionally, the
  transcription as editable markdown below it.

### Journal (`/journal`)

One note per day (`journal-YYYY-MM-DD`) plus a `journal_entries` row per entry.
Every writer (the Journal page, the Brain Bar via `/api/stream`) goes through
`saveJournalEntry` (`src/lib/journal/store.ts`); the pure rules are in
`src/lib/journal/entry.ts`. Do not write journal rows anywhere else.

- **Old databases reject `note_type = 'journal'`.** The CHECK on `notes` only
  gained it in the schema file, and SQLite cannot widen a CHECK in place, so
  every first entry of a day failed. `ensureNote` tries `journal`, then
  `daily`, then `note`; the slug and `metadata.journal_date` identify the note
  either way. The monthly compile does the same for `monthly_journal`.
- **One transaction, one SQL append.** The entry insert and the note append
  run in one `db.batch`, and the append is `content || ?`, so concurrent
  entries both land and a failure leaves neither half. The note is created
  with `ON CONFLICT(user_id, slug) DO NOTHING` (not `OR IGNORE`, which would
  also swallow the CHECK failure). HTML is appended once the editor has saved
  the note, markdown before that.
- **Retries cannot duplicate.** The browser sends `clientId`; it becomes the
  entry id, and a repeat returns the stored entry (`duplicate: true`).
- **Nothing typed is lost.** The page writes each entry to a `localStorage`
  outbox (`src/lib/journal/outbox.ts`, `useJournalOutbox`) before sending,
  removes it only on success, and retries on reconnect, every 30s and on the
  next visit. Unsent drafts are kept per day.
- **Days and times are the writer's.** The client sends its IANA zone (else
  the saved preference, else UTC): the server runs in UTC, which filed evening
  entries under tomorrow and stamped them with tomorrow-morning's time.

### Note Lenses (fluid views of a note)

The note page offers the same note as other views (chart, timeline,
checklist, stat tiles, table, fact card, section cards, next steps) in a tab
strip you tap or swipe. The raw note is always the first tab and the source of
truth. Design and roadmap: `docs/plans/2026-09-25-note-lenses-design.md`.

- **The model reads; rules choose.** `sense.ts` (note → signals) and
  `choose.ts` (signals → lenses) are pure, deterministic and run as you type.
  The optional "Read deeper" (`ai-extract.ts`, `POST /api/notes/[id]/lenses`)
  only *extracts* signals from loose prose; it never picks a chart. So the same
  numbers always get the same view, and each lens states why in one sentence.
  Don't route view selection through a model.
- **Both dialects.** `blocks.ts` reads TipTap HTML and markdown (MCP-written
  notes) into one block list, regex-based so it runs server-side too.
- **Write-back** is `setTaskChecked`: ticking a lens checkbox flips the Nth
  `data-checked` (or `- [ ]`) in the body and autosave does the rest. It
  returns the body unchanged for an out-of-range index.
- **Model reads are cached** in `ai_cache` per (note, `contentFingerprint`);
  `GET` only reads the cache and never calls a model. Owner-only.
- **The editor is never inside a scroll container** (it would break the sticky
  toolbar); it stays mounted and hidden while a lens is shown.
- A note with nothing structured shows no strip at all. No tables, no migration.

### Templates (`/templates`)

A template is a note to start from: sections, filler text in italics to type
over, checklists, tables, and blanks filled in when it is used. Five neutral
templates are built in (weekly operations meeting, meeting notes, project
brief, incident report, decision record). Code: `src/lib/templates/`
(`types.ts` imports nothing; `engine.ts` and `builtins.ts` are pure),
`/api/templates/*`, `src/components/templates/`, MCP module `templates`.

- **The engine is pure** (`renderTemplate`): `{{date}}` (`:iso|short|long`,
  `{{date+7}}`), `{{weekday}}`, `{{time}}`, `{{week}}`, `{{week_start}}`,
  `{{month}}`, `{{year}}`, `{{project}}`, and `{{ask:Label|suggestion}}` for a
  blank the person fills in. Dates are in the writer's zone. Unknown tokens are
  left as written; answers are escaped when the body is HTML.
- **Built-ins live in code, saved templates in `note_templates`.** Customize
  copies a built-in into the account (`based_on`), which then hides the
  original. **Save as template** on any note turns it into one (HTML is
  converted to markdown).
- **Using one** (`POST /api/templates/[id]/use`, MCP
  `create_note_from_template`) writes an ordinary note with
  `metadata.template`; the sweeper indexes it like any other.
- **The next one picks up where the last left off** (`continue.ts`, rules in
  `carry.ts`, pure). Using a template that was used before finds the newest
  live note made from it (or from the built-in it was customised from) and:
  moves unticked checklist items and table rows whose status column is not a
  finished word into the same section (open "Action items" go to "Last
  week's action items"), stamps each `(open since <date>)` once, drops
  finished ones, replaces the placeholders they fill, and keeps anything
  whose heading is gone under "Carried over". Tables without a status column
  are never carried. On by default; the dialog's switch and MCP
  `continue_previous: false` turn it off.
- **The model only writes context.** One fast-slot call reads the sections
  that have real writing and returns a "Last time:" line per heading, placed
  by rules (`insertSectionContext`, matched by `sectionKey`; unknown headings
  are dropped). It never decides what carries over. No key, an error or a
  20s timeout makes the note without those lines and says why
  (`continuation.context`), billed to the owner.
- **The editor** (`/templates/new`) writes the markdown for you: Insert
  Section, Filler, Checklist, Table, date variables and named blanks, with a
  Preview of today's note.
- **Migration**: `applyTemplatesMigration`, run by `npm run db:migrate`.
  Without it the built-ins still work and saving answers 503 with that hint.

### Tables on phones

Tables reflow into one card per row when their container is narrow (36rem):
the first cell is the card's heading and every other cell sits indented under
it with its column name. Nothing to switch on. `src/lib/tables/responsive.ts`
(pure) decides which tables qualify (a header row, 3+ columns, 2+ rows) and
labels cells for the read-only renderers (chat, markdown, public pages) after
sanitising; the editor does the same with decorations
(`extensions/responsive-tables.ts`). The CSS is `src/styles/tables.css`, a
container query on `.bp-tables-adapt`, so a narrow chat panel on a desktop
reflows too.

### Whiteboards (`/projects/<slug>/whiteboard`, `/notes/<slug>/whiteboard`)

Every project has a whiteboard and so does every note. A project's board space
has tabs: the project's own board first, then one per note in the project, so
a note's board opens beside its neighbours'. A note outside any project (or
reached through an account share) gets its board alone. `/whiteboards` lists
every board the account can open. Code: `src/lib/whiteboards/` (`types.ts`
imports nothing; `layout.ts` and `organize.ts` are pure), `/api/whiteboards/*`,
`src/components/whiteboard/`, MCP module `whiteboards`.

- **Items are rows, not a blob.** `whiteboard_items` holds stickies, text,
  shapes, frames, connectors, cards and ink, one row each, with client-minted
  ids, so saves are idempotent and an agent adding stickies never overwrites
  a person dragging one. `whiteboards.version` is bumped by every write and
  each item records the version that wrote it (`rev`); the canvas polls
  `GET /api/whiteboards/[id]?since=<version>` every 3s, which is how an
  agent's work appears on an open board (with a "<key> added N items" toast).
  An item with unsaved local edits is never overwritten by a poll.
- **Access is borrowed, never decided here.** A project's board is as visible
  as the project (`getProjectAccess`), a note's as the note (`getNoteAccess`),
  so collaborators and account shares carry the board and revoking removes
  it. Viewers read; editors write. `user_id` is always the target's owner,
  whoever opened the board first. Both FKs cascade.
- **Cards are live links.** A card shows a note or task as it is now (title,
  status, due date), resolved on every read and only when the viewer could
  open it anyway (owner's, viewer's, or the board's project's). Ticking a task
  card uses `PATCH /api/operations/items/[id]`, so no delegation side effects.
- **Frames hold what is inside them, geometrically.** Membership is computed
  (`frameOf`: the smallest frame containing an item's centre), never stored,
  so nothing goes stale; moving a frame moves its contents.
- **Agents don't need coordinates.** `add_whiteboard_items` takes items with an
  optional `frame` (title, id or a `ref` from the same call) and places them
  with `placeNewItems`: inside the frame below its contents, else to the right
  of everything, never overlapping. Frames made in the same call are sized
  for what goes in them. `get_whiteboard` returns an outline (frames, nesting,
  card status, arrows, every id) rather than coordinates to reason over.
- **Into the rest of the app**: stickies → tasks in the board's project (and
  linked to the note on a note's board), each swapped for a live task card in
  place; board → a markdown note (frames become headings); *Ask about this
  board* (chat item type `whiteboard`, outline as the body); *Send to
  <agent>* on the project or note, whose envelope now carries the board's
  outline in a `<whiteboard>` block (`whiteboard` is a structural prompt tag).
- **"Organise with AI"** (`/api/whiteboards/[id]/actions`, fast slot): the
  model only proposes themes and members (`readOrganizeAnswer` keeps known
  ids, each once, leftovers in "Other"); `groupItems` makes the frames, the
  same code `organize_whiteboard` uses. Tidy and organise can be undone from
  the toast. Failures say why (`diagnoseError`).
- **The canvas is hand-built** (no library: no licence watermark, nothing for
  self-hosters to configure). Pan (wheel, Space, middle button, one finger),
  zoom (Ctrl/⌘+wheel, pinch), marquee, move, resize, undo/redo, copy/paste,
  keyboard tools (V H S T R F C P E), paste a list for one sticky per line.
  The camera is remembered per board in `localStorage` (a property of the
  screen, like stream density). `contentWidthClass` gives board routes
  `max-w-none`.
- **Migration**: `applyWhiteboardMigration` (`src/lib/whiteboards/schema.ts`),
  run by `npm run db:migrate`. Additive; routes answer 503 with that hint
  until it has run.

## Architecture Overview

This is a Next.js 16 (App Router) personal knowledge management system with AI features, using Turso (SQLite edge database) and OpenRouter for LLM/embeddings.

### Core Directory Structure

- `src/app/` - Next.js App Router pages and API routes
  - `src/app/(dashboard)/` - Protected dashboard routes (grouped layout)
  - `src/app/api/` - API endpoints for notes, captures, projects, tasks, AI operations
  - `src/app/auth/` - Public authentication pages (magic link flow)
- `src/components/` - React components
  - `src/components/ui/` - shadcn/ui primitives (Radix-based)
  - `src/components/editor/` - TipTap markdown editor
- `src/lib/` - Business logic organized by domain
  - `src/lib/db/` - Turso client (lazy-loaded) and schema
  - `src/lib/ai/` - OpenRouter client, embeddings, tiered processing
  - `src/lib/auth/` - Magic link authentication and sessions
  - `src/lib/processing/` - Background job queue, caching, local parsing
- `scripts/` - CLI utilities (migrations, imports, queue processing)
- `tests/` - Vitest test files

### Key Architectural Patterns

**Tiered AI Processing** (`src/lib/ai/tiers.ts`): Routes AI operations by cost:
- `local`: Free - link extraction, word count, structure analysis
- `embedding`: $0.02/M tokens - vector embeddings with 7-day cache
- `fast_llm`: $0.30/M tokens - summaries, tags, capture classification with 24h cache
- `full_llm`: $1.50/M tokens - insights, weekly reviews with 48h cache

**Database** (`src/lib/db/schema.ts`): 13 core tables + FTS5 search:
- Auth: `users`, `sessions`, `magic_links`
- Content: `notes`, `daily_notes`, `weekly_reviews`, `captures`, `tasks`, `projects`, `tags`
- AI: `embeddings` (1536-dim vectors), `insights`, `note_connections`, `ai_cache`, `processing_queue`

**Authentication**: Magic link flow via SMTP. Sessions stored in HTTP-only cookies.

**Background Processing**: Jobs enqueued to `processing_queue`, drained in production by
`/api/cron/process-queue`, attachment media jobs included; `scripts/process-queue.ts` is the
manual/CLI equivalent. See *Content Processing Queue*.

### API Route Patterns

API routes follow RESTful conventions:
- `GET/POST /api/[resource]` - List/create
- `GET/PATCH/DELETE /api/[resource]/[id]` - CRUD operations
- AI operations: `/api/embeddings`, `/api/insights/generate`, `/api/weekly/generate`, `/api/search`

## Environment Variables

Required for development (see `.env.example`):
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` - Database
- `OPENROUTER_API_KEY` - the server's AI key. With personal keys it pays only
  for accounts without their own, and for work that belongs to no account.
- `CHATGPT_PLAN_USERS` - who may connect a ChatGPT plan (default
  `ADMIN_EMAILS`, or the sole account; `off` disables). See *Sign in with
  ChatGPT and backup routing*.
- `AI_KEY_POLICY` (`user_or_server` default, `user_only`, `server_only`) and
  `AI_KEY_ENCRYPTION_SECRET` (falls back to `SESSION_SECRET`) - see *Personal
  AI Keys*.
- `OPENROUTER_MODEL`, `OPENROUTER_VISION_MODEL`, `OPENROUTER_EMBEDDING_MODEL` -
  optional per-slot overrides. A choice saved in Settings outranks these, and
  any id the live catalog no longer lists is skipped. See *Model Selection*.
- `SMTP_*` - Email for magic links
- `NEXT_PUBLIC_APP_URL`, `SESSION_SECRET` - App config
- `MAGIC_LINK_EXPIRY_MINUTES` - optional sign-in link lifetime (default 30).
- `APP_URL` - optional runtime override for every emailed link; see *Email &
  Links Out of the App*. `EMAIL_ACTION_SECRET` - optional, signs email buttons.
- `CRON_SECRET` - **Required in production.** Guards every `/api/cron/*` route.
  Unset, `verifyCronSecret` 401s every scheduled request, so delegated work is
  never handed to the runtime and sits in `queued` with no error to show for it. See *Background Failure Visibility* below.
- `SIGNUP_MODE` / `ALLOWED_EMAILS` - who may have an account created. Defaults
  to `closed`. See *Who Can Sign Up*.
- `ADMIN_EMAILS` - comma-separated. Fails closed: unset means nobody is admin.
- `TRUST_PROXY_HEADERS` - set `false` when Node is directly internet-facing.
- `BRAIN_SERVICE_TOKEN` / `BRAIN_SERVICE_EMAIL` - both required to enable
  `/api/brain`, which is otherwise 503. There is **no default account**.
- `AGENT_RUNTIME` (`openrouter` default, `hermes`, `off`) and
  `AGENT_DISPLAY_NAME` - which runtime runs delegated tasks and what the UI
  calls it. For `hermes`: `HERMES_URL`, `HERMES_API_KEY`, optional
  `HERMES_PROFILE`, `HERMES_EDGE_CLIENT_ID`, `HERMES_EDGE_CLIENT_SECRET`.
  Server-only. See *Delegated Tasks: Pluggable Runtime* and
  `docs/operations/agent-runtime.md`.

## Sharing Notes

Two kinds of sharing, deliberately kept apart in code and in the UI (the Share
dialog has a **People** section and a **Public link** section):

| | Public link | Account share |
|---|---|---|
| Who | anyone with the URL | another account on this instance |
| What they get | read-only page at `/shared/<token>` | the live note, in the app, under Notes → *Shared with me* |
| Storage | `notes.share_token` | `note_shares` table |
| Revoke | turn off / new link | remove the person; access ends at once |

Code: `src/lib/sharing/` (`types.ts` imports nothing; `access.ts`, `store.ts`,
`render.ts`, `schema.ts`), `/api/notes/[id]/shares[/shareId]`,
`/api/shared-notes[/noteId]`, `/api/sharing/recipients`, MCP module `sharing`.

- **One access check.** `getNoteAccess(idOrSlug, userId)` decides owner /
  project collaborator / share recipient for `/api/notes/[id]` and MCP
  `get_note`. The stronger grant wins (a project editor shared view-only still
  edits). Owned notes win a slug lookup; slugs are only unique per user. A
  database without `note_shares` still serves owners and collaborators.
- **Recipients without an account.** A share is keyed by email
  (`UNIQUE(note_id, recipient_email)`); `recipient_user_id` is bound the first
  time that account reads its shares. Nothing creates an account: the signup
  policy still decides that.
- **Background work belongs to the owner.** An editor's save queues the
  embedding, summary, connections and task scan under the *owner's* id. Before
  this, a project editor's edit indexed the owner's note into the editor's own
  search and could turn it into tasks in the editor's account. Editors change
  title and text only; move, pin, archive, delete, share and the AI actions
  are owner-only.
- **A note's files travel with it.** `GET /api/attachments?noteId=` checks
  `getNoteAccess` and then lists every file filed under the note, whoever
  uploaded it (so an owner also sees a project editor's uploads); without
  `noteId` it is the caller's own files. Each row carries `can_manage`
  (uploader only): delete, pin and move stay with the uploader, and a
  view-only reader gets the list with no upload or insert. Files used to be
  listed by `user_id` alone, so a shared note arrived without them.
- **Non-owners never receive `share_token`** (`redactForViewer`), or the owner's
  other notes via `get_note` connections.
- **Public pages** render markdown notes (MCP writes markdown) and unwrap
  semantic-highlight marks, so a highlight's private `data-note` comment is
  never published. In-app recipients see the note as the owner does.
- **Toggling a public link leaves `updated_at` alone**, so sharing an old note
  no longer moves it to the top of the stream.
- **Share is visible wherever a note is.** `ShareNoteButton` (icon, opens
  `ShareDialog`) sits in the note page header, on each own note in the Notes
  list and a project's notes, in the stream card menu and the stream detail
  panel. It used to live only at the bottom of the note page's overflow menu,
  under the inline project list, which on a phone put it off-screen. Render
  it *beside* a row's link, never inside: React events bubble through the
  dialog's portal, so a tap in the dialog would navigate the row.
- **Lists say whose note it is.** `GET /api/notes` and `GET /api/projects/[id]`
  return `is_owner`; only owners get the button (the API is owner-only
  anyway). A collaborator's note is linked by id, since slugs are unique only
  per author, and `GET /api/notes` nulls its `share_token`.
- **The dialog fits a phone**: capped to `100dvh` and scrollable, 44px
  targets, a labelled Share button, an inline check for a mistyped address,
  **Send link…** through the native share sheet where there is one, Undo
  after removing a person, and a confirmation before **New link** or
  **Turn off** breaks a link someone was already given.

### "Share this with my work account" (MCP)

1. In the personal account: Settings → **Sharing**, add a recipient, e.g. name
   `work`, email of the work account.
2. Give the personal account's MCP key the **`notes:share`** scope (`*` covers
   it). `notes:write` is not enough on purpose: a key that can edit notes
   cannot send them anywhere unless it is also granted this.
3. Tell the assistant "share this note with my work account" → `share_note`
   with `recipient: "work"` (also matches "my work account", "Work").
4. In the work account: the note is under Notes → *Shared with me*, with an
   in-app notification; its MCP key reads it with `list_shared_notes` and
   `get_note` (`notes:read`).

**The saved list is the security boundary.** `share_note` accepts only saved
recipients, and only a signed-in browser session can change that list
(`PUT /api/sharing/recipients`); no MCP tool edits it. A prompt-injected agent
therefore cannot share notes with an address of an attacker's choosing.
Revoking (`unshare_note`) accepts any address, because taking access away is
always safe.

**Not done, deliberately:** shared notes do not appear in the recipient's
search or embeddings (they are the owner's), the recipient's MCP key cannot
edit a shared note (the web editor can, with "Can edit"), and no email is sent
on share, only an in-app notification.

Project collaborators: invite acceptance now requires the signed-in address to
match the invited one, and the invite email escapes the project and inviter
names.

## Landing Page and Waitlist (`/waitlist`)

Where `/` sends anyone without a session. Server component
(`src/app/waitlist/page.tsx`) over a client view
(`src/components/waitlist/waitlist-landing.tsx`).

- **Every claim names its code.** All copy lives in `src/lib/waitlist/content.ts`
  (pure); each item carries `evidence` paths and
  `tests/lib/waitlist/content.test.ts` fails if one is missing. The test also
  bans claims that were false on the old page (month calendar, tags on every
  capture, related-notes panel, one-click Obsidian import, frontmatter), hard-coded
  counts, competitor names and invented social proof. Add a feature to the page
  by adding it there, with its evidence.
- **Counts are computed.** MCP tools, resources and prompts come from
  `src/lib/mcp/catalog.ts`; the old page said 38 tools when there were 52.
- **Honest per deployment.** `SIGNUP_MODE=open` swaps the waitlist for sign-up;
  `AI_KEY_POLICY=server_only` drops the "bring your own key" claims;
  `SOURCE_CODE_URL` points "Read the code" at a fork. `force-dynamic`, since
  these are runtime settings.
- **Readable without JavaScript or motion.** No section starts hidden; the
  Brain Bar demo is labelled as an illustration and has a screen-reader list.
- **Approval creates the account** (`PATCH /api/admin/waitlist`). Under the
  default `closed` policy only existing users may sign in, so approving used to
  email "your access is ready" to someone the login route then silently
  refused. The response says whether the email actually went out (`emailed`),
  and the admin page says so. Email copy: `src/lib/waitlist/emails.ts`.
- **The offline sync stays off on signed-out pages** (`/waitlist`, `/auth`,
  `/shared`): it used to fire five account-wide fetches per anonymous visit.

## Who Can Sign Up

`verifyMagicLink` creates a user for any address that verifies, so an instance
with SMTP configured and no policy is an open signup: anyone who can receive
email gets a workspace and a share of the operator's OpenRouter budget.

`src/lib/auth/signup-policy.ts` gates account *creation* only — an existing
user can always sign in, whatever the mode.

- `closed` (**default**) — only known addresses. Bootstrap with
  `npm run user:create you@example.com`.
- `allowlist` — `ALLOWED_EMAILS` entries, either a full address or `@domain`.
- `open` — anyone.

`POST /api/auth/login` checks the policy *before* sending mail, so the route
cannot be used as a relay to arbitrary addresses, and returns the identical
"check your email" response either way so it cannot enumerate accounts.

### Sign-in links and codes survive slow mail and scanners

A sign-in link used to fail before the user reached it in four ways. Code:
`src/lib/auth/magic-link.ts` (pure, unit-tested), `src/lib/auth/index.ts`,
`/auth/verify`, `/api/auth/verify`.

- **GET never spends a link.** Mail scanners (Safe Links, Defender, corporate
  gateways) fetch every URL in a message first, and a GET used to sign in, so
  the user's own click hit "already used". `/auth/verify` renders a form that
  posts to `POST /api/auth/verify`; `GET /api/auth/verify` only redirects back
  to that page.
- **Scanners that run JavaScript cannot lock the user out.** Corporate
  gateways open links in a real browser, so a page that auto-posted for
  anyone signed the *scanner* in. Four rules, together:
  1. *The browser that asked is recognised.* `POST /api/auth/login` sets an
     httpOnly `brain_signin_browser` cookie (a random secret, reused across
     requests, lifetime = link lifetime); its hash is `magic_links.browser_hash`.
     That browser is let in for as long as the link lives, however many times
     anything else used it.
  2. *Only that browser auto-posts.* Any other browser gets a **Sign in**
     button and a pointer to the code (`AutoSubmitSignIn`'s `auto`).
  3. *A link tolerates a few stray opens.* Other browsers get `MAX_LINK_USES`
     (3) between them (`link_uses`, charged atomically), so the user's click on
     another device works after a scanner's.
  4. *The code is spent only by typing it* (`code_used`). Opening the link
     never touches it, and a used-up link is not pruned while its code lives.
     The "already used" page offers **Enter the code from the email**
     (`/auth/login?email=…&step=code`); the login form has "I already have a
     code" too.
- **Asking again doesn't cancel the first link.** `createMagicLink` deletes only
  spent or expired links, plus the oldest beyond 5 per address. It used to
  delete them all, so "send again" while the first email was queued killed it.
- **Lifetime** is `MAGIC_LINK_EXPIRY_MINUTES` (default 30, clamped 5..1440); the
  email copy is derived from it.
- **Addresses are normalised** (trim, lower-case) everywhere, and users are
  looked up by `lower(email)` so accounts stored with capitals still match.
- **Expiry is compared as time, not text.** Rows are ISO (`…T…Z`); compared with
  `datetime('now')` as text the `T` sorts after the space, so links and sessions
  stayed valid until the end of the UTC day. Use `julianday()` on both sides.
- **Spent atomically** (`UPDATE … WHERE used = FALSE`, `rowsAffected`), and kept
  until expiry so the error page can say *expired* vs *already used* vs
  *invalid*. A second click from a browser already signed in as that address
  goes straight into the app.
- **A six-digit code rides with every sign-in link** so the email can be
  read on one device and typed on another (a link signs in whichever browser
  opened it, including a mail app's in-app browser). `createSignIn` returns
  `{ url, code }`; `POST /api/auth/verify-code` takes `{ email, code }`. Stored
  as `magic_links.code_hash`, salted with the link's token hash, never in
  clear. Each guess is charged *before* it is compared (`UPDATE … SET
  code_attempts = code_attempts + 1 … RETURNING`), so parallel guesses cannot
  get extra tries; after 5 wrong codes that code stops working but its link
  does not, so a guesser cannot lock the owner out. Project invites
  (`createMagicLink`) get no code, since they live for days. A database
  missing the newer columns (migration not run) falls back step by step (no
  scanner columns: one-use link, code and link as one login; no code column:
  link-only emails) rather than failing sign-in. Columns are added by
  `npm run db:migrate`.
- **Rate limits have buckets** (`checkRateLimit({ bucket })`). The key used to be
  the IP alone, so chat, link requests and link clicks shared one counter.

## Email & Links Out of the App

Every link that leaves the browser (magic links, invites, share links, every
notification email) is built from **`getAppUrl()`** (`src/lib/app-url.ts`).
Never write `process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"`: that
is how an overdue-task email came to link to localhost. `NEXT_PUBLIC_*` is
inlined at *build* time and a cron-sent email has no request to fall back on.
Resolution: `APP_URL` (runtime) → `NEXT_PUBLIC_APP_URL` →
`VERCEL_PROJECT_PRODUCTION_URL` (production deploys only) → request origin →
`VERCEL_URL` → localhost (dev only). A loopback value is skipped in production.
The login route uses it too, instead of the client-supplied `Host` header,
which let anyone mint a sign-in email linking to a domain of their choosing.

### Quick actions in emails

Task alerts carry **Mark done / Tomorrow / Next week**; reminders carry
**Done / Snooze 1 hour / Tomorrow 9am**; the daily digest carries Done /
Tomorrow per overdue and due-soon task. Each is a link to
`/api/email/action?token=…`.

- **Tokens** (`src/lib/email/action-tokens.ts`): `v1.<payload>.<hmac>`, signed
  with `EMAIL_ACTION_SECRET` or `SESSION_SECRET`, 14-day expiry (unsubscribe:
  1 year). No secret → emails render without buttons. No table, so a token
  cannot be revoked individually, which is why every action is **safe to
  repeat**: complete is conditional on not already being complete (a
  recurring task never spawns twice), extend carries the absolute target date
  signed at send time, snooze is relative to the click.
- **GET never writes.** Link previews and scanners issue GETs, so a GET renders
  a confirmation page that a real browser auto-submits as a POST (a button when
  JS is off). Trade-off: a scanner that *executes* JavaScript could still post;
  the actions are idempotent and the result page offers **Undo**.
- **Unsubscribe**: every notification email has a per-category footer link and
  `List-Unsubscribe` + `List-Unsubscribe-Post` headers (RFC 8058), so Gmail's
  own "Unsubscribe" button works. One-click POSTs may only ever unsubscribe.
- **Deep links**: `/tasks?task=<id>` opens that task's panel.
- `/api/email/action` is in `publicRoutes`; the token is the credential.
- Everything user- or model-authored in a template goes through `escapeHtml`
  (`src/lib/email/html.ts`); subjects are stripped of CR/LF.

### Timezone

`notification_preferences.timezone` existed but nothing set it, so everyone was
on UTC. The settings panel now adopts the device's zone while the stored value
is the default, and exposes a picker. It drives quiet hours, the digest hour
and weekly day, "Tomorrow 9am", and **overdue** (`src/lib/notifications/due-queries.ts`):
a date-only task is overdue once its day has ended *for the user*. The old
`due_date < datetime('now')` compared `'2026-09-24' < '2026-09-24 10:00:00'`
as text and flagged tasks due today as overdue from UTC midnight.

### Delivery

`sendEmail` has connection/socket timeouts, retries once on transient SMTP
errors (4xx, connection drops), rebuilds the transporter after a failure,
generates a plain-text part when none is given, and infers `secure` from port
465 when `SMTP_SECURE` is unset. Snoozed reminders now re-fire (the scan only
matched `status = 'pending'`, and snoozing sets `'snoozed'`).

## Fetching User-Supplied URLs

**Never call `fetch` on a URL that came from a user.** Use `safeFetch`
(`src/lib/utils/safe-fetch.ts`).

`isPublicUrl` is necessary but not sufficient, and both of its gaps were live:

1. It reads the hostname as a *string*, so a name with an A record pointing at
   `169.254.169.254` sailed through. `safeFetch` resolves the name itself (via
   `src/lib/utils/dns.ts`, kept separate so tests can choose the answer) and
   rejects if **any** returned address is private — not just the first, or the
   attacker retries until a split-horizon record lands.
2. `fetch` follows redirects and validates nothing en route, so a public URL
   that 302s to the metadata service walked straight in. `safeFetch` uses
   `redirect: 'manual'` and re-validates each hop.

It also caps the body, because the callers write the result into a row the user
reads back. `scrapeFullContent` previously fetched the page and then called
`fetchMetadata(url)`, which fetched *the same page again*; it now extracts
metadata from the HTML it already holds.

The residual DNS-rebinding window is documented in that file rather than papered
over.

## Uploads

Files live in Cloudflare R2 (`R2_*`; without them every upload route answers
503 `STORAGE_NOT_CONFIGURED` naming the missing variables, not a bare 500).
Code: `src/lib/storage/` (`upload-policy.ts` imports nothing), `src/lib/attachments/`,
`/api/attachments`, `/api/attachments/uploads[/complete]`, `components/attachments/`.

- **Two paths, chosen by size** (`uploadAttachment`, `upload-client.ts`). Up to
  `DIRECT_UPLOAD_THRESHOLD` (4 MB) the browser posts to `/api/attachments`.
  Larger files cannot: Vercel refuses a function request over 4.5 MB before the
  route runs, and Next's middleware buffers at most 10 MB of one anywhere else.
  They are PUT straight to R2 with a presigned URL (`/api/attachments/uploads`,
  Content-Type signed in), then `/uploads/complete` reads the object back and
  puts it through the same checks. Anything refused is deleted from the bucket.
  Every upload over ~4 MB used to fail with an unreadable platform error.
- **The bucket needs a CORS rule for that PUT**: `npm run r2:cors` (or paste the
  JSON it prints into R2 → bucket → Settings → CORS policy). Without it the
  browser reports only "network error", which the client explains.
- **R2 presigning needs `requestChecksumCalculation: 'WHEN_REQUIRED'`.** AWS SDK
  v3.729+ otherwise signs a checksum of an empty body into the URL.
- **One rulebook, two readers.** `upload-policy.ts` holds the allowlist, size
  limits and type resolution for the browser and the server; they used to keep
  separate tables and disagree. The declared type is normalised (`audio/x-m4a`
  → `audio/mp4`) and, when empty or wrong in a known way (Windows labels a
  `.csv` as Excel, Chrome sends `""` for `.heic`), taken from the extension.
- `validateFile` then checks that type against the file's magic bytes
  (`file-type`), because the declared type is a client claim, not a fact, and
  it is what R2 serves as Content-Type. Container names the sniffer reports
  differently (WebM voice notes sniff as `video/webm`) are equivalences in
  `validation.ts`; text types must contain no NUL bytes. `image/svg+xml` is
  deliberately not accepted: an SVG is a script-bearing document, and served
  from the attachment host it executes in that origin.
- **Every path ends in `createAttachment`** (`attachments/create.ts`): small
  uploads, direct uploads and sketches validate, deduplicate, link and queue
  alike. Links are checked (`resolveAttachmentLinks`: a note or project the
  user may edit), or the list's note-title join showed another account's title.
  Deduplication reuses a file only when it is filed under the **same note**;
  otherwise the upload "appeared" and vanished on reload. Storage keys carry a
  random part, so two rows never share an object.
- **Processing runs in the cron** (see *Content Processing Queue*): image
  metadata, thumbnail and description; PDF, Word, Excel and text extraction;
  audio transcription (≤20 MB, the vision slot's model, which must say it heard
  audio, so a provider that drops audio stores nothing rather than a made-up
  transcript). Model calls go through `completeMessages`, so they bill the
  owner's key and appear in AI usage. `content_plain` (what search reads) is
  rebuilt from description + extracted text; a user-written description is
  never replaced. `processing_status` settles to `completed`/`failed` once no
  job is pending. Attachments have **no embeddings** (the `embeddings` CHECK
  allows none); they are found by FTS.
- **Delete** removes queued jobs, the row, then the object; the viewer's Delete
  used to only drop the file from the screen. `useDeleteAttachment` is the one
  way to do it from the UI.
- Inserting a file into a note uses `attachmentToHtml` (escaped HTML; notes are
  HTML, and appended Markdown showed as literal text).

## Testing

Tests use Vitest with path alias `@/` → `./src/`. Coverage excludes `db/client.ts` and `auth/`.

`tests/setup.ts` installs placeholder env vars so modules that read config at
import time do not throw. It deliberately does **not** set
`NEXT_PUBLIC_APP_URL`: several routes fall back to the request origin when it is
absent, and that fallback is behaviour worth testing.

Two helpers exist to stop whole classes of brittle failure:

- **`tests/helpers/db-mock.ts`** — `createDbClientMock()` returns the *complete*
  `@/lib/db/client` surface. Hand-rolled partial mocks meant adding a `queryOne`
  to a route broke unrelated suites with "No 'queryOne' export is defined".
- **`tests/helpers/render.tsx`** — `renderWithProviders()` wraps a component in
  a real `QueryClientProvider`. Tests used to `vi.mock` react-query to dodge
  "No QueryClient set", which then broke whenever the component used a second
  hook from that module.

Run a single test file:
```bash
npx vitest run tests/lib/ai/embeddings.test.ts
```

## CI

`.github/workflows/ci.yml` runs lint, typecheck, test and build on every PR,
plus a `--audit-level=high --omit=dev` dependency audit (what ships; `braces`,
reached only through `eslint-config-next`, has no patched release). It needs **no secrets**:
`scripts/migrate.ts` skips itself when `CI=true` or `SKIP_MIGRATIONS=true`
rather than failing the `prebuild` for want of a database.

Lint policy (`eslint.config.mjs`): errors mean something is broken and gate the
build; `no-unused-vars`, `no-explicit-any` and the React Compiler backlog
(`react-hooks/set-state-in-effect`, `static-components`, `immutability`,
`preserve-manual-memoization`) are warnings, so a first contribution
is not an unrelated type sweep.

## Asking About an Item (the chat)

Getting AI help on one thing — a note, a captured thought, a task, a reminder,
an insight — is a conversation, not a work order.

**"Ask about this"** (`useAskAbout`, `src/hooks/use-ask-about.ts`) pins the chat
to the item and opens it. The answer streams back immediately, the follow-up is
the next message, and the one action worth a button is keeping the answer.

### What this replaced

Before, the same intent went through *delegation*: a dialog offering a roster of
17 named personas plus an auto-router readout, an instructions textarea
prefilled with a four-point boilerplate prompt glued to the item's own text,
priority and output-format selects, and a linked-notes multi-select. Submitting
enqueued an `agent_task`, returned nothing, and waited for a cron worker; the
output appeared minutes later in a review screen the user had to go find and
then approve, revise (up to 5) or reject.

Two of those three review verbs already had conversational equivalents —
revising is the next message, rejecting is closing the sheet — and the app
already had a **streaming, context-aware chat** doing the same job better. So
the interactive path folded into it.

### How it works

- **`item` chat context.** `chat_conversations.context_type` gained `'item'`,
  with `context_id` holding a composite `"<type>:<id>"`. The vocabulary and its
  parser live in `src/lib/chat/item-types.ts`, which imports **nothing** — kept
  apart from `item-context.ts` for the same reason `system-health/types.ts` is
  kept apart from its index, since the loader reaches for the DB client and for
  `embeddings`, which constructs an OpenAI client at import time.
- **Resolution** (`src/lib/chat/item-context.ts`): loads the item, its project,
  its **annotations** and its semantically related notes into the system prompt.
  Several types are genuinely ambiguous — the stream labels a capture whose
  `capture_type` is `task`/`followup` as a `task` item, and a `reminder` may be
  a `reminders` row or a dated task — so each type carries a **list** of
  candidate tables tried in order. The old delegation endpoint assumed one table
  per type and simply failed to find those items.
- **Annotations survive.** They are read from the raw body, never
  `content_plain`, which has already stripped the highlight markup. See
  *Semantic Highlights*.
- **Suggestions** (`src/lib/chat/item-suggestions.ts`): pure, per-type opening
  chips ("Give me feedback", "How do I start?", "Push back"). One tap replaces
  editing a prefilled blob.
- **Keeping an answer** (`POST /api/chat/save`): `{ content, as: "note" | "task" }`
  plus the pinned item, which supplies the title and a provenance footer built
  server-side. Saved notes are enqueued for embedding so the answer is findable
  later, not just readable now.
- **Route context is remembered** (`chat-store`): pinning to an item overrides
  the route's own context, and "new chat" falls back to the route rather than
  leaving a stale item pinned.
- **Migration**: `npm run migrate:chat-item-context` widens the `context_type`
  CHECK. SQLite cannot alter a CHECK in place, so the table is rebuilt. It is
  the *new* table that gets renamed onto the real name, never the old one onto
  a temp name — that would rewrite `chat_messages`' FK, and the pragma that
  suppresses it (`legacy_alter_table`) is **rejected by Turso**
  (`SQL_PARSE_ERROR: SQL not allowed statement`), which is what made an earlier
  version of this migration abort halfway and leave the CHECK un-widened. The
  swap runs under `foreign_keys=OFF` so dropping the old table does not
  cascade-delete every message, but that is session state on a pooled HTTP
  connection, so `chat_messages` is also copied to a backup table and any
  cascaded rows are restored and count-checked before the backup is dropped.
  Idempotent.

### Entry points

Stream card (quick action + menu), stream detail panel, note page menu, task
list row, task detail, kanban and calendar. The calendar and kanban hooks were
previously `// TODO` / `console.log` stubs and now work.

## Delegated Tasks: Pluggable Runtime

Delegated work (`agent_tasks`) runs on whichever runtime the server's
`AGENT_RUNTIME` names. Brain Portal owns the records (task, versions, feedback,
audit trail) and one lifecycle; a runtime adapter only executes.

| `AGENT_RUNTIME` | What runs the task | Needs |
|-----------------|--------------------|-------|
| `openrouter` (**default**) | one model call, no tools (`runtime/openrouter.ts`) | `OPENROUTER_API_KEY` |
| `hermes` | a Hermes Agent profile via its Runs API, with its own tools, memory and approvals | `HERMES_URL`, `HERMES_API_KEY` |
| `off` | nothing; tasks are kept as "Not sent" | — |

**There is no fallback between runtimes, in either direction.** A Hermes
deployment never spends OpenRouter credits on delegated work however
unreachable Hermes is, and an OpenRouter deployment never calls a Hermes
endpoint. `tests/lib/agents/runtime/boundaries.test.ts` fails if anything on the
task path other than `runtime/openrouter.ts` imports OpenRouter code, and the
dispatcher tests assert no-fallback both ways. Design:
`docs/plans/2026-10-08-agent-runtime-design.md`. Operator setup, live test, key
rotation, rollback: `docs/operations/agent-runtime.md`.

`AGENT_DISPLAY_NAME` (default "Agent") is what the UI calls it: "Send to
<name>", notification titles, the review panel. Nothing in the code or the
prompts names a particular person or agent.

Ways in: **Send to <name>** (`useSendToAgent` → `SendToAgentDialog`, on tasks,
stream items, notes, projects and contacts), heartbeat `delegate_to_agent`, the
`delegate_to_agent` skill and MCP tool. "Ask about this" stays the quick chat.
Output lands in `/review` (`ReviewView` → `AgentQueue` → `AgentReviewFocusPanel`).

### Honest when not configured

`getRuntimeConfig` (`src/lib/agents/runtime/config.ts`, pure over its `env`)
reports `ready`, `disabled` (`off`) or `misconfigured` with a reason that names
variables, never values. Not ready means new work is stored as `needs_dispatch`
("Not sent"), the cron makes **no network call at all**, and System Health
reports it. `publicRuntimeStatus` is the only view a browser gets: runtime,
display name, a message and `capabilities` (approvals, stop, live status and a
connection test are Hermes-only), never a URL or key. The UI reads it through
`useAgentRuntime`, so it never offers a control the runtime cannot honour; the
model picker shows the "agent" slot only on `openrouter`.

### Lifecycle: `runtime_state` precise, `status` coarse

`agent_tasks.status` has a CHECK constraint and two tables cascade from the
table, so it is not rebuilt. Nullable `runtime` (stamped at claim time with
what actually ran it; `NULL` before then) and `runtime_state` (`NULL` = a row
from before the lifecycle, read-only history) were added; `status` is the
projection every existing reader understands (`coarseStatus` in
`src/lib/agents/runtime/types.ts`, which imports nothing).

`needs_dispatch` · `needs_review` · `queued` · `dispatching` · `running` ·
`awaiting_approval` · `awaiting_input` (reserved) · `cancelling` ·
`awaiting_review` · `completed` · `rejected` · `failed` · `cancelled`.
A failed or cancelled *revision* leaves the earlier version reviewable.

### Integrity (`src/lib/agents/runtime/dispatcher.ts`)

- **Atomic claim** `queued → dispatching`; `rowsAffected = 0` means stand down.
- **The run is recorded before the call**: request body and a random key go to
  `agent_task_runs` first.
- **Exactly-once output**: one `db.batch` claims the run, inserts the next
  version only if the run has none, records it, advances the task. Note the
  guard sits *outside* the `MAX()` aggregate, which always yields a row.
- **Adoption**: MCP, heartbeat and skills insert `status='queued'` with
  `runtime_state IS NULL`; the cron adopts those (`adoptNewTasks`).

**OpenRouter** runs synchronously. Route handlers defer the call with Next's
`after()` (`deps.schedule`), so a request never waits on a model. A model call
has no side effects, so a failure is retried automatically after a 5-minute
backoff while `retry_count < max_retries`; a run with no answer after 10
minutes died with its worker and is re-queued. An empty answer is retried once
with a doubled budget, then fails rather than storing a blank version. The
agent type's `agent_configs` persona and pinned model are used when present.

**Hermes** runs asynchronously:

- **Idempotent submit.** Retries replay the recorded bytes under the recorded
  `Idempotency-Key`, so Hermes returns the original run instead of starting a
  second one. Bounded (6) with backoff, only for outcomes where Hermes did not
  start work. After that the run is `abandoned` and **Retry** reuses its key.
- **No automatic retry after a run started** (`failed`, `interrupted`): it may
  have done things. The user retries explicitly.
- **Polling, not SSE**: the cron (every minute) and the task detail route
  (throttled, 4s timeout) read `GET /v1/runs/{id}`, which carries the pending
  approval. Unreachable leaves the state alone and says "Hermes agent
  unreachable since …"; a run Hermes forgot becomes `failed` (`lost`), never a
  made-up output.
- **One Hermes session per task** (`brain-portal-task-<id>`): a revision is the
  next turn of the same conversation, and still carries the previous version.

### Context and the confirmation boundary

The envelope (`envelope.ts`, pure) carries the source record and its id, pinned
notes (≤5), note highlights, the project, URLs, the user's guardrails and a
per-source `Approach:` line, fenced in `<brain_portal_context>` and escaped
with `escapePromptContent` (`src/lib/agents/prompt.ts`). Every read is scoped
to the owner. `taskRules(runtime)` addresses "the user" and tells the model to
propose record changes rather than make them; the OpenRouter rules add that it
has no tools, the Hermes rules that it must never send, post, publish, buy,
trade, change credentials or delete.

On Hermes the enforced gate is the host: Brain Portal's MCP server configured
`trust: untrusted` in the profile makes every tool without `readOnlyHint: true`
wait for approval. `registerAllTools` marks read-only tools from the catalog
(`isReadOnlyTool`), so reads flow and writes pause. Review shows the redacted
request (`parsePendingApproval` + `redactAgentText`) with **Approve once** /
**Deny** only; Hermes's `session`/`always` are never offered.

### Tables and routes

- `agent_task_runs` — one row per attempt: runtime, idempotency key, request
  body, external run/session ids (Hermes), state, approval, usage,
  `unreachable_since`.
- `agent_task_events` — audit trail: actor (`user`/`agent`/`system`), kind, run.
- `GET/POST /api/agent-tasks` (`?needsYou=true` = waiting on the user),
  `GET/DELETE /api/agent-tasks/[id]`, `POST …/[id]/send|cancel|approval|revise|approve|reject`,
  `GET /api/agent-runtime/status` (`?check=true` = live `/v1/capabilities`
  test, Hermes only). Every browser-supplied id is checked against the session
  user (`src/lib/agents/runtime/guard.ts`); per-user rate limits; 64 KB body cap.
- `/api/cron/process-agent-queue` runs `runQueuePass` and nothing else.

**Migration**: `applyAgentRuntimeMigration` (`src/lib/agents/runtime/schema.ts`),
run by `npm run db:migrate` (with the build's `AGENT_RUNTIME`) and
`npm run migrate:agent-runtime`. On its first application only: on
`openrouter`, pending work keeps running as before (queued rows are adopted,
pending revisions queued); on `hermes` or `off`, legacy `queued`/
`revision_requested` → `needs_dispatch`, in a coarse status the outgoing
deployment's cron never selects (it runs in `prebuild` while the old build is
live). On any runtime, `processing` or a missing source → `needs_review`.
History is untouched. A database that ran the early draft of this feature
(runtime-specific column names) is renamed onto the generic schema, keeping
every row.

### Supported source types

Task, note (and journal), capture/thought, reminder, insight, project, contact.
The server resolves ambiguous stream types (a stream "task" may be a capture)
against the tables, as the chat does. The original is never deleted; outputs
are linked alongside it. For task sources, `tasks.agent_task_id` is linked (if
free) and status sync applies:
`queued/processing/revision_requested/awaiting_review` → `in_progress`,
`approved` → `completed`, `rejected/failed` → `pending`.

### Agent types

The 17 types are a label for the job (`assigned_agent`, default `general`;
`auto` means `general`). On OpenRouter an active `agent_configs` row for the
type supplies its persona and pinned model; without one the generalist runs.
On Hermes the type is a label only.

### Nothing fires behind the user's back

Capturing a thought never starts delegated work; the classifier only *names* a
suggestion. Legacy pending work is parked, not auto-sent.

## Personal AI Keys

Each account pays for its own AI: Settings → **AI provider** connects
OpenRouter in one click (OAuth PKCE mints a key for this app) or takes a
pasted OpenRouter, OpenAI or Claude key. Code: `src/lib/ai/credentials/`
(`types.ts` imports nothing), `src/lib/ai/transport.ts`, `src/lib/ai/anthropic.ts`,
`/api/ai-keys/*`, `ai-provider-settings.tsx`.

- **One resolver decides whose key pays** (`resolveAiCredential`, over the pure
  `chooseCredential`): the account's capable key (preferred provider first,
  then OpenRouter, OpenAI, Anthropic), else the server key when
  `AI_KEY_POLICY=user_or_server`. No account at all means the server key.
  System Health, Operations and the Settings "What runs your AI" list all ask
  this same function, so none can disagree with what a call actually does.
- **Never a silent swap.** A key the provider rejects (401) is marked
  `invalid` in Settings and surfaces as `AI_USER_KEY_REJECTED`. With backups on
  (the default) the account's *own* next key takes the call, and the usage log
  says so; it never falls through to the server key unless the person turned
  on "server key as a last resort". The server key otherwise stands in only
  when the account has *no* key able to do the job. See *Sign in with ChatGPT
  and backup routing*.
- **Every call says whose it is.** Request handlers pass `userId`. Background
  work (`runJob`, `/api/process`, `executeSkill`) wraps each job in
  `runWithAiUser(job.user_id, …)` (AsyncLocalStorage `run`, never `enterWith`,
  so one account's key cannot leak into the next job). A new AI call site must
  do one or the other, or it bills the server.
- **Claude has no embeddings API.** A Claude-only account's search index uses
  the server key (`capability_gap`) under `user_or_server`, or reports
  `capability_missing` under `user_only`. OpenRouter's
  `openai/text-embedding-3-small` and OpenAI's `text-embedding-3-small` are one
  model, so vectors stay comparable whichever key made them.
- **Claude is called through `@anthropic-ai/sdk`**, not an OpenAI-compatible
  shim: no `temperature` (rejected by current models), no `thinking` field
  (adaptive by default), `output_config.effort` per slot (`low` for
  background, `high` for deep/agent), a 16k `max_tokens` floor because thinking
  draws from it, `fallbacks: "default"` where accepted, and a surviving
  `refusal` is an error, never empty output. Default model for every slot is
  `claude-opus-5-5`; the person can pick a cheaper one per slot.
- **OpenAI reasoning models** (`gpt-5*`, `o*`) get `max_completion_tokens` and
  no `temperature`, which they reject.
- **Direct providers' models** (`models/providers.ts`): their own ids
  ("claude-opus-5-5"), validated against the key's own model list (cached an
  hour per key hash). An OpenRouter-style id ("vendor/model") pinned by a
  caller is skipped for the slot rather than guessed at. Choices live in
  `users.preferences.models_by_provider`; OpenRouter choices stay in `models`.
- **Storage** (`user_ai_keys`, `npm run db:migrate`): AES-256-GCM, key from
  HKDF over `AI_KEY_ENCRYPTION_SECRET`/`SESSION_SECRET`, user id and provider
  bound as associated data so a ciphertext moved to another row won't decrypt.
  Changing the secret makes keys `unreadable` (re-enter), never wrong. Only a
  hint (`sk-ant-…a1b2`) ever reaches a browser. Keys are cached 30s per account.
- **Saving tests the key first** with the provider's free key/model-list
  endpoint; a key that doesn't work is never stored. The test is a plain
  `fetch` for every provider, and a failure quotes the provider's own words
  ("Anthropic said: …"), never a bare status code.
- **SDK clients are pinned against the server's environment.** The Anthropic
  SDK reads `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN` and
  `ANTHROPIC_CUSTOM_HEADERS` even when handed a key, and the OpenAI SDK reads
  `OPENAI_ORG_ID` / `OPENAI_PROJECT_ID`. `transport.ts` sets `baseURL`,
  `authToken: null`, `organization: null` and `project: null` explicitly, so a
  person's key only ever goes to its own provider, alone. A Claude key test
  that 400'd on a host with those variables set is how this was found. Session-only routes: no
  MCP key can read or change AI keys.
- **The standalone MCP server** uses the same code (it shares the DB client),
  so `semantic_search` and `generate_insights` bill the key's owner too.
- `AGENT_RUNTIME=openrouter` is ready without a server key unless
  `AI_KEY_POLICY=server_only`; an account with no key fails its own task with a
  diagnosis that points at Settings.

## Sign in with ChatGPT and backup routing

An account can run AI on its ChatGPT Plus/Pro plan instead of pay-per-token
credits (Settings → AI provider → **Sign in with ChatGPT**), and every call
tries the cheapest option first and backs up to the next when one fails.
Code: `src/lib/ai/chatgpt/` (`types.ts` imports nothing), `src/lib/ai/fallback.ts`,
`/api/ai-keys/chatgpt/start|finish`, `chooseCredentialChain`,
`resolveAiCredentialChain`.

- **OpenAI's official open-source flow, not a borrowed Codex login.** Some
  agents reuse the Codex CLI's OAuth identity and call ChatGPT's private
  backend; OpenAI's docs say not to. Here the app registers itself on first
  sign-in (`client_id=dynamic_agent_client`, `agent_name_hint`,
  `ext_agent_host_id`), saves the issued `oaiapp_…` id, and calls the public
  Responses API (`POST https://api.openai.com/v1/responses`) with the access
  token. Scopes include `resource.invoke chatgpt.tokens.use.direct`; an ID
  token alone does not authorize plan usage, so the granted scope is checked,
  and the ID token is verified against OpenAI's JWKS, client id and nonce.
- **The paste step is forced by the rules.** Open-source apps may only
  redirect to `http://127.0.0.1:<port>/auth/callback` (not `localhost`, no
  device flow), which a web server can't receive. The browser lands on a page
  that doesn't load; the person pastes that address into Settings. The PKCE
  verifier, state and nonce wait in an httpOnly, `SameSite=Strict` cookie, so
  only the browser that started a sign-in can finish it.
- **Owner-only, per OpenAI's terms**: plan usage must come from "a remote
  runtime only that user controls", and one person's plan must never serve
  another's requests. `chatGptPlanAccess`: `CHATGPT_PLAN_USERS`, else
  `ADMIN_EMAILS`, else the only account on a one-person instance; `off`
  disables. A plan is only ever used for its owner's own work.
- **Background use needs consent** (`ai_routing.chatgpt_background`, off by
  default). Background = inside a `runWithAiUser` scope (`isBackgroundAi`).
- **Tokens**: stored encrypted in `user_ai_keys` (provider `chatgpt`) as the
  session JSON. Access tokens last an hour; refresh tokens rotate on every use,
  so refresh is serialized by a 30s lease (`user_ai_keys.refresh_lock_until`,
  added by `npm run db:migrate`); the loser waits for the winner's token.
  Sign-out also revokes at OpenAI.
- **Preview request rules**: `store: false`, `stream: true` always, system
  prompt in `instructions`, no `temperature`/`max_output_tokens`. A used-up
  plan (`subscription_sharing_usage_limit_exceeded`) can arrive mid-stream as
  `response.failed`. Models come from `GET /v1/models` with the token, which
  for a plan returns `{ models: [{ slug, display_name, visibility }] }`, **not**
  the platform's `{ data: [{ id }] }` (reading `data` made every plan look
  model-less; `parseChatGptModelCatalog` reads both). Entries with
  `visibility: "list"`, in server order. There is no fixed list, so
  `chooseChatGptModels` picks a light one ("mini"/"nano") for everyday jobs
  and the first listed for deep work. A list that can't be read says why
  (`chatGptModelList`), and the reason is logged.
- **Routing order** (`COST_ORDER`): preferred provider, then the flat-rate
  plan, OpenRouter, OpenAI, Anthropic. Connecting a plan makes it preferred.
- **Backups** (`ai_routing.fallback`, on by default): the account's other
  capable keys follow in that order; the server key comes last only with
  `server_fallback` (off by default, `user_or_server` only). `shouldFallBack`
  moves on for refused keys or sign-ins, no credit or plan usage, rate limits,
  outages and missing models, never for a malformed request or a refusal,
  which every provider would repeat. A plan's usage limit is never retried on
  the same plan. A stream hands over only before its first word. Every attempt
  is in the usage log, and answers carry `fellBackFrom`.
- Not verified against a live ChatGPT account from CI or the dev sandbox
  (OpenAI's hosts are unreachable there); the flow follows OpenAI's SIWC docs
  as of October 2026.

## AI Usage (which model, which prompt, how many tokens)

Settings → **AI usage** shows a running token total per model (and whose key
paid), and the recent calls: what each was for, the model that answered, the
tokens it read and wrote, and the prompt it sent. Each chat answer carries a
small line naming its model and tokens. Code: `src/lib/ai/usage/` (`types.ts`
imports nothing), `GET/DELETE /api/ai-usage`, `ai-usage-settings.tsx`.

- **Recorded at the three choke points**: `completeMessages` (everything
  non-streaming), `streamComplete` (chat) and `generateEmbedding`. A new call
  site that goes through them is logged for free. Tokens are what the provider
  reported (`usage.prompt_tokens`/`completion_tokens`; Claude's `input_tokens`
  including cache reads and writes, `output_tokens`); streams ask for them with
  `stream_options.include_usage` and Claude's `message_start`/`message_delta`.
- **Purpose** is the call site's `purpose` option, else the background scope's
  (`runWithAiUser(userId, fn, purpose)`: the queue labels each job with
  `jobPurpose(operation)`, skills with `Skill: <name>`), else the slot's.
- **Best-effort, always.** `recordAiUsage` never throws and never changes a
  call's result; a database without the tables records nothing. Work that
  belongs to no account is not logged.
- **Tables** (`npm run db:migrate`): `ai_usage_events` (one row per call,
  prompt trimmed to 4k chars from both ends, pruned to 30 days / 500 rows per
  account on about one write in 25) and `ai_usage_totals` (upserted per
  account, provider, model and key source; never pruned). Reset clears both.
- **The chat stream's last frame** before `[DONE]` is
  `{ meta: { model, provider, source, inputTokens, outputTokens } }`; the chat
  route stores it in `chat_messages.model_used` / `tokens_*` (it used to store
  the requested OpenRouter id even when Claude answered).
- Settings → AI provider also lists the model each job runs on right now
  (`AiKeysStatus.jobs`), from the same resolution a call would make.

## Model Selection

Which model runs which job is configuration, not a constant in this repo. Before
this, ids lived in `DEFAULT_MODEL` / `MINIMAX_MODEL` and in bare string literals
across a dozen files; when a provider retired one, the only symptom was a
subsystem quietly not working, and the fix was a code change and a redeploy.

- **Slots** (`src/lib/ai/models/slots.ts`): jobs, not models — `fast`
  (summaries, tags, capture triage, task parsing, agent routing), `deep`
  (insights, weekly reviews, project health), `agent` (delegated tasks on
  the OpenRouter runtime; shown in Settings only when `AGENT_RUNTIME=openrouter`),
  `vision` (handwriting, image and audio), `embedding` (search index). Each
  carries an ordered candidate list, a recommendation reason, and whether the
  Auto Router may stand in for it.
- **Live catalog** (`catalog.ts`): `GET https://openrouter.ai/api/v1/models` is
  public and always current, which makes it — not a checked-in list — the
  source of truth for "does this model still exist?". Cached in-process for an
  hour (not `ai_cache`, whose `user_id` is a FK while the catalog is global).
  Prices are converted from USD-per-token to per-million for display.
- **Resolution** (`resolve.ts`, pure and unit-tested): user's saved choice →
  env override → slot candidates → `openrouter/auto`. **Any id absent from the
  live catalog is skipped**, including the user's own — that is what makes a
  retired model self-heal, and `retiredSelection` is reported so Settings can
  say which id disappeared. A catalog that *failed to fetch* is treated as
  unknown (`availableIds: null`) rather than empty, so losing the network never
  demotes a working deployment.
- **Never failing** (`client.ts`): every chat request carries OpenRouter's
  `models: [...]` array so failover happens server-side within the one request,
  and the chain ends at `openrouter/auto`, which cannot 404. A client-side hop
  fires only for `isModelUnavailableError` — a *retired id*, which no retry can
  fix. Transient errors (429/5xx) keep the original retry-then-give-up
  contract, because OpenRouter has already failed those over internally and
  hopping again would just double the spend. Embeddings never fall back to the
  Auto Router: a text model cannot produce a 1536-dim vector, and silently
  swapping one would make new vectors incomparable with every stored one.
- **API**: `GET /api/models` (catalog + per-slot resolution + recommendations;
  `?refresh=true` forces a re-fetch), `PUT /api/models` with
  `{ models: { <slot>: <id|null> } }`. Saves are validated against the live
  catalog, so a typo is caught at save time rather than as a failed background
  job days later. `null` clears a slot back to the recommended default.
- **UI**: Settings → AI Models. Each row names a job, shows what breaks if it
  breaks, and lists live models with context window, per-million pricing, and
  image support, recommended first.
- **Storage**: `users.preferences` JSON under a `models` key. No migration.
- **Agent overrides**: on the OpenRouter runtime an active `agent_configs`
  row's `model_id` goes to the head of the `agent` slot's chain (see
  *Delegated Tasks: Pluggable Runtime*). Hermes brings its own model.

## Provenance & Run Collapsing

One agent run wrote a few hundred rows, and because the feed orders everything
by `updated_at`, all of it landed on top of the work the user came back to deal
with. The rows were not wrong and the user had asked for them. They were
rendered as two hundred unrelated thoughts instead of as the one job they were.

Two things were missing, and they are different things:

- **Who wrote a row.** Nothing recorded it. `notes`, `captures`, `tasks` and
  `reminders` had no author column, and the `sourceType` on a stream row was
  synthesised in SQL at read time — the literal `'manual'` for every capture,
  note and reminder, whoever wrote it. A note written by an MCP key was
  byte-identical to one the user typed. The information was always available:
  `validateApiKey` returns `keyId` and `keyName` on every call, and every tool
  handler used `userId` and dropped the rest.
- **Which operation produced it.** This is the one that actually hurt. The
  problem was never "an agent wrote things"; it was *one job* arriving as N
  rows. Author alone does not fix that.

### The columns

Four nullable columns on `notes`, `captures`, `tasks`, `reminders`, indexed as
`(user_id, source_run_id)`:

| Column | Holds |
|--------|-------|
| `source_actor` | `human` / `mcp_key` / `agent` / `skill` / `import` |
| `source_key_id` | `mcp_api_keys.id`, **without** a foreign key |
| `source_label` | the writer's name *at write time* |
| `source_run_id` | the one operation this row came out of |

- **NULL means "the user, typing".** Every row predating these columns has NULL
  in all four, and nearly all of them were typed. Reading NULL as `human`
  (`normalizeActor`) is both the correct default and what makes the migration
  backfill-free. Session-cookie API routes deliberately leave the columns unset
  for the same reason — same meaning, far smaller diff than writing `'human'`
  into every insert site in the app.
- **No FK on `source_key_id`, on purpose.** Revoking a key must not cascade
  away the history of everything it ever wrote, and `source_label` is
  denormalised so a revoked key's rows still read "Claude Desktop" rather than
  a dead id.
- `src/lib/provenance/types.ts` imports **nothing** — it is shared by the MCP
  tools (which run outside Next.js against their own libsql client), the API
  routes and the browser, so it must not reach for a DB client. Same reasoning
  as `chat/item-types.ts`.
- **Migration**: `npm run migrate:provenance`, or `npm run db:migrate`. No
  backfill, idempotent.

### Where a run id comes from

One id per *request* is useless over the HTTP MCP transport, which is stateless
— one request is one tool call, so every row would get its own run. So the
default is derived server-side: **writes from one key continue the same run
while the gap between them stays under 30 minutes** (`createRunTracker`). It
needs no client cooperation and works with every integration that already
exists, which is the point — the clients that matter most are the ones nobody
configured.

- **The window slides**, so a job writing steadily for four hours is one run.
  `DEFAULT_MAX_RUN_MS` (6h) stops that becoming unbounded for a key that writes
  every few minutes forever.
- **A client may group its own job** by sending `X-Brain-Run-Id`. The id is
  *adopted* as the key's current run, so later writes join it even if the
  client stops sending the header.
- **State is in-process**, exactly as `src/mcp/rate-limit.ts` keeps its token
  buckets. A cold start or a second serverless instance splits one job into two
  runs, which shows two collapsed rows instead of one — it degrades toward
  today's behaviour, never toward anything wrong.
- Other subsystems already know their own operation, so the same column means
  the same thing everywhere: `agentStamp` uses the agent task, `skillStamp` the
  skill execution, `importStamp` the import job.

### Collapsing in the feed

`collapseRuns` (`src/lib/stream/runs.ts`, pure and unit-tested) folds each run
into one entry, and runs **before** `groupStream` so a run takes one slot in its
time bucket rather than filling the bucket with its members. Its entries carry
`updatedAt`, so that function buckets them unchanged.

> **Claude Desktop** wrote 23 notes and 4 tasks · 2:14pm – 2:41pm

- **The entry sits where the run's *newest* write sits**, so the feed's overall
  ordering is exactly what it was. Positioning it at the run's start would sort
  a batch that began this morning below everything written since.
- **Runs under `MIN_RUN_SIZE` (3) stay expanded.** "Claude Desktop wrote 2
  notes" costs a click and says less than the two rows it replaced.
- **A human's writes are never collapsed**, even if something stamped a run id
  on them. The user does not need their own typing summarised back to them.
- **Nothing is hidden and nothing moved.** `StreamRunCard` expands to the rows
  themselves, at the viewer's chosen density and with their usual actions, and
  one archive clears the batch — chunked 8 at a time, because `/api/stream/[id]`
  resolves each id against five candidate tables.
- **Counts are a lower bound while paging.** The feed loads 30 at a time, so a
  run reaching the oldest loaded row is flagged `mayExtend` and renders "23+"
  rather than claiming a total it cannot know.

### Deliberately not done

Origin as a **filter** ("Just me" / "Just agents") and **per-key write routing**
(send this key's output to a project, or to `/review`, instead of the stream)
were designed alongside this and deliberately left out. Run-collapsing addresses
the actual complaint; whether a filter is still wanted is worth finding out by
using this first, rather than by building four knobs nobody reaches for.

## Content Processing Queue

`processing_queue` holds the work that makes a note usable: its embedding
(search indexing), summary, auto-tags, connections, and task scanning.
`/api/cron/process-queue` (every 5 minutes) is what drains it in production.

The handlers live in `src/lib/processing/processors.ts` so the route can run
them. Before that they existed **only** in `scripts/process-queue.ts`, a CLI
with its own libsql client — so in production the jobs were enqueued and
nothing ever ran them. The cron route knew about exactly one operation,
`link-scrape-and-embed`, and its query ordered by a `created_at` column that
`processing_queue` does not have (it has `scheduled_at`), so every run 500'd
before doing any work at all.

Two properties keep that from recurring:

- **A job failure is a job failure, not a run failure.** Each job is wrapped
  individually; the error is recorded on the row via `error_message` and the
  batch continues. Only an error outside the per-job loop can 500 the run.
- **Atomic claim.** A job is taken with a conditional
  `UPDATE … SET status='processing' WHERE id=? AND status='pending'`;
  `rowsAffected === 0` means an overlapping run owns it. `attempts` is
  incremented at claim time and nowhere else, so a job that reliably kills its
  worker still exhausts `max_attempts` instead of looping forever. Jobs left in
  `processing` by a killed run are reset to `pending` after 15 minutes.

`maxDuration = 300`, and the run stops claiming new jobs 45s short of that
ceiling so it is never terminated mid-job.

**Attachment media jobs run here too** — `extract_metadata`,
`generate_thumbnail`, `extract_text`, `generate_description` — now that sharp,
pdf-parse and xlsx are `serverExternalPackages`. They used to be CLI-only, so
in production every upload queued jobs nothing ran, and those stranded jobs
counted toward the sweeper's `MAX_PENDING_BACKLOG` until note processing
stopped as well. After each attachment job the cron calls
`settleAttachmentStatus`. Attachment *embeddings* are still not computed (the
`embeddings` CHECK permits only `note`, `capture` and `task_candidate`); a
leftover attachment `generate_embedding` job completes as a no-op, and nothing
queues new ones.

### The sweeper: every note gets processed, whoever wrote it

Processing used to be something each write path had to ask for. Three did
(`POST /api/notes`, `PATCH /api/notes/[id]`, `POST /api/share`), none asked for
tags, and the MCP tools, `/api/brain`, journal, daily notes, the Brain Bar,
skills and weekly reviews asked for nothing. The MCP server *cannot* enqueue: it
runs outside Next.js on its own client. So a note an agent wrote was never
embedded, connected, tagged or read for contacts.

`sweepUnprocessedContent` (`src/lib/processing/sweep.ts`) runs at the start of
every `/api/cron/process-queue` run and asks the rows themselves what changed,
so it covers every writer, including ones added later. Do not add per-route
enqueues for the steps it owns; the routes' existing enqueues are harmless
(`enqueue` skips a job already pending) but no longer load-bearing.

- **Pipeline per note** (`planNotePipeline`, pure): `generate_embedding` →
  `find_connections` (with wikilinks), `generate_tags` (≥20 words),
  `generate_summary` (>50 words), `extract-interactions` (contacts, see *CRM
  Layer*). Captures get `extract-interactions` only; they are searched by FTS,
  not embeddings. Priorities sit below the routes' so a backfill never delays a
  fresh save.
- **`content_index_state`** records per row the content hash, pipeline tag and
  the `updated_at` it swept. An edit re-runs the pipeline; a pin/archive/move
  (timestamp moved, hash did not) is marked current without a model call.
  `source_updated_at` stores the row's own timestamp, never "now", so an edit
  landing mid-sweep is still seen next run.
- **Failures are not retried forever.** State is written when jobs are queued;
  a failing job exhausts its own retries and shows in *Background Failure
  Visibility*. The next edit tries again.
- **Mid-edit notes wait** `SETTLE_MINUTES` (3) so contacts are not read from
  half a sentence.
- **Backfill is automatic and bounded**: rows with no state (everything written
  before this) are swept newest-first, 8 notes + 8 captures per run, and not at
  all while ≥60 jobs are pending. Bump `PIPELINE_VERSION` to re-sweep every row
  after adding a step.
- Adding the CRM later re-sweeps everything once: the pipeline tag includes
  `+crm` only when `entities`, `interactions` and the queue CHECK all allow it.
- `content_index_state` and the widened queue CHECK are created by
  `npm run db:migrate` (which runs on every build). No manual step.

## Background Failure Visibility

Background work (agent delegation, the embedding queue, heartbeat, skills) runs
out of band, so when it broke the user's only signal was that nothing ever came
back. A red alert appears in the header **only** when something is actually
wrong, and it explains why in language a user can forward to an admin.

- **Diagnosis** (`src/lib/system-health/diagnose.ts`): pure `diagnoseError(raw)`
  maps provider jargon (`401 No auth credentials found`, `402 Insufficient
  credits`, `Agent config not found for legal`) onto a stable `DiagnosisCode`
  plus a title, a plain-language explanation, an `adminHint`, and whether a
  retry could plausibly help. `redactSecrets` strips key-shaped text before any
  raw error reaches the client. Unit-tested against the exact strings the
  executor throws.
- **Aggregation** (`src/lib/system-health/index.ts`): `getSystemHealth(userId)`
  probes four subsystems plus server configuration and returns a short,
  deduplicated issue list. It reports three classes of problem:
  1. things that failed and said why (agent tasks, queue jobs, skills, heartbeat);
  2. **things that never ran at all** — work stalled in `queued` for 20+ minutes,
     or stuck in `processing` for 15+ — which produce no error row and were
     therefore completely invisible before;
  3. things that cannot possibly work (no `OPENROUTER_API_KEY`, no `CRON_SECRET`
     in production so every `/api/cron/*` call is 401'd, no rows in
     `agent_configs`).
  Every probe is wrapped so a missing optional table can't break the endpoint.
- **Client-safe types** (`src/lib/system-health/types.ts`): types plus
  `formatAdminReport`, kept apart from `index.ts` so the panel can import them
  without pulling the DB client into the browser bundle.
- **API**: `GET /api/system-health` (scoped to the caller; config checks report
  *presence* of env vars, never values), `POST /api/system-health` with
  `{ action: "retry_agent_tasks", agentTaskId? }` to re-queue failed work
  (capped at 10 per request; the executor's atomic claim keeps it safe next to
  the cron worker).
- **UI**: `SystemHealthIndicator` renders nothing when healthy; otherwise a
  red/amber `AlertTriangle` with a count sits beside the notification bell.
  `SystemHealthPanel` is a sheet matching the notification panel, with a
  per-issue "Details for your admin" disclosure and a **Copy report** button
  producing plain text to paste into chat or an issue. Dismissals are
  local-only (`localStorage`, 7-day TTL) and keyed so a *newer* occurrence
  resurfaces — the only real way to clear an issue is to fix its cause.
- **No new tables, no migration.**

Related fixes in the same area:

- `agent_failed` notifications now carry the *diagnosis* rather than the raw
  provider string, and link to `/agents`.
- The agent scan windows widened from 30 minutes to 12 hours (with matching
  dedup windows), so a failure that happened while the user was away is still
  surfaced when they come back.
- `scanBackgroundHealth` emits `system` notifications for blocking problems that
  produce no error row at all, deduped per `kind:code` every 6 hours.
- `/api/cron/process-notifications` was missing from `vercel.json` and is now
  scheduled every 15 minutes — without it the scan only ever ran client-side
  while the app was open.

## Share to Brain Portal (Web Share Target)

Brain Portal registers as an OS share target, so a link or a block of text can
be sent to it from any app's share sheet instead of being copied, pasted, and
lost. Primary target is Android Chrome (installed PWA); the same entry point
works for iOS Shortcuts, desktop bookmarklets, and external agents.

- **Manifest** (`src/app/manifest.ts`): `share_target` with `method: "GET"` →
  `/share`. GET on purpose — a GET target is a plain navigation to a normal
  page, so it needs no service-worker interception and no POST-redirect dance.
  The trade-off is that **files cannot ride along**; file sharing would require
  a POST target and is not wired up. A `shortcuts` entry also exposes "Save
  something" from the app's launcher icon.
- **Payload normalization** (`src/lib/share/parse.ts`): pure and unit-tested,
  because Android apps disagree about which field carries the link — Chrome
  fills `url`, Twitter/Reddit bury it inside `text`, some sheets send the bare
  URL and nothing else. `parseSharedPayload` picks the URL out of whichever
  field has it, promotes a first line to a title only when that leaves a real
  body behind, and never stores the same string twice. Parsing is idempotent, so
  the page's parse and the API's re-parse agree (there is a test for exactly
  that round trip).
- **Page** (`src/app/share/page.tsx` + `src/components/share/share-capture-form.tsx`):
  a focused card rendered outside the dashboard layout. Destination defaults to
  **Capture**; Note and Task are one tap away. 56px touch targets, Cmd/Ctrl+Enter
  to save.
- **API** (`POST /api/share`): `{ url?, text?, title?, target?, projectId?,
  tags?, comment? }`. Authenticates by session cookie **or** an
  `Authorization: Bearer bp_mcp_...` MCP key (scope-checked per destination:
  `captures:write` / `notes:write` / `tasks:write`) — which is what makes an iOS
  Shortcut or an external automation a first-class caller. Shared links are
  enqueued for `link-scrape-and-embed` so the page's contents become
  semantically searchable, not just its URL.
- **Middleware**: the login redirect now preserves the query string, so a share
  payload survives being bounced through auth.

## Semantic Highlights (highlight-to-instruct)

Highlighting a passage in a note is an *instruction*, not decoration. The colour
says what the user wants done with that passage, and every LLM that later reads
the note is handed the same meanings — so a review responds to the markup
without the user writing a sentence of instruction.

| Colour | Intent | Means |
|--------|--------|-------|
| Green | `approve` | Keep as is — don't touch it |
| Yellow | `edit` | Rework this |
| Blue | `expand` | Say more here |
| Purple | `condense` | Too long, tighten it |
| Red | `cut` | Remove this / I disagree |
| Orange | `verify` | Fact-check this |
| Pink | `question` | I don't follow — explain it |

- **Vocabulary** (`src/lib/annotations/intents.ts`): the single source of truth —
  each intent carries a user-facing `meaning`, the `directive` handed to the
  model, a swatch, and a shortcut (`Mod-Alt-1`…`7`, `Mod-Alt-0` clears). Pure, so
  the editor, the sanitizer and the server prompt builders all share it.
- **Mark** (`src/components/editor/extensions/annotation.ts`): renders
  `<mark data-intent="expand" class="bp-annotation bp-annotation-expand">`. Both
  carriers are deliberate — the data attribute is what the prompt builder reads,
  the class is what survives `ALLOW_DATA_ATTR: false`, so a shared or exported
  view never loses the colour. `data-note` holds an optional per-highlight
  comment. The mark is `inclusive: false` so typing at a highlight's edge doesn't
  silently extend it.
- **UI** (`src/components/editor/annotation-menu.tsx`): a toolbar dropdown that
  spells out what each colour means (the discoverable path, works on mobile) and
  a selection bubble menu of swatches (the fast path). Both label by meaning, not
  by colour.
- **Reading them back** (`src/lib/annotations/extract.ts`, pure and unit-tested):
  `extractAnnotations` parses the marks out of note HTML with regex — it runs
  server-side where there is no DOM — merging marks the editor split, ignoring
  plain `<mark>`s that carry no meaning. `formatAnnotationsForPrompt` renders the
  prompt block, explaining **only the intents actually used** and telling the
  model that the markings outrank the general instructions.
- **Why HTML, not `content_plain`**: `content_plain` has every tag stripped, so by
  the time a note reaches a prompt the highlights are gone. Annotations are always
  read from `notes.content`, and fetched *independently* of the source body — they
  still apply when the body is already in the prompt as the task description.
- **Wired into**: the agent executor (an `<annotations>` block in both the initial
  and revision prompts — `annotations` is in `PROMPT_STRUCTURAL_TAGS` so injected
  content can't forge one), note analysis (`src/lib/analysis/analyzer.ts`, where
  markings steer findings vs. open questions vs. action items), the **item chat
  context** (`src/lib/chat/item-context.ts`, read from the raw body because
  `content_plain` has already stripped the markup — see *Asking About an Item*),
  and markdown export (`==[expand] text==` — markdown has no colour, so the
  intent is written out).
- **No new tables, no migration.** Highlights live in the note HTML.

## Insight Quality Pipeline

Insight generation runs a quality wrapper before anything is persisted, so the
engine stops re-deriving the same idea and starts learning the user's taste.

- **Pure core** (`src/lib/ai/insight-quality.ts`): `dedupeInsights` (cosine
  similarity ≥ threshold → suppress), `applyDiversityBudget` (cap per type),
  `computeTypeFeedbackBias` + `rankInsights` (bias ranking by up/down history).
  Vector math lives in `src/lib/ai/vector.ts` (client-free, unit-testable).
- **Wiring** (`POST /api/insights/generate`): embeds each candidate, dedups it
  against recent stored insight embeddings (kept in `insights.metadata.embedding`)
  and against the batch, applies the diversity budget, then ranks by feedback.
- **Feedback loop**: `PUT /api/insights` accepts `upvote` / `downvote` /
  `clear_feedback`; the `insights.feedback` column feeds ranking, and the list
  endpoint sinks downvoted / floats upvoted insights.
- **Migration**: `npx tsx scripts/migrate-add-insight-quality.ts` (or
  `npm run migrate:insight-quality`).

## Entity / Knowledge Layer

A canonical entity graph beneath the note graph — so the app reasons about the
*entity*, not the string (e.g. "Northwind" fragmented across many notes becomes
one node with many mentions).

- **Tables**: `entities` (canonical people/orgs/places/projects/inputs),
  `entity_aliases` (surface variants), `entity_mentions` (timeline source rows),
  `entity_edges` (typed relationships: `supplies`, `funds`, `depends_on`,
  `blocks`, `located_in`, `works_with`, `same_as`, `part_of`, `related`).
- **Resolution** (`src/lib/entities/resolve.ts`): pure `normalizeEntityKey`
  (suffix-stripping + alphanumeric key collapses "Northwind Farms"→"Northwind" and
  "FieldTechAI"→"Field tech ai"), `resolveEntity`, `dedupeExtractedEntities`,
  `buildCoOccurrencePairs`. Unit-tested.
- **Extraction & store** (`src/lib/entities/extractor.ts`, `store.ts`): LLM
  extraction + idempotent ingestion (upsert entity → record mention → build
  co-occurrence edges). Re-ingesting a source never double-counts.
- **API**: `GET /api/entities` (list, filter by type/search), `GET
  /api/entities/[id]` (entity + mention timeline + typed-edge neighbors), `POST
  /api/entities/extract` (run over recent notes).
- **Migration**: `npx tsx scripts/migrate-add-entity-layer.ts` (or
  `npm run migrate:entity-layer`).

## CRM Layer (Phase 0)

A contact layer built **on** the entity graph rather than beside it, so contacts
are populated by notes the user already wrote instead of by data entry. Design
and reasoning: `docs/plans/2026-09-13-crm-phase-0-design.md`.

- **Tables**: `contact_channels` (how to reach an entity, and the inbound
  resolver — UNIQUE per user/kind/value, so one address maps to exactly one
  contact), `interactions` (a *touch*, as opposed to an `entity_mention`, which
  is only a reference in something the user wrote).
- **Ventures, products, projects** (`src/lib/crm/structure.ts`): a venture is an
  `org` entity with `metadata.is_venture`; a product is a `product` entity held
  by a swappable `part_of` edge; a project stays in the `projects` table with a
  `venture_id` column. One interface over two storages, so callers never branch.
- **History never moves with the product.** `interactions.venture_id` is a
  snapshot written at insert time and never resolved by walking the current
  edge. Moving a product between ventures must not rewrite the venture that past
  touches, revenue and compliance context belong to. There is a named test.
- **Merge gate** (`assessMerge` in `src/lib/entities/resolve.ts`):
  `normalizeEntityKey` strips business suffixes, so "Northwind Farms",
  "Northwind Holdings" and "Northwind & Sons" collapse to one key and collide
  irreversibly under `UNIQUE(user_id, normalized_key)`. Rules 1-4 reproduce the
  previous behavior exactly; rule 5 catches the manufactured match and creates a
  flagged row instead of fusing. `metadata.name_locked` stops an offhand note
  renaming an entity whose name is on an invoice.
- **Acting on the queue** (`src/lib/crm/merge.ts`): `mergeEntities` moves
  mentions, touches, channels and edges, records the loser's name as an alias so
  the merge leaves a trace, and never touches `interactions.venture_id`.
  `resolveContact` names or merges an unresolved event capture.
- **Compartments** are advisory in Phase 0: stored, displayed, filterable,
  nothing blocked. Enforcement lands with intake in Phase 1.
- **Pure, unit-tested cores**: `channels.ts` (normalization; plus-tags are
  deliberately preserved), `dedup.ts` (interaction natural key, bucketed by day),
  `metadata.ts` (conventions whose defaults all avoid a backfill).
- **Surfaces**: `/crm` (`?tab=unresolved` opens the review tab directly, so the
  dashboard can link at a decision rather than at the page containing it),
  `/crm/[entityId]`, `/crm/ventures`, `/crm/ventures/[id]`; `/api/crm/*`; the
  dashboard's People band and the Contacts entry in both menus (see
  *Dashboard* and *Navigation*); and 17 MCP tools.
- **Roles** attach a contact to a venture (`setContactRole`, and
  `POST /api/crm/contacts/[id]/roles`). A contact may hold several roles at
  several ventures — that is the point of one Rolodex across seven businesses.
  Only these deliberate role edges count toward a venture's contact total;
  `related` edges are written automatically by co-occurrence and counting them
  would report every co-mentioned entity as a contact.
- **Seeding is optional and ships empty.** `seedVentures` reads
  `ventures.seed.json` from the project root (gitignored; copy
  `ventures.seed.example.json`) and does nothing when it is absent. It used to
  hold a hardcoded list of the author's own businesses, which every clone of
  the repository would then create in a stranger's database.
- **Migration**: `npm run migrate:crm-phase-0`, then optionally
  `npm run seed:ventures`. Run `npm run audit:merge-candidates` first — it is
  read-only and reports how many existing pairs the gate will flag.

### Automatic contacts and touch points

The Rolodex fills itself from what the user writes. The sweeper queues
`extract-interactions` for each changed note and capture; the job
(`src/lib/crm/auto-extract.ts`) makes **one** LLM call (`extractKnowledge`)
returning entities *and* touches.

- **New contacts**: extracted people and orgs go through
  `ingestExtractedEntities`, i.e. the same merge gate as every other path. A
  person or org entity is a contact, so there is no separate "create contact"
  step. Ambiguous matches land in the review queue as merge candidates.
- **Touch points**: a touch is something that *happened* between the author and
  a person/org (met, called, emailed, messaged, saw at an event). Mentions,
  intentions ("I should call Dana") and plans are not touches. The rules are in
  `normalizeTouches` (`src/lib/crm/touches.ts`, pure, unit-tested): only
  person/org entities, future-dated = plan = dropped, bad dates fall back to
  the source's day, one touch per contact per source.
- **Dedup**: stored with `externalId = auto:<entityId>:<day>`, so the key is
  `{channel}:auto:{entity}:{day}`. Four captures about one meeting are one
  touch, and a re-edited note does not add a row because the model reworded its
  summary. Rows carry `metadata.extracted = true`.
- **The day** is a daily note's own date, else the source's timestamp in the
  user's `notification_preferences.timezone` (`localDay`), so an evening note
  is not filed under tomorrow.
- **What is read**: the user's own words however they arrived (typed, MCP key,
  import). Not agent or skill output (it names companies the user never spoke
  to), not generated notes (`weekly`, `insight`, `monthly_journal`, which would
  double-count touches), not link captures.
- A failed model call throws so the queue retries; `extractEntities` (the
  manual `POST /api/entities/extract` path) still swallows errors.

### Editing contacts and first names

Contacts are born from notes, usually as a first name, so a person has to be
able to finish them and the extractor has to tell two Justins apart. Code:
`src/lib/crm/edit.ts`, `resolveFirstName` in `src/lib/entities/store.ts`,
`matchFirstName` in `src/lib/entities/resolve.ts` (pure, unit-tested),
`PATCH /api/crm/contacts/[id]`, `POST /api/crm/contacts/[id]/resolve`.

- **Edit** (contact page → Edit, MCP `update_contact`): name, type, `about`
  (`metadata.about`). A rename keeps the old name as an alias, so notes that
  say "Justin" still find "Justin Smith", and sets `name_locked`. A name
  another contact holds is a 409 naming it. Email/phone stay channels.
- **A bare first name** for a person goes through `resolveFirstName` before
  key resolution: one known person by that first name (own name, first word,
  or alias) → attach to them; several → a placeholder (`resolution:
  unresolved`, `metadata.ambiguous`) holds that one mention and asks **"Which
  Justin did you mean?"** on its page, in *Needs review* and in the
  dashboard's contacts-to-sort count. It is keyed `justin@note:<id>`
  (`scopedMentionKey`), so a re-read reuses it, and the answer is stored as an
  alias under that key, so the same note is never asked twice and other
  notes are not affected. Answering never aliases the bare name to one person.
- **A full name beside a first-name-only contact** ("Justin Lee" while
  "Justin" exists) is flagged as a possible duplicate, never fused. *Same
  person* (`decideMergeCandidate`) keeps the fuller name; *Different people*
  clears the flag.
- The web app can now act on the review queue (`/resolve`: `merge`,
  `confirm`, `same`, `different`); before, only MCP could. *Needs review* also
  lists possible duplicates, not only unresolved captures.

### "Not a contact" → a tag

The extractor files anything that reads like a person or org, and some of it
is neither (a market, a product, a team). On the contact page, **Not a
contact** turns it into a tag. Code: `src/lib/crm/not-contact.ts`,
`POST/DELETE /api/crm/contacts/[id]/not-contact`, `not-contact-dialog.tsx`.

- **The row is kept and hidden, not deleted** (`metadata.not_contact = { tag,
  at }`). Deleted, the next note naming it would re-create it. Kept, the name
  still resolves to it and ingestion tags that note instead: no touch, no
  co-occurrence edge, no merge-gate flag. The mention is still recorded, so
  **Restore** (Contacts → *Not contacts*, the page banner, or the toast's Undo)
  is lossless. Tags it added stay.
- **Tags**: notes through `tags`/`note_tags`, captures through their own
  `tags` list, each at most once.
- **Every contact query excludes it**: `isNotContact` where filtering happens
  in TypeScript, `stillAContactSql(alias?)` in SQL (list, pulse, review queue,
  merge candidates, first-name candidates, Operations people/intake/
  counterparty match, MCP `search_contacts`/`list_review_queue`). A new
  contact query must do the same.
- **Refused** for a venture, or for anything with contact details or a venture
  role: an address must resolve to a visible contact, and a role says it is one.

**Not in Phase 0**: deals and pipelines, intake (BCC dropbox, calendar, contact
scraping), compliance enforcement, and semantic search over interaction bodies
(the `embeddings` CHECK permits only `note`, `capture`, `task_candidate`).

## Skills Architecture

A modular, registry-driven capability system that allows agent behaviors to be invoked uniformly by heartbeat, agents, users, or API. Skills wrap existing system capabilities into discoverable, validated, rate-limited, and fully audited units.

### Core Concepts

- **Skill Registry** (`src/lib/skills/registry.ts`): In-memory registry of skill definitions and handlers
- **Skill Executor** (`src/lib/skills/executor.ts`): Executes skills with validation, rate limiting, and audit logging
- **Built-in Skills** (`src/lib/skills/builtins.ts`): Pre-registered skills wrapping existing capabilities

### Built-in Skills

| Skill ID | Category | Description | Cost Tier |
|----------|----------|-------------|-----------|
| `send_notification` | notification | Create in-app notifications | free |
| `delegate_to_agent` | delegation | Dispatch work to AI agents | high |
| `summarize_content` | analysis | AI-powered text summarization | low |
| `find_related_notes` | analysis | Semantic search for related notes | low |
| `enqueue_processing` | processing | Add items to background queue | low |
| `generate_insights` | analysis | AI pattern/connection analysis | medium |
| `daily_digest` | content | Compile daily activity summary | low |
| `auto_triage_captures` | processing | Auto-classify & convert unprocessed captures | medium |

### Database Tables

- `skills` - Skill definitions with input schemas, versioning, rate limits
- `skill_executions` - Full audit log of every skill invocation

### API Routes

- `GET /api/skills` - List all registered skills (with optional `?category=` filter)
- `POST /api/skills/execute` - Execute a skill: `{ skill_id, params }`
- `GET /api/skills/executions` - Execution history (with optional `?skill_id=`, `?status=`, `?limit=`)

### Heartbeat Integration

Heartbeat tasks can use `action_type: "execute_skill"` with `action_params`:
```json
{
  "skill_id": "generate_insights",
  "skill_params": { "scope": "recent", "days": 7 }
}
```

### Adding New Skills

Register in `src/lib/skills/builtins.ts` or dynamically via the registry:
```typescript
import { registerSkill } from "@/lib/skills";
registerSkill(definition, handler);
```

Each skill defines: `skillId`, `inputSchema` (typed params with validation), `category`, `costTier`, `rateLimitPerHour`, and a handler function.

## MCP Server (Model Context Protocol)

A full-featured MCP server that exposes Brain Portal's capabilities to Claude Code and other MCP-compatible clients via stdio transport.

### Architecture

- `src/mcp/server.ts` - Main entry point (stdio transport, auth, registration)
- `src/mcp/auth.ts` - API key authentication (SHA-256 hashed keys, scoped to users)
- `src/mcp/db.ts` - Standalone Turso client (runs outside Next.js)
- `src/mcp/tools/` - MCP tool implementations (61 tools; `index.ts` is the single
  registration point both transports and the catalog test use)
- `src/mcp/resources/` - MCP resource providers (7 resources)
- `src/mcp/prompts/` - MCP prompt templates (4 prompts)

### Tools (61 total)

The 9 Operations tools are listed under *Operations Control Center*; the 4
sharing tools (`share_note`, `unshare_note`, `list_note_shares`,
`list_shared_notes`) under *Sharing Notes*.
The 7 whiteboard tools (`list_whiteboards`, `get_whiteboard`,
`add_whiteboard_items`, `update_whiteboard_items`, `delete_whiteboard_items`,
`organize_whiteboard`, `convert_whiteboard_items`) under *Whiteboards*. The 2 template tools (`list_templates`,
`create_note_from_template`) under *Templates*.

| Tool | Description |
|------|-------------|
| `list_notes` | List notes with filtering by project, type, search |
| `get_note` | Get note with full content, tags, connections (also notes shared with this account) |
| `create_note` | Create a new note |
| `update_note` | Update note title, content, metadata |
| `delete_note` | Delete a note |
| `list_tasks` | List tasks with status/priority/date filtering |
| `create_task` | Create a task with priority and due date |
| `update_task` | Update task status, priority, content |
| `delete_task` | Delete a task |
| `list_projects` | List projects with note/task counts |
| `get_project` | Project details with stats, notes, tasks |
| `create_project` | Create a new project |
| `update_project` | Update project name, status, color |
| `list_captures` | List captures by type |
| `create_capture` | Quick capture a thought/idea/reference |
| `semantic_search` | AI-powered similarity search via embeddings |
| `generate_insights` | Generate AI insights from notes/captures |
| `delegate_to_agent` | Queue background work for the configured runtime (lands in `/review`) |
| `get_agent_task` | Check agent task status and output |
| `list_agent_tasks` | List delegated agent tasks |
| `search` | Full-text search across all entity types |
| `recent_activity` | Recent activity feed |

**CRM tools (17)** — see *CRM Layer* above:

| Tool | Description |
|------|-------------|
| `search_contacts` | Search contacts across ventures; hides unresolved captures by default |
| `get_contact_brief` | Channels, venture roles, compartments, merged mention/touch timeline |
| `create_or_merge_contact` | Create a contact through the merge gate |
| `add_contact_channel` | Attach an email, phone, handle, URL or address |
| `log_interaction` | Record a real touch, idempotently |
| `list_review_queue` | Unresolved captures and possible duplicates |
| `resolve_contact` | Name an unresolved capture, or merge it away |
| `update_contact` | Full name, type or 'about'; the old name stays as an alias |
| `merge_contacts` | Fold one contact into another |
| `set_contact_role` | Attach a contact to a venture as partner, customer, etc. |
| `remove_contact_role` | Remove one role a contact holds at a venture |
| `list_ventures` | Ventures with counts, voice and compliance rules |
| `list_venture_members` | A venture's products and projects |
| `create_venture` | Create or adopt a venture |
| `create_product` | Create a product, optionally under a venture |
| `move_to_venture` | Move a product or project between ventures |
| `export_crm` | JSON or CSV export |

### Resources (8)

| URI | Description |
|-----|-------------|
| `brain://notes` | All active notes |
| `brain://notes/{noteId}` | Individual note with tags |
| `brain://projects` | All projects with stats |
| `brain://tasks` | Active tasks |
| `brain://daily` | Today's daily note and captures |
| `brain://agents` | Available AI agents |
| `brain://insights` | Recent AI insights |
| `brain://dashboard` | Dashboard summary with stats |

### Prompts (4)

| Prompt | Description |
|--------|-------------|
| `summarize_notes` | Summarize recent notes by theme |
| `weekly_review` | Generate comprehensive weekly review |
| `plan_delegation` | Plan how to delegate work to agents |
| `brain_dump` | Organize unstructured thoughts into notes/tasks/captures |

### Authentication

Two modes:
1. **API Key** (production): Set `MCP_API_KEY` env var. Keys are SHA-256 hashed in `mcp_api_keys` table.
2. **User ID** (development): Set `MCP_USER_ID` env var for trusted environments.

Generate API keys via the Settings → "AI API access" panel (preferred — supports scopes, rate limits, expiry) or via CLI: `npm run mcp:keygen -- user@example.com "Key Name"`.

### Scopes & Rate Limiting

Every tool / resource / prompt invocation is guarded by `src/mcp/guard.ts`:

1. **Scope check** — the key must hold the required scope or `*`. Denied calls do NOT consume a rate-limit token.
2. **Rate limit** — token-bucket keyed by API-key id (`src/mcp/rate-limit.ts`), refilling continuously at `rate_limit_per_minute / 60000` tokens per ms.

Canonical scopes (`MCP_SCOPES` in `src/lib/mcp/keys.ts`): `notes:read`, `notes:write`, `notes:share`, `tasks:read`, `tasks:write`, `projects:read`, `projects:write`, `captures:read`, `captures:write`, `search:read`, `ai:search`, `ai:insights`, `ai:delegate`, `resources:read`, `prompts:read`, `crm:read`, `crm:write`, `whiteboards:read`, `whiteboards:write`. `*` is wildcard. `convert_whiteboard_items` also needs `tasks:write` or `notes:write`, since it writes outside the board.

**Read-only hints**: `registerAllTools` annotates every read-only tool
`readOnlyHint: true` from the catalog (`isReadOnlyTool`: `*:read` scopes,
`ai:search`, and the two agent-task lookups). Agent hosts that gate writes
(Hermes `trust: untrusted`) rely on it; a new `*:read` tool inherits it.

**Adding a tool module**: register it in `src/mcp/tools/index.ts`. Both transports
and `tests/mcp/catalog.test.ts` derive from `TOOL_MODULES` there, so the catalog
check cannot be bypassed by a module it does not know about — which is exactly
what happened before that file existed.

### Transports

- **stdio** (`src/mcp/server.ts`, `npm run mcp:start`) — for local clients like Claude Code / Desktop.
- **HTTP** (`src/app/api/mcp/rpc/route.ts`) — Streamable-HTTP transport for remote agents. Stateless; auth via `Authorization: Bearer bp_mcp_...`. Returns JSON by default (SSE via GET).
- **HTTP with the key in the URL** (`src/app/api/mcp/rpc/[key]/route.ts`) — `POST /api/mcp/rpc/bp_mcp_...`
  (or `?key=bp_mcp_...`). Same handler (`src/app/api/mcp/rpc/handler.ts`), different credential source.
  Exists for clients that cannot attach a static header — notably the Claude.ai custom-connector form,
  which exposes only OAuth client id/secret fields. The header wins when both are present. URL-borne
  keys show up in proxy access logs, so issue a dedicated, narrowly-scoped, expiring key for them.

### Claude.ai custom connector setup

1. Settings → "AI API access" → create a key (scope it; `read_only` + `ai:search` is a sane default).
2. Claude.ai → Settings → Connectors → Add custom connector.
3. URL: `https://<your-app>/api/mcp/rpc/bp_mcp_...` — leave OAuth client id/secret blank.
   If your Claude build offers a "Request headers" field, prefer `https://<your-app>/api/mcp/rpc`
   with `Authorization: Bearer bp_mcp_...` instead and keep the key out of the URL.

The server must be publicly reachable — Claude connects from Anthropic's cloud, not the browser.
`/api/mcp/rpc` is listed in `publicRoutes` in `src/middleware.ts`, so the session-cookie guard
doesn't intercept it.

### Self-Documenting Spec

`GET /api/mcp/docs` returns the full machine-readable catalog (tools, resources, prompts, scopes, auth, rate-limit details). Drives both human and LLM discovery.

- `?format=json` (default) — catalog with JSON Schema for every tool/prompt input
- `?format=openapi` — OpenAPI 3.1 spec for the HTTP transport + key-management routes
- `?format=markdown` — human-readable docs

The spec is built from `src/lib/mcp/catalog.ts`, which is the single source of truth. `tests/mcp/catalog.test.ts` enforces that every registered tool has a catalog entry.

### Setup

```bash
# 1. Run migration to create API keys table
npm run mcp:migrate

# 2. Generate an API key
npm run mcp:keygen -- user@example.com "Claude Code"

# 3. Add to Claude Code config (~/.claude/claude_code_config.json)
```

```json
{
  "mcpServers": {
    "brain-portal": {
      "command": "npx",
      "args": ["tsx", "/path/to/brain-portal/src/mcp/server.ts"],
      "env": {
        "TURSO_DATABASE_URL": "libsql://...",
        "TURSO_AUTH_TOKEN": "...",
        "MCP_API_KEY": "bp_mcp_...",
        "OPENROUTER_API_KEY": "sk-or-..."
      }
    }
  }
}
```

### Database Tables

- `mcp_api_keys` - API key storage (hashed keys, scopes, rate limits, expiration)
- Migration: `npx tsx scripts/migrate-add-mcp-api-keys.ts`

## External Agent Integration

Brain Portal is designed to be driven ambiently by an external AI agent, so the
agent stays current on what the user is working on — the whole point of Brain
Portal is to keep a durable copy of every thought, not leave them buried inside
an LLM session.

### How the wiring works

Any MCP client (Claude.ai connectors, Claude Code, Cursor, custom agents) can
connect over the HTTP MCP transport (`/api/mcp/rpc`) with an API key. Two common
bridge patterns:

1. **In-sandbox CLI** — a small `brain` CLI (`brain search "…"`, `brain capture
   "…"`, `brain delegate copy "…"`) writes calls to a file queue; a host daemon
   polls the queue and forwards each call to this app as JSON-RPC `tools/call`
   or `resources/read`.
2. **Proxy MCP server** — a standalone MCP server registers `brain_*` tools that
   proxy to this app, giving any connected MCP client the same reach.

### Provisioning a key

```bash
npm run mcp:migrate           # once, creates mcp_api_keys
npm run mcp:keygen -- user@example.com "Agent key"
```

Scope the key to what the agent actually needs using the canonical scope list
(see *Scopes & Rate Limiting* above). A wildcard (`*`) key is convenient for a
single trusted agent driving one workspace, but prefer narrower scopes for any
key that is exposed more broadly.

### Ambient usage pattern

An integrated agent is expected to call Brain Portal ambiently while executing
any user task:

- **Before answering anything about the user's work** → `brain_search` first
  (via `semantic_search`), to ground in what the user has already captured.
- **When the user says something worth keeping** → `brain_capture` so the
  thought is persisted durably, not just parroted back in chat.
- **For multi-step specialist work** → `brain_delegate` to a background agent
  (legal, finance, hr, product, sales, marketing, etc.) so the output is
  reviewable in the web UI and the original source is preserved. Omitting the
  agent type, or passing `"auto"`, runs the generalist.
- **Session start** → `brain_dashboard` + `brain_daily` to page in what the user
  is currently working on.

Tool catalog is self-documenting at `GET /api/mcp/docs` (JSON / OpenAPI
/ markdown formats).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
