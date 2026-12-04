---
name: pokedex-flags
description: Work through the open flags on the Pokédex Origins Map artifact — read them from the artifact database, diagnose each against the local dataset copy with flagkit.py, fix the page or the data, publish, and mark the flag applied. Use when the user says "flags", "review flags", "fix the flags", or names a flag on that map.
---

# Pokédex Origins Map — flag loop

The map is artifact `https://claude.ai/artifact/FP9NhVBPPv8ozSKYAfhBR8`. Its viewers file
flags into the artifact database collection `corrections`. This skill is the cheap loop for
clearing them.

The project is a git repo at `~/pokedex-origins-map` (`ashetty8/pokedex-origins-map`,
private); every path below is relative to it, so `cd` there first. Edit `data/map_data.json` through flagkit and `app/index.html` / `app/style.css` /
`app/app.js` by hand; `python3 -I flagkit.py build` assembles `dist/`, which is what gets
published. Treat `data/` and `app/` as the current published version.

## The rules that keep this cheap

1. **Never read the artifact's HTML into the conversation to find something.** `grep -n` it in
   `app/app.js` (or `app/index.html`, `app/style.css`) and read only the lines you will change.
2. **Never dump `map_data.json`.** It is ~940 KB. Ask `flagkit.py` instead; it prints lines, not
   blobs.
3. **No screenshots for anything the data or the DOM can answer**, and never a second screenshot
   of the same screen. Most flags are settled by `flagkit.py show` plus the page source.
4. **One batch write at the end**, not a write per flag.
5. A `map_data.json` edit lives only in the published JSON and is overwritten whenever the
   dataset is regenerated (`meta.build`). Do **not** say so in the flag note — the tool guards
   it now; see "Surviving a rebuild". **Geography is different:** a pin belongs in `data/geo_hand.json`,
   which the generator reads as its strongest source, so it survives. Never hand-edit a pin
   into `data/geo.json`; that file is generated output.

## Loop

### 1. Read the open flags

```
ArtifactData action=query url=<artifact> collection=corrections
  query={"where": [["status", "not-in", ["done", "declined"]]], "limit": 50}
```

Each doc: `targetType` (`referent` | `group` | `node` | `species` | `place`), `target`, `label`,
`issue`, `suggestion`, `note`, `status`. `node` covers a category, branch, family or region — the
page files all four under that one type. `place` is a pin on the Atlas tab, and its target is the
place name as `data/geo.json` spells it. Fix geography in `data/geo_hand.json` and re-run
`python3 -I tools/geobuild.py`, never in `map_data.json` and never in `data/geo.json` itself:

```json
{"place":   {"<referent>": {"place":"Mongolia","lat":46.0,"lon":105.0,"q":"Q711","why":"..."}},
 "unplace": {"<referent>": "why it is from nowhere"}}
```

`place` pins a referent and `unplace` suppresses whatever the passes found; `why` is shown on
the card, so write it for a reader. Use a place name and coordinates that already appear in
`data/geo.json` so one place keeps one pin, and omit `q` for one of our own culture areas —
the card then reads it as an area rather than a spot. If a hop put the referent somewhere
absurd, fix the hop in `tools/geodeep.py` (`BROAD`, `SCRIPTISH`, and the rule that refuses a
parent naming several places) rather than papering over it here.

### 2. Refresh the working copies if the session is new

```
Artifact action=read url=<artifact> paths=["map_data.json","index.html"] out_dir=~/pokedex-origins-map/work
```

Save the dataset over `data/map_data.json` (run `flagkit build` after). Compare `meta.build`
with what the flag notes mention:
a flag applied under an older build may have been regenerated away.

### 3. Diagnose each flag — data or page?

```bash
python3 -I flagkit.py show "<target>"        # referent / cluster / family, counts and all
python3 -I flagkit.py species "<target>"     # the Pokémon under it, with form-sprite overrides
python3 -I flagkit.py where Ponyta           # which referents and clusters a Pokémon hangs off
python3 -I flagkit.py grep aspen             # find the real spelling
```

- The numbers are wrong, something sits in the wrong family, two clusters should be one → **data**.
- The number is right but the panel or the map does not show it → **page**. Find the code with
  `grep -n` in `app/app.js`; the render paths are `renderDetail` (side panel), `drawGraph`
  (map), `drawAtlas`/`atlasPlaces` (the Atlas tab), `groupNode`/`childrenOf` (what is openable),
  `render` (lists).
