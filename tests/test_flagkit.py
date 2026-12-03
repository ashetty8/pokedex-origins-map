#!/usr/bin/env python3
"""Exercise every write command against a copy of the real dataset.

    python3 -I tests/test_flagkit.py

No test framework: it prints a line per case and exits non-zero on the first
failure. Every case ends with the integrity check, because that is the promise
flagkit makes — a command either leaves the data sound or refuses to save.
"""
import copy, json, os, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import flagkit as fk

PASS, FAIL = [], []


def case(name):
    def wrap(fn):
        D = json.loads(json.dumps(BASE))
        try:
            fn(D)
            bad = fk.check(D, quiet=True)
            assert not bad, "integrity broke: %s" % bad[:3]
            PASS.append(name)
            print("  ok    %s" % name)
        except AssertionError as e:
            FAIL.append((name, str(e)))
            print("  FAIL  %s — %s" % (name, e))
        except SystemExit as e:
            FAIL.append((name, "exited: %s" % e))
            print("  FAIL  %s — command exited: %s" % (name, e))
        return fn
    return wrap


def pick(D, pred, what):
    for k, v in sorted(D["groups"].items()):
        if pred(v): return k
    raise AssertionError("no cluster to test %s with" % what)


print("loading the real dataset as a fixture…")
BASE = fk.load()
print("  %d clusters, %d referents, %d families\n" % (
    len(BASE["groups"]), len(BASE["referents"]), len(BASE["families"])))

print("baseline")
bad = fk.check(BASE, quiet=True)
if bad:
    print("  FAIL  the committed dataset is not clean: %s" % bad[:3]); sys.exit(1)
print("  ok    committed dataset is clean\n")

print("write commands")


@case("nest keeps the moved cluster's subtree in its own family")
def _(D):
    child = pick(D, lambda v: not v.get("p") and (v.get("ch") or []), "nest")
    parent = pick(D, lambda v: not v.get("p") and v.get("f") != D["groups"][child].get("f"), "nest")
    kids = list(D["groups"][child].get("ch") or [])
    before = {k: D["groups"][k].get("f") for k in kids}
    fk.nest(D, child, parent)
    assert D["groups"][child]["p"] == parent
    assert D["groups"][child]["f"] == D["groups"][parent]["f"]
    for k in kids:
        assert D["groups"][k].get("f") == before[k], "%s changed family" % k


@case("unnest puts a cluster back under its family")
def _(D):
    child = pick(D, lambda v: v.get("p"), "unnest")
    fk.unnest(D, child)
    assert not D["groups"][child].get("p")
    fam = D["groups"][child]["f"]
    listed = (D["families"][fam].get("c") or []) + (D["families"][fam].get("l") or [])
    assert child in listed


@case("regroup gathers clusters and carries their Pokemon")
def _(D):
    fam = "Instruments"
    kids = [g for g, v in D["groups"].items() if v.get("f") == fam and not v.get("p")][:3]
    want = set()
    for k in kids: want |= fk.sub_species(D, k)
    fk.regroup(D, "test group", fam, *kids)
    assert set(D["groups"]["test group"]["ch"]) == set(kids)
    assert D["groups"]["test group"]["tn"] == len(want)
    assert D["groups"]["test group"].get("leaf") == 1, "no own referents, so still a leaf"


@case("merge folds a cluster's referents into another")
def _(D):
    src = pick(D, lambda v: not (v.get("ch") or []) and len(v.get("m") or []) == 1, "merge")
    dst = pick(D, lambda v: not (v.get("ch") or []) and len(v.get("m") or []) > 1, "merge")
    moved = list(D["groups"][src]["m"])
    fk.merge(D, src, dst)
    assert src not in D["groups"]
    for m in moved:
        assert m in D["groups"][dst]["m"] and D["referents"][m]["g"] == dst


