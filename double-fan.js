"use strict";
let directOnly=false, currentFan;

// Reserve the two direct lines first. A shared ancestor or a child with two
// routes to the focus gets one seat, via the shortest route.
function familyFanPlan(records,focus) {
  const members=Object.values(records).filter(p=>p.name);
  const links=new Map(members.map(p=>[p.id,new Set()]));
  const kids=new Map(),partners=new Map(), siblings=new Map();
  function pair(map,a,b){
    if(!a||!b||a===b)return;
    for(const [x,y] of [[a,b],[b,a]]){
      if(!map.has(x))map.set(x,new Set());
      map.get(x).add(y);
    }
  }
  const born=p=>(p.birth||'').split('.').reverse().join('-')||'9999';
  const byBirth=(a,b)=>a.youngerThan===b.id?1:b.youngerThan===a.id?-1:born(a).localeCompare(born(b));
  for(const p of Object.values(records)){
    for(const key of ['f','m'])if(p[key]){
      if(!kids.has(p[key]))kids.set(p[key],[]);
      kids.get(p[key]).push(p);
      pair(links,p.id,p[key]);
    }
    pair(partners,p.f,p.m);
    pair(partners,p.id,p.partner);
    pair(siblings,p.id,p.sibling);
  }
  for(const group of kids.values()){
    group.sort(byBirth);
    for(const p of group)for(const q of group)pair(siblings,p.id,q.id);
  }
  for(const map of [partners,siblings])for(const [id,set] of map)for(const other of set)pair(links,id,other);

  const root={p:records[focus],depth:0,path:'',type:'self'};
  const direct=new Map([[focus,root]]);
  function build(type){
    const tree={...root,next:[]}, queue=[tree],rows=[];
    for(const node of queue){
      const ps=type==='up'?['f','m'].map(k=>[records[node.p[k]],k]):(kids.get(node.p.id)||[]).map(p=>[p,'c']);
      for(const [p,key] of ps){
        if(!p||direct.has(p.id))continue;
        const item={p,path:node.path+key,depth:node.depth+1,type,next:[]};
        direct.set(p.id,item);
        node.next.push(item);
        queue.push(item);
        if(p.name)rows.push(item);
      }
    }
    // A placeholder survives only where it connects two known generations.
    function weigh(n){
      n.next=n.next.filter(weigh);
      n.weight=n.next.length?Math.sqrt(n.next.reduce((s,q)=>s+q.weight*q.weight,0))+.22:1;
      return n.p.name||n.next.length;
    }
    weigh(tree);
    return {nodes:tree.next,rows,height:Math.max(0,...rows.map(n=>n.depth))};
  }
  const up=build('up'),down=build('down');
  const used=new Set(direct.keys()),groups=new Map(),queue=[];
  const seeds=[...direct.values()].sort((a,b)=>a.depth-b.depth);
  const ordinal=new Map(seeds.map((n,i)=>[n.p,i]));
  function assign(p,key,via,relation,from){
    if(!p||used.has(p.id))return;
    used.add(p.id);
    if(!groups.has(key))groups.set(key,{key,via,relation,rows:[]});
    const item={p,key,via,relation,from,next:[]};
    if(from)from.next.push(item);else groups.get(key).rows.push(item);
    queue.push(item);
  }
  // Start all side branches before expanding any of them, so relatives
  // shared between two branches stay next to their nearest direct connection.
  for(const n of seeds){
    const id=n.p.id;
    for(const sib of siblings.get(id)||[]){
      const key=n.type==='self'?'siblings':n.type==='up'?n.path[0]:'side-'+id;
      assign(records[sib],key,n.p,'sibling');
    }
    for(const other of partners.get(id)||[])assign(records[other],'kin-'+other,n.p,'partner');
  }
  for(const n of seeds)for(const id of links.get(n.p.id)||[]){
    assign(records[id],'near-'+n.p.id,n.p,'relative');
  }
  function expand(){
    for(const q of queue)for(const id of links.get(q.p.id)||[]){
      assign(records[id],q.key,q.via,q.relation,q);
    }
  }
  expand();
  for(const p of members)if(!used.has(p.id)){
    assign(p,'other',root.p,'other');
    expand();
  }
  function ordered(rows){
    // Keep siblings together even when one has a long branch of their own.
    const peers=rows.sort((a,b)=>a.via===b.via?byBirth(a.p,b.p):ordinal.get(a.via)-ordinal.get(b.via));
    const family=peers.filter(n=>n.from&&siblings.get(n.from.p.id)?.has(n.p.id));
    return [...family,...family.flatMap(n=>ordered(n.next)),
            ...peers.filter(n=>!family.includes(n)).flatMap(n=>[n,...ordered(n.next)])];
  }
  const branches=[...groups.values()].map(g=>({...g,rows:ordered(g.rows).filter(n=>n.p.name)})).filter(g=>g.rows.length);
  branches.sort((a,b)=>['m','f','siblings'].indexOf(b.key)-['m','f','siblings'].indexOf(a.key));
  return {root,up,down,branches};
}

