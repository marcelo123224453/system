// Batch scans use local supplier data first. Only confirmed catalogue hits go to disk.
// Prices, stock, passwords, user notes and AI responses never enter the public-data cache.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as products from './product-intelligence.mjs';

const day=86400000;
function parseTable(input) {
  const text=input.replace(/^\uFEFF/,'');
  const header=text.split(/\r?\n/,1)[0];
  const delim=header.includes('\t')?'\t':header.includes(';')?';':',';
  const lines=[];let row=[],value='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted && text[i+1]==='"'){value+='"';i++}
      else quoted=!quoted;
    }else if(!quoted && (c===delim||c==='\n'||c==='\r')){
      row.push(value.trim());value='';
      if(c!==delim){if(row.some(Boolean))lines.push(row);row=[];if(c==='\r'&&text[i+1]==='\n')i++}
    }else value+=c;
  }
  if(quoted)throw Error('csv');
  if(value||row.length)lines.push([...row,value.trim()]);
  return lines;
}
const tidy=v=>String(v||'').trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/ł/g,'l').replace(/[^a-z0-9]/g,'');
export function supplierRows(input) {
  const [header,...lines]=parseTable(input);
  const keys=(header||[]).map(tidy);
  if(!keys.some(k=>['ean','gtin','kodkreskowy','barcode'].includes(k))||!keys.some(k=>['nazwa','name','tytul','nazwaproduktu'].includes(k)))throw Error('csv');
  const index=new Map(), ambiguous=new Set();
  for(const row of lines){
    const read=(...names)=>String(row[keys.findIndex(k=>names.includes(k))]||'').trim();
    const num=(...names)=>{const s=read(...names).replace(',','.');return /^\d+(\.\d+)?$/.test(s)&&Number(s)>0&&Number(s)<10000?Number(s):null};
    const code=products.validateGtin(read('ean','gtin','kodkreskowy','barcode'));
    const name=read('nazwa','name','tytul','nazwaproduktu').slice(0,100);
    if(!code.valid||!name)continue;
    if(index.has(code.gtin)){ambiguous.add(code.gtin);continue}
    const category=read('kategoria','category'),brand=read('marka','brand').slice(0,100),model=read('model','kodproducenta','mpn').slice(0,100);
    const rec={found:true,name,ean:code.gtin,brand,model,category:products.WMS_CATEGORIES.find(k=>tidy(k)===tidy(category))||'Inne',
      length:num('dlugosccm','lengthcm'),width:num('szerokosccm','widthcm'),height:num('wysokosccm','heightcm'),weight:num('wagakg','masskg','weightkg'),
      images:[],img:'',sources:[],price:null,origin:'csv'};
    for(let i=1;i<=6;i++){
      const link=read('zdjecie'+i,'image'+i,...(i===1?['zdjecie','image']:[]));
      if(link.startsWith('https://'))rec.images.push(link);
    }
    rec.images=products.dedupeCatalogImages(rec.images);rec.img=rec.images[0]||'';
    const details=read('opis','description').slice(0,7000);
    rec.description=(details||products.buildRichProductDescription({...rec,lang:'pl'})).slice(0,8000);
    index.set(code.gtin,rec);
  }
  for(const key of ambiguous)index.set(key,{found:false,ean:key,conflict:true,origin:'csv'});
  return index;
}

// Private AI results live outside the public EAN cache. Never persist prompts, pictures or prices.
export function createCopyCache({directory,seal,open,now=Date.now}){
  const dir=path.join(directory,'.wms-copy-v2');
  const pending=new Map();
  return (scope,kind,input,run,valid)=>{
    if(!scope)return run();
    const id=crypto.createHash('sha256').update(JSON.stringify([2,scope,kind,input])).digest('hex');
    const file=path.join(dir,id+'.json');
    if(pending.has(id))return pending.get(id);
    const task=Promise.resolve().then(async()=>{
      try{
        const saved=JSON.parse(open(JSON.parse(fs.readFileSync(file,'utf8'))));
        if(saved.id===id&&saved.at<=now()&&now()-saved.at<7*day&&valid(saved.value))
          return {...saved.value,fromCache:true};
      }catch{}
      const value=await run();
      if(valid(value)){
        const tmp=file+'.'+crypto.randomUUID()+'.tmp';
        try{
          fs.mkdirSync(dir,{recursive:true,mode:0o700});
          fs.writeFileSync(tmp,JSON.stringify(seal(JSON.stringify({id,at:now(),value}))),{flag:'wx',mode:0o600});
          fs.renameSync(tmp,file);
          const entries=fs.readdirSync(dir).filter(n=>/^[a-f0-9]{64}\.json$/.test(n));
          if(entries.length>500)entries.map(n=>path.join(dir,n)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)
            .slice(500).forEach(n=>fs.unlinkSync(n));
        }catch{try{fs.unlinkSync(tmp)}catch{}}
      }
      return value;
    }).finally(()=>pending.delete(id));
    pending.set(id,task);
    return task;
  };
}

