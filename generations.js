"use strict";

// Start narrow screens at reading size and keep the overview one tap away.
function zoomToMember(diagram,w,h){
  const [x,y,span]=diagram.focusPoint;
  zoom=Math.min(14,Math.max(1,Math.max(.55,Math.min(.88,(w-16)/span,h/diagram.dataset.h))/fit));
  const shift=(v,limit)=>-Math.sign(v)*Math.min(Math.abs(v)*fit*zoom,Math.max(0,limit));
  pan=[shift(x,(diagram.dataset.w*fit*zoom-w)/2+12),
       shift(y,(diagram.dataset.h*fit*zoom-h)/2+12)];
}

// Keep the family's spatial map stable across logins. Only the highlight
// changes with the viewer. Build the four branches from relationships.
function generationPlan(records) {
  const people=Object.values(records).filter(p=>p.name);
  const links=new Map(people.map(p=>[p.id,[]])), families=new Map(), pairs=[], siblings=[];
  const root=records.root?.name ? records.root : people[0];
  const parentIds=p=>[p.f,p.m].filter(id=>links.has(id));
  function link(a,b,step) {
    if(!links.has(a)||!links.has(b)||a===b)return;
    links.get(a).push([b,step]);
    links.get(b).push([a,-step]);
  }
  for(const p of people){
    const parents=parentIds(p);
    for(const id of parents)link(p.id,id,1);
    if(parents.length){
      const key=parents.join('/');
      if(!families.has(key))families.set(key,{parents,children:[]});
      families.get(key).children.push(p.id);
    }
    for(const [id,list] of [[p.partner,pairs],[p.sibling,siblings]]){
      if(!links.has(id))continue;
      link(p.id,id,0);
      if(!list.some(a=>a.includes(id)&&a.includes(p.id)))list.push([p.id,id]);
    }
  }
  const main={key:'',members:[]}, groups=[], nodes=new Map(), queue=[];
  function add(id,rank,g,order,spine=false){
    if(nodes.has(id)||!links.has(id))return;
    const n={p:records[id],rank,g,order,spine};
    nodes.set(id,n);
    g.members.push(n);
    queue.push(n);
  }
  add(root.id,0,main,0,true);
  for(const [i,key] of ['f','m'].entries()){
    const p=records[root[key]];
    if(!p?.name)continue;
    add(p.id,1,main,i,true);
    for(const k of ['f','m']){
      const id=p[k];
      if(!links.has(id)||nodes.has(id))continue;
      const g={key:key+k,members:[],seed:records[id]};
      groups.push(g);
      add(id,2,g,0,true);
    }
  }
  // Breadth first from all four grandparents. A shared relative has a single
  // card, even when reachable through more than one family.
  function expand(){
    for(const n of queue){
      for(const [id,step] of links.get(n.p.id)){
        const up=step===1;
        const sign=n.g.key.endsWith('f')?-1:1;
        const order=up ? 2*n.order+(n.p.f===id?-1:1) :
          (step===-1&&n.rank===3&&n.g!==main ? sign*(parentIds(records[id]).length===2?1:2) :
          n.order+(n.g===main?1:sign)*(step===0?.45:.2));
        add(id,n.rank+step,n.g,order,up&&n.spine);
      }
    }
    queue.length=0;
  }
  expand();
  for(const p of people)if(!nodes.has(p.id)){
    const g={key:'other',members:[],seed:p};
    groups.push(g);add(p.id,0,g,0,true);expand();
  }
  const ranks=new Map(), boxes=[];
  const rankOf=r=>{
    if(!ranks.has(r))ranks.set(r,{h:104,rows:[]});
    return ranks.get(r);
  };
  for(const g of [...groups,main]){
    const packs=new Map();
    g.rows=new Map();
    for(const n of g.members){
      const p=n.p;
      // Only group leaf siblings with exactly the same known parent set.
      // An explicit sibling link never establishes a new parent.
      const parents=parentIds(p);
      const key=parents.length ? 'p:'+parents.join('/') : p.sibling?'s:'+p.sibling:'';
      const leaf=g!==main&&!n.spine&&key&&!links.get(p.id).some(([id,d])=>d<0||
        (d===0&&id!==p.sibling));
      const packId=n.rank+':'+key;
      let box=leaf&&packs.get(packId);
      if(!box){
        box={g,rank:n.rank,order:n.order,members:[]};
        if(!g.rows.has(n.rank))g.rows.set(n.rank,[]);
        g.rows.get(n.rank).push(box);
        if(leaf)packs.set(packId,box);
        boxes.push(box);
      }
      box.members.push(p);
      n.box=box;
    }
    g.w=0;
    for(const [r,row] of g.rows){
      row.sort((a,b)=>a.order-b.order);
      let w=0;
      for(const box of row){
        const arr=box.members;
        const birth=p=>p.birth?.match(/\d{4}/)?.[0]||'9999';
        arr.sort((a,b)=>birth(a).localeCompare(birth(b)));
        const count=arr.length;
        box.cols=Math.ceil(count/4);
        box.w=count>1 ? 132*box.cols : g===main?204:122;
        box.h=count>1?Math.max(76,Math.ceil(count/box.cols)*29+12):g===main?92:104;
        box.x=w+box.w/2;
        w+=box.w+(g===main?44:14);
        rankOf(r).h=Math.max(rankOf(r).h,box.h);
      }
      row.w=w-(g===main?44:14);
      rankOf(r).rows.push(row);
      g.w=Math.max(g.w,row.w+28);
    }
    g.top=Math.max(...g.rows.keys());
    g.bottom=Math.min(...g.rows.keys());
  }
  const top=Math.max(...ranks.keys()),bottom=Math.min(...ranks.keys());
  let h=0;
  for(let r=top;r>=bottom;r--){
    const line=rankOf(r);
    const header=groups.some(g=>g.top===r);
    if(header)h+=r===top?58:72;
    else if(r!==top)h+=r===1?64:48;
    line.y=h+line.h/2;
    h+=line.h;
    for(const row of line.rows)for(const box of row)box.y=line.y;
  }
  const gap=20;
  const total=groups.reduce((s,g)=>s+g.w+gap,0)-gap;
  let left=-total/2;
  for(const g of groups){
    g.x=left+g.w/2;
    left+=g.w+gap;
    const a=rankOf(g.top),z=rankOf(g.bottom);
    g.y=a.y-a.h/2-51;
    g.h=z.y+z.h/2+15-g.y;
    for(const [,row] of [...g.rows].sort(([a],[b])=>b-a)){
      for(const box of row)box.x+=g.x-row.w/2;
      if(row.length===1){
        const child=row[0];
        const from=parentIds(child.members[0]).map(id=>nodes.get(id).box).filter(b=>b.g===g&&b.rank>child.rank);
        if(from.length){
          const x=from.reduce((s,b)=>s+b.x,0)/from.length;
          const margin=(g.w-child.w)/2-14;
          child.x=Math.max(g.x-margin,Math.min(x,g.x+margin));
        }
      }
    }
  }
  let width=Math.max(total,main.w);
  for(const [rank,row] of main.rows){
    let x=-row.w/2;
    const occupied=groups.filter(g=>rank<=g.top&&rank>=g.bottom);
    // Reserve room when a cousin's line continues beside the central family.
    for(const g of occupied)if(x<g.x+g.w/2+gap&&x+row.w>g.x-g.w/2-gap)
      x=g.x+g.w/2+gap;
    for(const box of row)box.x+=x;
    width=Math.max(width,2*(x+row.w));
  }
  return {groups,main,boxes,nodes,families:[...families.values()],pairs,siblings,
    width:width+8,height:h+24,count:top-bottom+1};
}

