#!/usr/bin/env python3
"""The second source layer: every Pokemon's Pokedex entries and its biology.

Everything in map_data.json comes from one place — Bulbapedia's per-Pokemon
"Origin" section, which says what the *design* was drawn from. That section is
short and selective, and whole dimensions of a Pokemon's real-world grounding
never reach it. Paras is the case that started this: its Origin section names
the cicada nymph and the tochukaso fungus, but the thing the two of them are
*doing* — a fungus eating a living host and steering it — is only ever said in
the Pokedex entries, and parasitism was nowhere on the map. (It is there now:
being shown the gap sent a flag session back to Bulbapedia, which turned out to
say it too. Pointing at what is missing is most of the value here.)

So this fetches the other text there is, per species, and writes it beside the
dataset rather than into it:

    python3 -I tools/dexbuild.py               # resume; writes data/dex_text.json
    python3 -I tools/dexbuild.py --no-fetch    # rebuild the file from the cache only
    python3 -I tools/dexbuild.py --workers=4   # ask for fewer at a time

Why PokeAPI and not somewhere richer. Bulbapedia's "Biology" prose is better
written than any Pokedex entry, and its article HTML is behind a bot filter:
both /wiki/<page> and ?action=raw return 403.

    Correction, same day: /w/api.php is not behind that filter. One request to
    `action=parse&prop=wikitext` returned 200 and the whole page. The earlier
    note here said Bulbapedia was reachable only through a browser tool, which
    was true of the two routes that had been tried and false of this one.

    That is a fact about reachability and NOT a licence to sweep the site.
    A host that 403s /wiki/ and ?action=raw for non-browser clients is saying
    something about automated access, and a third endpoint answering 200 is as
    easily an oversight as an invitation; one probe is also not a survey. So
    nothing here fetches the prose, and nobody should build it on the strength
    of this paragraph alone. The README says what it would cost and which
    question comes first, which is the licensing one.

Serebii lays the entries
out per game and would have to be scraped out of HTML, with the same text
underneath — PokeAPI publishes exactly this as JSON, with a game list attached
to each entry, so there is nothing to parse and nothing to guess at. Bulbapedia
and Serebii stay what they are: places to check a hit by hand.

What is kept, and what the dataset already has. `attrs` in map_data.json
carries genus, colour, egg groups, height, weight, types, generation, stage and
whether it is legendary, so none of that is repeated for its own sake. What
this adds is the text itself plus the fields `attrs` has no room for — habitat,
shape, growth rate, mythical — and the abilities, which are ecology under
another name ("effect spore" is Paras's parasitism stated as a game mechanic).

De-duplication. A dex entry is reprinted verbatim across paired games: Red and
Blue, Sword and Shield, every Virtual Console re-release. Nine games can give
one sentence. Entries are therefore keyed on their text with case, line breaks
and the typographic debris of thirty years of localisation normalised away, and
the games that printed each distinct text are kept as a list — which is itself
evidence, since a line that survived from Red to Scarlet is a settled fact
about the creature and a one-game line may be a writer's flourish.

Cached under work/dexcache/, one file per response, so a stopped run continues
and the whole of PokeAPI is asked once — 2,050 calls for 1,025 species.

Why it fetches a few at a time rather than one at a time. The polite way to
ask a free API for two thousand things is sequentially, and measuring it says
otherwise: `/pokemon/{id}` answers in about a second and `/pokemon-species/{id}`
anywhere between one second and sixty, apparently depending on whether the CDN
already has it. Sequentially the whole run is governed by the stragglers and
takes hours; eight at a time it is twenty minutes, and eight concurrent
requests is a smaller load on them than a browser opening a page. The fetch is
therefore a pool, kept deliberately small, and the file is assembled afterwards
from the cache in id order, so the output does not depend on what arrived when.
A request that fails every retry is reported and the run continues: one sulking
endpoint should not throw away two thousand good answers.
"""
import json, os, re, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
API = "https://pokeapi.co/api/v2"
UA = "pokedex-origins-map/1.0 (fan dataset; dex-entry layer)"
CACHE = os.path.join(ROOT, "work", "dexcache")
OUT = os.path.join(ROOT, "data", "dex_text.json")
LAST = 1025                       # Pecharunt; the national dex as the dataset has it
WORKERS = 8                       # see the note above; small on purpose
TRIES = 5