@case("split-cluster moves referents into a new sibling")
def _(D):
    src = pick(D, lambda v: len(v.get("m") or []) >= 3 and not v.get("p"), "split-cluster")
    moving = D["groups"][src]["m"][:2]
    fam = D["groups"][src]["f"]
    fk.split_cluster(D, src, "split off", *moving)
    assert D["groups"]["split off"]["m"] == sorted(moving)
    assert all(m not in D["groups"][src]["m"] for m in moving)
    for m in moving:
        assert D["referents"][m]["g"] == "split off"
    listed = (D["families"][fam].get("c") or []) + (D["families"][fam].get("l") or [])
    assert "split off" in listed, "a new top-level cluster must be listed by its family"


@case("merge-ref folds a referent and rewrites every design list")
def _(D):
    singles = [r for r, v in sorted(D["referents"].items()) if len(v["s"]) == 1]
    src, dst = singles[0], singles[1]
    want = set(D["referents"][src]["s"]) | set(D["referents"][dst]["s"])
    fk.merge_ref(D, src, dst)
    assert src not in D["referents"]
    assert set(D["referents"][dst]["s"]) == want
    for i, sp in D["species"].items():
        assert all(x.lower() != src.lower() for x in sp[1]), "%s still cited by %s" % (src, i)
    dead = [x for sp in D["species"].values() for x in sp[1] if x.lower() not in D["referents"]]
    assert not dead, "design strings left dangling: %s" % dead[:3]


@case("split-family carries the subtree, not just the top cluster")
def _(D):
    fam = "Life sciences"
    top = [g for g, v in D["groups"].items() if v.get("f") == fam and not v.get("p")][:2]
    subtree = set()
    for g in top: subtree |= fk.sub_species(D, g)
    # what the clusters own directly — the value the old, broken split produced
    own = set()
    for g in top:
        for m in (D["groups"][g].get("m") or []):
            own |= set(D["referents"][m]["s"])
    fk.split_family(D, fam, "test family", *top)
    got = D["families"]["test family"]["n"]
    assert got > len(own), "only the top clusters moved: %d vs own %d" % (got, len(own))
    assert got <= len(subtree), "counted more than the subtree holds: %d > %d" % (got, len(subtree))
    # and the old family must have given those Pokemon up
    assert D["families"][fam]["n"] < len(fk.fam_species(D, fam)) + len(subtree)


@case("rename and rename-family carry every reference")
def _(D):
    g = pick(D, lambda v: v.get("p"), "rename")
    par, refs = D["groups"][g]["p"], list(D["groups"][g].get("m") or [])
    fk.rename(D, g, "renamed cluster")
    assert "renamed cluster" in D["groups"][par]["ch"] and g not in D["groups"][par]["ch"]
    for m in refs: assert D["referents"][m]["g"] == "renamed cluster"
    fk.rename_family(D, "Instruments", "Noisemakers")
    assert "Instruments" not in D["families"]
    assert not [1 for v in D["groups"].values() if v.get("f") == "Instruments"]


@case("set-region refiles a cluster and keeps it visible in a region")
def _(D):
    # the family, the region and the cluster are all found rather than named.
    # Naming one tied the test to a name, and the name changed: the folklore
    # split deleted the family this spelled out, so it failed on somebody
    # else's correct work rather than on anything of its own.
    withreg = sorted(f for f in D["families"]
                     if any((D["families"][f].get("rg") or {}).values()))
    assert len(withreg) >= 2, "need two families with regions to move between"
    fam = withreg[0]
    reg = next(r for r, l in D["families"][fam]["rg"].items() if l)
    src = next(l[0] for l in D["families"][withreg[1]]["rg"].values() if l)
    fk.set_region(D, src, fam, reg)
    assert D["groups"][src]["f"] == fam
    assert src in D["families"][fam]["rg"][reg], "a cluster in no region is invisible on the page"
    listed = (D["families"][fam].get("c") or []) + (D["families"][fam].get("l") or [])
    assert src in listed
    for other, f in D["families"].items():
        if other == fam:
            continue
        for lst in (f.get("rg") or {}).values():
            assert src not in lst, "left behind in %s" % other


