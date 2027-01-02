# Changelog

## 1.24.0 — 2027-01-03

- **Calendar view modes**: the calendar toolbar now switches between **Month / Half month / Week · 7 days / Week · 5 days / 3 days / 1 day**. Month and half-month keep the date grid (half-month splits 1–15 and 16–end into a three-week grid); week, multi-day and day views use day columns showing weekday + date, task counts and a `+` button. Multi-day tasks appear on every covered day with a `1/3`-style badge, and daily/Thino tasks captured that day appear under a “日报 / Thino” subheading. Navigation arrows, the range title and the scheduled/done summary follow the active view.
- **Completed tasks visible by default in calendar**: month, half-month, week, multi-day and day views keep showing completed tasks so you can review what got done over a month. A new **Settings → Task Loom → Calendar → Hide completed tasks in calendar** option (default off) hides them; the calendar toolbar’s “Show completed” switch reflects and toggles the same option.
- **Day-column interactions**: click a day header or column to select, double-click or click `+` to create inline, drag across day columns to create a multi-day range, drag tasks onto a column to reschedule, and right-click any task for the context menu. On phone and foldable widths the columns stack vertically and auto-scroll to the selected/today section; long task titles wrap up to two lines.
- Added pure helpers in `calendar-mode.ts` (`buildCalendarWindow`, `shiftCalendarAnchor`, titles/nav labels, range overlap and day position) plus generic grid/range-layout helpers, covered by new unit tests (110 total).

## 1.23.1 — 2027-01-02

- Allow single-day timeline labels more room (up to 240px) before truncating, so longer task names are readable directly on the timeline; labels still flip left near the right edge and truncate to 150px on narrow phone panes.

## 1.23.0 — 2027-01-02

- **Timeline redesign for clarity**: range bars now show the task title inside the bar (with date ranges on long spans) at stronger contrast in light and dark themes; single-day tasks show a coloured dot at the date plus the task title beside it instead of a lone dot. Labels flip to the left near the right edge, and clipped range edges render as a titled slice when only one day is visible.
- **Row context**: the left column now shows a second line with the scheduled date or range and duration (overdue dates highlighted). The toolbar reports tasks in view and ranged tasks, week boundaries and the today column are marked in the grid, and hovering a row highlights the full timeline row.
- **Move range bars as a whole**: dragging a range bar shifts the task while preserving its duration and grabbed offset; dropping a range task on a day cell or dragging via touch long-press also preserves the range instead of collapsing it to a single date. Edge drag handles continue to resize start/end dates.
- **Responsive cleanup**: empty 「未排期」 panels collapse on phones and unfoldables so the timeline gets the full width; single-day labels and range bars fit cleanly on phone, foldable and narrow desktop panes. Timeline task titles keep wrapping instead of truncating.
- Added pure helper `shiftDateRange` with unit tests; drag/resize/drawer regressions verified in Obsidian 1.16.2.

## 1.22.3 — 2027-01-02

- **Touch devices use the desktop's compact density**: phone and foldable controls no longer inflate to 13.5–14.5px text with 22px checkboxes and 34–42px rows. Typography, checkboxes, row heights, chips, board cards and timeline rows now follow the same compact scale as desktop, so unfolded foldables fit as much content as the desktop view.
- **Flat surfaces on touch**: removed the boxed backlog panel, bordered requirement cards and rounded board columns; rows, cards and chips use flat separators and subtle accent edges, with smaller radii and no shadows. Calendar bars and timeline bars are flat single-line chips.
- Kept comfortable touch hit areas via invisible vertical padding around the smaller row/chip action buttons.

## 1.22.2 — 2027-01-02

- **Mobile / foldable text fit**: task titles in the timeline rows and in the calendar / timeline 「未排期」 backlog no longer end with an ellipsis — they wrap so the full title is readable, and timeline rows grow to fit the wrapped name.
- The unfolded-foldable layout rules (wider backlog sidebar and wider 「项目 / 需求」 name column) now apply up to a 1100px container instead of 940px, so foldables unfolded in landscape get readable titles instead of a squeezed column.