export function createScanPipeline({directory,engine=products,now=()=>Date.now()}){
  const files=path.join(directory,'scan-cache-v1');
  const catalogJobs=new Map(),aiJobs=new Map(),recent=new Map(),completed=new Map();
  let aiTail=Promise.resolve(),csvStamp=null,table=new Map(),badFile=false;
  function csv(){
    const file=path.join(directory,'DOSTAWCA.csv');
    try{
      const stat=fs.statSync(file,{throwIfNoEntry:false});
      if(!stat){badFile=false;csvStamp=null;return null}
      const stamp=stat.mtimeMs+':'+stat.size;
      if(stamp!==csvStamp){
        if(!stat.isFile()||stat.size>16777216)throw Error('file');
        table=supplierRows(fs.readFileSync(file,'utf8'));csvStamp=stamp;badFile=false;
      }
      return table;
    }catch{badFile=true;csvStamp=null;return null}
  }
  const inFlight=(map,key,run)=>{
    if(!map.has(key))map.set(key,Promise.resolve().then(run).finally(()=>map.delete(key)));
    return map.get(key);
  };
  const good=r=>!!(r?.found && String(r.name||'').trim());
  const save=(file,record)=>{
    const temp=file+'.'+crypto.randomUUID()+'.tmp';
    try{
      fs.mkdirSync(files,{recursive:true});
      fs.writeFileSync(temp,JSON.stringify(record),{mode:0o600,flag:'wx'});
      fs.renameSync(temp,file);return true;
    }catch{try{fs.unlinkSync(temp)}catch{}return false}
  };
  function stampBase(r,id){
    const fingerprint=crypto.createHash('sha256').update(JSON.stringify([id,r.name,r.brand,r.model,r.description,r.category,r.weight,r.length,r.width,r.height,r.diameter,r.box])).digest('hex').slice(0,24);
    recent.delete(id);recent.set(id,{r,fingerprint});
    if(recent.size>500)recent.delete(recent.keys().next().value);
    return {...r,scanRef:fingerprint,csvWarning:badFile};
  }
  async function lookup({code,lang,refresh=false},ctx){
    const parsed=products.validateGtin(code);
    const locale=lang==='de'?'de':'pl',de=locale==='de';
    if(!parsed.valid)return {found:false,invalid:true,internal:parsed.reason==='restricted_prefix',message:parsed.reason==='restricted_prefix'?(de?'Interner Code. Nur im Lager prüfen.':'Kod wewnętrzny. Sprawdź w magazynie.'):(de?'Ungültiger Barcode. Erneut scannen.':'Nieprawidłowy kod lub cyfra kontrolna. Zeskanuj ponownie.')};
    const ean=parsed.gtin,id=locale+'-'+ean;
    return inFlight(catalogJobs,id,async()=>{
      const row=csv()?.get(ean);
      if(row?.conflict)return {...row,message:de?'Doppelter Eintrag in DOSTAWCA.csv.':'Powtórzony EAN w DOSTAWCA.csv. Sprawdź wiersze dostawcy.'};
      if(row){
        if(!engine.supplementScan)return stampBase(row,id);
        return stampBase(await engine.supplementScan(row,locale,{...ctx,bypassCache:refresh},true),id);
      }
      const known=ctx.supplierRecord?.(ean);
      const local=known?.[locale]?.name&&known?.[locale]?.description;
      const filename=path.join(files,id+'.json');
      let saved=null;
      try{
        const copy=JSON.parse(fs.readFileSync(filename,'utf8'));
        if(copy.id===id&&copy.item?.ean===ean&&good(copy.item)&&copy.at>0)saved=copy;
      }catch{}
      const cache=stale=>stampBase({...saved.item,origin:'cache',cachedAt:saved.at,stale},id);
      if(!refresh&&!local&&saved&&now()-saved.at<14*day&&(saved.details===2||!/^5900724/.test(ean))){
        if(saved.details!==2&&engine.supplementScan){
          const updated=await engine.supplementScan(saved.item,locale,ctx);
          if(!updated.limitedSources?.length)save(filename,{...saved,item:updated,details:2});
          return stampBase({...updated,origin:'cache',cachedAt:saved.at},id);
        }
        return cache(false);
      }
      let r;
      try{
        r=await engine.lookupBarcode({code:ean,lang:locale,enrichWithAi:false,skipMarket:true},{...ctx,callAssistantChat:null,bypassCache:!!refresh});
      }catch{r={found:false,temporary:true,retryAfterMs:60000}}
      if(!good(r)||r.ean&&r.ean!==ean){
        if(r.ean&&r.ean!==ean)r={found:false,temporary:true,retryAfterMs:60000};
        if(saved)return cache(true);
        const temporary=!!(r.temporary||r.limitedSources?.length||/limit zapytań|rate.?limit|anfragelimit/i.test(r.message||''));
        return {...r,ean,found:false,temporary,csvWarning:badFile,retryAfterMs:temporary?Math.max(30000,Number(r.retryAfterMs)||60000):0};
      }
      const result={...r,ean,origin:local?'supplier':'public',accountLabel:'',price:null,market:null,temporary:false,retryAfterMs:0};
      if(!local){
        const {name,description,brand,model,category,weight,length,width,height,diameter,box,copyReady,images,img,sources,measurementSources,packaging,packageSources}=result;
        result.cacheWarning=!save(filename,{id,details:r.limitedSources?.length?0:2,at:now(),item:{found:true,ean,name,description,brand,model,category,weight,length,width,height,diameter,box,copyReady,images,img,sources,measurementSources,packaging,packageSources,price:null}});
      }
      return stampBase(result,id);
    });
  }
  // Group only requests from the same account, model and language.
  const batches=new Map();
  function enqueue(ctx,locale,item,id,manual){
    return new Promise(resolve=>{
      const group=ctx.account.scope?JSON.stringify([ctx.account.scope,locale]):ctx;
      let batch=batches.get(group);
      if(!batch||batch.locale!==locale||batch.entries.length===5||batch.entries.some(e=>e.id===id)){
        batch={locale,entries:[]};batches.set(group,batch);
        const flush=()=>{
          if(batches.get(group)===batch)batches.delete(group);
          const run=async()=>{
            const fresh=e=>e.manual||recent.get(e.id)?.fingerprint===e.item.fingerprint;
            const active=batch.entries.filter(e=>fresh(e)&&e.item.r.name?.trim());
            for(const e of batch.entries)if(!active.includes(e))e.resolve({status:'refresh'});
            if(!active.length)return;
            const bases=active.map(e=>structuredClone(e.item.r));
            const output=engine.enrichScanBatch?await engine.enrichScanBatch(bases,locale,ctx):
              await Promise.all(bases.map(b=>engine.enrichScanDraft(b,locale,ctx)));
            active.forEach((e,i)=>{
              const base=bases[i],out=output[i];
              if(!fresh(e))return e.resolve({status:'refresh'});
              if(!out?.accountLabel||!out.name||!out.description||out.ean!==base.ean)return e.resolve({status:'error'});
              e.resolve({status:'ready',name:out.name.slice(0,100),description:out.description.slice(0,8000),
                brand:base.brand||'',model:base.model||'',category:base.category&&base.category!=='Inne'?base.category:out.category||'Inne',accountLabel:out.accountLabel});
            });
          };
          aiTail=aiTail.then(run).catch(err=>{
            const status=err?.quotaExceeded||err?.status===429||/quota|rate.?limit|429/i.test(String(err?.message))?'quota':'error';
            for(const e of batch.entries)e.resolve({status});
          });
        };
        if(ctx.account.scope)setTimeout(flush,150);else setImmediate(flush);
      }
      batch.entries.push({resolve,item,id,manual});
    });
  }
  async function draft({code,lang,scanRef,hint,measures},ctx){
    const check=products.validateGtin(code),locale=lang==='de'?'de':'pl';
    if(!check.valid)return {status:'invalid'};
    if(!ctx.callAssistantChat||!ctx.account?.connected||!ctx.account?.isCliAccount)return {status:'account'};
    const id=locale+'-'+check.gtin;
    let item;
    if(hint?.name){
      const text=(s,n)=>String(s||'').trim().slice(0,n);
      const base={found:true,ean:check.gtin,name:text(hint.name,100),brand:text(hint.brand,100),model:text(hint.model,100),category:'Inne',description:text(hint.description,1400)};
      if(base.name.length<3||!/[\p{L}]/u.test(base.name))return {status:'invalid'};
      scanRef=crypto.createHash('sha256').update(JSON.stringify(base)).digest('hex');
      item={r:base,fingerprint:scanRef};
    }else{
      if(!recent.has(id))await lookup({code,lang:locale},ctx);
      item=recent.get(id);
      if(!item||item.fingerprint!==scanRef)return {status:'refresh'};
    }
    const manual={};
    for(const k of ['length','width','height','weight']){
      const n=Number(measures?.[k]);
      if(Number.isFinite(n)&&n>0&&n<=10000)manual[k]=n;
    }
    if(Object.keys(manual).length){
      // Drop the previous generated spec instead of giving the model conflicting measurements.
      item={...item,r:{...item.r,...manual,description:''}};
    }
    const key=[ctx.account.scope,ctx.account.provider,ctx.account.model,id,scanRef,JSON.stringify(manual)].join('/');
    const previous=completed.get(key);
    if(previous&&now()-previous.at<day)return {...previous.value,fromCache:true};
    return inFlight(aiJobs,key,async()=>{
      const run=()=>enqueue(ctx,locale,item,id,!!hint?.name);
      const value=ctx.memo?await ctx.memo('draft',key,run,r=>r?.status==='ready'&&r.name&&r.description):await run();
      if(!hint?.name&&recent.get(id)?.fingerprint!==scanRef)return {status:'refresh'};
      if(value.status==='ready'){
        completed.set(key,{at:now(),value});
        if(completed.size>500)completed.delete(completed.keys().next().value);
      }
      return value;
    });
  }
  return {lookup,draft};
}

