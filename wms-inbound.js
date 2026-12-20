/* Przyjęcia, kontrola jakości, AI Auto-kody (200...), LPN/SSCC, Check Digit i Planer Półek AI z dopełnianiem kartonów (v2.9.0).
   Dane są lokalne. Zamówień nie wysyła się automatycznie; wewnętrzny kod WMS-LP nie jest SSCC GS1. */
const WMS_INBOUND_VERSION='2.9.0';
if(typeof window!=='undefined')window.WMS_INBOUND_VERSION=WMS_INBOUND_VERSION;
const WMS_INBOUND_STORAGE_KEY='wms_inbound_workflow_v1';
const WMS_OVERRIDE_REASONS=[
 ['PÓŁKA_PEŁNA','Półka pełna / brak miejsca fizycznego'],
 ['ALEJKA_ZABLOKOWANA','Alejka tymczasowo zablokowana'],
 ['USZKODZONY_REGAŁ','Uszkodzony regał lub belka'],
 ['BŁĘDNE_WYMIARY_W_SYSTEMIE','Błędne wymiary lub waga w systemie'],
 ['INNE','Inny powód operacyjny']
];
const WMS_ROUTE_STRATEGY_LABELS={
 optimal:'Optymalna AI (najkrótsza)',
 s_shape:'S-Shape (Serpentyna)',
 return:'Return (Nawrót)'
};

const wmsInboundState=(()=>{
 try{
  const raw=JSON.parse(localStorage.getItem(WMS_INBOUND_STORAGE_KEY)||'{}');
  return{
   seq:{po:1,receipt:1,lpn:1,task:1,ean:1,...(raw.seq||{})},
   routeStrategy:['optimal','s_shape','return'].includes(raw.routeStrategy)?raw.routeStrategy:'optimal',
   fillOpenCartons:raw.fillOpenCartons!==false,
   purchaseOrders:Array.isArray(raw.purchaseOrders)?raw.purchaseOrders:[],
   receipts:Array.isArray(raw.receipts)?raw.receipts:[],
   lpns:Array.isArray(raw.lpns)?raw.lpns:[],
   putawayTasks:Array.isArray(raw.putawayTasks)?raw.putawayTasks:[],
   overrides:Array.isArray(raw.overrides)?raw.overrides:[],
   internalBarcodes:(raw.internalBarcodes&&typeof raw.internalBarcodes==='object')?raw.internalBarcodes:{},
   supplierCodes:(raw.supplierCodes&&typeof raw.supplierCodes==='object')?raw.supplierCodes:{}
  };
 }catch{
  return{seq:{po:1,receipt:1,lpn:1,task:1,ean:1},routeStrategy:'optimal',fillOpenCartons:true,purchaseOrders:[],receipts:[],lpns:[],putawayTasks:[],overrides:[],internalBarcodes:{},supplierCodes:{}};
 }
})();
let wmsInboundReplayApplied=false;
let wmsInboundPlanVer=1,wmsInboundPlanCache=null;

function wmsInboundInvalidatePlanCache(){wmsInboundPlanVer++;wmsInboundPlanCache=null;}

function wmsInboundSyncCarrierStatus(deliveryId,status,hints={}){
 try{
  if(typeof WMS_CARRIERS!=='undefined'&&typeof WMS_CARRIERS.markInboundStatus==='function'){
   WMS_CARRIERS.markInboundStatus(deliveryId||'',status,hints);
  }
 }catch{}
}

function wmsInboundSave(){
 wmsInboundInvalidatePlanCache();
 try{localStorage.setItem(WMS_INBOUND_STORAGE_KEY,JSON.stringify(wmsInboundState));return true}
 catch{if(typeof toast==='function')toast('Nie udało się zapisać danych przyjęcia w przeglądarce. Zwolnij miejsce i ponów zapis.');return false}
}
function wmsInboundNextId(kind,prefix){
 const n=Number(wmsInboundState.seq[kind]||1);
 wmsInboundState.seq[kind]=n+1;
 return prefix+'-'+new Date().getFullYear()+'-'+String(n).padStart(4,'0');
}
function wmsInboundTodayCompact(){
 const d=new Date();
 return d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
}
function wmsInboundNewLpnCode(){
 const n=Number(wmsInboundState.seq.lpn||1);
 wmsInboundState.seq.lpn=n+1;
 return'WMS-LP-'+wmsInboundTodayCompact()+'-'+String(n).padStart(4,'0');
}

/* Deterministyczny 2-cyfrowy kod kontrolny lokalizacji (Check Digit) */
function wmsLocCheckDigit(loc){
 const s=String(loc||'').trim().toUpperCase();
 if(!s)return'--';
 let h=17;
 for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i)*(i+3))%9701;
 return String((h%97)+1).padStart(2,'0');
}

/* ==================== Pojemność kartonu półkowego i reguła konsolidacji FEFO (v2.8.0) ==================== */

function wmsNormExpDate(d){
 if(!d)return'';
 if(typeof d==='string')return d.slice(0,10);
 if(typeof iso==='function'){try{return iso(d)}catch{return''}}
 try{return new Date(d).toISOString().slice(0,10)}catch{return''}
}

function wmsCanConsolidateOnShelf(p,shelfExp,incomingExp){
 if(!p)return false;
 // Produkty niedatowane (!p.dated): ZAWSZE zezwalaj na dokładanie tego samego SKU do otwartego kartonu, niezależnie od LOT!
 if(!p.dated)return true;
 // Produkty datowane FEFO (p.dated === true): dopełniaj wyłącznie przy tej samej dacie ważności!
 const e1=wmsNormExpDate(shelfExp);
 const e2=wmsNormExpDate(incomingExp);
 return Boolean(e1&&e2&&e1===e2);
}

function wmsGetCartonCapacity(p,loc){
 if(!p)return 24;
 const level=loc?(+String(loc).slice(-1)||1):1;
 const kg=Math.max(0.05,Number(p.kg||0.4));
 const limKg=(typeof LIM!=='undefined'&&LIM[level])?LIM[level]:150;
 const maxByWeight=Math.max(1,Math.floor(limKg/kg));
 const locObj=loc&&Array.isArray(p.locs)?p.locs.find(x=>x.loc===loc):null;
 if(locObj&&Number(locObj.cap)>0){
  return Math.min(maxByWeight,Math.max(1,Math.round(Number(locObj.cap))));
 }
 let baseCap=Number(p.cartonCap||0);
 if(!baseCap){
  if(kg>=0.8)baseCap=24;
  else if(kg>=0.42)baseCap=30;
  else if(p.cat==='Biuro'||p.cat==='Elektronika')baseCap=50;
  else baseCap=24;
 }
 if(locObj&&locObj.qty>baseCap){
  baseCap=locObj.qty;
 }
 return Math.min(maxByWeight,Math.max(1,Math.round(baseCap)));
}

function wmsGetShelfFillInfo(p,loc,reservedQty=0){
 if(!p||!loc)return{qty:0,cap:24,maxByWeight:24,freeQty:24,pct:0,isOpenCarton:false};
 const level=+String(loc).slice(-1)||1;
 const kg=Math.max(0.05,Number(p.kg||0.4));
 const limKg=(typeof LIM!=='undefined'&&LIM[level])?LIM[level]:150;
 const maxByWeight=Math.max(1,Math.floor(limKg/kg));
 const qty=Array.isArray(p.locs)?p.locs.filter(l=>l.loc===loc).reduce((a,l)=>a+Math.max(0,Number(l.qty)||0),0):0;
 const cap=wmsGetCartonCapacity(p,loc);
 const effCap=Math.min(cap,maxByWeight);
 const freeQty=Math.max(0,effCap-qty-Math.max(0,Number(reservedQty)||0));
 const pct=Math.min(100,Math.round((qty/Math.max(1,effCap))*100));
 return{qty,cap:effCap,maxByWeight,freeQty,pct,isOpenCarton:qty>0&&freeQty>0};
}

/* ==================== Generator kodów 200... i wspólny AI Resolver kodów (v2.8.0) ==================== */

function wmsInboundCalcEan13(base12){
 const d=String(base12||'').replace(/\D/g,'').slice(0,12).padEnd(12,'0');
 const sum=[...d].reduce((a,c,i)=>a+Number(c)*(i%2?3:1),0);
 return d+String((10-(sum%10))%10);
}

function wmsInboundNormText(s){
 if(typeof plNorm==='function')return plNorm(s);
 return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/[^a-z0-9]+/g,' ').trim();
}

function wmsInboundCodeTaken(code){
 const c=String(code||'').trim();
 if(!c)return false;
 if(typeof byCode==='function'&&byCode(c))return true;
 return Object.values(wmsInboundState.internalBarcodes||{}).includes(c);
}

function wmsInboundNextProductSku(){
 let maxNum=1024;
 if(typeof prods!=='undefined'&&Array.isArray(prods)){
  for(const p of prods){
   const m=String(p.sku||'').match(/^SKU-(\d+)$/i);
   if(m){
    const num=Number(m[1]);
    if(num>=1000&&num<2000&&num>maxNum)maxNum=num;
   }
  }
 }
 let cand='SKU-'+(maxNum+1);
 while((typeof bySku!=='undefined'&&bySku[cand])||window.WmsStudio?.removed(cand)){maxNum++;cand='SKU-'+(maxNum+1);}
 return cand;
}

function wmsInboundGenUniqueInternalCode(skuHint=''){
 const skuDigits=String(skuHint||'').replace(/\D/g,'').slice(-4).padStart(4,'0');
 for(let attempt=0;attempt<40;attempt++){
  const seq=Number(wmsInboundState.seq.ean||1);
  wmsInboundState.seq.ean=seq+1;
  const candidate=wmsInboundCalcEan13('200'+skuDigits+String(seq).padStart(5,'0'));
  if(!wmsInboundCodeTaken(candidate))return candidate;
 }
 return wmsInboundCalcEan13('200'+skuDigits+String(Date.now()).slice(-5));
}

function wmsInboundGenInternalUnitCode(p){
 if(!p)return'';
 const saved=wmsInboundState.internalBarcodes?.[p.sku];
 if(saved){
  if(!Array.isArray(p.eans))p.eans=[];
  if(!p.eans.some(e=>e.code===saved))p.eans.push({code:saved,mult:1,internal:true});
  return saved;
 }
 const code=wmsInboundGenUniqueInternalCode(p.sku);
 if(!Array.isArray(p.eans))p.eans=[];
 if(!p.eans.some(e=>e.code===code))p.eans.push({code,mult:1,internal:true});
 if(!wmsInboundState.internalBarcodes)wmsInboundState.internalBarcodes={};
 wmsInboundState.internalBarcodes[p.sku]=code;
 wmsInboundSave();
 return code;
}

function wmsPersistNewProductRecord(np,initialLoc=null,initialQty=0){
 if(!np)return;
 if(typeof aiLoadWmsEdits==='function'&&typeof aiSaveWmsEdits==='function'){
  const ed=aiLoadWmsEdits();
  if(!Array.isArray(ed.addedProds))ed.addedProds=[];
  const primaryCode=np.eans?.[0]?.code||'';
  const entry={
   sku:np.sku,
   name:np.name,
   gallery:np.gallery,logo:np.logo,model:np.model||'',
   description:String(np.description||''),
   cat:np.cat,
   brand:np.brand||'',condition:np.condition||'',
   price:Number(np.price??0),
   cost:Number(np.cost??0),
   qty:Math.max(0,Math.round(Number(initialQty)||0)),
   min:Math.max(1,Math.round(Number(np.min||10))),
   kg:Math.max(0.05,Number(np.kg||0.5)),
   dims:Array.isArray(np.dims)&&np.dims.length===3?np.dims.map(n=>Math.max(1,Number(n)||10)):[20,15,10],
   dated:Boolean(np.dated),
   cartonCap:Math.max(1,Math.round(Number(np.cartonCap||24))),
   supplierCode:np.supplierCode||'',
   img:String(np.img||''),
   ean:primaryCode,
   eans:(np.eans||[]).map(e=>({code:e.code,mult:Number(e.mult||1),internal:Boolean(e.internal)})),
   loc:initialLoc||null,
   publications:np.publications&&typeof np.publications==='object'?JSON.parse(JSON.stringify(np.publications)):{}
  };
  const idx=ed.addedProds.findIndex(x=>x.sku===np.sku);
  if(idx>=0)ed.addedProds[idx]=entry;
  else ed.addedProds.push(entry);
  aiSaveWmsEdits(ed);
 }
}

function wmsCreatePersistentProduct(spec={}){
 const sku=String(spec.sku||wmsInboundNextProductSku()).trim().toUpperCase();
 const name=String(spec.name||sku).trim();
 const description=String(spec.description||'').trim();
 const cat=(typeof CAT!=='undefined'&&CAT[spec.cat])?spec.cat:'Dom';
 const kg=Math.max(0.05,Number(spec.kg||spec.weightKg||0.5));
 const dims=Array.isArray(spec.dims)&&spec.dims.length===3?spec.dims.map(n=>Math.max(1,Number(n)||10)):[20,15,10];
 const price=Math.max(0,Number(spec.price??49));
 const cost=spec.cost!==undefined&&spec.cost!==''&&Number.isFinite(Number(spec.cost))?Math.max(0,Number(spec.cost)):Math.round(price*0.55);
 const min=Math.max(1,Math.round(Number(spec.min||10)));
 const cartonCap=Math.max(1,Math.round(Number(spec.cartonCap||24)));
 const dated=Boolean(spec.dated||cat==='Kosmetyki');
 const initQty=Math.max(0,Math.round(Number(spec.qty||0)));
 const img=String(spec.img||'').trim();
 let code=String(spec.ean||spec.code||'').replace(/\D/g,'');
 if(!code||code.length<8){
  code=wmsInboundGenUniqueInternalCode(sku);
 }
 const isInternal=code.startsWith('200');
 let shelf=null;
 if(initQty>0){
  shelf=(spec.loc&&typeof ALL!=='undefined'&&ALL.includes(spec.loc)&&!locMap[spec.loc])
   ?spec.loc
   :(typeof freeLocs==='function'?freeLocs()[0]||null:null);
 }
 const locs=shelf&&initQty>0?[{loc:shelf,qty:initQty,lot:'NEW',exp:dated&&typeof day==='function'?day(240):null,cap:Math.max(cartonCap,initQty)}]:[];
 const np={
  sku,name,description,cat,min,dated,locs,gallery:spec.gallery,logo:spec.logo,model:spec.model||'',brand:spec.brand||'',condition:spec.condition||'',
  unassignedQty:(!shelf&&initQty>0)?initQty:0,
  isBase:true,
  img,
  publications:spec.publications&&typeof spec.publications==='object'?{...spec.publications}:{},
  eans:[{code,mult:1,internal:isInternal}],
  dims,
  kg,price,cost,res:0,
  serial:cat==='Elektronika',sn:[],
  out30:18,abc:'B',weekly:[4,5,6,5,5,4,6,5],
  cartonCap,
  supplierCode:String(spec.supplierCode||'').trim(),
  get qty(){return this.locs.length?this.locs.reduce((a,l)=>a+l.qty,0):(this.unassignedQty||0);}
 };
 if(typeof prods!=='undefined'&&typeof bySku!=='undefined'){
  if(!bySku[sku]){
   prods.push(np);
   bySku[sku]=np;
  }
 }
 if(isInternal){
  if(!wmsInboundState.internalBarcodes)wmsInboundState.internalBarcodes={};
  wmsInboundState.internalBarcodes[sku]=code;
 }
 if(np.supplierCode){
  if(!wmsInboundState.supplierCodes)wmsInboundState.supplierCodes={};
  wmsInboundState.supplierCodes[wmsInboundNormText(np.supplierCode)]=sku;
 }
 wmsInboundSave();
 wmsPersistNewProductRecord(np,shelf,initQty);
 if(typeof rebuild==='function')rebuild();
 return{product:np,sku,code,isInternal};
}

function wmsFindExistingProductForCode(spec={}){
 if(typeof prods==='undefined'||!Array.isArray(prods))return null;
 const skuRaw=String(spec.sku||'').trim().toUpperCase();
 if(skuRaw&&typeof bySku!=='undefined'&&bySku[skuRaw])return bySku[skuRaw];
 const eanRaw=String(spec.ean||spec.code||'').trim();
 if(eanRaw&&typeof byCode==='function'){
  const hit=byCode(eanRaw);
  if(hit?.p)return hit.p;
 }
 const supRaw=String(spec.supplierCode||'').trim();
 if(supRaw){
  const supNorm=wmsInboundNormText(supRaw);
  const mappedSku=wmsInboundState.supplierCodes?.[supNorm];
  if(mappedSku&&typeof bySku!=='undefined'&&bySku[mappedSku])return bySku[mappedSku];
  const bySup=prods.find(p=>p.supplierCode&&wmsInboundNormText(p.supplierCode)===supNorm);
  if(bySup)return bySup;
 }
 const nameRaw=String(spec.name||'').trim();
 if(nameRaw){
  const qn=wmsInboundNormText(nameRaw);
  if(qn.length>=3){
   const exact=prods.find(p=>wmsInboundNormText(p.name)===qn);
   if(exact)return exact;
   const qToks=qn.split(/\s+/).filter(t=>t.length>=2);
   if(qToks.length){
    let best=null,bestScore=0;
    for(const p of prods){
     const pn=wmsInboundNormText(p.name);
     const pToks=pn.split(/\s+/).filter(t=>t.length>=2);
     if(!pToks.length)continue;
     const common=qToks.filter(t=>pToks.includes(t)).length;
     const ratio=common/Math.max(qToks.length,pToks.length);
     if(ratio>=0.85&&ratio>bestScore){bestScore=ratio;best=p;}
    }
    if(best)return best;
   }
  }
 }
 return null;
}

/* Wspólny resolver kodów WMS v2.8.0:
   - matched_existing: produkt istnieje w WMS i ma już przypisany kod (EAN lub zapisany 200...)
   - assigned_internal_existing: produkt istnieje w WMS, ale brakuje mu kodu (lub brak EAN od dostawcy) -> nadaje unikalny 200... i zapisuje
   - created_new_product: nowy produkt spoza kartoteki -> zakłada trwałą kartotekę SKU-10XX i nadaje unikalny 200...
   - preview_new_product (gdy createIfMissing: false): podgląd dla formularza przed zapisem */
function wmsAiResolveOrAssignCode(spec={}){
 const createIfMissing=spec.createIfMissing!==false;
 const missingSupplierEan=spec.hasBarcode===false||Boolean(spec.missingSupplierEan);
 const existing=wmsFindExistingProductForCode(spec);
 const supNorm=spec.supplierCode?wmsInboundNormText(spec.supplierCode):'';

 if(existing){
  const savedInt=wmsInboundState.internalBarcodes?.[existing.sku]||'';
  if(supNorm){
   if(!wmsInboundState.supplierCodes)wmsInboundState.supplierCodes={};
   wmsInboundState.supplierCodes[supNorm]=existing.sku;
  }
  if(missingSupplierEan){
   if(savedInt){
    if(!existing.eans.some(e=>e.code===savedInt))existing.eans.push({code:savedInt,mult:1,internal:true});
    return{status:'matched_existing',sku:existing.sku,code:savedInt,product:existing,isInternal:true,reason:'Zapisany kod wewnętrzny 200… z kartoteki WMS'};
   }
   const code=wmsInboundGenInternalUnitCode(existing);
   return{status:'assigned_internal_existing',sku:existing.sku,code,product:existing,isInternal:true,reason:'Nadano nowy kod wewnętrzny 200… (brak EAN od dostawcy)'};
  }
  const existingCode=savedInt||existing.eans?.find(e=>e.mult===1)?.code||existing.eans?.[0]?.code||'';
  if(existingCode){
   return{status:'matched_existing',sku:existing.sku,code:existingCode,product:existing,isInternal:existingCode.startsWith('200'),reason:'Dopasowano istniejący kod w kartotece WMS'};
  }
  const code=wmsInboundGenInternalUnitCode(existing);
  return{status:'assigned_internal_existing',sku:existing.sku,code,product:existing,isInternal:true,reason:'Produkt w WMS bez kodu — nadano kod wewnętrzny 200…'};
 }

 if(!createIfMissing){
  const nextSku=wmsInboundNextProductSku();
  const code=wmsInboundGenUniqueInternalCode(nextSku);
  wmsInboundSave();
  return{status:'preview_new_product',sku:nextSku,code,product:null,isInternal:true,reason:'Nowy towar spoza kartoteki — przygotowano unikalny kod 200…'};
 }

 const created=wmsCreatePersistentProduct(spec);
 return{
  status:'created_new_product',
  sku:created.sku,
  code:created.code,
  product:created.product,
  isInternal:created.isInternal,
  reason:'Utworzono nową kartotekę '+created.sku+' i nadano kod wewnętrzny '+created.code
 };
}