@case("normalize-case gives each referent one spelling, and keeps a hand-set one")
def _(D):
    # a referent the source text capitalises
    r = next(r for r, v in sorted(D["referents"].items()) if v.get("d"))
    want = D["referents"][r]["d"]
    fk.normalize_case(D)
    assert D["referents"][r]["d"] == want, "a settled spelling must survive a re-run"
    for sp in D["species"].values():
        for x in sp[1]:
            k = x.lower()
            if k in D["referents"]:
                assert x == (D["referents"][k].get("d") or k), \
                    "%s is written two ways" % k
    # and one set by hand wins over whatever the strings say
    other = next(r for r, v in sorted(D["referents"].items()) if not v.get("d"))
    D["referents"][other]["d"] = "Deliberate Spelling"
    fk.normalize_case(D)
    assert D["referents"][other]["d"] == "Deliberate Spelling"


@case("set-wiki sets a title and clears it")
def _(D):
    r = next(r for r, v in sorted(D["referents"].items()) if v.get("w"))
    fk.set_wiki(D, r, "Some Article")
    assert D["referents"][r]["w"] == "Some Article"
    fk.set_wiki(D, r)
    assert "w" not in D["referents"][r], "an empty title must remove the link, not blank it"


@case("move-ref rehomes a referent and takes its cluster's category")
def _(D):
    src = pick(D, lambda v: len(v.get("m") or []) > 1, "move-ref")
    ref = D["groups"][src]["m"][0]
    dst = pick(D, lambda v: v.get("k") and v.get("k") != D["groups"][src].get("k"), "move-ref")
    fk.move_ref(D, ref, dst)
    assert D["referents"][ref]["g"] == dst
    assert ref in D["groups"][dst]["m"] and ref not in D["groups"][src]["m"]
    assert D["referents"][ref]["k"] == D["groups"][dst]["k"]
    assert not D["referents"][ref].get("i"), "a hand-placed referent is no longer a guess"


@case("the header's own counts follow a merge")
def _(D):
    before = D["meta"]["clusters"]
    src = pick(D, lambda v: not (v.get("ch") or []) and len(v.get("m") or []) > 1, "meta")
    dst = pick(D, lambda v: not (v.get("ch") or []) and len(v.get("m") or []) > 1
                            and v is not D["groups"][src], "meta")
    fk.merge(D, src, dst)
    assert D["meta"]["clusters"] == before - 1, \
        "folding one cluster into another leaves one fewer cluster in the header"
    assert D["meta"]["referents"] == len(D["referents"])


@case("set-kind recategorises and clears the inferred flag")
def _(D):
    r = next(r for r, v in sorted(D["referents"].items()) if v.get("i"))
    fk.set_kind(D, r, "mythology")
    fk.rekind(D)
    assert D["referents"][r]["k"] == "mythology" and not D["referents"][r].get("i")


@case("a Pokemon's card follows the categories of its referents")
def _(D):
    # a referent that is the only thing of its category on its Pokemon, and is
    # a design source rather than a nod, so the card has to name it
    r, sid = next((r, str(v["s"][0])) for r, v in sorted(D["referents"].items())
                  if not v.get("x") and len(v["s"]) == 1
                  and sum(1 for x in D["species"][str(v["s"][0])][1]
                          if (D["referents"].get(str(x).lower()) or {}).get("k") == v["k"]) == 1)
    was = D["referents"][r]["k"]
    fk.set_kind(D, r, "food")
    fk.rekind(D)
    shown = D["species"][sid][2]
    assert "food" in shown, "the new category never reached the card: %s" % shown
    assert was not in shown, "the old category stayed on the card: %s" % shown


print("\nthe second source layer (dex-derived links)")


