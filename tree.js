"use strict";
const $ = (s) => document.querySelector(s),
  stage = $("main"),
  dlg = $("dialog"),
  pop = $("#pop"),
  panel = $("#panel"),
  viewer = $("#viewer"),
  esc = (x) =>
    String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"),
  uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join(""),
  list = (o) => Object.values(o),
  icon = (n, s = 17) =>
    n
      ? '<svg width="' +
        s +
        '" height="' +
        s +
        '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        icons[n] +
        "</svg>"
      : "",
  b = (act, label = "", ic = "", cls = "", tip = "") =>
    '<button type="button" class="' +
    cls +
    '" data-act="' +
    act +
    '" ' +
    (tip ? 'title="' + esc(tip) + '" aria-label="' + esc(tip) + '"' : "") +
    ">" +
    icon(ic) +
    label +
    "</button>",
  round = (act, ic, tip) => b(act, "", ic, "round sm", tip),
  closeBtn = (a) => round(a, "X", "Закрыть"),
  btn = (a, t, i, p = false) => b(a, t, i, "btn" + (p ? " primary" : "")),
  wrap = (c, s) => '<div class="' + c + '">' + s + "</div>",
  line = (s) => wrap("line", s),
  spread = (...s) => wrap("spread", s.join("")),
  stack = (s) => wrap("stack", s),
  heading = (t) => "<h2>" + esc(t) + "</h2>",
  sub = (t) => "<small>" + esc(t) + "</small>",
  para = (t) => "<p>" + esc(t) + "</p>",
  tab = (opts, idx, act, cls = "tabs") =>
    wrap(
      cls,
      opts
        .map((t, i) => b(act + ":" + i, t, "", idx == i ? "active" : ""))
        .join(""),
    ),
  low = (x) =>
    String(x || "")
      .toLowerCase()
      .replaceAll("ё", "е")
      .trim();
let data, memberId, focusId, depth=5, owner=false,
  mode = 2,
  gal = 0,
  chrono = 0,
  personId,
  personTab = 0,
  zoom = 1,
  pan = [0, 0],
  surface,
  fit,
  timer,
  docId,
  placeKey,
  view = "tree",
  memOnly = false;
const person = (id) => data.people[id],
  named = (id) => person(id)?.name,
  people = () => list(data.people).filter((p) => p.name),
  name = (id) => esc(named(id)),
  initials = (p) =>
    esc(
      p.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0])
        .join("")
        .toUpperCase(),
    ),
  avatar = (p, s = 42) =>
    '<span class="avatar" style="--s:' +
    s +
    'px">' +
    (hasPortrait(p) ? '<svg width="'+s+'" height="'+s+'" aria-hidden="true">'+portraitImage(p,s/2,s/2,s)+'</svg>' : initials(p)) +
    "</span>",
  yr = (x) => x?.match(/\d{4}/)?.[0] || "",
  markedYear = (date, provisional) => provisional==="approx" && yr(date)
    ? "≈"+yr(date) : yr(date) + (provisional && yr(date) ? "?" : ""),
  years = (p) => [markedYear(p.birth, p.birthUncertain), yr(p.death)].filter(Boolean).join(" – "),
  home = () => person(focusId),
  docs = (id) => list(data.docs).filter((d) => !id || d.ids.includes(id));