## 1.22.1 — 2027-01-02

- Group unscheduled requirements by project in the quarter / year backlog panel, with sticky project headers and per-project counts.
- Keep the undated-completed list collapsed by default when it contains more than five tasks, so the review panel stays compact.

## 1.22.0 — 2027-01-02

- **Quarter view redesigned around planning and review**: replaced the quadrant matrix with a three-month plan (tasks overlapping each month), project progress (done / open / completion bar / unscheduled / carried-over), a dedicated carried-over section and the completed-in-quarter review. Unscheduled requirements expand in place, and their date picker prefills the quarter start (or today when inside the quarter).
- **Year view redesigned around quarterly and project outcomes**: quarterly overview cards (click one to open that quarter), a 12-month (or 6-month for H1/H2) rhythm strip (click a month to open its calendar), project progress including unscheduled backlog, completed-in-year review, open-this-period list and carried-over list. The old per-task yearly Gantt timeline was removed.
- New pure helpers in `period.ts` (`taskCoversMonth`, `carryOverTasks`, `quartersInRange`, `buildMonthStats`, `buildProjectPeriodStats`) with unit tests; both views adapt to phone, foldable and desktop widths.

## 1.21.0 — 2027-01-02

- **Cap items shown per quadrant**: each quadrant now shows at most 8 tasks by default. Overflow collapses behind a “Show N more” button; expanding scrolls inside that quadrant (max 420px / 58vh) so one busy quadrant no longer pushes the other quadrants off screen.
- Added a **Max items per quadrant** setting under Settings → Task Loom → Quadrant & review, with options 5 / 8 / 10 / 15 / unlimited. Changing the limit resets any expanded quadrant.
- The count badge still shows the full number of tasks in that quadrant, and the collapse/expand state stays while switching views or dragging cards.

## 1.20.0 — 2027-01-02

- **Drag range edges to reschedule**: hovering the left or right edge of a multi-day bar in the calendar or timeline reveals a resize handle. Drag the left edge to change the start date and the right edge to change the end date, with a live dashed preview, highlighted target days and a floating date badge; changes are written back to the original `⏳` / `📅` line on release and cancelled with `Esc`.
- Start and end dates stay ordered (dragging past the other edge clamps, shrinking to one day converts to a single `📅` task), time prefixes are preserved, and resizing a daily task's start date moves the task block to the new start day's daily note.
- Week-split range segments only show the handle for the true start or end of the range; handles are hidden in the compact dot calendar and enlarged for touch devices.

## 1.19.1 — 2027-01-02

- **Day plan touch fix**: tapping a task title — including compact 30-minute blocks — now opens the adjust-time modal instead of jumping to the note. Open the note from the `⋯` menu → “Open in note”.
- Tapping the resize handle without dragging also opens the adjust-time modal, so touch taps on a block always reach time editing; dragging the handle still resizes the block as before.
- Untimed tasks in the “Unscheduled” tray now open the adjust-time modal when tapped.
- Verified the mobile / unfolded-foldable layouts and touch flows across all views (list, board, calendar, timeline, quadrant, quarter, year, day plan drawer + live-preview editing) at 744×1061, 1061×744, 890×844 and 390×844.

## 1.19.0 — 2027-01-01

- **Date range editing**: the task time modal now edits start date, end date, start time, and end time together. Change the end date after the start date to turn a single-day task into a cross-day range (`⏳ start 📅 end`), or set the dates equal to return to a single `📅` date. Works from day plan tasks and from calendar / timeline / list / board task clicks and menus.
- Cross-day tasks support overnight time ranges such as `23:00–01:00`; duration buttons and the today / tomorrow / next Monday / same-day shortcuts update dates and times together. Moving a daily task's start date to another day moves the task block to that day's daily note.
- Cross-day tasks now appear on every day in their date range in the Day plan sidebar, with a date-range label on the block; overnight tasks render on the start day (`HH:MM–24:00`) and end day (`00:00–HH:MM`).
- **Smoother Day plan timeline drag / resize**: replaced native HTML5 drag with pointer-based interactions that move or resize the block live, snap to 15 minutes, show a floating time badge, auto-scroll near the top / bottom edges, and only write on release. Clicking without moving still opens the time modal.
- Touch devices now support long-press drag for timed and unscheduled tasks and a persistently visible resize handle, with page scrolling preserved until the long press activates.