// The radius is driven by the deepest generation, the angular share by the
// size of each family. Terminal relatives fill unused space in their wedge.
function fanGeometry(plan,onlyDirect=false) {
  const {up,down}=plan,tiles=[],bands=[],sections=[];
  const branches=onlyDirect?[]:plan.branches.slice();
  let upper=up,lower=down;
  function borrow(){
    const idx=branches.findIndex(g=>g.key==='siblings');
    if(idx<0&&!branches.length)return null;
    const g=branches.splice(Math.max(0,idx),1)[0];
    const close=g.rows.filter(n=>!n.from);
    if(!close.length||close.length>8||g.key==='other'||g.key==='m'||g.key==='f'||g.continuation){
      branches.push(g);
      return null;
    }
    const rest=g.rows.filter(n=>n.from);
    if(rest.length)branches.push({...g,anchor:close[0].p,rows:rest,continuation:true});
    return {group:{...g,rows:close},rows:close,nodes:close.map(n=>({...n,next:[],weight:1,depth:1})),height:1};
  }
  if(!lower.height)lower=borrow()||down;
  if(!upper.height)upper=borrow()||up;
  const core=100, radius=Math.max(326,core+Math.max(up.height,down.height)*67);
  const split=!upper.height?53:!lower.height?127:
    Math.min(127,Math.max(53,90+(upper.height-lower.height)*9+(upper.nodes.length-lower.nodes.length)*2));
  function half(tree,start,end,type){
    const level=tree.height,step=(radius-core)/Math.max(level,1);
    const group=tree.group;
    const key=sections.length;
    sections.push({type:group?'side':type,group,rows:tree.rows,key,start,end});
    function divide(nodes,a,c){
      const total=nodes.reduce((sum,n)=>sum+n.weight,0);
      let cursor=a;
      for(const n of nodes){
        const edge=cursor+(c-a)*n.weight/total;
        const inner=core+(n.depth-1)*step,outer=n.next.length?inner+step:radius;
        tiles.push({n,inner,outer,a:cursor,c:edge,key,type:group?'side':type});
        divide(n.next,cursor,edge);
        cursor=edge;
      }
    }
    if(type==='down'&&!group){
      function reverse(nodes){
        return nodes.slice().reverse().map(n=>({...n,next:reverse(n.next)}));
      }
      divide(reverse(tree.nodes),start,end);
    }else divide(tree.nodes,start,end);
  }
  half(upper,-split+.6,split-.6,'up');
  half(lower,split+.6,360-split-.6,'down');

  // Extra relatives use independent arcs. Keep siblings next to each other
  // and add a ring instead of squeezing everyone into unreadable slivers.
  let edge=radius+40;
  // Split a crowded arc at a real family junction, never at an arbitrary
  // count. A sibling and their peers stay on the same side of the cut.
  function partition(g){
    if(g.rows.length<=11)return [g];
    let best=null,delta=Infinity;
    for(const n of g.rows){
      if(!n.from||!g.rows.includes(n.from)||areSiblings(n.p,n.from.p))continue;
      const family=g.rows.filter(q=>{
        for(let r=q;r;r=r.from)if(r===n)return true;
        return false;
      });
      const diff=Math.abs(g.rows.length-2*family.length);
      if(diff<delta&&family.length>=3&&g.rows.length-family.length>=3){
        best=family;delta=diff;
      }
    }
    if(!best)return [g];
    return [...partition({...g,rows:g.rows.filter(q=>!best.includes(q))}),
      ...partition({key:'branch-'+best[0].p.id,relation:'branch',rows:best})];
  }
  const outerGroups=branches.flatMap(partition);
  const size=outerGroups.reduce((s,g)=>s+g.rows.length,0);
  const perRing=Math.max(28,Math.floor(2*Math.PI*edge/64));
  const layers=Math.ceil(size/perRing);
  const widths=outerGroups.map(g=>Math.max(1.7,g.rows.reduce((s,q)=>s+(q.p.photo||q.p.portraitDoc?1.12:1),0)));
  const total=widths.reduce((a,b)=>a+b,0);
  let angle=-90;
  outerGroups.forEach((g,j)=>{
    const start=angle+.35,end=angle+360*widths[j]/total-.35;
    angle=end+.35;
    const key=sections.length;
    sections.push({type:'outer',group:g,rows:g.rows,key,start,end});
    const count=Math.min(layers,g.rows.length),step=166*layers/count;
    for(let d=0;d<count;d++){
      const rows=g.rows.slice(Math.round(d*g.rows.length/count),Math.round((d+1)*g.rows.length/count));
      const weights=rows.map(({p})=>p.photo||p.portraitDoc?1.12:1);
      const width=(end-start)/weights.reduce((a,b)=>a+b,0);
      let a=start;
      rows.forEach((n,i)=>{
        const c=a+width*weights[i];
        tiles.push({n,inner:edge+d*step,outer:edge+(d+1)*step,a,c,key,type:'outer'});
        a=c;
      });
    }
  });
  const rim=edge+layers*166;
  for(const s of sections)bands.push({...s,r:s.type==='outer'?rim+22:radius+19});
  return {tiles,sections,core,radius,bands,bound:rim+(layers?46:4)};
}

