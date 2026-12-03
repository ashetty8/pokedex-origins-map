# Pokédex Origins Map

What Bulbapedia says each Pokémon was drawn from, as a browsable map: 1,025 Pokémon,
~3,900 referents, ~2,600 clusters, 59 families, in ten categories.

Published as a private Claude Artifact: https://claude.ai/artifact/FP9NhVBPPv8ozSKYAfhBR8

## What is in here

| Path | What it is |
|---|---|
| `app/index.html` | Markup and head — 80 lines. |
| `app/style.css` | Every style the page uses. |
| `app/app.js` | The whole application: data loading, the three views, the map, the flag store. |
| `data/map_data.json` | The dataset, one key per line so corrections read as diffs. The source of truth. |
| `data/dex_text.json` | Every Pokémon's Pokédex entries and biology fields — the second source layer. Built. |
| `work/dex_candidates.md` | Links the entries suggest and the Origin sections never had. For a human to read. |
| `data/geo.json` | The atlas layer: a place table and one row per placed referent. Built, not edited. |
| `data/world.json` | Country outlines, already projected to the page's own coordinates. Built, not edited. |
| `data/geo_raw.json`, `data/geo_deep.json` | What the two Wikidata passes found, before they are merged. |
| `dist/` | What gets published: the three app files plus a minified `map_data.json`. Rebuilt by `flagkit build`, never edited. |
| `flagkit.py` | Inspect and edit the dataset safely: every write recomputes counts and refuses to save if integrity breaks. |
| `data/applied_build.json` | The generator build the corrections in `map_data.json` were made on. Guards against a rebuild silently dropping them. |
| `tests/test_flagkit.py` | Exercises every write command against a copy of the real data. No framework; run it directly. |
| `tests/test_app_render.js` | The page's render paths, run against `app/app.js` itself. macOS only (`osascript`). |
| `SKILL.md` | The working loop: read flags, diagnose, fix, publish, commit. |

`data/sprites.json` and `data/form_sprites.json` are ~2 MB of base64 PNGs. They used to live in
the artifact only, which was fine while the artifact was the only place the page ran; the static
site has no such store, so they are in the repo now and `build` copies them like any other asset.

## Publishing

```bash
python3 -I flagkit.py build        # assemble dist/
```

`dist/` is the whole site — eight files, 3.3 MB, no server and no build step beyond this copy.
Editing it directly is pointless; the next build overwrites it. It goes to two places:

- **The Claude artifact**, where the flag store exists. Publish `dist/index.html` with the
  others as its files, then `flagkit.py published stamp <version-id>`.
- **GitHub Pages**, from `.github/workflows/pages.yml` on every push to `main`. The workflow
  runs `check` and the tests first, because a dataset that fails integrity should not reach
  the web, and builds with `--bust` so each asset URL carries its own content hash. Pages
  serves everything `max-age=600` on its own clock, so without that a returning visitor can
  pair a fresh `index.html` with yesterday's `geo.json`.

The site has no Flags tab. Flagging needs somewhere to put a flag and only the artifact has
one, so on the site the tab, the ⚑ button and the form are all absent rather than present and
inert — `FLAGGING` in `app.js` decides, from the same runtime test as everything else.

The page detects which it is in — `window.claude.use` exists in one and not the other — and
everything except flagging behaves identically.

## The atlas

The **Atlas** tab plots where each design came from. Nothing about it needs a
tile server or a map API: `tools/worldgen.py` pre-projects Natural Earth 110m
outlines (public domain) into plate carree path data the page draws as SVG, so
the land takes its colours from the page's own theme and works offline.

Where a referent is *from* comes from Wikidata, in two passes, merged with the
culture areas the dataset already carries:

```bash
python3 -I tools/geofetch.py     # the referent's own item: endemic to, country of origin, coordinates…
python3 -I tools/geodeep.py      # one hop out: what it is an instance of, part of, or whose culture it is
python3 -I tools/geobuild.py     # merge both with the families' own `rg` regions -> data/geo.json
python3 -I tools/worldgen.py <countries-110m.json>   # only when the outlines change
```