@case("link-ref --dex attaches Pokemon and records where the claim came from")
def _(D):
    ref = "symbiosis"
    was = list(D["referents"][ref]["s"])
    fk.link_ref(D, ref, "46", "47", "--dex")
    r = D["referents"][ref]
    assert set(r["s"]) == set(was) | {46, 47}, "species not attached: %s" % r["s"]
    assert r["dx"] == [46, 47], "dx not recorded: %s" % r.get("dx")
    assert fk._disp_of(D, ref) in D["species"]["46"][1], "not in Paras's own list"


@case("a dex link does not put a category on the Pokemon's card")
def _(D):
    # the whole point of the marker: `symbiosis` is a concept, and Paras
    # getting one from its Pokedex entries would read as Bulbapedia saying so
    before = list(D["species"]["46"][2])
    fk.link_ref(D, "symbiosis", "46", "--dex")
    assert D["species"]["46"][2] == before, \
        "the card gained a category from a dex link: %s" % D["species"]["46"][2]


def plain_ref(D, sid=46):
    """A referent that is a design source rather than a nod, in a category
       this Pokemon does not already have — the only kind of link whose
       category is supposed to reach the card, and so the one a dex link has
       to be told apart from."""
    have = set(D["species"][str(sid)][2])
    for r, v in sorted(D["referents"].items()):
        if not v.get("x") and v.get("k") and v["k"] not in have and sid not in v["s"]:
            return r, v["k"]
    raise AssertionError("no plain referent to test with")


@case("link-ref without --dex is an ordinary Origin-section link")
def _(D):
    ref, kind = plain_ref(D)
    fk.link_ref(D, ref, "46")
    assert "dx" not in D["referents"][ref], "it marked an unmarked link"
    assert kind in D["species"]["46"][2], \
        "an Origin link should set the card: %s" % D["species"]["46"][2]


@case("the same link with --dex leaves the card alone")
def _(D):
    ref, kind = plain_ref(D)
    before = list(D["species"]["46"][2])
    fk.link_ref(D, ref, "46", "--dex")
    assert D["species"]["46"][2] == before, \
        "a dex link set the card: %s" % D["species"]["46"][2]


@case("set-dex on marks every link, off hands the referent back")
def _(D):
    ref = "symbiosis"
    fk.set_dex(D, ref, "on")
    assert D["referents"][ref]["dx"] == sorted(D["referents"][ref]["s"])
    fk.set_dex(D, ref, "off")
    assert "dx" not in D["referents"][ref], "off left the key behind"


@case("merge-ref keeps provenance with the links it folds in")
def _(D):
    fk.link_ref(D, "symbiosis", "46", "--dex")
    fk.merge_ref(D, "symbiosis", "cleaning symbiosis")
    r = D["referents"]["cleaning symbiosis"]
    assert 46 in (r.get("dx") or []), "the dex link was laundered: %s" % r.get("dx")


@case("a rebuild replays the dex links the generator cannot make")
def _(D):
    fk.link_ref(D, "symbiosis", "46", "47", "--dex")
    fresh = json.loads(json.dumps(BASE))        # a build that never saw them
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as fh:
        json.dump(fresh, fh); path = fh.name
    try:
        fk.patch_apply(D, path)
        back = json.load(open(path + ".patched.json"))
        r = back["referents"]["symbiosis"]
        assert 46 in r["s"] and 47 in r["s"], "the links did not come back"
        assert r.get("dx") == [46, 47], "the marker did not come back: %s" % r.get("dx")
    finally:
        for p in (path, path + ".patched.json"):
            try: os.unlink(p)
            except OSError: pass


print("\nguard rails (these must refuse, not corrupt)")


def refuses(name, fn):
    D = json.loads(json.dumps(BASE))
    try:
        fn(D)
    except SystemExit:
        PASS.append(name); print("  ok    %s" % name); return
    FAIL.append((name, "it did not refuse")); print("  FAIL  %s — it did not refuse" % name)


