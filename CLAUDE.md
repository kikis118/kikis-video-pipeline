# Ghazzy's Video Pipeline (webapp) — notes for future Claude sessions

No README, no package.json, nothing to build — this is intentional, not neglect.
`git log --diff-filter=A --name-only` across the whole history shows exactly one
file has ever been added to this repo: `index.html`. It's a single static HTML
file (~2800 lines: inline `<style>`, inline `<script type="module">`, no bundler,
no build step) that talks directly to a shared Firestore project. Open it in a
browser and it works — that's the whole deployment story as far as this repo's
own history knows; how/where it's actually served (GitHub Pages settings,
some other static host) isn't recorded in this repo, so don't assume without
checking with the user first.

**What it actually is**: a Trello-style board for a two-person YouTube
production pipeline (an editor — the account this file's author signs in as —
and Ghazzy, the streamer). Folders (one per game/project, one pinned "Main")
each hold a two-column board (Recorded → Finished) of video-clip cards written
by a separate local Windows app running on Ghazzy's streaming PC (that's
`../ghazzy-video-pipeline`). On top of the board: a global "To-Do Videos" idea
list, a global "Shorts" list, a live-status strip (is the streaming PC online,
is OBS recording, is a clip currently open), a Config panel that edits knobs
the streaming-PC app reads back out of Firestore, and a read-only "Rerun
Status" panel mirroring a *third*, unrelated PC (`../ghazzytv-24-7-stream-tool`,
a 24/7 rerun/raid-bot channel). This file only ever reads two of those three
systems' Firestore docs and writes config/board state back — it has no code
of its own for OBS, Drive sync, or disk cleanup; all of that lives in the
sibling repos and this file just displays/edits what they report.

## The embedded Firebase `apiKey` is not a leaked secret — don't flag it

`firebaseConfig` (in the `<script type="module">` near the top, `apiKey:
'AIzaSyCHy...'`) is meant to be public — Firebase web config identifies which
project to talk to, it isn't a credential. The actual gate is Firestore
Security Rules, enforced server-side, defined in the **sibling** repo
`../ghazzy-video-pipeline/webapp/SETUP.md` ("Access model"): a request needs
both a real signed-in identity (`request.auth != null`) *and* a matching
document in Firestore's `allowlist` collection (keyed by email) before any
read/write succeeds. A signed-in-but-not-allowlisted Google account gets
Firestore's generic `Missing or insufficient permissions` error, which
`onError()` (around line 756) specifically pattern-matches on to show a "not
approved, ask the editor" screen instead of a cryptic error banner behind a
board that'll never load (`showNotApproved()`).

