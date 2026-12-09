(function(){
  "use strict";
  var D=null, dbNS=null, userNS=null, canWrite=null, viewerId=null;
  var state={tab:"clusters",q:"",kinds:new Set(),sort:"species",onlymulti:false,onlyinf:false,sel:null,limit:120,path:[],flagview:"open",poke:null,
             types:new Set(),gens:new Set(),colours:new Set(),misc:new Set(),scope:true,showall:false,pfilter:"",all:"",awide:false};
  var flags=[], flagsReady=false, flagsNote="";
  /* The map has two homes, and each is worth reaching from the other: the
     Claude artifact is the only one with somewhere to save a flag, the GitHub
     Pages copy is the only one you can send to somebody without an account.
     There is no third case, so the same test that decides whether flagging
     works decides which link to show. */
  var ARTIFACT_URL="https://claude.ai/artifact/FP9NhVBPPv8ozSKYAfhBR8";
  var SITE_URL="https://ashetty8.github.io/pokedex-origins-map/";
  /* Flagging needs somewhere to put a flag, and only the artifact has one.
     On the site the whole apparatus goes rather than sitting there greyed
     out: a tab that explains why it cannot do anything is worse than no tab,
     and the reader of the public map did not come to file corrections. The
     runtime is injected before this script runs, so this is settled once
     here and everything else reads it. */
  var FLAGGING=!!(window.claude && window.claude.use);
  /* what has been flagged, by target, so the map can show it too */
  /* A flag is settled either way: "done" means the data or the page changed,
     "declined" means it was looked at and answered — the referent really is
     what it says, or the change would cost more than it is worth. Without the
     second state a flag that deserves an answer can only be left open for ever
     or marked applied, which is a lie. */
  function settled(f){ return f.d.status==="done" || f.d.status==="declined" }
  var FLAGIDX={};
  function buildFlagIndex(){
    FLAGIDX={};
    flags.forEach(function(f){
      var k=(f.d.targetType||"")+":"+(f.d.target||"");
      var e=FLAGIDX[k]||(FLAGIDX[k]={open:0,total:0});
      e.total++; if(!settled(f)) e.open++;
    });
  }
  /* a family/kind/branch/region is selected as a "node", so a flag on it is
     filed under node:<name> — look under both spellings */
  function flagsOn(t,k){
    var a=FLAGIDX[t+":"+k], b=(t!=="node")?FLAGIDX["node:"+k]:null;
    if(!a&&!b) return null;
    return {open:(a?a.open:0)+(b?b.open:0), total:(a?a.total:0)+(b?b.total:0)};
  }
  var $=function(s){return document.querySelector(s)};
  var el=function(t,c,x){var e=document.createElement(t); if(c)e.className=c; if(x!=null)e.textContent=x; return e};
  var dex=function(n){return "#"+String(n).padStart(4,"0")};
  /* Referent keys are lowercase because everything looks them up by key; the
     spelling to SHOW is on the referent itself, taken from its source text.
     A cluster named after a referent is that referent, so it reads the same. */
  /* Where a referent's reading comes from, as a link. Wikipedia is the usual
     answer and gets its title spelled out; anything else names itself from its
     own host, so a Wiktionary idiom reads "Wiktionary: heart of gold" rather
     than a bare URL. */
  function srclink(r){
    if(r.w){
      var href="https://en.wikipedia.org/wiki/"+encodeURIComponent(r.w.replace(/ /g,"_")),
          label="Wikipedia: "+r.w;
      if(r.ws){
        /* encodeURIComponent would eat the # itself, so the section is
           encoded on its own and joined after. */
        href+="#"+encodeURIComponent(r.ws.replace(/ /g,"_"));
        label+=" \u00a7 "+r.ws;
      }
      return {href:href, label:label};
    }
    if(r.u && /^https?:\/\//i.test(r.u)){
      var m=/^https?:\/\/([^\/]+)\/(?:wiki\/)?([^?#]*)/.exec(r.u);
      if(!m) return {href:r.u, label:r.u};
      var host=m[1].toLowerCase().replace(/^www\./,""),
          page=decodeURIComponent(m[2]||"").replace(/_/g," "),
          part=host.split("."),
          cap=function(w){ return w.charAt(0).toUpperCase()+w.slice(1) },
          site;
      if(part.length>1 && /^(?:wikipedia|wiktionary|wikisource|wikiquote|wikivoyage|wikibooks|wikinews|wikidata|commons)$/.test(part[1])
         && /^[a-z]{2,3}(?:-[a-z]+)?$/.test(part[0])){
        /* a language-prefixed Wikimedia site: name the project and then the
           language, so a Japanese article reads "Wikipedia (ja)" rather than
           the nonsense "Ja.wikipedia". English needs no label. */
        site=cap(part[1])+(part[0]==="en" ? "" : " ("+part[0]+")");
      } else {
        /* anything else answers to its own first label: bulbapedia.bulbagarden.net
           is Bulbapedia, not Bulbapedia.bulbagarden. */
        site=cap(part[0]);
      }
      return {href:r.u, label:page ? site+": "+page : site};
    }
    return null;
  }

  function disp(name){
    var r=D && D.referents[name];
    if(r && r.d) return r.d;
    var g=D && D.groups[name];
    if(g && (g.m||[]).length===1 && g.m[0]===name){
      var only=D.referents[name];
      if(only && only.d) return only.d;
    }
    return name;
  }
  var esc=function(s){return String(s)};

  /* the sticky columns hang off the header, whose height changes with the
     window width, the zoom level and the font — so measure it, never assume. */
  function topbar(){
    var h=$("header.top");
    if(h) document.documentElement.style.setProperty("--topbar", Math.round(h.getBoundingClientRect().height)+"px");
    /* the middle column carries a heading row that the side panel does not,
       so measure it and drop the panel by the same amount — otherwise the two
       boxes start on different lines */
    /* measure the sticky block as a whole: the trail and the filter pills are
       part of what stands between the top of the column and its first row */
    var rh=document.querySelector("#resultstick")||document.querySelector(".resulthead");
    if(rh){
      var st=getComputedStyle(rh);
      var drop=rh.getBoundingClientRect().height+parseFloat(st.marginBottom||0)
               -parseFloat(st.paddingTop||0);
      document.documentElement.style.setProperty("--headrow", Math.round(drop)+"px");
      /* the rail leads with its own small CATEGORY label, so it needs the
         remainder of that drop for its first chips to meet the boxes */
      var rt=document.querySelector(".rail .railtitle");
      if(rt){
        var rs=getComputedStyle(rt);
        var lead=rt.getBoundingClientRect().height+parseFloat(rs.marginBottom||0);
        document.documentElement.style.setProperty("--raildrop", Math.max(0,Math.round(drop-lead))+"px");
      }
    }
    /* how much trail fits is a question about this width, so ask it again */
    if(D && $("#wherebar")){ renderWhere(); dedupeCrumb(); fitTrail() }
  }
  topbar();
  addEventListener("resize",topbar);
  if(window.ResizeObserver){ try{ new ResizeObserver(topbar).observe($("header.top")) }catch(e){} }
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(topbar);

  /* ---------- sprites ---------- */
  /* 1025 base64 PNGs, ~1.4 MB — fetched after the map so it never delays
     first paint, and the page is perfectly usable if it never arrives. */
  var SPR=null, FSPR=null;
  /* `alt` is empty where the name is right beside the picture and the picture
     would only repeat it, and carries the name where the sprite stands alone. */
  function sprite(id,cls,alt){
    if(!SPR || !SPR[String(id)]) return null;
    var i=document.createElement("img");
    i.className="spr"+(cls?" "+cls:"");
    i.src="data:image/png;base64,"+SPR[String(id)];
    i.alt=alt||""; i.loading="lazy"; i.decoding="async";
    return i;
  }
  /* A row whose sprite never arrived still has to line up with the rows whose
     sprite did, so the gap is drawn rather than left out. */
  function spriteOrGap(id,cls){
    var i=sprite(id,cls);
    if(i) return i;
    var ph=el("span","sprph"+(cls?" "+cls:""));
    ph.setAttribute("aria-hidden","true");
    return ph;
  }
  function formSprite(slug){
    if(!FSPR || !FSPR[slug]) return null;
    var i=document.createElement("img");
    i.className="spr formspr"; i.src="data:image/png;base64,"+FSPR[slug];
    i.alt=""; i.loading="lazy"; i.decoding="async";
    return i;
  }
  function loadSprites(){
    fetch("sprites.json").then(function(r){ if(!r.ok) throw new Error("sprites"); return r.json() }).then(function(j){
      SPR=j; buildPokeFilters(); render(); if(state.sel) renderDetail();
      if(state.tab==="clusters" && D3) drawGraph();
      if(state.tab==="atlas" && WORLD && GEO && D) drawAtlas();
    }).catch(function(){
      /* a swallowed failure here reads as a page full of blank squares, so it
         says what happened and offers the one thing that can fix it */
      notice("The Pokémon sprites couldn’t be loaded — every name and number still works.",
             "Retry",function(){ loadSprites() });
    });
    fetch("form_sprites.json").then(function(r){ if(!r.ok) throw new Error("forms"); return r.json() }).then(function(j){
      FSPR=j; if(state.sel) redrawHost();
      if(state.tab==="map" && D3 && D) drawGraph();
      if(state.tab==="atlas" && WORLD && GEO && D) drawAtlas();
    }).catch(function(){});
  }

  /* ---------- the Pokédex entries ----------
     The second source layer: what the games say each Pokémon does, as opposed
     to what Bulbapedia says its design was drawn from. 1.5 MB, 399 KB over the
     wire, and only ever wanted by a species panel — so it is not on the load
     path. One file fetched on the first species you open and kept in memory,
     rather than a file per species: an artifact publish carries at most 255
     files, so 1,025 of them would take five publishes and make every later
     publish a thousand-file operation. Sharding by generation was the other
     option and buys little, since anyone comparing a Bulbasaur with a
     Pecharunt pays for two shards anyway. Same memoised shape as ensureGeo. */
  var DEX=null, dexWant=null, dexBroken=false;
  function ensureDex(){
    if(dexWant) return dexWant;
    dexWant=fetch("dex_text.json").then(function(r){
      if(!r.ok) throw new Error("dex"); return r.json();
    }).then(function(j){ DEX=j; return j })
      .catch(function(e){ dexBroken=true; throw e });
    return dexWant;
  }

  /* Which game printed a line, and when. The slugs are PokéAPI's; a reader
     wants "Red" and the generation, because the whole point of keeping the
     game list is that a line surviving from Red to Scarlet is a settled fact
     about the creature and a line in one game may be a localiser's flourish.
     38 of them, which is every version that has ever printed an entry. */
  var GEN=["","I","II","III","IV","V","VI","VII","VIII","IX"];
  var GAMES={
    red:["Red",1], blue:["Blue",1], yellow:["Yellow",1],
    gold:["Gold",2], silver:["Silver",2], crystal:["Crystal",2],
    ruby:["Ruby",3], sapphire:["Sapphire",3], emerald:["Emerald",3],
    firered:["FireRed",3], leafgreen:["LeafGreen",3],
    diamond:["Diamond",4], pearl:["Pearl",4], platinum:["Platinum",4],
    heartgold:["HeartGold",4], soulsilver:["SoulSilver",4],
    black:["Black",5], white:["White",5], "black-2":["Black 2",5],
    "white-2":["White 2",5],
    x:["X",6], y:["Y",6], "omega-ruby":["Omega Ruby",6],
    "alpha-sapphire":["Alpha Sapphire",6],
    sun:["Sun",7], moon:["Moon",7], "ultra-sun":["Ultra Sun",7],
    "ultra-moon":["Ultra Moon",7], "lets-go-pikachu":["Let’s Go Pikachu",7],
    "lets-go-eevee":["Let’s Go Eevee",7],
    sword:["Sword",8], shield:["Shield",8],
    "brilliant-diamond":["Brilliant Diamond",8],
    "shining-pearl":["Shining Pearl",8],
    "legends-arceus":["Legends: Arceus",8],
    scarlet:["Scarlet",9], violet:["Violet",9], "legends-za":["Legends: Z-A",9]
  };
  var HABITAT={rare:"rarely seen","rough-terrain":"rough terrain",
               "waters-edge":"water’s edge"};
  function gameName(slug){ return (GAMES[slug]||[slug,0])[0] }
  function gameGen(slug){ return (GAMES[slug]||[slug,0])[1] }
  /* How settled a line is. Both halves matter and they are not the same
     thing: nine games inside one generation is a paired-release artefact,
     while three games across three generations is a claim the writers kept
     coming back to. */
  function settling(games){
    var gens=[], n=games.length;
    games.forEach(function(g){ var k=gameGen(g); if(k && gens.indexOf(k)<0) gens.push(k) });
    gens.sort(function(a,b){ return a-b });
    var span=gens.length;
    return {games:n, gens:gens, span:span,
            weight: (span>=3 || n>=5) ? "settled" : (n===1 ? "once" : "")};
  }

  /* ---------- data ----------
     A megabyte of JSON is a second or two of nothing to look at. The shape of
     the answer goes up first, so the wait reads as loading rather than as a
     page that failed. */
  function skeleton(){
    var host=$("#results"); host.innerHTML="";
    var s=el("div","skel");
    for(var i=0;i<9;i++){ var r=el("div","skelrow"); r.style.opacity=String(1-i*0.085); s.appendChild(r) }
    s.setAttribute("aria-hidden","true");
    host.appendChild(s);
    $("#resultnote").textContent="loading the dataset…";
  }
  function loadData(){
    skeleton();
    $("#counts").textContent="loading…";
    fetch("map_data.json").then(function(r){ if(!r.ok) throw new Error("data"); return r.json() }).then(function(j){
      D=j;
      buildCounts(j.meta);
      buildKinds(); buildPokeFilters(); buildParentList();
      restoreView();                 /* the link you followed, or where you left off */
      render(); loadSprites();
      /* the panel reports where a referent is from on every tab, so the
         geography loads with the dataset rather than with the Atlas tab */
      ensureGeo().then(function(){ if(state.sel) redrawHost() }).catch(function(){});
    }).catch(function(){
      $("#resultnote").textContent="";
      $("#counts").textContent="couldn’t load";
      var host=$("#results"); host.innerHTML="";
      host.appendChild(el("p","empty","The dataset could not be loaded."));
      var acts=el("div","emptyacts");
      var b=el("button","","Try again");
      b.onclick=function(){ loadData() };
      acts.appendChild(b); host.appendChild(acts);
    });
  }
  loadData();

  function buildParentList(){
    var dl=document.createElement("datalist"); dl.id="parentlist";
    var names=Object.keys(D.families).concat(
      Object.keys(D.groups).filter(function(g){return D.groups[g].m.length>1}));
    names.sort().forEach(function(n){ var op=document.createElement("option"); op.value=n; dl.appendChild(op) });
    document.body.appendChild(dl);
  }

  var TYPEHUE={normal:40,fire:18,water:205,electric:50,grass:110,ice:186,
    fighting:8,poison:290,ground:34,flying:225,psychic:330,bug:80,rock:40,
    ghost:265,dragon:250,dark:240,steel:210,fairy:320};
  /* the colours the games actually use, so a type reads at a glance */
  var TYPECOL={normal:"#9fa19f",fire:"#e8743a",water:"#5a8fe0",electric:"#f2cb55",
    grass:"#67bb6a",ice:"#7ed0d6",fighting:"#d0506a",poison:"#a964c8",
    ground:"#d1a05a",flying:"#8f9fe8",psychic:"#f06f9a",bug:"#a8bb3a",
    rock:"#bfae72",ghost:"#7b62b8",dragon:"#6a5fd0",dark:"#6b5a52",
    steel:"#8fa8b8",fairy:"#ef92c6"};
  /* Pokémon "colour" is a real PokeAPI field — show the colour itself */
  var BODYCOL={black:"#4a4a4a",blue:"#5a8fe0",brown:"#a9794f",gray:"#9a9a9a",
    green:"#67bb6a",pink:"#f0a0c0",purple:"#a964c8",red:"#df5a5a",
    white:"#e2e2e2",yellow:"#f2cb55"};
  /* one familiar face per generation, from the sprites already loaded */
  var GENFACE={1:1,2:152,3:252,4:387,5:494,6:650,7:722,8:810,9:906};
  function chipSet(hostId,items,bag,colour){
    var box=$(hostId); if(!box) return; box.innerHTML="";
    items.forEach(function(it){
      var key=it.key!=null?it.key:it, label=it.label!=null?it.label:it;
      var b=el("button","chip");
      if(it.sprite && SPR && SPR[String(it.sprite)]){
        var im=document.createElement("img");
        im.className="chipspr"; im.src="data:image/png;base64,"+SPR[String(it.sprite)];
        im.alt=""; im.loading="lazy";
        b.appendChild(im);
      } else if(it.swatch){
        b.classList.add("tinted");
        b.style.setProperty("--tc",it.swatch);
        var sw=el("span","dot"); sw.style.background=it.swatch; b.appendChild(sw);
      } else if(colour!=null){
        var d=el("span","dot");
        d.style.background="hsl("+colour(key)+" 60% 55%)";
        b.appendChild(d);
      }
      b.appendChild(document.createTextNode(label));
      if(it.n!=null) b.appendChild(el("span","n",it.n));
      b.setAttribute("aria-pressed",bag.has(key)?"true":"false");
      b.onclick=function(){
        if(bag.has(key)) bag.delete(key); else bag.add(key);
        b.setAttribute("aria-pressed",bag.has(key)?"true":"false");
        state.limit=120; render();
      };
      box.appendChild(b);
    });
  }
  function buildPokeFilters(){
    if(!D.attrs) return;
    var types={},gens={},cols={};
    Object.keys(D.attrs).forEach(function(id){
      var a=D.attrs[id];
      (a.t||[]).forEach(function(t){types[t]=(types[t]||0)+1});
      if(a.g) gens[a.g]=(gens[a.g]||0)+1;
      if(a.c) cols[a.c]=(cols[a.c]||0)+1;
    });
    chipSet("#ftypes",Object.keys(types).sort().map(function(t){
      return {key:t,label:t,n:types[t],swatch:TYPECOL[t]||"#888"}}),state.types);
    chipSet("#fgens",Object.keys(gens).sort(function(a,b){return a-b})
            .map(function(g){return {key:+g,label:"gen "+g,n:gens[g]}}),state.gens);
    chipSet("#fcolours",Object.keys(cols).sort().map(function(c){
      return {key:c,label:c,n:cols[c],swatch:BODYCOL[c]||"#888"}}),state.colours);
    chipSet("#fmisc",[{key:"legendary",label:"legendary"},{key:"mythical",label:"mythical"},
                      {key:"stage1",label:"base form"},{key:"fully",label:"final form"}],state.misc);
  }
  function markKindChips(){
    var at=activeKind();
    [].forEach.call(document.querySelectorAll("#kinds .chip"),function(c){
      c.setAttribute("aria-pressed",c.dataset.kind===at?"true":"false");
    });
  }
  function buildKinds(){
    var tally={};
    Object.keys(D.groups).forEach(function(g){var k=D.groups[g].k||"unclassified"; tally[k]=(tally[k]||0)+1});
    var order=Object.keys(tally).sort(function(a,b){return tally[b]-tally[a]});
    var box=$("#kinds"); box.innerHTML="";
    order.forEach(function(k){
      var b=el("button","chip "+kindClass(k)); b.dataset.kind=k;
      b.setAttribute("aria-pressed","false");
      b.appendChild(el("span","dot"));
      b.appendChild(document.createTextNode(kindLabel(k)));
      var n=el("span","n",tally[k]); b.appendChild(n);
      b.onclick=function(){
        /* A category is a place, not a filter: clicking one moves all three
           views there. It also means the count is every Pokémon under it,
           not only those whose DESIGN is of that kind. */
        var st=stepsOf(), here=st.length && st[0].t==="kind" && st[0].k===k;
        goTo(here?[]:[{t:"kind",k:k}]);
      };
      box.appendChild(b);
    });
  }

  /* ---------- filtering ---------- */
  function groupRows(){
    var q=state.q, out=[];
    Object.keys(D.groups).forEach(function(name){
      var g=D.groups[name];
      if(state.onlymulti && g.m.length<2) return;
      if(!hasInferred({t:"group",k:name})) return;
      if(q){
        var hit=name.indexOf(q)>=0 || g.m.some(function(m){return m.indexOf(q)>=0});
        if(!hit) return;
      }
      out.push({name:name,g:g});
    });
    var s=state.sort;
    out.sort(function(a,b){
      if(s==="az") return a.name<b.name?-1:1;
      if(s==="members") return b.g.m.length-a.g.m.length || b.g.n-a.g.n;
      return b.g.n-a.g.n || b.g.m.length-a.g.m.length;
    });
    return out;
  }
  function familyRows(){
    var out=[];
    Object.keys(D.families).forEach(function(name){
      var f=D.families[name];
      out.push({name:name,f:f});
    });
    var s=state.sort;
    out.sort(function(a,b){
      if(s==="az") return a.name<b.name?-1:1;
      if(s==="members") return (b.f.c.length+b.f.l.length)-(a.f.c.length+a.f.l.length);
      return b.f.n-a.f.n;
    });
    return out;
  }
  /* ---------- the flat lists behind the header counts ----------
     The counts in the header name four whole populations, and a count you can
     click should show you the thing it counted — not a filter that leaves you
     where you already were. So each one opens its own flat list: every
     referent, every cluster, every family, in one scrollable run. The search
     box still narrows it, which is what makes 3883 referents usable. */
  function everyRefRow(){
    var q=state.q, out=[];
    Object.keys(D.referents).forEach(function(name){
      var r=D.referents[name];
      if(state.onlyinf && !r.i) return;
      if(q && name.indexOf(q)<0 && String(r.d||"").toLowerCase().indexOf(q)<0) return;
      if(attrsActive() && !r.s.some(function(i){ return passAttrs(i) })) return;
      out.push({name:name,ref:r});
    });
    var s=state.sort;
    out.sort(function(a,b){
      if(s==="az") return a.name<b.name?-1:1;
      return b.ref.s.length-a.ref.s.length || (a.name<b.name?-1:1);
    });
    return out;
  }
  /* A cluster is a node holding more than one referent — the same test the
     rail's "clusters only" uses, so the list and the checkbox agree. */
  function everyClusterRow(){
    var q=state.q, out=[];
    Object.keys(D.groups).forEach(function(name){
      var g=D.groups[name];
      if((g.m||[]).length<2) return;
      if(state.onlyinf && !hasInferred({t:"group",k:name})) return;
      if(!groupPassesAttrs(name)) return;
      if(q && name.indexOf(q)<0 && !g.m.some(function(m){return m.indexOf(q)>=0})) return;
      out.push({name:name,g:g});
    });
    var s=state.sort;
    out.sort(function(a,b){
      if(s==="az") return a.name<b.name?-1:1;
      if(s==="members") return b.g.m.length-a.g.m.length || b.g.n-a.g.n;
      return (b.g.tn||b.g.n)-(a.g.tn||a.g.n) || b.g.m.length-a.g.m.length;
    });
    return out;
  }
  function everyFamilyRow(){
    var q=state.q;
    return familyRows()
      .filter(function(r){ return !q || r.name.toLowerCase().indexOf(q)>=0 })
      .map(function(r){ return {name:r.name,f:r.f,fn:speciesIn([r.name])} })
      .filter(function(r){ return r.fn>0 });
  }
  var ALLTITLE={referents:"Every referent",clusters:"Every cluster",families:"Every family"};
  /* Open one of those lists. It is not a step in the tree, so it clears the
     path rather than adding to it, and the panel goes back to its prompt. */
  function openAll(which){
    state.all=which; state.tab="clusters";
    state.path=[]; state.sel=null; state.poke=null;
    state.limit=120; state.scope=true; state.showall=false; state.pfilter="";
    markTabs("clusters"); markKindChips(); closeRail();
    record(); renderDetail(); render();
    window.scrollTo({top:0,behavior:"smooth"});
    say(ALLTITLE[which]);
  }

  /* children of whatever node the path currently points at: a family shows its
     top-level clusters, a cluster shows the clusters nested inside it. */
  var FAMGROUPS=null;
  function famGroups(fam){
    if(!FAMGROUPS){
      FAMGROUPS={};
      Object.keys(D.groups).forEach(function(g){
        var f=D.groups[g].f; if(!f) return;
        (FAMGROUPS[f]||(FAMGROUPS[f]=[])).push(g);
      });
    }
    return FAMGROUPS[fam]||[];
  }
  function speciesIn(fams){
    var sp={}, filter=attrsActive();
    fams.forEach(function(fam){
      famGroups(fam).forEach(function(g){
        (D.groups[g].m||[]).forEach(function(m){
          var r=D.referents[m];
          if(r) r.s.forEach(function(i){ if(!filter||passAttrs(i)) sp[i]=1 });
        });
      });
    });
    return Object.keys(sp).length;
  }
  function regionsOf(fam){ var f=D.families[fam]; return f && f.rg ? f.rg : null }
  /* Moving is one operation: set the path, point the panel at wherever we
     landed, redraw. The panel then always describes the place you are in,
     instead of the last thing you happened to click. */
  /* A level holding exactly one thing is not a level: it makes you click to
     see what you were already told. Walk straight through it. */
  function collapse(path){
    for(var i=0;i<6;i++){
      var st=path.map(function(p){return typeof p==="string"?{t:"family",k:p}:p});
      var last=st[st.length-1];
      if(!last || last.t==="referent") break;
      var kids;
      try{ kids=childrenOf(graphFocusFor(st)) }catch(e){ break }
      if(!kids || kids.length!==1) break;
      var only=kids[0];
      if(only.t==="species" || only.open===false) break;
      path=path.concat([{t:only.t,k:only.k}]);
    }
    return path;
  }
  function samePath(a,b){
    if(a.length!==b.length) return false;
    for(var i=0;i<a.length;i++){
      var x=typeof a[i]==="string"?{t:"family",k:a[i]}:a[i];
      var y=typeof b[i]==="string"?{t:"family",k:b[i]}:b[i];
      if(x.t!==y.t||String(x.k)!==String(y.k)) return false;
    }
    return true;
  }
  /* Going back has to clear the levels we walked through automatically,
     or "up" lands on a level that immediately forwards you here again. */
  function goBackTo(path){
    while(path.length && samePath(collapse(path),state.path)) path=path.slice(0,-1);
    goTo(path);
  }
  function goTo(path,opts){
    state.path=collapse(path); state.limit=120; state.scope=true; state.poke=null; state.showall=false; state.pfilter="";
    state.all="";   /* stepping into the tree leaves the flat list behind */
    var st=stepsOf(), last=st[st.length-1];
    if(!last) state.sel=null;
    else if(last.t==="group"||last.t==="referent") state.sel={t:last.t,k:last.k};
    else state.sel={t:"node",k:last.k,nt:last.t};
    if(!opts||opts.record!==false) record();
    closeRail();                   /* a move is the end of choosing a filter */
    renderDetail(); render(); markKindChips();
    if(opts&&opts.top) window.scrollTo({top:0,behavior:"smooth"});
  }
  function stepsOf(){ return state.path.map(function(p){ return typeof p==="string"?{t:"family",k:p}:p }) }
  function lastStep(){ var st=stepsOf(); return st[st.length-1] }
  function kindRows(){
    var tally={};
    Object.keys(D.families).forEach(function(n){
      var k=D.families[n].k||"unclassified";
      var t=tally[k]||(tally[k]={name:k,fams:0,n:0,list:[]});
      t.fams++; t.list.push(n);
    });
    var out=Object.keys(tally).map(function(k){
      var t=tally[k]; t.n=speciesIn(t.list); return t;
    }).filter(function(t){return t.n>0 && hasInferred({t:"kind",k:t.name})});
    if(state.sort==="az") out.sort(function(a,b){return a.name<b.name?-1:1});
    else out.sort(function(a,b){return b.n-a.n});
    return out;
  }
  function kindRow(r){
    var b=el("button","row");
    var nm=el("span","rowname",kindLabel(r.name)); nm.appendChild(el("span","intonode"," ›"));
    b.appendChild(nm);
    var meta=el("span","rowmeta");
    meta.appendChild(el("span","num nest",r.fams+(r.fams===1?" family":" families")));
    meta.appendChild(el("span","num",r.n+" Pokémon"));
    b.appendChild(meta);
    b.onclick=function(){ goTo([{t:"kind",k:r.name}],{top:true}) };
    return b;
  }
  function branchRows(kind){
    var defs=(D.branches||{})[kind];
    if(!defs) return null;
    return defs.map(function(d){
      return {name:d[0], fams:d[1], n:speciesIn(d[1])};
    }).filter(function(r){return r.fams.length && r.n>0 &&
      (r.fams.length>1 ? hasInferred({t:"branch",k:r.name}) : hasInferred({t:"family",k:r.fams[0]}))});
  }
  function branchRow(r){
    var b=el("button","row");
    var nm=el("span","rowname",r.name);
    if(r.fams.length>1) nm.appendChild(el("span","intonode"," ›"));
    b.appendChild(nm);
    var meta=el("span","rowmeta");
    meta.appendChild(el("span","num nest",r.fams.length+(r.fams.length===1?" family":" families")));
    meta.appendChild(el("span","num",r.n+" Pokémon"));
    b.appendChild(meta);
    b.onclick=function(){
      /* a branch holding one family is not worth a click of its own */
      var step = r.fams.length===1 ? {t:"family",k:r.fams[0]} : {t:"branch",k:r.name};
      goTo(state.path.concat([step]));
    };
    return b;
  }
  function familiesIn(step){
    var st=stepsOf();
    if(step.t==="kind"){
      var br=branchRows(step.k);
      if(br) return null;                        /* branches are shown instead */
      return Object.keys(D.families).filter(function(n){return (D.families[n].k||"unclassified")===step.k});
    }
    var defs=(D.branches||{})[st[0].k]||[];
    for(var i=0;i<defs.length;i++) if(defs[i][0]===step.k) return defs[i][1].slice();
    return [];
  }
  function nodeNames(){
    var st=stepsOf(), last=st[st.length-1], prev=st[st.length-2];
    if(last.t==="family"){
      var f=D.families[last.k];
      if(!f) return [];
      if(f.rg) return [];                       /* regions are rendered instead */
      return f.c.concat(state.onlymulti?[]:f.l);
    }
    if(last.t==="region"){
      var list=(regionsOf(prev.k)||{})[last.k]||[];
      return state.onlymulti ? list.filter(function(n){return D.groups[n].m.length>1}) : list.slice();
    }
    var g=D.groups[last.k];
    return (g && g.ch) ? g.ch.slice() : [];
  }
  function famMemberRows(fam){
    var names=nodeNames(), out=[];
    names.forEach(function(n){
      if(D.groups[n] && groupPassesAttrs(n) && hasInferred({t:"group",k:n})) out.push({name:n,g:D.groups[n]});
    });
    /* a node's own referents belong in the list too, beside the nested nodes —
       otherwise the bears inside "bear" are invisible while browsing. */
    var last=lastStep();
    if(last && last.t==="group" && D.groups[last.k]){
      (D.groups[last.k].m||[]).forEach(function(m){
        var r=D.referents[m];
        if(r && (!state.onlyinf || r.i)) out.push({name:m, ref:r});
      });
    }
    var s=state.sort;
    function size(x){ return x.ref ? x.ref.s.length : x.g.n }
    function kids(x){ return x.ref ? 0 : (x.g.ch||[]).length }
    out.sort(function(a,b){
      if(s==="az") return a.name<b.name?-1:1;
      if(s==="members") return (b.ref?1:b.g.m.length)-(a.ref?1:a.g.m.length) || size(b)-size(a);
      return (kids(b)>0)-(kids(a)>0) || size(b)-size(a) || (a.name<b.name?-1:1);
    });
    return out;
  }
  function refRow(r){
    var b=el("button","row");
    b.setAttribute("aria-current", state.sel&&state.sel.t==="referent"&&state.sel.k===r.name ? "true":"false");
    var nm=el("span","rowname",disp(r.name));
    if(srclink(r.ref)) nm.appendChild(el("span","wikimark"," ↗"));
    b.appendChild(nm);
    var meta=el("span","rowmeta");
    /* "in-universe" is a different claim from "allusion": the source is
       something inside the games or the anime rather than anything in the
       world, so there is no article to reach and nothing to compare against.
       A referent can be both. */
    if(r.ref.mr) meta.appendChild(el("span","num soft","in-universe"));
    if(r.ref.x) meta.appendChild(el("span","num soft","allusion"));
    /* a third provenance: some or all of these links were read off Pokédex
       entries rather than Bulbapedia's Origin section */
    if((r.ref.dx||[]).length) meta.appendChild(el("span","num entrymark",
      r.ref.dx.length>=r.ref.s.length?"Pokédex":"part Pokédex"));
    meta.appendChild(kindTag(r.ref.k,r.ref.i));
    meta.appendChild(el("span","num",shownCount({t:"referent",k:r.name},r.ref.s.length)+" Pokémon"));
    b.appendChild(meta);
    b.onclick=function(){
      select({t:"referent",k:r.name});       /* routes by the canonical path */
    };
    return b;
  }
  /* ---------- the long lists ----------
     Three and a half thousand rows is a different object from a hundred, and
     the controls that suited the short lists do not reach the far end of it.
     These are for the far end: a way back to the top from anywhere, and a way
     to land on a letter without passing everything before it. */
  function toTop(){
    /* Smooth is a courtesy over a screenful or two and a journey over thirty
       thousand pixels, which is what the referent list is. */
    var far=window.scrollY>4000;
    window.scrollTo({top:0,behavior:(REDUCE||far)?"auto":"smooth"});
    var q=$("#q"); if(q) try{ q.focus({preventScroll:true}) }catch(e){}
  }
  function syncTopBtn(){
    var b=$("#totop"); if(!b) return;
    b.hidden = !(window.scrollY>1200 && state.tab!=="map" && state.tab!=="atlas");
  }
  addEventListener("scroll",syncTopBtn,{passive:true});
  $("#totop").addEventListener("click",toTop);
  /* The letter a row files under — the same string the A–Z sort orders by, so
     the rail and the order it jumps through cannot disagree. */
  function rowLetter(r){
    var c=String(r.name||"").charAt(0).toUpperCase();
    return (c>="A"&&c<="Z")?c:"#";
  }
  var AZ="#ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  function renderAZ(){
    var bar=$("#azbar"); if(!bar) return;
    bar.innerHTML="";
    /* only the flat lists, and only once there is enough of one to be lost in */
    var on = !!state.all && state.tab==="clusters" && LASTROWS.length>200;
    bar.hidden=!on;
    if(!on) return;
    var have={};
    LASTROWS.forEach(function(r){ have[rowLetter(r)]=1 });
    AZ.forEach(function(c){
      var b=el("button","azkey"+(have[c]?"":" off"),c);
      b.type="button";
      b.disabled=!have[c];
      b.title = state.sort==="az" ? "Jump to "+c : "Jump to "+c+" — sorts A–Z first";
      b.onclick=function(){ jumpTo(c) };
      bar.appendChild(b);
    });
  }
  /* A letter is a request to be at that letter, so it sorts the list that way
     when it is not already — jumping to M down a list ordered by Pokémon count
     would land somewhere true and useless. */
  function jumpTo(c){
    if(state.sort!=="az"){ state.sort="az"; $("#sort").value="az"; state.limit=120; render() }
    var at=-1;
    for(var i=0;i<LASTROWS.length;i++){ if(rowLetter(LASTROWS[i])===c){ at=i; break } }
    if(at<0) return;
    if(state.limit<at+1){ state.limit=at+200; render() }
    requestAnimationFrame(function(){
      var rs=$("#results").querySelectorAll(".rows > *");
      var row=rs[at]; if(!row) return;
      /* a jump lands, it does not travel: smoothing this one would fly the
         reader through every row between here and there */
      try{ row.scrollIntoView({block:"start",behavior:"auto"}) }catch(e){ row.scrollIntoView() }
      try{ row.focus({preventScroll:true}) }catch(e){}
      say(c+" — row "+(at+1)+" of "+LASTROWS.length);
    });
  }

  /* ---------- where you are, on every tab ----------
     The four tabs have always shared one place — the same path drives Browse,
     the Map, the Atlas and the scoping of the Pokémon list — but each one said
     so in its own way: a breadcrumb here, a bare title there, a "within ..."
     bar on the fourth and nothing at all on the Atlas. Four idioms for one
     fact is why moving between them felt like losing the thread. This is that
     fact, written once, in the same spot on every tab.

     It is also the honest place to admit where the shared place is NOT
     applied: the Atlas still draws the whole world, and the Pokémon tab can be
     widened past it. Saying so beats letting the reader infer it from a count
     that looks wrong. */
  function renderWhere(){
    var bar=$("#wherebar"); if(!bar) return;
    bar.innerHTML="";
    /* the way out lives with the other head-row buttons, not in the trail, so
       that reading order and tab order follow the line as it is drawn */
    var oldx=document.querySelector(".headtools .whereclear"); if(oldx) oldx.remove();
    if(state.tab==="flags"){ bar.hidden=true; return }
    /* The field guide replaced the list, so the trail is the way back and has
       to be drawn even with no place open — this is the one view where the
       bar earns its keep without a path behind it. Esc does the same thing,
       and the ✕ sits with the other head tools like every other tab's. */
    if(inFieldGuide()){
      bar.hidden=false;
      var back=el("button","ghost","← Pokémon");
      back.title="Back to the list (Esc)";
      back.onclick=function(){ leaveFieldGuide() };
      bar.appendChild(back);
      var lst=el("button","crumblink","Pokémon");
      lst.onclick=function(){ leaveFieldGuide() };
      bar.appendChild(lst);
      /* a place open behind the list stays in the trail, so leaving the card
         returns you to the list you were actually reading */
      stepsOf().forEach(function(step,i){
        bar.appendChild(el("span","crumbsep","›"));
        var b=el("button","crumblink",
          step.t==="kind"?kindLabel(step.k):disp(step.k));
        b.onclick=function(){
          state.sel=null; state.poke=null;
          goBackTo(state.path.slice(0,i+1));
        };
        bar.appendChild(b);
      });
      bar.appendChild(el("span","crumbsep","›"));
      /* dedupeCrumb drops this when the heading already says it, which it
         does here — the heading IS where you are */
      bar.appendChild(el("span","crumbhere",D.species[String(state.sel.k)][0]));
      var gx=el("button","whereclear","✕ leave");
      gx.title="Back to the list of Pokémon";
      gx.onclick=function(){ leaveFieldGuide() };
      var gtools=document.querySelector(".resulthead .headtools");
      if(gtools) gtools.insertBefore(gx,gtools.firstChild); else bar.appendChild(gx);
      return;
    }
    /* a flat list is a Browse view; saying "Every cluster" over the Pokémon
       tab would name a list that tab is not showing */
    var st=stepsOf(), inPlace=st.length>0, inList=!!state.all && state.tab==="clusters";
    if(!inPlace && !inList){ bar.hidden=true; return }
    bar.hidden=false;
    if(inPlace){
      var up=el("button","ghost", st.length>1 ? "← Up" : "← All categories");
      up.title="Step out one level (Esc)";
      up.onclick=function(){ goBackTo(state.path.slice(0,-1)) };
      bar.appendChild(up);
      var all=el("button","crumblink","Categories");
      all.onclick=function(){ goTo([]) };
      bar.appendChild(all);
      st.forEach(function(step,i){
        var nx=st[i+1];
        if(step.t==="group" && nx && nx.t==="referent" && nx.k===step.k) return;   /* same name twice */
        bar.appendChild(el("span","crumbsep","›"));
        var label=step.t==="kind"?kindLabel(step.k):disp(step.k);
        if(i===st.length-1){ bar.appendChild(el("span","crumbhere",label)); return }
        var b=el("button","crumblink",label);
        b.onclick=function(){ goBackTo(state.path.slice(0,i+1)) };
        bar.appendChild(b);
      });
    }
    else bar.appendChild(el("span","crumbhere",ALLTITLE[state.all]));
    if(inPlace && state.tab==="atlas"){
      var aw=el("button","crumblink crumbopt", state.awide ? "· narrow to this" : "· whole world");
      aw.title=state.awide ? "Pin only what sits under this place" : "Draw every pin again";
      aw.onclick=function(){ state.awide=!state.awide; render() };
      bar.appendChild(aw);
    }
    if(inPlace && state.tab==="species"){
      var w=el("button","crumblink crumbopt", state.scope ? "· every Pokémon" : "· narrow to this");
      w.title=state.scope ? "Widen the list past this place" : "Show only the Pokémon under this place";
      w.onclick=function(){ state.scope=!state.scope; state.limit=120; render() };
      bar.appendChild(w);
    }
    var x=el("button","whereclear", inPlace ? "✕ leave" : "✕ close the list");
    x.title=inPlace ? "Back out to the categories" : "Stop listing every one of them";
    x.onclick=function(){
      if(inPlace) goTo([],{top:true});
      else { state.all=""; state.limit=120; renderDetail(); render(); record() }
    };
    var tools=document.querySelector(".resulthead .headtools");
    if(tools) tools.insertBefore(x,tools.firstChild); else bar.appendChild(x);
  }
  /* The trail runs along the head row now and stops where the heading begins,
     so the last step and the title would otherwise print the same word twice
     over. Drop the crumb, keep its separator, and let the heading itself be
     where you are. */
  function dedupeCrumb(){
    var here=$("#wherebar .crumbhere"), title=$("#resulttitle");
    if(here && title && here.textContent===title.textContent) here.remove();
  }
  /* The row holds one line whatever the trail does, which means a trail too
     long for it gives up width — and every crumb squeezed to an initial tells
     you nothing. Give up whole steps instead, oldest first, leaving a "…"
     back to the root, until what is left can be read in full. */
  function fitTrail(){
    var bar=$("#wherebar"); if(!bar || bar.hidden) return;
    var squeezed=function(){
      var c=bar.querySelectorAll(".crumblink,.crumbhere");
      for(var i=0;i<c.length;i++) if(c[i].scrollWidth > c[i].clientWidth+1) return true;
      return false;
    };
    var dots=null, guard=0;
    while(squeezed() && guard++ < 12){
      var first=bar.querySelector(".crumblink:not(.crumbgone):not(.crumbopt)");
      if(!first) break;
      var after=first.nextElementSibling;
      if(after && after.className==="crumbsep"){ var sep=after; after=sep.nextElementSibling; sep.remove() }
      first.remove();
      if(!dots){
        dots=el("button","crumblink crumbgone","…");
        dots.title="Back to the categories";
        dots.onclick=function(){ goTo([]) };
        bar.insertBefore(dots, after||null);
      }
    }
  }
  var ATTRCACHE=null;
  function attrsActive(){
    return state.types.size||state.gens.size||state.colours.size||state.misc.size;
  }
  function groupPassesAttrs(name){
    if(!attrsActive()) return true;
    if(!ATTRCACHE) ATTRCACHE={};
    if(ATTRCACHE[name]!=null) return ATTRCACHE[name];
    var g=D.groups[name], ok=false;
    if(g){
      var ids=Object.keys(speciesOfGroup(g));
      for(var i=0;i<ids.length;i++){ if(passAttrs(ids[i])){ ok=true; break } }
    }
    return (ATTRCACHE[name]=ok);
  }
  function passAttrs(id){
    var a=(D.attrs||{})[String(id)]; if(!a) return true;
    if(state.types.size && !(a.t||[]).some(function(t){return state.types.has(t)})) return false;
    if(state.gens.size && !state.gens.has(a.g)) return false;
    if(state.colours.size && !state.colours.has(a.c)) return false;
    if(state.misc.size){
      if(state.misc.has("legendary") && a.l!==1) return false;
      if(state.misc.has("mythical") && a.l!==2) return false;
      if(state.misc.has("stage1") && a.st!==1) return false;
      if(state.misc.has("fully") && !isFinal(id)) return false;
    }
    return true;
  }
  function isFinal(id){
    var a=(D.attrs||{})[String(id)]; if(!a) return true;
    return a.st===3 || (a.st===2 && !hasHigher(id)) || (a.st===1 && !hasHigher(id));
  }
  function hasHigher(id){
    /* a final form is one nothing evolves from: approximate with stage counts
       inside the same colour-blind check is wrong, so use the evolution map */
    var e=(D.evo||{})[String(id)];
    return e ? (e.to||[]).length>0 : false;
  }
  /* The place you are browsing is a filter in its own right: switching to the
     Pokémon tab should keep it, not throw it away. */
  function speciesUnder(){
    var st=stepsOf(); if(!st.length) return null;
    var last=st[st.length-1], sp={};
    function fromGroup(g){ var gg=D.groups[g]; if(gg) Object.keys(speciesOfGroup(gg)).forEach(function(i){sp[i]=1}) }
    /* A family counts the referents filed under it. Walking into child groups
       would also sweep in clusters that live in another family, which is how
       the scope and the row counts came to disagree. */
    function fromFamily(f){
      famGroups(f).forEach(function(g){
        ((D.groups[g]||{}).m||[]).forEach(function(m){
          var r=D.referents[m]; if(r) r.s.forEach(function(i){sp[i]=1});
        });
      });
    }
    if(last.t==="referent"){ ((D.referents[last.k]||{}).s||[]).forEach(function(i){sp[i]=1}) }
    else if(last.t==="group"){ fromGroup(last.k) }
    else if(last.t==="family"){ fromFamily(last.k) }
    else if(last.t==="region"){
      var pf=st[st.length-2];
      (((D.families[pf&&pf.k]||{}).rg||{})[last.k]||[]).forEach(fromGroup);
    }
    else if(last.t==="branch"){
      var defs=D.branches||{};
      Object.keys(defs).forEach(function(k){ defs[k].forEach(function(d){ if(d[0]===last.k) d[1].forEach(fromFamily) }) });
    }
    else if(last.t==="kind"){
      Object.keys(D.families).forEach(function(f){ if((D.families[f].k||"")===last.k) fromFamily(f) });
    }
    var ids=Object.keys(sp);
    return ids.length ? {label:last.k, set:sp, n:ids.length} : null;
  }
  /* Scoped to one referent, the Pokemon tab lists exactly what that referent
     refers to, so it owes the same form faces the referent node gives. A wider
     scope spans several referents and has no single form to name. */
  function scopeForms(){
    var st=stepsOf(); if(!st.length) return null;
    var last=st[st.length-1];
    return last.t==="referent" ? refForms(last.k) : null;
  }
  function speciesRows(){
    var q=state.q,out=[],scope=state.scope?speciesUnder():null;
    var sf=state.scope?scopeForms():null;
    Object.keys(D.species).forEach(function(id){
      var s=D.species[id];
      /* the scope already says which part of the taxonomy you are in, so the
         category chips would only subtract from it — ignore them while it is on */
      if(!passAttrs(id)) return;
      if(!hasInferred({t:"species",k:id})) return;
      if(scope && !scope.set[id]) return;
      if(q){
        var hit=s[0].toLowerCase().indexOf(q)>=0 || s[1].some(function(r){return r.toLowerCase().indexOf(q)>=0});
        if(!hit) return;
      }
      out.push({id:+id,s:s,fm:sf?sf[String(id)]||null:null});
    });
    var at=function(r){return (D.attrs||{})[String(r.id)]||{}};
    if(state.sort==="az") out.sort(function(a,b){return a.s[0]<b.s[0]?-1:1});
    else if(state.sort==="members") out.sort(function(a,b){return b.s[1].length-a.s[1].length});
    else if(state.sort==="bst") out.sort(function(a,b){return (at(b).bst||0)-(at(a).bst||0)});
    else if(state.sort==="tall") out.sort(function(a,b){return (at(b).h||0)-(at(a).h||0)});
    else if(state.sort==="heavy") out.sort(function(a,b){return (at(b).w||0)-(at(a).w||0)});
    else out.sort(function(a,b){return a.id-b.id});
    return out;
  }

  /* ---------- render ---------- */
  function render(){
    if(!D) return;
    var host=$("#results"); host.innerHTML=""; ATTRCACHE=null; INFCACHE=null;
    syncClears(); renderFilterBar(); renderWhere(); syncURL(false);
    setTimeout(syncTopBtn,0);
    setTimeout(topbar,0);          /* the heading row may have changed height */
    $("#rail").classList.toggle("hidden",state.tab==="flags");
    $("#pokefilters").classList.toggle("hidden",state.tab==="flags");
    var lay=document.querySelector(".layout");
    /* Which columns exist is layout, so it is settled here with the rest of
       the layout — above the Atlas and Map early returns, not below them.
       Below them it only ran on the tabs that reach the bottom of render,
       so leaving the field guide for the Atlas left `.guide` on the frame:
       the panel came back unhidden into a grid with no third track for it,
       which reads as the panel never coming back at all. */
    var guide=inFieldGuide();
    lay.classList.toggle("guide",guide);
    $("#detail").classList.toggle("hidden",state.tab==="flags"||guide);
    /* One frame on every tab, and the rail never moves — that is what makes
       switching feel continuous. What changes is where the slack goes:
         both side columns hold still at the same width on every tab, and the
         middle takes whatever is left — rows capped at a readable measure,
         the canvas free to use the rest.
       The column widths themselves now live in the stylesheet, so the
       breakpoints can actually win: setting them inline here is what used to
       keep three columns on a phone. */
    lay.classList.toggle("onecol",state.tab==="flags");
    $("#railtoggle").hidden = state.tab==="flags";   /* nothing to open there */
    syncSheet(); syncFocusBtns();
    $("#graph").classList.toggle("hidden",state.tab!=="map");
    $("#atlas").classList.toggle("hidden",state.tab!=="atlas");
    host.classList.toggle("hidden",state.tab==="map"||state.tab==="atlas");
    document.querySelector(".results").classList.toggle("mapmode",state.tab==="map");
    document.querySelector(".results").classList.toggle("atlasmode",state.tab==="atlas");
    if(state.tab==="atlas"){
      $("#resulttitle").textContent="Atlas";
      $("#resultnote").textContent=atlasBroken?"":"placing the referents\u2026";
      if(atlasBroken){
        $("#atlas").classList.add("hidden");
        host.classList.remove("hidden");
        host.appendChild(el("p","empty","The atlas layer could not be loaded \u2014 the other tabs still work."));
      } else {
        ensureAtlas().then(drawAtlas).catch(function(){
          atlasBroken=true; render();
        });
      }
      syncClears();
      return;
    }
    if(state.tab==="map"){
      var mf=graphFocus(true);
      $("#resulttitle").textContent=mf.label||mf.k;
      $("#resultnote").textContent=state.path.length?"click the middle node to go back":"the whole map";
      ensureD3().then(drawGraph).catch(function(){
        $("#graph").innerHTML='<p class="empty">The map needs the d3 library and it could not be loaded — Browse still works.</p>';
      });
      syncClears();
      return;
    }
    if(state.tab==="flags"){ renderFlags(host); return; }
    /* the Pokémon tab drills in: one selected, and the card takes the column
       the list was using. The frame was told about it above; this is the part
       that fills the column. */
    if(guide){
      var gs=D.species[String(state.sel.k)];
      $("#resulttitle").textContent=gs[0];
      $("#resultnote").textContent=dex(state.sel.k)+" · field guide";
      host.appendChild(fieldGuide(state.sel.k));
      syncClears();
      return;
    }
    var rows,mode;
    if(state.tab==="species"){
      rows=speciesRows(); mode="species"; $("#resulttitle").textContent="Pokémon";
    }
    else if(state.all){
      rows = state.all==="referents" ? everyRefRow()
           : state.all==="clusters"  ? everyClusterRow()
           : everyFamilyRow();
      mode = state.all==="families" ? "family" : "group";
      $("#resulttitle").textContent=ALLTITLE[state.all];
    }
    else if(state.q){ rows=groupRows(); mode="group"; $("#resulttitle").textContent="Search"; }
    else if(state.path.length){
      var st=stepsOf(), last=st[st.length-1];
      $("#resulttitle").textContent=last.t==="kind"?kindLabel(last.k):last.k;
      if(last.t==="kind" || last.t==="branch"){
        var fams=familiesIn(last);
        if(fams===null){ rows=branchRows(last.k); mode="branch"; }
        else { rows=fams.map(function(n){return {name:n,f:D.families[n],fn:speciesIn([n])}})
                 .filter(function(r){return r.fn>0 && hasInferred({t:"family",k:r.name})})
                 .sort(function(a,b){ return state.sort==="az" ? (a.name<b.name?-1:1) : b.fn-a.fn });
               mode="family"; }
      }
      else if(last.t==="referent" && D.referents[last.k]){
        /* the panel has always shown Mega Glalie under "beard"; the list beside
           it showed plain Glalie, so carry the referent's form into the row too */
        rows=D.referents[last.k].s.map(function(id){
               return {id:id,s:D.species[String(id)],fm:formFor(last.k,id)} })
             .filter(function(r){return r.s});
        mode="species";
      }
      else if(last.t==="family" && regionsOf(last.k)){ rows=regionRows(last.k); mode="region"; }
      else { rows=famMemberRows(); mode="group"; }
    }
    else { rows=kindRows(); mode="kind"; $("#resulttitle").textContent="Categories"; }
    var noun = mode==="species"?" Pokémon":(mode==="family"?" families":(mode==="region"?" places of origin":(mode==="kind"?" categories":(mode==="branch"?" groups":" clusters & referents"))));
    /* the flat list is a Browse view: naming the Pokémon tab's rows after it
       would label Pokémon "referents" whenever a list was left open */
    if(state.all && state.tab==="clusters")
      noun = state.all==="referents" ? " referents"
           : state.all==="clusters"  ? " clusters" : " families";
    $("#resultnote").textContent = rows.length + noun + (state.q?" matching “"+state.q+"”":"")
      + (mode==="species" && !state.q ? " · and what each design was drawn from" : "");
    dedupeCrumb(); fitTrail();
    LASTROWS=rows; LASTMODE=mode; syncExport(); renderAZ();
    if(!rows.length){ host.appendChild(noMatch()); return }
    var list=el("div","rows");
    rows.slice(0,state.limit).forEach(function(r){
      list.appendChild(
        mode==="species"?speciesRow(r):
        mode==="kind"?kindRow(r):
        mode==="branch"?branchRow(r):
        mode==="family"?familyRow(r):
        mode==="region"?regionRow(r):(r.ref?refRow(r):groupRow(r)));
    });
    host.appendChild(list);
    if(rows.length>state.limit){
      var m=el("button","more","Show "+Math.min(200,rows.length-state.limit)+" more of "+rows.length);
      m.onclick=function(){ grow(rows.length,true) };
      host.appendChild(m);
      /* 3883 referents was nineteen presses of that button. Reaching the end
         of what is drawn is the same request, so the scroll makes it for you —
         the button stays, because a keyboard never reaches the bottom of a
         list that keeps growing away from it, and it is the only way to grow
         one without a pointer. */
      watchTail(m);
    }
  }
  /* Growing a list should not move it: hold the scroll where it is and, when
     a person asked rather than the scroll, put the caret on the first row that
     just arrived so the keyboard keeps its place too. */
  function grow(total,byHand){
    var at=state.limit, y=window.scrollY;
    state.limit+=200; render();
    window.scrollTo(0,y);
    requestAnimationFrame(function(){
      window.scrollTo(0,y);
      if(byHand){
        var rs=$("#results").querySelectorAll(".rows > *");
        if(rs[at]){ try{ rs[at].focus({preventScroll:true}) }catch(e){} }
      }
      say((total>state.limit?200:total-at)+" more shown");
    });
  }
  var TAILWATCH=null;
  function watchTail(m){
    if(TAILWATCH){ TAILWATCH.disconnect(); TAILWATCH=null }
    if(!window.IntersectionObserver) return;      /* the button still works */
    TAILWATCH=new IntersectionObserver(function(es){
      if(!es.some(function(e){ return e.isIntersecting })) return;
      TAILWATCH.disconnect(); TAILWATCH=null;     /* the next render re-arms it */
      m.click();
    },{rootMargin:"600px"});                      /* ahead of the edge, not at it */
    TAILWATCH.observe(m);
  }
  /* Nothing matched. Say why, offer the way out, and — when it looks like a
     near miss rather than a filter problem — name the closest thing there is. */
  function noMatch(){
    var box=el("div");
    var tight=(state.tab==="species" && (attrsActive()||state.scope));
    box.appendChild(el("p","empty", tight
      ? "No Pokémon match all of these filters at once."
      : (state.q ? "Nothing here is called “"+state.q+"”." : "Nothing matches that.")));
    if(state.q && D){
      var near=suggestFor(state.q.slice(0,Math.max(3,state.q.length-2)))
               .filter(function(s){return s.label.toLowerCase()!==state.q})[0];
      if(near){
        var p=el("p","didyou"); p.appendChild(document.createTextNode("Did you mean "));
        var b=el("button","crumblink",near.label);
        b.onclick=function(){ pickSuggest(near) };
        p.appendChild(b); p.appendChild(document.createTextNode("?"));
        box.appendChild(p);
      }
    }
    var acts=el("div","emptyacts"), any=false;
    function act(label,fn){ var b=el("button","",label); b.onclick=fn; acts.appendChild(b); any=true }
    if(state.q) act("Clear the search “"+state.q+"”",function(){ state.q=""; $("#q").value=""; closeSuggest(); state.limit=120; render() });
    if(attrsActive()) act("Drop the "+filterCount()+" attribute filters",function(){
      state.types.clear(); state.gens.clear(); state.colours.clear(); state.misc.clear();
      buildPokeFilters(); state.limit=120; render();
    });
    if(state.tab==="species" && state.scope) act("Search every Pokémon",function(){ state.scope=false; state.limit=120; render() });
    if(state.onlymulti) act("Include single referents",function(){ state.onlymulti=false; $("#onlymulti").checked=false; render() });
    if(state.onlyinf) act("Include read categories",function(){ state.onlyinf=false; $("#onlyinf").checked=false; INFCACHE=null; render() });
    if(state.path.length) act("Leave "+(lastStep().t==="kind"?kindLabel(lastStep().k):lastStep().k),function(){ goBackTo(state.path.slice(0,-1)) });
    if(!any) act("Back to the categories",function(){ goTo([]) });
    box.appendChild(acts);
    return box;
  }
  var KINDLABEL={object:"objects",person:"people",concept:"concepts",
                 prehistoric:"prehistoric life"};
  function kindLabel(k){ return KINDLABEL[k]||k }
  function kindClass(k){ return "k-"+String(k||"unclassified").replace(/[^a-z]/gi,"") }
  /* Which category is open, if one is. A category is the first step of the
     path, never a deeper one, so this is the whole of it. */
  function activeKind(){ var st=stepsOf(); return (st.length && st[0].t==="kind") ? st[0].k : null }
  function kindTag(k,guess){
    var t=el("span","kind "+kindClass(k)+(guess?" guess":""),k||"unclassified");
    if(guess) t.title="Category inferred from the Pokémon citing it — correct it if it looks wrong";
    return t;
  }
  function regionRows(fam){
    var rg=regionsOf(fam), out=[];
    Object.keys(rg).some;
    Object.keys(rg).forEach(function(name){
      var sp={};
      rg[name].forEach(function(g){
        (D.groups[g].m||[]).forEach(function(m){
          var r=D.referents[m]; if(r) r.s.forEach(function(i){sp[i]=1});
        });
      });
      var filter=attrsActive();
      var ids=Object.keys(sp).filter(function(i){return !filter||passAttrs(i)});
      if(!ids.length) return;
      if(state.onlyinf && !rg[name].some(function(g){return hasInferred({t:"group",k:g})})) return;
      out.push({name:name, list:rg[name], n:ids.length});
    });
    if(state.sort==="az") out.sort(function(a,b){return a.name<b.name?-1:1});
    else out.sort(function(a,b){return b.list.length-a.list.length});
    return out;
  }
  function regionRow(r){
    var b=el("button","row");
    var nm=el("span","rowname",r.name);
    nm.appendChild(el("span","intonode"," ›"));
    b.appendChild(nm);
    var meta=el("span","rowmeta");
    meta.appendChild(el("span","num nest",r.list.length+" clusters"));
    meta.appendChild(el("span","num",r.n+" Pokémon"));
    b.appendChild(meta);
    b.onclick=function(){ goTo(state.path.concat([{t:"region",k:r.name}])) };
    return b;
  }
  function familyRow(r){
    var b=el("button","row");
    b.appendChild(el("span","rowname",r.name));
    var meta=el("span","rowmeta");
    var inside=r.f.c.length+(r.f.l||[]).length;
    meta.appendChild(el("span","num nest",inside+(inside===1?" cluster":" clusters")));
    meta.appendChild(kindTag(r.f.k));
    meta.appendChild(el("span","num",(r.fn!=null?r.fn:r.f.n)+" Pokémon"));
    b.appendChild(meta);
    b.onclick=function(){ goTo(state.path.concat([{t:"family",k:r.name}]),{top:true}) };
    return b;
  }
  /* with filters on, a row shows the filtered total — otherwise the list and
     the map print different numbers for the same cluster */
  function shownCount(node,raw){
    if(!attrsActive()) return raw;
    return mapCount(node);
  }
  function groupRow(r){
    var leaf=r.g.m.length<2, only=leaf?r.g.m[0]:null;
    var b=el("button","row");
    var cur = state.sel && ((leaf && state.sel.t==="referent" && state.sel.k===only) ||
                            (!leaf && state.sel.t==="group" && state.sel.k===r.name));
    b.setAttribute("aria-current",cur?"true":"false");
    var kids=(r.g.ch||[]).length;
    var nm=el("span","rowname",disp(leaf&&!kids?only:r.name));
    if(kids) nm.appendChild(el("span","intonode"," ›"));
    b.appendChild(nm);
    var meta=el("span","rowmeta");
    if(kids) meta.appendChild(el("span","num nest",kids+(kids===1?" cluster":" clusters")));
    meta.appendChild(el("span","num",leaf?"1 referent":r.g.m.length+" referents"));
    meta.appendChild(kindTag(r.g.k,r.g.i));
    meta.appendChild(el("span","num",shownCount({t:"group",k:r.name},kids?(r.g.tn||r.g.n):r.g.n)+" Pokémon"));
    b.appendChild(meta);
    b.onclick=function(){
      /* a node with children both opens and shows itself, so a click always
         goes one step more specific */
      /* every row is a move: the map follows the list, always */
      if(kids) select({t:"group",k:r.name});
      else if(leaf) select({t:"referent",k:only});
      else select({t:"group",k:r.name});
    };
    return b;
  }
  /* the categories a Pokémon draws on, for the rail to light up */
  function kindsOf(id){
    var out={}, sp=D.species[String(id)];
    (sp?sp[1]:[]).forEach(function(x){
      var ref=D.referents[String(x).toLowerCase()];
      if(ref) out[ref.k||"unclassified"]=1;
    });
    return out;
  }
  function litRail(kinds){
    [].forEach.call(document.querySelectorAll("#kinds .chip"),function(c){
      c.classList.toggle("lit", !!(kinds && kinds[c.dataset.kind]));
    });
  }
  /* Which category a Pokémon leans on most, for the stripe down its row.
     Not the first of its categories alphabetically — "concept" would beat
     "life" on a frog — but the one most of its referents actually belong to. */
  function mainKind(id){
    var n={}, best=null, sp=D.species[String(id)];
    (sp?sp[1]:[]).forEach(function(x){
      var ref=D.referents[String(x).toLowerCase()];
      if(!ref) return;
      var k=ref.k||"unclassified";
      n[k]=(n[k]||0)+1;
      if(!best || n[k]>n[best] || (n[k]===n[best] && k<best)) best=k;
    });
    return best;
  }
  /* A row in the index of a field guide, which is a different job from a row
     in a result set. What a reader wants from it is a reason to open the
     entry, and the only thing here that supplies one is what the design was
     drawn from — so the names go on the row and the count that used to sit
     in their place does not. A count answers "how many", which nobody asked. */
  function speciesRow(r){
    var mk=mainKind(r.id);
    var b=el("button","row srow"+(mk?" "+kindClass(mk):""));
    b.addEventListener("mouseenter",function(){ litRail(kindsOf(r.id)) });
    b.addEventListener("mouseleave",function(){ litRail(null) }); b.setAttribute("aria-current",state.sel&&state.sel.t==="species"&&state.sel.k===r.id?"true":"false");
    b.appendChild((r.fm&&formSprite(r.fm))||spriteOrGap(r.id));
    var mid=el("span","rowmid");
    var top=el("span","rowtop");
    /* the form name belongs beside the Pokemon's, not out by the types */
    var nm=el("span","rowname",r.s[0]);
    if(r.fm){
      var ff=formName(r.fm);
      if(ff) nm.appendChild(el("span","formtag",ff));
    }
    top.appendChild(nm);
    top.appendChild(el("span","num rdex",dex(r.id)));
    mid.appendChild(top);
    /* Four names and a remainder: enough to tell a frog from a fungus at a
       glance, and short enough that a thousand of these still scan. The line
       clips rather than wraps, so every row is the same height however long
       a referent's name runs. */
    /* A dex-derived link is not a design source, and this line's own heading
       says that is what it lists — so it stays out of the row and shows in
       the card's "From the Pokédex" band instead. Without this the index says
       Spearow was drawn from a sparrow, a shrike and territoriality. */
    var refs=(r.s[1]||[]).filter(function(x){
      var ref=D.referents[String(x).toLowerCase()];
      return !(ref && (ref.dx||[]).indexOf(+r.id)>=0);
    });
    if(refs.length){
      var line=el("span","rowrefs");
      /* the names clip, the remainder does not: "+4" riding on the end of the
         clipped string is the first thing to disappear, and it is the part
         that says there is more to see */
      line.appendChild(el("span","rnames",refs.slice(0,4).join(" · ")));
      if(refs.length>4) line.appendChild(el("span","rmore","+"+(refs.length-4)));
      mid.appendChild(line);
    } else {
      mid.appendChild(el("span","rowrefs none","nothing recorded yet"));
    }
    b.appendChild(mid);
    var meta=el("span","rowmeta");
    var a=(D.attrs||{})[String(r.id)];
    if(a){
      (a.t||[]).forEach(function(t){
        var x=el("span","type",t);
        x.style.setProperty("--th",(TYPEHUE[t]!=null?TYPEHUE[t]:0));
        meta.appendChild(x);
      });
      if(a.l===1) meta.appendChild(el("span","num rare","legendary"));
      if(a.l===2) meta.appendChild(el("span","num rare","mythical"));
      if(state.sort==="bst") meta.appendChild(el("span","num",a.bst));
      else if(state.sort==="tall") meta.appendChild(el("span","num",(a.h/10)+" m"));
      else if(state.sort==="heavy") meta.appendChild(el("span","num",(a.w/10)+" kg"));
    }
    /* the referent count only where it is what you sorted by, the way the
       other sorts already earn their column */
    if(state.sort==="members") meta.appendChild(el("span","num",r.s[1].length+" refs"));
    b.appendChild(meta);
    b.onclick=function(){select({t:"species",k:r.id})};
    return b;
  }

  /* ---------- history ----------
     Every move that changes what the panel shows is recorded, so the arrows
     walk back and forth through the trail you actually followed. */
  var hist=[], hpos=-1, replaying=false;
  function sameStep(a,b){
    if(!a||!b) return false;
    var x=a.sel,y=b.sel;
    var s = (!x&&!y) || (x&&y&&x.t===y.t&&String(x.k)===String(y.k));
    return s && a.fam===b.fam && a.tab===b.tab && (a.all||"")===(b.all||"");
  }
  function record(){
    if(replaying) return;
    var now={sel:state.sel?{t:state.sel.t,k:state.sel.k}:null,fam:state.path.join(" › "),
             tab:state.tab,path:state.path.slice(),poke:state.poke,all:state.all};
    if(sameStep(hist[hpos],now)) return;
    hist=hist.slice(0,hpos+1);
    hist.push(now); hpos=hist.length-1;
    if(hist.length>300){ hist.shift(); hpos-- }
    syncURL(true);
  }
  function travel(step){
    var n=hpos+step;
    if(n<0 || n>=hist.length) return;
    hpos=n;
    var h=hist[n];
    replaying=true;
    state.sel=h.sel?{t:h.sel.t,k:h.sel.k}:null;
    state.path=(h.path||[]).slice(); state.limit=120;
    state.poke=(h.poke==null?null:h.poke);
    state.all=h.all||"";          /* alt-← out of a flat list lands back in it */
    if(state.tab!==h.tab){
      state.tab=h.tab;
      ["clusters","map","atlas","species","flags"].forEach(function(o){ $("#tab-"+o).setAttribute("aria-selected",o===h.tab?"true":"false") });
    }
    renderDetail(); render();
    replaying=false;
    syncURL(false);
  }
  var TABKEYS={"1":"clusters","2":"map","3":"atlas","4":"species","5":"flags"};
  if(!FLAGGING) delete TABKEYS["5"];
  addEventListener("keydown",function(e){
    var typing = e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    /* ⌘K reaches the box from anywhere, including from inside the box */
    if((e.metaKey||e.ctrlKey) && (e.key==="k"||e.key==="K")){ e.preventDefault(); focusSearch(); return }
    if(typing) return;
    if(e.key==="Escape"){
      if(!$("#helpwrap").hidden){ e.preventDefault(); closeHelp(); return }
      if(document.body.classList.contains("railopen")){ e.preventDefault(); closeRail(); return }
      if(document.body.classList.contains("sheetopen")){ e.preventDefault(); state.sel=null; record(); renderDetail(); render(); return }
      /* Escape steps out one level, wherever you are — the map's middle node
         and Browse's "Up" button do the same thing, so the key should too.
         On the Pokémon tab's field guide, one level out is the list. */
      if(inFieldGuide()){ e.preventDefault(); leaveFieldGuide(); return }
      if(state.poke!=null || state.path.length){ e.preventDefault(); graphUp(); return }
      if(state.sel){ e.preventDefault(); state.sel=null; record(); renderDetail(); render(); return }
      if(state.q){ e.preventDefault(); state.q=""; $("#q").value=""; render(); return }
    }
    if(e.altKey||e.metaKey||e.ctrlKey){
      if(e.key==="ArrowLeft"){ e.preventDefault(); travel(-1) }
      if(e.key==="ArrowRight"){ e.preventDefault(); travel(1) }
      return;
    }
    if(e.key==="/"){ e.preventDefault(); focusSearch(); return }
    if(e.key==="?"){ e.preventDefault(); openHelp(); return }
    if(TABKEYS[e.key]){ e.preventDefault(); setTab(TABKEYS[e.key]); return }
    if(e.key==="f"||e.key==="F"){
      if(state.tab==="map"||state.tab==="atlas"){ e.preventDefault(); toggleFocusMode() }
      return;
    }
    if(e.key==="r"||e.key==="R"){ e.preventDefault(); surprise(); return }
    if(e.key==="c"||e.key==="C"){ e.preventDefault(); copyLink(); return }
  });

  /* Where a cluster or referent sits, as a full path from its category down:
     selecting one from the panel has to move Browse and the Map too, or the
     panel ends up describing a place the other two columns are not in. */
  /* the path down to a family: category, the branch when there is one, family */
  function famSteps(fam){
    var f=D.families[fam]; if(!f) return null;
    var kind=f.k||"unclassified", steps=[{t:"kind",k:kind}];
    var defs=(D.branches||{})[kind]||[];
    for(var i=0;i<defs.length;i++){
      if(defs[i][1].indexOf(fam)>=0){
        if(defs[i][1].length>1) steps.push({t:"branch",k:defs[i][0]});
        break;
      }
    }
    steps.push({t:"family",k:fam});
    return steps;
  }
  function pathTo(sel){
    var g=null;
    if(sel.t==="referent"){ var r=D.referents[sel.k]; if(!r) return null; g=r.g }
    else if(sel.t==="group"){ g=sel.k }
    else return null;
    if(!D.groups[g]) return null;
    var chain=[], seen={}, cur=g;
    while(cur && !seen[cur]){ seen[cur]=1; chain.unshift(cur); cur=D.groups[cur].p }
    var steps=[], top=chain[0], fam=D.groups[top].f, f=fam&&D.families[fam];
    if(f){
      steps=famSteps(fam)||[];
      if(f.rg) for(var rg in f.rg){ if(f.rg[rg].indexOf(top)>=0){ steps.push({t:"region",k:rg}); break } }
    }
    chain.forEach(function(c){ steps.push({t:"group",k:c}) });
    if(sel.t==="referent") steps.push({t:"referent",k:sel.k});
    return steps;
  }
  function select(sel){
    /* A Pokémon is not a place in the tree — it hangs off many referents at
       once. So the map centres on it instead, and shows that whole fan. */
    state.poke = (sel && sel.t==="species") ? sel.k : null;
    state.showall=false; state.pfilter="";
    var route=pathTo(sel);
    if(route){ goTo(route) }
    else { state.sel=sel; record(); renderDetail(); render() }
    var d=$("#detail");
    if(d){
      d.scrollTop=0;                       /* a new selection starts at its own top */
      /* where the panel is a sheet it has to be raised, not scrolled to */
      if(narrow()){ syncSheet(); return }
      var r=d.getBoundingClientRect();
      if(r.top>innerHeight-40 || r.bottom<40){   /* only when it is genuinely off screen */
        try{ d.scrollIntoView({block:"nearest"}) }catch(e){}
      }
    }
  }

  function renderDetail(){
    var d=$("#detail");
    /* A chip torn out from under the pointer never gets its pointerleave, so
       clicking one would leave the map dimmed around a hint for a chip that
       no longer exists. The panel being rebuilt is the end of any hint it
       was showing. */
    atlasHilite(null);
    /* the sheet's close button is part of the frame, not of the contents */
    var close=$("#sheetclose");
    d.innerHTML="";
    if(close) d.appendChild(close);
    syncSheet();
    var sel=state.sel;
    if(!sel){
      var hd=el("div","dhead"), ht=el("div","dtitles");
      hd.appendChild(ht); hd.appendChild(navButtons());
      d.appendChild(hd);
      d.appendChild(el("p","empty","Pick a family, then a cluster, to see what sits inside it."));
      return;
    }
    var head=el("div","dhead"), titles=el("div","dtitles");
    var title,sub,body=el("div");

    if(sel.t==="group"){
      var g=D.groups[sel.k];
      /* a grouping node owns no referents of its own, so report its subtree */
      var tot=g.tn||g.n, own=g.m.length;
      title=disp(sel.k); sub=(g.f?g.f+" · ":"")+(g.rg?g.rg+" · ":"")+(g.k||"unclassified")+(g.i?" · inferred":"")+
        " · "+tot+" Pokémon · "+(own?own+" referent"+(own===1?"":"s"):(g.ch||[]).length+" groups inside");
      if(g.ch && g.ch.length){
        body.appendChild(sectionTitle("Nested inside"));
        var nl=el("div","taglist");
        g.ch.forEach(function(ch){
          var t=el("button","tag",disp(ch)+" ("+(D.groups[ch].tn||D.groups[ch].n)+")");
          t.dataset.cluster=ch;
          t.onclick=function(){ goTo(state.path.concat([{t:"group",k:ch}])) };
          nl.appendChild(t);
        });
        body.appendChild(nl);
      }
      body.appendChild(sectionTitle("Referents in this cluster"));
      var tl=el("div","taglist");
      g.m.slice().sort().forEach(function(m){
        var t=el("button","tag"+(D.referents[m]&&srclink(D.referents[m])?" wiki":""),disp(m));
        t.dataset.ref=m;
        var rk=D.referents[m];
        if(rk && rk.k && rk.k!==g.k) t.appendChild(kindTag(rk.k,rk.i));
        t.onclick=function(){select({t:"referent",k:m})};
        tl.appendChild(t);
      });
      body.appendChild(tl);
      /* The header counts the whole subtree, so the list has to cover it too:
         own referents first, then whatever the nested clusters add — otherwise
         "horse · 9 Pokémon" shows five and Ponyta is nowhere. */
      var own=unionSpecies(g.m);
      var all=Object.keys(speciesOfGroup(g)).map(Number).sort(function(a,b){return a-b});
      var seen={}; own.forEach(function(i){ seen[i]=1 });
      var nested=all.filter(function(i){ return !seen[i] });
      var under=refsUnder({t:"group",k:sel.k});
      var ownForms=formsAcross(g.m), allForms=formsAcross(under);
      body.appendChild(sectionTitle("Pokémon"));
      body.appendChild(speciesTags(own.length?own:all,own.length?ownForms:allForms));
      if(own.length && nested.length){
        body.appendChild(sectionTitle("In the clusters nested here · "+nested.length));
        body.appendChild(speciesTags(nested,allForms));
      }
      var og=originSpread(under);
      if(og) body.appendChild(og);
    }
    else if(sel.t==="referent"){
      var r=D.referents[sel.k];
      var rg=D.groups[r.g]||{};
      /* a referent can hold both kinds of link — `symbiosis` has Mantine and
         Remoraid from Bulbapedia and could have Paras from its Pokédex
         entries — so the subtitle says "all" or "some" rather than flattening
         the two into one word */
      var ndex=(r.dx||[]).length;
      title=disp(sel.k); sub=((rg.f?rg.f+" · ":"")+(r.k||"unclassified"))+(r.mr?" · in-universe":"")+(r.x?" · allusion":"")+(r.i?" · inferred":"")+(ndex?(ndex>=r.s.length?" · from Pokédex entries":" · "+ndex+" from Pokédex entries"):"")+" · "+r.s.length+" Pokémon";
      if(rg.m && rg.m.length>1){
        var up=el("button","tag","↑ see the whole “"+r.g+"” cluster ("+rg.m.length+" referents)");
        up.onclick=function(){select({t:"group",k:r.g})};
        body.appendChild(up);
      }
      body.appendChild(sectionTitle("Pokémon"));
      body.appendChild(speciesTags(r.s,sel.k));
      var og=originSection(sel.k);
      if(og) body.appendChild(og);
      /* The source line. `w` stays a bare article title because the geo and
         audit passes feed it straight to Wikipedia's API — a section goes in
         `ws` and an off-Wikipedia source in `u`, where neither can poison a
         lookup. A referent with no article at all keeps all three empty
         rather than being sent to a disambiguation page. */
      var src=srclink(r);
      if(src){
        var wa=el("a","src",src.label+" ↗");
        wa.href=src.href;
        wa.target="_blank"; wa.rel="noopener noreferrer";
        var wp=el("p"); wp.style.marginTop="14px"; wp.appendChild(wa); body.appendChild(wp);
      }
    }
    else if(sel.t==="place"){
      /* A place is not a node in the tree — it is where the things in the
         tree came from, so it lists its referents by category and then every
         Pokémon that reaches it through them. */
      var pl=atlasPlace(sel.k);
      title=sel.k;
      if(!pl){
        sub="place of origin";
        body.appendChild(el("p","empty","Nothing is placed here with these filters."));
      } else {
        sub="place of origin · "+pl.refs.length+" referent"+(pl.refs.length===1?"":"s")+
            " · "+pl.n+" Pokémon";
        /* an area says so, and says the shading is where it means */
        var shaded=GEO.areas && GEO.areas[pl.name];
        var range=GEO.ranges && GEO.ranges[pl.name];
        var how=el("div","dvia",howPlaced(pl)+(
          range  ? " \u2014 a natural range, outlined on the Atlas while this is open"
                 : shaded ? " \u2014 a culture area; the shading on the Atlas is the ground it covers"
                 : pl.soft ? " \u2014 a culture area, so the pin is a region, not a spot" : ""));
        body.appendChild(how);
        /* An area is a lid. Its pin carries the whole region's count, and
           while the Atlas is rolled up the places underneath have no mark of
           their own to click — so the card is the way in to them. */
        var kids=atlasPlaces().filter(function(o){
          return o.name!==pl.name && GEO.pr && GEO.pr[o.i]===pl.name;
        }).sort(function(a,b){ return b.n-a.n || (a.name<b.name?-1:1) });
        if(kids.length){
          body.appendChild(sectionTitle("Places in this area · "+kids.length));
          var pcs=el("div","oplace wrapped");
          kids.forEach(function(o){
            var b=el("button","tag origin"+(o.soft?" soft":""),o.name);
            b.appendChild(el("span","ocount",String(o.n)));
            b.title=o.refs.length+" referent"+(o.refs.length===1?"":"s")+
                    " \u00b7 "+o.n+" Pok\u00e9mon \u2014 open it on the Atlas";
            b.onclick=function(){ openPlaceOnAtlas(o.name) };
            pcs.appendChild(b);
          });
          body.appendChild(pcs);
        }
        var byk={};
        pl.refs.forEach(function(m){
          var k=(D.referents[m]||{}).k||"unclassified";
          (byk[k]||(byk[k]=[])).push(m);
        });
        Object.keys(byk).sort(function(a,b){ return byk[b].length-byk[a].length }).forEach(function(k){
          body.appendChild(sectionTitle(kindLabel(k)+" · "+byk[k].length));
          var tl=el("div","taglist");
          byk[k].sort(function(a,b){
            return (D.referents[b].s||[]).length-(D.referents[a].s||[]).length || (a<b?-1:1);
          }).forEach(function(m){
            var r=D.referents[m];
            var t=el("button","tag"+(srclink(r)?" wiki":""),disp(m));
            t.dataset.ref=m;
            t.title=(GEO.vias[GEO.refs[m][1]]||"")+" · "+(r.s||[]).length+" Pokémon";
            if(r.i) t.appendChild(kindTag(r.k,true));
            t.onclick=function(){ select({t:"referent",k:m}) };
            tl.appendChild(t);
          });
          body.appendChild(tl);
        });
        body.appendChild(sectionTitle("Pokémon · "+pl.n));
        body.appendChild(speciesTags(Object.keys(pl.sp).map(Number).sort(function(a,b){return a-b}),
                                     formsAcross(pl.refs)));
      }
    }
    else if(sel.t==="node"){
      /* a kind, branch, family or region: describe the place, list what is in it */
      /* Count the whole subtree. Walking only the children missed every child
         that was itself a branch, which is why "life" claimed 229 Pokémon
         while one family inside it claimed 322. */
      var f=graphFocus(), kids=childrenOf(f);
      var pkids=nodeAllSpecies(f).map(Number);
      if(attrsActive()) pkids=pkids.filter(function(i){ return passAttrs(i) });
      pkids.sort(function(a,b){return a-b});
      var label={kind:"category",branch:"group of families",family:"family",region:"place of origin"}[sel.nt]||"";
      var pk=pkids.length;
      /* name what is inside, instead of a bare "4 inside" */
      var noun={family:"families",branch:"groups of families",group:"clusters",
                referent:"referents",species:"Pokémon",region:"places of origin",
                kind:"categories"}[(kids[0]||{}).t]||"inside";
      title=sel.nt==="kind"?kindLabel(sel.k):sel.k;
      sub=label+(pk?" · "+pk+" Pokémon":"")+(kids.length?" · "+kids.length+" "+noun:"");
      body.appendChild(sectionTitle("Inside"));
      var kcap=state.showall?kids.length:80;
      var nl=el("div","taglist");
      kids.slice(0,kcap).forEach(function(c){
        var t=el("button","tag",disp(c.label)+(c.n?" ("+c.n+")":""));
        t.dataset.node=c.t+":"+c.k;
        if(c.fam) t.dataset.fam=c.fam;          /* a region belongs to a family */
        t.onclick=function(){ goTo(state.path.concat([{t:c.t,k:c.k}])) };
        nl.appendChild(t);
      });
      body.appendChild(nl);
      if(kids.length>kcap) body.appendChild(showAllBtn(kids.length-kcap,"more inside"));
      /* and the Pokémon themselves: a place that counts 19 of them should let
         you see them, not only the names of its boxes */
      if(pkids.length){
        /* A cap with no way past it is a dead end in a panel whose whole job
           is to show what is in a place. The cap stays — 800 chips is not a
           list anyone reads — but it lifts, and the box above it narrows the
           chips by name without leaving the panel. */
        /* the box narrows the whole set, not the slice that happens to be
           drawn — searching inside a cap finds nothing and says so wrongly */
        var hits=filterIds(pkids), pcap=state.showall?hits.length:120;
        body.appendChild(sectionTitle(
          state.pfilter ? "Pokémon · "+hits.length+" of "+pkids.length+" match “"+state.pfilter+"”"
          : (pkids.length>pcap ? "Pokémon · first "+pcap+" of "+pkids.length : "Pokémon ("+pkids.length+")")));
        if(pkids.length>24) body.appendChild(chipFilter());
        if(!hits.length) body.appendChild(el("p","fnote","Nothing here is called that."));
        body.appendChild(speciesTags(hits.slice(0,pcap),formsAcross(refsUnder(f))));
        if(hits.length>pcap) body.appendChild(showAllBtn(hits.length-pcap,"more Pokémon"));
      }
      /* A region node is already a place — "Norse & Germanic" saying it is
         mostly Norse & Germanic helps nobody — so only the other three ask. */
      if(sel.nt!=="region"){
        var ng=originSpread(refsUnder(f));
        if(ng) body.appendChild(ng);
      }
    }
    else {
      var s=D.species[String(sel.k)];
      title=s[0]; sub=dex(sel.k)+" · "+s[2].join(", ");
      /* The Pokédex belongs to the field guide, not to this panel. The panel's
         subject is what the design was drawn from; six entries about what the
         creature does pushed that off the top of a column four inches wide,
         and the Pokémon tab already shows both side by side with room for
         each. So the panel names the way across instead of reprinting it. */
      speciesBody(sel.k, body, {dex:false});
      var gb=el("button","showall","Read its Pokédex entries →");
      gb.type="button";
      gb.title="Open the field guide on the Pokémon tab";
      gb.onclick=function(){ openFieldGuide() };
      body.appendChild(gb);
    }

    titles.appendChild(el("div","dtitle",title));
    titles.appendChild(el("div","dsub",String(sub).replace(/(\d+) /g,"$1\u00a0")));
    /* which cluster this sits inside: without it "aspen" reads as unconnected
       to "tree", though it has been nested under it all along */
    var host=null;
    if(sel.t==="group") host=sel.k;
    else if(sel.t==="referent") host=(D.referents[sel.k]||{}).g;
    if(host){
      var chain=[], seen={}, up=(D.groups[host]||{}).p;
      while(up && !seen[up] && chain.length<6){ seen[up]=1; chain.push(up); up=(D.groups[up]||{}).p }
      if(sel.t==="referent" && host && D.groups[host]) chain.unshift(host);
      if(chain.length){
        var line=el("div","dsub"); line.style.marginTop="4px";
        line.appendChild(document.createTextNode("inside "));
        chain.forEach(function(g,i){
          if(i) line.appendChild(el("span","crumbsep"," ‹ "));
          var b=el("button","crumblink",g);
          b.style.fontSize="inherit";
          b.onclick=function(){ select({t:"group",k:g}) };
          line.appendChild(b);
        });
        titles.appendChild(line);
      }
    }
    if(sel.t==="species"){ var hi=sprite(sel.k); if(hi) head.appendChild(hi) }
    head.appendChild(titles);
    var acts=el("div","dactions");
    acts.appendChild(navButtons());
    /* every view has an address now, so the panel can hand it over */
    var cb=el("button","flagbtn","\u29c9");
    cb.type="button";
    cb.title="Copy a link to this (C)"; cb.setAttribute("aria-label","Copy a link to this");
    cb.onclick=function(){ copyLink() };
    acts.appendChild(cb);
    /* a flag, not the word: the panel heading is the one place where a
       line of vertical space is worth more than a label */
    if(FLAGGING){
      var fb=el("button","flagbtn","\u2691");
      fb.title="Flag a problem with this"; fb.setAttribute("aria-label","Flag a problem with this");
      fb.onclick=function(){ var f=$("#flagform"); if(f) f.classList.toggle("hidden") };
      acts.appendChild(fb);
    }
    head.appendChild(acts);
    /* keep the heading and the "inside" chips in view while the rest of the
       panel scrolls under them */
    var top=el("div","dtop");
    top.appendChild(head);
    var first=body.firstChild;
    if(first && first.className==="sectitle" && /^(Inside|Nested inside)$/.test(first.textContent)){
      var list=first.nextSibling;
      top.appendChild(first);
      if(list){ top.appendChild(list); fadeWhenMore(list) }
    }
    d.appendChild(top); d.appendChild(body);
    wireHover(d);
    if(FLAGGING){
      d.appendChild(flagForm(sel,title));
      d.appendChild(existingFlags(targetKey(sel)));
    }
  }
  /* The chips that stay at the top of the panel sit in a box of their own,
     short enough that the Pokemon keep the room. The cap used to be a flat
     104px, which falls in the middle of a row and sliced the chips there in
     half. Three whole rows instead — measured, because a chip is as tall as
     the font makes it — and the CSS snaps scrolling to row tops, so no
     resting position shows half a chip. The fade is only the hint that there
     is more, and it goes once there is not. */
  var ROWS_IN_HEAD=3;
  function fadeWhenMore(box){
    function fit(){
      var chip=box.firstElementChild; if(!chip) return;
      var gap=parseFloat(getComputedStyle(box).rowGap)||0;
      var pad=parseFloat(getComputedStyle(box).paddingBottom)||0;
      var row=chip.getBoundingClientRect().height;
      if(row>0) box.style.maxHeight=(row*ROWS_IN_HEAD+gap*(ROWS_IN_HEAD-1)+pad)+"px";
    }
    function mark(){
      box.classList.toggle("atend", box.scrollTop+box.clientHeight >= box.scrollHeight-1);
    }
    box.addEventListener("scroll",mark,{passive:true});
    /* it has no height to measure until it is in the document. A frame is the
       natural place to wait for, but a background tab is not given frames and
       the panel would keep the flat cap there, so a timeout is the one that
       always arrives. */
    function settle(){ fit(); mark() }
    settle();
    if(!box.style.maxHeight) setTimeout(settle,0);
  }

  /* Hovering a Pokémon in the panel answers "why is it here?": the referents
     that cite it light up, and so do the category chips in the rail those
     referents belong to. Hovering a referent does the reverse. Nothing is
     clicked, nothing navigates — it only shows what is connected. */
  function wireHover(scope){
    var dexes=[].slice.call(scope.querySelectorAll(".tag[data-dex]"));
    /* A chip beside the Pokémon can be a referent, a cluster, or — in a
       category or family panel — a branch, a family or a place of origin.
       Rather than a branch per kind, each says what it is and one resolver
       turns it into the Pokémon it covers. */
    var others=[].slice.call(scope.querySelectorAll(
      ".tag[data-ref],.tag[data-cluster],.tag[data-node]"));
    if(!dexes.length && !others.length) return;
    var lit=[].concat(dexes,others);
    function clear(){
      lit.forEach(function(e){ e.classList.remove("lit") });
      litRail(null);
    }
    function nodeOf(e){
      if(e.dataset.ref) return {t:"referent",k:e.dataset.ref};
      if(e.dataset.cluster) return {t:"group",k:e.dataset.cluster};
      var bits=(e.dataset.node||"").split(":");
      var n={t:bits.shift(),k:bits.join(":")};
      if(e.dataset.fam) n.fam=e.dataset.fam;
      return n.t?n:null;
    }
    function kindOf(n){
      if(n.t==="referent") return (D.referents[n.k]||{}).k;
      if(n.t==="group") return (D.groups[n.k]||{}).k;
      if(n.t==="family") return (D.families[n.k]||{}).k;
      if(n.t==="kind") return n.k;
      if(n.t==="region") return (D.families[n.fam]||{}).k;
      return null;
    }
    /* resolved once when the panel is built, not on every mouse move */
    var covers=[];
    others.forEach(function(e){
      var n=nodeOf(e), set={};
      if(n) nodeAllSpecies(n).forEach(function(i){ set[+i]=1 });
      covers.push({el:e,node:n,set:set});
    });
    dexes.forEach(function(d){
      var id=+d.dataset.dex;
      d.addEventListener("mouseenter",function(){
        clear();
        covers.forEach(function(c){ if(c.set[id]) c.el.classList.add("lit") });
        /* the rail reads the Pokémon's own origins, so it lights even where
           this panel lists places or families rather than referents */
        litRail(kindsOf(id));
      });
      d.addEventListener("mouseleave",clear);
    });
    covers.forEach(function(c){
      c.el.addEventListener("mouseenter",function(){
        clear();
        dexes.forEach(function(d){ if(c.set[+d.dataset.dex]) d.classList.add("lit") });
        var k=kindOf(c.node||{}); if(k){ var m={}; m[k]=1; litRail(m) }
      });
      c.el.addEventListener("mouseleave",clear);
    });
    scope.addEventListener("mouseleave",clear);
  }
  function navButtons(){
    var nav=el("div","dnav");
    [["\u2039",-1,"Back"],["\u203A",1,"Forward"]].forEach(function(o){
      var b=el("button","navbtn",o[0]);
      b.type="button"; b.title=o[2]+(o[1]<0?" (alt \u2190)":" (alt \u2192)");
      b.setAttribute("aria-label",o[2]);
      b.disabled = o[1]<0 ? hpos<=0 : hpos>=hist.length-1;
      b.onclick=function(){ travel(o[1]) };
      nav.appendChild(b);
    });
    return nav;
  }
  function sectionTitle(t){ return el("div","sectitle",t) }
  /* Where a referent is from, said plainly enough to audit: the place, the
     point it is pinned at, the claim that put it there, and how far from the
     referent that claim was made. Everything here comes from geo.json, which
     is generated — correcting one means correcting the pass that wrote it,
     not this panel. */
  var ORIGINTIER=["from its own Wikidata entry","one hop out, through what it belongs to",
                  "from the culture area this dataset files it under",
                  "read from the sources by hand, not inferred"];
  function originSection(name){
    if(!GEO) return null;                        /* still loading; the panel redraws when it lands */
    var row=GEO.refs[name], r=D.referents[name]||{};
    var box=el("div");
    box.appendChild(sectionTitle("Where it is from"));
    var card=el("div","origincard");
    box.appendChild(card);
    if(!row){
      /* "nothing says where it is from" is not the same as "what it said was
         not evidence". Where the build turned a claim down it says so, and
         that reason belongs here rather than in the commit that made it. */
      var refused=GEO.unplaced && GEO.unplaced[name];
      card.classList.add("empty");
      card.appendChild(el("p","onote", refused
        ? "Not placed \u2014 "+refused+"."
        : r.w
        ? "Not placed \u2014 neither its own Wikidata entry nor what it belongs to says where it is from."
        : "Not placed \u2014 no Wikipedia article is linked, so there was nothing to ask."));
      return box;
    }
    var p=GEO.places[row[0]], tier=row[2], area=tier===2||(tier===3&&!p[3]);
    /* a range is a range whether or not Wikidata happens to have an item for
       it — "Eurasia" does, "Eurasia & Africa" does not, and they should not
       read as two different kinds of thing */
    var isRange=GEO.ranges && GEO.ranges[p[0]];
    var head=el("div","oplace");
    var btn=el("button","tag origin"+(area||isRange?" soft":""),p[0]);
    btn.title="Show this place on the Atlas";
    btn.onclick=function(){ openOnAtlas() };
    head.appendChild(btn);
    var go=el("button","oshow","see the pin \u2192");
    go.type="button"; go.onclick=function(){ openOnAtlas() };
    head.appendChild(go);
    card.appendChild(head);
    /* the three things an audit needs, labelled: the point, the claim that
       produced it, and how far from the referent that claim was made */
    var facts=el("dl","ofacts");
    function fact(k,v,mono){
      facts.appendChild(el("dt","",k));
      facts.appendChild(el("dd",mono?"num":"",v));
    }
    fact("pinned at",p[1].toFixed(2)+", "+p[2].toFixed(2),true);
    fact("claim",GEO.vias[row[1]]||"?");
    fact("source",ORIGINTIER[tier]||"");
    card.appendChild(facts);
    if(isRange) card.appendChild(el("p","onote",
      "A range, not a spot \u2014 open this place on the Atlas and its extent is outlined."));
    else if(area) card.appendChild(el("p","onote","A region, not a spot \u2014 the pin stands for the whole area."));
    if(tier===3 && GEO.why && GEO.why[name])
      card.appendChild(el("p","onote","Why: "+GEO.why[name]));
    if(p[3]){
      var wd=el("a","src","Wikidata: "+p[3]+" \u2197");
      wd.href="https://www.wikidata.org/wiki/"+p[3];
      wd.target="_blank"; wd.rel="noopener noreferrer";
      var wrap=el("p","olink"); wrap.appendChild(wd);
      card.appendChild(wrap);
    }
    return box;
  }
  /* A cluster or a family is not from one place the way a referent is. Most
     hold no geography at all (1,721 of 2,639 clusters), and 720 more hold
     exactly one placed referent, where a card would only repeat that
     referent's own panel while reading as the whole group's origin. So this
     speaks only for a group whose placements amount to something, and what it
     then shows is a distribution with its own coverage: "fairy folk" is
     mostly Celtic, "baked good" is seven countries, and the unplaced
     remainder is named rather than quietly dropped. */
  function originSpread(names){
    if(!GEO || !names) return null;
    var seen={}, total=0, placed=[];
    names.forEach(function(r){
      if(seen[r]) return;
      seen[r]=1; total++;
      if(GEO.refs[r]) placed.push(r);
    });
    if(placed.length<2) return null;
    var bag={};
    placed.forEach(function(r){
      var row=GEO.refs[r], pl=GEO.places[row[0]];
      var e=bag[pl[0]]||(bag[pl[0]]={name:pl[0],n:0,soft:0});
      e.n++; if(row[2]===2) e.soft++;
    });
    var list=Object.keys(bag).map(function(k){ return bag[k] })
      .sort(function(a,b){ return b.n-a.n || (a.name<b.name?-1:1) });
    /* Two stray placements in a group of fifty say nothing about the group:
       "bear" has 2 of 17 placed, one each in two countries, and a card there
       would invent a pattern. Speak when a quarter of the group is placed, or
       when one place has gathered three of them and they are not a rounding
       error either — three of 214 pieces of clothing is still nothing. The
       same rule at both scales: 143 clusters and 21 families. */
    var cover=placed.length/total;
    if(cover<0.25 && !(list[0].n>=3 && cover>=0.15)) return null;
    var box=el("div");
    box.appendChild(sectionTitle("Where they are from"));
    var card=el("div","origincard");
    var chips=el("div","oplace wrapped");
    list.slice(0,6).forEach(function(e){
      var b=el("button","tag origin"+(e.soft*2>e.n?" soft":""),e.name);
      b.appendChild(el("span","ocount",String(e.n)));
      b.title="Show "+e.name+" on the Atlas";
      b.onclick=function(){ openPlaceOnAtlas(e.name) };
      chips.appendChild(b);
    });
    if(list.length>6) chips.appendChild(el("span","onote","+"+(list.length-6)+" more"));
    card.appendChild(chips);
    card.appendChild(el("p","onote", placed.length+" of "+total+" referents placed, "+
      (list.length===1 ? "all in "+list[0].name : "across "+list.length+" places")+"."));
    box.appendChild(card);
    return box;
  }
  /* a place chip opens that place, not the cluster it was counted under */
  function openPlaceOnAtlas(place){
    state.tab="atlas";
    ["clusters","map","atlas","species","flags"].forEach(function(o){
      $("#tab-"+o).setAttribute("aria-selected",o==="atlas"?"true":"false");
    });
    select({t:"place",k:place});
  }
  /* Keep the selection and switch tabs: the atlas lights up the place the
     open referent came from, with that referent marked in its fan. */
  function openOnAtlas(){
    state.tab="atlas";
    ["clusters","map","atlas","species","flags"].forEach(function(o){
      $("#tab-"+o).setAttribute("aria-selected",o==="atlas"?"true":"false");
    });
    record(); render();
  }
  /* The panel points at the field guide rather than reprinting its Pokédex
     block, so there has to be a way across. Same shape as openOnAtlas: keep
     the selection, move the tab, and let the two renders sort out which host
     is the one on screen. */
  function openFieldGuide(){
    state.tab="species";
    ["clusters","map","atlas","species","flags"].forEach(function(o){
      $("#tab-"+o).setAttribute("aria-selected",o==="species"?"true":"false");
    });
    record(); renderDetail(); render();
  }
  function unionSpecies(members){
    var set={}; members.forEach(function(m){ (D.referents[m]?D.referents[m].s:[]).forEach(function(id){set[id]=1}) });
    return Object.keys(set).map(Number).sort(function(a,b){return a-b});
  }
  /* ---------- the field guide entry, in the middle of the page ----------
     On the Pokémon tab, picking one is drilling in rather than previewing:
     the list gives way to the whole card at full width, and the right-hand
     panel steps aside rather than sitting empty beside it. Two columns where
     there is room, because a field guide entry is two things at once — what
     the design was drawn from, and what the games say the creature does — and
     a stretched side panel is neither. The address bar already carries
     `sel=species:<id>`, so the view was linkable before this existed.  */
  function inFieldGuide(){
    return state.tab==="species" && !!state.sel && state.sel.t==="species"
           && !!D && !!D.species[String(state.sel.k)];
  }
  /* The species card has two hosts: the side panel and the field guide's
     central column. renderDetail redraws the panel, so anything that redraws
     after a click or a late fetch has to pick the one actually on screen —
     calling renderDetail alone updates something nobody is looking at.

     Three bugs have now been exactly this. The Pokédex entries arriving on a
     first visit; "Show the other N entries" doing nothing; and the form
     sprites landing. Each was found by a reader rather than by me, which is
     why this is one function that every such call site goes through, instead
     of a rule to remember at each of them. */
  function redrawHost(){
    if(inFieldGuide()) render();
    else renderDetail();
  }

  /* Stepping out has to put the list back, which means clearing the selection
     and not only the centred Pokémon: graphUp keeps `sel` whenever a path is
     open, which is right for the Map and would leave this view showing the
     card it was asked to leave. */
  function leaveFieldGuide(){
    state.sel=null; state.poke=null; state.showall=false; state.pfilter="";
    record(); renderDetail(); render();
  }
  function fieldGuide(id){
    var s=D.species[String(id)];
    var card=el("div","guidecard");
    var head=el("div","ghead");
    var hi=sprite(id); if(hi){ hi.classList.add("gspr"); head.appendChild(hi) }
    var who=el("div","gwho");
    who.appendChild(el("div","gnum",dex(id)));
    who.appendChild(el("h2","gname",s[0]));
    if(s[2] && s[2].length) who.appendChild(el("div","gkinds",s[2].join(" · ")));
    head.appendChild(who);
    card.appendChild(head);

    var cols=el("div","guidebody");
    var left=el("div","gcol"), right=el("div","gcol");
    /* drawn-from on the left, said-about on the right */
    speciesBody(id, left, {dex:false});
    right.appendChild(dexSection(id));
    cols.appendChild(left); cols.appendChild(right);
    card.appendChild(cols);
    return card;
  }

  /* ---------- a species' card, wherever it is drawn ----------
     The same card serves the side panel and the Pokémon tab's full-width
     field guide entry, so it is built here rather than inside renderDetail:
     two copies of this would drift apart by the second change. `opts.dex`
     false leaves the Pokédex block out, which is what the field guide wants,
     since it gives the entries a column of their own. */
  function speciesBody(id, body, opts){
      opts=opts||{};
      var sel={t:"species",k:id};
      var s=D.species[String(id)];
      /* Bulbapedia mixes two claims: what it is drawn from, and what it
         references. They read alike in one list, so they get their own.
         A third claim comes from somewhere else entirely — see below. */
      var design=[], inspo=[], fromdex=[];
      s[1].forEach(function(ref){
        var r=D.referents[ref.toLowerCase()];
        if(r && r.dx && r.dx.indexOf(+sel.k)>=0) fromdex.push(ref);
        else (r && r.x ? inspo : design).push(ref);
      });
      if(design.length){
        body.appendChild(sectionTitle("Design"));
        body.appendChild(refTags(design));
      }
      if(inspo.length){
        body.appendChild(sectionTitle("Inspiration"));
        body.appendChild(refTags(inspo,true));
      }
      /* Everything above is read off Bulbapedia's Origin section: what the
         designers drew on. These are read off the Pokédex entries instead,
         which describe what the creature does — Paras's entries say the
         fungus on its back drains its host and gives it orders, and the
         Origin section never mentions parasitism. That is a claim about
         in-universe ecology, not about a design source, so it is a band of
         its own with the distinction written out. Mixing it into Design
         would have the page asserting things Bulbapedia does not. */
      if(fromdex.length){
        body.appendChild(sectionTitle("From the Pokédex"));
        var dn=el("p","fnote entrynote",
          "What its Pokédex entries describe it doing — behaviour, diet, "+
          "ecology. Not from Bulbapedia's Origin section, so not a claim "+
          "about where the design came from.");
        body.appendChild(dn);
        var dl=refTags(fromdex);
        dl.classList.add("entryrefs");
        body.appendChild(dl);
      }
      var forms=Object.keys(D.forms).filter(function(f){return D.forms[f].s===sel.k});
      if(forms.length){
        body.appendChild(sectionTitle("Form-specific"));
        forms.forEach(function(f){
          var row=el("div","formrow");
          var fh=el("div","formhead");
          var fi=formSprite(f); if(fi) fh.appendChild(fi);
          fh.appendChild(el("div","fm",D.forms[f].f));
          row.appendChild(fh);
          var own=D.forms[f].own;
          if(own && own.length) row.appendChild(refTags(own));
          else row.appendChild(el("div","fnote","same origins as the base form"));
          body.appendChild(row);
        });
      }
      /* What the games themselves say. Everything above is the map's own
         subject — what the design was drawn from — so this sits under it as
         the deepening detail rather than above it as a headline. It is also
         the first column of a field-guide entry, which is why the biology
         facts and the entries are one block: both arrive with the same lazy
         fetch, so nothing already on screen moves when it lands. */
      if(opts.dex!==false) body.appendChild(dexSection(sel.k));

      var a=el("a","src","Bulbapedia Origin section ↗");
      a.href="https://bulbapedia.bulbagarden.net/wiki/"+encodeURIComponent(s[0].replace(/ /g,"_"))+"_(Pok%C3%A9mon)#Origin";
      a.target="_blank"; a.rel="noopener";
      var p=el("p"); p.style.marginTop="14px"; p.appendChild(a); body.appendChild(p);
  }

  /* ---------- the Pokédex block on a species card ----------
     The beginning of a field-guide entry: what the creature is, then what the
     games have said about it, with the weight of each line on the page rather
     than only in the data. */
  var DEXCAP=6;
  /* The species card has two hosts now: the side panel and the field guide's
     central column. renderDetail redraws the panel, which in the guide is the
     hidden one, so entries arriving from the first fetch redrew something
     nobody was looking at and the card sat on "Reading the Pokédex…" for good.
     Redraw whichever host is actually showing it. */
  function redrawSpecies(){
    /* the fetch landed: redraw only if the reader is still on a species card,
       rather than resurrecting one they navigated away from */
    if(inFieldGuide() || (state.sel && state.sel.t==="species")) redrawHost();
  }

  function dexSection(id){
    var wrap=el("div","dexblock");
    wrap.appendChild(sectionTitle("Pokédex"));
    if(dexBroken){
      wrap.appendChild(el("p","fnote","The Pokédex entries couldn’t be loaded — "+
        "everything else on this card still works."));
      var rb=el("button","showall","Try again");
      rb.type="button";
      rb.onclick=function(){ dexBroken=false; dexWant=null; redrawSpecies() };
      wrap.appendChild(rb);
      return wrap;
    }
    if(!DEX){
      /* the fetch is memoised, so a second species panel opening while this
         one is in flight joins the same request rather than starting another */
      ensureDex().then(redrawSpecies).catch(redrawSpecies);
      wrap.appendChild(el("p","fnote dexwait","Reading the Pokédex…"));
      return wrap;
    }
    var rec=DEX[String(id)];
    if(!rec || !(rec.entries||[]).length){
      wrap.appendChild(el("p","fnote","No Pokédex entry has ever been written "+
        "for this one."));
      return wrap;
    }
    wrap.appendChild(dexFacts(rec));
    var ents=rec.entries, cap=state.showall?ents.length:DEXCAP;
    ents.slice(0,cap).forEach(function(e){ wrap.appendChild(dexEntry(e)) });
    if(ents.length>cap){
      wrap.appendChild(showAllBtn(ents.length-cap,
        "entr"+(ents.length-cap===1?"y":"ies")));
    }
    return wrap;
  }
  /* What it is, before what is said about it. These fields come with the same
     fetch as the entries on purpose: lazy content in one block means nothing
     already on screen moves when it arrives. */
  function dexFacts(rec){
    var wrap=el("div","dexfacts");
    var tidy=function(s){ return String(s).replace(/-/g," ") };
    /* The genus is a name, not a measurement — "Seed Pokémon" belongs in the
       page's own voice on a line of its own, not buried mid-way along a mono
       string between the typing and the weight. */
    if(rec.genus) wrap.appendChild(el("div","dexgenus",rec.genus));
    var row=el("div","dexrow");
    wrap.appendChild(row);
    function bit(x,cls){ if(x) row.appendChild(el("span",cls||"dexfact",x)) }
    if((rec.types||[]).length) bit(rec.types.map(tidy).join(" / "));
    /* PokéAPI's habitat vocabulary has three values that are not phrases a
       reader can use: "rare" beside "legendary" reads as a stray word, and
       the hyphenated two say nothing on their own.
       "rare" is also redundant: 9 of the 10 species in that habitat are
       legendary or mythical and the chip below already says so. Unown is the
       tenth, and for Unown "rarely seen" is the only thing saying it. */
    if(rec.habitat && !(rec.habitat==="rare" && (rec.legendary || rec.mythical)))
      bit(HABITAT[rec.habitat] || tidy(rec.habitat));
    if(rec.height) bit((rec.height/10).toFixed(1)+" m");
    if(rec.weight) bit((rec.weight/10).toFixed(1)+" kg");
    if(rec.mythical) bit("mythical","dexfact rare");
    else if(rec.legendary) bit("legendary","dexfact rare");
    /* an ability is ecology written as a game mechanic — "effect spore" is
       Paras's parasitism — so it belongs on a field-guide card. It gets a
       label because "chlorophyll, overgrow" sitting unannounced at the end of
       a line of measurements is a puzzle rather than a fact. */
    if((rec.abilities||[]).length){
      var ab=el("div","dexrow dexabil");
      ab.appendChild(el("span","dexlabel","abilities"));
      ab.appendChild(el("span","dexfact",rec.abilities.map(tidy).join(" · ")));
      wrap.appendChild(ab);
    }
    return wrap;
  }
  function dexEntry(e){
    var s=settling(e.g||[]);
    var box=el("div","dexentry"+(s.weight?" "+s.weight:""));
    /* Three bands, each doing one job, because the old single mono line put
       the generation, four game names and the firmness note at one weight and
       left the reader to parse the string. The caption goes ABOVE the prose:
       what the game says is the thing worth reading, and it should be what
       the eye lands on. */
    var cap=el("div","dexcap");
    if(s.span){
      cap.appendChild(el("span","dexgen", s.span>1
        ? "Gen "+GEN[s.gens[0]]+"–"+GEN[s.gens[s.span-1]]
        : "Gen "+GEN[s.gens[0]]));
    }
    /* Say the thing the game list is there to say, rather than leaving the
       reader to count: a line held across generations is the creature, a
       line printed once is one writer's afternoon. */
    /* "in 3 generations" and not "held for 3", because the generations a line
       appears in need not be consecutive — a remake reprints a Red entry two
       generations later, which the Gen range beside it already shows. */
    if(s.span>=3) cap.appendChild(el("span","dexkeep",
      "in "+s.span+" generations"));
    else if(s.games>=5) cap.appendChild(el("span","dexkeep",
      "reprinted "+s.games+" times"));
    else if(s.games===1) cap.appendChild(el("span","dexonce","one game only"));
    box.appendChild(cap);
    box.appendChild(el("p","dextext",e.t));
    /* the games last and quietest: which cartridge printed it is the footnote
       to the sentence, not its headline */
    var names=(e.g||[]).map(gameName);
    var gl=el("div","dexgames",
      names.slice(0,6).join(" · ")+(names.length>6?" +"+(names.length-6)+" more":""));
    gl.title=names.join(", ");
    box.appendChild(gl);
    return box;
  }

  function refTags(list,soft){
    var tl=el("div","taglist");
    (list||[]).forEach(function(ref){
      var key=String(ref).toLowerCase(), known=!!D.referents[key];
      var t=el(known?"button":"span","tag"+(soft?" soft":""),ref);
      if(known){
        t.dataset.ref=key;
        t.onclick=function(){ select({t:"referent",k:key}) };
        /* point at a chip, see where it is — on the pointer and on focus,
           so the keyboard gets the same answer the mouse does */
        t.onpointerenter=function(){ atlasHilite(key) };
        t.onpointerleave=function(){ atlasHilite(null) };
        t.onfocus=function(){ atlasHilite(key) };
        t.onblur=function(){ atlasHilite(null) };
      }
      tl.appendChild(t);
    });
    return tl;
  }
  /* when a referent belongs to one FORM of a Pokémon, that form is what it
     refers to: "Dobermann" is Zygarde-10%, not the 50% forme. */

  /* A referent can belong to several forms of one Pokémon, and the dataset's
     override holds only one of them, picked by the build. Where the forms are
     variants of one another — zygarde-10 and zygarde-10-power-construct, the
     Alolan Raticate and its Totem — the plainer one is the face and the
     override already names it. Where they are siblings there is no one face:
     "gynandromorphism" is about Meowstic's two sexes and "Spanish fighting
     bull" about all three Paldean Tauros, so showing either is a guess, and
     the default face is the honest answer. This is the same refusal
     formsAcross makes when two referents disagree, made one referent at a
     time — so every view that asks about forms asks through here. */
  var FORMSPREAD=null;
  function formSpread(){
    if(FORMSPREAD) return FORMSPREAD;
    FORMSPREAD={};
    Object.keys(D.forms||{}).forEach(function(slug){
      var f=D.forms[slug]||{}, id=String(f.s);
      (f.own||[]).forEach(function(o){
        var k=String(o).toLowerCase();
        if(!FORMSPREAD[k]) FORMSPREAD[k]={};
        if(!FORMSPREAD[k][id]) FORMSPREAD[k][id]=[];
        if(FORMSPREAD[k][id].indexOf(slug)<0) FORMSPREAD[k][id].push(slug);
      });
    });
    return FORMSPREAD;
  }
  /* the one whose name every other name contains — "standard" says plain
     rather than adding anything, so it does not count against a slug */
  function baseForm(slugs){
    for(var i=0;i<slugs.length;i++){
      var mine=slugs[i].split("-").filter(function(t){return t!=="standard"});
      var all=slugs.every(function(other){
        var his=other.split("-");
        return mine.every(function(t){ return his.indexOf(t)>=0 });
      });
      if(all) return slugs[i];
    }
    return null;
  }
  /* The override is a claim; the form's own list is the evidence for it, and
     the two are built separately, so they can disagree. "fish roe" is filed
     against Tatsugiri's Curly Mega, which does not name it — and Tatsugiri's
     roe is the Stretchy form, going by the referent that does. A face we
     cannot show a reason for is worse than the plain one, so unevidenced
     claims are dropped.
     The exception is a form the build lists only inside its longer variants:
     Curly is Tatsugiri's default and so is never a form of its own, but
     tatsugiri-curly-mega names "shrimp (ebi) nigiri", which is the evidence
     that the plain Curly is meant. Those are kept, and named below from the
     variant that does exist. */
  function refForms(ref){
    var key=String(ref).toLowerCase();
    var m=D.formrefs && D.formrefs[key];
    if(!m) return null;
    var spread=formSpread()[key]||{}, out=null;
    Object.keys(m).forEach(function(id){
      var slug=m[id], named=spread[id]||[];
      if(named.indexOf(slug)<0){
        var kin=(D.forms||{})[slug] ? null : variantOf(slug,named);
        if(!kin) return;                          /* nothing says this form */
      }
      else if(named.length>1 && baseForm(named)!==slug) return;
      if(!out) out={};
      out[id]=slug;
    });
    return out;
  }
  /* the first of these slugs that is <slug> with something added to it */
  function variantOf(slug,named){
    var pre=slug+"-";
    for(var i=0;i<named.length;i++) if(named[i].indexOf(pre)===0) return named[i];
    return null;
  }
  /* What to call a form. A slug the build has no entry for is named after the
     longer variant it does have, with the part that makes it longer taken
     off: tatsugiri-curly-mega is "curly-mega", so tatsugiri-curly is
     "curly". */
  var FORMNAME={};
  function formName(slug){
    if(!slug) return "";
    var f=(D.forms||{})[slug];
    if(f) return f.f||"";
    if(FORMNAME[slug]!=null) return FORMNAME[slug];
    var pre=slug+"-", kin=null;
    Object.keys(D.forms||{}).forEach(function(k){ if(!kin && k.indexOf(pre)===0) kin=k });
    var added=kin?kin.slice(pre.length).split("-"):[];
    FORMNAME[slug]=!kin?"":String(D.forms[kin].f||"").split("-")
      .filter(function(t){ return added.indexOf(t)<0 }).join("-");
    return FORMNAME[slug];
  }
  function formFor(refKey,id){
    var m=refForms(refKey);
    return m ? m[String(id)]||null : null;
  }
  /* Only the referent panel lists one referent's Pokémon. The cluster, the
     Atlas place and the node panels each span several, so there is no one
     refKey to ask — and asking none of them showed plain Zapdos under
     "ratite", whose referent is about the Galarian form. So collect the
     forms the referents in play name, and keep a form only while they all
     agree about that Pokémon: two referents pointing at different forms give
     us no basis to pick one, and the default face is the honest answer.
     A node with no referents under it (the root, a search) yields {}, which
     is the same as asking nobody — the default face, as before. */
  function formsAcross(refs){
    var out={}, clash={};
    (refs||[]).forEach(function(ref){
      var m=refForms(ref);
      if(!m) return;
      Object.keys(m).forEach(function(id){
        if(out[id]!=null && out[id]!==m[id]) clash[id]=1;
        out[id]=m[id];
      });
    });
    Object.keys(clash).forEach(function(id){ delete out[id] });
    return out;
  }
  /* refKey is one referent's key, or a {dex: form slug} map from formsAcross */
  function speciesTags(ids,refKey){
    var tl=el("div","taglist");
    ids.forEach(function(id){
      var sp=D.species[String(id)]; if(!sp) return;
      var t=el("button","tag dex");
      t.dataset.dex=id;
      var slug=!refKey?null:
        (typeof refKey==="string"?formFor(refKey,id):refKey[String(id)]||null);
      var im=(slug&&formSprite(slug))||sprite(id);
      if(im){ im.classList.add("spr"); t.appendChild(im) }
      t.appendChild(el("span","dexno",dex(id)));
      t.appendChild(document.createTextNode(sp[0]));
      if(slug){
        var f=formName(slug);
        if(f) t.appendChild(el("span","formtag"," "+f));
      }
      t.onclick=function(){select({t:"species",k:id})};
      tl.appendChild(t);
    });
    return tl;
  }

  /* ---------- visual map ----------
     The same tree the Browse tab walks, drawn as nodes: the focus in the
     middle, its children around it, one hop at a time so the 2,600 clusters
     never arrive at once. d3 is fetched the first time the tab is opened. */
  /* Browse and Map are two drawings of the same place: both read and write
     state.path, so switching tabs keeps you where you were. */
  var D3=null, gstate={showAll:false};
  function graphFocus(forMap){
    /* a search is a place like any other: on the map it becomes the centre,
       with what it found around it. Only the map asks for this. */
    /* the search is a place you start from: once you have gone somewhere, the
       map shows where you are, even while the box still filters the list */
    if(forMap && state.q && state.poke==null && !state.path.length){
      return {t:"search",k:state.q,label:"\u201c"+state.q+"\u201d",kind:"concept",n:0,search:true};
    }
    if(state.poke!=null && D.species[String(state.poke)]){
      var sp=D.species[String(state.poke)];
      return {t:"species",k:state.poke,label:sp[0],kind:(sp[2]||[])[0],n:1,poke:true};
    }
    return graphFocusFor(stepsOf());
  }
  function graphFocusFor(st){
    if(!st.length) return {t:"root",k:"Everything",label:"Everything"};
    var last=st[st.length-1];
    var out={t:last.t,k:last.k,label:last.t==="kind"?kindLabel(last.k):disp(last.k)};
    if(last.t==="family"){ var f=D.families[last.k]; if(f) out.kind=f.k; }
    else if(last.t==="group"){ var g=D.groups[last.k]; if(g){ out.kind=g.k; out.n=g.tn||g.n } }
    else if(last.t==="referent"){ var r=D.referents[last.k]; if(r){ out.kind=r.k; out.n=r.s.length } }
    else if(last.t==="kind"){ out.kind=last.k }
    else if(last.t==="region"){
      var pf=st[st.length-2]; out.fam=pf&&pf.k; out.kind=(D.families[out.fam]||{}).k;
    }
    return out;
  }
  var GCAP=22;   /* a ring of more than this stops being readable */

  function kindHue(k){
    var map={"life":122,"object":210,"concept":272,"folklore":300,"mythology":340,"person":15,"earth & sky":190,"media & art":258,"prehistoric":45,"food":88,"space":235};
    return map[k]!=null?map[k]:0;
  }
  function speciesOfGroup(g){
    var sp={};
    (g.m||[]).forEach(function(m){ var r=D.referents[m]; if(r) r.s.forEach(function(i){sp[i]=1}) });
    (g.ch||[]).forEach(function(c){ var k=D.groups[c]; if(k) Object.keys(speciesOfGroup(k)).forEach(function(i){sp[i]=1}) });
    return sp;
  }
  var GSPRITES=4;   /* above this a node shows a plain circle, not a mush of sprites */
  function nodeSpecies(ref){
    if(!ref) return [];
    if(ref.t==="species") return [ref.k];
    if(ref.t==="referent") return (D.referents[ref.k]||{}).s||[];
    if(ref.t==="group"){
      var g=D.groups[ref.k]; if(!g) return [];
      return Object.keys(speciesOfGroup(g)).map(Number);
    }
    return [];
  }
  /* The rail's filters already narrow Browse and the Pokémon tab. The map
     ignored them, so the three columns disagreed about what was in scope.
     This counts a node's Pokémon whatever kind of node it is. */
  function nodeAllSpecies(n){
    var sp={};
    function addFam(f){
      famGroups(f).forEach(function(g){
        ((D.groups[g]||{}).m||[]).forEach(function(m){
          var r=D.referents[m]; if(r) r.s.forEach(function(i){ sp[i]=1 });
        });
      });
    }
    if(n.t==="root") Object.keys(D.species).forEach(function(i){ sp[i]=1 });
    else if(n.t==="kind") Object.keys(D.families).forEach(function(f){
      if((D.families[f].k||"unclassified")===n.k) addFam(f) });
    else if(n.t==="branch") Object.keys(D.branches||{}).forEach(function(k){
      (D.branches[k]||[]).forEach(function(d){ if(d[0]===n.k) d[1].forEach(addFam) }) });
    else if(n.t==="family") addFam(n.k);
    else if(n.t==="region") ((((D.families[n.fam]||{}).rg)||{})[n.k]||[]).forEach(function(g){
      Object.keys(speciesOfGroup(D.groups[g]||{})).forEach(function(i){ sp[i]=1 }) });
    else nodeSpecies(n).forEach(function(i){ sp[i]=1 });
    return Object.keys(sp);
  }
  /* An inferred category is a guess the pipeline made, not something read off
     Bulbapedia. This narrows all three columns to what still carries one, so
     the backlog can be walked through and corrected. */
  var INFCACHE=null;
  function refsUnder(n){
    var out=[];
    function addGroup(g){
      var gg=D.groups[g]; if(!gg) return;
      (gg.m||[]).forEach(function(m){ out.push(m) });
      (gg.ch||[]).forEach(addGroup);
    }
    function addFam(f){ famGroups(f).forEach(addGroup) }
    if(n.t==="referent") out.push(n.k);
    else if(n.t==="group") addGroup(n.k);
    else if(n.t==="family") addFam(n.k);
    else if(n.t==="kind") Object.keys(D.families).forEach(function(f){
      if((D.families[f].k||"unclassified")===n.k) addFam(f) });
    else if(n.t==="branch") Object.keys(D.branches||{}).forEach(function(k){
      (D.branches[k]||[]).forEach(function(d){ if(d[0]===n.k) d[1].forEach(addFam) }) });
    else if(n.t==="region") ((((D.families[n.fam]||{}).rg)||{})[n.k]||[]).forEach(addGroup);
    else if(n.t==="species"){
      var sp=D.species[String(n.k)];
      (sp?sp[1]:[]).forEach(function(x){ out.push(String(x).toLowerCase()) });
    }
    return out;
  }
  function hasInferred(n){
    if(!state.onlyinf) return true;
    if(!INFCACHE) INFCACHE={};
    var key=n.t+":"+n.k;
    if(INFCACHE[key]!=null) return INFCACHE[key];
    var hit=refsUnder(n).some(function(m){ var r=D.referents[m]; return r && r.i });
    return (INFCACHE[key]=hit);
  }
  function mapCount(n){
    if(!attrsActive()) return n.n||0;
    var ids=nodeAllSpecies(n), k=0;
    for(var i=0;i<ids.length;i++) if(passAttrs(ids[i])) k++;
    return k;
  }

  function childrenOf(node){
    var out=[];
    if(node.t==="root"){
      kindRows().forEach(function(r){ out.push({t:"kind",k:r.name,label:kindLabel(r.name),kind:r.name,n:r.n,open:true}) });
    } else if(node.t==="kind"){
      var br=branchRows(node.k);
      if(br) br.forEach(function(r){ out.push({t:r.fams.length===1?"family":"branch",
            k:r.fams.length===1?r.fams[0]:r.name,label:r.name,kind:node.k,n:r.n,open:true}) });
      else Object.keys(D.families).filter(function(n){return (D.families[n].k||"unclassified")===node.k})
            .forEach(function(n){ out.push({t:"family",k:n,label:n,kind:node.k,n:D.families[n].n,open:true}) });
    } else if(node.t==="branch"){
      /* look the branch up directly: the map has no Browse path to lean on */
      var fams=[];
      Object.keys(D.branches||{}).forEach(function(kind){
        (D.branches[kind]||[]).forEach(function(d){ if(d[0]===node.k) fams=d[1] });
      });
      fams.forEach(function(n){
        if(D.families[n]) out.push({t:"family",k:n,label:n,kind:D.families[n].k,n:D.families[n].n,open:true});
      });
    } else if(node.t==="family"){
      var f=D.families[node.k];
      if(f.rg) Object.keys(f.rg).forEach(function(rg){
        out.push({t:"region",k:rg,label:rg,kind:f.k,n:f.rg[rg].length,open:true,fam:node.k}) });
      else f.c.concat(f.l).forEach(function(g){ out.push(groupNode(g)) });
    } else if(node.t==="region"){
      ((D.families[node.fam]||{}).rg||{})[node.k].forEach(function(g){ out.push(groupNode(g)) });
    } else if(node.t==="group"){
      (D.groups[node.k].ch||[]).forEach(function(c){ out.push(groupNode(c)) });
      (D.groups[node.k].m||[]).forEach(function(m){
        var r=D.referents[m];
        if(r) out.push({t:"referent",k:m,label:disp(m),kind:r.k,n:r.s.length,open:r.s.length>0});
      });
    } else if(node.t==="search"){
      /* the same matcher the Browse list uses, so both tabs find the same things */
      groupRows().slice(0,GCAP).forEach(function(r){
        out.push({t:"group",k:r.name,label:r.name,kind:r.g.k,n:r.g.tn||r.g.n,open:true});
      });
    } else if(node.t==="species" && node.poke){
      /* every referent this Pokémon is drawn from, design and allusion alike */
      var sp=D.species[String(node.k)]||["",[]];
      (sp[1]||[]).forEach(function(ref){
        var key=String(ref).toLowerCase(), r=D.referents[key];
        out.push({t:"referent",k:r?key:ref,label:ref,kind:r?r.k:"unclassified",
                  n:r?r.s.length:0,open:!!r});
      });
      Object.keys(D.forms).forEach(function(f){
        if(D.forms[f].s!==node.k) return;
        (D.forms[f].own||[]).forEach(function(ref){
          var key=String(ref).toLowerCase(), r=D.referents[key];
          if(out.some(function(o){return o.k===key||o.k===ref})) return;
          out.push({t:"referent",k:r?key:ref,label:ref+" ("+D.forms[f].f+")",
                    kind:r?r.k:"unclassified",n:r?r.s.length:0,open:!!r});
        });
      });
    } else if(node.t==="referent"){
      (D.referents[node.k].s||[]).forEach(function(id){
        var sp=D.species[String(id)];
        if(sp) out.push({t:"species",k:id,label:sp[0],kind:(sp[2]||[])[0],n:1,open:false});
      });
    }
    return out;
  }
  function groupNode(g){
    var gg=D.groups[g];
    /* a cluster holding one referent and nothing else IS that referent, so
       opening it would show the same thing again — unless that referent covers
       several Pokémon, and they are what you came to see: "clydesdale" is one
       referent but two horses, and it should open onto them. */
    var solo=(gg.ch||[]).length===0 && (gg.m||[]).length<=1;
    var sref=solo?((gg.m||[])[0]||null):null;
    var only=solo && (!sref || ((D.referents[sref]||{s:[]}).s||[]).length<=1);
    return {t:"group",k:g,label:disp(g),kind:gg.k,n:gg.tn||gg.n,open:!only,
            only:only?sref:null,
            kids:(gg.ch||[]).length+(gg.m||[]).length};
  }

  function openGraph(node){
    gstate.showAll=false;
    if(node.t==="species"){ select({t:"species",k:node.k}); return }
    /* from a Pokémon's fan there is no path to append to: route the referent
       to wherever it sits in the tree */
    if(state.poke!=null || state.q){
      /* picking a result is the end of the search: drop it so the map shows
         where you landed instead of the ring you came from */
      if(state.q){ state.q=""; $("#q").value="" }
      select({t:node.t,k:node.k}); return;
    }
    goTo(state.path.concat([{t:node.t,k:node.k}]));
  }
  function graphUp(){
    if(state.q && state.poke==null){     /* the centre IS the search: clear it */
      state.q=""; $("#q").value=""; state.limit=120;
      record(); render(); return;
    }
    if(state.poke!=null){        /* step off the Pokémon, back to the tree */
      state.poke=null; gstate.showAll=false;
      state.sel=state.path.length?state.sel:null;
      record(); renderDetail(); render(); return;
    }
    if(!state.path.length) return;
    gstate.showAll=false; goBackTo(state.path.slice(0,-1));
  }

  /* the ring is laid out for the pane it was drawn in, so a resized pane
     needs a fresh layout — debounced, since a drag fires this continuously */
  var regrow=null;
  function watchGraphSize(){
    if(!window.ResizeObserver) return;
    try{
      new ResizeObserver(function(){
        if(state.tab!=="map" || !D3 || !D) return;
        clearTimeout(regrow);
        regrow=setTimeout(function(){ if(state.tab==="map") drawGraph() },180);
      }).observe($("#graph"));
    }catch(e){}
  }

  function ensureD3(){
    if(D3) return Promise.resolve(D3);
    if(window.d3){ D3=window.d3; return Promise.resolve(D3) }
    return new Promise(function(res,rej){
      var sc=document.createElement("script");
      sc.src="https://cdnjs.cloudflare.com/ajax/libs/d3/7.8.5/d3.min.js";
      sc.onload=function(){ D3=window.d3; res(D3) };
      sc.onerror=rej;
      document.head.appendChild(sc);
    });
  }

  var graphWatched=false;
  function drawGraph(){
    var host=$("#graph"), svgEl=$("#gsvg");
    if(!D3||!D) return;
    if(!graphWatched){ graphWatched=true; watchGraphSize() }
    var d3=D3;
    var focus=graphFocus(true), all=childrenOf(focus);
    /* a filtered-out node is not drawn, and the counts shown are the filtered
       ones, so the ring says the same thing as the list beside it */
    var filtering=attrsActive()||state.onlyinf;
    if(filtering){
      var keep=[];
      all.forEach(function(c){
        if(!hasInferred(c)) return;
        var m=mapCount(c); if(!m) return;
        var cc={}; for(var k in c) cc[k]=c[k];
        cc.n=m; keep.push(cc);
      });
      all=keep;
    }
    /* biggest first, so a capped ring still shows what matters */
    all=all.slice().sort(function(a,b){ return (b.n||0)-(a.n||0) || (a.label<b.label?-1:1) });
    var hidden=0, kids=all;
    if(!gstate.showAll && all.length>GCAP){ kids=all.slice(0,GCAP); hidden=all.length-GCAP; }
    var w=host.clientWidth||900, h=svgEl.clientHeight||600;
    var ring=Math.min(h,w)*0.36;
    var nodes=[{id:"__focus",label:focus.label||focus.k,kind:focus.kind||focus.k,
                n:focus.n||0,focus:true,fx:w/2,fy:h/2}];
    var shown=kids.length+(hidden?1:0);
    kids.forEach(function(c,i){
      var a=(i/shown)*Math.PI*2;
      nodes.push({id:"c"+i,ref:c,label:c.label,kind:c.kind,n:c.n,
                  x:w/2+Math.cos(a)*ring, y:h/2+Math.sin(a)*ring});
    });
    if(hidden){
      var a=((shown-1)/shown)*Math.PI*2;
      nodes.push({id:"__more",more:true,label:"+"+hidden+" more",kind:focus.kind,n:0,
                  x:w/2+Math.cos(a)*ring, y:h/2+Math.sin(a)*ring});
    }
    var links=nodes.slice(1).map(function(n){return {source:"__focus",target:n.id}});
    /* Size is relative to the ring you are looking at, not to the whole
       dataset: inside Carnivores, "cat" should dwarf "hyena" even though both
       are small next to "animal". */
    var counts=nodes.filter(function(d){return !d.focus && !d.more})
                    .map(function(d){return Math.max(d.n||0,1)});
    var lo=counts.length?Math.min.apply(null,counts):1;
    var hi=counts.length?Math.max.apply(null,counts):1;
    var area=d3.scaleSqrt().domain([lo,Math.max(hi,lo+1)]).range([26,hi/lo>3?62:48]);
    var R=function(d){
      if(d.focus) return focus.poke?56:42;
      if(d.more) return 22;
      var r=area(Math.max(d.n||0,1));
      if(SPR && d.ref){
        /* a node wearing a face is sized for the face, not for its count */
        var c=nodeSpecies(d.ref).length;
        if(c>0 && c<=GSPRITES) r=Math.max(r,c===1?34:42);
      }
      return r;
    };

    var svg=d3.select(svgEl); svg.selectAll("*").remove();
    svg.attr("viewBox","0 0 "+w+" "+h);
    var defs=svg.append("defs");
    /* one soft gradient per hue on screen, so bubbles read as glass, not discs */
    var hues={}; nodes.forEach(function(d){ hues[kindHue(d.kind)]=1 });
    Object.keys(hues).forEach(function(hue){
      var g=defs.append("radialGradient").attr("id","gh"+hue)
        .attr("cx","35%").attr("cy","30%").attr("r","75%");
      g.append("stop").attr("offset","0%").attr("stop-color","hsl("+hue+" 70% 62% / .55)");
      g.append("stop").attr("offset","65%").attr("stop-color","hsl("+hue+" 55% 45% / .26)");
      g.append("stop").attr("offset","100%").attr("stop-color","hsl("+hue+" 50% 38% / .12)");
    });
    var glow=defs.append("filter").attr("id","gglow").attr("x","-45%").attr("y","-45%")
      .attr("width","190%").attr("height","190%");
    glow.append("feGaussianBlur").attr("stdDeviation","4").attr("result","b");
    var fm=glow.append("feMerge"); fm.append("feMergeNode").attr("in","b");
    fm.append("feMergeNode").attr("in","SourceGraphic");

    var root=svg.append("g");
    var zoom=d3.zoom().scaleExtent([0.25,4]).on("zoom",function(e){ root.attr("transform",e.transform) });
    svg.call(zoom);

    /* once the ring settles, frame it: big rings zoom out instead of spilling
       over the edge of the pane. */
    var fitted=false;
    function fit(animate){
      var pad=56, x0=1e9, y0=1e9, x1=-1e9, y1=-1e9;
      nodes.forEach(function(d){
        /* a sprite overhangs its circle and the label sits below it, so the
           box has to be wider than the node itself or the ring gets clipped */
        var r=R(d)*1.2+30;
        x0=Math.min(x0,d.x-r); x1=Math.max(x1,d.x+r);
        y0=Math.min(y0,d.y-r); y1=Math.max(y1,d.y+r);
      });
      var bw=Math.max(x1-x0,1), bh=Math.max(y1-y0,1);
      var cap = nodes.length<=3 ? 1.5 : nodes.length<=8 ? 1.35 : 1.2;
      var k=Math.min((w-pad)/bw,(h-pad)/bh,cap);
      var tx=w/2-k*(x0+x1)/2, ty=h/2-k*(y0+y1)/2;
      var t=d3.zoomIdentity.translate(tx,ty).scale(k);
      if(animate) svg.transition().duration(420).call(zoom.transform,t);
      else svg.call(zoom.transform,t);
      fitted=true;
    }

    var link=root.append("g").selectAll("path").data(links).join("path")
      .attr("class","glink").attr("fill","none")
      .attr("stroke",function(d){ return "hsl("+kindHue((d.target.kind)||focus.kind)+" 40% 52% / .35)" })
      .attr("stroke-width",1.1);
    var node=root.append("g").selectAll("g").data(nodes).join("g")
      .attr("class",function(d){return "gnode"+(d.focus?" focus":"")});
    node.append("circle").attr("r",R)
      .attr("fill",function(d){return d.more?"transparent":"url(#gh"+kindHue(d.kind)+")"})
      .attr("stroke",function(d){return d.more?"var(--rule-strong)":"hsl("+kindHue(d.kind)+" 60% 62% / .85)"})
      .attr("stroke-width",function(d){return d.focus?2.2:1.4})
      .attr("stroke-dasharray",function(d){return d.more?"3 3":null})
      .attr("filter",function(d){return d.focus?"url(#gglow)":null});
    /* the count lives inside the bubble when there is room and no sprite */
    node.filter(function(d){
        if(d.more||d.focus||!d.n) return false;
        var c=SPR&&d.ref?nodeSpecies(d.ref).length:0;
        return R(d)>=17 && !(c>0&&c<=GSPRITES);
      })
      .append("text").attr("class","gcount").attr("text-anchor","middle").attr("dy","0.34em")
      .style("font-size",function(d){return Math.max(10,Math.min(17,R(d)*0.38))+"px"})
      .text(function(d){return d.n>=10000?Math.round(d.n/1000)+"k":d.n});
    /* anything flagged wears it here too, not only in the side panel */
    node.each(function(d){
      var fl=d.ref?flagsOn(d.ref.t,d.ref.k):(d.focus?flagsOn(focus.t,focus.k):null);
      if(!fl) return;
      var g=d3.select(this), r=R(d);
      g.classed("flagged",true);
      g.append("circle").attr("class","gflagring").attr("r",r+5)
        .style("opacity",fl.open?0.85:0.4);
      var a=-Math.PI/4, bx=Math.cos(a)*r, by=Math.sin(a)*r;
      var badge=g.append("g").attr("class","gflag").attr("transform","translate("+bx+","+by+")");
      badge.append("circle").attr("r",7.5)
        .attr("fill",fl.open?"var(--flag)":"var(--rule-strong)")
        .attr("stroke","var(--card)").attr("stroke-width",1.6);
      badge.append("text").attr("text-anchor","middle").attr("dy","0.33em")
        .style("font-family","var(--mono)").style("font-size","9px").style("font-weight","600")
        .style("fill","var(--card)").text(fl.total>9?"9+":fl.total);
    });
    /* Sprites wherever they still read: a node standing for one Pokémon wears
       its face, two to four show a small cluster, more than that would be mush
       so the circle keeps its size badge instead. */
    if(SPR){
      node.each(function(d){
        /* the Pokémon at the centre of its own fan wears its face */
        if(d.focus && focus.poke && SPR[String(focus.k)]){
          var fr=R(d)*1.08;
          d3.select(this).append("image")
            .attr("href","data:image/png;base64,"+SPR[String(focus.k)])
            .attr("x",-fr).attr("y",-fr).attr("width",fr*2).attr("height",fr*2)
            .attr("preserveAspectRatio","xMidYMid meet")
            .style("image-rendering","pixelated").style("pointer-events","none");
          return;
        }
        /* a species node under a referent shows that referent's form */
        if(d.ref && d.ref.t==="species" && focus.t==="referent"){
          var fslug=formFor(focus.k,d.ref.k);
          if(fslug && FSPR && FSPR[fslug]){
            var rr=R(d)*1.15;
            d3.select(this).append("image")
              .attr("href","data:image/png;base64,"+FSPR[fslug])
              .attr("x",-rr).attr("y",-rr).attr("width",rr*2).attr("height",rr*2)
              .attr("preserveAspectRatio","xMidYMid meet")
              .style("image-rendering","pixelated").style("pointer-events","none");
            return;
          }
        }
        var ids=nodeSpecies(d.ref).filter(function(i){return SPR[String(i)]});
        if(!ids.length || ids.length>GSPRITES) return;
        /* when a referent is about one FORM, that form is the face to show:
           "shetland pony" is Galarian Ponyta, not the Kanto one. A cluster
           standing for a single referent inherits the same override. */
        var rk=null;
        if(d.ref.t==="referent") rk=d.ref.k;
        else if(d.ref.t==="group"){
          var gm=(D.groups[d.ref.k]||{}).m||[];
          if(gm.length===1 && !((D.groups[d.ref.k]||{}).ch||[]).length) rk=gm[0];
        }
        function faceOf(id){
          var slug=rk?formFor(rk,id):null;
          return (slug && FSPR && FSPR[slug]) ? FSPR[slug] : SPR[String(id)];
        }
        var g=d3.select(this), r=R(d);
        if(ids.length===1){
          var r1=r*1.15;
          g.append("image").attr("href","data:image/png;base64,"+faceOf(ids[0]))
            .attr("x",-r1).attr("y",-r1).attr("width",r1*2).attr("height",r1*2);
        } else {
          var size=r*1.35, step=(Math.PI*2)/ids.length;
          ids.forEach(function(id,i){
            var a=step*i-Math.PI/2, dx=Math.cos(a)*r*0.58, dy=Math.sin(a)*r*0.58;
            g.append("image").attr("href","data:image/png;base64,"+faceOf(id))
              .attr("x",dx-size/2).attr("y",dy-size/2)
              .attr("width",size).attr("height",size);
          });
        }
        g.selectAll("image").attr("preserveAspectRatio","xMidYMid meet")
          .style("image-rendering","pixelated").style("pointer-events","none");
      });
    }
    node.append("title").text(function(d){
      var fl=d.ref?flagsOn(d.ref.t,d.ref.k):null;
      return d.label+(d.n?" · "+d.n+" Pokémon":"")+
        (fl?" · "+fl.total+" flag"+(fl.total===1?"":"s")+(fl.open?" ("+fl.open+" open)":" (applied)"):"");
    });
    /* SVG text does not wrap, so a long name is laid out over up to three
       lines. A tspan with its own dy overrides the dy on <text>, which is why
       the label used to land on top of the count: give each line an explicit y. */
    node.append("text").attr("class","glabel").attr("text-anchor","middle")
      .each(function(d){
        var words=String(d.label||"").split(/\s+/), lines=[], line="";
        words.forEach(function(w){
          var next=line?line+" "+w:w;
          if(next.length>16 && line){ lines.push(line); line=w } else line=next;
        });
        if(line) lines.push(line);
        if(lines.length>3){ lines=lines.slice(0,2).concat([lines.slice(2).join(" ")]); }
        var t=d3.select(this), top=R(d)+16, lh=13;
        if(d.focus) t.style("font-size","12.5px").style("fill","var(--ink)");
        lines.forEach(function(ln,i){
          t.append("tspan").attr("x",0).attr("y",top+i*lh).text(ln);
        });
      });
    /* an arrival you can follow: the ring fades up instead of appearing */
    node.style("opacity",0).transition().duration(320).style("opacity",1);
    link.style("opacity",0).transition().duration(420).delay(80).style("opacity",1);
    node.on("mouseenter",function(){ d3.select(this).raise().classed("hot",true) })
        .on("mouseleave",function(){ d3.select(this).classed("hot",false) });
    node.filter(function(d){return !d.focus}).on("click",function(e,d){
      if(d.more){ gstate.showAll=true; drawGraph(); return }
      if(d.ref.open!==false){ openGraph(d.ref); return }
      if(d.ref.t==="species") select({t:"species",k:d.ref.k});
      else if(d.ref.only) select({t:"referent",k:d.ref.only});
      else select({t:d.ref.t,k:d.ref.k});
    });
    node.filter(function(d){return !!d.focus}).on("click",graphUp);

    var sim=d3.forceSimulation(nodes)
      .force("link",d3.forceLink(links).id(function(d){return d.id})
        .distance(function(l){
          var few=Math.max(0,6-kids.length)*30;        /* a lonely pair needs air */
          return R(l.source)+R(l.target)+100+few+Math.random()*40;
        }).strength(0.7))
      .force("charge",d3.forceManyBody().strength(kids.length<6?-900:-320))
      .force("collide",d3.forceCollide(function(d){return R(d)+34}).strength(1))
      .on("end",function(){ fit(true) })
      .on("tick",function(){
        link.attr("d",function(d){
          var x1=d.source.x,y1=d.source.y,x2=d.target.x,y2=d.target.y;
          var dx=x2-x1, dy=y2-y1, dr=Math.hypot(dx,dy)*1.9;
          return "M"+x1+","+y1+"A"+dr+","+dr+" 0 0,1 "+x2+","+y2;
        });
        node.attr("transform",function(d){return "translate("+d.x+","+d.y+")"});
      });
    var ticks=0;
    sim.on("tick.fit",function(){ if(++ticks===60) fit(false) });
    setTimeout(function(){ if(!fitted) fit(false) },1400);   /* belt and braces */
    /* Someone who has asked for less motion should not be handed a ring of
       nodes that drifts for two seconds. Settle the whole simulation in one
       frame and draw the result. */
    if(REDUCE){
      sim.stop();
      for(var ti=0;ti<300;ti++) sim.tick();
      var onTick=sim.on("tick"); if(onTick) onTick();
      fit(true);
    }
    buildSvgAlt($("#gsvgalt"),"Nodes here",all,function(c){
      if(c.open!==false) openGraph(c);
      else if(c.t==="species") select({t:"species",k:c.k});
      else select({t:c.t,k:c.only||c.k});
    },function(c){ return disp(c.label||c.k)+(c.n?" ("+c.n+")":"") });
    node.call(d3.drag()
      .on("start",function(e,d){ if(!e.active) sim.alphaTarget(0.25).restart(); d.fx=d.x; d.fy=d.y })
      .on("drag",function(e,d){ d.fx=e.x; d.fy=e.y })
      .on("end",function(e,d){ if(!e.active) sim.alphaTarget(0); if(!d.focus){ d.fx=null; d.fy=null } }));

    var st=stepsOf();
    if(!all.length){
      $("#graphnote").textContent = filtering
        ? focus.label+" · nothing here matches the filters · clear them in the rail"
        : focus.label+" · nothing inside";
      return;
    }
    if(focus.search){
      $("#graphnote").textContent=focus.label+" · "+all.length+
        " cluster"+(all.length===1?"":"s")+" found"+(filtering?" · filtered":"")+
        " · click one to open it where it sits · click the middle to clear";
      return;
    }
    if(focus.poke){
      $("#graphnote").textContent=focus.label+" · "+all.length+
        " referent"+(all.length===1?"":"s")+" · click one to open it where it sits · click the middle to go back";
      return;
    }
    var crumbs=["Everything"].concat(st.filter(function(x,i){
      var nx=st[i+1];
      return !(x.t==="group" && nx && nx.t==="referent" && nx.k===x.k);
    }).map(function(t){return t.t==="kind"?kindLabel(t.k):disp(t.k)}));
    if($("#graph").classList.contains("hidden")) return;
    /* the hint names what the ring holds, for the same reason the rows do */
    var ringNoun={family:"families",branch:"groups of families",group:"clusters",
                  referent:"referents",species:"Pokémon",region:"places of origin",
                  kind:"categories"}[(all[0]||{}).t]||"inside";
    $("#graphnote").textContent=crumbs.join(" › ")+" · "+all.length+" "+ringNoun+
      (filtering?(state.onlyinf?" · inferred only":" · filtered"):"")+
      (hidden?" · showing the "+GCAP+" biggest":"")+
      (state.path.length?" · click the middle node to go back":"");
  }

  /* ---------- atlas ----------
     The visual map above answers "what sits inside what". This one answers
     "where did it come from": one pin per place, sized by how many Pokémon
     trace back to it, with the place's own referents fanned out around it
     when you open one.

     No tiles and no projection library. tools/worldgen.py pre-projects
     Natural Earth 110m outlines (public domain) to plate carrée path data, so
     a point goes on the map with two multiplications and the land takes its
     colours from the page's own theme. data/geo.json says where each referent
     is from, and how that was arrived at — a claim on its own Wikidata item,
     one hop out through what it belongs to, or the culture area the dataset
     already files it under. The third is a region, not a spot, so its pins
     are drawn hollow-dashed: Celtic folklore is not at one coordinate. */
  var WORLD=null, GEO=null, ACOUNTRY=null, atlasWant=null, geoWant=null, atlasWired=false, atlasBroken=false;
  var AHOME={cx:1000,cy:500,w:2000};   /* the whole globe, exactly filling a 2:1 canvas */
  var AVIEW={cx:AHOME.cx,cy:AHOME.cy,w:AHOME.w};
  var APLACES=null, ABYNAME=null, ALABELS=true, ALASTFOCUS=null;
  /* Pointing at a referent chip in the panel lights the pins that carry it.
     The panel and the map answer the same question, and until now you had to
     click to find out which pins a chip meant — which costs you the card you
     were reading. Redrawing per hover would be wasteful and would fight the
     pointer, so the marks the last drawAtlas left are kept and only their
     class changes. Both lists are rebuilt from scratch on every draw. */
  var AHL=null, AHLPINS=[];
  function atlasApplyHilite(){
    var svg=$("#asvg"), any=false;
    AHLPINS.forEach(function(e){
      var on=!!AHL && e.refs.indexOf(AHL)>=0;
      if(on) any=true;
      e.el.classList.toggle("hl",on);
    });
    /* Most referents carry no pin at all — only 924 of 3,882 are placed —
       and dimming the whole map to point at nothing is worse than leaving it
       alone. The map answers only when it has an answer. */
    if(svg) svg.classList.toggle("hinting",any);
  }
  function atlasHilite(ref){
    ref=ref?String(ref).toLowerCase():null;
    if(ref===AHL) return;
    AHL=ref;
    atlasApplyHilite();
  }
  /* Zoom-dependent aggregation. Area encoding assumes one mark per thing
     being compared, and at world zoom that assumption breaks: Europe is cut
     into six named traditions and Japan into one, so the eye reads the
     extent of Europe's scattered cluster rather than the sum of its circles
     and makes it look larger than a Japan that in fact carries more. Above
     this view width the places roll up into the regions geo.json already
     names, one circle each, and they split back apart on the way in — where
     the clutter is the point rather than a false comparison. */
  var AGROUP=true, AGROUPW=760, AREGIONS=null;

  /* geo.json is 33 KB and the side panel wants it on every tab, so it loads
     with the dataset; world.json is the 134 KB of outlines, and only the
     Atlas tab ever needs those. */
  function ensureGeo(){
    if(geoWant) return geoWant;
    geoWant=fetch("geo.json").then(function(r){ if(!r.ok) throw new Error("geo"); return r.json() })
      .then(function(j){ GEO=j; APLACES=null; return j });
    return geoWant;
  }
  function ensureAtlas(){
    if(atlasWant) return atlasWant;
    atlasWant=Promise.all([
      fetch("world.json").then(function(r){ if(!r.ok) throw new Error("world"); return r.json() }),
      ensureGeo()
    ]).then(function(a){ WORLD=a[0]; APLACES=null });
    return atlasWant;
  }
  /* plate carrée: the whole globe across WORLD.w by WORLD.h units */
  function ax(lon){ return (lon+180)/360*WORLD.w }
  function ay(lat){ return (90-lat)/180*WORLD.h }
  function arect(){
    var svg=$("#asvg");
    var r=svg?svg.getBoundingClientRect():null;
    return (r && r.width && r.height) ? r : {left:0,top:0,width:1000,height:520};
  }
  /* the viewBox follows the box's own shape, so the map never letterboxes */
  function aview(){
    var r=arect(), h=AVIEW.w*(r.height/r.width);
    return {x:AVIEW.cx-AVIEW.w/2, y:AVIEW.cy-h/2, w:AVIEW.w, h:h};
  }
  /* world units per CSS pixel — what keeps a pin the same size at any zoom */
  function aunit(){ return AVIEW.w/arect().width }
  function atoworld(cx,cy){
    var r=arect(), v=aview();
    return {x:v.x+(cx-r.left)/r.width*v.w, y:v.y+(cy-r.top)/r.height*v.h};
  }
  function atoscreen(x,y){
    var r=arect(), v=aview();
    return {x:r.left+(x-v.x)/v.w*r.width, y:r.top+(y-v.y)/v.h*r.height};
  }

  /* Pins obey the rail and the search box, like every other view: the
     category chips filter which referents count, and a search dims the
     places that have nothing matching rather than hiding them — an empty
     Japan would read as "no Japanese origins", which is not what it means. */
  /* The Atlas was the one tab that threw away the place the other three
     agree on: standing in "lagomorph" it still drew all 187 places, and the
     only clue was a count that looked wrong. It narrows to what sits under
     where you are now, and state.awide is the way back to the whole world —
     an explicit choice, with a button on the trail, rather than a silent one
     made for you. */
  /* A chosen Pokémon is its own scope. The overlay below says it stands
     "on every place it traces back to", and the place open in the tree made
     that quietly false: pick Tropius from under `sauropod`, which has no pin,
     and the Atlas narrowed itself to that branch and drew nothing at all — so
     the one Pokémon you had just asked about was the one it would not show.
     Tropius is placed, through mokele-mbembe in the Congo Basin; it was the
     scope hiding it, not a missing sprite. atlasGrouped() already steps aside
     for a chosen Pokémon for the same reason, and the pins that hold none of
     it are softened rather than dropped, so widening costs the reader
     nothing. */
  function atlasScope(){
    if(state.awide || state.poke!=null || !state.path.length || !D) return null;
    var want={};
    refsUnder(graphFocusFor(stepsOf())).forEach(function(m){ want[m]=1 });
    return want;
  }
  function atlasPlaces(){
    if(APLACES) return APLACES;
    if(!GEO||!D) return [];
    var bag={}, scope=atlasScope();
    Object.keys(GEO.refs).forEach(function(name){
      var r=D.referents[name];
      if(!r) return;                                  /* dataset moved on */
      if(scope && !scope[name]) return;               /* not under this place */
      var kind=r.k||"unclassified";
      if(state.kinds.size && !state.kinds.has(kind)) return;
      if(state.onlyinf && !r.i) return;
      var row=GEO.refs[name], p=GEO.places[row[0]];
      if(!p) return;
      var e=bag[row[0]];
      if(!e) e=bag[row[0]]={i:row[0],name:p[0],lat:p[1],lon:p[2],
                            refs:[],sp:{},kinds:{},hits:0,conf:[0,0,0,0]};
      e.refs.push(name);
      (r.s||[]).forEach(function(id){ e.sp[id]=1 });
      e.kinds[kind]=(e.kinds[kind]||0)+1;
      e.conf[row[2]]++;
      if(state.q && atlasHit(name,r,state.q)) e.hits++;
    });
    APLACES=Object.keys(bag).map(function(k){
      var e=bag[k];
      e.n=Object.keys(e.sp).length;
      e.x=ax(e.lon); e.y=ay(e.lat);
      /* a place is "regional" when most of what sits there was placed by
         culture area rather than by a claim about the thing itself */
      e.soft=e.conf[2] > (e.conf[0]+e.conf[1]);
      return e;
    }).sort(function(a,b){ return b.n-a.n });
    ABYNAME={};
    APLACES.forEach(function(p){ ABYNAME[p.name]=p });
    return APLACES;
  }
  function atlasHit(name,r,q){
    if(name.indexOf(q)>=0) return true;
    if((r.d||"").toLowerCase().indexOf(q)>=0) return true;
    var s=r.s||[];
    for(var i=0;i<s.length;i++){
      var sp=D.species[String(s[i])];
      if(sp && sp[0].toLowerCase().indexOf(q)>=0) return true;
    }
    return false;
  }
  function atlasPlace(name){ atlasPlaces(); return (ABYNAME&&ABYNAME[name])||null }
  /* which place the panel is pointing at — a place itself, or the place the
     selected referent came from, so opening a referent lights up its pin */
  function atlasFocus(){
    var sel=state.sel;
    if(!sel) return null;
    if(sel.t==="place") return atlasPlace(sel.k);
    if(sel.t==="referent" && GEO && GEO.refs[sel.k]){
      var p=GEO.places[GEO.refs[sel.k][0]];
      return p?atlasPlace(p[0]):null;
    }
    return null;
  }
  /* A search wants the precise pin, an opened place fans its referents out
     around one, and a Pokémon stands on the places it actually came from —
     all three need the places themselves, not the regions. */
  function atlasGrouped(){
    return AGROUP && AVIEW.w>AGROUPW && !state.q && state.poke==null && !atlasFocus();
  }
  /* One mark per region: the Pokémon are unioned rather than added, so a
     species reached from two places in the same region counts once. */
  function atlasRegions(){
    if(AREGIONS) return AREGIONS;
    var bag={}, out=[];
    atlasPlaces().forEach(function(p){
      var reg=GEO.pr && GEO.pr[p.i];
      if(!reg){ out.push(p); return }          /* no region: stands alone */
      var e=bag[reg];
      if(!e) e=bag[reg]={region:true,name:reg,refs:[],sp:{},kinds:{},
                         hits:0,conf:[0,0,0,0],places:[]};
      e.places.push(p);
      e.refs=e.refs.concat(p.refs);
      e.hits+=p.hits;
      Object.keys(p.sp).forEach(function(k){ e.sp[k]=1 });
      Object.keys(p.kinds).forEach(function(k){ e.kinds[k]=(e.kinds[k]||0)+p.kinds[k] });
      for(var i=0;i<4;i++) e.conf[i]+=p.conf[i];
    });
    Object.keys(bag).forEach(function(k){
      var e=bag[k];
      e.n=Object.keys(e.sp).length;
      /* anchored on the place that carries the region's own name — the
         hand-picked centroid — and on the weighted middle otherwise */
      var anchor=null;
      e.places.forEach(function(p){ if(p.name===k) anchor=p });
      if(!anchor){
        var sx=0, sy=0, sw=0;
        e.places.forEach(function(p){
          var w=p.n||1; sx+=anear(p.x)*w; sy+=p.y*w; sw+=w;
        });
        anchor={x:sx/sw,y:sy/sw};
      }
      e.x=anchor.x; e.y=anchor.y;
      e.soft=e.conf[2]>(e.conf[0]+e.conf[1]);
      out.push(e);
    });
    AREGIONS=out.sort(function(a,b){ return b.n-a.n });
    return AREGIONS;
  }
  /* fit the region's own places, and land inside the split threshold so the
     click that asked for the detail actually produces it */
  function atlasZoomToGroup(e){
    var xs=[], ys=[];
    e.places.forEach(function(p){ xs.push(anear(p.x)); ys.push(p.y) });
    var x0=Math.min.apply(null,xs), x1=Math.max.apply(null,xs);
    var y0=Math.min.apply(null,ys), y1=Math.max.apply(null,ys);
    var r=arect(), pad=70;
    var w=Math.max((x1-x0)+pad*2, ((y1-y0)+pad*2)*(r.width/r.height), 150);
    AVIEW.cx=(x0+x1)/2; AVIEW.cy=(y0+y1)/2;
    AVIEW.w=Math.min(w, AGROUPW-20);
    atlasClamp(); drawAtlas();
  }
  /* Area proportional to the count, with no ceiling. The old scale capped
     at 26px and added a 3.2px offset, which was survivable while one mark in
     186 reached the cap — but rolled up into regions five marks hit it at
     once, and Japan's 212 Pokémon drew the same circle as Western Europe's
     100. A cap on an area encoding is a lie about the biggest values, which
     are the ones the reader came for. The floor is a hit target, not a
     value: 4.5px is the smallest circle that can still be clicked. */
  /* Which face a pin should wear. A referent can be about one FORM of a
     Pokémon rather than the species — the British Shorthair is Alolan
     Persian, not Persian — and the form is the honest answer for the place
     that referent pins. So Britain shows the Alolan cat while Iran, Thailand
     and Mesoamerica show the ordinary one, which is the whole point: the
     reason Persian is in Britain at all is the Alolan form.

     One dissenter is enough to fall back to the species. If two referents
     here name different forms, or any of them is about the plain Pokémon,
     the map must not pick a side the data has not picked. */
  function atlasFormAt(p,pid){
    var slug=null, n=0, id=+pid, refs=p.refs||[];
    for(var i=0;i<refs.length;i++){
      var r=D.referents[refs[i]];
      if(!r || (r.s||[]).indexOf(id)<0) continue;
      var f=formFor(refs[i],id);
      if(!f || (slug && f!==slug)) return null;
      slug=f; n++;
    }
    return n?slug:null;
  }
  function atlasRadius(n){ return Math.max(4.5,2.06*Math.sqrt(n)) }   /* px */
  /* The map repeats sideways for ever. Plate carrée is the projection that
     lets it: x is a straight multiple of longitude, so the canvas tiles
     exactly and a copy is the same drawing shifted by one world. */
  function anear(x){                 /* the copy of x nearest the view centre */
    return x + Math.round((AVIEW.cx-x)/WORLD.w)*WORLD.w;
  }
  function awrapOffsets(v){          /* one per whole world the viewport sees */
    var out=[];
    for(var k=Math.floor(v.x/WORLD.w); k*WORLD.w < v.x+v.w; k++) out.push(k*WORLD.w);
    return out.length?out:[0];
  }

  /* px in an inline style is user units inside a viewBox, so multiplying by
     the units-per-pixel is what pins a label to a fixed size on screen */
  function alabelSize(e,size,u){
    e.style.fontSize=(size*u)+"px";
    e.style.strokeWidth=(3*u)+"px";
  }
  var ANS="http://www.w3.org/2000/svg";
  function svgel(t,attrs,cls){
    var e=document.createElementNS(ANS,t);
    if(cls) e.setAttribute("class",cls);
    for(var k in attrs) e.setAttribute(k,attrs[k]);
    return e;
  }
  function atlasTip(html,cx,cy){
    var tip=$("#atlastip"); if(!tip) return;
    if(!html){ tip.hidden=true; return }
    tip.innerHTML=html; tip.hidden=false;
    var box=$("#atlas").getBoundingClientRect(), t=tip.getBoundingClientRect();
    var x=cx-box.left+14, y=cy-box.top+14;
    if(x+t.width>box.width-8) x=cx-box.left-t.width-14;
    if(y+t.height>box.height-8) y=cy-box.top-t.height-14;
    tip.style.left=Math.max(6,x)+"px"; tip.style.top=Math.max(6,y)+"px";
  }
  function atlasTopKinds(p){
    return Object.keys(p.kinds).sort(function(a,b){ return p.kinds[b]-p.kinds[a] })
      .slice(0,3).map(function(k){ return kindLabel(k)+" "+p.kinds[k] }).join(" · ");
  }
  function groupTip(p){
    return "<b>"+p.name+"</b><span class='tipmeta'>"+p.places.length+
      " place"+(p.places.length===1?"":"s")+" \u00b7 "+p.refs.length+
      " referent"+(p.refs.length===1?"":"s")+" \u00b7 "+p.n+" Pok\u00e9mon</span>"+
      "<span class='tipmeta'>"+atlasTopKinds(p)+"</span>"+
      "<span class='tipmeta'>a region, rolled up \u2014 click to split it into "+
      p.places.length+" place"+(p.places.length===1?"":"s")+"</span>";
  }
  function placeTip(p){
    var shaded=GEO && GEO.areas && GEO.areas[p.name];
    var range=GEO && GEO.ranges && GEO.ranges[p.name];
    if(range) return "<b>"+p.name+"</b><span class='tipmeta'>"+p.refs.length+
      " referent"+(p.refs.length===1?"":"s")+" \u00b7 "+p.n+" Pok\u00e9mon</span>"+
      "<span class='tipmeta'>"+atlasTopKinds(p)+"</span>"+
      "<span class='tipmeta'>a natural range \u2014 open it to see how far it runs</span>";
    return "<b>"+p.name+"</b><span class='tipmeta'>"+p.refs.length+
      " referent"+(p.refs.length===1?"":"s")+" \u00b7 "+p.n+" Pok\u00e9mon</span>"+
      "<span class='tipmeta'>"+atlasTopKinds(p)+"</span>"+
      "<span class='tipmeta'>"+howPlaced(p)+"</span>"+
      (shaded
        ? "<span class='tipmeta'>a culture area \u2014 the shading is the ground it covers</span>"
        : p.soft ? "<span class='tipmeta'>a culture area, not a single spot</span>" : "");
  }
  function howPlaced(p){
    var bits=[];
    if(p.conf[0]) bits.push(p.conf[0]+" from its own entry");
    if(p.conf[1]) bits.push(p.conf[1]+" one hop out");
    if(p.conf[2]) bits.push(p.conf[2]+" by culture area");
    if(p.conf[3]) bits.push(p.conf[3]+" read by hand");
    return bits.join(", ");
  }

  function drawAtlas(){
    if(!WORLD||!GEO||!D) return;
    var svg=$("#asvg"); if(!svg) return;
    APLACES=null; AREGIONS=null;  /* the rail, the search box and the flags all move it */
    var v=aview(), u=aunit();
    svg.setAttribute("viewBox",v.x+" "+v.y+" "+v.w+" "+v.h);
    while(svg.firstChild) svg.removeChild(svg.firstChild);
    AHLPINS=[];      /* the old ones went out with the children above */

    var grouped=atlasGrouped();
    var places=grouped?atlasRegions():atlasPlaces(), focus=atlasFocus(), ak=activeKind();
    /* An opened place fans its referents out around the pin, and a pin near
       the edge would fan them off the map. Nudge the view the first time a
       place opens — never afterwards, or panning away would snap back. Since
       the map repeats, nudge towards whichever copy of the pin is nearest
       the view we already have. */
    if(focus && focus.name!==ALASTFOCUS){
      var need=(atlasRadius(focus.n)+26+2*23+14)*u, fx0=anear(focus.x);
      var nx=Math.min(Math.max(AVIEW.cx, fx0-(v.w/2-need)), fx0+(v.w/2-need));
      var ny=Math.min(Math.max(AVIEW.cy, focus.y-(v.h/2-need)), focus.y+(v.h/2-need));
      if(v.w>2*need && v.h>2*need && (nx!==AVIEW.cx || ny!==AVIEW.cy)){
        AVIEW.cx=nx; AVIEW.cy=ny; atlasClamp();
        v=aview(); svg.setAttribute("viewBox",v.x+" "+v.y+" "+v.w+" "+v.h);
      }
    }
    ALASTFOCUS=focus?focus.name:null;

    var taken=[];                       /* label boxes already placed, in px */
    /* One drawing of the world per whole world the viewport can see. At the
       default zoom that is a single copy; a second appears only once you pan
       across a seam or zoom out past the edges. Each copy is its own group
       with its own pins and handlers, so a pin behaves the same in all of
       them — which a <use> clone could not do, since the event would arrive
       at the clone rather than at the pin. */
    awrapOffsets(v).forEach(function(ox){
      var layer=svgel("g",{transform:"translate("+ox+",0)"});
      svg.appendChild(layer);

      /* graticule first, so the land sits on top of it */
      var grat=svgel("g",{},"agrat");
      for(var lon=-150;lon<=150;lon+=30)
        grat.appendChild(svgel("path",{d:"M"+ax(lon)+" 0V"+WORLD.h}));
      for(var lat=-60;lat<=60;lat+=30)
        grat.appendChild(svgel("path",{d:"M0 "+ay(lat)+"H"+WORLD.w}));
      layer.appendChild(grat);

      var land=svgel("g",{},"aland");
      WORLD.countries.forEach(function(c){
        var path=svgel("path",{d:c.d});
        var nm=svgel("title",{});
        nm.textContent=c.n;
        path.appendChild(nm);
        land.appendChild(path);
      });
      layer.appendChild(land);
    /* A culture area is not a point. 353 referents sit on one, and each was
       a dot at a hand-picked centroid: "Greece & Rome" in the Ionian Sea
       between its two halves, "Oceania & Polynesia" out near Fiji for a
       region spanning a third of the planet. geo.json names the countries
       each area is drawn from, and world.json already holds their outlines in
       this same coordinate space, so shade them and let the reader click the
       ground rather than the dot. The pin stays on top: it carries the count,
       anchors the label, and is what the referents fan out from. */
    if(GEO.areas||GEO.ranges){
      if(!ACOUNTRY){
        ACOUNTRY={};
        WORLD.countries.forEach(function(c){ ACOUNTRY[c.n]=c.d });
      }
      var shades=svgel("g",{},"aareas");
      places.forEach(function(p){
        /* A culture area is always shaded: they partition the map, so they
           can all be shown at once. A natural range overlaps them wholesale
           — the great tit's Eurasia covers ten of them — so it is drawn only
           while its own pin is open, outlined rather than filled. */
        var isRange=GEO.ranges && GEO.ranges[p.name];
        var members=(GEO.areas && GEO.areas[p.name]) || isRange;
        if(!members) return;
        if(isRange && focus!==p) return;
        var grp=svgel("g",{},(isRange?"arange":"aarea")+
                           (focus===p?" on":"")+(state.q&&!p.hits?" dim":""));
        members.forEach(function(cn){
          var d=ACOUNTRY[cn];
          if(!d) return;                      /* too small for a world map */
          var sh=svgel("path",{d:d});
          sh.__pick=function(){ select({t:"place",k:p.name}) };
          sh.__zoom=function(){ atlasZoomTo(p) };
          grp.appendChild(sh);
        });
        if(!grp.firstChild) return;
        /* no <title> here: the browser would raise its own tooltip on top of
           the one the atlas draws */
        function shtip(e){ atlasTip(placeTip(p),e.clientX,e.clientY) }
        grp.addEventListener("pointerenter",shtip);
        grp.addEventListener("pointermove",shtip);
        grp.addEventListener("pointerleave",function(){ atlasTip(null) });
        shades.appendChild(grp);
      });
      if(shades.firstChild) layer.appendChild(shades);
    }

    var pins=svgel("g",{}), labels=svgel("g",{}), fan=svgel("g",{}), pokes=svgel("g",{});

    places.forEach(function(p){
      var rpx=atlasRadius(p.n), cls="apin", dim=false;
      if(state.q && !p.hits){ cls+=" soft"; dim=true }
      else if(state.poke!=null && !p.sp[String(state.poke)]){ cls+=" soft"; dim=true }
      /* A category in the rail is a place you move to, not a filter, so the
         atlas used to ignore one entirely: the same uniform accent pins
         whichever category was open. A pin takes the open category's hue
         instead, and a place holding none of it fades towards the ground
         rather than vanishing — an empty Japan would read as "no Japanese
         origins", which is not what it means. A search or a chosen Pokémon
         has already dimmed what it dims, and that answer wins. */
      if(ak && !dim) cls += (p.kinds[ak] ? " inkind "+kindClass(ak) : " offkind");
      if(p.soft) cls+=" guessed";
      if(focus===p) cls+=" on";
      var fl=flagsOn("place",p.name);
      if(fl && fl.open) cls+=" flagged";
      if(p.region) cls+=" agroup";
      var c=svgel("circle",{cx:p.x,cy:p.y,r:rpx*u,tabindex:"0",role:"button",
                            "aria-label":p.region
                              ? p.name+", "+p.places.length+" places, "+p.n+" Pokémon, click to split"
                              : p.name+", "+p.n+" Pokémon"},cls);
      var tiptext=p.region?groupTip(p):placeTip(p);
      function show(e){ atlasTip(tiptext,e.clientX,e.clientY) }
      c.addEventListener("pointerenter",show);
      c.addEventListener("pointermove",show);
      c.addEventListener("pointerleave",function(){ atlasTip(null) });
      /* Picking is settled on pointerup, not by a click listener: the drag
         handler captures the pointer, and a captured pointer sends its click
         to the element that captured it, so a listener here would never run. */
      /* a rolled-up region is a door, not a destination: it opens */
      c.__pick=p.region ? function(){ atlasTip(null); atlasZoomToGroup(p) }
                        : function(){ select({t:"place",k:p.name}) };
      c.__zoom=p.region ? function(){ atlasZoomToGroup(p) } : function(){ atlasZoomTo(p) };
      c.addEventListener("keydown",function(e){
        if(e.key==="Enter"||e.key===" "){
          e.preventDefault();
          if(p.region) atlasZoomToGroup(p); else select({t:"place",k:p.name});
        }
      });
      pins.appendChild(c);
      AHLPINS.push({el:c,refs:p.refs||[]});

      if(!ALABELS) return;
      /* a name only where it fits: big pins first, and never over a name
         already drawn — overlapping monospace at this size is unreadable */
      if(!p.region && p.n<3) return;        /* what rpx<7 used to mean */
      if(taken.length>=44) return;
      var s=atoscreen(p.x+ox,p.y);
      var w=p.name.length*5.6+6, h=12;
      var box=[s.x+rpx+4, s.y-h/2, w, h];
      var clash=taken.some(function(t){
        return !(box[0]>t[0]+t[2]+3 || box[0]+box[2]+3<t[0] ||
                 box[1]>t[1]+t[3]+2 || box[1]+box[3]+2<t[1]);
      });
      if(clash) return;
      taken.push(box);
      var tx=p.x+(rpx+4)*u, ty=p.y+3.4*u;
      var big=(p.region||p.n>=12);
      var lab=svgel("text",{x:tx,y:ty},"alabel"+(big?" big":""));
      /* Counter-scale against the viewBox so a label is the same size on
         screen at every zoom. It has to go through .style: a presentation
         attribute sits below the stylesheet in the cascade, so the
         font-size and stroke-width in .alabel were quietly winning and
         being read as user units — which is why a name grew with the zoom
         instead of holding still. The 5.6px-per-character box the collision
         test reserves assumes this is 10px, so it only told the truth once
         this did. */
      alabelSize(lab,big?11:10,u);
      lab.textContent=p.name;
      labels.appendChild(lab);
    });

    /* the open place, opened out: its referents on a ring around the pin */
    if(focus){
      var list=focus.refs.slice().sort(function(a,b){
        var sa=(D.referents[a].s||[]).length, sb=(D.referents[b].s||[]).length;
        return sb-sa || (a<b?-1:1);
      });
      var shown=list.slice(0,48);
      fan.appendChild(svgel("circle",{cx:focus.x,cy:focus.y,
        r:(atlasRadius(focus.n)+7)*u},"aring"));
      shown.forEach(function(name,i){
        var ring=Math.floor(i/12), slot=i%12;
        var rad=(atlasRadius(focus.n)+26+ring*23)*u;
        var ang=slot/12*Math.PI*2 + ring*0.26 - Math.PI/2;
        var fx=focus.x+Math.cos(ang)*rad, fy=focus.y+Math.sin(ang)*rad;
        fan.appendChild(svgel("line",{x1:focus.x,y1:focus.y,x2:fx,y2:fy},"aspoke"));
        var on=state.sel && state.sel.t==="referent" && state.sel.k===name;
        /* Every dot on the ring was the same colour, so an opened place said
           nothing about what kind of thing it held. Each takes its own
           category's hue — the same hue that category's chip wears in the
           rail — and while a category is open the dots outside it step
           back, which is what makes the open place readable as a share of
           that category. */
        var rk=(D.referents[name]||{}).k;
        var dot=svgel("circle",{cx:fx,cy:fy,r:4.6*u,tabindex:"0",role:"button",
                                "aria-label":disp(name)+", "+(rk||"unclassified")},
                      "afan "+kindClass(rk)+(on?" on":"")+
                      (ak && rk!==ak ? " offkind":""));
        dot.addEventListener("pointerenter",function(e){
          var r=D.referents[name];
          atlasTip("<b>"+disp(name)+"</b><span class='tipmeta'>"+(r.k||"unclassified")+
                   " · "+(r.s||[]).length+" Pokémon</span><span class='tipmeta'>"+
                   GEO.vias[GEO.refs[name][1]]+"</span>",e.clientX,e.clientY);
        });
        dot.addEventListener("pointerleave",function(){ atlasTip(null) });
        dot.__pick=function(){ select({t:"referent",k:name}) };
        dot.addEventListener("keydown",function(e){
          if(e.key==="Enter"||e.key===" "){ e.preventDefault(); select({t:"referent",k:name}) }
        });
        fan.appendChild(dot);
        AHLPINS.push({el:dot,refs:[name]});
      });
      if(list.length>shown.length){
        var more=svgel("text",{x:focus.x,y:focus.y-(atlasRadius(focus.n)+34)*u},"alabel big");
        alabelSize(more,11,u);
        more.setAttribute("text-anchor","middle");
        more.textContent="+"+(list.length-shown.length)+" more in the panel";
        fan.appendChild(more);
      }
    }
      /* The selected Pokémon, standing on every place it traces back to.
         It sits ON the pin, not above it. Floating it clear kept the count
         circle visible, but 30px up is a long way at this zoom: Empoleon's
         Ancient Rome pin put its sprite level with the label on Italy, a
         different pin 60km north, and read as though it came from there.
         Which pin a sprite belongs to is the whole question the overlay
         answers, so nothing may be ambiguous about it. The count is still
         on the card, and on every other pin on the map. */
      if(state.poke!=null && SPR && SPR[String(state.poke)]){
        var pid=String(state.poke), sz=30*u;
        var pname=(D.species[pid]||[])[0]||"";
        places.forEach(function(p){
          if(!p.sp[pid]) return;
          var slug=atlasFormAt(p,pid);
          var b64=(slug && FSPR && FSPR[slug]) || SPR[pid];
          var durl="data:image/png;base64,"+b64;
          var fname=(slug&&FSPR&&FSPR[slug]
            ? " ("+slug.split("-").slice(1).join(" ")+")" : "");
          var im=svgel("image",{x:p.x-sz/2,y:p.y-sz/2,width:sz,height:sz,
                                preserveAspectRatio:"xMidYMid meet",
                                tabindex:"0",role:"button",
                                "aria-label":pname+fname+" on "+p.name+
                                  (p.region?", click to split":", click to open")},"apoke");
          im.setAttribute("href",durl);
          im.setAttributeNS("http://www.w3.org/1999/xlink","href",durl);
          var ti=svgel("title",{});
          ti.textContent=pname+fname+" \u2014 "+p.name;
          im.appendChild(ti);
          /* The sprite sits on its pin and is wider than it, so leaving it
             inert made the pin under the one thing you came to the map to
             find the one pin you could not hover or click. It answers for
             the pin now \u2014 same tip, same pick \u2014 with the Pok\u00e9mon named
             first, because that is what you are pointing at. */
          /* the place's own tip opens with a bold name too, so the two run
             together on one line without the break */
          var ptip="<b>"+pname+fname+"</b><br>"+(p.region?groupTip(p):placeTip(p));
          var pshow=function(e){ atlasTip(ptip,e.clientX,e.clientY) };
          im.addEventListener("pointerenter",pshow);
          im.addEventListener("pointermove",pshow);
          im.addEventListener("pointerleave",function(){ atlasTip(null) });
          im.__pick=p.region ? function(){ atlasTip(null); atlasZoomToGroup(p) }
                             : function(){ select({t:"place",k:p.name}) };
          im.__zoom=p.region ? function(){ atlasZoomToGroup(p) }
                             : function(){ atlasZoomTo(p) };
          im.addEventListener("keydown",function(e){
            if(e.key==="Enter"||e.key===" "){
              e.preventDefault();
              if(p.region) atlasZoomToGroup(p); else select({t:"place",k:p.name});
            }
          });
          pokes.appendChild(im);
        });
      }
      layer.appendChild(fan); layer.appendChild(pins); layer.appendChild(labels);
      layer.appendChild(pokes);
    });

    var old=$("#atlas").querySelector(".atlasempty");
    if(old) old.remove();
    if(!places.length){
      var e2=el("p","atlasempty","Nothing on the map matches these filters \u2014 drop a category chip, or clear the search.");
      $("#atlas").appendChild(e2);
    }

    var sp={}, shownRefs=0;
    places.forEach(function(p){
      shownRefs+=p.refs.length;
      Object.keys(p.sp).forEach(function(i){ sp[i]=1 });
    });
    var akpl=ak?places.filter(function(p){ return p.kinds[ak] }).length:0;
    var ktag=$("#atlaskind");
    if(ktag){
      ktag.hidden=!ak;
      ktag.className="akindtag"+(ak?" "+kindClass(ak):"");
      ktag.textContent=ak?kindLabel(ak):"";
      ktag.title=ak?kindLabel(ak)+" is open \u2014 "+akpl+" of these places carry it":"";
    }
    var nreg=places.filter(function(p){ return p.region }).length;
    var npl=places.reduce(function(a,p){ return a+(p.region?p.places.length:1) },0);
    $("#atlasnote").textContent=
      (grouped ? nreg+" regions + "+(places.length-nreg)+" places · "+npl+" places in all"
               : places.length+" places")+
      " · "+shownRefs+" referents · "+Object.keys(sp).length+" Pokémon"+
      (state.q?" · "+places.filter(function(p){return p.hits}).length+" with a match":"")+
      (state.poke!=null && D.species[String(state.poke)]
        ? " · "+D.species[String(state.poke)][0]+" on "+
          places.filter(function(p){ return p.sp[String(state.poke)] }).length+" of them"
        : "")+
      (ak?" · "+kindLabel(ak)+" on "+akpl+" of them":"")+
      (!places.length?"" : grouped?" · click a region to split it":" · drag to pan, scroll to zoom")+
      (atlasScope()&&!places.length?" — nothing under this place has been placed":"");
    $("#resultnote").textContent=npl+" places of origin · "+
      Object.keys(sp).length+" Pokémon placed";
    /* An SVG full of circles is nothing to a keyboard or a screen reader.
       The same places, as buttons that do the same thing. */
    buildSvgAlt($("#asvgalt"),"Places here",places.slice(0,60),function(p){
      select({t:"place",k:p.name});
    },function(p){ return p.name+" ("+Object.keys(p.sp).length+")" });
    atlasApplyHilite();   /* a redraw under a held pointer keeps the hint */
    atlasWire();
  }

  function atlasZoomTo(p){
    AVIEW.cx=anear(p.x); AVIEW.cy=p.y; AVIEW.w=Math.max(90,Math.min(AVIEW.w,420));
    atlasClamp(); drawAtlas();
  }
  function atlasClamp(){
    AVIEW.w=Math.max(70,Math.min(2600,AVIEW.w));
    var h=AVIEW.w*(arect().height/arect().width);
    /* Sideways the map wraps rather than stopping: pan west past the
       dateline and the Pacific carries on into Asia instead of running out.
       Up and down still stop, so the map cannot be flicked into empty space
       and lost — there is no more world above the pole. */
    AVIEW.cx=((AVIEW.cx%WORLD.w)+WORLD.w)%WORLD.w;
    AVIEW.cy=Math.max(-h/4,Math.min(WORLD.h+h/4,AVIEW.cy));
  }
  function atlasZoom(factor,cx,cy){
    var before=(cx!=null)?atoworld(cx,cy):null;
    AVIEW.w=AVIEW.w*factor;
    atlasClamp();
    if(before){
      var after=atoworld(cx,cy);
      AVIEW.cx+=before.x-after.x; AVIEW.cy+=before.y-after.y;
      atlasClamp();
    }
    drawAtlas();
  }
  function atlasWire(){
    if(atlasWired) return;
    atlasWired=true;
    var svg=$("#asvg"), drag=null, moved=0, down=null;
    svg.addEventListener("wheel",function(e){
      e.preventDefault();
      atlasZoom(Math.pow(1.0016,e.deltaY), e.clientX, e.clientY);
    },{passive:false});
    svg.addEventListener("pointerdown",function(e){
      if(e.button) return;
      drag={x:e.clientX,y:e.clientY}; moved=0; down=e.target;
      svg.classList.add("dragging");
      try{ svg.setPointerCapture(e.pointerId) }catch(err){}
    });
    svg.addEventListener("pointermove",function(e){
      if(!drag) return;
      var u=aunit();
      AVIEW.cx-=(e.clientX-drag.x)*u; AVIEW.cy-=(e.clientY-drag.y)*u;
      moved+=Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y);
      drag={x:e.clientX,y:e.clientY};
      atlasClamp();
      var v=aview();
      svg.setAttribute("viewBox",v.x+" "+v.y+" "+v.w+" "+v.h);
    });
    function endDrag(e,pick){
      if(!drag) return;
      drag=null; svg.classList.remove("dragging");
      var target=down; down=null;
      if(pick && moved<=6){
        /* a tap, not a pan: whatever was under the finger decides */
        if(target && target.__pick){ target.__pick(); atlasTip(null); return }
        if(state.sel){ state.sel=null; record(); renderDetail(); drawAtlas(); return }
      }
      /* a drag redraws once at the end: pin sizes and labels are computed in
         pixels, so they only need settling when the panning stops */
      drawAtlas();
    }
    svg.addEventListener("pointerup",function(e){ endDrag(e,true) });
    svg.addEventListener("pointercancel",function(e){ endDrag(e,false) });
    svg.addEventListener("dblclick",function(e){
      if(e.target && e.target.__zoom){ e.preventDefault(); e.target.__zoom() }
    });
    $("#atlasin").addEventListener("click",function(){ atlasZoom(1/1.6) });
    $("#atlasout").addEventListener("click",function(){ atlasZoom(1.6) });
    $("#atlasreset").addEventListener("click",function(){
      AVIEW={cx:AHOME.cx,cy:AHOME.cy,w:AHOME.w}; drawAtlas();
    });
    $("#atlaslabels").addEventListener("change",function(e){
      ALABELS=e.target.checked; drawAtlas();
    });
    $("#atlasgroup").addEventListener("change",function(e){
      AGROUP=e.target.checked; drawAtlas();
    });
    addEventListener("resize",function(){ if(state.tab==="atlas" && WORLD) drawAtlas() });
  }

  /* ---------- flags ---------- */
  function targetKey(sel){ return sel.t+":"+sel.k }
  function flagForm(sel,label){
    var f=el("form","form hidden"); f.id="flagform";
    var l1=el("label","","What's wrong"); l1.htmlFor="fissue";
    var sel2=document.createElement("select"); sel2.id="fissue";
    [["wrong-kind","Wrong category"],["wrong-parent","Wrong cluster / parent"],
     ["not-a-referent","Not a real referent"],["missing","Something is missing"],
     ["wrong-species","Wrong Pokémon linked"],["other","Something else"]]
      .forEach(function(o){ var op=document.createElement("option"); op.value=o[0]; op.textContent=o[1]; sel2.appendChild(op) });
    /* structured correction: a category to move it to */
    var l4=el("label","","Should be"); l4.htmlFor="fkind";
    var kin=document.createElement("select"); kin.id="fkind";
    [["","— leave the category alone —"]].concat((D.meta.kinds||[]).map(function(k){return [k,k]}))
      .concat([["unclassified","unclassified"]])
      .forEach(function(o){ var op=document.createElement("option"); op.value=o[0]; op.textContent=o[1]; kin.appendChild(op) });
    /* structured correction: a cluster or family it belongs under */
    var l5=el("label","","Belongs under"); l5.htmlFor="fparent";
    var par=document.createElement("input"); par.type="text"; par.id="fparent";
    par.placeholder="the cluster or family it should sit in, exactly as spelled here";
    par.setAttribute("list","parentlist");
    var l2=el("label","","Anything else to correct (optional)"); l2.htmlFor="fsugg";
    var sugg=document.createElement("input"); sugg.type="text"; sugg.id="fsugg"; sugg.placeholder="free text — slower for me to apply than the fields above";
    var l3=el("label","","Note (optional)"); l3.htmlFor="fnote";
    var note=document.createElement("textarea"); note.id="fnote"; note.rows=2; note.placeholder="Anything else worth recording";
    var act=el("div","actions");
    var sub=el("button","submit","Save flag"); sub.type="submit";
    var cancel=el("button","ghost","Close"); cancel.type="button"; cancel.onclick=function(){f.classList.add("hidden")};
    var st=el("span","status"); st.id="fstatus";
    act.appendChild(sub); act.appendChild(cancel); act.appendChild(st);
    var kwrap=el("div","fsub"); kwrap.appendChild(l4); kwrap.appendChild(kin);
    var pwrap=el("div","fsub"); pwrap.appendChild(l5); pwrap.appendChild(par);
    function sync(){
      var v=sel2.value;
      kwrap.style.display = (v==="wrong-kind") ? "" : "none";
      pwrap.style.display = (v==="wrong-parent") ? "" : "none";
    }
    sel2.onchange=sync;
    [l1,sel2,kwrap,pwrap,l2,sugg,l3,note,act].forEach(function(n){f.appendChild(n)});
    sync();
    if(canWrite===false){ sub.disabled=true; st.textContent="Read-only access — flags can't be saved from this view."; }
    f.onsubmit=function(e){
      e.preventDefault();
      /* no store at all means the static site, where there is nothing to sign
         in to — pointing at a login that does not exist is worse than saying
         where flagging does work */
      if(!dbNS){ st.textContent="There's nowhere to save a flag here — the Claude version of this page takes them."; return; }
      sub.disabled=true; st.textContent="Saving…";
      var body={targetType:sel.t,target:String(sel.k),label:label,issue:sel2.value,
                suggestion:sugg.value.trim(),note:note.value.trim(),
                created:new Date().toISOString(),status:"open",
                build:(D.meta&&D.meta.build)||""};
      if(sel2.value==="wrong-kind" && kin.value) body.newKind=kin.value;
      if(sel2.value==="wrong-parent" && par.value.trim()) body.newParent=par.value.trim();
      if(viewerId) body.by=viewerId;
      dbNS.collection("corrections").add(body).then(function(){
        st.textContent="Saved."; sugg.value=""; note.value=""; kin.value=""; par.value="";
        setTimeout(function(){ st.textContent=""; f.classList.add("hidden"); sub.disabled=false },900);
      }).catch(function(err){
        sub.disabled=false;
        st.textContent = err && err.code==="invalid_argument" ? "This view can't write flags." : "Couldn't save — try again.";
      });
    };
    return f;
  }
  function existingFlags(key){
    var mine=flags.filter(function(f){return f.d.targetType+":"+f.d.target===key});
    var box=el("div");
    if(!mine.length) return box;
    box.appendChild(sectionTitle("Flagged here"));
    mine.forEach(function(f){ box.appendChild(flagCard(f,true)) });
    return box;
  }
  function flagCard(f,compact){
    var c=el("div","flagcard");
    var top=el("div","fm");
    top.textContent=(f.d.issue||"other")+" · "+(f.d.created||"").slice(0,10);
    var st=el("span","pill "+(settled(f)?"done":"open"),
              f.d.status==="done"?"applied":f.d.status==="declined"?"answered":"open");
    st.style.marginLeft="6px"; top.appendChild(st);
    if(!compact) c.appendChild(el("div","ft",(f.d.targetType||"")+" · "+(f.d.label||f.d.target)));
    c.appendChild(top);
    if(f.d.newKind) c.appendChild(el("div","fn","→ category: "+f.d.newKind));
    if(f.d.newParent) c.appendChild(el("div","fn","→ under: "+f.d.newParent));
    if(f.d.suggestion) c.appendChild(el("div","fn",f.d.suggestion));
    if(f.d.note) c.appendChild(el("div","fn",f.d.note));
    if(f.d.resolution){ var r=el("div","fn"); r.style.cssText="border-left:2px solid var(--accent);padding-left:8px;color:var(--ink)"; r.textContent="Fixed: "+f.d.resolution; c.appendChild(r) }
    if(canWrite!==false){
      var act=el("div","actions");
      var tog=el("button","ghost",settled(f)?"Reopen":"Mark applied");
      tog.onclick=function(){
        tog.disabled=true;
        dbNS.collection("corrections").doc(f.id).update({status:settled(f)?"open":"done"})
          .catch(function(){tog.disabled=false});
      };
      var del=el("button","ghost","Delete");
      /* A flag is somebody's note about a real mistake, and the old button
         destroyed one on a single click. The card goes now, the row goes in
         five seconds, and in between the deletion is one click to call off —
         kinder than a dialog, and it stops nothing. */
      del.onclick=function(){
        del.disabled=true; c.style.display="none";
        var timer=setTimeout(function(){
          dbNS.collection("corrections").doc(f.id).delete().catch(function(){
            c.style.display=""; del.disabled=false;
            notice("That flag couldn’t be deleted.");
          });
        },5000);
        toast("Flag deleted.","Undo",function(){
          clearTimeout(timer); c.style.display=""; del.disabled=false;
        });
      };
      act.appendChild(tog); act.appendChild(del); c.appendChild(act);
    }
    return c;
  }
  function renderFlags(host){
    $("#resulttitle").textContent="Flags";
    $("#resultnote").textContent=flags.length?flags.length+" recorded":"";
    if(!flagsReady && !flags.length){
      host.appendChild(el("p","empty",flagsNote||"Checking for saved flags…"));
      return;
    }
    if(!flags.length){
      var e=el("p","empty","No flags yet. Open any cluster, referent or Pokémon and press Flag to record what looks wrong — the notes are saved with the artifact, and I can read them back and fix the source data.");
      host.appendChild(e); return;
    }
    var openF=flags.filter(function(f){return !settled(f)});
    var doneF=flags.filter(settled);
    var bar=el("div","actions"); bar.style.marginBottom="12px";
    [["open","Open ("+openF.length+")"],["done","Settled ("+doneF.length+")"],["all","All ("+flags.length+")"]]
      .forEach(function(o){
        var b=el("button","chip",o[1]);
        b.setAttribute("aria-pressed",state.flagview===o[0]?"true":"false");
        b.onclick=function(){ state.flagview=o[0]; render() };
        bar.appendChild(b);
      });
    if(doneF.length && canWrite!==false){
      var clr=el("button","ghost","Clear applied");
      clr.onclick=function(){
        clr.disabled=true; clr.textContent="Clearing…";
        Promise.all(doneF.map(function(f){ return dbNS.collection("corrections").doc(f.id).delete().catch(function(){}) }))
          .then(function(){ clr.textContent="Clear applied"; clr.disabled=false });
      };
      bar.appendChild(clr);
    }
    host.appendChild(bar);
    var shown = state.flagview==="open"?openF:(state.flagview==="done"?doneF:flags);
    if(!shown.length){
      host.appendChild(el("p","empty",state.flagview==="open"?"No open flags — everything recorded has been applied.":"Nothing here."));
      return;
    }
    var grid=el("div","flaggrid");
    shown.forEach(function(f){ grid.appendChild(flagCard(f,false)) });
    host.appendChild(grid);
  }

  /* ---------- clear ----------
     One button for all three columns: the rail's filters, the place the map
     and the list are in, and whatever the panel is showing. It greys out when
     there is nothing left to clear, so it never promises an empty action. */
  function anythingSet(){
    return !!(state.q || state.path.length || state.sel || state.poke || state.all || state.awide || state.onlymulti || state.onlyinf ||
              attrsActive() || gstate.showAll || !state.scope);
  }
  function syncClears(){
    var b=$("#tab-clear"); if(b) b.disabled=!anythingSet();
  }
  $("#tab-clear").addEventListener("click",function(){
    if(!anythingSet()) return;
    state.types.clear(); state.gens.clear(); state.colours.clear(); state.misc.clear();
    state.onlymulti=false; $("#onlymulti").checked=false;
    state.onlyinf=false; $("#onlyinf").checked=false; INFCACHE=null;
    state.q=""; $("#q").value="";
    state.scope=true; gstate.showAll=false; state.sel=null; state.poke=null; state.limit=120;
    state.showall=false; state.pfilter=""; state.awide=false;
    buildPokeFilters(); closeRail();
    /* Clear means clear: the remembered view goes too, or the next visit
       quietly puts back what was just thrown away. */
    try{ localStorage.removeItem(VIEWKEY) }catch(e){}
    goTo([]);                       /* re-renders, clears the panel, re-marks the chips */
    say("Cleared");
  });

  /* ---------- theme ----------
     Three states, because "follow the system" is the right default and a
     two-way switch cannot get back to it. The choice is a per-viewer
     convenience, so localStorage is the right home — and it may throw. */
  var THEMES=[{k:"",g:"◐",l:"system"},{k:"light",g:"☀",l:"light"},{k:"dark",g:"☾",l:"dark"}];
  function applyTheme(k){
    var root=document.documentElement;
    if(k) root.setAttribute("data-theme",k); else root.removeAttribute("data-theme");
    var t=THEMES.filter(function(x){return x.k===k})[0]||THEMES[0];
    $("#themeglyph").textContent=t.g;
    $("#themelabel").textContent=t.l;
    $("#theme").title = k ? "Theme: "+t.l+" — click to cycle" : "Theme: follows your system — click to cycle";
    try{ if(k) localStorage.setItem("theme",k); else localStorage.removeItem("theme") }catch(e){}
  }
  (function(){
    var saved=""; try{ saved=localStorage.getItem("theme")||"" }catch(e){}
    if(saved!=="light" && saved!=="dark") saved="";
    applyTheme(saved);
  })();
  $("#theme").addEventListener("click",function(){
    var now=document.documentElement.getAttribute("data-theme")||"";
    var i=0; THEMES.forEach(function(t,n){ if(t.k===now) i=n });
    applyTheme(THEMES[(i+1)%THEMES.length].k);
    /* the map paints strokes and haloes from the theme's own variables */
    if(state.tab==="map" && D3 && D) drawGraph();
    if(state.tab==="atlas" && WORLD) drawAtlas();
  });

  /* ---------- search suggestions ----------
     The box already narrows the lists as you type. This is the other half:
     somewhere to jump straight to, with a Pokémon's own face beside its name
     so a dex search reads at a glance. */
  var SUGG=null, sgItems=[], sgAt=-1;
  function buildSuggest(){
    if(SUGG) return SUGG;
    SUGG=[];
    Object.keys(D.species).forEach(function(id){
      SUGG.push({t:"species",k:+id,label:D.species[id][0],n:D.species[id][1].length,kind:(D.species[id][2]||[])[0]});
    });
    Object.keys(D.referents).forEach(function(r){
      SUGG.push({t:"referent",k:r,label:disp(r),n:D.referents[r].s.length,kind:D.referents[r].k});
    });
    Object.keys(D.groups).forEach(function(g){
      var gg=D.groups[g];
      if((gg.m||[]).length===1 && !(gg.ch||[]).length) return;   /* same name as its one referent */
      SUGG.push({t:"group",k:g,label:disp(g),n:gg.tn||gg.n,kind:gg.k});
    });
    Object.keys(D.families).forEach(function(f){
      SUGG.push({t:"family",k:f,label:f,n:D.families[f].n,kind:D.families[f].k});
    });
    (D.meta.kinds||[]).forEach(function(k){
      SUGG.push({t:"kind",k:k,label:kindLabel(k),kind:k,n:0});
    });
    return SUGG;
  }
  var SGNOUN={species:"Pokémon",referent:"referent",group:"cluster",family:"family",kind:"category"};
  function suggestFor(q){
    var all=buildSuggest(), out=[];
    for(var i=0;i<all.length;i++){
      var it=all[i], low=it.label.toLowerCase(), at=low.indexOf(q);
      if(at<0) continue;
      /* a name that starts with what you typed beats one that merely contains it,
         and a whole-word hit beats a hit inside a word */
      var rank = at===0 ? 0 : (low.charAt(at-1)===" " ? 1 : 2);
      if(it.t==="species") rank-=0.5;              /* a dex search usually means the Pokémon */
      out.push({it:it,rank:rank,at:at});
    }
    out.sort(function(a,b){
      if(a.rank!==b.rank) return a.rank-b.rank;
      /* Pokémon fall in dex order among themselves — Charmander before
         Charjabug — while everything else leads with the biggest */
      if(a.it.t==="species" && b.it.t==="species") return a.it.k-b.it.k;
      return (b.it.n||0)-(a.it.n||0) || a.it.label.length-b.it.label.length;
    });
    return out.slice(0,9).map(function(x){return x.it});
  }
  function closeSuggest(){
    sgItems=[]; sgAt=-1;
    var box=$("#suggest"); box.hidden=true; box.innerHTML="";
    $("#q").setAttribute("aria-expanded","false");
  }
  function markSuggest(){
    var opts=$("#suggest").querySelectorAll(".sg");
    [].forEach.call(opts,function(o,i){ o.classList.toggle("on", i===sgAt) });
    if(sgAt>=0 && opts[sgAt] && opts[sgAt].scrollIntoView) opts[sgAt].scrollIntoView({block:"nearest"});
  }
  function pickSuggest(it){
    closeSuggest();
    state.q=""; $("#q").value="";
    if(it.t==="species"){ select({t:"species",k:it.k}); return }
    if(it.t==="referent"||it.t==="group"){ select({t:it.t,k:it.k}); return }
    if(it.t==="family"){ goTo(famSteps(it.k)||[],{top:true}); return }
    if(it.t==="kind"){ goTo([{t:"kind",k:it.k}],{top:true}) }
  }
  function renderSuggest(q){
    var box=$("#suggest");
    if(!D || q.length<2){ closeSuggest(); return }
    sgItems=suggestFor(q); sgAt=-1;
    if(!sgItems.length){ closeSuggest(); return }
    box.innerHTML="";
    var hint=el("div","sghint","enter to jump · ↑↓ to choose");
    box.appendChild(hint);
    sgItems.forEach(function(it,i){
      var b=el("button","sg"); b.type="button"; b.setAttribute("role","option");
      var im=it.t==="species"?sprite(it.k,"sgspr"):null;
      if(im){ im.className="spr sgspr"; b.appendChild(im) }
      else {
        var d=el("span","sgdot");
        d.style.background="hsl("+kindHue(it.kind)+" 55% 55%)";
        b.appendChild(d);
      }
      var nm=el("span","sgname");
      var at=it.label.toLowerCase().indexOf(q);
      nm.appendChild(document.createTextNode(it.label.slice(0,at)));
      nm.appendChild(el("b","",it.label.slice(at,at+q.length)));
      nm.appendChild(document.createTextNode(it.label.slice(at+q.length)));
      b.appendChild(nm);
      b.appendChild(el("span","sgkind",SGNOUN[it.t]));
      if(it.n) b.appendChild(el("span","sgn",it.t==="species"?it.n+" refs":it.n+" Pokémon"));
      b.onmouseenter=function(){ sgAt=i; markSuggest() };
      b.onclick=function(){ pickSuggest(it) };
      box.appendChild(b);
    });
    box.hidden=false;
    $("#q").setAttribute("aria-expanded","true");
  }
  $("#q").addEventListener("keydown",function(e){
    if(!sgItems.length){
      if(e.key==="Escape"){ state.q=""; e.target.value=""; render() }
      return;
    }
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      var step=e.key==="ArrowDown"?1:-1;
      sgAt=(sgAt+step+sgItems.length)%sgItems.length;
      markSuggest();
    } else if(e.key==="Enter"){
      e.preventDefault(); pickSuggest(sgItems[sgAt<0?0:sgAt]);
    } else if(e.key==="Escape"){
      e.preventDefault(); closeSuggest();
    }
  });
  addEventListener("click",function(e){
    if(!e.target.closest || !e.target.closest(".searchbox")) closeSuggest();
  });

  /* ---------- controls ---------- */
  $("#q").addEventListener("input",function(e){
    state.q=e.target.value.trim().toLowerCase(); state.limit=120;
    renderSuggest(state.q); render();
  });
  $("#sort").addEventListener("change",function(e){ state.sort=e.target.value; render() });
  $("#onlymulti").addEventListener("change",function(e){ state.onlymulti=e.target.checked; state.limit=120; render() });
  $("#onlyinf").addEventListener("change",function(e){
    state.onlyinf=e.target.checked; INFCACHE=null; state.limit=120; render();
  });
  var TABS=["clusters","map","atlas","species","flags"];
  function markTabs(t){
    TABS.forEach(function(o){ $("#tab-"+o).setAttribute("aria-selected",o===t?"true":"false") });
    /* on a narrow strip the chosen tab can be the one off the right edge */
    var b=$("#tab-"+t);
    if(b && b.scrollIntoView) try{ b.scrollIntoView({block:"nearest",inline:"nearest"}) }catch(e){}
    syncTabFade();
  }
  /* ---------- keeping your place across the tabs ----------
     Leaving a tab used to throw away how far you had paged but keep the pixel
     you had scrolled to: 720 rows deep at 4000px, you came back to 120 rows
     and were still at 4000px — row 500 became row 117 with nothing to say so.
     The two halves of "where you are" have to travel together or neither
     should.

     A remembered place is only good while the list under it is the same list,
     so it is kept with a signature of everything that decides what is listed.
     Search, filter, sort or move, and the signature changes and the place is
     dropped rather than restored onto rows it was never measured against. */
  var TABPLACE={};
  function viewSig(){
    return [state.tab,state.path.join(" › "),state.q,state.all,state.sort,
            state.onlymulti?1:0,state.onlyinf?1:0,state.scope?1:0,state.awide?1:0,
            state.poke,Array.from(state.types).join(","),Array.from(state.gens).join(","),
            Array.from(state.colours).join(","),Array.from(state.misc).join(",")].join("|");
  }
  function rememberPlace(){
    if(!D) return;
    TABPLACE[state.tab]={sig:viewSig(),limit:state.limit,y:Math.round(window.scrollY||0)};
  }
  /* Sets the paging depth for the tab we are arriving at and hands back the
     height to put it at — 0 when there is nothing to go back to, because
     landing at the top of a fresh list beats landing in the middle of one. */
  function restorePlace(){
    var p=TABPLACE[state.tab];
    var same=p && p.sig===viewSig();
    state.limit=same?p.limit:120;
    return same?p.y:0;
  }
  /* The rows have to exist before the height does, and sprites arrive after
     the rows, so put it back once the layout has settled as well. */
  function scrollBackTo(y){
    window.scrollTo(0,y);
    requestAnimationFrame(function(){ window.scrollTo(0,y) });
  }
  function setTab(t){
    if(t==="flags" && !FLAGGING) t="clusters";   /* a bookmark from the artifact */
    if(state.tab===t && t!=="flags") return;
    rememberPlace();                 /* where we are leaving, before we leave it */
    state.tab=t;
    var y=restorePlace();
    if(t!=="map" && t!=="atlas") setFocusMode(false);
    closeRail(); markTabs(t); record(); render();
    scrollBackTo(y);
    say(t==="clusters"?"Browse":t.charAt(0).toUpperCase()+t.slice(1));
  }
  TABS.forEach(function(t){ $("#tab-"+t).addEventListener("click",function(){ setTab(t) }) });

  /* ============================================================
     Quality-of-life layer
     ============================================================ */

  var REDUCE=false;
  try{ REDUCE=matchMedia("(prefers-reduced-motion: reduce)").matches }catch(e){}
  var SHEETMQ=null, NARROWMQ=null;
  try{ SHEETMQ=matchMedia("(max-width:1180px)"); NARROWMQ=matchMedia("(max-width:860px)") }catch(e){}
  function sheetMode(){ return !!(SHEETMQ && SHEETMQ.matches) }
  function narrow(){ return !!(NARROWMQ && NARROWMQ.matches) }

  /* ---------- the address bar ----------
     Everything that decides what is on screen goes in the fragment, so a view
     can be bookmarked, shared, and walked back through with the browser's own
     Back button rather than only with alt-arrow. The same string is kept in
     localStorage, which is what makes a reload land where you left off. */
  var VIEWKEY="pokedex:view", lastURL=null, applying=false;
  function stepStr(s){ return s.t+":"+encodeURIComponent(String(s.k)) }
  function parseStep(s){
    var at=s.indexOf(":"); if(at<0) return null;
    return {t:s.slice(0,at), k:decodeURIComponent(s.slice(at+1))};
  }
  function encodeView(){
    var p=[];
    function put(k,v){ if(v!==""&&v!=null&&v!==false) p.push(k+"="+encodeURIComponent(v)) }
    if(state.tab!=="clusters") put("tab",state.tab);
    put("q",state.q);
    if(state.path.length) p.push("path="+stepsOf().map(stepStr).join("/"));
    if(state.sel) p.push("sel="+stepStr(state.sel));
    if(state.poke!=null) put("poke",state.poke);
    if(state.sort!=="species") put("sort",state.sort);
    if(state.types.size) put("type",Array.from(state.types).join(","));
    if(state.gens.size) put("gen",Array.from(state.gens).join(","));
    if(state.colours.size) put("col",Array.from(state.colours).join(","));
    if(state.misc.size) put("misc",Array.from(state.misc).join(","));
    if(state.onlymulti) put("multi",1);
    if(state.onlyinf) put("inf",1);
    if(!state.scope) put("all",1);
    if(state.all) put("list",state.all);
    if(state.awide) put("world",1);
    if(document.body.classList.contains("focusmode")) put("focus",1);
    return p.join("&");
  }
  function syncURL(push){
    if(applying||!D) return;
    var s=encodeView();
    if(s===lastURL) return;
    lastURL=s;
    var url=location.pathname+location.search+(s?"#"+s:"#");
    try{
      if(push && history.pushState) history.pushState(null,"",url);
      else if(history.replaceState) history.replaceState(null,"",url);
      else location.hash=s;
    }catch(e){ try{ location.hash=s }catch(e2){} }
    try{ localStorage.setItem(VIEWKEY,s) }catch(e){}
  }
  function readView(s){
    var out={};
    (s||"").replace(/^#/,"").split("&").forEach(function(kv){
      if(!kv) return;
      var at=kv.indexOf("="), k=at<0?kv:kv.slice(0,at), v=at<0?"":kv.slice(at+1);
      try{ out[k]=decodeURIComponent(v) }catch(e){ out[k]=v }
    });
    return out;
  }
  /* A saved view can outlive the data it points at — a cluster gets renamed
     and the link in somebody's bookmarks names a thing that is gone. Drop
     what no longer exists rather than throwing on it. */
  function stepExists(s){
    if(!D) return false;
    if(s.t==="kind") return Object.keys(D.families).some(function(f){ return (D.families[f].k||"unclassified")===s.k });
    if(s.t==="branch") return Object.keys(D.branches||{}).some(function(k){
      return (D.branches[k]||[]).some(function(d){ return d[0]===s.k }) });
    if(s.t==="family") return !!D.families[s.k];
    if(s.t==="group") return !!D.groups[s.k];
    if(s.t==="referent") return !!D.referents[s.k];
    if(s.t==="species") return !!D.species[String(s.k)];
    return true;                       /* region and place are checked by their parent */
  }
  function applyView(v,opts){
    applying=true;
    try{
      var bag=function(set,str,num){
        set.clear();
        (str||"").split(",").forEach(function(x){ if(x) set.add(num?+x:x) });
      };
      state.tab=/^(clusters|map|atlas|species|flags)$/.test(v.tab||"")?v.tab:"clusters";
      /* a link copied out of the artifact can name a tab this copy has not
         got; land on Browse rather than on a blank panel */
      if(state.tab==="flags" && !FLAGGING) state.tab="clusters";
      state.q=(v.q||"").toLowerCase();
      state.sort=v.sort||"species";
      bag(state.types,v.type); bag(state.gens,v.gen,true);
      bag(state.colours,v.col); bag(state.misc,v.misc);
      state.onlymulti=v.multi==="1"; state.onlyinf=v.inf==="1";
      state.scope=v.all!=="1";
      state.all=/^(referents|clusters|families)$/.test(v.list||"")?v.list:"";
      state.awide=v.world==="1";
      state.poke=v.poke?+v.poke:null;
      state.limit=120; state.showall=false; state.pfilter="";
      var path=(v.path||"").split("/").map(parseStep).filter(Boolean);
      var keep=[];
      for(var i=0;i<path.length;i++){ if(!stepExists(path[i])) break; keep.push(path[i]) }
      state.path=keep;
      var sel=v.sel?parseStep(v.sel):null;
      if(sel && sel.t==="species") sel.k=+sel.k;
      state.sel=(sel && stepExists(sel))?sel:null;
      /* the controls are state too */
      $("#q").value=v.q||"";
      $("#sort").value=state.sort;
      $("#onlymulti").checked=state.onlymulti;
      $("#onlyinf").checked=state.onlyinf;
      buildPokeFilters(); markTabs(state.tab); markKindChips();
      setFocusMode(v.focus==="1" && (state.tab==="map"||state.tab==="atlas"));
    }catch(e){
      state.path=[]; state.sel=null; state.poke=null;
    }
    applying=false;
    /* what we just applied IS the current address: record() must not push it
       a second time, or Back needs two presses to go one step */
    lastURL=encodeView();
    if(!opts||opts.render!==false){ renderDetail(); render(); record() }
  }
  function restoreView(){
    var from=location.hash.replace(/^#/,"");
    if(!from){ try{ from=localStorage.getItem(VIEWKEY)||"" }catch(e){} }
    if(!from){ markTabs(state.tab); return }
    applyView(readView(from),{render:false});
    markTabs(state.tab);
    /* the view you arrive on is the first step of the trail, not a step
       before it: without this the back arrow is dead until you have moved
       twice, because the place you started from was never written down */
    record();
    lastURL=null; syncURL(false);     /* a restored view gets its address back */
  }
  function onHashNav(){
    if(applying) return;
    var s=location.hash.replace(/^#/,"");
    if(s===lastURL) return;
    lastURL=s;
    applyView(readView(s));
  }
  addEventListener("popstate",onHashNav);
  addEventListener("hashchange",onHashNav);

  /* ---------- active filters, said where you can reach them ----------
     The rail scrolls away, and on a phone it is behind a button. A filter you
     cannot see is a filter you cannot undo, so each one also sits above the
     results as a pill that removes just itself — the Clear button is all or
     nothing, which is the wrong grain when four chips are on. */
  function filterCount(){
    return state.types.size+state.gens.size+state.colours.size+state.misc.size+
           (state.onlymulti?1:0)+(state.onlyinf?1:0);
  }
  function activeFilters(){
    var out=[];
    function fromBag(bag,label,rebuild){
      Array.from(bag).forEach(function(k){
        out.push({label:label+" "+k, off:function(){ bag.delete(k); if(rebuild) buildPokeFilters() }});
      });
    }
    if(state.q) out.push({label:"“"+state.q+"”", off:function(){ state.q=""; $("#q").value=""; closeSuggest() }});
    fromBag(state.types,"type:",true);
    fromBag(state.gens,"gen",true);
    fromBag(state.colours,"colour:",true);
    fromBag(state.misc,"",true);
    if(state.onlymulti) out.push({label:"clusters only", off:function(){ state.onlymulti=false; $("#onlymulti").checked=false }});
    if(state.onlyinf) out.push({label:"inferred only", off:function(){ state.onlyinf=false; $("#onlyinf").checked=false; INFCACHE=null }});
    if(state.tab==="species" && !state.scope) out.push({label:"every Pokémon", off:function(){ state.scope=true }});
    if(state.sort!=="species") out.push({label:"sorted: "+$("#sort").options[$("#sort").selectedIndex].text,
      off:function(){ state.sort="species"; $("#sort").value="species" }});
    return out;
  }
  function renderFilterBar(){
    var bar=$("#filterbar"); if(!bar) return;
    var list=activeFilters();
    var rc=$("#railcount"); if(rc) rc.textContent=filterCount()?String(filterCount()):"";
    var rt=$("#railtoggle"); if(rt) rt.setAttribute("aria-expanded",document.body.classList.contains("railopen")?"true":"false");
    bar.innerHTML="";
    if(!list.length || state.tab==="flags"){ bar.hidden=true; return }
    bar.hidden=false;
    /* no "filtering by" caption any more: the pills live in the head row now,
       beside the count they explain, and the caption was the width of another
       pill. The group carries the label for a screen reader instead. */
    list.forEach(function(f){
      var b=el("button","fpill");
      b.type="button"; b.title="Remove this filter";
      b.appendChild(el("span","fptext",f.label));
      b.appendChild(el("span","fpx","✕"));
      b.onclick=function(){ f.off(); state.limit=120; render(); say("Removed "+f.label) };
      bar.appendChild(b);
    });
    if(list.length>1){
      var w=el("button","fpill wipe");
      w.type="button";
      w.appendChild(el("span","fptext","clear all"));
      w.onclick=function(){ $("#tab-clear").click() };
      bar.appendChild(w);
    }
  }

  /* ---------- export and share ---------- */
  var LASTROWS=[], LASTMODE="";
  function syncExport(){
    var b=$("#exportbtn");
    if(b) b.disabled=!LASTROWS.length || state.tab==="flags";
  }
  function csvCell(v){
    v=v==null?"":String(v);
    return /[",\n]/.test(v) ? '"'+v.replace(/"/g,'""')+'"' : v;
  }
  function exportRows(){
    var mode=LASTMODE, head, lines=[];
    if(mode==="species"){
      /* the form column only where there is a form to name: a list of
         Pokémon in general has none, and an empty column in every row of
         it would say there is something the page is not telling you */
      var anyform=LASTROWS.some(function(r){return r.fm});
      head=["dex","name"].concat(anyform?["form"]:[])
           .concat(["types","generation","referents","drawn from"]);
      LASTROWS.forEach(function(r){
        var a=(D.attrs||{})[String(r.id)]||{};
        lines.push([r.id,r.s[0]]
          .concat(anyform?[r.fm?formName(r.fm)||r.fm:""]:[])
          .concat([(a.t||[]).join(" / "),a.g||"",r.s[1].length,r.s[1].join(" | ")]));
      });
    } else if(mode==="kind"){
      head=["category","families","pokemon"];
      LASTROWS.forEach(function(r){ lines.push([kindLabel(r.name),r.fams,r.n]) });
    } else if(mode==="family"){
      head=["family","category","clusters","pokemon"];
      LASTROWS.forEach(function(r){ lines.push([r.name,r.f.k||"",r.f.c.length+(r.f.l||[]).length,r.fn!=null?r.fn:r.f.n]) });
    } else if(mode==="branch"){
      head=["group","families","pokemon"];
      LASTROWS.forEach(function(r){ lines.push([r.name,r.fams.length,r.n]) });
    } else if(mode==="region"){
      head=["place of origin","clusters","pokemon"];
      LASTROWS.forEach(function(r){ lines.push([r.name,r.list.length,r.n]) });
    } else {
      head=["name","kind","inferred","referents","pokemon","source"];
      LASTROWS.forEach(function(r){
        if(r.ref){
          var sl=srclink(r.ref);
          lines.push([disp(r.name),r.ref.k||"",r.ref.i?"yes":"",1,r.ref.s.length,sl?sl.href:""]);
        } else {
          lines.push([disp(r.name),r.g.k||"",r.g.i?"yes":"",r.g.m.length,r.g.tn||r.g.n,""]);
        }
      });
    }
    return [head].concat(lines).map(function(row){ return row.map(csvCell).join(",") }).join("\r\n");
  }
  function slug(s){ return String(s||"view").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)||"view" }
  function exportCSV(){
    if(!LASTROWS.length) return;
    var name="pokedex-origins-"+slug($("#resulttitle").textContent)+".csv";
    var blob=new Blob(["﻿"+exportRows()],{type:"text/csv;charset=utf-8"});
    var url=URL.createObjectURL(blob), a=document.createElement("a");
    a.href=url; a.download=name; document.body.appendChild(a); a.click();
    setTimeout(function(){ document.body.removeChild(a); URL.revokeObjectURL(url) },0);
    say("Downloaded "+LASTROWS.length+" rows");
    flash($("#exportbtn"),"↓ saved");
  }
  /* The page runs in a frame; the address worth sharing is the one the person
     is actually looking at, which is the referrer when there is one. */
  function shareURL(){
    var base=location.origin+location.pathname;
    try{
      var r=document.referrer||"";
      if(/^https?:\/\/[^\/]*claude\.ai\//.test(r)) base=r.split("#")[0];
    }catch(e){}
    var s=encodeView();
    return base+(s?"#"+s:"");
  }
  function copyLink(){
    var url=shareURL();
    function done(){ flash($("#copybtn"),"⧉ copied"); toast("Link to this view copied."); say("Link copied") }
    function fail(){ toast("Couldn’t copy — the address bar has the link."); }
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(url).then(done,function(){ legacyCopy(url)?done():fail() });
    } else { legacyCopy(url)?done():fail() }
  }
  function legacyCopy(text){
    try{
      var t=document.createElement("textarea");
      t.value=text; t.setAttribute("readonly",""); t.style.cssText="position:fixed;top:-100px;opacity:0";
      document.body.appendChild(t); t.select();
      var ok=document.execCommand("copy");
      document.body.removeChild(t);
      return ok;
    }catch(e){ return false }
  }
  function flash(btn,text){
    if(!btn) return;
    var was=btn.textContent;
    btn.textContent=text; btn.classList.add("ok");
    setTimeout(function(){ btn.textContent=was; btn.classList.remove("ok") },1400);
  }

  /* ---------- the counts are the shortest route in ---------- */
  /* The numbers are counted here rather than read from meta, because meta is
     written by the generator and a correction made since then can move one of
     them. A count that opens a list has to be the length of that list. */
  function countOf(which){
    if(which==="species")   return Object.keys(D.species).length;
    if(which==="referents") return Object.keys(D.referents).length;
    if(which==="families")  return Object.keys(D.families).length;
    return Object.keys(D.groups).filter(function(g){ return (D.groups[g].m||[]).length>1 }).length;
  }
  function buildCounts(meta){
    var box=$("#counts"); box.innerHTML="";
    [["species","Pokémon","Show every Pokémon",function(){ setTab("species") }],
     ["referents","referents","List every referent",function(){ openAll("referents") }],
     ["clusters","clusters","List every cluster",function(){ openAll("clusters") }],
     ["families","families","List every family",function(){ openAll("families") }]
    ].forEach(function(c,i){
      if(i) box.appendChild(el("span","countsep"," · "));
      var b=el("button","countbtn",countOf(c[0])+" "+c[1]);
      b.type="button"; b.title=c[2];
      b.onclick=c[3];
      box.appendChild(b);
    });
  }

  /* ---------- notices, toasts, and something to announce with ---------- */
  function say(msg){ var l=$("#live"); if(l) l.textContent=msg }
  function notice(msg,label,fn){
    var wrap=$("#noticewrap"), box=$("#notice");
    if(!wrap) return;
    box.innerHTML=""; box.appendChild(document.createTextNode(msg));
    var sp=el("span","nspacer"); box.appendChild(sp);
    if(label && fn){
      var a=el("button","",label);
      a.onclick=function(){ wrap.hidden=true; fn() };
      box.appendChild(a);
    }
    var x=el("button","","Dismiss");
    x.onclick=function(){ wrap.hidden=true };
    box.appendChild(x);
    wrap.hidden=false;
    setTimeout(topbar,0);
  }
  function toast(msg,label,fn){
    var wrap=$("#toastwrap"); if(!wrap) return;
    var t=el("div","toast"); t.appendChild(el("span","",msg));
    var timer=setTimeout(close,label?5200:2600);
    function close(){ clearTimeout(timer); if(t.parentNode) t.parentNode.removeChild(t) }
    if(label && fn){
      var b=el("button","",label);
      b.onclick=function(){ close(); fn() };
      t.appendChild(b);
    }
    wrap.appendChild(t);
    say(msg);
  }

  /* ---------- narrow-screen frames ---------- */
  function syncSheet(){
    /* the field guide puts the card in the page itself, so raising the sheet
       over it would show the same card twice, one on top of the other */
    var on = sheetMode() && !!state.sel && state.tab!=="flags" && !inFieldGuide() &&
             !document.body.classList.contains("focusmode");
    document.body.classList.toggle("sheetopen",on);
    var s=$("#sheetscrim"); if(s) s.hidden=!on;
  }
  function openRail(){
    document.body.classList.add("railopen");
    $("#railscrim").hidden=false;
    $("#railtoggle").setAttribute("aria-expanded","true");
    var first=$("#rail").querySelector(".chip,select,input");
    if(first) try{ first.focus({preventScroll:true}) }catch(e){}
  }
  function closeRail(){
    if(!document.body.classList.contains("railopen")) return;
    document.body.classList.remove("railopen");
    $("#railscrim").hidden=true;
    $("#railtoggle").setAttribute("aria-expanded","false");
    try{ $("#railtoggle").focus({preventScroll:true}) }catch(e){}
  }
  function syncTabFade(){
    var t=$("#tabs"); if(!t) return;
    t.classList.toggle("scrolls", t.scrollWidth>t.clientWidth+4);
  }

  /* ---------- focus mode: the canvas gets the whole frame ---------- */
  function setFocusMode(on){
    document.body.classList.toggle("focusmode",!!on);
    syncFocusBtns(); syncSheet();
    if(on) say("Full width");
    setTimeout(function(){
      topbar();
      if(state.tab==="map" && D3 && D) drawGraph();
      if(state.tab==="atlas" && WORLD) drawAtlas();
    },30);
  }
  function toggleFocusMode(){ setFocusMode(!document.body.classList.contains("focusmode")) }
  function syncFocusBtns(){
    var on=document.body.classList.contains("focusmode")?"true":"false";
    ["#atlasexpand","#graphexpand"].forEach(function(s){
      var b=$(s); if(b){ b.setAttribute("aria-pressed",on); b.textContent=on==="true"?"⤡":"⤢" }
    });
  }

  /* ---------- a way in when you have no particular question ---------- */
  function surprise(){
    if(!D) return;
    var pool=Object.keys(D.groups).filter(function(g){
      var x=D.groups[g]; return (x.m||[]).length>1 || (x.ch||[]).length;
    });
    if(!pool.length) pool=Object.keys(D.referents);
    var pick=pool[Math.floor(Math.random()*pool.length)];
    if(!pick) return;
    state.q=""; $("#q").value=""; closeSuggest();
    if(state.tab==="flags") setTab("clusters");
    select(D.groups[pick]?{t:"group",k:pick}:{t:"referent",k:pick});
    say("Opened "+disp(pick));
  }

  /* ---------- the panel's own caps, with a way past them ---------- */
  function showAllBtn(n,noun){
    var b=el("button","showall","Show the other "+n+" "+noun);
    b.type="button";
    /* redrawHost, not renderDetail: this button is on the species card too,
       and the card is in the middle of the page on the Pokémon tab */
    b.onclick=function(){ state.showall=true; redrawHost() };
    return b;
  }
  /* the Pokémon in a panel, narrowed by the box above them — by name or by
     dex number, because "#0145" is how half of them are known */
  function filterIds(ids){
    var q=state.pfilter;
    if(!q) return ids;
    return ids.filter(function(id){
      var sp=D.species[String(id)];
      return (sp && sp[0].toLowerCase().indexOf(q)>=0) || dex(id).indexOf(q)>=0 || String(id)===q;
    });
  }
  function chipFilter(){
    var i=document.createElement("input");
    i.className="panelfilter"; i.type="search";
    i.value=state.pfilter||"";
    i.placeholder="narrow these by name or number…";
    i.setAttribute("aria-label","Narrow the Pokémon listed below");
    i.addEventListener("input",function(){
      state.pfilter=i.value.trim().toLowerCase();
      state.showall=false;
      renderDetail();
      /* the panel is rebuilt under the caret, so put it back */
      var again=$("#detail").querySelector(".panelfilter");
      if(again){ try{ again.focus(); again.setSelectionRange(again.value.length,again.value.length) }catch(e){} }
    });
    return i;
  }

  /* ---------- the SVGs, for a keyboard ---------- */
  function buildSvgAlt(host,label,items,pick,labelFn){
    if(!host) return;
    host.innerHTML="";
    if(!items||!items.length) return;
    host.appendChild(el("span","altlabel",label));
    items.forEach(function(it){
      var b=el("button","",labelFn(it));
      b.type="button";
      b.onclick=function(){ pick(it) };
      host.appendChild(b);
    });
  }

  /* ---------- the shortcuts people cannot otherwise discover ---------- */
  var helpReturn=null;
  function openHelp(){
    helpReturn=document.activeElement;
    $("#helpwrap").hidden=false;
    try{ $("#helpbox").focus() }catch(e){}
  }
  function closeHelp(){
    $("#helpwrap").hidden=true;
    if(helpReturn && helpReturn.focus) try{ helpReturn.focus() }catch(e){}
  }
  function focusSearch(){
    var q=$("#q");
    closeRail();
    try{ q.focus(); q.select() }catch(e){}
  }

  /* ---------- wiring ---------- */
  $("#railtoggle").addEventListener("click",function(){
    document.body.classList.contains("railopen")?closeRail():openRail();
  });
  $("#railclose").addEventListener("click",closeRail);
  $("#railscrim").addEventListener("click",closeRail);
  $("#sheetscrim").addEventListener("click",function(){
    state.sel=null; record(); renderDetail(); render();
  });
  $("#sheetclose").addEventListener("click",function(){
    state.sel=null; record(); renderDetail(); render();
  });
  $("#helpbtn").addEventListener("click",openHelp);
  $("#helpclose").addEventListener("click",closeHelp);
  $("#helpwrap").addEventListener("click",function(e){ if(e.target===$("#helpwrap")) closeHelp() });
  $("#surprise").addEventListener("click",surprise);
  $("#copybtn").addEventListener("click",copyLink);
  $("#exportbtn").addEventListener("click",exportCSV);
  $("#atlasexpand").addEventListener("click",toggleFocusMode);
  $("#graphexpand").addEventListener("click",toggleFocusMode);
  addEventListener("resize",function(){ syncTabFade(); syncSheet() });
  if(SHEETMQ && SHEETMQ.addEventListener) SHEETMQ.addEventListener("change",syncSheet);
  syncTabFade(); syncExport();

  /* ---------- capabilities ---------- */
  function showOtherHome(inClaude){
    if(!inClaude){
      /* the tab, its count, and the line in the help dialog that promises a
         key for it — all three or none, or the page contradicts itself */
      var ft=$("#tab-flags"); if(ft) ft.hidden=true;
      var hk=$("#helpkeys"); if(hk) hk.textContent="Browse, Map, Atlas, Pokémon";
      var hd=$("#helpnum2"); if(hd) hd.textContent="4";
    }
    var a=$("#otherhome"); if(!a) return;
    a.href      = inClaude ? SITE_URL : ARTIFACT_URL;
    a.textContent = inClaude ? "public version ↗" : "flag a correction ↗";
    a.title     = inClaude
      ? "The same map on GitHub Pages — no account, nothing to sign in to, "
        +"and a link you can send to anyone"
      : "The same map as a Claude artifact, which is the copy with somewhere "
        +"to save a flag";
    a.target="_blank"; a.rel="noopener";
    a.hidden=false;
  }
  if(window.claude && window.claude.use){
    showOtherHome(true);
    window.claude.use("user").then(function(u){
      userNS=u; if(!u) return;
      try{ canWrite = u.can ? u.can("data.write") : null }catch(e){}
      if(canWrite && typeof canWrite.then==="function") canWrite.then(function(v){canWrite=v});
      if(u.id) u.id().then(function(i){viewerId=i}).catch(function(){});
    }).catch(function(){});

    window.claude.use("db").then(function(db){
      dbNS=db;
      if(!db){ flagsNote="Sign in to record flags on this page."; flagsReady=true; if(state.tab==="flags") render(); return; }
      var timer=setTimeout(function(){
        if(!flagsReady){ flagsNote="Saved flags are taking a while to load; they may be out of date."; if(state.tab==="flags") render() }
      },10000);
      db.collection("corrections").orderBy("created","desc").limit(300).onSnapshot(function(snap){
        if(!snap.metadata.fromCache){ clearTimeout(timer); flagsReady=true; flagsNote="" }
        flags=snap.docs.map(function(doc){ return {id:doc.id,d:doc.data()||{}} });
        buildFlagIndex();
        var openN=flags.filter(function(f){return !settled(f)}).length;
        $("#flagcount").textContent=openN?"("+openN+")":"";
        if(state.tab==="flags") render();
        else if(state.tab==="map" && D3 && D) drawGraph();
        else if(state.tab==="atlas" && WORLD) drawAtlas();
        if(state.sel) redrawHost();
      },function(){
        clearTimeout(timer); flagsReady=true;
        flagsNote="Flags can't be loaded in this view.";
        if(state.tab==="flags") render();
      });
    }).catch(function(){});
  } else {
    /* The page runs in two places now: inside the Claude artifact, where the
       flag store exists, and on the static site, where it cannot. Everything
       else works identically, so say what is missing and nothing more — the
       old wording called this a preview, which stopped being true the moment
       the site went up. */
    showOtherHome(false);
    flagsNote="Flagging works on the Claude version of this page, which has somewhere "
             +"to save a flag — the link is up in the header. Everything else here "
             +"is the same.";
  }
})();
