/* Map extension. Legacy A–F keeps the existing picking, inventory and route views. */
(() => {
 'use strict';
 const M=window.WmsHallModel, {rack,foot,round,ast,address,check2}=M;
 const clone=structuredClone, tr=(pl,de)=>window.wmsI18n?.lang==='de'?de:pl;
 const t=s=>s.includes('|')?tr(...s.split('|')):window.wmsI18n.label(s);
 const E=s=>String(s??'').replace(/[<>"'&]/g,c=>'&#'+c.charCodeAt(0)+';');
 const fmt=n=>n.toLocaleString(tr('pl','de'),{maximumFractionDigits:3});
 const names={
  pallet_rack:'Regał paletowy|Palettenregal', shelf_rack:'Regał półkowy|Fachbodenregal',
  floor_zone:'Strefa podłogowa|Bodenfläche',quarantine:'Strefa kwarantanny|Quarantäne',
  dock:'Rampa / Brama|Rampe / Tor',pack_table:'Stół pakowania|Packtisch',wall:'Ściana|Wand',pillar:'Słup|Säule'
 };
 const colors={pallet_rack:'#2466a9',shelf_rack:'#087e76',floor_zone:'#448453',quarantine:'#b65917',dock:'#6851ba',pack_table:'#a64175',wall:'#536279',pillar:'#3d4b5c'};
 const roles={in:'Przyjęcia|Wareneingang',out:'Wydania|Warenausgang',buffer:'Bufor|Puffer'};
 const titles=['Domyślna hala WMS (A–F) |WMS-Standardhalle (A–F) ','Mała hurtownia|Kleines Lager','Hurtownia B2B|B2B-Lager','Wysokie składowanie|Hochregallager'];
 const profiles={reach_280:'Boczny · 2,8 m|Schubmast · 2,8 m',counterbalance_320:'Czołowy · 3,2 m|Frontstapler · 3,2 m',pedestrian_180:'Pieszy · 1,8 m|Fußgänger · 1,8 m',custom:'Własny|Eigener'};
 let state,h,root,chosen,undo=[],redo=[],grid=.5,live=false,camera,pan,cal=null,drag=null,observer,busy=false,dirty=false,failed=false;
 const q=s=>root.querySelector(s), current=()=>h.objects.find(o=>o.id===chosen);
 const editing=()=>mode==='builder';
 function tabs(){
   return '<div class="hb-tabs">'+[['2d','Mapa 2D'],['3d','Widok 3D'],['builder','Kreator hali 2D']].map(([m,title])=>
    `<button data-m="${m}" aria-pressed="${mode===m}">${t(title)}</button>`).join('')+'</div>';
 }
 async function api(path='',body){
   const r=await fetch('/api/hall-layout'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
   if(!r.ok)throw Error(String(r.status));
   return r.json();
 }
 async function load(){
   try{state=await api();failed=false;if(cur==='map')render()}
   catch{failed=true;if(cur==='map'&&editing())render()}
 }
 function fit(){
   pan={x:-1,y:-1,w:h.widthM+2,d:h.depthM+2};
   camera={angle:-.37,tilt:.75,zoom:1,panX:0,panY:0};
 }
 function setHall(layout){
   h=clone(layout);chosen=h.objects.find(rack)?.id;cal=null;fit();
 }
 function mount(box){
   observer?.disconnect();drag=null;hideHint();
   if(!state){
     if(!editing())return false;
     box.innerHTML=tabs()+(failed?tr('Uruchom ponownie serwer WMS.','WMS-Server neu starten.'):'…');
     box.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{mode=b.dataset.m;if(failed)load();render()});
     return true;
   }
   // Keep the route planner with its existing path geometry.
   if(!editing()&&(showRoute||putawayRoute?.stops?.length))return false;
   if(!editing()||!h||root?.dataset.page!=='builder'){
     setHall(editing()?working||state.draft||state.published:state.published);
     if(!editing()){levelFilter='all';chosen=h.objects.find(o=>matches(o))?.id}
   }
   box.innerHTML=`<div class="hb" translate="no" data-page="${mode}"></div>`;
   root=box.firstElementChild;
   if(!editing()&&jobs.length)box.insertAdjacentHTML('beforeend',jobCard());
   root.onpointermove=hoverMap;root.onpointerleave=hideHint;root.onclick=click;root.onchange=change;root.oninput=input;
   observer=new ResizeObserver(()=>{if(root.isConnected)draw3()});
   build();
   return true;
 }
 let working=null;
 function checkpoint(){
   // Image data are immutable strings. Keep one reference across drag snapshots.
   undo.push({...h,objects:clone(h.objects),underlay:h.underlay&&{...h.underlay}});if(undo.length>50)undo.shift();
   redo=[];dirty=true;working=h;cal=null;message('Niezapisane zmiany|Ungespeicherte Änderungen');
 }
 function historyStep(back){
   const from=back?undo:redo,to=back?redo:undo;
   if(!from.length)return;
   to.push(h);setHall(from.pop());dirty=true;working=h;build();
 }
 addEventListener('keydown',e=>{
   if(cur!=='map'||!editing()||!root?.isConnected||busy||e.target.matches('input,textarea,select,[contenteditable=true]'))return;
   if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){
     e.preventDefault();historyStep(e.key.toLowerCase()==='z'&&!e.shiftKey);
   }else if(e.key==='Delete')remove();
   else if(e.key==='Escape'){cal=null;paint()}
 });
 const btn=(id,label,extra='')=>`<button type="button" data-hb="${id}" ${extra}>${t(label)}</button>`;
 function field(k,name,val,min,max,step=.1){
   return `<label>${t(name)}<input data-f="${k}" value="${E(val)}" ${min==null?'maxlength="48"':`type="number" step="${step}" min="${min}" max="${max}"`}></label>`;
 }
 const select=(k,label,v,options)=>`<label>${t(label)}<select data-f="${k}">${Object.entries(options).map(([a,b])=>`<option value="${a}" ${String(v)===a?'selected':''}>${t(b)}</option>`).join('')}</select></label>`;
 const title=s=>`<h4>${t(s)}</h4>`;
 const slider=(k,name,v,max)=>`<input type="range" aria-label="${t(name)}" min="1" max="${max}" data-slider="${k}" value="${v}">`;
 function palette(){
   return `<div class="hb-side">${title('Obiekty|Objekte')}<div class="hb-palette">${Object.entries(names).map(([type,n])=>
     btn('new-'+type,n,`draggable="true" style="--type:${colors[type]}"`)).join('')}</div>
     ${title('Rzędy regałów|Regalreihen')}
     <div class="hb-fields">${field('count','Regały|Regale',3,1,50,1)}${field('gap','Alejka (m)|Gang (m)',ast(h),0,100)}</div>
     ${btn('row','Dodaj rząd|Reihe einfügen')}${btn('copy','Duplikuj rząd z alejką|Mit Gang duplizieren')}
     ${title('Podkład|Grundriss')}
     <input type="file" id="hb-file" hidden accept=".jpg,.jpeg,.png,.pdf">
     ${btn('upload','Wgraj rzut|Plan laden')}<small>JPG / PNG / PDF · 6 MB</small>
     ${h.underlay?`<label>${t('Przezroczystość|Transparenz')} <output>${Math.round((1-h.underlay.opacity)*100)}%</output><input data-f="opacity" type="range" min="0" max="80" value="${Math.round((1-h.underlay.opacity)*100)}" ${h.underlay.locked?'disabled':''}></label>
     ${btn('cal','Kalibruj · 2 punkty|Kalibrieren · 2 Punkte',h.underlay.locked?'disabled':'')}
     ${btn('lock',h.underlay.locked?'Odblokuj podkład|Plan entsperren':'Zablokuj podkład|Plan sperren')}
     ${btn('clear','Usuń podkład|Plan entfernen',h.underlay.locked?'disabled':'')}`:''}</div>`;
 }
 function props(){
   const o=current();
   if(!o)return `<p>${t('Wybierz obiekt na planie.|Objekt im Plan wählen.')}</p>`;
   return `${title(names[o.type])}<div class="hb-fields">
    ${field('label','Etykieta|Bezeichnung',o.label)}
    ${rack(o)?field('aisle','Alejka|Gang',o.aisle):''}
    ${o.type==='floor_zone'?select('zoneRole','Strefa|Zone',o.zoneRole,roles):''}
    ${field('x','X (m)',o.x,-2000,2000)}${field('y','Y (m)',o.y,-2000,2000)}
    ${field('w','Długość (m)|Länge (m)',o.w,.01,1000)}${field('d','Głęb. (m)|Tiefe (m)',o.d,.01,1000)}
    ${field('h','Wys. (m)|Höhe (m)',o.h,.01,1000)}
    ${rack(o)?`${field('rackNo','R · Nr',o.rackNo,1,9999,1)}
    ${field('bays','Przęsła|Felder',o.bays,1,20,1)}${field('levels','Piętra|Ebenen',o.levels,1,8,1)}
    ${slider('bays','Przęsła|Felder',o.bays,20)}${slider('levels','Piętra|Ebenen',o.levels,8)}
    ${field('levelHeightCm','Piętro (cm)|Ebene (cm)',o.levelHeightCm,1,10000,1)}
    ${field('slotsPerBay','Miejsca|Plätze je Feld',o.slotsPerBay,1,4,1)}
    ${field('maxLoadKg','Udźwig (kg)|Traglast (kg)',o.maxLoadKg,1,1000000,1)}
    ${field('udtFromLevel','UDT od|UDT ab',o.udtFromLevel,1,9,1)}`:''}</div>
    ${rack(o)?select('numberingDir','Numeracja|Nummerierung',o.numberingDir,{ltr:'→',rtl:'←',snake:'Naprzemiennie|Wechselnd'})+'<div class="hb-address"></div>':''}`;
 }
 function plans(){
   return `<div class="hb-line hb-presets">${titles.map((s,i)=>{const p=state.presets[i];return btn('preset'+i,t(s)+' · '+p.widthM+' × '+p.depthM+' m')}).join('')}</div>
    <div class="hb-line hb-options">${field('hallCode','Hala|Halle',h.hallCode)}${field('widthM','Szerokość (m)|Breite (m)',h.widthM,.1,1000)}
    ${field('depthM','Głębokość (m)|Tiefe (m)',h.depthM,.1,1000)}${field('heightM','Wysokość (m)|Höhe (m)',h.heightM,.1,1000)}
    ${select('forkliftProfile','Wózek · Ast|Stapler · Ast',h.forkliftProfile,profiles)}
    ${h.forkliftProfile==='custom'?field('customAst','Ast (m)',h.customAst,.1,100):''}
    ${select('grid','Siatka|Raster',grid,{'0.1':'0,1 m','0.5':'0,5 m','1':'1,0 m'})}
    ${btn('empty','Pusta hala|Leere Halle')}${btn('reset','Przywróć A–F|A–F wiederherstellen')}</div>`;
 }
 function build(){
   observer?.disconnect();cal=null;
   const edit=editing(),svg=mode!=='3d',canvas=!svg||edit&&live;
   root.innerHTML=`<div class="hb-line hb-head">${tabs()}
    ${edit?btn('undo','Cofnij|Zurück')+btn('redo','Ponów|Wiederholen')+btn('save','Zapisz szkic')+btn('publish','Opublikuj w 2D i 3D','class="primary"'):productPicker()}
    <span role="status"></span></div>
    ${edit?plans():''}
    <div class="hb-metrics"></div>
    <div class="hb-layout ${edit?'':'hb-public'}">${edit?palette():''}
     <section>
      <div class="hb-line">${canvas?btn('iso','Izometria')+btn('top','Z góry|Draufsicht')+btn('straight','Front'):''}${btn('minus','−')}${btn('plus','+')}${btn('fit','Cała hala|Gesamtansicht')}
      ${edit?btn('rotate','Obróć 90°|90° drehen')+btn('align','Wyrównaj|Ausrichten')+btn('remove','Usuń|Löschen')+btn('live','Podgląd 3D na żywo',`aria-pressed="${live}"`):''}</div>
      <p class="hb-help"></p>
      ${svg?`<svg class="hb-plan" xmlns="http://www.w3.org/2000/svg"></svg>`:''}
      ${canvas?`<small>${t('Obrót lewym przyciskiem · przesuwanie prawym lub Shift · zoom kółkiem · pomarańczowe belki UDT|Links drehen · rechts oder mit Shift verschieben · Mausrad zum Zoomen · orange UDT-Träger')}</small><canvas></canvas>`:''}
      <div class="hb-issues"></div>
     </section>
     <div class="hb-side"><div class="hb-props">${edit?props():''}</div>
      ${title('Etykiety lokalizacji|Standortetiketten')}
      ${select('scope','Zakres|Umfang',rack(current())?'one':'all',{one:'Wybrany regał|Gewähltes Regal',all:'Cała hala|Ganze Halle'})}
      ${btn('print','Drukuj etykiety PDF')}</div>
    </div>`;
   if(edit&&dirty)message('Niezapisane zmiany|Ungespeicherte Änderungen');
   else if(edit&&state.draft)message('Szkic|Entwurf');
   if(svg)bindPlan();
   if(canvas)bindCamera();
   root.querySelectorAll('[draggable]').forEach(b=>b.ondragstart=e=>e.dataTransfer.setData('text/plain',b.dataset.hb));
   paint();
 }
 function message(s,ok=false){
   const el=q('[role=status]');
   if(el)el.innerHTML=(ok?'<svg width="20" height="20" viewBox="0 0 20 20"><path d="M3 10l5 5L18 4"/></svg>':'')+E(t(s));
 }
 function paint(){
   const a=M.analyse(h),s=a.stats,o=current();
   q('.hb-metrics').innerHTML=[['Paletowe|Palettenplätze',s.pallet],['Półkowe|Fachplätze',s.shelf],['Użytkowa|Nutzfläche',fmt(s.usable)+' m²'],['Pod regałami|Regalfläche',fmt(s.coverage)+'%'],['Strefy|Zonen',s.zones],['Min. alejka|Min. Gang',s.minGap==null?'–':fmt(s.minGap)+' m']].map(([k,v])=>`<div>${t(k)}<b>${v}</b></div>`).join('');
   if(editing()){
     q('[data-hb=publish]').disabled=!!a.errors.length;
     q('[data-hb=undo]').disabled=!undo.length;q('[data-hb=redo]').disabled=!redo.length;
     for(const id of ['rotate','remove','copy','align'])q('[data-hb='+id+']').disabled=id==='copy'?!rack(o):!o;
     const addr=q('.hb-address');
     if(addr&&rack(o))addr.innerHTML=[address(h,o,1,1),address(h,o,o.bays,o.levels,o.slotsPerBay)].map(k=>`<code>${E(k)}<b>:${check2(k)}</b></code>`).join('');
     const reasons={collision:'Kolizja|Kollision',bounds:'Poza halą|Außerhalb der Halle',dock:'Zablokowana rampa|Rampe blockiert',height:'Piętra przekraczają wysokość regału|Ebenen höher als das Regal',duplicate:'Powtórzony adres lub nazwa|Doppelte Adresse oder Bezeichnung'};
     q('.hb-issues').innerHTML=[...a.errors,...a.warnings].map(p=>{
       const warning=p.reason==='narrow';
       const text=warning?`${fmt(p.gap)} m < Ast ${fmt(ast(h))} m · ${t('brakuje|es fehlen')} ${fmt(p.missing)} m`:t(reasons[p.reason]);
       return `<button data-focus="${p.a.id}" class="${warning?'warn':'bad'}">${E(p.a.label)}${p.b?' / '+E(p.b.label):''} · ${E(text)}</button>`;
     }).join('')||`<span class="ok">${t('Brak kolizji i ostrzeżeń|Keine Kollisionen oder Warnungen')}</span>`;
     q('.hb-help').textContent=cal?t(cal.length?'Wskaż drugi punkt ściany|Zweiten Wandpunkt wählen':'Wskaż początek ściany|Wandanfang wählen'):t('Przeciągnij obiekt lub tło · kółko zmienia zoom|Objekt oder Hintergrund ziehen · Mausrad zum Zoomen');
   }else{
     q('.hb-props').innerHTML=contents(o);
     if(mode==='2d')q('.hb-help').textContent=t('Kliknij regał, aby zobaczyć półki. Pasek pod kartonami pokazuje zajętość kolumny.|Regal anklicken, um die Fächer zu sehen. Der Balken zeigt die Belegung der Spalte.');
   }
   if(q('.hb-plan'))drawPlan(a);
   draw3();
 }


 function pick(id){
   chosen=id;levelFilter='all';
   if(editing())q('.hb-props').innerHTML=props();
   q('[data-f=scope]').value=rack(current())?'one':'all';
   paint();
 }
 const snap=n=>round(Math.round(n/grid)*grid);
 function fresh(type){
   let n=1;
   while(h.objects.some(o=>o.id==='o'+n||o.rackNo===n||o.label==='R'+M.pad(n)))n++;
   const item=M.item(type,n,0,0);
   if(type==='pillar')item.h=h.heightM;
   return item;
 }
 function place(o){
   const f=foot(o);
   const coords=k=>[grid,0,...h.objects.flatMap(a=>{
     const u=foot(a),end=u[k]+(k==='x'?u.w:u.d);
     return [snap(end+ast(h)),snap(end+grid),snap(u[k])];
   })];
   let best=Infinity,at;
   const xs=new Set(coords('x')),ys=new Set(coords('y'));
   for(const y of ys)for(const x of xs){
     if(x<0||y<0||x+f.w>h.widthM||y+f.d>h.depthM)continue;
     o.x=x;o.y=y;
     let score=0;
     for(const b of h.objects){
       const p=M.pair(o,b);
       if(p?.error){score=Infinity;break}
       if(p?.gap<ast(h))score++;
     }
     if(!score)return;
     if(score<best){best=score;at={x,y}}
   }
   Object.assign(o,at||{x:0,y:0});
 }
 function add(type,point){
   if(!Object.hasOwn(names,type))return;
   if(h.objects.length>=500)return message('Limit 500 obiektów|Maximal 500 Objekte');
   checkpoint();
   const o=fresh(type);
   if(point){o.x=snap(point.x-o.w/2);o.y=snap(point.y-o.d/2)}else place(o);
   h.objects.push(o);pick(o.id);
 }
 function row(copy){
   const src=current(),vertical=rack(src)&&src.rot%180,along=vertical?'y':'x',across=vertical?'x':'y';
   const gap=Math.min(100,Math.max(0,+q('[data-f=gap]').value));
   const count=Math.min(50,Math.max(1,Math.floor(+q('[data-f=count]').value)));
   const items=copy?h.objects.filter(o=>rack(o)&&o.rot%180===src.rot%180&&o[across]===src[across]):Array(count).fill(rack(src)?src:M.item('pallet_rack',1,0,0));
   if(items.length+h.objects.length>500)return message('Limit 500 obiektów|Maximal 500 Objekte');
   checkpoint();
   const template=items[0],start={...template,w:template.w*items.length};
   if(!copy)place(start);
   const offset=Math.max(...items.map(o=>o.d))+gap;
   items.forEach((base,i)=>{
     const n=fresh(base.type),o={...base,id:n.id,rackNo:n.rackNo,label:n.label,aisle:n.aisle};
     if(copy)o[across]=round(base[across]+offset);
     else {o[along]=round(start[along]+i*base.w);o[across]=start[across]}
     h.objects.push(o);if(!i)chosen=o.id;
   });
   pick(chosen);
 }
 function remove(){
   if(!current())return;
   checkpoint();h.objects=h.objects.filter(o=>o.id!==chosen);pick(null);
 }
 async function persist(action){
   if(busy||!editing())return;
   if(action==='reset'&&!confirm(t('Przywrócić halę A–F i usunąć szkic?|Halle A–F wiederherstellen und Entwurf löschen?')))return;
   const base=root;
   busy=true;base.inert=true;
   try{
     state=await api('/'+action,{layout:h,revision:state.revision});
     if(action==='reset'){setHall(state.published);undo=[];redo=[];working=null}
     dirty=false;
     if(root===base&&base.isConnected){
       build();message(({reset:'Przywrócono A–F|A–F wiederhergestellt',save:'Zapisano szkic|Entwurf gespeichert',publish:'Opublikowano w 2D i 3D|In 2D und 3D veröffentlicht'})[action],true);
     }
   }catch(e){message(e.message==='409'?'Układ zmieniono w innym oknie. Odśwież mapę.|Plan wurde geändert. Bitte neu laden.':'Nie zapisano. Sprawdź dane i połączenie.|Nicht gespeichert. Eingaben und Verbindung prüfen.')}
   finally{base.inert=false;busy=false}
 }
 function click(e){
   const b=e.target.closest('button');if(!b||busy)return;
   const {m,hb:id,focus}=b.dataset;
   if(b.dataset.slot)return details(locMap[b.dataset.slot]);
   if(m){mode=m;render();return}
   if(id==='back')return back();
   if(id==='front-rack')return front(current());
   if(focus){
     const f=foot(h.objects.find(o=>o.id===focus));
     pan.x=f.x+(f.w-pan.w)/2;pan.y=f.y+(f.d-pan.d)/2;pick(focus);
     q('.hb-plan').scrollIntoView({block:'nearest'});return;
   }
   if(!id)return;
   if(id.startsWith('preset')){checkpoint();setHall(state.presets[+id.slice(-1)]);working=h;build();return}
   if(id.startsWith('new-'))return add(id.slice(4));
   const o=current();
   switch(id){
     case 'save':case 'publish':case 'reset':return persist(id);
     case 'print':return printLabels();
     case 'empty':checkpoint();h.objects=[];chosen=null;fit();return build();
     case 'row':case 'copy':return row(id==='copy');
     case 'rotate':checkpoint();o.rot=(o.rot+90)%360;return pick(o.id);
     case 'align':{
       checkpoint();
       const key=o.rot%180?'x':'y';
       const candidates=h.objects.filter(a=>a!==o&&a.type===o.type).sort((a,b)=>Math.abs(a[key]-o[key])-Math.abs(b[key]-o[key]));
       o[key]=candidates[0]?.[key]??snap(o[key]);return pick(o.id);
     }
     case 'remove':return remove();
     case 'live':live=!live;return build();
     case 'iso':case 'straight':case 'top':
       Object.assign(camera,{angle:id==='iso'?-.37:0,tilt:id==='top'?Math.PI/2:id==='straight'?.08:.75,panX:0,panY:0});
       return draw3();
     case 'fit':fit();return paint();
     case 'plus':case 'minus':return zoom(id==='plus'?.8:1.25);
     case 'undo':case 'redo':return historyStep(id==='undo');
     case 'upload':if(h.underlay?.locked)return message('Najpierw odblokuj podkład|Zuerst Plan entsperren');return q('#hb-file').click();
     case 'cal':cal=cal?null:[];return paint();
     case 'lock':checkpoint();h.underlay.locked=!h.underlay.locked;return build();
     case 'clear':checkpoint();h.underlay=null;return build();
   }
 }
 function input(e){
   const f=e.target;
   if(f.dataset.slider){
     if(!f.dataset.started){checkpoint();f.dataset.started='1'}
     const key=f.dataset.slider,o=current();
     o[key]=+f.value;q('[data-f='+key+']').value=f.value;
     if(key==='levels')q('[data-f=h]').value=o.h=round(o.levels*o.levelHeightCm/100);
     paint();
   }
   if(f.dataset.f==='opacity'){
     if(!f.dataset.started){checkpoint();f.dataset.started='1'}
     h.underlay.opacity=round(1-f.value/100);f.previousElementSibling.textContent=f.value+'%';paint();
   }
 }
 function change(e){
   const f=e.target,k=f.dataset.f;
   if(f.dataset.slider){delete f.dataset.started;return}
   if(f.id==='hb-file'){const file=f.files[0];f.value='';if(file)upload(file);return}
   if(!k||['count','gap','scope'].includes(k))return;
   if(k==='opacity'){delete f.dataset.started;return}
   if(k==='levelFilter'){levelFilter=f.value;paint();return}
   if(k==='product'){if(q('.hb-front'))back();sel=f.value||null;pick(h.objects.find(matches)?.id);return}
   if(k==='grid'){grid=+f.value;paint();return}
   const target=Object.hasOwn(h,k)?h:current();
   let value=f.value.trim();
   if(f.type==='number'){
     value=round(Math.min(+f.max,Math.max(+f.min,+value)));
     if(f.step==='1')value=Math.round(value);
   }else if(['aisle','hallCode'].includes(k))value=value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10);
   if(value===''||target[k]===value){f.value=target[k];return}
   checkpoint();target[k]=value;f.value=value;
   if(k==='levels'||k==='bays')q('[data-slider='+k+']').value=value;
   if(k==='levels'||k==='levelHeightCm'){
     target.h=round(target.levels*target.levelHeightCm/100);
     q('[data-f=h]').value=target.h;
   }
   if(k==='customAst')q('[data-f=gap]').value=value;
   if(k==='forkliftProfile')return build();
   if(k==='widthM'||k==='depthM')fit();
   paint();
 }
 function readFile(file){
   return new Promise((resolve,reject)=>{
     const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);
   });
 }
 async function upload(file){
   if(file.size>6*1024*1024)return message('Maksymalnie 6 MB|Maximal 6 MB');
   const original=h;
   try{
     let url=await readFile(file),pages=1;
     if(/\.pdf$/i.test(file.name)){
       message('Konwersja PDF…|PDF wird umgewandelt…');
       const result=await api('/pdf',{data:url.split(',')[1]});url=result.dataURL;pages=result.pages;
     }
     if(!/^data:image\/(jpeg|png);base64,/.test(url))throw Error();
     const img=new Image();img.src=url;await img.decode();
     let width=img.naturalWidth,height=img.naturalHeight;
     if(Math.max(width,height)>2600||url.length>9000000){
       const c=document.createElement('canvas'),ratio=Math.min(1,2600/Math.max(width,height));
       c.width=width=Math.max(1,Math.round(width*ratio));c.height=height=Math.max(1,Math.round(height*ratio));
       c.getContext('2d').drawImage(img,0,0,width,height);url=c.toDataURL('image/jpeg',.88);
     }
     if(h!==original||!editing())return;
     checkpoint();h.underlay={width,height,dataURL:url,x:0,y:0,locked:false,opacity:.5,scaleMetersPerPx:Math.min(h.widthM/width,h.depthM/height)};
     build();message(pages>1?t('Wczytano stronę 1 z |Seite 1 geladen von ')+pages:'Wczytano podkład|Grundriss geladen',true);
   }catch{message('Nie można odczytać rzutu. Wybierz JPG lub PNG.|Plan nicht lesbar. JPG oder PNG wählen.')}
 }
 function zoom(factor,center){
   if(mode==='3d')return zoomCamera(1/factor);
   if(pan.w*factor<h.widthM/50||pan.w*factor>(h.widthM+2)*5)return;
   const p=center||{x:pan.x+pan.w/2,y:pan.y+pan.d/2};
   pan.x+=(p.x-pan.x)*(1-factor);pan.y+=(p.y-pan.y)*(1-factor);pan.w*=factor;pan.d*=factor;
   paint();
 }
 function calibrate(p){
   cal.push(p);
   if(cal.length===2){
     const [a,b]=cal,u=h.underlay,len=Math.hypot(b.x-a.x,b.y-a.y);
     cal=null;
     const m=Number((prompt(t('Długość ściany w metrach|Wandlänge in Metern'),String(round(len)))||'').replace(',','.'));
     const ratio=m/len,scale=u.scaleMetersPerPx*ratio;
     if(m>0&&len>.0001&&scale>=.0000001&&scale<=1000){
       checkpoint();u.x=a.x+(u.x-a.x)*ratio;u.y=a.y+(u.y-a.y)*ratio;u.scaleMetersPerPx=scale;
     }
   }
   paint();
 }
 function bindPlan(){
   const svg=q('.hb-plan');
   const xy=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
   svg.onwheel=e=>{e.preventDefault();zoom(e.deltaY>0?1.12:1/1.12,xy(e))};
   svg.ondragover=e=>e.preventDefault();
   svg.ondrop=e=>{e.preventDefault();if(editing())add(e.dataTransfer.getData('text/plain').slice(4),xy(e))};
   svg.onpointerdown=e=>{
     const p=xy(e);
     if(cal)return calibrate(p);
     const id=e.target.closest('[data-obj]')?.dataset.obj;
     hideHint();if(id&&editing())pick(id);
     const target=editing()&&id?current():editing()&&e.target.matches('image')&&!h.underlay.locked?h.underlay:pan;
     drag={id,target,x:target.x,y:target.y,px:e.clientX,py:e.clientY,ratio:1/svg.getScreenCTM().a};
     svg.setPointerCapture(e.pointerId);
   };
   svg.onpointermove=e=>{
     if(!drag)return;
     const {target,x,y,px,py,ratio}=drag,dx=e.clientX-px,dy=e.clientY-py;
     if(!drag.started&&Math.hypot(dx,dy)<3)return;
     hideHint();
     if(target===pan){pan.x=x-dx*ratio;pan.y=y-dy*ratio}
     else{
       if(!drag.started)checkpoint();
       target.x=snap(x+dx*ratio);target.y=snap(y+dy*ratio);
       if(target===current())for(const k of ['x','y'])q('[data-f='+k+']').value=target[k];
     }
     drag.started=true;paint();
   };
   svg.onpointerup=e=>{
     const action=drag;drag=null;
     if(!editing()&&action?.id&&!action.started){
       const o=h.objects.find(x=>x.id===action.id);
       if(rack(o))front(o,e);else pick(o.id);
     }
   };
   svg.onlostpointercapture=svg.onpointercancel=()=>{drag=null};
 }
 function drawPlan(a){
   const svg=q('.hb-plan'),u=h.underlay,W=h.widthM,D=h.depthM;
   svg.setAttribute('viewBox',[pan.x,pan.y,pan.w,pan.d].join(' '));
   if(!editing())return overview(svg);
   const unit=pan.w/Math.max(320,svg.clientWidth),font=unit*12;
   const line=(x,y,x2,y2,c='var(--ln2)',w=1)=>`<path d="M${x} ${y} L${x2} ${y2}" stroke="${c}" stroke-width="${w*unit}"/>`;
   const text=(x,y,str,c='var(--tx)',size=font)=>`<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="${c}">${E(str)}</text>`;
   let out=`<defs><pattern id="hb-grid" patternUnits="userSpaceOnUse" width="${grid}" height="${grid}"><path d="M0 ${grid}V0H${grid}" stroke="var(--ln2)" fill="none" stroke-width="${unit}"/></pattern></defs>
   <rect width="${W}" height="${D}" fill="var(--surface)" stroke="var(--mut)" stroke-width="${unit*2}"/>`;
   if(u&&editing())out+=`<image href="${u.dataURL}" x="${u.x}" y="${u.y}" width="${u.width*u.scaleMetersPerPx}" height="${u.height*u.scaleMetersPerPx}" opacity="${u.opacity}"/>`;
   out+=`<rect width="${W}" height="${D}" fill="url(#hb-grid)" pointer-events="none"/>`;
   const tick=[.1,.5,1,2,5,10,20,50,100].find(i=>i>unit*35)||100;
   for(let x=0;x<=W;x+=tick)out+=text(x,-font,round(x)+'m','var(--mut)',font*.8);
   for(let y=tick;y<=D;y+=tick)out+=text(-font,y,round(y),'var(--mut)',font*.8);
   for(const g of a.gaps){
     const {x,y,gap,vx}=g,dx=vx?gap:0,dy=vx?0:gap,c=gap<ast(h)?'var(--or)':'var(--mut)';
     out+=line(x,y,x+dx,y+dy,c)+text(x+dx/2+(!vx?font:0),y+dy/2-(vx?font*.7:0),fmt(gap),c,font*.8);
   }
   const bad=new Set(a.errors.flatMap(e=>[e.a,e.b]));
   for(const o of h.objects){
     const {x,y,w,d}=foot(o),hit=matches(o);
     const entries=stock(o);
     const color=bad.has(o)?'#c12e39':hit?'#a95b00':colors[o.type];
     out+=`<g data-obj="${o.id}" transform="translate(${x+w/2} ${y+d/2}) rotate(${o.rot}) translate(${-o.w/2} ${-o.d/2})"><title>${E(o.label+' · '+t(names[o.type]))}</title>
      <rect width="${o.w}" height="${o.d}" rx="${unit*3}" fill="${color}" stroke="${chosen===o.id?'var(--tx)':color}" stroke-width="${unit*(chosen===o.id?3:1)}"/>`;
     if(rack(o))for(let b=1;b<=o.bays;b++){
       const x=b*o.w/o.bays;
       if(b<o.bays)out+=line(x,0,x,o.d,'#bfdbeb');
     }
     const label=o.label+(rack(o)?' · '+o.bays+'×'+o.levels:o.type==='floor_zone'?' · '+t(roles[o.zoneRole]||roles.in):'');
     out+=text(o.w/2,o.d/2,label,'white',Math.min(font,o.d*.72,o.w*1.6/label.length));
     if(o.id===chosen&&editing())for(const X of [0,o.w])for(const Y of [0,o.d])out+=`<circle cx="${X}" cy="${Y}" r="${unit*3}" fill="white" stroke="var(--tx)" stroke-width="${unit}"/>`;
     out+='</g>';
   }
   if(cal?.length)out+=`<circle cx="${cal[0].x}" cy="${cal[0].y}" r="${unit*5}" fill="var(--rd)"/>`;
   svg.innerHTML=out;
 }


 // Existing A-01-1 locations and generated location codes share the same product index.
 function stock(o){
   if(!rack(o)||editing())return [];
   const result=[];
   for(let b=1;b<=o.bays;b++)for(let p=1;p<=o.levels;p++)for(let s=1;s<=o.slotsPerBay;s++){
     const a=address(h,o,b,p,s);
     const legacy=code(o.label.toUpperCase(),b,p);
     const entry=locMap[a]||locMap[a+':'+check2(a)]||(s===1&&locMap[legacy]);
     if(entry)result.push({...entry,b,pIndex:p,a,slot:s});
   }
   return result;
 }
 function matches(o){return !!sel&&!editing()&&stock(o).some(v=>v.p.sku===sel)}
 let levelFilter='all';
 function productPicker(){
   return `<select id="msel" data-f="product" aria-label="${t('Produkt|Produkt')}"><option value="">${t('Wybierz produkt…|Produkt auswählen…')}</option>${prods.filter(p=>p.locs.some(l=>l.qty)).map(p=>`<option value="${E(p.sku)}" ${p.sku===sel?'selected':''}>${E(p.name)}</option>`).join('')}</select><button data-act="fork">${t('Wyślij wózek widłowy|Stapler schicken')}</button>`;
 }
 function contents(o){
   if(!o)return title(sel?'Brak na planie|Nicht im Plan':'Wybierz regał|Regal wählen')+
     `<p>${t('Najedź na karton, aby sprawdzić towar. Kliknij, aby zobaczyć sprzedaż i ruchy.|Karton für Produktinfos ansteuern. Für Verkäufe und Bewegungen anklicken.')}</p>`+extraStock();
   const entries=stock(o);
   const p=+levelFilter;
   const byLevel=entries.filter(item=>!p||item.pIndex===p);
   const levels=rack(o)?Object.fromEntries(Array.from({length:o.levels},(_,i)=>[i+1,String(i+1)+(i+1>=o.udtFromLevel?' · UDT':'')])):{};
   const locations=p&&rack(o)?Array.from({length:o.bays*o.slotsPerBay},(_,i)=>{
     const a=address(h,o,1+Math.floor(i/o.slotsPerBay),p,i%o.slotsPerBay+1);
     return `<code>${E(a)}:${check2(a)} · ${byLevel.some(v=>v.a===a)?t('zajęte|belegt'):t('wolne|frei')}</code>`;
   }).join(''):'';
   return title(names[o.type])+`<b>${E(o.label)}</b><p>${o.w} × ${o.d} × ${o.h} m</p>`+
    (rack(o)?`<p>${o.bays} × ${o.levels} · ${t('Zajęte|Belegt')} ${entries.length}/${o.bays*o.levels*o.slotsPerBay}</p>
     <small>${o.maxLoadKg} kg · ${t('UDT od|UDT ab')} ${o.udtFromLevel}</small>`+
     btn('front-rack','Otwórz półki regału','class="primary"')+select('levelFilter','Piętro|Ebene',levelFilter,{all:'Wszystkie|Alle',...levels})+
     (locations?`<div class="hb-address">${locations}</div>`:'')+
     byLevel.map(stockButton).join('')+extraStock(o):'');
 }
 // Locations outside a shortened rack stay accessible without fabricating a bay.
 function outside(o){
   const onPlan=new Set(h.objects.flatMap(stock).map(v=>v.l.loc));
   return Object.values(locMap).filter(v=>!onPlan.has(v.l.loc)&&(!o||v.l.loc.startsWith(o.label.toUpperCase()+'-')));
 }
 function stockButton(v){
   return `<button type="button" class="hb-stock" data-slot="${E(v.l.loc)}" aria-pressed="${sel===v.p.sku}"><code>${E(v.l.loc)}</code> ${E(v.p.name)} × ${v.l.qty}</button>`;
 }
 function extraStock(o){
   const items=outside(o);
   return items.length?`<div class="hb-extra"><b>${t('Adresy poza planem|Adressen außerhalb des Plans')} · ${items.length} · ${countText(sum(items))}</b>${items.map(stockButton).join('')}</div>`:'';
 }
 const units=()=>tr('szt.','Stk.');
 const countText=n=>fmt(Number(n))+' '+units();
 const sum=entries=>entries.reduce((s,v)=>s+Number(v.l.qty),0);
 const reorder=p=>window.WMS_REORDER?.getItem(p.sku);
 function availability(p){
   const status=reorder(p)?.status||(p.qty<=p.min?'order_soon':'ok');
   const labels={critical:'Pilne zamówienie|Dringend bestellen',order_now:'Zamów dziś|Heute bestellen',order_soon:'Niski zapas|Niedriger Bestand',in_transit:'W drodze|Unterwegs',overstock:'Nadwyżka|Überbestand',ok:'Dostępny|Verfügbar'};
   return `<span class="hb-state ${E(status)}">${t(labels[status]||labels.ok)}</span>`;
 }
 function thumb(p){
   const src=wmsDisplayPhoto(p);
   return `<span class="hb-thumb"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 9 16 3 29 9V23L16 29 3 23Z M3 9 16 15 29 9 M16 15V29 M10 6 23 12V18"/></svg>${src?`<img src="${E(src)}" alt="" referrerpolicy="no-referrer">`:''}</span>`;
 }
 let hintBox,hintKey;
 function hideHint(){
   hintBox?.remove();hintBox=null;hintKey=null;
 }
 function hintAt(e,key,html){
   if(!hintBox){
     hintBox=document.createElement('div');hintBox.className='hb-tip';hintBox.setAttribute('role','tooltip');
     hintBox.translate=false;document.body.append(hintBox);
   }
   if(key!==hintKey){hintBox.innerHTML=html;hintKey=key}
   const w=hintBox.offsetWidth,d=hintBox.offsetHeight;
   hintBox.style.left=Math.max(6,e.clientX+w+18<innerWidth?e.clientX+15:e.clientX-w-15)+'px';
   hintBox.style.top=Math.max(6,e.clientY+d+18<innerHeight?e.clientY+15:e.clientY-d-15)+'px';
 }
 function productHint(e,{p,l}){
   hintAt(e,l.loc,`${thumb(p)}<div><b>${E(p.name)}</b><small>${E(p.sku)} · ${E(l.loc)}</small>
    <strong>${countText(l.qty)}</strong> · ${t('łącznie|gesamt')} ${countText(p.qty)}${availability(p)}</div>`);
 }
 document.addEventListener('error',e=>{if(e.target.matches?.('.hb-thumb img'))e.target.remove()},true);
 addEventListener('blur',hideHint);addEventListener('scroll',hideHint,true);
 function hoverMap(e){
   if(drag||editing()||e.target.tagName==='CANVAS')return;
   const slot=e.target.closest('[data-slot]')?.dataset.slot;
   if(slot&&locMap[slot])return productHint(e,locMap[slot]);
   const col=e.target.closest('[data-bay]');
   if(!col)return hideHint();
   const o=h.objects.find(x=>x.id===col.closest('[data-obj]').dataset.obj),b=+col.dataset.bay;
   const list=stock(o).filter(x=>x.b===b);
   hintAt(e,o.id+'/'+b,`<div><b>${E(o.label)} · ${t('Kolumna|Spalte')} ${b}</b>
    <small>${t('Zajęte|Belegt')} ${list.length}/${o.levels*o.slotsPerBay} · ${countText(sum(list))}</small>
    ${list.slice(0,4).map(v=>`<div>${E(v.p.name)} × ${v.l.qty}</div>`).join('')}</div>`);
 }
 const dateText=value=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleString(tr('pl-PL','de-DE'),{dateStyle:'short',timeStyle:'short'}):'';
 function orderHistory(p,r){
   const rows=orders.filter(o=>o.items?.some(i=>i.sku===p.sku)).sort((a,b)=>
     (Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0)||String(b.time||'').localeCompare(String(a.time||'')));
   const statuses={new:'Nowe|Neu',pack:'Pakowanie|Verpackung',sent:'Wysłane|Versandt',cancelled:'Anulowane|Storniert',done:'Zakończone|Abgeschlossen'};
   if(!rows.length){
     const daily=r?.dEff,week=p.weekly?.at(-1);
     return `<p>${t('Brak zamówień w bieżącym zestawieniu.|Keine Bestellungen in dieser Übersicht.')}</p>`+
       (Number.isFinite(week)&&Number.isFinite(p.out30)?`<p>${t('Wydania WMS|Warenausgänge')} · 7 ${t('dni|Tage')} · ${countText(week)} / 30 ${t('dni|Tage')} · ${countText(p.out30)}</p>`:'')+
       (Number.isFinite(daily)?`<p>${t('Szacunek z Domawiania|Schätzung der Nachbestellung')} · 7 ${t('dni|Tage')} ≈ ${countText(Math.round(7*daily))} · 30 ${t('dni|Tage')} ≈ ${countText(Math.round(30*daily))}</p>`:'');
   }
   return rows.slice(0,6).map(o=>{
     const qty=o.items.reduce((n,i)=>n+(i.sku===p.sku?Number(i.qty):0),0);
     return `<div class="hb-entry"><div><b>${E(o.id)}</b> · ${E(o.storeName||o.ch||'WMS')}<small>${E(dateText(o.createdAt)||o.time||'')} · ${E(o.cust)}</small></div>
      <div><b>${countText(qty)}</b><small>${E(statuses[o.status]?t(statuses[o.status]):o.status)}</small></div></div>`;
   }).join('');
 }
 async function movementHistory(el,p){
   const local=moves.filter(m=>m.txt.includes(p.sku)||m.txt.includes(p.name));
   const renderRows=rows=>rows.slice(0,6).map(([time,text,n])=>`<div class="hb-entry"><div>${E(text)}<small>${E(time)}</small></div><b>${E(n)}</b></div>`).join('');
   const pending=local.map(m=>[m.t,m.type+' · '+m.txt,m.d]);
   el.innerHTML=renderRows(pending)||'…';
   try{
     const response=await Promise.all([...new Set([p.sku,p.name])].map(async term=>{
       const res=await fetch('/api/ops/audit?q='+encodeURIComponent(term),{cache:'no-store'});
       if(!res.ok)throw Error();
       return (await res.json()).timeline;
     }));
     const events=[...new Map(response.flat().filter(ev=>{
       const text=String(ev.title||'').toLowerCase();
       return ev.entityId===p.sku||text.includes(p.name.toLowerCase())||text.split(/[^\w-]/).includes(p.sku.toLowerCase());
     }).map(ev=>[ev.id||ev.ts+ev.title,ev])).values()].sort((a,b)=>Date.parse(b.ts)-Date.parse(a.ts));
     const rows=events.map(ev=>[dateText(ev.ts),[ev.title,ev.fromLoc,ev.toLoc].filter(Boolean).join(' · '),ev.qtyDelta??ev.qty??'']);
     el.innerHTML=renderRows([...pending.filter((_,i)=>!events.some(ev=>ev.title?.includes(local[i].txt))),...rows])||t('Brak zarejestrowanych ruchów.|Keine Bewegungen erfasst.');
   }catch{el.innerHTML=renderRows(pending)+t('Historia operacji niedostępna.|Bewegungsverlauf nicht verfügbar.')}
 }
 function details(v){
   if(!v)return;
   hideHint();
   const {p,l}=v,r=reorder(p),dlg=document.createElement('dialog');
   dlg.className='hb-detail';dlg.translate=false;
   const currency=new Intl.NumberFormat(tr('pl-PL','de-DE'),{style:'currency',currency:'PLN'});
   dlg.innerHTML=`<div class="hb-details-head"><b>${t('Szczegóły produktu i ostatnie sprzedaże')}</b><button data-do="close" aria-label="${t('Zamknij|Schließen')}">×</button></div>
    <div class="hb-product">${thumb(p)}<div><h2>${E(p.name)}</h2>${availability(p)}
     <p>${E(p.sku)} · EAN ${E(p.eans?.[0]?.code||p.ean||'–')}</p><p>${E(p.cat)} · ${p.price!=null?currency.format(p.price):'–'}</p></div></div>
    <div class="hb-counts">${[[l.loc,countText(l.qty)],[t('Cały magazyn|Gesamtbestand'),countText(p.qty)],[t('Pokrycie|Reichweite'),r?.daysOfCover!=null?(r.daysOfCover>=180?'>180':fmt(r.daysOfCover))+' '+t('dni|Tage'):'–']].map(([label,num])=>`<div>${E(label)}<b>${E(num)}</b></div>`).join('')}</div>
    <h3>${t('Ostatnie sprzedaże i ruchy')}</h3>${orderHistory(p,r)}
    <h4>${t('Ruchy magazynowe|Lagerbewegungen')}</h4><div class="hb-audit"></div>
    <footer><button data-do="edit">${t('Edytuj produkt|Produkt bearbeiten')}</button><button data-do="move">${t('Przesuń z półki')}</button><button data-do="reorder">${t('Zobacz w Domawianiu')}</button></footer>`;
   document.body.append(dlg);dlg.showModal();
   dlg.onclose=()=>dlg.remove();
   dlg.onclick=e=>{
     const action=e.target.closest('button')?.dataset.do;
     if(!action&&e.target!==dlg)return;
     if(!action){const b=dlg.getBoundingClientRect();if(e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom)return}
     dlg.close();
     if(action==='edit')wmsOpenEditProductModal(p.sku);
     if(action==='move')moveDialog(p.sku,false,l.loc);
     if(action==='reorder')window.WMS_REORDER.openAnalysis(p.sku);
   };
   movementHistory(dlg.querySelector('.hb-audit'),p);
 }
 function front(o,origin){
   if(!rack(o)||editing())return;
   hideHint();pick(o.id);
   const layout=q('.hb-layout'),entries=stock(o),racks=h.objects.filter(rack),i=racks.indexOf(o);
   const panel=q('.hb-front')||document.createElement('section');
   panel.className='hb-front';layout.before(panel);
   const rect=layout.getBoundingClientRect();
   if(origin&&rect.width)panel.style.transformOrigin=`${origin.clientX-rect.x}px ${origin.clientY-rect.y}px`;
   const cells=[];
   for(let p=o.levels;p>0;p--){
     cells.push(`<div class="hb-floor">${t('Piętro|Ebene')} ${p}${p>=o.udtFromLevel?'<b>UDT</b>':''}</div>`);
     for(let b=1;b<=o.bays;b++){
       cells.push(`<div class="hb-bin ${p>=o.udtFromLevel?'hb-udt':''}">`);
       for(let s=1;s<=o.slotsPerBay;s++){
         const v=entries.find(x=>x.b===b&&x.pIndex===p&&x.slot===s),a=address(h,o,b,p,s);
         if(!v){
           const label=/^[A-F]$/i.test(o.label)&&b<=6&&p<=3&&s===1?code(o.label.toUpperCase(),b,p):a+':'+check2(a);
           cells.push(`<div class="hb-vacant">${t('Wolne|Frei')}<small>${E(label)}</small></div>`);
         }else{
           const n=v.l.qty>50?3:v.l.qty>10?2:1;
           cells.push(`<button class="hb-box ${sel===v.p.sku?'is-selected':''}" data-slot="${E(v.l.loc)}" aria-label="${E(v.p.name+' '+v.l.loc)}">
            <span class="hb-crates">${'<i></i>'.repeat(n-1)}<strong>${E(v.p.sku)}<b>${countText(v.l.qty)}</b></strong></span><code>${E(v.l.loc)}</code></button>`);
         }
       }
       cells.push('</div>');
     }
   }
   cells.push('<span></span>');
   for(let b=1;b<=o.bays;b++)cells.push(`<div class="hb-col">${t('Kol.|Sp.')} ${b}</div>`);
   panel.innerHTML=`<div class="hb-line">${btn('back','← Wróć do całej hali')}${btn('prev','‹ Poprzedni|‹ Zurück')}${btn('next','Następny ›|Weiter ›')}</div>
    <h2>${t('Regał|Regal')} ${E(o.label)} · ${o.bays} × ${o.levels} · ${countText(sum(entries))}</h2>
    <small>${t('Kolumny × piętra|Spalten × Ebenen')} · ${o.udtFromLevel<=o.levels?t('UDT od piętra|UDT ab Ebene')+' '+o.udtFromLevel:t('Bez poziomów UDT|Keine UDT-Ebenen')}</small>
    <div class="hb-rack-scroll"><div class="hb-rack-grid" style="grid-template-columns:74px repeat(${o.bays},minmax(${o.slotsPerBay*112}px,1fr))">${cells.join('')}</div></div>${extraStock(o)}`;
   layout.hidden=true;
   for(const [id,n] of [['prev',-1],['next',1]])q('[data-hb='+id+']').onclick=()=>front(racks[(i+n+racks.length)%racks.length]);
 }
 function back(){
   hideHint();q('.hb-front')?.remove();q('.hb-layout').hidden=false;paint();
 }
 addEventListener('keydown',e=>{
   if(e.key==='Escape'&&cur==='map'&&root?.isConnected&&q('.hb-front')&&!document.querySelector('dialog[open],#modal.on')){
     e.stopImmediatePropagation();back();
   }
 },true);

 function overview(svg){
   const {widthM:W,depthM:D}=h;
   const unit=Math.max(pan.w/Math.max(1,svg.clientWidth),pan.d/Math.max(1,svg.clientHeight));
   const rect=(x,y,w,d,fill,stroke='none',rx=.06)=>`<rect x="${x}" y="${y}" width="${w}" height="${d}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${unit*1.25}"/>`;
   const text=(x,y,s,size=12*unit,color='var(--tx)')=>`<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="${color}">${E(s)}</text>`;
   const carton=(x,y,w,d,active)=>rect(x,y,w,d,active?'#ffcd42':'#da9751','#955a24',.03)+rect(x+w*.39,y,w*.22,d,'#ffdea6','none',0);
   let out=`<defs><pattern id="hb-floor-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M0 1V0H1" stroke="var(--ln)" fill="none" stroke-width="${unit*1.3}"/></pattern></defs>`;
   out+=rect(0,0,W,D,'var(--surface)','var(--ln2)',.22)+rect(0,0,W,D,'url(#hb-floor-grid)');
   for(const o of h.objects){
     const f=foot(o),w=o.w,d=o.d,items=stock(o),hit=matches(o);
     out+=`<g data-obj="${o.id}" transform="translate(${f.x+f.w/2} ${f.y+f.d/2}) rotate(${o.rot}) translate(${-w/2} ${-d/2})">`;
     if(rack(o)){
       const bay=w/o.bays,total=o.levels*o.slotsPerBay;
       const name=o.label+' · '+items.length+'/'+(o.bays*total);
       const labelSize=Math.min(unit*13,w*1.65/name.length,.48);
       out+=rect(0,0,w,d,hit?'#facc15':'#425d75',o.id===chosen?'var(--ac)':'none',.09);
       for(let b=1;b<=o.bays;b++){
         const x=(b-1)*bay,entries=items.filter(v=>v.b===b),active=entries.some(v=>v.p.sku===sel);
         out+=`<g data-bay="${b}">`+rect(x+bay*.05,d*.09,bay*.9,d*.82,active?'#ffef9f':'var(--surface2)');
         if(entries.length){
           const n=Math.min(3,entries.length);
           for(let j=0;j<n;j++)out+=carton(x+bay*(.13+j*.75/n),d*.2,bay*.68/n,d*.45,active);
           out+=rect(x+.08*bay,.76*d,.84*bay*entries.length/total,.12*d,entries.length===total?'#198963':'#5499dc');
         }else out+=rect(x+.36*bay,.43*d,.28*bay,.09*d,'var(--ln2)');
         out+='</g>';
       }
       const y=f.y<labelSize*1.5?d+labelSize*.72:-labelSize*.72;
       out+=text(w/2,y,name,labelSize);
     }else if(o.type==='dock'){
       out+=rect(0,0,w,d,'#3f5466')+rect(.06*w,.18*d,.88*w,.7*d,'#8096a6');
       for(let i=1;i<4;i++)out+=rect(.06*w,i*.2*d,.88*w,.04*d,'#d7e5ef');
       out+=text(w*.5,d*.48,o.label+' ↓',Math.min(d*.64,unit*14),'white');
     }else if(o.type==='pack_table'){
       out+=rect(0,0,w,d,'#406575')+rect(w*.04,d*.1,w*.92,d*.8,'#d2dee6')+carton(.09*w,.25*d,w*.3,d*.5)+text(.68*w,.5*d,o.label,Math.min(w*.17,unit*10),'#173348');
     }else if(o.type==='floor_zone'||o.type==='quarantine'){
       out+=`<g stroke-dasharray=".22 .12">${rect(0,0,w,d,'var(--surface2)',colors[o.type],.12)}</g>`+text(w/2,d*.4,o.label)+text(w/2,d*.63,o.type==='floor_zone'?t(roles[o.zoneRole]):t(names[o.type]),Math.min(unit*12,w*.105));
     }else out+=rect(0,0,w,d,colors[o.type]);
     out+='</g>';
   }
   svg.innerHTML=out;
 }
 let hoverSlot=null,frame=0;
 function schedule(){
   if(frame)return;
   frame=requestAnimationFrame(()=>{frame=0;if(root?.isConnected&&cur==='map')draw3()});
 }
 function zoomCamera(ratio){
   const cam=camera;
   cam.target=Math.min(2.8,Math.max(.55,(cam.target??cam.zoom)*ratio));
   if(cam.zooming)return;
   cam.zooming=true;
   function step(){
     if(cam!==camera||cur!=='map'||!root?.isConnected)return;
     const delta=cam.target-cam.zoom;
     if(Math.abs(delta)<.002||matchMedia('(prefers-reduced-motion: reduce)').matches){
       cam.zoom=cam.target;cam.zooming=false;
     }else{cam.zoom+=delta*.27;requestAnimationFrame(step)}
     draw3();
   }
   step();
 }
 function bindCamera(){
   const c=q('canvas');
   let start;
   function hit(e){
     const r=c.getBoundingClientRect(),ctx=c.getContext('2d');
     const x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;
     const inside=([path,id,v,box])=>(!box||x>=box[0]&&y>=box[1]&&x<=box[2]&&y<=box[3])&&ctx.isPointInPath(path,x,y);
     return c.hits?.findLast(inside) || c.frames?.findLast(inside);
   }
   function clear(){
     hideHint();c.style.cursor='grab';
     if(hoverSlot){hoverSlot=null;schedule()}
   }
   c.oncontextmenu=e=>e.preventDefault();
   c.onpointerdown=e=>{
     if(e.button!==0&&e.button!==2)return;
     start={...camera,x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey};
     clear();c.style.cursor='grabbing';c.setPointerCapture(e.pointerId);
   };
   c.onpointermove=e=>{
     if(!start){
       const found=hit(e),v=found?.[2],id=found?.[1];
       if(!id)return clear();
       c.style.cursor='pointer';
       if(hoverSlot!==v?.l.loc){hoverSlot=v?.l.loc;schedule()}
       if(v)return productHint(e,v);
       const o=h.objects.find(x=>x.id===id);
       if(o)hintAt(e,'obj-'+id,`<div><b>${t(names[o.type])} ${E(o.label)}</b>${rack(o)?`<small>${o.bays} × ${o.levels} · ${t('Zajęte|Belegt')} ${stock(o).length}/${o.levels*o.bays*o.slotsPerBay}${o.udtFromLevel<=o.levels?' · UDT '+o.udtFromLevel+'+':''}</small>`:''}</div>`);
       return;
     }
     const dx=e.clientX-start.x,dy=e.clientY-start.y;
     if(start.pan){camera.panX=start.panX+dx;camera.panY=start.panY+dy}
     else{
       camera.angle=start.angle+dx*.009;
       if(dy)camera.tilt=Math.min(Math.PI*.4,Math.max(Math.PI*.1,start.tilt+dy*.006));
     }
     schedule();
   };
   c.onpointerup=e=>{
     if(start&&!start.pan&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<4){
       const found=hit(e);
       if(found?.[2])details(found[2]);
       else if(found)pick(found[1]);
     }
     start=null;clear();
   };
   c.onpointerleave=clear;
   c.onpointercancel=c.onlostpointercapture=()=>{start=null;clear()};
   c.onwheel=e=>{e.preventDefault();clear();zoomCamera(Math.exp(-Math.max(-300,Math.min(300,e.deltaY))*.0018))};
   observer.observe(c);
 }
 function draw3(){
   const c=q('canvas');if(!c||!c.clientWidth)return;
   const w=c.clientWidth,d=c.clientHeight,res=Math.min(devicePixelRatio,2);
   if(c.width!==Math.round(w*res)||c.height!==Math.round(d*res)){
     c.width=Math.round(w*res);c.height=Math.round(d*res);
   }
   c.hits=[];c.frames=[];
   const ctx=c.getContext('2d');ctx.setTransform(res,0,0,res,0,0);ctx.clearRect(0,0,w,d);
   const W=h.widthM,D=h.depthM,H=Math.max(1,...h.objects.map(o=>o.h));
   const cos=Math.cos(camera.angle),sin=Math.sin(camera.angle),elev=Math.sin(camera.tilt),up=Math.cos(camera.tilt);
   // Fit once per viewport. Neither rotation nor pitch changes the radius.
   if(camera.w!==w||camera.d!==d){
     const diagonal=Math.hypot(W,D);
     Object.assign(camera,{w,d,cx:W/2,cy:D/2,cz:H/2,baseScale:.94*Math.min(w/diagonal,d/(diagonal*.74+H*.75))});
   }
   const scale=camera.baseScale*camera.zoom;
   c.dataset.scale=String(scale);c.dataset.yaw=String(camera.angle);
   const depth=(x,y)=>sin*x+cos*y;
   const project=(x,y,z=0)=>[w/2+camera.panX+((x-camera.cx)*cos-(y-camera.cy)*sin)*scale,d/2+camera.panY+(depth(x-camera.cx,y-camera.cy)*elev-(z-camera.cz)*up)*scale];
   const style=getComputedStyle(root);
   function poly(points,color,stroke,id,v){
     const path=new Path2D();points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();
     ctx.fillStyle=color;ctx.fill(path);
     if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.85;ctx.stroke(path)}
     if(id){
       const xs=points.map(a=>a[0]*res),ys=points.map(a=>a[1]*res);
       c.hits.push([path,id,v,[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]]);
     }
   }
   poly([[0,0],[W,0],[W,D],[0,D]].map(([x,y])=>project(x,y)),document.documentElement.dataset.theme==='dark'?'#24313e':'#e4e9ec',style.getPropertyValue('--mut'));
   ctx.lineWidth=.55;ctx.strokeStyle=document.documentElement.dataset.theme==='dark'?'#3b4958':'#cbd4db';
   for(let i=1;i<Math.max(W,D);i++){
     ctx.beginPath();
     if(i<W){ctx.moveTo(...project(i,0));ctx.lineTo(...project(i,D))}
     if(i<D){ctx.moveTo(...project(0,i));ctx.lineTo(...project(W,i))}
     ctx.stroke();
   }
   const labels=[];
   const objects=h.objects.map(o=>({o,...foot(o)})).sort((a,b)=>depth(a.x+a.w/2,a.y+a.d/2)-depth(b.x+b.w/2,b.y+b.d/2));
   for(const {o,x,y,w:L,d:B} of objects){
     const tilt=o.rot*Math.PI/180,cs=Math.cos(tilt),sn=Math.sin(tilt);
     const point=(a,b,z)=>project(x+L/2+(a-o.w/2)*cs-(b-o.d/2)*sn,y+B/2+(a-o.w/2)*sn+(b-o.d/2)*cs,z);
     const color=matches(o)?'#ffb018':o.id===chosen?'#378af4':colors[o.type];
     const line=(a,b,col,size=1)=>{ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineWidth=size;ctx.strokeStyle=col;ctx.stroke()};
     ctx.save();ctx.shadowBlur=8;ctx.shadowColor='#17263850';
     poly([[0,0],[o.w,0],[o.w,o.d],[0,o.d]].map(([a,b])=>point(a+.06,b+.09,0)),'#12253a25');
     ctx.restore();
     function block(a,b,z,l,r,height,col,v,deck=false){
       const highlight=v&&v.l.loc===hoverSlot;
       if(highlight)col='#ffd05a';
       const corners=[[a,b],[a+l,b],[a+l,b+r],[a,b+r]],base=corners.map(v=>point(...v,z)),top=corners.map(v=>point(...v,z+height));
       for(let i=0;i<4;i++){
         const j=(i+1)%4;
         if(base[i][0]<base[j][0])continue;
         const face=[base[i],base[j],top[j],top[i]];
         poly(face,col,highlight?'#ffbf16':null,o.id,v);poly(face,i%2?'#0004':'#0002',null);
       }
       poly(top,deck?(document.documentElement.dataset.theme==='dark'?'#62778b':'#b2c3cb'):col,highlight?'#ffe386':v?'#956331':deck?'#607786':'#283e55',o.id,v);
       if(v){
         const strip=[.39,.61];
         poly([point(a+l*strip[0],b,z+height),point(a+l*strip[1],b,z+height),point(a+l*strip[1],b+r,z+height),point(a+l*strip[0],b+r,z+height)],'#ffe1aa');
         const side=depth(-sn,cs)>0?b+r:b;
         poly([point(a+.39*l,side,z+height),point(a+.61*l,side,z+height),point(a+.61*l,side,z+height*.48),point(a+.39*l,side,z+height*.48)],'#f8d49b');
       }
     }
     if(rack(o)){
       // Through an empty bay, prefer a visible product on the rack behind it.
       const frame=new Path2D();
       for(const y0 of [0,o.d]){
         frame.moveTo(...point(0,y0,0));frame.lineTo(...point(o.w,y0,0));
         frame.lineTo(...point(o.w,y0,o.h));frame.lineTo(...point(0,y0,o.h));frame.closePath();
       }
       c.frames.push([frame,o.id]);
       const items=stock(o),pitch=o.levelHeightCm/100;
       const order=Array.from({length:o.bays},(_,i)=>i);
       if(depth(cs,sn)<0)order.reverse();
       const bay=o.w/o.bays;
       for(const i of order){
         const a=i*bay;
         for(const b of [0,o.d])for(const x0 of [a,a+bay])line(point(x0,b,0),point(x0,b,o.h),color,Math.max(1.3,scale*.066));
         for(let p=1;p<=o.levels;p++){
           const z=(p-1)*pitch,beam=p>=o.udtFromLevel?'#ef8b28':color;
           block(a,0,z,bay,o.d,Math.min(.1,pitch*.2),beam,null,true);
           const edge=depth(-sn,cs)>0?o.d:0;
           line(point(a,edge,z),point(a+bay,edge,z),beam,Math.max(1.6,scale*.105));
           const slots=items.filter(v=>v.b===i+1&&v.pIndex===p);
           if(depth(cs,sn)<0)slots.reverse();
           for(const v of slots){
             const size=bay/o.slotsPerBay,tier=v.l.qty>50?2:v.l.qty>10?1:0;
             const shade=v.p.sku===sel?'#ffd044':['#f3c688','#e5a65f','#d8934a'][tier];
             block(a+size*(v.slot-1+.085),.09*o.d,z+Math.min(.1,pitch*.2),size*.83,o.d*.82,pitch*(.48+tier*.12),shade,v);
           }
         }
         const near=depth(-sn,cs)>0?o.d:0;
         for(const post of [a,a+bay])line(point(post,near,0),point(post,near,o.h),color,Math.max(1.3,scale*.066));
         for(const b of [0,o.d])line(point(a,b,o.h),point(a+bay,b,o.h),color,1.7);
       }
     }else if(o.type==='pack_table'){
       for(const a of [0,o.w*.92])for(const b of [0,o.d*.9])block(a,b,0,o.w*.08,o.d*.1,o.h*.9,color);
       block(0,0,o.h*.9,o.w,o.d,o.h*.1,'#93b7c5');
       block(.11*o.w,.22*o.d,o.h,.31*o.w,.56*o.d,.42,'#e2ab6b');
       block(.55*o.w,.32*o.d,o.h,.25*o.w,.43*o.d,.29,'#fad093');
     }else if(o.type==='dock'){
       const z=.14,th=o.d*.12;
       block(0,0,0,o.w,o.d,z,'#889cac');
       block(0,o.d*.84,z,o.w,th,o.h-z,'#9bafbf');
       for(let j=1;j<=6;j++)line(point(0,o.d*.84,j*o.h/7),point(o.w,o.d*.84,j*o.h/7),'#526c83',1);
       for(const ax of [0,o.w*.92]){
         block(ax,o.d*.75,z,o.w*.08,o.d*.25,o.h-z,'#43586b');
         block(ax,o.d*.51,z,o.w*.08,o.d*.17,o.h*.22,'#ffb53d');
       }
       block(0,o.d*.75,o.h-.15,o.w,o.d*.25,.15,'#2f475d');
     }else if(o.type==='floor_zone'||o.type==='quarantine'){
       const corners=[[0,0],[o.w,0],[o.w,o.d],[0,o.d]].map(v=>point(...v,.03));
       ctx.setLineDash([6,3]);poly(corners,o.type==='quarantine'?'#d7ad71':'#91c6ae',color,o.id);ctx.setLineDash([]);
     }else block(0,0,0,o.w,o.d,o.h,color);
     const [lx,ly]=point(o.w/2,o.d/2,o.h);
     ctx.font='600 12px Segoe UI';ctx.textAlign='center';ctx.lineWidth=3;
     ctx.strokeStyle=style.getPropertyValue('--surface');ctx.fillStyle=style.getPropertyValue('--tx');
     const label=o.label+(o.type==='floor_zone'?' · '+t(roles[o.zoneRole]||roles.in):'');
     labels.push({lx,ly:ly-7,label,o});
   }
   const placed=[];
   for(const {lx,ly,label,o} of labels.sort((a,b)=>Number(b.o.id===chosen)-Number(a.o.id===chosen))){
     const width=ctx.measureText(label).width+12;
     const x=Math.min(w-width/2,Math.max(width/2,lx));
     if(lx<0||lx>w||ly>d||ly<0)continue;
     const y=[ly,ly-21,ly+21,ly-42].find(y=>y>7&&y<d-8&&!placed.some(p=>Math.abs(p.y-y)<20&&Math.abs(p.x-x)<(p.width+width)/2));
     if(y==null)continue;
     placed.push({x,y,width});
     const path=new Path2D();path.roundRect(x-width/2,y-12,width,18,4);
     ctx.fillStyle=o.id===chosen?'#136a9f':'#23394b';ctx.fill(path);ctx.fillStyle='white';ctx.fillText(label,x,y+1);
     c.hits.push([path,o.id,null,[(x-width/2)*res,(y-12)*res,(x+width/2)*res,(y+6)*res]]);
   }
 }
 function printLabels(){
   const racks=q('[data-f=scope]').value==='one'?[current()].filter(rack):h.objects.filter(rack);
   if(!racks.length)return message('Wybierz regał|Regal wählen');
   const popup=window.open('','_blank');
   if(!popup)return message('Zezwól na okno wydruku|Druckfenster zulassen');
   const doc=popup.document;
   doc.write(`<!doctype html><meta charset="utf-8"><title>WMS · ${h.hallCode}</title><style>
    @page{size:A4;margin:8mm}body{margin:0;font:14pt Arial;color:black}
    section{display:inline-block;vertical-align:top;box-sizing:border-box;width:50%;height:53mm;padding:4mm;border:1px dashed #888;text-align:center;break-inside:avoid}
    strong{display:block;font: bold 16pt monospace;overflow-wrap:anywhere}
    svg{width:100%;height:19mm;display:block;margin:2mm auto}b{font-size:18pt}
    button{display:block;margin:12px;padding:12px 30px}@media print{button{display:none}}</style>
    <button onclick="window.print()">${t('Drukuj / Zapisz PDF|Drucken / PDF speichern')}</button>`);
   for(const o of racks)for(let p=1;p<=o.levels;p++)for(let b=1;b<=o.bays;b++)for(let s=1;s<=o.slotsPerBay;s++){
     const a=address(h,o,b,p,s),cd=check2(a);
     doc.write(`<section><strong>${E(a)}</strong>${code128(a+':'+cd)}<b>${p>1?'↑':'↓'} ${t('Piętro|Ebene')} ${p}</b> · ${t('Kontrola|Prüfziffer')} ${cd}</section>`);
   }
   doc.close();
 }
 new MutationObserver(records=>{
   if(cur!=='map'||!root?.isConnected)return;
   if(records.some(r=>r.attributeName==='lang'))build();else draw3();
 }).observe(document.documentElement,{attributes:true,attributeFilter:['data-skin','data-theme','lang']});
 window.WmsHall={mount,tabs};
 load();
})();
