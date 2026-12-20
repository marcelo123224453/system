/* ==========================================================================
 * Magazyn WMS — Inteligentne Domawianie i Niski Stan (Smart Reorder 24/7)
 * Frontend module: window.WMS_REORDER (v2.15.1)
 * ========================================================================== */
(function (global) {
  'use strict';

  const STATE = {
    data: null,
    loading: false,
    tab: 'today',         // 'today' | 'analysis' | 'seasonality' | 'settings'
    filter: 'action',     // 'action' | 'order_now' | 'order_soon' | 'hype' | 'in_transit' | 'all'
    viewMode: 'supplier', // 'supplier' | 'list'
    selectedSku: 'SKU-1025',
    chartDays: 14,
    customQty: Object.create(null),
    donePoButtons: new Set(),
    pollTimer: null,
    notifOpen: false,
    seasonDraft: null
  };

  const isDe = () => document.documentElement.lang === 'de' || global.wmsPrefs?.lang === 'de';
  const tr = (pl, de) => (isDe() ? de : pl);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtMoney = v => {
    const n = Number(v) || 0;
    return n.toLocaleString(isDe() ? 'de-DE' : 'pl-PL', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + ' zł';
  };
  const fmtShort = iso => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
    const [, m, d] = iso.split('-');
    return `${d}.${m}`;
  };
  const fmtTime = iso => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleTimeString(isDe() ? 'de-DE' : 'pl-PL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return '—';
    }
  };

  const STATUS_META = {
    critical: { pl: 'Zamów teraz (pilne)', de: 'Sofort bestellen (kritisch)' },
    order_now: { pl: 'Zamów dziś', de: 'Heute bestellen' },
    order_soon: { pl: 'Zamów za 2–4 dni', de: 'In 2–4 Tagen bestellen' },
    in_transit: { pl: 'W drodze (PO)', de: 'Unterwegs (PO)' },
    ok: { pl: 'Bezpieczny zapas', de: 'Sicherer Bestand' },
    overstock: { pl: 'Nadwyżka (>90 dni)', de: 'Überbestand (>90 Tage)' }
  };

  const DOW_LABELS_PL = ['Nd', 'Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob'];
  const DOW_LABELS_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const ALL_CATEGORIES = ['Zabawki', 'Dom', 'Biuro', 'Sport', 'Elektronika', 'Kosmetyki', 'Książki', 'Odzież', 'Narzędzia', 'Żywność'];

  function statusLabel(st) {
    const m = STATUS_META[st] || STATUS_META.ok;
    return isDe() ? m.de : m.pl;
  }

  function svgCheck() {
    return '<svg class="re-svg-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';
  }

  const getProds = () => (typeof prods !== 'undefined' && Array.isArray(prods)) ? prods : (Array.isArray(global.prods) ? global.prods : []);
  const getBySku = () => (typeof bySku !== 'undefined' && bySku) ? bySku : (global.bySku || {});
  const getInboundState = () => (typeof wmsInboundState !== 'undefined' && wmsInboundState) ? wmsInboundState : (global.wmsInboundState || null);
  const getReserved = p => (typeof reserved === 'function') ? reserved(p) : (typeof global.reserved === 'function' ? global.reserved(p) : 0);
  const getCurView = () => (typeof cur !== 'undefined') ? cur : (global.cur || '');
  const callGo = v => (typeof go === 'function') ? go(v) : global.go?.(v);
  const callRender = () => (typeof render === 'function') ? render() : global.render?.();
  const callToast = msg => (typeof toast === 'function') ? toast(msg) : global.toast?.(msg);
  const callLog = (cat, msg) => (typeof log === 'function') ? log(cat, msg) : global.log?.(cat, msg);
  const callNextId = (k, pref) => (typeof wmsInboundNextId === 'function') ? wmsInboundNextId(k, pref) : global.wmsInboundNextId?.(k, pref);
  const callInboundSave = () => (typeof wmsInboundSave === 'function') ? wmsInboundSave() : global.wmsInboundSave?.();

  function collectLiveProductsPayload() {
    const list = getProds();
    return list.map(p => ({
      sku: String(p.sku || '').toUpperCase(),
      name: p.name || p.sku,
      cat: p.cat || 'Dom',
      qty: Number(p.qty) || 0,
      reserved: Number(getReserved(p)) || 0,
      min: Number(p.min) || 10,
      abc: p.abc || 'B',
      cost: Number(p.cost) || 0,
      price: Number(p.price) || 0,
      out30: Number(p.out30) || 60
    }));
  }

  function collectLivePOsPayload() {
    const pos = getInboundState()?.purchaseOrders;
    return Array.isArray(pos) ? pos : [];
  }

  function getItem(sku) {
    if (!STATE.data?.items || !sku) return null;
    const key = String(sku).trim().toUpperCase();
    return STATE.data.items.find(x => x.sku === key) || null;
  }

  function getUrgentItems() {
    if (!STATE.data?.items) return [];
    return STATE.data.items.filter(x => x.status === 'critical' || x.status === 'order_now');
  }

  function getBadgeCount() {
    if (!STATE.data?.kpis) return 0;
    return Number(STATE.data.kpis.urgentCount) || 0;
  }

  function getAlerts() {
    return Array.isArray(STATE.data?.alerts) ? STATE.data.alerts : [];
  }

  function updateSidebarAndBell() {
    // Aktualizacja badge w menu bocznym bez pełnego przerysowywania
    const navBtn = document.querySelector('#nav button[data-go="reorder"]');
    if (navBtn) {
      navBtn.querySelector('em')?.remove();
      const cnt = getBadgeCount();
      if (cnt > 0) navBtn.insertAdjacentHTML('beforeend', `<em>${cnt}</em>`);
    }
    // Aktualizacja górnego dzwonka #top-notif (Domawianie + krytyczne alerty SLA z #ops)
    const bellCnt = document.getElementById('top-notif-cnt');
    const alerts = getAlerts();
    const opsCrit = global.WMS_OPS?.getCriticalAlerts?.() || [];
    const totalBell = alerts.length + opsCrit.length;
    if (bellCnt) {
      bellCnt.textContent = String(totalBell);
      bellCnt.style.display = totalBell > 0 ? '' : 'none';
    }
    renderNotifPopover();
  }

  function renderNotifPopover() {
    const pop = document.getElementById('re-notif-pop');
    if (!pop) return;
    const alerts = getAlerts();
    const opsCrit = global.WMS_OPS?.getCriticalAlerts?.() || [];
    const opsSectionHtml = opsCrit.length
      ? `<div class="re-notif-hd" style="border-bottom:1px solid var(--ln)">
          <h4>${tr('Alerty SLA i odjazdów', 'SLA- & Abholungsalarme')} (${opsCrit.length})</h4>
          <button type="button" class="btn ghost" data-ops-notif-open="1" style="padding:4px 9px;font-size:11.5px">${tr('Operacje na żywo', 'Live-Vorgänge')}</button>
        </div>
        <div class="re-notif-list" style="max-height:170px;border-bottom:1px solid var(--ln)">${opsCrit.map(a => {
          const title = isDe() ? (a.titleDe || a.titlePl) : a.titlePl;
          const body = isDe() ? (a.descDe || a.descPl) : a.descPl;
          return `<button type="button" class="re-notif-item is-critical" data-ops-notif-open="1">
            <div class="re-notif-title">
              <span>${esc(title)}</span>
              <span class="re-st"><i class="re-dot critical"></i>${a.progressText ? esc(a.progressText) : tr('Pilne', 'Eilig')}</span>
            </div>
            <div class="re-notif-body">${esc(body)}</div>
          </button>`;
        }).join('')}</div>`
      : '';
    const listHtml = alerts.length
      ? alerts.map(a => {
          const title = isDe() ? a.titleDe : a.titlePl;
          const body = isDe() ? a.bodyDe : a.bodyPl;
          const cls = a.isSpike && !['critical', 'order_now'].includes(a.status) ? 'is-hype' : `is-${a.status}`;
          return `<button type="button" class="re-notif-item ${cls}" data-re-notif-sku="${esc(a.sku)}">
            <div class="re-notif-title">
              <span>${esc(title)}</span>
              <span class="re-st"><i class="re-dot ${esc(a.status)}"></i>${a.suggestedQty > 0 ? `+${a.suggestedQty} ${tr('szt.', 'Stk.')}` : `${a.daysOfCover} d`}</span>
            </div>
            <div class="re-notif-body">${esc(body)}</div>
          </button>`;
        }).join('')
      : `<div class="re-notif-empty">${tr('Brak pilnych alertów domawiania. Wolnorotujące produkty z bezpiecznym zapasem nie generują powiadomień.', 'Keine dringenden Nachbestell-Alarme. Langsamdreher mit sicherem Bestand erzeugen keine Hinweise.')}</div>`;

    pop.innerHTML = `${opsSectionHtml}
      <div class="re-notif-hd">
        <h4>${tr('Powiadomienia o domawianiu', 'Nachbestell-Hinweise')} (${alerts.length})</h4>
        <button type="button" class="btn ghost" data-re-notif-open="1" style="padding:4px 9px;font-size:11.5px">${tr('Otwórz Domawianie', 'Nachbestellung')}</button>
      </div>
      <div class="re-notif-list">${listHtml}</div>`;

    pop.querySelectorAll('[data-ops-notif-open]').forEach(btn => {
      btn.addEventListener('click', () => {
        toggleNotif(false);
        callGo('ops');
      });
    });

    pop.querySelector('[data-re-notif-open]')?.addEventListener('click', () => {
      toggleNotif(false);
      callGo('reorder');
    });
    pop.querySelectorAll('[data-re-notif-sku]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sku = btn.getAttribute('data-re-notif-sku');
        toggleNotif(false);
        openAnalysis(sku);
      });
    });
  }

  function toggleNotif(forceState) {
    const pop = document.getElementById('re-notif-pop');
    if (!pop) return;
    STATE.notifOpen = typeof forceState === 'boolean' ? forceState : !STATE.notifOpen;
    pop.classList.toggle('open', STATE.notifOpen);
    if (STATE.notifOpen) renderNotifPopover();
  }

  function bindNotifBellOnce() {
    const btn = document.getElementById('top-notif');
    if (!btn || btn.dataset.reBound === '1') return;
    btn.dataset.reBound = '1';
    btn.addEventListener('click', e => {
      e.stopPropagation();
      toggleNotif();
    });
    document.addEventListener('click', e => {
      if (!STATE.notifOpen) return;
      const pop = document.getElementById('re-notif-pop');
      const bell = document.getElementById('top-notif');
      if (pop && !pop.contains(e.target) && bell && !bell.contains(e.target)) {
        toggleNotif(false);
      }
    });
  }

  async function syncNow(opts = {}) {
    if (STATE.loading && !opts.force) return STATE.data;
    STATE.loading = true;
    try {
      const products = collectLiveProductsPayload();
      const purchaseOrders = collectLivePOsPayload();
      const res = await fetch('/api/reorder/recalculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          products: products.length ? products : undefined,
          purchaseOrders
        })
      });
      if (res.ok) {
        const d = await res.json();
        if (d?.ok) {
          STATE.data = visibleReorder(d);
          if (!STATE.seasonDraft) {
            STATE.seasonDraft = JSON.parse(JSON.stringify(d.seasonalPeaks || []));
          }
          if (!d.items.some(x => x.sku === STATE.selectedSku)) {
            STATE.selectedSku = d.items.find(x => x.sku === 'SKU-1025')?.sku || d.items[0]?.sku || '';
          }
          updateSidebarAndBell();
          rerenderIfActive(opts.preserveFocus !== false);
        }
      }
    } catch {
      // Cichy fallback offline
    } finally {
      STATE.loading = false;
    }
    return STATE.data;
  }

  function rerenderIfActive(preserveFocus = true) {
    const curView = getCurView();
    if (curView === 'reorder') {
      const box = document.getElementById('v-reorder');
      if (box && (!preserveFocus || !box.contains(document.activeElement) || document.activeElement?.tagName === 'BUTTON')) {
        render(box);
      }
    } else if (curView === 'stock') {
      const box = document.getElementById('v-stock');
      if (box && (!preserveFocus || !box.contains(document.activeElement))) {
        callRender();
      }
    }
  }

  function visibleReorder(data){
    if(data) for(const key of ['items','alerts']) if(Array.isArray(data[key]))
      data[key]=data[key].filter(p=>!wmsHiddenSample(p));
    return data;
  }
  async function init() {
    bindNotifBellOnce();
    try {
      const r = await fetch('/api/reorder/state');
      if (r.ok) {
        const d = await r.json();
        if (d?.ok) {
          STATE.data = visibleReorder(d);
          STATE.seasonDraft = JSON.parse(JSON.stringify(d.seasonalPeaks || []));
          updateSidebarAndBell();
        }
      }
    } catch {
      // ignore
    }
    await syncNow({ force: true, preserveFocus: true });
    if (!STATE.pollTimer) {
      STATE.pollTimer = setInterval(() => {
        if (!document.hidden) syncNow({ preserveFocus: true });
      }, 60000);
    }
  }

  function openAnalysis(sku) {
    if (sku) STATE.selectedSku = String(sku).toUpperCase();
    STATE.tab = 'analysis';
    if (typeof go === 'function' || typeof global.go === 'function') {
      callGo('reorder');
    } else {
      const box = document.getElementById('v-reorder');
      if (box) render(box);
    }
  }

  function openTab(tabName) {
    if (['today', 'analysis', 'seasonality', 'settings'].includes(tabName)) {
      STATE.tab = tabName;
    }
    callGo('reorder');
  }

  /* ==================== 1-klik Utworzenie PO w wmsInboundState.purchaseOrders ==================== */
  async function createPurchaseOrderForItems(supplierName, itemsList, btnKey) {
    const valid = (itemsList || []).filter(x => x.qty > 0);
    if (!valid.length) {
      callToast(tr('Wybierz ilość większą od 0.', 'Menge größer als 0 wählen.'));
      return null;
    }
    const inboundSt = getInboundState();
    if (!inboundSt || (typeof wmsInboundNextId !== 'function' && typeof global.wmsInboundNextId !== 'function')) {
      callToast(tr('Moduł Przyjęć nie jest jeszcze gotowy.', 'Wareneingangsmodul nicht bereit.'));
      return null;
    }
    const maxEta = valid.reduce((best, x) => {
      const dt = x.etaAvgDate || x.etaP90Date || '';
      return dt && dt > best ? dt : best;
    }, valid[0].etaAvgDate || valid[0].etaP90Date || '');
    const skuMap = getBySku();
    const po = {
      id: callNextId('po', 'PO'),
      supplier: supplierName || valid[0].supplierName || 'Dostawca',
      supplierNo: 'AUTO-REORDER',
      asn: '',
      supplierSscc: '',
      deliveryId: '',
      expectedDate: maxEta || new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10),
      time: '09:00',
      dock: 1,
      status: 'draft',
      createdAt: new Date().toISOString(),
      source: 'smart_reorder',
      lines: valid.map(x => {
        const prod = skuMap[x.sku];
        return {
          sku: x.sku,
          qty: Math.max(1, Math.round(Number(x.qty) || 1)),
          cost: Number(x.cost || prod?.cost || 0) || null,
          hasBarcode: true,
          ean: prod?.eans?.[0]?.code || '',
          supplierCode: prod?.supplierCode || '',
          lot: '',
          expiry: ''
        };
      })
    };
    inboundSt.purchaseOrders.unshift(po);
    callInboundSave();
    callLog('Zakupy', `Inteligentne Domawianie: utworzono ${po.id} dla ${po.supplier} (${po.lines.length} poz., łącznie ${valid.reduce((a, b) => a + b.qty, 0)} szt.)`);
    if (btnKey) {
      STATE.donePoButtons.add(btnKey);
      setTimeout(() => STATE.donePoButtons.delete(btnKey), 4500);
    }
    callToast(tr(
      `Utworzono zamówienie zakupu ${po.id} (${po.supplier}) — stan zabezpieczony w drodze.`,
      `Bestellung ${po.id} (${po.supplier}) erstellt — Ware unterwegs.`
    ));
    await syncNow({ force: true, preserveFocus: false });
    return po;
  }

  /* ==================== Wykres schodkowy SVG (14 / 30 dni dzień po dniu) ==================== */
  function buildStepChartSvg(item, daysCount) {
    const curr = (item.chart?.current || []).slice(0, daysCount + 1);
    const withOrd = (item.chart?.withOrder || []).slice(0, daysCount + 1);
    if (!curr.length) return '';

    const W = 680;
    const H = 250;
    const padL = 44;
    const padR = 18;
    const padT = 22;
    const padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const maxVal = Math.max(
      10,
      item.freeStock || 0,
      ...curr.map(d => d.stockEnd),
      ...withOrd.map(d => d.stockEnd)
    );
    const yMax = Math.ceil(maxVal * 1.15);
    const xAt = i => padL + (i / Math.max(1, curr.length - 1)) * plotW;
    const yAt = v => padT + plotH - (Math.max(0, v) / yMax) * plotH;

    // Budowa ścieżki schodkowej (step-after)
    const buildStepPath = arr => {
      if (!arr.length) return '';
      let d = `M ${xAt(0).toFixed(1)} ${yAt(arr[0].stockEnd).toFixed(1)}`;
      for (let i = 1; i < arr.length; i++) {
        const xPrev = xAt(i - 1);
        const xCur = xAt(i);
        const yPrev = yAt(arr[i - 1].stockEnd);
        const yCur = yAt(arr[i].stockEnd);
        d += ` L ${xCur.toFixed(1)} ${yPrev.toFixed(1)} L ${xCur.toFixed(1)} ${yCur.toFixed(1)}`;
        void xPrev;
      }
      return d;
    };

    const currPath = buildStepPath(curr);
    const ordPath = item.suggestedQty > 0 ? buildStepPath(withOrd) : '';

    // Siatka pozioma
    const yTicks = 4;
    let gridHtml = '';
    for (let t = 0; t <= yTicks; t++) {
      const val = Math.round((yMax / yTicks) * t);
      const y = yAt(val).toFixed(1);
      gridHtml += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="var(--ln)" stroke-width="1"/>`;
      gridHtml += `<text x="${padL - 8}" y="${+y + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${val}</text>`;
    }

    // Podświetlenie poniedziałków na osi X (mocny pik popytu)
    const stepX = plotW / Math.max(1, curr.length - 1);
    let dowHtml = '';
    const labelEvery = daysCount > 16 ? 2 : 1;
    curr.forEach((pt, idx) => {
      const x = xAt(idx);
      if (pt.dow === 1 && idx > 0) {
        dowHtml += `<rect x="${(x - stepX * 0.45).toFixed(1)}" y="${padT}" width="${(stepX * 0.9).toFixed(1)}" height="${plotH}" fill="var(--ac)" opacity="0.06"/>`;
      }
      if (idx % labelEvery === 0 || idx === curr.length - 1) {
        const dowLbl = isDe() ? pt.dowDe : pt.dowPl;
        const isMon = pt.dow === 1;
        dowHtml += `<text x="${x.toFixed(1)}" y="${H - 22}" text-anchor="middle" font-size="10.5" font-weight="${isMon ? '700' : '500'}" fill="${isMon ? 'var(--ac)' : 'var(--mut)'}">${esc(dowLbl)}</text>`;
        dowHtml += `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="var(--mut)">${esc(pt.label)}</text>`;
      }
    });

    // Pionowa linia: Brak towaru
    let markersHtml = '';
    const soDay = item.chart?.stockoutDay;
    if (soDay != null && soDay <= daysCount) {
      const sx = xAt(soDay).toFixed(1);
      markersHtml += `<line x1="${sx}" x2="${sx}" y1="${padT}" y2="${padT + plotH}" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="5 4"/>`;
      markersHtml += `<rect x="${Math.min(W - padR - 118, Math.max(padL, +sx - 56)).toFixed(1)}" y="${padT - 18}" width="116" height="17" rx="4" fill="#dc2626"/>`;
      markersHtml += `<text x="${Math.min(W - padR - 60, Math.max(padL + 58, +sx + 2)).toFixed(1)}" y="${padT - 6}" text-anchor="middle" font-size="10" font-weight="700" fill="#ffffff">${tr('Brak', 'Leer')}: ${esc(fmtShort(item.stockoutDate))}</text>`;
    }

    // Pionowa linia: Dojazd P90 przy zamówieniu dziś
    const etaDay = item.chart?.etaP90Day;
    if (etaDay != null && etaDay <= daysCount && item.suggestedQty > 0) {
      const ex = xAt(etaDay).toFixed(1);
      markersHtml += `<line x1="${ex}" x2="${ex}" y1="${padT}" y2="${padT + plotH}" stroke="#10b981" stroke-width="1.8" stroke-dasharray="4 3"/>`;
      markersHtml += `<rect x="${Math.min(W - padR - 126, Math.max(padL, +ex - 62)).toFixed(1)}" y="${padT + 4}" width="124" height="17" rx="4" fill="#059669"/>`;
      markersHtml += `<text x="${Math.min(W - padR - 64, Math.max(padL + 62, +ex)).toFixed(1)}" y="${padT + 16}" text-anchor="middle" font-size="10" font-weight="700" fill="#ffffff">${tr('Dojazd P90', 'Ankunft P90')}: ${esc(fmtShort(item.etaP90Date))}</text>`;
    }

    // Interaktywne punkty hover
    const hitAreas = curr.map((pt, idx) => {
      const x = xAt(idx);
      const y = yAt(pt.stockEnd);
      const yOrd = withOrd[idx] ? yAt(withOrd[idx].stockEnd) : y;
      return `<g class="re-pt" data-day="${idx}">
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="${item.requiresRedAlert ? '#dc2626' : '#2563eb'}"/>
        ${item.suggestedQty > 0 ? `<circle cx="${x.toFixed(1)}" cy="${yOrd.toFixed(1)}" r="2.8" fill="#10b981"/>` : ''}
        <rect x="${(x - stepX / 2).toFixed(1)}" y="${padT}" width="${Math.max(12, stepX).toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:crosshair"/>
      </g>`;
    }).join('');

    return `<svg class="re-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(tr('Wykres zejścia zapasu dzień po dniu', 'Bestandsverlauf Tag für Tag'))}">
      ${gridHtml}
      ${dowHtml}
      ${ordPath ? `<path d="${ordPath}" fill="none" stroke="#10b981" stroke-width="2.4" stroke-linejoin="round"/>` : ''}
      <path d="${currPath}" fill="none" stroke="${item.requiresRedAlert ? '#dc2626' : '#2563eb'}" stroke-width="2.6" stroke-linejoin="round"/>
      ${markersHtml}
      ${hitAreas}
    </svg>`;
  }

  /* ==================== Tab 1: Do zamówienia dziś ==================== */
  function renderTodayTab(data) {
    const k = data.kpis;
    const allItems = data.items || [];
    const filtered = allItems.filter(it => {
      if (STATE.filter === 'action') return it.status === 'critical' || it.status === 'order_now' || it.isSpike;
      if (STATE.filter === 'order_now') return it.status === 'critical' || it.status === 'order_now';
      if (STATE.filter === 'order_soon') return it.status === 'order_soon';
      if (STATE.filter === 'hype') return it.isSpike;
      if (STATE.filter === 'in_transit') return it.status === 'in_transit';
      return true;
    });

    const filterPills = [
      ['action', tr('Wymaga akcji', 'Handlungsbedarf'), allItems.filter(x => x.requiresRedAlert || x.isSpike).length],
      ['order_now', tr('Zamów dziś', 'Heute bestellen'), k.urgentCount],
      ['order_soon', tr('Wkrótce (2–4 dni)', 'Bald (2–4 Tage)'), k.orderSoonCount],
      ['hype', tr('Wykryty Hype', 'Hype erkannt'), k.hypeCount],
      ['in_transit', tr('W drodze', 'Unterwegs'), k.inTransitCount],
      ['all', tr('Wszystkie (w tym bezpieczne)', 'Alle (inkl. sicher)'), k.totalProducts]
    ];

    const renderSkuRow = it => {
      const qtyVal = STATE.customQty[it.sku] != null ? STATE.customQty[it.sku] : it.suggestedQty;
      const riskLbl = it.overstockRiskLevel === 'low'
        ? tr(`Niskie: ${it.daysToClearIfHypeEnds} dni`, `Niedrig: ${it.daysToClearIfHypeEnds} T.`)
        : it.overstockRiskLevel === 'medium'
          ? tr(`Umiarkowane: ${it.daysToClearIfHypeEnds} dni`, `Mittel: ${it.daysToClearIfHypeEnds} T.`)
          : tr(`Wysokie: ${it.daysToClearIfHypeEnds} dni`, `Hoch: ${it.daysToClearIfHypeEnds} T.`);
      const btnKey = `sku:${it.sku}`;
      const isDone = STATE.donePoButtons.has(btnKey);
      return `<tr class="${it.requiresRedAlert ? 'stock-row-reorder' : ''}">
        <td>
          <div style="font-weight:700">${esc(it.name)}</div>
          <div class="muted" style="font-size:11.5px">
            ${esc(it.sku)} · ${esc(it.cat)} · ABC ${esc(it.abc)}
            ${it.isSpike ? ` <span class="re-hype-tag">Hype ×${it.spikeRatio}</span>` : ''}
          </div>
        </td>
        <td style="white-space:nowrap">
          <b>${it.freeStock}</b> ${tr('szt.', 'Stk.')}
          ${it.onOrderPO > 0 ? `<div style="font-size:11.5px;color:var(--ac);font-weight:600">+${it.onOrderPO} ${tr('w drodze', 'unterwegs')}</div>` : ''}
        </td>
        <td style="white-space:nowrap;font-size:12.2px">
          <b>${it.dEff}</b>/${tr('dz.', 'T.')}
          <div class="muted" style="font-size:11px">${tr('3d', '3T')}: ${it.dShort} · ${tr('Pon', 'Mo')}: ${it.mondayPeak}</div>
        </td>
        <td style="white-space:nowrap">
          <div class="re-st"><i class="re-dot ${esc(it.status)}"></i>${it.daysOfCover >= 180 ? '>180' : it.daysOfCover} ${tr('dni', 'T.')}</div>
          <div class="muted" style="font-size:11px">${it.stockoutDate ? `${tr('do', 'bis')} ${fmtShort(it.stockoutDate)}` : statusLabel(it.status)}</div>
        </td>
        <td style="white-space:nowrap;font-weight:600">
          ${it.requiresRedAlert ? `<span style="color:var(--rd)">${tr('Dziś', 'Heute')}</span>` : (it.status === 'order_soon' ? fmtShort(it.orderByDate) : '—')}
          <div class="muted" style="font-size:11px">ETA ${fmtShort(it.etaP90Date)}</div>
        </td>
        <td style="white-space:nowrap">
          ${it.status === 'overstock'
            ? `<span class="muted" style="font-size:12px">${tr('Wstrzymaj', 'Pausieren')}</span>`
            : `<input type="number" min="0" step="${it.casePack}" class="re-qty-input" data-re-qty="${esc(it.sku)}" value="${qtyVal}" aria-label="${esc(tr('Sugerowana ilość', 'Vorgeschlagene Menge'))}">
               <div class="muted" style="font-size:10.5px">${tr('karton', 'Karton')} ${it.casePack} · MOQ ${it.moq}</div>`}
        </td>
        <td>
          <span class="re-risk-pill ${esc(it.overstockRiskLevel)}">${esc(riskLbl)}</span>
          ${it.overstockCapApplied ? `<div class="muted" style="font-size:10.5px;margin-top:2px">${tr('Limit Hype', 'Hype-Limit')} (${tr('zamiast', 'statt')} ${it.naiveHypeOrderQty})</div>` : ''}
        </td>
        <td style="white-space:nowrap">
          <div class="row-acts">
            <button type="button" class="btn ghost row-btn" data-re-analyze="${esc(it.sku)}">${tr('Analiza', 'Analyse')}</button>
            ${qtyVal > 0 && it.status !== 'overstock'
              ? `<button type="button" class="btn dark row-btn ${isDone ? 're-btn-done' : ''}" data-re-po-sku="${esc(it.sku)}">${isDone ? svgCheck() + ' ' + tr('Utworzono PO', 'PO erstellt') : tr('Utwórz PO', 'PO erstellen')}</button>`
              : ''}
          </div>
        </td>
      </tr>`;
    };

    let bodyHtml = '';
    if (!filtered.length) {
      bodyHtml = `<div class="re-card" style="text-align:center;padding:28px;color:var(--mut)">${tr('Brak produktów pasujących do wybranego filtra.', 'Keine Artikel für diesen Filter gefunden.')}</div>`;
    } else if (STATE.viewMode === 'supplier') {
      const bySup = new Map();
      for (const it of filtered) {
        const key = `${it.supplierName}||${it.country}`;
        if (!bySup.has(key)) bySup.set(key, { supplierName: it.supplierName, country: it.country, ltAvg: it.leadTimeAvgDays, ltP90: it.leadTimeP90Days, rows: [] });
        bySup.get(key).rows.push(it);
      }
      bodyHtml = [...bySup.values()].map(grp => {
        const supKey = `sup:${grp.supplierName}`;
        const isDone = STATE.donePoButtons.has(supKey);
        const totalUnits = grp.rows.reduce((a, x) => a + (STATE.customQty[x.sku] != null ? Number(STATE.customQty[x.sku]) : x.suggestedQty), 0);
        const totalVal = grp.rows.reduce((a, x) => a + (STATE.customQty[x.sku] != null ? Number(STATE.customQty[x.sku]) : x.suggestedQty) * x.cost, 0);
        return `<section class="re-sup-card">
          <div class="re-sup-hd">
            <div class="re-sup-info">
              <h3>${esc(grp.supplierName)}</h3>
              <span class="re-cc-tag">${esc(grp.country)}</span>
              <span class="muted" style="font-size:12px">${tr('Dostawa', 'Lieferzeit')}: ${grp.ltAvg}–${grp.ltP90} ${tr('dni rob.', 'Werktage')} · ${grp.rows.length} SKU</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              ${totalUnits > 0 ? `<span style="font-size:12.5px;color:var(--mut)">${tr('Suma', 'Summe')}: <b style="color:var(--ink)">${totalUnits} ${tr('szt.', 'Stk.')}</b> (${fmtMoney(totalVal)})</span>` : ''}
              ${totalUnits > 0
                ? `<button type="button" class="btn dark ${isDone ? 're-btn-done' : ''}" data-re-po-sup="${esc(grp.supplierName)}">${isDone ? svgCheck() + ' ' + tr('Utworzono PO', 'PO erstellt') : tr('Utwórz zamówienie zakupu (PO)', 'Bestellung (PO) erstellen')}</button>`
                : ''}
            </div>
          </div>
          <div class="tw"><table>
            <thead><tr>
              <th>${tr('Produkt', 'Artikel')}</th>
              <th>${tr('Stan wolny / PO', 'Frei / PO')}</th>
              <th>${tr('Tempo', 'Tempo')}</th>
              <th>${tr('Pokrycie', 'Reichweite')}</th>
              <th>${tr('Zamów do', 'Bestellen bis')}</th>
              <th>${tr('Sugerowana ilość', 'Bestellmenge')}</th>
              <th>${tr('Ryzyko nadwyżki', 'Überbestandsrisiko')}</th>
              <th></th>
            </tr></thead>
            <tbody>${grp.rows.map(renderSkuRow).join('')}</tbody>
          </table></div>
        </section>`;
      }).join('');
    } else {
      bodyHtml = `<section class="re-sup-card"><div class="tw"><table>
        <thead><tr>
          <th>${tr('Produkt', 'Artikel')}</th>
          <th>${tr('Stan wolny / PO', 'Frei / PO')}</th>
          <th>${tr('Tempo', 'Tempo')}</th>
          <th>${tr('Pokrycie', 'Reichweite')}</th>
          <th>${tr('Zamów do', 'Bestellen bis')}</th>
          <th>${tr('Sugerowana ilość', 'Bestellmenge')}</th>
          <th>${tr('Ryzyko nadwyżki', 'Überbestandsrisiko')}</th>
          <th></th>
        </tr></thead>
        <tbody>${filtered.map(renderSkuRow).join('')}</tbody>
      </table></div></section>`;
    }

    return `
      <div class="re-kpis">
        <div class="re-kpi">
          <div class="re-kpi-lbl">${tr('Zamów dziś (pilne)', 'Heute bestellen (dringend)')}</div>
          <div class="re-kpi-val is-red">${k.urgentCount}</div>
          <div class="re-kpi-sub">${k.criticalCount} ${tr('krytycznych', 'kritisch')} · ${k.orderNowCount} ${tr('w oknie dostawy', 'im Lieferfenster')}</div>
        </div>
        <div class="re-kpi">
          <div class="re-kpi-lbl">${tr('Wykryty Hype (skoki)', 'Hype erkannt (Sprünge)')}</div>
          <div class="re-kpi-val is-amber">${k.hypeCount}</div>
          <div class="re-kpi-sub">${tr('Zabezpieczone limitem nadwyżki', 'Mit Überbestands-Limit geschützt')}</div>
        </div>
        <div class="re-kpi">
          <div class="re-kpi-lbl">${tr('W drodze (otwarte PO)', 'Unterwegs (offene PO)')}</div>
          <div class="re-kpi-val is-blue">${k.inTransitCount}</div>
          <div class="re-kpi-sub">${k.okCount} ${tr('bezpiecznych bez alarmu', 'sicher ohne Alarm')}</div>
        </div>
        <div class="re-kpi">
          <div class="re-kpi-lbl">${tr('Wartość sugerowanych zakupów', 'Wert vorgeschlagener Einkäufe')}</div>
          <div class="re-kpi-val">${fmtMoney(k.suggestedPurchaseValuePln)}</div>
          <div class="re-kpi-sub">${tr('Tylko pozycje wymagające zakupu', 'Nur Positionen mit Bedarf')}</div>
        </div>
      </div>

      <div class="re-filters">
        <div class="re-pills">
          ${filterPills.map(([id, lbl, count]) => `<button type="button" class="fpill ${STATE.filter === id ? 'on' : ''}" data-re-filter="${id}">${esc(lbl)} <em>${count}</em></button>`).join('')}
        </div>
        <div class="re-trend-seg">
          <button type="button" class="${STATE.viewMode === 'supplier' ? 'on' : ''}" data-re-vmode="supplier">${tr('Wg dostawcy', 'Nach Lieferant')}</button>
          <button type="button" class="${STATE.viewMode === 'list' ? 'on' : ''}" data-re-vmode="list">${tr('Lista', 'Liste')}</button>
        </div>
      </div>

      ${bodyHtml}
    `;
  }

  /* ==================== Tab 2: Analiza i wykres zejścia ==================== */
  function renderAnalysisTab(data) {
    const items = data.items || [];
    const item = items.find(x => x.sku === STATE.selectedSku) || items.find(x => x.sku === 'SKU-1025') || items[0];
    if (!item) return '';
    const lego = items.find(x => x.sku === 'SKU-1025');
    const slow = items.find(x => x.sku === 'SKU-1026');
    const dowLabels = isDe() ? DOW_LABELS_DE : DOW_LABELS_PL;

    const riskTextPl = item.overstockRiskLevel === 'low'
      ? `Jeśli popyt wróci jutro do zwykłej normy (${item.dLong} szt./dz.), ta partia zejdzie w ${item.daysToClearIfHypeEnds} dni — ryzyko nadwyżki jest niskie.`
      : item.overstockRiskLevel === 'medium'
        ? `Jeśli popyt wróci jutro do normy (${item.dLong} szt./dz.), partia zejdzie w ${item.daysToClearIfHypeEnds} dni — ryzyko umiarkowane.`
        : `Uwaga: jeśli popyt wróci do normy (${item.dLong} szt./dz.), zapas będzie schodził ${item.daysToClearIfHypeEnds} dni — wysokie ryzyko zamrożenia kapitału.`;
    const riskTextDe = item.overstockRiskLevel === 'low'
      ? `Fällt die Nachfrage morgen auf den Normalwert (${item.dLong} Stk./T.), ist der Bestand in ${item.daysToClearIfHypeEnds} Tagen abverkauft — niedriges Risiko.`
      : item.overstockRiskLevel === 'medium'
        ? `Bei Rückkehr zur Normalnachfrage (${item.dLong} Stk./T.) dauert der Abverkauf ${item.daysToClearIfHypeEnds} Tage — mittleres Risiko.`
        : `Achtung: Bei Normalnachfrage (${item.dLong} Stk./T.) liegt der Bestand ${item.daysToClearIfHypeEnds} Tage — hohes Kapitalbindungsrisiko.`;

    const btnKey = `an:${item.sku}`;
    const isDone = STATE.donePoButtons.has(btnKey);

    return `
      <div class="re-showcase-bar">
        <label style="font-size:12.5px;font-weight:600;color:var(--mut)">${tr('Analizowany produkt:', 'Analysierter Artikel:')}</label>
        <select id="re-an-select" aria-label="${esc(tr('Wybierz produkt do analizy', 'Artikel zur Analyse wählen'))}">
          ${items.map(x => `<option value="${esc(x.sku)}" ${x.sku === item.sku ? 'selected' : ''}>${esc(x.name)} (${esc(x.sku)} · ${x.freeStock} ${tr('szt.', 'Stk.')} · ${statusLabel(x.status)})</option>`).join('')}
        </select>
        ${lego ? `<button type="button" class="fpill ${item.sku === lego.sku ? 'on' : ''}" data-re-pick="${esc(lego.sku)}">${tr('Przykład 1: LEGO Kwiatki (18 szt. · DE · Zamów dziś)', 'Beispiel 1: LEGO Blumen (18 Stk. · DE · Heute bestellen)')}</button>` : ''}
        ${slow ? `<button type="button" class="fpill ${item.sku === slow.sku ? 'on' : ''}" data-re-pick="${esc(slow.sku)}">${tr('Przykład 2: Wolnorotujący (10 szt. · PL · OK bez alarmu)', 'Beispiel 2: Langsamdreher (10 Stk. · PL · OK ohne Alarm)')}</button>` : ''}
      </div>

      <div class="re-an-grid">
        <div class="re-card">
          <div class="re-card-hd">
            <div>
              <h3>${esc(item.name)} <span class="muted" style="font-weight:500;font-size:12.5px">(${esc(item.sku)} · ${esc(item.supplierName)}, ${esc(item.country)})</span></h3>
              <div style="margin-top:4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="re-st"><i class="re-dot ${esc(item.status)}"></i>${esc(statusLabel(item.status))}</span>
                ${item.isSpike ? `<span class="re-hype-tag">${tr('Wykryty Hype', 'Hype erkannt')} ×${item.spikeRatio}</span>` : ''}
                <span class="muted" style="font-size:12px">${esc(isDe() ? item.actionHintDe : item.actionHintPl)}</span>
              </div>
            </div>
            <div class="re-trend-seg">
              <button type="button" class="${STATE.chartDays === 14 ? 'on' : ''}" data-re-days="14">14 ${tr('dni', 'Tage')}</button>
              <button type="button" class="${STATE.chartDays === 30 ? 'on' : ''}" data-re-days="30">30 ${tr('dni', 'Tage')}</button>
            </div>
          </div>

          <div class="re-chart-wrap" id="re-chart-wrap">
            ${buildStepChartSvg(item, STATE.chartDays)}
          </div>
          <div class="re-chart-legend">
            <span class="re-leg-item"><i class="re-leg-line" style="background:${item.requiresRedAlert ? '#dc2626' : '#2563eb'}"></i>${tr('Obecny stan (zejście bez nowego PO)', 'Aktueller Bestand (ohne neue PO)')}</span>
            ${item.suggestedQty > 0 ? `<span class="re-leg-item"><i class="re-leg-line" style="background:#10b981"></i>${tr(`Z zamówieniem +${item.suggestedQty} szt. (dojazd ${fmtShort(item.etaP90Date)})`, `Mit Bestellung +${item.suggestedQty} Stk. (Ankunft ${fmtShort(item.etaP90Date)})`)}</span>` : ''}
            <span class="re-leg-item" style="color:#dc2626"><i class="re-leg-line dashed"></i>${tr('Data braku towaru', 'Fehlbestandsdatum')}</span>
            <span class="re-leg-item" style="color:#059669"><i class="re-leg-line dashed"></i>${tr('Dojazd pesymistyczny P90', 'P90-Liefertermin')}</span>
          </div>
          <div class="re-chart-tip" id="re-chart-tip">
            <span>${tr('Najedź na dowolny dzień na wykresie, aby zobaczyć dokładną sprzedaż i stan końcowy (poniedziałki są wyróżnione niebieskim pasem).', 'Bewege die Maus über einen Tag im Diagramm für genaue Abverkaufs- und Bestandszahlen (Montage sind blau hervorgehoben).')}</span>
          </div>

          <div class="re-sim-box">
            <h4>${tr('Symulator: Co jeśli pojawi się nagły Hype?', 'Simulator: Was passiert bei plötzlichem Hype?')}</h4>
            <div class="muted" style="font-size:12px">
              ${tr('Sprawdź na żywo, jak silnik wykrywa nagły skok sprzedaży i chroni magazyn przed zamówieniem 60+ sztuk martwego zapasu (Overstock Cap).', 'Teste live, wie die Engine einen plötzlichen Nachfragesprung erkennt und vor 60+ Stück Überbestand schützt (Overstock Cap).')}
            </div>
            <div class="re-sim-row">
              <button type="button" class="btn dark" id="re-sim-hype-btn">${tr('Zasymuluj nagły Hype (+5 / +4 / +3 szt.)', 'Plötzlichen Hype simulieren (+5 / +4 / +3 Stk.)')}</button>
              ${item.simulatedHype?.active ? `<button type="button" class="btn ghost" id="re-sim-reset-btn">${tr('Resetuj symulację Hype', 'Hype-Simulation zurücksetzen')}</button>` : ''}
            </div>
          </div>
        </div>

        <div class="re-card">
          <div class="re-card-hd">
            <h3>${tr('Dlaczego tyle sztuk?', 'Warum genau diese Menge?')}</h3>
            ${item.suggestedQty > 0
              ? `<button type="button" class="btn dark ${isDone ? 're-btn-done' : ''}" data-re-po-sku="${esc(item.sku)}" data-re-po-key="${esc(btnKey)}">${isDone ? svgCheck() + ' ' + tr('Utworzono PO', 'PO erstellt') : `${tr('Utwórz PO', 'PO erstellen')} (+${item.suggestedQty})`}</button>`
              : ''}
          </div>

          <div class="re-math-list">
            <div class="re-math-row">
              <div>
                <b>${tr('Stan wolny + W drodze (PO)', 'Freier Bestand + Unterwegs (PO)')}</b>
                <small>${tr(`Fizycznie ${item.qty} szt. minus ${item.reserved} rezerwacji, otwarte PO: ${item.onOrderPO} szt.`, `Physisch ${item.qty} Stk. minus ${item.reserved} reserviert, offene PO: ${item.onOrderPO} Stk.`)}</small>
              </div>
              <b>${item.netPosition} ${tr('szt.', 'Stk.')}</b>
            </div>
            <div class="re-math-row">
              <div>
                <b>${tr(`Prognozowana sprzedaż (${item.horizonDaysCount} dni)`, `Prognostizierter Absatz (${item.horizonDaysCount} Tage)`)}</b>
                <small>${tr(`Tempo ${item.dEff} szt./dz. (Pon pik ${item.mondayPeak}/dz.)${item.seasonPeakInHorizon ? ` · Sezon: ${item.seasonPeakInHorizon} (×${item.maxSeasonMultInHorizon})` : ''}`, `Tempo ${item.dEff} Stk./T. (Mo-Peak ${item.mondayPeak}/T.)${item.seasonPeakInHorizon ? ` · Saison: ${item.seasonPeakInHorizon} (×${item.maxSeasonMultInHorizon})` : ''}`)}</small>
              </div>
              <b>${Math.ceil(item.demandInHorizon)} ${tr('szt.', 'Stk.')}</b>
            </div>
            <div class="re-math-row">
              <div>
                <b>${tr('Zapas bezpieczeństwa (bufor dostawy)', 'Sicherheitsbestand (Lieferpuffer)')}</b>
                <small>${tr(`Dostawa ${item.country}: śr. ${item.leadTimeAvgDays} dni rob., pesymistycznie ${item.leadTimeP90Days} dni rob. (klasa ABC ${item.abc})`, `Lieferung ${item.country}: Ø ${item.leadTimeAvgDays} WT, P90 ${item.leadTimeP90Days} WT (ABC ${item.abc})`)}</small>
              </div>
              <b>+${item.safetyStock} ${tr('szt.', 'Stk.')}</b>
            </div>
            ${item.isSpike ? `
              <div class="re-math-row">
                <div>
                  <b>${tr('Wykryty Hype i tłumienie skoku', 'Hype-Erkennung & Dämpfung')}</b>
                  <small>${tr(`Ostatnie dni: ${item.dShort}/dz. wobec bazy ${item.dLong}/dz. (×${item.spikeRatio}), tłumienie ${Math.round(item.damp * 100)}%`, `Letzte Tage: ${item.dShort}/T. vs. Basis ${item.dLong}/T. (×${item.spikeRatio}), Dämpfung ${Math.round(item.damp * 100)}%`)}</small>
                </div>
                <span class="re-hype-tag">×${item.spikeRatio}</span>
              </div>` : ''}
            <div class="re-math-row is-total">
              <div>
                <b>${tr('Rekomendowane zamówienie', 'Empfohlene Bestellmenge')}</b>
                <small>${tr(`Zaokrąglone do kartonu ${item.casePack} szt. (MOQ ${item.moq}) · Wartość ${fmtMoney(item.suggestedValuePln)}`, `Gerundet auf Karton ${item.casePack} Stk. (MOQ ${item.moq}) · Wert ${fmtMoney(item.suggestedValuePln)}`)}</small>
              </div>
              <b style="font-size:16px">${item.suggestedQty} ${tr('szt.', 'Stk.')}</b>
            </div>
          </div>

          <div style="margin-top:12px">
            <div style="font-size:12px;font-weight:600;color:var(--mut);margin-bottom:6px">${tr('Tryb reakcji na skoki popytu (Hype):', 'Reaktionsmodus auf Nachfragesprünge (Hype):')}</div>
            <div class="re-trend-seg" id="re-trend-seg">
              <button type="button" class="${item.trendMode === 'damped' ? 'on' : ''}" data-re-trend="damped">${tr('Tłum skok (bezpiecznie)', 'Sprung dämpfen (sicher)')}</button>
              <button type="button" class="${item.trendMode === 'permanent' ? 'on' : ''}" data-re-trend="permanent">${tr('Trwały trend', 'Dauerhafter Trend')}</button>
              <button type="button" class="${item.trendMode === 'ignore_spike' ? 'on' : ''}" data-re-trend="ignore_spike">${tr('Ignoruj skok', 'Sprung ignorieren')}</button>
            </div>
          </div>

          <div class="re-risk-box ${item.overstockCapApplied ? 'is-cap' : ''}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
              <b>${tr('Balans ryzyka nadwyżki', 'Überbestands-Balance')}</b>
              <span class="re-risk-pill ${esc(item.overstockRiskLevel)}">${item.daysToClearIfHypeEnds} ${tr('dni', 'Tage')}</span>
            </div>
            <div>${esc(isDe() ? riskTextDe : riskTextPl)}</div>
            ${item.overstockCapApplied ? `<div style="margin-top:5px;font-weight:600">${tr(`Bezpiecznik Hype aktywny: ograniczono zamówienie z ${item.naiveHypeOrderQty} szt. do bezpiecznych ${item.suggestedQty} szt.`, `Hype-Schutz aktiv: Bestellung von ${item.naiveHypeOrderQty} Stk. auf sichere ${item.suggestedQty} Stk. begrenzt.`)}</div>` : ''}
          </div>
        </div>
      </div>

      <div class="re-card">
        <div class="re-card-hd">
          <h3>${tr('Profil zaopatrzeniowy produktu', 'Beschaffungsprofil des Artikels')}: ${esc(item.sku)}</h3>
          <button type="button" class="btn dark" id="re-save-profile-btn">${tr('Zapisz profil produktu', 'Artikelprofil speichern')}</button>
        </div>
        <div class="re-form-grid">
          <label class="re-field">${tr('Dostawca', 'Lieferant')}<input type="text" id="re-p-sup" value="${esc(item.supplierName)}"></label>
          <label class="re-field">${tr('Kraj', 'Land')}
            <select id="re-p-cc">
              ${['PL', 'DE', 'NL', 'CZ', 'CN'].map(cc => `<option value="${cc}" ${item.country === cc ? 'selected' : ''}>${cc}</option>`).join('')}
            </select>
          </label>
          <label class="re-field">${tr('Czas dostawy śr. (dni rob.)', 'Lieferzeit Ø (Werktage)')}<input type="number" step="0.5" min="1" max="60" id="re-p-ltavg" value="${item.leadTimeAvgDays}"></label>
          <label class="re-field">${tr('Czas dostawy P90 (dni rob.)', 'Lieferzeit P90 (Werktage)')}<input type="number" step="0.5" min="1" max="90" id="re-p-ltp90" value="${item.leadTimeP90Days}"></label>
          <label class="re-field">MOQ (${tr('min. zam.', 'Mindestmenge')})<input type="number" min="1" id="re-p-moq" value="${item.moq}"></label>
          <label class="re-field">${tr('Wielokrotność kartonu', 'Karton-Einheit')}<input type="number" min="1" id="re-p-pack" value="${item.casePack}"></label>
        </div>
        <div style="margin-top:12px">
          <div style="font-size:12px;color:var(--mut);font-weight:600">${tr('Profil dni tygodnia (wagi popytu, średnia = 1.00; np. mocny poniedziałek = 1.75):', 'Wochentagsprofil (Nachfragegewichte, Ø = 1.00; z. B. starker Montag = 1.75):')}</div>
          <div class="re-dow-grid">
            ${dowLabels.map((lbl, idx) => `<label class="re-dow-cell"><span>${esc(lbl)}</span><input type="number" step="0.05" min="0.1" max="3" data-re-dow="${idx}" value="${(item.dowWeight?.[idx] ?? 1).toFixed(2)}"></label>`).join('')}
          </div>
        </div>
      </div>
    `;
  }

  /* ==================== Tab 3: Kalendarz sezonowości ==================== */
  function renderSeasonalityTab(data) {
    const peaks = STATE.seasonDraft || data.seasonalPeaks || [];
    const leadAdvance = (data.settings?.reviewCycleDays || 14) + 5;
    return `
      <div class="re-card">
        <div class="re-card-hd">
          <div>
            <h3>${tr('Kalendarz pików sezonowych', 'Saisonkalender & Nachfragespitzen')}</h3>
            <div class="muted" style="font-size:12px;margin-top:3px">
              ${tr(`Silnik automatycznie podbija sugestie z wyprzedzeniem o czas dostawy P90 + cykl zakupu (ok. ${leadAdvance} dni przed pikiem) i wygasza je pod koniec okresu, żeby nie zostać ze stanem po świętach.`, `Die Engine erhöht Bestellvorschläge automatisch im Voraus (P90-Lieferzeit + Zyklus, ca. ${leadAdvance} Tage vorher) und dämpft sie zum Periodenende ab.`)}
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn ghost" id="re-add-peak-btn">+ ${tr('Dodaj pik sezonowy', 'Saisonspitze hinzufügen')}</button>
            <button type="button" class="btn dark" id="re-save-peaks-btn">${tr('Zapisz kalendarz', 'Kalender speichern')}</button>
          </div>
        </div>
        <div class="tw"><table>
          <thead><tr>
            <th>${tr('Aktywny', 'Aktiv')}</th>
            <th>${tr('Nazwa okresu', 'Zeitraum')}</th>
            <th>${tr('Kategorie', 'Kategorien')}</th>
            <th>${tr('Start (MM-DD)', 'Start (MM-TT)')}</th>
            <th>${tr('Koniec (MM-DD)', 'Ende (MM-TT)')}</th>
            <th>${tr('Mnożnik', 'Faktor')}</th>
            <th>${tr('Wygaszanie (dni)', 'Auslauf (Tage)')}</th>
            <th></th>
          </tr></thead>
          <tbody>
            ${peaks.map((pk, idx) => `<tr class="re-peak-row" data-peak-idx="${idx}">
              <td><input type="checkbox" data-pk-f="enabled" ${pk.enabled !== false ? 'checked' : ''}></td>
              <td><input type="text" data-pk-f="name" value="${esc(pk.name)}" style="min-width:170px"></td>
              <td><input type="text" data-pk-f="categories" value="${esc((pk.categories || []).join(', '))}" style="min-width:170px" title="${esc(ALL_CATEGORIES.join(', '))}"></td>
              <td><input type="text" data-pk-f="startMMDD" value="${esc(pk.startMMDD)}" style="width:76px" placeholder="12-01"></td>
              <td><input type="text" data-pk-f="endMMDD" value="${esc(pk.endMMDD)}" style="width:76px" placeholder="12-20"></td>
              <td><input type="number" step="0.1" min="1.0" max="3.0" data-pk-f="multiplier" value="${pk.multiplier}" style="width:70px"></td>
              <td><input type="number" step="1" min="0" max="10" data-pk-f="taperDays" value="${pk.taperDays ?? 2}" style="width:60px"></td>
              <td><button type="button" class="btn ghost row-btn" data-pk-del="${idx}">${tr('Usuń', 'Löschen')}</button></td>
            </tr>`).join('')}
          </tbody>
        </table></div>
      </div>
    `;
  }

  /* ==================== Tab 4: Ustawienia silnika i progi ryzyka ==================== */
  function renderSettingsTab(data) {
    const s = data.settings || {};
    const items = data.items || [];
    return `
      <div class="re-card">
        <div class="re-card-hd">
          <div>
            <h3>${tr('Globalne ustawienia silnika 24/7 i progi ryzyka', 'Globale Engine-Einstellungen 24/7 & Risikogrenzen')}</h3>
            <div class="muted" style="font-size:12px;margin-top:3px">
              ${tr('Ostatnie przeliczenie', 'Letzte Berechnung')}: <b>${esc(fmtTime(data.calculatedAt))}</b> · ${tr('Cyklów w sesji', 'Läufe')}: <b>${data.recalcCount || 1}</b>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn ghost" id="re-recalc-now-btn">${tr('Przelicz teraz', 'Jetzt neu berechnen')}</button>
            <button type="button" class="btn dark" id="re-save-settings-btn">${tr('Zapisz ustawienia silnika', 'Einstellungen speichern')}</button>
          </div>
        </div>
        <div class="re-settings-grid">
          <label class="re-field">${tr('Domyślny cykl zakupu (dni)', 'Standard-Bestellzyklus (Tage)')}<input type="number" min="3" max="90" id="re-s-cycle" value="${s.reviewCycleDays ?? 14}"></label>
          <label class="re-field">${tr('Bufor okna zamówienia (dni)', 'Bestellfenster-Puffer (Tage)')}<input type="number" min="1" max="14" id="re-s-buf" value="${s.reviewBufferDays ?? 2}"></label>
          <label class="re-field">${tr('Poziom obsługi (zapas bezp.)', 'Servicegrad (Sicherheitsbestand)')}
            <select id="re-s-sl">
              <option value="90" ${Number(s.serviceLevel) === 90 ? 'selected' : ''}>90% (Z = 1.28)</option>
              <option value="95" ${Number(s.serviceLevel) === 95 ? 'selected' : ''}>95% (Z = 1.65 · ${tr('zalecane', 'empfohlen')})</option>
              <option value="98" ${Number(s.serviceLevel) === 98 ? 'selected' : ''}>98% (Z = 2.05)</option>
            </select>
          </label>
          <label class="re-field">${tr('Limit ryzyka nadwyżki przy Hype (dni)', 'Max. Reichweite bei Hype (Tage)')}<input type="number" min="14" max="120" id="re-s-cap" value="${s.maxCoverDaysOnHype ?? 45}"></label>
          <label class="re-field">${tr('Próg wykrywania Hype (mnożnik bazy)', 'Hype-Schwelle (Basisfaktor)')}<input type="number" step="0.1" min="1.3" max="5" id="re-s-spike" value="${s.spikeRatioThreshold ?? 1.8}"></label>
          <label class="re-field">${tr('Próg nadwyżki / blokady zakupów (dni)', 'Überbestandsschwelle (Tage)')}<input type="number" min="45" max="365" id="re-s-over" value="${s.overstockDays ?? 90}"></label>
          <label class="re-field">${tr('Częstotliwość przeliczania 24/7 (sek.)', '24/7-Prüfintervall (Sek.)')}<input type="number" min="15" max="600" id="re-s-int" value="${s.recalcIntervalSec ?? 60}"></label>
        </div>
      </div>

      <div class="re-card">
        <div class="re-card-hd">
          <h3>${tr('Szybka edycja dostawców, czasów dostawy i MOQ per produkt', 'Schnellbearbeitung Lieferzeiten & MOQ je Artikel')}</h3>
        </div>
        <div class="tw"><table>
          <thead><tr>
            <th>SKU</th>
            <th>${tr('Produkt', 'Artikel')}</th>
            <th>${tr('Dostawca', 'Lieferant')}</th>
            <th>${tr('Kraj', 'Land')}</th>
            <th>${tr('Śr. dni rob.', 'Ø WT')}</th>
            <th>${tr('P90 dni rob.', 'P90 WT')}</th>
            <th>MOQ</th>
            <th>${tr('Karton', 'Karton')}</th>
            <th></th>
          </tr></thead>
          <tbody>
            ${items.map(it => `<tr data-inline-sku="${esc(it.sku)}">
              <td style="white-space:nowrap;font-weight:600">${esc(it.sku)}</td>
              <td>${esc(it.name)}</td>
              <td><input type="text" data-in-f="supplierName" value="${esc(it.supplierName)}" style="width:155px;padding:4px 6px;border-radius:6px;border:1px solid var(--ln2);background:var(--surface2);color:var(--ink)"></td>
              <td><input type="text" data-in-f="country" value="${esc(it.country)}" maxlength="2" style="width:44px;text-transform:uppercase;padding:4px 6px;border-radius:6px;border:1px solid var(--ln2);background:var(--surface2);color:var(--ink)"></td>
              <td><input type="number" step="0.5" min="1" data-in-f="leadTimeAvgDays" value="${it.leadTimeAvgDays}" style="width:62px;padding:4px 6px;border-radius:6px;border:1px solid var(--ln2);background:var(--surface2);color:var(--ink)"></td>
              <td><input type="number" step="0.5" min="1" data-in-f="leadTimeP90Days" value="${it.leadTimeP90Days}" style="width:62px;padding:4px 6px;border-radius:6px;border:1px solid var(--ln2);background:var(--surface2);color:var(--ink)"></td>
              <td><input type="number" min="1" data-in-f="moq" value="${it.moq}" style="width:58px;padding:4px 6px;border-radius:6px;border:1px solid var(--ln2);background:var(--surface2);color:var(--ink)"></td>
              <td><input type="number" min="1" data-in-f="casePack" value="${it.casePack}" style="width:58px;padding:4px 6px;border-radius:6px;border:1px solid var(--ln2);background:var(--surface2);color:var(--ink)"></td>
              <td><button type="button" class="btn ghost row-btn" data-in-save="${esc(it.sku)}">${tr('Zapisz', 'Speichern')}</button></td>
            </tr>`).join('')}
          </tbody>
        </table></div>
      </div>
    `;
  }

  /* ==================== Główny render widoku #v-reorder ==================== */
  function render(box) {
    if (!box) return;
    if (!STATE.data) {
      box.innerHTML = `<div class="re-card" style="padding:24px;text-align:center;color:var(--mut)">${tr('Ładowanie silnika Inteligentnego Domawiania 24/7…', 'Smart Reorder Engine 24/7 wird geladen…')}</div>`;
      syncNow({ force: true, preserveFocus: false });
      return;
    }

    const data = STATE.data;
    const urgentCnt = data.kpis?.urgentCount || 0;
    const tabs = [
      ['today', tr('Do zamówienia dziś', 'Heute bestellen'), urgentCnt],
      ['analysis', tr('Analiza i wykres zejścia', 'Analyse & Verlauf'), 0],
      ['seasonality', tr('Kalendarz sezonowości', 'Saisonkalender'), 0],
      ['settings', tr('Ustawienia silnika', 'Engine-Einstellungen'), 0]
    ];

    let tabHtml = '';
    if (STATE.tab === 'today') tabHtml = renderTodayTab(data);
    else if (STATE.tab === 'analysis') tabHtml = renderAnalysisTab(data);
    else if (STATE.tab === 'seasonality') tabHtml = renderSeasonalityTab(data);
    else tabHtml = renderSettingsTab(data);

    box.innerHTML = `
      <div class="re-wrap">
        <div class="re-topbar">
          <div class="re-tabs" role="tablist">
            ${tabs.map(([id, lbl, cnt]) => `<button type="button" role="tab" aria-selected="${STATE.tab === id}" class="re-tab ${STATE.tab === id ? 'on' : ''}" data-re-tab="${id}">${esc(lbl)}${cnt > 0 ? `<span class="re-tab-cnt">${cnt}</span>` : ''}</button>`).join('')}
          </div>
          <div class="re-live-meta">
            <i class="re-live-dot" aria-hidden="true"></i>
            <span>${tr('Silnik 24/7 aktywny · przeliczono', '24/7 Engine aktiv · berechnet')}: <b>${esc(fmtTime(data.calculatedAt))}</b></span>
            <button type="button" class="btn ghost" id="re-top-recalc" style="padding:5px 10px;font-size:12px">${tr('Odśwież', 'Aktualisieren')}</button>
          </div>
        </div>
        ${tabHtml}
      </div>
    `;

    bindEvents(box, data);
  }

  function bindEvents(box, data) {
    box.querySelectorAll('[data-re-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        STATE.tab = btn.getAttribute('data-re-tab');
        if (STATE.tab === 'seasonality') {
          STATE.seasonDraft = JSON.parse(JSON.stringify(data.seasonalPeaks || []));
        }
        render(box);
      });
    });

    box.querySelector('#re-top-recalc')?.addEventListener('click', () => syncNow({ force: true, preserveFocus: false }));

    // Filtry i tryb widoku
    box.querySelectorAll('[data-re-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        STATE.filter = btn.getAttribute('data-re-filter');
        render(box);
      });
    });
    box.querySelectorAll('[data-re-vmode]').forEach(btn => {
      btn.addEventListener('click', () => {
        STATE.viewMode = btn.getAttribute('data-re-vmode');
        render(box);
      });
    });

    // Edytowalne ilości
    box.querySelectorAll('[data-re-qty]').forEach(inp => {
      inp.addEventListener('change', () => {
        const sku = inp.getAttribute('data-re-qty');
        const val = Math.max(0, Math.round(Number(inp.value) || 0));
        STATE.customQty[sku] = val;
      });
    });

    // Analiza SKU
    box.querySelectorAll('[data-re-analyze]').forEach(btn => {
      btn.addEventListener('click', () => {
        STATE.selectedSku = btn.getAttribute('data-re-analyze');
        STATE.tab = 'analysis';
        render(box);
      });
    });

    // 1-klik PO pojedynczy produkt
    box.querySelectorAll('[data-re-po-sku]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sku = btn.getAttribute('data-re-po-sku');
        const item = getItem(sku);
        if (!item) return;
        const qty = STATE.customQty[sku] != null ? Number(STATE.customQty[sku]) : item.suggestedQty;
        const key = btn.getAttribute('data-re-po-key') || `sku:${sku}`;
        await createPurchaseOrderForItems(item.supplierName, [{ ...item, qty }], key);
      });
    });

    // 1-klik PO zbiorczy per dostawca
    box.querySelectorAll('[data-re-po-sup]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const supName = btn.getAttribute('data-re-po-sup');
        const rows = (data.items || [])
          .filter(x => x.supplierName === supName && x.status !== 'overstock')
          .map(x => ({ ...x, qty: STATE.customQty[x.sku] != null ? Number(STATE.customQty[x.sku]) : x.suggestedQty }))
          .filter(x => x.qty > 0 && (x.requiresRedAlert || x.isSpike || STATE.filter === 'all' || STATE.filter === 'order_soon'));
        await createPurchaseOrderForItems(supName, rows, `sup:${supName}`);
      });
    });

    // Tab 2: Analiza
    box.querySelector('#re-an-select')?.addEventListener('change', e => {
      STATE.selectedSku = e.target.value;
      render(box);
    });
    box.querySelectorAll('[data-re-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        STATE.selectedSku = btn.getAttribute('data-re-pick');
        render(box);
      });
    });
    box.querySelectorAll('[data-re-days]').forEach(btn => {
      btn.addEventListener('click', () => {
        STATE.chartDays = Number(btn.getAttribute('data-re-days')) || 14;
        render(box);
      });
    });

    // Interaktywny hover na wykresie SVG
    const activeItem = getItem(STATE.selectedSku);
    const tipEl = box.querySelector('#re-chart-tip');
    if (activeItem && tipEl) {
      box.querySelectorAll('.re-pt').forEach(g => {
        g.addEventListener('mouseenter', () => {
          const idx = Number(g.getAttribute('data-day'));
          const c = activeItem.chart?.current?.[idx];
          const w = activeItem.chart?.withOrder?.[idx];
          if (!c) return;
          const dowLbl = isDe() ? c.dowDe : c.dowPl;
          tipEl.innerHTML = `
            <span><b>${esc(dowLbl)} ${esc(c.label)}</b></span>
            <span>${tr('Prognoza sprzedaży', 'Prognose Absatz')}: <b>${c.demand} ${tr('szt.', 'Stk.')}</b>${c.seasonMult > 1.05 ? ` (×${c.seasonMult})` : ''}</span>
            <span>${tr('Stan bez nowego PO', 'Bestand ohne PO')}: <b style="color:${c.stockEnd <= 0 ? 'var(--rd)' : 'var(--ink)'}">${c.stockEnd} ${tr('szt.', 'Stk.')}</b></span>
            ${activeItem.suggestedQty > 0 && w ? `<span>${tr('Stan z nowym PO', 'Bestand mit PO')}: <b style="color:var(--gr)">${w.stockEnd} ${tr('szt.', 'Stk.')}</b>${w.arriving > 0 ? ` (+${w.arriving})` : ''}</span>` : ''}
          `;
        });
      });
    }

    // Tryb Hype (Tłum skok / Trwały trend / Ignoruj)
    box.querySelectorAll('[data-re-trend]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const mode = btn.getAttribute('data-re-trend');
        if (!activeItem) return;
        const r = await fetch(`/api/reorder/product/${encodeURIComponent(activeItem.sku)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trendMode: mode })
        });
        const d = await r.json().catch(() => null);
        if (d?.ok && d.state) {
          STATE.data = visibleReorder(d.state);
          updateSidebarAndBell();
          render(box);
        }
      });
    });

    // Symulator Hype
    box.querySelector('#re-sim-hype-btn')?.addEventListener('click', async () => {
      if (!activeItem) return;
      const burst = activeItem.dLong < 1.5 ? [5, 4, 3] : [Math.ceil(activeItem.dLong * 3.1), Math.ceil(activeItem.dLong * 2.8), Math.ceil(activeItem.dLong * 2.5)];
      const r = await fetch('/api/reorder/simulate-hype', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku: activeItem.sku, burstDays: burst })
      });
      const d = await r.json().catch(() => null);
      if (d?.ok && d.state) {
        STATE.data = visibleReorder(d.state);
        delete STATE.customQty[activeItem.sku];
        updateSidebarAndBell();
        render(box);
        callToast(tr(
          `Zasymulowano nagły Hype dla ${activeItem.name} — bezpiecznik nadwyżki aktywny.`,
          `Plötzlicher Hype für ${activeItem.name} simuliert — Überbestandsschutz aktiv.`
        ));
      }
    });

    box.querySelector('#re-sim-reset-btn')?.addEventListener('click', async () => {
      if (!activeItem) return;
      const r = await fetch('/api/reorder/simulate-hype', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku: activeItem.sku, reset: true })
      });
      const d = await r.json().catch(() => null);
      if (d?.ok && d.state) {
        STATE.data = visibleReorder(d.state);
        delete STATE.customQty[activeItem.sku];
        updateSidebarAndBell();
        render(box);
      }
    });

    // Zapis profilu produktu
    box.querySelector('#re-save-profile-btn')?.addEventListener('click', async () => {
      if (!activeItem) return;
      const dowWeight = [];
      for (let i = 0; i < 7; i++) {
        dowWeight.push(Number(box.querySelector(`[data-re-dow="${i}"]`)?.value) || 1);
      }
      const payload = {
        supplierName: box.querySelector('#re-p-sup')?.value?.trim(),
        country: box.querySelector('#re-p-cc')?.value,
        leadTimeAvgDays: Number(box.querySelector('#re-p-ltavg')?.value),
        leadTimeP90Days: Number(box.querySelector('#re-p-ltp90')?.value),
        moq: Number(box.querySelector('#re-p-moq')?.value),
        casePack: Number(box.querySelector('#re-p-pack')?.value),
        dowWeight
      };
      const r = await fetch(`/api/reorder/product/${encodeURIComponent(activeItem.sku)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const d = await r.json().catch(() => null);
      if (d?.ok && d.state) {
        STATE.data = visibleReorder(d.state);
        delete STATE.customQty[activeItem.sku];
        updateSidebarAndBell();
        render(box);
        callToast(tr('Zapisano profil produktu i przeliczono prognozę.', 'Artikelprofil gespeichert und Prognose neu berechnet.'));
      }
    });

    // Tab 3: Kalendarz sezonowości
    box.querySelector('#re-add-peak-btn')?.addEventListener('click', () => {
      STATE.seasonDraft = STATE.seasonDraft || [];
      STATE.seasonDraft.push({
        id: 'peak-custom-' + Date.now(),
        name: tr('Nowy pik sezonowy', 'Neue Saisonspitze'),
        categories: ['Zabawki'],
        startMMDD: '10-01',
        endMMDD: '10-15',
        multiplier: 1.5,
        taperDays: 2,
        enabled: true
      });
      render(box);
    });
    box.querySelectorAll('[data-pk-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-pk-del'));
        if (Array.isArray(STATE.seasonDraft)) {
          STATE.seasonDraft.splice(idx, 1);
          render(box);
        }
      });
    });
    box.querySelector('#re-save-peaks-btn')?.addEventListener('click', async () => {
      const rows = [];
      box.querySelectorAll('tr[data-peak-idx]').forEach((row, idx) => {
        const base = STATE.seasonDraft?.[idx] || {};
        rows.push({
          id: base.id || `peak-${idx}`,
          enabled: Boolean(row.querySelector('[data-pk-f="enabled"]')?.checked),
          name: row.querySelector('[data-pk-f="name"]')?.value?.trim() || 'Pik',
          categories: (row.querySelector('[data-pk-f="categories"]')?.value || 'Wszystkie').split(',').map(x => x.trim()).filter(Boolean),
          startMMDD: row.querySelector('[data-pk-f="startMMDD"]')?.value?.trim() || '12-01',
          endMMDD: row.querySelector('[data-pk-f="endMMDD"]')?.value?.trim() || '12-20',
          multiplier: Number(row.querySelector('[data-pk-f="multiplier"]')?.value) || 1.5,
          taperDays: Number(row.querySelector('[data-pk-f="taperDays"]')?.value) || 2
        });
      });
      const r = await fetch('/api/reorder/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seasonalPeaks: rows })
      });
      const d = await r.json().catch(() => null);
      if (d?.ok) {
        STATE.data = visibleReorder(d);
        STATE.seasonDraft = JSON.parse(JSON.stringify(d.seasonalPeaks || []));
        updateSidebarAndBell();
        render(box);
        callToast(tr('Zapisano kalendarz sezonowości.', 'Saisonkalender gespeichert.'));
      }
    });

    // Tab 4: Ustawienia silnika
    box.querySelector('#re-recalc-now-btn')?.addEventListener('click', () => syncNow({ force: true, preserveFocus: false }));
    box.querySelector('#re-save-settings-btn')?.addEventListener('click', async () => {
      const settings = {
        reviewCycleDays: Number(box.querySelector('#re-s-cycle')?.value),
        reviewBufferDays: Number(box.querySelector('#re-s-buf')?.value),
        serviceLevel: Number(box.querySelector('#re-s-sl')?.value),
        maxCoverDaysOnHype: Number(box.querySelector('#re-s-cap')?.value),
        spikeRatioThreshold: Number(box.querySelector('#re-s-spike')?.value),
        overstockDays: Number(box.querySelector('#re-s-over')?.value),
        recalcIntervalSec: Number(box.querySelector('#re-s-int')?.value)
      };
      const r = await fetch('/api/reorder/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings })
      });
      const d = await r.json().catch(() => null);
      if (d?.ok) {
        STATE.data = visibleReorder(d);
        updateSidebarAndBell();
        render(box);
        callToast(tr('Zapisano ustawienia silnika i przeliczono zapasy.', 'Engine-Einstellungen gespeichert und neu berechnet.'));
      }
    });

    // Szybki zapis inline per produkt w zakładce Ustawienia
    box.querySelectorAll('[data-in-save]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sku = btn.getAttribute('data-in-save');
        const row = box.querySelector(`tr[data-inline-sku="${sku}"]`);
        if (!row) return;
        const payload = {
          supplierName: row.querySelector('[data-in-f="supplierName"]')?.value?.trim(),
          country: row.querySelector('[data-in-f="country"]')?.value?.trim().toUpperCase(),
          leadTimeAvgDays: Number(row.querySelector('[data-in-f="leadTimeAvgDays"]')?.value),
          leadTimeP90Days: Number(row.querySelector('[data-in-f="leadTimeP90Days"]')?.value),
          moq: Number(row.querySelector('[data-in-f="moq"]')?.value),
          casePack: Number(row.querySelector('[data-in-f="casePack"]')?.value)
        };
        const r = await fetch(`/api/reorder/product/${encodeURIComponent(sku)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const d = await r.json().catch(() => null);
        if (d?.ok && d.state) {
          STATE.data = visibleReorder(d.state);
          updateSidebarAndBell();
          render(box);
          callToast(tr(`Zaktualizowano parametry ${sku}.`, `Parameter für ${sku} aktualisiert.`));
        }
      });
    });
  }

  /* ==================== Podsumowanie dla Asystenta AI ==================== */
  function getAiSummary() {
    if (!STATE.data) return null;
    const items = STATE.data.items || [];
    return {
      calculatedAt: STATE.data.calculatedAt,
      kpis: STATE.data.kpis,
      urgent: items.filter(x => x.requiresRedAlert).map(x => ({
        sku: x.sku, name: x.name, status: x.status, freeStock: x.freeStock, daysOfCover: x.daysOfCover,
        stockoutDate: x.stockoutDate, orderByDate: x.orderByDate, suggestedQty: x.suggestedQty,
        supplierName: x.supplierName, country: x.country, leadTimeAvgDays: x.leadTimeAvgDays, leadTimeP90Days: x.leadTimeP90Days,
        isSpike: x.isSpike, spikeRatio: x.spikeRatio, overstockCapApplied: x.overstockCapApplied,
        actionHintPl: x.actionHintPl
      })),
      hype: items.filter(x => x.isSpike).map(x => ({
        sku: x.sku, name: x.name, spikeRatio: x.spikeRatio, dShort: x.dShort, dLong: x.dLong,
        suggestedQty: x.suggestedQty, naiveHypeOrderQty: x.naiveHypeOrderQty,
        overstockCapApplied: x.overstockCapApplied, daysToClearIfHypeEnds: x.daysToClearIfHypeEnds
      })),
      safeSlowMovers: items.filter(x => x.status === 'ok' && x.freeStock <= 15).map(x => ({
        sku: x.sku, name: x.name, freeStock: x.freeStock, daysOfCover: x.daysOfCover
      }))
    };
  }

  /* Helper do 2. linii w kolumnie STAN tabeli Magazyn (#v-stock) — samo pokrycie, bez dublowania statusu */
  function renderStockCoverBadge(p) {
    const qty = Number(p?.qty) || 0;
    const it = getItem(p?.sku);
    if (qty <= 0) {
      const sku = it?.sku || p?.sku || '';
      const tip = it ? (isDe() ? it.actionHintDe : it.actionHintPl) : tr('Brak zapasu — kliknij, aby otworzyć analizę domawiania', 'Kein Bestand — für Nachbestell-Analyse klicken');
      return `<div class="stock-cover-meta">
        <button type="button" class="stock-cover-link is-zero" data-re-open-sku="${esc(sku)}" title="${esc(tip)}">
          ${tr('0 dni · brak zapasu', '0 Tage · kein Bestand')}
        </button>
      </div>`;
    }
    if (!it) return '';
    const daysNum = it.daysOfCover >= 180 ? 180 : Math.max(0, Math.round(it.daysOfCover));
    const daysTxt = it.daysOfCover >= 180 ? '>180' : String(daysNum);
    const daysLabel = isDe()
      ? `${daysTxt} ${daysNum === 1 ? 'Tag' : 'Tage'} Reichweite`
      : `${daysTxt} ${daysNum === 1 ? 'dzień' : 'dni'} pokrycia`;
    const tipParts = [isDe() ? it.actionHintDe : it.actionHintPl];
    if (it.isSpike) tipParts.push(`Hype ×${it.spikeRatio}`);
    const tip = tipParts.filter(Boolean).join(' · ');
    return `<div class="stock-cover-meta">
      <button type="button" class="stock-cover-link" data-re-open-sku="${esc(it.sku)}" title="${esc(tip)}">
        ${esc(daysLabel)}
      </button>
    </div>`;
  }

  global.WMS_REORDER = {
    VERSION: '2.15.3',
    init,
    syncNow,
    render,
    getState: () => STATE.data,
    getItem,
    getUrgentItems,
    getBadgeCount,
    getAlerts,
    getAiSummary,
    openAnalysis,
    openTab,
    toggleNotif,
    refreshBell: updateSidebarAndBell,
    renderStockCoverBadge
  };
})(window);
