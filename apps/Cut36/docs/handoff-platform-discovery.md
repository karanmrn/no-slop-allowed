# Handoff: platform discovery (Instagram, TikTok, X)

**Goal.** The discovery engine should find the strongest reference videos for a brief on the
platforms where each format lives — TikTok for recorded edits, Instagram for high-craft formats,
X for launch films — with the signals that matter (reposts and shares first, then comments, likes,
and views ÷ followers), and download the winners for analysis.

**Status on 28 November 2026.** Works for YouTube search, for any pasted post link, and for the
curated library. Search on Instagram, TikTok and X is blocked by login walls from this machine.
This document says exactly what was tried, what each platform returns, and where to plug in a fix.

## What works today

| Source | How | Signals returned | Code |
|---|---|---|---|
| Curated library (10 reels) | `references/reel-data.json` + analysis | likes, comments (team snapshot) | `server/library.js` |
| YouTube / Shorts search | `yt-dlp "ytsearchN:<query>"` | views, likes, comments, channel followers | `searchLive()` in `server/scout.js` |
| Any pasted link (Instagram, TikTok, X, YouTube) | `yt-dlp --dump-json <url>` then download | whatever the platform exposes (below) | `fetchUrl()`, `downloadReference()` |
| Brand briefs | intake writes two category queries ("nike commercial", "oat milk ad") | as YouTube | `intake()` in `server/director.js` |

Verified live results: "Introducing Devin Desktop" (8.4M views on a 31k-follower channel), Grind
"This is better coffee" (509k views on 1.2k followers, 414×), New Balance "Run Your Way" (38M+).

Per-platform fields from a single public link, checked with yt-dlp 2026.11.23:

| Platform | views | likes | comments | shares / reposts | followers |
|---|---|---|---|---|---|
| YouTube | yes | yes | yes | no | yes |
| Instagram reel (logged out) | **no** | yes | yes | **no** | no |
| TikTok | expected yes | expected yes | expected yes | expected yes (`repost_count`) | not verified |
| X | not verified | expected yes | expected yes | expected yes (`repost_count`) | not verified |

"Expected" means the yt-dlp extractor documents the field; no public URL was available to confirm
during the build. Unknown values are stored as `null` and excluded from the score (see
`signalScore()`), never guessed.

## What is blocked, and why

Checked through the user's own Brave session with `scripts/brave-bridge.mjs` (it attaches to the
running browser over its DevTools port and only touches tabs it opened):

- `x.com/search?...` → redirects to the login flow.
- `tiktok.com/search/video?q=...` → captcha plus "Log in"; zero result links in the page.
- `instagram.com/explore/search/keyword/?q=...` → redirects to `/accounts/login/`.
- `mobbin.com/discover/...` → landing page (logged out); only `/explore/web/...` pages are public.

These were not worked around. Solving captchas or scraping behind a login wall without an account
is out of bounds; the routes below are the legitimate ones.

## Routes to solve it (in order of effort)

1. **Sign in once, in the browser.** If the user signs into Instagram, TikTok and X in Brave, the
   bridge can open search / hashtag / Explore pages and read result links and visible counts, then
   hand each link to `fetchUrl()` for full numbers and to `downloadReference()` for the file.
   Smallest change: add `searchInBrowser(platform, query)` beside `searchLive()` and merge results.
   The bridge already has `open`, `eval`, `scroll`, `text`, `shot`.
2. **TikTok Creative Center** (public, answers HTTP 200 without login):
   `https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en` — top ads filterable by
   industry, objective, region and period, with likes, comments, shares and CTR bands. This is the
   only public directory with real filters and share counts. Its list API needs signed headers, so
   read it through a browser page (the bridge or headless) rather than raw HTTP.
3. **Meta Ad Library** (public in a browser; plain HTTP requests get 403):
   `https://www.facebook.com/ads/library/?active_status=active&country=GB&q=<brand>&media_type=video`.
   No engagement numbers, but "active since" is: an ad that has run for 60+ days is one the
   advertiser kept paying for. Good for brand briefs.
4. **Instagram Graph API** (official): hashtag search (`ig_hashtag_search`, top media per hashtag)
   and Business Discovery (`like_count`, `comments_count`, `view_count` for professional accounts).
   Needs a Meta app, an Instagram professional account and a token. `references/metrics-notes.md`
   has the field notes. Shares are never exposed for other people's posts.
5. **Paid providers** (Apify actors, RapidAPI scrapers): fastest to full coverage, costs money and a
   key. The adapter contract below is the only thing a provider needs to fill.

## Where a new source plugs in

- A source returns reference records shaped like `fromYtdlp()` in `server/scout.js`:
  `{ id, title, creator, platform, source (url), pool: 'live', published, duration, metrics: { views, likes, comments, shares, reposts, followers, observed } }`.
- `scout()` merges them into the candidate pool, downloads and analyses the strongest two, then
  `rank()` applies format fit first and `signalScore()` second.
- The outward contract (what the desktop harness consumes) is `discover()` in `server/discovery.js`:
  `cut36.signal/v1`, with `coverage.sources_unavailable` listing exactly which sources could not be
  reached and why. Add a source and remove its line from that list.
- Try it: `node scripts/discover.js --brief "launch film for an oat milk brand" --format launch --summary`
  and `node scripts/scout-check.js` (format-identification regression cases).

## Velocity (new, and cheap)

One snapshot supports a popularity claim only. Because a public Instagram link returns likes and
comments without login, re-reading the curated reels gives a second observation: the drill explainer
moved from 219,495 likes (team snapshot, morning of 28 November) to 222,253 a few hours later.
Storing dated observations per post and scoring likes per hour is a real "is this still travelling"
signal and needs no new access. Suggested home: `references/observations.json`, a `velocity` part in
`signalScore()`.

## Film quality — also open

Separate from discovery, and the bigger problem at the time of writing: early brand films were
assembled from stock motion templates and site screenshots and read as slideshows. The rebuild in
`server/cinema.js` replaces that for promotion briefs: the director writes a treatment (one concept,
one look), every clip is generated video from a keyframe built on the real product image, software
mechanisms are authored as bespoke scenes in code, and keyframes are reviewed as a set before video
is paid for. It is wired into `server/pipeline.js` (`planPhase`, `keyframePass`, `authorScene`) and
was being tested on `briefs/04-granola.md` when this was written. Run `node cut36.js briefs/<x>.md`
and look at `outputs/<x>/storyboard.jpg`.