/* Kompaktowy, deterministyczny kod 2D QR (SVG 21x21) bez zewnętrznych bibliotek */
function wmsSimpleQrSvg(payload,sizePx=76){
 const text=String(payload||'WMS');
 const N=21;
 const grid=Array.from({length:N},()=>Array(N).fill(null));
 const putFinder=(r0,c0)=>{
  for(let dr=-1;dr<=7;dr++)for(let dc=-1;dc<=7;dc++){
   const r=r0+dr,c=c0+dc;
   if(r<0||c<0||r>=N||c>=N)continue;
   if(dr===-1||dr===7||dc===-1||dc===7)grid[r][c]=0;
   else if(dr===0||dr===6||dc===0||dc===6||(dr>=2&&dr<=4&&dc>=2&&dc<=4))grid[r][c]=1;
   else grid[r][c]=0;
  }
 };
 putFinder(0,0);putFinder(0,N-7);putFinder(N-7,0);
 for(let i=8;i<N-8;i++){grid[6][i]=i%2===0?1:0;grid[i][6]=i%2===0?1:0;}
 grid[N-8][8]=1;
 const bits=[];
 let h=2166136261>>>0;
 for(let i=0;i<text.length;i++){
  const ch=text.charCodeAt(i);
  h^=ch;h=Math.imul(h,16777619)>>>0;
  for(let b=7;b>=0;b--)bits.push((ch>>b)&1);
 }
 let s=h||0x9e3779b9;
 while(bits.length<320){
  s^=s<<13;s^=s>>>17;s^=s<<5;
  bits.push((s>>>0)&1);
 }
 let bi=0;
 for(let r=0;r<N;r++){
  for(let c=0;c<N;c++){
   if(grid[r][c]!==null)continue;
   const bit=bits[bi++%bits.length];
   grid[r][c]=((r+c)%2===0)?(bit^1):bit;
  }
 }
 let rects='';
 for(let r=0;r<N;r++)for(let c=0;c<N;c++)if(grid[r][c]===1)rects+=`<rect x="${c+1}" y="${r+1}" width="1" height="1" fill="#000"/>`;
 return`<svg class="wms-qr-svg" viewBox="0 0 ${N+2} ${N+2}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="Kod 2D QR" data-qr-payload="${esc(text)}"><rect width="${N+2}" height="${N+2}" fill="#fff"/>${rects}</svg>`;
}

function wmsInboundOutstanding(po,line){
 const got=wmsInboundState.receipts.filter(r=>r.poId===po.id).flatMap(r=>r.lines||[])
  .filter(x=>x.sku===line.sku).reduce((a,x)=>a+(Number.isInteger(x.actual)?x.actual:0),0);
 return Math.max(0,Number(line.qty||0)-got);
}
function wmsInboundActiveReceipt(poId){return wmsInboundState.receipts.find(r=>r.poId===poId&&r.status==='arrived')}
function wmsInboundPOOpen(po){return Boolean(po&&['draft','ordered','receiving','partial'].includes(po.status))}
function wmsInboundTrackLpnApplied(p,key){
 if(!p||!key)return;
 if(!p._appliedInboundLpns)Object.defineProperty(p,'_appliedInboundLpns',{value:new Set(),enumerable:false,configurable:true});
 p._appliedInboundLpns.add(key);
}
function wmsInboundRestoreLocType(loc,beforeType){
 if(!loc)return;
 const defType=String(loc).endsWith('3')?'Zapas':'Sprzedaż';
 if(beforeType&&beforeType!=='Kwarantanna'&&beforeType!==defType)locType[loc]=beforeType;
 else delete locType[loc];
}
function wmsInboundPOStatusText(s){
 return({draft:'Szkic',ordered:'Zamówione ręcznie',receiving:'Na rampie',partial:'Przyjęcie częściowe',received:'Przyjęte',closed:'Zamknięte z niedoborem',cancelled:'Anulowane',arrived:'Na rampie',open:'Do wykonania',done:'Zakończone'})[s]||s;
}
function wmsInboundLpnStatusText(s){
 return({received:'Oczekuje na odkładanie',putaway_pending:'Zwolnione z kwarantanny',putaway:'Odłożone',quarantine:'Kwarantanna',written_off:'Odpisane'})[s]||s;
}
function wmsInboundPill(s,isLpn=false){
 const cls=({draft:'p-n',ordered:'p-b',receiving:'p-o',partial:'p-o',received:'p-g',closed:'p-n',cancelled:'p-r',arrived:'p-o',open:'p-b',done:'p-g',putaway_pending:'p-o',quarantine:'p-r',putaway:'p-g',written_off:'p-n'})[s]||'p-n';
 const label=isLpn?wmsInboundLpnStatusText(s):wmsInboundPOStatusText(s);
 return'<span class="pill '+cls+'">'+esc(label)+'</span>';
}
function wmsInboundLineSummary(po){
 return(po.lines||[]).map(l=>esc(bySku[l.sku]?.name||l.sku)+' ×'+l.qty+(l.hasBarcode===false?' <span class="pill p-o">Brak EAN</span>':'')).join('<br>');
}
function wmsInboundProductOptions(selected){
 return prods.map(p=>'<option value="'+esc(p.sku)+'" '+(p.sku===selected?'selected':'')+'>'+esc(p.name)+' ('+esc(p.sku)+')</option>').join('');
}

/* ==================== Zamówienia zakupu (PO) i szybki odbiór z Centrum Kurierów ==================== */

function wmsInboundEnsureDeliveryItemsInCatalog(rawItems){
 if(!Array.isArray(rawItems))return[];
 const out=[];
 for(const it of rawItems){
  if(!it)continue;
  if(it.sku&&bySku[it.sku]){out.push(it);continue;}
  if(it.name||it.sku){
   const res=wmsAiResolveOrAssignCode({
    sku:it.sku||'',name:it.name||it.sku,ean:it.ean||'',
    supplierCode:it.supplierCode||'',kg:it.weightKg||0.5,
    cat:it.cat||'Dom',hasBarcode:it.hasBarcode!==false,createIfMissing:true
   });
   out.push({...it,sku:res.sku,name:res.product?.name||it.name||res.sku,ean:it.hasBarcode===false?'':(it.ean||res.code)});
  }
 }
 return out;
}

function wmsInboundNewPurchaseOrder(initialSku,prefill){
 initialSku=bySku[initialSku]?initialSku:(prods[0]?.sku||'');
 const pf=prefill&&typeof prefill==='object'?prefill:{};
 const preItems=wmsInboundEnsureDeliveryItemsInCatalog(Array.isArray(pf.items)?pf.items:[]);
 const qty=initialSku&&bySku[initialSku]?Math.max(bySku[initialSku].min*3-bySku[initialSku].qty,bySku[initialSku].min):1;
 const defDock=Math.max(1,Math.min(4,Number(pf.dock)||1));
 const catOpts=(typeof CAT!=='undefined'?Object.keys(CAT):['Dom','Biuro','Sport','Elektronika','Kosmetyki']).map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');

 modal('<form class="form wms-wide" id="wms-po-form">'+
  '<h2>Projekt zamówienia do dostawcy</h2><p class="muted">WMS zapisze projekt, pozycje z dostawy i termin. Możesz wybrać produkty z magazynu lub dodać zupełnie nowy towar — AI sprawdzi duplikaty i nada unikalny kod 200…</p>'+
  '<div class="wms-fields"><label>Dostawca<input type="text" name="supplier" required maxlength="80" placeholder="Nazwa hurtowni" value="'+esc(pf.supplier||'')+'"></label>'+
  '<label>Numer zamówienia dostawcy<input type="text" name="supplierNo" maxlength="60" placeholder="Opcjonalnie" value="'+esc(pf.supplierNo||'')+'"></label>'+
  '<label>Planowana data dostawy<input type="date" name="date" required value="'+esc(pf.date||iso(day(3)))+'"></label>'+
  '<label>Godzina przyjazdu<input type="time" name="time" value="'+esc(pf.time||'09:00')+'" required></label>'+
  '<label>Rampa<select name="dock">'+[1,2,3,4].map(d=>'<option value="'+d+'" '+(d===defDock?'selected':'')+'>Rampa '+d+'</option>').join('')+'</select></label>'+
  '<label>Awizacja / numer ASN<input type="text" name="asn" maxlength="100" placeholder="Opcjonalny numer od dostawcy" value="'+esc(pf.asn||'')+'"></label>'+
  '<label>SSCC-18 dostawcy z ASN (opcjonalnie)<input type="text" name="supplierSscc" maxlength="18" inputmode="numeric" placeholder="18 cyfr z etykiety palety dostawcy" value="'+esc(pf.supplierSscc||'')+'"></label></div>'+
  '<div class="wms-lines-head"><b>Pozycje zamówienia</b><div class="act"><button type="button" class="btn" id="wms-po-add">Dodaj produkt</button><button type="button" class="btn" id="wms-po-add-new">+ Nowy produkt (spoza magazynu)</button></div></div><div id="wms-po-lines"></div>'+
  '<div class="act"><button class="btn dark">Zapisz szkic</button><button type="button" class="btn ghost" onclick="close_()">Anuluj</button></div></form>');

 const f=$('#wms-po-form'),list=$('#wms-po-lines');
 const addLine=(sku,quantity,cost,meta={})=>{
  const row=document.createElement('div');row.className='wms-po-line';
  row.dataset.mode='existing';
  row.dataset.hasBarcode=meta.hasBarcode===false?'0':'1';
  row.dataset.ean=meta.ean||'';
  row.dataset.supplierCode=meta.supplierCode||'';
  row.dataset.lot=meta.lot||'';
  row.dataset.expiry=meta.expiry||'';
  row.dataset.packaging=meta.packaging||'';
  row.dataset.weightKg=meta.weightKg?String(meta.weightKg):'';
  const badge=meta.hasBarcode===false?'<small class="warn" style="grid-column:1/-1">Brak kodu EAN od dostawcy — wymagany re-labeling przy odbiorze'+(meta.supplierCode?' (kod dost.: '+esc(meta.supplierCode)+')':'')+'</small>':'';
  row.innerHTML='<select name="sku" aria-label="Produkt">'+wmsInboundProductOptions(sku||initialSku)+'</select>'+
   '<input name="qty" type="number" min="1" step="1" value="'+(quantity||1)+'" aria-label="Zamawiana ilość">'+
   '<input name="cost" type="number" min="0" step="0.01" value="'+(cost||'')+'" placeholder="Koszt / szt. (opcjonalnie)" aria-label="Koszt zakupu">'+
   '<div class="act"><button type="button" class="btn ghost" data-wms-po-check-code title="Sprawdź lub nadaj kod produktu">AI: Kod</button><button type="button" class="btn ghost" data-wms-remove-line aria-label="Usuń pozycję">Usuń</button></div>'+
   '<small class="muted wms-po-code-msg" style="grid-column:1/-1"></small>'+badge;
  list.append(row);
 };

 const addNewProdLine=()=>{
  const row=document.createElement('div');row.className='wms-po-line is-new-prod';
  row.dataset.mode='new';
  row.innerHTML=
   '<div class="wms-new-prod-badge"><span class="pill p-b">+ Nowy produkt (spoza kartoteki)</span><small class="muted">Przy zapisie WMS utworzy nową kartotekę SKU i trwały kod 200…</small></div>'+
   '<input type="text" name="newName" required maxlength="80" placeholder="Nazwa nowego produktu (np. Lampka biurkowa Pro)" aria-label="Nazwa nowego produktu">'+
   '<select name="newCat" aria-label="Kategoria">'+catOpts+'</select>'+
   '<input name="newKg" type="number" min="0.05" step="0.05" value="0.5" placeholder="Waga kg" aria-label="Waga 1 szt. (kg)">'+
   '<input name="qty" type="number" min="1" step="1" value="20" aria-label="Ilość">'+
   '<div class="wms-scan-row"><input type="text" name="newCode" maxlength="20" placeholder="Kod EAN lub kliknij AI: Sprawdź / nadaj" aria-label="Kod produktu"><button type="button" class="btn" data-wms-po-check-code>AI: Sprawdź / nadaj kod</button></div>'+
   '<input name="cost" type="number" min="0" step="0.01" placeholder="Koszt / szt. (opcjonalnie)" aria-label="Koszt zakupu">'+
   '<button type="button" class="btn ghost" data-wms-remove-line aria-label="Usuń pozycję">Usuń</button>'+
   '<small class="muted wms-po-code-msg" style="grid-column:1/-1"></small>';
  list.append(row);
  row.querySelector('[name=newName]')?.focus();
 };

 if(preItems.length){
  preItems.forEach(it=>addLine(it.sku,it.qty,'',it));
 }else{
  addLine(initialSku,qty,'',{});
 }
 $('#wms-po-add').onclick=()=>addLine(initialSku,1,'',{});
 $('#wms-po-add-new').onclick=()=>addNewProdLine();

 list.onclick=e=>{
  if(e.target.closest('[data-wms-remove-line]')){
   if(list.children.length<=1)return toast('Zamówienie musi mieć co najmniej jedną pozycję');
   e.target.closest('.wms-po-line').remove();
   return;
  }
  const chkBtn=e.target.closest('[data-wms-po-check-code]');
  if(chkBtn){
   const row=chkBtn.closest('.wms-po-line');
   const msgEl=row?.querySelector('.wms-po-code-msg');
   if(row?.dataset.mode==='new'){
    const nm=row.querySelector('[name=newName]')?.value.trim()||'';
    const curCode=row.querySelector('[name=newCode]')?.value.trim()||'';
    if(!nm&&!curCode)return toast('Wpisz nazwę nowego produktu, aby AI mogło sprawdzić kod');
    const res=wmsAiResolveOrAssignCode({name:nm,ean:curCode,createIfMissing:false});
    const codeIn=row.querySelector('[name=newCode]');
    if(codeIn)codeIn.value=res.code;
    if(msgEl){
     if(res.status==='matched_existing'){
      msgEl.innerHTML='<span class="pill p-g">✓ Już istnieje w WMS</span> Dopasowano: <b>'+esc(res.product.name)+'</b> ('+esc(res.sku)+') · kod <code>'+esc(res.code)+'</code> (nie powstanie duplikat)';
     }else{
      msgEl.innerHTML='<span class="pill p-b">Nowy produkt</span> Przygotowano unikalny kod wewnętrzny <code>'+esc(res.code)+'</code> (zapisany po zatwierdzeniu PO)';
     }
    }
   }else if(row){
    const sku=row.querySelector('[name=sku]')?.value;
    const noEan=row.dataset.hasBarcode==='0';
    const res=wmsAiResolveOrAssignCode({sku,hasBarcode:!noEan,createIfMissing:false});
    if(msgEl){
     msgEl.innerHTML=(res.status==='assigned_internal_existing'?'<span class="pill p-b">Nadano 200…</span> ':'<span class="pill p-g">✓ Kod w WMS</span> ')+'<code>'+esc(res.code)+'</code> · '+esc(res.reason);
    }
    if(noEan){row.dataset.ean=res.code;}
   }
  }
 };

 f.onsubmit=e=>{
  e.preventDefault();
  if(!f.supplier.value.trim())return toast('Wpisz nazwę dostawcy');
  const lines=[];
  const createdNames=[];
  for(const row of [...list.querySelectorAll('.wms-po-line')]){
   const qVal=Number(row.querySelector('[name=qty]').value);
   const costRaw=row.querySelector('[name=cost]')?.value??'';
   const costVal=costRaw===''?null:Number(costRaw);
   if(!Number.isInteger(qVal)||qVal<1||(costVal!==null&&(!Number.isFinite(costVal)||costVal<0))){
    return toast('Sprawdź ilość i koszt w każdej pozycji');
   }
   if(row.dataset.mode==='new'){
    const nm=row.querySelector('[name=newName]')?.value.trim()||'';
    const cat=row.querySelector('[name=newCat]')?.value||'Dom';
    const kg=Math.max(0.05,Number(row.querySelector('[name=newKg]')?.value||0.5));
    const typedCode=row.querySelector('[name=newCode]')?.value.trim()||'';
    if(!nm)return toast('Wpisz nazwę nowego produktu');
    const res=wmsAiResolveOrAssignCode({name:nm,cat,kg,ean:typedCode,createIfMissing:true});
    if(res.status==='created_new_product')createdNames.push(`${res.product.name} (${res.sku} · ${res.code})`);
    lines.push({
     sku:res.sku,qty:qVal,cost:costVal,
     hasBarcode:true,ean:res.code,supplierCode:'',lot:'',expiry:'',packaging:'',weightKg:kg
    });
   }else{
    const sku=row.querySelector('[name=sku]').value;
    if(!bySku[sku])return toast('Wybierz poprawny produkt');
    lines.push({
     sku,qty:qVal,cost:costVal,
     hasBarcode:row.dataset.hasBarcode==='0'?false:true,
     ean:row.dataset.ean||'',
     supplierCode:row.dataset.supplierCode||'',
     lot:row.dataset.lot||'',
     expiry:row.dataset.expiry||'',
     packaging:row.dataset.packaging||'',
     weightKg:row.dataset.weightKg?Number(row.dataset.weightKg):null
    });
   }
  }
  const merged=new Map();
  for(const line of lines){
   const prev=merged.get(line.sku);
   if(prev){prev.qty+=line.qty;if(line.hasBarcode===false)prev.hasBarcode=false;}
   else merged.set(line.sku,{...line});
  }
  const sscc=f.supplierSscc.value.replace(/\D/g,'').slice(0,18);
  const po={id:wmsInboundNextId('po','PO'),supplier:f.supplier.value.trim(),supplierNo:f.supplierNo.value.trim(),asn:f.asn.value.trim(),supplierSscc:sscc,deliveryId:pf.deliveryId||'',expectedDate:f.date.value,time:f.time.value,dock:Number(f.dock.value),status:'draft',createdAt:new Date().toISOString(),lines:[...merged.values()]};
  wmsInboundState.purchaseOrders.unshift(po);wmsInboundSave();
  log('Zakupy','Utworzono szkic '+po.id+' dla '+po.supplier+' ('+po.lines.length+' poz.)'+(createdNames.length?' · nowe SKU: '+createdNames.join(', '):''));
  close_();render();
  toast('Szkic '+po.id+' zapisany ('+po.lines.length+' poz.)'+(createdNames.length?' · utworzono '+createdNames.length+' nowe SKU z kodem 200…':''));
 };
}