## 1.18.1 — 2026-12-31

- Updated the plugin manifest description to include the quadrant matrix, quarter review and year timeline views.
- Clarified the quadrant marker settings help text: all four quadrant markers (`⏫`, `🔽`, `🔥`, `🧊`) are hidden from task titles.

## 1.18.0 — 2026-12-31

- Added three new views: **Quadrant** (important / urgent matrix), **Quarter** (quarter summary + quadrant matrix + quarter review), and **Year** (monthly timeline with full-year / first-half / second-half review).
- Quadrant classification: requirements count as important by default; overdue or due within the configurable urgent window (3 / 7 / 14 days, default 7) count as urgent, and undated tasks are not urgent. Drag cards between quadrants or use the `⋯` menu to classify; minimal markers `⏫` / `🔽` (important / not important) and `🔥` / `🧊` (urgent / not urgent) are written to the original line before any date markers and hidden from task titles. “Reset quadrant to automatic” removes the markers. Touch users can long-press and drag cards between quadrants.
- Quarter view navigates between previous / next / current quarter, shows summary cards (done, open, completion rate, overdue, unscheduled), a quarter quadrant for in-quarter, overdue and unscheduled requirements, and a quarter review panel grouped by project.
- Year view shows a 12-month (or 6-month half-year) horizontal timeline on wide panes and a vertical month-by-month timeline on phones / foldables, with project grouping, range bars, single-day markers and click-to-reschedule. Summary cards and review cover the full year, first half and second half.
- Review panels use `✅ YYYY-MM-DD` as the completion date and fall back to `📅` / `⏳` dates; completed requirements without either date are listed separately and excluded from period totals. The parser now reads and hides `✅` completion dates and quadrant markers.
- Period views focus on project requirements by default; choosing the `日报与 Thino` project filter includes daily / Thino tasks. Added the seven-view header layout for desktop, tablet, foldable and phone widths without horizontal overflow.
- Added README screenshots for the quadrant matrix, quarter view and year timeline, and added the **Quadrant & review** settings group with the urgent window option and marker syntax help.

## 1.17.0 — 2026-12-31

- Replaced the whole-hour timeline start / end numbers with configurable **daily active hours** in `HH:MM` format. The default is now **08:00–24:00**, so the day plan no longer opens with eight empty early-morning hours; the end time `00:00` or `0:00` is treated as midnight `24:00`.
- The timeline renders the configured active window (minute precision is preserved, e.g. `09:30–12:45`) and still expands automatically when a task starts before or ends after the active hours, so no task is hidden.
- The day plan settings validate the `HH:MM` format and enforce start earlier than end, with inline errors for invalid input. Changing the active hours (or restoring defaults) now refreshes the open day plan and main views immediately.
- Existing settings migrate automatically: the old default `0`–`24` becomes the new `08:00`–`24:00` default, while custom whole-hour ranges such as `9`–`18` are preserved as `09:00`–`18:00`.

## 1.16.0 — 2026-12-31

- Dragging on an empty time slot in the **Day plan** timeline now selects a time range instead of opening the time modal on release. The selection highlights live with a `HH:MM–HH:MM` label and snaps to 15-minute steps; dragging up or down both work, the minimum duration is 15 minutes, and dragging near the top or bottom edge auto-scrolls the timeline.
- Releasing a drag opens an inline quick-create bar right at the selection: the time range and duration are shown, the task-name input is focused, `Enter` / `✓` creates `- [ ] HH:MM–HH:MM Title` in that day's daily note, and `Esc` / `×` / clicking outside cancels without writing. The pencil button opens the full time modal prefilled with the typed title and selected start / end times.
- A plain click on an empty slot now opens the same inline quick-create bar with the configured default duration instead of jumping straight to the modal, matching the calendar's inline-create flow. Empty titles keep the bar open and do not write.
- Touch devices: tap an empty slot to open the inline bar (16px input, larger buttons); press and hold for about 0.4 seconds and drag to select a time range, with touch scrolling still working when moving before the hold completes.
- Fixed the Day plan header action buttons growing past the right edge on narrow touch panes because the shared touch icon flex-basis overrode their compact size.

