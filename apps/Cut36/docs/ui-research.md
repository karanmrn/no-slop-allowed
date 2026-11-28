# Cut36 UI/UX reference research

Researched 2026-11-28, ~25 min timebox. Screenshots: `docs/research/screens/`.

**How to read the numbers.** Every measurement below was eyeballed from a 1440px-wide capture (Mobbin's curated screens rendered at ~0.98 scale, or the vendor's own doc image). Treat px values as ±10%. Hex values are estimates from JPEGs, not sampled from source CSS.

**Access reality.** Mobbin was logged out the whole session, so the full library/search was not available. Its public SEO pages (`mobbin.com/explore/web/screens/<category>`) expose 60-80 real app screens each; I mined `ai-chat-ui`, `chat-bot`, `media-editor`, `share`, `loading`, `timeline-history`, `browse-discover` and the `connecting-linking` flow page. Supplemented with four public vendor pages (Suno help, Frame.io help, TikTok Creative Center, Cursor docs, Descript marketing).

**Observed** = I looked at the screenshot at full size. **Thumb** = seen only in a 3x3 contact sheet (~470px wide), so layout is reliable but px values are not. **GK** = from general knowledge, not observed this session.

---

## 1. Empty / new project (centered composer)

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| Claude home | mobbin.com/explore/web/screens/chat-bot | `screens/01-empty--claude.jpg` | Observed |
| ChatGPT composer with attachment | mobbin.com/explore/web/screens/ai-chat-ui | `screens/02-sidebar--chatgpt.jpg` | Observed |
| Replit, Perplexity home | chat-bot category | `screens/01-empty--replit.jpg`, `screens/01-empty--perplexity.jpg` | Thumb |

What makes it work:
- **One object on the page.** Claude: a 40px greeting line, then a 628px-wide composer, then one row of chips. Nothing else in a 1150px-wide main area. The composer's vertical centre sits at ~44% of viewport height, not 50% (optically centred).
- **Composer anatomy (Claude):** 628 x 116px, radius ~18px, 1px hairline border plus a very soft shadow, white on an off-white page. Placeholder 16px at top-left with 16px padding. Bottom row: left cluster of three 30px bordered square buttons (radius 8) - `+`, a settings/tools slider icon, and one labelled mode chip ("Research"); right cluster is a plain-text model picker and a 30px send button (radius 8, accent fill, visibly washed-out while the input is empty).
- **Attachment anatomy (ChatGPT):** the file renders *inside* the composer, above the text: a 300 x 52px white card, radius 12, a 36px coloured icon tile, 14px semibold filename, 13px grey type line, and a 16px black circular `x` overlapping the top-right corner. Composer itself is 695px wide, radius ~26, grey fill `#F4F4F4`, no border. Three ghost icons bottom-left, one 30px black circular send button bottom-right.
- **Suggestions are chips, not cards:** 30px high, radius 8, 1px border, icon + 14px label, 8px gap, centred 14px under the composer.
- **Buttons stay minimal** because every secondary capability hides behind `+` or one tools icon. Only send is filled.

**Replicate for Cut36**
- Main area: composer centred horizontally, its centre at 44% viewport height. Above it a single 28px/600 line: "What are we cutting?" No logo hero, no feature grid.
- Composer: `max-width: 680px; min-height: 112px; border-radius: 20px; background: var(--bg-2); border: 1px solid var(--border); padding: 14px 14px 10px 16px`. Focus: border goes to `var(--border-strong)`, no glow ring.
- Placeholder: "Drop clips and describe the edit..." (15px, `--text-3`).
- Bottom row left: 32px circle `+` (attach files; also the whole composer is a drop target) and a 32px circle "plug" icon (connectors popover, section 8). Nothing else. Right: 32px filled circle send, arrow-up icon; disabled = 30% opacity until there is text or a clip.
- Attached clips render inside the composer above the text as 64 x 114px (9:16) thumbnails, radius 10, duration badge bottom-left in mono 10px, a 16px `x` on the top-right corner. A non-video file uses the ChatGPT card form (icon tile + name + type).
- Connected tools show as a quiet 12px row under the composer: `Blender · FFmpeg · fal · Browser` with a 6px status dot each. Not chips, not buttons.
- Chips row (max 4): "Make it look like a trending reel", "Cut to the beat", "Add captions", "Product teaser". Clicking fills the composer; it does not send.
- Enter sends, Shift+Enter newline. Dragging a file anywhere over the window shows a full-main-area dashed drop overlay.

## 2. Left sidebar (projects, recents, collapsed state)

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| ChatGPT | ai-chat-ui category | `screens/02-sidebar--chatgpt.jpg` | Observed |
| Grok (projects + history + project sub-panel) | ai-chat-ui category | `screens/02-sidebar-projects--grok.jpg` | Observed |
| Claude (expanded and 44px icon rail) | chat-bot / ai-chat-ui | `screens/01-empty--claude.jpg`, `screens/04-split-view--claude-artifact.jpg` | Observed |
| Manus (task rows with preview line + time) | chat-bot category | `screens/03-agent-activity--manus.jpg` | Observed |

What makes it work:
- **Width 240-268px**, background one step off the main surface, no visible divider line in ChatGPT (tone change only); Claude and Grok use a 1px hairline.
- **Top row is three icons** (ChatGPT): collapse toggle left; search and new-chat (pencil) right. No big "New chat" button.
- **Rows:** 34px high, 14px text, radius 8, 8px horizontal inset. Active row = filled tint, and the `...` menu appears only on the active/hovered row.
- **Grouping:** tiny section labels ("Projects", "Today"; 12px semibold). Grok makes sections collapsible with a caret and puts date sub-labels ("Today", "Earlier") in 11px grey with a hairline running to the right edge. "+ New Project" is a muted row inside the Projects section, not a button.
- **Manus rows** are two-line: 28px round icon, title 14px semibold truncated, a 12px grey last-message preview, time right-aligned. Good when each row is a long-running job.
- **Collapsed:** Claude keeps a 44px rail with the same icons in the same order and the avatar pinned at the bottom.