Both passes query the Wikidata Query Service a few hundred articles at a time
and cache in `tools/.geocache.json` / `tools/.geodeep.json`, so a stopped run
continues. Roughly 935 of 3,890 referents land somewhere — a chandelier has no
homeland, and the map says so by leaving it off rather than guessing. A pin
placed by culture area is drawn dashed, because "Celtic & British Isles" is a
region, not a coordinate.

## The second source layer: Pokédex entries

Every referent in `map_data.json` comes from one place, Bulbapedia's per-Pokémon **Origin**
section, which says what the *design* was drawn from. It is short and selective. Paras is the
case that made this worth building: its Origin section names a cicada nymph and the tochukaso
fungus, both already referents, and only the Pokédex entries say that the fungus drains its
host and gives it orders. Parasitism — the thing the design is actually about — was nowhere on
the map, and could not be found by searching the dataset for it, because no referent was it.

That gap then got filled from **Bulbapedia**, not from this layer: shown that Paras and Parasect
had nowhere to hang, a flag session re-read the Origin section, found it calls the fungus "an
endoparasitoid that replaces the host tissue", and added `parasitism` as an ordinary referent
with no `dx` marker. `commensalism` and Remoraid/Mantine went the same way. That is the method,
not a failure of it: a gap this finds is a prompt to re-read the Origin section first, and a
dex-derived link is the right answer only where Bulbapedia genuinely does not say it.

```bash
python3 -I tools/dexbuild.py            # fetch; writes data/dex_text.json
python3 -I tools/dexbuild.py --no-fetch # rebuild that file from the cache alone
python3 -I tools/dexmine.py             # propose links; writes work/dex_candidates.md
```

`data/dex_text.json` is every English Pokédex entry for all 1,025 species, with the paired-game
reprints folded together and the games that printed each distinct text kept alongside it, plus
the biology fields `attrs` has no room for — habitat, shape, growth rate, mythical — and the
abilities, which are ecology under another name. It is **beside** `map_data.json` and not in
it: that file carries hand corrections a regenerated dataset would take with it, and the page
already fetches a megabyte of it on load. The raw PokéAPI responses cache under `work/dexcache/`
(gitignored, ~300 MB) so a stopped run continues and the API is asked once.

`tools/dexmine.py` reads it and writes a candidate list for a human to argue with — never into
the dataset. Its lexicon pass is the point: an Origin section names *things*, and the entries
describe *what those things do to each other*, so the ecological relationships are written out
by hand with the phrasings the games use, each saying which existing referent it would hang off
or that none exists. Precision over recall: a term under six characters never matches, and a
term that would attach to more than 24 species is refused as too broad and listed as refused.

### On the page

A species card shows its entries under the referent bands, as the first column of a
field-guide entry: a facts line (genus, types, habitat, size, abilities — an ability is ecology
written as a game mechanic), then each distinct entry with the games that printed it.

The game list is on the page rather than only in the data, because it is the one thing that
tells a reader how much weight a line carries. An entry kept across three or more generations
gets a solid rule in the `--entry` colour and says so; one printed in a single game gets a
dotted rule, softer text and "one game only". It reads "in 3 generations" rather than "held
for 3", because the generations need not be consecutive — a remake reprints a Red entry two
generations later, which the `Gen I–III` range already shows.

`flagkit build` copies `dex_text.json` into `dist/` minified (1.5 MB, 399 KB gzipped) and the
page fetches it **lazily**, on the first species panel you open, memoised the same way
`ensureGeo` is. It is not on the load path: the page already pulls ~3 MB, and nobody who never
opens a Pokémon should pay for this. One file rather than 1,025 per-species files because an
artifact publish carries at most 255 files, so per-species would take five publishes and make
every later publish a thousand-file operation; sharding by generation was the other candidate
and buys little, since anyone comparing a Bulbasaur with a Pecharunt fetches two shards anyway.

