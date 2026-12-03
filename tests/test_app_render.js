// Render tests for app/app.js, run against the real file.
//
//     osascript -l JavaScript tests/test_app_render.js
//
// macOS only: it borrows JavaScriptCore through osascript because the page has
// no build step and the repo has no node dependency. That is a real limit —
// if you are not on a Mac, serve dist/ and read the DOM instead (see SKILL.md).
//
// Why this exists. The species card has two hosts, the side panel and the
// field guide's central column, and the Pokedex entries arrive after the card
// is first drawn. That gap shipped a bug: the arriving entries redrew the panel
// while the guide was what asked, so a first visit sat on "Reading the
// Pokedex..." for ever. Every test that ran the card against data already in
// hand passed, because then dexSection takes the synchronous path. So these
// drive the COLD path on purpose, with DEX empty, and assert which host gets
// redrawn — which is the actual decision the bug got wrong.
//
// Functions are sliced out of app.js rather than copied, so the thing under
// test is the code that ships. Leaf helpers are stubbed; what is asserted is
// structure and routing, not pixels.
ObjC.import('Foundation');

function read(p){
  var s = $.NSString.stringWithContentsOfFileEncodingError(p, 4, null);
  if (!s) throw new Error("cannot read " + p);
  return s.js;
}
/* JXA has no __filename, so the repo root is the working directory this was
   run from — which is the repo root, the way every other command here is run.
   It checks rather than assumes, so a wrong directory says so. */
var ROOT = $.NSProcessInfo.processInfo.environment.objectForKey("PWD").js;
var src  = read(ROOT + "/app/app.js");

/* a function's whole source, by signature, balancing braces */
function grab(sig){
  var a = src.indexOf(sig);
  if (a < 0) throw new Error("not found in app.js: " + sig);
  var i = src.indexOf("{", a), d = 0;
  for (var j = i; j < src.length; j++){
    if (src[j] === "{") d++;
    else if (src[j] === "}"){ d--; if (!d) return src.slice(a, j + 1) }
  }
  throw new Error("unbalanced braces after " + sig);
}

/* the smallest node that can answer the questions below */
function mk(tag, cls, text){
  var n = {tag:tag, cls:cls||"", text:(text==null?"":String(text)), kids:[],
           title:"", style:{}, dataset:{}, href:"", target:"", rel:"", type:""};
  n.appendChild = function(k){ n.kids.push(k); return k };
  n.classList = {add:function(c){ n.cls=(n.cls+" "+c).trim() },
                 toggle:function(c,on){ if(on) n.classList.add(c) }};
  return n;
}
function find(n, cls, out){
  out = out || [];
  if (n.cls.split(" ").indexOf(cls) >= 0) out.push(n);
  n.kids.forEach(function(k){ find(k, cls, out) });
  return out;
}

var PASS = 0, FAIL = [];
function ok(cond, name){
  if (cond) { PASS++; log("  ok    " + name) }
  else { FAIL.push(name); log("  FAIL  " + name) }
}
var lines = [];
function log(s){ lines.push(s) }

/* Everything the sliced functions reach for. `calls` records the host redraws,
   which is what the cold-path tests are actually about. */
function build(opts){
  var block = [grab("function inFieldGuide()"), grab("function leaveFieldGuide()"),
               grab("function fieldGuide("), grab("function redrawSpecies()"),
               grab("function dexSection("), grab("function dexFacts("),
               grab("function dexEntry("), grab("function settling("),
               grab("function showAllBtn("), grab("function redrawHost()"),
               grab("function gameName("), grab("function gameGen("),
               src.slice(src.indexOf("var GEN=[\"\",\"I\""), src.indexOf("function gameName(")),
               grab("function speciesBody(")].join("\n");
  var calls = [];
  var api = new Function("D", "DEX", "state", "mk", "calls", "opts", block + `
    var dexBroken=!!opts.broken, dexWant=opts.inflight?1:null, DEXCAP=6;
    function el(t,c,x){ return mk(t,c,x) }
    function dex(n){ return "#"+String(n).padStart(4,"0") }
    function sprite(){ return mk("img","spr") }
    function formSprite(){ return null }
    function sectionTitle(t){ return mk("div","sectitle",t) }
    function refTags(list,soft){
      var t=mk("div","taglist"+(soft?" soft":""));
      (list||[]).forEach(function(r){ t.appendChild(mk("button","tag",r)) });
      return t;
    }
    function record(){}
    function render(){ calls.push("render") }
    function renderDetail(){ calls.push("renderDetail") }
    /* resolves in-line: what is under test is which host the callback picks,
       not when the microtask runs */
    function ensureDex(){
      calls.push("ensureDex");
      return {then:function(f){ if(!opts.broken) f(); return {catch:function(){}} },
              catch:function(){ return this }};
    }
    return {guide:fieldGuide, section:dexSection, test:inFieldGuide,
            leave:leaveFieldGuide, redraw:redrawSpecies};
  `);
  return {api: api(opts.D, opts.DEX, opts.state, mk, calls, opts), calls: calls};
}

