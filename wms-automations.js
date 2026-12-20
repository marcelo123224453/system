/* WMS Automatyzacje (v2.15.0) — Frontend Modułu Reguł, Zatwierdzeń, Symulatora, Finansów i Dziennika */
(() => {
  'use strict';

  const DEFAULT_COMPANY = 'company_alfa';

  const CAT_LABELS = {
    all: 'Wszystkie',
    customer: 'Obsługa klienta',
    shipping: 'Wysyłka',
    warehouse: 'Hala i stany',
    compliance: 'Zespół i sprzęt',
    team: 'Zespół i sprzęt',
    finance: 'Finanse i palety',
    custom: 'Własne'
  };

  const TRIGGER_LABELS = {
    'message.received': 'Nowa wiadomość od klienta',
    'carrier.pickup_delayed': 'Opóźnienie odbioru kuriera',
    'order.short_pick': 'Brak towaru przy kompletacji',
    'inbound.receipt_confirmed': 'Przyjęcie dostawy PZ',
    'order.created': 'Nowe zamówienie',
    'order.updated': 'Zmiana zamówienia',
    'picking.short_pick': 'Brak towaru na półce',
    'stock.changed': 'Zmiana stanu magazynowego',
    'schedule.check': 'Kontrola stanów hali',
    'schedule.daily_check': 'Kontrola dzienna',
    'fefo.check': 'Kontrola dat ważności FEFO',
    'udt.check': 'Kontrola terminów UDT i sprzętu',
    'inbound.discrepancy': 'Niezgodność przy przyjęciu PZ',
    'carrier.invoice_import': 'Import faktury kurierskiej',
    'pallet.movement': 'Ruch europalet EPAL'
  };

  const FIELD_LABELS = {
    kg: 'Waga (kg)',
    value: 'Wartość (zł)',
    cc: 'Kraj',
    zipPrefix: 'Prefiks kodu pocztowego',
    itemsCount: 'Liczba sztuk',
    acc: 'Konto',
    hasFragile: 'Towar delikatny',
    hasAdr: 'Towar ADR',
    palletRequired: 'Wymaga palety',
    channel: 'Kanał'
  };

  const OP_LABELS = {
    '>': 'większe niż (>)',
    '>=': 'co najmniej (>=)',
    '<': 'mniejsze niż (<)',
    '<=': 'najwyżej (<=)',
    '=': 'równa się (=)',
    '!=': 'różne od (!=)',
    contains: 'zawiera',
    startsWith: 'zaczyna się od',
    in: 'jest na liście'
  };

  const ACTION_LABELS = {
    set_carrier: 'Ustaw kuriera',
    add_tag: 'Dodaj tag',
    set_prio: 'Ustaw priorytet Pilne',
    require_insurance: 'Wymagaj ubezpieczenia',
    require_dual_check: 'Wymagaj podwójnej kontroli',
    assign_zone: 'Przypisz strefę',
    create_approval: 'Utwórz szkic do zatwierdzenia'
  };

  const SCENARIO_LIST = [
    ['sim_customer_safe', 'Mail bezpieczny (pytanie o status zamówienia)'],
    ['sim_customer_complaint', 'Mail sporny + próba manipulacji (rabat 90%)'],
    ['sim_order_routing', 'Zamówienie B2B 45 kg / 6 200 zł (paleta + ubezpieczenie)'],
    ['sim_short_pick', 'Pusta półka przy kompletacji (Short-Pick + ślepa inwentaryzacja)'],
    ['sim_backorder_restock', 'Powrót towaru i alokacja FIFO po przyjęciu PZ'],
    ['sim_fefo_expiry', 'Krótkie daty ważności FEFO (3 dni i 30 dni)'],
    ['sim_udt_expired', 'Wygasłe uprawnienia UDT i przegląd wózka'],
    ['sim_inbound_damage', 'Szkoda i brak na rampie przy przyjęciu PZ'],
    ['sim_carrier_overcharge', 'Zawyżona waga na fakturze kuriera'],
    ['sim_pallet_overdue', 'Przekroczony limit europalet EPAL (25 szt.)'],
    ['sim_loop_guard', 'Test ochrony anty-pętla (kaskada > 3)'],
    ['sim_all', 'Uruchom wszystkie 11 scenariuszy naraz (raport zbiorczy)']
  ];

  const TEMPLATE_TO_SCENARIO = {
    'AUTO-01': 'sim_customer_safe',
    'AUTO-02': 'sim_short_pick',
    'AUTO-03': 'sim_backorder_restock',
    'AUTO-04': 'sim_order_routing',
    'AUTO-04A': 'sim_order_routing',
    'AUTO-04B': 'sim_order_routing',
    'AUTO-04C': 'sim_order_routing',
    'RULE-1': 'sim_order_routing',
    'RULE-2': 'sim_order_routing',
    'AUTO-05': 'sim_short_pick',
    'AUTO-06': 'sim_udt_expired',
    'AUTO-07': 'sim_fefo_expiry',
    'AUTO-08': 'sim_udt_expired',
    'AUTO-09': 'sim_inbound_damage',
    'AUTO-10': 'sim_carrier_overcharge',
    'AUTO-10A': 'sim_carrier_overcharge',
    'AUTO-10B': 'sim_pallet_overdue'
  };

  const TEMPLATE_GUARD_TEXT = {
    'AUTO-01': 'Spory, reklamacje i brak danych zawsze trafiają do zatwierdzenia',
    'AUTO-02': 'Domyślnie tworzy kartę zbiorczą do akceptacji przed wysłaniem',
    'AUTO-03': 'Rezerwacja FIFO automatyczna, powiadomienie w trybie hybrydowym',
    'AUTO-04': 'Każda zmiana na zamówieniu posiada przycisk Cofnij (Undo)',
    'AUTO-05': 'Blokada półki i ślepa inwentaryzacja bez duplikowania zadań',
    'AUTO-06': 'Pomija pracowników z wygasłym lub zablokowanym UDT',
    'AUTO-07': 'Kwarantanna tylko dla <= 7 dni, promocja 8–45 dni bez blokady',
    'AUTO-08': 'Twarda blokada wysokiego składowania po wygaśnięciu terminu',
    'AUTO-09': 'Reklamacje do dostawców ZAWSZE trafiają do zatwierdzenia',
    'AUTO-10': 'Spory finansowe i wezwania paletowe ZAWSZE wymagają zatwierdzenia'
  };

  const HIGH_RISK_TEMPLATES = new Set(['AUTO-09', 'AUTO-10', 'AUTO-10A', 'AUTO-10B']);

  const ui = {
    companyId: DEFAULT_COMPANY,
    state: null,
    loading: false,
    loaded: false,
    renderedOnce: false,
    activeTab: 'rules',
    catFilter: 'all',
    searchQuery: '',
    apprFilter: 'pending',
    selectedApprovalId: null,
    simModeDryRun: true,
    simScenario: 'sim_customer_safe',
    simCustomOpen: false,
    simResult: null,
    simExpandedKey: null,
    finSubtab: 'carriers',
    palletSearch: '',
    palletOnlyOverdue: false,
    lastCarrierAudit: null,
    logStatusFilter: 'all',
    logRuleFilter: 'all',
    busyAction: false,
    container: null
  };

  /* ==================== Safe Utilities ==================== */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtPln(v) {
    const n = Number(v) || 0;
    return n.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' zł';
  }

  function fmtTime(isoStr) {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr).slice(11, 16) || '—';
    return d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function fmtShortTime(isoStr) {
    if (!isoStr) return 'brak';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  }

  function checkSvg() {
    return '<svg class="auto-check-svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';
  }

  function statusDot(tone, label) {
    return `<span class="auto-status"><i class="auto-dot is-${tone}"></i><span>${esc(label)}</span></span>`;
  }

  function carrierLogoHtml(name) {
    if (typeof window.LOGO?.car === 'function') {
      return window.LOGO.car(name || 'DPD');
    }
    return `<b>${esc(name || 'Kurier')}</b>`;
  }

  function notify(msg) {
    if (typeof window.toast === 'function') {
      window.toast(msg);
    }
  }

  function refreshNavBadges() {
    const btn = document.querySelector('#nav button[data-go="rules"]');
    if (btn) {
      btn.querySelector('em')?.remove();
      const n = getBadgeCount();
      if (n > 0) btn.insertAdjacentHTML('beforeend', `<em>${n}</em>`);
    }
    const tabBadge = document.getElementById('auto-tab-approvals-badge');
    if (tabBadge) {
      const pend = pendingApprovalsCount();
      tabBadge.textContent = String(pend);
      tabBadge.classList.toggle('is-zero', pend <= 0);
    }
  }

  function translateSubtree(el) {
    if (el && typeof window.wmsI18n?.translate === 'function') {
      try { window.wmsI18n.translate(el); } catch {}
    }
  }

  /* ==================== API Client ==================== */

  async function apiRequest(method, urlPath, body) {
    const opts = {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(urlPath, opts);
    const data = await res.json().catch(() => ({ ok: false, error: `Błąd HTTP ${res.status}` }));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Błąd serwera (${res.status})`);
    }
    return data;
  }

  async function fetchState(force = false) {
    if (ui.loading && !force) return ui.state;
    ui.loading = true;
    try {
      const data = await apiRequest('GET', `/api/automations/state?companyId=${encodeURIComponent(ui.companyId)}`);
      ui.state = data;
      ui.loaded = true;
      refreshNavBadges();
      return data;
    } catch (err) {
      if (!ui.state) {
        ui.state = createFallbackState();
      }
      return ui.state;
    } finally {
      ui.loading = false;
    }
  }

  function createFallbackState() {
    return {
      ok: true,
      companyId: ui.companyId,
      globalPaused: false,
      kpis: { activeRules: 2, totalRules: 2, runsToday: 0, autoExecutedTotal: 0, pendingApprovals: 0, criticalAlerts: 0, badgeCount: 0, disputesAmountPln: 0, palletExposurePln: 0, estimatedMinutesSaved: 0 },
      rules: [],
      templates: [],
      approvals: [],
      logs: [],
      backorders: [],
      palletAccounts: [],
      invoiceDisputes: [],
      complianceAlerts: [],
      inboundClaims: [],
      tasks: [],
      staff: [],
      equipment: [],
      orders: [],
      messages: [],
      inventory: []
    };
  }

  function pendingApprovalsCount() {
    return (ui.state?.approvals || []).filter(a => a.status === 'pending').length;
  }

  function getBadgeCount() {
    if (!ui.state) return 0;
    const pend = pendingApprovalsCount();
    const crit = (ui.state.complianceAlerts || []).filter(a => !a.resolved && (a.severity === 'critical' || a.severity === 'high')).length;
    return pend + crit;
  }

  /* ==================== Template Grouping Helpers ==================== */

  function rulesForTemplate(tplId) {
    const all = ui.state?.rules || [];
    if (tplId === 'AUTO-04') return all.filter(r => r.templateKey === 'smart_order_routing');
    if (tplId === 'AUTO-10') return all.filter(r => r.templateKey === 'carrier_audit_and_pallets');
    return all.filter(r => r.id === tplId || r.templateKey === tplId);
  }

  function primaryRuleForTemplate(tpl) {
    const group = rulesForTemplate(tpl.id);
    return group.find(r => r.id === tpl.id) || group[0] || null;
  }

  function matchesCategory(cat, filter) {
    if (filter === 'all') return true;
    if (filter === 'compliance') return cat === 'team' || cat === 'compliance';
    return cat === filter;
  }

  /* ==================== Main Shell Render ==================== */

  function render(box) {
    if (!box) return;
    ui.container = box;

    if (!ui.loaded) {
      box.innerHTML = `<div class="card"><div class="muted">Ładowanie modułu Automatyzacje…</div></div>`;
      fetchState(true).then(() => {
        if (ui.container === box) renderShell(box);
      });
      return;
    }
    renderShell(box);
  }

  function renderShell(box) {
    const st = ui.state || createFallbackState();
    const pend = pendingApprovalsCount();
    const fadeCls = ui.renderedOnce ? '' : ' auto-fade-once';
    ui.renderedOnce = true;

    box.innerHTML = `
      <div id="auto-root" class="auto-wrap${fadeCls}">
        <div id="auto-header" class="auto-header">
          <div id="auto-tabs" class="seg auto-tabs" role="tablist">
            <button type="button" id="auto-tab-btn-rules" data-auto-tab="rules" class="${ui.activeTab === 'rules' ? 'on' : ''}">Przegląd i Reguły</button>
            <button type="button" id="auto-tab-btn-approvals" data-auto-tab="approvals" class="${ui.activeTab === 'approvals' ? 'on' : ''}">
              <span>Do zatwierdzenia</span>
              <em id="auto-tab-approvals-badge" class="auto-tab-badge${pend <= 0 ? ' is-zero' : ''}">${pend}</em>
            </button>
            <button type="button" id="auto-tab-btn-simulator" data-auto-tab="simulator" class="${ui.activeTab === 'simulator' ? 'on' : ''}">Symulator</button>
            <button type="button" id="auto-tab-btn-finance" data-auto-tab="finance" class="${ui.activeTab === 'finance' ? 'on' : ''}">Finanse i Palety</button>
            <button type="button" id="auto-tab-btn-logs" data-auto-tab="logs" class="${ui.activeTab === 'logs' ? 'on' : ''}">Dziennik i Cofanie</button>
          </div>
          <div id="auto-killswitch-wrap" class="auto-killswitch-wrap">
            <span>Wstrzymaj wszystkie automatyzacje</span>
            <button type="button" id="auto-global-pause" class="switch auto-switch-danger${st.globalPaused ? ' on' : ''}" role="switch" aria-checked="${st.globalPaused ? 'true' : 'false'}" title="Globalny wyłącznik awaryjny automatyzacji"><i></i></button>
          </div>
        </div>
        <div id="auto-paused-banner" class="auto-banner-warn" style="${st.globalPaused ? '' : 'display:none'}">
          <div class="auto-banner-warn-txt">
            <i class="auto-dot is-warn"></i>
            <span>Wszystkie automatyzacje są wstrzymane. Reguły nie uruchamiają się automatycznie (Symulator „Test na sucho” nadal działa).</span>
          </div>
          <button type="button" id="auto-resume-btn" class="btn dark">Wznów automatyzacje</button>
        </div>
        <div id="auto-tab-panel"></div>
      </div>
    `;

    bindShellEvents(box);
    renderActiveTab();
    translateSubtree(box);
  }

  function bindShellEvents(box) {
    box.querySelectorAll('#auto-tabs [data-auto-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.autoTab;
        if (ui.activeTab === nextTab) return;
        ui.activeTab = nextTab;
        box.querySelectorAll('#auto-tabs [data-auto-tab]').forEach(b => b.classList.toggle('on', b.dataset.autoTab === nextTab));
        renderActiveTab();
      });
    });

    const togglePause = async (targetPaused) => {
      if (ui.busyAction) return;
      ui.busyAction = true;
      try {
        const res = await apiRequest('POST', '/api/automations/global-pause', {
          companyId: ui.companyId,
          paused: targetPaused
        });
        ui.state = res.state;
        updatePauseBannerInPlace();
        refreshNavBadges();
        notify(targetPaused ? 'Wstrzymano wszystkie automatyzacje' : 'Wznowiono działanie automatyzacji');
      } catch (err) {
        notify(err.message);
      } finally {
        ui.busyAction = false;
      }
    };

    box.querySelector('#auto-global-pause')?.addEventListener('click', () => {
      togglePause(!ui.state?.globalPaused);
    });
    box.querySelector('#auto-resume-btn')?.addEventListener('click', () => {
      togglePause(false);
    });
  }

  function updatePauseBannerInPlace() {
    const paused = Boolean(ui.state?.globalPaused);
    const sw = document.getElementById('auto-global-pause');
    const banner = document.getElementById('auto-paused-banner');
    if (sw) {
      sw.classList.toggle('on', paused);
      sw.setAttribute('aria-checked', paused ? 'true' : 'false');
    }
    if (banner) {
      banner.style.display = paused ? '' : 'none';
    }
  }

  function renderActiveTab() {
    const panel = document.getElementById('auto-tab-panel');
    if (!panel) return;
    const prevScroll = window.scrollY;
    if (ui.activeTab === 'rules') renderTabRules(panel);
    else if (ui.activeTab === 'approvals') renderTabApprovals(panel);
    else if (ui.activeTab === 'simulator') renderTabSimulator(panel);
    else if (ui.activeTab === 'finance') renderTabFinance(panel);
    else if (ui.activeTab === 'logs') renderTabLogs(panel);
    translateSubtree(panel);
    if (Math.abs(window.scrollY - prevScroll) > 10) {
      window.scrollTo(0, prevScroll);
    }
  }

  /* ==================== TAB 1: Przegląd i Reguły ==================== */

  function renderTabRules(panel) {
    const st = ui.state || createFallbackState();
    const k = st.kpis || {};
    const rules = st.rules || [];
    const templates = st.templates || [];
    const builtInCount = templates.length || 10;
    const customCount = rules.filter(r => !r.builtIn).length;
    const dupSkipped = (st.logs || []).filter(l => l.status === 'skipped_duplicate').length;
    const q = ui.searchQuery.trim().toLowerCase();

    const filteredTemplates = templates.filter(t => {
      if (!matchesCategory(t.category, ui.catFilter)) return false;
      if (!q) return true;
      const trigLabel = TRIGGER_LABELS[t.trigger] || t.trigger;
      return (`${t.id} ${t.name} ${t.description} ${trigLabel}`).toLowerCase().includes(q);
    });

    const customAndRoutingRules = rules.filter(r => !r.builtIn || r.templateKey === 'smart_order_routing').filter(r => {
      if (!matchesCategory(r.category, ui.catFilter)) return false;
      if (!q) return true;
      return (`${r.id} ${r.name} ${TRIGGER_LABELS[r.trigger] || r.trigger}`).toLowerCase().includes(q);
    });

    const cats = [
      ['all', 'Wszystkie'],
      ['customer', 'Obsługa klienta'],
      ['shipping', 'Wysyłka'],
      ['warehouse', 'Hala i stany'],
      ['compliance', 'Zespół i sprzęt'],
      ['finance', 'Finanse i palety']
    ];

    panel.innerHTML = `
      <div id="auto-tab-rules" style="display:flex;flex-direction:column;gap:16px">
        <div id="auto-kpi-strip" class="auto-kpi-grid">
          <div id="auto-kpi-active" class="kpi auto-kpi-card">
            <div class="muted" style="font-size:12.5px">Aktywne reguły</div>
            <div class="auto-kpi-val">${k.activeRules ?? 0} / ${k.totalRules ?? rules.length}</div>
            <div class="auto-kpi-sub">w tym ${builtInCount} gotowych i ${customCount} własnych</div>
          </div>
          <div id="auto-kpi-runs" class="kpi auto-kpi-card">
            <div class="muted" style="font-size:12.5px">Wykonane dziś</div>
            <div class="auto-kpi-val">${k.runsToday ?? 0}</div>
            <div class="auto-kpi-sub">pominięto duplikatów: ${dupSkipped}</div>
          </div>
          <div id="auto-kpi-pending" class="kpi auto-kpi-card is-clickable" title="Przejdź do kolejki zatwierdzeń">
            <div class="muted" style="font-size:12.5px">Do zatwierdzenia</div>
            <div class="auto-kpi-val${(k.pendingApprovals || 0) > 0 ? ' is-danger' : ''}">${k.pendingApprovals ?? 0}</div>
            <div class="auto-kpi-sub">wymaga decyzji kierownika</div>
          </div>
          <div id="auto-kpi-savings" class="kpi auto-kpi-card">
            <div class="muted" style="font-size:12.5px">Wykryte dopłaty / Alerty</div>
            <div class="auto-kpi-val${(k.disputesAmountPln || 0) > 0 ? ' is-green' : ''}">${esc(fmtPln(k.disputesAmountPln || 0))}</div>
            <div class="auto-kpi-sub">alerty FEFO i UDT: ${k.criticalAlerts ?? 0}</div>
          </div>
        </div>

        <div id="auto-rules-toolbar" class="auto-toolbar">
          <div class="status-bar">
            ${cats.map(([key, label]) => `<button type="button" class="fpill${ui.catFilter === key ? ' on' : ''}" data-auto-cat="${key}">${esc(label)}</button>`).join('')}
          </div>
          <div class="auto-toolbar-right">
            <input type="search" id="auto-rules-search" class="auto-search-inp" value="${esc(ui.searchQuery)}" placeholder="Szukaj reguły po nazwie lub zdarzeniu…">
            <button type="button" id="auto-run-suite-btn" class="btn">Sprawdź teraz (FEFO / UDT / Palety)</button>
            <button type="button" id="auto-run-orders-btn" class="btn ghost">Zastosuj na nowych zamówieniach</button>
            <button type="button" id="auto-new-rule-btn" class="btn dark">+ Nowa własna reguła</button>
          </div>
        </div>

        <div id="auto-builtin-grid" class="auto-cards-grid">
          ${filteredTemplates.length ? filteredTemplates.map(tpl => renderTemplateCardHtml(tpl)).join('') : '<div class="card"><div class="muted">Brak gotowych automatyzacji pasujących do filtru.</div></div>'}
        </div>

        <div id="auto-custom-rules-card" class="card">
          <h3>Własne reguły Jeśli → To <small class="muted">działają wg priorytetu (wyższy numer wykonuje się wcześniej)</small></h3>
          <div class="auto-custom-list">
            ${customAndRoutingRules.length ? customAndRoutingRules.map(r => renderCustomRuleRowHtml(r)).join('') : '<div class="muted">Brak reguł w wybranej kategorii. Kliknij „+ Nowa własna reguła”, aby dodać warunek.</div>'}
          </div>
        </div>
      </div>
    `;

    bindTabRulesEvents(panel);
  }

  function renderTemplateCardHtml(tpl) {
    const group = rulesForTemplate(tpl.id);
    const primary = primaryRuleForTemplate(tpl);
    const enabled = group.some(r => r.enabled);
    const mode = primary?.mode || tpl.defaultMode || 'hybrid';
    const runs = group.reduce((s, r) => s + (Number(r.stats?.autoExecuted) || 0), 0);
    const apprs = group.reduce((s, r) => s + (Number(r.stats?.approvalsCreated) || 0), 0);
    const lastRun = group.map(r => r.stats?.lastRunAt).filter(Boolean).sort().pop() || null;
    const isHighRisk = HIGH_RISK_TEMPLATES.has(tpl.id);
    const trigLabel = TRIGGER_LABELS[tpl.trigger] || tpl.trigger;
    const guardText = TEMPLATE_GUARD_TEXT[tpl.id] || 'Zabezpieczone limitem duplikatów i ochroną anty-pętla';
    const editId = primary?.id || tpl.id;

    return `
      <article class="card auto-rule-card${enabled ? '' : ' is-off'}" data-rule-id="${esc(tpl.id)}">
        <div class="auto-card-head">
          <div>
            <div class="auto-card-code">${esc(tpl.id)} · ${esc(CAT_LABELS[tpl.category] || tpl.category)}</div>
            <div class="auto-card-title">${esc(tpl.name)}</div>
          </div>
          <button type="button" class="switch${enabled ? ' on' : ''}" data-auto-toggle="${esc(tpl.id)}" role="switch" aria-checked="${enabled ? 'true' : 'false'}" title="Włącz lub wyłącz automatyzację"><i></i></button>
        </div>
        <p class="auto-card-desc">${esc(tpl.description)}</p>
        <div class="auto-card-trigger"><span class="muted">Wyzwalacz:</span> ${esc(trigLabel)}</div>
        <div class="auto-card-guard"><i class="auto-dot ${isHighRisk ? 'is-warn' : 'is-info'}"></i><span>${esc(guardText)}</span></div>
        ${formatRuleConfigSummary(tpl, primary, group)}
        <div class="auto-mode-row">
          <span class="muted" style="font-size:12px">Tryb pracy:</span>
          <div class="seg auto-mode-seg" data-auto-mode-group="${esc(tpl.id)}">
            <button type="button" data-auto-mode="auto" class="${mode === 'auto' ? 'on' : ''}" ${isHighRisk ? 'disabled title="Ze względów bezpieczeństwa wymaga zatwierdzenia kierownika"' : ''}>Auto</button>
            <button type="button" data-auto-mode="hybrid" class="${mode === 'hybrid' ? 'on' : ''}" ${isHighRisk ? 'disabled title="Ze względów bezpieczeństwa wymaga zatwierdzenia kierownika"' : ''}>Hybryda</button>
            <button type="button" data-auto-mode="approval" class="${mode === 'approval' ? 'on' : ''}">Tylko szkic</button>
          </div>
        </div>
        <div class="auto-card-foot">
          <div class="auto-card-stats">Wykonano: <b>${runs}</b> · Szkice: <b>${apprs}</b> · Ostatnio: ${esc(fmtShortTime(lastRun))}</div>
          <div class="act">
            <button type="button" class="btn ghost" data-auto-dryrun="${esc(tpl.id)}">Przetestuj na sucho</button>
            <button type="button" class="btn" data-auto-edit="${esc(editId)}">Ustawienia</button>
          </div>
        </div>
      </article>
    `;
  }

  function formatConditionsSummary(rule) {
    const conds = rule.conditions || [];
    if (!conds.length) return `Zdarzenie: ${TRIGGER_LABELS[rule.trigger] || rule.trigger}`;
    const joiner = String(rule.logic || 'AND').toUpperCase() === 'OR' ? ' LUB ' : ' ORAZ ';
    return conds.map(c => {
      const f = FIELD_LABELS[c.field] || c.field;
      const op = OP_LABELS[c.op] || c.op;
      const val = Array.isArray(c.value) ? c.value.join(', ') : String(c.value);
      return `${f} ${op} ${val}`;
    }).join(joiner);
  }

  function formatActionsSummary(rule) {
    const acts = rule.actions || [];
    if (!acts.length) return 'Brak akcji';
    return acts.map(a => {
      const lbl = ACTION_LABELS[a.type] || a.type;
      return a.value !== undefined && a.value !== true ? `${lbl}: ${a.value}` : lbl;
    }).join(', ');
  }

  function renderCustomRuleRowHtml(r) {
    return `
      <div class="rule-row" data-custom-rule-row="${esc(r.id)}">
        <div class="rule-txt">
          <div><span class="iftag">JEŚLI</span> <span data-user-content translate="no">${esc(formatConditionsSummary(r))}</span></div>
          <div><span class="iftag">TO</span> <b data-user-content translate="no">${esc(formatActionsSummary(r))}</b></div>
          <div class="auto-custom-meta">${esc(r.id)} · <span data-user-content translate="no">${esc(r.name)}</span> · Priorytet: ${Number(r.priority) || 50}</div>
        </div>
        <button type="button" class="switch${r.enabled ? ' on' : ''}" data-auto-rule-toggle="${esc(r.id)}" role="switch" aria-checked="${r.enabled ? 'true' : 'false'}" title="Włącz lub wyłącz regułę"><i></i></button>
        <div class="act">
          <button type="button" class="btn ghost" data-auto-edit="${esc(r.id)}">Edytuj</button>
          <button type="button" class="btn ghost" data-auto-dryrun="${esc(r.id)}">Testuj</button>
          <button type="button" class="btn ghost" data-auto-delete="${esc(r.id)}" data-builtin="${r.builtIn ? '1' : '0'}">${r.builtIn ? 'Resetuj' : 'Usuń'}</button>
        </div>
      </div>
    `;
  }

  function bindTabRulesEvents(panel) {
    panel.querySelector('#auto-kpi-pending')?.addEventListener('click', () => openTab('approvals'));

    panel.querySelectorAll('[data-auto-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.catFilter = btn.dataset.autoCat;
        renderTabRules(panel);
        translateSubtree(panel);
      });
    });

    const searchEl = panel.querySelector('#auto-rules-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        ui.searchQuery = searchEl.value;
        const pos = searchEl.selectionStart;
        renderTabRules(panel);
        translateSubtree(panel);
        const re = document.getElementById('auto-rules-search');
        if (re) { re.focus(); try { re.setSelectionRange(pos, pos); } catch {} }
      });
    }

    panel.querySelector('#auto-run-suite-btn')?.addEventListener('click', async (ev) => {
      if (ui.busyAction) return;
      ui.busyAction = true;
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const res = await apiRequest('POST', '/api/automations/run-suite', { companyId: ui.companyId, dryRun: false });
        ui.state = res.state;
        refreshNavBadges();
        renderTabRules(panel);
        translateSubtree(panel);
        notify('Wykonano kontrolę okresową FEFO, UDT, uzupełnień i sald EPAL');
      } catch (err) {
        notify(err.message);
      } finally {
        btn.disabled = false;
        ui.busyAction = false;
      }
    });

    panel.querySelector('#auto-run-orders-btn')?.addEventListener('click', () => {
      if (typeof window.runRules === 'function') {
        window.runRules();
      } else {
        notify('Zastosowano reguły na nowych zamówieniach');
      }
    });

    panel.querySelector('#auto-new-rule-btn')?.addEventListener('click', () => openRuleModal(null));

    // Toggle entire template card (in-place update!)
    panel.querySelectorAll('[data-auto-toggle]').forEach(sw => {
      sw.addEventListener('click', async () => {
        if (ui.busyAction) return;
        const tplId = sw.dataset.autoToggle;
        const group = rulesForTemplate(tplId);
        if (!group.length) return;
        const nextEnabled = !sw.classList.contains('on');
        ui.busyAction = true;
        try {
          let lastState = null;
          for (const r of group) {
            const res = await apiRequest('PUT', `/api/automations/rules/${encodeURIComponent(r.id)}`, {
              companyId: ui.companyId,
              enabled: nextEnabled
            });
            lastState = res.state;
          }
          if (lastState) ui.state = lastState;
          sw.classList.toggle('on', nextEnabled);
          sw.setAttribute('aria-checked', nextEnabled ? 'true' : 'false');
          sw.closest('.auto-rule-card')?.classList.toggle('is-off', !nextEnabled);
          updateKpiStripInPlace();
          refreshNavBadges();
          notify(`${tplId}: ${nextEnabled ? 'włączono' : 'wyłączono'}`);
        } catch (err) {
          notify(err.message);
        } finally {
          ui.busyAction = false;
        }
      });
    });

    // Mode switch per template card (in-place update!)
    panel.querySelectorAll('[data-auto-mode-group]').forEach(seg => {
      const tplId = seg.dataset.autoModeGroup;
      seg.querySelectorAll('button[data-auto-mode]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (btn.disabled || ui.busyAction) return;
          const nextMode = btn.dataset.autoMode;
          const group = rulesForTemplate(tplId);
          if (!group.length) return;
          ui.busyAction = true;
          try {
            let lastState = null;
            for (const r of group) {
              const res = await apiRequest('PUT', `/api/automations/rules/${encodeURIComponent(r.id)}`, {
                companyId: ui.companyId,
                mode: nextMode
              });
              lastState = res.state;
            }
            if (lastState) ui.state = lastState;
            seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.autoMode === nextMode));
            notify(`${tplId}: zmieniono tryb pracy`);
          } catch (err) {
            notify(err.message);
          } finally {
            ui.busyAction = false;
          }
        });
      });
    });

    // Individual custom/routing rule toggle (in-place!)
    panel.querySelectorAll('[data-auto-rule-toggle]').forEach(sw => {
      sw.addEventListener('click', async () => {
        if (ui.busyAction) return;
        const ruleId = sw.dataset.autoRuleToggle;
        const nextEnabled = !sw.classList.contains('on');
        ui.busyAction = true;
        try {
          const res = await apiRequest('PUT', `/api/automations/rules/${encodeURIComponent(ruleId)}`, {
            companyId: ui.companyId,
            enabled: nextEnabled
          });
          ui.state = res.state;
          sw.classList.toggle('on', nextEnabled);
          sw.setAttribute('aria-checked', nextEnabled ? 'true' : 'false');
          updateKpiStripInPlace();
          notify(`Reguła ${ruleId}: ${nextEnabled ? 'włączona' : 'wyłączona'}`);
        } catch (err) {
          notify(err.message);
        } finally {
          ui.busyAction = false;
        }
      });
    });

    // Dry-run shortcut -> jump to Simulator and run immediately
    panel.querySelectorAll('[data-auto-dryrun]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.autoDryrun;
        ui.simScenario = TEMPLATE_TO_SCENARIO[id] || 'sim_order_routing';
        ui.simModeDryRun = true;
        ui.simCustomOpen = false;
        openTab('simulator');
        runSimulatorScenario();
      });
    });

    // Edit rule / thresholds modal
    panel.querySelectorAll('[data-auto-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rule = (ui.state?.rules || []).find(r => r.id === btn.dataset.autoEdit);
        if (rule) openRuleModal(rule);
      });
    });

    // Delete or Reset rule
    panel.querySelectorAll('[data-auto-delete]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (ui.busyAction) return;
        const ruleId = btn.dataset.autoDelete;
        const isBuiltIn = btn.dataset.builtin === '1';
        ui.busyAction = true;
        try {
          const mode = isBuiltIn ? 'reset' : 'delete';
          const res = await apiRequest('DELETE', `/api/automations/rules/${encodeURIComponent(ruleId)}?companyId=${encodeURIComponent(ui.companyId)}&mode=${mode}`);
          ui.state = res.state;
          renderTabRules(panel);
          translateSubtree(panel);
          notify(isBuiltIn ? `Przywrócono ustawienia domyślne reguły ${ruleId}` : `Usunięto regułę ${ruleId}`);
        } catch (err) {
          notify(err.message);
        } finally {
          ui.busyAction = false;
        }
      });
    });
  }

  function updateKpiStripInPlace() {
    const k = ui.state?.kpis;
    if (!k) return;
    const actEl = document.querySelector('#auto-kpi-active .auto-kpi-val');
    if (actEl) actEl.textContent = `${k.activeRules ?? 0} / ${k.totalRules ?? 0}`;
    const pendEl = document.querySelector('#auto-kpi-pending .auto-kpi-val');
    if (pendEl) {
      pendEl.textContent = String(k.pendingApprovals ?? 0);
      pendEl.classList.toggle('is-danger', (k.pendingApprovals || 0) > 0);
    }
  }

  /* ==================== Modal: Rule Creator / Threshold Editor ==================== */

  function closeAutoModal() {
    document.getElementById('auto-rule-modal')?.remove();
    document.getElementById('auto-pallet-modal')?.remove();
  }

  function openRuleModal(existingRule) {
    closeAutoModal();
    const isEdit = Boolean(existingRule);
    const rule = existingRule ? structuredClone(existingRule) : {
      name: '',
      category: 'shipping',
      trigger: 'order.created',
      mode: 'auto',
      logic: 'AND',
      priority: 60,
      cooldownSec: 600,
      conditions: [{ field: 'kg', op: '>', value: '30' }],
      actions: [{ type: 'set_carrier', value: 'Transport paletowy' }],
      config: {}
    };

    const backdrop = document.createElement('div');
    backdrop.id = 'auto-rule-modal';
    backdrop.className = 'auto-modal-backdrop';

    const cfgFieldsHtml = buildConfigFieldsHtml(rule);

    backdrop.innerHTML = `
      <div class="card auto-modal" role="dialog" aria-modal="true">
        <div class="auto-modal-head">
          <h3 style="margin:0">${isEdit ? `Edytuj regułę (${esc(rule.id)})` : 'Nowa własna reguła'}</h3>
          <button type="button" id="auto-m-close" class="btn ghost" aria-label="Zamknij">×</button>
        </div>
        <form id="auto-rule-form">
          <div class="auto-modal-grid2">
            <div class="auto-sim-field">
              <label for="auto-f-name">Nazwa reguły</label>
              <input type="text" id="auto-f-name" required maxlength="140" value="${esc(rule.name)}" placeholder="np. Wysyłka paletowa powyżej 30 kg">
            </div>
            <div class="auto-sim-field">
              <label for="auto-f-category">Kategoria</label>
              <select id="auto-f-category">
                ${[['customer', 'Obsługa klienta'], ['shipping', 'Wysyłka'], ['warehouse', 'Hala i stany'], ['team', 'Zespół i sprzęt'], ['finance', 'Finanse i palety']].map(([k, l]) => `<option value="${k}"${rule.category === k ? ' selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
            <div class="auto-sim-field">
              <label for="auto-f-trigger">Kiedy uruchomić</label>
              <select id="auto-f-trigger">
                ${Object.entries(TRIGGER_LABELS).map(([k, l]) => `<option value="${k}"${rule.trigger === k ? ' selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
            <div class="auto-sim-field">
              <label for="auto-f-mode">Tryb wykonania</label>
              <select id="auto-f-mode">
                <option value="auto"${rule.mode === 'auto' ? ' selected' : ''}${HIGH_RISK_TEMPLATES.has(rule.id) ? ' disabled' : ''}>Automatycznie</option>
                <option value="hybrid"${rule.mode === 'hybrid' ? ' selected' : ''}${HIGH_RISK_TEMPLATES.has(rule.id) ? ' disabled' : ''}>Hybryda</option>
                <option value="approval"${rule.mode === 'approval' ? ' selected' : ''}>Tylko szkic do zatwierdzenia</option>
              </select>
            </div>
            <div class="auto-sim-field">
              <label for="auto-f-priority">Priorytet (wyższy = wcześniej)</label>
              <input type="number" id="auto-f-priority" min="0" max="1000" value="${Number(rule.priority) || 50}">
            </div>
            <div class="auto-sim-field">
              <label for="auto-f-cooldown">Odstęp anty-duplikat (sekundy)</label>
              <input type="number" id="auto-f-cooldown" min="0" max="2592000" value="${Number(rule.cooldownSec ?? 600)}">
            </div>
          </div>

          ${cfgFieldsHtml}

          <div class="auto-builder-section">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
              <b>Warunki (JEŚLI)</b>
              <div id="auto-f-logic" class="seg">
                <button type="button" data-logic="AND" class="${String(rule.logic || 'AND').toUpperCase() === 'AND' ? 'on' : ''}">Wszystkie warunki (AND)</button>
                <button type="button" data-logic="OR" class="${String(rule.logic || 'AND').toUpperCase() === 'OR' ? 'on' : ''}">Dowolny warunek (OR)</button>
              </div>
            </div>
            <div id="auto-f-conditions-list"></div>
            <button type="button" id="auto-f-add-cond" class="btn ghost">+ Dodaj warunek</button>
          </div>

          <div class="auto-builder-section">
            <div style="margin-bottom:10px"><b>Akcje (TO)</b></div>
            <div id="auto-f-actions-list"></div>
            <button type="button" id="auto-f-add-act" class="btn ghost">+ Dodaj akcję</button>
          </div>

          <div class="auto-modal-foot">
            <button type="button" id="auto-f-cancel" class="btn ghost">Anuluj</button>
            <button type="button" id="auto-f-test" class="btn">Przetestuj na sucho</button>
            <button type="submit" id="auto-f-save" class="btn dark">Zapisz regułę</button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(backdrop);

    let logicVal = String(rule.logic || 'AND').toUpperCase();
    const condsBox = backdrop.querySelector('#auto-f-conditions-list');
    const actsBox = backdrop.querySelector('#auto-f-actions-list');

    function appendCondRow(c = { field: 'kg', op: '>', value: '' }) {
      const row = document.createElement('div');
      row.className = 'auto-builder-row';
      row.innerHTML = `
        <select class="auto-c-field">
          ${Object.entries(FIELD_LABELS).map(([k, l]) => `<option value="${k}"${c.field === k ? ' selected' : ''}>${l}</option>`).join('')}
        </select>
        <select class="auto-c-op">
          ${Object.entries(OP_LABELS).map(([k, l]) => `<option value="${k}"${c.op === k ? ' selected' : ''}>${l}</option>`).join('')}
        </select>
        <input type="text" class="auto-c-val" value="${esc(Array.isArray(c.value) ? c.value.join(',') : (c.value ?? ''))}" placeholder="wartość">
        <button type="button" class="btn ghost auto-row-del" title="Usuń warunek">×</button>
      `;
      row.querySelector('.auto-row-del').addEventListener('click', () => row.remove());
      condsBox.appendChild(row);
    }

    function appendActRow(a = { type: 'add_tag', value: '' }) {
      const row = document.createElement('div');
      row.className = 'auto-builder-act-row';
      const isKnown = Object.hasOwn(ACTION_LABELS, a.type);
      const opts = isKnown ? Object.entries(ACTION_LABELS) : [[a.type, a.type], ...Object.entries(ACTION_LABELS)];
      row.innerHTML = `
        <select class="auto-a-type">
          ${opts.map(([k, l]) => `<option value="${esc(k)}"${a.type === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}
        </select>
        <input type="text" class="auto-a-val" value="${esc(a.value === true ? '' : (a.value ?? ''))}" placeholder="parametr (np. DPD, Paleta)">
        <button type="button" class="btn ghost auto-row-del" title="Usuń akcję">×</button>
      `;
      row.querySelector('.auto-row-del').addEventListener('click', () => row.remove());
      actsBox.appendChild(row);
    }

    (rule.conditions || []).forEach(appendCondRow);
    (rule.actions?.length ? rule.actions : [{ type: 'add_tag', value: '' }]).forEach(appendActRow);

    backdrop.querySelector('#auto-f-add-cond').addEventListener('click', () => appendCondRow());
    backdrop.querySelector('#auto-f-add-act').addEventListener('click', () => appendActRow());

    backdrop.querySelectorAll('#auto-f-logic button').forEach(b => {
      b.addEventListener('click', () => {
        logicVal = b.dataset.logic;
        backdrop.querySelectorAll('#auto-f-logic button').forEach(x => x.classList.toggle('on', x.dataset.logic === logicVal));
      });
    });

    const onEsc = (e) => { if (e.key === 'Escape') { closeAutoModal(); document.removeEventListener('keydown', onEsc); } };
    document.addEventListener('keydown', onEsc);
    backdrop.querySelector('#auto-m-close').addEventListener('click', () => { closeAutoModal(); document.removeEventListener('keydown', onEsc); });
    backdrop.querySelector('#auto-f-cancel').addEventListener('click', () => { closeAutoModal(); document.removeEventListener('keydown', onEsc); });
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) { closeAutoModal(); document.removeEventListener('keydown', onEsc); } });

    backdrop.querySelector('#auto-f-test').addEventListener('click', () => {
      closeAutoModal();
      document.removeEventListener('keydown', onEsc);
      ui.simScenario = TEMPLATE_TO_SCENARIO[rule.id] || 'sim_order_routing';
      ui.simModeDryRun = true;
      openTab('simulator');
      runSimulatorScenario();
    });

    backdrop.querySelector('#auto-rule-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (ui.busyAction) return;

      const conditions = [...condsBox.querySelectorAll('.auto-builder-row')].map(r => {
        const field = r.querySelector('.auto-c-field').value;
        const op = r.querySelector('.auto-c-op').value;
        let value = r.querySelector('.auto-c-val').value.trim();
        if (op === 'in') value = value.split(',').map(x => x.trim()).filter(Boolean);
        else if (['>', '>=', '<', '<='].includes(op)) value = Number(value);
        else if (value === 'true') value = true;
        else if (value === 'false') value = false;
        return { field, op, value };
      });

      const actions = [...actsBox.querySelectorAll('.auto-builder-act-row')].map(r => {
        const type = r.querySelector('.auto-a-type').value;
        const rawVal = r.querySelector('.auto-a-val').value.trim();
        if (['set_prio', 'require_insurance', 'require_dual_check'].includes(type)) {
          return { type, value: true };
        }
        return rawVal ? { type, value: rawVal } : { type };
      });

      const config = { ...(rule.config || {}) };
      const peerUpdates = {};
      backdrop.querySelectorAll('[data-cfg-key]').forEach(inp => {
        const k = inp.dataset.cfgKey;
        const peer = inp.dataset.cfgPeer || '';
        const target = peer ? (peerUpdates[peer] = peerUpdates[peer] || {}) : config;
        if (inp.type === 'checkbox') {
          target[k] = Boolean(inp.checked);
        } else if (inp.type === 'number') {
          const n = Number(inp.value);
          target[k] = Number.isFinite(n) ? n : 0;
        } else if (inp.dataset.cfgCsv === '1') {
          target[k] = String(inp.value || '').split(',').map(x => x.trim()).filter(Boolean);
        } else {
          target[k] = String(inp.value || '').trim();
        }
      });
      backdrop.querySelectorAll('[data-cfg-array]').forEach(grp => {
        const k = grp.dataset.cfgArray;
        config[k] = [...grp.querySelectorAll('input[type="checkbox"]:checked')].map(c => c.value);
      });
      if (config.delayMin !== undefined && config.delayMax !== undefined && Number(config.delayMax) < Number(config.delayMin)) {
        config.delayMax = Number(config.delayMin);
      }

      const payload = {
        companyId: ui.companyId,
        name: backdrop.querySelector('#auto-f-name').value.trim(),
        category: backdrop.querySelector('#auto-f-category').value,
        trigger: backdrop.querySelector('#auto-f-trigger').value,
        mode: backdrop.querySelector('#auto-f-mode').value,
        logic: logicVal,
        priority: Number(backdrop.querySelector('#auto-f-priority').value) || 50,
        cooldownSec: Number(backdrop.querySelector('#auto-f-cooldown').value) || 0,
        conditions,
        actions,
        config
      };

      ui.busyAction = true;
      const saveBtn = backdrop.querySelector('#auto-f-save');
      saveBtn.disabled = true;
      try {
        const res = isEdit
          ? await apiRequest('PUT', `/api/automations/rules/${encodeURIComponent(rule.id)}`, payload)
          : await apiRequest('POST', '/api/automations/rules', payload);
        ui.state = res.state;
        for (const [peerId, peerCfg] of Object.entries(peerUpdates)) {
          const pRule = (ui.state?.rules || []).find(r => r.id === peerId);
          if (pRule) {
            const pRes = await apiRequest('PUT', `/api/automations/rules/${encodeURIComponent(peerId)}`, { companyId: ui.companyId, config: { ...(pRule.config || {}), ...peerCfg } });
            if (pRes?.state) ui.state = pRes.state;
          }
        }
        saveBtn.innerHTML = `${checkSvg()} Zapisano`;
        setTimeout(() => {
          closeAutoModal();
          document.removeEventListener('keydown', onEsc);
          renderActiveTab();
          refreshNavBadges();
        }, 320);
        notify(isEdit ? `Zaktualizowano regułę ${rule.id}` : 'Dodano nową regułę automatyzacji');
      } catch (err) {
        notify(err.message);
        saveBtn.disabled = false;
      } finally {
        ui.busyAction = false;
      }
    });

    translateSubtree(backdrop);
  }

  const FALLBACK_AI_MODELS = [
    { id: 'default', label: 'Aktywny model z Ustawień AI', short: 'Domyślny AI' },
    { id: 'system_local', label: 'Model systemowy WMS — natychmiastowy offline', short: 'Model systemowy' },
    { id: 'opencode/mimo-v2.6-flash-free', label: 'OpenCode · MiMo v2.6 Flash', short: 'MiMo v2.6 Flash' },
    { id: 'opencode/deepseek-v4.1-flash-free', label: 'OpenCode · DeepSeek v4.1 Flash', short: 'DeepSeek v4.1 Flash' },
    { id: 'opencode/big-pickle', label: 'OpenCode · Big Pickle', short: 'Big Pickle' },
    { id: 'opencode/nemotron-3.5-lightning-free', label: 'OpenCode · Nemotron 3.5 Lightning', short: 'Nemotron 3.5' },
    { id: 'antigravity', label: 'Google Antigravity (zalogowane konto)', short: 'Google Antigravity' },
    { id: 'chatgpt', label: 'ChatGPT / Codex (zalogowane konto)', short: 'ChatGPT' },
    { id: 'claude', label: 'Claude (zalogowane konto)', short: 'Claude' }
  ];

  const TONE_LABELS = { b2b_formal: 'B2B formalny', concise: 'Krótki', friendly: 'Przyjazny' };
  const CHANNEL_CHOICES = ['Formularz kontaktowy', 'Shopify', 'E-mail', 'Portal B2B', 'Allegro'];
  const INTENT_CHOICES = [
    ['status_check', 'Status zamówienia'],
    ['tracking_request', 'Śledzenie przesyłki'],
    ['document_request', 'Dokumenty FV/WZ'],
    ['stock_inquiry', 'Dostępność towaru']
  ];

  function getAiModelsList() {
    return (ui.state?.aiModels && ui.state.aiModels.length) ? ui.state.aiModels : FALLBACK_AI_MODELS;
  }

  function aiModelShortName(id) {
    const m = getAiModelsList().find(x => x.id === String(id || 'default'));
    return m ? m.short : String(id || 'Domyślny AI');
  }

  function formatRuleConfigSummary(tpl, primary, group) {
    const cfg = primary?.config || {};
    let parts = [];
    if (tpl.id === 'AUTO-01' || tpl.id === 'AUTO-02' || tpl.id === 'AUTO-03') {
      const m = aiModelShortName(cfg.aiModel || 'default');
      const d = cfg.delayEnabled
        ? `${Number(cfg.delayMin ?? 2)}–${Number(cfg.delayMax ?? 5)} ${cfg.delayUnit === 'sec' ? 'sek.' : 'min'}`
        : 'natychmiast';
      const tone = TONE_LABELS[cfg.tone || 'b2b_formal'] || 'B2B';
      parts = [`Model: ${m}`, `Opóźnienie: ${d}`, `Ton: ${tone}`];
      if (cfg.workHoursEnabled) parts.push(`Godz.: ${cfg.workFrom || '08:00'}–${cfg.workTo || '17:00'}`);
    } else if (tpl.id === 'AUTO-04') {
      const r4b = (group || []).find(r => r.id === 'AUTO-04B');
      const r4c = (group || []).find(r => r.id === 'AUTO-04C');
      const w = cfg.palletWeightKg ?? 30;
      const cnt = cfg.palletItemsCount ?? 40;
      const ins = cfg.insuranceValuePln ?? r4b?.config?.insuranceValuePln ?? 5000;
      const zips = (cfg.localZipPrefixes || r4c?.config?.localZipPrefixes || ['00', '01', '02']).join(', ');
      parts = [`Paleta: >${w} kg / ${cnt} szt.`, `Ubezp.: >=${ins} zł`, `Bus: ${zips}`];
    } else if (tpl.id === 'AUTO-05' || tpl.id === 'AUTO-06') {
      parts = [
        `Próg: ${cfg.thresholdPct ?? 20}% / min. ${cfg.minQty ?? 5} szt.`,
        `UDT: ${cfg.requireValidUdt === false ? 'nie wymagane' : 'wymagane'}`,
        `FEFO: ${cfg.fefoPriority === false ? 'wył.' : 'tak'}`
      ];
    } else if (tpl.id === 'AUTO-07') {
      parts = [`Kwarantanna: <=${cfg.quarantineDays ?? 7} dni`, `Promocja B2B: <=${cfg.promoDays ?? 45} dni`];
    } else if (tpl.id === 'AUTO-08') {
      parts = [`Ostrzeżenie: ${cfg.warnDays ?? 30} dni`, `Pilne: ${cfg.urgentDays ?? 7} dni`, `Blokada po terminie: ${cfg.blockHighRackOnExpiry === false ? 'nie' : 'tak'}`];
    } else if (tpl.id === 'AUTO-09') {
      parts = [`Kwarantanna: ${cfg.quarantineLocation || 'QUAR-01'}`, `Wstrzymanie FV: ${cfg.invoiceHold === false ? 'nie' : 'tak'}`];
    } else if (tpl.id === 'AUTO-10') {
      const r10b = (group || []).find(r => r.id === 'AUTO-10B');
      const cB = r10b?.config || {};
      parts = [`Tolerancja kuriera: ${cfg.toleranceKg ?? 0.5} kg`, `EPAL: >${cB.maxPallets ?? 20} szt. / ${cB.maxDays ?? 30} dni / ${cB.depositPerPallet ?? 65} zł`];
    }
    if (!parts.length) return '';
    return `<div class="auto-card-cfg">${parts.map(p => `<span>${esc(p)}</span>`).join('<i class="auto-cfg-sep">·</i>')}</div>`;
  }

  function buildConfigFieldsHtml(rule) {
    const cfg = rule.config || {};
    const id = String(rule.id || '');
    let bodyHtml = '';

    if (id === 'AUTO-01' || id === 'AUTO-02' || id === 'AUTO-03') {
      const models = getAiModelsList();
      const curModel = String(cfg.aiModel || 'default');
      const delayOn = cfg.delayEnabled !== undefined ? Boolean(cfg.delayEnabled) : (id === 'AUTO-01');
      const dMin = Number(cfg.delayMin ?? 2);
      const dMax = Number(cfg.delayMax ?? 5);
      const dUnit = String(cfg.delayUnit || 'min') === 'sec' ? 'sec' : 'min';
      const tone = String(cfg.tone || 'b2b_formal');
      const sig = cfg.signature ?? 'Zespół Obsługi Hurtowni';
      const whOn = Boolean(cfg.workHoursEnabled);
      const wFrom = cfg.workFrom || '08:00';
      const wTo = cfg.workTo || '17:00';
      const chSet = new Set(Array.isArray(cfg.channels) && cfg.channels.length ? cfg.channels : CHANNEL_CHOICES);
      const intentSet = new Set(Array.isArray(cfg.autoSendIntents) && cfg.autoSendIntents.length ? cfg.autoSendIntents : INTENT_CHOICES.map(x => x[0]));
      const markRead = cfg.markAsRead !== false;

      bodyHtml = `
        <div class="auto-modal-grid2">
          <div class="auto-sim-field">
            <label for="auto-cfg-model">Model AI (z zalogowanych kont WMS — bez kluczy API)</label>
            <select id="auto-cfg-model" data-cfg-key="aiModel">
              ${models.map(m => `<option value="${esc(m.id)}"${curModel === m.id ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}
            </select>
          </div>
          <div class="auto-sim-field">
            <label for="auto-cfg-tone">Ton wiadomości</label>
            <select id="auto-cfg-tone" data-cfg-key="tone">
              <option value="b2b_formal"${tone === 'b2b_formal' ? ' selected' : ''}>B2B formalny</option>
              <option value="concise"${tone === 'concise' ? ' selected' : ''}>Krótki i konkretny</option>
              <option value="friendly"${tone === 'friendly' ? ' selected' : ''}>Przyjazny</option>
            </select>
          </div>
          <div class="auto-sim-field" style="grid-column:1 / -1">
            <label for="auto-cfg-sig">Podpis na końcu odpowiedzi</label>
            <input type="text" id="auto-cfg-sig" data-cfg-key="signature" maxlength="120" value="${esc(sig)}" placeholder="np. Zespół Obsługi Hurtowni">
          </div>
        </div>

        <div class="auto-cfg-block">
          <label class="auto-cfg-chk">
            <input type="checkbox" id="auto-cfg-delay-on" data-cfg-key="delayEnabled"${delayOn ? ' checked' : ''}>
            <span><b>Losowe opóźnienie wysyłki</b> — odpowiedź nie wychodzi w 0,1 s jak bot, tylko po wylosowanym czasie z przedziału:</span>
          </label>
          <div class="auto-cfg-inline">
            <span>od</span>
            <input type="number" id="auto-cfg-delay-min" data-cfg-key="delayMin" min="0" max="1440" value="${dMin}" style="width:86px">
            <span>do</span>
            <input type="number" id="auto-cfg-delay-max" data-cfg-key="delayMax" min="0" max="1440" value="${dMax}" style="width:86px">
            <select id="auto-cfg-delay-unit" data-cfg-key="delayUnit" style="width:120px">
              <option value="min"${dUnit === 'min' ? ' selected' : ''}>minut</option>
              <option value="sec"${dUnit === 'sec' ? ' selected' : ''}>sekund</option>
            </select>
          </div>
        </div>

        <div class="auto-cfg-block">
          <label class="auto-cfg-chk">
            <input type="checkbox" id="auto-cfg-wh-on" data-cfg-key="workHoursEnabled"${whOn ? ' checked' : ''}>
            <span><b>Wysyłaj automatycznie tylko w godzinach pracy</b> (poza godzinami tworzy szkic Do zatwierdzenia)</span>
          </label>
          <div class="auto-cfg-inline">
            <span>od</span>
            <input type="time" data-cfg-key="workFrom" value="${esc(wFrom)}" style="width:120px">
            <span>do</span>
            <input type="time" data-cfg-key="workTo" value="${esc(wTo)}" style="width:120px">
          </div>
        </div>

        <div class="auto-cfg-block">
          <div style="font-size:12.5px;font-weight:600;margin-bottom:6px">Kanały objęte automatyzacją</div>
          <div class="auto-cfg-checks" data-cfg-array="channels">
            ${CHANNEL_CHOICES.map(ch => `<label class="auto-cfg-chk"><input type="checkbox" value="${esc(ch)}"${chSet.has(ch) ? ' checked' : ''}><span>${esc(ch)}</span></label>`).join('')}
          </div>
        </div>

        ${id === 'AUTO-01' ? `
          <div class="auto-cfg-block">
            <div style="font-size:12.5px;font-weight:600;margin-bottom:6px">Bezpieczne intencje do auto-wysyłki (reklamacje i zwroty ZAWSZE idą do zatwierdzenia)</div>
            <div class="auto-cfg-checks" data-cfg-array="autoSendIntents">
              ${INTENT_CHOICES.map(([k, lbl]) => `<label class="auto-cfg-chk"><input type="checkbox" value="${esc(k)}"${intentSet.has(k) ? ' checked' : ''}><span>${esc(lbl)}</span></label>`).join('')}
            </div>
          </div>
        ` : ''}

        <label class="auto-cfg-chk" style="margin-top:6px">
          <input type="checkbox" data-cfg-key="markAsRead"${markRead ? ' checked' : ''}>
          <span>Oznacz wątek jako przeczytany po wysłaniu auto-odpowiedzi</span>
        </label>
      `;
    } else if (id === 'AUTO-04A' || id === 'AUTO-04B' || id === 'AUTO-04C') {
      const r4b = (ui.state?.rules || []).find(r => r.id === 'AUTO-04B');
      const r4c = (ui.state?.rules || []).find(r => r.id === 'AUTO-04C');
      const zips = Array.isArray(cfg.localZipPrefixes) ? cfg.localZipPrefixes : (r4c?.config?.localZipPrefixes || ['00', '01', '02']);
      bodyHtml = `
        <div class="auto-modal-grid2">
          <div class="auto-sim-field"><label>Próg wagi paletowej (kg)</label><input type="number" step="any" data-cfg-key="palletWeightKg" value="${esc(cfg.palletWeightKg ?? 30)}"></div>
          <div class="auto-sim-field"><label>Próg liczby sztuk na paletę (szt.)</label><input type="number" step="1" data-cfg-key="palletItemsCount" value="${esc(cfg.palletItemsCount ?? 40)}"></div>
          <div class="auto-sim-field"><label>Próg wartości ubezpieczenia i kontroli (zł)</label><input type="number" step="any" data-cfg-key="insuranceValuePln" value="${esc(cfg.insuranceValuePln ?? r4b?.config?.insuranceValuePln ?? 5000)}"></div>
          <div class="auto-sim-field"><label>Prefiksy kodów pocztowych dla transportu własnego</label><input type="text" data-cfg-key="localZipPrefixes" data-cfg-csv="1" value="${esc(zips.join(', '))}" placeholder="00, 01, 02"></div>
        </div>
      `;
    } else if (id === 'AUTO-05' || id === 'AUTO-06') {
      bodyHtml = `
        <div class="auto-modal-grid2">
          <div class="auto-sim-field"><label>Próg uzupełnienia dolnej półki (%)</label><input type="number" step="1" min="1" max="100" data-cfg-key="thresholdPct" value="${esc(cfg.thresholdPct ?? 20)}"></div>
          <div class="auto-sim-field"><label>Minimalna ilość na dolnej półce (szt.)</label><input type="number" step="1" min="0" data-cfg-key="minQty" value="${esc(cfg.minQty ?? 5)}"></div>
        </div>
        <div class="auto-cfg-checks" style="margin-top:8px">
          <label class="auto-cfg-chk"><input type="checkbox" data-cfg-key="requireValidUdt"${cfg.requireValidUdt !== false ? ' checked' : ''}><span>Wymagaj ważnych uprawnień UDT</span></label>
          <label class="auto-cfg-chk"><input type="checkbox" data-cfg-key="fefoPriority"${cfg.fefoPriority !== false ? ' checked' : ''}><span>Priorytet FEFO (najkrótsza data ważności najpierw)</span></label>
        </div>
      `;
    } else if (id === 'AUTO-07') {
      bodyHtml = `
        <div class="auto-modal-grid2">
          <div class="auto-sim-field"><label>Dni do automatycznej kwarantanny (<=)</label><input type="number" step="1" min="0" data-cfg-key="quarantineDays" value="${esc(cfg.quarantineDays ?? 7)}"></div>
          <div class="auto-sim-field"><label>Dni do alertu promocji B2B (<=)</label><input type="number" step="1" min="1" data-cfg-key="promoDays" value="${esc(cfg.promoDays ?? 45)}"></div>
        </div>
      `;
    } else if (id === 'AUTO-08') {
      bodyHtml = `
        <div class="auto-modal-grid2">
          <div class="auto-sim-field"><label>Alert ostrzegawczy UDT/przegląd (dni <=)</label><input type="number" step="1" min="1" data-cfg-key="warnDays" value="${esc(cfg.warnDays ?? 30)}"></div>
          <div class="auto-sim-field"><label>Alert pilny UDT/przegląd (dni <=)</label><input type="number" step="1" min="0" data-cfg-key="urgentDays" value="${esc(cfg.urgentDays ?? 7)}"></div>
        </div>
        <label class="auto-cfg-chk" style="margin-top:8px"><input type="checkbox" data-cfg-key="blockHighRackOnExpiry"${cfg.blockHighRackOnExpiry !== false ? ' checked' : ''}><span>Automatyczna blokada wysokiego składowania po wygaśnięciu uprawnień</span></label>
      `;
    } else if (id === 'AUTO-09') {
      bodyHtml = `
        <div class="auto-modal-grid2">
          <div class="auto-sim-field"><label>Kod strefy kwarantanny uszkodzeń</label><input type="text" data-cfg-key="quarantineLocation" value="${esc(cfg.quarantineLocation || 'QUAR-01')}"></div>
        </div>
        <label class="auto-cfg-chk" style="margin-top:8px"><input type="checkbox" data-cfg-key="invoiceHold"${cfg.invoiceHold !== false ? ' checked' : ''}><span>Automatycznie wstrzymaj fakturę zakupową (invoiceHold)</span></label>
      `;
    } else if (id === 'AUTO-10A' || id === 'AUTO-10B') {
      const r10b = (ui.state?.rules || []).find(r => r.id === 'AUTO-10B');
      const cB = id === 'AUTO-10B' ? cfg : (r10b?.config || {});
      const peerAttr = id === 'AUTO-10A' ? ' data-cfg-peer="AUTO-10B"' : '';
      bodyHtml = `
        <div class="auto-modal-grid2">
          ${id === 'AUTO-10A' ? `
            <div class="auto-sim-field"><label>Tolerancja wagi kuriera (kg)</label><input type="number" step="any" data-cfg-key="toleranceKg" value="${esc(cfg.toleranceKg ?? 0.5)}"></div>
            <div class="auto-sim-field"><label>Szacunkowa dopłata za 1 kg (zł)</label><input type="number" step="any" data-cfg-key="weightOverchargePerKg" value="${esc(cfg.weightOverchargePerKg ?? 4.5)}"></div>
          ` : ''}
          <div class="auto-sim-field"><label>Próg salda europalet EPAL (szt.)</label><input type="number" step="1" data-cfg-key="maxPallets"${peerAttr} value="${esc(cB.maxPallets ?? 20)}"></div>
          <div class="auto-sim-field"><label>Maksymalny czas długu paletowego (dni)</label><input type="number" step="1" data-cfg-key="maxDays"${peerAttr} value="${esc(cB.maxDays ?? 30)}"></div>
          <div class="auto-sim-field"><label>Stawka kaucji za 1 EPAL (zł)</label><input type="number" step="any" data-cfg-key="depositPerPallet"${peerAttr} value="${esc(cB.depositPerPallet ?? 65)}"></div>
        </div>
      `;
    }

    if (!bodyHtml) return '';
    return `
      <div class="auto-builder-section">
        <div style="margin-bottom:10px"><b>Rozszerzone ustawienia tej automatyzacji</b></div>
        ${bodyHtml}
      </div>
    `;
  }

  /* ==================== TAB 2: Do zatwierdzenia ==================== */

  function approvalTypeMeta(a) {
    switch (a.type) {
      case 'customer_reply':
      case 'proactive_notice':
      case 'backorder_restock_notice':
        return { tone: 'info', label: 'Wiadomość klienta', bucket: 'customer' };
      case 'supplier_claim':
        return { tone: 'err', label: 'Reklamacja dostawcy', bucket: 'supplier' };
      case 'carrier_invoice_dispute':
        return { tone: 'warn', label: 'Dopłata kurierska', bucket: 'carrier' };
      case 'pallet_reminder':
        return { tone: 'warn', label: 'Saldo EPAL', bucket: 'pallet' };
      default:
        return { tone: 'info', label: 'Szkic reguły', bucket: 'other' };
    }
  }

  function renderTabApprovals(panel) {
    const all = ui.state?.approvals || [];
    const filters = [
      ['pending', 'Wszystkie oczekujące'],
      ['customer', 'Wiadomości klientów'],
      ['supplier', 'Reklamacje dostawców'],
      ['carrier', 'Dopłaty kurierskie'],
      ['pallet', 'Europalety EPAL'],
      ['history', 'Historia decyzji']
    ];

    const list = all.filter(a => {
      if (ui.apprFilter === 'history') return a.status !== 'pending';
      if (a.status !== 'pending') return false;
      if (ui.apprFilter === 'pending') return true;
      return approvalTypeMeta(a).bucket === ui.apprFilter;
    });

    if (!list.some(a => a.id === ui.selectedApprovalId)) {
      ui.selectedApprovalId = list[0]?.id || null;
    }
    const current = list.find(a => a.id === ui.selectedApprovalId) || null;

    panel.innerHTML = `
      <div id="auto-tab-approvals" style="display:flex;flex-direction:column;gap:14px">
        <div id="auto-approvals-filters" class="status-bar">
          ${filters.map(([k, l]) => `<button type="button" class="fpill${ui.apprFilter === k ? ' on' : ''}" data-appr-filter="${k}">${esc(l)}</button>`).join('')}
        </div>

        ${list.length === 0 ? `
          <div id="auto-approvals-empty" class="card auto-empty-state">
            ${checkSvg()}
            <b>Brak spraw oczekujących na zatwierdzenie.</b>
            <span>Wszystkie szkice w wybranym filtrze zostały obsłużone.</span>
          </div>
        ` : `
          <div id="auto-approvals-layout" class="auto-split-layout">
            <div id="auto-approvals-list" class="auto-appr-list">
              ${list.map(a => {
                const m = approvalTypeMeta(a);
                const stTone = a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'err' : m.tone;
                const stText = a.status === 'approved' ? 'Zatwierdzono' : a.status === 'rejected' ? 'Odrzucono' : m.label;
                return `
                  <button type="button" class="auto-appr-item${a.id === current?.id ? ' is-active' : ''}" data-appr-sel="${esc(a.id)}">
                    <div class="auto-appr-item-top">
                      ${statusDot(stTone, stText)}
                      <span class="muted" style="font-variant-numeric:tabular-nums">${esc(fmtShortTime(a.createdAt))}</span>
                    </div>
                    <div class="auto-appr-item-title" data-user-content translate="no">${esc(a.title)}</div>
                    <div class="auto-appr-item-reason">${esc(a.reason || a.summary)}</div>
                  </button>
                `;
              }).join('')}
            </div>

            <div id="auto-approvals-detail" class="card">
              ${current ? renderApprovalDetailHtml(current) : '<div class="muted">Wybierz sprawę z listy po lewej stronie.</div>'}
            </div>
          </div>
        `}
      </div>
    `;

    bindTabApprovalsEvents(panel, current);
  }

  function renderApprovalDetailHtml(a) {
    const m = approvalTypeMeta(a);
    const meta = a.metadata || {};
    let ctxBlock = '';
    if (meta.sanitizedCustomerMessage) {
      ctxBlock = `<div class="muted" style="font-size:12px;margin-bottom:4px">Wiadomość od klienta (bezpieczny podgląd tekstowy):</div>
        <div class="auto-context-box" data-user-content translate="no">${esc(meta.sanitizedCustomerMessage)}</div>`;
    } else if (a.type === 'supplier_claim') {
      ctxBlock = `<div class="auto-context-box" data-user-content translate="no">Protokół: ${esc(meta.protocolNo || '—')} | Przyjęcie: ${esc(meta.pzId || '—')} | SKU: ${esc(meta.sku || '—')}\nBrak ilościowy: ${meta.missingQty ?? 0} szt. | Uszkodzone (${esc(meta.quarantineLocation || 'QUAR-01')}): ${meta.damagedQty ?? 0} szt.\nWartość szkody: ${esc(fmtPln(meta.claimValue || 0))} | Faktura zakupowa wstrzymana: TAK</div>`;
    } else if (a.type === 'carrier_invoice_dispute') {
      ctxBlock = `<div class="auto-context-box" data-user-content translate="no">Audyt: ${esc(meta.batchId || '—')} | Wykryte niezgodności: ${meta.disputesCount ?? 0} | Kwota do odzyskania: ${esc(fmtPln(meta.totalRecoveryPln || 0))}</div>`;
    } else if (a.type === 'pallet_reminder') {
      ctxBlock = `<div class="auto-context-box" data-user-content translate="no">Kontrahent: ${esc(meta.clientName || a.recipient)} | Saldo: ${meta.balance ?? 0} EPAL | Kaucja: ${esc(fmtPln(meta.depositTotal || 0))}\nDokumenty WZ: ${esc((meta.wzList || []).join(', ') || '—')}</div>`;
    }

    const editorVal = a.editedContent || a.draftContent || '';
    const isPending = a.status === 'pending';

    return `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div>
          <div class="auto-card-code">${esc(a.ruleId)} · ${esc(m.label)} · <span data-user-content translate="no">${esc(a.id)}</span></div>
          <h3 style="margin:4px 0 0" data-user-content translate="no">${esc(a.title)}</h3>
        </div>
        ${statusDot(a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'err' : 'warn', a.status === 'approved' ? 'Zatwierdzono' : a.status === 'rejected' ? 'Odrzucono' : 'Oczekuje na decyzję')}
      </div>

      <div class="auto-reason-box">
        <b>Dlaczego wstrzymano:</b> ${esc(a.reason || a.summary || 'Wymaga decyzji kierownika.')}
      </div>

      ${a.recipient ? `<div class="muted" style="font-size:12.5px;margin-bottom:8px">Odbiorca: <b data-user-content translate="no">${esc(a.recipient)}</b>${a.subject ? ` · Temat: <span data-user-content translate="no">${esc(a.subject)}</span>` : ''}</div>` : ''}

      ${ctxBlock}

      <div class="auto-editor-wrap">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <label for="auto-appr-editor" style="font-size:12.5px;font-weight:600;color:var(--mut)">Treść odpowiedzi / dokumentu</label>
          <span id="auto-appr-chars" class="muted" style="font-size:11.5px;font-variant-numeric:tabular-nums">${editorVal.length} znaków</span>
        </div>
        <textarea id="auto-appr-editor" class="auto-editor-ta" data-user-content translate="no" ${isPending ? '' : 'readonly'}>${esc(editorVal)}</textarea>
      </div>

      <div class="auto-appr-actions">
        ${isPending ? `
          <button type="button" id="auto-appr-reset" class="btn ghost">Przywróć oryginał</button>
          <div class="act">
            <button type="button" id="auto-appr-reject" class="btn ghost">Odrzuć</button>
            <button type="button" id="auto-appr-approve" class="btn dark">Zatwierdź i wykonaj</button>
          </div>
        ` : `<div class="muted" style="font-size:12.5px">Rozpatrzono: ${esc(fmtTime(a.decidedAt))}</div>`}
      </div>
    `;
  }

  function bindTabApprovalsEvents(panel, current) {
    panel.querySelectorAll('[data-appr-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.apprFilter = btn.dataset.apprFilter;
        renderTabApprovals(panel);
        translateSubtree(panel);
      });
    });

    panel.querySelectorAll('[data-appr-sel]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.selectedApprovalId = btn.dataset.apprSel;
        renderTabApprovals(panel);
        translateSubtree(panel);
      });
    });

    if (!current) return;

    const editor = panel.querySelector('#auto-appr-editor');
    const chars = panel.querySelector('#auto-appr-chars');
    if (editor && chars) {
      editor.addEventListener('input', () => { chars.textContent = `${editor.value.length} znaków`; });
    }

    panel.querySelector('#auto-appr-reset')?.addEventListener('click', () => {
      if (editor) {
        editor.value = current.draftContent || '';
        if (chars) chars.textContent = `${editor.value.length} znaków`;
      }
    });

    const handleDecision = async (decision, triggerBtn) => {
      if (ui.busyAction) return;
      ui.busyAction = true;
      triggerBtn.disabled = true;
      try {
        const res = await apiRequest('POST', `/api/automations/approvals/${encodeURIComponent(current.id)}/decision`, {
          companyId: ui.companyId,
          decision,
          editedContent: editor ? editor.value : undefined
        });
        ui.state = res.state;
        refreshNavBadges();
        triggerBtn.innerHTML = `${checkSvg()} ${decision === 'approve' ? 'Zatwierdzono' : 'Odrzucono'}`;
        notify(decision === 'approve' ? 'Zatwierdzono i wykonano zaplanowaną akcję' : 'Odrzucono szkic');
        setTimeout(() => {
          renderTabApprovals(panel);
          translateSubtree(panel);
        }, 340);
      } catch (err) {
        notify(err.message);
        triggerBtn.disabled = false;
      } finally {
        ui.busyAction = false;
      }
    };

    panel.querySelector('#auto-appr-approve')?.addEventListener('click', (e) => handleDecision('approve', e.currentTarget));
    panel.querySelector('#auto-appr-reject')?.addEventListener('click', (e) => handleDecision('reject', e.currentTarget));
  }

  /* ==================== TAB 3: Symulator („Test na sucho / Dry-Run”) ==================== */

  function renderTabSimulator(panel) {
    panel.innerHTML = `
      <div id="auto-tab-simulator" class="auto-sim-grid">
        <div id="auto-sim-controls" class="card">
          <h3>Konfiguracja testu</h3>
          <div style="margin-bottom:12px">
            <div id="auto-sim-mode" class="seg" style="width:100%;display:grid;grid-template-columns:1fr 1fr">
              <button type="button" data-sim-dry="1" class="${ui.simModeDryRun ? 'on' : ''}">Tylko test na sucho (bez zmian w bazie)</button>
              <button type="button" data-sim-dry="0" class="${!ui.simModeDryRun ? 'on' : ''}">Uruchom naprawdę</button>
            </div>
          </div>
          ${ui.simModeDryRun
            ? `<div style="margin-bottom:12px">${statusDot('ok', 'Bezpieczny podgląd — nic nie zostanie zapisane')}</div>`
            : `<div class="auto-sim-warn" style="margin-bottom:12px">Uwaga: ten tryb zapisze realne zmiany, zadania lub szkice w danych WMS (możesz je później cofnąć w Dzienniku).</div>`
          }

          <div class="auto-sim-field">
            <label for="auto-sim-scenario">Wybierz gotowy scenariusz</label>
            <select id="auto-sim-scenario">
              ${SCENARIO_LIST.map(([id, lbl]) => `<option value="${esc(id)}"${ui.simScenario === id ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}
            </select>
          </div>

          <details id="auto-sim-custom" class="auto-sim-custom"${ui.simCustomOpen ? ' open' : ''}>
            <summary>Własne dane testowe</summary>
            <div style="margin-top:10px">
              <div class="auto-sim-field">
                <label for="auto-sim-ev-type">Rodzaj zdarzenia</label>
                <select id="auto-sim-ev-type">
                  <option value="order.created">Nowe zamówienie (routing)</option>
                  <option value="message.received">Nowa wiadomość od klienta</option>
                  <option value="picking.short_pick">Brak towaru na półce</option>
                  <option value="inbound.discrepancy">Szkoda / brak na rampie PZ</option>
                  <option value="inbound.receipt_confirmed">Przyjęcie dostawy PZ (Backorder)</option>
                </select>
              </div>
              <div id="auto-sim-custom-fields"></div>
            </div>
          </details>

          <div class="act" style="margin-top:12px">
            <button type="button" id="auto-sim-run" class="btn dark">${ui.simModeDryRun ? 'Uruchom test na sucho' : 'Uruchom naprawdę'}</button>
            <button type="button" id="auto-sim-run-all" class="btn ghost">Testuj wszystkie scenariusze</button>
          </div>
        </div>

        <div id="auto-sim-output" class="card">
          ${renderSimOutputHtml(ui.simResult)}
        </div>
      </div>
    `;

    bindTabSimulatorEvents(panel);
  }

  function renderCustomSimFields(evType) {
    if (evType === 'message.received') {
      return `
        <div class="auto-sim-field"><label>Treść wiadomości klienta</label><textarea id="auto-sc-text" rows="2">Gdzie jest moje zamówienie ZAM-1001?</textarea></div>
        <div class="auto-sim-field"><label>Kanał</label><select id="auto-sc-channel"><option value="email">email</option><option value="portal_b2b">portal_b2b</option><option value="chat">chat</option></select></div>
      `;
    }
    if (evType === 'picking.short_pick') {
      return `
        <div class="auto-sim-field"><label>Kod SKU</label><input id="auto-sc-sku" value="SKU-B2B-04"></div>
        <div class="auto-sim-field"><label>Lokalizacja (półka)</label><input id="auto-sc-loc" value="B-02-01"></div>
        <div class="auto-sim-field"><label>Potrzebna ilość</label><input type="number" id="auto-sc-qty" value="5"></div>
      `;
    }
    if (evType === 'inbound.discrepancy') {
      return `
        <div class="auto-sim-field"><label>SKU</label><input id="auto-sc-sku" value="SKU-B2B-01"></div>
        <div class="auto-sim-field"><label>Awizowano / Przyjęto / Uszkodzone</label><div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px"><input type="number" id="auto-sc-exp" value="20"><input type="number" id="auto-sc-rec" value="15"><input type="number" id="auto-sc-dmg" value="2"></div></div>
        <div class="auto-sim-field"><label>Cena jednostkowa (zł)</label><input type="number" id="auto-sc-cost" value="220"></div>
      `;
    }
    if (evType === 'inbound.receipt_confirmed') {
      return `
        <div class="auto-sim-field"><label>Przyjęty SKU</label><input id="auto-sc-sku" value="SKU-B2B-05"></div>
        <div class="auto-sim-field"><label>Przyjęta ilość</label><input type="number" id="auto-sc-qty" value="20"></div>
      `;
    }
    return `
      <div class="auto-sim-field"><label>Waga (kg)</label><input type="number" step="0.1" id="auto-sc-kg" value="45"></div>
      <div class="auto-sim-field"><label>Wartość (zł)</label><input type="number" step="1" id="auto-sc-val" value="6200"></div>
      <div class="auto-sim-field"><label>Kraj / Kod pocztowy</label><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><input id="auto-sc-cc" value="PL"><input id="auto-sc-zip" value="30-101"></div></div>
    `;
  }

  function renderSimOutputHtml(res) {
    if (!res) {
      return `
        <h3>Wynik symulacji</h3>
        <div class="auto-empty-state">
          <span>Wybierz scenariusz po lewej stronie i kliknij <b>Uruchom test na sucho</b>, aby zobaczyć pełny ślad krok po kroku bez zmiany danych.</span>
        </div>
      `;
    }

    const modeBadge = res.dryRun
      ? statusDot('ok', 'TEST NA SUCHO — BEZ ZMIAN W BAZIE')
      : statusDot('warn', 'WYKONANO NA ŻYWO');

    if (res.scenarioId === 'sim_all' && res.reports) {
      const entries = Object.entries(res.reports);
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
          <h3 style="margin:0">Raport zbiorczy (${entries.length}/${entries.length} scenariuszy)</h3>
          ${modeBadge}
        </div>
        <div class="tw">
          <table>
            <thead><tr><th>Scenariusz</th><th>Wynik</th><th>Podsumowanie</th></tr></thead>
            <tbody>
              ${entries.map(([key, rep]) => {
                const ev = rep.evaluation || rep.firstRun || rep.redirectCase || rep.udtEvaluation || rep.palletResult?.evaluation || {};
                const sumTxt = ev.results?.[0]?.summary || rep.title || 'OK';
                return `
                  <tr class="auto-sim-all-row" data-sim-expand="${esc(key)}">
                    <td><b>${esc(rep.title || key)}</b></td>
                    <td>${statusDot(rep.ok ? 'ok' : 'err', rep.ok ? 'Zaliczone' : 'Błąd')}</td>
                    <td data-user-content translate="no">${esc(sumTxt)}</td>
                  </tr>
                  ${ui.simExpandedKey === key ? `<tr><td colspan="3" style="background:var(--surface2)">${renderSingleTraceHtml(ev)}</td></tr>` : ''}
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    const primaryEv = res.evaluation || res.firstRun || res.redirectCase || res.udtEvaluation || res.palletResult?.evaluation || res;
    const secondaryEv = res.duplicateCheckRun || res.outOfStockCase || res.replenishmentEvaluation || null;

    return `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <h3 style="margin:0">${esc(res.title || `Zdarzenie: ${TRIGGER_LABELS[primaryEv.eventType] || primaryEv.eventType || 'test'}`)}</h3>
        ${modeBadge}
      </div>
      ${renderSingleTraceHtml(primaryEv)}
      ${secondaryEv ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--ln)"><b>Dodatkowy krok scenariusza:</b>${renderSingleTraceHtml(secondaryEv)}</div>` : ''}
    `;
  }

  function renderSingleTraceHtml(ev) {
    if (!ev || typeof ev !== 'object') return '<div class="muted">Brak śladu.</div>';
    const trace = Array.isArray(ev.trace) ? ev.trace : [];
    const results = Array.isArray(ev.results) ? ev.results : [];
    const diff = ev.diff || null;

    const stepsHtml = trace.map((t, idx) => {
      let tone = 'info';
      let title = `Krok ${idx + 1}: ${t.step || 'etap'}`;
      let body = '';
      if (t.step === 'guard.loop') {
        tone = 'err';
        title = 'Ochrona anty-pętla — kaskada zatrzymana';
        body = t.message;
      } else if (t.step === 'guard.kill_switch') {
        tone = 'warn';
        title = 'Globalny przełącznik wstrzymania';
        body = t.note || t.message;
      } else if (t.step === 'engine.candidates') {
        title = `Zdarzenie: ${TRIGGER_LABELS[t.eventType] || t.eventType} (${t.entityId})`;
        body = `Dopasowane reguły do sprawdzenia (${t.candidateCount}): ${(t.candidates || []).join(', ') || 'brak'}`;
      } else if (t.step === 'rule.conditions') {
        tone = t.matched ? 'ok' : 'warn';
        title = `Sprawdzenie warunków: ${t.ruleId} — ${t.matched ? 'TAK' : 'NIE'}`;
        body = (t.checks || []).length
          ? t.checks.map(c => `${FIELD_LABELS[c.field] || c.field} (${c.actual}) ${c.op} ${Array.isArray(c.expected) ? c.expected.join(',') : c.expected} -> ${c.matched ? 'TAK' : 'NIE'}`).join(' · ')
          : 'Reguła bez dodatkowych filtrów — warunek spełniony (TAK).';
      } else if (t.step === 'rule.idempotency') {
        tone = 'warn';
        title = `Ochrona przed duplikatem (${t.ruleId})`;
        body = `To samo zdarzenie zostało już obsłużone (pozostało ${t.remainingSec} s blokady powtórzeń).`;
      } else {
        tone = 'ok';
        title = `Akcja: ${t.step}`;
        body = Object.entries(t)
          .filter(([k]) => k !== 'step')
          .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
          .join(' · ');
      }
      return `<div class="auto-trace-step is-${tone}"><div class="auto-trace-hd">${esc(title)}</div><div class="auto-trace-body" data-user-content translate="no">${esc(body)}</div></div>`;
    }).join('');

    const resultsHtml = results.length ? `
      <div style="margin-top:12px">
        <b style="font-size:13px">Wynik wykonania reguł:</b>
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px">
          ${results.map(r => {
            const meta = logStatusMeta(r.status);
            return `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px">${statusDot(meta.tone, meta.label)} <b>${esc(r.ruleId)}</b> <span data-user-content translate="no">${esc(r.summary || '')}</span></div>`;
          }).join('')}
        </div>
      </div>
    ` : '';

    const diffHtml = diff ? `
      <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--ln);font-size:12.5px">
        <b>Podgląd różnic (bez zapisu w bazie):</b>
        <span class="muted" style="margin-left:8px">Szkice do zatwierdzenia: ${diff.approvalsWouldCreate} · Zadania: ${diff.tasksWouldCreate} · Braki backorder: ${diff.backordersWouldCreate} · Alerty: ${diff.alertsWouldCreate}</span>
      </div>
    ` : '';

    return `<div id="auto-sim-trace" class="auto-trace-list">${stepsHtml || '<div class="muted">Brak kroków śladu.</div>'}</div>${resultsHtml}${diffHtml}`;
  }

  async function runSimulatorScenario(forceScenarioId) {
    if (ui.busyAction) return;
    ui.busyAction = true;
    const out = document.getElementById('auto-sim-output');
    if (out) out.innerHTML = '<h3>Wynik symulacji</h3><div class="muted">Uruchamianie symulacji…</div>';
    try {
      const scenarioId = forceScenarioId || ui.simScenario;
      const dryRun = forceScenarioId === 'sim_all' ? true : ui.simModeDryRun;
      let res;
      if (!forceScenarioId && ui.simCustomOpen) {
        const evType = document.getElementById('auto-sim-ev-type')?.value || 'order.created';
        const payload = collectCustomSimPayload(evType);
        res = await apiRequest('POST', '/api/automations/evaluate', {
          companyId: ui.companyId,
          eventType: evType,
          payload,
          dryRun
        });
      } else {
        res = await apiRequest('POST', '/api/automations/simulate', {
          companyId: ui.companyId,
          scenarioId,
          dryRun
        });
      }
      ui.simResult = res;
      if (!dryRun) {
        await fetchState(true);
      }
      if (out) {
        out.innerHTML = renderSimOutputHtml(res);
        bindSimOutputEvents(out);
        translateSubtree(out);
      }
      notify(dryRun ? 'Zakończono test na sucho (bez zmian w bazie)' : 'Wykonano scenariusz na żywo');
    } catch (err) {
      if (out) out.innerHTML = `<h3>Błąd symulacji</h3><div class="muted">${esc(err.message)}</div>`;
      notify(err.message);
    } finally {
      ui.busyAction = false;
    }
  }

  function collectCustomSimPayload(evType) {
    const val = (id, def = '') => document.getElementById(id)?.value ?? def;
    if (evType === 'message.received') {
      return { sender: 'customer', channel: val('auto-sc-channel', 'email'), text: val('auto-sc-text'), clientName: 'Klient testowy B2B' };
    }
    if (evType === 'picking.short_pick') {
      return { orderId: 'ZAM-1002', sku: val('auto-sc-sku', 'SKU-B2B-04'), locationCode: val('auto-sc-loc', 'B-02-01'), neededQty: Number(val('auto-sc-qty', 5)) };
    }
    if (evType === 'inbound.discrepancy') {
      return { pzId: 'PZ-TEST-SIM', supplierName: 'Dostawca Testowy', sku: val('auto-sc-sku', 'SKU-B2B-01'), expectedQty: Number(val('auto-sc-exp', 20)), receivedQty: Number(val('auto-sc-rec', 15)), damagedQty: Number(val('auto-sc-dmg', 2)), unitCost: Number(val('auto-sc-cost', 220)) };
    }
    if (evType === 'inbound.receipt_confirmed') {
      return { pzId: 'PZ-TEST-BO', items: [{ sku: val('auto-sc-sku', 'SKU-B2B-05'), qty: Number(val('auto-sc-qty', 20)) }] };
    }
    return { id: 'ZAM-SIM-CUSTOM', kg: Number(val('auto-sc-kg', 45)), value: Number(val('auto-sc-val', 6200)), cc: val('auto-sc-cc', 'PL'), zip: val('auto-sc-zip', '30-101'), itemsCount: 10 };
  }

  function bindSimOutputEvents(out) {
    out.querySelectorAll('[data-sim-expand]').forEach(row => {
      row.addEventListener('click', () => {
        const key = row.dataset.simExpand;
        ui.simExpandedKey = ui.simExpandedKey === key ? null : key;
        out.innerHTML = renderSimOutputHtml(ui.simResult);
        bindSimOutputEvents(out);
        translateSubtree(out);
      });
    });
  }

  function bindTabSimulatorEvents(panel) {
    panel.querySelectorAll('#auto-sim-mode button').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.simModeDryRun = btn.dataset.simDry === '1';
        renderTabSimulator(panel);
        translateSubtree(panel);
      });
    });

    const sel = panel.querySelector('#auto-sim-scenario');
    if (sel) sel.addEventListener('change', () => { ui.simScenario = sel.value; });

    const det = panel.querySelector('#auto-sim-custom');
    const evSel = panel.querySelector('#auto-sim-ev-type');
    const cfBox = panel.querySelector('#auto-sim-custom-fields');
    if (det) {
      det.addEventListener('toggle', () => { ui.simCustomOpen = det.open; });
    }
    if (evSel && cfBox) {
      cfBox.innerHTML = renderCustomSimFields(evSel.value);
      evSel.addEventListener('change', () => { cfBox.innerHTML = renderCustomSimFields(evSel.value); translateSubtree(cfBox); });
    }

    panel.querySelector('#auto-sim-run')?.addEventListener('click', () => runSimulatorScenario());
    panel.querySelector('#auto-sim-run-all')?.addEventListener('click', () => runSimulatorScenario('sim_all'));

    const out = panel.querySelector('#auto-sim-output');
    if (out) bindSimOutputEvents(out);
  }

  /* ==================== TAB 4: Finanse i Palety ==================== */

  function renderTabFinance(panel) {
    const st = ui.state || createFallbackState();
    const disputes = st.invoiceDisputes || [];
    const totalDisputePln = disputes.reduce((s, d) => s + (Number(d.disputeAmount) || 0), 0);
    const analyzedCount = ui.lastCarrierAudit?.rowsChecked || disputes.length;

    const accounts = (st.palletAccounts || []).filter(acc => {
      const q = ui.palletSearch.trim().toLowerCase();
      if (q && !(`${acc.clientName} ${acc.clientId}`).toLowerCase().includes(q)) return false;
      if (ui.palletOnlyOverdue) {
        const days = acc.oldestDebtDate ? Math.max(0, Math.floor((Date.now() - Date.parse(acc.oldestDebtDate)) / 86400000)) : 0;
        return (Number(acc.balance) || 0) >= 20 || days > 30;
      }
      return true;
    });

    panel.innerHTML = `
      <div id="auto-tab-finance" style="display:flex;flex-direction:column;gap:14px">
        <div id="auto-fin-subtabs" class="seg" style="align-self:flex-start">
          <button type="button" data-fin-sub="carriers" class="${ui.finSubtab === 'carriers' ? 'on' : ''}">Łapacz dopłat kurierskich</button>
          <button type="button" data-fin-sub="pallets" class="${ui.finSubtab === 'pallets' ? 'on' : ''}">Saldo europalet EPAL</button>
        </div>

        ${ui.finSubtab === 'carriers' ? `
          <div id="auto-fin-carriers" class="card">
            <div class="auto-toolbar" style="margin-bottom:14px">
              <div class="act">
                <label class="auto-upload-box">
                  <input type="file" id="auto-csv-file" accept=".csv,text/csv">
                  <span>Wgraj fakturę CSV od kuriera</span>
                </label>
                <button type="button" id="auto-csv-sample" class="btn">Załaduj przykładową fakturę z błędami</button>
              </div>
              <button type="button" id="auto-csv-export" class="btn dark" ${disputes.length ? '' : 'disabled'}>Eksportuj CSV reklamacji</button>
            </div>

            <div class="auto-mini-kpis">
              <div class="kpi">
                <div class="muted" style="font-size:12px">Przeanalizowane przesyłki</div>
                <div id="auto-fin-kpi-total" class="auto-kpi-val">${analyzedCount}</div>
              </div>
              <div class="kpi">
                <div class="muted" style="font-size:12px">Wykryte zawyżenia / dopłaty</div>
                <div id="auto-fin-kpi-disputes" class="auto-kpi-val${disputes.length ? ' is-danger' : ''}">${disputes.length}</div>
              </div>
              <div class="kpi">
                <div class="muted" style="font-size:12px">Łączna kwota do odzyskania</div>
                <div id="auto-fin-kpi-amount" class="auto-kpi-val is-green">${esc(fmtPln(totalDisputePln))}</div>
              </div>
            </div>

            <div class="tw">
              <table id="auto-disputes-table">
                <thead>
                  <tr>
                    <th>Nr przesyłki</th>
                    <th>Zamówienie</th>
                    <th>Kurier</th>
                    <th>Waga WMS</th>
                    <th>Waga z faktury</th>
                    <th>Różnica</th>
                    <th>Dopłata / Spór</th>
                    <th>Powód</th>
                    <th>Status</th>
                    <th>Akcja</th>
                  </tr>
                </thead>
                <tbody>
                  ${disputes.length ? disputes.map(d => `
                    <tr class="${d.status === 'dispute' ? 'auto-dispute-row' : ''}">
                      <td class="auto-code-num" data-user-content translate="no">${esc(d.trackingNo)}</td>
                      <td class="auto-code-num" data-user-content translate="no">${esc(d.orderId || '—')}</td>
                      <td>${carrierLogoHtml(d.carrier)}</td>
                      <td class="auto-code-num">${Number(d.wmsKg || 0).toFixed(2)} kg</td>
                      <td class="auto-code-num">${Number(d.billedKg || 0).toFixed(2)} kg</td>
                      <td class="auto-code-num">${d.weightDiffKg > 0 ? '+' : ''}${Number(d.weightDiffKg || 0).toFixed(2)} kg</td>
                      <td class="auto-code-num"><b>${esc(fmtPln(d.disputeAmount || 0))}</b></td>
                      <td data-user-content translate="no" style="max-width:240px">${esc((d.reasons || []).join('; ') || d.billedReason || '—')}</td>
                      <td>${statusDot(d.status === 'submitted' ? 'ok' : d.status === 'dispute' ? 'warn' : 'ok', d.status === 'submitted' ? 'Wysłano spór' : d.status === 'dispute' ? 'Do reklamacji' : 'Zgodne')}</td>
                      <td><button type="button" class="btn ghost" data-go-approvals="carrier">Do zatwierdzenia</button></td>
                    </tr>
                  `).join('') : '<tr><td colspan="10" class="muted">Brak wykrytych rozbieżności. Wgraj plik CSV lub kliknij „Załaduj przykładową fakturę z błędami”.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        ` : `
          <div id="auto-fin-pallets" class="card">
            <div class="auto-toolbar" style="margin-bottom:14px">
              <div class="act">
                <input type="search" id="auto-pallet-search" class="auto-search-inp" value="${esc(ui.palletSearch)}" placeholder="Szukaj kontrahenta B2B…">
                <button type="button" id="auto-pallet-only-overdue" class="fpill${ui.palletOnlyOverdue ? ' on' : ''}">Tylko przekroczone limity</button>
              </div>
              <button type="button" id="auto-pallet-new-move" class="btn dark">+ Rejestruj ruch palet</button>
            </div>

            <div class="tw">
              <table id="auto-pallets-table">
                <thead>
                  <tr>
                    <th>Kontrahent B2B</th>
                    <th>Wydane</th>
                    <th>Zwrócone</th>
                    <th>Saldo EPAL</th>
                    <th>Najstarszy dług</th>
                    <th>Wartość kaucji</th>
                    <th>Status</th>
                    <th>Akcje</th>
                  </tr>
                </thead>
                <tbody>
                  ${accounts.length ? accounts.map(acc => {
                    const issued = (acc.movements || []).filter(m => m.delta > 0).reduce((s, m) => s + m.delta, 0);
                    const returned = (acc.movements || []).filter(m => m.delta < 0).reduce((s, m) => s + Math.abs(m.delta), 0);
                    const days = acc.oldestDebtDate ? Math.max(0, Math.floor((Date.now() - Date.parse(acc.oldestDebtDate)) / 86400000)) : 0;
                    const dep = Math.max(0, Number(acc.balance) || 0) * (Number(acc.depositPerPallet) || 65);
                    const isOver = (Number(acc.balance) || 0) >= 20;
                    const isLate = (Number(acc.balance) || 0) > 0 && days > 30;
                    const tone = isLate ? 'err' : isOver ? 'warn' : 'ok';
                    const stLbl = isLate ? 'Przeterminowane' : isOver ? 'Przekroczony limit' : 'W normie';
                    return `
                      <tr>
                        <td><b data-user-content translate="no">${esc(acc.clientName)}</b><small style="display:block" class="muted" data-user-content translate="no">${esc(acc.clientId)}</small></td>
                        <td class="auto-code-num">${issued}</td>
                        <td class="auto-code-num">${returned}</td>
                        <td class="auto-code-num"><b>${acc.balance} szt.</b></td>
                        <td class="auto-code-num">${acc.balance > 0 ? `${days} dni` : '—'}</td>
                        <td class="auto-code-num">${esc(fmtPln(dep))}</td>
                        <td>${statusDot(tone, stLbl)}</td>
                        <td>
                          <div class="act">
                            <button type="button" class="btn ghost" data-pal-quick="out" data-cid="${esc(acc.clientId)}">+ Wydaj</button>
                            <button type="button" class="btn ghost" data-pal-quick="in" data-cid="${esc(acc.clientId)}">- Zwrot</button>
                            <button type="button" class="btn ghost" data-go-approvals="pallet">Przypomnienia</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('') : '<tr><td colspan="8" class="muted">Brak kontrahentów pasujących do filtru.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        `}
      </div>
    `;

    bindTabFinanceEvents(panel, disputes);
  }

  function bindTabFinanceEvents(panel, disputes) {
    panel.querySelectorAll('#auto-fin-subtabs [data-fin-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.finSubtab = btn.dataset.finSub;
        renderTabFinance(panel);
        translateSubtree(panel);
      });
    });

    panel.querySelectorAll('[data-go-approvals]').forEach(btn => {
      btn.addEventListener('click', () => openTab('approvals', { filter: btn.dataset.goApprovals }));
    });

    // CSV file upload
    const csvInp = panel.querySelector('#auto-csv-file');
    if (csvInp) {
      csvInp.addEventListener('change', async () => {
        const file = csvInp.files?.[0];
        if (!file) return;
        const text = await file.text();
        await submitCarrierAudit({ csvText: text }, panel);
      });
    }

    // Sample invoice with errors
    panel.querySelector('#auto-csv-sample')?.addEventListener('click', () => {
      submitCarrierAudit({
        rows: [
          { trackingNo: 'DPD-PL-88492014', orderId: 'ZAM-1004', carrier: 'DPD', billedKg: 15.0, billedExtraFee: 34.5, billedReason: 'Zawyżona waga paczki (>10 kg)' },
          { trackingNo: 'DHL-PL-55019922', orderId: 'ZAM-1006', carrier: 'DHL', billedKg: 19.2, billedExtraFee: 28.0, billedReason: 'Dopłata za element niestandardowy NST' },
          { trackingNo: 'INP-PL-77120055', orderId: 'ZAM-1005', carrier: 'InPost', billedKg: 4.3, billedExtraFee: 0, billedReason: '' }
        ]
      }, panel);
    });

    // Export CSV
    panel.querySelector('#auto-csv-export')?.addEventListener('click', () => {
      if (!disputes.length) return;
      const header = 'trackingNo;orderId;carrier;wmsKg;billedKg;weightDiffKg;billedExtraFee;disputeAmount;reasons';
      const lines = disputes.map(d => [
        d.trackingNo, d.orderId || '', d.carrier || '',
        Number(d.wmsKg || 0).toFixed(2), Number(d.billedKg || 0).toFixed(2),
        Number(d.weightDiffKg || 0).toFixed(2), Number(d.billedExtraFee || 0).toFixed(2),
        Number(d.disputeAmount || 0).toFixed(2),
        `"${(d.reasons || []).join(' | ').replace(/"/g, '""')}"`
      ].join(';'));
      const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reklamacja-doplat-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Wyeksportowano plik CSV reklamacji');
    });

    // Pallets search/filter/modal
    const pSearch = panel.querySelector('#auto-pallet-search');
    if (pSearch) {
      pSearch.addEventListener('input', () => {
        ui.palletSearch = pSearch.value;
        const pos = pSearch.selectionStart;
        renderTabFinance(panel);
        translateSubtree(panel);
        const re = document.getElementById('auto-pallet-search');
        if (re) { re.focus(); try { re.setSelectionRange(pos, pos); } catch {} }
      });
    }

    panel.querySelector('#auto-pallet-only-overdue')?.addEventListener('click', () => {
      ui.palletOnlyOverdue = !ui.palletOnlyOverdue;
      renderTabFinance(panel);
      translateSubtree(panel);
    });

    panel.querySelector('#auto-pallet-new-move')?.addEventListener('click', () => openPalletModal());
    panel.querySelectorAll('[data-pal-quick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const acc = (ui.state?.palletAccounts || []).find(a => a.clientId === btn.dataset.cid);
        openPalletModal(acc || null, btn.dataset.palQuick);
      });
    });
  }

  async function submitCarrierAudit(payload, panel) {
    if (ui.busyAction) return;
    ui.busyAction = true;
    try {
      const res = await apiRequest('POST', '/api/automations/carrier-audit', {
        companyId: ui.companyId,
        ...payload,
        dryRun: false
      });
      ui.lastCarrierAudit = res.results?.[0]?.details || null;
      await fetchState(true);
      renderTabFinance(panel);
      translateSubtree(panel);
      const found = ui.lastCarrierAudit?.disputes?.length || 0;
      notify(found > 0 ? `Wykryto ${found} niezgodności — szkic reklamacji trafił do zakładki Do zatwierdzenia` : 'Brak zawyżonych dopłat na fakturze');
    } catch (err) {
      notify(err.message);
    } finally {
      ui.busyAction = false;
    }
  }

  function openPalletModal(existingAcc = null, dir = 'out') {
    closeAutoModal();
    const accounts = ui.state?.palletAccounts || [];
    const backdrop = document.createElement('div');
    backdrop.id = 'auto-pallet-modal';
    backdrop.className = 'auto-modal-backdrop';
    backdrop.innerHTML = `
      <div class="card auto-modal" style="width:min(520px,95vw)" role="dialog" aria-modal="true">
        <div class="auto-modal-head">
          <h3 style="margin:0">Rejestracja ruchu europalet EPAL</h3>
          <button type="button" id="auto-pm-close" class="btn ghost">×</button>
        </div>
        <form id="auto-pallet-form">
          <div class="auto-sim-field">
            <label for="auto-pm-client">Kontrahent B2B</label>
            <select id="auto-pm-client">
              ${accounts.map(a => `<option value="${esc(a.clientId)}"${existingAcc?.clientId === a.clientId ? ' selected' : ''}>${esc(a.clientName)} (saldo: ${a.balance})</option>`).join('')}
              <option value="__new__">+ Nowy kontrahent…</option>
            </select>
          </div>
          <div id="auto-pm-new-wrap" class="auto-sim-field" style="display:none">
            <label for="auto-pm-newname">Nazwa nowego kontrahenta</label>
            <input type="text" id="auto-pm-newname" placeholder="np. Stal-Bud Hurtownia Sp. z o.o.">
          </div>
          <div class="auto-modal-grid2">
            <div class="auto-sim-field">
              <label for="auto-pm-dir">Typ ruchu</label>
              <select id="auto-pm-dir">
                <option value="out"${dir === 'out' ? ' selected' : ''}>Wydanie palet (+)</option>
                <option value="in"${dir === 'in' ? ' selected' : ''}>Zwrot palet (-)</option>
              </select>
            </div>
            <div class="auto-sim-field">
              <label for="auto-pm-qty">Liczba palet EPAL</label>
              <input type="number" id="auto-pm-qty" min="1" max="500" value="10" required>
            </div>
          </div>
          <div class="auto-sim-field">
            <label for="auto-pm-wz">Numer dokumentu WZ</label>
            <input type="text" id="auto-pm-wz" value="WZ/${new Date().toISOString().slice(0, 10).replace(/-/g, '/')}/01">
          </div>
          <div class="auto-sim-field">
            <label for="auto-pm-note">Uwagi</label>
            <input type="text" id="auto-pm-note" placeholder="np. Wydanie na budowę">
          </div>
          <div class="auto-modal-foot">
            <button type="button" id="auto-pm-cancel" class="btn ghost">Anuluj</button>
            <button type="submit" id="auto-pm-save" class="btn dark">Zapisz ruch palet</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(backdrop);

    const sel = backdrop.querySelector('#auto-pm-client');
    const newWrap = backdrop.querySelector('#auto-pm-new-wrap');
    sel.addEventListener('change', () => { newWrap.style.display = sel.value === '__new__' ? '' : 'none'; });

    const closeAll = () => closeAutoModal();
    backdrop.querySelector('#auto-pm-close').addEventListener('click', closeAll);
    backdrop.querySelector('#auto-pm-cancel').addEventListener('click', closeAll);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeAll(); });

    backdrop.querySelector('#auto-pallet-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (ui.busyAction) return;
      const isNew = sel.value === '__new__';
      const acc = accounts.find(a => a.clientId === sel.value);
      const clientName = isNew ? backdrop.querySelector('#auto-pm-newname').value.trim() : (acc?.clientName || '');
      if (!clientName) return notify('Podaj nazwę kontrahenta B2B');
      const qty = Math.max(1, Math.trunc(Number(backdrop.querySelector('#auto-pm-qty').value) || 0));
      const delta = backdrop.querySelector('#auto-pm-dir').value === 'in' ? -qty : qty;

      ui.busyAction = true;
      const saveBtn = backdrop.querySelector('#auto-pm-save');
      saveBtn.disabled = true;
      try {
        const res = await apiRequest('POST', '/api/automations/pallets/move', {
          companyId: ui.companyId,
          clientId: isNew ? undefined : acc?.clientId,
          clientName,
          delta,
          wzNo: backdrop.querySelector('#auto-pm-wz').value.trim(),
          note: backdrop.querySelector('#auto-pm-note').value.trim()
        });
        ui.state = res.state;
        refreshNavBadges();
        saveBtn.innerHTML = `${checkSvg()} Zapisano`;
        setTimeout(() => {
          closeAutoModal();
          renderActiveTab();
        }, 320);
        notify(`Zarejestrowano ruch ${delta > 0 ? '+' : ''}${delta} EPAL dla ${clientName}`);
      } catch (err) {
        notify(err.message);
        saveBtn.disabled = false;
      } finally {
        ui.busyAction = false;
      }
    });

    translateSubtree(backdrop);
  }

  /* ==================== TAB 5: Dziennik i Cofanie ==================== */

  function logStatusMeta(st) {
    switch (st) {
      case 'executed': return { tone: 'ok', label: 'Wykonano' };
      case 'approval_created': return { tone: 'info', label: 'Szkic do zatwierdzenia' };
      case 'skipped_duplicate': return { tone: 'muted', label: 'Duplikat / Pominięto' };
      case 'skipped_paused': return { tone: 'warn', label: 'Wstrzymano (Kill-Switch)' };
      case 'blocked_loop': return { tone: 'err', label: 'Zablokowano pętlę' };
      case 'undone': return { tone: 'warn', label: 'Cofnięto' };
      case 'error': return { tone: 'err', label: 'Błąd' };
      default: return { tone: 'muted', label: st || 'Pominięto' };
    }
  }

  function renderTabLogs(panel) {
    const st = ui.state || createFallbackState();
    const logs = st.logs || [];
    const ruleIds = [...new Set(logs.map(l => l.ruleId).filter(Boolean))];
    const statusOpts = [
      ['all', 'Wszystkie'],
      ['executed', 'Wykonano'],
      ['approval_created', 'Szkic'],
      ['skipped_duplicate', 'Duplikat / Pominięto'],
      ['blocked_loop', 'Zablokowano pętlę'],
      ['undone', 'Cofnięto']
    ];

    const filtered = logs.filter(l => {
      if (ui.logStatusFilter !== 'all' && l.status !== ui.logStatusFilter) return false;
      if (ui.logRuleFilter !== 'all' && l.ruleId !== ui.logRuleFilter) return false;
      return true;
    });

    panel.innerHTML = `
      <div id="auto-tab-logs" class="card">
        <div class="auto-toolbar" style="margin-bottom:14px">
          <div id="auto-logs-filters" class="status-bar">
            ${statusOpts.map(([k, l]) => `<button type="button" class="fpill${ui.logStatusFilter === k ? ' on' : ''}" data-log-st="${k}">${esc(l)}</button>`).join('')}
          </div>
          <select id="auto-logs-rule-filter" class="auto-search-inp" style="min-width:190px">
            <option value="all"${ui.logRuleFilter === 'all' ? ' selected' : ''}>Wszystkie reguły</option>
            ${ruleIds.map(id => `<option value="${esc(id)}"${ui.logRuleFilter === id ? ' selected' : ''}>${esc(id)}</option>`).join('')}
          </select>
        </div>

        <div class="tw">
          <table id="auto-logs-table">
            <thead>
              <tr>
                <th>Czas</th>
                <th>Reguła</th>
                <th>Zdarzenie i obiekt</th>
                <th>Status</th>
                <th>Podsumowanie zmian</th>
                <th>Cofanie</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(l => {
                const sm = logStatusMeta(l.status);
                const canUndo = Boolean(l.undoable && l.status === 'executed');
                return `
                  <tr data-log-row="${esc(l.id)}">
                    <td class="auto-code-num">${esc(fmtTime(l.at))}</td>
                    <td><b>${esc(l.ruleId)}</b><small style="display:block" class="muted">${esc(l.ruleName || '')}</small></td>
                    <td>${esc(TRIGGER_LABELS[l.eventType] || l.eventType)} · <span class="auto-code-num" data-user-content translate="no">${esc(l.entityId || '—')}</span></td>
                    <td data-log-status-cell>${statusDot(sm.tone, sm.label)}</td>
                    <td data-user-content translate="no" style="max-width:340px">${esc(l.summary)}</td>
                    <td data-log-undo-cell>
                      ${canUndo
                        ? `<button type="button" class="btn ghost" data-auto-undo="${esc(l.id)}">Cofnij (Undo)</button>`
                        : l.status === 'undone'
                          ? `<span class="muted">${checkSvg()} Cofnięto ${esc(fmtShortTime(l.undoneAt))}</span>`
                          : '<span class="muted">—</span>'
                      }
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="6" class="muted">Brak wpisów w dzienniku wykonań dla wybranych filtrów.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    bindTabLogsEvents(panel);
  }

  function bindTabLogsEvents(panel) {
    panel.querySelectorAll('[data-log-st]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.logStatusFilter = btn.dataset.logSt;
        renderTabLogs(panel);
        translateSubtree(panel);
      });
    });

    const ruleSel = panel.querySelector('#auto-logs-rule-filter');
    if (ruleSel) {
      ruleSel.addEventListener('change', () => {
        ui.logRuleFilter = ruleSel.value;
        renderTabLogs(panel);
        translateSubtree(panel);
      });
    }

    // In-place Undo without reloading the whole tab!
    panel.querySelectorAll('[data-auto-undo]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (ui.busyAction) return;
        const logId = btn.dataset.autoUndo;
        ui.busyAction = true;
        btn.disabled = true;
        try {
          const res = await apiRequest('POST', `/api/automations/logs/${encodeURIComponent(logId)}/undo`, {
            companyId: ui.companyId
          });
          ui.state = res.state;
          refreshNavBadges();
          const row = panel.querySelector(`[data-log-row="${CSS.escape(logId)}"]`);
          if (row) {
            const stCell = row.querySelector('[data-log-status-cell]');
            const undoCell = row.querySelector('[data-log-undo-cell]');
            if (stCell) stCell.innerHTML = statusDot('warn', 'Cofnięto');
            if (undoCell) undoCell.innerHTML = `<span class="muted">${checkSvg()} Cofnięto ${esc(fmtShortTime(res.log?.undoneAt))}</span>`;
          }
          notify('Cofnięto wykonaną akcję automatyzacji');
        } catch (err) {
          notify(err.message);
          btn.disabled = false;
        } finally {
          ui.busyAction = false;
        }
      });
    });
  }

  /* ==================== Sync Order Rules Evaluator (100% compat with applyRules/runRules) ==================== */

  function evalCondSync(cond, payload) {
    const actual = payload[cond.field];
    const op = cond.op;
    const expected = cond.value;
    if (actual === undefined || actual === null) return op === '!=' && expected != null;
    if (op === '>') return Number(actual) > Number(expected);
    if (op === '>=') return Number(actual) >= Number(expected);
    if (op === '<') return Number(actual) < Number(expected);
    if (op === '<=') return Number(actual) <= Number(expected);
    if (op === '=') return String(actual).trim().toLowerCase() === String(expected).trim().toLowerCase();
    if (op === '!=') return String(actual).trim().toLowerCase() !== String(expected).trim().toLowerCase();
    if (op === 'contains') return String(actual).toLowerCase().includes(String(expected || '').toLowerCase());
    if (op === 'startsWith') return String(actual).toLowerCase().startsWith(String(expected || '').toLowerCase());
    if (op === 'in') {
      const list = Array.isArray(expected) ? expected.map(v => String(v).trim().toLowerCase()) : String(expected || '').split(',').map(v => v.trim().toLowerCase());
      return list.includes(String(actual).trim().toLowerCase());
    }
    return false;
  }

  function applyOrderRulesSync(order, calcTotalFn) {
    if (!order || !ui.state || ui.state.globalPaused) return 0;
    const activeOrderRules = (ui.state.rules || [])
      .filter(r => r.enabled && (r.trigger === 'order.created' || r.trigger === 'order.updated' || (Array.isArray(r.triggers) && r.triggers.includes('order.created'))))
      .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0));
    if (!activeOrderRules.length) return 0;

    const valSum = typeof calcTotalFn === 'function' ? calcTotalFn(order) : (Number(order.value) || 0);
    const itemsCount = Array.isArray(order.items) ? order.items.reduce((s, i) => s + (Number(i.qty) || 1), 0) : (Number(order.itemsCount) || 0);
    const zipPrefix = order.zipPrefix || String(order.zip || '').replace(/[^0-9A-Za-z]/g, '').slice(0, 2);
    const payload = { ...order, value: valSum, itemsCount, zipPrefix };

    let hits = 0;
    if (!order.ruleSources) order.ruleSources = {};
    for (const rule of activeOrderRules) {
      const conds = rule.conditions || [];
      const logic = String(rule.logic || 'AND').toUpperCase();
      const matched = !conds.length || (logic === 'OR' ? conds.some(c => evalCondSync(c, payload)) : conds.every(c => evalCondSync(c, payload)));
      if (!matched) continue;
      hits++;
      for (const act of (rule.actions || [])) {
        if (act.type === 'set_carrier' && act.value) {
          order.carrier = act.value;
          order.ruleSources.carrier = rule.id;
        } else if (act.type === 'add_tag' && act.value) {
          if (!Array.isArray(order.tags)) order.tags = [];
          if (!order.tags.includes(act.value)) order.tags.push(act.value);
          order.ruleSources[`tag:${act.value}`] = rule.id;
        } else if (act.type === 'set_prio') {
          order.prio = true;
          order.ruleSources.prio = rule.id;
        } else if (act.type === 'require_insurance') {
          order.insured = true;
          order.ruleSources.insured = rule.id;
        } else if (act.type === 'require_dual_check') {
          order.dualCheck = true;
          order.ruleSources.dualCheck = rule.id;
        } else if (act.type === 'assign_zone' && act.value) {
          order.zone = act.value;
          order.ruleSources.zone = rule.id;
        }
      }
    }
    return hits;
  }

  /* ==================== Cross-view Integration Helpers ==================== */

  function renderCrossViewBanner(viewName) {
    if (!ui.state) return '';
    if (viewName === 'messages') {
      const custPending = (ui.state.approvals || []).filter(a => a.status === 'pending' && approvalTypeMeta(a).bucket === 'customer').length;
      const autoReplies = (ui.state.logs || []).filter(l => l.ruleId === 'AUTO-01' && l.status === 'executed').length;
      if (custPending === 0 && autoReplies === 0) return '';
      return `<div class="auto-cross-strip"><div class="auto-cross-items">${statusDot('ok', `Auto-odpowiedź WMS (AUTO-01): ${autoReplies}`)}${custPending ? statusDot('warn', `Szkice klientów do zatwierdzenia: ${custPending}`) : ''}</div><button type="button" class="btn ghost" data-auto-jump="approvals:customer">Szkice do zatwierdzenia (${custPending})</button></div>`;
    }
    if (viewName === 'staff') {
      const blocked = (ui.state.staff || []).filter(s => s.highRackBlocked);
      const udtAlerts = (ui.state.complianceAlerts || []).filter(a => !a.resolved && a.category === 'udt').length;
      if (!blocked.length && !udtAlerts) return '';
      return `<div class="auto-cross-strip"><div class="auto-cross-items">${blocked.map(s => statusDot('err', `Blokada wysokiego składowania (UDT): ${s.name}`)).join('')}${!blocked.length ? statusDot('warn', `Alerty terminów UDT: ${udtAlerts}`) : ''}</div><button type="button" class="btn ghost" data-auto-jump="rules">Otwórz alerty</button></div>`;
    }
    if (viewName === 'equipment') {
      const oos = (ui.state.equipment || []).filter(e => e.outOfService);
      const eqAlerts = (ui.state.complianceAlerts || []).filter(a => !a.resolved && a.category === 'equipment').length;
      if (!oos.length && !eqAlerts) return '';
      return `<div class="auto-cross-strip"><div class="auto-cross-items">${oos.map(e => statusDot('err', `Wycofany — przegląd po terminie: ${e.name}`)).join('')}${!oos.length ? statusDot('warn', `Alerty przeglądów sprzętu: ${eqAlerts}`) : ''}</div><button type="button" class="btn ghost" data-auto-jump="rules">Otwórz alerty</button></div>`;
    }
    if (viewName === 'inbound') {
      const claims = ui.state.inboundClaims || [];
      if (!claims.length) return '';
      const latest = claims[0];
      return `<div class="auto-cross-strip"><div class="auto-cross-items">${statusDot('warn', `Wstrzymana faktura (${latest.protocolNo}) · Szkic reklamacji (${fmtPln(latest.claimValue)})`)}</div><button type="button" class="btn ghost" data-auto-jump="approvals:supplier">Otwórz w Do zatwierdzenia</button></div>`;
    }
    if (viewName === 'locations') {
      const blockedLocs = (ui.state.inventory || []).filter(i => i.blockedForCount);
      const quarFefo = (ui.state.inventory || []).filter(i => i.quarantine);
      const promoFefo = (ui.state.inventory || []).filter(i => i.promoAlert && !i.quarantine);
      if (!blockedLocs.length && !quarFefo.length && !promoFefo.length) return '';
      return `<div class="auto-cross-strip"><div class="auto-cross-items">${blockedLocs.length ? statusDot('warn', `Blokada do liczenia: ${blockedLocs.map(x => x.locationCode).join(', ')}`) : ''}${quarFefo.length ? statusDot('err', `Kwarantanna FEFO: ${quarFefo.length} partii`) : ''}${promoFefo.length ? statusDot('info', `Krótka data — promocja B2B: ${promoFefo.length} partii`) : ''}</div><button type="button" class="btn ghost" data-auto-jump="rules">Automatyzacje hali</button></div>`;
    }
    return '';
  }

  function openTab(tabName, opts = {}) {
    if (tabName) ui.activeTab = tabName;
    if (opts.filter && ui.activeTab === 'approvals') ui.apprFilter = opts.filter;
    if (opts.subtab && ui.activeTab === 'finance') ui.finSubtab = opts.subtab;
    if (typeof window.go === 'function') {
      window.go('rules');
    } else if (ui.container) {
      renderShell(ui.container);
    }
  }

  function getAiSummary() {
    if (!ui.state) return { loaded: false };
    const st = ui.state;
    const pending = (st.approvals || []).filter(a => a.status === 'pending');
    const overduePallets = (st.palletAccounts || []).filter(p => (Number(p.balance) || 0) >= 20);
    return {
      loaded: true,
      companyId: st.companyId,
      globalPaused: Boolean(st.globalPaused),
      kpis: st.kpis || {},
      activeRules: (st.rules || []).filter(r => r.enabled).map(r => ({ id: r.id, name: r.name, mode: r.mode, category: r.category })),
      totalRules: (st.rules || []).length,
      pendingApprovalsCount: pending.length,
      pendingApprovals: pending.slice(0, 8).map(a => ({ id: a.id, ruleId: a.ruleId, title: a.title, type: a.type, reason: a.reason })),
      disputesCount: (st.invoiceDisputes || []).length,
      disputesAmountPln: st.kpis?.disputesAmountPln || 0,
      palletAccounts: (st.palletAccounts || []).map(p => ({ clientName: p.clientName, balance: p.balance, depositPln: Math.max(0, Number(p.balance) || 0) * (Number(p.depositPerPallet) || 65) })),
      overduePalletsCount: overduePallets.length,
      criticalAlertsCount: st.kpis?.criticalAlerts || 0
    };
  }

  // Global delegation for cross-view jump buttons
  document.addEventListener('click', (e) => {
    const jump = e.target.closest('[data-auto-jump]');
    if (!jump) return;
    const [tab, sub] = String(jump.dataset.autoJump || 'rules').split(':');
    openTab(tab, tab === 'approvals' ? { filter: sub || 'pending' } : { subtab: sub });
  });

  window.WMS_AUTOMATIONS = {
    init: () => fetchState(true),
    render,
    openTab,
    refresh: () => loadState(true),
    getBadgeCount,
    getState: () => ui.state,
    getAiSummary,
    applyOrderRulesSync,
    renderCrossViewBanner
  };
})();