## 1.15.0 — 2026-12-31

- Added a sidebar **Day plan** view with an hourly timeline for one day. Open it from the clock button in the Task Loom header, the `Task Loom day plan` ribbon icon, or the command `Task Loom: Open day plan (sidebar)`. Switch days with previous / next / Today; today's view auto-scrolls to the current time and shows a red current-time line.
- Tasks can carry a leading `HH:MM` or `HH:MM–HH:MM` time prefix (supports `-`, `–`, `—`, `~`, `～`). The day plan shows the selected day's daily-note tasks (including `Logseq & #Todo`, Thino checkboxes, and hand-written checkboxes) plus single-day project tasks due that day; untimed tasks go to a collapsible **Unscheduled** tray.
- Click any empty time slot to create a task in that day's daily note (`- [ ] HH:MM–HH:MM Title`); schedule an untimed task or edit a block through the time modal. On desktop, drag blocks to move them (15-minute snapping), drag the bottom edge to resize, and drag unscheduled tasks onto the timeline; on touch devices use the time modal. Completion and time edits write back to the original Markdown line.
- Overlapping blocks are placed in side-by-side lanes. Tasks earlier or later than the configured hour range expand the timeline automatically. Day plan edits are also available from the task menu via `Schedule time…` and `Clear time`; schedule-time on an undated project task also sets `📅` to that day.
- Added Day plan settings: timeline start hour (default 0), end hour (default 24), and default duration (15/30/45/60/90/120 minutes, default 30).
- The day plan view adapts to narrow sidebars, phones and foldables without horizontal overflow; the main header's new day-plan button fits the responsive grid at all breakpoints.

## 1.14.0 — 2026-12-31

- Calendar quick-create now supports single-day tasks. Drag within one day and release, double-click a day, or use the `+` button that appears on hover in the day cell to open the inline task-name bar for that day; `Enter` creates `- [ ] Title 📅 YYYY-MM-DD` in that day's daily note, `Esc` cancels, and the pencil opens the full modal with the date prefilled.
- Added a `新建` / `New` button to the selected-day agenda header on all layouts (including phones and foldables) that opens the create modal prefilled with that date and the default Daily plan destination.
- Updated calendar hints and tooltips to describe creating tasks on one or more days.

## 1.13.2 — 2026-12-31

- Keep the right-click task menu working in vaults that load other community plugins. The handler no longer stops when another plugin has already called `preventDefault()` on the `contextmenu` event; only an active touch long-press drag suppresses the menu.

## 1.13.1 — 2026-12-31

- Right-click anywhere on a task now opens the same action menu as the `⋯` button at the pointer, in every view: hierarchy requirement and checklist rows, board cards, calendar range bars and single-day chips, timeline rows, and unscheduled backlog rows. Deleting a task is now right-click → `Delete task…` without having to aim for the row-end button, and right-clicking never opens the preview drawer.
- The row menu still fires only once when right-clicking the `⋯` button itself, and touch long-press drags keep suppressing the context menu so dragging on phones is unaffected.

## 1.13.0 — 2026-12-31

- Added task deletion everywhere tasks appear. Every requirement, checklist item, calendar range bar, timeline row and unscheduled backlog row now has a `⋯` menu with a warning-styled `Delete task…` action; the calendar range bar and the date picker modal both expose delete directly so tasks created from the calendar can be removed from the same place.
- Deleting a requirement removes its whole indented checklist subtree in one write-back to the source note, while deleting a checklist item removes only that line and its nested children. The confirmation dialog shows the task title, source note/section and how many checklist items will be removed together; cancel leaves the note untouched.
- Added a `removeTaskBlock` writeback helper with unit tests covering nested subtrees, blank lines inside a subtree, CRLF preservation and ambiguous/stale line guards.