/* data/, not dist/: these are the committed sources and are always there,
   so the tests run in a fresh checkout without a build first. */
var D   = JSON.parse(read(ROOT + "/data/map_data.json"));
var DEX = JSON.parse(read(ROOT + "/data/dex_text.json"));

log("\nthe cold path — entries arriving after the card is drawn");

/* the bug: the guide asked, the panel got redrawn, the card never updated */
var t = build({D:D, DEX:null, state:{tab:"species", sel:{t:"species",k:3}}, });
t.api.section(3);
ok(t.calls.indexOf("render") >= 0 && t.calls.indexOf("renderDetail") < 0,
   "arriving entries redraw the field guide, not the hidden panel");
ok(find(t.api.section(3), "dexwait").length === 1,
   "the card says it is reading while the fetch is in flight");

/* the panel is still the right host when the panel is what asked */
t = build({D:D, DEX:null, state:{tab:"clusters", sel:{t:"species",k:3}}});
t.api.section(3);
ok(t.calls.indexOf("renderDetail") >= 0 && t.calls.indexOf("render") < 0,
   "on any other tab the panel is redrawn, not the results column");

/* navigated away mid-fetch: redraw nothing rather than resurrect a card */
t = build({D:D, DEX:null, state:{tab:"species", sel:null}});
t.api.redraw();
ok(t.calls.length === 0,
   "a reader who left before the entries landed gets no redraw");

/* the failed-fetch retry has to pick a host too */
t = build({D:D, DEX:null, broken:true,
           state:{tab:"species", sel:{t:"species",k:3}}});
var card = t.api.section(3);
var retry = find(card, "showall");
ok(retry.length === 1, "a failed fetch offers a retry");
if (retry.length) { retry[0].onclick ? retry[0].onclick() : t.api.redraw();
  ok(t.calls.indexOf("render") >= 0, "the retry redraws the guide, not the panel") }

log("\nthe caps, and the button past them");

/* "Show the other 7 entries" did nothing in the field guide: showAllBtn
   called renderDetail, which redraws the side panel, and on the Pokémon tab
   the card is in the middle of the page. Third bug of exactly this shape,
   which is why every such call site now goes through redrawHost. */
(function(){
  var t = build({D:D, DEX:DEX, state:{tab:"species", sel:{t:"species",k:4}}});
  var card = t.api.section(4);
  var btn = find(card, "showall")[0];
  ok(!!btn, "a species with more entries than the cap offers the button");
  if (btn) {
    ok(/Show the other \d+ entr/.test(btn.text),
       "and says how many are left: " + JSON.stringify(btn.text));
    var before = find(card, "dexentry").length;
    btn.onclick();
    ok(t.calls.indexOf("render") >= 0 && t.calls.indexOf("renderDetail") < 0,
       "clicking it redraws the field guide, not the hidden panel");
    /* routing to the right host is only half of it: the redraw has to come
       back with MORE entries than it went in with. Rendering the card again
       is what the real render() does, against the same state object. */
    var after = find(t.api.section(4), "dexentry").length;
    ok(after === DEX["4"].entries.length && after > before,
       "and the redraw shows every entry: " + before + " -> " + after +
       " of " + DEX["4"].entries.length);
  }
})();

(function(){
  var t = build({D:D, DEX:DEX, state:{tab:"clusters", sel:{t:"species",k:4}}});
  var btn = find(t.api.section(4), "showall")[0];
  if (btn) {
    btn.onclick();
    ok(t.calls.indexOf("renderDetail") >= 0 && t.calls.indexOf("render") < 0,
       "and on any other tab it redraws the panel, as it always did");
  }
})();