refuses("nest refuses a cycle", lambda D: fk.nest(D, "tree", "aspen"))
refuses("regroup refuses a name already taken", lambda D: fk.regroup(D, "tree", "Other plants", "aspen"))
refuses("split-family refuses a nested cluster", lambda D: fk.split_family(D, "Other plants", "x", "aspen"))
refuses("merge-ref refuses an unknown referent", lambda D: fk.merge_ref(D, "no such referent", "tree"))
refuses("link-ref refuses a referent that does not exist",
        lambda D: fk.link_ref(D, "no such referent", "46"))
refuses("link-ref refuses a Pokemon id that does not exist",
        lambda D: fk.link_ref(D, "symbiosis", "9999"))
refuses("set-dex refuses to mark a link that is not there",
        lambda D: fk.set_dex(D, "symbiosis", "on", "46"))


def caught(name, fn):
    """`check` must see a dx that has rotted — an id in dx and not in s is the
       way this field would go wrong, and it is invisible to every other rule."""
    D = json.loads(json.dumps(BASE))
    fn(D)
    bad = [b for b in fk.check(D, quiet=True) if "dx" in str(b[0])]
    if bad:
        PASS.append(name); print("  ok    %s" % name)
    else:
        FAIL.append((name, "check did not catch it")); print("  FAIL  %s" % name)


def _rot(D):
    D["referents"]["symbiosis"]["dx"] = [46]        # never linked
caught("check catches a dx naming a Pokemon the referent is not on", _rot)


def _unsorted(D):
    r = D["referents"]["symbiosis"]; r["dx"] = list(reversed(sorted(r["s"])))
caught("check catches an unsorted dx", _unsorted)


def _empty(D):
    D["referents"]["symbiosis"]["dx"] = []
caught("check catches an empty dx", _empty)

print("\nrebuild path")
D = json.loads(json.dumps(BASE))
with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as fh:
    stripped = json.loads(json.dumps(BASE))
    # a crude stand-in for a regenerated build: flatten some nesting away
    moved = 0
    for g, v in list(stripped["groups"].items()):
        if v.get("p") and moved < 40:
            v.pop("p", None); moved += 1
    for v in stripped["groups"].values(): v.pop("ch", None)
    json.dump(stripped, fh)
    fresh = fh.name
report = fk.patch_apply(D, fresh)
patched = json.load(open(fresh + ".patched.json"))
same = [g for g in patched["groups"] if g in BASE["groups"]
        and (patched["groups"][g].get("p") != BASE["groups"][g].get("p")
             or patched["groups"][g].get("f") != BASE["groups"][g].get("f"))]
if same:
    FAIL.append(("patch apply restores placement", "%d clusters differ" % len(same)))
    print("  FAIL  patch apply restores placement — %d clusters differ" % len(same))
else:
    PASS.append("patch apply restores placement")
    print("  ok    patch apply restores placement (%d clusters flattened, all put back)" % moved)
if fk.check(patched, quiet=True):
    FAIL.append(("patched build is clean", "integrity problems"))
    print("  FAIL  patched build is clean")
else:
    PASS.append("patched build is clean"); print("  ok    patched build is clean")
for p in (fresh, fresh + ".patched.json"):
    try: os.unlink(p)
    except OSError: pass