const fanMeasure=document.createElement("canvas").getContext("2d");
const fanColors=[
  ["#cddfcf","#e1ede0","#264b3a","#427158"],
  ["#ebc6ac","#f6e1ce","#693d2a","#9c5730"],
  ["#cadde4","#ddebee","#274c5b","#467285"],
  ["#d9d4e5","#e9e5ee","#483f61","#716587"],
  ["#e6d5aa","#f5ead0","#5a4822","#876b35"],
  ["#c6dedb","#dfedeb","#224e50","#457778"],
  ["#e6cece","#f3e2e0","#633e44","#905b5e"]
];
function fanName(p){
  const words=p.name.trim().split(/\s+/);
  if(words.length>=3&&!words.some(w=>w.startsWith("№")))return [words[1],words[0]];
  if(words.length===2&&!/(ич|вна|швили|ян|ман)$/i.test(words[1])&&/(ова|ева|ина|ов|ев|ин|ман|ая|ский|цкий)$/i.test(words[0]))return [words[1],words[0]];
  return [words[0],words.slice(1).join(" ")];
}
function fanPortrait(p,x,y,size,rot=0){
  if(!hasPortrait(p))return "";
  const id="df-photo-"+p.id;
  return '<g transform="translate('+x+' '+y+') rotate('+(-rot)+')" pointer-events="none">'+
    '<circle r="'+(size/2+1.6)+'" fill="#fffdf7"/><clipPath id="'+id+'"><circle r="'+size/2+'"/></clipPath>'+
    '<g clip-path="url(#'+id+')">'+portraitImage(p,0,0,size)+'</g></g>';
}
function fanWidth(text,size,serif=true){
  fanMeasure.font=size+"px "+(serif?"Georgia,serif":"Arial,sans-serif");
  return fanMeasure.measureText(text).width;
}
function fanCaption(tile,compact=0){
  const {n,inner,outer,a,c,type}=tile;
  const p=n.p,middle=(a+c)/2,rad=(outer+inner)/2,angle=(c-a)*Math.PI/360;
  const [given,family]=fanName(p),date=years(p),photo=hasPortrait(p);
  const tilt=((middle%180)+180)%180-90;
  const max=type==="outer"?20:n.depth===1?26:21;
  const rows=[[given,1,true],[compact&&p.name.split(/\s+/).length===3&&!p.name.includes('№')?'':family,.89,true],[compact>1?'':date,.73,false]].filter(row=>row[0]);
  const w=Math.max(...rows.map(([t,z,s])=>fanWidth(t,20*z,s)/20)),h=rows.reduce((v,r)=>v+r[1]*1.12,0);
  let best;
  // Bound the text box in the actual curved wedge, including the inner
  // edge. Compare horizontal and radial type and two photo positions.
  for(const rot of [0,tilt,tilt<0?tilt+90:tilt-90]){
    const diff=(middle-90-rot)*Math.PI/180,u=Math.abs(Math.cos(diff)),v=Math.abs(Math.sin(diff));
    for(const place of (photo?["left","above"]:["none"])){
      const side=place==="left",s=photo?(compact?1.98:type==="outer"?2.24:2.54):0;
      const W=side?w+s+.36:Math.max(w,s),H=side?Math.max(h,s):h+(s?s+.36:0);
      for(const mid of [rad,rad-(outer-inner)*.085,rad+(outer-inner)*.08]){
        const [x,y]=polar(mid,middle);
        let lo=0,hi=max;
        for(let i=0;i<10;i++){
          const f=(lo+hi)/2,X=W*f/2+3.4,Y=H*f/2+3.4;
          const min=Math.hypot(Math.max(0,mid*u-X),Math.max(0,mid*v-Y));
          const maxR=Math.hypot(mid*u+X,mid*v+Y);
          const safe=angle>=Math.PI/2 || (mid-u*X-v*Y)*Math.tan(angle)>v*X+u*Y;
          if(min>inner+1&&maxR<outer-1&&safe)lo=f;else hi=f;
        }
        const score=lo*(rot===0?1.13:1)*(mid===rad?1.04:1);
        if(!best||score>best.score)best={score,x,y,rot,f:lo,W,H,s,side};
      }
    }
  }
  if(best.f<16.2&&compact<2&&rows.length>1)return fanCaption(tile,compact+1);
  const {x,y,rot,f,W,H,s,side}=best;
  let html='<g class="fan-label" pointer-events="none" transform="translate('+x+' '+y+') rotate('+rot+')">';
  if(s)html+=fanPortrait(p,side?(s-W)*f/2:0,side?0:(s-H)*f/2,s*f,rot);
  const tx=side?(W-w)*f/2:0;
  let ty=(H/2-h)*f;
  for(const [text,ratio,serif] of rows){
    html+=txt(tx,ty+.88*f*ratio,f*ratio,text,serif?"":'font-family="Arial" opacity=".8"');
    ty+=f*ratio*1.12;
  }
  return html+'</g>';
}