// Display a detail of a linked print without changing the archived image.
function portraitSource(p) {
  const d=data.docs[p.portraitDoc];
  return p.photo || (d?.ids?.includes(p.id) && !isPDF(d) && d.src);
}
function hasPortrait(p) { return !!portraitSource(p); }
let assetUrl = src => src;
function portraitImage(p,x,y,size) {
  const src=assetUrl(portraitSource(p));
  const [left,top,width,w,h]=(p.photo?"":p.portraitBox||"").split(" ").map(Number);
  const box=width>0 && w>0 && h>0 && [left,top,width,w,h].every(Number.isFinite)
    ? ' viewBox="'+[left,top,width,width].join(" ")+'"' : "";
  const dim=box?'width="'+w+'" height="'+h+'"':'width="100%" height="100%"';
  return '<svg x="'+(x-size/2)+'" y="'+(y-size/2)+'" width="'+size+'" height="'+size+'"'+box+' overflow="hidden" pointer-events="none"><image '+dim+' href="'+src+'" preserveAspectRatio="xMidYMid slice"/></svg>';
}
function areSiblings(a,b) {
  return a.id!==b.id && (a.sibling===b.id || b.sibling===a.id ||
    (a.f && a.f===b.f) || (a.m && a.m===b.m));
}
function toast(msg) {
  clearTimeout(timer);
  $("#toast").textContent = msg;
  $("#toast").className = "on";
  timer = setTimeout(() => ($("#toast").className = ""), 4000);
}
function download(blob, file) {
  let a = document.createElement("a");
  a.download = file;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function showDialog(title, html) {
  dlg.innerHTML =
    wrap("sticky spread", heading(title) + closeBtn("cancel")) +
    wrap("pad", html);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
function menu(el, html) {
  pop.innerHTML = html;
  pop.hidden = false;
  let r = el.getBoundingClientRect();
  pop.style.left =
    Math.max(6, Math.min(innerWidth - pop.offsetWidth - 6, r.x)) + "px";
  pop.style.top =
    Math.max(
      6,
      r.top > innerHeight / 2 ? r.top - pop.offsetHeight - 9 : r.bottom + 9,
    ) + "px";
}
function oak() {
  let s = "",
    seed = 1,
    rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function branch(x, y, a, l, n) {
    let X = x + Math.sin(a) * l,
      Y = y - Math.cos(a) * l;
    s +=
      '<path d="M' +
      x +
      " " +
      y +
      " Q" +
      (x + Math.sin(a) * l * 0.24) +
      " " +
      (y - Math.cos(a) * l * 0.66) +
      " " +
      X +
      " " +
      Y +
      '" fill="none" stroke="currentColor" stroke-width="' +
      (0.16 * n * n + 0.8) +
      '"/>';
    if (n)
      for (let k of [-1, 0, 1])
        branch(
          X,
          Y,
          a + k * (0.48 + rnd() * 0.41),
          l * (0.6 + rnd() * 0.26),
          n - 1,
        );
    else
      s +=
        '<ellipse cx="' +
        X +
        '" cy="' +
        Y +
        '" rx="2.1" ry="3.9" transform="rotate(' +
        a * 57 +
        " " +
        X +
        " " +
        Y +
        ')" fill="currentColor"/>';
  }
  branch(50, 91, 0, 24, 5);
  return (
    '<svg viewBox="0 0 100 100" width="31" height="31">' +
    s +
    '<path d="M32 95 Q51 91 50 77 Q51 91 68 95Z" fill="currentColor"/></svg>'
  );
}
let logo = oak();
const pages = {
    tree: ["Древо", "Network"],
    archive: ["Архив", "Images"],
    time: ["Хроника", "History"],
    map: ["Места", "MapPin"],
    book: ["Книга", "BookOpen"],
  },
  zbar = () =>
    wrap(
      "pill zoom",
      b("minus", "", "Minus", "", "Уменьшить") +
        b("reset", "100%", "", "percent", "Вернуть масштаб") +
        b("plus", "", "Plus", "", "Увеличить"),
    ),
  plural = (n, t) =>
    n % 10 == 1 && n % 100 != 11
      ? t[0]
      : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)
        ? t[1]
        : t[2],
  gen = (n) => n + " " + plural(n, ["поколение", "поколения", "поколений"]);
function chrome() {
  $("header").innerHTML =
    b(
      "file",
      logo + "Родословная" + icon("ChevronDown", 14),
      "",
      "brand pill",
    ) +
    (view == "tree"
      ? wrap("segment tree-switch",
          b("whole","Общее древо","Users",mode===2?"active":"")+
          b("double","Личный веер","Network",mode===0?"active":"","Двойной веер"))
      : view == "archive"
      ? tab(["Галерея", "Список"], gal, "gal", "segment")
      : view == "time"
        ? tab(["Все события", "Истории"], chrono, "chrono", "segment")
        : "") +
    wrap(
      "line actions",
      b("person:"+memberId,avatar(person(memberId),29)+"<span>Моя карточка</span>","","pill my-card","Моя карточка") + b(
        "search",
        "<span>Поиск</span><kbd>Ctrl K</kbd>",
        "Search",
        "pill",
        "Поиск",
      ) + b("add", icon("Plus", 21), "", "round primary", "Добавить"),
    );
  $("footer").innerHTML =
    "<nav>" +
    Object.entries(pages)
      .map(([v, [t, i]]) =>
        b("view:" + v, "<span>" + t + "</span>", i, v == view ? "active" : ""),
      )
      .join("") +
    "</nav>" +
    wrap(
      "tools",
      (view == "tree"
        ? (focusId != memberId
            ? b("center:"+memberId, "", "Home", "round", "К началу")
            : "") +
          (mode === 0
            ? b("scope", (directOnly ? "Прямая линия" : "Вся семья · "+people().length)+icon("ChevronDown",14),"Layers","pill","Какие ветви показать")
            : mode === 2 ? b("overview","Все ветви","","pill see-all") : mode === 3 ? b(
                "depth",
                gen(depth) + icon("ChevronDown", 14),
                "Layers",
                "pill",
              ) : "") +
          b(
            "mode",
            "<span>" +
              (mode === 2 ? "Пять поколений" : mode === 1 ? "Список" : mode === 3 ? "Веер предков" : "Двойной веер") +
              "</span>" +
              icon("ChevronDown", 14),
            mode === 1 ? "List" : "Network",
            "pill",
            "Вид древа",
          )
        : "") +
        (view == "book"
          ? btn("print", "Печать / PDF", "Printer")
          : view == "archive"
            ? btn("doc", "Добавить файл", "Upload")
            : view == "time"
              ? btn("event", "Добавить событие", "CalendarPlus")
              : view == "map" || mode !== 1
                ? zbar()
                : "") +
        b(
          "full",
          "",
          document.fullscreenElement ? "Minimize" : "Maximize",
          "round",
          "На весь экран",
        ),
    );
}
function render(reset = true) {
  if (reset) {
    pan = [0, 0];
    zoom = 1;
    stage.scrollTop = 0;
  }
  chrome();
  surface = null;
  stage.innerHTML = "";
  ({ tree: tree, archive: archive, time: timeline, map: mapView, book: book })[
    view
  ]();
  position(reset);
}
function go(v) {
  hidePanel();
  viewer.hidden = true;
  view = v;
  render();
}
function position(reset = false) {
  let percent = $(".percent");
  if (percent) percent.textContent = Math.round(zoom * 100) + "%";
  if (!surface) return;
  let quick = $(".quick");
  if (quick)
    quick.hidden = zoom !== 1 || Math.abs(pan[1]) > 20 || Math.abs(pan[0]) > 20;
  if (view == "map") {
    drawMap();
    return;
  }
  let w = surface.clientWidth,
    h = surface.clientHeight,
    small = w < 800,
    t = small ? 118 : 82,
    bot = small ? (w < 580 && h > 650 ? 219 : 150) : 86,
    s = (fit = Math.max(0.12, Math.min((w - 26) / 1150, (h - t - bot) / 765)));
  if(mode===0)return positionDoubleFan(w,h);
  if (mode === 2) {
    const diagram = $("#diagram");
    t = small ? 124 : 82;
    bot = small ? 136 : 90;
    fit = Math.max(.03, Math.min((w - 30) / diagram.dataset.w,(h-t-bot) / diagram.dataset.h));
    if(reset || (diagram.compact!==undefined && diagram.compact!==small)){
      zoom=1;
      pan=[0,0];
      if(small)zoomToMember(diagram,w,h-t-bot);
    }
    diagram.compact=small;
    percent.textContent=Math.round(zoom*100)+"%";
    $(".see-all").textContent=zoom<=1.01?"К себе":"Все ветви";
    diagram.style.transform = "translate("+(w/2+pan[0])+"px,"+((h+t-bot)/2+pan[1])+"px) scale("+fit*zoom+")";
    return;
  }
  const hub = $("#diagram").hasAttribute("data-hub");
  if (hub) {
    bot = w<580 && h>650 ? 286 : bot;
    s = fit = Math.max(.08, Math.min((w-30)/1290, (h-t-bot)/806));
  }
  $("#diagram").style.transform =
    "translate(" +
    (w / 2 + pan[0]) +
    "px," +
    ((h + t - bot) / 2 + s * (hub ? 237 : 193) + pan[1]) +
    "px) scale(" +
    s * zoom +
    ")";
}
function scale(k, x = innerWidth / 2, y = innerHeight / 2) {
  let old = zoom;
  zoom = Math.min(view == "map" ? 150 : 14, Math.max(0.35, zoom * k));
  let center = view == "tree" ? $("#diagram").getBoundingClientRect() : null;
  let cx = center ? center.x + center.width / 2 : innerWidth / 2,
    cy = center ? center.y + center.height / 2 : innerHeight / 2;
  pan[0] += (x - cx) * (1 - zoom / old);
  pan[1] += (y - cy) * (1 - zoom / old);
  position();
}
let moved = false;
function drag(el, shift, magnify, click = () => {}) {
  let pts = new Map(),
    dist = () => {
      let [a, b] = pts.values();
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
  el.onwheel = (e) => {
    e.preventDefault();
    magnify(Math.exp(-e.deltaY * 0.0017), e.clientX, e.clientY);
  };
  el.onpointerdown = (e) => {
    if (e.button) return;
    pts.set(e.pointerId, e);
    if (pts.size == 1) moved = false;
    e.target.setPointerCapture(e.pointerId);
  };
  el.onpointermove = (e) => {
    let p = pts.get(e.pointerId);
    if (!p) return;
    let dx = e.x - p.x,
      dy = e.y - p.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    let d = pts.size == 2 ? dist() : 0;
    pts.set(e.pointerId, e);
    if (d) magnify(dist() / d, (e.x + p.x) / 2, (e.y + p.y) / 2);
    else shift(dx, dy);
  };
  el.onpointercancel = el.onlostpointercapture = (e) => pts.delete(e.pointerId);
  el.onpointerup = (e) => {
    pts.delete(e.pointerId);
    if (!moved) click(e);
  };
}
function interactive() {
  surface = $("#surface");
  drag(
    surface,
    (x, y) => {
      pan[0] += x;
      pan[1] += y;
      position();
    },
    scale,
    (e) => {
      if (view == "map") hit(e);
    },
  );
}
const polar = (r, a) => [
    r * Math.sin((a * Math.PI) / 180),
    -r * Math.cos((a * Math.PI) / 180),
  ],
  arc = (r, a, c) =>
    "M" + polar(r, a) + " A" + r + " " + r + " 0 "+(c-a>180?1:0)+" 1 " + polar(r, c),
  sector = (r, R, a, c) =>
    arc(R, a, c) +
    " L" +
    polar(r, c) +
    " A" +
    r +
    " " +
    r +
    " 0 "+(c-a>180?1:0)+" 0 " +
    polar(r, a) +
    " Z",
  labelPath = (path) => {
    let m = path.endsWith("f");
    return path.length <= 2
      ? path.length == 1
        ? m
          ? "Отец"
          : "Мать"
        : m
          ? "Дедушка"
          : "Бабушка"
      : (path.length <= 4
          ? "Пра".toLowerCase().repeat(path.length - 2) +
            (m ? "дедушка" : "бабушка")
          : m
            ? "Предок ♂"
            : "Предок ♀"
        ).replace(/^./, (x) => x.toUpperCase());
  },
  walk = (path) => [...path].reduce((p, k) => person(p?.[k]), home()),
  branchText = (path) =>
    [...path].map((k) => (k == "f" ? "Отец" : "Мать")).join(" → "),
  txt = (x, y, n, t, extra = "") =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    n +
    '" ' +
    extra +
    ">" +
    esc(t) +
    "</text>",
  cell = (a, t) =>
    '<g class="cell" tabindex="0" role="button" aria-label="' +
    esc(t) +
    '" data-act="' +
    a +
    '"><title>' +
    esc(t) +
    "</title>";
// Each family occupies one angular interval. Divide it between siblings
// for this ring only, then draw their parents once over the whole interval.
function fanLayout() {
  const members=people(), used=new Set(), levels=Array.from({length:depth},()=>[]);
  function build(path) {
    const p=walk(path), group=p?[p]:[];
    if (p) used.add(p.id);
    if (p) {
      for (const q of members) {
        if (used.has(q.id)) continue;
        if (areSiblings(p,q)) {
          group.push(q);
          used.add(q.id);
        }
      }
    }
    const parents=path.length+1<depth?[build(path+"f"),build(path+"m")]:[];
    const extra=parents.reduce((sum,n)=>sum+n.weight-1,0);
    // Reserve the outer side of a grandparent's sector for a sibling with children.
    const cousins=path.length===2 && group.length===2
      ? members.filter(q=>!used.has(q.id) && [q.f,q.m].includes(group[1].id)) : [];
    const portraitSpace=group.length===1 && hasPortrait(p)
      ? path.length===3 ? .22 : path.length===2 ? Math.max(0,.4-.36*extra) : 0
      : 0;
    const weight=cousins.length ? 1.48+.36*extra : 1+Math.max(0,group.length-1)*.72+.36*extra+portraitSpace;
    return {path,p,group,parents,cousins,weight};
  }
  function place(node,a,c) {
    const {path,group,parents}=node, d=path.length;
    const count=Math.max(1,group.length);
    const split=parents.length ? a+(c-a)*(d===0 ? .5 : parents[0].weight/(parents[0].weight+parents[1].weight)) : a;
    const start=a, end=c;
    if(d===1 && parents.length) {
      const left=path==="f", branch=parents[left?0:1];
      const kids=branch.cousins.filter(q=>!used.has(q.id));
      const width=(left?split-a:c-split)/2;
      const from=left?a:c-width;
      kids.forEach((q,i)=>{
        used.add(q.id);
        levels[d].push({path:branch.path,p:q,a:from+width*i/kids.length,c:from+width*(i+1)/kids.length,
          count:kids.length,side:true,index:i,via:branch.group[1]});
      });
      if(kids.length) {if(left) a+=width; else c-=width;}
    }
    const order=Array.from({length:count},(_,i)=>i);
    if (node.cousins.length && path[0]==="f") order.reverse();
    const largeGroup=d>=2 && count>=4;
    if (largeGroup && group.every(p=>p.birth))
      order.sort((i,j)=>dateText(group[i].birth).localeCompare(dateText(group[j].birth)));
    const weights=order.map(idx=>largeGroup && hasPortrait(group[idx]) ? 1.15 : 1);
    const unit=(c-a)/weights.reduce((sum,w)=>sum+w,0);
    let from=a;
    for(let i=0;i<count;i++){
      const idx=order[i], to=i+1===count ? c : from+unit*weights[i];
      levels[d].push({path,p:group[idx],a:from,c:to,
        count,side:idx>0,index:idx});
      from=to;
    }
    if (!parents.length) return;
    place(parents[0],start,split);
    place(parents[1],split,end);
  }
  place(build(""),-104,104);
  return levels;
}
function fanLabel(p,sz,space,available,portrait=false,rotation=0) {
  const dates=years(p), words=p.name.trim().split(/\s+/);
  const lines=words.length>3?[words[0],words[1],words.slice(2).join(" ")]:words;
  if (dates) lines.push(dates);
  // Fit the portrait and all lines in one block, even in narrow sibling sectors.
  const diameter=portrait?Math.min(32,space*.85,available*.48,available*2.35/(lines.length+2.6)):0;
  const reserved=diameter?diameter+Math.min(4,diameter*.16):0;
  const pitch=Math.min(sz*1.1,(available-reserved)/lines.length);
  const n=Math.min(sz,pitch*.96);
  let html="";
  if(portrait) {
    html+=fanPortrait(p,0,-(pitch*lines.length+reserved-diameter)/2,diameter,rotation);
  }
  for(const [i,t] of lines.entries()) {
    const f=Math.min(t===dates?n*.8:n,space/(t.length*.59));
    html+=txt(0,reserved/2+(i-(lines.length-1)/2)*pitch+f*.32,f,t,t===dates?'opacity=".8"':'');
  }
  return html;
}
function fanHub(group,r) {
  let html="";
  for(const {p,a,c,index,count} of group) {
    const mid=(a+c)/2, two=count===2;
    const [x,y]=two?[(index?1:-1)*r*.45,-r*.30]:polar(r*.64,mid);
    const color=index?"#e1eadc":"#345647";
    const initialsY=-r*.415;
    html+=cell("person:"+p.id,p.name+" · "+relative(p,home()))+
      '<g data-generation="0" data-group="self"><path class="tile" d="'+arc(r,a,c)+' L0 0 Z" fill="'+color+'" stroke="#fcfaf5" stroke-width="2.3"/>'+
      '<g transform="translate('+x+' '+y+') rotate('+(two?0:mid)+')" fill="'+(index?'#2e5042':'#fffaf0')+'">';
    if(two) {
      html+='<circle cy="'+initialsY+'" r="20" fill="'+(index?'#f8f6ea':'#426356')+'" stroke="'+(index?'#bacbb6':'#bfae86')+'"/>'+
        (hasPortrait(p)?'<clipPath id="hub-'+index+'"><circle cy="'+initialsY+'" r="19"/></clipPath><g clip-path="url(#hub-'+index+')">'+portraitImage(p,0,initialsY,38)+'</g>':
         txt(0,initialsY+6,19,initials(p),'font-style="italic"'))+
        fanLabel(p,17,112,76);
    } else html+=fanLabel(p,15,r*1.42/count,84);
    html+="</g></g></g>";
  }
  return html;
}

function tree() {
  if (mode === 0) return doubleFan();
  if (mode === 2) return wholeFamily();
  if (mode === 1) {
    stage.innerHTML =
      '<div class="content narrow"><h1>Семья · ' +
      people().length +
      "</h1>" +
      people()
        .sort((a, b) => a.name.localeCompare(b.name, "ru"))
        .map((p) => personRow(p))
        .join("") +
      "</div>";
    return;
  }
  let style = ["#d7bc91", "#a5c4a0", "#9ebdd0", "#d3a29a"],
    ink = ["#63482b", "#35543b", "#304f63", "#71443d"],
    s = '<defs><clipPath id="crop"><circle r="47"/></clipPath></defs>',
    levels=fanLayout(),
    hub=levels[0].length===2,
    r=hub?148:87,
    step=(hub?448:428)/(depth-1),
    edge=r+step*(depth-1);
  if(hub) s+=fanHub(levels[0],r);
  for (let d=1;d<depth;d++) {
    const R=r+step;
    for (const {path,p,a,c,count,side,via} of levels[d]) {
      const N=208/(c-a),
        mid=(a+c)/2,
        k=parseInt(path.slice(0,2).replaceAll("f","0").replaceAll("m","1"),2),
        j=path==="m"?1:0,
        col = d == 1 && !via ? (j ? "#87acbd" : "#91b299") : style[k],
        color = d == 1 && !via ? (j ? "#233f50" : "#233e31") : ink[k],
        rad = (r + R) / 2 - (p?.name && d <= 2 && count === 1 ? 3 : 0),
        sz = Math.min(
          (innerWidth < 580 && depth <= 3
            ? [0, 40, 34]
            : [0, 24, 19, 17, 14, 12, 10, 8, 7])[d],
          step * 0.22,
          (rad * 3.1) / N,
        ),
        [x, y] = polar(rad, mid),
        photo=!!p?.name && hasPortrait(p),
        parentPortrait=photo && count===1 && !via && (d===1 && c-a>=65 || d===2 && c-a>=36),
        // In a tall wedge stack the portrait towards the outside of the fan.
        arcWidth=r*(c-a)*Math.PI/180,
        stacked=photo && d>=3 && arcWidth<step*.85 && Math.abs(mid)<70 && p.name.includes(" "),
        rot = stacked ? mid : count===2 && d===4 && c-a>=12 && depth===5 && Math.abs(mid)<30 ? 0 :
          (count>1 || (d >= 3 && (p?.name ? depth>5 || (d>3 && c-a<20) || (d===3 && c-a<18 && hasPortrait(p)) : d===3 && c-a<20)))
            ? mid + (mid < 0 ? 90 : -90)
            : 0;
      s +=
        cell(
          p?.name ? "person:" + p.id : "slot:" + path,
          via ? p.name+" · "+via.name : side ? p.name+" · "+relative(p,walk(path))+" · "+walk(path).name : p?.name || "Добавить · " + branchText(path),
        ) +
        '<path class="tile" d="' +
        sector(r, R, a, c) +
        '" data-generation="'+d+'" data-group="'+path+'" data-start="'+a+'" data-end="'+c+
        '" stroke="#fcfaf5" stroke-width="' +
        (d < 6 ? 2.3 : 1) +
        '" fill="' +
        col +
        '" fill-opacity="' +
        (p?.name ? (side ? .73 : .95) : 0.91 - (d - 1) * 0.14) +
        '"/><g transform="translate(' +
        x +
        " " +
        y +
        ") rotate(" +
        rot +
        ')" fill="' +
        color +
        '">';
      if (via && !photo && / №\d+$/.test(p.name)) {
        const label=p.name.slice(0,p.name.lastIndexOf(" "));
        s+=txt(0,-2,Math.min(14,step*1.45/label.length),label)+txt(0,12,12,p.name.split(" ").at(-1));
      } else if (p?.name && (via || count>1 || (d>=3 && depth<=5) || (photo && !parentPortrait))) {
        const radial=rot!==0 && !stacked;
        const height=radial?Math.max(1,Math.min(96,(d===2 && count>=3 ? rad-12 : r)*(c-a)*Math.PI/180-6)):step*.82;
        const space=radial?step*.88:Math.min(step*1.1,arcWidth*(stacked ? .92 : .81));
        if (photo && radial && (d===2 && count>=3 || height<step*.4)) {
          const size=Math.min(step*.26,height*.65,32), cx=-step*.45+size/2;
          s+=fanPortrait(p,cx,0,size,rot);
          s+='<g transform="translate('+(size/2+2)+' 0)">'+fanLabel(p,16,step*.91-size-4,height)+'</g>';
        } else s+=fanLabel(p,16,space,height,photo,rot);
      } else if (p?.name) {
        if (parentPortrait) {
          const dir=mid<0?1:-1, span=c-a;
          const [px,py]=polar(rad,mid+dir*span*.265);
          const [tx,ty]=polar(rad,mid-dir*span*.14);
          const size=Math.min(step*.51,rad*span*.0037,76);
          const id="fanphoto-"+p.id;
          s+='<g transform="translate('+(px-x)+' '+(py-y)+')"><circle r="'+(size/2+1.5)+'" fill="#fcfaf5"/><clipPath id="'+id+'"><circle r="'+size/2+'"/></clipPath><g clip-path="url(#'+id+')">'+portraitImage(p,0,0,size)+'</g></g>';
          s+='<g transform="translate('+(tx-x)+' '+(ty-y)+')">';
        }
        let words = p.name.split(" "),
          dates = years(p),
          lines =
            words.length === 3 && d < 5
              ? words
              : words.length > 1 && d < 5
                ? [words.shift(), words.join(" ")]
                : [p.name];
        if (dates && d < 5) lines.push(dates);
        let lineHeight = Math.min(
          sz,
          (step * (d<=2 ? 0.625 : 0.72)) / lines.length,
          (rad * 2.9) / N / lines.length,
        );
        lines.forEach((v, i) => {
          let w = d >= 3 ? step * 0.86 : Math.min(step * 0.83, (rad * 2.7) / N),
            f = Math.min(
              v == dates ? lineHeight * 0.78 : lineHeight,
              w / (v.length * 0.62),
            );
          s += txt(
            0,
            (i - (lines.length - 1) / 2) * lineHeight * 1.08 +
              f * 0.3,
            f,
            v,
            v == dates ? 'opacity=".78"' : "",
          );
        });
        if (parentPortrait) s+="</g>";
      } else if (d < 3) {
        let u = sz * 0.68;
        s +=
          '<circle class="add" r="' +
          u +
          '" cy="' +
          -sz * 0.63 +
          '" fill="#ffffff85"/>' +
          txt(0, -sz * 0.63 + u * 0.44, u * 1.6, "+", 'font-family="Arial"') +
          txt(0, sz * 1.05, sz, labelPath(path));
      } else {
        let t = labelPath(path),
          show = d == 3 && step > 90,
          pr = show ? 10 : Math.min(11, (rad * 1.22) / N),
          px = 0;
        s +=
          '<circle class="add" cy="' +
          (show ? -12 : 0) +
          '" cx="' +
          px +
          '" r="' +
          pr +
          '" fill="#ffffff85"/>' +
          txt(
            px,
            pr * 0.47 - (show ? 12 : 0),
            pr * 1.6,
            "+",
            'font-family="Arial" transform="rotate(' +
              -rot +
              " 0 " +
              (show ? -12 : 0) +
              ')"',
          );
        if (show) s += txt(0, 14, 14, t);
      }
      s += "</g></g>";
    }
    r = R;
  }
  for (let j of [-1, 1]) {
    let a=j*52-51,
      c=j*52+51,
      key = "line" + (j + 1);
    s +=
      '<path id="' +
      key +
      '" d="' +
      arc(edge+32, a, c) +
      '" fill="none"/><text font-size="12" font-family="Segoe UI,Arial" letter-spacing="3.6" fill="#717567"><textPath href="#' +
      key +
      '" startOffset="50%">' +
      (j < 0 ? "ЛИНИЯ ОТЦА" : "ЛИНИЯ МАТЕРИ") +
      "</textPath></text>";
    const segment=(c-a)/2-11;
    for (let k of [a, c - segment])
      s +=
        '<path d="' + arc(edge+36, k, k + segment) + '" stroke="#c7c7b9" fill="none"/>';
  }
  let p = home();
  if (!hub) s +=
    cell("person:" + p.id, p.name) +
    '<circle r="54" class="tile" fill="#fffdf7" stroke="#c4b695"/><circle r="48" fill="#345647"/>' +
    (hasPortrait(p)
      ? '<g clip-path="url(#crop)">'+portraitImage(p,0,0,94)+'</g>'
      : txt(0, 15, 46, initials(p), 'fill="#f7edcf" font-style="italic"')) +
    txt(
      0,
      95,
      Math.min(innerWidth < 580 ? 46 : 30, 540 / p.name.length),
      p.name,
    ) +
    txt(
      0,
      innerWidth < 580 ? 135 : 120,
      innerWidth < 580 ? 26 : 14,
      p.id == memberId
        ? ["Это вы", years(p)].filter(Boolean).join(" · ")
        : years(p),
      'fill="#787b70" font-family="Segoe UI,Arial"',
    ) +
    "</g>";
  if(levels[0].length>2) s+=cell("siblings:"+p.id,"Братья и сёстры")+
    '<rect x="-108" y="146" width="216" height="34" rx="17" fill="#e1eadc"/>'+
    txt(0,168,16,"Братья и сёстры · "+(levels[0].length-1),'fill="#345647"')+"</g>";
  stage.innerHTML =
    '<div id="surface"><svg width="2" height="2" x="-1" y="-1" viewBox="-1 -1 2 2" id="diagram" '+(hub?'data-hub ':'')+'text-anchor="middle" font-family="Georgia,serif" fill="#29332b">' +
    s +
    "</svg></div>" +
    wrap(
      "quick",
      b(
        "person:" + p.id,
        avatar(p, 44) + wrap("flex", esc(p.name)) + icon("ChevronRight"),
        "",
        "row",
      ) +
        two(
          ["f", "m"]
            .map((k) =>
              btn(
                named(p[k]) ? "person:" + p[k] : "slot:" + k,
                named(p[k]) ? esc(named(p[k])) : labelPath(k),
                named(p[k]) ? "UserRound" : "Plus",
              ),
            )
            .join(""),
        ),
    );
  interactive();
}

const field = (t, k, val = "", ph = "", req = false, attrs = "") =>
    "<label>" +
    esc(t) +
    '<input name="' +
    k +
    '" placeholder="' +
    esc(ph) +
    '" value="' +
    esc(val) +
    '" ' +
    (req ? "required" : "") +
    " " +
    attrs +
    "></label>",
  area = (t, k, v = "", ph = "") =>
    "<label>" +
    esc(t) +
    '<textarea name="' +
    k +
    '" placeholder="' +
    esc(ph) +
    '">' +
    esc(v) +
    "</textarea></label>",
  opt = (id, t, sel) =>
    '<option value="' +
    esc(id) +
    '" ' +
    (sel ? "selected" : "") +
    ">" +
    esc(t) +
    "</option>",
  sel = (t, k, html) =>
    "<label>" + esc(t) + '<select name="' + k + '">' + html + "</select></label>",
  options = (id, except = []) =>
    people()
      .filter((p) => !except.includes(p.id))
      .map((p) => opt(p.id, p.name, p.id == id))
      .join(""),
  two = (s) => wrap("two", s),
  section = (t, a = "") =>
    wrap("section spread", "<h3>" + esc(t) + "</h3>" + a),
  fileField = (t, accept) =>
    "<label>" +
    t +
    '<input type="file" name="file" accept="' +
    accept +
    '"></label>',
  check = (k, t) =>
    '<label class="line"><input type="checkbox" name="' +
    k +
    '">' +
    esc(t) +
    "</label>",
  formats = "image/jpeg,image/png,image/webp,image/gif",
  dateField = (t, k, v) =>
    field(
      t,
      k,
      v,
      "ГГГГ, ММ.ГГГГ или ДД.ММ.ГГГГ",
      false,
      'maxlength="10" inputmode="text"',
    ),
  dateText = (d) => (d ? d.split(".").reverse().join("-") : "9999"),
  sortDate = (a, b) => dateText(a.date).localeCompare(dateText(b.date)),
  pickPeople = (ids) =>
    '<details style="margin:15px 0" open><summary>Члены семьи</summary><div style="max-height:144px;overflow:auto">' +
    people()
      .map(
        (p) =>
          '<label class="line"><input name="ids" type="checkbox" value="' +
          p.id +
          '" ' +
          (ids.includes(p.id) ? "checked" : "") +
          ">" +
          esc(p.name) +
          "</label>",
      )
      .join("") +
    "</div></details>";
function form(title, html, save, del = "") {
  showDialog(
    title,
    "<form>" +
      html +
      '<p class="error" role="alert"></p>' +
      line(
        (del ? b(del, "", "Trash2", "round danger", "Удалить") : "") +
          '<span class="flex"></span>' +
          btn("cancel", "Отмена") +
          '<button class="btn primary" type="submit">Сохранить</button>',
      ) +
      "</form>",
  );
  let f = dlg.querySelector("form");
  f.onsubmit = async (e) => {
    e.preventDefault();
    let fd = new FormData(f),
      a = Object.fromEntries(
        [...fd].map(([k, v]) => [k, typeof v == "string" ? v.trim() : v]),
      );
    a.ids = fd.getAll("ids");
    try {
      for (let k of ["birth", "death", "date"])
        if (!a.existing && a[k] && !validDate(a[k]))
          throw Error("Введите год, месяц и год (ММ.ГГГГ) или полную дату (ДД.ММ.ГГГГ).");
      if (
        !a.existing &&
        a.birth &&
        a.death &&
        dateText(a.birth).slice(0, Math.min(a.birth.length, a.death.length)) >
          dateText(a.death)
      )
        throw Error("Проверьте даты жизни.");
      if ((!a.existing && a.name === "") || a.title === "")
        throw Error("Заполните обязательные поля.");
      f.querySelector("[type=submit]").disabled = true;
      await save(a);
      await persist();
      dlg.close();
    } catch (err) {
      f.querySelector(".error").textContent = err.message;
      f.querySelector("[type=submit]").disabled = false;
    }
  };
}
function validDate(v) {
  if (/^\d{4}$/.test(v)) return true;
  if (/^(0[1-9]|1[0-2])\.\d{4}$/.test(v)) return true;
  if (!/^\d\d\.\d\d\.\d{4}$/.test(v)) return false;
  let d = new Date(dateText(v));
  return isFinite(d) && d.toISOString().slice(0, 10) == dateText(v);
}
function readFile(f, pdf = false) {
  return new Promise((ok, no) => {
    if (
      f.size > 50 * 1024 * 1024 ||
      !(
        formats.split(",").includes(f.type) ||
        (pdf && f.type == "application/pdf")
      )
    )
      return no(Error("Выберите подходящий файл до 50 МБ."));
    let r = new FileReader();
    r.onerror = () => no(Error("Не удалось прочитать файл."));
    r.onload = () => ok(r.result);
    r.readAsDataURL(f);
  });
}
function hidePanel() {
  panel.hidden = true;
  personId = null;
  placeKey = null;
}
function roots(id) {
  let result = new Set();
  function visit(i) {
    if (!i || result.has(i)) return;
    result.add(i);
    let p = person(i);
    if (p) {
      visit(p.f);
      visit(p.m);
    }
  }
  visit(id);
  return result;
}
function relative(p, base = person(memberId)) {
  if (p.id == base.id) return p.id == memberId ? "Это вы" : "В центре древа";
  if (p.id == base.f) return "Отец";
  if (p.id == base.m) return "Мать";
  if ([p.f, p.m].includes(base.id))
    return p.sex == "f" ? "Дочь" : p.sex == "m" ? "Сын" : "Ребёнок";
  if (base.partner == p.id || p.partner == base.id) return "Партнёр";
  if (areSiblings(p,base) && p.youngerThan===base.id)
    return p.sex==="f" ? "Младшая сестра" : "Младший брат";
  if (areSiblings(p,base) && base.youngerThan===p.id)
    return p.sex==="f" ? "Старшая сестра" : "Старший брат";
  if (areSiblings(p,base))
    return p.sex == "f" ? "Сестра" : p.sex == "m" ? "Брат" : "Брат или сестра";
  let q = [[base, ""]],
    seen = new Set();
  while (q.length) {
    let [r, path] = q.shift();
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    if (path.length<=1 && [p.f,p.m].some(k=>person(k) && [r.f,r.m].some(t=>person(t) && areSiblings(person(k),person(t))))) {
      const who=p.sex==="f"?"Двоюродная сестра":"Двоюродный брат";
      return who+(path==="f"?" отца":path==="m"?" матери":"");
    }
    if (path.length>0 && path.length<=4 && areSiblings(p,r)) {
      const ancestor = r.sex==="f" ? ["","матери","бабушки","прабабушки","прапрабабушки"] :
        ["","отца","дедушки","прадедушки","прапрадедушки"];
      return (p.sex==="f"?"Сестра ":"Брат ")+ancestor[path.length];
    }
    for (let k of ["f", "m"]) {
      if (r[k] == p.id) return labelPath(path + k);
      if (person(r[k])) q.push([person(r[k]), path + k]);
    }
  }
  const level=descendantsOf(base.id).findIndex(row=>row.children.some(c=>c.id===p.id));
  if(level>0)return "Пра".repeat(Math.min(level-1,1))+"пра".repeat(Math.max(0,level-2))+
    (level===1?(p.sex==="f"?"Внучка":"Внук"):(p.sex==="f"?"внучка":"внук"));
  return "";
}
function personRow(p, desc = relative(p)) {
  return b(
    "person:" + p.id,
    avatar(p) +
      wrap(
        "flex",
        "<strong>" +
          esc(p.name) +
          "</strong><span>" +
          sub([desc, years(p)].filter(Boolean).join(" · ")) +
          "</span>",
      ) +
      icon("ChevronRight", 15),
    "",
    "row",
  );
}
function editPerson(id = "", path = "", baseId = "", relation = "") {
  let old = person(id) || {},
    base = person(baseId),
    fixed = path ? path.at(-1) : relation,
    sex = old.sex || (fixed == "f" ? "m" : fixed == "m" ? "f" : ""),
    parentChoice = (k) =>
      sel(
        k == "f" ? "Отец" : "Мать",
        k,
        opt("", "Не указано", false) +
          (old[k] && !named(old[k])
            ? opt(old[k], "Имя неизвестно", true)
            : "") +
          options(old[k], [id]),
      );
  form(
    old.name ? "Карточка" : path ? labelPath(path) : "Новый человек",
    (path ? para(home().name + " → " + branchText(path)) : "") +
      (base
        ? sel(
            "Кем приходится · " + base.name,
            "relation",
            [
              ["f", "Отец"],
              ["m", "Мать"],
              ["child", "Ребёнок"],
              ["partner", "Партнёр"],
              ["", "Без связи"],
            ]
              .filter(([k]) => !k || k == "child" || !named(base[k]))
              .map(([k, t]) => opt(k, t, k == relation))
              .join(""),
          )
        : "") +
      (path || base
        ? sel(
            "Добавить в древо",
            "existing",
            opt("", "Новая карточка", true) + options("", [baseId || focusId]),
          )
        : "") +
      '<div id="newFields">' +
      field(
        "Имя и фамилия *",
        "name",
        old.name,
        "Имя",
        true,
        'maxlength="110"',
      ) +
      two(
        sel(
          "Пол",
          "sex",
          opt("", "Не указан", !sex) +
            opt("m", "Мужской", sex == "m") +
            opt("f", "Женский", sex == "f"),
        ) + field("Фамилия при рождении", "maiden", old.maiden),
      ) +
      two(
        dateField("Рождение", "birth", old.birth) +
          dateField("Уход из жизни", "death", old.death),
      ) +
      '<label class="line"><input type="checkbox" name="birthUncertain" ' +
      (old.birthUncertain ? "checked" : "") +
      '>Дату рождения нужно уточнить</label>' +
      placeInput("Место рождения", old.place) +
      field("Страна при рождении", "country", old.country) +
      '<label class="line"><input type="checkbox" name="uncertain" ' +
      (old.uncertain ? "checked" : "") +
      ">Место рождения нужно уточнить</label>" +
      field(
        "Место ухода из жизни",
        "last",
        old.last,
        "Город",
        "",
        'list="towns"',
      ) +
      (old.name
        ? two(parentChoice("f") + parentChoice("m")) +
          sel(
            "Партнёр",
            "partner",
            opt("", "Не указан", true) + options(old.partner, [id]),
          )
        : "") +
      area("Биография", "bio", old.bio) +
      area("Заметки · видны семье", "notes", old.notes) +
      area(
        "Источники",
        "sources",
        old.sources,
        "Название | https://… (по одному на строку)",
      ) +
      fileField("Портрет", formats) +
      (hasPortrait(old) ? check("clear", "Убрать портрет") : "") +
      "</div>",
    async (a) => {
      let proposed = structuredClone(data.people),
        pid = a.existing || id || uid(),
        p = proposed[pid] || { id: pid },
        rel = a.relation ?? fixed;
      if (!a.existing) {
        p.uncertain = a.uncertain ? "yes" : "";
        p.birthUncertain = a.birth && a.birthUncertain ? (p.birthUncertain==="approx" ? "approx" : "yes") : "";
        for (let k of [
          "country",
          "sources",
          "name",
          "birth",
          "death",
          "sex",
          "maiden",
          "place",
          "last",
          "bio",
          "notes",
          "f",
          "m",
          "partner",
        ])
          if (k in a) p[k] = a[k];
        if (["f", "m"].includes(rel)) p.sex = rel == "f" ? "m" : "f";
        if (a.clear) { delete p.photo; delete p.portraitDoc; delete p.portraitBox; }
        if (a.file?.size) p.photo = await readFile(a.file);
      }
      proposed[pid] = p;
      if (path || base) {
        let target = proposed[baseId || focusId];
        for (let k of path.slice(0, -1)) {
          if (!target[k]) {
            let key = uid();
            target[k] = key;
            proposed[key] = { id: key, sex: k == "f" ? "m" : "f" };
          }
          target = proposed[target[k]];
        }
        if (rel == "child") {
          let k = target.sex == "f" ? "m" : "f";
          if (p[k] && p[k] != target.id)
            throw Error("Уже указан родитель. Измените связь в карточке.");
          p[k] = target.id;
        } else if (rel) {
          let stub = proposed[target[rel]];
          if (stub && !stub.name && stub.id != pid)
            for (let k of ["f", "m"])
              if (stub[k]) {
                if (p[k] && p[k] != stub[k])
                  throw Error("Сначала проверьте связи родителей.");
                p[k] = stub[k];
              }
          target[rel] = pid;
        }
      }
      validateLinks(proposed);
      data.people = proposed;
      render(false);
      profile(pid);
    },
    owner && old.name && id != "root" && id!=memberId ? "delete:people:" + id : "",
  );
  suggest();
  let rs = $("[name=relation]");
  if (rs) {
    rs.onchange = () => {
      $("[name=sex]").value =
        rs.value == "f" ? "m" : rs.value == "m" ? "f" : "";
    };
    rs.onchange();
  }
  let existing = $("[name=existing]");
  if (existing)
    existing.onchange = () => {
      $("#newFields").hidden = !!existing.value;
      $("[name=name]").required = !existing.value;
    };
}
function validateLinks(P) {
  let ok = new Set(),
    pending = new Set();
  function visit(p) {
    if (!p || pending.has(p.id) || (p.f && p.f == p.m) || p.partner == p.id)
      throw Error(
        "Проверьте родственные связи. Человек не может быть собственным предком или сразу обоими родителями.",
      );
    if (ok.has(p.id)) return;
    pending.add(p.id);
    for (let k of ["f", "m"]) if (p[k]) visit(P[p[k]]);
    pending.delete(p.id);
    ok.add(p.id);
  }
  list(P).forEach(visit);
}
function allEvents() {
  let arr = list(data.events);
  for (let p of people())
    for (let k of ["birth", "death"]) {
      let place = k == "birth" ? p.place : p.last;
      if (p[k] || place)
        arr.push({
          id: k + p.id,
          person: p.id,
          title: k == "birth" ? "Рождение" : "Уход из жизни",
          ids: [p.id],
          date: p[k],
          country: k == "birth" ? p.country : "",
          uncertain: k == "birth" && p.uncertain,
          birthUncertain: k == "birth" && p.birthUncertain,
          place,
        });
    }
  return arr.sort(sortDate);
}
const displayDate = date => /^(0[1-9]|1[0-2])\.\d{4}$/.test(date)
  ? new Intl.DateTimeFormat("ru",{month:"long",timeZone:"UTC"}).format(new Date(dateText(date)+"-01"))+" "+yr(date)
  : date;
const eventAction = (e) => (e.person ? "edit:" + e.person : "event:" + e.id),
  summary = (e) =>
    [
      e.birthUncertain==="approx" && e.date ? "около "+displayDate(e.date) : displayDate(e.date),
      [e.place, e.country].filter(Boolean).join(", "),
      e.uncertain && "место уточняется",
      e.birthUncertain && e.birthUncertain!=="approx" && "дата уточняется",
    ]
      .filter(Boolean)
      .join(" · "),
  eventRow = (e) =>
    wrap(
      "event",
      sub(summary(e)) +
        spread(
          "<strong>" +
            esc(e.title) +
            "</strong>" +
            round(eventAction(e), "Pencil", "Изменить"),
        ) +
        para(e.text || "") +
        (/^https:\/\/yandex\.ru\/maps\//i.test(e.source || "")
          ? '<a class="row" target="_blank" rel="noopener noreferrer" href="' +
            esc(e.source) + '">' + icon("MapPin") + "Открыть в Яндекс Картах</a>"
          : "") +
        (data.docs[e.doc]
          ? b("open:" + e.doc, esc(data.docs[e.doc].title), "FileText", "row")
          : ""),
    );
function pathsTo(id) {
  let result = [];
  const direct=roots(memberId), row=person(id);
  const branch=direct.has(id)?null:[row,person(row.f),person(row.m)].find(q=>q && people().some(r=>direct.has(r.id) && areSiblings(q,r)));
  const via=branch && people().find(r=>direct.has(r.id) && areSiblings(branch,r));
  const target=via?.id || id;
  function visit(p, path, names) {
    if (!p || path.length > 60 || result.length >= 12) return;
    if (p.id == target) {
      if (via) result.push([...names,branch,...(branch.id===id?[]:[row])]);
      else if (path.length > 1) result.push(names);
      return;
    }
    for (let key of ["f", "m"])
      if (person(p[key]) && roots(p[key]).has(target))
        visit(person(p[key]), path + key, [...names, person(p[key])]);
  }
  if (id === memberId) return "";
  visit(person(memberId), "", [person(memberId)]);
  if (!result.length) {
    const queue=[[person(memberId)]],seen=new Set([memberId]);
    while(queue.length){
      const path=queue.shift(),last=path.at(-1);
      if(last.id===id){if(path.length>2)result.push(path);break}
      for(const other of people()){
        if(seen.has(other.id))continue;
        if([last.m,last.f,last.partner,last.sibling].includes(other.id)||
           [other.m,other.f,other.partner,other.sibling].includes(last.id)){
          seen.add(other.id);queue.push([...path,other]);
        }
      }
    }
  }
  if (!result.length) return "";
  return (
    '<details class="paths"><summary>Родство · ' +
    name(memberId) +
    " → " +
    name(id) +
    "</summary>" +
    result
      .map((row) =>
        wrap(
          "line wrap",
          row
            .map((r, j) =>
              r.name
                ? b("person:" + r.id, name(r.id))
                : sub(r.sex == "m" ? "Отец" : "Мать"),
            )
            .join(" → "),
        ),
      )
      .join("") +
    "</details>"
  );
}
function sources(p) {
  if (!p.sources) return "";
  return (
    section("Источники") +
    p.sources
      .split("\n")
      .map((row) => {
        const [label, url] = row.split("|").map((x) => x.trim());
        if (!/^https:\/\//i.test(url || "")) return para(row);
        return (
          '<a class="row" target="_blank" rel="noopener noreferrer" href="' +
          esc(url) +
          '">' +
          icon("ArrowUpRight") +
          esc(label) +
          "</a>"
        );
      })
      .join("")
  );
}
function descendantsOf(id) {
  const seen = new Set([id]), rows = [];
  let generation = new Set([id]);
  const labels = ["Дети","Внуки","Правнуки","Праправнуки"];
  const family = people();
  while (generation.size) {
    const children = family.filter(p => !seen.has(p.id) &&
      (generation.has(p.f) || generation.has(p.m)));
    if (!children.length) break;
    children.sort((a,b)=>a.youngerThan===b.id ? 1 : b.youngerThan===a.id ? -1 : dateText(a.birth).localeCompare(dateText(b.birth)));
    rows.push({title:labels[rows.length] || "Поколение " + (rows.length+1), children});
    generation = new Set(children.map(c=>c.id));
    for (const child of generation) seen.add(child);
  }
  return rows;
}
function descendantsPanel(id) {
  const rows = descendantsOf(id);
  if (!rows.length) return "";
  const count = rows.reduce((sum,row) => sum + row.children.length,0);
  return '<section class="descendants">'+section("Потомки в древе · "+count)+rows.map(({title,children})=>
    sub(title) + children.map(c=>personRow(c, "")).join("")
  ).join("")+"</section>";
}
function profile(id, tabId = 0) {
  let p = person(id);
  if (!p?.name) return;
  personId = id;
  personTab = +tabId;
  placeKey = null;
  panel.hidden = false;
  viewer.hidden = true;
  let files = docs(id),
    rel = people().filter((r) => r.id != id && relative(r, p)),
    ev = allEvents().filter((e) => e.ids.includes(id));
  panel.innerHTML =
    wrap(
      "sticky",
      spread(
        sub(
          [relative(p), years(p)].filter(Boolean).join(" · ") || "Член семьи",
        ),
        closeBtn("hide"),
      ),
    ) +
    wrap(
      "pad",
      wrap(
        "line profile",
        avatar(p, 72) +
          wrap(
            "flex",
            heading(p.name) +
              (p.maiden ? para("При рождении — " + p.maiden) : "") +
              para(summary({ ...p, date: p.birth })),
          ),
      ) +
        two(
          btn("center:" + id, "Двойной веер", "Network", true) +
            btn("edit:" + id, "Изменить", "Pencil"),
        ) +
        tab(["История", "Семья", "Архив", "Заметки"], tabId, "tab") +
        [
          pathsTo(id) +
            wrap(
              "details",
              p.bio
                ? para(p.bio)
                : b("edit:" + id, "Добавить биографию", "Pencil", "row muted"),
            ) +
            sources(p) +
            section("Архив", round("doc", "Plus", "Добавить файл")) +
            (files.length
              ? wrap("mini", files.map(photo).join(""))
              : sub("Добавьте фотографии и документы.")) +
            section(
              "События жизни",
              round("event", "Plus", "Добавить событие"),
            ) +
            (ev.map(eventRow).join("") ||
              sub("Здесь появятся даты и места из карточки.")),
          btn("new:" + id, "Добавить родственника", "UserRoundPlus") +
            rel.filter(r=>!roots(r.id).has(id)).map((r) => personRow(r, relative(r, p))).join("")+
            descendantsPanel(id),
          sources(p) +
            btn("doc", "Добавить файл", "Upload") +
            wrap("gallery", files.map(photo).join("")),
          para(p.notes || "Заметок пока нет.") +
            section("", btn("edit:" + id, "Изменить", "Pencil")),
        ][personTab],
    );
  panel.scrollTop = 0;
}

function placeInput(t, v) {
  return (
    field(
      t,
      "place",
      v,
      "Город или село",
      false,
      'list="towns" autocomplete="off"',
    ) + '<datalist id="towns"></datalist>'
  );
}
function suggest() {
  dlg.querySelectorAll("[list=towns]").forEach(
    (i) =>
      (i.oninput = () => {
        let q = low(i.value);
        $("#towns").innerHTML = cities
          .filter((c) => low(c[0]).startsWith(q))
          .slice(0, 14)
          .map((c) => opt(c[0], c[0], false))
          .join("");
      }),
  );
}
function refresh() {
  render(false);
  if (personId) profile(personId, personTab);
  else if (placeKey) placePanel(placeKey);
}
function editEvent(id) {
  let e = data.events[id] || { ids: [personId || focusId] };
  form(
    id ? "Изменить событие" : "Новое событие",
    field("Название *", "title", e.title, "Например, переезд", true) +
      dateField("Когда", "date", e.date) +
      placeInput("Где", e.place) +
      "<details><summary>Координаты для карты</summary>" +
      two(
        field("Широта", "lat", e.lat, "55.75") +
          field("Долгота", "lon", e.lon, "37.61"),
      ) +
      "</details>" +
      area("История", "text", e.text) +
      field("Ссылка на источник", "source", e.source, "https://…") +
      sel(
        "Документ или фото",
        "doc",
        opt("", "Без вложения", true) +
          docs()
            .map((d) => opt(d.id, d.title, d.id == e.doc))
            .join(""),
      ) +
      pickPeople(e.ids),
    (a) => {
      if (!a.ids.length) throw Error("Выберите хотя бы одного человека.");
      if (a.lat || a.lon) {
        a.lat = a.lat.replace(",", ".");
        a.lon = a.lon.replace(",", ".");
        if (
          !(
            a.place &&
            a.lat &&
            a.lon &&
            Math.abs(+a.lat) <= 90 &&
            Math.abs(+a.lon) <= 180
          )
        )
          throw Error(
            "Укажите место, широту от −90 до 90 и долготу от −180 до 180.",
          );
      }
      a.id = id || uid();
      data.events[a.id] = a;
      refresh();
    },
    owner && id ? "delete:events:" + id : "",
  );
  suggest();
}
const empty = (ic, t, txt, a, label) =>
    wrap(
      "empty",
      icon(ic, 42) + heading(t) + para(txt) + btn(a, label, "Plus", true),
    ),
  docLink = (d) => b("open:" + d.id, esc(d.title), "FileText", "row"),
  isPDF = (d) => d.src.startsWith("data:application/pdf;") || d.src.endsWith(".pdf"),
  photo = (d) =>
    b(
      "open:" + d.id,
      wrap(
        "thumb",
        isPDF(d)
          ? icon("FileText", 55)
          : '<img loading="lazy" src="' + assetUrl(d.src) + '" alt="">',
      ) + wrap("flex", esc(d.title)),
      "",
      "photo",
    ),
  memberLinks = (e) =>
    wrap(
      "line wrap",
      e.ids
        .map((i) =>
          b("person:" + i, avatar(person(i), 26) + name(i), "", "row muted"),
        )
        .join(""),
    );
function archive() {
  let arr = docs().sort(sortDate);
  stage.innerHTML = wrap(
    "content" + (gal ? " narrow" : ""),
    arr.length
      ? gal
        ? arr
            .map((d) =>
              b(
                "open:" + d.id,
                icon(isPDF(d) ? "FileText" : "Image") +
                  wrap("flex", esc(d.title)) +
                  sub(summary(d)),
                "",
                "row",
              ),
            )
            .join("")
        : wrap("gallery", arr.map(photo).join(""))
      : empty(
          "Images",
          "Семейный архив",
          "Добавьте снимок или скан документа и укажите, с кем он связан.",
          "doc",
          "Добавить файл",
        ),
  );
}
function editDoc(id) {
  let d = data.docs[id] || { ids: [personId || focusId] };
  form(
    id ? "Описание файла" : "Добавить в архив",
    fileField(
      id ? "Заменить файл" : "Фото, скан или PDF до 50 МБ",
      formats + ",application/pdf",
    ) +
      field("Название *", "title", d.title, "Например, семейное фото", true) +
      dateField("Дата", "date", d.date) +
      placeInput("Место", d.place) +
      area("Описание", "text", d.text) +
      area(
        "Расшифровка",
        "transcript",
        d.transcript,
        "Текст документа или надпись на обороте",
      ) +
      field("Источник", "source", d.source) +
      pickPeople(d.ids),
    async (a) => {
      if (!a.file.size && !id) throw Error("Выберите файл.");
      a.src = a.file.size ? await readFile(a.file, true) : d.src;
      a.fileName = a.file.name || d.fileName;
      a.marks = a.file.size ? "[]" : d.marks || "[]";
      delete a.file;
      a.id = id || uid();
      data.docs[a.id] = a;
      refresh();
      openDoc(a.id);
    },
    owner && id ? "delete:docs:" + id : "",
  );
  suggest();
  $("[name=file]").onchange = (e) => {
    let f = e.target.files[0];
    if (f && !$("[name=title]").value)
      $("[name=title]").value = f.name.replace(/\.[^.]*$/, "");
  };
}
let pdfUrl,
  imgzoom = 1,
  offset = [0, 0];
function moveImage(k = 1, x, y) {
  $("#mark").hidden = true;
  let old = imgzoom;
  imgzoom = Math.max(0.4, Math.min(16, k * old));
  let rect = $(".lightbox").getBoundingClientRect();
  if (x != null) {
    offset[0] +=
      (x - rect.x - rect.width / 2 - offset[0]) * (1 - imgzoom / old);
    offset[1] +=
      (y - rect.y - rect.height / 2 - offset[1]) * (1 - imgzoom / old);
  }
  $("#scan").style.transform =
    "translate(" + offset[0] + "px," + offset[1] + "px) scale(" + imgzoom + ")";
  $("#viewer .percent").textContent = Math.round(100 * imgzoom) + "%";
}
function docBlob(d) {
  let bytes = Uint8Array.from(atob(d.src.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
  return new Blob([bytes], { type: d.src.slice(5, d.src.indexOf(";")) });
}
function selectBox(box) {
  let rect = $(".lightbox").getBoundingClientRect();
  imgzoom = box.z;
  if (box.unit==="image") {
    const scan=$("#scan"), fit=Math.min(rect.width/scan.naturalWidth, rect.height/scan.naturalHeight);
    offset=[(scan.naturalWidth/2-box.x)*fit*imgzoom,(scan.naturalHeight/2-box.y)*fit*imgzoom];
  } else offset = [box.x * rect.width, box.y * rect.height];
  moveImage();
  let el = $("#mark");
  el.hidden = false;
}
function startMark() {
  let rect = $(".lightbox").getBoundingClientRect(),
    d = data.docs[docId],
    title = prompt(
      "Приблизьте нужное место колёсиком и переместите его в центр перед сохранением. Как назвать фрагмент?",
    )?.trim();
  if (title) {
    let boxes = JSON.parse(d.marks || "[]");
    boxes.push({
      title,
      z: imgzoom,
      x: offset[0] / rect.width,
      y: offset[1] / rect.height,
    });
    d.marks = JSON.stringify(boxes);
    persist();
    openDoc(docId);
    selectBox(boxes.at(-1));
  }
}
function openDoc(id) {
  if (pdfUrl && !pdfUrl.endsWith("#archive")) URL.revokeObjectURL(pdfUrl);
  let d = data.docs[id],
    arr = docs().sort(sortDate),
    idx = arr.indexOf(d),
    pdf = isPDF(d);
  docId = id;
  viewer.hidden = false;
  imgzoom = 1;
  offset = [0, 0];
  if (pdf) pdfUrl = d.src.startsWith("/") ? assetUrl(d.src) : URL.createObjectURL(docBlob(d));
  viewer.innerHTML =
    wrap(
      "stack flex",
      spread(
        line(
          (arr.length > 1 ? round("prev", "ChevronLeft", "Предыдущий") : "") +
            (idx + 1) +
            " / " +
            arr.length +
            (arr.length > 1 ? round("next", "ChevronRight", "Следующий") : ""),
        ),
        line(
          round("get", "Download", "Скачать") +
            round("modify", "Pencil", "Изменить") +
            closeBtn("exit"),
        ),
      ) +
        wrap(
          "lightbox flex",
          pdf
            ? '<iframe title="PDF" src="' + pdfUrl + '"></iframe>'
            : '<img id="scan" alt="" src="' +
                assetUrl(d.src) +
                '"><div id="mark" hidden></div>',
        ) +
        (pdf ? "" : spread(sub(d.fileName), zbar())),
    ) +
    '<aside class="pad">' +
    sub(summary(d)) +
    heading(d.title) +
    "<br>" +
    para(d.text || "") +
    (pdf
      ? ""
      : section(
          "Фрагменты",
          round("mark", "Scan", "Запомнить видимый фрагмент"),
        ) +
        JSON.parse(d.marks || "[]")
          .map((box, i) =>
            line(
              b("box:" + i, esc(box.title), "LocateFixed", "row flex") +
                round("unbox:" + i, "Trash2", "Удалить фрагмент"),
            ),
          )
          .join("")) +
    (d.transcript ? section("Расшифровка") + para(d.transcript) : "") +
    (d.source ? section("Источник") + para(d.source) : "") +
    (d.ids.length ? "<hr>" + memberLinks(d) : "") +
    "</aside>";
  if (!pdf)
    drag(
      $(".lightbox"),
      (x, y) => {
        offset[0] += x;
        offset[1] += y;
        moveImage();
      },
      moveImage,
    );
}
function timeline() {
  let arr = allEvents().filter((e) => !chrono || e.text);
  stage.innerHTML = wrap(
    "content narrow",
    arr.length
      ? arr
          .map((e) =>
            wrap(
              "moment",
              "<time>" +
                (markedYear(e.date, e.birthUncertain) || "—") +
                "</time>" +
                spread(
                  heading(e.title),
                  round(eventAction(e), "Pencil", "Изменить"),
                ) +
                sub(summary(e)) +
                (/^https:\/\//i.test(e.source || "")
                  ? '<small> · <a target="_blank" rel="noopener noreferrer" href="' +
                    esc(e.source) +
                    '">Источник</a></small>'
                  : "") +
                para(e.text || "") +
                (data.docs[e.doc]
                  ? wrap("mini", photo(data.docs[e.doc]))
                  : "") +
                memberLinks(e),
            ),
          )
          .join("")
      : empty(
          "History",
          "Семейная хроника",
          "Запишите воспоминание, укажите год и участников события.",
          "event",
          "Добавить событие",
        ),
  );
}
function book() {
  let arr = [person(memberId), ...people().filter(p=>p.id!==memberId)],
    events = allEvents();
  stage.innerHTML = wrap(
    "content book",
    avatar(person(memberId), 86) +
      '<h1 style="margin:22px 0 0">Книга семьи</h1>' +
      arr
        .map((p) => {
          let ev = events.filter((e) => e.ids.includes(p.id)),
            files = docs(p.id),
            intro = p.maiden ? "При рождении — " + p.maiden : "";
          return (
            "<article><hr>" +
            line((p.id != memberId ? avatar(p, 59) : "") + heading(p.name)) +
            sub(
              [relative(p, person(memberId)), intro].filter(Boolean).join(" · "),
            ) +
            para(p.bio || "") +
            ev
              .map((e) =>
                para(
                  [summary(e), e.title].filter(Boolean).join(" · ") +
                    (e.text ? "\n" + e.text : ""),
                ),
              )
              .join("") +
            files
              .map(
                (d) =>
                  "<figure>" +
                  (!isPDF(d)
                    ? '<img class="scan" src="' + assetUrl(d.src) + '" alt="">'
                    : "") +
                  "<figcaption>" +
                  sub(
                    [d.title, summary(d), d.source].filter(Boolean).join(" · "),
                  ) +
                  "</figcaption></figure>",
              )
              .join("") +
            sources(p) +
            (!ev.length && !p.bio && !files.length
              ? b("edit:" + p.id, "Добавить биографию", "Pencil", "row muted")
              : "") +
            "</article>"
          );
        })
        .join(""),
  );
}
let groups = [],
  points = [],
  mapBase,
  marked = [];
function collectPlaces() {
  let map = new Map();
  for (let e of [...allEvents(), ...docs()]) {
    if (!e.place) continue;
    let key = low(e.place),
      g = map.get(key);
    if (!g) {
      const cityKey = ["джамбул", "аулие-ата", "аулиеата"].includes(key) ? "тараз" : key;
      let c = cities.find((c) => low(c[0]) == cityKey);
      g = { name: e.place, items: [], xy: c && c.slice(1, 3) };
      map.set(key, g);
    }
    if (e.lat && e.lon) g.xy = [+e.lon, +e.lat];
    g.items.push(e);
  }
  groups = [...map.values()];
  points = groups.filter((g) => g.xy);
}
const project = ([lon, lat]) => [
  lon,
  (-Math.asinh(Math.tan((Math.min(85, Math.max(-85, lat)) * Math.PI) / 180)) *
    180) /
    Math.PI,
];
function mapView() {
  collectPlaces();
  stage.innerHTML =
    '<div id="surface"><canvas id="map"></canvas><div class="credit">Natural Earth</div></div><div style="position:absolute;left:22px;top:88px">' +
    b("places", "Места · " + groups.length, "List", "pill") +
    "</div>";
  if (!mapBase) {
    mapBase = new Path2D();
    let features = topojson.feature(atlas, atlas.objects.countries).features;
    for (let f of features) {
      let g = f.geometry;
      if (!g) continue;
      for (let polygon of g.type == "Polygon" ? [g.coordinates] : g.coordinates)
        for (let ring of polygon) {
          let east =
            ring.some(([lon]) => lon > 170) &&
            f.properties.name != "Antarctica";
          ring.forEach(([lon, lat], i) =>
            mapBase[i ? "lineTo" : "moveTo"](
              ...project([east && lon < 0 ? 360 + lon : lon, lat]),
            ),
          );
          mapBase.closePath();
        }
    }
  }
  interactive();
}
function drawMap() {
  let cv = $("#map"),
    ctx = cv.getContext("2d"),
    w = surface.clientWidth,
    h = surface.clientHeight,
    ratio = Math.min(2, devicePixelRatio);
  cv.width = w * ratio;
  cv.height = h * ratio;
  ctx.scale(ratio, ratio);
  ctx.fillStyle = "#dce8e7";
  ctx.fillRect(0, 0, w, h);
  let xy = points.map((g) => project(g.xy)),
    dim = (k) => xy.map((x) => x[k]),
    mid = (k) => (Math.min(...dim(k)) + Math.max(...dim(k))) / 2,
    range = (k) => Math.max(...dim(k)) - Math.min(...dim(k)),
    center = xy.length ? [mid(0), mid(1)] : project([50, 51]);
  let s =
      zoom *
      (xy.length
        ? Math.min(
            13,
            (w * 0.72) / (range(0) || 1),
            (h * 0.55) / (range(1) || 1),
          )
        : Math.max(3.2, w / 181)),
    x = w / 2 + pan[0] - s * center[0],
    y = h / 2 + pan[1] - s * center[1],
    screen = (v) => [v[0] * s + x, v[1] * s + y];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = "#f8f6ef";
  ctx.strokeStyle = "#d8d6ca";
  ctx.lineWidth = 0.85 / s;
  for (let dx of [-360, 0, 360]) {
    if (x + (dx - 182) * s > w || x + (dx + 195) * s < 0) continue;
    ctx.save();
    ctx.translate(dx, 0);
    ctx.fill(mapBase, "evenodd");
    ctx.stroke(mapBase);
    ctx.restore();
  }
  ctx.restore();
  let used = [];
  ctx.textAlign = "center";
  ctx.font = "12px Segoe UI, sans-serif";
  marked = [];
  function available(a, b, r = 77) {
    return (
      a > 0 &&
      a < w &&
      b > 0 &&
      b < h &&
      !used.some(([i, j]) => Math.abs(i - a) < r && Math.abs(j - b) < 29)
    );
  }
  points.forEach((g, i) => {
    let [a, b] = screen(xy[i]);
    let cluster = marked.find((m) => Math.hypot(m.a - a, m.b - b) < 38);
    if (cluster) {
      cluster.entries.push(g);
      return;
    }
    marked.push({ a, b, entries: [g] });
  });
  for (let m of marked) {
    let { a, b, entries: gs } = m;
    let provisional = gs.every((g) => g.items.every((e) => e.uncertain));
    ctx.fillStyle = provisional ? "#97682d" : "#35574b";
    ctx.beginPath();
    ctx.arc(a, b, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "white";
    ctx.fillText(
      gs.reduce((t, g) => t + g.items.length, 0),
      a,
      b + 4,
    );
    ctx.fillStyle = "#253c32";
    ctx.font = "600 13px Segoe UI";
    let t =
      gs[0].name +
      (gs.length > 1 ? " +" + (gs.length - 1) : "") +
      (gs.some((g) => g.items.some((e) => e.uncertain)) ? " *" : "");
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#faf9f4";
    ctx.strokeText(t, a, b + 34);
    ctx.fillText(t, a, b + 34);
    used.push([a, b], [a, b + 32]);
  }
  ctx.fillStyle = "#777d72";
  ctx.font = "12px Segoe UI, sans-serif";
  for (let [n, lon, lat, pop] of cities) {
    if (pop < 4000000 / s) break;
    let [a, b] = screen(project([lon, lat]));
    if (!available(a, b, 99)) continue;
    ctx.fillText(n, a, b);
    used.push([a, b]);
  }
}
function hit(e) {
  let m = marked.find((m) => Math.hypot(m.a - e.x, m.b - e.y) < 30);
  if (m)
    placePanel(m.entries.length > 1 ? "all" : groups.indexOf(m.entries[0]));
  else hidePanel();
}
function placePanel(key) {
  placeKey = key;
  personId = null;
  let g = groups[key];
  panel.hidden = false;
  panel.innerHTML =
    wrap(
      "sticky spread",
      heading(g ? g.name : "Места семьи") + closeBtn("hide"),
    ) +
    wrap(
      "pad",
      g
        ? (g.items.some((e) => e.uncertain)
            ? para("* Место отмечено предварительно. См. записи ниже.")
            : "") +
            (g.xy
              ? ""
              : para(
                  "Место отсутствует в справочнике. Укажите координаты в событии с этим названием.",
                )) +
            g.items
              .map((e) => (e.src ? docLink(e) : eventRow(e) + memberLinks(e)))
              .join("")
        : (groups.length
            ? groups
                .map((g, i) =>
                  b(
                    "location:" + i,
                    icon("MapPin") +
                      esc(g.name) +
                      (g.items.some((e) => e.uncertain) ? " *" : "") +
                      " · " +
                      g.items.length +
                      (g.xy ? "" : " · без координат"),
                    "",
                    "row",
                  ),
                )
                .join("")
            : para(
                "Добавьте место рождения в карточку или укажите город в событии.",
              )) + section("", btn("event", "Добавить событие", "Plus")),
    );
}

function search() {
  showDialog(
    "Поиск",
    '<input id="query" autofocus placeholder="Имя, место, год или текст документа"><div id="results"></div>',
  );
  let q = $("#query");
  q.oninput = () => {
    let t = low(q.value),
      match = (a) => a.some((x) => low(x).includes(t)),
      matches =
        people()
          .filter((p) =>
            match([
              p.name,
              p.maiden,
              p.place,
              p.birth,
              p.death,
              p.bio,
              p.notes,
              relative(p),
            ]),
          )
          .map((p) => personRow(p))
          .join("") +
        allEvents()
          .filter((e) => match([e.title, e.text, e.place, e.date]))
          .map((e) =>
            b(
              eventAction(e),
              esc(e.title + " · " + summary(e)),
              "History",
              "row",
            ),
          )
          .join("") +
        docs()
          .filter((d) =>
            match([d.title, d.source, d.transcript, d.place, d.date, d.text]),
          )
          .map(docLink)
          .join("");
    $("#results").innerHTML = matches || "<br>Ничего не найдено";
  };
  q.oninput();
}
function removeItem(type, id) {
  if(!owner)return;
  if (type == "people" && (id == "root" || id==memberId)) return;
  let o = data[type][id];
  if (
    !confirm(
      "Удалить «" +
        (o.name || o.title) +
        "»?" +
        (type == "people"
          ? " Прямые связи с этим человеком будут удалены. Другие карточки останутся в списке."
          : ""),
    )
  )
    return;
  if (type == "people") {
    for (let p of list(data.people))
      for (let k of ["f", "m", "partner", "sibling", "youngerThan"]) if (p[k] == id) delete p[k];
    for (let e of [...list(data.events), ...docs()])
      e.ids = e.ids.filter((i) => i != id);
    if (focusId == id) focusId = memberId;
    hidePanel();
  } else if (type == "docs") {
    viewer.hidden = true;
    for (let e of list(data.events)) if (e.doc == id) delete e.doc;
  }
  delete data[type][id];
  dlg.close();
  refresh();
  persist();
}
function handle(el) {
  if (!memberId || saving) return;
  let [a, k, l] = el.dataset.act.split(":");
  pop.hidden = true;
  if (el.closest("#results")) {
    dlg.close();
    viewer.hidden = true;
  }
  if (el.closest("#surface") && moved) return;
  switch (a) {
    case "view":
      go(k);
      break;
    case "file": familyMenu(el); break;
    case "access": showAccess(); break;
    case "review": if(owner)reviewFamilyFile(); break;
    case "changes": showChanges(); break;
    case "signout": signOut(); break;
    case "stop": stopSite(); break;
    case "export": location.href="/api/export"; break;
    case "search":
      search();
      break;
    case "add":
      menu(
        el,
        b("new:" + focusId, "Человек", "UserRoundPlus") +
          b("event", "Событие", "CalendarPlus") +
          b("doc", "Фото или документ", "Images"),
      );
      break;
    case "scope":
      menu(el,b("scopeAll","Вся семья · "+people().length,directOnly?"Users":"Check")+
        b("scopeDirect","Только предки и потомки",directOnly?"Check":"Network")+
        "<hr>"+currentFan.sections.filter(s=>s.rows.length).map(s=>
          b("fanGroup:"+s.key,esc(s.title)+" · "+s.rows.length,"ChevronRight")).join(""));
      break;
    case "scopeAll":
    case "scopeDirect":
      directOnly=a==="scopeDirect";
      go("tree");
      break;
    case "fanAdd":
      editPerson("","",focusId,k==="parent"?"f":"child");
      break;
    case "fanGroup":
      openFanGroup(k);
      break;
    case "fanCenter":
      dlg.close();
      focusId=k;
      go("tree");
      break;
    case "depth":
      menu(
        el,
        [2, 3, 4, 5, 6, 7, 8]
          .map((n) => b("levels:" + n, gen(n), n == depth ? "Check" : "Layers"))
          .join(""),
      );
      break;
    case "levels":
      depth = +k;
      render();
      break;
    case "mode":
      menu(
        el,
        b("whole", "Пять поколений", "Users")+b("double", "Двойной веер", "Network") + b("fan", "Веер предков", "Network") + b("list", "Список семьи", "List"),
      );
      break;
    case "whole":
    case "double":
    case "fan":
    case "list":
      mode = {double:0,list:1,whole:2,fan:3}[a];
      if (mode === 2) focusId = memberId;
      go("tree");
      break;
    case "full":
      if (document.fullscreenElement) document.exitFullscreen();
      else
        document.documentElement
          .requestFullscreen()
          .catch(() => toast("Полноэкранный режим недоступен"));
      break;
    case "overview":
      if(zoom<=1.01)zoomToMember($("#diagram"),surface.clientWidth,surface.clientHeight-260);
      else {zoom=1;pan=[0,0];}
      position();
      break;
    case "plus":
    case "minus":
    case "reset": {
      let mult = a == "plus" ? 1.25 : 0.8;
      if (el.closest("#viewer")) {
        if (a == "reset") {
          imgzoom = 1;
          offset = [0, 0];
          mult = 1;
        }
        moveImage(mult);
      } else if (a == "reset") {
        pan = [0, 0];
        zoom = 1;
        position();
      } else scale(mult);
      break;
    }
    case "center":
      focusId = k;
      mode = 0;
      go("tree");
      break;
    case "siblings":
      profile(k,1);
      break;
    case "person":
      profile(k);
      break;
    case "slot":
      editPerson(walk(k)?.id, k);
      break;
    case "new":
      editPerson("", "", k);
      break;
    case "edit":
      editPerson(k);
      break;
    case "tab":
      profile(personId, +k);
      break;
    case "hide":
      hidePanel();
      break;
    case "cancel":
      dlg.close();
      break;
    case "delete":
      removeItem(k, l);
      break;
    case "doc":
      editDoc();
      break;
    case "event":
      editEvent(k);
      break;
    case "open":
      openDoc(k);
      break;
    case "get": {
      let d = data.docs[docId];
      if(d.src.startsWith("/")){
        const link=document.createElement("a");
        link.download=d.fileName||"archive";
        Promise.resolve(assetUrl(d.src,true)).then(url=>{link.href=url;link.click()}).catch(()=>toast("Не удалось загрузить файл."));
      }else download(docBlob(d), d.fileName);
      break;
    }
    case "mark":
      startMark();
      break;
    case "box":
      selectBox(JSON.parse(data.docs[docId].marks)[+k]);
      break;
    case "unbox":
      if (confirm("Удалить отметку?")) {
        let d = data.docs[docId],
          boxes = JSON.parse(d.marks);
        boxes.splice(+k, 1);
        d.marks = JSON.stringify(boxes);
        openDoc(docId);
        persist();
      }
      break;
    case "modify":
      editDoc(docId);
      break;
    case "exit":
      viewer.hidden = true;
      break;
    case "prev":
    case "next": {
      let arr = docs().sort(sortDate);
      openDoc(
        arr[
          (arr.indexOf(data.docs[docId]) +
            arr.length +
            (a == "next" ? 1 : -1)) %
            arr.length
        ].id,
      );
      break;
    }
    case "gal":
      gal = +k;
      render();
      break;
    case "chrono":
      chrono = +k;
      render();
      break;
    case "places":
      placePanel("all");
      break;
    case "location":
      placePanel(+k);
      break;
    case "print":
      window.print();
      break;
  }
}
document.addEventListener("click", (e) => {
  let el = e.target.closest("[data-act]");
  if (el) handle(el);
  else if (!pop.contains(e.target)) pop.hidden = true;
});
document.addEventListener("keydown", (e) => {
  if (!memberId || dlg.open) return;
  if (e.key == "Escape") {
    if (!pop.hidden) pop.hidden = true;
    else if (!viewer.hidden) viewer.hidden = true;
    else hidePanel();
  }
  if ((e.ctrlKey || e.metaKey) && e.code == "KeyK") {
    e.preventDefault();
    search();
  }
  if ((e.key == "Enter" || e.key == " ") && e.target.matches(".cell")) {
    moved = false;
    handle(e.target);
  }
  if (!viewer.hidden && ["ArrowLeft", "ArrowRight"].includes(e.key))
    handle({
      dataset: { act: e.key == "ArrowLeft" ? "prev" : "next" },
      closest: () => false,
    });
});
document.onfullscreenchange = () => {
  chrome();
  position();
};
window.onresize = () => {
  pop.hidden = true;
  position();
};
window.onbeforeunload = (e) => {
  if (memOnly || saving) {
    e.preventDefault();
    e.returnValue = true;
  }
};