// The family label follows the birth name when known. Do not copy a
// surname to people whose own record lacks one.
function branchLabel(g) {
  function surname(p){
    const last=p.maiden||fanName(p)[1];
    if(!last||last.includes(' ')||/(вич|вна)$/i.test(last)||/^Мать /.test(p.name))return '';
    if(/(ов|ев|ин|ман)а?$/i.test(last))return last.replace(/а$/i,'')+'ы';
    if(/(ский|ская|цкий|цкая)$/i.test(last))return last.slice(0,-2)+'ие';
    return last;
  }
  const names=[...new Set(g.members.filter(n=>n.spine).map(n=>surname(n.p)).filter(Boolean))];
  return names.slice(0,3).join(' · ')||'Семья · '+fanName(g.seed)[0];
}

function wholeFamily() {
  const plan=generationPlan(data.people);
  const {groups,nodes,boxes,width,height,count}=plan;
  const up=roots(memberId),down=new Set(descendantsOf(memberId).flatMap(r=>r.children.map(p=>p.id)));
  const role=id=>id===memberId?'self':up.has(id)?'up':down.has(id)?'down':'other';
  const colors={
    self:['#224d40','#224d40','#fffef6','#f3e7cd'],
    up:['#e0efe2','#498062','#203e32','#3b5549'],
    down:['#ffebc9','#bf7c3c','#603a1b','#845028'],
    other:['#fffefb','#cdcfc5','#283c36','#616b64']
  };
  const branchColors={
    ff:['#f6eadb','#b5824a','#81542b'],fm:['#e0ebe5','#50846f','#2b604e'],
    mf:['#e0ebf4','#658ca9','#315d7b'],mm:['#f2e3e7','#ad7183','#804157'],
    other:['#eae8df','#9c9885','#575445']
  };
  const label=(x,y,t,size,max,color,serif=false,extra='')=>{
    const f=Math.min(size,size*max/Math.max(1,fanWidth(t,size,serif)));
    return txt(x,y,f,t,'fill="'+color+'" '+(serif?'':'font-family="Arial,sans-serif" ')+extra);
  };
  const rect=(x,y,w,h,r,fill,stroke='none',sw=1,cl='')=>
    '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'" class="'+cl+'"/>';
  let bands='',edges='',cards='';
  for(const g of groups){
    const [bg,stroke,ink]=branchColors[g.key],x=g.x-g.w/2;
    bands+='<g class="family-zone">'+
      rect(x,g.y,g.w,g.h,22,bg,stroke+'77',1.25)+
      '<path d="M'+(x+20)+' '+(g.y+44)+'h'+(g.w-40)+'" stroke="'+stroke+'" opacity=".5"/>'+
      label(g.x,g.y+29,branchLabel(g),23,g.w-32,ink,true,'font-style="italic"')+'</g>';
  }
  const boxOf=id=>nodes.get(id).box;
  const seenPairs=new Set();
  const wire=(d,type='',dash=false)=>{
    const ink=type==='up'?'#367556':type==='down'?'#ae6527':'#788881';
    return '<path d="'+d+'" stroke="'+ink+'" stroke-width="'+(type?3:2)+'"'+(dash?' stroke-dasharray="4 5"':'')+'/>';
  };
  function join(a,b,type=''){
    const key=[a,b].sort().join('/');
    if(seenPairs.has(key))return;
    seenPairs.add(key);
    const l=boxOf(a),r=boxOf(b);
    edges+=wire('M'+l.x+' '+l.y+'L'+r.x+' '+r.y,type);
  }
  for(const {parents,children} of plan.families){
    const a=boxOf(parents[0]),b=boxOf(parents.at(-1)),x=(a.x+b.x)/2;
    const cs=[...new Set(children.map(boxOf))];
    const tone=c=>parents.some(id=>id===memberId||down.has(id))&&c.members.some(p=>down.has(p.id))?'down':
      parents.some(id=>up.has(id))&&c.members.some(p=>up.has(p.id))?'up':'';
    const color=cs.map(tone).find(Boolean);
    if(a!==b)join(...parents,color);
    const y=a.y,level=(a.y+Math.max(a.h,b.h)/2+Math.min(...cs.map(c=>c.y-c.h/2)))/2+
      (parents.length===1?8:-4);
    edges+=wire('M'+x+' '+y+'V'+level,color);
    for(const child of cs.sort((a,b)=>Number(!!tone(a))-Number(!!tone(b))))
      edges+=wire('M'+x+' '+level+'H'+child.x+'V'+child.y,tone(child));
    if(a!==b)edges+='<circle cx="'+x+'" cy="'+y+'" r="4.3" stroke="#688679" stroke-width="1.8" fill="#fffdf5"/>';
  }
  for(const pair of plan.pairs)join(...pair);
  const dashed=new Set();
  for(const [a,b] of plan.siblings){
    const l=boxOf(a),r=boxOf(b);
    if(l===r||l.rank!==r.rank)continue;
    const top=Math.min(l.y-l.h/2,r.y-r.h/2)-9;
    const d='M'+l.x+' '+l.y+'V'+top+'H'+r.x+'V'+r.y;
    if(!dashed.has(d))edges+=wire(d,'',true);
    dashed.add(d);
  }
  for(const box of boxes){
    const {x,y,w,h,members,cols}=box;
    const pack=members.length>1,wide=box.g===plan.main;
    if(pack)cards+=rect(x-w/2,y-h/2,w,h,14,'#fffcf6',branchColors[box.g.key][1]+'66');
    members.forEach((p,i)=>{
      const kind=role(p.id),[fill,stroke,ink,muted]=colors[kind];
      const [given,last]=fanName(p),dates=years(p).replace(' – ','–'),photo=hasPortrait(p);
      const cx=pack?x-w/2+(i%cols+.5)*132:x,cy=pack?y+(Math.floor(i/cols)-(Math.ceil(members.length/cols)-1)/2)*29:y;
      const title=[p.name,dates,relative(p)].filter(Boolean).join(" · ");
      if(kind==='self'){
        let l=cx-w/2,r=cx+w/2;
        const family=boxes.filter(b=>b.members.some(m=>down.has(m.id))).sort((a,b)=>b.rank-a.rank);
        for(const child of family){
          const low=Math.min(l,child.x-child.w/2),high=Math.max(r,child.x+child.w/2);
          if(high-low<=710){l=low;r=high;}
        }
        plan.focus=[(l+r)/2,cy-height/2,Math.max(433,r-l)];
      }
      cards+='<g transform="translate('+cx+' '+cy+')" data-role="'+kind+'">'+cell("person:"+p.id,title);
      if(kind==='self')cards+=rect(pack?-64:-w/2-4,pack?-14:-h/2-4,pack?128:w+8,pack?28:h+8,pack?9:18,'#fffcf3','#224d40',1.8);
      if(pack){
        const compact=given==='Сын'?[given,last].join(' '):given;
        cards+=rect(-61,-13,122,26,8,kind==='other'?'transparent':fill,kind==='other'?'none':stroke,1,'tile')+
          (photo?fanPortrait(p,-46,0,22):'')+label(photo?12:0,5.4,compact,16,photo?93:113,ink);
      }else{
        cards+=rect(-w/2,-h/2,w,h,14,fill,stroke,kind==='other'?1.1:1.9,'tile');
        const offset=wide&&photo?33:0;
        if(photo)cards+=wide?fanPortrait(p,-62,0,59):fanPortrait(p,0,-28,39);
        const max=wide?(photo?123:180):112;
        const start=(photo&&!wide?29:5)-(last?10:0)-(dates?9:0);
        cards+=label(offset,start,given,wide?23:19,max,ink,true);
        if(last)cards+=label(offset,start+18,last,wide?17:15.5,max,ink);
        if(dates)cards+=label(offset,start+(last?36:18),dates,14.5,max,muted);
      }
      cards+='</g></g>';
    });
  }
  let legend='';
  const keyX=width/2-346,keyY=height-231;
  if(keyX>0&&!boxes.some(b=>b.y+b.h/2>keyY-18&&b.x+b.w/2>keyX-20)){
    const entries=[['self','Это вы'],['up','Прямые предки'],['down','Потомки'],['other','Другие родные']];
    const roles=[...nodes.keys()].map(role);
    legend+='<g transform="translate('+keyX+' '+keyY+')" text-anchor="start">'+
      label(0,20,gen(count)+' · '+nodes.size+' '+plural(nodes.size,['человек','человека','человек']),20,320,'#304f42',true,'font-style="italic"');
    let y=40;
    for(const [k,name] of entries){
      const [bg,stroke]=colors[k],n=roles.filter(v=>v===k).length;
      if(!n)continue;
      legend+=rect(0,y,22,16,5,bg,stroke,1.4)+label(34,y+14,name+(k==='self'?'':' · '+n),17,260,'#41594e');
      y+=32;
    }
    legend+=wire('M0 '+(y+8)+'h22','',true)+label(34,y+14,'Братья и сёстры',17,260,'#41594e')+'</g>';
  }
  stage.innerHTML='<div id="surface"><svg width="2" height="2" viewBox="-1 -1 2 2" id="diagram" class="generations" data-w="'+width+'" data-h="'+height+'" text-anchor="middle" font-family="Georgia,serif">'+
    '<g transform="translate(0 '+(-height/2)+')">'+bands+'<g stroke-linecap="round" fill="none">'+edges+'</g>'+cards+legend+'</g></svg></div>';
  $("#diagram").focusPoint=plan.focus||[0,0,433];
  $(".tools [data-act=mode] span").textContent=count===5?'Пять поколений':gen(count);
  interactive();
}
