/* ==========================================================================
 * Magazyn WMS — Ostatnie operacje na żywo + Alerty SLA i odjazdów (#ops)
 * Frontend module: window.WMS_OPS + window.wmsOpsLog (v2.15.0)
 * ========================================================================== */
(function (global) {
  'use strict';

  const STATE = {
    data: null,
    loading: false,
    pollTimer: null,
    category: 'all',      // 'all' | 'exceptions' | 'pack' | 'inbound' | 'stock'
    carrierFilter: '',    // '' | 'InPost' | 'DPD' | 'DHL'
    workerFilter: 'all',
    search: '',
    rollup: true,
    expandedRollups: new Set(),
    tvMode: false,
    lastFlash: null,      // { text, ts }
    lastSig: '',
    mountedBox: null,
    lastLegacyDedup: { key: '', at: 0 }
  };

  const isDe = () => document.documentElement.lang === 'de' || global.wmsPrefs?.lang === 'de';
  const tr = (pl, de) => (isDe() ? de : pl);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const callToast = msg => (typeof toast === 'function') ? toast(msg) : global.toast?.(msg);
  const callGo = v => (typeof go === 'function') ? go(v) : global.go?.(v);
  const callModal = html => (typeof modal === 'function') ? modal(html) : global.modal?.(html);
  const callClose = () => (typeof close_ === 'function') ? close_() : global.close_?.();
  const getCurView = () => (typeof cur !== 'undefined') ? cur : (global.cur || '');
  const getCurrentUser = () => (typeof user !== 'undefined' && user?.n) ? user.n : (global.user?.n || 'Operator WMS');

  const EVENT_META = {
    INBOUND_RECEIVE: { pl: 'Przyjęcie', de: 'Wareneingang', dot: 'is-info', cat: 'inbound' },
    PUTAWAY:         { pl: 'Odkładanie', de: 'Einlagerung', dot: 'is-ok', cat: 'inbound' },
    PICK_SCAN:       { pl: 'Kompletacja', de: 'Kommissionierung', dot: 'is-info', cat: 'pack' },
    PACK_COMPLETE:   { pl: 'Pakowanie', de: 'Verpackung', dot: 'is-ok', cat: 'pack' },
    CARRIER_HANDOVER:{ pl: 'Wydanie kurierowi', de: 'Kurierübergabe', dot: 'is-ok', cat: 'pack' },
    MOVE_BIN:        { pl: 'Przesunięcie', de: 'Umlagerung', dot: 'is-info', cat: 'stock' },
    STOCK_ADJUST:    { pl: 'Korekta stanu', de: 'Bestandskorrektur', dot: 'is-warn', cat: 'stock' },
    SHORT_PICK:      { pl: 'Brak na półce', de: 'Fehlbestand', dot: 'is-crit', cat: 'exceptions' },
    TASK_ASSIGN:     { pl: 'Przydział zadania', de: 'Aufgabe zugewiesen', dot: 'is-info', cat: 'pack' },
    TASK_PING:       { pl: 'Ponaglenie SLA', de: 'SLA-Erinnerung', dot: 'is-warn', cat: 'exceptions' },
    TASK_REASSIGN:   { pl: 'Przepisanie zadania', de: 'Aufgabe übergeben', dot: 'is-info', cat: 'pack' },
    TASK_SPLIT:      { pl: 'Podział partii', de: 'Charge geteilt', dot: 'is-info', cat: 'pack' },
    ALERT_SNOOZE:    { pl: 'Wyciszenie alertu', de: 'Alarm pausiert', dot: 'is-muted', cat: 'exceptions' },
    ALERT_RESOLVE:   { pl: 'Zamknięcie alertu', de: 'Alarm gelöst', dot: 'is-ok', cat: 'exceptions' }
  };

  const SOURCE_LABELS = {
    scanner: { pl: 'Skaner', de: 'Scanner' },
    panel:   { pl: 'Panel', de: 'Panel' },
    ai:      { pl: 'Planer AI', de: 'KI-Planer' },
    system:  { pl: 'System', de: 'System' }
  };

  function svgCheck() {
    return '<svg class="ops-check-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';
  }

  function carrierLogoHtml(carrier) {
    if (typeof LOGO !== 'undefined' && typeof LOGO.car === 'function') {
      return LOGO.car(carrier);
    }
    const key = String(carrier || '').toLowerCase();
    const map = {
      inpost: { file: 'inpost', h: 24, dark: true },
      dpd:    { file: 'dpd', h: 19, dark: true },
      dhl:    { file: 'dhl', h: 14, dark: false },
      ups:    { file: 'ups', h: 22, dark: false },
      gls:    { file: 'gls', h: 16, dark: true }
    };
    const m = map[key];
    if (!m) return `<b>${esc(carrier)}</b>`;
    if (m.dark) {
      return `<span class="logo-chip"><img class="logo-img lt" src="logos/clean/${m.file}.png" alt="${esc(carrier)}" style="height:${m.h}px"><img class="logo-img dk" src="logos/clean/${m.file}-dark.png" alt="${esc(carrier)}" style="height:${m.h}px"></span>`;
    }
    return `<span class="logo-chip"><img class="logo-img" src="logos/clean/${m.file}.png" alt="${esc(carrier)}" style="height:${m.h}px"></span>`;
  }

  function fmtRelTime(iso) {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return '—';
    const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (diffSec < 45) return tr('teraz', 'gerade');
    const mins = Math.round(diffSec / 60);
    if (mins < 60) return isDe() ? `vor ${mins} Min.` : `${mins} min temu`;
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    return isDe() ? `vor ${hrs} Std.${remM ? ` ${remM} Min.` : ''}` : `${hrs} godz.${remM ? ` ${remM} min` : ''} temu`;
  }

  function fmtClock(iso) {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return '--:--';
    return new Date(ts).toLocaleTimeString(isDe() ? 'de-DE' : 'pl-PL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function fmtShortClock(iso) {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return '--:--';
    return new Date(ts).toLocaleTimeString(isDe() ? 'de-DE' : 'pl-PL', { hour: '2-digit', minute: '2-digit' });
  }

  function fmtCutoffLeft(mins) {
    const m = Number(mins);
    if (!Number.isFinite(m)) return '—';
    if (m <= 0) return tr('Po terminie', 'Überfällig');
    if (m < 60) return isDe() ? `in ${m} Min.` : `za ${m} min`;
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return isDe() ? `in ${h} Std.${rm ? ` ${rm} Min.` : ''}` : `za ${h} h${rm ? ` ${rm} min` : ''}`;
  }

  function getCriticalAlerts() {
    const list = Array.isArray(STATE.data?.alerts) ? STATE.data.alerts : [];
    return list.filter(a => a.severity === 'critical');
  }

  function getBadgeCount() {
    return getCriticalAlerts().length;
  }

  function updateNavAndBell() {
    const navBtn = document.querySelector('#nav button[data-go="ops"]');
    if (navBtn) {
      navBtn.querySelector('em')?.remove();
      const cnt = getBadgeCount();
      if (cnt > 0) navBtn.insertAdjacentHTML('beforeend', `<em>${cnt}</em>`);
    }
    // Odśwież dzwonek #top-notif wspólnie z WMS_REORDER
    if (typeof global.WMS_REORDER?.refreshBell === 'function') {
      global.WMS_REORDER.refreshBell();
    } else {
      const bellCnt = document.getElementById('top-notif-cnt');
      const crit = getCriticalAlerts().length;
      if (bellCnt && crit > 0) {
        const curN = Number(bellCnt.textContent) || 0;
        if (curN === 0) {
          bellCnt.textContent = String(crit);
          bellCnt.style.display = '';
        }
      }
    }
  }

  function dispatchQuery(){
    return wmsDispatchPlan().map(r=>[r.carrier,r.clock,r.count].join('|')).join(',');
  }
  async function fetchState(opts = {}) {
    if (STATE.loading && !opts.force) return STATE.data;
    STATE.loading = true;
    try {
      const r = await fetch('/api/ops/state?limit=150&plan='+encodeURIComponent(dispatchQuery()), { cache: 'no-store' });
      if (!r.ok) return STATE.data;
      const d = await r.json();
      if (!d?.ok) return STATE.data;
      STATE.data = d;
      updateNavAndBell();
      if (getCurView() === 'ops') {
        const box = document.getElementById('v-ops');
        if (box) updateInPlace(box, Boolean(opts.force));
      }
      if (getCurView() === 'home') {
        updateHomeWidget();
      }
      return d;
    } catch {
      return STATE.data;
    } finally {
      STATE.loading = false;
    }
  }

  function startPolling() {
    if (STATE.pollTimer) return;
    STATE.pollTimer = setInterval(() => {
      if (document.hidden) return;
      if (getCurView() === 'ops' || getCurView() === 'home' || getCriticalAlerts().length > 0) {
        fetchState();
      }
    }, 5000);
  }

  /* ==================== Filtrowanie i grupowanie serii (roll-up 5 min) ==================== */

  function filterEvents(events) {
    const q = STATE.search.trim().toLowerCase();
    return (events || []).filter(ev => {
      const meta = EVENT_META[ev.eventType] || { cat: 'stock' };
      if (STATE.category === 'exceptions') {
        const isEx = ev.severity === 'critical' || ev.severity === 'warn' || meta.cat === 'exceptions' || ev.eventType === 'STOCK_ADJUST';
        if (!isEx) return false;
      } else if (STATE.category !== 'all') {
        if (meta.cat !== STATE.category) return false;
      }
      if (STATE.carrierFilter) {
        if (String(ev.carrier || '').toLowerCase() !== STATE.carrierFilter.toLowerCase()) return false;
      }
      if (STATE.workerFilter !== 'all') {
        if (ev.actorName !== STATE.workerFilter && ev.actorId !== STATE.workerFilter) return false;
      }
      if (q) {
        const hay = [ev.entityId, ev.title, ev.actorName, ev.fromLoc, ev.toLoc, ev.carrier, ev.eventType, ev.reasonCode].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function buildDisplayStream(events) {
    const filtered = filterEvents(events);
    if (!STATE.rollup) {
      return filtered.map(ev => ({ kind: 'single', ev }));
    }
    const items = [];
    for (const ev of filtered) {
      const prev = items[items.length - 1];
      const canGroup = prev &&
        prev.ev.actorName === ev.actorName &&
        prev.ev.eventType === ev.eventType &&
        ev.severity === 'info' &&
        prev.ev.severity === 'info' &&
        Math.abs((Date.parse(prev.ev.ts) || 0) - (Date.parse(ev.ts) || 0)) <= 5 * 60 * 1000;

      if (canGroup) {
        if (prev.kind === 'single') {
          items[items.length - 1] = {
            kind: 'group',
            id: 'GRP-' + prev.ev.id,
            ev: prev.ev,
            children: [prev.ev, ev]
          };
        } else {
          prev.children.push(ev);
        }
      } else {
        items.push({ kind: 'single', ev });
      }
    }
    return items;
  }

  /* ==================== Renderowanie sekcji (in-place, bez migania) ==================== */

  function renderRadarHtml() {
    const radar = wmsDispatchPlan().map(r=>({...r,totalParcels:r.count,
      status:!r.count?'ok':r.minutesLeft<=0?'critical':r.minutesLeft<=45?'warn':'ok'}));
    if (!radar.length) {
      return `<div class="ops-card muted">${tr('Ładowanie odjazdów kurierów…', 'Kurierabholungen werden geladen…')}</div>`;
    }
    return radar.map(r => {
      const sel = STATE.carrierFilter && STATE.carrierFilter.toLowerCase() === r.carrier.toLowerCase();
      const statusCls = r.status === 'critical' ? 'is-crit' : (r.status === 'warn' ? 'is-warn' : 'is-ok');
      const statusLabel = r.status === 'critical'
        ? tr('Pilne', 'Eilig')
        : (r.status === 'warn' ? tr('Uwaga', 'Achtung') : tr('W czasie', 'Im Zeitplan'));
      return `<button type="button" class="ops-radar-card ${statusCls}${sel ? ' is-selected' : ''}" data-ops-carrier="${esc(r.carrier)}">
        <div class="ops-radar-top">
          <span class="ops-radar-logo">${carrierLogoHtml(r.carrier)}</span>
          <span class="ops-radar-time ops-mono ${statusCls}">${esc(fmtCutoffLeft(r.minutesLeft))}</span>
        </div>

        <div class="ops-radar-mid">
          <span class="ops-st"><i class="ops-dot ${statusCls}${r.status === 'critical' ? ' is-pulse' : ''}"></i><span>${esc(statusLabel)}</span></span>
          <span class="ops-mono"><b>${r.totalParcels}</b> ${tr("otwartych","offen")} · ${esc(fmtShortClock(r.cutoffAt))}</span>
        </div>
      </button>`;
    }).join('');
  }

  function renderSingleEventHtml(ev) {
    const meta = EVENT_META[ev.eventType] || { pl: ev.eventType, de: ev.eventType, dot: 'is-muted' };
    const dotCls = ev.severity === 'critical' ? 'is-crit is-pulse' : (ev.severity === 'warn' ? 'is-warn' : meta.dot);
    const typeLbl = isDe() ? meta.de : meta.pl;
    const srcMeta = SOURCE_LABELS[ev.source] || SOURCE_LABELS.panel;
    const srcLbl = isDe() ? srcMeta.de : srcMeta.pl;

    const locText = (ev.fromLoc && ev.toLoc)
      ? `${ev.fromLoc} → ${ev.toLoc}`
      : (ev.toLoc || ev.fromLoc || '');

    let deltaHtml = '';
    if (ev.qtyBefore !== null && ev.qtyBefore !== undefined && ev.qtyAfter !== null && ev.qtyAfter !== undefined) {
      const d = Number(ev.qtyDelta) || 0;
      const dCls = d > 0 ? 'is-pos' : (d < 0 ? 'is-neg' : '');
      deltaHtml = `<span class="ops-delta ops-mono ${dCls}">${ev.qtyBefore} → ${ev.qtyAfter} ${tr('szt.', 'Stk.')}</span>`;
    } else if (Number(ev.qtyDelta)) {
      const d = Number(ev.qtyDelta);
      const dCls = d > 0 ? 'is-pos' : 'is-neg';
      deltaHtml = `<span class="ops-delta ops-mono ${dCls}">${d > 0 ? '+' : ''}${d} ${tr('szt.', 'Stk.')}</span>`;
    }

    return `<div class="ops-ev-row">
      <div class="ops-ev-time">
        <span>${esc(fmtRelTime(ev.ts))}</span>
        <small class="ops-mono">${esc(fmtClock(ev.ts))}</small>
      </div>
      <div class="ops-ev-main">
        <div class="ops-ev-top">
          <i class="ops-dot ${dotCls}" aria-hidden="true"></i>
          <span class="ops-ev-actor">${esc(ev.actorName)}</span>
          <span class="ops-ev-type">${esc(typeLbl)}</span>
          ${ev.entityId ? `<button type="button" class="ops-ev-entity" data-ops-audit="${esc(ev.entityId)}" title="${tr('Pokaż oś czasu audytu', 'Audit-Zeitachse anzeigen')}">${esc(ev.entityId)}</button>` : ''}
          ${ev.carrier ? `<span class="ops-ev-type">· ${esc(ev.carrier)}</span>` : ''}
        </div>
        <div class="ops-ev-title">${esc(ev.title)}</div>
        ${locText ? `<div class="ops-ev-meta"><span class="ops-mono">${esc(locText)}</span>${ev.reasonCode ? `<span>· ${esc(ev.reasonCode)}</span>` : ''}</div>` : ''}
      </div>
      <div class="ops-ev-right">
        ${deltaHtml}
        <span class="ops-src-lbl">${esc(srcLbl)}</span>
      </div>
    </div>`;
  }

  function renderStreamHtml() {
    const items = buildDisplayStream(STATE.data?.events || []);
    if (!items.length) {
      return `<div class="muted" style="padding:18px 4px;font-size:13px">${tr('Brak operacji spełniających wybrane filtry.', 'Keine Vorgänge für die gewählten Filter.')}</div>`;
    }
    return items.map(item => {
      if (item.kind === 'single') return renderSingleEventHtml(item.ev);
      const lead = item.ev;
      const meta = EVENT_META[lead.eventType] || { pl: lead.eventType, de: lead.eventType, dot: 'is-info' };
      const typeLbl = isDe() ? meta.de : meta.pl;
      const expanded = STATE.expandedRollups.has(item.id);
      const totalDelta = item.children.reduce((s, x) => s + (Number(x.qtyDelta) || 0), 0);
      const entities = [...new Set(item.children.map(x => x.entityId).filter(Boolean))].slice(0, 4);
      const srcMeta = SOURCE_LABELS[lead.source] || SOURCE_LABELS.scanner;

      return `<div class="ops-ev-row">
        <div class="ops-ev-time">
          <span>${esc(fmtRelTime(lead.ts))}</span>
          <small class="ops-mono">${esc(fmtClock(lead.ts))}</small>
        </div>
        <div class="ops-ev-main">
          <div class="ops-ev-top">
            <i class="ops-dot ${meta.dot}" aria-hidden="true"></i>
            <span class="ops-ev-actor">${esc(lead.actorName)}</span>
            <span class="ops-ev-type">${esc(typeLbl)} · ${item.children.length} ${tr('operacje w serii (5 min)', 'Vorgänge in Serie (5 Min.)')}</span>
            ${lead.carrier ? `<span class="ops-ev-type">· ${esc(lead.carrier)}</span>` : ''}
          </div>
          <div class="ops-ev-title">${entities.map(id => `<button type="button" class="ops-ev-entity" data-ops-audit="${esc(id)}">${esc(id)}</button>`).join(' · ')} <button type="button" class="ops-rollup-toggle" data-ops-rollup="${esc(item.id)}" style="margin-left:8px">${expanded ? tr('Zwiń serię', 'Serie ausblenden') : tr('Rozwiń szczegóły', 'Details zeigen')}</button></div>
          ${expanded ? `<div class="ops-rollup-children">${item.children.map(ch => `<div class="ops-rollup-child"><span><b class="ops-mono">${esc(fmtClock(ch.ts))}</b> · ${esc(ch.title)}</span><span class="ops-mono">${ch.fromLoc && ch.toLoc ? `${esc(ch.fromLoc)} → ${esc(ch.toLoc)}` : ''}</span></div>`).join('')}</div>` : ''}
        </div>
        <div class="ops-ev-right">
          ${totalDelta ? `<span class="ops-delta ops-mono ${totalDelta > 0 ? 'is-pos' : 'is-neg'}">${totalDelta > 0 ? '+' : ''}${totalDelta} ${tr('szt.', 'Stk.')}</span>` : ''}
          <span class="ops-src-lbl">${esc(isDe() ? srcMeta.de : srcMeta.pl)}</span>
        </div>
      </div>`;
    }).join('');
  }

  function renderAlertsHtml() {
    const allAlerts = Array.isArray(STATE.data?.alerts) ? STATE.data.alerts : [];
    const alerts = STATE.carrierFilter
      ? allAlerts.filter(a => !a.carrier || a.carrier.toLowerCase() === STATE.carrierFilter.toLowerCase())
      : allAlerts;

    const flashHtml = STATE.lastFlash && (Date.now() - STATE.lastFlash.ts < 12000)
      ? `<div class="ops-action-flash">${svgCheck()}<span>${esc(STATE.lastFlash.text)}</span></div>`
      : '';

    if (!alerts.length) {
      return `${flashHtml}<div class="ops-ok-empty"><i class="ops-dot is-ok"></i><span>${tr('Wszystkie odjazdy w czasie · 0 aktywnych alertów', 'Alle Abholungen im Zeitplan · 0 aktive Alarme')}</span></div>`;
    }

    return flashHtml + alerts.map(a => {
      const isCrit = a.severity === 'critical';
      const title = isDe() ? (a.titleDe || a.titlePl) : a.titlePl;
      const desc = isDe() ? (a.descDe || a.descPl) : a.descPl;
      const acts = Array.isArray(a.suggestedActions) ? a.suggestedActions : ['ping', 'snooze'];
      const btnLabels = {
        ping: tr('Przypomnij', 'Erinnern'),
        reassign: tr('Przepisz', 'Übergeben'),
        split: tr('Podziel partię', 'Charge teilen'),
        snooze: tr('Wycisz 15 min', '15 Min. pausieren'),
        resolve: tr('Zamknij', 'Lösen')
      };
      return `<div class="ops-alert-item ${isCrit ? 'is-crit' : ''}" data-ops-alert="${esc(a.id)}">
        <div class="ops-alert-head">
          <div class="ops-alert-title"><span class="ops-st" style="white-space:normal;align-items:flex-start"><i class="ops-dot ${isCrit ? 'is-crit is-pulse' : 'is-warn'}" style="margin-top:4px"></i><span>${esc(title)}</span></span></div>
          ${a.minutesToCutoff !== undefined && a.minutesToCutoff < 500 ? `<span class="ops-mono" style="font-size:11.5px;font-weight:700;color:${isCrit ? '#dc2626' : '#d97706'};white-space:nowrap">${esc(fmtCutoffLeft(a.minutesToCutoff))}</span>` : ''}
        </div>
        <p class="ops-alert-desc">${esc(desc)}</p>
        <div class="ops-alert-acts">
          ${acts.map((act, idx) => `<button type="button" class="btn ${idx === 0 && isCrit ? 'dark' : 'ghost'}" data-ops-alert-act="${esc(a.id)}:${esc(act)}">${esc(btnLabels[act] || act)}</button>`).join('')}
        </div>
      </div>`;
    }).join('');
  }

  function renderPresenceHtml() {
    const list = Array.isArray(STATE.data?.presence) ? STATE.data.presence : [];
    if (!list.length) {
      return `<div class="muted" style="font-size:12.5px">${tr('Brak aktywnych pracowników na zmianie.', 'Keine aktiven Mitarbeiter in der Schicht.')}</div>`;
    }
    return list.map(w => {
      const dotCls = w.liveStatus === 'critical'
        ? 'is-crit is-pulse'
        : (w.liveStatus === 'warn' ? 'is-warn' : (w.liveStatus === 'free' ? 'is-info' : 'is-ok'));
      const taskTxt = w.activeTask
        ? `${w.activeTask.title}`
        : tr('Dostępny (gotowy do przejęcia zadań)', 'Verfügbar (bereit für Aufgaben)');
      const progTxt = w.activeTask ? `${w.activeTask.doneUnits}/${w.activeTask.totalUnits}` : tr('Wolny', 'Frei');
      const scanTxt = w.lastScanAt ? fmtRelTime(w.lastScanAt) : tr('brak skanu', 'kein Scan');
      return `<div class="ops-pres-row">
        <div class="ops-pres-top">
          <span class="ops-st"><i class="ops-dot ${dotCls}"></i><span>${esc(w.name)}</span></span>
          <span class="ops-mono" style="font-size:12px;font-weight:700">${esc(progTxt)}</span>
        </div>
        <div class="ops-pres-sub">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(taskTxt)}</span>
        </div>
        <div class="ops-pres-sub">
          <span>${esc(w.zone || '')}</span>
          <span class="ops-mono">${tr('Skan:', 'Scan:')} ${esc(scanTxt)}</span>
        </div>
      </div>`;
    }).join('');
  }

  function ensureShell(box) {
    if (box.dataset.opsMounted === '1' && box.querySelector('.ops-wrap')) return;
    box.dataset.opsMounted = '1';
    box.innerHTML = `<div class="ops-wrap">
      <div class="ops-topstrip">
        <div class="ops-topstrip-left" id="ops-topstrip-meta">
          <span class="ops-st"><i class="ops-dot is-ok"></i><span>${tr('Podgląd na żywo', 'Live-Überwachung')}</span></span>
        </div>
        <div class="ops-topstrip-right">
          <button type="button" class="btn ghost" id="ops-btn-audit">${tr('Audyt „Kto to spakował?”', 'Audit „Wer hat gepackt?“')}</button>
          <a class="btn ghost" id="ops-btn-csv" href="/api/ops/export.csv" download="wms-operacje-audyt.csv">${tr('Eksport CSV', 'CSV-Export')}</a>
          <button type="button" class="btn ghost" id="ops-btn-tv">${tr('Tryb TV (hala)', 'TV-Modus (Halle)')}</button>
          <button type="button" class="btn dark" id="ops-btn-newtask">${tr('+ Nowe zadanie / Test alertu', '+ Neue Aufgabe / Alarm-Test')}</button>
        </div>
      </div>

      <div class="ops-radar-bar" id="ops-radar"></div>

      <div class="ops-main-grid">
        <div class="ops-col-left">
          <section class="ops-card">
            <div class="ops-card-head">
              <h3>${tr('Strumień operacji na żywo', 'Live-Vorgangsstream')}</h3>
              <span class="muted ops-mono" style="font-size:12px" id="ops-live-ts"></span>
            </div>
            <div class="ops-filters" id="ops-filters">
              <button type="button" class="ops-fbtn is-on" data-ops-cat="all">${tr('Wszystkie', 'Alle')}</button>
              <button type="button" class="ops-fbtn" data-ops-cat="exceptions">${tr('Wyjątki', 'Ausnahmen')}</button>
              <button type="button" class="ops-fbtn" data-ops-cat="pack">${tr('Pakowanie / Kurier', 'Verpackung / Kurier')}</button>
              <button type="button" class="ops-fbtn" data-ops-cat="inbound">${tr('Przyjęcia', 'Wareneingang')}</button>
              <button type="button" class="ops-fbtn" data-ops-cat="stock">${tr('Przesunięcia / Korekty', 'Umlagerung / Korrektur')}</button>
            </div>
            <div class="ops-tools-row">
              <input type="search" class="ops-search" id="ops-search" placeholder="${tr('Szukaj: SKU, zamówienie, osoba, półka…', 'Suche: SKU, Bestellung, Person, Fach…')}">
              <select class="ops-select" id="ops-worker-sel" aria-label="${tr('Filtruj pracownika', 'Mitarbeiter filtern')}">
                <option value="all">${tr('Wszyscy pracownicy', 'Alle Mitarbeiter')}</option>
              </select>
              <label class="ops-rollup-chk"><input type="checkbox" id="ops-rollup-chk" checked><span>${tr('Grupuj serie (5 min)', 'Serien bündeln (5 Min.)')}</span></label>
            </div>
            <div class="ops-stream" id="ops-stream-list"></div>
          </section>
        </div>

        <div class="ops-col-right">
          <section class="ops-card">
            <div class="ops-card-head">
              <h3>${tr('Alerty SLA i bezczynności', 'SLA- & Leerlauf-Alarme')}</h3>
              <span class="ops-mono muted" style="font-size:12px" id="ops-alerts-cnt"></span>
            </div>
            <div class="ops-alerts-list" id="ops-alerts-list"></div>
          </section>

          <section class="ops-card">
            <div class="ops-card-head">
              <h3>${tr('Kto co teraz robi', 'Live-Anwesenheit')}</h3>
              <span class="muted" style="font-size:12px">${tr('Zmiana I', 'Schicht I')}</span>
            </div>
            <div class="ops-presence-list" id="ops-presence-list"></div>
          </section>
        </div>
      </div>
    </div>`;

    // Delegowane handlery podpięte raz na trwały szkielet (brak migania i utraty focusu)
    box.querySelector('#ops-filters')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-ops-cat]');
      if (!btn) return;
      STATE.category = btn.dataset.opsCat || 'all';
      updateInPlace(box, true);
    });

    box.querySelector('#ops-radar')?.addEventListener('click', e => {
      const card = e.target.closest('[data-ops-carrier]');
      if (!card) return;
      const c = card.dataset.opsCarrier || '';
      STATE.carrierFilter = (STATE.carrierFilter.toLowerCase() === c.toLowerCase()) ? '' : c;
      updateInPlace(box, true);
    });

    box.querySelector('#ops-search')?.addEventListener('input', e => {
      STATE.search = e.target.value || '';
      updateInPlace(box, true);
    });

    box.querySelector('#ops-worker-sel')?.addEventListener('change', e => {
      STATE.workerFilter = e.target.value || 'all';
      updateInPlace(box, true);
    });

    box.querySelector('#ops-rollup-chk')?.addEventListener('change', e => {
      STATE.rollup = Boolean(e.target.checked);
      updateInPlace(box, true);
    });

    box.querySelector('#ops-stream-list')?.addEventListener('click', e => {
      const audBtn = e.target.closest('[data-ops-audit]');
      if (audBtn) {
        openAuditModal(audBtn.dataset.opsAudit || '');
        return;
      }
      const rolBtn = e.target.closest('[data-ops-rollup]');
      if (rolBtn) {
        const gid = rolBtn.dataset.opsRollup;
        if (STATE.expandedRollups.has(gid)) STATE.expandedRollups.delete(gid);
        else STATE.expandedRollups.add(gid);
        updateInPlace(box, true);
      }
    });

    box.querySelector('#ops-alerts-list')?.addEventListener('click', async e => {
      const btn = e.target.closest('[data-ops-alert-act]');
      if (!btn || btn.disabled) return;
      const [alertId, action] = String(btn.dataset.opsAlertAct || '').split(':');
      if (!alertId || !action) return;
      btn.disabled = true;
      await triggerAlertAction(alertId, action, box);
    });

    box.querySelector('#ops-btn-audit')?.addEventListener('click', () => openAuditModal('ZAM-24319'));
    box.querySelector('#ops-btn-tv')?.addEventListener('click', () => toggleTvMode());
    box.querySelector('#ops-btn-newtask')?.addEventListener('click', () => openNewTaskModal());
  }

  function updateInPlace(box, force = false) {
    if (!box) return;
    ensureShell(box);
    const d = STATE.data;

    // Aktualizacja przycisków filtrów
    box.querySelectorAll('#ops-filters [data-ops-cat]').forEach(b => {
      b.classList.toggle('is-on', b.dataset.opsCat === STATE.category);
    });

    const tvBtn = box.querySelector('#ops-btn-tv');
    if (tvBtn) {
      tvBtn.textContent = STATE.tvMode ? tr('Wyjdź z trybu TV (Esc)', 'TV-Modus beenden (Esc)') : tr('Tryb TV (hala)', 'TV-Modus (Halle)');
    }

    const csvLink = box.querySelector('#ops-btn-csv');
    if (csvLink) {
      const params = new URLSearchParams();
      if (STATE.search.trim()) params.set('q', STATE.search.trim());
      if (STATE.carrierFilter) params.set('carrier', STATE.carrierFilter);
      csvLink.href = '/api/ops/export.csv' + (params.toString() ? '?' + params.toString() : '');
    }

    if (!d) {
      const sl = box.querySelector('#ops-stream-list');
      if (sl) sl.innerHTML = `<div class="muted" style="padding:16px 4px">${tr('Ładowanie strumienia operacji…', 'Vorgänge werden geladen…')}</div>`;
      return;
    }

    // Aktualizacja opcji pracowników bez resetu wybranej wartości
    const wSel = box.querySelector('#ops-worker-sel');
    if (wSel) {
      const names = [...new Set([
        ...(d.workers || []).map(w => w.name),
        ...(d.events || []).map(e => e.actorName)
      ].filter(Boolean))];
      const curOpts = [...wSel.options].slice(1).map(o => o.value).join('|');
      const nextOpts = names.join('|');
      if (curOpts !== nextOpts) {
        const keep = STATE.workerFilter;
        wSel.innerHTML = `<option value="all">${tr('Wszyscy pracownicy', 'Alle Mitarbeiter')}</option>` +
          names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
        wSel.value = names.includes(keep) ? keep : 'all';
      }
    }

    const metaEl = box.querySelector('#ops-topstrip-meta');
    if (metaEl) {
      const k = d.kpis || {};
      const crit = Number(k.criticalAlerts) || 0;
      const warn = Number(k.warnAlerts) || 0;
      const dotCls = crit > 0 ? 'is-crit is-pulse' : (warn > 0 ? 'is-warn' : 'is-ok');
      const alertLbl = crit > 0
        ? (isDe() ? `${crit} kritische SLA-Alarme` : `${crit} pilne alerty SLA`)
        : (warn > 0 ? (isDe() ? `${warn} Hinweise` : `${warn} ostrzeżenia`) : tr('Wszystkie odjazdy w czasie', 'Alle Abholungen im Zeitplan'));
      metaEl.innerHTML = `
        <span class="ops-st"><i class="ops-dot ${dotCls}"></i><span>${esc(alertLbl)}</span></span>
        <span class="muted">·</span>
        <span class="muted">${tr('Otwarte zadania:', 'Offene Aufgaben:')} <b class="ops-mono" style="color:var(--ink)">${k.openTasks || 0}</b></span>
        <span class="muted">·</span>
        <span class="muted">${tr('Ostatnia godzina:', 'Letzte Stunde:')} <b class="ops-mono" style="color:var(--ink)">${k.eventsLastHour || 0}</b></span>
        ${STATE.carrierFilter ? `<span class="muted">·</span><button type="button" class="ops-rollup-toggle" id="ops-clear-car">${tr('Filtr kuriera:', 'Kurierfilter:')} ${esc(STATE.carrierFilter)} ×</button>` : ''}`;
      metaEl.querySelector('#ops-clear-car')?.addEventListener('click', () => {
        STATE.carrierFilter = '';
        updateInPlace(box, true);
      });
    }

    const tsEl = box.querySelector('#ops-live-ts');
    if (tsEl) tsEl.textContent = `${tr('Odświeżono', 'Aktualisiert')} ${fmtClock(d.serverNow)}`;

    const radarEl = box.querySelector('#ops-radar');
    if (radarEl) radarEl.innerHTML = renderRadarHtml();

    const streamEl = box.querySelector('#ops-stream-list');
    if (streamEl) streamEl.innerHTML = renderStreamHtml();

    const alertsCntEl = box.querySelector('#ops-alerts-cnt');
    if (alertsCntEl) alertsCntEl.textContent = `${(d.alerts || []).length} ${tr('akt.', 'akt.')}`;

    const alertsEl = box.querySelector('#ops-alerts-list');
    if (alertsEl) alertsEl.innerHTML = renderAlertsHtml();

    const presEl = box.querySelector('#ops-presence-list');
    if (presEl) presEl.innerHTML = renderPresenceHtml();
  }

  /* ==================== Akcje ratunkowe, Audyt, Nowe zadanie, Tryb TV ==================== */

  async function triggerAlertAction(alertId, action, box) {
    try {
      const r = await fetch(`/api/ops/alerts/${encodeURIComponent(alertId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, actorName: getCurrentUser(), minutes: 15, plan:dispatchQuery() })
      });
      const d = await r.json();
      if (!r.ok || !d?.ok) throw new Error(d?.error || 'Błąd wykonania akcji SLA');
      if (d.state) await fetchState({force:true});
      STATE.lastFlash = { text: d.summary || tr('Zapisano akcję w audycie', 'Aktion im Audit gespeichert'), ts: Date.now() };
      updateNavAndBell();
      updateInPlace(box || document.getElementById('v-ops'), true);
      callToast(d.summary || tr('Wykonano akcję ratunkową', 'Maßnahme ausgeführt'));
    } catch (err) {
      callToast(err?.message || tr('Nie udało się wykonać akcji', 'Aktion fehlgeschlagen'));
      updateInPlace(box || document.getElementById('v-ops'), true);
    }
  }

  function openAuditModal(initialQuery = '') {
    callModal(`<div class="ops-modal">
      <div class="ops-card-head" style="margin-bottom:6px">
        <h2 style="margin:0;font-size:18px">${tr('Audyt „Kto to spakował?”', 'Audit „Wer hat gepackt?“')}</h2>
        <button type="button" class="btn ghost" data-act="close">${tr('Zamknij', 'Schließen')}</button>
      </div>
      <p class="muted" style="font-size:13px;margin:0 0 10px">${tr('Wpisz numer zamówienia, SKU lub nazwisko pracownika, aby zobaczyć pełną oś czasu z dokładnymi godzinami i lokalizacjami.', 'Bestellnummer, SKU oder Namen eingeben, um die komplette Zeitachse zu sehen.')}</p>
      <div class="ops-tools-row" style="margin-bottom:8px">
        <input type="search" class="ops-search" id="ops-audit-q" value="${esc(initialQuery)}" placeholder="np. ZAM-24319, SKU-1025, Kamil…">
        <button type="button" class="btn dark" id="ops-audit-run">${tr('Szukaj', 'Suchen')}</button>
        <a class="btn ghost" id="ops-audit-csv" href="/api/ops/export.csv?q=${encodeURIComponent(initialQuery)}" download="wms-audyt.csv">${tr('Eksport CSV', 'CSV-Export')}</a>
      </div>
      <div id="ops-audit-body"><div class="muted" style="padding:14px 0">${tr('Ładowanie historii audytu…', 'Audit-Verlauf wird geladen…')}</div></div>
    </div>`);

    const runQuery = async () => {
      const q = (document.getElementById('ops-audit-q')?.value || '').trim();
      const csvA = document.getElementById('ops-audit-csv');
      if (csvA) csvA.href = '/api/ops/export.csv' + (q ? '?q=' + encodeURIComponent(q) : '');
      const bodyEl = document.getElementById('ops-audit-body');
      if (!bodyEl) return;
      try {
        const r = await fetch('/api/ops/audit?q=' + encodeURIComponent(q), { cache: 'no-store' });
        const d = await r.json();
        if (!r.ok || !d?.ok) throw new Error(d?.error || 'Błąd odczytu audytu');
        const s = d.summary || {};
        const tl = Array.isArray(d.timeline) ? d.timeline : [];
        bodyEl.innerHTML = `
          <div class="ops-audit-roles">
            <div class="ops-audit-role"><small>${tr('Skompletował', 'Kommissioniert von')}</small><b>${esc(s.picker || '—')}</b></div>
            <div class="ops-audit-role"><small>${tr('Spakował', 'Verpackt von')}</small><b>${esc(s.packer || '—')}</b></div>
            <div class="ops-audit-role"><small>${tr('Wydał kurierowi', 'Übergeben von')}</small><b>${esc(s.handover || '—')}</b></div>
          </div>
          <div class="ops-timeline">
            ${tl.length ? tl.map(ev => {
              const m = EVENT_META[ev.eventType] || { pl: ev.eventType, de: ev.eventType, dot: 'is-muted' };
              return `<div class="ops-tl-item">
                <div class="ops-mono" style="font-weight:700">${esc(fmtClock(ev.ts))}</div>
                <div>
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <i class="ops-dot ${m.dot}"></i>
                    <b>${esc(ev.actorName)}</b>
                    <span class="muted">${esc(isDe() ? m.de : m.pl)}</span>
                    <span class="ops-mono" style="color:var(--ac)">${esc(ev.entityId)}</span>
                  </div>
                  <div style="margin-top:2px">${esc(ev.title)}</div>
                  ${(ev.fromLoc || ev.toLoc) ? `<div class="muted ops-mono" style="font-size:11.5px;margin-top:2px">${esc(ev.fromLoc || '—')} → ${esc(ev.toLoc || '—')}</div>` : ''}
                </div>
              </div>`;
            }).join('') : `<div class="muted" style="padding:10px 0">${tr('Brak zdarzeń pasujących do zapytania.', 'Keine passenden Vorgänge gefunden.')}</div>`}
          </div>`;
      } catch (err) {
        bodyEl.innerHTML = `<div class="muted" style="color:#dc2626">${esc(err?.message || 'Błąd')}</div>`;
      }
    };

    document.getElementById('ops-audit-run')?.addEventListener('click', runQuery);
    document.getElementById('ops-audit-q')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); runQuery(); }
    });
    runQuery();
  }

  function openNewTaskModal() {
    const workers = Array.isArray(STATE.data?.workers) && STATE.data.workers.length
      ? STATE.data.workers
      : [{ id: 'W-KAMIL', name: 'Kamil K.' }, { id: 'W-OLA', name: 'Ola M.' }, { id: 'W-MAREK', name: 'Marek S.' }];

    callModal(`<div class="ops-modal">
      <div class="ops-card-head" style="margin-bottom:6px">
        <h2 style="margin:0;font-size:18px">${tr('Nowe zadanie / Test alertu SLA', 'Neue Aufgabe / SLA-Alarm-Test')}</h2>
        <button type="button" class="btn ghost" data-act="close">${tr('Zamknij', 'Schließen')}</button>
      </div>
      <div class="ops-card" style="background:var(--surface2);margin-bottom:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
          <div>
            <b style="font-size:13.5px">${tr('Szybki test alertu: InPost 0/5 po 15 min', 'Schnelltest: InPost 0/5 nach 15 Min.')}</b>
            <div class="muted" style="font-size:12px;margin-top:2px">${tr('Przywraca scenariusz: Kamil K. ma 5 paczek do odjazdu InPost za 15 min (okno 30 min) i nadal 0/5.', 'Stellt das Szenario wieder her: 5 Pakete InPost, nach 15 Min. noch 0/5.')}</div>
          </div>
          <button type="button" class="btn dark" id="ops-sim-inpost">${tr('Uruchom test alertu', 'Alarm-Test starten')}</button>
        </div>
      </div>
      <form id="ops-newtask-form">
        <div class="cf-grid2">
          <label class="cf-field">${tr('Nazwa zadania', 'Aufgabe')}<input type="text" name="title" required value="${tr('Spakuj 5 paczek do odjazdu InPost', '5 Pakete für InPost verpacken')}"></label>
          <label class="cf-field">${tr('Kurier', 'Paketdienst')}<select name="carrier" class="ops-select"><option value="InPost">InPost</option><option value="DPD">DPD</option><option value="DHL">DHL</option></select></label>
          <label class="cf-field">${tr('Pracownik', 'Mitarbeiter')}<select name="workerId" class="ops-select">${workers.map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('')}</select></label>
          <label class="cf-field">${tr('Liczba paczek / sztuk', 'Anzahl Pakete')}<input type="number" name="totalUnits" min="1" max="100" value="5"></label>
          <label class="cf-field">${tr('Okno do odjazdu (min)', 'Zeitfenster (Min.)')}<input type="number" name="windowMin" min="10" max="180" value="30"></label>
          <label class="cf-field">${tr('Symuluj upływ bez startu (min)', 'Leerlauf simulieren (Min.)')}<input type="number" name="simulateElapsedMin" min="0" max="60" value="0"></label>
        </div>
        <div class="cf-actions" style="justify-content:flex-end">
          <button type="button" class="btn ghost" data-act="close">${tr('Anuluj', 'Abbrechen')}</button>
          <button type="submit" class="btn dark" id="ops-nt-submit">${tr('Utwórz zadanie', 'Aufgabe erstellen')}</button>
        </div>
      </form>
    </div>`);

    document.getElementById('ops-sim-inpost')?.addEventListener('click', async () => {
      try {
        const r = await fetch('/api/ops/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preset: 'inpost_idle_demo', actorName: getCurrentUser() })
        });
        const d = await r.json();
        if (!r.ok || !d?.ok) throw new Error(d?.error || 'Błąd testu alertu');
        await fetchState({force:true});
        callClose();
        updateNavAndBell();
        updateInPlace(document.getElementById('v-ops'), true);
        callToast(tr('Aktywowano test alertu InPost (0/5 po 15 min)', 'InPost-Alarm-Test aktiviert (0/5 nach 15 Min.)'));
      } catch (err) {
        callToast(err?.message || 'Błąd');
      }
    });

    document.getElementById('ops-newtask-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      payload.totalUnits = Number(payload.totalUnits) || 5;
      payload.windowMin = Number(payload.windowMin) || 30;
      payload.simulateElapsedMin = Number(payload.simulateElapsedMin) || 0;
      payload.actorName = getCurrentUser();
      try {
        const r = await fetch('/api/ops/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const d = await r.json();
        if (!r.ok || !d?.ok) throw new Error(d?.error || 'Błąd tworzenia zadania');
        await fetchState({force:true});
        callClose();
        updateNavAndBell();
        updateInPlace(document.getElementById('v-ops'), true);
        callToast(tr('Dodano nowe zadanie operacyjne', 'Neue Aufgabe erstellt'));
      } catch (err) {
        callToast(err?.message || 'Błąd');
      }
    });
  }

  function toggleTvMode(force) {
    STATE.tvMode = typeof force === 'boolean' ? force : !STATE.tvMode;
    document.body.classList.toggle('ops-tv-on', STATE.tvMode);
    const box = document.getElementById('v-ops');
    if (box) updateInPlace(box, true);
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && STATE.tvMode) {
      toggleTvMode(false);
    }
  });

  /* ==================== Kompaktowy widget na Pulpicie (#home) ==================== */

  function renderHomeWidgetInner() {
    const d = STATE.data;
    const events = Array.isArray(d?.events) ? d.events.slice(0, 6) : [];
    const alerts = Array.isArray(d?.alerts) ? d.alerts : [];
    const crit = alerts.filter(a => a.severity === 'critical').length;
    const dotCls = crit > 0 ? 'is-crit is-pulse' : (alerts.length > 0 ? 'is-warn' : 'is-ok');
    const stTxt = crit > 0
      ? (isDe() ? `${crit} kritische SLA-Alarme` : `${crit} pilny alert SLA`)
      : (alerts.length > 0 ? (isDe() ? `${alerts.length} SLA-Hinweise` : `${alerts.length} ostrzeżenia SLA`) : tr('Wszystkie odjazdy w czasie', 'Alle Abholungen im Zeitplan'));

    const rowsHtml = events.length
      ? events.map(ev => {
          const m = EVENT_META[ev.eventType] || { dot: 'is-muted' };
          const dCls = ev.severity === 'critical' ? 'is-crit is-pulse' : (ev.severity === 'warn' ? 'is-warn' : m.dot);
          const deltaTxt = ev.qtyBefore !== null && ev.qtyBefore !== undefined && ev.qtyAfter !== null && ev.qtyAfter !== undefined
            ? `${ev.qtyBefore}→${ev.qtyAfter}`
            : (Number(ev.qtyDelta) ? `${ev.qtyDelta > 0 ? '+' : ''}${ev.qtyDelta}` : (ev.carrier || ''));
          return `<div class="wk-ops-row">
            <span class="ops-mono muted" style="font-size:11.5px">${esc(fmtShortClock(ev.ts))}</span>
            <span class="wk-ops-txt"><i class="ops-dot ${dCls}" style="margin-right:6px"></i><b>${esc(ev.actorName)}</b> · ${esc(ev.title)}</span>
            <span class="ops-mono muted" style="font-size:11.5px">${esc(deltaTxt)}</span>
          </div>`;
        }).join('')
      : `<div class="muted" style="font-size:12.5px;padding:8px 0">${tr('Ładowanie ostatnich operacji…', 'Letzte Vorgänge werden geladen…')}</div>`;

    return `<div class="wk-card-head">
        <h2>${tr('Ostatnie operacje na żywo', 'Letzte Live-Vorgänge')}</h2>
        <div style="display:inline-flex;align-items:center;gap:12px;flex-wrap:wrap">
          <span class="ops-st" style="font-size:12px"><i class="ops-dot ${dotCls}"></i><span>${esc(stTxt)}</span></span>
          <button type="button" class="wk-link" data-go="ops">${tr('Operacje na żywo', 'Live-Vorgänge')} →</button>
        </div>
      </div>
      <div class="wk-ops-list">${rowsHtml}</div>`;
  }

  function renderHomeWidgetHtml() {
    return `<section class="wk-block wk-ops" id="home-ops-widget">${renderHomeWidgetInner()}</section>`;
  }

  function updateHomeWidget() {
    const el = document.getElementById('home-ops-widget');
    if (el) el.innerHTML = renderHomeWidgetInner();
  }

  /* ==================== Rejestracja realnych akcji WMS (POST /api/ops/event) ==================== */

  function logEvent(payload = {}) {
    if (typeof aiServerMode !== 'undefined' && !aiServerMode) return Promise.resolve(null);
    const body = {
      actorName: payload.actorName || getCurrentUser(),
      source: payload.source || 'panel',
      ...payload
    };
    STATE.lastLegacyDedup = { key: `${body.eventType}:${body.entityId || ''}`, at: Date.now() };
    return fetch('/api/ops/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(r => r.ok ? r.json() : null)
      .then(async d => {
        if (d?.state) {
          await fetchState({force:true});
          updateNavAndBell();
          if (getCurView() === 'ops') updateInPlace(document.getElementById('v-ops'), true);
          if (getCurView() === 'home') updateHomeWidget();
        }
        return d;
      })
      .catch(() => null);
  }

  function logFromLegacy(type, txt, deltaStr = '', actorName = '') {
    if (Date.now() - STATE.lastLegacyDedup.at < 450) return;
    const t = String(type || '').toLowerCase();
    const text = String(txt || '').trim();
    if (!text) return;

    let eventType = 'STOCK_ADJUST';
    let entityType = 'sku';
    if (t.includes('przyjęc') || t.includes('zakup')) { eventType = 'INBOUND_RECEIVE'; entityType = 'lpn'; }
    else if (t.includes('odkładan')) { eventType = 'PUTAWAY'; entityType = 'lpn'; }
    else if (t.includes('pakowan') || t.includes('etykiet') || t.includes('wysyłk')) { eventType = 'PACK_COMPLETE'; entityType = 'order'; }
    else if (t.includes('kurier') || t.includes('wydan')) { eventType = 'CARRIER_HANDOVER'; entityType = 'carrier'; }
    else if (t.includes('komplet') || t.includes('skan')) { eventType = 'PICK_SCAN'; entityType = 'order'; }
    else if (t.includes('przesun') || t.includes('półk') || t.includes('lokal')) { eventType = 'MOVE_BIN'; entityType = 'sku'; }
    else if (t.includes('odpis') || t.includes('korekt') || t.includes('inwent')) { eventType = 'STOCK_ADJUST'; entityType = 'sku'; }
    else if (t.includes('brak')) { eventType = 'SHORT_PICK'; entityType = 'order'; }
    else if (t.includes('zadani') || t.includes('przydz') || t.includes('pracown')) { eventType = 'TASK_ASSIGN'; entityType = 'task'; }
    else return; // nie zaśmiecaj strumienia zdarzeniami czysto informacyjnymi (np. zmiana motywu)

    const idMatch = text.match(/\b((?:ZAM|SKU|LPN|PZ|PO|TSK)[-\w]+)\b/i);
    const carMatch = text.match(/\b(InPost|DPD|DHL|UPS|GLS|Orlen)\b/i);
    const numDelta = Number(String(deltaStr || '').replace(/[^\d.-]/g, ''));

    logEvent({
      actorName: actorName || getCurrentUser(),
      eventType,
      entityType,
      entityId: idMatch ? idMatch[1] : (carMatch ? carMatch[1] : 'WMS'),
      title: text,
      qtyDelta: Number.isFinite(numDelta) ? numDelta : 0,
      carrier: carMatch ? carMatch[1] : '',
      source: 'panel'
    });
  }

  /* ==================== Publiczny interfejs modułu ==================== */

  function render(box) {
    if (!box) return;
    STATE.mountedBox = box;
    if (STATE.tvMode) document.body.classList.add('ops-tv-on');
    ensureShell(box);
    updateInPlace(box, true);
    startPolling();
    if (!STATE.data) fetchState({ force: true });
  }

  async function init() {
    startPolling();
    return fetchState({ force: true });
  }

  global.wmsOpsLog = logEvent;
  global.wmsOpsLogFromLegacy = logFromLegacy;
  global.WMS_OPS = {
    init,
    render,
    refresh: () => fetchState({ force: true }),
    getState: () => STATE.data,
    getBadgeCount,
    getCriticalAlerts,
    renderHomeWidgetHtml,
    updateHomeWidget,
    openAudit: openAuditModal,
    openNewTaskModal,
    toggleTvMode,
    logEvent
  };
})(window);