# Localisation debris that differs between reprints of one sentence: the old
# all-caps POKeMON, the non-breaking spaces the GBA fonts needed, the form
# feeds that are page breaks inside an entry.
#
# A soft hyphen is not whitespace, it is a word broken across two lines of a
# 16-character text box — "draw\xad\ning". Squashing it to a space gives "draw
# ing", which breaks the word for every reader and every regex downstream, so
# it and the line break after it are removed before anything else happens.
HYPHEN = re.compile(r"­\s*")
SQUASH = re.compile(r"[\s \u000c]+")
# Curly quotes and ellipses are flattened because they differ between
# reprints of one sentence and nothing downstream wants them. Dashes are left
# alone: an em dash carries no spaces of its own, so turning it into a hyphen
# gives "the mushrooms on its back-called tochukaso-are not present", and
# key_of strips dashes anyway, so normalising them here buys nothing.
PUNCT = str.maketrans({"’": "'", "‘": "'", "“": '"',
                       "”": '"', "…": "..."})


def cached(name):
    """What is already on disk, or None. The cache is the fetch log: a file
       here means this one has been asked and answered."""
    cpath = os.path.join(CACHE, name + ".json")
    if not os.path.exists(cpath):
        return None
    try:
        with open(cpath, encoding="utf-8") as fh:
            return json.load(fh)
    except ValueError:
        os.remove(cpath)        # a half-written file from a killed run
        return None


def fetch(path, name):
    """Ask for one thing and cache it. Returns an error string, or None on
       success; a 404 is an answer ("there is no such species") rather than a
       failure, and is cached as one so it is never asked twice."""
    cpath = os.path.join(CACHE, name + ".json")
    req = urllib.request.Request(API + path, headers={"User-Agent": UA})
    err = None
    for attempt in range(TRIES):
        try:
            with urllib.request.urlopen(req, timeout=90) as fh:
                obj = json.load(fh)
            break
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                obj = None
                break
            err = "HTTP %d" % exc.code
        except Exception as exc:
            err = str(exc)
        if attempt == TRIES - 1:
            return err
        time.sleep(3 + 6 * attempt)
    os.makedirs(os.path.dirname(cpath), exist_ok=True)
    tmp = "%s.%d.tmp" % (cpath, os.getpid())
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(obj, fh)
    os.replace(tmp, cpath)
    return None


def prefetch(jobs, workers):
    """Fill the cache, a few requests at a time. Reports what never came."""
    if not jobs:
        return []
    print("fetching %d responses, %d at a time" % (len(jobs), workers),
          flush=True)
    failed, done, t0 = [], 0, time.time()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(fetch, p, n): (p, n) for p, n in jobs}
        for fut in as_completed(futures):
            path, name = futures[fut]
            try:
                err = fut.result()
            except Exception as exc:          # pragma: no cover - belt and braces
                err = str(exc)
            if err:
                failed.append((name, err))
            done += 1
            if done % 100 == 0 or done == len(jobs):
                print("  %d/%d  %.0fs elapsed, %d failed"
                      % (done, len(jobs), time.time() - t0, len(failed)),
                      flush=True)
    for name, err in failed[:10]:
        print("  no answer for %s: %s" % (name, err), file=sys.stderr)
    return failed


def clean(text):
    """The text as a reader would see it: one paragraph, real quotes, no
       hard-wrapping left over from a 32-character text box."""
    return SQUASH.sub(" ", HYPHEN.sub("", text or "")).translate(PUNCT).strip()


def key_of(text):
    """What makes two reprints the same entry. Case and punctuation go,
       because POKeMON/Pokemon and '/' are the only difference between a Red
       entry and its Virtual Console reprint."""
    return re.sub(r"[^a-z0-9 ]", "", clean(text).lower()).strip()