/* 1-klik: utworzenie PO+PZ z awizacji Centrum Kurierów i natychmiastowe otwarcie ekranu kontroli + etykietowania */
function wmsInboundQuickReceiveFromCarrier(delivery){
 if(!delivery)return;
 if(delivery.transportStatus==='received'){
  if(typeof toast==='function')toast('Ta dostawa została już przyjęta na stan magazynu.');
  return;
 }
 const existingPo=wmsInboundState.purchaseOrders.find(po=>
  po.status!=='cancelled'&&(
   (delivery.id&&po.deliveryId===delivery.id)||
   (delivery.poNumber&&(po.id===delivery.poNumber||po.supplierNo===delivery.poNumber))||
   (delivery.tracking&&po.asn===delivery.tracking)
  )
 );
 if(existingPo&&['received','closed'].includes(existingPo.status)){
  wmsInboundSyncCarrierStatus(delivery.id,'received',{poNumber:existingPo.supplierNo||existingPo.id,tracking:existingPo.asn});
  if(typeof toast==='function')toast('Zamówienie '+existingPo.id+' zostało już w całości przyjęte.');
  return;
 }
 if(existingPo&&existingPo.status==='receiving'&&existingPo.activeReceiptId){
  wmsInboundReceiveDialog(existingPo.activeReceiptId);
  return;
 }
 const rawItems=wmsInboundEnsureDeliveryItemsInCatalog(Array.isArray(delivery.items)?delivery.items:[]);
 const items=rawItems.length?rawItems:[{sku:prods[0]?.sku||'SKU-1001',qty:Number(delivery.unitsCount)||20,hasBarcode:true,ean:prods[0]?.eans?.[0]?.code||'',lot:'',expiry:''}];
 const sscc=String(delivery.supplierSscc||'').replace(/\D/g,'').slice(0,18);

 let po=existingPo;
 if(!po){
  const mergedLines=new Map();
  for(const it of items){
   const lineQty=Math.max(1,Number(it.qty)||1);
   const prev=mergedLines.get(it.sku);
   if(prev){
    prev.qty+=lineQty;
    if(it.hasBarcode===false||it.requiresUnitBarcode){prev.hasBarcode=false;prev.requiresUnitBarcode=true;}
   }else{
    mergedLines.set(it.sku,{
     sku:it.sku,qty:lineQty,cost:null,
     hasBarcode:it.hasBarcode===false?false:true,
     ean:it.ean||'',supplierCode:it.supplierCode||'',
     lot:it.lot||'',expiry:it.expiry||'',packaging:it.packaging||'',
     weightKg:it.weightKg||null,requiresUnitBarcode:Boolean(it.requiresUnitBarcode||it.hasBarcode===false)
    });
   }
  }
  po={
   id:wmsInboundNextId('po','PO'),
   supplier:delivery.supplier||'Dostawca',
   supplierNo:delivery.poNumber||'',
   asn:delivery.tracking||'',
   supplierSscc:sscc,
   deliveryId:delivery.id||'',
   expectedDate:delivery.date||iso(new Date()),
   time:delivery.windowStart||now(),
   dock:Math.max(1,Math.min(4,Number(delivery.ramp)||1)),
   status:'receiving',
   createdAt:new Date().toISOString(),
   orderedAt:new Date().toISOString(),
   sendMethod:'carrier_asn',
   lines:[...mergedLines.values()]
  };
  wmsInboundState.purchaseOrders.unshift(po);
 }else if(delivery.id&&!po.deliveryId){
  po.deliveryId=delivery.id;
 }
 const outstandingLines=(po.lines||[]).map(l=>({...l,remaining:wmsInboundOutstanding(po,l)})).filter(l=>l.remaining>0);
 if(!outstandingLines.length){
  po.status='received';
  wmsInboundSave();
  wmsInboundSyncCarrierStatus(delivery.id||po.deliveryId,'received',{poNumber:po.supplierNo||po.id,tracking:po.asn});
  render();
  if(typeof toast==='function')toast('Wszystkie pozycje z '+po.id+' zostały już przyjęte.');
  return;
 }
 const receipt={
  id:wmsInboundNextId('receipt','PZ'),
  poId:po.id,
  supplier:po.supplier,
  dock:Math.max(1,Math.min(4,Number(delivery.ramp||po.dock)||1)),
  date:iso(new Date()),
  time:now(),
  reference:sscc||delivery.tracking||po.asn||'',
  supplierSscc:sscc||po.supplierSscc||'',
  deliveryId:delivery.id||po.deliveryId||'',
  note:delivery.note?`Z awizacji ${delivery.poNumber}: ${delivery.note}`:`Przyjęcie na rampie z awizacji ${delivery.poNumber||delivery.id}`,
  status:'arrived',
  arrivedAt:new Date().toISOString(),
  lines:outstandingLines.map(l=>({
   sku:l.sku,
   expected:l.remaining,
   actual:null,damaged:null,good:null,
   lot:l.lot||'',expiry:l.expiry||'',
   hasBarcode:l.hasBarcode===false?false:true,
   ean:l.ean||'',supplierCode:l.supplierCode||'',
   requiresUnitBarcode:Boolean(l.requiresUnitBarcode||l.hasBarcode===false),
   labelCount:1
  }))
 };
 wmsInboundState.receipts.unshift(receipt);
 po.status='receiving';
 po.activeReceiptId=receipt.id;
 wmsInboundSave();
 if(delivery.transportStatus!=='at_ramp'){
  wmsInboundSyncCarrierStatus(delivery.id||po.deliveryId,'at_ramp',{poNumber:po.supplierNo||po.id,tracking:po.asn});
 }
 log('Przyjęcie',`${receipt.id}: szybki odbiór na rampie ${receipt.dock} (${po.supplier} · ${receipt.lines.length} poz.)`);
 render();
 wmsInboundReceiveDialog(receipt.id);
}

function wmsInboundMarkOrderedAsk(id){
 const po=wmsInboundState.purchaseOrders.find(x=>x.id===id);if(!po||po.status!=='draft')return;
 modal('<div class="form"><h2>Oznaczyć '+esc(po.id)+' jako zamówione?</h2><p>'+esc(po.supplier)+' · '+po.lines.reduce((a,x)=>a+x.qty,0)+' szt.</p>'+
  '<p class="muted">To potwierdza, że wysłałeś zamówienie poza WMS. System nie wysyła e-maila ani EDI.</p>'+
  '<div class="act"><button class="btn dark" data-act="wmsInboundMarkOrdered:'+esc(po.id)+'">Tak, oznacz jako zamówione</button><button type="button" class="btn ghost" onclick="close_()">Anuluj</button></div></div>');
}
function wmsInboundMarkOrdered(id){
 const po=wmsInboundState.purchaseOrders.find(x=>x.id===id);if(!po||po.status!=='draft')return;
 po.status='ordered';po.orderedAt=new Date().toISOString();po.sendMethod='manual_outside_wms';
 wmsInboundSave();log('Zakupy',po.id+': oznaczono jako wysłane ręcznie');close_();render();toast(po.id+' oznaczone jako zamówione ręcznie');
}
function wmsInboundCancelAsk(id){
 const po=wmsInboundState.purchaseOrders.find(x=>x.id===id);if(!po||po.status!=='draft')return;
 modal('<div class="form"><h2>Anulować szkic '+esc(po.id)+'?</h2><p>'+esc(po.supplier)+'</p><div class="act"><button class="btn dark" data-act="wmsInboundCancel:'+esc(po.id)+'">Tak, anuluj szkic</button><button type="button" class="btn ghost" onclick="close_()">Zostaw</button></div></div>');
}
function wmsInboundCancel(id){
 const po=wmsInboundState.purchaseOrders.find(x=>x.id===id);if(!po||po.status!=='draft')return;
 po.status='cancelled';po.cancelledAt=new Date().toISOString();wmsInboundSave();log('Zakupy',po.id+': anulowano szkic');close_();render();toast('Szkic anulowany');
}
function wmsInboundCloseShortAsk(id){
 const po=wmsInboundState.purchaseOrders.find(x=>x.id===id);if(!po||po.status!=='partial')return;
 const rem=po.lines.reduce((a,l)=>a+wmsInboundOutstanding(po,l),0);
 modal('<div class="form"><h2>Zamknąć '+esc(po.id)+' z niedoborem?</h2><p>'+esc(po.supplier)+' · brakujące '+rem+' szt. nie zostaną już dostarczone.</p><div class="act"><button class="btn dark" data-act="wmsInboundCloseShort:'+esc(po.id)+'">Tak, zamknij zamówienie</button><button type="button" class="btn ghost" onclick="close_()">Anuluj</button></div></div>');
}
function wmsInboundCloseShort(id){
 const po=wmsInboundState.purchaseOrders.find(x=>x.id===id);if(!po||po.status!=='partial')return;
 po.status='closed';po.closedAt=new Date().toISOString();wmsInboundSave();log('Zakupy',po.id+': zamknięto z niedoborem');close_();render();toast(po.id+' zamknięte z niedoborem');
}
function wmsInboundArrivalDialog(poId){
 const po=wmsInboundState.purchaseOrders.find(x=>x.id===poId);
 if(!po||!['ordered','partial'].includes(po.status))return toast('Najpierw oznacz projekt jako zamówiony ręcznie');
 if(wmsInboundActiveReceipt(poId))return toast('Ta dostawa ma już otwarty odbiór z rampy');
 const outstanding=(po.lines||[]).map(l=>({...l,remaining:wmsInboundOutstanding(po,l)})).filter(l=>l.remaining>0);
 if(!outstanding.length)return toast('Nie ma już pozycji do przyjęcia');
 modal('<form class="form wms-wide" id="wms-arrival-form"><h2>Przyjazd dostawy '+esc(po.id)+'</h2>'+
  '<p>'+esc(po.supplier)+' · oczekiwano '+po.lines.map(l=>esc(bySku[l.sku]?.name||l.sku)+' ×'+wmsInboundOutstanding(po,l)).join(', ')+'</p>'+
  '<div class="wms-fields"><label>Rzeczywista rampa<select name="dock">'+[1,2,3,4].map(d=>'<option value="'+d+'" '+(d===po.dock?'selected':'')+'>Rampa '+d+'</option>').join('')+'</select></label>'+
  '<label>Data przyjazdu<input type="date" name="date" required value="'+iso(new Date())+'"></label><label>Godzina<input type="time" name="time" required value="'+now()+'"></label>'+
  '<label>ASN / SSCC-18 od dostawcy<input type="text" name="reference" maxlength="100" value="'+esc(po.supplierSscc||po.asn||'')+'" placeholder="Zeskanuj 18-cyfrowy SSCC lub numer ASN"></label></div>'+
  '<label>Uwagi do przyjazdu<textarea name="note" rows="2" maxlength="300" placeholder="Opcjonalnie"></textarea></label>'+
  '<p class="muted">Numer SSCC dostawcy z ASN można zachować przy nierozbijanej palecie (re-use). WMS nigdy nie generuje własnych numerów GS1 SSCC.</p>'+
  '<div class="act"><button class="btn dark">Zapisz przyjazd i przejdź do kontroli</button><button type="button" class="btn ghost" onclick="close_()">Anuluj</button></div></form>');
 const f=$('#wms-arrival-form');
 f.onsubmit=e=>{
  e.preventDefault();
  const refRaw=f.reference.value.trim();
  const refDigits=refRaw.replace(/\D/g,'');
  const sscc=/^\d{18}$/.test(refDigits)?refDigits:(po.supplierSscc||'');
  const receipt={
   id:wmsInboundNextId('receipt','PZ'),poId:po.id,supplier:po.supplier,dock:Number(f.dock.value),
   date:f.date.value,time:f.time.value,reference:refRaw,supplierSscc:sscc,deliveryId:po.deliveryId||'',note:f.note.value.trim(),
   status:'arrived',arrivedAt:new Date().toISOString(),
   lines:outstanding.map(l=>({
    sku:l.sku,expected:l.remaining,actual:null,damaged:null,good:null,
    lot:l.lot||'',expiry:l.expiry||'',hasBarcode:l.hasBarcode===false?false:true,
    ean:l.ean||'',supplierCode:l.supplierCode||'',
    requiresUnitBarcode:Boolean(l.requiresUnitBarcode||l.hasBarcode===false),labelCount:1
   }))
  };
  wmsInboundState.receipts.unshift(receipt);po.status='receiving';po.activeReceiptId=receipt.id;
  wmsInboundSave();
  wmsInboundSyncCarrierStatus(po.deliveryId,'at_ramp',{poNumber:po.supplierNo||po.id,tracking:po.asn});
  log('Przyjęcie',receipt.id+': '+po.supplier+' na rampę '+receipt.dock);close_();wmsInboundReceiveDialog(receipt.id);
 };
}

function wmsInboundFindQuarantineAllocs(p,lot,qty,extraReserved=new Set()){
 const unitKg=Math.max(0.05,Number(p?.kg||0.4));
 let rem=Math.max(0,Math.round(Number(qty)||0));
 if(!p||rem<=0)return[];
 const reserved=new Set([...wmsInboundState.lpns.filter(l=>['quarantine','putaway_pending'].includes(l.status)).map(l=>l.loc).filter(Boolean),...extraReserved]);
 const allocs=[];
 const same=p.locs.filter(l=>l.qty>0&&l.lot===lot&&ltype(l.loc)==='Kwarantanna'&&!extraReserved.has(l.loc)).sort((a,b)=>dist(a.loc)-dist(b.loc));
 for(const s of same){
  if(rem<=0)break;
  const maxUnits=Math.floor(LIM[+s.loc.slice(-1)]/unitKg)-s.qty;
  if(maxUnits>0){
   const take=Math.min(rem,maxUnits);
   allocs.push({loc:s.loc,qty:take,previousType:ltype(s.loc)});
   extraReserved.add(s.loc);
   rem-=take;
  }
 }
 if(rem>0){
  const free=ALL.filter(loc=>!locMap[loc]&&!reserved.has(loc)&&!extraReserved.has(loc)&&!['Uszkodzone','Do sprawdzenia'].includes(ltype(loc))&&(typeof wmsIsLocationAllowedForProduct!=='function'||wmsIsLocationAllowedForProduct(loc,p))).sort((a,b)=>dist(a)-dist(b));
  for(const loc of free){
   if(rem<=0)break;
   const maxUnits=Math.floor(LIM[+loc.slice(-1)]/unitKg);
   if(maxUnits<1)continue;
   const take=Math.min(rem,maxUnits);
   allocs.push({loc,qty:take,previousType:ltype(loc)});
   extraReserved.add(loc);
   rem-=take;
  }
 }
 return rem===0?allocs:null;
}

function wmsInboundFindQuarantineLoc(p,lot,qty){
 const allocs=wmsInboundFindQuarantineAllocs(p,lot,qty,new Set());
 return allocs&&allocs.length===1?allocs[0].loc:null;
}

/* ==================== Dwuetapowy silnik AI Directed Putaway + Dopełnianie Kartonów (v2.8.0) ==================== */

function wmsAiScoreLocation(p,loc,lot,expiry,qty,ctx,opts={}){
 if(!p||!ALL.includes(loc))return null;
 // ETAP A — Twarde filtry (Hard Constraints)
 if(BLOCKED.includes(ltype(loc)))return null;
 if(typeof wmsIsLocationAllowedForProduct==='function'&&!wmsIsLocationAllowedForProduct(loc,p))return null;
 const level=+String(loc).slice(-1);
 const rack=loc[0];
 const unitKg=Math.max(0.05,Number(p.kg||0.4));
 const totalKg=Number((qty*unitKg).toFixed(2));
 const curOcc=locMap[loc];
 const resList=ctx.reservedMap.get(loc)||[];

 if(opts.excludeOccupied&&curOcc)return null;
 if(ctx.fillOpenCartons===false&&curOcc)return null;

 let existingQty=0;
 if(curOcc){
  if(curOcc.p.sku!==p.sku)return null;
  // Naprawiona reguła v2.8.0: produkty niedatowane (!p.dated) mogą być dopełniane niezależnie od LOT;
  // produkty datowane FEFO (p.dated) tylko przy identycznej dacie ważności!
  if(!wmsCanConsolidateOnShelf(p,curOcc.l.exp,expiry))return null;
  existingQty=curOcc.l.qty;
 }
 let reservedQty=0;
 for(const r of resList){
  if(r.sku!==p.sku)return null;
  if(!wmsCanConsolidateOnShelf(p,r.expiry,expiry))return null;
  reservedQty+=r.qty;
 }
 // Udźwig półki <= LIM[poziom]
 if((existingQty+reservedQty+qty)*unitKg>LIM[level])return null;

 // Pojemność otwartego kartonu lub skumulowanych zadań na tej samej półce
 const cartonCap=wmsGetCartonCapacity(p,loc);
 const maxByWeight=Math.max(1,Math.floor(LIM[level]/unitKg));
 const effCap=Math.min(cartonCap,maxByWeight);
 if((existingQty>0||reservedQty>0)&&(existingQty+reservedQty+qty)>effCap)return null;

 // ETAP B — Scoring AI (0–100 pkt)
 const dLoc=dist(loc);
 const prox=1-Math.min(1,Math.max(0,(dLoc-ctx.minDist)/Math.max(1,ctx.maxDist-ctx.minDist)));

 // Priorytet #1: Dopełnienie otwartego kartonu na istniejącej półce (95–100 pkt!)
 if(existingQty>0&&ctx.fillOpenCartons!==false){
  const beforeQty=existingQty+reservedQty;
  const afterQty=beforeQty+qty;
  const toFull=afterQty>=effCap;
  const fillScore=Math.min(100,95+Math.round(prox*3)+(toFull?2:0));
  const fillReason=toFull
   ?`Dopełnienie kartonu (${beforeQty} → ${afterQty} / ${effCap} szt. · do pełna)`
   :`Dopełnienie kartonu (${beforeQty} → ${afterQty} / ${effCap} szt.) · oszczędzono półkę`;
  const reasons=[fillReason,level<=2?`Strefa picking (poz. ${level})`:'Rezerwa (poz. 3 · UDT)'];
  return{
   loc,
   score:fillScore,
   isCartonFill:true,
   fillMeta:{beforeQty,afterQty,cartonCap:effCap,addedQty:qty,toFull},
   breakdown:{abc:30,pickReserve:25,consolidation:15,ergonomics:15,proximityTraffic:10,affinity:5},
   reasons,
   equipment:level>=3?'forklift_udt':'hand',
   weightKg:Number(totalKg.toFixed(1)),
   checkDigit:wmsLocCheckDigit(loc)
  };
 }

 // 1. Rotacja ABC + Golden Zone (30 pkt)
 let sAbc=0;
 if(p.abc==='A'){
  sAbc=level<=2?(18+Math.round(prox*12)):(4+Math.round(prox*6));
 }else if(p.abc==='B'){
  const midFit=1-Math.min(1,Math.abs(prox-0.55)*1.5);
  sAbc=level<=2?(14+Math.round(midFit*12)):(12+Math.round(prox*8));
 }else{
  sAbc=(level===3?18:11)+Math.round((1-prox)*12);
 }
 sAbc=Math.max(0,Math.min(30,sAbc));

 // 2. Picking vs Rezerwa (25 pkt)
 const needsPicking=(p.qty<=p.min*1.25)||qty<=25;
 const isBulkReserve=!needsPicking&&(qty>=40||totalKg>=40);
 let sPick=0;
 if(needsPicking){
  sPick=level<=2?25:6;
 }else if(isBulkReserve){
  if(totalKg>=35)sPick=level===1?23:(level===2?16:4);
  else sPick=level===3?25:(level===2?17:12);
 }else{
  sPick=level<=2?20:14;
 }

 // 3. Konsolidacja SKU i sąsiedztwo (15 pkt)
 let sCons=0;
 const sameLocMatch=reservedQty>0;
 const sameRackSku=ctx.skuRacks.get(p.sku)?.has(rack);
 if(sameLocMatch)sCons=15;
 else if(opts.preferNearLoc&&opts.preferNearLoc[0]===rack)sCons=10;
 else if(sameRackSku)sCons=6;

 // 4. Ergonomia i ciężar (15 pkt)
 let sErgo=0;
 if(totalKg>=35)sErgo=level===1?15:(level===2?6:1);
 else if(totalKg>=15)sErgo=level===2?14:(level===1?13:5);
 else sErgo=level===2?15:(level===1?12:11);

 // 5. Bliskość od rampy i rozproszenie ruchu w alejkach (10 pkt)
 const aisleLoad=ctx.aisleCounts[rack]||0;
 const sProx=Math.max(0,Math.min(10,Math.round(prox*7+Math.max(0,3-aisleLoad))));

 // 6. Korelacja kategorii / Affinity (5 pkt)
 let sAff=1;
 const catRacks=ctx.catRacks.get(p.cat);
 if(catRacks?.has(rack))sAff=5;
 else if(catRacks&&[...catRacks].some(r=>Math.abs(RACKS.indexOf(r)-RACKS.indexOf(rack))===1))sAff=3;

 const rackRule=typeof wmsGetRackRule==='function'?wmsGetRackRule(rack):null;
 const shelfRule=typeof wmsGetShelfRule==='function'?wmsGetShelfRule(loc):null;
 const isDedicatedMatch=Boolean((shelfRule&&((shelfRule.sku&&shelfRule.sku===p.sku)||(!shelfRule.sku&&shelfRule.category&&plNorm(shelfRule.category)===plNorm(p.cat||''))))||(rackRule&&((rackRule.sku&&rackRule.sku===p.sku)||(!rackRule.sku&&rackRule.category&&plNorm(rackRule.category)===plNorm(p.cat||'')))));
 const sDed=isDedicatedMatch?24:0;
 const score=Math.max(0,Math.min(94,Math.round(sAbc+sPick+sCons+sErgo+sProx+sAff+sDed)));

 const reasons=[];
 if(isDedicatedMatch)reasons.push(shelfRule?('Dedykowana półka '+loc):('Dedykowany regał '+rack));
 if(opts.hasOtherFefo)reasons.push('Osobna półka (inna data FEFO)');
 if(sameLocMatch)reasons.push('Konsolidacja z partią w kursie');
 if(p.abc==='A'&&level<=2)reasons.push('Klasa A · Golden Zone');
 else if(p.abc==='C'&&level===3)reasons.push('Klasa C · rezerwa górna');
 else reasons.push(`Klasa ${p.abc||'B'} · ${zone(loc)}`);
 if(needsPicking&&level<=2)reasons.push(p.qty<=p.min?'Pilne uzupełnienie picking':'Strefa picking (poz. '+level+')');
 else if(isBulkReserve&&level===3)reasons.push('Duża partia → rezerwa (UDT)');
 if(totalKg>=35&&level===1)reasons.push(`Waga ${Math.round(totalKg)} kg → poz. 1 (ergonomia)`);
 else if(level===2&&totalKg<15)reasons.push(`Lekkie (${totalKg.toFixed(1)} kg) → poz. 2`);
 if(sAff===5&&reasons.length<3)reasons.push(`Sąsiedztwo kat. ${p.cat}`);

 return{
  loc,
  score,
  isCartonFill:false,
  breakdown:{abc:sAbc,pickReserve:sPick,consolidation:sCons,ergonomics:sErgo,proximityTraffic:sProx,affinity:sAff},
  reasons:reasons.slice(0,3),
  equipment:level>=3?'forklift_udt':'hand',
  weightKg:Number(totalKg.toFixed(1)),
  checkDigit:wmsLocCheckDigit(loc)
 };
}