### Not done: the Origin prose itself

The dataset stores referents *derived* from Bulbapedia's Origin section and never the prose, so
a card can say Paras is drawn from a cicada nymph but not *what Bulbapedia said*. Measured, not
estimated — four pages sampled through the API on 2026-12-02:

| Section | Average | For 1,025 species |
|---|---|---|
| `=== Origin` | 1,281 chars | ~1.3 MB wikitext |
| `==== Name origin` | 499 chars | ~0.5 MB |
| `=== Concept and development` | 283 chars | ~0.3 MB |
| `== Biology` | 2,605 chars | ~2.7 MB |

**It is reachable, which is not the same as permitted.** `/wiki/<page>` and `?action=raw` both
return 403, but one request to `/w/api.php?action=parse&prop=wikitext` returned 200 with the
whole page — so this would be a `dexbuild.py`-shaped script rather than a browser job, and the
note that used to say otherwise was wrong. But a host that blocks two routes to non-browser
clients is signalling something about automated access, and a third endpoint answering is as
likely an oversight as an invitation. Treat the route as unconfirmed and the permission as
unanswered; one probe is not a survey, and "it answers" is a separate question from "we may".

Two things make it more than a text dump. `Origin` sits at level 3 **under `Trivia`**, with
`Name origin` at level 4 beneath it, so a naive `== Origin ==` match finds nothing. And the
wikitext carries the links: `{{wp|Parasitoid|endoparasitoid}}` and `[[tochukaso]]` are exactly
the mapping from prose to Wikipedia article that the `w` field holds — which means ingesting
the prose would also let us audit every referent's title against the sentence it came from.

The real cost is not the fetch. It is a wikitext-to-prose converter (`<ref>` blocks, which
Bulbasaur's section is thick with, `{{wp|…}}`, `{{p|…}}`, `{{Bulbanews|…}}`, italics) that has
to be read against a sample before it is trusted — call it an afternoon. And a licensing
decision, which is the part worth deciding first: Bulbapedia is CC BY-NC-SA 2.5, and storing
a few derived referent names is a different act from republishing 1.3 MB of its prose in a
published artifact. That needs per-section attribution and share-alike on the page.

The same question already applies to `dex_text.json`, which is the honest way to put it: the
8,415 Pokédex entries are copyrighted game text, stored and served verbatim. Keeping the
artifact private and the project non-commercial is most of what makes that ordinary
fan-project territory, and it is the same class of question as the Origin prose rather than a
different one — so whoever decides the second should know the first is already in flight.

### Provenance: the `dx` field

A link made this way is a different kind of claim from everything else in the map — in-universe
behaviour and ecology, not a real-world design source — and if the two were merged the page
would start asserting things Bulbapedia does not. So a referent carries `dx`: the sorted list of
species ids whose link came from Pokédex entries.

It is a **list and not a flag** like `x` or `i`, because provenance belongs to the *link* and
not to the referent. `symbiosis` holds Binacle and Barbaracle because Bulbapedia says so, and
would hold Paras because its entries do; one flag on the referent would relabel the first two
to describe the third. Three consequences, all enforced rather than remembered:

- a dex link does not put a category on the Pokémon's card (`species_kinds` holds it out, the
  same way it holds out an allusion) — otherwise Paras would quietly read as a "concept" Pokémon;
- `check` refuses a `dx` that is not a sorted, unique, non-empty subset of `s`;
- `patch apply` restores both the marker and the species membership, because the generator reads
  Origin sections and will never make one of these links — a rebuild would otherwise drop the
  whole layer with nothing left to say so.

On the page the species card gains a third band, **From the Pokédex**, under Design and
Inspiration: dotted chips in their own colour behind a left rule, with a line saying what the
distinction is. Solid is a design source, dashed is an allusion, dotted is the Pokédex.

