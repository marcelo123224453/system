/* User interface preferences for this browser. No operational records belong here. */
const Workspace = (() => {
  'use strict';
  const KEY = 'wms.workspace.1';
  const wide = matchMedia('(min-width: 1580px)');
  const media = matchMedia('(prefers-color-scheme: dark)');
  const mobile = matchMedia('(max-width: 760px)');
  const defaults = {
    lang:'pl', site:'Hala główna', start:'home', date:'local', theme:'light', density:'regular',
    panel:'auto', reduce:false, collector:false, tips:false, page:50, orders:'list', map:'3d',
    expiry:90, blind:true, sound:true, print:false, chart:true, mapPreview:true, period:14,
    notify:true, counters:true, toast:3500, poll:8, warn:60,
    sender:'Magazyn Demo Sp. z o.o.', address:'ul. Przykładowa 1, 00-001 Warszawa', ...CUT
  };
  const enums = {
    lang:['pl','de'], start:VIEWS.map(v=>v[0]), date:['local','iso'], theme:['light','dark','system'],
    density:['regular','compact'], panel:['auto','closed','open'], orders:['list','board'],
    map:['2d','3d'], page:[25,50,100], expiry:[14,30,60,90,180], period:[7,14],
    toast:[2500,3500,6000,10000], poll:[8,15,30,60], warn:[15,30,60,90,120]
  };
  const limits = {site:34,sender:48,address:85};
  function valid(key,value) {
    if(enums[key])return enums[key].includes(value);
    if(CAR.includes(key))return typeof value==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
    if(limits[key])return typeof value==='string'&&value.trim().length>0&&value.length<=limits[key];
    return typeof value==='boolean';
  }
  function load() {
    const data={...defaults};
    try {
      const raw=JSON.parse(localStorage.getItem(KEY)||'{}');
      if(!raw?.theme && localStorage.getItem('theme')==='dark')data.theme='dark';
      for(const key of Object.keys(defaults))if(valid(key,raw?.[key]))data[key]=raw[key];
    }catch{}
    return data;
  }
  const p=window.wmsPrefs=load();
  const t=(pl,de)=>p.lang==='de'?de:pl;
  const locale=()=>t('pl-PL','de-DE');
  const fold=s=>String(s??'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ł','l').replaceAll('ß','ss').trim();
  const icon=(name,size=17)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]||''}</svg>`;
  const next='<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h14m-6-6 6 6-6 6"/></svg>';
  const labelsDE={home:'Übersicht',orders:'Bestellungen',picking:'Kommissionierung',pack:'Verpackung',carriers:'Versandzentrum',inbound:'Wareneingang',returns:'Retouren',stock:'Bestand',reorder:'Nachbestellung',map:'Lagerplan',locations:'Lagerplätze',count:'Inventur',staff:'Personal',calendar:'Kalender',equipment:'Geräte',sales:'Allegro',docs:'Dokumente',clients:'3PL-Kunden',rules:'Automatisierungen',messages:'Nachrichten',history:'Verlauf',stats:'Statistik',settings:'Einstellungen'};
  const viewLabel=id=>t(VIEWS.find(v=>v[0]===id)?.[1],labelsDE[id]);
  const pages=new Map();
  const frames=new WeakMap();
  function schedule(input,cb) {
    cancelAnimationFrame(frames.get(input));
    frames.set(input,requestAnimationFrame(()=>{
      if(input.isConnected && input.closest('.view.on'))cb();
    }));
  }
  function paginate(key,rows,query) {
    const token=JSON.stringify([...query,p.page]);
    const total=rows.length;
    const count=Math.max(1,Math.ceil(total/p.page));
    const last=pages.get(key);
    const index=Math.min(count-1,last?.token===token?last.index:0);
    pages.set(key,{index,token,count});
    const from=index*p.page, end=Math.min(from+p.page,total);
    return {rows:rows.slice(from,end),footer:count<2?'':`<div class="wk-pagination" translate="no">
      <span>${from+1}–${end} ${t('z','von')} ${total}</span>
      <button class="btn" data-wk-page="-1" ${index===0?'disabled':''}>${t('Poprzednia','Zurück')}</button>
      <b>${index+1} / ${count}</b>
      <button class="btn" data-wk-page="1" ${index+1>=count?'disabled':''}>${t('Następna','Weiter')}</button></div>`};
  }
  const resolvedTheme=()=>p.theme==='system'?(media.matches?'dark':'light'):p.theme;
  function applyTheme() {
    setTheme(resolvedTheme());
    if(cur==='map'&&mode==='2d')map2d();
  }
  function persist(changes) {
    const data={...p,...changes};
    try {localStorage.setItem(KEY,JSON.stringify(data))}
    catch {toast(t('Brak miejsca na zapis ustawień w tej przeglądarce.','Einstellungen konnten nicht gespeichert werden.'));return false}
    Object.assign(p,data);
    try {localStorage.setItem('theme',resolvedTheme())}catch{}
    return true;
  }
  function setAppearance(theme) {
    if(!persist({theme}))return;
    applyTheme();
    const select=$('#wk-form [name=theme]');
    if(select)select.value=theme;
  }
  function toggleTheme(){setAppearance(resolvedTheme()==='dark'?'light':'dark')}
  function applyCollector() {
    document.body.classList.toggle('kol',p.collector);
    $('#kol').setAttribute('aria-pressed',String(p.collector));
    const input=$('#wk-form [name=collector]');if(input)input.checked=p.collector;
    return p.collector;
  }
  function toggleCollector(){persist({collector:!p.collector});return applyCollector()}
  function apply(initial=false,changes={}) {
    const root=document.documentElement;
    root.lang=p.lang;
    root.dataset.density=p.density;
    root.dataset.reduce=String(p.reduce);
    root.dataset.counters=String(p.counters);
    applyTheme();applyCollector();
    if(initial||'blind' in changes)blind=p.blind;
    if(initial||'tips' in changes)training=p.tips;
    if(initial||'orders' in changes)omode=p.orders;
    if(initial||'map' in changes)mode=p.map;
    if('period' in changes)chartPeriod=p.period;
    for(const c of CAR)CUT[c]=p[c];
    $('#wk-site').textContent=p.site===defaults.site?t(p.site,'Haupthalle'):p.site;
    $('#wk-site').title=$('#wk-site').textContent;
    $('#wk-settings').title=viewLabel('settings');
    $('#wk-settings').setAttribute('aria-label',viewLabel('settings'));
    $('#wk-menu').setAttribute('aria-label',t('Menu nawigacji','Navigation'));
    $('#wk-menu').title=$('#wk-menu').getAttribute('aria-label');
    $('#kol').title=t('Tryb kolektora','Handscanner-Modus');
    $('#kol').setAttribute('aria-label',$('#kol').title);
    document.title=t('Magazyn WMS • Panel operacyjny','Magazyn WMS • Übersicht');
    if(!initial){
      if('panel' in changes)panel();
      if('poll' in changes&&aiServerMode)startStoresLivePoll();
      hint();
    }
  }
  function panel(){
    const open=p.panel==='open'||(p.panel==='auto'&&innerWidth>=1580);
    aiPanel.classList.toggle('closed',!open);aiPanel.inert=!open;
    aiToggle.classList.toggle('on',open);aiFab.classList.toggle('show',!open);
    aiToggle.setAttribute('aria-expanded',String(open));
  }
  function sidebar(open) {
    document.body.classList.toggle('wk-drawer',!!open);
    $('aside').inert=mobile.matches&&!open;
    $('#wk-menu').setAttribute('aria-expanded',String(!!open));
  }
  let homeClock, observer, chartPeriod=p.period;
  function enter(v) {
    clearTimeout(homeClock);observer?.disconnect();
    document.body.dataset.view=v;
    sidebar(false);
    if(mobile.matches&&!aiPanel.inert)aiOpen(false);
    if(v!=='home')chartPeriod=p.period;
    for(const b of $$('#nav button')) {
      if(b.dataset.go===v)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    }
  }
  function header(v) {
    const head=$('#wk-head');
    const home=v==='home';
    const settings=v==='settings';
    $('#title').translate=!(home||settings);
    $('#subt').translate=!(home||settings);
    if(home||settings)$('#title').textContent=viewLabel(v);
    if(home)$('#subt').textContent=new Intl.DateTimeFormat(locale(),{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date());
    if(settings)$('#subt').textContent=t('Preferencje stanowiska i połączenia z usługami','Arbeitsplatz und Integrationen');
    head.innerHTML=home?`<button class="btn" data-go="calendar">${icon('calendar')}${t('Kalendarz','Kalender')}</button>
      <button class="btn dark" data-go="pack">${icon('pack')}${t('Pakowanie','Verpackung')}</button>`:'';
    const demo=$('.badge-demo');
    demo.translate=false;
    demo.textContent=connectedStores.some(s=>s.mode==='live')?t('Dane sklepów i demo','Shop- und Demodaten'):t('Dane przykładowe','Demodaten');
  }
  function setup() {
    $('#wk-settings').innerHTML=icon('settings',18);
    $('#wk-menu').onclick=()=>sidebar(!document.body.classList.contains('wk-drawer'));
    $('aside').insertAdjacentHTML('afterend','<button id="wk-shade" type="button" aria-label="×"></button>');
    $('#wk-shade').onclick=()=>sidebar(false);
    addEventListener('keydown',e=>{if(e.key==='Escape')sidebar(false)});
    mobile.addEventListener('change',()=>sidebar(false));
    media.addEventListener('change',applyTheme);
    wide.addEventListener('change',()=>{if(p.panel==='auto'&&!aiPanel.contains(document.activeElement))panel()});
    $('#nav').insertAdjacentElement('afterend',$('#kol'));
    $('#kol').insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M7 8v8m3-8v8m3-8v8m4-8v8"/></svg>');
    document.addEventListener('click',e=>{
      const dir=e.target.closest('[data-wk-page]')?.dataset.wkPage;
      if(dir&&pages.has(cur)){
        const page=pages.get(cur);
        page.index=Math.max(0,Math.min(page.count-1,page.index+Number(dir)));
        render();scrollTo(0,0);
      }
    });
    apply(true);sidebar(false);
  }

  /* Overview values come from the same collections as their destination views. */
  const sum=a=>a.reduce((n,x)=>n+x,0);
  const number=n=>n.toLocaleString(locale());
  const action=(id,label)=>`<button class="wk-link" data-go="${id}">${label}${next}</button>`;
  function metrics() {
    const used=Object.keys(locMap).length, total=ALL.length;
    const pending=orders.filter(o=>o.status==='new'), urgent=pending.filter(o=>o.prio).length;
    const ready=cnt('sent'), packed=cnt('pack');
    const data=[
      ['orders','new',t('Do wysyłki','Versandbereit'),number(pending.length),urgent?t('Pilne','Dringend')+' · '+urgent:t('Bez pilnych zleceń','Keine Eilaufträge'),urgent?'warn':''],
      ['pack','pack',t('W pakowaniu','In Verpackung'),number(packed),t('W trakcie obsługi','In Bearbeitung'),''],
      ['carriers','sent',t('Wysłane','Versendet'),number(ready),(orders.length?Math.round(ready*100/orders.length):0)+t('% zamówień',' % der Bestellungen'),'ok'],
      ['locations','space',t('Zajętość magazynu','Lagerauslastung'),(total?Math.round(used*100/total):0)+'%',used+' '+t('z','von')+' '+total+' '+t('miejsc','Plätzen'),'']
    ];
    return `<div class="wk-totals">${data.map(([i,id,title,note,hint,state])=>`<button class="wk-metric" data-wk-metric="${id}">
      <span>${icon(i,18)}${title}</span><strong>${note}</strong><small class="${state}">${hint}</small>
      ${id==='space'?`<span class="wk-meter"><i style="width:${note}"></i></span>`:''}</button>`).join('')}</div>`;
  }
  function chart() {
    const live=new Set(connectedStores.filter(s=>s.mode==='live').map(s=>s.id));
    const dates=Array.from({length:chartPeriod},(_,i)=>day(i-chartPeriod+1));
    const values=live.size?new Array(chartPeriod).fill(0):days.slice(-chartPeriod);
    if(live.size) {
      const byDay=new Map(dates.map((date,i)=>[iso(date),i]));
      for(const o of orders)if(live.has(o.storeId)&&o.createdAt){
        const index=byDay.get(iso(new Date(o.createdAt)));
        if(index!==undefined)values[index]++;
      }
    }
    const label=live.size?t('Zamówienia ze sklepów','Shop-Bestellungen'):t('Wysyłki','Sendungen');
    const max=Math.max(1,...values),avg=sum(values)/values.length;
    const step=Math.max(1,Math.ceil(max/4/(max>20?5:1))*(max>20?5:1)),scale=4*step;
    const dt=date=>date.toLocaleDateString(locale(),{day:'2-digit',month:'2-digit'});
    const summary=live.size?t('wg daty zamówienia','nach Bestelldatum'):t('dane przykładowe','Demodaten');
    return `<div class="wk-card-head"><h2>${label}</h2><div class="wk-period">${[7,14].map(n=>`<button type="button" aria-pressed="${n===chartPeriod}" data-wk-days="${n}">${n} ${t('dni','Tage')}</button>`).join('')}</div></div>
      <div class="wk-series"><strong>${number(sum(values))}</strong><span>${dt(dates[0])} – ${dt(dates.at(-1))} · ${summary}</span>
      <span class="wk-avg">${t('Śr.','Ø')} ${number(Math.round(avg*10)/10)} / ${t('dzień','Tag')}</span></div>
      <div class="wk-plot" role="group" aria-label="${label}">
        ${Array.from({length:5},(_,i)=>`<div class="wk-tick" style="bottom:${i*25}%"><span>${number(i*step)}</span></div>`).join('')}
        ${values.map((n,i)=>`<div class="wk-col" tabindex="0" aria-label="${fmtD(dates[i])}, ${n}">
          <i style="height:${100*n/scale}%"><span>${n}</span></i><small>${dt(dates[i])}</small></div>`).join('')}
        <div class="wk-mean" style="bottom:${100*avg/scale}%"></div>
      </div>`;
  }
  function cutoffRows(){
    const d=new Date(), now=d.getHours()*60+d.getMinutes(),open=openO(),byCarrier={};
    for(const o of open)byCarrier[o.carrier]=(byCarrier[o.carrier]||0)+1;
    return [...CAR].sort((a,b)=>CUT[a].localeCompare(CUT[b])).map(c=>{
      const [h,m]=CUT[c].split(':').map(Number),left=h*60+m-now,n=byCarrier[c]||0;
      const text=!n?t('Gotowe','Fertig'):left<=0?t('Po terminie','Überfällig'):left<60?left+' min':Math.floor(left/60)+' h '+(left%60?left%60+' min':'');
      return `<button data-wk-carrier="${esc(c)}" aria-label="${c}, ${CUT[c]}, ${n}" class="wk-courier">
        ${LOGO.car(c)}<b>${CUT[c]}</b><span>${n}</span><span class="${n&&left<=p.warn?'warn':''}">${text}</span></button>`;
    }).join('');
  }
  function armClock() {
    clearTimeout(homeClock);
    if(cur!=='home'||document.hidden)return;
    homeClock=setTimeout(()=>{
      if(cur!=='home'||document.hidden)return;
      const el=$('#wk-deadlines');
      if(el&&!el.contains(document.activeElement))el.innerHTML=cutoffRows();
      header('home');armClock();
    },60050-Date.now()%60000);
  }
  document.addEventListener('visibilitychange',()=>{
    if(cur==='home'&&!document.hidden&&$('#wk-deadlines')){$('#wk-deadlines').innerHTML=cutoffRows();armClock()}
  });
  function orderQueue() {
    const pending=openO().sort((a,b)=>Number(!!b.prio)-Number(!!a.prio)||(CUT[a.carrier]||'99').localeCompare(CUT[b.carrier]||'99')||String(a.time).localeCompare(String(b.time))).slice(0,5);
    return `<section class="wk-block wk-queue">
      <div class="wk-card-head"><h2>${t('Kolejka wysyłek','Versandwarteschlange')}</h2><button class="wk-link" data-wk-metric="all">${t('Wszystkie zamówienia','Alle Bestellungen')}${next}</button></div>
      <div class="tw"><table><thead><tr>${[t('Zamówienie','Bestellung'),t('Kanał','Kanal'),t('Kurier','Versand'),t('Sztuki','Stück'),t('Status','Status')].map(x=>'<th>'+x+'</th>').join('')}</tr></thead>
      <tbody>${pending.map(o=>{
        const miss=!canFulfil(o);
        return `<tr data-act="ocard:${esc(o.id)}"><td><button class="wk-id">${esc(o.id)}</button>${o.prio?' <span class="urgent-flag"><i class="urgent-beacon" aria-hidden="true"></i><span>'+t('Pilne','Eilig')+'</span></span>':''}</td>
          <td>${LOGO.ch(o.ch)}</td><td>${esc(o.carrier)}</td><td>${sum(o.items.map(i=>+i.qty))}</td>
          <td><span class="wk-state ${miss?'red':o.status}">${miss?t('Brak towaru','Fehlbestand'):o.status==='pack'?t('W pakowaniu','In Verpackung'):t('Do wysyłki','Versandbereit')}</span></td></tr>`
      }).join('')||'<tr><td colspan="5">'+t('Wszystkie zamówienia wysłane.','Alle Bestellungen versendet.')+'</td></tr>'}</tbody></table></div></section>`;
  }
  function tasks(){
    const list=[
      ['reorder',t('Do zamówienia dziś','Heute nachbestellen'),badge.reorder()],
      ['stock',t('Niskie stany','Niedrige Bestände'),low().length],
      ['inbound',t('Przyjęcia i odkładanie','Wareneingang und Einlagerung'),badge.inbound()],
      ['returns',t('Otwarte zwroty','Offene Retouren'),badge.returns()],
      ['messages',t('Nowe wiadomości','Neue Nachrichten'),badge.messages()],
      ['count',t('Półki do przeliczenia','Offene Zählungen'),badge.count()],
      ['staff',t('Wnioski urlopowe','Urlaubsanträge'),badge.staff()]
    ];
    return `<section class="wk-block wk-tasks"><div class="wk-card-head"><h2>${t('Do zrobienia','Aufgaben')}</h2></div>
    ${list.map(([id,label,n])=>`<button class="wk-task" data-wk-task="${id}">${icon(id)}<span>${label}</span><b>${n}</b>${next}</button>`).join('')}</section>`;
  }
  function shops() {
    return `<section class="wk-block wk-shops"><div class="wk-card-head"><h2>${t('Sklepy','Shops')} · ${connectedStores.length}</h2>${connectedStores.length?`<button class="wk-link" id="home-sync-stores">${t('Synchronizuj','Synchronisieren')}</button>`:''}</div>
    ${connectedStores.length?connectedStores.map(s=>`<div class="wk-store">${LOGO.ch(s.platformName)} <b>${esc(s.name)}</b> <span>${s.mode==='live'?'API':t('Testowy','Test')} · ${s.ordersCount||0} ${t('zam.','Best.')}</span></div>`).join(''):`<p>${t('Połącz sklep, by pobierać produkty i zamówienia.','Shop verbinden, um Artikel und Bestellungen zu importieren.')}</p>`}
    <button class="btn" id="home-open-stores" data-go="settings" data-section="stores">${connectedStores.length?t('Zarządzaj sklepami','Shops verwalten'):t('Podłącz sklep','Shop verbinden')}</button>
    <div class="wk-carrier-summary"><b>${t('Zamówienia wg kuriera','Bestellungen je Paketdienst')}</b>
    ${CAR.map(c=>`<span>${c} <b>${orders.filter(o=>o.carrier===c).length}</b></span>`).join('')}</div></section>`;
  }
  function home(box){
    box.translate=false;
    observer?.disconnect();
    box.innerHTML=metrics()+`<div class="wk-grid">
      ${p.chart?`<section class="wk-block wk-trend">${chart()}</section>`:orderQueue()}
      <section class="wk-block wk-cutoffs"><div class="wk-card-head"><h2>${t('Odbiory kurierów','Abholungen')}</h2>${action('carriers',t('Kurierzy','Paketdienste'))}</div>
        <div class="wk-courier wk-caption"><span>${t('Kurier','Dienst')}</span><span>${t('Odbiór','Abholung')}</span><span>${t('Otwarte','Offen')}</span><span>${t('Pozostało','Verbleibend')}</span></div>
        <div id="wk-deadlines">${cutoffRows()}</div>
        <button class="wk-link wk-schedule" data-go="settings" data-section="shipping">${t('Zmień godziny odbiorów','Abholzeiten ändern')}${next}</button>
      </section>
      ${p.chart?orderQueue():tasks()}${p.chart?tasks():''}
      ${p.mapPreview?`<section class="wk-block wk-map"><div class="wk-card-head"><h2>${t('Mapa magazynu','Lagerplan')}</h2>${action('map',t('Otwórz mapę','Lagerplan öffnen'))}</div><div class="stage mini" id="hero"></div></section>`:''}
      ${shops()}
      </div>`;
    if($('#home-sync-stores'))$('#home-sync-stores').onclick=()=>storesSyncAll();
    const hero=$('#hero');
    if(hero){
      observer=new IntersectionObserver(([entry])=>{
        if(entry.isIntersecting&&cur==='home'&&hero.isConnected){observer.disconnect();V3.mount(hero,{auto:true,reset:true})}
      });
      observer.observe(hero);
    }
    armClock();
    box.onclick=e=>{
      const hit=e.target.closest('button');
      if(!hit)return;
      const {wkMetric:key,wkDays:days,wkTask:task,wkCarrier:carrier}=hit.dataset;
      if(days){
        chartPeriod=Number(days);
        $('.wk-trend').innerHTML=chart();
        $('.wk-trend button[aria-pressed=true]').focus({preventScroll:true});
      }else if(key==='space')go('locations');
      else if(key||carrier){
        ofilt=carrier?'open':key;orderStoreFilter='all';orderCarrier=carrier||'';oq='';go('orders');
      }else if(task){
        if(task==='stock'){sf='low';sq='';stockStoreFilter='all'}
        if(task==='staff')stab='leave';
        go(task);
      }
    };
  }

  /* Settings use ordinary native form controls. The integration tabs keep their own forms. */
  // Keep unfinished preferences in memory across section changes and background redraws.
  const drafts=new Map();
  const sections=()=>[
    ['general',t('Ogólne','Allgemein'),'settings'],
    ['display',t('Wygląd i pulpit','Darstellung'),'home'],
    ['ops',t('Magazyn','Lager'),'stock'],
    ['shipping',t('Wysyłka','Versand'),'carriers'],
    ['alerts',t('Powiadomienia','Hinweise'),'messages'],
    ['stores',t('Sklepy','Shops'),'sales'],
    ['ai',t('Integracja AI','KI-Integration'),'rules']
  ];
  function tabs(){
    return `<div class="wk-tabs" translate="no" aria-label="${viewLabel('settings')}">
    ${sections().map(([id,label,i])=>`<button type="button" class="set-tab ${settingsTab===id?'on':''}" data-settab="${id}" data-dirty="${drafts.has(id)}" aria-pressed="${settingsTab===id}">${icon(i,16)}${label}</button>`).join('')}</div>`;
  }
  function selectTab(key) {
    if(!sections().some(s=>s[0]===key))return;
    if(key===settingsTab)return;
    settingsTab=key;render();scrollTo(0,0);
    $('#v-settings [data-settab="'+key+'"]')?.focus({preventScroll:true});
  }
  function fields(key) {
    const days=(n)=>n+' '+t('dni','Tage');
    const onOff=(k,a,b,h='')=>[k,t(a,b),true,h];
    return {
      general:[
        [t('Stanowisko pracy','Arbeitsplatz'),t('Ustawienia zapisują się w tej przeglądarce.','Die Einstellungen gelten für diesen Browser.'),[
          ['lang',t('Język interfejsu','Sprache'),[['pl','Polski (PL)'],['de','Deutsch (DE)']],t('Treści klientów i dane produktów pozostają w oryginale.','Kundennachrichten und Artikeldaten bleiben im Original.')],
          ['site',t('Nazwa magazynu','Lagername'),'text',t('Widoczna pod nazwą aplikacji.','Wird unter dem Namen der Anwendung angezeigt.')],
          ['start',t('Ekran startowy','Startseite'),enums.start.map(id=>[id,viewLabel(id)]),t('Przy otwarciu bez linku do konkretnej zakładki.','Beim Öffnen ohne direkten Link zu einem Bereich.')],
          ['date',t('Format dat na kartach','Datumsformat auf Karten'),[['local','31.12.2026'],['iso','2026-12-31']]]
        ]],
        [t('Operator','Benutzer'),t('Zmiana użytkownika wymaga podania PIN-u.','Zum Benutzerwechsel ist eine PIN erforderlich.'),[
          onOff('tips','Wskazówki szkoleniowe','Schulungshinweise'),
          onOff('collector','Tryb kolektora','Handscanner-Modus',t('Większe pola i przyciski do pracy na ekranie dotykowym.','Größere Eingabefelder und Schaltflächen für Touchscreens.'))
        ],`<div class="wk-split"><b>${esc(user.n)}</b><button type="button" class="btn" data-act="login">${t('Zmień użytkownika','Benutzer wechseln')}</button></div>`]
      ],
      display:[
        [t('Wygląd aplikacji','Darstellung'),'',[
          ['theme',t('Motyw','Farbschema'),[['light',t('Jasny','Hell')],['dark',t('Ciemny','Dunkel')],['system',t('Jak w systemie','Systemeinstellung')]]],
          ['density',t('Odstępy w tabelach','Tabellenabstand'),[['regular',t('Standardowe','Standard')],['compact',t('Kompaktowe','Kompakt')]]],
          ['panel',t('Panel asystenta po otwarciu','Assistent beim Start'),[['auto',t('Na dużym ekranie','Auf großen Bildschirmen')],['closed',t('Zwinięty','Geschlossen')],['open',t('Otwarty','Geöffnet')]]],
          onOff('reduce','Ogranicz animacje','Bewegungen reduzieren')
        ]],
        [t('Pulpit','Übersicht'),'',[
          onOff('chart','Wykres na pulpicie','Diagramm anzeigen'),
          ['period',t('Zakres wykresu','Zeitraum'),enums.period.map(n=>[n,days(n)])],
          onOff('mapPreview','Podgląd mapy 3D','3D-Vorschau',t('Mapa wczytuje się, gdy do niej przewiniesz.','Wird erst beim Scrollen in den sichtbaren Bereich geladen.'))
        ]]
      ],
      ops:[
        [t('Praca z towarem','Lagerbetrieb'),'',[
          ['orders',t('Początkowy widok zamówień','Bestellansicht beim Start'),[['list',t('Lista','Liste')],['board','Kanban']]],
          ['page',t('Wiersze na stronie','Zeilen pro Seite'),enums.page.map(n=>[n,n]),t('Dotyczy zamówień i produktów.','Gilt für Bestellungen und Artikel.')],
          ['map',t('Domyślna mapa','Standardansicht des Lagers'),[['3d','3D'],['2d','2D']]],
          ['expiry',t('Krótki termin ważności','Kurze Restlaufzeit'),enums.expiry.map(n=>[n,days(n)]),t('Próg filtra w magazynie.','Filter im Artikelbestand.')],
          onOff('blind','Inwentaryzacja w ciemno','Blindzählung',t('Ukryj oczekiwaną liczbę sztuk do zatwierdzenia.','Sollbestand bis zur Bestätigung ausblenden.'))
        ]],
        [t('Pakowanie i etykiety','Verpackung und Etiketten'),t('Dla kolejnych otwieranych paczek.','Gilt für neu geöffnete Pakete.'),[
          onOff('sound','Dźwięk błędnego skanu','Signal bei fehlerhaftem Scan'),
          onOff('print','Otwórz okno wydruku po zamknięciu paczki','Druckdialog nach Paketabschluss öffnen',t('Etykieta 100 × 150 mm.','Etikett 100 × 150 mm.'))
        ]]
      ],
      shipping:[
        [t('Nadawca na etykiecie','Absender auf dem Etikett'),t('Dane na lokalnym wydruku testowym.','Angaben auf dem lokalen Testausdruck.'),[
          ['sender',t('Nazwa nadawcy','Absender'),'text'],['address',t('Adres z kodem pocztowym','Adresse mit Postleitzahl'),'text']
        ]],
        [t('Stałe godziny odbiorów','Regelmäßige Abholzeiten'),t('Godziny dla pulpitu i kompletacji. Rezerwacje ramp ustalasz osobno w kalendarzu.','Zeiten für Übersicht und Kommissionierung. Rampentermine werden separat im Kalender verwaltet.'),
          CAR.map(c=>[c,c,'time']),`<button type="button" class="btn" id="wk-carriers">${t('Konta przewoźników','Versandkonten')} ${next}</button>`]
      ],
      alerts:[
        [t('Powiadomienia w aplikacji','Hinweise in der Anwendung'),'',[
          onOff('notify','Nowe zamówienia ze sklepów','Neue Shop-Bestellungen',t('Pokaż komunikat po automatycznej synchronizacji.','Nach der automatischen Synchronisierung anzeigen.')),
          onOff('counters','Liczniki w menu bocznym','Zähler im Seitenmenü'),
          ['toast',t('Czas wyświetlania komunikatu','Anzeigedauer'),enums.toast.map(n=>[n,number(n/1000)+' s']),t('Komunikaty z opcją cofnięcia mają osobny czas.','Meldungen mit Rückgängig-Funktion haben eine eigene Dauer.')],
          ['warn',t('Wyróżnij zbliżający się odbiór','Anstehende Abholung hervorheben'),enums.warn.map(n=>[n,n+' min'])]
        ]],
        [t('Odświeżanie danych','Aktualisierung'),t('Dotyczy odczytu zmian z lokalnego serwera. Harmonogram synchronizacji ustala się dla każdego sklepu.','Gilt für das Abrufen lokaler Änderungen. Die Synchronisierung wird je Shop geplant.'),[
          ['poll',t('Sprawdzaj zmiany co','Abrufintervall'),enums.poll.map(n=>[n,n+' s'])]
        ]]
      ]
    }[key];
  }
  function setting([k,title,type,tip]){
    const id='pref-'+k, value=p[k];
    const attributes=`id="${id}" name="${k}" ${tip?'aria-describedby="'+id+'-tip"':''}`;
    let input;
    if(Array.isArray(type))input=`<select ${attributes}>${type.map(([x,label])=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(label)}</option>`).join('')}</select>`;
    else if(type===true)input=`<input type="checkbox" class="wk-toggle" role="switch" ${attributes} ${value?'checked':''}>`;
    else input=`<input type="${type}" ${attributes} value="${esc(value)}" required ${limits[k]?'maxlength="'+limits[k]+'"':''}>`;
    return `<div class="wk-field"><div><label for="${id}">${title}</label>${tip?`<small id="${id}-tip">${tip}</small>`:''}</div>${input}</div>`;
  }
  function settings(box){
    const section=settingsTab, groups=fields(section);
    if(!groups)return false;
    const keys=groups.flatMap(group=>group[2].map(field=>field[0]));
    const skinCard=(section==='general'||section==='display')&&window.WMS_SKINS?.renderSelector
      ?window.WMS_SKINS.renderSelector(p.lang):'';
    box.innerHTML=tabs()+skinCard+`<form id="wk-form" translate="no">
      <div class="wk-settings-grid">${groups.map(([label,info,inputs,extra])=>`<section class="wk-block">
      <h2>${label}</h2>${info?`<p>${info}</p>`:''}${inputs.map(setting).join('')}${extra||''}</section>`).join('')}</div>
      <div class="wk-actions"><button type="button" class="wk-link" id="wk-defaults">${t('Przywróć domyślne w tej sekcji','Abschnitt zurücksetzen')}</button>
      <span role="status" id="wk-note"></span><button type="button" class="btn" id="wk-cancel" disabled>${t('Anuluj','Abbrechen')}</button>
      <button type="submit" class="btn dark" disabled>${t('Zapisz zmiany','Speichern')}</button></div></form>`;
    if(skinCard&&window.WMS_SKINS?.bindSelector)window.WMS_SKINS.bindSelector(box);
    bindSettingsTabsBar(box);
    if($('#wk-carriers'))$('#wk-carriers').onclick=()=>window.WMS_CARRIERS.setTab('settings','accounts');
    const form=$('#wk-form'),save=form.querySelector('button[type=submit]'),discard=$('#wk-cancel'),note=$('#wk-note');
    const input=k=>form.elements.namedItem(k);
    const value=k=>typeof defaults[k]==='boolean'?input(k).checked:typeof defaults[k]==='number'?Number(input(k).value):input(k).value.trim();
    const diff=()=>Object.fromEntries(keys.filter(k=>value(k)!==p[k]).map(k=>[k,value(k)]));
    function status(){
      const changes=diff(),empty=!Object.keys(changes).length;
      if(empty)drafts.delete(section);
      else drafts.set(section,Object.fromEntries(Object.keys(changes).map(k=>[k,input(k).type==='checkbox'?input(k).checked:input(k).value])));
      form.parentElement.querySelector('[data-settab="'+section+'"]').dataset.dirty=String(!empty);
      discard.disabled=save.disabled=empty;
      note.textContent=empty?'':changes.lang&&!window.wmsI18n?.setLanguage
        ?t('Zmiana języka przeładuje stronę i wyzeruje niezapisane operacje demo.','Sprachwechsel lädt die Seite neu und verwirft ungespeicherte Demovorgänge.')
        :t('Niezapisane zmiany','Ungespeicherte Änderungen');
    }
    form.oninput=e=>{e.target.setCustomValidity('');status()};
    form.onchange=status;
    function populate(source){
      for(const k of keys){
        const el=input(k);el.setCustomValidity('');
        if(el.type==='checkbox')el.checked=source[k];else el.value=source[k];
      }
      status();
    }
    if(drafts.has(section))populate({...p,...drafts.get(section)});
    discard.onclick=()=>populate(p);
    $('#wk-defaults').onclick=()=>populate(defaults);
    form.onsubmit=e=>{
      e.preventDefault();
      for(const k of keys)if(!valid(k,value(k))){
        input(k).setCustomValidity(t('Uzupełnij poprawną wartość.','Bitte einen gültigen Wert eingeben.'));
        input(k).reportValidity();return;
      }
      const changes=diff();
      if(!persist(changes))return;
      drafts.delete(section);
      if(changes.lang&&!window.wmsI18n?.setLanguage){location.reload();return}
      apply(false,changes);
      if(changes.lang){window.wmsI18n.setLanguage(changes.lang);aiSyncMeta()}
      header('settings');render();
      $('#wk-note').textContent=t('Zapisano','Gespeichert');
    };
    return true;
  }
  const api={apply,locale,fold,paginate,schedule,setAppearance,toggleTheme,toggleCollector,panel,enter,header,home,tabs,selectTab,settings};
  setup();
  return api;
})();
