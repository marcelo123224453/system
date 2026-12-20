// Wymiana danych z aplikacją pracownika (/pracownik): system wysyła stan, aplikacja odsyła zdarzenia.
// Zdarzenia zostają na serwerze, a cały stan magazynu przeżywa odświeżenie panelu.
(()=>{
const URL_='/api/wms/shared';let done=0,last='',busy=false,rev=-1;
const crew=[],forks=[],notes=[];
const clean=v=>String(v??'').replace(/[<>&"]/g,' ').slice(0,300);
const worker=e=>staff[e.who]||staff[1];
const note=(type,txt,e)=>{log(type,clean(txt));moves[0].t=clean(e.t);moves[0].who=worker(e).name};
const szt=v=>{const n=Number(v);return Number.isInteger(n)&&n>=0&&n<100000?n:null};
const APPLY={
 pack:e=>{const o=orders.find(o=>o.id==e.order);if(!o||o.status=='sent')return;for(let i=0;i<2&&o.status!='sent'&&canFulfil(o);i++)advance(o,false);
  if(o.status!='sent'){note('Aplikacja','Nie spakowano '+o.id+': brak towaru w systemie',e);toast('Nie spakowano '+o.id+': brak towaru')}},
 receive:e=>{const x=inbound.find(x=>x.id==e.id),n=szt(e.got);if(x&&x.st!='done'){receive(x.id,n??undefined);note('Przyjęcie',x.id+' · przyjął '+worker(e).name,e)}},
 ret:e=>{const r=returns.find(r=>r.id==e.id);if(r&&!r.st&&(e.k=='back'||e.k=='trash'))decide(r.id,e.k)},
 count:e=>{const c=counts[e.i],n=szt(e.n);if(!c||c.got!=null||n==null)return;const l=c.p.locs.find(q=>q.loc==c.loc);if(!l)return;c.got=n;c.diff=n-l.qty;l.qty=n;rebuild();note('Inwentaryzacja',c.p.name+' · '+c.loc+' · '+n+' szt.',e)},
 short:e=>{const p=bySku[e.sku],l=p?.locs.find(q=>q.loc==e.loc),n=szt(e.n);if(!l||n==null)return;const was=l.qty;l.qty=n;rebuild();note('Brak',p.name+' · '+l.loc+': było '+was+', jest '+n,e);toast('⚠ Brak na półce '+l.loc+': '+p.name)},
 move:e=>{const p=bySku[e.sku],l=p?.locs.find(q=>q.loc==e.a);if(!l||!ALL.includes(e.b)||locMap[e.b])return;l.loc=e.b;rebuild();note('Przesunięcie',p.name+': '+e.a+' → '+e.b,e)},
 leave:e=>{const m=worker(e).id,from=String(e.from),to=String(e.to);if(!/^\d{4}-\d\d-\d\d$/.test(from)||!/^\d{4}-\d\d-\d\d$/.test(to)||leaves.some(x=>x.emp==m&&x.st!='no'&&x.from<=to&&from<=x.to))return;
  leaves.push({id:leaves.length+1,emp:m,from,to,type:LT.includes(e.kind)?e.kind:LT[0],st:null,comment:clean(e.comment),managerNote:''});note('Urlop',staff[m].name+': '+from+' – '+to,e)},
 gear:e=>{const g=gear[e.i];if(!g)return;if(e.a=='take'&&g.who&&g.who!=worker(e).name)return;if(e.a=='fault')g.st='bad';else g.who=e.a=='take'?worker(e).name:'';note('Sprzęt',(e.a=='fault'?'Usterka: ':e.a=='take'?'Pobrano: ':'Oddano: ')+g.name,e)},
 photo:e=>{const p=bySku[e.sku],d=String(e.data);if(!p||d.length>500000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d))return;p.img=d;p.gallery=undefined;note('Zdjęcie','Nowe zdjęcie: '+p.name,e)},
 picked:e=>{const o=orders.find(o=>o.id==e.order);if(o&&!o.pickedBy){o.pickedBy=worker(e).name;note('Zbiórka',o.id+' · zebrał(a) '+o.pickedBy,e)}},
 note:e=>{notes.unshift({txt:clean(e.txt),t:clean(e.t),who:worker(e).name});notes.splice(20);note('Aplikacja','Notatka dla zmiany: '+e.txt,e)},
 fork:e=>{if(ALL.includes(e.loc)&&!forks.some(f=>f.loc==e.loc)){forks.push({loc:e.loc,t:clean(e.t),who:worker(e).name});note('Wózek','Zamówiony na '+e.loc,e);toast('🚜 Wózek potrzebny: '+e.loc)}},
 unfork:e=>{const i=forks.findIndex(f=>f.loc==e.loc);if(i>=0){forks.splice(i,1);note('Wózek','Anulowany: '+e.loc,e)}},
 log:e=>note('Aplikacja',worker(e).name+': '+e.txt,e)
};
const hash=s=>{let h=0;for(let i=0;i<s.length;i+=97)h=(h*31+s.charCodeAt(i))|0;return s.length+'.'+h};
function photo(p){const src=wmsResolveProductImg(p);if(!src)return'';
 if(src.startsWith('data:'))return URL_+'?photo='+encodeURIComponent(p.sku)+'&v='+hash(src);
 return /^https?:/.test(src)?src:'/'+src.replace(/^\//,'')}
function snapshot(){
 const mon=monday(),td=iso(new Date()),name=sku=>bySku[sku]?.name||sku,shift=(e,d)=>onLeave(e,d)?'urlop':shiftOf(e,d);
 return{
  prods:prods.map(p=>({sku:p.sku,name:p.name,cat:p.cat,img:photo(p),codes:(p.eans||[]).map(e=>String(e.code||e)),locs:p.locs.filter(l=>l.qty>0).map(l=>[l.loc,l.qty])})),
  orders:openO().map(o=>({id:o.id,carrier:o.carrier,cust:o.cust,street:o.street,zip:o.zip,city:o.city,picked:o.pickedBy||'',items:o.items.map(i=>[name(i.sku),i.sku,i.qty])})),
  inbound:inbound.filter(x=>x.st!='done').map(x=>({id:x.id,sup:x.sup,dock:x.dock,time:x.time,sku:x.sku,name:name(x.sku),qty:x.qty,loc:bySku[x.sku]?suggest(bySku[x.sku])||'':''})),
  returns:returns.filter(r=>!r.st).map(r=>({id:r.id,sku:r.sku,name:name(r.sku),qty:r.qty,why:r.why})),
  counts:counts.map((c,i)=>({i,sku:c.p.sku,name:c.p.name,loc:c.loc,got:c.got})).filter(c=>c.got==null),
  cut:CUT,today:td,
  workers:staff.map(e=>({id:e.id,name:e.name,role:e.role,zone:e.zone,shift:shiftOf(e,td),left:left(e),
   days:[0,1,2,3,4].map(n=>{const d=iso(addDays(mon,n));return{d,shift:shift(e,d)}}),
   leaves:leaves.filter(l=>l.emp==e.id).map(l=>({from:l.from,to:l.to,st:l.st||''}))})),
  msgs:crew.slice(-10),forks,notes,
  gear:gear.map((g,i)=>({i,name:g.name,type:g.type,st:g.st,who:g.who||''})),
  jobs:jobs.filter(open).map(j=>({id:j.id,a:j.a,b:j.b,name:name(j.sku),n:j.n}))
 };
}
// Cały stan magazynu leży na serwerze, więc zmiany z panelu też przeżywają odświeżenie.
const pack_=v=>JSON.stringify(v,function(k,x){return this[k] instanceof Date?{$d:this[k].getTime()}:x});
const unpack=t=>JSON.parse(t,(k,x)=>x&&x.$d!==undefined?new Date(x.$d):x);
const LISTS={orders,inbound,returns,moves,staff,leaves,gear,jobs,crew,forks,notes};
const dump=()=>({done,prods,...LISTS,counts:counts.map(({p,...c})=>({...c,sku:p.sku})),pz,zam,jn});
function restore(db){
 db=unpack(JSON.stringify(db));
 prods.splice(0,prods.length,...db.prods.map(p=>Object.defineProperty(p,'qty',{get(){return this.locs.length?this.locs.reduce((a,l)=>a+l.qty,0):this.unassignedQty||0},enumerable:true,configurable:true})));
 for(const k in bySku)delete bySku[k];prods.forEach(p=>bySku[p.sku]=p);
 for(const[k,a]of Object.entries(LISTS))a.splice(0,a.length,...(db[k]||[]));
 counts.splice(0,counts.length,...db.counts.map(({sku,...c})=>({...c,p:bySku[sku]})));
 ({done,pz,zam,jn}=db);rebuild();
}
const post=body=>fetch(URL_,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
async function sync(){
 if(busy)return;busy=true;
 try{
  let j=await(await fetch(URL_+'?since='+done)).json();
  if(j.rev!==rev){
   j=await(await fetch(URL_+'?full=1&since=1e9')).json();
   if(j.db){restore(j.db);render()}
   last=j.db&&rev>=0?pack_(dump()):'';rev=j.rev;
   j=await(await fetch(URL_+'?since='+done)).json();
  }
  for(const e of j.events){try{APPLY[e.type]?.(e)}catch(err){console.warn('wms-bridge',e,err)}done++}
  if(j.events.length)render();
  const s=pack_(dump());
  if(s!==last){const r=await post({rev,db:JSON.parse(s),snapshot:{...snapshot(),done}});if(r.ok){rev=(await r.json()).rev;last=s}else rev=-1}
 }catch(e){console.warn('wms-bridge',e)}finally{busy=false}
}
window.wmsCrewMessage=txt=>{txt=clean(txt).trim();if(!txt)return;crew.push({id:Date.now(),txt,t:new Date().toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'})});toast('Wysłano do załogi');sync()};
addEventListener('load',()=>{
 const b=document.createElement('button');b.className='btn';b.textContent='📢 Do załogi';b.style.cssText='position:fixed;left:14px;bottom:14px;z-index:60;box-shadow:0 4px 16px #0006';
 b.onclick=()=>window.wmsCrewMessage(prompt('Wiadomość do pracowników:'));document.body.append(b);
 // zwykły setInterval w karcie w tle Edge/Chrome zwalnia do raz na minutę; w Workerze nie
 sync();new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),2000)']))).onmessage=sync});
})();