# ---------- the regeneration guard ----------
# The one failure the integrity check cannot see: a fresh build drops in, the
# file is perfectly sound, and every correction is simply gone. These pin the
# three states of the stamp without touching the real one on disk.
print("\nregeneration guard")
_real_stamp = fk.STAMP
fk.STAMP = os.path.join(tempfile.mkdtemp(), "applied_build.json")
try:
    D = json.loads(json.dumps(BASE))
    D.setdefault("meta", {})["build"] = "aaaa1111"

    def guard(name, want, fn):
        try:
            got = fn()
            assert (got is not None) == want, (
                "expected %s, got %r" % ("a refusal" if want else "no complaint", got))
            PASS.append(name); print("  ok    %s" % name)
        except AssertionError as e:
            FAIL.append((name, str(e))); print("  FAIL  %s — %s" % (name, e))

    guard("no stamp yet is not a complaint", False, lambda: fk.guard_build(D))
    fk.stamp_write(D)
    guard("the build it was stamped on passes", False, lambda: fk.guard_build(D))
    fresh = json.loads(json.dumps(D))
    fresh["meta"]["build"] = "bbbb2222"
    guard("a different build is refused", True, lambda: fk.guard_build(fresh))
    guard("a build that went missing is refused", True,
          lambda: fk.guard_build({"meta": {}, "groups": {}, "families": {}, "referents": {}}))
    fk.stamp_write(fresh)
    guard("rebased clears it", False, lambda: fk.guard_build(fresh))
finally:
    try: os.unlink(fk.STAMP)
    except OSError: pass
    fk.STAMP = _real_stamp


# ---------- the publish guard ----------
# The other failure nothing in the data can see: the live artifact is ahead of
# app/, because another tree published and never committed. A build from here
# would send that work back out reverted. These pin the states of the record
# without touching the real one on disk.
print("\npublish guard")
_real_pub = fk.PUB
_pubdir = tempfile.mkdtemp()
fk.PUB = os.path.join(_pubdir, "published.json")
try:
    def pguard(name, want, fn):
        try:
            got = fn()
            assert (got is not None) == want, (
                "expected %s, got %r" % ("a refusal" if want else "no complaint", got))
            PASS.append(name); print("  ok    %s" % name)
        except AssertionError as e:
            FAIL.append((name, str(e))); print("  FAIL  %s — %s" % (name, e))

    pguard("nothing recorded is not a complaint", False, fk.guard_published)
    fk.pub_save({"ours": {"version": "v1", "at": "t", "files": {}},
                 "live": {"version": "v1", "seen": "t"}})
    pguard("the version we sent ourselves passes", False, fk.guard_published)
    fk.pub_save({"ours": {"version": "v1", "at": "t", "files": {}},
                 "live": {"version": "v2", "seen": "t"}})
    pguard("a version we did not send is refused", True, fk.guard_published)
    # half a record is not evidence of anything, so it must not refuse: the
    # first `published seen` on a tree that has never stamped would otherwise
    # lock the tree out over a version it has no opinion about
    fk.pub_save({"ours": {}, "live": {"version": "v2", "seen": "t"}})
    pguard("a live id with nothing to compare it to passes", False, fk.guard_published)
    fk.pub_save({"ours": {"version": "v2", "at": "t", "files": {}},
                 "live": {"version": "v2", "seen": "t"}})
    pguard("adopting or publishing clears it", False, fk.guard_published)

    # adopt takes the files it does not already have, and says which
    name = "adopt takes only the files that differ"
    try:
        src, app = os.path.join(_pubdir, "live"), os.path.join(_pubdir, "app")
        os.makedirs(src); os.makedirs(app)
        for n, body in (("index.html", "same"), ("style.css", "same"), ("app.js", "theirs")):
            open(os.path.join(src, n), "w").write(body)
        for n, body in (("index.html", "same"), ("style.css", "same"), ("app.js", "ours")):
            open(os.path.join(app, n), "w").write(body)
        _real_here = fk.HERE
        fk.HERE = _pubdir
        try:
            fk.published_adopt({"live": {"version": "v3"}}, src)
        finally:
            fk.HERE = _real_here
        assert open(os.path.join(app, "app.js")).read() == "theirs", "app.js was not adopted"
        assert fk.pub_read()["ours"]["version"] == "v3", "adopt did not record the version"
        PASS.append(name); print("  ok    %s" % name)
    except AssertionError as e:
        FAIL.append((name, str(e))); print("  FAIL  %s — %s" % (name, e))
finally:
    try: os.unlink(fk.PUB)
    except OSError: pass
    fk.PUB = _real_pub

print("\n%d passed, %d failed" % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