**Stale comment gotcha**: the code comment right above `firebaseConfig` still
says the rules "require signed-in, **even anonymously**" — that's leftover
prose from the original `signInAnonymously()` implementation (commit
`41f42ca`) and was never updated when anonymous auth was replaced by real
Google Sign-In + the allowlist gate (commit `7efdb41`, "Replace anonymous
sign-in with Google Sign-In + Firestore allowlist gate"). Trust the allowlist
description above (and `SETUP.md` in the sibling repo) over that comment if
they ever seem to disagree — the allowlist collection itself and the actual
`.rules` file are not in this repo at all, so this file has no way to verify
who's on it; it only reacts to the permission-denied error Firestore hands
back.

## One Firestore collection, four kinds of row

`pipeline` holds clips, to-do ideas, Shorts, *and* sub-videos, all in the same
collection, distinguished purely by fields — there's no separate
`ideas`/`shorts` collection to keep in sync:
- `status: 'Idea'` → shown only in the global To-Do Videos panel (`rowsForFolder`
  explicitly excludes these from every folder's board).
- `status: 'Shorts'` → shown only in the global Shorts panel, reuses `renderCard`
  as-is (Shorts just happens to have no `NEXT_STATUS`/`PREV_STATUS` entries, so
  those controls silently don't render).
- `status: 'Recorded' | 'Finished' | 'Recording' | 'Archived'` → real board cards,
  scoped to whichever `folder` id they carry (a missing/empty `folder` field is
  legacy data or a not-yet-categorized Drive find, and is treated as living in
  whichever folder currently has `isMain: true` — see the comment on
  `rowsForFolder`, and this matches the streaming-PC app's own `driveSync.js`
  convention, not just a display quirk).
- `parentId` set on any row → a sub-video, one level deep only. It's excluded
  from every top-level list (`rowsForFolder` filters on `if (r.parentId) return
  false`) and rendered nested under its parent via `childrenOf()` instead.
  `setupSubVideoDrag`'s `onUp` handler explicitly refuses to attach a row that
  already has its own children — one level deep is enforced there, not by
  schema.

Delete is soft: `pendingDelete: true` is set, the row disappears from `boot()`'s
`onSnapshot` filter immediately client-side, and the real Drive-file trashing
happens later on the streaming-PC app's own side. Don't "fix" this into a real
`deleteDoc` for pipeline rows — the two-sided delete is deliberate so the UI
never has to wait on a Drive API round-trip.

## To-Do checklists (added 2026-11-12)

An `Idea` row can carry `checklist: [{id, title, url, channel, note, section, done,
doneAt, recording}]` on its own `pipeline` doc (no new collection, no rule change).
`renderChecklist` shows a progress bar + a "Show list" toggle collapsed, and the
full sectioned list when expanded: per item a big "recorded" checkbox, channel tag
("OFFICIAL" when the channel is "Path of Exile"), the visible URL, Copy link, and a
"Recording now" toggle (ticking recorded clears it). Pasting a YouTube link in the
add form fills title + channel via YouTube oEmbed (CORS allows this origin).
`SEED_CHANNELS` backfills channel names for rows seeded before `channel` existed. Writes
replace the whole array, rebuilt from the latest `state.rows` at click time.
Add-form drafts live in `checklistDrafts` so live re-renders don't wipe typing.

`seedReactList()` (called from `boot()`) creates the "PoE2 1.0 Reacts" row once,
at the fixed doc id `todo-poe2-1-0-reacts`, then sets `config/seeds.poe2Reacts`
so deleting that row later does not bring it back. The streaming-PC app only
reads `config/settings`, so `config/seeds` is invisible to it.

## "24/7 Stream" panel (renamed 2026-09-15, was "Rerun Status")

Same `#rerunPanel`/`renderRerunPanel()` this file already had - just
renamed the nav button and heading to "24/7 Stream" to match how the
sibling project (`../ghazzytv-24-7-stream-tool`) and its own user actually
refer to it, and added one new element: an inline Twitch-purple link
(`.btn-twitch-inline`, a non-header-positioned twin of `.btn-twitch`)
straight to the rerun channel's own Twitch page, pulsing red via `is-live`
when `rerunStatus.isStreaming` is true - same visual language as the main
channel's header button, so "is the rerun channel live" reads the same way
across both panels. Needs `rerunStatus.rerunChannelLogin` (added to that
project's `rerunStatusStore.js` publish payload the same day) - on an
older/stale `system/rerunStatus` doc that field is just absent and the
link silently doesn't render, same graceful-degradation pattern as every
other optional field on this panel.

Still deliberately read-only, unchanged - no button here writes back to
Firestore. If real remote controls (force-resume the loop, skip the next
raid) are ever wanted, that's a new write-path + Firestore rule + the
orchestrator polling for a command doc, not something to bolt on quietly -
flagged as an open option in the sibling repo's `PLAN.md` §5, not built.

## Two independent PCs' status, two independent staleness windows

`system/liveStatus` (main streaming PC, `../ghazzy-video-pipeline`) and
`system/rerunStatus` (rerun-channel PC, `../ghazzytv-24-7-stream-tool`) are
separate docs from separate physical machines, each just mirrored read-only —
`#rerunPanel` has no remote controls at all, on purpose (see the comment above
`#rerunPanel`'s CSS: "just a status view, since that's all this was actually
asked for"). Both use the same "hide the nav entry until it's reported in at
least once" convention (`rerunNavBtn.style.display` toggles off `system/
rerunStatus` not existing) so a panel for a PC that's never been deployed
doesn't show up as a permanently-broken button.

**The 180s/90s thresholds are not arbitrary and not interchangeable** — each is
tuned to its own PC's heartbeat interval with headroom, and copying one value
onto the other panel would reintroduce a real, previously-shipped bug:
- Main live-status banner: heartbeat every 60s → offline threshold 180s (3x).
  This used to be 45s and flickered "offline" every single cycle because 45s
  is *shorter* than a 60s heartbeat — fixed in commit `fcb7230`. If the
  streaming-PC app's heartbeat interval ever changes, this 180s has to move
  with it, not stay fixed.
- Rerun panel: heartbeat every 30s (`STATUS_HEARTBEAT_SECONDS` in that
  project's `.env`) → offline threshold 90s (same 3x convention, smaller
  because the source heartbeat is smaller).

Both panels also re-render on a local `setInterval(..., 1000)` independent of
Firestore, purely so elapsed-time/countdown text (clip-open duration, Shorts
countdown, rerun countdown) ticks smoothly between real updates — that tick
reads already-subscribed local state, it never touches Firestore, so don't
"optimize" it into a shared debounce with the real listeners.

## Sub-video attach is a separate native pointer-drag, not a second SortableJS

`setupSubVideoDrag()` (grabbing a card's dedicated `.card-attach-handle`, top-
right corner) implements its own `pointerdown`/`pointermove`/`pointerup` drag
with a floating ghost chip — it deliberately does **not** reuse SortableJS,
even though ordinary card reordering (drag anywhere else on the card) already
uses SortableJS for exactly the same columns. This was tried multiple times
and repeatedly broke ordinary reordering:
- A per-card nested `Sortable` competing with the column's own drag/drop for
  the same hover events (broke reordering outright — fixed by removing it in
  `062c2fa`).
- `onMove` checking `evt.to` (the column container, constant throughout a
  drag) instead of `evt.related` (the actual hovered sibling) — attach never
  armed at all (`cee6fbf`).
- Final shape (`8282461` onward): the attach handle starts a plain native
  pointer drag that never registers with SortableJS, so the column's Sortable
  instance is completely undisturbed during an attach-drag, and ordinary
  card dragging is unaffected by anything attach-related.

If sub-video attach ever needs rework, keep it isolated from `cardSortable` —
don't fold it back into a nested/second Sortable instance, that's the specific
approach already proven unreliable here. `DROP_DWELL_MS` is 40ms (practically
instant) rather than the ~600ms it started at, because starting this drag at
all already requires deliberately grabbing the dedicated handle — there's
nothing accidental left to guard against once that's true.

## Do Fast pinning uses two independent order counters, not one

When a column's on-screen order is persisted (`cardSortable`'s `onEnd`), cards
are split into `do-fast` and everything-else, each getting its own 0-based
`order` counter (`fastIdx`/`restIdx`). This is why a card dragged to visually
sit "above" a Do Fast card doesn't unpin anything — it only ever records its
position within its own group. The sort in `renderFolderBody` (`if (a.doFast
!== b.doFast) return a.doFast ? -1 : 1;` before the `order` comparison) is
what actually keeps Do Fast on top regardless of stored `order` values. The
same two-tier pattern is reused for To-Do Videos (`doFastTodos`/`otherTodos`
in `renderTodoPanel`). Recording-status cards get a third tier above even Do
Fast (see the sort comment in `renderFolderBody`) since "happening right now"
outranks priority — don't merge these into a single sort key without
re-deriving all three tiers' precedence.

Reordering only ever persists for the fully-rendered list: a collapsed
"Finished" column only shows `FINISHED_COLLAPSED_COUNT` (3) cards, so
`onEnd` checks `evt.to.dataset.fullList === 'true'` and, if false, calls
`renderFolders()` to snap the drag back to canonical order instead of
persisting a reorder computed from a partial on-screen list.

## Advanced Config panel and the GitHub PAT note

The `<details class="advanced-config">` block in the Config panel deliberately
mixes two unrelated things: real dangerous controls (disk-cleanup on/off,
dry-run off, Drive-root-folder migration) and a plain-text, non-interactive
note near the bottom naming a GitHub PAT (`ghazzy-streaming-rig-readonly`,
read-only, used for `git clone`/`git pull` of a "clip-tool" repo onto Ghazzy's
separate physical streaming rig) with its expiry date (Jul 7 2027). This is
not a leaked credential — no token value is present, only its name, purpose,
and expiry — and it's there on purpose (commit `9c196b0`): so that if clip-tool
auth on the streaming rig starts failing around that date, there's an obvious
explanation on hand instead of a mystery. Don't remove this note as "stray
scope creep in a video-pipeline board" — it's a deliberately-placed reminder,
not documentation drift. If the token is ever rotated or actually expires,
update the date/name here rather than deleting the note.

Every other Advanced Config field follows the same "explicit Save + confirm"
pattern as the main Config panel (see below) — nothing here saves on blur.

## Config panel: every save requires an explicit click + confirm, not just the dangerous ones

`renderConfig()`'s Save button only appears once a field's value actually
differs from what's loaded (commit `4fe64e6` replaced auto-save-on-blur with
this for exactly this reason: tabbing through fields or clicking the info tag
next to a field shouldn't be able to silently commit a value nobody meant to
finalize). `DISK_CLEANUP_DRY_RUN` turning `false` and `DISK_CLEANUP_ENABLED`
turning `false` get their own specific, scarier confirm text (real files start
getting permanently deleted; the drive stops being watched at all,
respectively) — every other key still gets a confirm, just a generic one. If
adding a new config key, don't skip the confirm dialog even for something that
looks harmless; the pattern here is "always confirm," not "confirm only the
scary ones."

`CONFIG_KEYS` / `ADVANCED_CONFIG_KEYS` / `SHORTS_CONFIG_KEYS` are three
separate arrays feeding the same `renderConfig()`/`CONFIG_DESCRIPTIONS` — a
key's presence in `ADVANCED_CONFIG_KEYS` (currently just the two disk-cleanup
booleans) is what puts it behind the Advanced `<details>` instead of the main
panel; there's no other flag or convention marking a key as dangerous.

## Cross-repo relationship — this repo has zero visibility into the other two

This repo cannot see `../ghazzy-video-pipeline` or
`../ghazzytv-24-7-stream-tool`'s code at all; every comment in `index.html`
that references "the streaming-PC app," "`driveSync.js`," "`clipState.js`,"
`STATUS_HEARTBEAT_SECONDS`, or `webapp/SETUP.md` is pointing at files that
physically live in those sibling repos on disk, not anywhere in this one.
When a comment's claim about *why* the other side behaves a certain way needs
verifying, go read it there — don't guess from this file alone. Rough division
of responsibility, as far as this file's own comments describe it:
- `../ghazzy-video-pipeline`: the actual streaming-PC app — writes `pipeline`/
  `folders` docs, `system/liveStatus`, `system/diskCleanupStatus`,
  `system/appLog`; reads `config/settings` (the knobs this Config panel
  writes) and reacts to `liveStatus.forceCloseRequestedAt` /
  `liveStatus.diskCleanupCheckRequestedAt` commands this file sets. Also owns
  the Firestore Security Rules / `allowlist` collection referenced above.
- `../ghazzytv-24-7-stream-tool`: the rerun-channel PC — writes
  `system/rerunStatus` only. This file only ever reads it; nothing here
  writes back (there's no rerun equivalent of the Force-Close/Check-Now
  buttons, deliberately).

## Video assets menu + published scripts (added 2026-11-21)

No longer a one-file repo: `script.html` + `scripts/`, `tierlist.html` (3.30 builds,
published by `publish.bat` in the work folder) and `tierlist-poe2-leagues.html` live next
to `index.html`. Still no build step.

- **Scripts are written elsewhere.** Brainstorm, script writing and b-roll all live in
  `../kikis-shorts-tool`'s **Video Studio** tab and run on the editor's PC. This repo is
  only the finished result Ghazzy reads. (A first version put that UI here as
  `studio.js` talking to localhost; the user moved it into the shorts tool the same day -
  don't bring it back.)
- **Publish** in the shorts tool writes `scripts/<slug>.json` (talking points only - no
  sources, b-roll or notes) + updates `scripts/index.json`, then commits and pushes.
  `script.html` lists them; `script.html?s=<slug>` renders one. GitHub Pages is public,
  so anything published is readable by anyone with the URL.
- `script.html` renders talking-point formatting with the same rules as the shorts tool's
  studio.js (`+ ` green, `- ` red, `! ` amber, `> ` quote, `**bold**`, `==highlight==`) - keep the
  two `lineKind`/`fmt` functions in sync.
- **script.html list page = scripts first.** "📝 Video scripts" (newest first, added/updated dates from
  index.json `created`/`updated`) is always visible; "💡 List of ideas" is a collapsed dropdown above it.
  The ideas is the board's to-do rows
  (pipeline `status=='Idea'`, live, add/rename here; checklists/Do Fast/delete still on
  `./?view=todo`, which the menu no longer links - only this page does). "📝 Finished video
  scripts" = scripts/index.json. Per-script title overrides and the "Script recorded" tick live in
  Firestore `config/script-status` `{scripts:{slug:{title, recorded, recordedBy, recordedAt}}}`
  (setDoc merge) - NOT in the published JSON, so re-publishing never resets a rename or a tick.
- **Editing + notes on scripts** (script.html; Google sign-in + allowlist like the board): the
  reading view has NO buttons - double-click (double-tap on phones) a line to edit it in place or
  switch to "add a note". Stored in Firestore `config/scriptnotes-<slug>` `{notes:[...]}`, type
  `edit` (quote = published text, text = new text; newest per line shown, dotted underline, original
  in the tooltip; saving the original text removes it) or `note` (quiet italic line under the
  bullet, ✓ done on hover). Deliberately separate from `scripts/<slug>.json`, which Publish
  overwrites - the user asked that re-publishing never touches Ghazzy's edits/comments. Anchored by
  `quote`; if a re-publish changes that line they show at the end of the section - unless the
  edit's new text is now in the published section (editor merged it), then it's hidden. No usernames are
  shown (tooltip only), no section times, pros/cons are a faint text tint ("Your take" keeps its box).
- script.html renders `![caption](scripts/img/<slug>/<file>)` screenshots (click = full size) and
  `[text](https://…)` / bare https links (new tab). Only http(s) and `scripts/img/` become links/images.
- **To-Do rows** get a `scriptSlug` field (no rule change): the "📄 Attach script…"
  select lists `scripts/index.json` (fetched once at boot by `loadPublishedScripts`) and
  a "📄 Script" link appears next to the title.
- **Header (simplified 2026-11-21):** one **📋 To-Do Videos ▾** dropdown (`#assetsMenu`) holds
  everything video-related - Video scripts (`script.html`, which includes the ideas list) and
  Open tierlist (`tierlist-blank.html`). 24/7 Stream / Config are plain links to `?view=stream|config`; **Shorts deliberately
  stays a same-page toggle** (`toggleShortsPanel`) - user asked to keep its old behaviour.
  `?view=` makes index.html show only that panel full-page (`VIEW_PANELS`, `body[data-view]` CSS);
  no view = the folder board. The old toggle functions still exist but nothing in the header
  calls them. + Create Folder / Show Archived Folders live in `.folders-toolbar` above the folders.
- **Board header links open in a new tab** (`target="_blank"`: menu items, 24/7 Stream, Config).
  Links *inside* script.html (opening a script, ideas' script links) stay same-tab. User preference.
- **Tierlists:** the menu opens a blank board; switching happens inside the tierlist via the
  header picker (`#presetPick`). Names + custom boards are a shared registry in Firestore
  `config/tierlist-boards`; renaming = editing the big title (`registryRename`). Custom boards are
  `tierlist-blank.html?b=<id>` (state in `config/tierlist-b-<id>`); 🗑 only removes custom ones.
  The picker/registry code is injected by `tierlist_registry.py` (kept in the LeagueTierlist work
  folder) into tierlist-poe2-leagues.html and the 3.30 source; `tierlist-blank.html` is regenerated
  from the leagues page - edit the leagues page + rerun, don't hand-edit the blank one.
- `tierlist-poe2-leagues.html` is the 3.30 page made generic: cards are `{id, n, sub, tint,
  img?}`, `EMBLEMS` holds hand-drawn SVG watermarks per league id, live sync to
  `config/tierlist-poe2-leagues`. New preset = copy it, change `DEFAULT_CARDS`, `KEY`, title,
  doc id. Card backgrounds are official key art in `tierlist-art/<card id>.jpg` (720px crops from the GGG
  press kits - pathofexile2.com/edict, /druids, /ancients each link a ~550 MB PressKit.zip; only the
  needed PNGs were pulled via HTTP range reads - plus the Huntress panel from /hunt and the Hooded
  Mentor key art from the user's 1.0 asset folder). `ART[id]` is looked up in `paint()` so boards
  already saved in Firestore without `img` still get the art; the SVG emblem shrinks to a corner mark.

- `tierlist-poe2-minions.html` (added 2026-12-10): "PoE 2 1.0 Minion Builds" preset, a copy of the
  leagues page with Ghazzy's starting placement (`DEFAULT_PLACED`, rest in `???`), doc
  `config/tierlist-poe2-minions-1.0`. Art = official ascendancy illustrations from poe2db.tw
  (`BaseClassIllustrations/*Ascendancy.webp`) cropped to `tierlist-art/m10-*.jpg`. Only real 1:1 ascendancy
  builds name one (Gemling, Chayula, Varashta, Spiritwalker, Smith of Kitava); the rest keep generic subtitles
  and the art is just mood - the user asked for generic over guessed (and no Knight). The registry script
  patches its picker too.

## Bingo (`bingo.html`, added 2026-12-07)

"🎲 Open bingo" in the To-Do Videos menu. Same pattern as `tierlist-blank.html` (localStorage +
Firestore live sync + board picker), but a bingo card: default board = "Patch Notes Bingo" (PoE 2,
35 seed predictions in `DEFAULT_ITEMS`, starts as a random 5x5 card with a FREE middle). State is one
JSON blob: `{title,size,free:{on,text},style:{mark,markColor,accent,cell,free,ts,banner,diag},items,
cells,marked,pool}` in `config/bingo-default`; custom boards are `bingo.html?b=<id>` ->
`config/bingo-b-<id>`, names in `config/bingo-boards`. Edit mode: drag pool <-> grid (drop on a filled
square swaps), click = edit, right-click = back to pool, ⚙ Board settings (3x3-7x7, free square,
stamp symbol/colours, text size, banner text, diagonals). Present (P): click = stamp; completed
rows/columns/diagonals glow and flash the banner. Firestore rules must allow these `config/` doc ids
the same way they allow `config/tierlist-*`.