## 1.12.2 — 2026-12-31

- Restyle the calendar inline multi-day task bar so the whole bar reads as the input: it uses the same soft accent fill, flat 4px corners and no border or shadow as task range bars. The text field is transparent with no separate focus ring; focusing the bar adds only a subtle inner outline, and the destination label and action icons are lighter and flatter.

## 1.12.1 — 2026-12-31

- Added screenshots of the hierarchy list, requirement board, calendar, timeline, preview drawer and mobile board to the README (`assets/screenshots/`). All screenshots were captured from a synthetic demo vault and contain no real notes or personal data.
- The release workflow now extracts the matching `## <version>` section from `CHANGELOG.md` and uses it as the GitHub Release body; a missing or empty section fails the release. Release notes for all earlier versions were backfilled from the same changelog.
- Replaced example project names and personal vault paths in the README, settings help text and tests with generic examples.

## 1.12.0 — 2026-12-31

- Dragging across days in the calendar now opens an inline task-name input directly inside the selected range instead of jumping to a modal. Type the title and press `Enter` (or the check button) to create it in the start-date daily note; press `Esc` (or the cancel button) to discard the draft.
- The inline bar shows the default destination (`日常计划` / `Daily`) so the no-project default stays visible while typing. A pencil button opens the full create modal prefilled with the typed title, the selected date range, and the Daily destination, where you can switch to a project or adjust dates.
- The inline bar adapts to short ranges: the destination badge hides on narrow bars (foldables and small calendars) while the input, create, edit and cancel controls stay visible. The toolbar "New" button on phones still opens the full modal.

## 1.11.0 — 2026-12-31

- Calendar-created tasks no longer require a project. The create modal now defaults to "Daily plan", which writes the task to the start-date daily note's `### Logseq & #Todo` section (creating the note from the daily template or skeleton if needed). Linking a project is an explicit second option, and the project picker only appears when it is selected.
- Reworked the multi-day create flow to make the action clearer: dragging shows a dashed `+ New multi-day task` draft bar directly across the selected days and a high-contrast hint with the date range and day count; the modal has a calendar-plus header, an accent range/day card, a two-option destination switch, and a `Create multi-day task` submit button when the range spans multiple days.
- Daily plans use the same `⏳ start` / `📅 end` markers as project tasks, so range bars, agenda entries, board bucketing and timeline placement work without the task belonging to a project.

## 1.10.0 — 2026-12-31

- Drag across days in the calendar to create a task for a range of dates. Releasing the mouse opens a quick-create modal with the start and end dates prefilled; edit the dates, pick a project, enter a title, and Task Loom writes `- [ ] Title ⏳ start 📅 end` (or `📅 date` for a single day) into the project home note.
- The calendar toolbar now has a `New` button for creating a task on the selected day, including on phones and foldables where selecting dates is done by tapping. The modal also lets you adjust both dates, so multi-day tasks can still be created without a mouse.
- Multi-day requirements now render as continuous range bars across the month grid instead of appearing only on their end date. Ranges that cross a week boundary are split per week, overlapping ranges are assigned to separate lanes, and the selected-day agenda lists every range that covers the chosen date.
- Range bars adapt to compact phone/foldable layouts as thin spans, and clicking a bar opens its date picker. No horizontal overflow at 390px.

## 1.9.0 — 2026-12-31

- The preview drawer editor now uses Obsidian's native Markdown editor in Live Preview mode instead of a plain source textarea. Headings, lists, checkboxes and links render while editing; clicking a line reveals its Markdown source.
- Added a Live preview / Source toggle in the drawer edit bar. The caret still lands on the clicked task line, and the embedded editor scrolls long notes to that task.
- `Cmd/Ctrl+S` saves immediately; "Done", `Esc`, closing the drawer, switching tasks and opening another note all save the note first. Obsidian's normal autosave remains active while editing.
- Hidden frontmatter properties in the embedded editor keep the drawer focused on the note content. Suggestion/link popups and context menus no longer close the drawer while editing.
- Mobile and foldable layouts show the full-width editor with 16px text, a fixed edit bar and bottom safe-area padding; the footer controls fit down to 320px without horizontal overflow.

