# Cut36 desktop harness

**Design proposal.** The repository supplies a pinned FirstMate distribution, a director charter and ten local reference films. The interfaces and rollout below describe the production harness we propose. Team adapters can implement the same contract as a file exchange, a local command or an HTTP service.

## The first brief

The creator opens a project and tells one director what to make. The composer accepts a prompt alone. Adding music changes which references the director retrieves. Choosing a format narrows the same search. A pinned Reel takes precedence over automatic selection. Each explicit choice appears as a removable chip.

When the director picks an edit, show the reference beside a sentence explaining the choice. Let the creator inspect sources or switch the reference. As the work progresses, the same space holds the shot map, then the playable draft. A note on a short caption opens the relevant frame and can become a revision request. Keep references, versions and the chosen export accessible when the creator returns to the project.

## What we borrow

| Source | Documented capability | Cut36 decision |
|---|---|---|
| [CopilotKit/OpenBot](https://github.com/CopilotKit/OpenBot) | Modular workspace for coworkers with replaceable models and agents | Keep one director in the conversation and plug providers into its host. |
| [pmwasim/OpenBot](https://github.com/pmwasim/OpenBot) | Durable task history, task identity and resumable local work | Preserve the run and its artifacts across closing and reopening a window. |
| [Goose](https://github.com/aaif-goose/goose) | A desktop and CLI client with an agent backend available over ACP | Put agent transport behind a bridge so the project window can evolve separately. |
| [video-short](https://github.com/petergyang/video-short) | Review notes pinned to individual frames | Attach each critique to a specific export and frame. |
| [Pinned FirstMate](https://github.com/karanmrn/firstmate/tree/ed0f290b38c9e054687b140cc50842a3660f5835) | A lead supervises the crew, collects scout reports and tracks task state | Let the director supervise workers. Show run-scoped crew status on demand. |

## Ownership and handoffs

**Div owns trend discovery.** His adapter takes a brief, optional format, optional recording/version and discovery window. It returns ranked candidate posts, their creative mechanics, match basis, publication and observation times, region where known, and the measurement behind each trend claim. Preserve unknown counts as null. A single snapshot supports a dated popularity observation.

**Ved owns audience signals.** His adapter takes a set of post IDs and the creative brief. It returns comment themes with supporting comment IDs, collection coverage and uncertainty. A forecast adds its observation window, horizon and testable prediction. Record explicit empty results, inaccessible comments and partial pagination separately. If there is no pinned source the director awaits Div's shortlist before requesting signals from Ved. With a pinned source it can request Ved's analysis immediately while the edit analyst inspects the footage.

**The desktop host owns orchestration.** Assign one run ID to the brief. Record the FirstMate task ID for each dispatched assignment. The host validates receipts, stores artifacts outside the public checkout, and exposes run events and media handles to the UI. Results from older runs or superseded input versions remain associated with their original version.

### Proposed signal contract v1

| Record | Required fields |
|---|---|
| Envelope | schema version, run ID, input version, producing adapter, mode (live, curated or fixture), status (complete, partial, unavailable), observation time |
| Reference | platform and post ID, canonical URL, format and sound match basis, evidence IDs, nullable metrics with source and observation time |
| Audience signal | signal ID, reference ID, theme, supporting comment IDs or URLs, evidence summary, coverage, uncertainty |
| Director decision | chosen reference ID, shot ID, user-brief requirement, cited signal IDs, original cue, proposed action |
| Review note | export version, shot ID, frame and frame rate, observed issue, suggested revision and comparison outcome |

Use a stable platform/post key across both providers. Preserve evidence relationships on retry. When a provider fails, allow retry for that provider or a clearly labelled partial run. Make the reason visible beside the director's choice. For an unmatched uploaded song, retain the soundtrack and identify exactly which search constraint was relaxed.

## Runtime boundary

The desktop UI sends typed requests to a local host to submit a brief, read a run, attach an asset, inspect evidence or request a revision. The host passes a bounded brief and output location to a supported primary agent in a FirstMate home. The lead owns crew dispatch. A scout's report can be a Markdown artifact, while the Cut36 adapter separately validates structured evidence records. The existing fleet snapshot command can supply supervisory status. Filter it to the task IDs for this run. [FirstMate snapshot contract](https://github.com/karanmrn/firstmate/blob/ed0f290b38c9e054687b140cc50842a3660f5835/bin/fm-fleet-snapshot.sh)

Store the run's input snapshot, reference choices, decisions and each draft with its own ID. Persist a fal job ID before waiting and reconcile outstanding jobs when the host restarts. Retrying a known submission resumes that job. An uncertain submission remains visible for reconciliation. Pass scoped local media handles to the window and keep connector credentials in the host. The editor builds the film from a timeline with an explicit frame rate. The critic inspects that export before producing a revision note.

## First build and acceptance

1. **Desktop shell.** Enter a brief, optionally attach a track or choose a format, inspect a source from the ten-film library, play it and reopen the saved run. Label the library as curated.
2. **Team handoff.** Run each adapter against one shared post. Trace an audience finding and a format finding to one specific shot decision. Exercise incomplete comments and a missing trend metric.
3. **Live FirstMate bridge.** Submit a real scout assignment, capture its task ID, show its observed state and ingest the actual report. Reopen the project while it is running and reconnect to the same assignment.
4. **First film.** Generate only missing material, assemble it with FFmpeg, then show a timecoded critique and revised export. Verify that reopening the run recovers its chosen reference, both exports and the evidence behind the edit.

## Director workspace composition

Keep the film list on a narrow persistent rail. The working area has two states: a brief addressed to the director and a reference dossier. Give the actual frame the dominant column, and align its title, source and editing notes to a common left edge. Reserve one accent for the current selection and primary action. A director can revise the brief with the previous inputs intact. Saving a new pass preserves the original.

Grok Bot's focused artifact viewer and return path inform the dossier. OpenBot's interactive results inform the playable response. The Swiss International Style supplies the typographic grid, asymmetric composition and sans serif hierarchy. [Swiss National Library](https://www.nb.admin.ch/en/the-international-style-1950-1970) · [OpenBot](https://github.com/CopilotKit/OpenBot)

### Swiss typography in the desktop app

The Swiss National Library identifies typographic grids, sans serif type, restrained colour and photography as defining features of the International Style. For a film tool, the moving frame supplies the image. Keep its original colour and give it the largest uninterrupted surface. [Swiss National Library, The International style 1950–1970](https://www.nb.admin.ch/en/the-international-style-1950-1970)

Use the same left edge for the reference category, title, player and editing notes. Place the short selection rationale beside the frame on wide windows and beneath it on narrow ones. Set prose in the system sans serif, reserve small monospaced type for metadata, and use vermilion for the selected item and principal action. Keep active music and format choices visible when their editors collapse.