/* the late fetches that can land while the guide is showing, checked in the
   source because they fire from network callbacks rather than from a click */
(function(){
  var src2 = src;
  ["FSPR=j; if(state.sel) redrawHost();",
   "ensureGeo().then(function(){ if(state.sel) redrawHost() })"].forEach(function(line){
    ok(src2.indexOf(line) >= 0,
       "a late fetch redraws the host on screen: " + line.slice(0, 34) + "…");
  });
  ok(src2.indexOf("b.onclick=function(){ state.showall=true; redrawHost() }") >= 0,
     "and showAllBtn is wired to redrawHost in the source");
})();

log("\nthe frame, on every tab");

/* The bug this catches: the `.guide` toggle sat below render's early returns
   for the Atlas and the Map, so leaving the field guide for either left the
   class on the frame — the panel was unhidden into a grid with no third track
   for it, and never came back. Which columns exist is layout, so it has to be
   settled before any tab can return early. */
(function(){
  var fn = grab("function render()");
  var head = fn.slice(0, fn.indexOf('if(state.tab==="atlas")'));
  ok(head.indexOf('toggle("guide"') >= 0,
     "the frame is told about the guide before the Atlas can return early");
  ok(head.indexOf('toggle("hidden",state.tab==="flags"||guide)') >= 0,
     "and the panel's hidden state is settled there too");
  var mapAt = fn.indexOf('if(state.tab==="map")');
  ok(fn.indexOf('toggle("guide"') < mapAt,
     "and before the Map can return early");
})();

/* and the same thing from the other side: the guide is only ever on while it
   is actually showing, so switching tabs puts the panel's column back */
[["species", {t:"species",k:3}, true,  "on, in the field guide"],
 ["atlas",   {t:"species",k:3}, false, "off, after switching to the Atlas"],
 ["map",     {t:"species",k:3}, false, "off, after switching to the Map"],
 ["clusters",{t:"species",k:3}, false, "off, after switching to Browse"],
 ["species", null,              false, "off, back on the plain list"]
].forEach(function(c){
  var b = build({D:D, DEX:DEX, state:{tab:c[0], sel:c[1]}});
  ok(b.api.test() === c[2], "the guide frame is " + c[3]);
});

log("\nthe field guide card");

t = build({D:D, DEX:DEX, state:{tab:"species", sel:{t:"species",k:3}}});
card = t.api.guide(3);
ok(card.cls === "guidecard", "the guide draws a guidecard");
ok(find(card, "gname")[0].text === D.species["3"][0], "it names the Pokemon");
ok(find(card, "gnum")[0].text === "#0003", "with its dex number");
var cols = find(card, "gcol");
ok(cols.length === 2, "two columns");
ok(find(cols[1], "dexblock").length === 1, "the Pokedex block is the second one");
ok(find(cols[0], "dexblock").length === 0, "and not also the first");
ok(find(cols[0], "sectitle").length > 0, "the referent bands are the first one");

log("\ninFieldGuide");
[["species", {t:"species",k:3}, true,  "a Pokemon on the Pokemon tab"],
 ["species", null,              false, "the list with nothing selected"],
 ["clusters",{t:"species",k:3}, false, "a Pokemon on another tab"],
 ["species", {t:"referent",k:"mushroom"}, false, "a referent on the Pokemon tab"],
 ["species", {t:"species",k:99999}, false, "an id that is not a Pokemon"]
].forEach(function(c){
  var b = build({D:D, DEX:DEX, state:{tab:c[0], sel:c[1]}});
  ok(b.api.test() === c[2], c[3]);
});

log("\nleaving");
var st = {tab:"species", sel:{t:"species",k:3}, poke:3, showall:true, pfilter:"x"};
build({D:D, DEX:DEX, state:st}).api.leave();
ok(st.sel === null && st.poke === null,
   "leaving clears the selection and the centred Pokemon");
ok(st.showall === false && st.pfilter === "",
   "and the list's own state, so it comes back as it was");

log("\n" + PASS + " passed, " + FAIL.length + " failed");
if (FAIL.length) log("failed: " + FAIL.join("; "));
lines.join("\n") + (FAIL.length ? "\n" : "\n");