function fanSectionTitle(s){
  if(s.type==='up')return 'Предки';
  if(s.type==='down')return 'Потомки';
  const g=s.group;
  if(g.key==='siblings'){
    if(g.continuation)return 'Семьи братьев и сестёр';
    const women=g.rows.every(n=>n.p.sex==='f'),men=g.rows.every(n=>n.p.sex==='m');
    return women?(g.rows.length===1?'Сестра':'Сёстры'):men?(g.rows.length===1?'Брат':'Братья'):'Братья и сёстры';
  }
  if(g.key==='f')return 'По линии отца';
  if(g.key==='m')return 'По линии матери';
  if(g.key==='other')return 'Другие ветви';
  const p=g.rows[0].p;
  if(g.relation==='partner'||g.relation==='branch'){
    if(g.continuation)return 'Семья · '+fanName(g.anchor)[0];
    return fanName(p)[0]+(g.rows.length>1?' и родные':'');
  }
  return g.via.name?'Ветвь · '+fanName(g.via)[0]:'Другие родные';
}
function fanBand(s){
  const {start:a,end:c,r,key,title}=s;
  const bottom=Math.cos((a+c)*Math.PI/360)<0;
  const id='df-arc-'+key,span=c-a;
  const length=r*span*Math.PI/180;
  const size=Math.min(16,Math.max(1,length-9)/Math.max(1,fanWidth(title.toUpperCase(),20,false)/20+title.length*.16));
  const pad=5/r*180/Math.PI;
  const outline=bottom?"M"+polar(r,c-pad)+" A"+r+" "+r+" 0 "+(span-2*pad>180?1:0)+" 0 "+polar(r,a+pad):
    "M"+polar(r,a+pad)+" A"+r+" "+r+" 0 "+(span-2*pad>180?1:0)+" 1 "+polar(r,c-pad);
  const stripe=span>180?sector(r-17,r+17,a,(a+c)/2)+sector(r-17,r+17,(a+c)/2,c):sector(r-17,r+17,a,c);
  return cell("fanGroup:"+key,title+" · "+s.rows.length)+
    '<path class="tile" d="'+stripe+'" fill="'+s.color[1]+'" fill-opacity=".72"/>'+
    '<path d="'+outline+'" id="'+id+'" fill="none" stroke="none"/>'+
    '<text fill="'+s.color[2]+'" dy="'+size*.34+'" font-size="'+size+'" font-family="Segoe UI,Arial" letter-spacing="'+size*.095+'" font-weight="600"><textPath href="#'+id+'" startOffset="50%">'+esc(title.toUpperCase())+'</textPath></text></g>';
}
function doubleFan(){
  const p=home(),plan=familyFanPlan(data.people,p.id),layout=fanGeometry(plan,directOnly);
  currentFan=layout;
  let html='',side=2;
  for(const s of layout.sections){
    s.title=fanSectionTitle(s);
    s.color=fanColors[s.type==='up'?0:s.type==='down'?1:2+((side++-2)%5)];
  }
  for(const {r,key} of layout.bands)html+=fanBand({...layout.sections[key],r});
  for(const tile of layout.tiles){
    const {n,inner,outer,a,c,key,type}=tile,member=n.p,section=layout.sections[key],color=section.color;
    const action=member.name?'person:'+member.id:'slot:'+n.path;
    const label=member.name?[member.name,years(member),relative(member,p)||section.title].filter(Boolean).join(" · "):'Добавить · '+labelPath(n.path);
    const fill=type==='outer'?color[1]:color[(n.depth-1)%2];
    html+=cell(action,label)+'<path class="tile" data-branch="'+key+'" data-kind="'+type+'" d="'+sector(inner,outer,a,c)+'" stroke="#fcfaf5" stroke-width="2.7" fill="'+fill+'"/>'+
      '<g fill="'+color[2]+'">'+(member.name?fanCaption(tile):txt(...polar((inner+outer)/2,(a+c)/2),26,'+'))+'</g></g>';
  }
  for(const s of layout.sections.filter(v=>v.type!=='outer'&&!v.rows.length)){
    const up=s.type==='up',a=s.start,c=s.end;
    const path=sector(layout.core,layout.radius,a,c);
    const title=up?'Добавить родителя':'Добавить ребёнка';
    html+=cell('fanAdd:'+(up?'parent':'child'),title)+'<path class="tile" fill="'+s.color[1]+'" stroke="#fcfaf5" stroke-width="3" d="'+path+'"/>'+
      txt(0,(up?-1:1)*(layout.core+layout.radius)/2,21,'＋ '+title,'fill="'+s.color[2]+'"')+'</g>';
  }
  const [given,last]=fanName(p);
  const size=Math.min(26,158/Math.max(1,fanWidth(given,22)/22),157/Math.max(1,fanWidth(last,22)/22));
  const sy=hasPortrait(p)?23:-8;
  html+=cell('person:'+p.id,p.name)+'<circle class="tile" r="96" fill="#284f42" stroke="#faf8ef" stroke-width="3"/>'+
    fanPortrait(p,0,-37,74)+'<g fill="#fffdf5">'+txt(0,sy,size,given)+txt(0,sy+23,size*.86,last)+
    txt(0,sy+45,15,years(p),'font-family="Arial" opacity=".86"')+'</g></g>';
  const total=people().length;
  function branchButton(s){
    return b('fanGroup:'+s.key,'<i style="background:'+s.color[0]+'"></i><span>'+esc(s.title)+'</span><strong>'+s.rows.length+'</strong>','','df-link');
  }
  stage.innerHTML='<div id="surface"><svg width="2" height="2" viewBox="-1 -1 2 2" id="diagram" class="double" text-anchor="middle" font-family="Georgia,serif">'+html+'</svg></div>'+
    '<aside class="df-summary"><small>В ЦЕНТРЕ ДРЕВА</small>'+b("person:"+p.id,esc(p.name),"","df-name")+
    '<div class="df-count">'+(directOnly?'Прямая линия':total+' '+plural(total,['человек','человека','человек']))+'</div>'+
    layout.sections.filter(s=>s.type!=='outer').map(branchButton).join("")+'</aside>'+
    (layout.sections.some(s=>s.type==='outer')?'<aside class="df-branches"><small>ДРУГИЕ ВЕТВИ</small>'+layout.sections.filter(s=>s.type==='outer').map(branchButton).join("")+'</aside>':'')+
    '<div class="df-mobile">'+b("person:"+p.id,avatar(p,37)+esc(p.name),'','row')+
    '<div>'+layout.sections.filter(s=>s.type!=='outer').map(branchButton).join("")+'</div></div>';
  for(const btn of stage.querySelectorAll('.df-link')){
    const key=btn.dataset.act.split(':')[1];
    const highlight=on=>{
      for(const el of stage.querySelectorAll('[data-branch]'))el.classList.toggle('df-fade',on&&el.dataset.branch!==key);
    };
    btn.onmouseenter=btn.onfocus=()=>highlight(true);
    btn.onmouseleave=btn.onblur=()=>highlight(false);
  }
  interactive();
}

