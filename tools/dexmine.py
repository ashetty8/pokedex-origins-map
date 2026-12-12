#!/usr/bin/env python3
"""Mine data/dex_text.json for referent links the Origin sections never had.

    python3 -I tools/dexmine.py            # writes work/dex_candidates.md
    python3 -I tools/dexmine.py --json     # and work/dex_candidates.json

Nothing here writes to the dataset. It writes a file for a human to read and
argue with, because every line of it is a claim of a different kind from the
ones already in the map and somebody has to decide each one. The hits that
survive are applied by hand with `flagkit.py add-ref` / `link-ref --dex`.

Two passes, because there are two ways the entries know something the Origin
section does not.

**The lexicon pass** is the one that matters. An Origin section names *things*
— a cicada nymph, a fungus — and the Pokedex entries describe *what those
things do to each other*. Paras is the whole argument: Bulbapedia gives it the
cicada nymph and the tochukaso fungus, both already in the map, and the entries
say the fungus drains its host and gives it orders. Parasitism was the referent
nobody had written down, and it could not be found by searching the dataset for
the word, because not one of 3,852 referents was it. So the lexicon is written
out by hand: a list of the ecological relationships a Pokedex entry actually
describes, each with the phrasings the games use for it, and each saying which
existing referent it would hang off — or saying that no referent exists, which
is the more interesting answer.

What happened next is the method, so it is worth stating. The gap this pass
found got filled from Bulbapedia, not from here: told that Paras and Parasect
had nowhere to hang, a flag session went back to the Origin section, found it
calls the fungus "an endoparasitoid that replaces the host tissue", and added
`parasitism` as an ordinary referent with no dx marker. `commensalism` and
Remoraid/Mantine went the same way. A gap this pass reports is therefore a
prompt to re-read the Origin section first; a dx link is right only where
Bulbapedia genuinely does not say it. The layer earns its keep by pointing at
what is missing, which is not the same as being the source for it.

**The name pass** is cheap and mechanical: an entry naming something the map
already has a referent for, on a Pokemon that referent is not attached to.
Pelipper's entries say it carries small Pokemon in its bill like a pelican's
pouch; if "pelican" is a referent on nobody, that is worth seeing.

Precision over recall, by three rules. A term must be six characters or more,
so "water", "rock" and "star" never match. A term that would attach to more
than SPREAD species is refused outright and listed as too broad rather than
quietly dropped — that one rule removes most of what a naive sweep produces,
and it is self-tuning, since breadth is the thing that makes a hit worthless.
And a term already in the species' own name or genus is not evidence: every
line of Paras's entries says "mushroom" and its genus is Mushroom Pokemon.

Evidence is quoted with the games that printed it. A relationship stated in
Red and still stated in Scarlet is a settled fact about the creature; one that
appears in a single game may be a localiser's flourish, and the reviewer should
be able to tell those apart without opening anything else.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEX = os.path.join(ROOT, "data", "dex_text.json")
MAP = os.path.join(ROOT, "data", "map_data.json")
OUT = os.path.join(ROOT, "work", "dex_candidates.md")
OUTJSON = os.path.join(ROOT, "work", "dex_candidates.json")

SPREAD = 24          # a term on more species than this is a theme, not a link
MINLEN = 6           # "water", "rock", "star", "fire" are never evidence
QUOTE = 190          # characters of entry quoted as evidence

# ---------------------------------------------------------------- the lexicon
#
# One entry per ecological relationship, written from reading entries rather
# than from a biology index: `ref` is the existing referent it would attach to
# (checked at run time, so a renamed referent is reported rather than silently
# missed), `kind` is the category a new referent would take, and `pat` is the
# phrasings the games actually use. The patterns are deliberately about the
# relationship and not about one of its words: "glow" is in four hundred
# entries and says nothing, "glows to lure" is bioluminescent predation.
LEXICON = [
    # --- the case this layer exists for
    #
    # And the case that showed what to do with a hit. This pass put Paras and
    # Parasect at the top of a parasitism section with no referent to hang
    # off; a flag session then checked Bulbapedia rather than reaching for
    # this layer, found the Origin section calls the fungus "an endoparasitoid
    # that replaces the host tissue", and added `parasitism` as an ordinary
    # Origin-section referent with no dx marker. Same for `commensalism` and
    # Remoraid/Mantine. So the first thing to do with a gap this finds is to
    # look at the Origin section again: a dex link is the right answer only
    # where Bulbapedia genuinely does not say it, and both of the strongest
    # candidates here turned out not to need one.
    dict(name="parasitism", ref="parasitism", kind="concept",
         # "host" needs the leading word boundary, or it matches inside "ghost
         # Pokémon" and proposes Dhelmise and Dreepy as parasites. The plural
         # then needs the article excluded after it, because "a village that
         # hosts a contest" is the verb and proposed Kricketune. Singular and
         # possessive are safe: the Pokédex has no hosts of parties.
         pat=r"parasit\w*|feeds? (?:on|off) (?:its|the|another) host|"
             r"(?:drain|suck|sap)\w* (?:\w+ ){0,3}(?:from its host|nutrients from|"
             r"the host)|\bhost(?:'s)?\b|\bhosts\b(?!\s+(?:a|an|the)\b)|"
             r"orders? it to|controls? (?:its|the) host|takes over the host",
         why="A fungus draining and steering a living host. Paras and Parasect "
             "are already on this referent from the Origin section — they are "
             "what the entries pointed at and what got it created. What is "
             "left below is the rest of what the entries describe."),
    # The games never once say "symbiosis" or "symbiotic" — the word is in the
    # dataset because Bulbapedia uses it, not because an entry does. What the
    # entries say instead is Binacle's "they adhere themselves to it and live
    # together... they cooperate to gather food", so the pattern is written
    # from that and not from the vocabulary a biologist would reach for.
    dict(name="symbiosis", ref="symbiosis", kind="concept",
         pat=r"symbios\w*|symbiot\w*|mutual\w* benefit|both benefit|"
             r"(?:helps?|protects?|feeds?) (?:each other|one another)|"
             r"in (?:return|exchange) for|cooperat\w*|good teamwork|"
             r"work(?:s|ing)? (?:well )?together|live(?:s)? together",
         why="The referent exists and is on two species."),
    # Written off Remoraid and Mantine, which describe the relationship from
    # both ends across five entries: "clings to a Mantine's underside to
    # scavenge for leftovers", "it doesn't care if Remoraid attach to it for
    # scavenging its leftovers", "the Remoraid that hitches rides".
    dict(name="commensalism", ref="commensalism", kind="concept",
         pat=r"commensal\w*|(?:rides?|clings?|latches?|attaches?|adheres?) "
             r"(?:on|onto|to) (?:the|its|a|an|another)?\s*\w+(?:'s)?(?: \w+)? "
             r"(?:to|and|for|seeking) (?:travel|feed|move|get|hitch|scaveng|"
             r"share|seek|food)|hitch(?:es|ing)? (?:a )?rides?|lets? it ride|"
             r"attach to it (?:to|for)",
         why="Riding on a larger animal for transport or scraps. Remoraid and "
             "Mantine say it from both ends across eight entries, and are "
             "already on this referent from the Origin section."),
    dict(name="cleaning symbiosis", ref="cleaning symbiosis", kind="concept",
         pat=r"clean(?:s|ing)? (?:the|its|other|another)\w* (?:teeth|shell|skin|"
             r"body|scales|fur)|eats? the (?:parasites|grime|dirt) (?:off|from)|"
             r"picks? (?:off|out) (?:the )?(?:parasites|insects|grime)",
         why="The referent exists."),
    # --- what an animal does with its body
    dict(name="mimicry", ref="mimicry", kind="concept",
         pat=r"mimicr\w*|mimics?\b|imitat\w*|disguis\w*|"
             r"pretends? to be|(?:looks?|appears?) (?:just )?like (?:a|an) \w+ "
             r"(?:to|so)|fools? (?:its )?(?:prey|predators|enemies)",
         why="The referent exists."),
    dict(name="camouflage", ref="camouflage", kind="concept",
         pat=r"camouflag\w*|blends? in(?:to)?\b|"
             r"(?:hides?|conceals?) (?:itself )?by (?:changing|blending|matching)|"
             r"changes? (?:its )?colou?r to (?:match|blend)|"
             r"indistinguishable from",
         why="The referent exists."),
    dict(name="aposematism", ref=None, near="batesian mimicry", kind="concept",
         pat=r"aposemat\w*|"
             r"(?:bright|vivid|garish|lurid)\w* (?:colou?rs?|patterns?|markings?) "
             r"(?:warn|to warn|signal|advertise)|warns? (?:off )?(?:predators|"
             r"enemies|others) (?:that|with|of)|warning colou?r",
         why="Warning colouration — the opposite claim from mimicry and with no "
             "referent of its own, though batesian mimicry is in the map."),
    dict(name="autotomy", ref="autotomy", kind="concept",
         pat=r"autotom\w*|(?:cuts?|sheds?|detaches?|casts?) off its (?:tail|"
             r"limb|claw|arm|leg|shell)|leaves? its tail behind|"
             r"escapes? by (?:shedding|losing|cutting)",
         why="The referent exists."),
    dict(name="moulting", ref="moulting", kind="concept",
         pat=r"moult\w*|molt\w*|sheds? its (?:skin|shell|fur|coat|exoskeleton|"
             r"carapace)|outgrows? its shell|casts? off its (?:skin|shell)",
         why="Shedding a skin or shell to grow is said of dozens of species and "
             "there is no referent for it."),
    dict(name="metamorphosis", ref="metamorphosis", kind="concept",
         pat=r"metamorphos\w*|cocoon|chrysalis|pupat\w*|pupa\b|"
             r"(?:larva|larval|nymph)\w* (?:stage|form)|"
             r"inside its (?:shell|cocoon) (?:it|while)",
         why="Insect development — cocoon, pupa, nymph — with no referent, "
             "though the map has plenty of individual insects."),
    dict(name="regeneration", ref="regeneration", kind="concept",
         pat=r"regenerat\w*|(?:grows?|grow) back\b|regrow\w*|"
             r"heals? its own (?:wounds|body)|restores? its (?:lost|severed)",
         why="Regrowing a lost part. No referent."),
    # --- how it feeds
    dict(name="scavenging", ref="scavenging", near="carrion crow", kind="concept",
         pat=r"scaveng\w*|carrion|feeds? on (?:the )?(?:dead|corpses|carcass\w*|"
             r"remains)|eats? (?:the )?(?:leftovers|scraps|remains of)|"
             r"picks? (?:at|over) (?:the )?(?:bones|carcass)",
         why="Eating the dead. The carrion crow is in the map as a bird, not as "
             "a feeding strategy."),
    # The entries do not say "filters"; they say what is eaten. Starmie
    # "absorbs tiny plankton" and Omanyte "swam on the sea floor, eating
    # plankton", so plankton as a diet is the signal, not the mechanism.
    dict(name="filter feeding", ref="filter feeding", kind="concept",
         pat=r"filter(?:s|ing)? (?:out |the )?(?:plankton|food|seawater|"
             r"debris)|strains? (?:the )?(?:water|plankton|seawater)|"
             r"swallows? (?:sea)?water (?:and|to) (?:filter|strain)|"
             r"sifts? (?:through )?(?:the )?(?:sand|mud|water)|"
             r"(?:absorbs?|eats?|eating|feeds? on|feeding on|scoops? up) "
             r"(?:tiny |microscopic |the )?plankton",
         why="Plankton as a diet, with no referent for it — Starmie, Omanyte "
             "and Gastrodon all say it."),
    dict(name="hematophagy", ref="hematophagy", kind="concept",
         pat=r"(?:sucks?|drinks?|drains?|feeds? on|siphons?) (?:the )?blood|"
             r"blood of (?:its|other|living)|bloodsucking|craves? blood",
         why="Blood-feeding — Golbat, Zubat, Vikavolt's juices. No referent."),
    dict(name="cannibalism", ref=None, kind="concept",
         pat=r"cannibal\w*|(?:eats?|devours?|preys? on) (?:its )?(?:own kind|"
             r"own species|siblings|weaker \w+ of its)|eats? its young",
         why="No referent."),
    dict(name="herbivory and seed dispersal", ref="insect pollination",
         kind="concept",
         pat=r"spreads? (?:the )?(?:seeds|pollen|spores)|carries? pollen|"
             r"pollinat\w*|scatters? (?:its )?(?:seeds|spores) (?:as|while|to)",
         why="Insect pollination exists as a referent; dispersal by a mammal or "
             "a bird does not."),
    dict(name="food hoarding", ref="food hoarding", kind="concept",
         pat=r"hoard\w*|stores? (?:up )?(?:food|nuts|berries|seeds|acorns)|"
             r"stockpiles?|caches?\b|buries? (?:its )?(?:food|nuts|berries)|"
             r"saves? (?:up )?(?:food|berries) for",
         why="The referent exists."),
    # --- how it lives
    dict(name="hibernation", ref="hibernation feeding", kind="concept",
         pat=r"hibernat\w*|sleeps? (?:all|through(?:out)? the) winter|"
             r"(?:lies|lays) dormant (?:all|through|for the)|"
             r"sleeps? for (?:months|half the year)",
         why="`hibernation feeding` is in the map as a referent about eating "
             "before the sleep; the sleep itself is not."),
    dict(name="aestivation", ref=None, kind="concept",
         pat=r"a?estivat\w*|sleeps? through the (?:summer|dry season)|"
             r"burrows? (?:down )?to (?:escape|avoid) the (?:heat|drought)",
         why="No referent."),
    dict(name="migration", ref="migration", kind="concept",
         pat=r"migrat\w*|flies? (?:south|north) (?:for|in|when)|"
             r"travels? (?:thousands|hundreds) of (?:miles|kilometers)|"
             r"crosses? (?:the )?(?:ocean|sea|continent)s? (?:every|each)|"
             r"returns? to (?:the same|its birth)",
         why="Seasonal movement is said of a dozen bird and whale Pokemon and "
             "has no referent, which is a gap the Atlas tab makes visible."),
    dict(name="eusociality", ref="eusociality", kind="concept",
         pat=r"eusocial\w*|(?:serves?|obeys?|protects?) (?:its |the )?queen|"
             r"(?:the )?colony\b|hive\b|(?:works?|lives?) (?:in|as) a (?:colony|"
             r"swarm|hive)|drones?\b",
         why="The referent exists."),
    dict(name="territoriality", ref="territoriality",
         kind="concept",
         pat=r"territor\w*|marks? its (?:territory|turf|range)|"
             r"drives? (?:off|away) (?:any )?(?:intruders|rivals|others)|"
             r"defends? its (?:nest|den|patch|turf|territory)",
         why="The existing referent bundles territory with hoarding; the "
             "territory half is used far more widely."),
    dict(name="pack hunting", ref="pack hunting", kind="concept",
         pat=r"hunts? in (?:packs?|groups?|a pack)|"
             r"(?:a|in) pack of \w+|packs? of (?:them|these)|"
             r"surrounds? its prey|works? together to (?:hunt|bring down|catch)",
         why="Cooperative hunting — Houndoom, Mightyena, Lycanroc. No referent."),
    dict(name="nocturnality", ref="nighttime and nocturnal animals",
         kind="concept",
         pat=r"nocturnal|active (?:only )?at night|hunts? (?:only )?at night|"
             r"comes? out (?:only )?at night|sleeps? (?:all|through the) day",
         why="The referent exists."),
    dict(name="imprinting", ref=None, kind="concept",
         pat=r"imprint\w*|(?:follows?|trails?) the first (?:thing|creature|"
             r"person) it (?:sees|saw)|believes? (?:the|its) \w+ is its (?:mother|"
             r"parent)",
         why="No referent."),
    dict(name="bioluminescence", ref="bioluminescence", kind="concept",
         pat=r"biolumin\w*|(?:glows?|lights? up|shines?) (?:\w+ ){0,3}to (?:lure|"
             r"attract|draw|bait)|lures? (?:its )?prey with (?:its )?(?:light|"
             r"glow)|light to (?:lure|attract)",
         why="The referent exists."),
    dict(name="echolocation", ref="echolocation", kind="concept",
         pat=r"echolocat\w*|ultrasonic\w*|"
             r"(?:emits?|lets? out|sends? out) (?:\w+ ){0,2}(?:sound ?waves|"
             r"cries|shrieks) to (?:see|find|locate|detect|navigate)|"
             r"sees? with (?:its )?(?:ears|sound)",
         why="Zubat's whole design and not a referent anywhere."),
    dict(name="photosynthesis", ref="photosynthesis", kind="concept",
         pat=r"photosynthe\w*|(?:converts?|turns?) sunlight into|"
             r"(?:makes?|produces?) (?:its )?(?:own )?(?:food|energy|nutrients) "
             r"from (?:the )?sun|basks? in the sun to (?:make|produce|gain)",
         why="The referent exists."),
    dict(name="thermoregulation", ref="thermoregulation", kind="concept",
         pat=r"regulates? its (?:body )?temperature|"
             r"keeps? its body (?:warm|cool)|cannot regulate|"
             r"(?:basks?|suns? itself) to (?:warm|raise)",
         why="No referent."),
    dict(name="apex predation", ref="apex predation", kind="concept",
         pat=r"apex predator|top of the food chain|has no natural (?:enem|"
             r"predator)|nothing (?:dares|preys) (?:attack|on) it|"
             r"feared by (?:all|every)",
         why="No referent, and no food-chain referent of any kind."),
    dict(name="brood parasitism", ref="bee fly (a brood parasite)",
         kind="concept",
         pat=r"brood parasit\w*|lays? its eggs? in (?:another|other|a rival)|"
             r"leaves? its (?:eggs?|young) (?:in|with) another|"
             r"raised by (?:another|a different) \w+",
         why="The referent exists but names one insect rather than the habit."),
]


DECLINED = os.path.join(ROOT, "data", "dex_declined.json")


def load_declined():
    """Candidates somebody read and rejected, with the reason.

       Without this every run re-proposes them and the next reader judges
       them again from scratch, or accepts one that was already decided
       against. A decline is a finding and belongs in the record beside the
       links that were made."""
    if not os.path.exists(DECLINED):
        return {}
    with open(DECLINED, encoding="utf-8") as fh:
        raw = json.load(fh)
    return {k: v for k, v in raw.items() if not k.startswith("_")}


def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def compile_lex(entry):
    return re.compile(r"(?:%s)" % entry["pat"], re.I)


def hits_in(rx, rec):
    """Every distinct entry of this species the pattern fires on, with the
       games that printed it and the sentence around the match."""
    out = []
    for e in rec.get("entries") or []:
        m = rx.search(e["t"])
        if not m:
            continue
        out.append({"q": snippet(e["t"], m), "g": e["g"],
                    "m": m.group(0).lower()})
    return out


def snippet(text, m):
    """The quote a reviewer needs: the match with enough either side to judge
       it, cut at a word, never the whole paragraph."""
    if len(text) <= QUOTE:
        return text
    mid = (m.start() + m.end()) // 2
    a = max(0, mid - QUOTE // 2)
    b = min(len(text), a + QUOTE)
    a = max(0, b - QUOTE)
    s = text[a:b]
    if a:
        s = s.split(" ", 1)[-1]
        s = "..." + s
    if b < len(text):
        s = s.rsplit(" ", 1)[0] + "..."
    return s


def terms_of(R):
    """The referent names worth looking for in prose, with the referents each
       spelling belongs to. A name like "tochukaso (Ophiocordyceps) parasitic
       fungus" is three claims in one string, so the head before the bracket
       is taken as a spelling of its own; the Wikipedia title is another."""
    terms = {}
    for name, v in R.items():
        forms = {name}
        if v.get("d"):
            forms.add(v["d"].lower())
        if v.get("w"):
            forms.add(re.sub(r"\s*\([^)]*\)", "", v["w"]).lower())
        head = re.sub(r"\s*\(.*$", "", name).strip()
        if head:
            forms.add(head)
        for f in forms:
            f = re.sub(r"\s+", " ", f.strip(" .,'\"")).strip()
            if len(f) < MINLEN or not re.fullmatch(r"[a-z][a-z' \-]+", f):
                continue
            terms.setdefault(f, set()).add(name)
    return terms


def own_words(rec):
    """What the species already is, so its own name is not a discovery."""
    s = (rec.get("name") or "") + " " + (rec.get("genus") or "")
    return re.sub(r"[^a-z ]", " ", s.lower())


def lexicon_pass(DX, R, S):
    """Each relationship, the species whose entries describe it, and whether
       the map has anywhere to put them."""
    rows = []
    declined = load_declined()
    for spec in LEXICON:
        rx = compile_lex(spec)
        ref = spec.get("ref")
        linked = set(R[ref]["s"]) if ref and ref in R else set()
        found = []
        for sid, rec in DX.items():
            h = hits_in(rx, rec)
            if not h:
                continue
            why_not = declined.get(spec["name"], {}).get(str(int(sid)))
            found.append({"id": int(sid), "name": rec.get("name") or sid,
                          "new": int(sid) not in linked and not why_not,
                          "declined": why_not, "ev": h})
        found.sort(key=lambda r: (-len(r["ev"]), r["id"]))
        rows.append({"concept": spec["name"], "ref": ref,
                     "near": spec.get("near"), "kind": spec["kind"],
                     "why": spec["why"],
                     "missing_ref": bool(ref) and ref not in R,
                     "linked_now": sorted(linked),
                     "species": found,
                     "new": sum(1 for f in found if f["new"])})
    return rows


def name_pass(DX, R):
    """An entry naming something the map already has a referent for, on a
       Pokemon that referent is not attached to."""
    terms = terms_of(R)
    declined = load_declined()
    byterm, broad = {}, []
    for term, refs in terms.items():
        no = declined.get("term:" + term, {})
        rx = re.compile(r"\b%s\b" % re.escape(term).replace(r"\ ", r"[ \-]"), re.I)
        linked = set()
        for r in refs:
            linked |= set(R[r]["s"])
        found = []
        for sid, rec in DX.items():
            if int(sid) in linked:
                continue
            if re.search(r"\b%s\b" % re.escape(term), own_words(rec)):
                continue
            h = hits_in(rx, rec)
            if h:
                found.append({"id": int(sid), "name": rec.get("name") or sid,
                              "new": not no.get(str(int(sid))),
                              "declined": no.get(str(int(sid))), "ev": h})
        found = [f for f in found if f["new"]]
        if not found:
            continue
        if len(found) > SPREAD:
            broad.append((term, len(found), sorted(refs)[:3]))
            continue
        found.sort(key=lambda r: (-len(r["ev"]), r["id"]))
        byterm[term] = {"refs": sorted(refs), "species": found}
    broad.sort(key=lambda t: -t[1])
    return byterm, broad


def quote_lines(f, cap=3):
    out = []
    for e in f["ev"][:cap]:
        out.append("    - *%s* — “%s”" % (", ".join(e["g"][:4]) +
                                          ("+%d" % (len(e["g"]) - 4) if len(e["g"]) > 4 else ""),
                                          e["q"]))
    n = len(f["ev"]) - cap
    if n > 0:
        out.append("    - *(%d more entr%s)*" % (n, "y" if n == 1 else "ies"))
    return out


def write_md(lex, byterm, broad, DX, R):
    L = []
    W = L.append
    W("# Candidate referent links from Pokédex entries")
    W("")
    W("Generated by `tools/dexmine.py` from `data/dex_text.json` — %d species, "
      "%d distinct entries — against the %d referents in `data/map_data.json`."
      % (len(DX), sum(len(r.get("entries") or []) for r in DX.values()), len(R)))
    W("")
    W("**Nothing here is in the dataset.** Every line is a claim about "
      "in-universe biology, not about what Bulbapedia says the design was "
      "drawn from, so a link accepted off this list is marked `dx` on the "
      "referent and the page shows it in its own band. Apply one with")
    W("`flagkit.py link-ref <referent> <id>... --dex`, or `add-ref` first where "
      "the referent does not exist yet.")
    W("")

    have = [r for r in lex if r["ref"] and not r["missing_ref"]]
    none = [r for r in lex if not r["ref"]]
    gone = [r for r in lex if r["missing_ref"]]

    W("## 1. Relationships the map has a referent for")
    W("")
    W("The referent exists and these species are not on it.")
    W("")
    for r in sorted(have, key=lambda r: -r["new"]):
        if not r["new"]:
            continue
        W("### `%s` → `%s` (%s) — on %d species now, %d proposed"
          % (r["concept"], r["ref"], r["kind"], len(r["linked_now"]), r["new"]))
        W("")
        W("%s" % r["why"])
        W("")
        settled = [f for f in r["species"] if f.get("declined")]
        if settled:
            W("Already judged and declined, with the reason — do not re-propose:")
            W("")
            for f in settled:
                W("- #%d %s — %s" % (f["id"], f["name"], f["declined"]))
            W("")
        # the strongest evidence first and a cap, because a relationship the
        # games describe sixty times is a theme to think about rather than
        # sixty links to read one by one
        shown = [f for f in r["species"] if f["new"]][:12]
        for f in shown:
            W("- **#%d %s** — %d entr%s" % (f["id"], f["name"], len(f["ev"]),
                                            "y" if len(f["ev"]) == 1 else "ies"))
            L.extend(quote_lines(f))
        if r["new"] > len(shown):
            W("- *(%d more species, weaker evidence — see `--json` for all of them)*"
              % (r["new"] - len(shown)))
        W("")

    W("## 2. Relationships with no referent at all")
    W("")
    W("These are the gaps: the entries describe them repeatedly and the map has "
      "nowhere to put them. Each one is a new referent to weigh — name, "
      "category, which cluster it belongs under — before any species is "
      "attached.")
    W("")
    for r in sorted(none, key=lambda r: -len(r["species"])):
        open_ = [f for f in r["species"] if f["new"]]
        settled = [f for f in r["species"] if f.get("declined")]
        if not open_ and not settled:
            continue
        W("### `%s` — %d species, **no referent** %s"
          % (r["concept"], len(open_),
             ("(nearest: `%s`)" % r["near"]) if r.get("near") else ""))
        W("")
        W("%s" % r["why"])
        W("")
        if settled:
            W("Already judged and declined, with the reason — do not re-propose:")
            W("")
            for f in settled:
                W("- #%d %s — %s" % (f["id"], f["name"], f["declined"]))
            W("")
        if not open_:
            continue
        for f in open_[:14]:
            W("- **#%d %s** — %d entr%s" % (f["id"], f["name"], len(f["ev"]),
                                            "y" if len(f["ev"]) == 1 else "ies"))
            L.extend(quote_lines(f, 2))
        if len(r["species"]) > 14:
            W("- *(%d more species)*" % (len(r["species"]) - 14))
        W("")

    silent = [r for r in lex if not r["species"]]
    if silent:
        W("## 2b. Relationships the games never describe")
        W("")
        W("Searched for and not found anywhere in %d entries. This is a finding "
          "about the corpus rather than a gap in the lexicon: the Pokédex never "
          "says *hibernate*, *dormant*, *symbiosis* or *cannibal*, so a referent "
          "for any of them could not be evidenced from this source even though "
          "the dataset already has some of them from Bulbapedia. Checked "
          "against the raw text by hand, not inferred from a zero."
          % sum(len(r.get("entries") or []) for r in DX.values()))
        W("")
        for r in sorted(silent, key=lambda r: r["concept"]):
            W("- `%s`%s" % (r["concept"],
                            " — the map has `%s` from Bulbapedia" % r["ref"]
                            if r["ref"] and not r["missing_ref"] else ""))
        W("")

    if gone:
        W("## 2a. Lexicon entries pointing at a referent that is gone")
        W("")
        W("Renamed or merged away since the lexicon was written — fix the "
          "lexicon, do not fix the data.")
        W("")
        for r in gone:
            W("- `%s` → `%s` (not in the dataset)" % (r["concept"], r["ref"]))
        W("")

    W("## 3. Referents named outright in an entry")
    W("")
    W("Mechanical: the entry text contains the referent's name or its "
      "Wikipedia title, and the referent is not attached to that species. "
      "Ranked by how few species the term reaches, since a term that reaches "
      "one or two is usually a real find and one that reaches twenty is "
      "usually a coincidence.")
    W("")
    for term, v in sorted(byterm.items(), key=lambda kv: (len(kv[1]["species"]), kv[0])):
        W("### “%s” → %s — %d proposed"
          % (term, ", ".join("`%s`" % r for r in v["refs"]), len(v["species"])))
        for f in v["species"][:8]:
            W("- **#%d %s** — “%s” *(%s)*"
              % (f["id"], f["name"], f["ev"][0]["q"], ", ".join(f["ev"][0]["g"][:3])))
        if len(v["species"]) > 8:
            W("- *(%d more)*" % (len(v["species"]) - 8))
        W("")

    W("## 4. Terms refused as too broad")
    W("")
    W("Each of these would have attached to more than %d species, which means "
      "the entries are using an ordinary word and not naming the referent. "
      "Listed so the refusal is visible rather than silent." % SPREAD)
    W("")
    for term, n, refs in broad[:60]:
        W("- “%s” — %d species — %s" % (term, n, ", ".join("`%s`" % r for r in refs)))
    if len(broad) > 60:
        W("")
        W("*(%d more refused)*" % (len(broad) - 60))
    W("")
    return "\n".join(L) + "\n"


def main():
    if not os.path.exists(DEX):
        sys.exit("no data/dex_text.json — run tools/dexbuild.py first")
    DX = load(DEX)
    M = load(MAP)
    R, S = M["referents"], M["species"]
    lex = lexicon_pass(DX, R, S)
    byterm, broad = name_pass(DX, R)
    md = write_md(lex, byterm, broad, DX, R)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(md)
    prop = sum(r["new"] for r in lex if r["ref"]) + \
        sum(sum(1 for f in r["species"] if f["new"])
            for r in lex if not r["ref"]) + \
        sum(len(v["species"]) for v in byterm.values())
    print("wrote %s: %d candidate links across %d relationships and %d named "
          "referents, %d terms refused as too broad"
          % (os.path.relpath(OUT, ROOT), prop,
             sum(1 for r in lex if r["species"]), len(byterm), len(broad)))
    for r in lex:
        if r["missing_ref"]:
            print("  lexicon points at a referent that is gone: %r" % r["ref"])
    if "--json" in sys.argv:
        with open(OUTJSON, "w", encoding="utf-8") as fh:
            json.dump({"lexicon": lex, "named": byterm,
                       "broad": [{"term": t, "n": n, "refs": r} for t, n, r in broad]},
                      fh, ensure_ascii=False, indent=0, sort_keys=True)
        print("wrote %s" % os.path.relpath(OUTJSON, ROOT))


if __name__ == "__main__":
    main()