**Replicate for Cut36**
- Width 248px expanded, 52px collapsed rail. `background: var(--bg-1)`; 1px right border `var(--border)`.
- Top row (48px): wordmark left; collapse icon right. Below: one row "New edit" (pencil icon, `Cmd/Ctrl+K` hint at right in mono 11px) and one row "Search".
- Section label "Projects" (11px/600, uppercase off, `--text-3`, 20px top margin). **Each edit is a project row**: 40px high, 28 x 28px poster thumbnail (radius 6, latest render's first frame; a neutral glyph until one exists), title 13.5px/500 truncated, and at right a status glyph instead of time when active: spinning ring = rendering, dot = unread new version, nothing = idle. Hover shows `...` (Rename, Share, Duplicate, Delete).
- Shared projects get a second section "Shared with me" and a 14px overlapping avatar on the row. No folders, no nesting.
- Date sub-labels inside Projects only when there are more than 8 rows.
- Bottom: user avatar row, 44px.
- The sidebar auto-collapses to the rail when compare mode opens (section 7) and restores on exit.

## 3. Agent activity in the thread

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| Manus (tool pills, phase headers, task-progress card, live panel) | chat-bot category | `screens/03-agent-activity--manus.jpg` | Observed |
| Jasper (step timeline card, stop state) | loading category | `screens/03-agent-steps--jasper.jpg` | Observed |
| Emergent (full-width tool rows, sub-agent line) | ai-chat-ui category | `screens/03-agent-activity--emergent.jpg` | Observed |
| v0 ("Thought for 5 seconds", version card) | loading category | `screens/10-loading--v0-generating-skeleton.jpg` | Observed |
| Cursor (tool-approval card) | cursor.com/docs/mcp | `screens/08-connectors--cursor-mcp-tool-approval.jpg` | Observed |
| Base44 (plan card with one "Start building" button) | ai-chat-ui category | `screens/03-agent-activity--base44-plan-card.jpg` | Thumb |

What makes it work:
- **Three levels of detail, only one expanded at a time.** Manus: (a) phase header - 16px check-circle, bold 14px label, caret; (b) under it, tool pills - 32px high, radius 16, grey fill, small icon tile, verb in 14px ("Reading file") plus the object in mono 13px grey; (c) plain prose from the agent. Finished phases collapse to the header.
- **A single "Task progress" card** (Manus) summarises the whole run: title left, `6 / 6` counter right, rows of green check + 14px label at a 34px pitch, long labels truncated. It lives at the end of the thread directly above the composer.
- **Jasper's step card** uses a vertical line connecting 20px status circles (check = done, spinner = current); each step has a grey label and optional grey chips for its outputs; the final step's chip links to the produced artifact.
- **Emergent's tool rows** are full-width 36px bars (radius 8, grey fill), check icon + mono text + chevron-right; a sub-agent's work is one muted line beneath: "-> 3 Testing Agent messages".
- **"Thought for Ns"** (v0, Grok, Cursor): one grey 14px line with a caret. Never expanded by default.
- **The composer reflects run state:** v0 swaps send for a black "Stop" pill; Jasper swaps the placeholder to a waiting sentence and send to a stop square; Cursor shows "Waiting for approval." in the composer.
- **Approval is a card with two buttons and key hints** (Cursor): "Cancel" ghost, "Run tool" filled, shortcuts printed inside the buttons.

**Replicate for Cut36**
- Thread column max-width 720px, 24px side padding, 20px between messages.
- User message: right-aligned bubble, `--bg-3`, radius 18, padding 10px 16px, max-width 75%. Attached clips render as a row of 9:16 thumbs above the text inside the bubble.
- Director (assistant) message: no bubble, no avatar column; 15px/24px text in `--text-1`.
- **Crew step row** (the core repeating unit): 32px high, `display:flex; gap:8px; align-items:center`. 16px status glyph (spinner ring / check / red `!`), role in mono 11px uppercase `--text-3` at fixed 64px width (`SCOUT`, `DIRECTOR`, `RENDER`, `CRITIC`), then 13.5px sentence ("Found 6 reference reels"), elapsed time right-aligned in mono 11px. Click expands details inline (indented 24px, `--text-2`, 13px). Only the running step is expanded; finished steps auto-collapse after 600ms.
- **Run card** pinned above the composer while a run is active: radius 12, `--bg-2`, 1px border; header "Cutting v1" + `3 / 6`; rows = Scout, Pitch, Shot map, Render, Critic, Revision. Collapses to a single 36px line ("Rendering shot 3 of 5 · 0:42") when the user scrolls up. Disappears on completion and is replaced in-thread by the version card (below).
- **Render step** shows per-shot sub-rows, each with an engine tag (mono 10px in a 1px-border chip: `BLENDER`, `HTML`, `FFMPEG`, `FAL`) and a 2px progress line under the row.
- **Critic** output is a normal step row that expands into at most 3 bullet findings, each with a timecode chip; clicking a chip seeks the player and selects that range (section 5).
- **Version card** (from v0's version card + Claude's artifact card): 100% thread width, 64px, radius 12, 1px border; 36 x 64 poster thumb, "v2" 14px/600, sub-line "Revision after critic · 0:27" 12px `--text-3`, right-side chip "Viewing" when it is the one loaded in the right panel. Clicking loads it in the panel.
- Composer during a run: send button becomes a 32px circle with a stop square. Typing while running queues the message ("Queued - will apply after this render" 12px line above the composer).
- Tool approval (only if a connector needs it): Cursor's card - one line "Run `blender --background ...`?", ghost "Cancel", filled "Run", with `Esc` / `Enter` hints inside the buttons.

## 4. Split view: chat + live preview

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| Lovable | ai-chat-ui category | `screens/04-split-view--lovable.jpg` | Observed |
| Claude artifacts | ai-chat-ui category | `screens/04-split-view--claude-artifact.jpg` | Observed |
| v0 | loading category | `screens/10-loading--v0-generating-skeleton.jpg` | Observed |
| Manus "computer" panel | chat-bot category | `screens/03-agent-activity--manus.jpg` | Observed |
| Descript Underlord (chat docked beside a video editor; stylised marketing art, not real UI) | descript.com/underlord | `screens/04-chat-beside-video--descript-underlord-marketing.jpg` | Observed |

What makes it work:
- **Lovable:** 44px top bar; chat column ~300px (21%); preview is an inset card (radius 12, 8px margin) floating on the dark chrome, so the artifact reads as "the thing" and the chat as a tool. Top bar: project name + caret left, a centred route pill, one filled "Publish" at far right. Inline next-step chips end the last message.
- **Claude:** sidebar collapses to a 44px rail when the artifact opens; chat and artifact split ~50/50 with a 6 x 22px drag handle on the divider. Panel header (44px): a two-icon segmented toggle (preview/code) left; refresh, "Copy" split button, black "Publish", and `X` right. The artifact is also represented in the thread by a 64px card whose border turns accent-blue while it is the one open.
- **v0:** both columns are bordered rounded cards with matching tab strips ("Chat | Design", "Preview | Code") - symmetry makes the split feel intentional.
- **Manus:** the right panel has a title, a one-line "Manus is using Editor" status, and a bottom scrubber with a "live" dot and a floating "Jump to live" pill - the panel is a replayable recording of the run.

**Replicate for Cut36** (important inversion: web builders give the preview ~75% because pages are landscape; a 9:16 video needs far less width)
- Right panel fixed **520px** by default (min 420, max 640, drag handle on the divider, double-click resets). Chat takes the rest. At 1440 wide with the 248px sidebar the thread still gets ~670px.
- Panel is an inset card: `margin: 8px 8px 8px 0; border-radius: 14px; background: var(--bg-1); border: 1px solid var(--border)`.
- Panel header 44px: left = version switcher (section 7); right = three ghost icon buttons only: compare, download, and `...` (copy link, open reference source, fullscreen). Share lives in the app top bar, not here.
- The panel does not exist until the first playable thing exists (the scout's chosen reference counts). It slides in from the right over 280ms and the thread reflows in the same animation.
- Closing the panel (`X` in `...`, or `Esc` when focused) returns to full-width thread; a version card click reopens it.
- Below 1100px viewport: panel becomes a full-screen sheet opened from the version card.

## 5. Video panel + timeline with range selection and "edit this range by prompt"

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| Suno Song Editor (typed segments, select, Replace) | help.suno.com/en/articles/6141505 | `screens/05-range-edit--suno-song-editor.jpg` | Observed |
| Krea video (prompt-labelled segments on a timeline) | media-editor category | `screens/05-timeline--krea-prompt-segments.jpg` | Observed |
| Loom trim (range box, consequence text, one action) | media-editor category | `screens/05-range-select--loom-trim.jpg` | Observed |
| Runway edit (filmstrip trimmer, prompt header) | media-editor category | `screens/05-video-panel--runway.jpg` | Observed |
| VEED, Descript editors | media-editor category | `screens/05-timeline--veed.jpg`, `screens/05-timeline--descript.jpg` | Thumb |

What makes it work:
- **Suno is the closest analog to the owner's request.** The song is a row of typed segments (intro / verse / chorus / bridge), each a rounded block (radius ~6, 2px gaps) with a 10px mono uppercase label top-left and the waveform inside. Selecting a segment adds a check badge, and a **two-button floating bar appears directly under it**: a round "Quick Replace" button and a `...` menu. The left panel mirrors the selection as two time pills (`00:00.00 - 00:00.00`) beside a "Replace" button. The top bar offers "Undo All" and "Save as New Song" - edits are non-destructive and produce a new version. Help text confirms click-and-drag sets a custom range.
- **Krea puts the prompt on the timeline.** Track labels in a 130px left gutter ("Keyframes", "Text Prompts", 12px grey with icon). Prompt segments are 50px-tall filled blocks, radius 8, white 13px semibold text, with a 3 x 24px grip bar at each end; the selected one gets a 2px lighter outline. Playhead: 1px line with an 8px dot on top. Transport (rewind, play, forward) is centred in the timeline header; ruler ticks every second in 11px grey. One white primary button ("Generate Video") sits in a separate 246px action panel.
- **Loom keeps the range honest:** the selection is a 2px accent-bordered box with a 20 x 36px handle tab; under the strip, one sentence states the consequence ("89.2 seconds will be trimmed") with a reassurance line beneath, flanked by "Exit" (outline) and one filled action.
- **Runway:** filmstrip trimmer 378 x 44px with white bracket handles, everything outside the brackets dimmed with a dashed outline, and the duration shown as old struck through next to new (`10.5s` -> `6.0s`). The video's header is a model chip plus the truncated prompt - the clip is labelled by how it was made. Footer: "Cancel" outline + "Render" filled.
- All four use a dark stage for video and keep chrome to one row above and one below.

**Replicate for Cut36**
- **Stage:** video centred, 9:16, `height: min(100% - 160px, 720px)`, radius 12, pure `#000` letterbox behind it. Click toggles play. Hover reveals nothing over the picture except a centred 56px play glyph when paused.
- **Transport row** (36px, under the video): play/pause 28px left; timecode `0:04.2 / 0:27.0` mono 12px; right: mute, loop-selection toggle. No speed, no settings.
- **Timeline strip** (full panel width, 16px side padding):
  - Ruler 14px: ticks each second, labels every 5s, mono 10px `--text-3`.
  - Shot track 48px: one block per shot, width proportional to duration, 2px gap, radius 6, `background: var(--bg-3)` with the shot's filmstrip at 35% opacity. Label top-left mono 10px uppercase: `S2 · HTML`. A 2px top stripe carries the engine hue (the only place engine colours appear).
  - Playhead: 1px `--text-1` line through ruler and track, 8px dot on top; draggable.
- **Selecting (three ways, same result):**
  1. Click a shot block -> range = that shot.
  2. Click-drag anywhere on the track -> free range; edges snap to shot boundaries within 6px (hold Alt to disable).
  3. Click to set one end, Shift+click to set the other end (the owner's literal wording). Also `I` / `O` at the playhead.
- **Range visuals:** `background: var(--accent-soft)`, 1.5px `--accent` border, radius 6; 10px bracket handles on both ends (cursor `ew-resize`); everything outside dims to 45%. A mono 11px duration label sits inside the range top-right (`3.6s`).
- **The affordance (fires the moment a range exists):**
  - A floating bar anchors 8px below the range, centred on it (Suno pattern): 32px high, radius 16, `--bg-3`, shadow-2. Contents: mono `0:04.2 - 0:07.8`, then one filled pill "Edit this part", then a 24px `x`. Nothing else.
  - Simultaneously the composer gains a **range chip** at the left of its text row - `[film icon] 0:04-0:07 · Shot 2  x` (24px high, radius 6, `--accent-soft` fill, accent text) - and its placeholder becomes "What should change in 0:04-0:07?". The composer takes focus; the user can simply start typing. "Edit this part" does the same focus action for mouse users.
  - Under the composer, 3 contextual chips replace the tool row: "Change the look", "Better motion graphic", "Swap this shot". Clicking inserts the phrase and keeps the cursor in the box.
- **After send:** the user bubble shows the range chip (clicking it re-selects and seeks). On the timeline the range turns into a diagonal-stripe shimmer with the label `RE-RENDERING`; the rest of the cut stays playable. The floating bar shows a spinner + "Cancel".
- **On completion:** a new version is created, never an in-place overwrite (Suno's "Save as New Song"). The switcher gains `v3` with a 6px accent dot; toast: "v3 ready" + "Compare" action. The edited range stays outlined for 4s so the eye lands on what changed.
- `Esc` clears the range, removes the chip, restores the placeholder.

## 6. Reference picker cards with engagement metrics

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| TikTok Creative Center - Top Ads | ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en | `screens/06-reference-cards--tiktok-creative-center.jpg` | Observed |
| Krea style picker (grid + selected + detail + one CTA) | browse-discover category | `screens/06-reference-picker--krea-style-modal.jpg` | Observed |
| TikTok hashtag grid, FLORA community (dark) | browse-discover category | `screens/06-reference-grid--tiktok.jpg`, `screens/06-reference-grid--flora-dark.jpg` | Thumb |

What makes it work:
- **TikTok Creative Center card:** 282 x 420px poster, radius 12, a 64px translucent play disc centred, a bottom gradient scrim carrying two 18px bold white lines (objective, industry). **Metrics live under the poster, not on it**: three equal columns, value 18px bold over a 13px grey label ("60 Likes", "Top 79% CTR", "Low Budget"). Then one outline pill ("See analytics") and two ghost icons. Note "Top 79%" - a percentile is more legible than a raw CTR.
- **Krea picker:** 5-column grid of 128px square thumbs (radius 8) with a two-line caption (author 11px grey, title 13px semibold). The selected card gets a tinted fill and a 2px accent border. A 298px detail column on the right shows a tag chip, title, author, a 2-column sample mosaic, and exactly one primary button ("Add Style") plus one secondary ("Pin"). Selecting and committing are separate steps.

**Replicate for Cut36** (this is an inline thread card, not a page)
- "Reference pick" card in the thread: full thread width, radius 14, `--bg-2`, 1px border, 16px padding. Header line: "Scout found 4 references" 14px/600 + a muted "why these" caret.
- Body: horizontal row of up to 4 reference tiles (scroll-snap if more). Tile: 148 x 263px (9:16), radius 10, autoplay muted loop on hover, 2s poster otherwise. Bottom scrim with `@handle` 12px/600 and a one-line hook 12px `--text-2`.
- Under each tile, a 3-column metric row in TikTok's form: value 14px/600 mono, label 11px `--text-3`: `2.1M views`, `8.4% eng.`, `0:23`. One "why" line in 12px `--text-2` ("Fast 0.4s cuts, kinetic captions").
- Selection: click a tile -> 2px `--accent` ring + check badge top-right; the card footer then shows one filled button "Use this reference" (right-aligned) and a ghost "None of these" (left). Number keys 1-4 select, Enter confirms.
- After confirm: the card collapses to a single 56px row (thumb, handle, metrics inline, "Change" ghost link) and the reference loads into the right panel as the `Reference` tab.
- **Pitch pick** reuses the same card: 3 text tiles (title 15px/600, 3-line treatment, a row of engine chips showing how shots map: `BLENDER x2 · HTML x3 · FFMPEG`), same select-then-confirm footer.

## 7. Version compare (Reference / v1 / v2)

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| Frame.io Comparison Viewer | help.frame.io/en/articles/9952618-comparison-viewer | `screens/07-version-compare--frameio.jpg`, `screens/07-version-compare--frameio-modes.jpg` | Observed |
| Manus "Diff / Original / Modified" segmented control | chat-bot category | `screens/03-agent-activity--manus.jpg` | Observed |
| Pitch version history (scrubber of dots; single view, not side-by-side) | timeline-history category | `screens/07-version-compare--pitch.jpg` | Observed |
| v0 version card ("Version 1 · Latest · Viewing") | loading category | `screens/10-loading--v0-generating-skeleton.jpg` | Observed |
| Canva, Descript version lists with "Restore" | timeline-history category | `screens/07-version-history--canva.jpg`, `screens/07-version-history--descript.jpg` | Thumb |

What makes it work:
- **Frame.io:** two players edge-to-edge on pure black. Each half has a 50px header with the filename centred in 12px; the active side is full-white with a 2px accent line spanning its half, the other is at ~50% opacity. **One shared transport**: a single 3px progress line, one centred timecode, one play button. Comment markers sit as small avatar dots under the progress line. Three tiny icon toggles in the header centre switch linked / overlay-wipe / pixel-diff. Each side has an `X` to drop back to single view.
- **Manus:** a three-option segmented control (`Diff | Original | Modified`) sits on the content's top-right - switching is one click and the control itself tells you what you are looking at.
- **Pitch:** a row of ~20 evenly spaced 6px dots on a line with a draggable knob, "Last edited by ..." under the preview, and one action ("Paste as new slide"). Scrubbing versions is as cheap as scrubbing time.

**Replicate for Cut36**
- **Switcher** = segmented control at the panel header's left: track 28px high, radius 8, `--bg-3`; options `Reference`, `v1`, `v2`, ... each 12px/600 with 10px horizontal padding; active = `--bg-4` pill with `--text-1`. New unseen version carries a 6px accent dot. More than 4 versions: older ones fold into a `...` option. Keys `1`-`9` switch.
- Switching keeps the playhead time and play state (instant A/B at the same moment). Crossfade 120ms.
- **Compare** (ghost icon in the header, or `C`): panel expands to `min(64vw, 980px)`, sidebar collapses to its rail, thread shrinks to >= 380px. Two players side by side, 12px gap; each has a small switcher-style label above it that is itself a dropdown (pick which version is on that side). Default pair: previous vs latest; `Reference` available on either side.
- One shared transport and one shared timeline under both. Audio follows the side whose label has the 2px accent underline; click a side to move it.
- The timeline in compare mode shows the right-hand version's shots; ranges that differ between the two versions get a 2px accent underline on the ruler (cheap "what changed").
- Exit with `Esc` or the same icon; layout animates back.
- No wipe/overlay or pixel-diff modes: shots differ in content, not grade, so side-by-side is the only useful mode at hackathon scope.

## 8. Connectors / MCP attach UI

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| Cursor MCP tool call + approval | cursor.com/docs/mcp | `screens/08-connectors--cursor-mcp-tool-approval.jpg` | Observed |
| v0 Project Settings -> Integrations (rows with Connect / Connected) + success toast | connecting-linking flow | `screens/08-connectors--v0-integrations-drawer.jpg`, `screens/08-connectors--contact-sheet-v0-notion.jpg` | Thumb |
| Notion "My connections" + "Discover new connections" cards | connecting-linking flow | `screens/08-connectors--notion-connections.jpg` | Thumb |
| Lovable inline "Connect Supabase" chip in the thread | ai-chat-ui category | `screens/04-split-view--lovable.jpg` | Observed |
| ChatGPT / Claude composer tools menu with per-connector toggles; Cursor MCP settings list; Raycast store | - | - | GK, not observed |

What makes it work:
- **v0 (thumb):** each integration is one row - icon tile, name, one-line status, and at the right either an outline "Connect" button or a "Connected" label with a green dot and caret. Connecting ends with a bottom-right toast that has a "View" action.
- **Notion (thumb):** connected items are a compact table; available ones are 3 cards (icon, name, two-line description, "Connect").
- **Lovable:** the offer to connect appears *in the conversation at the moment it is relevant*, as a 26px bordered chip with the service icon.
- **Cursor:** the tool call is a collapsible line "Calling list_schemas"; arguments in a mono block; "Cancel" and "Run tool" with shortcuts printed in the buttons.
- GK: ChatGPT and Claude both open a popover from a composer icon listing connectors with a toggle each and a footer "Add connectors" / "Manage" link; Cursor's settings show each MCP server with a status dot, tool count and a switch.

**Replicate for Cut36**
- Trigger: the 32px plug icon in the composer. Popover opens upward, 320px wide, radius 14, `--bg-2`, 1px border, shadow-3, 6px padding.
- Rows (44px, radius 8, hover `--bg-3`): 24px icon tile, name 13.5px/500, status line 11.5px `--text-3`, and a 28 x 16px switch at the right. Four rows shipped by default:
  - `Blender` - "Local · 4.2 detected" / "Not found on this machine"
  - `FFmpeg` - "Local · ready"
  - `fal` - "Cloud · key set" / "Add key"
  - `Browser` - "Local · used by Scout"
- Status dot 6px before the status line: green ready, amber needs setup, grey off. A row that needs setup replaces the switch with a text button "Set up" which expands the row in place (one input or one instruction line). No modal.
- Footer row: "+ Add MCP server" (expands to a single command/URL input + "Add"), separated by a hairline.
- Toggling is instant and optimistic; a failed health check flips the switch back and shows the reason in the status line in `--danger`.
- If the director needs an engine that is off, it says so in the thread with a Lovable-style inline chip: `[Blender icon] Enable Blender` - one click enables and resumes.

## 9. Share / collaborate popover

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| FLORA (dark) | share category | `screens/09-share--flora-dark.jpg` | Observed |
| Notion | share category | `screens/09-share--notion.jpg` | Observed |
| v0 "Share Chat", ChatGPT "Link created" | share category | `screens/09-share--v0.jpg` | Thumb |

What makes it work:
- **FLORA:** trigger is a small white "Share" pill top-right (the only light element on a black canvas). Popover ~410 x 244px, near-black fill, 1px border, radius ~14. Tabs "Share | Publish" (active = slightly lighter pill). A workspace row (38px avatar, name, 12px grey "Everyone in this organization has access"). **One invite row**: a 312 x 40px input with the role dropdown ("Can Edit") *inside* its right edge, then a separate "Invite" button. Footer: a grey help link left, "Copy Link" with caret right.
- **Notion:** same skeleton in light: input + filled "Invite"; member rows (avatar, name, email, role dropdown at right); "General access" with a lock tile and a dropdown ("Only people invited"); footer help link + outline "Copy link".
- Both keep it to one popover with no second step. Role lives in a dropdown on the row, never a separate screen.

**Replicate for Cut36**
- Trigger: "Share" button at the far right of the app top bar: 30px high, radius 8, white fill, black 13px/600 text. It is the only white-filled control in the working view.
- Popover: 400px wide, anchored under the trigger with 8px offset, radius 14, `--bg-2`, 1px `--border`, shadow-3, 12px padding.
- Row 1: input (40px, radius 10, `--bg-3`, placeholder "Email or name") with an inline role dropdown at its right edge ("Can edit" / "Can view"), then "Invite" button (40px, `--bg-3`, 1px border). Enter invites.
- Member rows (40px): 24px avatar, name 13.5px, email 12px `--text-3`, role dropdown right; owner shows "Owner" as plain text.
- "Anyone with the link" row: lock/globe tile 28px, a dropdown ("No access" / "Can view" / "Can edit").
- Footer: "Copy link" primary-ghost button right; on click its label becomes "Copied" with a check for 1.5s. No toast needed.
- Collaborators' 22px avatars stack left of the Share button once there is more than one person.

## 10. Loading / empty / error states

| Ref | Source | Screenshot | Level |
|---|---|---|---|
| v0 generating (skeleton + named file + Stop) | loading category | `screens/10-loading--v0-generating-skeleton.jpg` | Observed |
| Jasper (gradient-border artifact while writing, composer waiting text) | loading category | `screens/03-agent-steps--jasper.jpg` | Observed |
| FLORA (skeleton cards + "Tasks" tray), Krea ("Creating Cutout" progress modal), Notion ("Thinking ...") | loading category | `screens/10-loading--flora-skeleton-tasks.jpg`, `screens/10-loading--contact-sheet.jpg` | Thumb |
| Grok project with no conversations yet | ai-chat-ui category | `screens/00-contact-sheet--ai-chat.jpg` | Thumb |
| Error states | - | - | GK, none observed |

What makes it work:
- **v0:** the preview area is empty except a centred group: spinner + bold 15px "Generating app/page.tsx", then 8 skeleton lines (a 16px circle + a 14px-tall bar, random widths 140-310px) fading toward the bottom. It **names the thing being made**. The version card in the thread says the same in mono ("Generating"), and the send button has already become "Stop".
- **Jasper:** the artifact frame exists immediately with an animated gradient border and a "DRAFT" badge; content streams into it.
- **FLORA (thumb):** placeholders have the final size and position of the result; a small "Tasks · n active" tray in a corner tracks background jobs.

**Replicate for Cut36**
- **Panel before first render:** a 9:16 frame at final size, `--bg-2`, radius 12, with a slow diagonal shimmer (1.6s linear, 6% white). Centred: spinner + "Rendering shot 2 of 5" 14px/600 and beneath it the engine in mono 11px (`BLENDER · 00:18`). The timeline strip below is already laid out with real shot blocks (from the shot map); each block fills left-to-right with `--bg-4` as its render progresses and gains its filmstrip when done. Finished shots are scrubbable before the whole cut is.
- **Thread waiting:** step row with spinner; never a bare "Thinking...". If nothing has streamed for 8s, append the elapsed timer to the row.
- **Empty sidebar:** a single muted line under "Projects": "Your edits will appear here." No illustration.
- **Empty reference results:** the reference card renders with one line "Scout found nothing strong for this - describe the vibe or paste a link." and the composer focuses.
- **Errors (GK):** inline, at the failing step row: glyph turns into a `--danger` `!`, the sentence states what failed in plain words ("Blender crashed on shot 3"), and exactly two text actions follow: "Retry" and "Use FFmpeg instead" (the fallback the director would pick). The run card header turns into "Paused - needs you". No modal, no red banner across the app.
- **Upload:** thumbnail appears instantly from the local file with a 2px progress line along its bottom; failure puts a `!` badge on the thumb with "Retry" on hover.
- **Toasts:** bottom-centre of the thread column, 36px, radius 10, `--bg-4`, 13px, optional one text action, auto-dismiss 4s, max one visible. Used only for things that happened off-screen ("v3 ready · Compare").

---

# Consolidated design spec

## Tokens (dark, minimal, premium; one accent)

Rationale from what was observed: the dark creative tools (Krea, FLORA, Suno, Runway, Frame.io) all use near-black neutrals with **white as the primary-button colour** and reserve a single hue for selection. Cut36 follows that: white = "do", violet = "selected / this range".

```css
:root {
  /* surfaces */
  --bg-0: #09090B;   /* app background, video letterbox uses #000 */
  --bg-1: #0F0F11;   /* sidebar, right panel card */
  --bg-2: #151518;   /* composer, cards, popovers */
  --bg-3: #1C1C20;   /* user bubble, inputs, hover rows, shot blocks */
  --bg-4: #26262B;   /* active row, active segmented pill, toast */

  /* lines */
  --border: rgba(255,255,255,0.08);
  --border-strong: rgba(255,255,255,0.16);

  /* text */
  --text-1: #EDEDEF;  /* primary */
  --text-2: #A1A1AA;  /* secondary */
  --text-3: #6B6B76;  /* tertiary, labels, placeholders */
  --text-inv: #09090B;

  /* the one accent: selection, range, focus, "new" dots, links */
  --accent: #7C6CFF;
  --accent-hover: #9085FF;
  --accent-soft: rgba(124,108,255,0.16);

  /* primary action is white, not accent */
  --primary: #FFFFFF;
  --primary-hover: #E4E4E7;

  /* status (glyphs and 6px dots only, never fills) */
  --ok: #3DD68C;
  --warn: #F5A524;
  --danger: #F2555A;

  /* engine hues: 2px stripes and 6px dots only */
  --eng-blender: #E8853A;
  --eng-html: #5AA9F7;
  --eng-ffmpeg: #5FCB8A;
  --eng-fal: #C77DFF;

  /* type */
  --font-sans: "Inter", "Geist", system-ui, sans-serif;
  --font-mono: "Geist Mono", "JetBrains Mono", ui-monospace, monospace;

  /* radii */
  --r-xs: 6px;   /* chips, shot blocks, small tiles */
  --r-sm: 8px;   /* rows, buttons, segmented track */
  --r-md: 12px;  /* cards, video */
  --r-lg: 14px;  /* popovers, panel card, reference card */
  --r-xl: 20px;  /* composer */
  --r-full: 999px;

  /* shadows (dark UIs: mostly border + a deep soft drop) */
  --shadow-1: 0 1px 2px rgba(0,0,0,0.4);
  --shadow-2: 0 4px 16px rgba(0,0,0,0.45);
  --shadow-3: 0 12px 40px rgba(0,0,0,0.6), 0 0 0 1px var(--border);

  /* motion */
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --t-fast: 120ms;   /* hover, press, segmented switch, crossfade */
  --t-base: 200ms;   /* popovers, chips, row expand */
  --t-slow: 280ms;   /* panel slide, composer centre -> bottom */
  --t-layout: 360ms; /* compare-mode expand */
}
```

Type scale (Inter; letter-spacing -0.01em from 15px up):

| Use | Size / line | Weight |
|---|---|---|
| Empty-state headline | 28 / 34 | 600 |
| Panel / card title | 15 / 22 | 600 |
| Body, assistant text, composer input | 15 / 24 | 400 |
| Rows, buttons, step sentences | 13.5 / 20 | 500 |
| Secondary, captions | 12 / 16 | 400 |
| Section labels | 11 / 14 | 600 |
| Mono: timecodes, roles, engine tags | 11 / 14 (10 on timeline) | 500, uppercase for tags |

Spacing: 4px base. Use 4, 8, 12, 16, 20, 24, 32. Icon size 16px (20px in the sidebar rail). Hit targets >= 28px; primary circles 32px.

## Components

**Composer**
- Container: max-width 680 (centred state) / 100% of thread column up to 720 (docked); radius `--r-xl`; `--bg-2`; 1px `--border`; padding 14px 14px 10px 16px; min-height 112 centred, 56 docked growing to 200.
- Zones top to bottom: attachment thumbs row (only if any) -> text row (range chip, then textarea) -> control row.
- Control row: left `+` and plug (32px circles, ghost, hover `--bg-3`); right send (32px circle, `--primary` fill, `--text-inv` arrow; stop square while running).
- States: empty (send 30% opacity), typing, has-range (chip + changed placeholder), running (stop), queued (12px note above), drag-over (dashed 1.5px `--accent` border, `--accent-soft` fill).

**Sidebar + project row**
- 248px / 52px rail; `--bg-1`; 1px right border.
- Row 40px: 28px thumb (radius `--r-xs`), title 13.5/500, right status glyph. Hover `--bg-3`; active `--bg-4`; radius `--r-sm`; 8px inset.
- Collapsed rail shows thumbs only with tooltip titles.

**Chat message**
- User: right bubble, `--bg-3`, radius 18, padding 10px 16px, max 75%.
- Assistant: plain text, full column width, no avatar.
- 20px vertical rhythm; hover on a message reveals two ghost icons (copy, retry) below it, never visible at rest.

**Agent step row**
- 32px; status glyph 16 -> role mono 11 uppercase (64px fixed) -> sentence 13.5 -> time mono 11 right.
- Expanded body indented 24px, 13/20 `--text-2`, max 6 lines then "Show more".
- Running glyph: 14px ring, 1.5px stroke, 0.9s linear spin. Done: check drawn in over 200ms.

**Choice card (reference pick / pitch pick)**
- Radius `--r-lg`, `--bg-2`, 1px border, 16px padding; header 14/600.
- Tiles in a row, 12px gap; selected = 2px `--accent` ring + check badge.
- Footer: ghost "None of these" left, white filled "Use this reference" / "Go with this" right (hidden until a tile is selected).
- Resolved state: collapses to one 56px summary row with "Change".

**Right-hand video panel**
- Card: margin 8px 8px 8px 0; radius `--r-lg`; `--bg-1`; 1px border; 520px default.
- Header 44px: version switcher left; compare, download, `...` right (28px ghost icons).
- Stage: `#000`, video radius `--r-md`, centred.
- Transport 36px; then timeline strip; 16px bottom padding.

**Timeline strip + range selection + "edit this range"**
- Ruler 14px + shot track 48px; 16px side padding.
- Shot block: radius `--r-xs`, 2px gap, `--bg-3` + filmstrip at 35%, 2px engine stripe on top, mono 10px label `S2 · HTML`. Hover: filmstrip to 60%, cursor `pointer`.
- Playhead: 1px `--text-1` + 8px dot.
- Range: `--accent-soft` fill, 1.5px `--accent` border, 10px bracket handles, outside dimmed 45%, duration label mono 11.
- Floating range bar: 8px below the range, 32px high, radius 16, `--bg-3`, `--shadow-2`: mono times, white pill "Edit this part" (24px high, 12px/600), 24px `x`.
- Composer range chip: 24px, radius `--r-xs`, `--accent-soft`, `--accent` text 12px mono, removable.
- Re-rendering range: 45-degree stripes (`--accent` at 20% / transparent, 8px period) translating 16px per 0.8s.

**Version switcher**
- Segmented: track 28px, radius `--r-sm`, `--bg-3`, 2px inner padding; option 12/600, padding 0 10px; active pill `--bg-4` + `--text-1`, inactive `--text-2`.
- Unseen dot 6px `--accent` at the option's top-right.
- Compare mode labels reuse the same control as single-option dropdowns.

**Connectors popover**
- 320px, radius `--r-lg`, `--bg-2`, `--shadow-3`, 6px padding; rows 44px with icon tile, name, status line + dot, switch (28 x 16, on = `--accent`).
- Footer "+ Add MCP server" after a hairline.

**Share popover**
- 400px, same surface treatment, 12px padding; invite row (input with inline role + Invite), member rows 40px, link-access row, "Copy link" footer.

**Toasts / empty / error**
- Toast: bottom-centre of the thread column, 36px, radius 10, `--bg-4`, `--shadow-2`, 13px, one optional text action in `--accent`, 4s.
- Empty: one muted sentence, no art.
- Error: inline at the failing row; `--danger` glyph only; two text actions.

---

# Flow and state notes

## State machine (split the UI by state, as the owner asked)

| State | Sidebar | Thread | Right panel | Composer |
|---|---|---|---|---|
| A. New | expanded | hidden; headline + chips | none | centred, 680px |
| B. Running, nothing to show yet | expanded | steps + run card | none | docked, stop button |
| C. Has reference or a version | expanded | steps, cards | 520px, single player + timeline | docked |
| D. Range selected | expanded | unchanged | range + floating bar | range chip, focused |
| E. Compare | rail (52px) | >= 380px | up to 64vw, two players | docked |

## Transitions to make instant or optimistic

- **A -> B on Enter:** the user bubble appears immediately (before any network reply); the composer travels from centre to bottom over `--t-slow` with `--ease-out`; headline and chips fade out in 120ms; the first step row ("DIRECTOR Reading your clips") is rendered locally at once. The project row appears in the sidebar at the same instant with a provisional title (first 5 words of the prompt), replaced when the director names it.
- **B -> C:** panel slides in from the right over `--t-slow` the moment the scout's chosen reference (or first rendered shot) is playable; the thread reflows in the same animation. v0 and Jasper both show the artifact frame before content exists - do the same with the 9:16 skeleton.
- **Timeline before pixels:** lay out shot blocks as soon as the shot map exists, fill them as renders land (section 10).
- **Version switch:** keep time and play state; 120ms crossfade. Preload the neighbouring version's video element.
- **Range select -> composer:** chip and focus are synchronous with mouse-up. No intermediate menu.
- **Range edit send:** stripes start on the timeline immediately; the new version tab appears greyed with a spinner right away and resolves in place.
- **Connector toggles, share role changes, rename:** optimistic, revert with an inline reason on failure.
- **Choice cards:** selection is local and instant; confirm collapses the card at once and the next step row starts.

## Anti-patterns to avoid

- A classic NLE (multi-track timeline, tool rail, inspector). VEED and Descript screens show how quickly that fills with 30+ controls; Cut36's timeline is one track whose only job is "point at a part".
- A persistent toolbar over the video. Runway keeps one "Actions" dropdown; Cut36 needs none - the composer is the action surface.
- Modals for approval, sharing, connectors or errors. Everything observed that felt light (FLORA, Notion, Lovable chips, Cursor card) was a popover or inline.
- Bare "Thinking..." with no named step. Every strong reference names the current action (v0 "Generating app/page.tsx", Manus "Reading file ...").
- Showing all agent chatter expanded. Collapse finished phases; one expanded step at a time.
- Overwriting a version in place after a range edit. Always create a new version and make compare one click.
- Colour-coding everything. Suno's full-fill segment colours work for a single-purpose editor but would fight a one-accent chat UI; keep engine hue to a 2px stripe.
- Giving the preview 75% of the width by default (the web-builder habit). Portrait video wastes it; the thread is where the user works.
- A big "New project" button, onboarding tours, feature cards on the empty state.
- More than one filled button visible at a time in any region (white = the one next action).

---

# Not verified this session

- Mobbin's logged-in library, search and flows (logged out throughout).
- ChatGPT / Claude composer tools-and-connectors menus, Cursor MCP settings list, Raycast extensions: GK only.
- Perplexity step UI, Devin, ChatGPT agent / deep research progress, Bolt, Genspark: not viewed.
- CapCut web, Kapwing, Opus Clip, Captions, Udio inpaint, ElevenLabs Studio: not viewed. VEED and Descript only at thumbnail size.
- Linear, Figma (share, compare), Loom share, Midjourney/Runway variation grids: not viewed.
- Any real error state: none observed; section 10's error guidance is GK.
- Hover, focus and animation behaviour everywhere: inferred from static screenshots; durations and easings in the spec are my recommendations, not measurements.
- Descript Underlord shot is stylised marketing artwork, not the shipping UI.

# Sources

- Mobbin public explore pages: https://mobbin.com/explore/web/screens/ai-chat-ui , /chat-bot , /media-editor , /share , /loading , /timeline-history , /browse-discover , and https://mobbin.com/explore/web/flows/connecting-linking
- Suno, "How to Use: Song Editor": https://help.suno.com/en/articles/6141505 (also https://help.suno.com/en/articles/3271873)
- Frame.io, "Comparison Viewer": https://help.frame.io/en/articles/9952618-comparison-viewer
- TikTok Creative Center, Top Ads: https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en
- Cursor docs, MCP: https://cursor.com/docs/mcp
- Descript Underlord: https://www.descript.com/underlord