function wmsAiBuildScoringContext(excludeTaskIds=new Set(),fillOpenCartons=wmsInboundState.fillOpenCartons!==false){
 const dists=ALL.map(l=>dist(l));
 const minDist=Math.min(...dists),maxDist=Math.max(...dists);
 const skuRacks=new Map(),catRacks=new Map();
 for(const loc in locMap){
  const m=locMap[loc];
  const r=loc[0];
  if(!skuRacks.has(m.p.sku))skuRacks.set(m.p.sku,new Set());
  skuRacks.get(m.p.sku).add(r);
  if(!catRacks.has(m.p.cat))catRacks.set(m.p.cat,new Set());
  catRacks.get(m.p.cat).add(r);
 }
 const reservedMap=new Map();
 const aisleCounts={};
 for(const t of wmsInboundState.putawayTasks){
  if(t.status!=='open'||!t.targetLoc||excludeTaskIds.has(t.id))continue;
  if(!reservedMap.has(t.targetLoc))reservedMap.set(t.targetLoc,[]);
  reservedMap.get(t.targetLoc).push({sku:t.sku,lot:t.lot||'',expiry:t.expiry||'',qty:t.qty});
  const rk=t.targetLoc[0];
  aisleCounts[rk]=(aisleCounts[rk]||0)+1;
 }
 return{minDist,maxDist,skuRacks,catRacks,reservedMap,aisleCounts,fillOpenCartons};
}

function wmsFindOpenCartonCandidates(p,expiry,ctx){
 if(!p||ctx.fillOpenCartons===false)return[];
 const unitKg=Math.max(0.05,Number(p.kg||0.4));
 const cands=[];
 for(const loc of ALL){
  if(BLOCKED.includes(ltype(loc)))continue;
  if(typeof wmsIsLocationAllowedForProduct==='function'&&!wmsIsLocationAllowedForProduct(loc,p))continue;
  const occ=locMap[loc];
  if(!occ||occ.p.sku!==p.sku||occ.l.qty<=0)continue;
  if(!wmsCanConsolidateOnShelf(p,occ.l.exp,expiry))continue;
  const resList=ctx.reservedMap.get(loc)||[];
  if(resList.some(r=>r.sku!==p.sku||!wmsCanConsolidateOnShelf(p,r.expiry,expiry)))continue;
  const reservedQty=resList.reduce((a,r)=>a+r.qty,0);
  const beforeQty=occ.l.qty+reservedQty;
  const level=+String(loc).slice(-1)||1;
  const cap=wmsGetCartonCapacity(p,loc);
  const maxByWeight=Math.max(1,Math.floor(LIM[level]/unitKg));
  const effCap=Math.min(cap,maxByWeight);
  const freeQty=Math.max(0,effCap-beforeQty);
  if(freeQty>0){
   cands.push({loc,beforeQty,cartonCap:effCap,freeQty,level,dist:dist(loc)});
  }
 }
 cands.sort((a,b)=>(a.level>=3?1:0)-(b.level>=3?1:0)||a.dist-b.dist||b.freeQty-a.freeQty);
 return cands;
}

function wmsAiFindBestLocation(p,lot,expiry,qty,ctx,opts={}){
 if(!p)return null;
 let best=null;
 for(const loc of ALL){
  const ev=wmsAiScoreLocation(p,loc,lot,expiry,qty,ctx,opts);
  if(!ev)continue;
  if(!best||ev.score>best.score||(ev.score===best.score&&dist(ev.loc)<dist(best.loc))){
   best=ev;
  }
 }
 return best;
}

function wmsInboundSuggestLocation(p,lot,qty,expiry=''){
 const ctx=wmsAiBuildScoringContext();
 const hasOtherFefo=Boolean(p?.dated&&p.locs.some(l=>l.qty>0&&!wmsCanConsolidateOnShelf(p,l.exp,expiry)));
 const best=wmsAiFindBestLocation(p,lot,expiry,qty,ctx,{hasOtherFefo});
 return best?best.loc:null;
}

/* Bezpieczne scalanie otwartych (jeszcze niewykonanych) podziałów Split przed ponownym przeliczeniem Planera AI.
   Dzięki temu wielokrotne kliknięcie „Przelicz plan półek AI” NIGDY nie duplikuje podziałów. */
function wmsMergeOpenSplitTasks(){
 const tasks=wmsInboundState.putawayTasks;
 const groups=new Map();
 for(const t of tasks){
  if(!t.splitGroupId)continue;
  if(!groups.has(t.splitGroupId))groups.set(t.splitGroupId,[]);
  groups.get(t.splitGroupId).push(t);
 }
 for(const[gid,list]of groups.entries()){
  // Scalaj wyłącznie grupy, w których WSZYSTKIE części są nadal otwarte (nic jeszcze fizycznie nie odłożono)
  if(list.length<2||list.some(x=>x.status!=='open'))continue;
  list.sort((a,b)=>(a.splitPart||0)-(b.splitPart||0));
  const primary=list[0];
  const totalQty=list.reduce((s,x)=>s+(Number(x.qty)||0),0);
  primary.id=gid;
  primary.qty=totalQty;
  delete primary.splitGroupId;
  delete primary.splitFromLpn;
  delete primary.splitRole;
  delete primary.splitPart;
  delete primary.splitTotal;
  delete primary.fillInfo;
  for(let i=1;i<list.length;i++){
   const idx=tasks.indexOf(list[i]);
   if(idx>=0)tasks.splice(idx,1);
  }
 }
}

function wmsAiPlanPutaway(options={}){
 if(options.strategy&&WMS_ROUTE_STRATEGY_LABELS[options.strategy]){
  wmsInboundState.routeStrategy=options.strategy;
 }
 if(typeof options.fillOpenCartons==='boolean'){
  wmsInboundState.fillOpenCartons=options.fillOpenCartons;
 }
 const fillOn=wmsInboundState.fillOpenCartons!==false;

 // Krok 0: scal nieukończone splity (idempotentność!)
 wmsMergeOpenSplitTasks();

 const openTasks=wmsInboundState.putawayTasks.filter(t=>t.status==='open');
 const openIds=new Set(openTasks.map(t=>t.id));
 const ctx=wmsAiBuildScoringContext(openIds,fillOn);

 // Pre-indeksuj dostępność otwartych kartonów raz przed sortowaniem (zamiast O(N log N) skanów wszystkich 108 półek)
 const hasCartonMap=new Map();
 if(fillOn){
  for(const t of openTasks){
   const k=t.sku+'|'+(t.expiry||'');
   if(!hasCartonMap.has(k))hasCartonMap.set(k,wmsFindOpenCartonCandidates(bySku[t.sku],t.expiry||'',ctx).length>0?1:0);
  }
 }

 // Priorytet przydziału: najpierw otwarte zadania produktów posiadających otwarty karton, potem niski stan / klasa A / cięższe
 const ordered=[...openTasks].sort((a,b)=>{
  const pa=bySku[a.sku],pb=bySku[b.sku];
  const fillA=fillOn?(hasCartonMap.get(a.sku+'|'+(a.expiry||''))||0):0;
  const fillB=fillOn?(hasCartonMap.get(b.sku+'|'+(b.expiry||''))||0):0;
  if(fillB!==fillA)return fillB-fillA;
  const lowA=pa&&pa.qty<=pa.min?1:0,lowB=pb&&pb.qty<=pb.min?1:0;
  if(lowB!==lowA)return lowB-lowA;
  const abcRank=p=>p?.abc==='A'?0:p?.abc==='B'?1:2;
  if(abcRank(pa)!==abcRank(pb))return abcRank(pa)-abcRank(pb);
  return(b.qty*(pb?.kg||0.4))-(a.qty*(pa?.kg||0.4));
 });

 let planned=0,fillCount=0,savedShelves=0,splitsCount=0;
 const reserveLoc=(loc,task)=>{
  if(!loc)return;
  if(!ctx.reservedMap.has(loc))ctx.reservedMap.set(loc,[]);
  ctx.reservedMap.get(loc).push({sku:task.sku,lot:task.lot||'',expiry:task.expiry||'',qty:task.qty});
  ctx.aisleCounts[loc[0]]=(ctx.aisleCounts[loc[0]]||0)+1;
 };

 for(const task of ordered){
  const p=bySku[task.sku];
  const unitKg=Math.max(0.05,Number(p?.kg||0.4));
  const maxShelfQty=Math.max(1,Math.floor(((typeof LIM!=='undefined'&&LIM[1])?LIM[1]:300)/unitKg));
  const hasOtherFefo=Boolean(p?.dated&&p.locs.some(l=>l.qty>0&&!wmsCanConsolidateOnShelf(p,l.exp,task.expiry||'')));

  // Wyczyść poprzednie metadane dopełnienia
  delete task.fillInfo;
  if(!task.splitGroupId){
   delete task.splitFromLpn;
   delete task.splitRole;
   delete task.splitPart;
   delete task.splitTotal;
  }

  // PRIORYTET #1: Dopełnienie otwartego kartonu (+ automatyczny Split Putaway gdy qty > freeQty lub paleta przekracza udźwig 1 półki)
  const openCartons=fillOn?wmsFindOpenCartonCandidates(p,task.expiry||'',ctx):[];
  const fullFit=openCartons.find(c=>c.freeQty>=task.qty);
  if(fullFit){
   const afterQty=fullFit.beforeQty+task.qty;
   const toFull=afterQty>=fullFit.cartonCap;
   task.targetLoc=fullFit.loc;
   task.aiScore=toFull?100:98;
   task.aiReasons=[
    toFull
     ?`Dopełnienie kartonu (${fullFit.beforeQty} → ${afterQty} / ${fullFit.cartonCap} szt. · do pełna) · oszczędzono półkę`
     :`Dopełnienie kartonu (${fullFit.beforeQty} → ${afterQty} / ${fullFit.cartonCap} szt.) · oszczędzono półkę`,
    fullFit.level<=2?`Strefa picking (poz. ${fullFit.level})`:'Rezerwa (poz. 3 · UDT)'
   ];
   task.aiBreakdown={abc:30,pickReserve:25,consolidation:15,ergonomics:15,proximityTraffic:10,affinity:5};
   task.equipment=fullFit.level>=3?'forklift_udt':'hand';
   task.weightKg=Number((task.qty*unitKg).toFixed(1));
   task.checkDigit=wmsLocCheckDigit(fullFit.loc);
   task.fillInfo={kind:'full_fill',loc:fullFit.loc,beforeQty:fullFit.beforeQty,afterQty,cartonCap:fullFit.cartonCap,addedQty:task.qty,savedShelf:true};
   reserveLoc(fullFit.loc,task);
   planned++;fillCount++;savedShelves++;
   continue;
  }

  // Przypadek 2: podział zadania (dopełnienie 1 lub kilku otwartych kartonów + nadwyżka / podział ciężkiej palety >300 kg na bezpieczne części)
  const needSplit=(openCartons.length>0&&openCartons[0].freeQty>0&&task.qty>openCartons[0].freeQty)||(task.qty>maxShelfQty);
  if(needSplit){
   const parts=[];
   let rem=task.qty;
   let nearLoc=null;
   if(fillOn){
    for(const cand of openCartons){
     if(rem<=0)break;
     const take=Math.min(rem,cand.freeQty);
     if(take<=0)continue;
     const afterQty=cand.beforeQty+take;
     parts.push({
      qty:take,
      role:'fill',
      loc:cand.loc,
      score:afterQty>=cand.cartonCap?99:98,
      reasons:[`Dopełnienie kartonu (${cand.beforeQty} → ${afterQty} / ${cand.cartonCap} szt.${afterQty>=cand.cartonCap?' · do pełna':''})`],
      breakdown:{abc:30,pickReserve:25,consolidation:15,ergonomics:15,proximityTraffic:10,affinity:5},
      equipment:cand.level>=3?'forklift_udt':'hand',
      checkDigit:wmsLocCheckDigit(cand.loc),
      fillInfo:{kind:'split_fill',loc:cand.loc,beforeQty:cand.beforeQty,afterQty,cartonCap:cand.cartonCap,addedQty:take,savedShelf:false}
     });
     reserveLoc(cand.loc,{sku:task.sku,lot:task.lot||'',expiry:task.expiry||'',qty:take});
     nearLoc=cand.loc;
     rem-=take;
     fillCount++;
    }
   }
   while(rem>0){
    const chunkQty=Math.min(rem,maxShelfQty);
    const bestOver=wmsAiFindBestLocation(p,task.lot||'',task.expiry||'',chunkQty,ctx,{excludeOccupied:true,preferNearLoc:nearLoc,hasOtherFefo});
    const overPart={
     qty:chunkQty,
     role:'overflow',
     loc:bestOver?bestOver.loc:null,
     score:bestOver?bestOver.score:0,
     reasons:bestOver
      ?[nearLoc?'Nadwyżka po dopełnieniu '+nearLoc:`Podział wagi (${Number((chunkQty*unitKg).toFixed(0))} kg ≤ limit półki)`,...bestOver.reasons.slice(0,2)]
      :['Nadwyżka — brak wolnej półki, wskaż ręcznie'],
     breakdown:bestOver?bestOver.breakdown:null,
     equipment:bestOver?bestOver.equipment:'hand',
     checkDigit:bestOver?bestOver.checkDigit:'--',
     fillInfo:{kind:'overflow',afterFillLoc:nearLoc||'',qty:chunkQty}
    };
    if(bestOver){
     reserveLoc(bestOver.loc,{sku:task.sku,lot:task.lot||'',expiry:task.expiry||'',qty:chunkQty});
     if(!nearLoc)nearLoc=bestOver.loc;
    }
    parts.push(overPart);
    rem-=chunkQty;
   }
   if(parts.length>1){
    const groupId=task.id;
    const totalParts=parts.length;
    splitsCount++;
    const applyPart=(targetTask,part,idx)=>{
     targetTask.qty=part.qty;
     targetTask.targetLoc=part.loc;
     targetTask.aiScore=part.score;
     targetTask.aiReasons=[...part.reasons.slice(0,3)];
     targetTask.aiBreakdown=part.breakdown;
     targetTask.equipment=part.equipment;
     targetTask.weightKg=Number((part.qty*unitKg).toFixed(1));
     targetTask.checkDigit=part.checkDigit;
     targetTask.splitGroupId=groupId;
     targetTask.splitFromLpn=task.lpnCode;
     targetTask.splitRole=part.role;
     targetTask.splitPart=idx+1;
     targetTask.splitTotal=totalParts;
     targetTask.fillInfo=part.fillInfo;
     if(part.loc)planned++;
    };
    applyPart(task,parts[0],0);
    let insIdx=wmsInboundState.putawayTasks.indexOf(task);
    for(let pi=1;pi<parts.length;pi++){
     const extraTask={
      id:groupId+'-S'+(pi+1),
      lpnCode:task.lpnCode,
      sku:task.sku,
      qty:parts[pi].qty,
      lot:task.lot||'',
      expiry:task.expiry||'',
      sourceLoc:task.sourceLoc||null,
      status:'open',
      createdAt:task.createdAt
     };
     applyPart(extraTask,parts[pi],pi);
     if(insIdx>=0){wmsInboundState.putawayTasks.splice(insIdx+1,0,extraTask);insIdx++;}
     else wmsInboundState.putawayTasks.push(extraTask);
    }
    continue;
   }
  }

  // Przypadek 3: brak otwartego kartonu (lub inna data FEFO / wyłączony przełącznik) -> optymalna wolna półka
  const best=wmsAiFindBestLocation(p,task.lot||'',task.expiry||'',task.qty,ctx,{excludeOccupied:!fillOn,hasOtherFefo});
  if(best){
   task.targetLoc=best.loc;
   task.aiScore=best.score;
   task.aiReasons=best.reasons;
   task.aiBreakdown=best.breakdown;
   task.equipment=best.equipment;
   task.weightKg=best.weightKg;
   task.checkDigit=best.checkDigit;
   if(hasOtherFefo&&!task.aiReasons.some(r=>r.includes('FEFO'))){
    task.aiReasons=['Osobna półka (inna data FEFO)',...task.aiReasons.slice(0,2)];
   }
   reserveLoc(best.loc,task);
   planned++;
  }else{
   task.targetLoc=null;
   task.aiScore=0;
   task.aiReasons=['Brak wolnej półki spełniającej udźwig/FEFO'];
   task.equipment='hand';
   task.weightKg=Number((task.qty*unitKg).toFixed(1));
   task.checkDigit='--';
  }
 }
 wmsInboundSave();
 const finalOpen=wmsInboundState.putawayTasks.filter(t=>t.status==='open').length;
 return{planned,total:finalOpen,fillCount,savedShelves,splitsCount,fillOpenCartons:fillOn,strategy:wmsInboundState.routeStrategy};
}

function wmsInboundCreateTask(lpn,sourceLoc){
 const p=bySku[lpn.sku];
 const ctx=wmsAiBuildScoringContext();
 const hasOtherFefo=Boolean(p?.dated&&p.locs.some(l=>l.qty>0&&!wmsCanConsolidateOnShelf(p,l.exp,lpn.expiry||'')));
 const best=wmsAiFindBestLocation(p,lpn.lot||'',lpn.expiry||'',lpn.qty,ctx,{hasOtherFefo});
 const task={
  id:wmsInboundNextId('task','PA'),
  lpnCode:lpn.code,
  sku:lpn.sku,
  qty:lpn.qty,
  lot:lpn.lot||'',
  expiry:lpn.expiry||'',
  sourceLoc:sourceLoc||null,
  targetLoc:best?best.loc:null,
  aiScore:best?best.score:0,
  aiReasons:best?best.reasons:['Brak wolnej półki — wskaż ręcznie'],
  aiBreakdown:best?best.breakdown:null,
  equipment:best?best.equipment:'hand',
  weightKg:best?best.weightKg:Number((lpn.qty*(p?.kg||0.4)).toFixed(1)),
  checkDigit:best?best.checkDigit:'--',
  status:'open',
  createdAt:new Date().toISOString()
 };
 wmsInboundState.putawayTasks.unshift(task);
 lpn.status=sourceLoc?'putaway_pending':'received';
 return task;
}

/* ==================== Kontrola dostawy + AI Auto-uzupełnianie kodów + SSCC re-use (v2.8.0) ==================== */