## 1.8.1 — 2026-12-30

- Flattened the interface across all four views. Removed the outer rounded cards around list sections, the column boxes in the board, the timeline frame and the backlog panel; replaced them with hairline dividers, soft hover states and borderless date chips.
- Header controls are quieter: the project filter and view tabs are text-first without container borders, and the brand icon no longer sits in a filled square.
- In the desktop hierarchy list, per-row "＋ 排期" and "⋯" actions stay hidden until the row is hovered or focused; touch devices keep them visible at all times.
- Board cards use a soft surface fill without hard borders, timeline markers are plain dots instead of boxed chips, and calendar grid lines are softened.

## 1.8.0 — 2026-12-30

- The preview drawer can now edit the open note in place: click the pencil button in the drawer header (or the task `⋯` menu's "编辑任务") to switch to a Markdown source editor. The caret lands on the task line that was clicked; `Tab` / `Shift+Tab` indent or outdent the selected lines by two spaces for nested checklists; `Cmd/Ctrl+S`, the check button, or the Save button writes the note back.
- Saving uses `vault.process` with a conflict check: if the note changed elsewhere while editing, the save is refused with a notice and the draft is kept. Closing, switching tasks, or opening another note with unsaved changes asks before discarding.
- After saving, Task Loom rebuilds its task data and re-renders the preview from the saved file. The editor keeps the same drawer shell on desktop and mobile (full width on narrow screens, save bar above the system safe area).
- Includes everything from 1.7.1: the drawer closes when focus leaves (unless pinned) and the pin button keeps it open.

## 1.7.1 — 2026-12-30

- The preview drawer now closes when it loses focus (clicking elsewhere in Obsidian or moving keyboard focus outside the panel). Clicking another task or project title still switches the preview directly.
- Added a pin button in the drawer header: when pinned, clicking outside keeps the drawer open and only the close button (`×`) closes it. Closing the drawer resets the pin so the next preview starts unpinned.
- Escape closes the drawer only when it is unpinned; pinned previews stay open until `×` is clicked.

## 1.7.0 — 2026-12-30

- Added the "Daily notes & Thino" integration. Task Loom now reads hand-written `- [ ]` tasks from daily notes and checkboxes nested under Thino `- HH:mm` memos, grouping them under "日报与 Thino" by date in the hierarchy view.
- Generated sections (`gh-digest`, `hf-digest`, `chip-digest`, `english-digest`, `ai-news`, `agent-digest`, `agent-daily-todo`) are always skipped so digest checklists and session logs never flood tasks. The lookback defaults to 30 days and can be set to 7 / 14 / 90 days or all daily notes.
- Calendar day agendas now list tasks captured in that day's daily note or Thino memo below scheduled requirements, and mark those dates with a subtle dot. Daily/Thino tasks can be checked, scheduled, dragged, and previewed in the drawer with writes going back to the original line.
- Added Quick Capture (`+` in the header or the command palette): write a Thino memo in today's daily note (optionally with a nested checkbox task), add a task under `### Logseq & #Todo`, or add a requirement to the task section of a project home note.
- Added settings for enabling the daily/Thino source, overriding the daily folder (defaults to Obsidian's core Daily notes folder), choosing the date range, and toggling Thino vs daily #Todo/hand-written checkboxes.
- Updated the phone header so Quick Capture sits inline with the filter, completed toggle, and refresh buttons; added mobile styles for the Quick Capture modal and the calendar's captured-task agenda.

## 1.6.2 — 2026-12-30

- Opening the preview drawer no longer dims or re-renders the task list on the left. The drawer is a plain right-side panel with no backdrop; the left list stays interactive so another task can be clicked to switch the preview directly.
- Scrolling to the clicked task now only scrolls the drawer body instead of calling `scrollIntoView`, so the left list's scroll position never jumps.
- The drawer layer stays mounted outside the re-rendered view content, and unchanged task data no longer triggers redundant view renders.

## 1.6.1 — 2026-12-29

- Fixed unfolded foldables running in Obsidian tablet mode: the global `.is-tablet` button padding is reset for Task Loom controls, so checkboxes stay square, date chips stay compact, and card/row titles, toolbar switches, and action buttons are no longer inflated or squeezed.
- Unfolded foldables and tablets (761–940px) now keep the unscheduled backlog beside the calendar and timeline instead of stacking it above, with a wider backlog sidebar (230–300px) and a wider timeline name column; single-line ellipsis avoids clipped wrapped titles in the backlog.
- The board switches to vertically grouped status sections at ≤940px (previously ≤860px), so unfolded foldables use the full width instead of a cramped horizontal kanban.
- Timeline rows and the calendar stack only at ≤760px; 761–940px keeps inline timeline rows and side-by-side calendar/backlog layouts.

## 1.6.0 — 2026-12-29

- Reworked the phone layout into a compact, flat mobile-native design: the header drops the duplicate brand row, puts the four-view segmented switch on the first row, and keeps project filter, completed toggle, and refresh on the second row.
- Board sections on phones are now flat groups with sticky headers; empty buckets are hidden and their jump chips are dimmed. The status jump strip is quieter and automatically scrolls the active bucket into view.
- Board tasks on phones are now compact two-line rows: checkbox and title on top, project/section meta inline with the date chip below, hairline separators instead of nested bordered cards. Completed buckets show their hint message again.
- The hierarchy list on phones is now a flat list with the `⋯` menu beside the title, date chips below the title, and hairline separators instead of card shadows.
- Added bottom safe-area spacing for Obsidian's floating mobile navbar (`--navbar-height` / `--navbar-bottom-offset`, minimum 72px on mobile), so the last task is no longer hidden behind the navbar.
- Enlarged the touch hit area of the `⋯` buttons on cards and list rows.

## 1.5.0 — 2026-12-29

- Added touch long-press drag for phones, foldables, and tablets: hold a task for about 0.4 seconds, then drag backlog rows, calendar agenda chips, board cards, or timeline rows to a date or board column; completion and `📅` dates write back to the original Markdown line.
- Added a floating drag card with the task title and destination hint, drop-target highlighting, edge auto-scroll inside scrollable views, haptic feedback, and click suppression so a long press does not open the task preview.
- Releasing after a long press without moving leaves the task unchanged, and moving the finger before the hold threshold still scrolls normally.
- Added a "Touch interaction → Long-press drag to move tasks" setting (default on); when disabled, the existing card menu, date picker, and timeline day-cell tap flows remain available.
- Updated backlog and empty-board hints to reflect long-press drag on touch devices.

## 1.4.0 — 2026-12-29

- Replaced the right-sidebar preview with an in-view slide-over preview drawer: it overlays the Task Loom view from the right, stays wide enough to read, and leaves the user's existing right sidebar layout untouched.
- The drawer renders the note in reading mode, scrolls to and briefly highlights the clicked task, supports internal link navigation inside the preview, and updates when the note changes.
- The drawer closes via backdrop, close button, or Esc, and its header provides an "Open in new tab" action alongside close.
- Narrow panes and phones use a full-width drawer; the "Opening notes" setting (drawer preview default / new tab) and Cmd/Ctrl-click new-tab behavior stay unchanged.

## 1.3.0 — 2026-12-29

- Clicking a requirement, checklist item, or project note now previews the source note in the right-side drawer (a slide-out drawer on mobile) in preview mode, keeping the Task Loom view visible.
- The project name in the hierarchy view is now clickable; both the project name and the note icon open the same drawer preview.
- Drawer previews reuse a single right-sidebar tab and scroll to the clicked task line; Cmd/Ctrl-click still opens the note in a new main-area tab at that line.
- Added an "Opening notes" setting with "Preview in side drawer (default)" and "Open in a new tab" options, plus explicit "Preview in sidebar" / "Open in new tab" items in the task menu.

## 1.2.0 — 2026-12-29

- Rebuilt the hierarchy view as a real tree: project → heading section group → requirement → nested checklists.
- Requirements are grouped by their Markdown heading path (for example "主线 A · 模型服务底座") in document order, with the deepest heading as the branch label.
- Every tree level is collapsible: projects, section groups, requirements, and checklist items, including nested subtrees, with collapse state preserved in the workspace.
- Checklist children now render recursively with their own collapse toggles and indent guide lines instead of a flattened descendant list.

## 1.1.0 — 2026-12-29

- Rebuilt all four views around a compact, theme-native layout with container-query responsiveness.
- Timeline now keeps a grouped unscheduled sidebar next to an always-visible 4-week date grid; out-of-window tasks no longer create empty rows.
- Calendar now shares the grouped unscheduled sidebar, auto-scrolls to today's week when the pane is short, and uses a single hairline month grid.
- Board, list, and date chips were restyled to reduce visual weight; long requirement titles wrap instead of clipping.
- Added a collapsible unscheduled sidebar and an explicit "窗口外 N 条" indicator on the timeline.
- Fixed Obsidian's global button styles overriding backgrounds and centering truncated text in custom rows.
- Added phone and foldable adaptation driven by pane container queries and resize observation.
- Timeline now adapts its window to 1 / 2 / 4 weeks and switches to readable per-requirement date strips on narrow panes, falling back to a dense table in short landscape panes.
- Calendar switches to a dot grid plus selected-day agenda when its main pane is narrow, keeping the agenda visible in short panes without horizontal scrolling.
- Board uses swipeable snap columns with a bucket jump bar on compact panes; touch devices get explicit "move to" actions in the card menu instead of relying on drag and drop.
- Added larger touch targets, visible mobile date/more buttons, 16px date inputs, safe-area padding, and touch-friendly day-cell rescheduling on the timeline.
- Preserved view, filter, selected date, and backlog state across fold / unfold transitions.
- Restored calendar months in the past that contain no scheduled tasks now snap back to the current month instead of showing an unexplained empty grid.
- Calendar now shows an empty-state banner when the selected day has no scheduled requirement, with a direct "schedule to this day" action.
- Added a searchable multi-select task picker to schedule several unscheduled requirements onto the selected day at once, with a date prefill when scheduling from a backlog row.
- Backlog schedule icons are always visible, touch hints now reference the calendar icon, and the picker modal is touch-friendly with 16px search input on phones.
- Board settings: configurable "this week / later" boundary (calendar week, next 7/14/30 days) and custom labels for all seven bucket columns, with a one-click "Restore defaults" action that leaves project notes untouched.
- Custom column labels now flow through board columns, the mobile status jump bar, and card "move to" menu items.
- Phone and foldable board layout now stacks status sections vertically at ≤860px, collapses empty sections to a title row, and lays cards out in two columns when space allows; the jump bar scrolls vertically and tracks the active section.
- Fixed Obsidian's global `button` height squeezing multi-line requirement titles to 30px, which caused overlapping meta text in the hierarchy list and clipped card titles in the board.
- Fixed the mobile hierarchy-list action row extending past the card edge, and removed the duplicated overflow in the narrow list layout.
- The "Show completed" label now stays visible on phones and foldables; only panes ≤340px fall back to the unlabeled switch.
- Calendar now stacks under the backlog only on tall panes; short landscape or split panes keep the side-by-side backlog, and short panes use shorter month rows and agenda so more weeks stay visible.
- Phone backlog panels now show about two rows, and the touch hint reads "点日历安排" instead of a wrapped calendar emoji.

## 1.0.0 — 2026-12-28

- Initial release.
- Reads nested Markdown checkboxes as projects → requirements → checklists.
- Adds hierarchy list, board, calendar, and 4-week timeline views.
- Writes completion and `📅` dates back to the original line.
- Supports `⏳` / `🛫` start dates for timeline ranges.
- Ships with local-only indexing, privacy/template exclusions, Chinese/English UI, and declarative Obsidian settings.
