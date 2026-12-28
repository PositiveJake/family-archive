"use strict";
function emblem(){
 const colors=["#9cb89a","#dcc096","#9cbace","#d5a39b"];
 let paths="";
 for(let n=0;n<4;n++){
  const count=2**(n+1),r=74+n*31;
  for(let i=0;i<count;i++){
   const a=-90+180*i/count,c=-90+180*(i+1)/count;
   paths+='<path d="'+sector(r,r+31,a,c)+'" stroke="#fbfaf4" stroke-width="2.3" fill="'+colors[Math.floor(i*4/count)]+'" opacity="'+(.95-.12*n)+'"/>';
  }
 }
 $("#emblem").innerHTML='<svg viewBox="-216 -217 432 230"><path d="'+arc(207,-90,90)+'" stroke="#ab9565" fill="none"/>'+paths+'<path d="M-212 2H212" stroke="#bbab86"/><g transform="translate(-33 -67) scale(.66)">'+logo.replace('width="31" height="31"','width="100" height="100"')+'</g></svg>';
}
const words=s=>String(s||'').toLowerCase().replaceAll('ё','е').trim().replace(/^[«"“„]|[»"”]$/g,'').split(/\s+/).filter(Boolean);
function similar(a,b){
  if(a===b)return true;
  if(a.length<4||a.length!==b.length)return false;
  const i=[...a].findIndex((c,i)=>b[i]!==c);
  return a.slice(0,i)+a[i+1]+a[i]+a.slice(i+2)===b;
}
function match(person,name){
 const input=words(name),full=words(person.name);
 if(input.length<Math.min(full.length,2)||input.length>full.length)return false;
 const tests=[full];if(person.maiden)tests.push([person.maiden.toLowerCase(),...full.slice(1)]);
 return tests.some(t=>{const left=t.slice();return input.every(w=>{
  const i=left.findIndex(a=>similar(a,w)); if(i<0)return false; left.splice(i,1);return true;
 })});
}
let icons={},cities=[],atlas,saving=false;
let invitation=location.hash.slice(1),archiveKey,edition,original;
if(invitation)history.replaceState(null,"",location.pathname);
const encode=s=>new TextEncoder().encode(s);
async function loadSealed(url,context){
 const res=await fetch(url,{credentials:"omit",cache:url==="archive.bin"?"no-store":"default"});
 if(!res.ok)throw Error("Архив не загрузился. Повторите попытку.");
 const buf=new Uint8Array(await res.arrayBuffer());
 return crypto.subtle.decrypt({name:"AES-GCM",iv:buf.subarray(0,12),additionalData:encode(context)},archiveKey,buf.subarray(12));
}
async function unlock(){
 if(edition)return;
 if(!/^[a-zA-Z0-9_-]{43}$/.test(invitation))throw Error("Проверьте, что ссылка скопирована полностью.");
 const raw=Uint8Array.from(atob(invitation.replaceAll("-","+").replaceAll("_","/")+"="),c=>c.charCodeAt(0));
 archiveKey=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt","encrypt"]);
 const bytes=await loadSealed("archive.bin","family-tree:v1");
 edition=JSON.parse(new TextDecoder().decode(bytes));
 invitation="";
}
const decrypted=new Map(),pendingFiles=new Map(),slots=new Map();
const emptyImage="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=#";
async function getAsset(src){
 if(decrypted.has(src))return decrypted.get(src);
 if(pendingFiles.has(src))return pendingFiles.get(src);
 const {id,mime}=edition.files[src];
 const job=loadSealed("files/"+id+".bin","media:"+id).then(bytes=>{
  const url=URL.createObjectURL(new Blob([bytes],{type:mime}))+"#archive";
  decrypted.set(src,url);
  return url;
 }).finally(()=>pendingFiles.delete(src));
 pendingFiles.set(src,job);
 return job;
}
assetUrl=(src,downloadNow)=>{
 if(!edition?.files[src])return src;
 if(decrypted.has(src))return decrypted.get(src);
 if(downloadNow)return getAsset(src);
 const marker=emptyImage+edition.files[src].id;
 slots.set(marker,src);
 return marker;
};
const visibleFiles=new IntersectionObserver(items=>{
 for(const item of items)if(item.isIntersecting){
  const el=item.target,attr=el.localName==="image"?"href":"src",marker=el.getAttribute(attr);
  visibleFiles.unobserve(el);
  if(slots.has(marker))getAsset(slots.get(marker)).then(url=>{
    if(el.getAttribute(attr)===marker)el.setAttribute(attr,url);
  }).catch(()=>toast("Не удалось загрузить фото. Откройте карточку ещё раз."));
 }
},{rootMargin:"180px"});
const monitor=new MutationObserver(records=>{
 for(const record of records)for(const n of record.addedNodes)if(n.nodeType===1){
  for(const el of [n,...n.querySelectorAll("img,image")]){
   if(slots.has(el.getAttribute(el.localName==="image"?"href":"src")))visibleFiles.observe(el);
  }
 }
});
function changes(){
 const edits=[];
 for(const group of ["people","events","docs"]){
  for(const [id,after] of Object.entries(data[group])){
   const before=original[group][id]||null;
   if(JSON.stringify(before)!==JSON.stringify(after))edits.push({group,id,before,after});
  }
 }
 return edits;
}
async function persist(){
 memOnly=!!changes().length;
 if(!viewer.hidden&&docId)openDoc(docId);
 render(false);
 if(personId&&named(personId))profile(personId,personTab);
 if(memOnly)setTimeout(showChanges,80);
 else toast("Нет новых правок");
}
function familyMenu(el){
 menu(el,b("person:"+memberId,"Моя карточка","UserRound")+
 b("edit:"+memberId,"Изменить мои данные","Pencil")+
 b("center:"+memberId,"Вернуться к моему древу","Home")+
 b("list","Все люди · "+people().length,"Users")+"<hr>"+
 b("changes","Мои правки · "+changes().length,"Download")+
 b("signout","Выйти","X"));
}
function signOut(){
 if(memOnly&&!confirm("Нескачанные правки пропадут. Выйти?"))return;
 memOnly=false;
 location.replace(location.pathname);
}
function showChanges(){
 const edits=changes();
 if(!edits.length)return showDialog("Мои правки",para("Изменений пока нет. После редактирования карточки можно будет скачать файл и передать его владельцу архива."));
 showDialog("Мои правки",stack(para("Скачайте файл и передайте его владельцу семейного архива. Он сможет проверить правки и обновить общее дерево.")+
  wrap("notice","До скачивания правки хранятся только в этой вкладке. Каждый файл включает все изменения за этот сеанс.")+
  edits.map(e=>para((e.before?"Изменено · ":"Добавлено · ")+(e.after.name||e.after.title||"Родство"))).join("")+
  btn("takefile","Скачать правки","Download",true)+btn("cancel","Продолжить")));
 const button=dlg.querySelector('[data-act="takefile"]');
 button.onclick=async()=>{
  button.disabled=true;
  try{
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const bytes=encode(JSON.stringify({rev:edition.rev,me:memberId,edits}));
   const sealed=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encode("family-edits:v1")},archiveKey,bytes);
   download(new Blob([iv,sealed],{type:"application/octet-stream"}),"pravki-"+Date.now()+".family");
   memOnly=false;
   button.textContent="Скачать ещё раз";
   toast("Передайте файл .family владельцу архива");
  }catch{toast("Не удалось скачать файл. Повторите попытку.")}
  finally{button.disabled=false}
 };
}
emblem();
const signin=$("#signin");
if(invitation){
 $("#welcome").textContent="Введите своё имя, чтобы открыть семейное древо и личный веер.";
 signin.hidden=false;
 $("#identity").focus();
}
signin.onsubmit=async e=>{
 e.preventDefault();
 const button=signin.querySelector("button");
 button.disabled=true;$("#entry-error").textContent="";
 try{
  await unlock();
  const matches=Object.values(edition.tree.people).filter(p=>p.name&&match(p,$("#identity").value));
  if(matches.length!==1)throw Error(matches.length?"Есть совпадения. Укажите ФИО полностью.":"Проверьте написание имени и фамилии.");
  [icons,cities,atlas]=await Promise.all(["icons","cities","world"].map(async k=>(await fetch(k+".json")).json()));
  await Promise.all(Object.keys(edition.files).filter(p=>p.endsWith(".pdf")).map(getAsset));
  original=edition.tree;data=structuredClone(original);
  memberId=focusId=matches[0].id;
  let level=[memberId],n=1;
  while(level.length&&n<5){level=level.flatMap(i=>[person(i)?.f,person(i)?.m].filter(Boolean));if(level.length)n++}
  depth=Math.max(3,Math.min(n,5));
  monitor.observe(document.body,{subtree:true,childList:true});
  $("#gate").hidden=true;
  render();
  $("#identity").value="";
 }catch(e){
  $("#gate").hidden=false;
  $("#entry-error").textContent=e.name==="OperationError"?"Не удалось открыть архив. Попросите полную ссылку у родных.":e.name==="Error"?e.message:"Не удалось загрузить архив. Проверьте соединение и повторите вход.";
  button.disabled=false;
 }
};
window.addEventListener("hashchange",()=>{if(location.hash)location.reload()});