function wmsInboundReceiveDialog(receiptId){
 const receipt=wmsInboundState.receipts.find(x=>x.id===receiptId);if(!receipt||receipt.status!=='arrived')return;
 const rawSscc=String(receipt.supplierSscc||receipt.reference||'').replace(/\D/g,'');
 const validSscc=/^\d{18}$/.test(rawSscc)&&!wmsInboundState.lpns.some(l=>l.code===rawSscc)?rawSscc:'';

 const rows=(receipt.lines||[]).map((line,i)=>{
  const p=bySku[line.sku];if(!p)return'';
  const noEan=line.hasBarcode===false||!p.eans?.length;
  const savedInt=wmsInboundState.internalBarcodes?.[p.sku]||'';
  const knownCode=noEan?savedInt:(line.ean||p.eans?.[0]?.code||'');
  const showSsccOption=Boolean(validSscc&&i===0);
  const inlineActionBtn=(!noEan||savedInt)
   ?'<button type="button" class="btn" data-wms-use-code="'+i+'" title="Wklej przypisany kod z kartoteki WMS">Użyj z WMS</button>'
   :'<button type="button" class="btn" data-wms-gen-code="'+i+'" title="Wygeneruj unikalny kod wewnętrzny z puli 200-299">Nadaj kod (200...)</button>';
  const codeStatusHtml=(!noEan||savedInt)
   ?'<span class="wms-code-status is-ok" data-wms-code-status="'+i+'">✓ W kartotece WMS: <code>'+esc(knownCode)+'</code></span>'
   :'<span class="wms-code-status is-warn" data-wms-code-status="'+i+'">Brak kodu EAN · kliknij „Nadaj kod (200...)” lub przycisk AI u góry</span>';

  return'<div class="wms-receive-line '+(noEan?'is-noean':'')+'" data-wms-receive-line="'+i+'" data-noean="'+(noEan?'1':'0')+'">'+
   '<div class="wms-product"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>'+esc(p.name)+'</b><span class="pill p-n">'+esc(p.sku)+' · awizowano '+line.expected+' szt.</span></div>'+
   (noEan
    ?'<div class="wms-noean-bar"><span class="pill p-o">Brak kodu EAN od dostawcy — wymagany re-labeling sztuk</span>'+(line.supplierCode?' <small>Kod dost.: <code>'+esc(line.supplierCode)+'</code></small>':'')+
     ' <span class="wms-gen-out" data-wms-gen-out="'+i+'">'+(savedInt?'Zapisany kod: <code>'+esc(savedInt)+'</code> ✓':'')+'</span></div>'
    :'<small>EAN: <code>'+esc(knownCode||'—')+'</code> · zeskanuj EAN, kliknij „Użyj z WMS” lub uzupełnij przez AI</small>')+
   '</div>'+
   '<label class="wms-scan-field">Kod produktu<div class="wms-scan-row"><input type="text" name="scan" autocomplete="off" value="'+esc(line.draftScan??(noEan?savedInt:''))+'" placeholder="'+(noEan?'Kliknij Nadaj kod (200...) lub wpisz '+esc(p.sku):'EAN lub '+esc(p.sku))+'">'+inlineActionBtn+'</div>'+codeStatusHtml+'</label>'+
   '<label>Policzono<input name="actual" type="number" min="0" step="1" value="'+(line.draftActual??line.expected)+'" required></label>'+
   '<label>Uszkodzone<input name="damaged" type="number" min="0" step="1" value="'+(line.draftDamaged??0)+'" required></label>'+
   '<label>Partia / LOT<input type="text" name="lot" maxlength="40" value="'+esc(line.lot||'')+'" placeholder="np. LOT-2026-12"></label>'+
   '<label>Termin ważności<input name="expiry" type="date" value="'+esc(line.expiry||'')+'"></label>'+
   '<label>Liczba paczek / LPN<input name="labels" type="number" min="0" step="1" value="'+(line.draftLabels??line.labelCount??1)+'" required></label>'+
   (showSsccOption
    ?'<div class="wms-sscc-box"><label class="chk"><input type="checkbox" name="useSupplierSscc" value="1" '+(line.draftUseSscc?'checked':'')+'> <b>Użyj SSCC dostawcy jako LPN (re-use z ASN: <code>'+esc(validSscc)+'</code>)</b></label><small class="muted" data-wms-sscc-hint>Dostępne przy nierozbijanej palecie (1 LPN). Przy rozbiciu na >1 paczkę system generuje wewnętrzne WMS-LP.</small></div>'
    :'')+
   '<label>Powód uszkodzenia<input type="text" name="damageReason" maxlength="140" value="'+esc(line.draftDamageReason||'')+'" placeholder="Wymagany, gdy są uszkodzenia"></label>'+
   '<label class="wms-line-note">Powód różnicy<input type="text" name="variance" maxlength="160" value="'+esc(line.draftVariance||'')+'" placeholder="Wymagany przy braku lub nadwyżce"></label></div>';
 }).join('');

 modal('<form class="form wms-wide" id="wms-receive-form"><h2>Kontrola dostawy '+esc(receipt.id)+'</h2>'+
  '<p>'+esc(receipt.supplier)+' · Rampa '+receipt.dock+' · '+esc(receipt.date)+' '+esc(receipt.time)+(receipt.reference?' · Ref. '+esc(receipt.reference):'')+(validSscc?' · <span class="pill p-b">SSCC z ASN</span>':'')+'</p>'+
  '<div class="wms-ai-codebar" id="wms-ai-codebar">'+
   '<div class="wms-ai-codebar-top"><div><b>AI Auto-uzupełnianie kodów produktów</b><small class="muted">1 kliknięciem dopasowuje istniejące kody z WMS oraz generuje unikalne 200… dla pozycji bez EAN.</small></div>'+
   '<button type="button" class="btn dark" id="wms-ai-autofill-codes">AI: Sprawdź i uzupełnij puste kody</button></div>'+
   '<div class="wms-ai-codebar-res" id="wms-ai-autofill-summary" hidden></div>'+
  '</div>'+
  '<div class="wms-receive-list">'+rows+'</div><label>Uwagi z kontroli<textarea name="note" rows="2" maxlength="300" placeholder="Opcjonalnie">'+esc(receipt.draftNote||'')+'</textarea></label>'+
  '<div class="act"><button class="btn dark">Zatwierdź przyjęcie, utwórz etykiety i zaplanuj półki AI</button><button type="button" class="btn ghost" id="wms-receive-save-draft">Zapisz później</button></div></form>');

 const f=$('#wms-receive-form');
 const saveDraftBtn=$('#wms-receive-save-draft');
 if(saveDraftBtn){
  saveDraftBtn.onclick=()=>{
   f.querySelectorAll('[data-wms-receive-line]').forEach(row=>{
    const i=Number(row.dataset.wmsReceiveLine),src=receipt.lines[i];
    if(!src)return;
    src.draftScan=row.querySelector('[name=scan]')?.value.trim()||'';
    const actVal=row.querySelector('[name=actual]')?.value;
    const dmgVal=row.querySelector('[name=damaged]')?.value;
    const lblVal=row.querySelector('[name=labels]')?.value;
    src.draftActual=actVal!==''&&actVal!=null?Number(actVal):src.expected;
    src.draftDamaged=dmgVal!==''&&dmgVal!=null?Number(dmgVal):0;
    src.lot=row.querySelector('[name=lot]')?.value.trim()||'';
    src.expiry=row.querySelector('[name=expiry]')?.value||'';
    src.draftLabels=lblVal!==''&&lblVal!=null?Number(lblVal):1;
    src.draftUseSscc=Boolean(row.querySelector('[name=useSupplierSscc]')?.checked);
    src.draftDamageReason=row.querySelector('[name=damageReason]')?.value.trim()||'';
    src.draftVariance=row.querySelector('[name=variance]')?.value.trim()||'';
   });
   receipt.draftNote=f.note?.value.trim()||'';
   wmsInboundSave();
   close_();render();
   toast('Zapisano roboczy stan kontroli '+receipt.id+' — kliknij „Wznów kontrolę”, aby dokończyć');
  };
 }
 const autoBtn=$('#wms-ai-autofill-codes');
 const autoSum=$('#wms-ai-autofill-summary');

 const countEmptyCodeGaps=()=>{
  let gaps=0;
  f.querySelectorAll('[data-wms-receive-line]').forEach(rowEl=>{
   const val=rowEl.querySelector('[name=scan]')?.value.trim()||'';
   if(!val)gaps++;
  });
  return gaps;
 };

 const pluralGaps=n=>n===1?'1 luka':(n>=2&&n<=4?`${n} luki`:`${n} luk`);
 const syncAutofillBtn=()=>{
  const gaps=countEmptyCodeGaps();
  if(!autoBtn)return;
  if(gaps>0){
   autoBtn.textContent=`AI: Sprawdź i uzupełnij puste kody (${pluralGaps(gaps)})`;
  }else{
   autoBtn.textContent='AI: Sprawdź kody (0 luk · komplet ✓)';
  }
 };
 syncAutofillBtn();

 const fillSingleLine=(idx)=>{
  const src=receipt.lines[idx];
  const p=bySku[src.sku];
  const rowEl=f.querySelector(`[data-wms-receive-line="${idx}"]`);
  if(!p||!rowEl)return null;
  const noEan=rowEl.dataset.noean==='1';
  const res=wmsAiResolveOrAssignCode({
   sku:p.sku,
   name:p.name,
   ean:src.ean||'',
   supplierCode:src.supplierCode||'',
   hasBarcode:!noEan,
   createIfMissing:false
  });
  const scanIn=rowEl.querySelector('[name=scan]');
  if(scanIn)scanIn.value=res.code;
  const statusEl=rowEl.querySelector(`[data-wms-code-status="${idx}"]`);
  if(statusEl){
   statusEl.className='wms-code-status is-ok';
   statusEl.innerHTML=(res.status==='assigned_internal_existing'?'✓ Nadano nowy kod wewn. ':'✓ Uzupełniono z WMS: ')+'<code>'+esc(res.code)+'</code>';
  }
  const outEl=rowEl.querySelector(`[data-wms-gen-out="${idx}"]`);
  if(outEl&&noEan)outEl.innerHTML='Kod wewnętrzny: <code>'+esc(res.code)+'</code> ✓';
  syncAutofillBtn();
  return res;
 };

 // 1-klik AI: uzupełnij wszystkie puste (lub niepoprawne) pola Kod produktu
 if(autoBtn){
  autoBtn.onclick=()=>{
   let filledTotal=0,fromWms=0,newInternal=0;
   f.querySelectorAll('[data-wms-receive-line]').forEach(rowEl=>{
    const idx=Number(rowEl.dataset.wmsReceiveLine);
    const src=receipt.lines[idx];
    const p=bySku[src.sku];
    const scanIn=rowEl.querySelector('[name=scan]');
    const curVal=scanIn?.value.trim()||'';
    const curHit=curVal&&typeof byCode==='function'?byCode(curVal):null;
    if(!curVal||!curHit||curHit.p.sku!==p?.sku){
     const res=fillSingleLine(idx);
     if(res){
      filledTotal++;
      if(res.status==='assigned_internal_existing')newInternal++;
      else fromWms++;
     }
    }
   });
   if(autoSum){
    autoSum.hidden=false;
    if(filledTotal===0){
     autoSum.innerHTML='✓ Wszystkie pozycje mają już poprawne kody produktów (0 pustych luk).';
    }else{
     const parts=[];
     if(fromWms>0)parts.push(`${fromWms} ${fromWms===1?'istniejący kod':(fromWms<5?'istniejące kody':'istniejących kodów')} z WMS`);
     if(newInternal>0)parts.push(`${newInternal} ${newInternal===1?'nowy kod wewnętrzny 200…':(newInternal<5?'nowe kody wewnętrzne 200…':'nowych kodów wewnętrznych 200…')}`);
     autoSum.innerHTML=`✓ Uzupełniono <b>${pluralGaps(filledTotal)}</b>: ${parts.join(' + ')}.`;
    }
   }
   if(filledTotal>0){
    log('Kodowanie AI',`${receipt.id}: uzupełniono ${filledTotal} luk (${fromWms} z WMS, ${newInternal} nowych 200…)`);
    toast(`AI uzupełniło ${pluralGaps(filledTotal)} (${fromWms} z WMS + ${newInternal} nowych 200…)`);
   }else{
    toast('Wszystkie pola Kod produktu są już poprawnie wypełnione ✓');
   }
  };
 }

 // Szybkie przyciski inline: „Użyj z WMS” oraz „Nadaj kod (200...)”
 f.querySelectorAll('[data-wms-use-code]').forEach(btnEl=>{
  btnEl.onclick=()=>{
   const idx=Number(btnEl.dataset.wmsUseCode);
   const res=fillSingleLine(idx);
   if(res)toast(`Wklejono kod ${res.code} z kartoteki WMS`);
  };
 });
 f.querySelectorAll('[data-wms-gen-code]').forEach(btnEl=>{
  btnEl.onclick=()=>{
   const idx=Number(btnEl.dataset.wmsGenCode);
   const res=fillSingleLine(idx);
   if(res){
    log('Kodowanie',`Wygenerowano kod wewnętrzny ${res.code} dla ${res.product?.name||res.sku}`);
    toast(`Nadano kod wewnętrzny ${res.code} (zapisano w kartotece ${res.sku})`);
   }
  };
 });
 f.querySelectorAll('[name=scan]').forEach(inp=>{
  inp.oninput=syncAutofillBtn;
 });

 // Kontrola opcji re-use SSCC przy zmianie liczby paczek
 f.querySelectorAll('[data-wms-receive-line]').forEach(rowEl=>{
  const ssccChk=rowEl.querySelector('[name=useSupplierSscc]');
  const lblIn=rowEl.querySelector('[name=labels]');
  const hint=rowEl.querySelector('[data-wms-sscc-hint]');
  if(ssccChk&&lblIn){
   const syncSscc=()=>{
    const n=Number(lblIn.value)||0;
    if(n!==1){
     ssccChk.checked=false;ssccChk.disabled=true;
     if(hint)hint.textContent='Rozbicie palety (>1 etykiety) wymaga wewnętrznych kodów WMS-LP.';
    }else{
     ssccChk.disabled=false;
     if(hint)hint.textContent='Paleta nierozbijana (1 LPN): możesz zachować oryginalny SSCC-18 dostawcy.';
    }
   };
   lblIn.oninput=syncSscc;
   syncSscc();
  }
 });

 f.onsubmit=e=>{
  e.preventDefault();
  const actualLines=[...f.querySelectorAll('[data-wms-receive-line]')].map(row=>{
   const i=Number(row.dataset.wmsReceiveLine),src=receipt.lines[i];
   return{
    src,
    scan:row.querySelector('[name=scan]').value.trim().toUpperCase(),
    actual:Number(row.querySelector('[name=actual]').value),
    damaged:Number(row.querySelector('[name=damaged]').value),
    lot:row.querySelector('[name=lot]').value.trim(),
    expiry:row.querySelector('[name=expiry]').value,
    labels:Number(row.querySelector('[name=labels]').value),
    useSupplierSscc:Boolean(row.querySelector('[name=useSupplierSscc]')?.checked),
    damageReason:row.querySelector('[name=damageReason]').value.trim(),
    variance:row.querySelector('[name=variance]').value.trim()
   };
  });
  for(const x of actualLines){
   const p=bySku[x.src.sku];
   if(!Number.isInteger(x.actual)||x.actual<0||!Number.isInteger(x.damaged)||x.damaged<0||x.damaged>x.actual)return toast('Sprawdź policzone i uszkodzone sztuki: '+p.name);
   if(x.actual>0){const found=byCode(x.scan);if(!found||found.p.sku!==p.sku)return toast('Kod produktu nie pasuje do '+p.name+'. Kliknij „AI: Sprawdź i uzupełnij puste kody” albo wpisz '+p.sku+'.');}
   if(x.actual!==x.src.expected&&!x.variance)return toast('Opisz różnicę w ilości: '+p.name);
   if(x.damaged>0&&!x.damageReason)return toast('Wpisz powód uszkodzenia: '+p.name);
   if(p.dated&&x.actual>0&&(!x.lot||!x.expiry))return toast('Partia i termin są wymagane dla '+p.name);
   const good=x.actual-x.damaged;
   if(!Number.isInteger(x.labels)||x.labels<0||(good>0&&(x.labels<1||x.labels>good)))return toast('Liczba paczek dla '+p.name+' musi wynosić od 1 do '+good);
   if(good===0)x.labels=0;
   if(good>0&&x.expiry&&x.expiry<iso(new Date()))return toast('Termin ważności '+p.name+' jest już miniony');
  }
  const holds=[],quarantineReserved=new Set();
  for(const x of actualLines){
   if(!x.damaged)continue;
   const p=bySku[x.src.sku],lot=x.lot||('PZ-'+receipt.id),allocs=wmsInboundFindQuarantineAllocs(p,lot,x.damaged,quarantineReserved);
   if(!allocs)return toast('Brak wolnych lokacji kwarantanny dla '+p.name+'. Zwolnij miejsce w module Lokalizacje.');
   holds.push({x,lot,allocs});
  }
  const created=[];
  let ssccAssigned=false;
  for(const x of actualLines){
   const p=bySku[x.src.sku],good=x.actual-x.damaged,lot=x.lot||('PZ-'+receipt.id),expiry=x.expiry||'';
   const noEan=x.src.hasBarcode===false||Boolean(x.src.requiresUnitBarcode);
   const unitCode=noEan?(wmsInboundState.internalBarcodes?.[p.sku]||x.scan||p.sku):(x.src.ean||p.eans?.[0]?.code||p.sku);
   delete x.src.draftScan;delete x.src.draftActual;delete x.src.draftDamaged;delete x.src.draftLabels;delete x.src.draftUseSscc;delete x.src.draftDamageReason;delete x.src.draftVariance;
   Object.assign(x.src,{
    actual:x.actual,damaged:x.damaged,good,lot,expiry,labelCount:x.labels,
    variance:x.variance,damageReason:x.damageReason,
    unitBarcode:unitCode,needsUnitLabels:Boolean(noEan&&good>0),unitLabelsQty:good
   });
   if(good>0){
    const each=Math.floor(good/x.labels),extra=good%x.labels;
    for(let i=0;i<x.labels;i++){
     const reuseSscc=Boolean(validSscc&&!ssccAssigned&&x.useSupplierSscc&&x.labels===1&&i===0);
     const codeVal=reuseSscc?validSscc:wmsInboundNewLpnCode();
     if(reuseSscc)ssccAssigned=true;
     const qtyPart=each+(i<extra?1:0);
     const lpn={
      code:codeVal,
      codeSource:reuseSscc?'supplier_sscc':'internal_lpn',
      receiptId:receipt.id,poId:receipt.poId,supplier:receipt.supplier,
      sku:p.sku,product:p.name,qty:qtyPart,
      weightKg:Number((qtyPart*(p.kg||0.4)).toFixed(1)),
      lot,expiry,status:'received',createdAt:new Date().toISOString(),loc:null,
      placements:[],
      unitBarcode:unitCode,needsUnitLabels:Boolean(noEan)
     };
     wmsInboundState.lpns.unshift(lpn);wmsInboundCreateTask(lpn,null);created.push(lpn);
    }
   }
   const hold=holds.find(h=>h.x===x);
   if(hold){
    for(const al of hold.allocs){
     locType[al.loc]='Kwarantanna';
     const existing=p.locs.find(l=>l.loc===al.loc&&(l.lot===hold.lot||l.qty===0));
     if(existing){if(existing.qty===0){existing.lot=hold.lot;existing.exp=expiry?at(expiry):null;}existing.qty+=al.qty;}
     else p.locs.push({loc:al.loc,qty:al.qty,lot:hold.lot,exp:expiry?at(expiry):null});
     const lpn={
      code:wmsInboundNewLpnCode(),codeSource:'internal_lpn',
      receiptId:receipt.id,poId:receipt.poId,supplier:receipt.supplier,
      sku:p.sku,product:p.name,qty:al.qty,
      weightKg:Number((al.qty*(p.kg||0.4)).toFixed(1)),
      lot:hold.lot,expiry,status:'quarantine',createdAt:new Date().toISOString(),
      loc:al.loc,locTypeBefore:al.previousType,damageReason:x.damageReason
     };
     wmsInboundTrackLpnApplied(p,lpn.code);
     wmsInboundState.lpns.unshift(lpn);created.push(lpn);
    }
   }
  }
  delete receipt.draftNote;
  receipt.status='received';receipt.receivedAt=new Date().toISOString();receipt.note=[receipt.note,f.note.value.trim()].filter(Boolean).join(' · ');
  const po=wmsInboundState.purchaseOrders.find(x=>x.id===receipt.poId);
  if(po){
   po.activeReceiptId='';
   po.status=po.lines.every(l=>wmsInboundOutstanding(po,l)===0)?'received':'partial';
   po.lastReceiptAt=receipt.receivedAt;
  }
  if(!po||po.status==='received'){
   wmsInboundSyncCarrierStatus(receipt.deliveryId||po?.deliveryId||'','received',{poNumber:po?.supplierNo||po?.id||'',tracking:receipt.reference||po?.asn||''});
  }
  rebuild();
  const planRes=wmsAiPlanPutaway();
  const mismatch=receipt.lines.some(l=>l.actual!==l.expected);
  log('Przyjęcie',receipt.id+': '+receipt.supplier+', '+receipt.lines.reduce((a,l)=>a+(l.actual||0),0)+' szt. policzono'+(mismatch?' z rozbieżnością':'')+(ssccAssigned?' · re-use SSCC':'')+(planRes.fillCount?` · dopełnienia kartonów: ${planRes.fillCount}`:''));
  window.wmsOpsLog?.({eventType:'INBOUND_RECEIVE',entityType:'lpn',entityId:receipt.id,title:`Przyjęto dostawę ${receipt.id} (${receipt.supplier})`,fromLoc:receipt.dock||'RAMPA',toLoc:'STAGE-IN',qtyDelta:receipt.lines.reduce((a,l)=>a+(l.actual||0),0),severity:mismatch?'warn':'info'});
  close_();render();
  toast('Przyjęcie zapisane · '+created.length+' etykiet LPN'+(planRes.fillCount?` · AI zaplanowało ${planRes.fillCount} dopełnień otwartych kartonów`:' · Planer AI wyznaczył półki'));
 };
}

function wmsInboundCapacityAllowed(p,loc,qty,lot,expiry=''){
 const level=+String(loc).slice(-1),current=locMap[loc];
 if(!ALL.includes(loc)||BLOCKED.includes(ltype(loc)))return false;
 if(typeof wmsIsLocationAllowedForProduct==='function'&&!wmsIsLocationAllowedForProduct(loc,p))return false;
 if(current){
  if(current.p.sku!==p.sku)return false;
  if(!wmsCanConsolidateOnShelf(p,current.l.exp,expiry))return false;
 }
 const atLoc=p.locs.filter(l=>l.loc===loc).reduce((a,l)=>a+l.qty,0);
 if(atLoc>0){
  const cap=wmsGetCartonCapacity(p,loc);
  if(atLoc+qty>cap)return false;
 }
 return(atLoc+qty)*(p.kg||0.4)<=LIM[level];
}

