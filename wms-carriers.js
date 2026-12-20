/* ============================================================================
 * Magazyn WMS — Moduł: Centrum Kurierów (v2.9.0)
 * 4 zakładki:
 *  1) Odbiory dzisiaj (Wysyłka / Outbound) — KPI, Cut-off na żywo, alerty,
 *     auto-propozycje, karty z logo PNG, Powiadom halę, Manifest Code 128,
 *     Kontrola odbioru ze skanerem i przenoszeniem nieodebranych, Zamów podjazd.
 *  2) Dostawy DO magazynu (Inbound / Awizacje) — separacja od wysyłek,
 *     tabela produktów w dostawie (EAN / Brak EAN / FEFO / SSCC z ASN),
 *     realne wolne miejsca w strefach WMS, integracja z Przyjęciami (PZ).
 *  3) Kalendarz kurierów i ramp (Dzień z algorytmem sub-lanes bez nakładania,
 *     Agenda/Lista, Tydzień, inteligentne rozwiązywanie kolizji + modal szczegółów).
 *  4) Historia, statystyki punktualności (30/90 dni) i Konta przewoźników
 *     (Multi-tenant per firma, szyfrowanie AES-256-GCM, 7 przewoźników).
 * ============================================================================ */
(function (global) {
  'use strict';

  const LS_COMPANY_KEY = 'wms_carriers_company_v1';
  const DAYS_PL = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb'];

  const ui = {
    companyId: (() => { try { return localStorage.getItem(LS_COMPANY_KEY) || 'company_alfa'; } catch { return 'company_alfa'; } })(),
    tab: 'outbound',       // 'outbound' | 'inbound' | 'calendar' | 'settings'
    subTab4: 'history',    // 'history' | 'accounts'
    inbFilter: 'all',      // 'all' | 'today' | 'tomorrow' | 'week' | 'alert'
    calMode: 'day',        // 'day' | 'agenda' | 'week'
    calDate: '',
    calFilter: { outbound: true, inbound: true, alerts: true },
    expandedInbound: {},   // deliveryId -> boolean
    histDays: 30,
    histProvider: 'all',
    state: null,
    loading: false,
    error: '',
    busyAction: '',
    testResults: {},       // provider -> { ok, message, latencyMs, mode }
    countdownTimer: null,
    loadSeq: 0
  };

  /* -------------------- Pomocniki -------------------- */

  function e(s) {
    return typeof esc === 'function'
      ? esc(String(s ?? ''))
      : String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function todayStr() {
    if (ui.state?.today) return ui.state.today;
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function addDaysIso(baseIso, delta) {
    const [y, m, d] = String(baseIso || todayStr()).split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function hmToMin(hm) {
    const m = String(hm || '').match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }

  function minToHm(total) {
    const c = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
    return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
  }

  function calcCutoff(windowStart, bufferMin) {
    const s = hmToMin(windowStart);
    return s === null ? '' : minToHm(s - Math.max(0, Number(bufferMin) || 0));
  }

  function isValidTimeWindow(windowStart, windowEnd) {
    const s = hmToMin(windowStart);
    const en = hmToMin(windowEnd);
    return s !== null && en !== null && en > s;
  }

  function fmtTimeShort(isoStr) {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 5);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function fmtDateLabel(dateIso) {
    const t = todayStr();
    if (dateIso === t) return 'Dziś';
    if (dateIso === addDaysIso(t, 1)) return 'Jutro';
    if (dateIso === addDaysIso(t, -1)) return 'Wczoraj';
    const [y, m, d] = String(dateIso || '').split('-');
    return d && m ? `${d}.${m}.${y}` : String(dateIso || '');
  }

  function carrierLogoHtml(provider, displayName) {
    const nameMap = {
      inpost: 'InPost',
      dpd: 'DPD',
      dhl: 'DHL',
      gls: 'GLS',
      ups: 'UPS',
      orlen: 'Orlen Paczka',
      pallet: displayName || 'Spedycja paletowa'
    };
    const key = nameMap[String(provider || '').toLowerCase()] || displayName || provider;
    if (typeof LOGO !== 'undefined' && LOGO.car) {
      return LOGO.car(key);
    }
    return `<b>${e(key)}</b>`;
  }

  function pickupStatusMeta(status) {
    return ({
      confirmed_api: { label: 'Potwierdzony (API)', cls: 'p-g' },
      schedule: { label: 'Harmonogram stały', cls: 'p-b' },
      pending: { label: 'Oczekuje', cls: 'p-o' },
      loading: { label: 'W trakcie załadunku', cls: 'p-v' },
      collected: { label: 'Odebrany', cls: 'p-g' },
      collected_partial: { label: 'Odebrany (braki)', cls: 'p-r' },
      delayed: { label: 'Opóźniony', cls: 'p-r' }
    })[status] || { label: status || 'Oczekuje', cls: 'p-n' };
  }

  function inboundStatusMeta(status) {
    return ({
      at_ramp: { label: 'Na rampie', cls: 'p-o' },
      in_transit: { label: 'W doręczeniu', cls: 'p-b' },
      hub: { label: 'Sortownia', cls: 'p-v' },
      scheduled: { label: 'Awizowana', cls: 'p-n' },
      received: { label: 'Przyjęta (PZ)', cls: 'p-g' }
    })[status] || { label: status || 'Awizowana', cls: 'p-n' };
  }

  function historyStatusMeta(status) {
    return ({
      on_time: { label: 'Na czas', cls: 'p-g' },
      delayed: { label: 'Opóźniony', cls: 'p-r' },
      discrepancy: { label: 'Rozbieżność', cls: 'p-o' }
    })[status] || { label: status || '—', cls: 'p-n' };
  }

  /* -------------------- Realna zajętość stref WMS dla dostaw Inbound -------------------- */

  function computeZoneCapacity(targetZone, palletsRequired = 1, delivery = null) {
    const req = Math.max(1, Number(palletsRequired) || 1);
    const zNorm = String(targetZone || 'Strefa 1')
      .replace(/Strefa\s*A/i, 'Strefa 1')
      .replace(/Strefa\s*B/i, 'Strefa 2')
      .replace(/Strefa\s*C/i, 'Strefa 3');

    let freeTotal = 0;
    let freePalletLevel = 0;
    let zoneTotal = 0;

    if (typeof ALL !== 'undefined' && typeof locMap !== 'undefined' && typeof zone === 'function' && typeof okLoc === 'function') {
      for (const loc of ALL) {
        if (zone(loc) !== zNorm) continue;
        zoneTotal++;
        if (!locMap[loc] && okLoc({ loc })) {
          freeTotal++;
          if (loc.endsWith('1') || loc.endsWith('3')) freePalletLevel++;
        }
      }
    } else {
      zoneTotal = 36;
      freeTotal = 12;
      freePalletLevel = 6;
    }

    // Sprawdź, czy na tej samej rampie i w tej samej dacie jest kolizja z odbiorem Outbound (bufor przy rampie)
    const collisions = (ui.state?.collisions || []).filter(c =>
      delivery && c.date === delivery.date && Number(c.ramp) === Number(delivery.ramp) &&
      c.items.some(it => it.id === delivery.id)
    );

    const effectiveRampSlots = delivery && typeof delivery.zoneReserveHint === 'number' && collisions.length
      ? delivery.zoneReserveHint
      : freePalletLevel;

    const isShort = effectiveRampSlots < req;
    return {
      zone: zNorm,
      zoneTotal,
      freeTotal,
      freePalletLevel,
      effectiveFree: effectiveRampSlots,
      required: req,
      hasCollision: collisions.length > 0,
      alert: isShort,
      text: isShort
        ? `Brak wolnych miejsc przy Rampie ${delivery?.ramp || ''} / ${zNorm} (wymagane ${req}, wolne ${effectiveRampSlots}) — przygotuj strefę!`
        : `${zNorm}: ${freePalletLevel} wolnych miejsc paletowych (${freeTotal} półek wolnych w WMS) ✓`
    };
  }

  /* -------------------- Komunikacja z API /api/carriers/* -------------------- */

  async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      throw new Error(data?.error || `Błąd serwera (${res.status})`);
    }
    return data;
  }

  function updateNavBadgeOnly() {
    const btnEl = document.querySelector('#nav button[data-go="carriers"]');
    if (!btnEl) return;
    btnEl.querySelector('em')?.remove();
    const n = getBadgeCount();
    if (n) btnEl.insertAdjacentHTML('beforeend', `<em>${n}</em>`);
  }

  async function loadState(companyIdOverride = null, silent = false) {
    const cid = companyIdOverride || ui.companyId || 'company_alfa';
    const seq = ++ui.loadSeq;
    ui.loading = !silent;
    ui.error = '';
    if (!silent && !ui.state && typeof cur !== 'undefined' && cur === 'carriers') renderIntoCurrentBox();
    try {
      const data = await apiFetch(`/api/carriers/state?companyId=${encodeURIComponent(cid)}`);
      if (seq !== ui.loadSeq) return data;
      ui.state = data;
      ui.companyId = data.company?.id || cid;
      if (!ui.calDate) ui.calDate = data.today || todayStr();
      try { localStorage.setItem(LS_COMPANY_KEY, ui.companyId); } catch {}
      ui.loading = false;
      updateNavBadgeOnly();
      if (typeof cur !== 'undefined' && cur === 'carriers') renderIntoCurrentBox();
      return data;
    } catch (err) {
      if (seq !== ui.loadSeq) return null;
      ui.loading = false;
      ui.error = err?.message || 'Nie udało się pobrać danych Centrum Kurierów.';
      if (typeof cur !== 'undefined' && cur === 'carriers') renderIntoCurrentBox();
      return null;
    }
  }

  function renderIntoCurrentBox() {
    const box = document.getElementById('v-carriers');
    if (box) render(box);
  }

  function getBadgeCount() {
    if (!ui.state) return 0;
    const t = todayStr();
    const uncollected = (ui.state.pickups || []).filter(p =>
      p.date === t && !['collected', 'collected_partial', 'cancelled'].includes(p.status)
    ).length;
    const alerts = (ui.state.alerts || []).length;
    // Pokazujemy unikalną liczbę aktywnych spraw (nieodebrane odbiory + ewentualne osobne kolizje)
    return uncollected || alerts;
  }

  /* -------------------- Odliczanie na żywo Cut-off -------------------- */

  function computeNearestCutoff() {
    const t = todayStr();
    const nowDt = new Date();
    const nowMin = nowDt.getHours() * 60 + nowDt.getMinutes();
    const openToday = (ui.state?.pickups || [])
      .filter(p => p.date === t && !['collected', 'collected_partial', 'cancelled'].includes(p.status))
      .map(p => {
        const cut = calcCutoff(p.windowStart, p.cutoffBufferMin ?? 30);
        const cutMin = hmToMin(cut);
        const diff = cutMin !== null ? cutMin - nowMin : 0;
        const missing = Math.max(0, (Number(p.declaredCount) || 0) - (Number(p.readyCount) || 0));
        return { pickup: p, cut, cutMin, diff, missing };
      })
      .sort((a, b) => (a.cutMin ?? 9999) - (b.cutMin ?? 9999));

    if (!openToday.length) {
      const next=wmsDispatchPlan().find(r=>r.minutesLeft>0);
      return { empty:true, main: next?next.carrier+' '+next.clock:'Po terminie',sub:'Plan WMS · brak otwartych rezerwacji',tone:'ok' };
    }
    const upcoming = openToday.find(x => x.diff > 0);
    if (upcoming) {
      const h = Math.floor(upcoming.diff / 60);
      const m = upcoming.diff % 60;
      const timeTxt = h > 0 ? `${h} h ${m} min` : `${m} min`;
      const unit = upcoming.pickup.cargoType === 'pallets' ? 'palet' : 'paczek';
      return {
        empty: false,
        pickup: upcoming.pickup,
        main: `${upcoming.pickup.providerName} za ${timeTxt}`,
        sub: upcoming.missing > 0
          ? `Cut-off ${upcoming.cut} · brakuje ${upcoming.missing} ${unit}`
          : `Cut-off ${upcoming.cut} · Komplet gotowy ✓`,
        tone: upcoming.diff <= 45 ? 'warn' : 'ok'
      };
    }
    // Wszystkie otwarte odbiory są już po czasie Cut-off
    const target = openToday.find(x => x.pickup.status !== 'delayed') || openToday[0];
    const late = Math.abs(target.diff);
    const h = Math.floor(late / 60);
    const m = late % 60;
    const lateTxt = h > 0 ? `${h} h ${m} min` : `${m} min`;
    const unit = target.pickup.cargoType === 'pallets' ? 'palet' : 'paczek';
    return {
      empty: false,
      pickup: target.pickup,
      main: `${target.pickup.providerName} · po Cut-off`,
      sub: target.missing > 0
        ? `Cut-off ${target.cut} (${lateTxt} temu) · brakuje ${target.missing} ${unit}`
        : `Cut-off ${target.cut} (${lateTxt} temu) · Komplet gotowy ✓`,
      tone: 'danger'
    };
  }

  function startCountdownTick() {
    if (ui.countdownTimer) return;
    ui.countdownTimer = setInterval(() => {
      const el = document.getElementById('car-cutoff-live');
      const subEl = document.getElementById('car-cutoff-sub');
      if (!el || !ui.state) return;
      const c = computeNearestCutoff();
      el.textContent = c.main;
      el.className = 'val car-cutoff-val ' + (c.tone === 'danger' ? 'is-rd' : c.tone === 'warn' ? 'is-or' : 'is-gr');
      if (subEl) subEl.textContent = c.sub;
    }, 30000);
  }

  /* -------------------- Render główny -------------------- */

  function render(box) {
    if (!box) return;
    startCountdownTick();

    if (!ui.state && !ui.loading && !ui.error) {
      loadState(ui.companyId);
      box.innerHTML = '<div class="card"><p class="muted">Ładowanie Centrum Kurierów…</p></div>';
      return;
    }
    if (ui.loading && !ui.state) {
      box.innerHTML = '<div class="card"><p class="muted">Ładowanie danych przewoźników…</p></div>';
      return;
    }
    if (ui.error && !ui.state) {
      box.innerHTML = `<div class="card"><h3>Centrum Kurierów</h3><p class="muted" style="color:var(--rd)">${e(ui.error)}</p><div class="act" style="margin-top:12px"><button class="btn dark" data-car-act="reload">Spróbuj ponownie</button></div></div>`;
      return;
    }

    const st = ui.state;
    const t = todayStr();
    const todayPickups = (st.pickups || []).filter(p => p.date === t);
    const openTodayCount = todayPickups.filter(p => !['collected', 'collected_partial', 'cancelled'].includes(p.status)).length;
    const inboundCount = (st.inbound || []).filter(d => d.transportStatus !== 'received').length;
    const collCount = (st.collisions || []).length;

    const topBar = `
      <div class="car-topbar card">
        <div class="car-tenant-box">
          <label class="car-tenant-lbl" for="car-company-sel">Firma:</label>
          <select id="car-company-sel" class="car-sel" aria-label="Aktywna firma multi-tenant">
            ${(st.companies || []).map(c => `<option value="${e(c.id)}" ${c.id === st.company.id ? 'selected' : ''}>${e(c.name)}</option>`).join('')}
          </select>
          <button type="button" class="btn ghost" data-car-act="addCompany">+ Firma</button>
          <span class="car-tenant-id muted" title="Izolacja multi-tenant per companyId">ID: <code>${e(st.company.id)}</code></span>
        </div>
        <div class="act">
          <button type="button" class="btn" data-car-act="poll" ${ui.busyAction === 'poll' ? 'disabled' : ''}>${ui.busyAction === 'poll' ? 'Odświeżam…' : 'Odśwież statusy'}</button>
          <button type="button" class="btn" data-car-act="simWebhook">Symuluj webhook</button>
          ${ui.tab === 'inbound'
            ? '<button type="button" class="btn dark" data-car-act="newInbound">+ Nowa awizacja</button>'
            : '<button type="button" class="btn dark" data-car-act="newPickup">+ Nowy odbiór</button>'}
        </div>
      </div>
      <div class="car-tabs" role="tablist">
        <button type="button" role="tab" aria-selected="${ui.tab === 'outbound'}" class="car-tab ${ui.tab === 'outbound' ? 'on' : ''}" data-car-tab="outbound">1. Odbiory dzisiaj <b>${openTodayCount}</b></button>
        <button type="button" role="tab" aria-selected="${ui.tab === 'inbound'}" class="car-tab ${ui.tab === 'inbound' ? 'on' : ''}" data-car-tab="inbound">2. Dostawy DO magazynu <b>${inboundCount}</b></button>
        <button type="button" role="tab" aria-selected="${ui.tab === 'calendar'}" class="car-tab ${ui.tab === 'calendar' ? 'on' : ''}" data-car-tab="calendar">3. Kalendarz i rampy ${collCount ? `<b class="car-tab-rd">${collCount}</b>` : ''}</button>
        <button type="button" role="tab" aria-selected="${ui.tab === 'settings'}" class="car-tab ${ui.tab === 'settings' ? 'on' : ''}" data-car-tab="settings">4. Historia i Konta</button>
      </div>`;

    let bodyHtml = '';
    if (ui.tab === 'outbound') bodyHtml = renderOutboundTab(st);
    else if (ui.tab === 'inbound') bodyHtml = renderInboundTab(st);
    else if (ui.tab === 'calendar') bodyHtml = renderCalendarTab(st);
    else bodyHtml = renderHistoryAndAccountsTab(st);

    box.innerHTML = `<div class="car-wrap">${topBar}${bodyHtml}</div>`;
    bindViewEvents(box);
  }

  /* ==================== ZAKŁADKA 1: Odbiory dzisiaj (Outbound) ==================== */

  function renderOutboundTab(st) {
    const t = todayStr();
    const todayPickups = (st.pickups || []).filter(p => p.date === t);
    const collectedN = todayPickups.filter(p => p.status === 'collected' || p.status === 'collected_partial').length;
    const delayedN = todayPickups.filter(p => p.status === 'delayed').length;
    const plannedN = Math.max(0, todayPickups.length - collectedN - delayedN);

    const totalParcels = todayPickups.reduce((s, p) => s + (Number(p.declaredCount) || 0), 0);
    const readyParcels = todayPickups.reduce((s, p) => s + (Number(p.readyCount) || 0), 0);
    const inPackParcels = Math.max(0, totalParcels - readyParcels);
    const readyPct = totalParcels ? Math.round((readyParcels / totalParcels) * 100) : 100;

    const cutoff = computeNearestCutoff();
    const uncollectedToday = todayPickups.reduce((s, p) => s + (Number(p.uncollectedCount) || 0), 0);
    const carriedToday = todayPickups.reduce((s, p) => s + (Number(p.carriedOverCount) || 0), 0);
    const alertsCount = (st.alerts || []).length + uncollectedToday;

    const delayedWord = delayedN === 1 ? 'opóźniony' : (delayedN >= 2 && delayedN <= 4 ? 'opóźnione' : 'opóźnionych');
    const kpiHtml = `
      <div class="car-dir-bar car-dir-out">
        <b>↑ ODBIORY WYCHODZĄCE (WYSYŁKA / OUTBOUND)</b>
        <span class="muted">Paczki i palety wydawane kurierom · Ostatni polling: ${fmtTimeShort(st.lastPollAt)}</span>
      </div>
      <div class="strip">
        <div class="kpi">
          <div class="lbl">Rezerwacje dzisiaj</div>
          <div class="val">${todayPickups.length}</div>
          <div class="hint">${plannedN} zaplanowane · ${collectedN} odebrane${delayedN ? ` · <b style="color:var(--rd)">${delayedN} ${delayedWord}</b>` : ''}</div>
        </div>
        <div class="kpi">
          <div class="lbl">Paczki i palety do odbioru</div>
          <div class="val">${totalParcels} szt.</div>
          <div class="hint">${readyParcels} gotowych · ${inPackParcels} w pakowaniu</div>
          <div class="bar" style="margin-top:8px"><i style="width:${readyPct}%;background:var(--ac)"></i></div>
        </div>
        <div class="kpi">
          <div class="lbl">Najbliższy Cut-off</div>
          <div id="car-cutoff-live" class="val car-cutoff-val ${cutoff.tone === 'danger' ? 'is-rd' : cutoff.tone === 'warn' ? 'is-or' : 'is-gr'}">${e(cutoff.main)}</div>
          <div id="car-cutoff-sub" class="hint">${e(cutoff.sub)}</div>
        </div>
        <div class="kpi">
          <div class="lbl">Alerty i nieodebrane</div>
          <div class="val" style="color:${alertsCount > 0 ? 'var(--rd)' : 'var(--gr)'}">${alertsCount}</div>
          <div class="hint">${alertsCount > 0 ? `${(st.alerts || []).length} opóźnień · ${uncollectedToday} nieodebr.${carriedToday ? ` (+${carriedToday} przen.)` : ''}` : 'Wszystkie odbiory zgodnie z planem ✓'}</div>
        </div>
      </div>`;

    // Strefa alertów opóźnień i auto-propozycji (max 2 alerty rozwinięte na wierzchu, reszta zwinięta)
    const renderAlertCard = a => `
      <div class="car-banner car-banner-rd">
        <div class="car-banner-txt">
          <b>Alert opóźnienia · ${e(a.providerName)}</b>
          <span>${e(a.message)}</span>
        </div>
        <div class="act">
          <button type="button" class="btn dark" data-car-confirm="${e(a.pickupId)}">Kontrola odbioru</button>
          <button type="button" class="btn ghost" data-car-reschedule="${e(a.pickupId)}">Przełóż okno</button>
        </div>
      </div>`;
    const allAlerts = st.alerts || [];
    const topAlertsHtml = allAlerts.slice(0, 2).map(renderAlertCard).join('');
    const extraAlerts = allAlerts.slice(2);
    const alertsHtml = topAlertsHtml + (extraAlerts.length
      ? `<details class="car-more-alerts"><summary>Pokaż pozostałe alerty opóźnień (${extraAlerts.length}) ▾</summary><div class="car-banners">${extraAlerts.map(renderAlertCard).join('')}</div></details>`
      : '');

    const proposalsHtml = (st.proposals || []).map(pr => `
      <div class="car-banner car-banner-ac">
        <div class="car-banner-txt">
          <b>Automatyczna propozycja podjazdu · ${e(pr.providerName)}</b>
          <span>${e(pr.message)}</span>
        </div>
        <div class="act">
          <button type="button" class="btn dark" data-car-accept-prop="${e(pr.provider)}" data-car-prop-count="${pr.count}" data-car-prop-ws="${e(pr.windowStart)}" data-car-prop-we="${e(pr.windowEnd)}" data-car-prop-ramp="${pr.ramp}">Zatwierdź i zamów podjazd</button>
          <button type="button" class="btn ghost" data-car-dismiss-prop="${e(pr.provider)}" data-car-prop-id="${e(pr.id)}">Pomiń dziś</button>
        </div>
      </div>`).join('');

    // Karty przewoźników
    const sorted = [...todayPickups].sort((a, b) => {
      const order = { delayed: 0, loading: 1, confirmed_api: 2, schedule: 3, pending: 4, collected_partial: 5, collected: 6 };
      return (order[a.status] ?? 9) - (order[b.status] ?? 9) || (hmToMin(a.windowStart) ?? 0) - (hmToMin(b.windowStart) ?? 0);
    });

    const cardsHtml = sorted.length
      ? `<div class="car-grid">${sorted.map(p => renderPickupCard(p)).join('')}</div>`
      : `<div class="card"><p class="muted">Brak rezerwacji podjazdów na dzisiaj dla firmy <b>${e(st.company.name)}</b>. Kliknij „+ Nowy odbiór”, aby zamówić podjazd.</p></div>`;

    const plan=wmsDispatchPlan();
    const dispatch='<div class="card"><h3>Odbiory dzisiaj · plan WMS ('+plan.length+')</h3><div class="strip">'+plan.map(r=>'<div class="kpi"><b>'+e(r.carrier)+' · '+e(r.clock)+'</b><div class="hint">'+r.count+' otwartych zamówień</div></div>').join('')+'</div></div>';
    return dispatch + kpiHtml + (alertsHtml || proposalsHtml ? `<div class="car-banners">${alertsHtml}${proposalsHtml}</div>` : '') + cardsHtml;
  }

  function renderPickupCard(p) {
    const stMeta = pickupStatusMeta(p.status);
    const cutoff = calcCutoff(p.windowStart, p.cutoffBufferMin ?? 30);
    const declared = Math.max(0, Number(p.declaredCount) || 0);
    const ready = Math.min(declared, Math.max(0, Number(p.readyCount) || 0));
    const missing = Math.max(0, declared - ready);
    const pct = declared ? Math.round((ready / declared) * 100) : 100;
    const unit = p.cargoType === 'pallets' ? 'palet EUR' : 'paczek';
    const cargoBadge = p.cargoType === 'pallets' ? 'Palety EUR' : 'Paczki';
    const isDone = p.status === 'collected' || p.status === 'collected_partial';
    const syncLabel = p.syncMethod === 'webhook'
      ? `Webhook ${fmtTimeShort(p.lastSyncAt)}`
      : (p.syncMethod === 'polling' ? `Polling ${fmtTimeShort(p.lastSyncAt)}` : 'Harmonogram / ręczny');
    const srcLabel = p.dispatchId ? `${p.source === 'api' ? 'API' : 'Ref.'} · ${p.dispatchId}` : 'Brak zlecenia API';

    return `
      <div class="card car-card ${p.status === 'delayed' ? 'is-delayed' : ''}" data-pickup-card="${e(p.id)}">
        <div class="car-card-hd">
          <div class="car-card-brand">
            ${carrierLogoHtml(p.provider, p.providerName)}
            <div>
              <div class="car-card-title">${e(p.providerName)} <span class="pill p-n">${cargoBadge}</span></div>
              <small class="muted">${e(srcLabel)} · ${e(syncLabel)}</small>
            </div>
          </div>
          <span class="pill ${stMeta.cls}">${e(stMeta.label)}</span>
        </div>

        <div class="car-meta-row">
          <div class="car-meta-item">
            <small>Okno odbioru</small>
            <b>${e(p.windowStart)}–${e(p.windowEnd)}</b>
          </div>
          <div class="car-meta-item">
            <small>Cut-off (bufor ${Number(p.cutoffBufferMin ?? 30)} min)</small>
            <b>${e(cutoff)}</b>
          </div>
          <div class="car-meta-item">
            <small>Rampa</small>
            <select class="car-ramp-sel" data-car-pickup-ramp="${e(p.id)}" aria-label="Rampa dla ${e(p.providerName)}">
              ${[1, 2, 3, 4].map(r => `<option value="${r}" ${Number(p.ramp) === r ? 'selected' : ''}>Rampa ${r}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="car-prog-box">
          <div class="car-prog-lbl">
            <span>Spakowane / gotowe: <b>${ready} / ${declared} ${unit}</b> (${pct}%)</span>
            <span class="${missing > 0 ? 'car-warn-txt' : 'car-ok-txt'}">${missing > 0 ? `Brakuje ${missing} ${unit}` : 'Komplet gotowy ✓'}</span>
          </div>
          <div class="bar"><i style="width:${pct}%;background:${p.status === 'delayed' ? 'var(--rd)' : missing === 0 ? 'var(--gr)' : 'var(--ac)'}"></i></div>
          <div class="car-subbadges">
            ${p.carriedOverCount > 0 ? `<span class="pill p-r">+${p.carriedOverCount} nieodebranych z poprzedniego kursu</span>` : ''}
            ${p.uncollectedCount > 0 ? `<span class="pill p-r">Nieodebrane: ${p.uncollectedCount} ${unit}</span>` : ''}
            ${p.hallNotifiedAt ? `<span class="pill p-b">Hala powiadomiona ${e(p.hallNotifiedAt)}</span>` : ''}
            ${p.manifestNo ? `<span class="pill p-n">Manifest: ${e(p.manifestNo)}</span>` : ''}
            ${p.actualArrival ? `<span class="pill p-g">Przyjazd: ${e(p.actualArrival)}</span>` : ''}
          </div>
        </div>

        <div class="car-card-acts act">
          <button type="button" class="btn" data-car-notify="${e(p.id)}">Powiadom halę</button>
          <button type="button" class="btn" data-car-manifest="${e(p.id)}">Manifest / Protokół</button>
          ${!isDone ? `<button type="button" class="btn dark" data-car-confirm="${e(p.id)}">Kontrola odbioru</button>` : ''}
          ${(p.status === 'pending' || !p.dispatchId) && !isDone ? `<button type="button" class="btn" data-car-order-pickup="${e(p.provider)}" data-car-existing="${e(p.id)}">Zamów podjazd</button>` : ''}
        </div>
      </div>`;
  }

  /* ==================== ZAKŁADKA 2: Dostawy DO magazynu (Inbound) ==================== */

  function renderInboundItemsTable(d, forceAll = false) {
    const items = Array.isArray(d.items) ? d.items : [];
    if (!items.length) {
      return '<div class="car-items-empty muted">Brak szczegółowej listy pozycji w tej awizacji — dodaj produkty przy przygotowaniu PZ.</div>';
    }
    const expanded = forceAll || Boolean(ui.expandedInbound[d.id]);
    const visible = expanded ? items : items.slice(0, 4);
    const hiddenCount = Math.max(0, items.length - visible.length);
    const totalQty = items.reduce((s, it) => s + (Number(it.qty) || 0), 0);
    const missingEanCnt = items.filter(it => it.hasBarcode === false || !it.ean).length;

    const rows = visible.map(it => {
      const noEan = it.hasBarcode === false || !it.ean;
      const totalW = ((Number(it.qty) || 0) * (Number(it.weightKg) || 0.4)).toFixed(1);
      const codeHtml = noEan
        ? `<span class="pill p-o">Brak kodu EAN · do oklejenia</span>${it.supplierCode ? `<small>Kod dost.: <code>${e(it.supplierCode)}</code></small>` : ''}`
        : `<span class="pill p-g">EAN ${e(it.ean)}</span>${d.supplierSscc ? '<small class="car-sscc-mini">SSCC z ASN</small>' : (it.supplierCode ? `<small>${e(it.supplierCode)}</small>` : '')}`;
      const lotHtml = [
        it.lot ? `<b>${e(it.lot)}</b>` : '<span class="muted">bez partii</span>',
        it.expiry ? `<span class="pill p-b">FEFO ${e(it.expiry)}</span>` : ''
      ].filter(Boolean).join(' ');
      return `<tr>
        <td><b>${e(it.name)}</b><small>${e(it.sku)}</small></td>
        <td><div class="car-code-cell">${codeHtml}</div></td>
        <td><b>${Number(it.qty) || 0} ${e(it.unit || 'szt.')}</b><small>${e(it.packaging || '')}${totalW ? ` · ${totalW} kg` : ''}</small></td>
        <td><div class="car-lot-cell">${lotHtml}</div></td>
      </tr>`;
    }).join('');

    return `
      <div class="car-items-box">
        <div class="car-items-hd">
          <span>Produkty w tej dostawie (<b>${items.length} poz.</b> · <b>${totalQty} szt.</b>)</span>
          <div class="car-items-tags">
            ${d.supplierSscc ? `<span class="pill p-b" title="18-cyfrowy SSCC-18 z awizacji ASN">SSCC z ASN: ${e(d.supplierSscc)}</span>` : ''}
            ${missingEanCnt ? `<span class="pill p-o">${missingEanCnt} poz. bez EAN (re-labeling)</span>` : '<span class="pill p-g">Wszystkie z EAN ✓</span>'}
          </div>
        </div>
        <div class="tw car-items-tw">
          <table class="car-items-tbl">
            <thead><tr><th>Produkt / SKU</th><th>Kod towaru</th><th>Ilość / opakowanie</th><th>Partia / FEFO</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${!forceAll && items.length > 4
          ? `<button type="button" class="car-more-items" data-car-toggle-items="${e(d.id)}">${expanded ? 'Zwiń listę produktów ▴' : `Pokaż pozostałe (+${hiddenCount}) ▾`}</button>`
          : ''}
      </div>`;
  }

  function renderInboundTab(st) {
    const t = todayStr();
    const tom = addDaysIso(t, 1);
    const weekEnd = addDaysIso(t, 6);
    const all = (st.inbound || []).map(d => ({ ...d, _cap: computeZoneCapacity(d.targetZone, d.palletsRequired, d) }));

    const counts = {
      all: all.length,
      today: all.filter(d => d.date === t).length,
      tomorrow: all.filter(d => d.date === tom).length,
      week: all.filter(d => d.date >= t && d.date <= weekEnd).length,
      alert: all.filter(d => d.transportStatus !== 'received' && (d._cap.alert || d._cap.hasCollision)).length
    };

    const filtered = all.filter(d => {
      if (ui.inbFilter === 'today') return d.date === t;
      if (ui.inbFilter === 'tomorrow') return d.date === tom;
      if (ui.inbFilter === 'week') return d.date >= t && d.date <= weekEnd;
      if (ui.inbFilter === 'alert') return d.transportStatus !== 'received' && (d._cap.alert || d._cap.hasCollision);
      return true;
    }).sort((a, b) => String(a.date).localeCompare(String(b.date)) || (hmToMin(a.windowStart) ?? 0) - (hmToMin(b.windowStart) ?? 0));

    const filters = [
      ['all', 'Wszystkie', counts.all],
      ['today', 'Dzisiaj', counts.today],
      ['tomorrow', 'Jutro', counts.tomorrow],
      ['week', 'Ten tydzień', counts.week],
      ['alert', 'Alert strefy/rampy', counts.alert]
    ];

    const listHtml = filtered.length
      ? `<div class="car-inb-list">${filtered.map(d => {
        const stMeta = inboundStatusMeta(d.transportStatus);
        const cap = d._cap;
        const canQuickReceive = d.transportStatus === 'at_ramp' || d.transportStatus === 'in_transit';
        return `
          <div class="card car-inb-card ${cap.alert ? 'is-alert' : ''}" data-inbound-card="${e(d.id)}">
            <div class="car-inb-main">
              <div class="car-inb-left">
                <div class="car-inb-hd">
                  <span class="pill p-o">↓ DOSTAWA</span>
                  <b>${e(d.supplier)}</b>
                  <button type="button" class="car-po-link" data-car-prep-pz="${e(d.id)}" title="Przejdź do przyjęcia PZ">${e(d.poNumber)}</button>
                  <span class="pill ${stMeta.cls}">${e(stMeta.label)}</span>
                </div>
                <div class="car-inb-meta">
                  <span class="car-inb-car">${carrierLogoHtml(d.provider, d.carrierName)} <span>${e(d.carrierName)}</span></span>
                  <span>Tracking: <code>${e(d.tracking)}</code></span>
                  <span>Termin: <b>${e(fmtDateLabel(d.date))} · ${e(d.windowStart)}–${e(d.windowEnd)}</b></span>
                  <span>Wolumen: <b>${e(d.packageDesc)}</b></span>
                </div>
                <div class="car-zone-row ${cap.alert ? 'is-bad' : 'is-ok'}">
                  <span>${e(cap.text)}</span>
                </div>
                ${d.note ? `<small class="muted" style="display:block;margin-top:2px">${e(d.note)}</small>` : ''}
              </div>
              <div class="car-inb-right">
                <label class="car-inb-ramp-lbl">Rampa
                  <select class="car-ramp-sel" data-car-inb-ramp="${e(d.id)}" aria-label="Rampa dla dostawy ${e(d.poNumber)}">
                    ${[1, 2, 3, 4].map(r => `<option value="${r}" ${Number(d.ramp) === r ? 'selected' : ''}>Rampa ${r}</option>`).join('')}
                  </select>
                </label>
                <div class="car-inb-btns">
                  ${d.transportStatus === 'received'
                    ? `<button type="button" class="btn ghost" data-car-prep-pz="${e(d.id)}">✓ Przyjęta — otwórz PZ</button>`
                    : (canQuickReceive
                      ? `<button type="button" class="btn dark" data-car-quick-pz="${e(d.id)}">Odbierz od razu na rampie (PZ)</button>
                         <button type="button" class="btn" data-car-prep-pz="${e(d.id)}">Przygotuj przyjęcie (PZ)</button>`
                      : `<button type="button" class="btn dark" data-car-prep-pz="${e(d.id)}">Przygotuj przyjęcie (PZ)</button>`)}
                </div>
              </div>
            </div>
            ${renderInboundItemsTable(d, false)}
          </div>`;
      }).join('')}</div>`
      : `<div class="card"><p class="muted">Brak awizowanych dostaw w wybranym filtrze.</p></div>`;

    return `
      <div class="car-dir-bar car-dir-in">
        <div>
          <b>↓ DOSTAWY DO MAGAZYNU (INBOUND / AWIZACJE)</b>
          <div class="muted" style="font-size:12.5px">Towar przyjeżdżający od dostawców z pełną listą produktów, statusem EAN/SSCC i przejściem prosto do kontroli PZ oraz Planera AI.</div>
        </div>
        <button type="button" class="btn dark" data-car-act="newInbound">+ Dodaj awizację dostawy</button>
      </div>
      <div class="status-bar">
        ${filters.map(([k, lbl, cnt]) => `<button type="button" class="fpill ${ui.inbFilter === k ? 'on' : ''}" data-car-inb-filt="${k}">${lbl} <b>${cnt}</b></button>`).join('')}
      </div>
      ${listHtml}`;
  }

  /* ==================== ZAKŁADKA 3: Kalendarz kurierów i ramp (v2.7.0) ==================== */

  function planClientCollisionFixes(st, filterDate = null) {
    // Kopia wirtualna aktywnych zdarzeń (zakończone odbiory i przyjęte dostawy PZ nie blokują już rampy)
    const simEvents = [
      ...(st.pickups || [])
        .filter(p => !['cancelled', 'collected', 'collected_partial'].includes(p.status) && (!filterDate || p.date === filterDate))
        .map(p => ({ kind: 'outbound', id: p.id, date: p.date, ramp: Number(p.ramp) || 1, start: hmToMin(p.windowStart), end: hmToMin(p.windowEnd), label: p.providerName, status: p.status })),
      ...(st.inbound || [])
        .filter(d => !['cancelled', 'received'].includes(d.transportStatus) && (!filterDate || d.date === filterDate))
        .map(d => ({ kind: 'inbound', id: d.id, date: d.date, ramp: Number(d.ramp) || 1, start: hmToMin(d.windowStart), end: hmToMin(d.windowEnd), label: d.supplier.split(' ')[0] + ' (' + d.poNumber + ')', status: d.transportStatus }))
    ].filter(x => x.date && x.start !== null && x.end !== null && x.end > x.start);

    const pickFreeRamp = (ev) => {
      const sameDay = simEvents.filter(x => x.date === ev.date && !(x.id === ev.id && x.kind === ev.kind));
      const free = [];
      for (const r of [1, 2, 3, 4]) {
        if (r === ev.ramp) continue;
        const onRamp = sameDay.filter(x => x.ramp === r);
        const overlaps = onRamp.some(x => ev.start < x.end && x.start < ev.end);
        if (!overlaps) {
          const minGap = onRamp.length
            ? Math.min(...onRamp.map(x => Math.min(Math.abs(ev.start - x.end), Math.abs(x.start - ev.end))))
            : 600;
          free.push({ ramp: r, load: onRamp.length, minGap });
        }
      }
      if (!free.length) return null;
      free.sort((a, b) => a.load - b.load || b.minGap - a.minGap || a.ramp - b.ramp);
      return free[0].ramp;
    };

    const rawCols = (st.collisions || []).filter(c => !filterDate || c.date === filterDate);
    const plan = [];
    for (const c of rawCols) {
      const a = simEvents.find(x => x.id === c.items[0]?.id && x.kind === c.items[0]?.kind);
      const b = simEvents.find(x => x.id === c.items[1]?.id && x.kind === c.items[1]?.kind);
      const isFixed = x => x && ((x.kind === 'outbound' && ['collected', 'collected_partial', 'loading'].includes(x.status)) || (x.kind === 'inbound' && x.status === 'at_ramp'));
      let moveTarget = b || a;
      if (isFixed(b) && !isFixed(a)) moveTarget = a;
      else if (a?.kind === 'inbound' && b?.kind === 'outbound' && !isFixed(a)) moveTarget = a;

      let freeRamp = moveTarget ? pickFreeRamp(moveTarget) : null;
      if (freeRamp === null && a && b) {
        const alt = moveTarget === b ? a : b;
        const altRamp = pickFreeRamp(alt);
        if (altRamp !== null) {
          moveTarget = alt;
          freeRamp = altRamp;
        }
      }
      if (moveTarget && freeRamp !== null) {
        // Aktualizuj wirtualną rampę, aby kolejna kolizja nie dostała tej samej rampy!
        moveTarget.ramp = freeRamp;
      }
      plan.push({
        collision: c,
        target: moveTarget || c.items[1] || c.items[0],
        suggestedRamp: freeRamp
      });
    }
    return plan;
  }

  function getWeekRangeLabel(viewDate) {
    const [y, m, d] = String(viewDate || todayStr()).split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const wd = (dt.getDay() + 6) % 7;
    const mon = addDaysIso(viewDate, -wd);
    const sun = addDaysIso(mon, 6);
    return `Pn ${mon.slice(8)}.${mon.slice(5, 7)} – Nd ${sun.slice(8)}.${sun.slice(5, 7)}.${sun.slice(0, 4)}`;
  }

  function renderCalendarTab(st) {
    const viewDate = ui.calDate || todayStr();
    const filterDate = ui.calMode === 'week' ? null : viewDate;
    const plannedFixes = planClientCollisionFixes(st, filterDate);
    const dateHeaderTxt = ui.calMode === 'week'
      ? getWeekRangeLabel(viewDate)
      : `${fmtDateLabel(viewDate)} (${viewDate})`;

    const controls = `
      <div class="tools car-cal-tools">
        <div class="seg">
          <button type="button" class="${ui.calMode === 'day' ? 'on' : ''}" data-car-cal-mode="day">Dzień ( oś ramp )</button>
          <button type="button" class="${ui.calMode === 'agenda' ? 'on' : ''}" data-car-cal-mode="agenda">Agenda (Lista)</button>
          <button type="button" class="${ui.calMode === 'week' ? 'on' : ''}" data-car-cal-mode="week">Tydzień</button>
        </div>
        <div class="act">
          <button type="button" class="btn" data-car-cal-shift="${ui.calMode === 'week' ? -7 : -1}" aria-label="Poprzedni okres">◀</button>
          <button type="button" class="btn" data-car-cal-today="1">Dziś</button>
          <button type="button" class="btn" data-car-cal-shift="${ui.calMode === 'week' ? 7 : 1}" aria-label="Następny okres">▶</button>
          <b class="car-cal-date">${e(dateHeaderTxt)}</b>
        </div>
        <div class="act" style="margin-left:auto">
          <label class="car-chk"><input type="checkbox" data-car-cal-f="outbound" ${ui.calFilter.outbound ? 'checked' : ''}><span class="dot" style="background:#2563eb"></span> ↑ Wysyłki</label>
          <label class="car-chk"><input type="checkbox" data-car-cal-f="inbound" ${ui.calFilter.inbound ? 'checked' : ''}><span class="dot" style="background:#d97706"></span> ↓ Dostawy DO magazynu</label>
          <label class="car-chk"><input type="checkbox" data-car-cal-f="alerts" ${ui.calFilter.alerts ? 'checked' : ''}><span class="dot" style="background:var(--rd)"></span> Alerty i kolizje</label>
        </div>
      </div>`;

    const collPanel = plannedFixes.length
      ? `<div class="car-col-panel" data-car-col-panel="1">
          <div class="car-col-hd">
            <div class="car-col-title">
              <span class="pill p-r">! Kolizje ramp</span>
              <b>Wykryto ${plannedFixes.length} ${plannedFixes.length === 1 ? 'kolizję' : (plannedFixes.length < 5 ? 'kolizje' : 'kolizji')} na rampach</b>
              <span class="muted">Zdarzenia nakładają się czasowo na tej samej rampie.</span>
            </div>
            <button type="button" class="btn dark" data-car-fix-all-col="${e(filterDate || '')}" ${ui.busyAction === 'fixAllCol' ? 'disabled' : ''}>${ui.busyAction === 'fixAllCol' ? 'Rozwiązuję…' : 'Rozwiąż wszystkie automatycznie'}</button>
          </div>
          <div class="car-col-list">
            ${plannedFixes.map(({ collision: c, target, suggestedRamp }) => `
              <div class="car-col-row">
                <div class="car-col-info">
                  <b>Rampa ${c.ramp}</b> · <span>${e(fmtDateLabel(c.date))} ${e(c.overlapStart)}–${e(c.overlapEnd)}</span>
                  <span class="muted">${e(c.items[0]?.title || '')} ↔ ${e(c.items[1]?.title || '')}</span>
                </div>
                ${suggestedRamp
                  ? `<button type="button" class="btn" data-car-fix-col-kind="${e(target.kind)}" data-car-fix-col-id="${e(target.id)}" data-car-fix-col-ramp="${suggestedRamp}">Przenieś ${e(target.label || target.id)} → Rampa ${suggestedRamp}</button>`
                  : `<span class="pill p-o">Brak wolnej rampy w oknie</span>`}
              </div>`).join('')}
          </div>
        </div>`
      : '';

    const body = ui.calMode === 'day'
      ? renderCalendarDay(st, viewDate)
      : (ui.calMode === 'agenda' ? renderCalendarAgenda(st, viewDate) : renderCalendarWeek(st, viewDate));

    return controls + collPanel + body;
  }

  function collectCalendarEventsForDate(st, viewDate) {
    const collidingIds = new Set();
    for (const c of (st.collisions || [])) {
      if (c.date === viewDate) c.items.forEach(i => collidingIds.add(`${i.kind}:${i.id}`));
    }
    const events = [];
    if (ui.calFilter.outbound || ui.calFilter.alerts) {
      for (const p of (st.pickups || [])) {
        if (p.date !== viewDate || p.status === 'cancelled') continue;
        const isCollision = collidingIds.has(`outbound:${p.id}`);
        const isDelayed = p.status === 'delayed';
        const isAlert = isCollision || isDelayed;
        if (!ui.calFilter.outbound && !isAlert) continue;
        const isDone = p.status === 'collected' || p.status === 'collected_partial';
        const unit = p.cargoType === 'pallets' ? 'pal.' : 'szt.';
        events.push({
          kind: 'outbound',
          id: p.id,
          ramp: Math.max(1, Math.min(4, Number(p.ramp) || 1)),
          start: p.windowStart,
          end: p.windowEnd,
          label: `↑ ${p.providerName}`,
          sub: `${p.readyCount}/${p.declaredCount} ${unit} · Cut-off ${calcCutoff(p.windowStart, p.cutoffBufferMin ?? 30)}`,
          shortSub: `${p.declaredCount} ${unit}`,
          dirCls: isDone ? 'ev-out-done' : 'ev-out',
          isAlert,
          isCollision,
          isDelayed,
          badgeTxt: isCollision && isDelayed ? '! Kolizja · Opóźn.' : (isCollision ? '! Kolizja' : (isDelayed ? 'Opóźniony' : '')),
          raw: p
        });
      }
    }
    if (ui.calFilter.inbound || ui.calFilter.alerts) {
      for (const d of (st.inbound || [])) {
        if (d.date !== viewDate || d.transportStatus === 'cancelled') continue;
        const isCollision = collidingIds.has(`inbound:${d.id}`);
        const isAlert = isCollision;
        if (!ui.calFilter.inbound && !isAlert) continue;
        const itemsCnt = Array.isArray(d.items) ? d.items.length : 0;
        const noEanCnt = (d.items || []).filter(it => it.hasBarcode === false || !it.ean).length;
        const isInbDone = d.transportStatus === 'received';
        events.push({
          kind: 'inbound',
          id: d.id,
          ramp: Math.max(1, Math.min(4, Number(d.ramp) || 1)),
          start: d.windowStart,
          end: d.windowEnd,
          label: `↓ ${d.supplier.split(' ').slice(0, 2).join(' ')}`,
          sub: `${d.poNumber} · ${itemsCnt ? `${itemsCnt} SKU (${d.unitsCount} szt.)` : `${d.palletsRequired} pal.`}${noEanCnt ? ` · ${noEanCnt} bez EAN` : ''}`,
          shortSub: `${d.poNumber} · ${itemsCnt ? `${itemsCnt} SKU` : `${d.palletsRequired} pal.`}`,
          dirCls: isInbDone ? 'ev-out-done' : 'ev-inb',
          isAlert,
          isCollision,
          isDelayed: false,
          badgeTxt: isCollision ? '! Kolizja' : (isInbDone ? '✓ PZ' : ''),
          raw: d
        });
      }
    }
    return events;
  }

  function renderCalendarDay(st, viewDate) {
    const allEvents = collectCalendarEventsForDate(st, viewDate);
    let minEvH = 8, maxEvH = 18;
    for (const ev of allEvents) {
      const sm = hmToMin(ev.start), em = hmToMin(ev.end);
      if (sm !== null) minEvH = Math.min(minEvH, Math.max(0, Math.floor(sm / 60)));
      if (em !== null) maxEvH = Math.max(maxEvH, Math.min(24, Math.ceil(em / 60)));
    }
    const startH = minEvH, endH = Math.max(startH + 2, maxEvH), totalMins = (endH - startH) * 60;
    const MIN_WIDTH_PCT = 8.5;
    const LANE_HEIGHT = 62;
    const LANE_GAP = 8;
    const LANE_STEP = LANE_HEIGHT + LANE_GAP; // 70px
    const hours = [];
    for (let h = startH; h < endH; h++) hours.push(`${String(h).padStart(2, '0')}:00`);

    const nowDt = new Date();
    const nowMin = nowDt.getHours() * 60 + nowDt.getMinutes();
    const nowHm = `${String(nowDt.getHours()).padStart(2, '0')}:${String(nowDt.getMinutes()).padStart(2, '0')}`;
    const showNowLine = viewDate === todayStr() && nowMin >= startH * 60 && nowMin <= endH * 60;
    const nowPct = showNowLine ? ((nowMin - startH * 60) / totalMins) * 100 : -1;

    const eventsByRamp = { 1: [], 2: [], 3: [], 4: [] };
    for (const ev of allEvents) eventsByRamp[ev.ramp].push(ev);

    const rowsHtml = [1, 2, 3, 4].map(r => {
      const evs = eventsByRamp[r].map(ev => {
        const sMin = Math.max(startH * 60, Math.min(endH * 60 - 30, hmToMin(ev.start) ?? startH * 60));
        const eMin = Math.max(sMin + 30, Math.min(endH * 60, hmToMin(ev.end) ?? sMin + 60));
        let widthPct = Math.max(MIN_WIDTH_PCT, ((eMin - sMin) / totalMins) * 100);
        let leftPct = ((sMin - startH * 60) / totalMins) * 100;
        if (leftPct + widthPct > 100) leftPct = Math.max(0, 100 - widthPct);
        return { ...ev, sMin, eMin, leftPct, widthPct, rightPct: leftPct + widthPct };
      });

      // Algorytm Interval Packing (podtory / sub-lanes) — GWARANCJA zero nakładania się prostokątów
      evs.sort((a, b) => a.sMin - b.sMin || b.eMin - a.eMin || a.leftPct - b.leftPct);
      const laneEndPct = [];
      const laneEndMin = [];
      for (const ev of evs) {
        let assigned = -1;
        for (let ln = 0; ln < laneEndPct.length; ln++) {
          if (laneEndMin[ln] <= ev.sMin - 2 && laneEndPct[ln] <= ev.leftPct - 0.35) {
            assigned = ln;
            break;
          }
        }
        if (assigned < 0) {
          assigned = laneEndPct.length;
          laneEndPct.push(ev.rightPct);
          laneEndMin.push(ev.eMin);
        } else {
          laneEndPct[assigned] = ev.rightPct;
          laneEndMin[assigned] = ev.eMin;
        }
        ev.lane = assigned;
      }

      const lanesCount = Math.max(1, laneEndPct.length);
      const rowHeight = lanesCount * LANE_STEP + 14;
      const rampHasCollision = evs.some(x => x.isCollision);

      const blocks = evs.map(ev => {
        const topPx = 7 + ev.lane * LANE_STEP;
        const titleTxt = `${ev.label} (${ev.start}–${ev.end}) · ${ev.sub}${ev.badgeTxt ? ` · ${ev.badgeTxt}` : ''}`;
        return `<button type="button" class="car-cal-ev ${ev.dirCls} ${ev.isAlert ? 'has-alert' : ''}" data-cal-ramp="${r}" data-cal-lane="${ev.lane}" style="left:calc(${ev.leftPct.toFixed(2)}% + 2px);width:calc(${ev.widthPct.toFixed(2)}% - 4px);top:${topPx}px;height:${LANE_HEIGHT}px" data-car-cal-click="${ev.kind}:${e(ev.id)}" title="${e(titleTxt)}">
          <div class="car-ev-top"><b>${e(ev.label)}</b>${ev.badgeTxt ? `<span class="car-ev-badge">${e(ev.badgeTxt)}</span>` : ''}</div>
          <div class="car-ev-sub">${e(ev.start)}–${e(ev.end)} · ${e(ev.shortSub)}</div>
        </button>`;
      }).join('');

      return `
        <div class="car-cal-row" style="min-height:${rowHeight}px" data-ramp-row="${r}">
          <div class="car-cal-rlbl">
            <b>Rampa ${r}</b>
            <small>${evs.length} ${evs.length === 1 ? 'zdarzenie' : (evs.length >= 2 && evs.length <= 4 ? 'zdarzenia' : 'zdarzeń')}</small>
            ${rampHasCollision ? '<span class="pill p-r car-rlbl-pill">Kolizja</span>' : ''}
          </div>
          <div class="car-cal-track" style="height:${rowHeight}px;min-height:${rowHeight}px">
            ${hours.map(() => '<span class="car-cal-cell"></span>').join('')}
            ${showNowLine ? `<i class="car-cal-now" style="left:${nowPct.toFixed(2)}%"><span class="car-cal-now-lbl">${nowHm}</span></i>` : ''}
            ${blocks}
          </div>
        </div>`;
    }).join('');

    return `
      <div class="card car-cal-card">
        <div class="car-cal-legend">
          <span><i style="background:#2563eb"></i>↑ Wysyłka (planowana / API)</span>
          <span><i style="background:#10b981"></i>↑ Wysyłka odebrana</span>
          <span><i style="background:#d97706"></i>↓ Dostawa DO magazynu (Inbound)</span>
          <span><i style="background:var(--rd)"></i>Obramowanie + badge = Kolizja lub Opóźnienie</span>
          <span class="muted" style="margin-left:auto">Kliknij dowolny kafelek, aby zobaczyć produkty i akcje</span>
        </div>
        <div class="car-cal-head">
          <div class="car-cal-rlbl"><b>Rampa</b></div>
          <div class="car-cal-hours">${hours.map(h => `<span>${h}</span>`).join('')}</div>
        </div>
        ${rowsHtml}
      </div>`;
  }

  function renderCalendarAgenda(st, viewDate) {
    const events = collectCalendarEventsForDate(st, viewDate)
      .sort((a, b) => (hmToMin(a.start) ?? 0) - (hmToMin(b.start) ?? 0) || a.ramp - b.ramp);

    if (!events.length) {
      return `<div class="card"><p class="muted">Brak zdarzeń w kalendarzu na dzień <b>${e(fmtDateLabel(viewDate))} (${e(viewDate)})</b> dla wybranych filtrów.</p></div>`;
    }

    const rows = events.map(ev => {
      if (ev.kind === 'inbound') {
        const d = ev.raw;
        const stMeta = inboundStatusMeta(d.transportStatus);
        const items = Array.isArray(d.items) ? d.items : [];
        const preview = items.slice(0, 3).map(it =>
          `${e(it.name)} ×${it.qty}${it.hasBarcode === false || !it.ean ? ' <span class="pill p-o">Brak EAN</span>' : ''}`
        ).join(', ') + (items.length > 3 ? ` (+${items.length - 3} poz.)` : '');
        return `<tr class="${ev.isCollision ? 'car-ag-col' : ''}">
          <td><b>${e(ev.start)}–${e(ev.end)}</b></td>
          <td><span class="loc">Rampa ${ev.ramp}</span></td>
          <td><span class="pill p-o">↓ Dostawa</span></td>
          <td><b>${e(d.supplier)}</b><small>${e(d.carrierName)} · ${e(d.poNumber)}</small></td>
          <td><b>${e(d.packageDesc)}</b><small>${preview || 'Brak listy pozycji'}</small></td>
          <td><span class="pill ${stMeta.cls}">${e(stMeta.label)}</span>${ev.isCollision ? ' <span class="pill p-r">! Kolizja</span>' : ''}</td>
          <td><div class="act">
            <button type="button" class="btn ghost" data-car-cal-click="inbound:${e(d.id)}">Szczegóły</button>
            <button type="button" class="btn ${d.transportStatus === 'received' ? 'ghost' : 'dark'}" data-car-prep-pz="${e(d.id)}">${d.transportStatus === 'received' ? '✓ Otwórz PZ' : 'Przygotuj PZ'}</button>
          </div></td>
        </tr>`;
      }
      const p = ev.raw;
      const stMeta = pickupStatusMeta(p.status);
      const unit = p.cargoType === 'pallets' ? 'palet EUR' : 'paczek';
      const cut = calcCutoff(p.windowStart, p.cutoffBufferMin ?? 30);
      return `<tr class="${ev.isAlert ? 'car-ag-col' : ''}">
        <td><b>${e(ev.start)}–${e(ev.end)}</b><small>Cut-off ${e(cut)}</small></td>
        <td><span class="loc">Rampa ${ev.ramp}</span></td>
        <td><span class="pill p-b">↑ Wysyłka</span></td>
        <td><span style="display:inline-flex;align-items:center;gap:6px">${carrierLogoHtml(p.provider, p.providerName)} <b>${e(p.providerName)}</b></span></td>
        <td><b>${p.readyCount} / ${p.declaredCount} ${unit}</b><small>${p.dispatchId ? `Ref: ${e(p.dispatchId)}` : 'Harmonogram'}</small></td>
        <td><span class="pill ${stMeta.cls}">${e(stMeta.label)}</span>${ev.isCollision ? ' <span class="pill p-r">! Kolizja</span>' : ''}</td>
        <td><div class="act">
          <button type="button" class="btn ghost" data-car-cal-click="outbound:${e(p.id)}">Szczegóły</button>
          ${!['collected', 'collected_partial'].includes(p.status)
            ? `<button type="button" class="btn dark" data-car-confirm="${e(p.id)}">Kontrola</button>`
            : `<button type="button" class="btn" data-car-manifest="${e(p.id)}">Manifest</button>`}
        </div></td>
      </tr>`;
    }).join('');

    return `
      <div class="card">
        <h3>Agenda ramp — ${e(fmtDateLabel(viewDate))} (${e(viewDate)}) <small>${events.length} zdarzeń chronologicznie</small></h3>
        <div class="tw">
          <table>
            <thead><tr><th>Okno</th><th>Rampa</th><th>Kierunek</th><th>Przewoźnik / Dostawca</th><th>Zawartość (produkty / paczki)</th><th>Status</th><th>Akcje</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  function renderCalendarWeek(st, viewDate) {
    const [y, m, d] = viewDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const wd = (dt.getDay() + 6) % 7; // Pn = 0
    const mondayIso = addDaysIso(viewDate, -wd);
    const dayNames = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb', 'Nd'];
    const t = todayStr();

    const cols = [];
    for (let i = 0; i < 7; i++) {
      const isoD = addDaysIso(mondayIso, i);
      const dayEvents = collectCalendarEventsForDate(st, isoD)
        .sort((a, b) => (hmToMin(a.start) ?? 0) - (hmToMin(b.start) ?? 0));
      const dayP = dayEvents.filter(x => x.kind === 'outbound');
      const dayI = dayEvents.filter(x => x.kind === 'inbound');
      const dayC = (st.collisions || []).filter(c => c.date === isoD);

      cols.push(`
        <div class="car-wk-col ${isoD === t ? 'is-today' : ''}">
          <div class="car-wk-hd">
            <button type="button" class="car-po-link" data-car-cal-jump="${isoD}" title="Przejdź do osi dnia ${isoD}"><b>${dayNames[i]} · ${isoD.slice(8)}.${isoD.slice(5, 7)}</b></button>
            ${dayC.length ? `<span class="pill p-r">Kolizja (${dayC.length})</span>` : `<small class="muted">↑${dayP.length} · ↓${dayI.length}</small>`}
          </div>
          <div class="car-wk-list">
            ${dayEvents.length ? dayEvents.map(pl => `<button type="button" class="car-wk-pill ${pl.dirCls} ${pl.isAlert ? 'has-alert' : ''}" data-car-cal-click="${pl.kind}:${e(pl.id)}">
              <div class="car-ev-top"><b>${e(pl.label)} · R${pl.ramp}</b>${pl.badgeTxt ? `<span class="car-ev-badge">${e(pl.badgeTxt)}</span>` : ''}</div>
              <small>${e(pl.start)}–${e(pl.end)} · ${e(pl.shortSub)}</small>
            </button>`).join('') : '<span class="muted" style="font-size:12px">Brak zdarzeń</span>'}
          </div>
        </div>`);
    }
    return `<div class="car-wk-grid">${cols.join('')}</div>`;
  }

  function openCalendarEventModal(kind, id) {
    const st = ui.state;
    if (!st) return;
    if (kind === 'inbound') {
      const d = (st.inbound || []).find(x => x.id === id);
      if (!d) return;
      const stMeta = inboundStatusMeta(d.transportStatus);
      const cap = computeZoneCapacity(d.targetZone, d.palletsRequired, d);
      modal(`
        <div class="form wms-wide" id="car-ev-modal">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <div>
              <span class="pill p-o">↓ DOSTAWA DO MAGAZYNU</span>
              <h2 style="margin-top:6px">${e(d.supplier)} · ${e(d.poNumber)}</h2>
            </div>
            <span class="pill ${stMeta.cls}">${e(stMeta.label)}</span>
          </div>
          <div class="car-inb-meta">
            <span class="car-inb-car">${carrierLogoHtml(d.provider, d.carrierName)} <span>${e(d.carrierName)}</span></span>
            <span>Termin: <b>${e(fmtDateLabel(d.date))} (${e(d.date)}) · ${e(d.windowStart)}–${e(d.windowEnd)}</b></span>
            <span>Tracking: <code>${e(d.tracking)}</code></span>
            <span>Wolumen: <b>${e(d.packageDesc)}</b></span>
          </div>
          <div class="car-zone-row ${cap.alert ? 'is-bad' : 'is-ok'}">${e(cap.text)}</div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <label class="car-inb-ramp-lbl">Zmień rampę:
              <select class="car-ramp-sel" id="car-ev-ramp-sel">
                ${[1, 2, 3, 4].map(r => `<option value="${r}" ${Number(d.ramp) === r ? 'selected' : ''}>Rampa ${r}</option>`).join('')}
              </select>
            </label>
            ${d.note ? `<small class="muted">${e(d.note)}</small>` : ''}
          </div>
          ${renderInboundItemsTable(d, true)}
          <div class="act" style="margin-top:6px">
            ${d.transportStatus === 'received'
              ? `<button type="button" class="btn dark" id="car-ev-prep-pz">✓ Przyjęta — otwórz w Przyjęciach</button>`
              : `<button type="button" class="btn dark" id="car-ev-quick-pz">Odbierz od razu na rampie (PZ)</button>
                 <button type="button" class="btn" id="car-ev-prep-pz">Przygotuj przyjęcie (PZ)</button>`}
            <button type="button" class="btn ghost" onclick="close_()">Zamknij</button>
          </div>
        </div>`);
      const rSel = document.getElementById('car-ev-ramp-sel');
      if (rSel) {
        rSel.onchange = async () => {
          try {
            const res = await apiFetch(`/api/carriers/inbound/${encodeURIComponent(d.id)}/ramp`, {
              method: 'POST',
              body: JSON.stringify({ companyId: ui.companyId, ramp: Number(rSel.value) })
            });
            ui.state = res.state;
            renderIntoCurrentBox();
            if (typeof toast === 'function') toast(`Zmieniono rampę dostawy ${d.poNumber} na Rampę ${rSel.value}`);
          } catch (err) {
            if (typeof toast === 'function') toast(err?.message || 'Błąd zmiany rampy.');
          }
        };
      }
      const qBtn = document.getElementById('car-ev-quick-pz');
      if (qBtn) qBtn.onclick = () => { if (typeof close_ === 'function') close_(); quickReceiveInboundPZ(d.id); };
      const pBtn = document.getElementById('car-ev-prep-pz');
      if (pBtn) pBtn.onclick = () => { if (typeof close_ === 'function') close_(); prepareInboundPZ(d.id); };
      return;
    }

    const p = (st.pickups || []).find(x => x.id === id);
    if (!p) return;
    const stMeta = pickupStatusMeta(p.status);
    const unit = p.cargoType === 'pallets' ? 'palet EUR' : 'paczek';
    const cutoff = calcCutoff(p.windowStart, p.cutoffBufferMin ?? 30);
    const isDone = p.status === 'collected' || p.status === 'collected_partial';
    modal(`
      <div class="form wide" id="car-ev-modal">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:10px">
            ${carrierLogoHtml(p.provider, p.providerName)}
            <div>
              <span class="pill p-b">↑ ODBIÓR WYCHODZĄCY</span>
              <h2 style="margin-top:4px">${e(p.providerName)}</h2>
            </div>
          </div>
          <span class="pill ${stMeta.cls}">${e(stMeta.label)}</span>
        </div>
        <div class="car-meta-row">
          <div class="car-meta-item"><small>Data i okno</small><b>${e(fmtDateLabel(p.date))} · ${e(p.windowStart)}–${e(p.windowEnd)}</b></div>
          <div class="car-meta-item"><small>Cut-off</small><b>${e(cutoff)}</b></div>
          <div class="car-meta-item"><small>Spakowane / zadeklar.</small><b>${p.readyCount} / ${p.declaredCount} ${unit}</b></div>
        </div>
        <label class="car-inb-ramp-lbl">Zmień rampę:
          <select class="car-ramp-sel" id="car-ev-ramp-sel">
            ${[1, 2, 3, 4].map(r => `<option value="${r}" ${Number(p.ramp) === r ? 'selected' : ''}>Rampa ${r}</option>`).join('')}
          </select>
        </label>
        <div class="act" style="margin-top:6px">
          ${!isDone ? `<button type="button" class="btn dark" id="car-ev-confirm">Kontrola odbioru</button>` : ''}
          <button type="button" class="btn" id="car-ev-manifest">Manifest / Protokół</button>
          <button type="button" class="btn" id="car-ev-notify">Powiadom halę</button>
          <button type="button" class="btn ghost" onclick="close_()">Zamknij</button>
        </div>
      </div>`);
    const rSel = document.getElementById('car-ev-ramp-sel');
    if (rSel) {
      rSel.onchange = async () => {
        try {
          const res = await apiFetch(`/api/carriers/pickups/${encodeURIComponent(p.id)}/ramp`, {
            method: 'POST',
            body: JSON.stringify({ companyId: ui.companyId, ramp: Number(rSel.value) })
          });
          ui.state = res.state;
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(`Zmieniono rampę odbioru ${p.providerName} na Rampę ${rSel.value}`);
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Błąd zmiany rampy.');
        }
      };
    }
    const cBtn = document.getElementById('car-ev-confirm');
    if (cBtn) cBtn.onclick = () => openConfirmModal(p.id);
    const mBtn = document.getElementById('car-ev-manifest');
    if (mBtn) mBtn.onclick = () => openManifestModal(p.id);
    const nBtn = document.getElementById('car-ev-notify');
    if (nBtn) nBtn.onclick = async () => {
      try {
        const res = await apiFetch(`/api/carriers/pickups/${encodeURIComponent(p.id)}/notify-hall`, {
          method: 'POST',
          body: JSON.stringify({ companyId: ui.companyId })
        });
        ui.state = res.state;
        renderIntoCurrentBox();
        if (typeof close_ === 'function') close_();
        if (typeof log === 'function') log('Hala', res.notice);
        if (typeof toast === 'function') toast(`Powiadomiono halę: ${res.notice}`);
      } catch (err) {
        if (typeof toast === 'function') toast(err?.message || 'Błąd powiadomienia hali.');
      }
    };
  }

  /* ==================== ZAKŁADKA 4: Historia, statystyki i Konta przewoźników ==================== */

  function renderHistoryAndAccountsTab(st) {
    const subNav = `
      <div class="tools">
        <div class="seg">
          <button type="button" class="${ui.subTab4 === 'history' ? 'on' : ''}" data-car-sub4="history">4A. Historia i punktualność</button>
          <button type="button" class="${ui.subTab4 === 'accounts' ? 'on' : ''}" data-car-sub4="accounts">4B. Konta przewoźników (Multi-tenant)</button>
        </div>
        <span class="muted">Aktywna firma: <b>${e(st.company.name)}</b></span>
      </div>`;

    return subNav + (ui.subTab4 === 'history' ? renderHistorySubTab(st) : renderAccountsSubTab(st));
  }

  function renderHistorySubTab(st) {
    const baseStats = ui.histDays === 90 ? st.stats90 : st.stats30;
    const rawEntries = baseStats?.entries || [];
    const entries = ui.histProvider === 'all' ? rawEntries : rawEntries.filter(x => x.provider === ui.histProvider);

    const totalPickups = entries.length;
    const onTimeN = entries.filter(x => x.delayMin <= 0 && x.status !== 'delayed').length;
    const onTimePct = totalPickups ? Math.round((onTimeN / totalPickups) * 100) : 100;
    const collectedSum = entries.reduce((s, x) => s + (Number(x.collectedCount) || 0), 0);
    const uncollectedSum = entries.reduce((s, x) => s + (Number(x.uncollectedCount) || 0), 0);

    const ranking = (baseStats?.ranking || []).filter(r => ui.histProvider === 'all' || r.provider === ui.histProvider);

    return `
      <div class="tools">
        <div class="seg">
          <button type="button" class="${ui.histDays === 30 ? 'on' : ''}" data-car-hdays="30">Ostatnie 30 dni</button>
          <button type="button" class="${ui.histDays === 90 ? 'on' : ''}" data-car-hdays="90">Ostatnie 90 dni</button>
        </div>
        <select id="car-hist-prov" class="car-sel" aria-label="Filtruj przewoźnika">
          <option value="all" ${ui.histProvider === 'all' ? 'selected' : ''}>Wszyscy przewoźnicy</option>
          ${(st.catalog || []).map(c => `<option value="${e(c.id)}" ${ui.histProvider === c.id ? 'selected' : ''}>${e(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="strip">
        <div class="kpi"><div class="lbl">Odbiory (${ui.histDays} dni)</div><div class="val">${totalPickups}</div><div class="hint">archiwum firmy ${e(st.company.name)}</div></div>
        <div class="kpi"><div class="lbl">Średnia punktualność</div><div class="val" style="color:${onTimePct >= 85 ? 'var(--gr)' : 'var(--or)'}">${onTimePct}%</div><div class="hint">${onTimeN} z ${totalPickups} kursów na czas</div></div>
        <div class="kpi"><div class="lbl">Odebrane paczki / palety</div><div class="val">${collectedSum}</div><div class="hint">potwierdzone wydania z ramp</div></div>
        <div class="kpi"><div class="lbl">Nieodebrane paczki</div><div class="val" style="color:${uncollectedSum > 0 ? 'var(--rd)' : 'var(--gr)'}">${uncollectedSum}</div><div class="hint">wykryte przy kontroli odbioru</div></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h3>Ranking punktualności przewoźników <small>ostatnie ${ui.histDays} dni · % przyjazdów w oknie</small></h3>
        ${ranking.length ? `<div class="tw"><table>
          <thead><tr><th>Przewoźnik</th><th>Punktualność (% na czas)</th><th>Śr. opóźnienie</th><th>Kursy</th><th>Odebrane</th><th>Nieodebrane</th></tr></thead>
          <tbody>
            ${ranking.map(r => `<tr>
              <td><span style="display:inline-flex;align-items:center;gap:8px">${carrierLogoHtml(r.provider, r.providerName)} <b>${e(r.providerName)}</b></span></td>
              <td style="min-width:190px"><div style="display:flex;align-items:center;gap:10px"><div class="bar" style="flex:1"><i style="width:${r.onTimePct}%;background:${r.onTimePct >= 85 ? 'var(--gr)' : r.onTimePct >= 65 ? 'var(--or)' : 'var(--rd)'}"></i></div><b>${r.onTimePct}%</b></div></td>
              <td>${r.avgDelayMin > 0 ? `+${r.avgDelayMin} min` : '0 min'}</td>
              <td>${r.pickups}</td>
              <td>${r.collected}</td>
              <td>${r.uncollected > 0 ? `<span class="pill p-r">${r.uncollected}</span>` : '<span class="pill p-g">0</span>'}</td>
            </tr>`).join('')}
          </tbody>
        </table></div>` : '<p class="muted">Brak historii odbiorów w wybranym okresie.</p>'}
      </div>

      <div class="card">
        <h3>Archiwum odbiorów <small>planowane okno vs faktyczny przyjazd i rozbieżności</small></h3>
        ${entries.length ? `<div class="tw"><table>
          <thead><tr><th>Data</th><th>Przewoźnik</th><th>Rampa</th><th>Planowane okno</th><th>Faktyczny przyjazd</th><th>Różnica</th><th>Zadeklar. / Odebr.</th><th>Nieodebr.</th><th>Status</th><th>Uwagi</th></tr></thead>
          <tbody>
            ${entries.map(h => {
              const sm = historyStatusMeta(h.status);
              return `<tr>
                <td><b>${e(h.date)}</b></td>
                <td><span style="display:inline-flex;align-items:center;gap:8px">${carrierLogoHtml(h.provider, h.providerName)} ${e(h.providerName)}</span></td>
                <td>Rampa ${h.ramp}</td>
                <td>${e(h.windowStart)}–${e(h.windowEnd)}</td>
                <td><b>${e(h.actualArrival || '—')}</b></td>
                <td>${h.delayMin > 0 ? `<span style="color:var(--rd);font-weight:600">+${h.delayMin} min</span>` : '<span style="color:var(--gr)">w oknie</span>'}</td>
                <td>${h.declaredCount} / <b>${h.collectedCount}</b></td>
                <td>${h.uncollectedCount > 0 ? `<span class="pill p-r">${h.uncollectedCount}</span>` : '0'}</td>
                <td><span class="pill ${sm.cls}">${e(sm.label)}</span></td>
                <td><small>${e(h.note || '—')}</small></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table></div>` : '<p class="muted">Brak wpisów w archiwum dla tego filtra.</p>'}
      </div>`;
  }

  function renderAccountsSubTab(st) {
    const header = `
      <div class="car-banner car-banner-ac" style="margin-bottom:16px">
        <div class="car-banner-txt">
          <b>Konta przewoźników: ${e(st.company.name)} · ID: ${e(st.company.id)}</b>
          <span>Ścisła izolacja multi-tenant. Klucze API, tokeny i hasła szyfrowane są po stronie serwera (AES-256-GCM) i nigdy nie wracają w jawnym tekście do przeglądarki ani do AI.</span>
        </div>
        <span class="pill p-g">AES-256-GCM</span>
      </div>`;

    const cards = (st.catalog || []).map(meta => {
      const acc = st.accounts?.[meta.id] || {};
      const testRes = ui.testResults[meta.id] || (acc.lastTestMsg ? { ok: acc.lastTestOk, message: acc.lastTestMsg } : null);
      const statusBadge = acc.mode === 'production'
        ? (acc.configured ? '<span class="pill p-g">Produkcja · skonfigurowane</span>' : '<span class="pill p-o">Produkcja · uzupełnij klucze</span>')
        : '<span class="pill p-b">Sandbox · bezpieczna symulacja</span>';

      const fieldsHtml = (meta.fields || []).map(f => {
        if (f.secret) {
          const secInfo = acc.secretStatus?.[f.key] || { configured: false, masked: '' };
          const ph = secInfo.configured ? `Zapisano (${secInfo.masked}) — wpisz, aby zmienić` : (f.placeholder || '');
          return `<label>${e(f.label)} ${secInfo.configured ? `<small class="car-ok-txt">(${e(secInfo.masked)})</small>` : ''}
            <input type="password" name="sec_${e(f.key)}" autocomplete="new-password" placeholder="${e(ph)}"></label>`;
        }
        return `<label>${e(f.label)}
          <input type="text" name="pub_${e(f.key)}" value="${e(acc.publicFields?.[f.key] || '')}" placeholder="${e(f.placeholder || '')}"></label>`;
      }).join('');

      const webhookBox = meta.supportsWebhook && acc.webhookUrl
        ? `<div class="car-wh-box">
            <small>Adres Webhooka (${e(st.company.id)}):</small>
            <div class="car-wh-row">
              <code>POST ${e(acc.webhookUrl)}</code>
              <button type="button" class="btn ghost" data-car-copy="${e(acc.webhookUrl)}">Kopiuj URL</button>
            </div>
          </div>`
        : '';

      const days = acc.schedule?.days || ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'];

      return `
        <form class="card car-acc-card" data-car-acc-form="${e(meta.id)}">
          <div class="car-card-hd">
            <div class="car-card-brand">
              ${carrierLogoHtml(meta.id, acc.publicFields?.carrierBrand || meta.name)}
              <div>
                <div class="car-card-title">${e(meta.fullName)}</div>
                <small class="muted">${e(meta.protocol)}</small>
              </div>
            </div>
            ${statusBadge}
          </div>
          <p class="car-acc-note">${e(meta.note)}</p>

          <div class="car-acc-grid">
            <label>Tryb pracy
              <select name="mode">
                <option value="sandbox" ${acc.mode !== 'production' ? 'selected' : ''}>Sandbox (bezpieczna symulacja)</option>
                <option value="production" ${acc.mode === 'production' ? 'selected' : ''}>Produkcja (prawdziwe API firmy)</option>
              </select>
            </label>
            ${fieldsHtml}
          </div>

          ${webhookBox}

          <div class="car-op-box">
            <div class="car-op-row">
              <label class="car-chk"><input type="checkbox" name="fixedSchedule" ${acc.schedule?.fixedSchedule ? 'checked' : ''}> <b>Stały podjazd z umowy</b></label>
              <div class="car-days">
                ${DAYS_PL.map(d => `<label class="car-day-chip"><input type="checkbox" name="days" value="${d}" ${days.includes(d) ? 'checked' : ''}><span>${d}</span></label>`).join('')}
              </div>
            </div>
            <div class="car-op-grid">
              <label>Okno od<input type="time" name="windowStart" value="${e(acc.schedule?.windowStart || '14:00')}"></label>
              <label>Okno do<input type="time" name="windowEnd" value="${e(acc.schedule?.windowEnd || '16:00')}"></label>
              <label>Bufor Cut-off (min)<input type="number" name="cutoffBufferMin" min="0" max="180" value="${Number(acc.cutoffBufferMin ?? 30)}"></label>
              <label>Próg auto-propozycji (szt.)<input type="number" name="autoProposalThreshold" min="0" max="5000" value="${Number(acc.autoProposalThreshold ?? 15)}"></label>
              <label>Domyślna rampa
                <select name="defaultRamp">
                  ${[1, 2, 3, 4].map(r => `<option value="${r}" ${Number(acc.defaultRamp || 1) === r ? 'selected' : ''}>Rampa ${r}</option>`).join('')}
                </select>
              </label>
              <label>Interwał pollingu (min)<input type="number" name="pollIntervalMin" min="5" max="180" value="${Number(acc.pollIntervalMin || 15)}"></label>
            </div>
            <label class="car-chk" style="margin-top:8px"><input type="checkbox" name="requireConfirmation" ${acc.requireConfirmation !== false ? 'checked' : ''}> Wymagaj potwierdzenia przed zamówieniem podjazdu (zalecane)</label>
          </div>

          ${testRes ? `<div class="car-test-msg ${testRes.ok ? 'is-ok' : 'is-err'}">${e(testRes.message)}${testRes.latencyMs ? ` (${testRes.latencyMs} ms)` : ''}</div>` : ''}

          <div class="act" style="margin-top:12px">
            <button type="submit" class="btn dark">Zapisz konto (AES-256-GCM)</button>
            <button type="button" class="btn" data-car-test-acc="${e(meta.id)}">Testuj połączenie</button>
            <button type="button" class="btn ghost" data-car-clear-acc="${e(meta.id)}">Wyczyść dane logowania</button>
          </div>
        </form>`;
    }).join('');

    return header + `<div class="car-acc-list">${cards}</div>`;
  }

  /* ==================== Modale operacyjne ==================== */

  async function openManifestModal(pickupId) {
    try {
      const res = await apiFetch(`/api/carriers/pickups/${encodeURIComponent(pickupId)}/manifest?companyId=${encodeURIComponent(ui.companyId)}`);
      const m = res.manifest;
      const barcodeSvg = typeof code128 === 'function' ? code128(m.barcode) : `<code>${e(m.barcode)}</code>`;
      const unit = m.pickup.cargoType === 'pallets' ? 'palet EUR' : 'paczek';

      modal(`
        <div class="car-manifest-wrap">
          <div class="car-manifest" id="car-manifest-print-area">
            <div class="car-man-top">
              <div>
                <h2>Protokół przekazania / Manifest przewoźnika</h2>
                <div><b>${e(m.company.name)}</b>${m.company.nip ? ` · NIP: ${e(m.company.nip)}` : ''}</div>
                <small class="muted">${e(m.company.address || '')}</small>
              </div>
              <div class="car-man-right">
                ${carrierLogoHtml(m.carrier.provider, m.carrier.name)}
                <div><b>${e(m.manifestNo)}</b></div>
                <small>Data: ${e(m.pickup.date)} · Okno: ${e(m.pickup.window)} · Rampa ${m.pickup.ramp}</small>
              </div>
            </div>
            <div class="car-man-barcode">
              ${barcodeSvg}
              <div class="code">${e(m.barcode)}</div>
              <small>Zbiorczy kod manifestu Code 128 · Zlecenie: ${e(m.carrier.dispatchId)} · Tryb: ${m.mode === 'sandbox' ? 'Sandbox' : 'Produkcja'}</small>
            </div>
            <div class="tw">
              <table>
                <thead><tr><th>Lp.</th><th>Numer listu przewozowego</th><th>Zamówienie</th><th>Odbiorca</th><th>Waga</th><th>Status</th></tr></thead>
                <tbody>
                  ${(m.parcels || []).map((pr, idx) => `<tr>
                    <td>${idx + 1}</td>
                    <td><code>${e(pr.tracking)}</code></td>
                    <td>${e(pr.orderId)}</td>
                    <td>${e(pr.recipient)}</td>
                    <td>${pr.weightKg} kg</td>
                    <td>${pr.status === 'uncollected' ? 'Nieodebrane' : pr.status === 'collected' ? 'Odebrane' : 'Gotowe'}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
            <div class="car-man-sum">
              <span>Łącznie zadeklarowanych: <b>${m.pickup.declaredCount} ${unit}</b> (w tabeli pokazano ${m.totalCount} pozycji)</span>
              <span>Łączna waga (próbka): <b>${m.totalWeightKg} kg</b></span>
            </div>
            <div class="car-man-signs">
              <div><div class="car-sign-line"></div><small>Data, godzina i podpis magazyniera (wydającego)</small></div>
              <div><div class="car-sign-line"></div><small>Podpis kuriera / przewoźnika (odbierającego)</small></div>
            </div>
          </div>
          <div class="act" style="margin-top:14px">
            <button type="button" class="btn dark" id="car-print-man-btn">Drukuj protokół / PDF</button>
            <button type="button" class="btn ghost" onclick="close_()">Zamknij</button>
          </div>
        </div>`);

      const pBtn = document.getElementById('car-print-man-btn');
      if (pBtn) {
        pBtn.onclick = () => {
          document.body.classList.add('manifestprint');
          window.print();
          document.body.classList.remove('manifestprint');
        };
      }
      await loadState(ui.companyId, true);
    } catch (err) {
      if (typeof toast === 'function') toast(err?.message || 'Nie udało się wygenerować manifestu.');
    }
  }

  function openConfirmModal(pickupId) {
    const p = (ui.state?.pickups || []).find(x => x.id === pickupId);
    if (!p) return;
    const declared = Number(p.declaredCount) || 0;
    const unit = p.cargoType === 'pallets' ? 'palet EUR' : 'paczek';
    const nowHm = typeof now === 'function' ? now() : fmtTimeShort(new Date().toISOString());
    const parcels = Array.isArray(p.parcels) ? p.parcels : [];

    modal(`
      <form class="form wms-wide" id="car-confirm-form">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <h2>Kontrola odbioru · ${e(p.providerName)}</h2>
          ${carrierLogoHtml(p.provider, p.providerName)}
        </div>
        <p class="muted">Okno ${e(p.windowStart)}–${e(p.windowEnd)} · Rampa ${p.ramp} · Zadeklarowane do wydania: <b>${declared} ${unit}</b></p>

        <div class="wms-fields">
          <label>Faktycznie odebrane (${unit})
            <input type="number" name="actualCount" id="car-cf-actual" min="0" max="${declared}" value="${declared}" required>
          </label>
          <label>Faktyczna godzina przyjazdu kuriera
            <input type="time" name="actualArrival" value="${e(nowHm)}" required>
          </label>
        </div>

        <div id="car-cf-warn" class="car-test-msg is-err" style="display:none"></div>

        <div class="car-scan-row">
          <label style="flex:1">Skaner kodów przesyłek (opcjonalnie)
            <input type="text" id="car-scan-in" placeholder="Zeskanuj lub wpisz nr listu i naciśnij Enter" autocomplete="off">
          </label>
          <button type="button" class="btn" id="car-scan-all">Zaznacz wszystkie</button>
        </div>

        ${parcels.length ? `<div class="car-parcel-list" id="car-cf-list">
          ${parcels.map(pr => `<label class="car-parcel-item"><input type="checkbox" name="scanned" value="${e(pr.tracking)}" checked> <code>${e(pr.tracking)}</code> <span>${e(pr.orderId)} · ${e(pr.recipient)}</span></label>`).join('')}
        </div>` : ''}

        <label class="car-chk" id="car-cf-carry-wrap" style="margin-top:6px">
          <input type="checkbox" name="moveUncollected" checked>
          Przenieś nieodebrane ${unit} automatycznie na kolejny odbiór i powiadom kierownika
        </label>

        <label>Uwagi do odbioru
          <input type="text" name="note" maxlength="200" placeholder="np. brak miejsca w aucie kuriera, spóźnienie, uszkodzony karton">
        </label>

        <div class="act">
          <button type="submit" class="btn dark">Potwierdź odbiór i zapisz w historii</button>
          <button type="button" class="btn ghost" onclick="close_()">Anuluj</button>
        </div>
      </form>`);

    const form = document.getElementById('car-confirm-form');
    const actualIn = document.getElementById('car-cf-actual');
    const warnEl = document.getElementById('car-cf-warn');
    const scanIn = document.getElementById('car-scan-in');

    const updateWarn = () => {
      const val = Math.max(0, Math.min(declared, Number(actualIn.value) || 0));
      const diff = declared - val;
      if (diff > 0) {
        warnEl.style.display = 'block';
        warnEl.textContent = `Uwaga: brakuje ${diff} ${unit} względem zadeklarowanych ${declared}. Zostaną automatycznie oznaczone jako „Nieodebrane” z alertem dla kierownika.`;
      } else {
        warnEl.style.display = 'none';
      }
    };
    actualIn.oninput = updateWarn;
    updateWarn();

    const listEl = document.getElementById('car-cf-list');
    if (scanIn && listEl) {
      scanIn.onkeydown = ev => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const code = scanIn.value.trim().toUpperCase();
        if (!code) return;
        const cb = [...listEl.querySelectorAll('input[name="scanned"]')].find(x => x.value.toUpperCase() === code);
        if (cb) {
          cb.checked = true;
          scanIn.value = '';
          if (typeof toast === 'function') toast(`Zeskanowano: ${code}`);
        } else if (typeof toast === 'function') {
          toast(`Nie znaleziono kodu ${code} na liście tego odbioru.`);
        }
      };
    }
    const allBtn = document.getElementById('car-scan-all');
    if (allBtn && listEl) {
      allBtn.onclick = () => {
        const boxes = [...listEl.querySelectorAll('input[name="scanned"]')];
        const allChecked = boxes.every(b => b.checked);
        boxes.forEach(b => { b.checked = !allChecked; });
        if (!allChecked) actualIn.value = String(declared);
        else actualIn.value = '0';
        updateWarn();
      };
    }

    form.onsubmit = async ev => {
      ev.preventDefault();
      const scannedCodes = listEl ? [...listEl.querySelectorAll('input[name="scanned"]:checked')].map(x => x.value) : [];
      const actualCount = Number(actualIn.value);
      try {
        const res = await apiFetch(`/api/carriers/pickups/${encodeURIComponent(p.id)}/confirm`, {
          method: 'POST',
          body: JSON.stringify({
            companyId: ui.companyId,
            actualCount,
            scannedCodes,
            actualArrival: form.actualArrival.value,
            moveUncollectedToNext: form.moveUncollected.checked,
            note: form.note.value.trim()
          })
        });
        ui.state = res.state;
        updateNavBadgeOnly();
        if (typeof close_ === 'function') close_();
        renderIntoCurrentBox();
        const ho = res.handover;
        if (typeof log === 'function') {
          log('Kurier', `${p.providerName}: wydano ${ho.pickup.collectedCount}/${ho.pickup.declaredCount} ${unit}${ho.uncollectedCount ? ` (nieodebrane: ${ho.uncollectedCount})` : ''}`);
        }
        window.wmsOpsLog?.({
          eventType: 'CARRIER_HANDOVER',
          entityType: 'carrier',
          entityId: p.id || p.providerName,
          title: `Wydano kurierowi ${p.providerName}: ${ho.pickup.collectedCount}/${ho.pickup.declaredCount} ${unit}`,
          fromLoc: p.ramp || 'RAMPA',
          toLoc: p.providerName,
          qtyDelta: -(Number(ho.pickup.collectedCount) || 0),
          carrier: p.providerName,
          severity: ho.uncollectedCount > 0 ? 'warn' : 'info'
        });
        if (typeof toast === 'function') {
          toast(ho.uncollectedCount > 0
            ? `Zapisano odbiór z brakiem ${ho.uncollectedCount} ${unit} (Nieodebrane${ho.carriedToPickup ? ` → przeniesiono na ${ho.carriedToPickup.date}` : ''})`
            : `Potwierdzono kompletny odbiór ${p.providerName} (${ho.pickup.collectedCount} ${unit})`);
        }
      } catch (err) {
        if (typeof toast === 'function') toast(err?.message || 'Błąd zapisu kontroli odbioru.');
      }
    };
  }

  async function openOrderPickupModal(defaultProvider = 'inpost', existingPickupId = '') {
    const st = ui.state;
    const existing = existingPickupId ? (st.pickups || []).find(p => p.id === existingPickupId) : null;
    const prov = existing?.provider || defaultProvider || 'inpost';
    const defDate = existing?.date || todayStr();

    modal(`
      <form class="form wms-wide" id="car-order-form">
        <h2>${existing ? `Zamów podjazd · ${e(existing.providerName)}` : 'Nowy odbiór kurierski / Zamów podjazd'}</h2>
        <p class="muted">Pobiera dostępne okna z adaptera przewoźnika. W trybie Sandbox podjazd jest bezpiecznie symulowany bez wysyłki płatnego zlecenia.</p>
        <div class="wms-fields">
          <label>Przewoźnik
            <select name="provider" id="car-ord-prov" ${existing ? 'disabled' : ''}>
              ${(st.catalog || []).map(c => `<option value="${e(c.id)}" ${c.id === prov ? 'selected' : ''}>${e(c.name)} (${e(c.protocol)})</option>`).join('')}
            </select>
          </label>
          <label>Data odbioru
            <input type="date" name="date" id="car-ord-date" value="${e(defDate)}" required>
          </label>
          <label>Dostępne okno podjazdu
            <select name="slot" id="car-ord-slot"><option value="15:00|17:00">Ładowanie okien…</option></select>
          </label>
          <label>Rampa
            <select name="ramp">
              ${[1, 2, 3, 4].map(r => `<option value="${r}" ${Number(existing?.ramp || st.accounts?.[prov]?.defaultRamp || 1) === r ? 'selected' : ''}>Rampa ${r}</option>`).join('')}
            </select>
          </label>
          <label>Liczba sztuk (paczki / palety)
            <input type="number" name="parcelCount" min="1" max="2000" value="${Number(existing?.declaredCount || 18)}" required>
          </label>
          <label>Rodzaj ładunku
            <select name="cargoType">
              <option value="parcels" ${(existing?.cargoType || prov) !== 'pallet' && existing?.cargoType !== 'pallets' ? 'selected' : ''}>Paczki</option>
              <option value="pallets" ${prov === 'pallet' || existing?.cargoType === 'pallets' ? 'selected' : ''}>Palety EUR</option>
            </select>
          </label>
        </div>
        <div class="act">
          <button type="submit" class="btn dark">Zamów podjazd</button>
          <button type="button" class="btn ghost" onclick="close_()">Anuluj</button>
        </div>
      </form>`);

    const form = document.getElementById('car-order-form');
    const provSel = document.getElementById('car-ord-prov');
    const dateIn = document.getElementById('car-ord-date');
    const slotSel = document.getElementById('car-ord-slot');

    const loadSlots = async () => {
      const pId = existing ? prov : provSel.value;
      try {
        const tf = await apiFetch(`/api/carriers/timeframes?companyId=${encodeURIComponent(ui.companyId)}&provider=${encodeURIComponent(pId)}&date=${encodeURIComponent(dateIn.value)}`);
        slotSel.innerHTML = (tf.timeframes || []).map(s => `<option value="${e(s.start)}|${e(s.end)}" ${s.preferred ? 'selected' : ''}>${e(s.label)}</option>`).join('');
      } catch {
        slotSel.innerHTML = '<option value="14:00|16:00">14:00–16:00</option><option value="15:00|17:00">15:00–17:00</option>';
      }
    };
    provSel.onchange = loadSlots;
    dateIn.onchange = loadSlots;
    await loadSlots();

    form.onsubmit = async ev => {
      ev.preventDefault();
      const [windowStart, windowEnd] = String(slotSel.value || '15:00|17:00').split('|');
      try {
        const res = await apiFetch('/api/carriers/pickups', {
          method: 'POST',
          body: JSON.stringify({
            companyId: ui.companyId,
            provider: existing ? prov : provSel.value,
            existingPickupId: existingPickupId || '',
            date: dateIn.value,
            windowStart,
            windowEnd,
            ramp: Number(form.ramp.value),
            parcelCount: Number(form.parcelCount.value),
            cargoType: form.cargoType.value
          })
        });
        ui.state = res.state;
        updateNavBadgeOnly();
        if (typeof close_ === 'function') close_();
        renderIntoCurrentBox();
        if (typeof log === 'function') log('Kurier', res.order.message);
        if (typeof toast === 'function') toast(res.order.message);
      } catch (err) {
        if (typeof toast === 'function') toast(err?.message || 'Nie udało się zamówić podjazdu.');
      }
    };
  }

  function openRescheduleModal(pickupId) {
    const p = (ui.state?.pickups || []).find(x => x.id === pickupId);
    if (!p) return;
    const curStart = hmToMin(p.windowStart) ?? (14 * 60);
    const curDur = Math.max(60, (hmToMin(p.windowEnd) ?? (curStart + 120)) - curStart);
    const defStartMin = Math.min(21 * 60, curStart + 120);
    const defEndMin = Math.min(23 * 60 + 30, defStartMin + curDur);
    modal(`
      <form class="form" id="car-resch-form">
        <h2>Przełóż okno odbioru · ${e(p.providerName)}</h2>
        <div class="wms-fields">
          <label>Data<input type="date" name="date" value="${e(p.date)}" required></label>
          <label>Rampa<select name="ramp">${[1, 2, 3, 4].map(r => `<option value="${r}" ${Number(p.ramp) === r ? 'selected' : ''}>Rampa ${r}</option>`).join('')}</select></label>
          <label>Okno od<input type="time" name="windowStart" value="${e(minToHm(defStartMin))}" required></label>
          <label>Okno do<input type="time" name="windowEnd" value="${e(minToHm(defEndMin))}" required></label>
        </div>
        <div class="act">
          <button type="submit" class="btn dark">Zapisz nowe okno</button>
          <button type="button" class="btn ghost" onclick="close_()">Anuluj</button>
        </div>
      </form>`);
    const f = document.getElementById('car-resch-form');
    f.onsubmit = async ev => {
      ev.preventDefault();
      if (!isValidTimeWindow(f.windowStart.value, f.windowEnd.value)) {
        if (typeof toast === 'function') toast('Godzina zakończenia okna musi być późniejsza niż godzina rozpoczęcia.');
        return;
      }
      try {
        const res = await apiFetch(`/api/carriers/pickups/${encodeURIComponent(p.id)}/ramp`, {
          method: 'POST',
          body: JSON.stringify({
            companyId: ui.companyId,
            date: f.date.value,
            ramp: Number(f.ramp.value),
            windowStart: f.windowStart.value,
            windowEnd: f.windowEnd.value,
            rescheduled: true
          })
        });
        ui.state = res.state;
        updateNavBadgeOnly();
        if (typeof close_ === 'function') close_();
        renderIntoCurrentBox();
        if (typeof toast === 'function') toast(`Przełożono odbiór ${p.providerName} na ${f.windowStart.value}–${f.windowEnd.value} (Rampa ${f.ramp.value})`);
      } catch (err) {
        if (typeof toast === 'function') toast(err?.message || 'Nie udało się przełożyć odbioru.');
      }
    };
  }

  function openNewInboundModal() {
    const st = ui.state;
    const catalogProds = typeof prods !== 'undefined' && Array.isArray(prods) ? prods : [];
    const catList = typeof CAT !== 'undefined' ? Object.keys(CAT) : ['Dom', 'Biuro', 'Sport', 'Elektronika', 'Kosmetyki'];
    const prodOpts = (selSku) => catalogProds.map(p =>
      `<option value="${e(p.sku)}" ${p.sku === selSku ? 'selected' : ''}>${e(p.name)} (${e(p.sku)})</option>`
    ).join('');
    const catOpts = catList.map(c => `<option value="${e(c)}">${e(c)}</option>`).join('');

    modal(`
      <form class="form wms-wide" id="car-inb-form">
        <h2>Nowa awizacja dostawy DO magazynu (Inbound)</h2>
        <p class="muted">Zarejestruj nadchodzącą dostawę od dostawcy wraz z konkretnymi produktami (z kartoteki lub zupełnie nowymi — AI sprawdzi duplikaty i nada unikalny kod 200…).</p>
        <div class="wms-fields">
          <label>Dostawca<input type="text" name="supplier" required maxlength="80" placeholder="np. Hurtownia Centralna Sp. z o.o."></label>
          <label>Zamówienie zakupu (PO)<input type="text" name="poNumber" maxlength="40" placeholder="np. PO-2026-0112"></label>
          <label>Przewoźnik
            <select name="provider">
              ${(st.catalog || []).map(c => `<option value="${e(c.id)}" ${c.id === 'pallet' ? 'selected' : ''}>${e(c.name)}</option>`).join('')}
            </select>
          </label>
          <label>Numer śledzenia (tracking)<input type="text" name="tracking" maxlength="60" placeholder="np. RBN-PL-102938"></label>
          <label>Data dostawy<input type="date" name="date" value="${e(addDaysIso(todayStr(), 1))}" required></label>
          <label>Rampa<select name="ramp">${[1, 2, 3, 4].map(r => `<option value="${r}" ${r === 3 ? 'selected' : ''}>Rampa ${r}</option>`).join('')}</select></label>
          <label>Okno od<input type="time" name="windowStart" value="09:00" required></label>
          <label>Okno do<input type="time" name="windowEnd" value="11:00" required></label>
          <label>Wymagane miejsca paletowe<input type="number" name="palletsRequired" min="1" max="30" value="3" required></label>
          <label>Docelowa strefa
            <select name="targetZone">
              <option value="Strefa 1">Strefa 1 (regały A–B)</option>
              <option value="Strefa 2" selected>Strefa 2 (regały C–D)</option>
              <option value="Strefa 3">Strefa 3 (regały E–F)</option>
            </select>
          </label>
          <label>SSCC-18 dostawcy z ASN (opcjonalnie)<input type="text" name="supplierSscc" maxlength="18" inputmode="numeric" placeholder="18 cyfr, np. 359012340000010999"></label>
          <label>Opis wolumenu<input type="text" name="packageDesc" maxlength="80" placeholder="Opcjonalnie (auto z pozycji)"></label>
        </div>
        <div class="wms-lines-head">
          <b>Produkty w dostawie</b>
          <div class="act">
            <button type="button" class="btn" id="car-inb-add-item">+ Dodaj produkt</button>
            <button type="button" class="btn" id="car-inb-add-new-item">+ Nowy produkt (spoza kartoteki)</button>
          </div>
        </div>
        <div id="car-inb-items" class="car-inb-items-edit"></div>
        <label>Uwagi<input type="text" name="note" maxlength="200" placeholder="Opcjonalnie"></label>
        <div class="act">
          <button type="submit" class="btn dark">Dodaj awizację</button>
          <button type="button" class="btn ghost" onclick="close_()">Anuluj</button>
        </div>
      </form>`);

    const f = document.getElementById('car-inb-form');
    const itemsBox = document.getElementById('car-inb-items');

    const addItemRow = (sku = catalogProds[0]?.sku || 'SKU-1001', qty = 40) => {
      const row = document.createElement('div');
      row.className = 'car-inb-item-row';
      row.dataset.mode = 'existing';
      row.innerHTML = `
        <select name="itemSku" aria-label="Produkt">${prodOpts(sku)}</select>
        <input name="itemQty" type="number" min="1" step="1" value="${qty}" placeholder="Ilość" aria-label="Ilość">
        <input name="itemPack" type="text" maxlength="40" placeholder="Opakowanie (np. 4 kart.)" aria-label="Opakowanie">
        <input name="itemLot" type="text" maxlength="32" placeholder="Partia / LOT" aria-label="LOT">
        <input name="itemExp" type="date" aria-label="Termin FEFO" title="Data ważności (FEFO)">
        <label class="car-chk" title="Towar przyjeżdża bez kodu EAN — wymaga etykietowania przy przyjęciu"><input type="checkbox" name="itemNoEan"> <span>Brak EAN</span></label>
        <div class="act">
          <button type="button" class="btn ghost" data-car-check-code="1" title="AI sprawdzi lub nada kod 200...">AI: Kod</button>
          <button type="button" class="btn ghost" data-car-rm-item="1" aria-label="Usuń pozycję">Usuń</button>
        </div>
        <small class="muted car-item-code-msg" style="grid-column:1/-1"></small>`;
      itemsBox.append(row);
    };

    const addNewProdRow = () => {
      const row = document.createElement('div');
      row.className = 'car-inb-item-row is-new-prod';
      row.dataset.mode = 'new';
      row.innerHTML = `
        <div class="wms-new-prod-badge"><span class="pill p-b">+ Nowy produkt (spoza kartoteki)</span><small class="muted">Zostanie dodany trwale do magazynu (nowe SKU + kod 200…)</small></div>
        <input name="newName" type="text" required maxlength="80" placeholder="Nazwa nowego produktu" aria-label="Nazwa nowego produktu">
        <select name="newCat" aria-label="Kategoria">${catOpts}</select>
        <input name="newKg" type="number" min="0.05" step="0.05" value="0.5" placeholder="Waga kg" aria-label="Waga kg">
        <input name="itemQty" type="number" min="1" step="1" value="24" placeholder="Ilość" aria-label="Ilość">
        <div class="wms-scan-row">
          <input name="newCode" type="text" maxlength="20" placeholder="Kod EAN lub kliknij AI" aria-label="Kod produktu">
          <button type="button" class="btn" data-car-check-code="1">AI: Sprawdź / nadaj kod</button>
        </div>
        <input name="itemLot" type="text" maxlength="32" placeholder="Partia / LOT" aria-label="LOT">
        <input name="itemExp" type="date" aria-label="Termin FEFO" title="Data ważności (FEFO)">
        <button type="button" class="btn ghost" data-car-rm-item="1" aria-label="Usuń pozycję">Usuń</button>
        <small class="muted car-item-code-msg" style="grid-column:1/-1"></small>`;
      itemsBox.append(row);
      row.querySelector('[name="newName"]')?.focus();
    };

    addItemRow(catalogProds[15]?.sku || catalogProds[0]?.sku || 'SKU-1016', 50);

    document.getElementById('car-inb-add-item').onclick = () => addItemRow(catalogProds[0]?.sku || 'SKU-1001', 20);
    document.getElementById('car-inb-add-new-item').onclick = () => addNewProdRow();
    itemsBox.onclick = ev => {
      if (ev.target.closest('[data-car-rm-item]')) {
        if (itemsBox.children.length <= 1) return typeof toast === 'function' && toast('Awizacja musi zawierać co najmniej 1 produkt.');
        ev.target.closest('.car-inb-item-row').remove();
        return;
      }
      const chkBtn = ev.target.closest('[data-car-check-code]');
      if (chkBtn && typeof wmsAiResolveOrAssignCode === 'function') {
        const row = chkBtn.closest('.car-inb-item-row');
        const msgEl = row?.querySelector('.car-item-code-msg');
        if (row?.dataset.mode === 'new') {
          const nm = row.querySelector('[name="newName"]')?.value.trim() || '';
          const curCode = row.querySelector('[name="newCode"]')?.value.trim() || '';
          if (!nm && !curCode) return typeof toast === 'function' && toast('Wpisz nazwę nowego produktu, aby AI sprawdziło kod.');
          const res = wmsAiResolveOrAssignCode({ name: nm, ean: curCode, createIfMissing: false });
          const cIn = row.querySelector('[name="newCode"]');
          if (cIn) cIn.value = res.code;
          if (msgEl) {
            msgEl.innerHTML = res.status === 'matched_existing'
              ? `<span class="pill p-g">✓ Istnieje w WMS</span> ${e(res.product.name)} (${e(res.sku)}) · kod <code>${e(res.code)}</code>`
              : `<span class="pill p-b">Nowy produkt</span> Przygotowano kod wewnętrzny <code>${e(res.code)}</code> (zapisany po dodaniu awizacji)`;
          }
        } else if (row) {
          const sku = row.querySelector('[name="itemSku"]')?.value;
          const noEan = Boolean(row.querySelector('[name="itemNoEan"]')?.checked);
          const res = wmsAiResolveOrAssignCode({ sku, hasBarcode: !noEan, createIfMissing: false });
          if (msgEl) {
            msgEl.innerHTML = `<span class="pill ${res.status === 'assigned_internal_existing' ? 'p-b' : 'p-g'}">${res.status === 'assigned_internal_existing' ? 'Nadano 200…' : '✓ Kod w WMS'}</span> <code>${e(res.code)}</code> · ${e(res.reason)}`;
          }
        }
      }
    };

    f.onsubmit = async ev => {
      ev.preventDefault();
      if (!isValidTimeWindow(f.windowStart.value, f.windowEnd.value)) {
        return typeof toast === 'function' && toast('Godzina zakończenia okna dostawy musi być późniejsza niż godzina rozpoczęcia.');
      }
      const rows = [...itemsBox.querySelectorAll('.car-inb-item-row')];
      const items = [];
      const createdNew = [];
      for (const row of rows) {
        const qty = Math.max(1, Math.round(Number(row.querySelector('[name="itemQty"]').value) || 1));
        if (row.dataset.mode === 'new') {
          const nm = row.querySelector('[name="newName"]')?.value.trim() || '';
          if (!nm) return typeof toast === 'function' && toast('Wpisz nazwę nowego produktu.');
          const cat = row.querySelector('[name="newCat"]')?.value || 'Dom';
          const kg = Math.max(0.05, Number(row.querySelector('[name="newKg"]')?.value || 0.5));
          const typedCode = row.querySelector('[name="newCode"]')?.value.trim() || '';
          const res = typeof wmsAiResolveOrAssignCode === 'function'
            ? wmsAiResolveOrAssignCode({ name: nm, cat, kg, ean: typedCode, createIfMissing: true })
            : { sku: 'SKU-' + (1025 + catalogProds.length), code: typedCode || '', product: { name: nm, kg }, status: 'created_new_product' };
          if (res.status === 'created_new_product') createdNew.push(`${res.product.name} (${res.sku} · ${res.code})`);
          items.push({
            sku: res.sku,
            name: res.product?.name || nm,
            ean: res.code,
            supplierCode: '',
            qty,
            unit: 'szt.',
            packaging: `${Math.max(1, Math.ceil(qty / 10))} kart.`,
            weightKg: kg,
            lot: row.querySelector('[name="itemLot"]').value.trim(),
            expiry: row.querySelector('[name="itemExp"]').value,
            requiresUnitBarcode: false,
            hasBarcode: Boolean(res.code)
          });
        } else {
          const sku = row.querySelector('[name="itemSku"]').value;
          const prod = typeof bySku !== 'undefined' ? bySku[sku] : null;
          const noEan = Boolean(row.querySelector('[name="itemNoEan"]').checked);
          const ean = noEan ? '' : (prod?.eans?.[0]?.code || '');
          const pack = row.querySelector('[name="itemPack"]').value.trim() || `${Math.max(1, Math.ceil(qty / 10))} kart.`;
          items.push({
            sku,
            name: prod?.name || sku,
            ean,
            supplierCode: noEan ? `SUP-${sku.replace(/\D/g, '')}` : '',
            qty,
            unit: 'szt.',
            packaging: pack,
            weightKg: Number(prod?.kg || 0.4),
            lot: row.querySelector('[name="itemLot"]').value.trim(),
            expiry: row.querySelector('[name="itemExp"]').value,
            requiresUnitBarcode: noEan,
            hasBarcode: !noEan && Boolean(ean)
          });
        }
      }
      const units = items.reduce((s, it) => s + it.qty, 0);
      const pals = Number(f.palletsRequired.value) || 2;
      const sscc = f.supplierSscc.value.replace(/\D/g, '').slice(0, 18);
      try {
        const res = await apiFetch('/api/carriers/inbound', {
          method: 'POST',
          body: JSON.stringify({
            companyId: ui.companyId,
            supplier: f.supplier.value.trim(),
            poNumber: f.poNumber.value.trim(),
            provider: f.provider.value,
            tracking: f.tracking.value.trim(),
            date: f.date.value,
            windowStart: f.windowStart.value,
            windowEnd: f.windowEnd.value,
            ramp: Number(f.ramp.value),
            unitsCount: units,
            palletsRequired: pals,
            targetZone: f.targetZone.value,
            supplierSscc: sscc,
            items,
            packageDesc: f.packageDesc.value.trim() || `${units} szt. · ${pals} palet EUR`,
            note: f.note.value.trim()
          })
        });
        ui.state = res.state;
        if (typeof close_ === 'function') close_();
        renderIntoCurrentBox();
        if (typeof toast === 'function') toast(`Dodano awizację dostawy ${res.delivery.poNumber} (${items.length} poz., ${units} szt.${createdNew.length ? ` · nowe SKU: ${createdNew.join(', ')}` : ''})`);
      } catch (err) {
        if (typeof toast === 'function') toast(err?.message || 'Nie udało się dodać awizacji.');
      }
    };
  }

  function openSimWebhookModal() {
    const st = ui.state;
    const whProviders = (st.catalog || []).filter(c => c.supportsWebhook);
    modal(`
      <form class="form" id="car-wh-sim-form">
        <h2>Symuluj webhook przewoźnika (Sandbox)</h2>
        <p class="muted">Wysyła zdarzenie na adres <code>POST /api/carriers/webhooks/:provider/${e(ui.companyId)}</code> i natychmiast aktualizuje status odbioru.</p>
        <label>Przewoźnik webhookowy
          <select name="provider">
            ${whProviders.map(c => `<option value="${e(c.id)}">${e(c.fullName)}</option>`).join('')}
          </select>
        </label>
        <label>Zdarzenie
          <select name="event">
            <option value="courier_arrived_loading">Kurier przyjechał — W trakcie załadunku</option>
            <option value="dispatch_order_confirmed">Potwierdzono podjazd (API)</option>
            <option value="dispatch_order_collected">Odebrano przesyłki (Odebrany)</option>
            <option value="pickup_delayed">Opóźnienie kuriera (Alert)</option>
          </select>
        </label>
        <div class="act">
          <button type="submit" class="btn dark">Wyślij testowy webhook</button>
          <button type="button" class="btn ghost" onclick="close_()">Anuluj</button>
        </div>
      </form>`);
    const f = document.getElementById('car-wh-sim-form');
    f.onsubmit = async ev => {
      ev.preventDefault();
      const prov = f.provider.value;
      const event = f.event.value;
      try {
        const res = await apiFetch(`/api/carriers/webhooks/${encodeURIComponent(prov)}/${encodeURIComponent(ui.companyId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-wms-sandbox-sim': '1' },
          body: JSON.stringify({ event, sandboxSimulation: true, message: `Symulacja webhooka ${prov}: ${event}` })
        });
        if (typeof close_ === 'function') close_();
        await loadState(ui.companyId, true);
        if (typeof cur === 'undefined' || cur !== 'carriers') renderIntoCurrentBox();
        if (typeof log === 'function') log('Webhook', `${prov}: ${event} (${res.updatedPickupId || 'brak dopasowania'})`);
        if (typeof toast === 'function') toast(`Odebrano webhook ${prov} → status: ${pickupStatusMeta(res.mappedStatus).label}`);
      } catch (err) {
        if (typeof toast === 'function') toast(err?.message || 'Błąd symulacji webhooka.');
      }
    };
  }

  function openAddCompanyModal() {
    modal(`
      <form class="form" id="car-add-comp-form">
        <h2>Dodaj nową firmę (Multi-tenant)</h2>
        <p class="muted">Nowa hurtownia otrzyma osobny zestaw kont przewoźników, własne szyfrowane klucze AES-256-GCM oraz izolowane odbiory i webhooki.</p>
        <label>Nazwa firmy / hurtowni<input name="name" required maxlength="80" placeholder="np. Hurtownia Gamma Sp. z o.o."></label>
        <label>NIP (opcjonalnie)<input name="nip" maxlength="20" placeholder="np. 521-334-12-90"></label>
        <label>Adres magazynu<input name="address" maxlength="120" placeholder="np. ul. Przemysłowa 22, 60-001 Poznań"></label>
        <div class="act">
          <button type="submit" class="btn dark">Utwórz firmę</button>
          <button type="button" class="btn ghost" onclick="close_()">Anuluj</button>
        </div>
      </form>`);
    const f = document.getElementById('car-add-comp-form');
    f.onsubmit = async ev => {
      ev.preventDefault();
      try {
        const res = await apiFetch('/api/carriers/companies', {
          method: 'POST',
          body: JSON.stringify({ name: f.name.value.trim(), nip: f.nip.value.trim(), address: f.address.value.trim() })
        });
        ui.state = res.state;
        ui.companyId = res.company.id;
        try { localStorage.setItem(LS_COMPANY_KEY, ui.companyId); } catch {}
        updateNavBadgeOnly();
        if (typeof close_ === 'function') close_();
        renderIntoCurrentBox();
        if (typeof toast === 'function') toast(`Utworzono firmę: ${res.company.name} (${res.company.id})`);
      } catch (err) {
        if (typeof toast === 'function') toast(err?.message || 'Nie udało się dodać firmy.');
      }
    };
  }

  /* -------------------- Integracja z Przyjęciami (wms-inbound.js) -------------------- */

  async function markInboundStatus(deliveryId, status, hints = {}) {
    const allowed = ['scheduled', 'hub', 'in_transit', 'at_ramp', 'received', 'cancelled'];
    if (!allowed.includes(status)) return null;
    const list = ui.state?.inbound || [];
    const hit = list.find(d =>
      (deliveryId && d.id === deliveryId) ||
      (hints.poNumber && d.poNumber && d.poNumber === hints.poNumber) ||
      (hints.tracking && d.tracking && d.tracking === hints.tracking)
    );
    const targetId = hit?.id || deliveryId;
    if (!targetId) return null;
    if (hit && hit.transportStatus === status) return ui.state;
    try {
      const res = await apiFetch(`/api/carriers/inbound/${encodeURIComponent(targetId)}/status`, {
        method: 'POST',
        body: JSON.stringify({ companyId: ui.companyId, transportStatus: status })
      });
      ui.state = res.state;
      updateNavBadgeOnly();
      if (typeof cur !== 'undefined' && cur === 'carriers') renderIntoCurrentBox();
      return res.state;
    } catch {
      return null;
    }
  }

  function prepareInboundPZ(deliveryId) {
    const d = (ui.state?.inbound || []).find(x => x.id === deliveryId);
    if (!d) return;

    if (typeof go === 'function') go('inbound');

    // Szukamy istniejącego nieanulowanego PO w wmsInboundState
    const pos = typeof wmsInboundState !== 'undefined' && Array.isArray(wmsInboundState.purchaseOrders)
      ? wmsInboundState.purchaseOrders
      : [];
    const match = pos.find(po =>
      po.status !== 'cancelled' && (
        (d.id && po.deliveryId === d.id) ||
        (d.poNumber && (po.id === d.poNumber || po.supplierNo === d.poNumber)) ||
        (d.tracking && po.asn === d.tracking)
      )
    );

    if (match) {
      if (match.status === 'draft' && typeof wmsInboundMarkOrderedAsk === 'function') {
        wmsInboundMarkOrderedAsk(match.id);
        return;
      }
      if (['ordered', 'partial'].includes(match.status) && typeof wmsInboundArrivalDialog === 'function') {
        wmsInboundArrivalDialog(match.id);
        return;
      }
      if (match.status === 'receiving' && match.activeReceiptId && typeof wmsInboundReceiveDialog === 'function') {
        wmsInboundReceiveDialog(match.activeReceiptId);
        return;
      }
      if (['received', 'closed'].includes(match.status)) {
        const lastRec = (wmsInboundState?.receipts || []).find(r => r.poId === match.id);
        if (lastRec && typeof wmsInboundReceiptDetails === 'function') wmsInboundReceiptDetails(lastRec.id);
        else if (typeof toast === 'function') toast(`Dostawa ${match.id} została już przyjęta na stan.`);
        return;
      }
    }
    if (d.transportStatus === 'received') {
      if (typeof toast === 'function') toast(`Dostawa ${d.poNumber || d.id} jest już oznaczona jako przyjęta.`);
      return;
    }
    if (typeof wmsInboundNewPurchaseOrder === 'function') {
      wmsInboundNewPurchaseOrder('', {
        deliveryId: d.id,
        supplier: d.supplier,
        supplierNo: d.poNumber,
        date: d.date,
        time: d.windowStart || '09:00',
        dock: d.ramp || 1,
        asn: d.tracking,
        supplierSscc: d.supplierSscc || '',
        items: Array.isArray(d.items) ? d.items.map(it => ({ ...it })) : []
      });
      const nItems = Array.isArray(d.items) ? d.items.length : 0;
      if (typeof toast === 'function') toast(`Wypełniono projekt przyjęcia dla ${d.supplier} (${d.poNumber}${nItems ? ` · ${nItems} poz.` : ''})`);
    }
  }

  function quickReceiveInboundPZ(deliveryId) {
    const d = (ui.state?.inbound || []).find(x => x.id === deliveryId);
    if (!d) return;
    if (typeof go === 'function') go('inbound');
    if (typeof wmsInboundQuickReceiveFromCarrier === 'function') {
      wmsInboundQuickReceiveFromCarrier(d);
    } else {
      prepareInboundPZ(deliveryId);
    }
  }

  /* -------------------- Zdarzenia DOM widoku -------------------- */

  function bindViewEvents(box) {
    const compSel = box.querySelector('#car-company-sel');
    if (compSel) {
      compSel.onchange = () => {
        ui.testResults = {};
        loadState(compSel.value);
      };
    }

    const histProvSel = box.querySelector('#car-hist-prov');
    if (histProvSel) {
      histProvSel.onchange = () => {
        ui.histProvider = histProvSel.value;
        renderIntoCurrentBox();
      };
    }

    // Zmiana rampy dla odbioru
    box.querySelectorAll('[data-car-pickup-ramp]').forEach(sel => {
      sel.onchange = async () => {
        const pid = sel.dataset.carPickupRamp;
        const ramp = Number(sel.value);
        try {
          const res = await apiFetch(`/api/carriers/pickups/${encodeURIComponent(pid)}/ramp`, {
            method: 'POST',
            body: JSON.stringify({ companyId: ui.companyId, ramp })
          });
          ui.state = res.state;
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(`Zmieniono rampę odbioru na Rampę ${ramp}`);
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Błąd zmiany rampy.');
        }
      };
    });

    // Zmiana rampy dla dostawy Inbound
    box.querySelectorAll('[data-car-inb-ramp]').forEach(sel => {
      sel.onchange = async () => {
        const iid = sel.dataset.carInbRamp;
        const ramp = Number(sel.value);
        try {
          const res = await apiFetch(`/api/carriers/inbound/${encodeURIComponent(iid)}/ramp`, {
            method: 'POST',
            body: JSON.stringify({ companyId: ui.companyId, ramp })
          });
          ui.state = res.state;
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(`Zmieniono rampę dostawy na Rampę ${ramp}`);
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Błąd zmiany rampy dostawy.');
        }
      };
    });

    // Filtry kalendarza
    box.querySelectorAll('[data-car-cal-f]').forEach(chk => {
      chk.onchange = () => {
        ui.calFilter[chk.dataset.carCalF] = chk.checked;
        renderIntoCurrentBox();
      };
    });

    // Zapisywanie formularzy kont przewoźników (AES-256-GCM)
    box.querySelectorAll('form[data-car-acc-form]').forEach(form => {
      form.onsubmit = async ev => {
        ev.preventDefault();
        const provider = form.dataset.carAccForm;
        const payload = collectAccountFormPayload(form, provider);
        if (!isValidTimeWindow(payload.schedule.windowStart, payload.schedule.windowEnd)) {
          if (typeof toast === 'function') toast('Okno harmonogramu: godzina „Do” musi być późniejsza niż „Od”.');
          return;
        }
        try {
          const res = await apiFetch('/api/carriers/accounts', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          ui.state = res.state;
          ui.testResults[provider] = { ok: true, message: 'Zapisano konfigurację konta (sekrety zaszyfrowane AES-256-GCM).' };
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(`Zapisano konto ${res.account.name} dla firmy ${ui.state.company.name}`);
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Nie udało się zapisać konta przewoźnika.');
        }
      };
    });

    // Delegacja kliknięć
    box.onclick = async ev => {
      const btn = ev.target.closest('button');
      if (!btn) return;

      if (btn.dataset.carTab) {
        ui.tab = btn.dataset.carTab;
        renderIntoCurrentBox();
        return;
      }
      if (btn.dataset.carSub4) {
        ui.subTab4 = btn.dataset.carSub4;
        renderIntoCurrentBox();
        return;
      }
      if (btn.dataset.carInbFilt) {
        ui.inbFilter = btn.dataset.carInbFilt;
        renderIntoCurrentBox();
        return;
      }
      if (btn.dataset.carCalMode) {
        ui.calMode = btn.dataset.carCalMode;
        renderIntoCurrentBox();
        return;
      }
      if (btn.dataset.carCalJump) {
        ui.calDate = btn.dataset.carCalJump;
        ui.calMode = 'day';
        renderIntoCurrentBox();
        return;
      }
      if (btn.dataset.carCalToday) {
        ui.calDate = todayStr();
        renderIntoCurrentBox();
        return;
      }
      if (btn.dataset.carCalShift) {
        ui.calDate = addDaysIso(ui.calDate || todayStr(), Number(btn.dataset.carCalShift));
        renderIntoCurrentBox();
        return;
      }
      if (btn.dataset.carHdays) {
        ui.histDays = Number(btn.dataset.carHdays);
        renderIntoCurrentBox();
        return;
      }

      if (btn.dataset.carAct === 'reload') return loadState(ui.companyId);
      if (btn.dataset.carAct === 'addCompany') return openAddCompanyModal();
      if (btn.dataset.carAct === 'newPickup') return openOrderPickupModal();
      if (btn.dataset.carAct === 'newInbound') return openNewInboundModal();
      if (btn.dataset.carAct === 'simWebhook') return openSimWebhookModal();

      if (btn.dataset.carAct === 'poll') {
        ui.busyAction = 'poll';
        renderIntoCurrentBox();
        try {
          const res = await apiFetch('/api/carriers/poll', {
            method: 'POST',
            body: JSON.stringify({ companyId: ui.companyId })
          });
          ui.state = res.state;
          ui.busyAction = '';
          updateNavBadgeOnly();
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(`Odświeżono statusy przewoźników (alerty: ${res.poll.alertsCount}, propozycje: ${res.poll.proposalsCount})`);
        } catch (err) {
          ui.busyAction = '';
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(err?.message || 'Błąd odświeżania statusów.');
        }
        return;
      }

      if (btn.dataset.carNotify) {
        const pid = btn.dataset.carNotify;
        try {
          const res = await apiFetch(`/api/carriers/pickups/${encodeURIComponent(pid)}/notify-hall`, {
            method: 'POST',
            body: JSON.stringify({ companyId: ui.companyId })
          });
          ui.state = res.state;
          renderIntoCurrentBox();
          if (typeof log === 'function') log('Hala', res.notice);
          if (typeof toast === 'function') toast(`Powiadomiono halę: ${res.notice}`);
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Nie udało się wysłać powiadomienia.');
        }
        return;
      }

      if (btn.dataset.carManifest) return openManifestModal(btn.dataset.carManifest);
      if (btn.dataset.carConfirm) return openConfirmModal(btn.dataset.carConfirm);
      if (btn.dataset.carReschedule) return openRescheduleModal(btn.dataset.carReschedule);
      if (btn.dataset.carOrderPickup) return openOrderPickupModal(btn.dataset.carOrderPickup, btn.dataset.carExisting || '');
      if (btn.dataset.carPrepPz) return prepareInboundPZ(btn.dataset.carPrepPz);
      if (btn.dataset.carQuickPz) return quickReceiveInboundPZ(btn.dataset.carQuickPz);
      if (btn.dataset.carToggleItems) {
        const id = btn.dataset.carToggleItems;
        ui.expandedInbound[id] = !ui.expandedInbound[id];
        const d = (ui.state?.inbound || []).find(x => x.id === id);
        const card = btn.closest('[data-inbound-card]');
        const itemsBox = card?.querySelector('.car-items-box');
        if (d && itemsBox) {
          itemsBox.outerHTML = renderInboundItemsTable(d, false);
        } else {
          renderIntoCurrentBox();
        }
        return;
      }

      if (btn.dataset.carFixAllCol !== undefined) {
        ui.busyAction = 'fixAllCol';
        renderIntoCurrentBox();
        try {
          const res = await apiFetch('/api/carriers/collisions/resolve-all', {
            method: 'POST',
            body: JSON.stringify({ companyId: ui.companyId, date: btn.dataset.carFixAllCol || null })
          });
          ui.state = res.state;
          ui.busyAction = '';
          renderIntoCurrentBox();
          const mv = res.resolution?.moves || [];
          const rem = res.resolution?.remainingCollisions?.length || 0;
          if (typeof log === 'function' && mv.length) {
            log('Rampy', `Automatycznie rozwiązano ${mv.length} kolizji: ` + mv.map(x => `${x.label} R${x.fromRamp}→R${x.toRamp}`).join(', '));
          }
          if (typeof toast === 'function') {
            toast(rem === 0
              ? `Rozwiązano wszystkie kolizje (${mv.length} przeniesień) — 0 kolizji na rampach ✓`
              : `Przeniesiono ${mv.length} zdarzeń; pozostało ${rem} kolizji (brak wolnej rampy w oknie).`);
          }
        } catch (err) {
          ui.busyAction = '';
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(err?.message || 'Błąd automatycznego rozwiązywania kolizji.');
        }
        return;
      }

      if (btn.dataset.carAcceptProp) {
        try {
          const res = await apiFetch('/api/carriers/pickups', {
            method: 'POST',
            body: JSON.stringify({
              companyId: ui.companyId,
              provider: btn.dataset.carAcceptProp,
              parcelCount: Number(btn.dataset.carPropCount || 15),
              windowStart: btn.dataset.carPropWs || '15:00',
              windowEnd: btn.dataset.carPropWe || '17:00',
              ramp: Number(btn.dataset.carPropRamp || 3),
              fromProposal: true
            })
          });
          ui.state = res.state;
          updateNavBadgeOnly();
          renderIntoCurrentBox();
          if (typeof log === 'function') log('Kurier', res.order.message);
          if (typeof toast === 'function') toast(res.order.message);
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Błąd zatwierdzania propozycji podjazdu.');
        }
        return;
      }

      if (btn.dataset.carDismissProp) {
        try {
          const res = await apiFetch(`/api/carriers/proposals/${encodeURIComponent(btn.dataset.carPropId || 'prop')}/dismiss`, {
            method: 'POST',
            body: JSON.stringify({ companyId: ui.companyId, provider: btn.dataset.carDismissProp })
          });
          ui.state = res.state;
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast('Pominięto dzisiejszą propozycję podjazdu.');
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Błąd.');
        }
        return;
      }

      if (btn.dataset.carFixColId) {
        const kind = btn.dataset.carFixColKind;
        const id = btn.dataset.carFixColId;
        const ramp = Number(btn.dataset.carFixColRamp || 1);
        const url = kind === 'inbound'
          ? `/api/carriers/inbound/${encodeURIComponent(id)}/ramp`
          : `/api/carriers/pickups/${encodeURIComponent(id)}/ramp`;
        try {
          const res = await apiFetch(url, { method: 'POST', body: JSON.stringify({ companyId: ui.companyId, ramp }) });
          ui.state = res.state;
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(`Rozwiązano kolizję — przeniesiono na Rampę ${ramp}`);
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Błąd zmiany rampy.');
        }
        return;
      }

      if (btn.dataset.carCalClick) {
        const [kind, id] = btn.dataset.carCalClick.split(':');
        openCalendarEventModal(kind, id);
        return;
      }

      if (btn.dataset.carCopy) {
        try {
          await navigator.clipboard.writeText(btn.dataset.carCopy);
          if (typeof toast === 'function') toast('Skopiowano adres webhooka do schowka');
        } catch {
          if (typeof toast === 'function') toast(`Adres webhooka: ${btn.dataset.carCopy}`);
        }
        return;
      }

      if (btn.dataset.carTestAcc) {
        const provider = btn.dataset.carTestAcc;
        const form = box.querySelector(`form[data-car-acc-form="${provider}"]`);
        const payload = form ? collectAccountFormPayload(form, provider) : { companyId: ui.companyId };
        try {
          const res = await apiFetch(`/api/carriers/accounts/${encodeURIComponent(provider)}/test`, {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          ui.testResults[provider] = res.test;
          if (ui.state?.accounts) ui.state.accounts[provider] = res.account;
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast(res.test.message);
        } catch (err) {
          ui.testResults[provider] = { ok: false, message: err?.message || 'Błąd testu połączenia.' };
          renderIntoCurrentBox();
        }
        return;
      }

      if (btn.dataset.carClearAcc) {
        const provider = btn.dataset.carClearAcc;
        try {
          const res = await apiFetch('/api/carriers/accounts', {
            method: 'POST',
            body: JSON.stringify({ companyId: ui.companyId, provider, clearSecrets: true })
          });
          ui.state = res.state;
          ui.testResults[provider] = { ok: true, message: 'Wyczyszczono zapisane sekrety konta przewoźnika.' };
          renderIntoCurrentBox();
          if (typeof toast === 'function') toast('Wyczyszczono dane logowania przewoźnika');
        } catch (err) {
          if (typeof toast === 'function') toast(err?.message || 'Błąd czyszczenia konta.');
        }
      }
    };
  }

  function collectAccountFormPayload(form, provider) {
    const publicFields = {};
    const secrets = {};
    form.querySelectorAll('input[name^="pub_"]').forEach(inp => {
      publicFields[inp.name.slice(4)] = inp.value.trim();
    });
    form.querySelectorAll('input[name^="sec_"]').forEach(inp => {
      if (inp.value.trim()) secrets[inp.name.slice(4)] = inp.value.trim();
    });
    const days = [...form.querySelectorAll('input[name="days"]:checked')].map(c => c.value);
    return {
      companyId: ui.companyId,
      provider,
      mode: form.mode?.value === 'production' ? 'production' : 'sandbox',
      publicFields,
      secrets,
      schedule: {
        fixedSchedule: Boolean(form.fixedSchedule?.checked),
        days: days.length ? days : ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'],
        windowStart: form.windowStart?.value || '14:00',
        windowEnd: form.windowEnd?.value || '16:00'
      },
      cutoffBufferMin: Number(form.cutoffBufferMin?.value ?? 30),
      autoProposalThreshold: Number(form.autoProposalThreshold?.value ?? 15),
      requireConfirmation: Boolean(form.requireConfirmation?.checked),
      defaultRamp: Number(form.defaultRamp?.value || 1),
      pollIntervalMin: Number(form.pollIntervalMin?.value || 15)
    };
  }

  /* ==================== API dla Asystenta AI (bez żadnych sekretów!) ==================== */

  function getOverview() {
    const st = ui.state;
    if (!st) {
      return { loaded: false, message: 'Dane Centrum Kurierów jeszcze się ładują. Otwórz zakładkę Centrum Kurierów lub spróbuj ponownie za chwilę.' };
    }
    const t = todayStr();
    const tom = addDaysIso(t, 1);
    const weekEnd = addDaysIso(t, 6);

    const todayPickups = (st.pickups || []).filter(p => p.date === t).map(p => ({
      id: p.id,
      provider: p.provider,
      carrier: p.providerName,
      cargo_type: p.cargoType,
      window: `${p.windowStart}–${p.windowEnd}`,
      cutoff: calcCutoff(p.windowStart, p.cutoffBufferMin ?? 30),
      ramp: `Rampa ${p.ramp}`,
      status: p.status,
      status_label: pickupStatusMeta(p.status).label,
      declared: p.declaredCount,
      ready: p.readyCount,
      missing_to_pack: Math.max(0, (Number(p.declaredCount) || 0) - (Number(p.readyCount) || 0)),
      collected: p.collectedCount || 0,
      uncollected: p.uncollectedCount || 0,
      carried_over: p.carriedOverCount || 0,
      hall_notified_at: p.hallNotifiedAt || null
    }));

    const mapInbound = d => {
      const cap = computeZoneCapacity(d.targetZone, d.palletsRequired, d);
      const items = Array.isArray(d.items) ? d.items.map(it => ({
        sku: it.sku,
        name: it.name,
        ean: it.ean || '',
        has_barcode: Boolean(it.hasBarcode && it.ean),
        requires_unit_barcode: Boolean(it.requiresUnitBarcode || it.hasBarcode === false || !it.ean),
        supplier_code: it.supplierCode || '',
        qty: Number(it.qty) || 0,
        packaging: it.packaging || '',
        weight_kg: Number(it.weightKg) || 0.4,
        lot: it.lot || '',
        expiry: it.expiry || ''
      })) : [];
      return {
        id: d.id,
        supplier: d.supplier,
        po: d.poNumber,
        carrier: d.carrierName,
        tracking: d.tracking,
        supplier_sscc: d.supplierSscc || '',
        date: d.date,
        date_label: fmtDateLabel(d.date),
        window: `${d.windowStart}–${d.windowEnd}`,
        ramp: `Rampa ${d.ramp}`,
        volume: d.packageDesc,
        pallets_required: d.palletsRequired,
        zone: cap.zone,
        zone_free_pallet_slots: cap.effectiveFree,
        zone_alert: cap.alert,
        zone_status: cap.text,
        transport_status: inboundStatusMeta(d.transportStatus).label,
        items,
        missing_ean_count: items.filter(x => !x.has_barcode).length
      };
    };

    const inboundAll = (st.inbound || []).map(mapInbound);
    const missingEanItems = inboundAll.flatMap(d =>
      (d.items || []).filter(it => !it.has_barcode).map(it => ({
        delivery_id: d.id,
        po: d.po,
        supplier: d.supplier,
        date: d.date,
        date_label: d.date_label,
        sku: it.sku,
        name: it.name,
        supplier_code: it.supplier_code,
        qty: it.qty
      }))
    );
    return {
      loaded: true,
      company: { id: st.company.id, name: st.company.name },
      today: t,
      tomorrow: tom,
      nearest_cutoff: computeNearestCutoff(),
      pickups_today: todayPickups,
      delay_alerts: (st.alerts || []).map(a => ({ pickup_id: a.pickupId, carrier: a.providerName, ramp: `Rampa ${a.ramp}`, window: a.window, late_minutes: a.lateMinutes, message: a.message })),
      auto_proposals: (st.proposals || []).map(pr => ({ id: pr.id, provider: pr.provider, carrier: pr.providerName, packed_count: pr.count, threshold: pr.threshold, suggested_window: `${pr.windowStart}–${pr.windowEnd}`, ramp: `Rampa ${pr.ramp}`, message: pr.message })),
      inbound_today: inboundAll.filter(d => d.date === t),
      inbound_tomorrow: inboundAll.filter(d => d.date === tom),
      inbound_week: inboundAll.filter(d => d.date >= t && d.date <= weekEnd),
      inbound_all: inboundAll,
      inbound_missing_ean: missingEanItems,
      ramp_collisions: (st.collisions || []).map(c => ({ date: c.date, ramp: `Rampa ${c.ramp}`, overlap: `${c.overlapStart}–${c.overlapEnd}`, message: c.message })),
      punctuality_30d: {
        summary: st.stats30?.summary || null,
        ranking: (st.stats30?.ranking || []).map(r => ({ carrier: r.providerName, on_time_pct: r.onTimePct, avg_delay_min: r.avgDelayMin, pickups: r.pickups, uncollected: r.uncollected }))
      },
      accounts_summary: Object.values(st.accounts || {}).map(a => ({
        provider: a.provider, name: a.name, mode: a.mode, enabled: a.enabled, configured: a.configured, default_ramp: `Rampa ${a.defaultRamp}`
      })),
      credentials_note: 'Klucze API, tokeny i hasła przewoźników są zaszyfrowane (AES-256-GCM) i niedostępne dla AI.'
    };
  }

  function search(query = '') {
    const ov = getOverview();
    if (!ov.loaded) return [];
    const q = String(query || '').trim().toLowerCase();
    const rows = [
      ...ov.pickups_today.map(x => ({ record_type: 'outbound_pickup', ...x })),
      ...ov.inbound_week.map(x => ({ record_type: 'inbound_delivery', ...x })),
      ...ov.delay_alerts.map(x => ({ record_type: 'delay_alert', ...x })),
      ...ov.auto_proposals.map(x => ({ record_type: 'pickup_proposal', ...x })),
      ...ov.ramp_collisions.map(x => ({ record_type: 'ramp_collision', ...x }))
    ];
    if (!q) return rows;
    const norm = s => typeof plNorm === 'function' ? plNorm(s) : String(s || '').toLowerCase();
    const qn = norm(q);
    return rows.filter(r => norm(JSON.stringify(r)).includes(qn));
  }

  async function executeApprovedAction(row) {
    if (!row || typeof row !== 'object') return { ok: false };
    if (row.op === 'order_pickup') {
      const res = await apiFetch('/api/carriers/pickups', {
        method: 'POST',
        body: JSON.stringify({
          companyId: ui.companyId,
          provider: row.provider,
          existingPickupId: row.pickupId || '',
          date: row.date || todayStr(),
          windowStart: row.windowStart || '15:00',
          windowEnd: row.windowEnd || '17:00',
          ramp: Number(row.ramp || 3),
          parcelCount: Number(row.parcelCount || 15),
          fromProposal: Boolean(row.fromProposal)
        })
      });
      ui.state = res.state;
      updateNavBadgeOnly();
      if (typeof cur !== 'undefined' && cur === 'carriers') renderIntoCurrentBox();
      if (typeof toast === 'function') toast(res.order.message);
      return { ok: true, message: res.order.message };
    }
    if (row.op === 'notify_hall') {
      const res = await apiFetch(`/api/carriers/pickups/${encodeURIComponent(row.pickupId)}/notify-hall`, {
        method: 'POST',
        body: JSON.stringify({ companyId: ui.companyId, message: row.message || '' })
      });
      ui.state = res.state;
      if (typeof cur !== 'undefined' && cur === 'carriers') renderIntoCurrentBox();
      if (typeof toast === 'function') toast(`Powiadomiono halę: ${res.notice}`);
      return { ok: true, message: res.notice };
    }
    return { ok: false };
  }

  global.WMS_CARRIERS = {
    VERSION: '2.9.0',
    init: () => loadState(ui.companyId, true),
    loadState,
    render,
    setTab: (t, sub4) => { ui.tab = t; if (sub4) ui.subTab4 = sub4; if (typeof go === 'function') go('carriers'); },
    getBadgeCount,
    getOverview,
    search,
    executeApprovedAction,
    markInboundStatus,
    getState: () => ui.state
  };
})(window);