def entries_of(species):
    """English entries, de-duplicated, each with the games that printed it,
       in the order the games first printed them."""
    out, order = {}, []
    for e in species.get("flavor_text_entries") or []:
        if (e.get("language") or {}).get("name") != "en":
            continue
        text = clean(e.get("flavor_text"))
        if not text:
            continue
        k = key_of(text)
        if not k:
            continue
        game = ((e.get("version") or {}).get("name")) or "?"
        if k not in out:
            out[k] = {"t": text, "g": []}
            order.append(k)
        # the longest wording wins: a reprint sometimes loses a clause to a
        # smaller text box, and the fuller sentence is the one worth mining
        if len(text) > len(out[k]["t"]):
            out[k]["t"] = text
        if game not in out[k]["g"]:
            out[k]["g"].append(game)
    return [out[k] for k in order]


def name_of(ref):
    return ((ref or {}).get("name")) or None


def main():
    workers = WORKERS
    for a in sys.argv[1:]:
        if a.startswith("--workers="):
            workers = max(1, int(a.split("=", 1)[1]))
    with open(os.path.join(ROOT, "data", "map_data.json"), encoding="utf-8") as fh:
        known = json.load(fh)["species"]
    ids = [sid for sid in range(1, LAST + 1) if str(sid) in known]

    if "--no-fetch" not in sys.argv:
        jobs = []
        for sid in ids:
            for path, name in (("/pokemon-species/%d/" % sid, "species-%d" % sid),
                               ("/pokemon/%d/" % sid, "pokemon-%d" % sid)):
                if not os.path.exists(os.path.join(CACHE, name + ".json")):
                    jobs.append((path, name))
        failed = prefetch(jobs, workers)
        if failed:
            print("%d responses never came — run again to pick them up"
                  % len(failed))

    out, missing, reprints, texts = {}, [], 0, 0
    for sid in ids:
        sp = cached("species-%d" % sid)
        pk = cached("pokemon-%d" % sid)
        if not sp:
            missing.append(sid)
            continue
        ents = entries_of(sp)
        rec = {"name": known[str(sid)][0], "entries": ents}
        gen = [g for g in (sp.get("genera") or [])
               if (g.get("language") or {}).get("name") == "en"]
        if gen:
            rec["genus"] = clean(gen[0].get("genus"))
        for field, src in (("habitat", "habitat"), ("shape", "shape"),
                           ("color", "color"), ("growth", "growth_rate")):
            n = name_of(sp.get(src))
            if n:
                rec[field] = n
        rec["eggs"] = [name_of(g) for g in (sp.get("egg_groups") or [])
                       if name_of(g)]
        for field, src in (("legendary", "is_legendary"),
                           ("mythical", "is_mythical"),
                           ("baby", "is_baby")):
            if sp.get(src):
                rec[field] = 1
        if pk:
            rec["height"] = pk.get("height")
            rec["weight"] = pk.get("weight")
            rec["types"] = [name_of(t.get("type")) for t in
                            sorted(pk.get("types") or [],
                                   key=lambda t: t.get("slot") or 0)]
            # a hidden ability is still an ability; "effect spore", "poison
            # point", "sand veil" are ecology written as a mechanic
            rec["abilities"] = sorted({name_of(a.get("ability"))
                                       for a in (pk.get("abilities") or [])
                                       if name_of(a.get("ability"))})
        out[str(sid)] = rec
        texts += len(ents)
        reprints += sum(len(e["g"]) for e in ents) - len(ents)

    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=0, sort_keys=True)
    os.replace(tmp, OUT)
    print("wrote %s: %d species, %d distinct entries, %d reprints folded away"
          % (os.path.relpath(OUT, ROOT), len(out), texts, reprints))
    if missing:
        print("no entries for %d species%s" % (
            len(missing), ": " + ", ".join(map(str, missing[:12]))))
    if out:
        thin = [s for s, r in out.items() if len(r["entries"]) < 2]
        print("%d species with fewer than two distinct entries" % len(thin))


if __name__ == "__main__":
    main()