/* ==================== Strategie trasowania (Optymalna AI, S-Shape, Return) + LIFO ==================== */

function wmsInboundOrderStopsOptimal(unique){
 if(unique.length<2)return unique;
 // Tablica odległości między węzłami (0 = DOCK, 1..N = przystanki) — 2-opt w O(N²) zamiast O(N³) alokacji ścieżek
 const nodes=[DOCK,...unique];
 const n=nodes.length;
 const dMat=Array.from({length:n},()=>new Float64Array(n));
 for(let i=0;i<n;i++){
  for(let j=i+1;j<n;j++){
   const d=lenOf(between(nodes[i],nodes[j]));
   dMat[i][j]=d;dMat[j][i]=d;
  }
 }
 const used=new Uint8Array(n);
 const ord=new Array(n-1);
 let prevIdx=0;
 for(let step=0;step<n-1;step++){
  let bestIdx=1,bestD=Infinity;
  for(let k=1;k<n;k++){
   if(!used[k]&&dMat[prevIdx][k]<bestD){bestD=dMat[prevIdx][k];bestIdx=k;}
  }
  used[bestIdx]=1;ord[step]=bestIdx;prevIdx=bestIdx;
 }
 const m=ord.length;
 for(let pass=0;pass<4;pass++){
  let changed=false;
  for(let i=0;i<m-1;i++){
   for(let j=i+1;j<m;j++){
    const a=i===0?0:ord[i-1],b=ord[i],c=ord[j],d=j===m-1?0:ord[j+1];
    const delta=(dMat[a][c]+dMat[b][d])-(dMat[a][b]+dMat[c][d]);
    if(delta<-0.01){
     for(let l=i,r=j;l<r;l++,r--){const tmp=ord[l];ord[l]=ord[r];ord[r]=tmp;}
     changed=true;
    }
   }
  }
  if(!changed)break;
 }
 return ord.map(idx=>nodes[idx]);
}

function wmsInboundOrderStopsSShape(unique){
 if(unique.length<2)return unique;
 const byAisle=new Map();
 unique.forEach(s=>{const k=s.loc[0];if(!byAisle.has(k))byAisle.set(k,[]);byAisle.get(k).push(s);});
 const aisles=[...byAisle.keys()].sort((a,b)=>RACKS.indexOf(b)-RACKS.indexOf(a));
 const out=[];
 aisles.forEach((rk,idx)=>{
  const list=byAisle.get(rk).slice().sort((a,b)=>idx%2===0?a.x-b.x:b.x-a.x);
  out.push(...list);
 });
 return out;
}

function wmsInboundOrderStopsReturn(unique){
 if(unique.length<2)return unique;
 const byAisle=new Map();
 unique.forEach(s=>{const k=s.loc[0];if(!byAisle.has(k))byAisle.set(k,[]);byAisle.get(k).push(s);});
 const aisles=[...byAisle.keys()].sort((a,b)=>RACKS.indexOf(b)-RACKS.indexOf(a));
 const out=[];
 aisles.forEach(rk=>{
  const list=byAisle.get(rk).slice().sort((a,b)=>a.x-b.x);
  out.push(...list);
 });
 return out;
}

function wmsInboundBuildPathForStrategy(orderedStops,strategy){
 if(!orderedStops.length)return[DOCK];
 if(strategy==='return'){
  const side=-0.9;
  const pts=[DOCK,{x:side,z:DOCK.z}];
  const byAisle=new Map();
  orderedStops.forEach(s=>{const k=s.loc[0];if(!byAisle.has(k))byAisle.set(k,[]);byAisle.get(k).push(s);});
  const aisles=[...byAisle.keys()].sort((a,b)=>RACKS.indexOf(b)-RACKS.indexOf(a));
  for(const rk of aisles){
   const list=byAisle.get(rk).slice().sort((a,b)=>a.x-b.x);
   const z=list[0].z;
   pts.push({x:side,z});
   list.forEach(s=>pts.push({x:s.x,z:s.z,loc:s.loc}));
   pts.push({x:side,z});
  }
  pts.push({x:side,z:DOCK.z},DOCK);
  return pts;
 }
 return pathOf(orderedStops);
}

function wmsInboundRouteOrder(stops,strategy='optimal'){
 const unique=[...new Map(stops.map(s=>[s.loc,s])).values()];
 if(strategy==='s_shape')return wmsInboundOrderStopsSShape(unique);
 if(strategy==='return')return wmsInboundOrderStopsReturn(unique);
 return wmsInboundOrderStopsOptimal(unique);
}

function wmsInboundBuildSubRoute(tasksSubset,strategy){
 const withLoc=tasksSubset.filter(t=>t.targetLoc);
 if(!withLoc.length)return{stops:[],path:[DOCK],meters:0,lifoOrder:[]};
 const locNodes=[...new Set(withLoc.map(t=>t.targetLoc))].map(loc=>locXZ(loc));
 const ordered=wmsInboundRouteOrder(locNodes,strategy);
 const path=wmsInboundBuildPathForStrategy(ordered,strategy);
 const meters=Math.round(lenOf(path));
 const stops=ordered.map((s,i)=>{
  const list=withLoc.filter(t=>t.targetLoc===s.loc);
  const weightKg=Number(list.reduce((a,t)=>a+(Number(t.weightKg)||t.qty*(bySku[t.sku]?.kg||0.4)),0).toFixed(1));
  return{
   stop:i+1,
   loc:s.loc,
   checkDigit:wmsLocCheckDigit(s.loc),
   equipment:+s.loc.slice(-1)>=3?'forklift_udt':'hand',
   weightKg,
   tasks:list
  };
 });
 const lifoOrder=[...stops].reverse().map((s,idx)=>({
  loadStep:idx+1,
  stop:s.stop,
  loc:s.loc,
  weightKg:s.weightKg,
  lpns:s.tasks.map(t=>t.lpnCode),
  positionLabel:idx===0?'Spód wózka':(idx===stops.length-1?'Wierzch (1. do zdjęcia)':'Warstwa '+(idx+1))
 }));
 return{stops,path,meters,lifoOrder};
}

function wmsInboundBuildAiPlan(strategyOverride=null){
 const openTasks=wmsInboundState.putawayTasks.filter(t=>t.status==='open');
 if(openTasks.some(t=>(t.targetLoc&&typeof t.aiScore!=='number')||(t.targetLoc&&typeof wmsIsLocationAllowedForProduct==='function'&&bySku[t.sku]&&!wmsIsLocationAllowedForProduct(t.targetLoc,bySku[t.sku])))){
  wmsAiPlanPutaway();
 }
 const refreshedOpen=wmsInboundState.putawayTasks.filter(t=>t.status==='open');
 const strategy=WMS_ROUTE_STRATEGY_LABELS[strategyOverride]?strategyOverride:(wmsInboundState.routeStrategy||'optimal');
 const rulesSig=(typeof wmsRackRules!=='undefined')?JSON.stringify(wmsRackRules):'';
 const cacheKey=`${wmsInboundPlanVer}|${strategy}|${wmsInboundState.fillOpenCartons!==false?1:0}|${rulesSig}|${refreshedOpen.map(t=>`${t.id}:${t.targetLoc||''}:${t.qty}:${t.aiScore??''}`).join(',')}`;
 if(wmsInboundPlanCache&&wmsInboundPlanCache.key===cacheKey)return wmsInboundPlanCache.val;
 const main=wmsInboundBuildSubRoute(refreshedOpen,strategy);
 const handTasks=refreshedOpen.filter(t=>t.targetLoc&&+t.targetLoc.slice(-1)<3);
 const forkTasks=refreshedOpen.filter(t=>t.targetLoc&&+t.targetLoc.slice(-1)>=3);
 const strategyCompare={[strategy]:main.meters};
 for(const stKey of ['optimal','s_shape','return']){
  if(stKey!==strategy)strategyCompare[stKey]=wmsInboundBuildSubRoute(refreshedOpen,stKey).meters;
 }
 const fillTasks=refreshedOpen.filter(t=>t.fillInfo&&(t.fillInfo.kind==='full_fill'||t.fillInfo.kind==='split_fill'));
 const savedShelvesCount=refreshedOpen.filter(t=>t.fillInfo?.kind==='full_fill').length;
 const splitGroupsCount=new Set(refreshedOpen.filter(t=>t.splitGroupId).map(t=>t.splitGroupId)).size;
 const planObj={
  strategy,
  strategyLabel:WMS_ROUTE_STRATEGY_LABELS[strategy]||strategy,
  fillOpenCartons:wmsInboundState.fillOpenCartons!==false,
  cartonFillsCount:fillTasks.length,
  savedShelvesCount,
  splitGroupsCount,
  stops:main.stops,
  path:main.path,
  meters:main.meters,
  lifoOrder:main.lifoOrder,
  strategyCompare,
  clusters:{
   hand:{label:'Kurs A — Wózek ręczny / paleciak (poziomy 1–2)',tasks:handTasks,...wmsInboundBuildSubRoute(handTasks,strategy)},
   forklift:{label:'Kurs B — Wózek widłowy wysokiego składowania (poziom 3 · UDT)',tasks:forkTasks,...wmsInboundBuildSubRoute(forkTasks,strategy)}
  },
  openCount:refreshedOpen.length,
  overridesCount:(wmsInboundState.overrides||[]).length
 };
 wmsInboundPlanCache={key:cacheKey,val:planObj};
 return planObj;
}

function wmsInboundBuildRoute(){
 return wmsInboundBuildAiPlan().stops;
}

function wmsSetRouteStrategy(strategy){
 if(!WMS_ROUTE_STRATEGY_LABELS[strategy])return;
 wmsInboundState.routeStrategy=strategy;
 wmsInboundSave();
 render();
 toast('Strategia trasy odkładania: '+WMS_ROUTE_STRATEGY_LABELS[strategy]);
}

function wmsToggleFillOpenCartons(enabled){
 wmsInboundState.fillOpenCartons=Boolean(enabled);
 const res=wmsAiPlanPutaway({fillOpenCartons:wmsInboundState.fillOpenCartons});
 render();
 log('Planer AI',`Dopełnianie otwartych kartonów: ${wmsInboundState.fillOpenCartons?'WŁĄCZONE':'WYŁĄCZONE'} (dopełnienia: ${res.fillCount}, zaoszczędzone półki: ${res.savedShelves})`);
 toast(wmsInboundState.fillOpenCartons
  ?`Włączono dopełnianie otwartych kartonów (dopełnienia: ${res.fillCount})`
  :'Wyłączono dopełnianie kartonów — wszystkie zadania na osobne półki');
}

function wmsReplanPutawayAction(){
 const res=wmsAiPlanPutaway();
 render();
 log('Planer AI',`Przeliczono półki AI dla ${res.planned}/${res.total} zadań (${WMS_ROUTE_STRATEGY_LABELS[res.strategy]}, dopełnienia: ${res.fillCount})`);
 toast(`Przeliczono plan półek AI (${res.planned} zadań · dopełnienia kartonów: ${res.fillCount})`);
}

/* ==================== Odkładanie: Check Digit + Uzasadnienie AI + Split Putaway + Override Reason Code ==================== */

function wmsInboundOpenPutaway(taskId){
 const task=wmsInboundState.putawayTasks.find(t=>t.id===taskId&&t.status==='open'),lpn=task&&wmsInboundState.lpns.find(l=>l.code===task.lpnCode);
 if(!task||!lpn)return toast('Nie znaleziono aktywnego zadania lub etykiety');
 const p=bySku[task.sku],udt=staff.filter(e=>e.udt);
 if(!p)return toast('Nie znaleziono produktu '+task.sku+' w kartotece');
 const cd=task.targetLoc?wmsLocCheckDigit(task.targetLoc):'--';
 const reasons=Array.isArray(task.aiReasons)&&task.aiReasons.length?task.aiReasons:['Dobór automatyczny AI'];
 const totalKg=(task.qty*(p.kg||0.4)).toFixed(1);
 const splitBanner=task.splitTotal>1
  ?`<div class="wms-split-banner"><span class="pill ${task.splitRole==='fill'?'p-g':'p-b'}">Część ${task.splitPart}/${task.splitTotal} · ${task.splitRole==='fill'?'Dopełnienie otwartego kartonu':'Nadwyżka na nową półkę'}</span> <span>Bazowy LPN: <code>${esc(lpn.code)}</code> (${lpn.qty} szt. łącznie) → teraz odkładasz <b>${task.qty} szt.</b></span></div>`
  :'';
 const fillBanner=(task.fillInfo&&(task.fillInfo.kind==='full_fill'||task.fillInfo.kind==='split_fill'))
  ?`<div class="wms-fill-banner">✓ Dopełnienie kartonu na <b>${esc(task.targetLoc)}</b>: było <b>${task.fillInfo.beforeQty} / ${task.fillInfo.cartonCap} szt.</b> → po dołożeniu <b>${task.fillInfo.afterQty} / ${task.fillInfo.cartonCap} szt.</b>${task.fillInfo.savedShelf?' (oszczędzono nową półkę!)':' (do pełna!)'}</div>`
  :'';

 modal('<form class="form wide" id="wms-putaway-form"><h2>Odkładanie '+esc(task.id)+'</h2>'+
  '<p><b>'+esc(p.name)+'</b> ('+esc(p.sku)+') · <b>'+task.qty+' szt.</b> ('+totalKg+' kg) · partia '+esc(task.lot||'—')+(task.expiry?' · FEFO '+esc(task.expiry):'')+'</p>'+
  splitBanner+fillBanner+
  (task.sourceLoc?'<p class="muted">Pobierz towar z kwarantanny: '+esc(task.sourceLoc)+'.</p>':'')+
  (task.targetLoc
   ?'<div class="wms-ai-sug-box"><div class="wms-ai-sug-hd"><span>Sugerowana półka AI: '+tag(task.targetLoc)+' <span class="wms-cd-badge">CD: '+esc(cd)+'</span></span>'+(typeof task.aiScore==='number'?'<span class="pill p-g">Ocena AI: '+task.aiScore+'/100</span>':'')+'</div>'+
    '<div class="wms-ai-why"><small>Dlaczego ta półka?</small> <span>'+esc(reasons.filter(r=>!/^Część\s+\d+\/\d+$/i.test(String(r||''))).join(' · '))+'</span></div></div>'
   :'<p class="pill p-o">Brak automatycznej sugestii — wskaż wolną półkę ręcznie.</p>')+
  '<label>Zeskanuj etykietę LPN<input type="text" name="lpn" autocomplete="off" required placeholder="'+esc(lpn.code)+'" value=""></label>'+
  '<label>Docelowa lokacja ALBO 2-cyfrowy Check Digit<input type="text" name="loc" id="wms-put-loc" autocomplete="off" required value="'+esc(task.targetLoc||'')+'" placeholder="'+(task.targetLoc?esc(task.targetLoc)+' lub CD: '+esc(cd):'np. A-02-1')+'"></label>'+
  (task.targetLoc?'<small class="muted" style="margin-top:-6px">Możesz zeskanować pełny adres (<b>'+esc(task.targetLoc)+'</b>) albo wpisać sam Check Digit: <b>'+esc(cd)+'</b>.</small>':'')+
  '<div class="wms-override-box" id="wms-override-box" style="display:none">'+
   '<b>Korekta sugestii AI (Override) — wybierz kod powodu:</b>'+
   '<label>Kod powodu (Reason Code)<select name="reasonCode" id="wms-put-rc"><option value="">— Wybierz powód korekty —</option>'+WMS_OVERRIDE_REASONS.map(([k,lbl])=>'<option value="'+esc(k)+'">'+esc(k)+' — '+esc(lbl)+'</option>').join('')+'</select></label>'+
   '<label>Komentarz (opcjonalnie)<input type="text" name="reasonNote" maxlength="160" placeholder="np. Paleta dostawcy blokuje wjazd w alejkę"></label>'+
  '</div>'+
  '<label>Operator UDT<select name="udt"><option value="">Nie dotyczy / wybierz przy poziomie 3</option>'+udt.map(e=>'<option value="'+e.id+'">'+esc(e.name)+'</option>').join('')+'</select></label>'+
  '<p class="muted">Zeskanuj LPN i adres półki (lub Check Digit). Poziom 3 wymaga operatora z uprawnieniami UDT.</p>'+
  '<div class="act"><button class="btn dark">Potwierdź odłożenie</button><button type="button" class="btn ghost" onclick="close_()">Anuluj</button></div></form>');

 const f=$('#wms-putaway-form');
 const locIn=$('#wms-put-loc');
 const ovBox=$('#wms-override-box');

 const resolveTypedLoc=val=>{
  const clean=String(val||'').trim().toUpperCase();
  if(task.targetLoc&&clean===cd)return{loc:task.targetLoc,byCheckDigit:true};
  return{loc:clean,byCheckDigit:false};
 };
 const toggleOverride=()=>{
  const res=resolveTypedLoc(locIn.value);
  const isDiff=Boolean(task.targetLoc&&res.loc&&res.loc!==task.targetLoc);
  if(ovBox)ovBox.style.display=isDiff?'flex':'none';
 };
 locIn.oninput=toggleOverride;
 toggleOverride();

 f.onsubmit=e=>{
  e.preventDefault();
  const scanned=f.lpn.value.trim().toUpperCase();
  const resolved=resolveTypedLoc(locIn.value);
  const dest=resolved.loc;
  const reasonCode=f.reasonCode.value.trim();
  const reasonNote=f.reasonNote.value.trim();

  if(scanned!==lpn.code.toUpperCase())return toast('Skanowana etykieta nie pasuje do zadania ('+lpn.code+')');
  if(!ALL.includes(dest))return toast('Nieznany adres lokacji. Wpisz kod półki z Lokalizacji albo Check Digit ('+cd+').');
  const isOverride=Boolean(task.targetLoc&&dest!==task.targetLoc);
  if(isOverride&&!reasonCode)return toast('Przy zmianie sugerowanej półki wybierz Kod powodu (Reason Code).');
  if(dest===task.sourceLoc)return toast('Wybierz lokację poza kwarantanną');
  if(!wmsInboundCapacityAllowed(p,dest,task.qty,task.lot,task.expiry||''))return toast('Lokacja jest zablokowana, zajęta innym towarem/datą FEFO albo przekroczyłaby pojemność kartonu / limit kg');
  if(+dest.slice(-1)>=3){const operator=staff.find(x=>String(x.id)===f.udt.value&&x.udt);if(!operator)return toast('Wybierz operatora z uprawnieniami UDT dla poziomu 3');task.operator=operator.name;}
  if(task.sourceLoc){
   const src=p.locs.find(x=>x.loc===task.sourceLoc&&x.lot===task.lot&&x.qty>=task.qty);
   if(!src)return toast('Stan kwarantanny zmienił się. Sprawdź partię.');
   src.qty-=task.qty;
   if(src.qty<=0){const si=p.locs.indexOf(src);if(si>=0)p.locs.splice(si,1);}
  }

  const appliedKey='TASK:'+task.id;
  put(p,dest,task.qty,task.lot,task.expiry?at(task.expiry):null);
  wmsInboundTrackLpnApplied(p,appliedKey);
  task.status='done';
  task.doneAt=new Date().toISOString();
  task.doneBy=user.n;
  task.finalLoc=dest;
  task.appliedKey=appliedKey;
  task.confirmedByCheckDigit=resolved.byCheckDigit;
  task.overrideReasonCode=isOverride?reasonCode:'';
  task.overrideReason=isOverride?[reasonCode,reasonNote].filter(Boolean).join(': '):'';

  if(!Array.isArray(lpn.placements))lpn.placements=[];
  lpn.placements.push({taskId:task.id,loc:dest,qty:task.qty,at:task.doneAt,role:task.splitRole||'full'});
  const stillOpen=wmsInboundState.putawayTasks.some(t=>t.lpnCode===lpn.code&&t.status==='open');
  if(!stillOpen){
   lpn.status='putaway';
   lpn.loc=lpn.placements.length>1?lpn.placements.map(x=>`${x.loc} (${x.qty})`).join(' + '):dest;
   lpn.putawayAt=task.doneAt;
   lpn.putawayBy=user.n;
   delete lpn.sourceLoc;
  }else if(task.sourceLoc){
   // Pozostała część zwolnionego LPN nadal leży na lokacji kwarantanny — nie zdejmuj blokady przed odłożeniem całości!
   lpn.status='putaway_pending';
   lpn.loc=task.sourceLoc;
  }else{
   lpn.status='received';
   lpn.loc=lpn.placements.map(x=>`${x.loc} (${x.qty})`).join(' + ');
  }

  if(isOverride){
   if(!Array.isArray(wmsInboundState.overrides))wmsInboundState.overrides=[];
   wmsInboundState.overrides.unshift({
    at:task.doneAt,taskId:task.id,lpnCode:lpn.code,sku:p.sku,product:p.name,
    suggestedLoc:task.targetLoc,finalLoc:dest,reasonCode,note:reasonNote,who:user.n
   });
   log('Korekta AI',`${lpn.code}: ${task.targetLoc} → ${dest} (${reasonCode}${reasonNote?': '+reasonNote:''})`);
  }
  if(!stillOpen&&task.sourceLoc&&!wmsInboundState.lpns.some(x=>x.code!==lpn.code&&(x.loc===task.sourceLoc||x.sourceLoc===task.sourceLoc)&&['quarantine','putaway_pending'].includes(x.status)))wmsInboundRestoreLocType(task.sourceLoc,lpn.locTypeBefore);
  rebuild();wmsInboundSave();
  log('Odkładanie',`${lpn.code}${task.splitTotal>1?` (${task.splitPart}/${task.splitTotal})`:''}: ${p.name}, ${task.sourceLoc?task.sourceLoc+' → ':''}${dest}${resolved.byCheckDigit?' (CD '+cd+')':''}`,String(task.qty));
  window.wmsOpsLog?.({eventType:'PUTAWAY',entityType:'lpn',entityId:lpn.code,title:`Odłożono ${p.name} (${p.sku}) na półkę ${dest}`,fromLoc:task.sourceLoc||'STAGE-IN',toLoc:dest,qtyDelta:Number(task.qty)||0,source:'scanner'});
  close_();render();
  toast(`${lpn.code}${task.splitTotal>1?` (część ${task.splitPart}/${task.splitTotal})`:''}: odłożono ${task.qty} szt. na ${dest}${resolved.byCheckDigit?' (CD '+cd+')':''}`);
 };
}