function openFanGroup(k){
  const s=currentFan.sections[Number(k)];
  if(!s)return;
  if(!s.rows.length)return editPerson('','',focusId,s.type==='down'?'child':'f');
  showDialog(s.title+' · '+s.rows.length,'<div id="results">'+s.rows.map(({p})=>spread(personRow(p,relative(p,home())),b('fanCenter:'+p.id,'В центр','','btn'))).join('')+'</div>');
}
function positionDoubleFan(w,h){
  const diagram=$("#diagram");
  const phone=w<580 && h>680,compact=w<800;
  const top=compact?118:82,bottom=phone?238:compact?128:84;
  const diameter=Math.max(150,Math.min(w-18,h-top-bottom));
  fit=diameter/(currentFan.bound*2);
  diagram.style.transform='translate('+(w/2+pan[0])+'px,'+((h+top-bottom)/2+pan[1])+'px) scale('+fit*zoom+')';
  const settled=zoom===1&&Math.abs(pan[0])+Math.abs(pan[1])<10;
  for(const node of stage.querySelectorAll('.df-summary,.df-branches,.df-mobile')){
    node.hidden=!settled||(node.classList.contains('df-mobile')?!phone:(w-diameter<474+Math.min(164,w*.08)||h<500||node.scrollHeight>h-200));
  }
}
