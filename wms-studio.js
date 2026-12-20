/* Product intake: every scan stays a draft until a person saves it. */
const Studio=(()=>{
 const de=()=>wmsPrefs.lang==='de', t=(pl,ger)=>de()?ger:pl, lang=()=>de()?'de':'pl';
 const saveError=()=>t('Brak potwierdzenia zapisu na serwerze. Sprawdź połączenie.','Speichern nicht bestätigt. Verbindung prüfen.');
 const validLink=str=>{try{const u=new URL(str);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}};
 const db='wms.scan.queue.211';
 let queue=[],removedMap={},blockedLinks=new Set(),pending=[],running=0,current=null,finishing=false;
 try{const saved=JSON.parse(localStorage.getItem(db)||'[]');if(Array.isArray(saved))queue=saved.filter(x=>x&&/^\d{8,14}$/.test(x.code))}catch{}
 const conditionTypes=[['','Wybierz stan','Zustand wählen'],['new','Nowy','Neu'],['open','Rozpakowany','Geöffnet'],['return','Zwrot konsumencki','Kundenretoure'],['used','Używany','Gebraucht'],['damaged','Uszkodzony','Beschädigt']];
 const options=val=>conditionTypes.map(([k,a,b])=>`<option value="${k}" ${k===val?'selected':''}>${t(a,b)}</option>`).join('');
 const api=async(name,data)=>{
  if(!aiServerMode)throw Error(t('Uruchom WMS przez START_WMS.bat.','WMS über START_WMS.bat starten.'));
  const r=await fetch('/api/products/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,lang:lang()})});
  const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||saveError());return d.result??d;
 };
 function dialog(title,html,small=false){
  const dlg=document.createElement('dialog');dlg.className='stu-dlg'+(small?' compact':'');dlg.setAttribute('translate','no');
  dlg.innerHTML=`<div class="form"><header><h2>${esc(title)}</h2><button class="btn ghost" type="button" aria-label="${t('Zamknij','Schließen')}" data-dismiss>×</button></header>${html}</div>`;
  document.body.append(dlg);dlg.querySelector('[data-dismiss]').onclick=()=>dlg.close();
  dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();return dlg;
 }
 const conditionLabel=c=>c==='refurbished'?t('Odnowiony','Generalüberholt'):
  conditionTypes.find(a=>a[0]===({open_box:'open',returned:'return'}[c]||c))?.[de()?2:1]||t('Stan nieznany','Zustand unbekannt');
 const sourceList=xs=>(xs||[]).filter(x=>validLink(x.url)).slice(0,10).map(x=>`<a href="${esc(x.url)}" rel="noopener noreferrer" target="_blank">${esc(x.title||new URL(x.url).hostname)}${Number(x.price)>0?' · '+zl(Number(x.price))+' · '+esc(conditionLabel(x.condition)):''} ↗</a>`).join('');
 const category=v=>{
  if(Object.hasOwn(CAT,v))return v;
  const s=String(v||'').toLowerCase();
  if(/boo[k]|książ|buch|isbn|livre/.test(s))return 'Książki';
  if(/zabawk|toys?|spielzeug|puzzle|klocki/.test(s))return 'Zabawki';
  if(/cloth|obuw|odzie|apparel|kleidung|shoes/.test(s))return 'Odzież';
  if(/hardware|tools|narzęd|werkzeug|wiertark/.test(s))return 'Narzędzia';
  if(/food|grocery|żywno|lebensmittel|spożyw|beverage|water|mineral|woda|nap[oó]j|wafel|wafer|p[łl]atk|amarant|cereal|snack|drink|coffee|kawa|herbata|tea|bio|organic|dairy|czekolad|ciastk|makaron|ryż|olej|miód|sok|mlek/.test(s))return 'Żywność';
  return /beauty|shampoo|kosmet|creme|pflege|perfum|uroda/.test(s)?'Kosmetyki':/sport|fitness|jog|train|yoga/.test(s)?'Sport':/ele[ck]t|phone|computer|audio|mobil|telefon|zasil|gaming|headphone|tv|camera|głośnik|bateria|adapter|usb|router|wifi/.test(s)?'Elektronika':/biuro|office|papier|büro|notes|marker|pen|długopis|cienkopis/.test(s)?'Biuro':/house|home|kitchen|dom|küche|kuch|haus/.test(s)?'Dom':'Inne';
 };
 function activeAccount(){
  const cfg=typeof aiCfg!=='undefined'?aiCfg:null;
  if(cfg&&cfg.mode!=='demo'&&['opencode','antigravity','chatgpt','claude_account'].includes(cfg.provider)&&cfg.connected){
   const label=(typeof AI_PROVIDERS!=='undefined'&&AI_PROVIDERS[cfg.provider]?.name)||cfg.provider;
   return {connected:true,provider:cfg.provider,label};
  }
  return {connected:false,provider:'demo',label:''};
 }
 function openAiAccountSettings(dlg){
  try{dlg?.close()}catch{}
  try{close_()}catch{}
  if(typeof settingsTab!=='undefined')settingsTab='ai';
  if(typeof go==='function')go('settings');
 }
 async function handoffToSidebarAi({imgSrc,context,condition,qty,reference,ean,dlg}){
  try{
   let imgAtt=null;
   if(imgSrc&&typeof aiProcessImageFile==='function'&&typeof aiAttach==='function'){
    try{
     const resp=await fetch(imgSrc,{referrerPolicy:'no-referrer'});
     if(resp.ok){
      const blob=await resp.blob();
      const file=new File([blob],'produkt.jpg',{type:blob.type||'image/jpeg'});
      imgAtt=await aiProcessImageFile(file);
     }
    }catch{}
   }
   const parts=[
    t('Pomóż przygotować ofertę tego produktu do sklepu (tytuł sprzedażowy, autorski, rozbudowany opis z nagłówkami, zastosowaniem, listą zalet i specyfikacją z jednostkami, marka i kategoria. Użyj tylko potwierdzonych danych. Cena wyłącznie dla zgodnego kodu, modelu, wariantu, stanu i zestawu ze źródłami):','Hilf mir, dieses Produkt für den Shop vorzubereiten (Verkaufstitel, ausführliche eigene Beschreibung mit Überschriften, Vorteilen, Anwendung, bestätigten Daten und Einheiten. Preis nur für identischen Artikel, Zustand und Lieferumfang mit Quellen):'),
    `${t('Opis użytkownika','Angaben')}: ${context}`,
    `${t('Stan','Zustand')}: ${condition}`,
    current?.f&&current?.s?JSON.stringify({units:'cm, kg',...productFacts(current.f,current.s)}):'',
    ean?`GTIN/EAN: ${ean}`:'',
    reference?`${t('Link referencyjny','Referenzlink')}: ${reference}`:''
   ].filter(Boolean).join('\n');
   if(current?.f&&current?.s)persistRow(current.f,current.s);
   dlg?.close();
   if(typeof aiOpen==='function')aiOpen(true);
   if(imgAtt&&typeof aiAttach==='function')aiAttach(imgAtt);
   const inp=document.querySelector('#ai-in');
   if(inp){inp.value=parts;if(typeof aiResize==='function')aiResize();}
   if(typeof aiSubmit==='function')aiSubmit();
  }catch(e){toast(e.message||saveError())}
 }
 function pulseQueueBadge(){
  for(const b of document.querySelectorAll('[data-queue]')){
   b.classList.remove('stu-pop');void b.offsetWidth;b.classList.add('stu-pop');
  }
 }
 function flashProductRow(sku){
  if(!sku)return;
  requestAnimationFrame(()=>{
   for(const tr of document.querySelectorAll('#v-stock tbody tr')){
    if(tr.textContent?.includes(sku)){
     tr.classList.remove('wms-row-flash');void tr.offsetWidth;tr.classList.add('wms-row-flash');
     break;
    }
   }
  });
 }
 function validPlatforms(){
  for(const price of document.querySelectorAll('#sheet [data-plat-price]')){
   if(!price.closest('.pwiz-plat-card')?.querySelector('[data-plat-toggle]')?.checked)continue;
   price.min='0.01';price.required=true;if(!price.reportValidity())return false;
  }
  return true;
 }
 function valid(){
  const f=$('#sheet form.pwiz');if(!f)return false;
  if(f.dataset.uploading)return toast(t('Poczekaj na zdjęcie.','Bitte auf das Foto warten.')),false;
  const e=f.elements.ean;
  e.setCustomValidity(!e.value||/^(?:\d{8}|\d{12,14})$/.test(e.value.trim())?'':t('Wpisz 8, 12, 13 lub 14 cyfr.','8, 12, 13 oder 14 Ziffern eingeben.'));
  return f.reportValidity();
 }
 let worker,workerTimer;
 function isolate(img){
  return new Promise((ok,bad)=>{
   clearTimeout(workerTimer);
   worker??=new Worker('vision/cut.js',{type:'module'});
   const cancel=()=>{worker?.terminate();worker=null;bad(Error(t('Nie udało się oddzielić tła. Spróbuj wyraźniejszego zdjęcia.','Hintergrund konnte nicht getrennt werden. Anderes Foto versuchen.')))};
   workerTimer=setTimeout(cancel,90000);
   worker.onerror=()=>{clearTimeout(workerTimer);cancel()};
   worker.onmessage=({data})=>{
    clearTimeout(workerTimer);
    if(!data.mask)return cancel();
    workerTimer=setTimeout(()=>{worker?.terminate();worker=null},60000);
    ok(data);
   };
   worker.postMessage(img,[img]);
  });
 }
 let cutting=false;
 async function whiteBackground(src,apply){
  if(cutting)return;
  cutting=true;
  const d=dialog(t('Białe tło','Weißer Hintergrund'),`<div class="stu-pair"><figure><img src="${esc(src)}" referrerpolicy="no-referrer"><figcaption>${t('Oryginał','Original')}</figcaption></figure><figure><div class="stu-processing"></div><figcaption>${t('Podgląd','Vorschau')}</figcaption></figure></div>
   <div class="cut-controls" hidden>
    <div><button class="btn" data-mode="erase" aria-pressed="true">${t('Usuń odbicie','Reflex entfernen')}</button><button class="btn" data-mode="restore" aria-pressed="false">${t('Przywróć detal','Detail zurückholen')}</button><button class="btn ghost" data-undo disabled>${t('Cofnij ruch','Rückgängig')}</button></div>
    <label>${t('Pędzel','Pinsel')}<input type="range" min="1" max="22" value="6" data-brush></label>
    <label>${t('Próg wycięcia','Schwelle')}<input type="range" min="-25" max="28" value="0" data-threshold></label>
   </div>
   <p role="status">${t('Oddzielam produkt od tła na tym komputerze…','Hintergrund wird lokal entfernt…')}</p><footer><button class="btn ghost" data-cancel>${t('Anuluj','Abbrechen')}</button><button class="btn dark" data-apply disabled>${t('Użyj białego tła','Weißen Hintergrund übernehmen')}</button></footer>`);
  d.classList.add('cut-modal');
  const q=x=>d.querySelector(x),note=q('p'),btn=q('[data-apply]');
  q('[data-cancel]').onclick=()=>d.close();
  try{
   const response=await fetch(src,{referrerPolicy:'no-referrer'});
   if(!response.ok)throw Error('fetch');
   const img=await createImageBitmap(await response.blob());
   const {w,h,pixels,mask}=await isolate(img);
   if(!d.open)return;
   const cv=document.createElement('canvas');cv.width=w;cv.height=h;
   const g=cv.getContext('2d'),image=g.createImageData(w,h),data=image.data;
   const strokes=[],brush=q('[data-brush]'),threshold=q('[data-threshold]'),undo=q('[data-undo]');
   let mode='erase',active=null;
   const original=document.createElement('canvas');original.width=w;original.height=h;
   const raw=original.getContext('2d');raw.fillStyle='white';raw.fillRect(0,0,w,h);
   raw.putImageData(new ImageData(pixels,w,h),0,0);
   g.lineCap='round';g.lineJoin='round';
   const ink=g.createPattern(original,'no-repeat');
   function draw(stroke,i){
    const pts=stroke.pts,a=pts[i-1]||pts[i],b=pts[i];
    g.strokeStyle=stroke.mode==='erase'?'white':ink;g.lineWidth=stroke.size;
    g.beginPath();g.moveTo(...a);g.lineTo(b[0]+.001,b[1]);g.stroke();
   }
   function redraw(){
    const shift=+threshold.value/100;
    for(let i=0;i<mask.length;i++){
     const v=mask[i]/255;
     const alpha=Math.min(1,Math.max(0,v-4*shift*v*(1-v)));
     for(let c=4*i;c<4*i+3;c++)data[c]=255-(255-pixels[c])*alpha;
     data[4*i+3]=255;
    }
    g.putImageData(image,0,0);
    for(const stroke of strokes)stroke.pts.forEach((_,i)=>draw(stroke,i));
   }
   redraw();q('.stu-processing').replaceWith(cv);q('.cut-controls').hidden=false;
   for(const b of d.querySelectorAll('[data-mode]'))b.onclick=()=>{
    mode=b.dataset.mode;for(const x of d.querySelectorAll('[data-mode]'))x.setAttribute('aria-pressed',String(x===b));
   };
   function paint(e){
    if(!active)return;
    const rect=cv.getBoundingClientRect();
    const p=[(e.clientX-rect.left)*w/rect.width,(e.clientY-rect.top)*h/rect.height];
    active.pts.push(p);draw(active,active.pts.length-1);
   }
   cv.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    cv.setPointerCapture(e.pointerId);active={mode,size:+brush.value*Math.min(w,h)/100,pts:[]};strokes.push(active);paint(e);undo.disabled=false;
   };
   cv.onpointermove=e=>{if(e.isPrimary)paint(e)};
   cv.onlostpointercapture=()=>active=null;
   undo.onclick=()=>{strokes.pop();undo.disabled=!strokes.length;redraw()};
   threshold.oninput=redraw;
   note.textContent=t('Przesuń próg w prawo, żeby osłabić odbicia na krawędzi. Na podglądzie możesz też zamalować tło lub odzyskać fragment oryginału.','Schwelle nach rechts für weniger Reflexe. Im Vorschaubild Hintergrund entfernen oder Originaldetails zurückholen.');
   btn.disabled=false;btn.onclick=async()=>{
    btn.disabled=true;
    try{
     const blob=await new Promise(ok=>cv.toBlob(ok,'image/jpeg',.97));
     if(blob&&await apply(new File([blob],'white.jpg',{type:blob.type})))d.close();
     else note.textContent=t('Nie zapisano zdjęcia. Spróbuj ponownie.','Foto nicht gespeichert. Erneut versuchen.');
    }finally{btn.disabled=false}
   };
  }catch(e){note.textContent=validLink(src)?t('Nie można edytować zdjęcia z tego serwisu. Dodaj plik z dysku.','Bild nicht verfügbar. Lokale Datei wählen.'):e.message}
  finally{cutting=false}
 }

 // A photo keeps its source  through sorting, cutting and undo.
 const usable=src=>typeof src==='string' && (validLink(src)||/^(?:\/api\/products\/image\/|\/?products\/)[\w.-]+\.(?:jpe?g|png|webp)$/i.test(src)||/^data:image\/(?:jpeg|png|webp);base64,/.test(src));
 const mediaOf=r=>[...new Set([...(Array.isArray(r?.images)?r.images:[]),r?.img].filter(usable))].slice(0,6).map(src=>({src,origin:src}));
 const allPhotos=s=>[...s.gallery,...(s.logo?[s.logo]:[])];
 const mark=(node,cls='stu-change')=>{if(!node)return;node.classList.remove(cls);void node.offsetWidth;node.classList.add(cls)};
 function canPublish(s){
  if(!Object.values(s.platforms).some(v=>v.enabled))return true;
  const isAllegro=(typeof connectedStores!=='undefined'?connectedStores:[]).some(a=>s.platforms[a.id]?.enabled&&a.platform==='allegro');
  const media=allPhotos(s);
  let error='';
  if((s.logo||isAllegro)&&!s.gallery.length)error=t('Dodaj główne zdjęcie produktu.','Hauptfoto des Produkts hinzufügen.');

  else if(media.some(x=>x.failed))error=t('Usuń niedostępne zdjęcia.','Nicht verfügbare Bilder entfernen.');
  else if(isAllegro&&media.some(x=>x.size>0&&x.size<500))error=t('Na Allegro dłuższy bok każdego zdjęcia musi mieć przynajmniej 500 px.','Allegro erfordert mindestens 500 px an der längeren Seite.');
  if(!error)return true;
  const d=dialog(t('Sprawdź galerię','Galerie prüfen'),`<p>${error}</p><footer><button class="btn dark" data-return>${t('Wróć do zdjęć','Zu den Fotos')}</button></footer>`,true);
  d.querySelector('[data-return]').onclick=()=>{d.close();document.querySelector('#pwiz-back,#pwiz-edit-back')?.click();document.querySelector('[data-photo]')?.focus()};
  return false;
 }
 function bindPhoto({root,state:s,skuHint,box,prev,fileIn,urlIn,pickBtn,clrBtn}){
  const line=box.querySelector('.pwiz-photo-url');
  box.querySelector('.pwiz-photo-btns .muted')?.remove();
  fileIn.multiple=true;fileIn.accept='image/jpeg,image/png,image/webp';
  urlIn.type='text';urlIn.value='';urlIn.placeholder='https://…';line.hidden=true;
  line.insertAdjacentHTML('beforeend',`<button type="button" class="btn" data-addlink>${t('Dodaj','Hinzufügen')}</button>`);
  prev.insertAdjacentHTML('beforebegin','<div class="gal-head" translate="no"></div>');
  prev.insertAdjacentHTML('afterend','<div class="gal-strip" translate="no"></div>');
  line.insertAdjacentHTML('beforebegin',`<div class="stu-photo-tools" translate="no"><button type="button" data-cut>${t('Usuń tło','Freistellen')}</button><button type="button" data-revert>${t('Cofnij','Zurück')}</button><button type="button" data-main>${t('Ustaw główne','Hauptbild')}</button><button type="button" data-url>${t('Z linku','Bild-URL')}</button></div>`);
  line.insertAdjacentHTML('afterend',`<div class="gal-license" translate="no"><small data-origin></small></div><div class="gal-error" role="status" translate="no"></div>`);
  const get=sel=>box.querySelector(sel),strip=get('.gal-strip'),cut=get('[data-cut]'),back=get('[data-revert]'),main=get('[data-main]'),url=get('[data-url]'),warning=get('.gal-error');
  let at=0;
  function paint(save=true){
   const list=s.gallery;
   at=Math.max(0,Math.min(list.length-1,at));
   const a=list[at];s.img=list[0]?.src||'';
   const src=a?.src||'';
   get('.gal-head').innerHTML=`<b>${t('Zdjęcia','Fotos')} <span>${list.length}/6</span></b><small>${a?(at===0?t('Główne','Hauptfoto'):t('Ujęcie ','Bild ')+(at+1)):t('Przód, tył, detale','Front, Rückseite, Details')}</small>`;
   prev.className='pwiz-photo-prev'+(src?'':' is-empty');
   prev.innerHTML=src?`<img src="${esc(src)}" referrerpolicy="no-referrer" alt="${t('Zdjęcie produktu','Produktfoto')}">`:uiIco('image')+`<small translate="no">${t('Upuść do 6 zdjęć','Bis zu 6 Fotos ablegen')}</small>`;
   prev.onclick=src?()=>preview(root.elements.name.value,root.elements.description.value,list,s.logo,at):()=>fileIn.click();
   strip.hidden=!a;
   strip.innerHTML=list.map((m,i)=>`<button type="button" data-photo="${i}" aria-pressed="${at===i}" aria-label="${t('Zdjęcie','Foto')} ${i+1}"><img referrerpolicy="no-referrer" src="${esc(m.src)}" alt=""></button>`).join('');
   strip.querySelectorAll('button').forEach((b,i)=>{
    if(!i){b.dataset.primary='';b.title=t('Zdjęcie główne','Hauptfoto');b.setAttribute('aria-label',b.title)}
    const rec=list[i],img=b.firstChild;
    b.onclick=()=>{if(!root.dataset.uploading){at=i;paint(false)}};
    img.onload=()=>{rec.size=Math.max(img.naturalWidth,img.naturalHeight);rec.failed=false;b.classList.remove('lost');if(i===at&&b.isConnected)caption()};
    img.onerror=()=>{if(b.isConnected&&/^https:\/\/images\.open(?:food|beauty|products)facts\.org\/.*\.full\.jpg$/i.test(rec.src)){rec.src=rec.origin=rec.src.replace(/\.full\.jpg$/i,'.400.jpg');paint(false);return}b.classList.add('lost');rec.failed=true;if(i===at&&b.isConnected){caption();cut.disabled=true;toggleAI(false)}};
   });
   function caption(){
    const src=a?.origin||a?.src||'';
    const source=validLink(src)?`<a href="${esc(src)}" target="_blank" rel="noopener noreferrer">${esc(new URL(src).hostname)} ↗</a>`:src.startsWith('products/')?t('Biblioteka WMS','WMS-Bibliothek'):t('Plik lokalny','Lokale Datei');
    get('[data-origin]').innerHTML=a?source+(a.failed?' · '+t('Brak zdjęcia','Bild fehlt'):a.size?' · '+a.size+' px':'')+(a.size&&a.size<500?' · '+t('Za małe na Allegro','Zu klein für Allegro'):''):'';
   }
   caption();get('.gal-license').hidden=!a&&!s.logo;

   prev.querySelector('img')?.addEventListener('error',e=>{if(e.target.isConnected)prev.textContent=t('Zdjęcie niedostępne','Foto nicht verfügbar')});
   cut.hidden=clrBtn.hidden=!a;cut.disabled=!src||!!a?.failed;back.hidden=!a?.original;main.hidden=!at;
   url.disabled=pickBtn.disabled=list.length>=6;
   pickBtn.querySelector('span').textContent=list.length===6?t('Komplet zdjęć','Galerie voll'):t('Dodaj zdjęcia','Fotos hinzufügen');
   pickBtn.setAttribute('translate','no');
   toggleAI(!!a&&!a.failed);
   if(save){s.dirty=true;if(s.row)s.row.mediaEdited=true;persistRow(root,s)}
  }
  function toggleAI(on){const b=root.querySelector('[data-ai]');if(b)b.disabled=!on}

  async function handle(files,replace=false,logo=false){
   if(root.dataset.uploading)return false;
   root.dataset.uploading='1';box.inert=true;warning.textContent='';
   let n=0,skip=0;
   try{
    for(const file of files){
     if(!file?.type.startsWith('image/')||(!logo&&!replace&&s.gallery.length>=6)){skip++;continue}
     warning.textContent=t('Przygotowuję zdjęcia…','Fotos werden vorbereitet…');
     const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),c=>c.toString(16).padStart(2,'0')).join('');
     if(!replace&&allPhotos(s).some(m=>m.fingerprint===fingerprint)){skip++;continue}
     const src=await wmsUploadProductImage(file,skuHint());
     const photo={src,fingerprint};
     if(logo){
      s.logo=photo;
      const img=new Image();img.onload=()=>photo.size=Math.max(img.naturalWidth,img.naturalHeight);img.src=src;
      root.refreshLogo?.();
     }else if(replace){
      const old=s.gallery[at];s.gallery[at]={...old,src,original:old.original||old.src,failed:false};
     }else{if(!n)at=s.gallery.length;s.gallery.push(photo)}
     n++;
    }
    warning.textContent=skip?t(`Pominięto ${skip} (duplikat, format lub limit 6).`,`Übersprungen: ${skip} (Duplikat, Format oder Limit 6).`):'';
   }catch(e){warning.textContent=e.message}
   finally{delete root.dataset.uploading;box.inert=false;paint(n>0)}
   return n>0;
  }
  cut.onclick=()=>whiteBackground(s.gallery[at].src,file=>handle([file],true));
  back.onclick=()=>{const m=s.gallery[at];m.src=m.original;delete m.original;paint()};
  main.onclick=()=>{s.gallery.unshift(...s.gallery.splice(at,1));at=0;paint();mark(get('.gal-head'))};
  url.onclick=()=>{line.hidden=!line.hidden;urlIn.value='';urlIn.setCustomValidity('');if(!line.hidden)urlIn.focus()};
  pickBtn.onclick=()=>fileIn.click();
  fileIn.onchange=()=>{handle([...fileIn.files]);fileIn.value=''};
  clrBtn.onclick=()=>{s.gallery.splice(at,1);warning.textContent='';paint()};
  urlIn.oninput=()=>urlIn.setCustomValidity('');
  urlIn.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();get('[data-addlink]').click()}};
  get('[data-addlink]').onclick=()=>{
   const v=urlIn.value.trim();
   if(!validLink(v)||v.length>2000||s.gallery.some(m=>m.src===v)||s.gallery.length>=6){
    urlIn.setCustomValidity(t('Podaj nowy adres HTTP(S). Maksymalnie 6 zdjęć.','Neue HTTP(S)-Adresse eingeben. Maximal 6 Bilder.'));return urlIn.reportValidity()
   }
   s.gallery.push({src:v,origin:v});at=s.gallery.length-1;url.onclick();paint();
  };
  box.ondragover=e=>{e.preventDefault();box.classList.add('is-drag')};
  box.ondragleave=()=>box.classList.remove('is-drag');
  box.ondrop=e=>{e.preventDefault();box.classList.remove('is-drag');handle([...e.dataTransfer.files])};
  root.addGallery=r=>{
   for(const m of mediaOf(r))if(s.gallery.length<6&&!s.gallery.some(x=>[x.src,x.origin].includes(m.src)))s.gallery.push(m);
   paint(false);
  };
  root.selectedPhoto=()=>s.gallery[at];
  root.addLogo=file=>handle([file],false,true);
  root.redrawGallery=paint;
  paint(false);
 }

 // Clean Allegro API-compliant HTML exporter (strictly allowed tags only: h1, h2, p, ul, ol, li, b; zero attributes).
 function toAllegroHtml(markdown,fallbackTitle=''){
  const decodeBasic=s=>String(s||'')
   .replace(/&nbsp;/gi,' ')
   .replace(/&quot;/gi,'"')
   .replace(/&#39;|&apos;/gi,"'")
   .replace(/&lt;/gi,'<')
   .replace(/&gt;/gi,'>')
   .replace(/&amp;/gi,'&');
  const stripMdInline=s=>String(s||'')
   .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
   .replace(/\*\*([^*]+)\*\*/g,'$1')
   .replace(/__([^_]+)__/g,'$1')
   .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:!?)]|$)/g,'$1$2')
   .replace(/`([^`]+)`/g,'$1')
   .replace(/\s+/g,' ')
   .trim();
  const formatInline=s=>{
   const noLinks=String(s||'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/`([^`]+)`/g,'$1');
   const parts=[];let last=0;
   const re=/(?:\*\*([^*\n]+)\*\*|__([^_\n]+)__)/g;
   let m;
   while((m=re.exec(noLinks))){
    if(m.index>last){
     const plain=noLinks.slice(last,m.index).replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:!?)]|$)/g,'$1$2');
     parts.push(esc(plain));
    }
    const inner=(m[1]||m[2]||'').replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:!?)]|$)/g,'$1$2').trim();
    if(inner)parts.push(`<b>${esc(inner)}</b>`);
    last=re.lastIndex;
   }
   if(last<noLinks.length){
    const tail=noLinks.slice(last).replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:!?)]|$)/g,'$1$2');
    parts.push(esc(tail));
   }
   return parts.join('').trim();
  };

  let raw=String(markdown||'');
  if(/<[a-z!/][^>]*>/i.test(raw)){
   raw=raw
    .replace(/<script[\s\S]*?<\/script>/gi,' ')
    .replace(/<style[\s\S]*?<\/style>/gi,' ')
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi,'\n# $1\n')
    .replace(/<h[2-6]\b[^>]*>([\s\S]*?)<\/h[2-6]>/gi,'\n## $1\n')
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi,'\n- $1\n')
    .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi,'**$1**')
    .replace(/<\/?(?:p|div|section|article|header|footer|tr|table|thead|tbody|tfoot|td|th|blockquote|hr|ul|ol)[^>]*>/gi,'\n')
    .replace(/<[^>]+>/g,'');
   raw=decodeBasic(raw);
  }

  let html='',listType='';
  const closeList=()=>{if(listType){html+=`</${listType}>`;listType='';}};
  for(let line of raw.split(/\r?\n/)){
   line=line.replace(/[ \t]+/g,' ').trim();
   if(!line){closeList();continue;}
   if(/^#\s+/.test(line)){
    closeList();
    const txt=stripMdInline(line.replace(/^#\s+/,''));
    if(txt)html+=`<h1>${esc(txt)}</h1>`;
    continue;
   }
   if(/^#{2,6}\s+/.test(line)){
    closeList();
    const txt=stripMdInline(line.replace(/^#{2,6}\s+/,''));
    if(txt)html+=`<h2>${esc(txt)}</h2>`;
    continue;
   }
   if(/^[-•*]\s+/.test(line)){
    if(listType!=='ul'){closeList();html+='<ul>';listType='ul';}
    const item=formatInline(line.replace(/^[-•*]\s+/,''));
    if(item)html+=`<li>${item}</li>`;
    continue;
   }
   if(/^\d+[.)]\s+/.test(line)){
    if(listType!=='ol'){closeList();html+='<ol>';listType='ol';}
    const item=formatInline(line.replace(/^\d+[.)]\s+/,''));
    if(item)html+=`<li>${item}</li>`;
    continue;
   }
   closeList();
   const para=formatInline(line);
   if(para)html+=`<p>${para}</p>`;
  }
  closeList();
  if(!html&&String(fallbackTitle||'').trim()){
   html=`<p>${esc(stripMdInline(fallbackTitle))}</p>`;
  }
  return html;
 }
 async function copyAllegroHtml(markdown,fallbackTitle=''){
  const html=toAllegroHtml(markdown,fallbackTitle);
  if(!html){
   toast(t('Brak opisu do skopiowania.','Keine Beschreibung zum Kopieren vorhanden.'));
   return '';
  }
  let ok=false;
  try{
   if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(html);ok=true;}
  }catch{}
  if(!ok){
   try{
    const ta=document.createElement('textarea');
    ta.value=html;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;opacity:0;left:-9999px';
    document.body.append(ta);ta.select();ok=document.execCommand('copy');ta.remove();
   }catch{}
  }
  toast(ok
   ?t(`Skopiowano czysty HTML Allegro (${html.length} zn.)`,`Allegro-HTML kopiert (${html.length} Zeichen)`)
   :t('Nie udało się skopiować HTML do schowka.','HTML konnte nicht in die Zwischenablage kopiert werden.'));
  return html;
 }
 // A small Markdown subset, shared by the draft preview and the warehouse card.
 function rich(text){
  let html='',list=false;
  for(let line of String(text||'').split(/\r?\n/)){
   line=line.trim();if(!line)continue;
   const point=/^[-•*]\s+/.test(line),title=/^#{1,2}\s+/.test(line);
   if(point!==list){html+=point?'<ul>':'</ul>';list=point}
   const value=esc(line.replace(/^(?:#{1,2}|[-•*])\s+/,'')).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>');
   html+=point?`<li${/^(?:<b>)?[✅✔✓]/.test(value)?' class="own-check"':''}>${value}</li>`:title?`<h3>${value}</h3>`:`<p>${value}</p>`;
  }
  return html+(list?'</ul>':'');
 }
 function preview(name,description,gallery=[],logo=null,index=0){
  const media=gallery.filter(m=>usable(m.src));
  const parts=String(description||'').trim().split(/\n(?=##?\s)/).filter(Boolean);
  const photo=(i,role='')=>media[i]?`<img class="${role}" src="${esc(media[i].src)}" referrerpolicy="no-referrer" alt="${esc(name)}">`:'';
  const d=dialog(t('Podgląd oferty','Angebotsvorschau'),`<div class="offer-preview">
    <h1>${esc(name||t('Nazwa produktu','Produktname'))}</h1>
    ${usable(logo?.src)?`<img class="offer-logo" src="${esc(logo.src)}" alt="${t('Marka','Marke')}">`:''}
    <div class="offer-lead ${media.length?'':'no-photo'}">
     ${media.length?`<div class="offer-slider">${photo(index,'offer-focus')}<div class="gal-strip">${media.map((m,i)=>`<button type="button" aria-pressed="${index===i}" aria-label="${t('Zdjęcie','Foto')} ${i+1}">${photo(i)}</button>`).join('')}</div></div>`:''}
     <div class="offer-copy">${rich(parts[0]||t('Uzupełnij opis produktu.','Artikelbeschreibung ergänzen.'))}</div>
    </div>
    ${parts.slice(1).map((part,i)=>`<section class="offer-row ${media[i+1]?'with-image':''}"><div class="offer-copy">${rich(part)}</div>${photo(i+1)}</section>`).join('')}
   </div><small>${t('Układ poglądowy. Przed publikacją sprawdź wariant, wymiary, prawa do materiałów i wymagane informacje o bezpieczeństwie.','Beispielansicht. Variante, Maße, Bildrechte und Sicherheitshinweise vor Veröffentlichung prüfen.')}</small><footer><button type="button" class="btn" data-copy-allegro-html title="${t('Kopiuj czysty HTML zgodny z API Allegro','Reines Allegro-API-HTML kopieren')}">${t('Kopiuj HTML Allegro','Allegro-HTML kopieren')}</button><button type="button" class="btn dark" data-close-prev>${t('Zamknij','Schließen')}</button></footer>`);
  d.classList.add('offer-modal');
  const buttons=d.querySelectorAll('.gal-strip button');
  buttons.forEach((b,i)=>b.onclick=()=>{
   buttons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
   const img=d.querySelector('.offer-focus');img.src=media[i].src;mark(img,'stu-switch');
  });
  d.querySelector('[data-copy-allegro-html]').onclick=()=>copyAllegroHtml(description,name);
  d.querySelector('[data-close-prev]').onclick=()=>d.close();
 }
 const measurementInputs={length:'dimL',width:'dimW',height:'dimH',weight:'kg'};
 function productFacts(f,s){
  const values={};
  for(const [k,input] of Object.entries(measurementInputs)){
   const manual=s.editedMeasures?.[input]||s.row?.touched?.[input];
   const raw=manual?f.elements[input]?.value:s.facts?.[k]??s.measurements?.[k]??s.row?.info?.[k];
   const n=Number(String(raw??'').replace(',','.'));
   if(n>0&&Number.isFinite(n))values[k]=n;
  }
  for(const k of ['diameter','box','color','material']){
   const v=s.facts?.[k]??s.measurements?.[k]??s.row?.info?.[k];
   if(v)values[k]=v;
  }
  return values;
 }
 function editor(f,s){
  const el=f.elements,field=el.description,label=field.closest('label');
  field.setAttribute('aria-label',t('Opis oferty','Angebotsbeschreibung'));
  label.classList.add('offer-editor');label.setAttribute('translate','no');
  label.firstChild.textContent=t('Opis oferty','Angebotsbeschreibung');
  field.placeholder=t('Opisz produkt, jego zastosowanie i zawartość zestawu…','Produkt, Verwendung und Lieferumfang beschreiben…');
  label.insertAdjacentHTML('beforebegin',`<div class="offer-tools" translate="no">
    <button type="button" data-bold title="Ctrl+B"><b>B</b></button>
    <button type="button" data-h>${t('Nagłówek','Überschrift')}</button>
    <button type="button" data-li>• ${t('Lista','Liste')}</button>
    <button type="button" data-check aria-label="${t('Zielony znacznik','Häkchen')}"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8l4 4 8-8" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
    <button type="button" data-spec>+ ${t('Specyfikacja','Daten')}</button>
    <button type="button" data-copy-allegro-html title="${t('Kopiuj czysty HTML zgodny z API Allegro','Reines Allegro-API-HTML kopieren')}">${t('Kopiuj HTML Allegro','Allegro-HTML kopieren')}</button>
    <button type="button" data-preview>${t('Podgląd oferty','Vorschau')} ↗</button>
   </div>`);
  label.insertAdjacentHTML('afterend',`<div class="offer-under" translate="no"><button type="button" data-logo></button><input type="file" accept="image/jpeg,image/png,image/webp" data-logo-file hidden><small data-count></small></div>`);

  const get=sel=>f.querySelector(sel);
  const count=()=>get('[data-count]').textContent=field.value.length+' / 8000';
  field.addEventListener('input',count);count();f.updateCount=count;
  function replace(start,end,value,select=0){
   if(field.value.length-(end-start)+value.length>8000)return toast(t('Limit opisu to 8000 znaków.','Maximal 8000 Zeichen.'));
   field.focus();field.setRangeText(value,start,end,'end');
   if(select)field.setSelectionRange(start+select,start+value.length-select);
   field.dispatchEvent(new Event('input',{bubbles:true}));
  }
  get('[data-bold]').onclick=()=>replace(field.selectionStart,field.selectionEnd,'**'+(field.value.slice(field.selectionStart,field.selectionEnd)||t('ważne','wichtig'))+'**',2);
  field.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='b'){e.preventDefault();get('[data-bold]').click()}};
  for(const [sel,prefix] of [['[data-h]','## '],['[data-li]','- '],['[data-check]','✅ ']]){
   get(sel).onclick=()=>{
    const a=field.value.slice(0,field.selectionStart).lastIndexOf('\n')+1,b=field.selectionEnd;
    replace(a,b,field.value.slice(a,b).split('\n').map(l=>l.startsWith(prefix)?l.slice(prefix.length):prefix+l).join('\n'));
   };
  }
  get('[data-copy-allegro-html]').onclick=()=>copyAllegroHtml(field.value,el.name.value);
  get('[data-preview]').onclick=()=>preview(el.name.value,field.value,s.gallery,s.logo);
  const logo=get('[data-logo]'),file=get('[data-logo-file]');
  f.refreshLogo=()=>{logo.innerHTML=s.logo?`<img src="${esc(s.logo.src)}" alt=""> ${t('Usuń logo marki','Markenlogo entfernen')} ×`:t('+ Logo marki produktu','+ Produktmarkenlogo')};
  f.refreshLogo();
  logo.onclick=()=>{
   if(s.logo){s.logo=null;f.refreshLogo();f.redrawGallery();return}
   const d=dialog(t('Logo marki produktu','Markenlogo'),`<p>${t('Dodaj oryginalne logo marki sprzedawanego produktu, jeśli masz prawo go użyć. W opisie Allegro pojawi się osobno. Nie dodawaj logo sklepu ani znaku wodnego.','Nur autorisierte Markenlogos des Originalprodukts. In der Allegro-Beschreibung separat, ohne Shoplogo oder Wasserzeichen.')}</p><footer><button type="button" class="btn dark" data-pick>${t('Wybierz plik','Datei auswählen')}</button></footer>`,true);
   d.querySelector('[data-pick]').onclick=()=>{d.close();file.click()};
  };
  file.onchange=()=>{if(file.files[0])f.addLogo(file.files[0]);file.value=''};
  const model=get('[name=model]');
  model.oninput=()=>{s.model=model.value};
  get('[data-spec]').onclick=()=>{
   const recorded=productFacts(f,s);
   const facts=[
    ['brand',t('Marka','Marke')],['model',t('Model / kod producenta','Modell / Herstellernummer')],
    ['length',t('Długość','Länge'),'cm'],['width',t('Szerokość','Breite'),'cm'],['height',t('Wysokość','Höhe'),'cm'],['weight',t('Masa netto','Nettogewicht'),'kg'],
    ['diameter',t('Średnica','Durchmesser'),'cm'],['material',t('Materiał','Material')],['color',t('Kolor','Farbe')],['box',t('W zestawie','Lieferumfang')]
   ];
   const d=dialog(t('Specyfikacja produktu','Produktdaten'),`<p>${t('Wpisz tylko sprawdzone parametry produktu. Puste pola pominiemy. Wymiary kartonu i domyślne wartości magazynowe pozostają oddzielnie.','Nur bestätigte Produktdaten eingeben. Leere Felder und voreingestellte Lagermaße werden nicht übernommen.')}</p><div class="stu-two">${facts.map(([k,a,u])=>`<label>${a}${u?' ('+u+')':''}<input data-fact="${k}" maxlength="140" ${u?'inputmode="decimal"':''} value="${esc(el[k]?.value||recorded[k]||'')}"></label>`).join('')}</div><footer><button class="btn dark" data-insert>${t('Wstaw specyfikację','Daten übernehmen')}</button></footer>`);
   const fields=[...d.querySelectorAll('[data-fact]')];
   d.querySelector('[data-insert]').onclick=()=>{
    const lines=[],vals={};
    for(const [i,x] of fields.entries()){
     const [k,a,u]=facts[i],v=x.value.trim();
     if(!v)continue;
     if(u&&(!/^\d+(?:[.,]\d+)?$/.test(v)||Number(v.replace(',','.'))<=0)){
      x.setCustomValidity(t('Podaj dodatnią liczbę.','Positive Zahl eingeben.'));x.reportValidity();x.oninput=()=>x.setCustomValidity('');return
     }
     vals[k]=v;lines.push(`- **${a}**: ${u?v.replace('.',',')+' '+u:v}`);
    }
    if(!lines.length)return fields[0].focus();
    const h='## '+t('Specyfikacja','Technische Daten');
    const existing=/^## (?:Specyfikacja(?: techniczna)?|Technische Daten)\s*\n((?:- [^\n]*(?:\n|$))+)/mi.exec(field.value);
    const keyOf=line=>line.replace(/[*]/g,'').split(':')[0].trim().toLowerCase().replace(/ \/ (kod producenta|herstellernummer)$/,'').replace(/^- (waga|masa)$/,'- masa netto').replace(/^- gewicht$/,'- nettogewicht');
    if(existing){
     const known=new Set(lines.map(keyOf));
     for(const line of existing[1].trim().split('\n')){
      if(known.has(keyOf(line)))continue;
      if(/^- \*\*(Wymiary|Abmessungen)(?: produktu| des Produkts)?(?::|\*\*)/i.test(line)&&(vals.length||vals.width||vals.height)){
       const nums=line.match(/\d+(?:[.,]\d+)?/g);
       if(nums?.length===3){
        for(const [i,num] of nums.entries())if(!vals[facts[i+2][0]])lines.push(`- **${facts[i+2][1]}**: ${num} cm`);
        continue;
       }
      }
      if(!s.lastSpec||!s.lastSpec.includes(line)||!facts.some(([,a])=>keyOf('- '+a)===keyOf(line)))lines.push(line);
     }
    }
    const spec=h+'\n'+lines.join('\n');
    const start=s.lastSpec?field.value.indexOf(s.lastSpec):-1;
    const m=start>=0?Object.assign([s.lastSpec],{index:start}):existing;
    const value=m?field.value.slice(0,m.index)+spec+'\n'+field.value.slice(m.index+m[0].length):[field.value.trim(),spec].filter(Boolean).join('\n\n');
    if(value.length>8000){d.querySelector('p').textContent=t('Skróć opis. Limit to 8000 znaków.','Text kürzen. Maximal 8000 Zeichen.');return}
    s.facts=vals;s.lastSpec=spec;
    for(const [k,input] of Object.entries(measurementInputs)){
     if(!vals[k]||!el[input]||String(recorded[k])===vals[k].replace(',','.'))continue;
     const n=Number(vals[k].replace(',','.'));
     if(n>=(k==='weight'?.05:1)){
      el[input].value=String(n);el[input].dispatchEvent(new Event('input',{bubbles:true}));
     }
    }
    if(vals.brand)el.brand.value=vals.brand;
    if(vals.model)s.model=model.value=vals.model;
    d.close();replace(0,field.value.length,value);mark(field);
   };
  };
 }
 function applied(d,n){
  const badge=`<div class="stu-badge" aria-hidden="true"><svg viewBox="0 0 64 64" class="stu-check-svg"><circle class="stu-ring-bg" cx="32" cy="32" r="28"/><circle class="stu-ring-draw" cx="32" cy="32" r="28"/><path class="stu-tick-draw" d="M19.5 33.5 L28 42 L45 23.5"/></svg></div>`;
  d.className='stu-dlg stu-applied';
  d.innerHTML=`<div class="stu-success" role="status">${badge}<h2>${t('Przeniesiono do formularza','In das Formular übernommen')}</h2><p>${t('Uzupełnione pola','Übernommene Felder')} · ${n}</p></div>`;
  d.scrollTop=0;d.oncancel=e=>e.preventDefault();
  requestAnimationFrame(()=>setTimeout(()=>{if(d.open)d.close()},1200));
 }

 function aiDialog(f,s){
  const selected=f.selectedPhoto()?.src;
  if(!selected||!f.querySelector('.pwiz-photo-prev img')?.naturalWidth)return toast(t('Dodaj działające zdjęcie.','Bitte ein gültiges Foto hinzufügen.'));
  const acct=activeAccount();
  const acctBar=acct.connected
   ?`<div class="stu-acct is-on"><span class="stu-acct-dot"></span><span>${t('Konto Asystenta AI hurtowni','KI-Konto des Lagers')}: <b>${esc(acct.label)}</b></span></div>`
   :`<div class="stu-acct"><span class="stu-acct-dot"></span><span>${t('Brak połączonego konta AI hurtowni (OpenCode, Google, ChatGPT lub Claude)','Kein KI-Konto verbunden (OpenCode, Google, ChatGPT oder Claude)')}</span><button type="button" class="btn ghost" data-connect-ai>${t('Połącz konto','Konto verbinden')}</button></div>`;
  const d=dialog(t('Uzupełnij z Asystentem AI','Mit KI-Assistent ausfüllen'),`${acctBar}<div class="stu-intro"><img referrerpolicy="no-referrer" src="${esc(selected)}"><label>${t('Co to za produkt?','Was ist das für ein Produkt?')}<textarea required maxlength="1600" rows="3" placeholder="${t('Np. masażer mięśni, model M2, brak końcówki','Z. B. Massagegerät M2, ein Aufsatz fehlt')}">${esc(f.elements.name.value)}</textarea></label></div>
  <div class="stu-two"><label>${t('Stan produktu','Artikelzustand')}<select required>${options(f.elements.condition.value)}</select></label><label>${t('Liczba sztuk','Stückzahl')}<input type="number" min="0" step="1" value="${esc(f.elements.qty.value||'1')}" required></label></div>
  <label>${t('Link do producenta lub konkurencji (opcjonalnie)','Hersteller- oder Angebotslink (optional)')}<input type="url" pattern="https?://.+" placeholder="https://" maxlength="1200"></label>
  <p>${t('Zdjęcie i opis trafiają bezpośrednio do zalogowanego konta Asystenta AI hurtowni (bez kluczy API), razem z porównaniem ofert z Allegro, eBay i sklepów.','Bild und Angaben werden direkt an das angemeldete KI-Konto des Lagers (ohne API-Schlüssel) gesendet, inklusive Angebotsvergleich von Allegro, eBay und Shops.')}</p>
  <div role="status" class="stu-result"></div><footer><button type="button" class="btn ghost" data-sidebar>${t('Otwórz w Asystencie AI','Im KI-Assistenten öffnen')}</button><div class="stu-foot-r"><button class="btn" data-search>${t('Wyślij do Asystenta AI','An KI-Assistenten senden')}</button><button class="btn dark" data-use disabled>${t('Prześlij do formularza','Übernehmen')}</button></div></footer>`);
  const q=x=>d.querySelector(x),out=q('.stu-result'),goBtn=q('[data-search]'),use=q('[data-use]'),sideBtn=q('[data-sidebar]');
  q('[data-connect-ai]')?.addEventListener('click',()=>openAiAccountSettings(d));
  d.oninput=e=>{if(!out.contains(e.target)){use.disabled=true;out.innerHTML=''}};
  d.classList.add('stu-ai-modal');
  sideBtn.onclick=()=>{
   if(!acct.connected)return openAiAccountSettings(d);
   for(const a of d.querySelectorAll('textarea,input,select'))if(!a.reportValidity())return;
   const cond=q('select'),qty=q('[type=number]').value,context=q('textarea').value.trim();
   if(!context)return q('textarea').focus();
   handoffToSidebarAi({imgSrc:selected,context,condition:cond.selectedOptions[0].textContent,qty:+qty,reference:q('[type=url]').value.trim(),ean:f.elements.ean.value,dlg:d});
  };
  goBtn.onclick=async()=>{
   for(const a of d.querySelectorAll('textarea,input,select'))if(!a.reportValidity())return;
   const cond=q('select'),qty=q('[type=number]').value,context=q('textarea').value.trim();
   if(!context)return q('textarea').focus();
   const payload={image:selected,context,name:f.elements.name.value,brand:f.elements.brand.value,model:f.elements.model.value,
    description:f.elements.description.value,...productFacts(f,s),condition:cond.selectedOptions[0].textContent,qty:+qty,reference:q('[type=url]').value.trim(),ean:f.elements.ean.value};
   goBtn.disabled=use.disabled=sideBtn.disabled=true;out.textContent=t('Wysyłam do Asystenta AI i sprawdzam oferty rynkowe…','Sende an den KI-Assistenten und vergleiche Angebote…');
   d.querySelectorAll('input,select,textarea').forEach(x=>x.disabled=true);
   try{
    const r=await api('suggest',payload);if(!d.open)return;
    if(r.needsAccount){
     out.innerHTML=`<p>${esc(r.message||t('Połącz konto AI hurtowni w Ustawieniach → Integracja AI (bez kluczy API).','Verbinde das KI-Konto des Lagers unter Einstellungen → KI-Integration (ohne API-Schlüssel).'))}</p><div style="margin-top:8px"><button type="button" class="btn dark" data-go-ai>${t('Połącz konto AI hurtowni','KI-Konto verbinden')}</button></div>`;
     out.querySelector('[data-go-ai]')?.addEventListener('click',()=>openAiAccountSettings(d));
     use.disabled=true;return;
    }
    const verified=r.found&&offers(r).length>0&&Number(r.market.median)>0;
    const photoFields=new Set();
    for(const [k,input] of Object.entries(measurementInputs)){
     if(r[k]||payload[k]||!(r.photoSuggestions?.[k]>0))continue;
     r[k]=r.photoSuggestions[k];photoFields.add(input);
     (r.measurementSources??={})[k]={title:t('Odczyt AI ze zdjęcia, sprawdź etykietę','KI-Fotoablesung, Etikett prüfen')};
    }
    const fields=[
     ['name',t('Tytuł','Titel'),r.name?.slice(0,100)],['description',t('Opis','Beschreibung'),r.description?.slice(0,8000)],
     ['brand',t('Marka','Marke'),r.brand?.slice(0,100)],['model',t('Model','Modell'),r.model?.slice(0,100)],['cat',t('Kategoria','Kategorie'),r.category&&category(r.category)],
     ['price',t('Cena w PLN','Preis in PLN'),verified?Number(r.market.median).toFixed(2):null],
     ...(!f.elements.ean.value&&checkCode(String(r.ean))?[[ 'ean','GTIN',r.ean ]]:[]),
     ['qty',t('Liczba sztuk','Stückzahl'),qty],['condition',t('Stan','Zustand'),cond.value],
     ...['weight','length','width','height'].map((k,i)=>[['kg','dimL','dimW','dimH'][i],['kg',t('Dł. cm','Länge cm'),t('Szer. cm','Breite cm'),t('Wys. cm','Höhe cm')][i],+r[k]>=(i?1:.05)?+r[k]:null])
    ].filter(x=>x[2]!==undefined&&x[2]!==null&&x[2]!==''&&x[2]!==false);
    const additions=mediaOf(r).filter(m=>!s.gallery.some(x=>x.src===m.src||x.origin===m.src)).slice(0,6-s.gallery.length);
    if(additions.length&&r.found)fields.push(['gallery',t('Dodaj ujęcia katalogowe','Katalogfotos hinzufügen'),additions.length]);
    const acctNote=r.accountLabel?`<small class="stu-via">${t('Odpowiedź z konta','Antwort über Konto')}: <b>${esc(r.accountLabel)}</b></small>`:'';
    out.innerHTML=`${acctNote}<p>${esc(r.message||'')}</p>${fields.map(([k,title,v],i)=>`<label class="stu-choice"><input type="checkbox" data-idx="${i}" ${k!=='gallery'&&!photoFields.has(k)&&(!f.elements[k].value||['condition','qty','cat'].includes(k)||Object.values(measurementInputs).includes(k)&&!s.editedMeasures?.[k]&&!s.row?.touched?.[k]&&!current?.p)?'checked':''}><span><b>${title}</b> ${photoFields.has(k)?t('Ze zdjęcia, potwierdź','Foto, bitte bestätigen')+' ':''}${k==='description'?'<span class="offer-copy">'+rich(v)+'</span>':esc(k==='condition'?payload.condition:v)}</span></label>`).join('')}${!fields.some(a=>a[0]==='price')?`<p>${t('Brak potwierdzonej ceny w PLN. Wpisz ją ręcznie.','Kein bestätigter PLN-Preis. Bitte selbst eingeben.')}</p>`:''}${marketPanel(r)}${measurePanel(r)}`;
    const ready=()=>{
     const chosen=key=>out.querySelector('input[data-idx="'+fields.findIndex(x=>x[0]===key)+'"]');
     const priceChoice=chosen('price'),conditionChoice=chosen('condition');
     if(priceChoice){
      priceChoice.disabled=cond.value!==f.elements.condition.value&&!conditionChoice?.checked;
      if(priceChoice.disabled)priceChoice.checked=false;
     }
     use.disabled=!r.found||!out.querySelector('input:checked')||(!r.name&&!r.description&&!verified);
    };
    ready();out.onchange=ready;mark(out,'stu-switch');
    use.onclick=()=>{
     const chosen=out.querySelectorAll('input:checked');if(!chosen.length)return;
     for(const el of chosen){
      const [k,,v]=fields[el.dataset.idx];
      if(k==='gallery'){f.addGallery({images:additions.map(m=>m.src)});continue}
      f.elements[k].value=v;
     }
     if(s.row){
      for(const el of chosen){const key=fields[el.dataset.idx][0];(s.row.touched??={})[key]=true;if(key==='gallery')s.row.mediaEdited=true}
      s.row.market=null;s.row.priced=false;
     }
     s.model=f.elements.model.value;f.updateCount();

     const previous={...s.row?.info,...s.measurements};
     const measured={...r,diameter:r.diameter??previous.diameter,box:r.box??previous.box,
      measurementSources:{...previous.measurementSources,...r.measurementSources},
      packaging:{...previous.packaging,...r.packaging},packageSources:{...previous.packageSources,...r.packageSources}};
     for(const [key,input] of Object.entries(measurementInputs)){
      if(![...chosen].some(el=>fields[el.dataset.idx][0]===input)){
       measured[key]=previous[key];
       measured.measurementSources[key]=previous.measurementSources?.[key];
      }else (s.facts??={})[key]=String(r[key]);
     }
     const accepted=[...chosen].map(el=>fields[el.dataset.idx]).filter(([key])=>photoFields.has(key));
     if(accepted.length){
      const field=f.elements.description;
      const lines=accepted.map(([key,,val])=>{
       const label=({kg:t('Masa netto','Nettogewicht'),dimL:t('Długość','Länge'),dimW:t('Szerokość','Breite'),dimH:t('Wysokość','Höhe')})[key];
       return '- **'+label+'**: '+String(val).replace('.',',')+(key==='kg'?' kg':' cm');
      });
      if([...chosen].some(el=>fields[el.dataset.idx][0]==='description')){
       const added=field.value+'\n\n## '+t('Dane z etykiety','Etikettangaben')+'\n'+lines.join('\n');
       if(added.length<=8000){field.value=added;f.updateCount()}
      }
     }
     s.measurements=measured;s.sources=[...new Map([...(s.sources||[]),...(r.sources||[])].map(item=>[item.url,item])).values()];s.market=r.market;s.marketCondition=cond.value;
     f.elements.price.dispatchEvent(new Event('input',{bubbles:true}));showSources(f,s);
     d.addEventListener('close',()=>{for(const el of chosen)mark(f.elements[fields[el.dataset.idx][0]]||f.querySelector("[data-photo]"))},{once:true});
     applied(d,chosen.length);
    };
    queueMicrotask(ready);
    out.scrollIntoView({block:'start'});
   }catch(e){out.textContent=e.message}
   finally{goBtn.disabled=sideBtn.disabled=false;d.querySelectorAll('input,select,textarea').forEach(x=>x.disabled=false)}
  };
 }

 function prepare(s,row,p){
  s.row=row;s.brand=p?.brand||'';s.condition=p?.condition||'';
  s.gallery=Array.isArray(p?.gallery)?p.gallery.filter(m=>usable(m.src)).map(m=>({...m})):mediaOf(s);
  s.logo=usable(p?.logo?.src)?{...p.logo}:null;s.model=p?.model||'';
  if(!row)return;
  if(!p){
   const r=row.info||{};s.condition=row.condition||'';
   s.gallery=mediaOf(r);s.market=row.market||null;s.marketCondition=row.marketCondition||'';s.model=r.model||'';
   Object.assign(s,{ean:row.code,name:(r.name||'').slice(0,100),cat:category(/^97[89]/.test(row.code)?'ISBN':r.category),description:(r.description||'').slice(0,8000),brand:r.brand||'',img:s.gallery[0]?.src||'',sources:r.sources||[]});
   if(+r.weight>=.05)s.kg=r.weight;
   ['length','width','height'].forEach((key,i)=>{if(+r[key]>=1)s.dims[i]=+r[key]});
  }
  if(row.draft&&row.draft.sku===(p?.sku||'')){
   const a=row.draft;
   for(const k of ['gallery','model','logo','facts','name','cat','brand','condition','description','price','qty','cost','img','kg','min','supplierCode','dated','cartonCap'])if(a[k]!=null)s[k]=structuredClone(a[k]);
   if(!a.gallery&&a.img)s.gallery=mediaOf(a);
   if(a.logo===null)s.logo=null;
   s.dims=[a.dimL,a.dimW,a.dimH];s.dirty=true;
  }
 }
 function persistRow(f,s){
  if(!s.row||!f.elements.name||!s.dirty)return;
  const draft={sku:current?.p?.sku||'',gallery:s.gallery,model:s.model,logo:s.logo,facts:s.facts,img:s.img,dated:f.elements.dated.checked};
  for(const key of ['name','cat','brand','condition','description','price','qty','cost','kg','dimL','dimW','dimH','min','supplierCode','cartonCap'])
   draft[key]=f.elements[key].value;
  s.row.draft=draft;saveQueue();
 }
 const offers=r=>(r?.market?.verified?r.market.offers||[]:[]).filter(v=>validLink(v.url)&&Number(v.price)>0);
 function marketPanel(r){
  const prices=offers(r),other=(r?.sources||[]).filter(v=>!v.price&&!prices.some(x=>x.url===v.url));
  const links=sourceList(other);
  const unsure=sourceList(r.market?.uncertain||[]);
  const warning=r.market?.temporary?'<div class="stu-warning">'+t('Niedostępne źródła','Nicht verfügbare Quellen')+' · '+esc((r.market.limitedSources||[]).join(', '))+'</div>':'';
  const review=unsure?'<details class="offer-market stu-unsure" open><summary>'+t('Do sprawdzenia · poza medianą','Zu prüfen · nicht im Median')+'</summary><div class="stu-links">'+unsure+'</div></details>':'';
  const ref=Number(r.market?.median||r.price);
  return warning+review+`${prices.length?`<details class="offer-market" open><summary>${t('Zgodne oferty','Passende Angebote')} · ${prices.length}${ref>0&&prices.length>1?' · '+t('mediana ','Median ')+zl(ref):''}</summary><div class="stu-links">${sourceList(prices)}</div></details>`:''}${links?`<details><summary>${t('Dane katalogowe','Katalogdaten')}</summary><div class="stu-links">${links}</div></details>`:''}`;
 }
 function measurePanel(r){
  if(!r)return '';
  const labels={weight:t('Masa','Gewicht'),length:t('Długość','Länge'),width:t('Szerokość','Breite'),height:t('Wysokość','Höhe'),diameter:t('Średnica','Durchmesser')};
  function block(title,data,sources){
   const lines=Object.entries(labels).map(([k,label])=>{
    if(!(Number(data?.[k])>0))return '';
    const src=sources?.[k],url=src?.url;
    const origin=validLink(url)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(new URL(url).hostname)+' ↗</a>':
     src?.kind==='manual'?t('Ręcznie','Manuell'):esc(src?.title||t('Brak źródła','Quelle fehlt'));
    return '<div><span>'+label+'</span><b>'+esc(String(data[k]).replace('.',','))+(k==='weight'?' kg':' cm')+'</b>'+origin+'</div>';
   }).join('');
   return lines?'<section class="stu-measure"><strong>'+title+'</strong>'+lines+'</section>':'';
  }
  return block(t('Dane produktu ze źródeł','Produktdaten aus Quellen'),r,r.measurementSources)+
   block(t('Opakowanie · tylko informacyjnie','Verpackung · nur zur Information'),r.packaging,r.packageSources);
 }
 function showSources(f,s){
  const box=f.querySelector('[data-sources]');if(!box)return;
  f.displayMarket?.();
  const info=s.row?.info;
  const details=f.querySelector('.stu-details'),measures=f.querySelector('[data-measures]');
  if(measures){
   measures.innerHTML=measurePanel(s.measurements||info);
   const summary=details.querySelector('summary');
   summary.textContent=t('Wymiary, kartony i zapas minimalny','Maße, Kartons und Mindestbestand')+(measures.innerHTML?' · '+t('Źródła','Quellen'):'');
  }
  box.innerHTML=marketPanel({sources:s.sources})+(info?.limitedSources?.length?'<div class="stu-warning">'+t('Niedostępne źródła','Nicht verfügbare Quellen')+' · '+esc(info.limitedSources.join(', '))+'</div>':'');
  box.hidden=!box.innerHTML;
 }
 function priceTools(f,s){
  const price=f.querySelector('.stu-price'),el=f.elements;
  price.insertAdjacentHTML('afterend',`<div class="price-review" translate="no"><button type="button" class="btn ghost" data-compare>${t('Porównaj ceny','Preise vergleichen')}</button><span data-outcome role="status"></span><button type="button" class="btn" data-value hidden></button></div><div class="compare-list" translate="no"></div>`);
  const review=f.querySelector('.price-review'),btn=review.querySelector('[data-compare]'),status=review.querySelector('[data-outcome]'),apply=review.querySelector('[data-value]'),list=f.querySelector('.compare-list');
  const get=()=>{
   const data=Object.fromEntries(['ean','model','name','brand','condition','description'].map(k=>[k,el[k].value.trim()]));
   for(const [input,key] of Object.entries({dimL:'length',dimW:'width',dimH:'height',kg:'weight'})){
    const value=Number(el[input]?.value);
    if(value>0&&(s.editedMeasures?.[input]||s.row?.touched?.[input]||s.row?.info?.[key]===value||s.measurements?.[key]===value))data[key]=value;
   }
   return data;
  };
  const signature=()=>JSON.stringify(get());
  f.displayMarket=()=>{
   const market=s.market,prices=offers(s),v=+market?.median;
   const good=prices.length&&market?.verified&&v>0&&s.marketCondition===el.condition.value;
   apply.hidden=!good;list.innerHTML=market?marketPanel({market}):'';
   status.textContent=good?(prices.length>1?t('Mediana','Median'):t('Jedna oferta','Ein Angebot'))+' · '+zl(v):market?.message||'';
   if(!good)return;
   apply.textContent=t('Wstaw cenę','Preis einsetzen');
   const sig=signature();
   apply.onclick=()=>{
    if(sig!==signature())return invalidate();
    el.price.value=v.toFixed(2);el.price.dispatchEvent(new Event('input',{bubbles:true}));mark(el.price);
   };
  };
  function invalidate(){s.market=null;if(s.row){s.row.market=null;s.row.priced=false}f.displayMarket()}
  f.addEventListener('input',e=>{if(['ean','name','model','brand','condition','description','kg','dimL','dimW','dimH'].includes(e.target.name))invalidate()});
  btn.onclick=async()=>{
   const sig=signature();
   btn.disabled=true;apply.hidden=true;list.innerHTML='';status.textContent=t('Sprawdzam model, wariant i stan…','Prüfe Modell, Variante und Zustand…');
   try{
    const productLinks=(s.sources||[]).map(x=>x.url).filter(validLink).slice(0,3);
    const r=await api('compare',{...get(),productLinks});
    if(!f.isConnected||sig!==signature())return;
    s.market=r.market;s.marketCondition=el.condition.value;
    if(s.row){s.row.market=r.market;s.row.marketCondition=el.condition.value;s.row.priced=true;saveQueue()}
    f.displayMarket();mark(list,'stu-switch');
    if(!offers(s).length&&r.message)status.textContent=r.message;
    if(!offers(s).length){
     const {ean,brand,model,name}=get(),q=ean||[brand,model,name].filter(Boolean).join(' ');
     if(q)list.insertAdjacentHTML('beforeend','<div class="stu-links">'+sourceList([
      {title:t('Szukaj w Ceneo','Auf Ceneo suchen'),url:'https://www.ceneo.pl/;szukaj-'+encodeURIComponent(q)},
      {title:t('Szukaj na Allegro','Auf Allegro suchen'),url:'https://allegro.pl/listing?string='+encodeURIComponent(q)}
     ])+'</div>');
    }
   }catch(e){if(sig===signature())status.textContent=e.message}
   finally{btn.disabled=false}
  };
  f.displayMarket();
 }

 function decorate(s,p){
  const f=$('#sheet .pwiz');if(!f)return;
  current={f,s,p};$('#sheet').scrollTop=0;
  const foot=f.querySelector('.pwiz-foot'),head=f.querySelector('.pwiz-top');
  head.querySelector('p')?.remove();
  head.insertAdjacentHTML('beforeend',`<div class="stu-head" translate="no"><button type="button" class="btn ghost" data-queue>${uiIco('label')} <span></span></button><button type="button" class="btn ghost" data-x aria-label="${t('Zamknij','Schließen')}">×</button></div>`);
  f.querySelector('[data-x]').onclick=()=>close_();f.querySelector('[data-queue]').onclick=showQueue;
  if(s.busy)f.inert=true;
  if(s.syncResults){
   f.querySelectorAll('input,select,[data-wstep],[data-etab],#pwiz-edit-back,#pwiz-select-all').forEach(x=>x.disabled=true);
   if(s.row)foot.insertAdjacentHTML('afterbegin',`<small translate="no">${t('Sprawdź błąd. Produkt pozostaje w kolejce.','Fehler prüfen. Artikel bleibt in der Liste.')}</small>`);
  }
  refreshBadge();
  if(!f.elements){const a=f.querySelector('#pwiz-select-all');if(a&&[...f.querySelectorAll('[data-plat-toggle]')].every(b=>b.checked)){a.setAttribute('translate','no');a.textContent=t('Odznacz wszystkie','Alle abwählen')}return;}
  const el=f.elements;
  const panel=document.createElement('div');panel.className='stu-body';
  const media=f.querySelector('.pwiz-photo-box');
  const custom=`<label translate="no">${t('Marka','Marke')}<input type="text" name="brand" maxlength="100" placeholder="${t('Opcjonalnie','Optional')}" value="${esc(s.brand)}"></label><label translate="no">${t('Model / kod producenta','Modell / Herstellernummer')}<input name="model" maxlength="100" placeholder="${t('Opcjonalnie','Optional')}" value="${esc(s.model)}"></label><label translate="no">${t('Stan produktu','Artikelzustand')}<select name="condition">${options(s.condition)}</select></label>`;
  panel.innerHTML=`<div class="stu-left"><button type="button" class="btn stu-ai" data-ai translate="no" ${s.img?'':'disabled'}>${uiIco('edit')} ${t('Uzupełnij z AI','Mit KI ausfüllen')}</button><small class="muted" data-ai-note translate="no">${t('Wymaga zdjęcia. Propozycje zatwierdzisz samodzielnie.','Foto erforderlich. Du bestätigst die Vorschläge.')}</small><div data-sources translate="no"></div></div><div class="stu-main"><div class="stu-core"></div><div class="stu-extra">${custom}</div><div class="stu-price"></div></div>`;
  f.insertBefore(panel,media);
  const place=(to,...names)=>{const a=panel.querySelector(to);for(const n of names)a.append(el[n].closest('label'))};
  panel.querySelector('.stu-left').prepend(media);
  place('.stu-core','name','cat');place('.stu-main','description');
  panel.querySelector('.stu-main').append(panel.querySelector('.stu-price'));place('.stu-price','price','qty','cost');
  const more=document.createElement('details');more.className='stu-details';
  more.innerHTML=`<summary translate="no">${t('Wymiary, kartony i zapas minimalny','Maße, Kartons und Mindestbestand')}</summary><div class="pwiz-grid"></div>`;
  panel.querySelector('.stu-main').append(more);
  place('.stu-details .pwiz-grid','kg','dimL','min','cartonCap','supplierCode','dated');
  more.insertAdjacentHTML('beforeend','<div data-measures translate="no"></div>');
  more.querySelectorAll('input').forEach(x=>x.addEventListener('invalid',()=>more.open=true));
  f.querySelectorAll(':scope > .pwiz-grid,:scope > .pwiz-sec-lbl').forEach(x=>x.remove());
  const eanLabel=el.ean.closest('label');
  const bar=document.createElement('div');bar.className='stu-scan';
  bar.innerHTML=`<span class="stu-scanicon">${uiIco('label')}</span><button type="button" class="btn ghost" data-lookup translate="no">${t('Szukaj po kodzie','Code suchen')}</button><button type="button" class="btn ghost" data-phone translate="no">${uiIco('camera')} ${t('Telefon','Smartphone')}</button><span class="stu-status" role="status" translate="no"></span>`;
  const input=el.ean;input.placeholder=t('Zeskanuj lub wpisz kod kreskowy','Barcode scannen oder eingeben');input.autocomplete='off';input.setAttribute('aria-label',input.placeholder);
  const generate=eanLabel.querySelector('button');generate.textContent=t('Nadaj kod WMS','WMS-Code vergeben');generate.setAttribute('translate','no');
  const msg=eanLabel.querySelector('span.wms-code-status');
  bar.insertBefore(input,bar.querySelector('button'));bar.insertBefore(generate,bar.querySelector('[data-phone]'));
  if(msg)bar.append(msg);
  eanLabel.remove();f.insertBefore(bar,panel);
  if(s.row){input.readOnly=true;const scan=bar.querySelector('[data-lookup]');scan.textContent=t('Szukaj ponownie','Erneut suchen')}
  if(p){
   bar.querySelector('[data-lookup]').remove();bar.querySelector('[data-phone]').remove();
   foot.firstElementChild.outerHTML=`<button type="button" class="btn ghost stu-red" translate="no" data-delete>${t('Usuń produkt','Artikel löschen')}</button>`;
   foot.querySelector('[data-delete]').onclick=()=>deleteDialog(p);
  }else{
   bar.querySelector('[data-phone]').onclick=pairPhone;
   bar.querySelector('[data-lookup]').onclick=()=>{if(s.row){lookup(s.row,true)}else submitCode(input.value,true)};
   input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submitCode(input.value,true)}});
  }
  if(s.row){
   generate.hidden=true;
   const b=document.createElement('button');b.type='button';b.className='btn ghost';b.setAttribute('translate','no');b.textContent=t('Pomiń','Überspringen');
   b.onclick=()=>{queue=queue.filter(x=>x!==s.row);queue.push(s.row);saveQueue();if(queue.length>1)openRow(queue[0]);else close_()};
   bar.insertBefore(b,bar.querySelector('.stu-status'));
  }
  if(!p)more.insertAdjacentHTML('beforeend',`<small class="muted" translate="no">${t('Sprawdź wartości domyślne przed przyjęciem produktu.','Standardwerte vor der Einlagerung prüfen.')}</small>`);
  if(!p&&!s.row&&!s.name)setTimeout(()=>{if(f.isConnected&&$('#modal.on'))input.focus({preventScroll:true})},20);
  el.qty.placeholder='0';el.price.placeholder='0,00';el.cost.placeholder=t('Opcjonalnie','Optional');
  el.description.rows=5;editor(f,s);priceTools(f,s);
  el.condition.addEventListener('change',()=>{showSources(f,s);showStatus()});
  const margin=()=>{const m=f.querySelector('#pwiz-margin');m.textContent=Number(el.cost.value)>0?wmsMarginInfo(el.price.value,el.cost.value):''};
  el.cost.oninput=el.price.oninput=margin;margin();
  f.querySelector('[data-ai]').onclick=()=>aiDialog(f,s);
  f.addEventListener('input',e=>{if(e.target===input){input.setCustomValidity('');return}if(e.target===f.querySelector('#pwiz-photo-file'))return;
   const key=e.target.name;
   if(['kg','dimL','dimW','dimH'].includes(key))(s.editedMeasures??={})[key]=true;
   if(s.row&&key&&['brand','model','name','description','condition','cat','dimL','dimW','dimH','kg'].includes(key)){
    (s.row.touched??={})[key]=true;
    if(['brand','model','name','description','condition'].includes(key)){s.row.market=null;s.row.priced=false}
   }
   s.dirty=true;persistRow(f,s)});
  f.addEventListener('change',()=>persistRow(f,s));
  showSources(f,s);showStatus();
 }
 // Catalogues work two at a time. AI is serialized by scan sequence, independent of display order.
 // A navigation aborts fetch. Keep in-flight jobs recoverable instead of committing an error from a departing page.
 let leaving=false;
 addEventListener('pagehide',()=>{leaving=true;clearTimeout(retryTimer)});
 addEventListener('pageshow',e=>{if(e.persisted&&leaving)location.reload()});
 let serial=0,aiBusy=false,aiPaused=false,aiLimit=false,compareBusy=false,seriesDraw=null,seriesCondition='',booted=false;
 try{aiPaused=localStorage.getItem('wms.scan.pause')==='1'}catch{}
 // A repeated scan moves a card to the top without changing its original place in the AI queue.
 const restored=[...queue].reverse();
 restored.sort((a,b)=>(Number.isSafeInteger(a.order)?a.order:0)-(Number.isSafeInteger(b.order)?b.order:0));
 for(const r of restored){
  r.waiting=false;r.order=++serial;
  if(['doing','reconnect'].includes(r.ai))r.ai='transport';
  if(r.ai==='quota')aiLimit=true;
  if(r.info?.found&&r.info?.accountLabel&&!r.ai)r.ai='done';
  if(r.comparing)r.comparing=false;
  if(!Number.isInteger(r.count)||r.count<1)r.count=1;
 }
 const fifo=()=>[...queue].sort((a,b)=>a.order-b.order);
 const readyRow=r=>!!(byCode(r.code)||r.info?.found&&!['doing','queued','reconnect'].includes(r.ai)&&!r.waiting);
 const needsHelp=r=>!byCode(r.code)&&!r.waiting&&(!r.info?.found||['error','quota','transport'].includes(r.ai));
 function resume(){
  if(!aiServerMode)return;
  const firstBoot=!booted;booted=true;
  for(const r of fifo()){
   if(byCode(r.code)||r.waiting)continue;
   if(!r.info||firstBoot&&!r.info.found&&!r.info.invalid&&!r.info.conflict&&!r.retryAt){
    lookup(r,false);
   }else if(firstBoot&&r.info.found&&!r.info.scanRef&&!r.info.accountLabel){
    lookup(r,false);
   }else if(r.info?.found&&r.ai==='account'&&activeAccount().connected&&firstBoot){
    r.ai='queued';
   }
  }
  retryDue();pumpAI();pumpPrices();refreshBadge();
 }
 function checkRow(r){
  if(byCode(r.code))return ['existing',t('Już w WMS','Im Lager')];
  if(r.waiting)return ['work',t('Szukam w katalogu','Katalogsuche')];
  if(!r.info?.found){
   if(r.info?.invalid)return ['issue',r.info.internal?t('Kod wewnętrzny','Interner Code'):t('Sprawdź kod','Code prüfen')];
   if(r.info?.conflict)return ['issue',t('Dwa wpisy CSV','CSV-Konflikt')];
   if(r.retryAt)return ['hold',t('Ponowię o ','Erneut ab ')+new Date(r.retryAt).toLocaleTimeString(de()?'de':'pl',{hour:'2-digit',minute:'2-digit',second:'2-digit'})];
   return ['issue',r.info?.temporary?t('Baza niedostępna','Quelle nicht verfügbar'):t('Do rozpoznania','Zu identifizieren')];
  }
  if(r.ai==='reconnect')return ['work',t('Wznawiam AI','KI erneut verbinden')];
  if(r.ai==='doing')return ['work',t('AI pisze opis','KI schreibt')];
  if(r.ai==='queued')return [aiPaused||aiLimit?'hold':'work',aiLimit?t('Limit AI','KI-Limit'):aiPaused?t('AI wstrzymane','KI pausiert'):t('Czeka na AI','Wartet auf KI')];
  if(r.ai==='error'||r.ai==='transport'||r.ai==='quota')return ['issue',r.ai==='quota'?t('Limit AI','KI-Limit'):t('Ponów AI','KI wiederholen')];
  if(r.ai==='done')return ['ready',t('Szkic AI','KI-Entwurf')];
  return ['ready',t('Dane katalogowe','Katalogdaten')];
 }
 function showStatus(){
  refreshBadge();
  const {s,f,p}=current||{},a=f?.querySelector('.stu-status'),r=s?.row;
  if(!a||!r||!f.isConnected)return;
  const info=r.info,[tone,title]=checkRow(r);
  const details=p?t('Sprawdź łączny stan przed zapisem.','Bestand vor dem Speichern prüfen.'):
   r.waiting?t('Możesz skanować dalej.','Du kannst weiterscannen.'):
   !info?.found?(info?.invalid||info?.conflict?info.message:r.retryAt?t('Część źródeł nie odpowiada. Skan zapisany.','Einige Quellen nicht erreichbar. Scan gespeichert.'):t('Dodaj zdjęcie lub wpisz nazwę. Kod pozostaje w kolejce.','Foto hinzufügen oder Namen eintragen. Der Code bleibt gespeichert.')):
   info.csvWarning?t('Sprawdź nagłówki i format pliku DOSTAWCA.csv.','DOSTAWCA.csv prüfen.'):
   info.cacheWarning?t('Nie udało się zapisać lokalnej kopii.','Lokale Kopie konnte nicht gespeichert werden.'):
   info.stale?t('Wczytano starszą kopię. Sprawdź dane.','Ältere Kopie. Daten prüfen.'):
   r.ai==='account'?t('Połącz konto AI w Ustawieniach, aby tworzyć opisy.','Für KI-Texte Konto in den Einstellungen verbinden.'):
   r.ai==='doing'?t('Zachowam Twoje poprawki.','Eigene Änderungen bleiben erhalten.'):
   r.ai==='error'?t('Dane katalogowe są dostępne.','Katalogdaten sind verfügbar.'):
   info.origin==='manual'?t('Na podstawie Twojej nazwy. Sprawdź treść.','Aus deinem Artikelnamen. Bitte prüfen.'):info.origin==='cache'?t('Z pamięci lokalnej.','Lokal gespeichert.'):info.origin==='csv'?t('Katalog dostawcy CSV.','Lieferantenkatalog CSV.'):
   t('Sprawdź dane i wariant przed zapisem.','Vor dem Speichern Angaben und Variante prüfen.');
  a.innerHTML=`<span class="sq-state ${tone}">${esc(title)}</span> <span>${esc(details)}${r.count>1?' · ×'+r.count:''}</span>`;
  if(!p&&!r.waiting&&!info?.found&&!info?.invalid&&!info?.conflict&&info?.aiAvailable){
   const b=document.createElement('button');b.type='button';b.className='btn ghost';b.textContent=t('Utwórz opis AI z nazwy','KI-Text aus Artikelname');
   b.onclick=()=>{
    const el=f.elements,name=el.name.value.trim();
    if(name.length<3||!/[\p{L}]/u.test(name)){el.name.focus();return toast(t('Wpisz nazwę produktu z opakowania.','Artikelnamen der Verpackung eingeben.'))}
    r.hint={name,brand:el.brand.value.trim(),model:el.model.value.trim(),description:el.description.value.trim().slice(0,1400)};
    r.info={...info,...r.hint,found:true,origin:'manual'};r.retryAt=0;r.ai='queued';saveQueue();showStatus();pumpAI();
   };a.append(b);
  }
  if(!p&&info?.copyReady&&info.aiAvailable&&!r.ai&&!r.waiting){
   const b=document.createElement('button');b.type='button';b.className='btn ghost';
   b.textContent=t('Dopracuj opis z AI','Mit KI überarbeiten');
   b.onclick=()=>{r.ai='queued';saveQueue();showStatus();pumpAI()};a.append(b);
  }
  if(r.ai==='done'&&info?.description&&(f.elements.description.value!==info.description||f.elements.name.value!==info.name)){
   const b=document.createElement('button');b.type='button';b.className='btn ghost';b.textContent=t('Zobacz szkic AI','KI-Entwurf ansehen');
   b.onclick=()=>reviewAI(f,s,r);a.append(b);
  }
  if(r.count>1&&!p){
   const b=document.createElement('button');b.type='button';b.className='btn ghost';b.textContent=t('Wpisz ','Eintragen ')+r.count+t(' szt.',' Stk.');
   b.onclick=()=>{f.elements.qty.value=r.count;f.elements.qty.dispatchEvent(new Event('input',{bubbles:true}));mark(f.elements.qty)};a.append(b);
  }
 }
 function reviewAI(f,s,r){
  const d=dialog(t('Szkic AI','KI-Entwurf'),`<div class="offer-copy"><h3>${esc(r.info.name)}</h3>${rich(r.info.description)}</div><footer><button type="button" class="btn ghost" data-copy-allegro-html title="${t('Kopiuj czysty HTML zgodny z API Allegro','Reines Allegro-API-HTML kopieren')}">${t('Kopiuj HTML Allegro','Allegro-HTML kopieren')}</button><button class="btn" data-no>${t('Zostaw moje dane','Meine Daten behalten')}</button><button class="btn dark" data-yes>${t('Zastąp tytuł i opis','Titel und Text ersetzen')}</button></footer>`);
  d.querySelector('[data-copy-allegro-html]').onclick=()=>copyAllegroHtml(r.info.description,r.info.name);
  d.querySelector('[data-no]').onclick=()=>d.close();
  d.querySelector('[data-yes]').onclick=()=>{if(!f.isConnected)return d.close();for(const k of ['name','description']){f.elements[k].value=r.info[k];f.elements[k].dispatchEvent(new Event('input',{bubbles:true}))}showStatus();applied(d,2)};
 }
 function refreshBadge(){
  const n=queue.length;
  for(const a of document.querySelectorAll('[data-queue] span'))a.textContent=(a.closest('[data-stock-queue]')&&!n?t('Skanuj serię','Serie scannen'):t('Kolejka','Scanliste')+' ('+n+')');
  seriesDraw?.();
 }
 function saveQueue(){
  if(leaving)return;
  try{localStorage.setItem(db,JSON.stringify(queue))}catch{toast(t('Brak miejsca na zapis kolejki. Nie odświeżaj strony.','Speicher voll. Seite nicht neu laden.'))}
  refreshBadge();
 }
 function stock(box){
  const b=box.querySelector('#add-prod-btn');
  b.insertAdjacentHTML('afterend',`<button class="btn" translate="no" data-stock-queue data-queue>${uiIco('label')}<span></span></button>`);
  box.querySelector('[data-stock-queue]').onclick=showQueue;refreshBadge();
  if(aiServerMode)resume();
 }
 const checkCode=c=>/^(?:\d{8}|\d{12,14})$/.test(c);
 function lookup(row,retry=false){
  if(row.waiting||pending.includes(row)||byCode(row.code)||['doing','reconnect'].includes(row.ai))return;
  if(retry){row.tries=0;row.refreshed=false}
  row.retryAt=0;row.force=retry||!!row.tries;
  row.waiting=true;pending.push(row);showStatus();startLookup();
 }
 function fieldData(info){
  const values={};
  if(info?.name)values.name=info.name.slice(0,100);
  if(info?.description)values.description=info.description.slice(0,8000);
  if(info?.brand)values.brand=info.brand.slice(0,100);
  if(info?.model)values.model=info.model.slice(0,100);
  if(info?.category)values.cat=category(info.category);
  if(+info?.weight>=.05)values.kg=String(info.weight);
  for(const [i,k] of ['length','width','height'].entries())if(+info?.[k]>=1)values[['dimL','dimW','dimH'][i]]=String(+info[k]);
  return values;
 }
 function fillRow(row,previous){
  const info=row.info,old=fieldData(previous),next=fieldData(info);
  const {s,f}=current||{},live=s?.row===row&&f?.isConnected&&f.elements&&!s.busy;
  const initial={kg:'0.5',dimL:'20',dimW:'15',dimH:'10',cat:Object.keys(CAT)[0]};
  if(!info||byCode(row.code))return;
  for(const [key,value] of Object.entries(next)){
   const canReplace=x=>!row.touched?.[key]&&(!x||String(x)===old[key]||!old[key]&&String(x)===initial[key]);
   if(row.draft&&canReplace(row.draft[key]))row.draft[key]=value;
   if(live&&canReplace(f.elements[key]?.value)){
    const input=f.elements[key];if(input&&input.value!==value){input.value=value;mark(input)}
   }
  }
  if(!row.mediaEdited&&row.draft&&info.images?.length){
   const gallery=row.draft.gallery??=[];
   for(const m of mediaOf(info))if(gallery.length<6&&!gallery.some(x=>x.src===m.src||x.origin===m.src))gallery.push(m);
   row.draft.img=gallery[0]?.src||'';
  }
  if(live){
   if(!row.mediaEdited&&!f.dataset.uploading&&info.images?.some(url=>!s.gallery.some(m=>m.src===url||m.origin===url)))f.addGallery(info);
   s.model=f.elements.model.value;f.updateCount();s.sources=info.sources||[];
   if(!row.touched?.condition&&row.condition)f.elements.condition.value=row.condition;
   if(row.market&&row.marketCondition===f.elements.condition.value){s.market=row.market;s.marketCondition=row.marketCondition}
   else if(previous!==row.info)s.market=null;
   showSources(f,s);persistRow(f,s);
  }
 }
 async function startLookup(){
  if(running>=2||leaving)return;
  while(pending.length&&!queue.includes(pending[0]))pending.shift();
  if(!pending.length)return;
  const row=pending.shift();running++;
  const previous=row.info;
  try{
   let data;
   try{data=await api('lookup',{series:true,code:row.code,refresh:row.force})}
   catch{data={found:false,temporary:true,retryAfterMs:60000}}
   if(leaving||!queue.includes(row)||byCode(row.code))return;
   if(!data.found&&previous?.found){row.info={...previous,stale:true};return}
   row.info=data;row.retryAt=0;
   if(data.found){
    delete row.hint;row.tries=0;
    row.ai=data.copyReady?'':data.aiAvailable===false?'account':'queued';
    row.market=null;row.priced=false;
   }else{
    row.ai='';
    if(data.temporary&&(row.tries||0)<2){
     row.tries=(row.tries||0)+1;
     row.retryAt=Date.now()+Math.max(Number(data.retryAfterMs)||60000,30000*row.tries);
    }
   }
   fillRow(row,previous);
  }finally{
   running--;row.waiting=false;saveQueue();showStatus();startLookup();pumpAI();pumpPrices();scheduleRetry();
  }
 }
 let retryTimer;
 function scheduleRetry(){
  clearTimeout(retryTimer);
  const times=queue.filter(r=>r.retryAt&&!r.waiting&&!byCode(r.code)).map(r=>r.retryAt);
  if(times.length)retryTimer=setTimeout(retryDue,Math.min(2147483000,Math.max(100,Math.min(...times)-Date.now())));
 }
 function retryDue(){
  for(const row of fifo())if(row.retryAt&&row.retryAt<=Date.now()&&!row.waiting&&!byCode(row.code))lookup(row);
  scheduleRetry();
 }
 let collectTimer,collectStart=0;
 async function pumpAI(){
  clearTimeout(collectTimer);
  if(leaving||aiBusy||aiPaused||aiLimit||!aiServerMode)return;
  const rows=fifo().filter(r=>!byCode(r.code)&&!r.waiting&&r.ai==='queued');
  for(const r of rows){
   if(!r.info?.name?.trim())r.ai='error';
   else if(r.touched?.name&&r.touched?.description&&r.draft?.name?.trim()&&r.draft?.description?.trim()&&!r.hint)r.ai='';
  }
  const group=rows.filter(r=>r.ai==='queued').slice(0,5);
  if(rows.length&&!rows.every(r=>r.ai==='queued')){saveQueue();showStatus()}
  if(!group.length){collectStart=0;return}
  collectStart ||= Date.now();
  const wait=(running||pending.length?35000:document.querySelector('dialog.stu-batch[open]')?12000:5000)-(Date.now()-collectStart);
  if(group.length<5&&wait>0){
   collectTimer=setTimeout(pumpAI,wait);return;
  }
  collectStart=0;aiBusy=true;
  const items=group.map(row=>{
   row.ai='doing';
   const measures={};
   for(const [k,input] of Object.entries(measurementInputs)){
    if(row.touched?.[input]&&+row.draft?.[input]>0)measures[k]=+row.draft[input];
   }
   return {code:row.code,scanRef:row.info.scanRef,hint:row.hint,measures};
  });
  saveQueue();showStatus();
  try{
   const results=await api('scan-draft',{items});
   if(leaving)return;
   group.forEach((row,i)=>{
    if(!queue.includes(row)||byCode(row.code))return;
    if(Object.entries(measurementInputs).some(([k,input])=>row.touched?.[input]&&(+row.draft?.[input]||0)!==(items[i].measures[k]||0))){row.ai='error';return}
    const before=row.info,a=results?.[i];
    if(a?.status==='ready'){
     row.info={...before,name:a.name,description:a.description,brand:a.brand||before.brand,category:a.category||before.category,model:a.model||before.model,accountLabel:a.accountLabel};
     row.ai='done';row.refreshed=false;fillRow(row,before);
    }else if(a?.status==='refresh'&&!row.refreshed){row.refreshed=true;row.ai='';lookup(row)}
    else if(a?.status==='quota'){aiLimit=true;row.ai='quota'}
    else row.ai=a?.status==='account'?'account':'error';
   });
  }catch{for(const r of group)if(r.ai==='doing')r.ai='transport'}
  finally{aiBusy=false;saveQueue();showStatus();pumpAI();pumpPrices()}
 }
 async function pumpPrices(){
  if(leaving||compareBusy||!aiServerMode)return;
  const row=fifo().find(r=>r.info?.found&&!byCode(r.code)&&r.condition&&!r.waiting&&!r.priced&&!r.touched?.condition&&!['name','description','brand','model','kg','dimL','dimW','dimH'].some(k=>r.touched?.[k])&&!['doing','reconnect'].includes(r.ai)&&(r.ai!=='queued'||aiLimit||aiPaused));
  if(!row)return;
  const c=conditionTypes.find(c=>c[0]===row.condition);
  if(!c)return;
  const {name,brand,model,description,length,width,height,weight}=row.info,ref=row.info.scanRef;
  compareBusy=row.comparing=true;refreshBadge();
  try{
   const res=await api('compare',{ean:row.code,name,brand,model,description,length,width,height,weight,condition:c[0]});
   if(queue.includes(row)&&row.condition===c[0]&&row.info?.scanRef===ref&&!row.touched?.condition&&!['name','description','brand','model','kg','dimL','dimW','dimH'].some(k=>row.touched?.[k])){
    row.market=res.market;row.marketCondition=c[0];row.priced=true;fillRow(row,row.info);
   }
  }catch{
   if(queue.includes(row)&&row.condition===c[0]&&row.info?.scanRef===ref&&!row.priced){
    row.market={temporary:true,limitedSources:['WMS'],message:saveError()};row.marketCondition=c[0];row.priced=true;fillRow(row,row.info);
   }
  }
  finally{compareBusy=row.comparing=false;saveQueue();showStatus();pumpPrices()}
 }

 function openRow(r){
  if(!r)return;
  const p=byCode(r.code)?.p;
  if(p)wmsOpenEditProductModal(p.sku,'details',r);
  else{wmsOpenAddProductModal(r);if(!r.info&&!r.waiting)lookup(r)}
 }
 function submitCode(code,manual=false,batch=false){
  code=String(code).trim();
  if(!checkCode(code)){toast(t('Kod powinien mieć 8, 12, 13 lub 14 cyfr.','8, 12, 13 oder 14 Ziffern eingeben.'));return false}
  const active=$('#modal.on .pwiz'),s=active&&current?.s;
  const hit=byCode(code)?.p;
  let row=queue.find(x=>x.code===code);
  if(row){row.count++;queue=queue.filter(x=>x!==row)}
  else row={code,count:1,order:++serial,condition:batch?seriesCondition:""};
  queue.unshift(row);
  if(!hit&&(!row.info||!row.info.found&&!row.info.invalid&&!row.retryAt))lookup(row);
  saveQueue();
  if(batch||document.querySelector('dialog.stu-batch[open]')){if(current?.s?.row===row)showStatus();return true}
  pulseQueueBadge();
  if(manual&&s?.dirty&&!s.row&&!current.p&&!hit&&!row.draft&&!active.dataset.uploading){
   s.row=row;
   if(s.gallery.length)row.mediaEdited=true;
   for(const k of ['name','model','description','brand','condition','kg','dimL','dimW','dimH'])if(active.elements[k].value&&(!['kg','dimL','dimW','dimH'].includes(k)||s.editedMeasures?.[k]))(row.touched??={})[k]=true;
   persistRow(active,s);openRow(row);
  }else if(!finishing&&(!$('#modal.on')||active&&active.elements&&!s?.busy&&!s?.dirty&&!active.dataset.uploading)&&!document.querySelector('dialog[open]:not(.stu-phone)')&&cur==='stock'){
   openRow(row);
  }else{
   if(s?.row===row)showStatus();
   toast(t('W kolejce','In der Scanliste')+' · '+code);
  }
  return true;
 }
 function showQueue(){
  if(document.querySelector('dialog.stu-batch[open]'))return;
  const d=dialog(t('Skanowanie seryjne','Serienscan'),`
    <div class="sq-summary">
      <div class="sq-counts" role="status"></div>
      <div class="sq-meter"><i></i></div>
      <div class="sq-footnote"><span data-ai-line></span><button class="btn ghost" type="button" data-pause></button></div>
    </div>
    <div class="sq-inputs">
      <label>${t('Kod kreskowy','Barcode')}<div><input data-series-code inputmode="numeric" autocomplete="off" placeholder="${t('Skanuj lub wklej listę kodów','Scannen oder Liste einfügen')}"><button class="btn" type="button" data-append>${t('Dodaj','Hinzufügen')}</button></div></label>
      <label>${t('Stan dla nowych skanów','Zustand für neue Scans')}<select data-cond>${options(seriesCondition).replace(t('Wybierz stan','Zustand wählen'),t('Ustalę osobno','Einzeln festlegen'))}</select></label>
    </div>
    <small data-scan-note role="status">${t('Enter dodaje kod. Powtórki zliczam bez zmiany zapasów. Wybierz stan, aby sprawdzić ceny.','Enter fügt einen Code hinzu. Mehrfachscans ändern den Bestand nicht. Zustand für den Preisvergleich wählen.')}</small>
    <div class="sq-nav">
     <div class="sq-tabs">${[t('Wszystkie','Alle'),t('Gotowe','Fertig'),t('W toku','In Arbeit'),t('Do sprawdzenia','Prüfen')].map((x,i)=>`<button type="button" data-filter="${i}">${x} <b></b></button>`).join('')}</div>
     <button type="button" class="btn ghost" data-again>${t('Ponów braki','Erneut versuchen')}</button>
    </div>
    <div class="sq-rows"></div>
    <footer><button class="btn" type="button" data-phone>${uiIco('camera')} ${t('Telefon','Smartphone')}</button><button type="button" class="btn dark" data-first>${t('Otwórz gotowy szkic','Fertigen Entwurf öffnen')}</button></footer>`);
  d.classList.add('stu-batch');const q=s=>d.querySelector(s),list=q('.sq-rows'),input=q('[data-series-code]');
  let filter=0,painted=false;
  const groups=r=>needsHelp(r)?3:readyRow(r)?1:2;
  const plural=(n,one,few,many,ger)=>de()?ger:n===1?one:n%10>=2&&n%10<=4&&!(n%100>=12&&n%100<=14)?few:many;
  const draw=()=>{
   if(!d.open)return;
   const scans=queue.reduce((n,r)=>n+r.count,0),counts=[queue.length,0,0,0],active=queue.find(r=>r.ai==='doing');
   for(const r of queue)counts[groups(r)]++;
   const done=queue.filter(r=>r.ai==='done').length;
   q('.sq-counts').innerHTML=`<span><b>${scans}</b> ${plural(scans,'skan','skany','skanów','Scans')}</span><span><b>${queue.length}</b> ${plural(queue.length,'produkt','produkty','produktów','Artikel')}</span><span><b>${done}</b> ${plural(done,'szkic AI','szkice AI','szkiców AI','KI-Entwürfe')}</span>`;
   q('.sq-meter i').style.width=(queue.length?100*(counts[1]+counts[3])/queue.length:0)+'%';
   q('[data-ai-line]').textContent=aiLimit?t('Limit konta AI. Dane katalogowe są nadal pobierane.','KI-Limit. Katalogsuche läuft weiter.'):
    aiPaused?t('Pauza AI. Wyszukiwanie kodów działa dalej.','KI pausiert. Katalogsuche läuft weiter.'):
    active?t('AI przygotowuje szkice · ','KI erstellt Entwürfe · ')+queue.filter(r=>r.ai==='doing').length+'/5':
    queue.some(r=>r.ai==='account')||(!activeAccount().connected&&!done&&!queue.some(r=>r.info?.aiAvailable))?t('Tryb katalogu. Połącz konto w Ustawienia → Integracja AI.','Katalogmodus. Konto in Einstellungen → KI-Integration verbinden.'):
    t('AI tworzy do 5 szkiców naraz. Zapisujesz je po sprawdzeniu.','KI erstellt bis zu 5 Entwürfe auf einmal. Nach Prüfung speichern.');
   const hasAI=!!active||activeAccount().connected||queue.some(r=>r.info?.aiAvailable);
   q('[data-pause]').dataset.connect=hasAI?'no':'yes';
   q('[data-pause]').textContent=!hasAI?t('Połącz AI','KI verbinden'):aiPaused||aiLimit?t('Wznów AI','KI fortsetzen'):t('Wstrzymaj AI','KI pausieren');
   q('[data-again]').disabled=!queue.some(r=>!r.waiting&&!r.info?.invalid&&!byCode(r.code)&&(!r.info?.found||['error','quota','transport'].includes(r.ai)||hasAI&&r.ai==='account'));
   q('[data-first]').disabled=!counts[1];
   for(const b of d.querySelectorAll('[data-filter]')){
    b.setAttribute('aria-pressed',String(+b.dataset.filter===filter));b.querySelector('b').textContent=counts[b.dataset.filter];
   }
   const rows=queue.filter(r=>!filter||groups(r)===filter);
   const live=new Map([...list.children].map(node=>[node.dataset.id,node]));
   let next=list.firstElementChild;
   for(const r of rows){
    const p=byCode(r.code)?.p,a=p||r.draft||r.info;
    const [tone,status]=checkRow(r),key=r.code;
    const src=a?.img||r.info?.img||'',name=a?.name||r.info?.name||(r.waiting?t('Szukam produktu…','Suche läuft…'):t('Uzupełnij dane produktu','Angaben ergänzen'));
    const price=r.comparing?t('Sprawdzam cenę','Preisvergleich'):r.priced&&r.market?.verified?zl(+r.market.median):r.priced?r.market?.temporary?t('Błąd źródła','Quellenfehler'):r.market?.uncertain?.length?t('Sprawdź ceny','Preise prüfen'):t('Cena ręczna','Preis manuell'):'';
    const extra=p?t('W magazynie · ','Bestand · ')+p.qty:r.info?.origin==='manual'?t('Z nazwy','Artikelname'):r.info?.origin==='csv'?'CSV':r.info?.origin==='cache'?t('Z pamięci','Lokal'):r.info?.origin==='supplier'?t('Katalog lokalny','Lokaler Katalog'):'';
    const photos=a?.gallery?.length??r.info?.images?.length??0;
    const tag=JSON.stringify([key,src,name,r.count,tone,status,price,extra,photos]);
    let node=live.get(key);
    if(!node){node=document.createElement('div');node.dataset.id=key}
    if(node!==next)list.insertBefore(node,next);
    next=node.nextElementSibling;live.delete(key);
    if(node._tag===tag)continue;
    node._tag=tag;
    node.innerHTML=`<button type="button" data-code="${key}">
       <span class="sq-thumb">${usable(src)?`<img loading="lazy" src="${esc(src)}" referrerpolicy="no-referrer" alt="">`:uiIco('cube')}</span>
       <span class="sq-product"><b>${esc(name)}</b><small>${key}${photos?' · '+photos+'/6 '+t('zdj.','Fotos'):''}${extra?' · '+esc(extra):''}</small></span>
       <span class="sq-qty" title="${t('Liczba skanów','Anzahl der Scans')}">×${r.count}</span>
       <span class="sq-detail"><span class="sq-state ${tone}">${esc(status)}</span>${price?`<small>${esc(price)}</small>`:''}</span>
      </button><button type="button" data-drop="${key}" class="btn ghost" aria-label="${t('Usuń skan','Scan entfernen')} ${key}">×</button>`;
    const img=node.querySelector('img');if(img)img.onerror=()=>{img.parentElement.innerHTML=uiIco('cube')};
   }
   for(const node of live.values())node.remove();
   if(!rows.length){
    const box=document.createElement('p');box.className='sq-empty';
    box.textContent=filter?t('Nie ma pozycji w tym widoku.','Keine passenden Artikel.'):t('Czekam na pierwszy skan. Możesz też wkleić kolumnę z arkusza.','Bereit für den ersten Scan. Eine Tabellenspalte kann eingefügt werden.');list.append(box);
   }
  };
  seriesDraw=()=>{if(!painted){painted=true;requestAnimationFrame(()=>{painted=false;draw()})}};
  const focus=()=>input.focus({preventScroll:true});
  const insert=text=>{
    const codes=text.trim().split(/[\s,;]+/).filter(Boolean);
    let ok=0,bad=0;
    for(const c of codes){if(!checkCode(c)){bad++;continue}if(submitCode(c,false,true))ok++}
    q('[data-scan-note]').textContent=t('Przyjęte skany','Erfasste Scans')+' · '+ok+(bad?'   '+t('Pominięte wpisy','Übersprungen')+' · '+bad:'')+(ok?' · '+t('Stan magazynu bez zmian.','Bestand unverändert.'):'');
    if(ok){input.value='';filter=0;list.scrollTop=0;draw()}
    else input.select();
    focus();
  };
  input.onpaste=e=>{const s=e.clipboardData?.getData('text');if(s){e.preventDefault();insert(s)}};
  input.onkeydown=e=>{if(['Enter','Tab'].includes(e.key)&&input.value.trim()){e.preventDefault();e.stopPropagation();insert(input.value)}};
  q('[data-append]').onclick=()=>insert(input.value);
  q('[data-cond]').onchange=e=>{seriesCondition=e.target.value;focus()};
  q('[data-pause]').onclick=()=>{
   if(q('[data-pause]').dataset.connect==='yes')return openAiAccountSettings(d);
   aiPaused=!(aiPaused||aiLimit);aiLimit=false;
   try{localStorage.setItem('wms.scan.pause',aiPaused?'1':'0')}catch{}
   if(!aiPaused)for(const r of queue)if(['quota','error','transport','account'].includes(r.ai)&&r.info?.found)r.ai='queued';
   pumpAI();saveQueue();showStatus();focus();
  };
  q('[data-again]').onclick=()=>{
   aiLimit=false;
   for(const r of fifo()){
    if(r.waiting||byCode(r.code)||r.info?.invalid)continue;
    if(!r.info?.found)lookup(r,true);
    else if(['error','account','quota','transport'].includes(r.ai)){r.refreshed=false;r.ai='queued'}
   }
   pumpAI();saveQueue();showStatus();focus();
  };
  q('.sq-tabs').onclick=e=>{const b=e.target.closest('[data-filter]');if(!b)return;filter=+b.dataset.filter;list.scrollTop=0;draw();focus()};
  list.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   const r=queue.find(x=>x.code===(b.dataset.drop||b.dataset.code));if(!r)return;
   if(b.dataset.drop){
    if(r.draft&&!confirm(t('Usunąć skan z wpisanymi danymi?','Scan mit Entwurf entfernen?')))return;
    if(current?.s.row===r)close_();
    queue=queue.filter(x=>x!==r);saveQueue();pumpAI();focus();
   }else{d.close();openRow(r)}
  };
  d.addEventListener('close',()=>{seriesDraw=null;seriesCondition=''});
  q('[data-phone]').onclick=()=>{d.close();pairPhone()};
  q('[data-first]').onclick=()=>{const r=fifo().find(r=>groups(r)===1);if(r){d.close();openRow(r)}};
  draw();focus();
 }

 function complete(s,p,results){
  if(s.row){queue=queue.filter(x=>x!==s.row);saveQueue();pumpAI()}
  finishing=true;render();flashProductRow(p?.sku);
  const demo=results.length&&results.every(r=>r.mode==='demo'),next=s.row&&queue.length;
  const title=results.length?(demo?t('Zapisano w trybie testowym','Im Testmodus gespeichert'):t('Wysłano na platformy','An Shops gesendet')):t('Zapisano w magazynie','Im Lager gespeichert');
  modal(`<div translate="no" role="status" class="stu-success"><div class="stu-badge" aria-hidden="true"><svg viewBox="0 0 64 64" class="stu-check-svg"><circle class="stu-ring-bg" cx="32" cy="32" r="28"/><circle class="stu-ring-draw" cx="32" cy="32" r="28"/><path class="stu-tick-draw" d="M19.5 33.5 L28 42 L45 23.5"/></svg></div><h2>${title}</h2><b>${esc(p.name)}</b><p>${next?t('Pozostało w kolejce','Verbleibend')+' · '+next:esc(p.sku)}</p></div>`);
  const marker=$('.stu-success');
  const waitMs=(wmsPrefs?.reduce||matchMedia('(prefers-reduced-motion:reduce)').matches)?550:1550;
  setTimeout(()=>{finishing=false;if(marker?.isConnected&&$('#modal.on')){if(s.row&&queue.length)openRow(fifo().find(r=>readyRow(r)&&!needsHelp(r))||queue[0]);else close_()}},waitMs);
  return true;
 }
 
 // A keyboard wedge sends a burst of digits and Enter. Restore a focused field
 // before processing the burst, leaving ordinary typing and other views alone.
 let burst='',stamp=0,target=null,before='',wasDirty=false;
 document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||cur!=='stock'||document.querySelector('dialog[open]:not(.stu-phone)')||
     ($('#modal.on')&&!$('#modal.on .pwiz')&&!finishing))return;
  const x=e.target,now=performance.now();
  if(now-stamp>85||x!==target){burst='';target=x;before=x.value}
  stamp=now;
  if(/^\d$/.test(e.key)){
   if(!burst){before=x.value;wasDirty=!!current?.s.dirty;}
   burst+=e.key;return;
  }
  if((e.key==='Enter'||e.key==='Tab')&&checkCode(burst)){
   const c=burst;burst='';e.preventDefault();e.stopImmediatePropagation();
   if(x.matches?.('input,textarea')&&!x.readOnly){
    x.value=x.name==='ean'?c:before;
    if(x.name!=='ean')x.dispatchEvent(new Event('input',{bubbles:true}));
   }
   if(current?.s&&$('#modal.on .pwiz')&&x!==current.f.elements?.ean)current.s.dirty=wasDirty;
   submitCode(c,x.name==='ean');return;
  }
  burst='';
 },true);


 let phone={active:false,after:0},phoneTimer,polling=false;
 const pairKey='wms.phone.211';
 function savePair(){
  if(!phone.active)sessionStorage.removeItem(pairKey);
  else sessionStorage.setItem(pairKey,JSON.stringify({after:phone.after,initiator:phone.initiator}));
 }
 async function restorePair(){
  try{
   const saved=JSON.parse(sessionStorage.getItem(pairKey)||'null');
   if(!saved)return;
   const r=await api('phone',{action:'status',...saved});
   if(r.active&&!r.qr)return sessionStorage.removeItem(pairKey);
   phone={...saved,...r};processPhone(r);
   if(phone.active)phoneTimer=setInterval(poll,1500);
  }catch{}
 }
 window.addEventListener('load',()=>setTimeout(restorePair,1200),{once:true});
 function processPhone(r){
  for(const entry of r.codes||[]){
   if(+entry.id<=phone.after)continue;
   if(submitCode(entry.code))phone.after=+entry.id;
  }
  phone.active=!!r.active;
  const note=document.querySelector('.stu-phone [role=status]');
  if(note)note.textContent=phone.active?t('Połączono z serwerem. W kolejce ','Verbunden. In der Liste ')+queue.length:t('Sesja zakończona.','Sitzung beendet.');
  if(!phone.active)clearInterval(phoneTimer);savePair();
  document.querySelector('.stu-phone')?.refresh?.();
  refreshBadge();
 }
 async function poll(){
  if(!phone.active||polling)return;polling=true;
  try{const r=await api('phone',{action:'status',after:phone.after,initiator:phone.initiator});if(phone.active)processPhone(r)}
  catch{const a=document.querySelector('.stu-phone [role=status]');if(a)a.textContent=t('Wznawiam połączenie…','Verbindung wird wiederhergestellt…')}
  finally{polling=false}
 }
 async function pairPhone(){
  const d=dialog(t('Skanuj telefonem','Mit Smartphone scannen'),`<p>${t('Używaj tylko w zaufanej sieci Wi-Fi. Tymczasowe połączenie lokalne HTTP służy wyłącznie do przesyłania kodów.','Nur im vertrauten WLAN verwenden. Die lokale HTTP-Verbindung überträgt nur Barcodes.')}</p><div class="stu-qr"></div><p role="status"></p><footer><button class="btn" data-stop>${t('Zakończ sesję','Sitzung beenden')}</button><button class="btn dark" data-start></button></footer>`,true);
  d.classList.add('stu-phone');
  const stop=d.querySelector('[data-stop]'),start=d.querySelector('[data-start]'),qr=d.querySelector('.stu-qr'),note=d.querySelector('[role=status]');
  function paint(){
   stop.hidden=!phone.active;start.textContent=phone.active?t('Wróć do kolejki','Zur Liste'):t('Połącz telefon','Verbinden');
   if(phone.active&&qr.querySelector('img'))return;
   qr.replaceChildren();
   if(phone.active&&phone.qr){
    const im=new Image();im.src=phone.qr.startsWith('data:')?phone.qr:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(phone.qr);im.alt='QR';
    const txt=document.createElement('small');txt.textContent=t('Zeskanuj QR aparatem telefonu. Po powrocie do formularza skanowanie działa dalej.','QR-Code scannen. Nach Rückkehr zum Formular bleibt der Scanner aktiv.');
    qr.append(im,txt);
   }
  }
  d.refresh=paint;paint();
  start.onclick=async()=>{
   if(phone.active){d.close();if(queue.length&&!current?.s.dirty)openRow(queue[0]);return}
   start.disabled=true;
   try{
    const initiator=crypto.randomUUID();const r=await api('phone',{action:'start',initiator});phone={...r,initiator,after:0};paint();processPhone(r);
    clearInterval(phoneTimer);if(r.active)phoneTimer=setInterval(poll,1500);
   }catch(e){note.textContent=e.message}
   finally{start.disabled=false}
  };
  stop.onclick=async()=>{stop.disabled=true;try{processPhone(await api('phone',{action:'stop',after:phone.after}));paint()}catch(e){note.textContent=e.message}finally{stop.disabled=false}};
 }
 const removed=(sku,key)=>Object.hasOwn(removedMap,sku)||!!key&&blockedLinks.has(key);
 function applyRemoved(map){
  removedMap=map;blockedLinks=new Set(Object.values(map).flatMap(x=>x.links||[]));
  const ed=aiLoadWmsEdits();
  for(const sku of Object.keys(map)){
   const i=prods.findIndex(p=>p.sku===sku);if(i>=0)prods.splice(i,1);
   const previous=bySku[sku];
   if(previous)for(const o of orders)for(const item of o.items)if(item.sku===sku){item.name??=previous.name;item.price??=previous.price}
   delete bySku[sku];delete wmsServerCatalogItems[sku];
   delete ed.prodUpdates[sku];
   delete wmsInboundState.internalBarcodes[sku];
   for(const [k,v] of Object.entries(wmsInboundState.supplierCodes))if(v===sku)delete wmsInboundState.supplierCodes[k];
   for(let j=counts.length-1;j>=0;j--)if(counts[j].p.sku===sku)counts.splice(j,1);
   if(sel===sku)sel=null;
  }
  if(Object.keys(map).length){
   ed.addedProds=ed.addedProds.filter(x=>!removed(x.sku));
   aiSaveWmsEdits(ed);wmsInboundSave();rebuild();
  }
 }
 function inUse(sku){
  return orders.some(o=>!['sent','cancelled','delivered'].includes(o.status)&&o.items.some(x=>x.sku===sku))||inbound.some(x=>x.sku===sku)||returns.some(x=>x.sku===sku)||
   jobs.some(x=>x.sku===sku&&open(x))||pick?.lines?.some(x=>x.sku===sku)||
   wmsInboundState.lpns.some(x=>x.sku===sku&&['quarantine','putaway_pending'].includes(x.status))||
   wmsInboundState.purchaseOrders.some(x=>!['closed','received','cancelled'].includes(x.status)&&x.lines?.some(l=>l.sku===sku));
 }
 function deleteDialog(p){
  const sku=p.sku,locked=inUse(sku);
  const d=dialog(t('Usuń produkt z WMS','Artikel aus WMS löschen'),`<div class="stu-intro">${wmsProductThumbHtml(p)}<div><b>${esc(p.name)}</b><p>${esc(sku)} · ${p.qty} ${t('szt.','Stk.')}</p></div></div>${locked?`<p>${t('Produkt jest powiązany z zamówieniem, przyjęciem, zwrotem lub zadaniem. Usunięcie naruszyłoby dokumenty.','Der Artikel ist mit Bestellungen, Wareneingängen, Retouren oder Aufgaben verknüpft und kann nicht gelöscht werden.')}</p>`:`<p>${t('Trwale usuniesz kartę i stan z WMS. Oferty w sklepach pozostaną aktywne i przestaną się tu synchronizować. Operacji nie można cofnąć.','Artikel und Bestand werden endgültig aus WMS entfernt. Shopangebote bleiben aktiv und werden hier nicht mehr synchronisiert. Nicht umkehrbar.')}</p><label>${t('Wpisz kod','Code eingeben')} <b>${esc(sku)}</b><input autocomplete="off"></label>`}<p role="status"></p><footer><button class="btn" data-no>${t('Anuluj','Abbrechen')}</button>${locked?'':`<button class="btn stu-danger" data-yes disabled>${t('Usuń na stałe','Endgültig löschen')}</button>`}</footer>`,true);
  d.querySelector('[data-no]').onclick=()=>d.close();
  if(locked)return;
  const yes=d.querySelector('[data-yes]'),input=d.querySelector('input');input.focus();
  input.oninput=()=>yes.disabled=input.value.trim()!==sku;
  yes.onclick=async()=>{
   if(input.value.trim()!==sku||inUse(sku))return;
   yes.disabled=true;
   const links=wmsGetProductPlatforms(p).flatMap(a=>[a.externalId,a.variantId].filter(Boolean).map(id=>a.storeId+'::'+id));
   try{
    const r=await fetch('/api/products/catalog/'+encodeURIComponent(sku),{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:sku,links,updatedAt:wmsServerCatalogItems[sku]?.updatedAt||''})});
    const result=await r.json();if(!r.ok||result.deletedSku!==sku)throw Error(result.error||saveError());
    queue=queue.filter(row=>!p.eans?.some(e=>e.code===row.code));saveQueue();
    applyRemoved({...removedMap,[sku]:{links}});
    log('Kartoteka',t('Usunięto produkt ','Artikel gelöscht ')+sku);d.close();close_();render();toast(t('Usunięto z magazynu','Aus dem Lager gelöscht'));
   }catch(e){d.querySelector('[role=status]').textContent=e.message;yes.disabled=false}
  };
 }
 return {resume,canPublish,rich,toAllegroHtml,copyAllegroHtml,preview,stock,prepare,decorate,bindPhoto,valid,validPlatforms,complete,removed,applyRemoved,saveError};
})();
window.WmsStudio=Studio;