```bash
python3 -I flagkit.py link-ref "symbiosis" 46 47 --dex   # attach, and record where it came from
python3 -I flagkit.py set-dex "parasitism" on            # a referent this layer invented outright
```

## Checking the Wikipedia links

```bash
python3 -I tools/wikiaudit.py data/map_data.json        # inferred referents only
python3 -I tools/wikiaudit.py data/map_data.json --all  # every referent with a title
```

Asks Wikipedia for the first paragraph behind every title the dataset names and reports three
things: titles that no longer resolve, titles that land on a *disambiguation* page (a dead end
for anyone clicking through), and first sentences whose wording contradicts the category the
referent carries. It never edits anything.

Wikipedia rate-limits long sweeps, so answers are cached in `tools/.wikicache.json` and a later
run continues where the last one stopped. Read the wording mismatches with judgement: "is a
genus of dinosaur" trips the life rule, and recently extinct animals trip the prehistoric one.

## Tests

```bash
python3 -I tests/test_flagkit.py
```

45 cases: every write command, the guard rails that must refuse rather than corrupt, the
rebuild path, and the dex-derived `dx` provenance. Run it before publishing a data change.

```bash
osascript -l JavaScript tests/test_app_render.js      # from the repo root
```

20 cases for the page's render paths, run against `app/app.js` itself — the species card's two
hosts, the field guide's shape, and the cold path where the Pokédex entries arrive after the
card is drawn. That last one is why the file exists: a first visit sat on "Reading the
Pokédex…" for ever, because the arriving entries redrew the side panel while the field guide
was what asked, and every test that ran the card against data already in hand passed. These
drive the fetch cold on purpose. macOS only — it borrows JavaScriptCore through `osascript`,
since the page has no build step and the repo has no node dependency.

## The correction loop

Readers flag mistakes from inside the page. Flags land in the artifact's `corrections`
collection, each naming a target (a referent, a cluster, a category or a Pokémon) and what
looks wrong. The loop in `SKILL.md` works through them: diagnose against the data, decide
whether it is a data error or a rendering one, fix, publish, and write back what changed.

## Hand edits and rebuilds

`map_data.json` carries a `meta.build` from the generator that produced it, and corrections
are made in that file rather than in an overlay beside it. The one thing that can undo them is
a freshly generated dataset dropped over the top: it parses, it passes `check`, and the work is
simply absent, because the evidence left with the file.

So the build the corrections sit on is recorded in `data/applied_build.json`, and `check`,
`build` and every write command refuse to run while the two disagree. Nobody has to remember;
the tool stops you.

```bash
python3 -I flagkit.py patch apply <fresh.json>  # replay the corrections onto the new build
python3 -I flagkit.py rebased                   # then record the build they now sit on
```

The replay recreates families and grouping clusters, refiles referents, rebuilds every count,
and reports two lists for a human to settle: what the overlay knows that the new build lacks,
and what the new build has that the overlay does not — merged-away duplicates reappear there.

## Checking your work

```bash
python3 -I flagkit.py check
```

Catches orphans, clusters with two parents, `p` that disagrees with a parent's child list,
family listings that name clusters filed elsewhere, regions holding clusters of another
family, stale subtree totals, stale own-referent counts, and `leaf` markers that disagree with
the referent count. It has caught several of my own mistakes; run it before publishing.

## Sources and licensing

Map outlines are [Natural Earth](https://www.naturalearthdata.com) (public domain) and the
origin geography is from [Wikidata](https://www.wikidata.org) (CC0).
Origin text is from [Bulbapedia](https://bulbapedia.bulbagarden.net) (CC BY-NC-SA 2.5);
species data and sprites are from [PokéAPI](https://pokeapi.co). Pokémon is © Nintendo /
Creatures Inc. / GAME FREAK Inc. This is a non-commercial fan project — keep the repository
private unless you have checked what those terms allow.