function wmsInboundReleaseQuarantineAsk(lpnCode){
 const lpn=wmsInboundState.lpns.find(x=>x.code===lpnCode&&x.status==='quarantine');if(!lpn)return;
 modal('<div class="form"><h2>Zwolnić '+esc(lpn.code)+' z kwarantanny?</h2><p>'+esc(lpn.product)+' · '+lpn.qty+' szt. · '+esc(lpn.loc)+' · '+esc(lpn.damageReason||'')+'</p>'+
  '<p class="muted">Po zwolnieniu towar nadal będzie niedostępny do sprzedaży, dopóki magazynier nie odłoży go na prawidłową lokację.</p>'+
  '<div class="act"><button class="btn dark" data-act="wmsInboundRelease:'+esc(lpn.code)+'">Tak, po kontroli jakości</button><button class="btn ghost" onclick="close_()">Zostaw</button></div></div>');
}
function wmsInboundReleaseQuarantine(lpnCode){
 const lpn=wmsInboundState.lpns.find(x=>x.code===lpnCode&&x.status==='quarantine');if(!lpn)return;
 const task=wmsInboundCreateTask(lpn,lpn.loc);lpn.sourceLoc=lpn.loc;
 wmsAiPlanPutaway();log('Kontrola jakości',lpn.code+': zwolniono po kontroli, zadanie '+task.id);close_();render();toast('Zwolniono. Wykonaj zadanie odkładania.');
}
function wmsInboundWriteOffAsk(lpnCode){
 const lpn=wmsInboundState.lpns.find(x=>x.code===lpnCode&&x.status==='quarantine');if(!lpn)return;
 modal('<form class="form" id="wms-writeoff-form"><h2>Odpis uszkodzonego towaru</h2><p>'+esc(lpn.product)+' · '+lpn.qty+' szt. · '+esc(lpn.code)+'</p>'+
  '<p class="muted">Stan magazynowy zostanie pomniejszony. Wpisz powód decyzji.</p><label>Powód<input type="text" name="reason" maxlength="160" required placeholder="np. reklamacja uznana, towar zutylizowano"></label>'+
  '<div class="act"><button class="btn dark">Potwierdź odpis</button><button type="button" class="btn ghost" onclick="close_()">Anuluj</button></div></form>');
 const f=$('#wms-writeoff-form');f.onsubmit=e=>{
  e.preventDefault();const p=bySku[lpn.sku];if(!p)return toast('Nie znaleziono produktu '+lpn.sku);
  const loc=p.locs.find(x=>x.loc===lpn.loc&&x.lot===lpn.lot);
  if(!loc||loc.qty<lpn.qty)return toast('Nie znaleziono pełnego stanu kwarantanny');
  loc.qty-=lpn.qty;
  if(loc.qty<=0){const li=p.locs.indexOf(loc);if(li>=0)p.locs.splice(li,1);}
  lpn.status='written_off';lpn.writtenOffAt=new Date().toISOString();lpn.writtenOffBy=user.n;lpn.writeOffReason=f.reason.value.trim();
  if(!wmsInboundState.lpns.some(x=>x.code!==lpn.code&&x.loc===lpn.loc&&['quarantine','putaway_pending'].includes(x.status)))wmsInboundRestoreLocType(lpn.loc,lpn.locTypeBefore);
  rebuild();wmsInboundSave();log('Odpis',p.name+', '+lpn.qty+' szt.: '+lpn.writeOffReason,'-'+lpn.qty);close_();render();toast('Odpis zapisany w historii');
 };
}

/* ==================== Rozbudowane etykiety LPN (Code 128 + QR 2D + Półka AI + CD) i sztukowe ==================== */

function wmsBuildLpnLabelHtml(lpn){
 const p=bySku[lpn.sku];
 const lpnTasks=wmsInboundState.putawayTasks.filter(t=>t.lpnCode===lpn.code);
 const task=lpnTasks[0];
 const isHold=lpn.status==='quarantine';
 const isSscc=lpn.codeSource==='supplier_sscc';
 const hdrTitle=isHold?'KWARANTANNA':(isSscc?'SSCC DOSTAWCY (ASN)':'LPN WEWNĘTRZNY');
 const isSplit=lpnTasks.length>1;
 const targetLoc=lpn.loc||task?.targetLoc||'';
 const cd=targetLoc&&ALL.includes(targetLoc)?wmsLocCheckDigit(targetLoc):(task?.targetLoc?wmsLocCheckDigit(task.targetLoc):'--');
 const targetDisplay=isHold
  ?'KWARANTANNA'
  :(isSplit
   ?lpnTasks.map(t=>`${t.targetLoc||t.finalLoc||'?'} (${t.qty})`).join(' + ')
   :(targetLoc?'→ '+targetLoc+' · CD: '+cd:'DO ODKŁADANIA'));
 const aiHint=task?.aiReasons?.length?task.aiReasons.slice(0,2).join(' · '):'';
 const weightKg=Number(lpn.weightKg||(lpn.qty*(p?.kg||0.4))).toFixed(1);
 const qrPayload=`${lpn.code}|${lpn.sku}|${lpn.qty}|${lpn.lot||''}|${lpn.expiry||''}`;
 const footerNote=isSscc
  ?'Oryginalny SSCC-18 dostawcy z ASN · re-use bez generowania GS1'
  :'Wewnętrzny kod WMS · nie jest numerem GS1 SSCC';

 return'<div class="label wms-lpn-label">'+
  '<div class="hd"><span class="carrier" style="font-size:12.5pt">'+esc(hdrTitle)+'</span><span style="text-align:right;font-size:7.5pt;line-height:1.25"><b>'+esc(lpn.receiptId)+'</b>'+(lpn.poId?'<br>'+esc(lpn.poId):'')+'</span></div>'+
  '<div class="blk"><small>Produkt / SKU</small><b style="font-size:10.5pt">'+esc(p?.name||lpn.product)+'</b><br>'+esc(lpn.sku)+(lpn.supplier?' · '+esc(lpn.supplier):'')+'</div>'+
  '<div class="blk" style="display:flex;justify-content:space-between;align-items:center;gap:6px"><div><small>Ilość · Waga brutto · Partia / FEFO</small><b>'+lpn.qty+' szt.</b> · '+weightKg+' kg<br><b>LOT: '+esc(lpn.lot||'bez partii')+'</b>'+(lpn.expiry?'<br><b>FEFO: '+esc(lpn.expiry)+'</b>':'')+'</div>'+
   '<div style="flex:none">'+wmsSimpleQrSvg(qrPayload,66)+'</div></div>'+
  '<div class="blk" style="text-align:center;padding:2.5mm 0"><small>Docelowa półka AI + Check Digit</small><div style="font-size:'+(isSplit?'12pt':'16pt')+';font-weight:800;line-height:1.15">'+esc(targetDisplay)+'</div>'+(aiHint&&!isHold?'<div style="font-size:7.5pt;color:#333;margin-top:1mm">'+esc(aiHint)+'</div>':'')+'</div>'+
  '<div style="margin-top:2mm">'+code128(lpn.code)+'<div class="code">'+esc(lpn.code)+'</div></div>'+
  '<div style="margin-top:auto;border-top:1px solid #000;padding-top:1.5mm;font-size:7.5pt;text-align:center">'+esc(footerNote)+'</div></div>';
}

function wmsInboundPrintLpn(lpnCode){
 const lpn=wmsInboundState.lpns.find(x=>x.code===lpnCode);if(!lpn)return;
 const sameReceipt=wmsInboundState.lpns.filter(x=>x.receiptId===lpn.receiptId);
 modal('<div style="display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap">'+wmsBuildLpnLabelHtml(lpn)+
  '<div style="width:240px;display:flex;flex-direction:column;gap:10px"><h2>'+esc(lpn.code)+'</h2>'+
  '<p class="muted">'+(lpn.codeSource==='supplier_sscc'?'Zachowany oryginalny numer SSCC-18 dostawcy z ASN.':'Wewnętrzna etykieta LPN z kodem Code 128, kodem 2D QR oraz docelową półką AI i Check Digit.')+'</p>'+
  '<button class="btn dark" onclick="window.print()">Drukuj etykietę (100×150)</button>'+
  (sameReceipt.length>1?'<button class="btn" data-act="wmsInboundPrintBatch:'+esc(lpn.receiptId)+'">Drukuj wszystkie z '+esc(lpn.receiptId)+' ('+sameReceipt.length+')</button>':'')+
  (lpn.needsUnitLabels?'<button class="btn" data-act="wmsInboundPrintUnit:'+esc(lpn.receiptId)+'|'+esc(lpn.sku)+'">Drukuj etykiety sztukowe ('+lpn.qty+' szt.)</button>':'')+
  '<button class="btn ghost" onclick="close_()">Zamknij</button></div></div>');
}

function wmsInboundPrintBatchLpn(receiptId){
 const list=wmsInboundState.lpns.filter(x=>x.receiptId===receiptId);
 if(!list.length)return toast('Brak etykiet LPN dla dokumentu '+receiptId);
 modal('<div class="form wms-wide"><h2>Druk zbiorczy etykiet LPN · '+esc(receiptId)+' ('+list.length+' szt.)</h2>'+
  '<p class="muted">Każdy nośnik posiada unikalny kod Code 128, kod 2D QR (LPN|SKU|QTY|LOT|EXP) oraz docelową półkę AI z Check Digit.</p>'+
  '<div class="slabs wms-batch-labels">'+list.map(wmsBuildLpnLabelHtml).join('')+'</div>'+
  '<div class="act" style="margin-top:12px"><button class="btn dark" data-act="printSlabs">Drukuj wszystkie etykiety ('+list.length+')</button><button class="btn ghost" onclick="close_()">Zamknij</button></div></div>');
}

function wmsInboundPrintUnitLabels(arg){
 const [receiptId,sku]=String(arg||'').split('|');
 const r=wmsInboundState.receipts.find(x=>x.id===receiptId);
 const line=r?.lines?.find(l=>l.sku===sku);
 const p=bySku[sku];
 if(!p)return toast('Nie znaleziono produktu '+sku);
 const code=line?.unitBarcode||wmsInboundState.internalBarcodes?.[sku]||p.eans?.[0]?.code||p.sku;
 const qty=Number(line?.unitLabelsQty||line?.good||line?.expected||1);
 const previewCount=Math.min(4,Math.max(1,qty));
 const unitSlab=`<div class="slab wms-unit-slab">
  <div style="display:flex;justify-content:space-between;align-items:center;font-size:10pt;font-weight:700"><span>${esc(p.name.slice(0,30))}</span><span>${esc(p.sku)}</span></div>
  ${code128(code)}
  <div style="display:flex;justify-content:space-between;font-size:8pt"><code>${esc(code)}</code><span>${line?.lot?'LOT: '+esc(line.lot):'Kod wewn. WMS'}</span></div>
 </div>`;
 modal('<div class="form wms-wide"><h2>Etykiety sztukowe (Code 128) · '+esc(p.name)+'</h2>'+
  '<p class="muted">Do wydrukowania: <b>'+qty+' szt.</b> (podgląd '+previewCount+' etykiet na arkuszu). Kod: <code>'+esc(code)+'</code>'+(String(code).startsWith('200')?' · wewnętrzna pula GS1 200–299':'')+'.</p>'+
  '<div class="slabs">'+Array.from({length:previewCount},()=>unitSlab).join('')+'</div>'+
  '<div class="act" style="margin-top:12px"><button class="btn dark" data-act="printSlabs">Drukuj etykiety sztukowe ('+qty+' szt.)</button><button class="btn ghost" onclick="close_()">Zamknij</button></div></div>');
}

function wmsInboundReceiptDetails(receiptId){
 const r=wmsInboundState.receipts.find(x=>x.id===receiptId);if(!r)return;
 const labels=wmsInboundState.lpns.filter(l=>l.receiptId===r.id);
 modal('<div class="form wms-wide"><h2>Szczegóły '+esc(r.id)+'</h2><p>'+esc(r.supplier)+' · Rampa '+r.dock+' · '+esc(r.date)+' '+esc(r.time)+(r.supplierSscc?' · SSCC ASN: <code>'+esc(r.supplierSscc)+'</code>':'')+'</p>'+
  table(['Produkt','Oczekiwano','Policzono','Dobre','Uszkodzone','Kod / etykiety','Różnica'],(r.lines||[]).map(l=>'<tr><td>'+esc(bySku[l.sku]?.name||l.sku)+'<small>'+esc(l.sku)+' · partia '+esc(l.lot||'—')+'</small></td><td>'+l.expected+'</td><td>'+l.actual+'</td><td>'+l.good+'</td><td>'+l.damaged+'</td><td>'+(l.needsUnitLabels?btn('wmsInboundPrintUnit:'+r.id+'|'+l.sku,'Etykiety sztuk. ('+l.good+')'):'EAN OK')+'</td><td>'+esc(l.variance||'—')+'</td></tr>').join(''))+
  '<p class="muted">'+(r.note?esc(r.note):'Brak dodatkowych uwag')+'</p><div class="act">'+(labels.length?btn('wmsInboundPrintBatch:'+r.id,'Drukuj wszystkie etykiety PZ ('+labels.length+')','dark'):'')+'<button class="btn ghost" onclick="close_()">Zamknij</button></div></div>');
}

/* ==================== Bezpieczny replay stanu po F5 (z pełną ochroną przed dublowaniem Split Putaway) ==================== */

function wmsInboundReplayStoredStock(prodUpdates={}){
 wmsInboundReplayApplied=true;
 let mutated=false;
 // 1. Odtwórz zapisane kody wewnętrzne 200... w kartotece produktów
 for(const[sku,code]of Object.entries(wmsInboundState.internalBarcodes||{})){
  const p=bySku[sku];
  if(p&&code&&!p.eans.some(e=>e.code===code))p.eans.push({code,mult:1,internal:true});
 }

 const replayedLpnCodes=new Set();

 // 2. Odtwórz wszystkie wykonane zadania odkładania (po unikalnym task.id / appliedKey — bezpieczne dla Split Putaway i dopełnień!)
 const doneTasks=wmsInboundState.putawayTasks.filter(t=>t.status==='done'&&t.finalLoc&&t.qty>0);
 for(const task of doneTasks){
  const p=bySku[task.sku];if(!p)continue;
  const appliedKey=task.appliedKey||('TASK:'+task.id);
  replayedLpnCodes.add(task.lpnCode);
  if(p._appliedInboundLpns&&p._appliedInboundLpns.has(appliedKey))continue;
  const qtyOverrideAt=prodUpdates?.[task.sku]?.qtyUpdatedAt;
  const stamp=task.doneAt||task.createdAt||'';
  if(qtyOverrideAt&&stamp&&stamp<=qtyOverrideAt){wmsInboundTrackLpnApplied(p,appliedKey);continue;}

  let loc=task.finalLoc,current=locMap[loc];
  if(current&&(current.p.sku!==p.sku||!wmsCanConsolidateOnShelf(p,current.l.exp,task.expiry||''))){
   const alternative=ALL.filter(a=>!locMap[a]&&a!==loc&&(typeof wmsIsLocationAllowedForProduct!=='function'||wmsIsLocationAllowedForProduct(a,p))).sort((a,b)=>dist(a)-dist(b))[0];
   if(!alternative){p.unassignedQty=(p.unassignedQty||0)+task.qty;wmsInboundTrackLpnApplied(p,appliedKey);mutated=true;continue;}
   task.finalLoc=loc=alternative;mutated=true;
  }
  const existing=p.locs.find(x=>x.loc===loc);
  if(existing){
   if(existing.qty<=0){existing.lot=task.lot||'PZ';existing.exp=task.expiry?at(task.expiry):null;}
   existing.qty+=task.qty;
   if(existing.cap&&existing.qty>existing.cap)existing.cap=existing.qty;
  }else{
   const cap=Math.max(task.qty,wmsGetCartonCapacity(p,loc));
   p.locs.push({loc,qty:task.qty,lot:task.lot||'PZ',exp:task.expiry?at(task.expiry):null,cap});
  }
  wmsInboundTrackLpnApplied(p,appliedKey);
  rebuild();
 }

 // 3. Odtwórz kwarantannę / putaway_pending oraz ewentualne starsze etykiety putaway bez zapisanych doneTasks
 const doneQtyByLpn=new Map();
 for(const task of doneTasks){
  doneQtyByLpn.set(task.lpnCode,(doneQtyByLpn.get(task.lpnCode)||0)+task.qty);
 }
 const stored=wmsInboundState.lpns.filter(l=>['quarantine','putaway_pending','putaway'].includes(l.status)&&(l.sourceLoc||l.loc)&&l.qty>0);
 for(const lpn of stored){
  if(lpn.status==='putaway'&&replayedLpnCodes.has(lpn.code))continue;
  const p=bySku[lpn.sku];if(!p)continue;
  if(p._appliedInboundLpns&&p._appliedInboundLpns.has(lpn.code))continue;
  const remQty=lpn.status==='putaway_pending'?Math.max(0,lpn.qty-(doneQtyByLpn.get(lpn.code)||0)):lpn.qty;
  if(remQty<=0){wmsInboundTrackLpnApplied(p,lpn.code);continue;}
  const qtyOverrideAt=prodUpdates?.[lpn.sku]?.qtyUpdatedAt;
  const lpnStamp=lpn.putawayAt||lpn.createdAt||'';
  if(qtyOverrideAt&&lpnStamp&&lpnStamp<=qtyOverrideAt){wmsInboundTrackLpnApplied(p,lpn.code);continue;}
  let loc=(lpn.status==='putaway_pending'&&lpn.sourceLoc)?lpn.sourceLoc:lpn.loc;
  if(!ALL.includes(loc))continue;
  const current=locMap[loc];
  if(current&&(current.p.sku!==p.sku||!wmsCanConsolidateOnShelf(p,current.l.exp,lpn.expiry||''))){
   const alternative=ALL.filter(a=>!locMap[a]&&a!==loc&&(typeof wmsIsLocationAllowedForProduct!=='function'||wmsIsLocationAllowedForProduct(a,p))&&!wmsInboundState.lpns.some(x=>x.code!==lpn.code&&(x.loc===a||x.sourceLoc===a)&&['quarantine','putaway_pending','putaway'].includes(x.status))).sort((a,b)=>dist(a)-dist(b))[0];
   if(!alternative){p.unassignedQty=(p.unassignedQty||0)+remQty;lpn.loc=null;wmsInboundTrackLpnApplied(p,lpn.code);mutated=true;continue;}
   lpn.loc=loc=alternative;
   if(lpn.sourceLoc){
    const oldSrc=lpn.sourceLoc;
    lpn.sourceLoc=loc;
    wmsInboundState.putawayTasks.forEach(t=>{if(t.lpnCode===lpn.code&&t.status==='open'&&t.sourceLoc===oldSrc)t.sourceLoc=loc;});
   }
   mutated=true;
  }
  if(['quarantine','putaway_pending'].includes(lpn.status))locType[loc]='Kwarantanna';
  const existing=p.locs.find(x=>x.loc===loc);
  if(existing){if(existing.qty<=0){existing.lot=lpn.lot||'PZ';existing.exp=lpn.expiry?at(lpn.expiry):null;}existing.qty+=remQty;}
  else p.locs.push({loc,qty:remQty,lot:lpn.lot||'PZ',exp:lpn.expiry?at(lpn.expiry):null,cap:Math.max(remQty,wmsGetCartonCapacity(p,loc))});
  wmsInboundTrackLpnApplied(p,lpn.code);
  rebuild();
 }
 if(mutated)wmsInboundSave();
 rebuild();
}