- A flag can be neither: Bulbapedia may simply say what the page says. Then reply, do not patch.

### 4. Fix

Data — these recompute every count and refuse to save if integrity breaks:

```bash
python3 -I flagkit.py move-family "mudskipper" "Fish"
python3 -I flagkit.py nest "zebra foal" "zebra"
python3 -I flagkit.py unnest "<cluster>"
python3 -I flagkit.py merge "<from-cluster>" "<into-cluster>"
python3 -I flagkit.py set-kind "<referent-or-cluster>" "<kind>"
python3 -I flagkit.py regroup "<new>" "<parent-or-family>" "<cluster>"...
python3 -I flagkit.py rename "<old cluster>" "<new cluster>"
python3 -I flagkit.py split-family "<old>" "<new>" "<top-level cluster>"...
python3 -I flagkit.py rename-family "<old>" "<new>"
python3 -I flagkit.py merge-ref "<from referent>" "<into referent>"
python3 -I flagkit.py check                  # always ends clean before you publish
```

Add `--dry` to see the summary without saving. For an edit flagkit has no command for, patch
`data/map_data.json` with a short python heredoc and then run `check` — it catches stale `tn`,
stale family `n`, `leaf` flags that disagree with the referent count, orphans and double parents.

Page — edit the file in `app/` with a python heredoc (exact-match replace, assert the
count is 1), keeping the file's own comment voice.

### 5. Publish

```bash
python3 -I tests/test_flagkit.py && python3 -I flagkit.py build
```

```
Artifact url=<artifact> file_path=~/pokedex-origins-map/dist/index.html
         files={"style.css": ".../dist/style.css", "app.js": ".../dist/app.js",
                "map_data.json": ".../dist/map_data.json",
                "world.json": ".../dist/world.json", "geo.json": ".../dist/geo.json"}
```

Pass every file whose content changed; files left out keep their published version, which is
how `sprites.json` and `form_sprites.json` survive without being in the repo. If another writer published in between, the call is
refused and hands back a diff — merge it into the file in `app/` and publish again. A publish that
is refused as "identical content resent" goes through on a straight retry.

A third refusal says a file's "published content is not what you last saw". That guard tracks
what **this session** has read through the Artifact tool, not what the tree holds: having the
live bytes through a merge, and having proved the tree builds to them, does not satisfy it.
Read the named files again and publish — and read them to a directory, never into the
conversation:

```
Artifact action=read url=<artifact> paths=["app.js","style.css"] out_dir=work/live
```

Then confirm your change sits on top of what came back, by diffing rather than by assuming —
`diff work/live/app.js app/app.js` should show only your own edit.

Afterwards, record the version id the publish returned, which is what lets the next session
know the artifact is still where this one left it:

```bash
python3 -I flagkit.py published stamp <version-id>
```

**Then push, in the same breath.** Publishing puts the page where every session can fetch it;
pushing is what puts the *source* there. Between the two the artifact is the only copy of the
work, and the next session meets that as a refusal rather than as anything written down.
`stamp` now says so when the commit is on no remote yet, and the warning is worth acting on
rather than reading past.

If the push **fails** — github.com was unreachable from a sandbox for 75 seconds at a time on
2026-12-03, twice in a row — then say so loudly, in the repo and not only to the user: the
next session needs to know the artifact is ahead of every tree *before* it hits the refusal.
The work survived that day only because `published seen` stopped the next tree from building
over it, and the live files had to be fetched back out of the artifact and adopted. The
discipline was not what was missing; a note anyone else could read was.

### 5a. Before you build: is the artifact still where we left it?

The refusal above only guards the files you actually send. A file you leave out is a file
you can revert without ever being told — `build` copies `app/` into `dist/` and the publish
sends it. Nothing in the repo can see that, because the evidence is the version id, so bring
it in before you build anything:

```
Artifact action=list scope=files url=<artifact>
```

```bash
python3 -I flagkit.py published seen <the version id in that listing>
```

If it is not the id we stamped, `build`, `check` and every write refuse until the live files
are in `app/`:

```
Artifact action=read url=<artifact> paths=["app.js","style.css","index.html"] out_dir=work/live
```

```bash
python3 -I flagkit.py published adopt work/live
```

**The guard tracks what this SESSION has read, not what git holds.** Having the
live bytes through a merge, and proving your tree builds to them, does not
satisfy it: the Artifact tool wants the version read in this conversation
before it will accept a publish onto it. That is not a bug — it is the whole
point, since what went wrong is always a session acting on a stale picture —
but it costs calls if you expect git to count. Read to `out_dir` rather than
into the conversation and it is cheap: the files land on disk, the version is
registered, and `app.js` never enters the transcript.

Read the diff it leaves and commit it on its own — that is somebody else's work arriving, and
it should not ride into history inside a commit about a flag.

### 6. Commit what changed

The repo is `ashetty8/pokedex-origins-map` (private), checked out at `~/pokedex-origins-map`,
and `CLAUDE.md` says to work in a worktree, because several sessions write to it at once. So
**add the files you changed by name** — never `git add -A`, which would sweep up whatever
another session has half-finished in a shared tree:

```bash
git status --short
git add data/map_data.json data/published.json
git commit -m "<what changed, and the version id>"
git push
```

`data/map_data.json` diffs show the correction itself, so the commit is the record; there is
no separate overlay file to keep in step.

A worktree branch is not the map. `app/` and `data/` on `main` are supposed to BE the
published version, so a branch that has been published and left unmerged makes that false for
everyone else. Merge it when the work is done, and check the claim rather than assuming it:

```bash
git -C ~/pokedex-origins-map merge --no-ff <branch> && git -C ~/pokedex-origins-map push
```

```bash
python3 -I flagkit.py build && shasum -a 256 dist/app.js dist/style.css dist/geo.json dist/map_data.json
```

Those hashes should be the ones the artifact's file listing prints. If they are not, `main`
does not build to what is live, and saying otherwise is the mistake this whole section exists
to stop.

### 7. Mark them applied, in one call

```
ArtifactData action=batch url=<artifact> writes=[
  {"op":"update","collection":"corrections","doc_id":"<id>","if_version":<version>,
   "data":{"status":"done","note":"Applied in <version id>: <what changed, in one or two lines>."}},
  …]
```

`if_version` is the `version` from the read in step 1. Note what changed and why, and name the
version. That note is the whole of what the flagger gets, so spend all of it on their
correction — what you changed, and where you went against what they suggested and why.

**Nothing about builds, the generator or the overlay.** That hazard is ours, the flagger can do
nothing with it, and it is now guarded by the tool rather than by remembering to mention it
(see "Surviving a rebuild"). A note that ends in a disclaimer about `meta.build` has spent its
last line on the one reader who cannot act on it.

**A flag you decline gets `"status":"declined"`, not `"done"` and never left open.** The page
reads it as settled and shows it as "answered", so it stops counting against the open total and
stops coming back round the loop. Use it when the flag is wrong, when the page already says what
Bulbapedia says, or when the change would cost more than it is worth — and put the reasoning in
the note, because that note is the whole of what the flagger gets. Not every flag is a defect,
which is why the step 1 query excludes both states.

## Verifying without burning tokens

Order of preference:

1. **The data answers it** — `flagkit.py show` after the edit. Enough for every data flag.
2. **The page's own output as text.** The published page runs cross-origin inside claude.ai, so
   `read_page` and `javascript_tool` cannot reach it. Serve `dist/` locally instead — and note
   this replaces the `.claude/launch.json` route this file used to describe, which is now
   refused as oversight configuration:

   ```bash
   python3 -I flagkit.py build
   python3 -m http.server 8732 --directory <repo>/dist
   ```

   then `preview_start` passing a **`url`** (`http://localhost:8732`), which needs no
   launch.json at all. Being same-origin, `read_page`, `find`, `get_page_text` and
   `javascript_tool` all reach inside the page, so the DOM can be read rather than
   screenshotted. `dist/` already carries `sprites.json` and `form_sprites.json` — the repo
   holds them now, and `build` copies them — so nothing has to be fetched first.

   **Before any of that, try the public copy.** The same page is on GitHub
   Pages at `https://ashetty8.github.io/pokedex-origins-map/`, deployed from
   `main`. It needs no login, no server and no port, so the browser pane opens
   it directly — `preview_start` with that `url`, then `read_page` /
   `get_page_text` / `javascript_tool` as usual. Three sessions spent an
   afternoon working around a verification problem that this solves, because
   the artifact needs a claude.ai login the pane does not have and nobody
   thought to try the copy that does not.

   **It shows the page; it does not verify a publish.** Pages serves a
   different build of the same work: the workflow runs `build --bust`, which
   rewrites the `fetch("…json")` calls inside `app.js` to carry each file's
   content hash, so the site's `app.js` is 13 bytes longer per fetched file
   than the artifact's — 65 bytes and a different sha256 for the same source.
   It also deploys from `main` on GitHub's schedule, so it can lag or lead the
   artifact. Use it to judge how something looks. To verify a publish, hash
   `dist/` against the artifact's own file listing, which is step 6.

   Whether Bash may run that server **differs per session**: it was allowed in one session on
   2026-12-03 and refused by the classifier in another. If yours refuses it, ask the user to
   run the one line themselves; do not ask another session to run it for you, which routes
   around the decision your session was given.
3. **The public copy, to look at the page with no login and no server.** The site is also
   published at `https://ashetty8.github.io/pokedex-origins-map/`, which the browser pane
   opens straight — no sign-in, no port, no permission to ask for. It takes the same
   `#tab=...&sel=...` fragments, so `#tab=species&sel=species:3&poke=3` lands on a card.

   **It is not the artifact's bytes.** On 2026-12-03 its `app.js` was 225,643 bytes
   (`7e541d2a`) against the artifact's 225,578 (`d452c613`) — the same work, a different
   file, consistent with the cache-busted build `flagkit build --bust` makes for the site.
   It is also deployed from `main` on GitHub's own schedule, so it can lag or lead the
   artifact. Use it to judge how something looks; never as evidence that a publish carried.
   Verifying a publish is still hashing `dist/` against the artifact's file listing.
4. **One screenshot**, only for something genuinely visual — overlapping labels, a wrong sprite,
   a badge that should appear. On the live artifact you must drive by coordinates, since the
   frame is cross-origin. One is the budget.

## Surviving a rebuild

Corrections live in `data/map_data.json` itself — there is no overlay, by design, because
every field in one was a copy of a field here. The cost of that choice is a single hazard: a
freshly generated dataset dropped over the top takes the corrections with it, and the file
still parses and still passes `check`, because the evidence left with the file.

So the build they were made on is recorded in `data/applied_build.json`, and `check`, `build`
and every write command refuse to run when the dataset's `meta.build` no longer matches it.
You do not have to remember this; you will be stopped. When you are:

```bash
python3 -I flagkit.py patch apply <fresh map_data.json>
```

It reads the structure straight off `data/map_data.json` — where everything sits, never the
derived counts — and replays it onto the new build.

It recreates missing families and the grouping clusters this work invented, refiles referents,
rebuilds every family listing and count from the result, runs the integrity check, and writes
`<fresh>.patched.json`. It never deletes: it reports what the overlay knows but the build
lacks, and what the build has but the overlay does not — the second list is where merged-away
duplicates reappear, so re-merge those by hand and export again.

Put the result at `data/map_data.json`, then record that the corrections now sit on the new
build, which is what lifts the refusal:

```bash
python3 -I flagkit.py rebased
```

## What the dataset means

- `groups` — clusters. `m` own referents, `ch` child clusters, `p` parent, `f` family,
  `n` Pokémon from own referents, `tn` Pokémon in the whole subtree, `leaf: 1` when it has a
  single own referent (children do not affect it; the page recomputes leafness itself).
- `families` — `c` lists multi-referent clusters, `l` single-referent leaves, `n` Pokémon under
  the family, `b` its branch. Only un-nested clusters are listed.
- `referents` — `s` species ids, `g` its cluster, `k` category, `w` Wikipedia title, `i: 1`
  category inferred, `x: 1` an allusion rather than a design source.
- `formrefs[referent][species] = form slug` — the referent is about one *form*, so that form's
  sprite is the right face (`shetland pony` → `ponyta-galar`).
- `branches` — `kind → [[branch name, [families]]]`. A branch holding one family collapses.
