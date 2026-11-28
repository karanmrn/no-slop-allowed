# Cut36 local API

The studio UI is a thin client. The server owns the project, the pipeline and the thread; the UI renders
what it is sent and posts answers back. Same origin, JSON unless noted. Default port **3636**.

## Endpoints

| Method | Path | Body → Response |
|---|---|---|
| GET | `/api/bootstrap` | → `{ settings, connectors[], projects[], categories[] }` |
| POST | `/api/uploads` | raw file body, headers `x-filename`, `content-type` → `Upload` |
| POST | `/api/projects` | `{ brief, uploads: [uploadId], autonomous }` → `{ id }` (pipeline starts immediately) |
| GET | `/api/projects/:id` | → `Project` |
| GET | `/api/projects/:id/events` | Server-Sent Events, see below |
| POST | `/api/projects/:id/messages` | `{ text, range: [t0, t1] \| null, uploads: [] }` → `{ ok }` (a revision or follow-up) |
| POST | `/api/projects/:id/answers` | `{ itemId, value }` → `{ ok }` (answers a waiting thread item) |
| POST | `/api/projects/:id/stop` | → `{ ok }` |
| PATCH | `/api/projects/:id` | `{ title }` → `Project` |
| DELETE | `/api/projects/:id` | → `{ ok }` |
| POST | `/api/connectors/:id` | `{ enabled }` → `{ connectors[] }` |
| POST | `/api/settings` | `{ autonomous }` → `{ settings }` |
| GET | `/api/library` | → `Reference[]` (curated + live, each with `signal`) |
| GET | `/media/<path>` | files under the data dir (uploads, shots, renders, thumbs). Range requests supported |
| GET | `/refs/<path>` | files under `references/` (e.g. `/refs/reels/DgNncIuxUZg.mp4`) |

### SSE (`/api/projects/:id/events`)
Each message is `data: <json>\n\n` with one of:
- `{ "type": "item", "item": ThreadItem }` — **upsert by `item.id`** into `project.thread` (append if new, replace if known)
- `{ "type": "project", "patch": { … } }` — shallow-merge into the project (`status`, `state`, `title`, `shots`, `versions`, `reference`, `timing`, …)
- `{ "type": "ping" }`

On connect the server does not replay history: fetch `GET /api/projects/:id` first, then subscribe.

## Shapes

```ts
Settings   = { autonomous: boolean, quality: 'draft' | 'final' }
Connector  = { id: 'ffmpeg'|'fal'|'motion'|'blender'|'scout', name: string, role: string, does: string,
               core: boolean,            // core connectors are always on, shown without a switch
               installed: boolean, version: string|null, enabled: boolean, hint: string|null }
ProjectRow = { id, title, status: 'running'|'waiting'|'done'|'error'|'stopped', updatedAt: iso, thumb: url|null,
               format: 'human_led'|'motion_graphics'|'launch'|null, versions: number }
Upload     = { id, name, kind: 'video'|'image'|'audio', duration: number|null, width, height, thumb: url|null, url }

Project = {
  id, title, createdAt, updatedAt, brief, autonomous,
  status: 'running'|'waiting'|'done'|'error'|'stopped',
  state: 'intake'|'form'|'scouting'|'reference'|'pitching'|'planning'|'connectors'|'producing'|'assembling'|'critiquing'|'revising'|'done',
  format: 'human_led'|'motion_graphics'|'launch'|null,
  editType: 'treatments'|'hype'|'talking'|'motion'|'launch'|null,
  assets: Upload[],
  reference: { id, title, creator, platform, video: url, thumb: url, duration, cuts: number[] } | null,
  shots: Shot[],
  versions: Version[],          // newest last
  thread: ThreadItem[],
  timing: { transitions: [{ from, to, ms }], totalMs }
}
Shot    = { id: 's1', start: number, dur: number, beat: string,          // 'hook' | 'setup' | 'proof' | 'reveal' | 'payoff' | 'end-card' | …
            label: string, why: string,
            primary: 'ffmpeg'|'motion'|'blender'|'fal',                // main engine → stripe colour
            engines: string[],                                           // every engine used in the shot
            status: 'pending'|'rendering'|'done'|'failed', progress: number /*0..1*/, thumb: url|null,
            refStart: number|null, refDur: number|null }                 // the reference slot it mirrors
Version = { v: number, url, duration, createdAt, note: string, changed: string[] /* shot ids */ }
```

### ThreadItem — every item has `{ id, type, at }`
```ts
{ type: 'user', text, attachments: [{ name, kind, thumb }], range: [t0, t1] | null }
{ type: 'director', text }                         // plain text, may contain **bold** and line breaks
{ type: 'steps', title, collapsed: boolean,
  steps: [{ id, role: 'DIRECTOR'|'SCOUT'|'ANALYST'|'PRODUCER'|'EDITOR'|'CRITIC', text,
            status: 'running'|'done'|'failed'|'skipped', ms: number|null, detail: string|null }] }
{ type: 'form', title, status: 'waiting'|'answered', answer: object|null,
  questions: [{ id, label, kind: 'choice'|'text', multi: boolean, recommended: string|null, placeholder: string|null,
                options: [{ value, label, hint }] }],
  submitLabel: 'Make it', surpriseLabel: 'Surprise me' }
      // answer value: { [questionId]: value | value[] }  or  { surprise: true }
{ type: 'connectors', title, text, status: 'waiting'|'answered', answer: object|null,
  requests: [{ connector, name, role, reason, shots: string[], fallback: string, installed: boolean }] }
      // answer value: { [connectorId]: boolean }
{ type: 'references', title, pool: string, status: 'waiting'|'answered'|'auto', chosen: string|null, reason: string|null,
  candidates: [{ id, title, creator, platform, thumb, video, duration, category, fit: number, why,
                 metrics: { views, likes, comments, shares, reposts, followers },   // null = not observable
                 signal: { score: number, coverage: number, notes: string[],
                           parts: { spread, outlier, comments, likes } } }] }       // part = { observed, value, raw, unit }
      // answer value: referenceId
{ type: 'pitches', status: 'waiting'|'answered'|'auto', chosen: string|null, reason: string|null,
  pitches: [{ id, name, logline, moves: string[] }] }
      // answer value: pitchId
{ type: 'shotmap', title, styleKit: string, note: string }     // render project.shots as the storyboard
{ type: 'version', v, url, duration, note, changed: string[] }
{ type: 'critique', v, status: 'running'|'done', verdict: string,
  measured: [{ label, value, ok: boolean }],
  notes: [{ shot: 's3', t: number, issue, evidence, fix }] }
{ type: 'error', text, detail: string|null }
```

Waiting items (`status: 'waiting'`) put the project in `status: 'waiting'`; posting an answer resumes the pipeline.
In autonomous mode forms, reference picks and pitch picks arrive already resolved (`status: 'auto'`); connector
requests still wait, because switching an app on is a real permission.

{ type: 'preview', title, caption, image: url | null, video: url | null }   // work in progress shown as it lands (reference frames, keyframes, authored scenes, the raw generated take)