/* ==================== Render widoku Przyjęcia + Planer Odkładania AI (v2.8.0) ==================== */

function wmsTaskAiSummaryHtml(t){
 const scoreNum=Number(t.aiScore||0);
 const scoreCls=scoreNum>=75?'p-g':(scoreNum>=50?'p-b':'p-o');
 const rawReasons=(t.aiReasons||[]).map(r=>String(r||'').trim()).filter(r=>r&&!/^Część\s+\d+\/\d+$/i.test(r));
 let mainReason='';
 if(t.fillInfo?.kind==='full_fill'){
  mainReason=`Dopełnienie kartonu (${t.fillInfo.beforeQty} → ${t.fillInfo.afterQty} / ${t.fillInfo.cartonCap} szt. · oszczędzono półkę)`;
 }else if(t.fillInfo?.kind==='split_fill'){
  mainReason=`Dopełnienie kartonu (${t.fillInfo.beforeQty} → ${t.fillInfo.afterQty} / ${t.fillInfo.cartonCap} szt.)`;
 }else if(t.fillInfo?.kind==='overflow'){
  mainReason=t.fillInfo.afterFillLoc?`Nadwyżka po dopełnieniu ${t.fillInfo.afterFillLoc}`:'Nadwyżka po dopełnieniu kartonu';
 }else if(rawReasons.some(r=>r.includes('FEFO'))){
  mainReason='Osobna półka (inna data FEFO)';
 }else if(rawReasons.length){
  mainReason=rawReasons[0];
 }else{
  mainReason='Dobór automatyczny AI';
 }
 const seen=new Set([mainReason.toLowerCase()]);
 const extra=[];
 for(const r of rawReasons){
  const rl=r.toLowerCase();
  if(seen.has(rl))continue;
  if((t.fillInfo?.kind==='full_fill'||t.fillInfo?.kind==='split_fill')&&rl.startsWith('dopełnienie kartonu'))continue;
  if(t.fillInfo?.kind==='overflow'&&rl.startsWith('nadwyżka po dopełnieniu'))continue;
  if(mainReason.includes('FEFO')&&rl.includes('fefo'))continue;
  seen.add(rl);
  extra.push(r);
 }
 return`<div class="wms-ai-cell"><div class="wms-ai-line1"><span class="pill ${scoreCls}">${scoreNum}/100</span><b class="wms-ai-main">${esc(mainReason)}</b></div>${extra.length?`<div class="wms-ai-sub">${esc(extra.join(' · '))}</div>`:''}</div>`;
}

function wmsInboundRender(box){
 const pos=wmsInboundState.purchaseOrders,receipts=wmsInboundState.receipts,lpns=wmsInboundState.lpns,tasks=wmsInboundState.putawayTasks;
 const plan=wmsInboundBuildAiPlan();
 const route=plan.stops,openTasks=tasks.filter(t=>t.status==='open'),atDock=receipts.filter(r=>r.status==='arrived');
 const pendingOrders=pos.filter(p=>['ordered','receiving','partial'].includes(p.status)),quarantine=lpns.filter(l=>l.status==='quarantine');

 let h=kpis([
  ['Zamówienia w drodze',pendingOrders.length,'','po ręcznym wysłaniu lub z awizacji'],
  ['Dostawy na rampie',atDock.length,'','czekają na kontrolę i etykietowanie'],
  ['Odkładanie AI',openTasks.length,'',plan.cartonFillsCount?`dopełnienia kartonów: ${plan.cartonFillsCount} · korekt AI: ${plan.overridesCount}`:`otwarte zadania · korekt AI: ${plan.overridesCount}`],
  ['Kwarantanna',quarantine.reduce((a,l)=>a+l.qty,0),'','szt. niedostępnych do sprzedaży']
 ]);

 h+='<div class="tools"><button class="btn dark" data-act="wmsInboundNewPO">Nowe zamówienie zakupu</button><button class="btn" data-act="wmsAskAiPutaway">Zapytaj Asystenta AI o rozłożenie</button><span class="muted">Awizacja / PO → kontrola &amp; AI kody 200… → Planer AI z dopełnianiem kartonów → trasa 2D/3D</span></div>';

 const stratSeg='<div class="seg">'+Object.entries(WMS_ROUTE_STRATEGY_LABELS).map(([k,lbl])=>`<button type="button" class="${plan.strategy===k?'on':''}" data-act="wmsRouteStrategy:${k}">${esc(lbl)}${route.length?' ('+plan.strategyCompare[k]+' m)':''}</button>`).join('')+'</div>';
 const fillToggleHtml=`<label class="chk wms-fill-toggle" title="Gdy włączone, AI najpierw dopełnia niepełne kartony tego samego SKU (z zachowaniem FEFO dla produktów datowanych)"><input type="checkbox" id="wms-fill-cartons-chk" ${plan.fillOpenCartons?'checked':''}> <b>Dopełniaj otwarte kartony na półkach (nie marnuj miejsc)</b></label>`;

 if(route.length){
  const handCl=plan.clusters.hand,forkCl=plan.clusters.forklift;
  const fillStatPill=`<div class="wms-fill-summary-bar" id="wms-fill-summary-bar">
   <span class="pill ${plan.cartonFillsCount?'p-g':'p-n'}"><b>Dopełnienia kartonów: ${plan.cartonFillsCount}</b></span>
   <span class="muted">${plan.savedShelvesCount?`Zaoszczędzone nowe półki: <b>${plan.savedShelvesCount}</b>`:'Brak w pełni zaoszczędzonych półek'}${plan.splitGroupsCount?` · Automatyczne podziały (dopełnienie + nadwyżka): <b>${plan.splitGroupsCount}</b>`:''}</span>
  </div>`;
  const clusterBadges=`<div class="wms-clusters-bar">
   <div class="wms-cluster-chip"><b>${esc(handCl.label)}</b><span>${handCl.stops.length} przystanków · ${handCl.tasks.length} zadań · ${handCl.meters} m</span></div>
   <div class="wms-cluster-chip ${forkCl.stops.length?'is-udt':''}"><b>${esc(forkCl.label)}</b><span>${forkCl.stops.length} przystanków · ${forkCl.tasks.length} zadań · ${forkCl.meters} m</span></div>
  </div>`;
  const lifoHtml=plan.lifoOrder.length
   ?`<div class="wms-lifo-bar"><b>Załadunek LIFO na wózek:</b> ${plan.lifoOrder.map(x=>`<span class="wms-lifo-step"><b>${esc(x.positionLabel)}</b>: Stop ${x.stop} (${esc(x.loc)} · ${x.weightKg} kg)</span>`).join(' → ')}</div>`
   :'';

  h+='<div class="card wms-route-card" id="wms-ai-putaway-card">'+
   '<div class="wms-plan-hd"><div><h3>Planer odkładania AI — Półki i Trasa <small>'+route.length+' przystanków · ok. '+plan.meters+' m · '+esc(plan.strategyLabel)+'</small></h3>'+
   '<p class="muted" style="margin-top:3px">Priorytet #1: dopełnianie otwartych kartonów (z automatycznym podziałem na dopełnienie + nadwyżkę i ścisłą ochroną FEFO). Następnie scoring 0–100 pkt.</p></div>'+
   '<div class="act"><button type="button" class="btn dark" data-act="wmsOpenPutawayMap:3d">Pokaż trasę na Mapie 3D</button><button type="button" class="btn" data-act="wmsOpenPutawayMap:2d">Mapa 2D</button><button type="button" class="btn" data-act="wmsReplanPutaway">Przelicz plan półek AI</button><button type="button" class="btn" style="border:1px solid var(--ac);color:var(--ink);background:var(--surface)" data-act="wmsAskAiPutaway">Zapytaj AI</button></div></div>'+
   '<div class="tools" style="margin:10px 0;justify-content:space-between">'+stratSeg+fillToggleHtml+'</div>'+
   fillStatPill+clusterBadges+lifoHtml+
   table(['Stop','Lokalizacja & CD','Etykiety LPN / towar','Ocena AI & Dlaczego tu (AI)','Kurs / sprzęt',''],route.map(s=>
    '<tr><td><b>#'+s.stop+'</b></td>'+
    '<td>'+tag(s.loc)+' <span class="wms-cd-badge" title="Kod kontrolny lokalizacji (Check Digit)">CD: '+esc(s.checkDigit)+'</span><small>'+esc(zone(s.loc))+'</small></td>'+
    '<td>'+s.tasks.map(t=>'<div><b>'+esc(t.lpnCode)+'</b>'+(t.splitTotal>1?' <span class="muted">· Część '+t.splitPart+'/'+t.splitTotal+'</span>':'')+' · '+esc(bySku[t.sku]?.name||t.sku)+' <b>×'+t.qty+'</b><small>partia '+esc(t.lot||'—')+(t.expiry?' · FEFO '+esc(t.expiry):'')+' · '+Number(t.weightKg||t.qty*(bySku[t.sku]?.kg||0.4)).toFixed(1)+' kg</small></div>').join('')+'</td>'+
    '<td>'+s.tasks.map(t=>wmsTaskAiSummaryHtml(t)).join('')+'</td>'+
    '<td>'+(s.equipment==='forklift_udt'?'<span class="pill p-o">Kurs B · Widłowy + UDT</span>':'<span class="pill p-g">Kurs A · Wózek ręczny</span>')+'</td>'+
    '<td><div class="act">'+s.tasks.map(t=>btn('wmsInboundPutaway:'+t.id,'Skanuj i odłóż','dark')).join('')+'</div></td></tr>'
   ).join(''))+
   (wmsInboundState.overrides?.length?'<div class="wms-ov-summary muted">Zarejestrowane korekty AI (Override): <b>'+wmsInboundState.overrides.length+'</b> · ostatnia: '+esc(wmsInboundState.overrides[0].suggestedLoc+' → '+wmsInboundState.overrides[0].finalLoc+' ('+wmsInboundState.overrides[0].reasonCode+')')+'</div>':'')+
   '</div>';
 }else{
  h+='<div class="card" id="wms-ai-putaway-card"><div class="wms-plan-hd"><div><h3>Planer odkładania AI — Półki i Trasa</h3><p class="muted">'+(openTasks.length?'Część etykiet nie ma jeszcze sugerowanej wolnej lokacji. Kliknij „Przelicz plan półek AI” albo wskaż wolne miejsce ręcznie.':'Po przyjęciu towaru na rampie pojawią się tu etykiety LPN, automatyczne dopełnienia otwartych kartonów, punktacja półek AI, Check Digit i interaktywna trasa 2D/3D.')+'</p></div>'+
   '<div class="act"><button type="button" class="btn" data-go="carriers">Otwórz Dostawy DO magazynu</button><button type="button" class="btn" style="border:1px solid var(--ac);color:var(--ink);background:var(--surface)" data-act="wmsAskAiPutaway">Zapytaj AI o rozłożenie</button></div></div><div class="tools" style="margin:10px 0 0">'+fillToggleHtml+'</div></div>';
 }

 const poRows=pos.map(po=>{
  const active=wmsInboundActiveReceipt(po.id),remaining=po.lines.reduce((a,l)=>a+wmsInboundOutstanding(po,l),0);
  let actions='';
  if(po.status==='draft')actions=btn('wmsInboundMarkAsk:'+po.id,'Oznacz jako wysłane')+btn('wmsInboundCancelAsk:'+po.id,'Anuluj','ghost');
  else if(po.status==='ordered')actions=btn('wmsInboundArrival:'+po.id,'Zarejestruj przyjazd','dark');
  else if(po.status==='partial')actions=btn('wmsInboundArrival:'+po.id,'Przyjmij kolejną dostawę','dark')+btn('wmsInboundCloseShortAsk:'+po.id,'Zamknij z niedoborem','ghost');
  else if(po.status==='receiving'&&active)actions=btn('wmsInboundReceive:'+active.id,'Wznów kontrolę','dark');
  return'<tr><td><b>'+esc(po.id)+'</b><small>'+esc(po.supplierNo||'')+'</small></td><td><b>'+esc(po.supplier)+'</b><br>'+wmsInboundLineSummary(po)+'</td>'+
   '<td>'+esc(po.expectedDate)+' · '+esc(po.time)+'<small>Rampa '+po.dock+(po.asn?' · ASN '+esc(po.asn):'')+(po.supplierSscc?' · SSCC ASN':'')+'</small></td>'+
   '<td>'+wmsInboundPill(po.status)+(remaining?'<small>pozostało '+remaining+' szt.</small>':'')+'</td><td><div class="act">'+actions+'</div></td></tr>';
 }).join('');
 h+='<div class="card" style="--i:2"><h3>Zamówienia zakupu <small>projekty i terminy dostaw</small><button class="btn" data-act="wmsInboundNewPO">Dodaj PO</button></h3>'+
  (pos.length?table(['Numer','Dostawca / pozycje','Plan / rampa','Status',''],poRows):'<div class="muted">Nie ma jeszcze zamówień zakupu. Możesz też przejść do Centrum Kurierów → Dostawy DO magazynu i kliknąć „Odbierz od razu na rampie (PZ)”.</div>')+'</div>';

 const reorder=toOrder();
 h+='<div class="card"><h3>Propozycje uzupełnienia <small>niski stan bez otwartego zamówienia</small></h3>'+
  (reorder.length?table(['Produkt','Stan / minimum',''],reorder.map(p=>'<tr><td><b>'+esc(p.name)+'</b><small>'+esc(p.sku)+'</small></td><td>'+p.qty+' / '+p.min+' szt.</td><td>'+btn('orderStock:'+p.sku,'Utwórz projekt PO')+'</td></tr>').join('')):'<p class="muted">Brak produktów wymagających zamówienia.</p>')+'</div>';

 const receiptRows=receipts.map(r=>{
  const labels=lpns.filter(l=>l.receiptId===r.id),actual=(r.lines||[]).reduce((a,l)=>a+(Number(l.actual)||0),0);
  const diff=(r.lines||[]).filter(l=>l.actual!==null&&l.actual!==l.expected).map(l=>(bySku[l.sku]?.name||l.sku)+': oczekiwano '+l.expected+', policzono '+l.actual).join('; ');
  const unitLabelLines=(r.lines||[]).filter(l=>l.needsUnitLabels&&l.good>0);
  return'<tr><td><b>'+esc(r.id)+'</b><small>'+(r.supplierSscc?'SSCC ASN: '+esc(r.supplierSscc):(r.reference?'Ref: '+esc(r.reference):'bez referencji ASN'))+'</small></td>'+
   '<td>'+esc(r.supplier)+'</td><td>Rampa '+r.dock+'<small>'+esc(r.date)+' · '+esc(r.time)+'</small></td>'+
   '<td>'+(r.status==='arrived'?wmsInboundPill('arrived'):wmsInboundPill('received')+' '+actual+' szt.')+(diff?'<small class="warn">'+esc(diff)+'</small>':'')+'</td><td>'+labels.length+' LPN</td>'+
   '<td><div class="act">'+(r.status==='arrived'?btn('wmsInboundReceive:'+r.id,'Rozpocznij kontrolę','dark'):btn('wmsInboundReceipt:'+r.id,'Szczegóły','ghost')+(labels.length?' '+btn('wmsInboundPrintBatch:'+r.id,'Drukuj wszystkie LPN'):'')+unitLabelLines.map(ul=>' '+btn('wmsInboundPrintUnit:'+r.id+'|'+ul.sku,'Etykiety sztuk. ('+ul.good+')','ghost')).join(''))+'</div></td></tr>';
 }).join('');
 h+='<div class="card" style="--i:3"><h3>Przyjazdy i dokumenty przyjęcia <small>kontrola, SSCC/LPN, etykiety sztukowe i historia rozbieżności</small></h3>'+
  (receipts.length?table(['PZ / referencja','Dostawca','Rampa / czas','Kontrola','Etykiety',''],receiptRows):'<div class="muted">Brak zarejestrowanych przyjazdów.</div>')+'</div>';

 const lpnRows=lpns.map(l=>{
  const srcBadge=l.codeSource==='supplier_sscc'?'<span class="pill p-b">SSCC ASN</span>':'<span class="pill p-n">WMS-LP</span>';
  const openForLpn=tasks.filter(t=>t.lpnCode===l.code&&t.status==='open');
  const locDisp=l.status==='putaway'&&l.loc
   ?(ALL.includes(l.loc)?(tag(l.loc)+' <span class="wms-cd-badge">CD: '+wmsLocCheckDigit(l.loc)+'</span>'):'<span class="pill p-g">'+esc(l.loc)+'</span>')
   :(openForLpn.length
    ?openForLpn.map(t=>(t.targetLoc?tag(t.targetLoc)+' <small>('+(t.splitRole==='fill'?'dopeł. ':'nadw. ')+t.qty+' szt.)</small>':'<span class="muted">brak</span>')).join(' + ')
    :'<span class="muted">na rampie</span>');
  return'<tr><td><b>'+esc(l.code)+'</b> '+srcBadge+'<small>'+esc(l.product)+' · '+esc(l.sku)+'</small></td><td>'+l.qty+' szt. · '+esc(l.lot||'bez partii')+(l.expiry?'<small>FEFO: '+esc(l.expiry)+'</small>':'')+'</td>'+
   '<td>'+wmsInboundPill(l.status,true)+(l.placements?.length&&l.status!=='putaway'?'<small>odłożono '+l.placements.reduce((a,x)=>a+x.qty,0)+'/'+l.qty+' szt.</small>':'')+'</td><td>'+locDisp+'</td><td><div class="act">'+
   btn('wmsInboundPrint:'+l.code,'Drukuj LPN','ghost')+(l.needsUnitLabels?' '+btn('wmsInboundPrintUnit:'+l.receiptId+'|'+l.sku,'Etyk. sztuk.','ghost'):'')+(l.status==='quarantine'?' '+btn('wmsInboundReleaseAsk:'+l.code,'Zwolnij po kontroli')+btn('wmsInboundWriteOffAsk:'+l.code,'Odpisz','ghost'):'')+'</div></td></tr>';
 }).join('');
 h+='<div class="card" style="--i:4"><h3>Etykiety jednostek logistycznych <small>wewnętrzne WMS-LP + re-use SSCC dostawcy z ASN</small></h3>'+
  (lpns.length?table(['Kod / produkt','Ilość i partia','Status','Lokalizacja / cel AI',''],lpnRows):'<div class="muted">Po potwierdzeniu kontroli pojawią się tu etykiety LPN z kodem Code 128 i 2D QR.</div>')+'</div>';

 const taskRows=tasks.filter(t=>t.status==='open'&&!t.targetLoc).map(t=>'<tr><td><b>'+esc(t.id)+'</b><small>'+esc(t.lpnCode)+'</small></td><td>'+esc(bySku[t.sku]?.name||t.sku)+' ×'+t.qty+'</td><td><span class="pill p-o">Brak sugestii</span></td><td>'+btn('wmsInboundPutaway:'+t.id,'Wskaż lokację')+'</td></tr>').join('');
 if(taskRows)h+='<div class="card"><h3>Zadania bez sugerowanej lokacji</h3>'+table(['Zadanie','Towar','Status',''],taskRows)+'</div>';

 h+='<details class="wms-legacy"><summary>Przykładowe dostawy ze starszej wersji</summary><p class="muted">To dane szkoleniowe. Używaj sekcji Zamówienia zakupu lub Centrum Kurierów → Dostawy DO magazynu do rzeczywistych przyjęć.</p>'+
  table(['Dokument','Dostawca','Produkt','Ilość','Status',''],inbound.map(x=>'<tr><td><b>'+esc(x.id)+'</b></td><td>'+esc(x.sup)+'</td><td>'+esc(bySku[x.sku]?.name||x.sku)+'</td><td>'+x.qty+'</td>'+
   '<td>'+wmsInboundPill(x.st==='done'?'received':x.st==='wait'?'arrived':'draft')+'</td><td>'+(x.st==='wait'?'<button class="btn" data-recv="'+esc(x.id)+'">Demo: przyjmij</button>':x.st==='plan'?'<button class="btn" data-arr="'+esc(x.id)+'">Demo: przyjazd</button>':'—')+'</td></tr>').join(''))+'</details>';
 box.innerHTML=h;

 const fillChk=box.querySelector('#wms-fill-cartons-chk');
 if(fillChk){
  fillChk.onchange=()=>wmsToggleFillOpenCartons(fillChk.checked);
 }
}
