/* Magazyn WMS v2.14 — Labor Management & AI Dispatch Control Tower
 * Clean enterprise UI (zero emojis, native SVG icons & carrier logos),
 * Live WMS Data Sync (orders, inbound, returns, gear, staff, leaves),
 * Real Local AI Analysis (/api/ai/labor-analyze with safe offline fallback),
 * Animated SVG Checkmark Confirmations, Step-by-Step Worker Scanner & Undo Stack.
 */
(() => {
  'use strict';

  const LS_KEY = 'wms_labor_dispatch_v2';
  const RAMP_BUFFER_MIN = 10;
  const MIN_SHIFT_MINS_FOR_ASSIGN = 20;
  const UDT_WARN_DAYS = 30;
  const MAX_UNDO = 20;
  const MAX_NOTIFS = 60;

  const ROLES = [
    'Pakowanie',
    'Kompletacja',
    'Przyjęcia',
    'Rampa / Wydania',
    'Zwroty',
    'Kontrola maszyn / BHP',
    'Inwentaryzacja',
    'Wolny / Przerwa'
  ];

  const STATUSES = ['Aktywny', 'Przerwa', 'L4/Urlop'];

  const ICO = {
    sparkles: '<path d="M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
    truck: '<rect x="1.5" y="5" width="13.5" height="11" rx="1.5"/><path d="M15 9h4l3 3v4h-7V9z"/><circle cx="6.5" cy="18" r="2"/><circle cx="18.5" cy="18" r="2"/>',
    package: '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.8a3.2 3.2 0 0 1 0 6.4M18 14.2a6.2 6.2 0 0 1 3.5 5.8"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    smartphone: '<rect x="6" y="2.5" width="12" height="19" rx="2.2"/><path d="M11 18h2"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0 3 5.4l-8.4 8.4a2.2 2.2 0 0 1-3.1-3.1l8.4-8.4a4 4 0 0 0 .1-2.3z"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/>',
    check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    sliders: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.2"/><circle cx="15" cy="17" r="2.2"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    play: '<polygon points="7 5 19 12 7 19 7 5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    refresh: '<path d="M20 11a8 8 0 1 0 2 5.3"/><path d="M20 4v7h-7"/>',
    activity: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
    inbox: '<path d="M4 13V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7"/><path d="M4 13h4.5l1.5 2.5h4l1.5-2.5H20v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5z"/>',
    arrowRight: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    shield: '<path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"/>',
    loader: '<path d="M12 3a9 9 0 1 0 9 9"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',
    messageSquare: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    externalLink: '<path d="M14 4h6v6M10 14 20 4M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/>'
  };

  function svgIco(name, extraCls = '') {
    const body = ICO[name] || ICO.activity;
    return `<svg class="ld-ico${extraCls ? ' ' + extraCls : ''}" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function animatedCheckSvg(small = false) {
    return `<svg class="ld-check-svg${small ? ' sm' : ''}" viewBox="0 0 24 24" aria-hidden="true"><circle class="ld-check-circle" cx="12" cy="12" r="10.2"/><path class="ld-check-path" d="M7.5 12.4l3 3.1 6-6.4"/></svg>`;
  }

  const isDe = () => {
    try {
      return (typeof wmsPrefs !== 'undefined' && wmsPrefs?.lang === 'de') ||
        (typeof document !== 'undefined' && document.documentElement?.lang === 'de');
    } catch { return false; }
  };
  const tr = (pl, de) => (isDe() ? de : pl);

  const stripEmoji = (v) => String(v ?? '').replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/\s{2,}/g, ' ').trim();

  function humanizeAiText(v) {
    const map = isDe() ? {
      riskWavesCount: 'kritische Wellen',
      packPerHour: 'Packleistung/h',
      pickPerHour: 'Pickleistung/h',
      receivePerHour: 'Eingangsleistung/h',
      carrierId: 'Kurier',
      cutoffMin: 'Zeit bis Abholung',
      udtValid: 'gültiges UDT',
      requiresUdt: 'UDT-Pflicht',
      pendingCount: 'offene Retouren',
      assignedWorkerIds: 'zugewiesene Mitarbeiter',
      shiftMinsLeft: 'Restzeit der Schicht',
      riskScorePct: 'Kapazitätspuffer',
      machinesNeedingCheck: 'prüfpflichtige Geräte',
      udtAlertsCount: 'UDT-Hinweise',
      remainingPacks: 'offene Pakete',
      totalPacks: 'Pakete gesamt',
      activeWorkers: 'aktive Mitarbeiter',
      dataMode: 'Datenmodus'
    } : {
      riskWavesCount: 'zagrożone fale',
      packPerHour: 'tempo pakowania',
      pickPerHour: 'tempo kompletacji',
      receivePerHour: 'tempo przyjęć',
      carrierId: 'kurier',
      cutoffMin: 'czas do podjazdu',
      udtValid: 'ważne uprawnienia UDT',
      requiresUdt: 'wymóg UDT',
      pendingCount: 'oczekujące zwroty',
      assignedWorkerIds: 'przypisani pracownicy',
      shiftMinsLeft: 'pozostały czas zmiany',
      riskScorePct: 'zapas mocy',
      machinesNeedingCheck: 'urządzenia do kontroli',
      udtAlertsCount: 'alerty UDT',
      remainingPacks: 'otwarte paczki',
      totalPacks: 'wszystkie paczki',
      activeWorkers: 'aktywni pracownicy',
      dataMode: 'tryb danych'
    };
    let out = stripEmoji(v);
    for (const [k, rep] of Object.entries(map)) {
      out = out.replace(new RegExp(`\\b${k}\\b`, 'g'), rep);
    }
    return out.replace(/\s{2,}/g, ' ').trim();
  }

  function formatWaveCapacity(w) {
    if (!w) return '-';
    if (w.remaining <= 0) return tr('Gotowe do wydania', 'Bereit zur Übergabe');
    if (w.unassigned) return tr('Wymaga obsady', 'Besetzung nötig');
    if (Number(w.riskScorePct) >= 200) {
      return w.slackMin >= 0
        ? tr(`Duży zapas (+${w.slackMin} min)`, `Großer Puffer (+${w.slackMin} Min.)`)
        : tr('Duży zapas', 'Großer Puffer');
    }
    return `${w.riskScorePct}% (${w.slackMin >= 0 ? '+' : ''}${w.slackMin} min)`;
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '??';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  const escHtml = (v) => String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const deepClone = (obj) => JSON.parse(JSON.stringify(obj));

  function addDaysIso(offsetDays, baseDate = new Date()) {
    const d = new Date(baseDate.getTime());
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }

  function todayIso(baseDate = new Date()) {
    return addDaysIso(0, baseDate);
  }

  function nowTimeStr() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function daysBetweenIso(fromIso, toIso) {
    if (!fromIso || !toIso) return -9999;
    const a = new Date(fromIso + 'T12:00:00Z').getTime();
    const b = new Date(toIso + 'T12:00:00Z').getTime();
    if (!Number.isFinite(a) || !Number.isFinite(b)) return -9999;
    return Math.round((b - a) / 86400000);
  }

  function formatEtaClock(minsFromNow) {
    const d = new Date(Date.now() + Math.max(0, Number(minsFromNow) || 0) * 60000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function minutesUntilCutoffClock(hhmm, fallbackMin = 60) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m) return fallbackMin;
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const targetMins = Number(m[1]) * 60 + Number(m[2]);
    const diff = targetMins - nowMins;
    if (Number(m[1])<24 && Number(m[2])<60) return Math.max(0,diff);
    return fallbackMin;
  }

  function wmsLogSafe(type, msg) {
    try {
      if (typeof log === 'function') log(type, stripEmoji(msg));
    } catch {}
  }

  function carrierBrandHtml(carrier) {
    try {
      if (typeof LOGO !== 'undefined' && LOGO && typeof LOGO.car === 'function') {
        return LOGO.car(carrier);
      }
    } catch {}
    return `<b>${escHtml(carrier)}</b>`;
  }

  function createStepTask(kind, opts = {}) {
    const id = opts.id || `TSK-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const carrier = opts.carrier || 'DPD';
    const dock = opts.dock || 'Brama 1';
    const qty = Number(opts.qty || 0);
    const supplier = opts.supplier || 'Dostawca';
    const pallets = Number(opts.pallets || 4);
    const machineName = opts.machineName || 'Wózek widłowy #2';

    const templates = {
      pack_carrier: {
        title: opts.title || `Pakowanie fali ${carrier} (${qty || 20} paczek)`,
        role: 'Pakowanie',
        priority: opts.priority || 'high',
        requiresUdt: false,
        guide: `Spakuj zlecenia ${carrier} (${qty || 20} paczek), wydrukuj etykiety przewozowe i odstaw gotowe paczki na ${dock}.`,
        steps: [
          `Pobierz zlecenia ${carrier} (${qty || 20} paczek)`,
          `Spakuj paczki i wydrukuj etykiety ${carrier}`,
          `Odstaw gotowe paczki na Rampę (${dock})`
        ]
      },
      ramp_handover: {
        title: opts.title || `Rampa i wydanie kurierowi ${carrier} (${dock})`,
        role: 'Rampa / Wydania',
        priority: opts.priority || 'high',
        requiresUdt: false,
        guide: `Ustaw się przy ${dock} na 10 min przed przyjazdem ${carrier}, zeskanuj manifest i potwierdź odbiór kierowcy.`,
        steps: [
          `Zweryfikuj paczki ${carrier} na rampie (${dock})`,
          `Zeskanuj manifest wysyłkowy ${carrier}`,
          `Przekaż przesyłki kierowcy ${carrier} i zamknij protokół`
        ]
      },
      receive_delivery: {
        title: opts.title || `Przyjęcie dostawy: ${supplier} (${pallets} pal.)`,
        role: 'Przyjęcia',
        priority: opts.priority || 'normal',
        requiresUdt: false,
        guide: `Odbierz dostawę od ${supplier} (${pallets} pal.) na ${dock}, sprawdź zgodność z dokumentem WZ i rozłóż towar na półki.`,
        steps: [
          `Odbierz dostawę ${supplier} na rampie (${dock})`,
          'Sprawdź ilości, numery partii i ewentualne uszkodzenia',
          'Rozłóż towar na wskazane regały zgodnie z Planerem Półek'
        ]
      },
      process_returns: {
        title: opts.title || `Obsługa zwrotów klientów (${qty || 8} szt.)`,
        role: 'Zwroty',
        priority: opts.priority || 'normal',
        requiresUdt: false,
        guide: `Otwórz ${qty || 8} przesyłek zwrotnych, oceń stan towaru (powrót na stan / uszkodzony / kwarantanna) i zaksięguj w WMS.`,
        steps: [
          `Otwórz przesyłki zwrotne (${qty || 8} szt.) i sprawdź stan towaru`,
          'Zadecyduj: powrót na stan handlowy / uszkodzony / kwarantanna',
          'Zaksięguj zwroty w WMS i odłóż towar w strefę'
        ]
      },
      machine_inspection: {
        title: opts.title || `Kontrola BHP: ${machineName}`,
        role: 'Kontrola maszyn / BHP',
        priority: opts.priority || 'high',
        requiresUdt: Boolean(opts.requiresUdt),
        guide: `Wykonaj kontrolę BHP urządzenia ${machineName}. Jeśli wykryjesz usterkę, natychmiast zgłoś problem ze skanera.`,
        steps: [
          `Sprawdź hamulce, baterię / głowicę i osłony (${machineName})`,
          'Wykonaj test roboczy i weryfikację bezpieczeństwa BHP',
          'Zatwierdź dopuszczenie urządzenia do pracy w WMS'
        ]
      },
      pick_wave: {
        title: opts.title || `Kompletacja FEFO (${qty || 12} linii)`,
        role: 'Kompletacja',
        priority: opts.priority || 'normal',
        requiresUdt: Boolean(opts.requiresUdt),
        guide: `Zbierz ${qty || 12} linii produktów zgodnie z kolejnością FEFO i przekaż skompletowany kosz na pakowanie.`,
        steps: [
          `Pobierz listę kompletacji FEFO (${qty || 12} linii)`,
          'Zbierz produkty ze wskazanych półek ścieżką S-shape',
          'Przekaż skompletowany kosz do strefy pakowania'
        ]
      },
      inventory_count: {
        title: opts.title || `Inwentaryzacja strefy ${opts.zone || dock} (${qty || 25} poz.)`,
        role: 'Inwentaryzacja',
        priority: opts.priority || 'normal',
        requiresUdt: Boolean(opts.requiresUdt),
        guide: `Policz fizyczne stany w strefie ${opts.zone || dock} (${qty || 25} pozycji) bez zamykania magazynu i zatwierdź różnice.`,
        steps: [
          `Otwórz arkusz liczenia cyklicznego (${opts.zone || dock})`,
          `Zeskanuj i przelicz wskazane lokalizacje (${qty || 25} poz.)`,
          'Zatwierdź wynik i ewentualne korekty stanów w WMS'
        ]
      }
    };

    const tpl = templates[kind] || templates.pack_carrier;
    const rawSteps = Array.isArray(opts.steps) && opts.steps.length ? opts.steps : tpl.steps;
    return {
      id,
      kind,
      title: stripEmoji(tpl.title),
      role: opts.role || tpl.role,
      priority: opts.priority || tpl.priority,
      requiresUdt: opts.requiresUdt !== undefined ? Boolean(opts.requiresUdt) : tpl.requiresUdt,
      refId: opts.refId || '',
      carrier: opts.carrier || '',
      dock: opts.dock || '',
      zone: opts.zone || '',
      qty: Number(opts.qty || (kind === 'receive_delivery' ? pallets : 0)),
      doneQty: Number(opts.doneQty || 0),
      guide: stripEmoji(opts.guide || tpl.guide || ''),
      etaMin: Number(opts.etaMin || 25),
      status: opts.status || 'pending',
      issueNote: '',
      assignedBy: opts.assignedBy || 'Dyspozytor AI',
      createdAt: opts.createdAt || nowTimeStr(),
      steps: rawSteps.map((label, idx) => ({
        id: `${id}-S${idx + 1}`,
        label: stripEmoji(typeof label === 'string' ? label : String(label.label || '')),
        done: Boolean(typeof label === 'object' && label.done)
      }))
    };
  }

  function readLiveHostContext() {
    const out = { staff: null, gear: null, orders: null, inbound: null, returns: null, leaves: null, cutoffs: null };
    try { if (typeof staff !== 'undefined' && Array.isArray(staff)) out.staff = staff; } catch {}
    try { if (typeof gear !== 'undefined' && Array.isArray(gear)) out.gear = gear; } catch {}
    try { if (typeof orders !== 'undefined' && Array.isArray(orders)) out.orders = orders; } catch {}
    try { if (typeof inbound !== 'undefined' && Array.isArray(inbound)) out.inbound = inbound; } catch {}
    try { if (typeof returns !== 'undefined' && Array.isArray(returns)) out.returns = returns; } catch {}
    try { if (typeof leaves !== 'undefined' && Array.isArray(leaves)) out.leaves = leaves; } catch {}
    try { if (typeof CUT !== 'undefined' && CUT && typeof CUT === 'object') out.cutoffs = CUT; } catch {}
    return out;
  }

  function buildWorkersFromHost(hostStaff = null, hostLeaves = null) {
    const refToday = todayIso();
    const baseStaff = Array.isArray(hostStaff) && hostStaff.length ? hostStaff : [
      { id: 0, name: 'Anna Kaczmarek', role: 'Kierownik zmiany', shift: 'I', udt: false, zone: 'Wszystkie' },
      { id: 1, name: 'Marek Sikora', role: 'Magazynier', shift: 'I', udt: true, zone: 'Strefa 1' },
      { id: 2, name: 'Ola Baran', role: 'Pakowanie', shift: 'I', udt: false, zone: 'Strefa 2' },
      { id: 3, name: 'Tomek Wrona', role: 'Operator wózka', shift: 'II', udt: true, zone: 'Strefa 1-3 (UDT)' },
      { id: 4, name: 'Kasia Lis', role: 'Magazynier', shift: 'II', udt: false, zone: 'Strefa 3' },
      { id: 5, name: 'Piotr Sowa', role: 'Przyjęcia', shift: 'I', udt: false, zone: 'Strefa 1' },
      { id: 6, name: 'Ewa Kruk', role: 'Pakowanie', shift: 'II', udt: false, zone: 'Strefa 2' },
      { id: 7, name: 'Jan Dudek', role: 'Operator wózka', shift: 'II', udt: true, zone: 'Strefa 1-3 (UDT)' }
    ];

    const presets = [
      { opRole: 'Rampa / Wydania', shiftStart: '06:00', shiftEnd: '14:00', breakSlot: '10:00-10:20', shiftMinsLeft: 190, stats: { packPerHour: 24, pickPerHour: 38, receivePerHour: 7, errorRate: 0.3 }, certs: { udt: { active: false, expires: null }, rampa: true, zwroty: true, maszyny: true }, status: 'Aktywny' },
      { opRole: 'Kompletacja', shiftStart: '06:00', shiftEnd: '14:00', breakSlot: '10:20-10:40', shiftMinsLeft: 180, stats: { packPerHour: 26, pickPerHour: 48, receivePerHour: 9, errorRate: 0.7 }, certs: { udt: { active: true, expires: addDaysIso(210) }, rampa: true, zwroty: false, maszyny: true }, status: 'Aktywny' },
      { opRole: 'Pakowanie', shiftStart: '06:00', shiftEnd: '14:00', breakSlot: '10:40-11:00', shiftMinsLeft: 175, stats: { packPerHour: 26, pickPerHour: 36, receivePerHour: 6, errorRate: 0.4 }, certs: { udt: { active: false, expires: null }, rampa: true, zwroty: true, maszyny: false }, status: 'Aktywny' },
      { opRole: 'Kompletacja', shiftStart: '14:00', shiftEnd: '22:00', breakSlot: '18:00-18:20', shiftMinsLeft: 260, stats: { packPerHour: 22, pickPerHour: 52, receivePerHour: 11, errorRate: 0.6 }, certs: { udt: { active: true, expires: addDaysIso(18) }, rampa: true, zwroty: false, maszyny: true }, status: 'Aktywny' },
      { opRole: 'Wolny / Przerwa', shiftStart: '14:00', shiftEnd: '22:00', breakSlot: '18:20-18:40', shiftMinsLeft: 250, stats: { packPerHour: 25, pickPerHour: 44, receivePerHour: 7, errorRate: 0.5 }, certs: { udt: { active: false, expires: null }, rampa: false, zwroty: true, maszyny: false }, status: 'Aktywny' },
      { opRole: 'Przyjęcia', shiftStart: '06:00', shiftEnd: '14:00', breakSlot: '10:00-10:20', shiftMinsLeft: 170, stats: { packPerHour: 28, pickPerHour: 40, receivePerHour: 8, errorRate: 0.8 }, certs: { udt: { active: false, expires: null }, rampa: true, zwroty: false, maszyny: false }, status: 'Aktywny' },
      { opRole: 'Pakowanie', shiftStart: '14:00', shiftEnd: '22:00', breakSlot: '18:00-18:20', shiftMinsLeft: 260, stats: { packPerHour: 32, pickPerHour: 39, receivePerHour: 6, errorRate: 0.5 }, certs: { udt: { active: false, expires: null }, rampa: true, zwroty: true, maszyny: false }, status: 'Aktywny' },
      { opRole: 'Wolny / Przerwa', shiftStart: '14:00', shiftEnd: '22:00', breakSlot: '18:40-19:00', shiftMinsLeft: 240, stats: { packPerHour: 23, pickPerHour: 46, receivePerHour: 10, errorRate: 0.4 }, certs: { udt: { active: true, expires: addDaysIso(340) }, rampa: true, zwroty: false, maszyny: true }, status: 'Aktywny' }
    ];

    return baseStaff.map((s, idx) => {
      const p = presets[idx] || {
        opRole: s.role === 'Pakowanie' ? 'Pakowanie' : s.role === 'Przyjęcia' ? 'Przyjęcia' : 'Kompletacja',
        shiftStart: s.shift === 'II' ? '14:00' : '06:00',
        shiftEnd: s.shift === 'II' ? '22:00' : '14:00',
        breakSlot: s.shift === 'II' ? '18:00-18:20' : '10:00-10:20',
        shiftMinsLeft: 180,
        stats: { packPerHour: 24, pickPerHour: 40, receivePerHour: 7, errorRate: 0.6 },
        certs: { udt: { active: Boolean(s.udt), expires: s.udt ? addDaysIso(180) : null }, rampa: true, zwroty: false, maszyny: Boolean(s.udt) },
        status: 'Aktywny'
      };
      const isLeaveToday = Array.isArray(hostLeaves) && hostLeaves.some(l => l.emp === s.id && l.st === 'ok' && l.from <= refToday && refToday <= l.to);
      return {
        id: s.id,
        name: s.name,
        title: s.role || 'Magazynier',
        role: isLeaveToday ? 'Wolny / Przerwa' : p.opRole,
        zone: s.zone || 'Wszystkie',
        shiftCode: s.shift || 'I',
        shiftStart: p.shiftStart,
        shiftEnd: p.shiftEnd,
        breakSlot: p.breakSlot,
        shiftMinsLeft: p.shiftMinsLeft,
        stats: deepClone(p.stats),
        certs: deepClone(p.certs),
        status: isLeaveToday ? 'L4/Urlop' : p.status,
        tasks: [],
        scannerInbox: []
      };
    });
  }

  function buildPeakScenarioState(hostStaff = null, hostGear = null, hostLeaves = null) {
    const refToday = todayIso();
    const workers = buildWorkersFromHost(hostStaff, hostLeaves);

    const wOla = workers.find(w => w.id === 2);
    const wEwa = workers.find(w => w.id === 6);
    const wPiotr = workers.find(w => w.id === 5);

    if (wOla && wOla.status === 'Aktywny') {
      wOla.tasks.push(createStepTask('pack_carrier', {
        id: 'TSK-DPD-1', carrier: 'DPD', dock: 'Brama 1', qty: 20, refId: 'WAVE-DPD', etaMin: 35, status: 'in_progress', assignedBy: 'Plan dzienny'
      }));
      wOla.scannerInbox.push({
        id: 'MSG-INIT-1', time: nowTimeStr(), priority: 'high',
        title: 'Priorytet: Fala DPD (20 paczek)',
        body: 'Rozpocznij pakowanie zleceń DPD. Podjazd kuriera za 35 min na Bramie 1.', ack: false
      });
    }
    if (wEwa && wEwa.status === 'Aktywny') {
      wEwa.tasks.push(createStepTask('pack_carrier', {
        id: 'TSK-INP-1', carrier: 'InPost', dock: 'Brama 2', qty: 25, refId: 'WAVE-INPOST', etaMin: 95, status: 'in_progress', assignedBy: 'Plan dzienny'
      }));
    }
    if (wPiotr && wPiotr.status === 'Aktywny') {
      wPiotr.tasks.push(createStepTask('receive_delivery', {
        id: 'TSK-INB-1', supplier: 'Hurtownia NordPlast', dock: 'Brama 3', pallets: 6, refId: 'DEL-204', etaMin: 45, status: 'pending', assignedBy: 'Plan dzienny'
      }));
    }

    const waves = [
      { id: 'WAVE-DPD', carrier: 'DPD', totalPacks: 20, packedPacks: 0, cutoffMin: 35, dock: 'Brama 1', assignedWorkerIds: wOla && wOla.status === 'Aktywny' ? [wOla.id] : [], rampWorkerId: null },
      { id: 'WAVE-INPOST', carrier: 'InPost', totalPacks: 25, packedPacks: 0, cutoffMin: 95, dock: 'Brama 2', assignedWorkerIds: wEwa && wEwa.status === 'Aktywny' ? [wEwa.id] : [], rampWorkerId: null },
      { id: 'WAVE-DHL', carrier: 'DHL', totalPacks: 15, packedPacks: 0, cutoffMin: 150, dock: 'Brama 3', assignedWorkerIds: [], rampWorkerId: null }
    ];

    const deliveries = [
      {
        id: 'DEL-204',
        supplier: 'Hurtownia NordPlast',
        pallets: 6,
        dock: 'Brama 3',
        etaMin: 15,
        status: 'arriving',
        delayMin: 0,
        assignedWorkerIds: wPiotr && wPiotr.status === 'Aktywny' ? [wPiotr.id] : [],
        notes: 'Dostawa uzupełniająca pod zamówienia popołudniowe'
      }
    ];

    const returnsQueue = {
      id: 'RET-TODAY',
      pendingCount: 8,
      processedCount: 0,
      estMinutes: 40,
      assignedWorkerId: null
    };

    const machines = [
      { id: 'MCH-FORK-2', name: 'Wózek widłowy #2', type: 'Wózek widłowy', requiresUdt: true, requiresMachines: true, status: 'inspection_due', nextCheck: refToday, note: 'Wymagany przegląd hamulców i baterii przed kolejną zmianą', assignedWorkerId: null },
      { id: 'MCH-PRINT-1', name: 'Drukarka etykiet #1', type: 'Drukarka', requiresUdt: false, requiresMachines: true, status: 'ok', nextCheck: addDaysIso(14), note: 'Stanowisko pakowania DPD/InPost', assignedWorkerId: null },
      { id: 'MCH-FORK-1', name: 'Wózek widłowy #1', type: 'Wózek widłowy', requiresUdt: true, requiresMachines: true, status: 'ok', nextCheck: addDaysIso(9), note: 'Strefa wysokiego składowania (piętro 3)', assignedWorkerId: null },
      { id: 'MCH-SCAN-2', name: 'Skaner ręczny #2', type: 'Skaner', requiresUdt: false, requiresMachines: true, status: (Array.isArray(hostGear) && hostGear.some(g => /skaner.*2/i.test(g.name) && g.st === 'bad')) ? 'fault' : 'ok', nextCheck: addDaysIso(60), note: 'Kalibracja czytnika kodów 2D', assignedWorkerId: null }
    ];

    return {
      version: 2,
      dataMode: 'peak_60',
      subTab: 'tower',
      autopilot: false,
      notifFilter: 'all',
      selectedScannerWorkerId: null,
      workers,
      waves,
      deliveries,
      returnsQueue,
      machines,
      notifications: [
        {
          id: 'NTF-BOOT-1',
          time: nowTimeStr(),
          category: 'crit',
          title: 'Zagrożony cut-off DPD (za 35 min)',
          detail: 'Pozostało 20 paczek przy 1 pakowaczu (Ola Baran). Potrzeba 57 min z buforem rampy 10 min.'
        },
        {
          id: 'NTF-BOOT-2',
          time: nowTimeStr(),
          category: 'ai',
          title: 'Wózek widłowy #2 wymaga przeglądu',
          detail: 'Wykryto wymagany przegląd BHP oraz 8 zwrotów bez przypisanego pracownika.'
        }
      ],
      undoStack: [],
      lastDecisionLabel: ''
    };
  }

  function buildLiveWmsState(hostCtx) {
    const refToday = todayIso();
    const workers = buildWorkersFromHost(hostCtx.staff, hostCtx.leaves);
    const liveOrders = Array.isArray(hostCtx.orders) ? hostCtx.orders : [];
    const liveInbound = Array.isArray(hostCtx.inbound) ? hostCtx.inbound : [];
    const liveReturns = Array.isArray(hostCtx.returns) ? hostCtx.returns : [];
    const liveGear = Array.isArray(hostCtx.gear) ? hostCtx.gear : [];
    const cutMap = hostCtx.cutoffs || { InPost: '13:00', DHL: '15:00', DPD: '16:00', UPS: '17:00' };

    const carriersSet = new Set(Object.keys(cutMap));
    for (const o of liveOrders) if (o?.carrier) carriersSet.add(o.carrier);
    if (!carriersSet.size) ['InPost', 'DHL', 'DPD', 'UPS'].forEach(c => carriersSet.add(c));
    const carrierList = [...carriersSet];

    const fallbackMins = [42, 85, 130, 175];
    const docks = ['Brama 1', 'Brama 2', 'Brama 3', 'Brama 4'];

    const wOla = workers.find(w => w.id === 2 && w.status === 'Aktywny') || workers.find(w => w.role === 'Pakowanie' && w.status === 'Aktywny');
    const wEwa = workers.find(w => w.id === 6 && w.status === 'Aktywny') || workers.find(w => w.role === 'Pakowanie' && w.status === 'Aktywny' && w.id !== wOla?.id);
    const wPiotr = workers.find(w => w.id === 5 && w.status === 'Aktywny') || workers.find(w => w.role === 'Przyjęcia' && w.status === 'Aktywny');

    const waves = carrierList.map((carrier, idx) => {
      const cOrders = liveOrders.filter(o => o.carrier === carrier);
      const totalPacks = cOrders.length;
      const packedPacks = cOrders.filter(o => o.status === 'sent').length;
      const remaining = Math.max(0, totalPacks - packedPacks);
      const cutoffMin = minutesUntilCutoffClock(cutMap[carrier], fallbackMins[idx % fallbackMins.length]);
      const assigned = [];
      if (idx === 0 && wOla && remaining > 0) assigned.push(wOla.id);
      if (idx === 1 && wEwa && remaining > 0) assigned.push(wEwa.id);
      return {
        id: `WAVE-${carrier.toUpperCase().replace(/[^A-Z0-9]/g, '')}`,
        carrier,
        totalPacks,
        packedPacks,
        cutoffMin,
        cutoffClockLabel: cutMap[carrier] || formatEtaClock(cutoffMin),
        dock: docks[idx % docks.length],
        assignedWorkerIds: assigned,
        rampWorkerId: null
      };
    }).sort((a, b) => a.cutoffMin - b.cutoffMin);

    // Seed real initial worker tasks matching live WMS queues
    if (wOla && waves[0] && (waves[0].totalPacks - waves[0].packedPacks) > 0) {
      if (!waves[0].assignedWorkerIds.includes(wOla.id)) waves[0].assignedWorkerIds.push(wOla.id);
      const rem0 = waves[0].totalPacks - waves[0].packedPacks;
      wOla.tasks.push(createStepTask('pack_carrier', {
        id: `TSK-LIVE-${waves[0].id}`,
        carrier: waves[0].carrier,
        dock: waves[0].dock,
        qty: rem0,
        refId: waves[0].id,
        etaMin: waves[0].cutoffMin,
        status: 'in_progress',
        assignedBy: 'Kolejka WMS'
      }));
      wOla.scannerInbox.push({
        id: 'MSG-LIVE-1',
        time: nowTimeStr(),
        priority: 'high',
        title: `Bieżąca fala ${waves[0].carrier} (${rem0} zam.)`,
        body: `Otwarte zamówienia ${waves[0].carrier} z WMS. Odbiór na ${waves[0].dock} za ${waves[0].cutoffMin} min.`,
        ack: false
      });
    }
    if (wEwa && waves[1] && (waves[1].totalPacks - waves[1].packedPacks) > 0) {
      if (!waves[1].assignedWorkerIds.includes(wEwa.id)) waves[1].assignedWorkerIds.push(wEwa.id);
      const rem1 = waves[1].totalPacks - waves[1].packedPacks;
      wEwa.tasks.push(createStepTask('pack_carrier', {
        id: `TSK-LIVE-${waves[1].id}`,
        carrier: waves[1].carrier,
        dock: waves[1].dock,
        qty: rem1,
        refId: waves[1].id,
        etaMin: waves[1].cutoffMin,
        status: 'in_progress',
        assignedBy: 'Kolejka WMS'
      }));
    }

    const openInbound = liveInbound.filter(d => d.st !== 'done');
    const deliveries = openInbound.slice(0, 4).map((d, idx) => {
      const pallets = Math.max(1, Math.round(Number(d.qty || 40) / 30));
      const etaMin = d.st === 'wait' ? 10 : (35 + idx * 30);
      const assigned = idx === 0 && wPiotr ? [wPiotr.id] : [];
      return {
        id: d.id || `DEL-${idx + 1}`,
        supplier: d.sup || 'Dostawca',
        pallets,
        dock: `Brama ${d.dock || 1}`,
        etaMin,
        status: d.st === 'wait' ? 'at_dock' : 'arriving',
        delayMin: 0,
        assignedWorkerIds: assigned,
        notes: `${d.qty || 0} szt. (${d.sku || 'towar'}) · awizo ${d.time || ''}`
      };
    });

    if (wPiotr && deliveries[0]) {
      wPiotr.tasks.push(createStepTask('receive_delivery', {
        id: `TSK-LIVE-${deliveries[0].id}`,
        supplier: deliveries[0].supplier,
        dock: deliveries[0].dock,
        pallets: deliveries[0].pallets,
        refId: deliveries[0].id,
        etaMin: deliveries[0].etaMin,
        status: 'in_progress',
        assignedBy: 'Kolejka WMS'
      }));
    }

    const openReturns = liveReturns.filter(r => !r.st);
    const doneReturns = liveReturns.filter(r => Boolean(r.st));
    const returnsQueue = {
      id: 'RET-LIVE',
      pendingCount: openReturns.length,
      processedCount: doneReturns.length,
      estMinutes: Math.max(15, openReturns.length * 6),
      assignedWorkerId: null
    };

    const machines = liveGear.length ? liveGear.map((g, idx) => {
      const isFork = /wózek|wozek|widł/i.test(g.name || g.type || '');
      const isPast = g.next && g.next <= refToday;
      const stVal = g.st === 'bad' ? 'fault' : (isPast ? 'inspection_due' : 'ok');
      return {
        id: `MCH-WMS-${g.id ?? idx}`,
        name: g.name,
        type: g.type || 'Sprzęt',
        requiresUdt: isFork && !/palet/i.test(g.name || ''),
        requiresMachines: true,
        status: stVal,
        nextCheck: g.next || addDaysIso(30),
        note: stVal === 'fault'
          ? 'Zgłoszona usterka w zakładce Sprzęt — wymaga kontroli przed pracą'
          : (stVal === 'inspection_due' ? 'Przekroczony termin przeglądu w rejestrze Sprzętu' : `Następny przegląd: ${g.next || '-'}`),
        assignedWorkerId: null
      };
    }) : [
      { id: 'MCH-FORK-2', name: 'Wózek widłowy #2', type: 'Wózek widłowy', requiresUdt: true, requiresMachines: true, status: 'inspection_due', nextCheck: refToday, note: 'Wymagany przegląd hamulców i baterii', assignedWorkerId: null }
    ];

    const openPacksCount = liveOrders.filter(o => o.status !== 'sent').length;
    const faultCount = machines.filter(m => m.status !== 'ok').length;

    return {
      version: 2,
      dataMode: 'live',
      subTab: 'tower',
      autopilot: false,
      notifFilter: 'all',
      selectedScannerWorkerId: null,
      workers,
      waves,
      deliveries,
      returnsQueue,
      machines,
      notifications: [
        {
          id: 'NTF-LIVE-SYNC',
          time: nowTimeStr(),
          category: 'team',
          title: 'Zsynchronizowano z bieżącym stanem WMS',
          detail: `Odczytano na żywo: ${openPacksCount} otwartych zamówień (${liveOrders.length} łącznie), ${deliveries.length} dostaw, ${openReturns.length} zwrotów i ${faultCount} urządzeń wymagających kontroli.`
        }
      ],
      undoStack: [],
      lastDecisionLabel: ''
    };
  }

  function hasValidUdt(worker, refDate = todayIso()) {
    if (!worker?.certs?.udt?.active) return false;
    const exp = worker.certs.udt.expires;
    if (!exp) return false;
    return exp >= refDate;
  }

  function udtDaysLeft(worker, refDate = todayIso()) {
    if (!worker?.certs?.udt?.active || !worker?.certs?.udt?.expires) return null;
    return daysBetweenIso(refDate, worker.certs.udt.expires);
  }

  function isWorkerAvailable(worker, opts = {}) {
    if (!worker) return false;
    if (worker.status !== 'Aktywny') return false;
    const minLeft = opts.minShiftMins ?? MIN_SHIFT_MINS_FOR_ASSIGN;
    if (Number(worker.shiftMinsLeft ?? 180) < minLeft) return false;
    if (opts.requireUdt && !hasValidUdt(worker, opts.refDate || todayIso())) return false;
    if (opts.requireRampa && !worker.certs?.rampa) return false;
    if (opts.requireZwroty && !worker.certs?.zwroty) return false;
    if (opts.requireMaszyny && !worker.certs?.maszyny) return false;
    return true;
  }

  function createEngine(initialHostStaff = null, initialHostGear = null, opts = {}) {
    const persist = opts.persist !== false && typeof localStorage !== 'undefined';
    const liveHostCtx = opts.hostContext || (opts.useLiveWms ? readLiveHostContext() : null);
    let state = null;
    const recentFlash = new Map();
    const recentConfirm = new Map();

    const aiState = {
      loading: false,
      stageIndex: 0,
      mode: 'idle', // idle | live_ai | offline_fallback
      provider: '',
      model: '',
      analyzedAt: '',
      latencyMs: 0,
      summary: '',
      reasoning: '',
      liveRecommendations: [],
      rejectedNotes: []
    };

    function markWorkerFlash(workerId, withCheckmark = false) {
      const id = Number(workerId);
      recentFlash.set(id, Date.now() + 2200);
      if (withCheckmark) recentConfirm.set(id, Date.now() + 2600);
    }

    function isWorkerFlashing(workerId) {
      const exp = recentFlash.get(Number(workerId));
      if (!exp) return false;
      if (Date.now() > exp) {
        recentFlash.delete(Number(workerId));
        return false;
      }
      return true;
    }

    function isWorkerRecentlyConfirmed(workerId) {
      const exp = recentConfirm.get(Number(workerId));
      if (!exp) return false;
      if (Date.now() > exp) {
        recentConfirm.delete(Number(workerId));
        return false;
      }
      return true;
    }

    function load() {
      if (persist) {
        try {
          const raw = localStorage.getItem(LS_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.version === 2 && Array.isArray(parsed.workers) && Array.isArray(parsed.waves)) {
              state = parsed;
              syncWithHostStaff(initialHostStaff || liveHostCtx?.staff);
              if (state.dataMode === 'live' && liveHostCtx?.orders) {
                refreshLiveMetricsFromHost(liveHostCtx);
              }
              return;
            }
          }
        } catch {}
      }
      if (liveHostCtx && Array.isArray(liveHostCtx.orders) && liveHostCtx.orders.length) {
        state = buildLiveWmsState(liveHostCtx);
      } else {
        state = buildPeakScenarioState(initialHostStaff, initialHostGear, liveHostCtx?.leaves);
      }
      save();
    }

    function save() {
      if (!persist || !state) return;
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(state));
      } catch {}
    }

    function syncWithHostStaff(hostStaff) {
      if (!Array.isArray(hostStaff) || !state) return;
      for (const hs of hostStaff) {
        if (!state.workers.some(w => w.id === hs.id)) {
          state.workers.push({
            id: hs.id,
            name: hs.name,
            title: hs.role || 'Magazynier',
            role: hs.role === 'Pakowanie' ? 'Pakowanie' : hs.role === 'Przyjęcia' ? 'Przyjęcia' : 'Kompletacja',
            zone: hs.zone || 'Wszystkie',
            shiftCode: hs.shift || 'I',
            shiftStart: hs.shift === 'II' ? '14:00' : '06:00',
            shiftEnd: hs.shift === 'II' ? '22:00' : '14:00',
            breakSlot: hs.shift === 'II' ? '18:00-18:20' : '10:00-10:20',
            shiftMinsLeft: 200,
            stats: { packPerHour: 24, pickPerHour: 40, receivePerHour: 7, errorRate: 0.6 },
            certs: { udt: { active: Boolean(hs.udt), expires: hs.udt ? addDaysIso(180) : null }, rampa: true, zwroty: true, maszyny: Boolean(hs.udt) },
            status: 'Aktywny',
            tasks: [],
            scannerInbox: []
          });
        }
      }
    }

    function refreshLiveMetricsFromHost(ctx = readLiveHostContext()) {
      if (!state || state.dataMode !== 'live') return;
      if (Array.isArray(ctx.staff)) syncWithHostStaff(ctx.staff);
      if (Array.isArray(ctx.orders) && ctx.orders.length) {
        for (const wave of state.waves) {
          const cOrders = ctx.orders.filter(o => o.carrier === wave.carrier);
          if (cOrders.length) {
            wave.totalPacks = cOrders.length;
            wave.packedPacks = cOrders.filter(o => o.status === 'sent').length;
          }
        }
      }
      if (Array.isArray(ctx.returns)) {
        const pending = ctx.returns.filter(r => !r.st).length;
        const done = ctx.returns.filter(r => Boolean(r.st)).length;
        state.returnsQueue.pendingCount = pending;
        state.returnsQueue.processedCount = done;
      }
      if (Array.isArray(ctx.gear) && ctx.gear.length) {
        const refToday = todayIso();
        for (const g of ctx.gear) {
          const m = state.machines.find(x => x.name === g.name);
          if (m && !m.assignedWorkerId) {
            if (g.st === 'bad') m.status = 'fault';
            else if (g.next && g.next <= refToday) m.status = 'inspection_due';
          }
        }
      }
    }

    function pushUndo(label) {
      const snap = deepClone({
        workers: state.workers,
        waves: state.waves,
        deliveries: state.deliveries,
        returnsQueue: state.returnsQueue,
        machines: state.machines
      });
      state.undoStack.unshift({ id: `UNDO-${Date.now()}`, time: nowTimeStr(), label: stripEmoji(label), snap });
      if (state.undoStack.length > MAX_UNDO) state.undoStack.length = MAX_UNDO;
      state.lastDecisionLabel = stripEmoji(label);
    }

    function notify(category, title, detail, targetWorkerId = null) {
      state.notifications.unshift({
        id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        time: nowTimeStr(),
        category,
        title: stripEmoji(title),
        detail: stripEmoji(detail),
        targetWorkerId
      });
      if (state.notifications.length > MAX_NOTIFS) state.notifications.length = MAX_NOTIFS;
    }

    function notifyWorkerScanner(workerId, priority, title, body) {
      const w = state.workers.find(x => x.id === workerId);
      if (!w) return;
      w.scannerInbox.unshift({
        id: `SCN-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        time: nowTimeStr(),
        priority: priority || 'normal',
        title: stripEmoji(title),
        body: stripEmoji(body),
        ack: false
      });
      if (w.scannerInbox.length > 20) w.scannerInbox.length = 20;
    }

    function computeWaveMetric(wave, workersList = state.workers) {
      const remaining = Math.max(0, Number(wave.totalPacks || 0) - Number(wave.packedPacks || 0));
      const activeAssigned = (wave.assignedWorkerIds || [])
        .map(id => workersList.find(w => w.id === id))
        .filter(w => w && w.status === 'Aktywny');
      const combinedRatePerHour = activeAssigned.reduce((sum, w) => sum + Math.max(1, Number(w.stats?.packPerHour || 20)), 0);
      const cutoffMin = Math.max(0, Number(wave.cutoffMin || 0));
      const rampBuffer = remaining > 0 ? RAMP_BUFFER_MIN : 0;
      const unassigned = remaining > 0 && combinedRatePerHour <= 0;
      const neededMin = remaining <= 0
        ? 0
        : (unassigned ? null : Math.ceil((remaining / combinedRatePerHour) * 60 + rampBuffer));
      const effectivePackMin = Math.max(0, cutoffMin - rampBuffer);
      const capacityInWindow = effectivePackMin * (combinedRatePerHour / 60);
      const riskScorePct = remaining <= 0
        ? 150
        : (unassigned ? 0 : Math.round((capacityInWindow / remaining) * 100));
      const slackMin = remaining <= 0
        ? cutoffMin
        : (unassigned ? null : Math.round(cutoffMin - neededMin));
      const status = remaining <= 0
        ? 'ok'
        : (unassigned ? (cutoffMin <= 90 ? 'crit' : 'warn') : (riskScorePct > 110 ? 'ok' : (riskScorePct >= 90 ? 'warn' : 'crit')));

      return {
        id: wave.id,
        carrier: wave.carrier,
        dock: wave.dock,
        totalPacks: wave.totalPacks,
        packedPacks: wave.packedPacks,
        remaining,
        cutoffMin,
        cutoffClock: wave.cutoffClockLabel || formatEtaClock(cutoffMin),
        assignedWorkerIds: activeAssigned.map(w => w.id),
        assignedNames: activeAssigned.map(w => w.name),
        rampWorkerId: wave.rampWorkerId,
        rampWorkerName: workersList.find(w => w.id === wave.rampWorkerId && w.status === 'Aktywny')?.name || '',
        combinedRatePerHour,
        unassigned,
        neededMin: neededMin === null ? 999 : neededMin,
        neededMinRaw: neededMin,
        riskScorePct,
        slackMin: slackMin === null ? -cutoffMin : slackMin,
        slackMinRaw: slackMin,
        status
      };
    }

    function scorePackingCandidate(worker, targetWave, waveMetrics) {
      let cost = 0;
      const onDelayedDelivery = state.deliveries.some(d => d.status === 'delayed' && d.assignedWorkerIds.includes(worker.id));
      const onActiveDelivery = state.deliveries.some(d => (d.status === 'arriving' || d.status === 'at_dock') && d.assignedWorkerIds.includes(worker.id));
      const onOtherWave = waveMetrics.find(m => m.id !== targetWave.id && m.assignedWorkerIds.includes(worker.id));
      const hasOpenMachine = worker.tasks.some(t => t.kind === 'machine_inspection' && t.status !== 'done');
      const hasOpenReturns = worker.tasks.some(t => t.kind === 'process_returns' && t.status !== 'done');
      const isRampForUrgent = waveMetrics.some(m => m.cutoffMin <= 50 && m.rampWorkerId === worker.id);

      if (isRampForUrgent) cost += 200;
      if (hasOpenMachine) cost += 140;
      if (onActiveDelivery) cost += 110;
      if (onDelayedDelivery) cost -= 50;
      if (worker.role === 'Wolny / Przerwa' && !worker.tasks.some(t => t.status !== 'done')) cost -= 35;
      if (onOtherWave) {
        cost += onOtherWave.cutoffMin <= targetWave.cutoffMin + 20 ? 180 : 15;
      }
      if (hasOpenReturns) cost += 30;
      cost -= Number(worker.stats?.packPerHour || 20) * 1.4;
      return cost;
    }

    function analyze(refDate = todayIso()) {
      if(state.dataMode==='live'){
        const plan=wmsDispatchPlan();
        for(const row of plan){
          let w=state.waves.find(x=>x.carrier===row.carrier);
          if(!w){
            w={id:'WAVE-'+row.carrier.toUpperCase(),carrier:row.carrier,dock:'Brama '+(state.waves.length+1),assignedWorkerIds:[],rampWorkerId:null};
            state.waves.push(w);
          }
          w.cutoffClockLabel=row.clock;
          w.cutoffMin=Math.max(0,row.minutesLeft);
          w.packedPacks=Number(w.packedPacks)||0;
          w.totalPacks=row.count+w.packedPacks;
          
        }
      }
      const waveMetrics = state.waves
        .map(w => computeWaveMetric(w, state.workers))
        .sort((a, b) => a.cutoffMin - b.cutoffMin);

      const alerts = [];
      const localRecs = [];

      // UDT expiry alerts
      const udtAlerts = [];
      for (const w of state.workers) {
        const dLeft = udtDaysLeft(w, refDate);
        if (dLeft !== null && dLeft < 0) {
          udtAlerts.push({ workerId: w.id, workerName: w.name, daysLeft: dLeft, expired: true });
          alerts.push({
            id: `ALT-UDT-EXP-${w.id}`,
            severity: 'crit',
            title: `Wygasłe uprawnienia UDT: ${w.name}`,
            detail: `Certyfikat UDT wygasł (${w.certs.udt.expires}). Aktywna twarda blokada zadań wózkowych.`
          });
        } else if (dLeft !== null && dLeft <= UDT_WARN_DAYS) {
          udtAlerts.push({ workerId: w.id, workerName: w.name, daysLeft: dLeft, expired: false });
          alerts.push({
            id: `ALT-UDT-WARN-${w.id}`,
            severity: 'warn',
            title: `UDT wygasa za ${dLeft} dni: ${w.name}`,
            detail: `Termin ważności UDT: ${w.certs.udt.expires}. Zaplanuj odnowienie uprawnień.`
          });
        }
      }

      // Worker-reported scanner issues
      for (const w of state.workers) {
        for (const t of w.tasks) {
          if (t.status === 'issue') {
            alerts.push({
              id: `ALT-ISS-${t.id}`,
              severity: 'crit',
              title: `Problem zgłoszony przez ${w.name}`,
              detail: `${t.title}${t.issueNote ? ` — ${t.issueNote}` : ''}`
            });
          }
        }
      }

      // 1. Delayed delivery redeployment
      for (const del of state.deliveries) {
        if (del.status === 'delayed' && del.assignedWorkerIds.length > 0) {
          const urgentWave = waveMetrics.find(m => m.remaining > 0) || waveMetrics[0];
          const freedWorkers = del.assignedWorkerIds
            .map(id => state.workers.find(w => w.id === id))
            .filter(w => isWorkerAvailable(w));
          if (freedWorkers.length && urgentWave) {
            alerts.push({
              id: `ALT-DEL-DELAY-${del.id}`,
              severity: 'warn',
              title: `Opóźniona dostawa ${del.supplier} (+${del.delayMin || 90} min)`,
              detail: `Ekipa przyjęć (${freedWorkers.map(w => w.name).join(', ')}) może wesprzeć falę ${urgentWave.carrier}.`
            });
            const newRate = urgentWave.combinedRatePerHour + freedWorkers.reduce((s, w) => s + Number(w.stats.packPerHour || 24), 0);
            const afterNeeded = Math.ceil((urgentWave.remaining / Math.max(1, newRate)) * 60 + RAMP_BUFFER_MIN);
            const afterSlack = urgentWave.cutoffMin - afterNeeded;
            const afterRisk = Math.round((Math.max(0, urgentWave.cutoffMin - RAMP_BUFFER_MIN) * (newRate / 60) / Math.max(1, urgentWave.remaining)) * 100);
            localRecs.push({
              id: `REC-DELAY-${del.id}`,
              source: 'local',
              type: 'redeploy_delayed_delivery',
              priority: 100,
              severity: 'crit',
              title: `Przerzuć ekipę z opóźnionej dostawy do ${urgentWave.carrier}`,
              reason: `Dostawa ${del.supplier} opóźniona o +${del.delayMin || 90} min (ETA za ${del.etaMin} min). ${freedWorkers.map(w => w.name).join(', ')} wesprze pakowanie ${urgentWave.carrier}.`,
              beforeText: urgentWave.unassigned
                ? `${urgentWave.carrier}: brak przypisanego pakowacza`
                : `${urgentWave.carrier}: ${urgentWave.slackMin < 0 ? `${urgentWave.slackMin} min opóźnienia` : `+${urgentWave.slackMin} min zapasu`} (${urgentWave.riskScorePct}%)`,
              afterText: `${urgentWave.carrier}: ${afterSlack < 0 ? `${afterSlack} min` : `+${afterSlack} min zapasu`} (${afterRisk}%)`,
              payload: { deliveryId: del.id, targetWaveId: urgentWave.id, workerIds: freedWorkers.map(w => w.id) }
            });
          }
        } else if ((del.status === 'arriving' || del.status === 'at_dock') && del.pallets > 0) {
          const activeRec = del.assignedWorkerIds.map(id => state.workers.find(w => w.id === id)).filter(w => w && w.status === 'Aktywny');
          const recRate = activeRec.reduce((s, w) => s + Number(w.stats?.receivePerHour || 7), 0);
          const recNeededMin = recRate > 0 ? Math.ceil((del.pallets / recRate) * 60) : 999;
          const nextCarrierWindow = waveMetrics[1]?.cutoffMin || 90;
          if (!activeRec.length || recNeededMin > nextCarrierWindow) {
            const cand = state.workers
              .filter(w => isWorkerAvailable(w) && !del.assignedWorkerIds.includes(w.id) && !waveMetrics[0]?.assignedWorkerIds.includes(w.id))
              .sort((a, b) => (b.stats?.receivePerHour || 7) - (a.stats?.receivePerHour || 7))[0];
            if (cand) {
              localRecs.push({
                id: `REC-INB-${del.id}`,
                source: 'local',
                type: 'support_receiving',
                priority: 55,
                severity: 'warn',
                title: `Wsparcie przyjęć dostawy ${del.supplier}`,
                reason: `${del.pallets} palet na ${del.dock} (przyjazd za ${del.etaMin} min). Dołożenie ${cand.name} (${cand.stats.receivePerHour} pal./h) przyspieszy rozładunek.`,
                beforeText: `Przyjęcia: ${activeRec.length ? `${recNeededMin} min` : 'brak obsady'}`,
                afterText: `Przyjęcia: ${Math.ceil((del.pallets / (recRate + cand.stats.receivePerHour)) * 60)} min (+${cand.name})`,
                payload: { deliveryId: del.id, workerId: cand.id }
              });
            }
          }
        }
      }

      // 2. Carrier Cut-off SLA Protection
      const reservedForRec = new Set();
      for (const wm of waveMetrics) {
        if (wm.remaining <= 0) continue;
        if (wm.status === 'crit' || wm.status === 'warn') {
          alerts.push({
            id: `ALT-WAVE-${wm.id}`,
            severity: wm.status === 'crit' ? 'crit' : 'warn',
            title: wm.unassigned
              ? `Fala ${wm.carrier} wymaga przypisania pakowacza (${wm.remaining} paczek)`
              : (wm.status === 'crit'
                ? `Zagrożony cut-off ${wm.carrier} (${wm.cutoffMin} min, zapas ${wm.riskScorePct}%)`
                : `Napięty cut-off ${wm.carrier} (${wm.cutoffMin} min, zapas ${wm.riskScorePct}%)`),
            detail: wm.unassigned
              ? `${wm.remaining} paczek do odbioru za ${wm.cutoffMin} min (${wm.dock}). Obecnie brak przypisanego pakowacza.`
              : `${wm.remaining} paczek, potrzebne ${wm.neededMin} min (${wm.slackMin < 0 ? `${Math.abs(wm.slackMin)} min opóźnienia` : `+${wm.slackMin} min`}). Przypisani: ${wm.assignedNames.join(', ')}.`
          });

          const candidates = state.workers
            .filter(w => isWorkerAvailable(w) && !wm.assignedWorkerIds.includes(w.id) && !reservedForRec.has(w.id))
            .sort((a, b) => scorePackingCandidate(a, wm, waveMetrics) - scorePackingCandidate(b, wm, waveMetrics));

          const picked = [];
          let simRate = wm.combinedRatePerHour;
          const effMin = Math.max(1, wm.cutoffMin - RAMP_BUFFER_MIN);
          for (const c of candidates) {
            const curPct = Math.round(((effMin * (simRate / 60)) / wm.remaining) * 100);
            if (curPct > 110 && picked.length > 0) break;
            picked.push(c);
            simRate += Number(c.stats?.packPerHour || 24);
            if (picked.length >= 3) break;
          }

          if (picked.length) {
            picked.forEach(w => reservedForRec.add(w.id));
            const afterNeeded = Math.ceil((wm.remaining / Math.max(1, simRate)) * 60 + RAMP_BUFFER_MIN);
            const afterSlack = wm.cutoffMin - afterNeeded;
            const afterPct = Math.round(((Math.max(0, wm.cutoffMin - RAMP_BUFFER_MIN) * (simRate / 60)) / wm.remaining) * 100);

            localRecs.push({
              id: `REC-PACK-${wm.id}`,
              source: 'local',
              type: 'boost_carrier_pack',
              priority: wm.status === 'crit' ? 98 : 75,
              severity: wm.status === 'crit' ? 'crit' : 'warn',
              title: wm.unassigned
                ? `Przydziel pakowanie ${wm.carrier}: ${picked.map(w => w.name).join(', ')}`
                : `Dołóż wsparcie do pakowania ${wm.carrier}: ${picked.map(w => w.name).join(', ')}`,
              reason: wm.unassigned
                ? `Fala ${wm.carrier} (${wm.remaining} paczek, podjazd za ${wm.cutoffMin} min) nie ma jeszcze przypisanego pakowacza.`
                : `Dla ${wm.carrier} (${wm.remaining} paczek, podjazd za ${wm.cutoffMin} min) bieżąca przepustowość (${wm.combinedRatePerHour} pacz./h) daje ${wm.riskScorePct}% zapasu.`,
              beforeText: wm.unassigned
                ? `${wm.carrier}: brak przypisanego pakowacza`
                : `${wm.carrier}: ${wm.slackMin < 0 ? `${wm.slackMin} min opóźnienia` : `+${wm.slackMin} min`} (${wm.riskScorePct}%)`,
              afterText: `${wm.carrier}: ${afterSlack >= 0 ? `+${afterSlack} min zapasu` : `${afterSlack} min`} (${afterPct}%) po dołożeniu ${picked.map(w => w.name).join(', ')}`,
              payload: { waveId: wm.id, workerIds: picked.map(w => w.id) }
            });
          }
        }

        if (wm.cutoffMin <= 55 && !wm.rampWorkerName) {
          const rampCand = state.workers
            .filter(w => isWorkerAvailable(w, { requireRampa: true }) && !wm.assignedWorkerIds.includes(w.id) && !reservedForRec.has(w.id))
            .sort((a, b) => {
              const aPref = a.role === 'Rampa / Wydania' ? -50 : (a.role === 'Wolny / Przerwa' ? -20 : 0);
              const bPref = b.role === 'Rampa / Wydania' ? -50 : (b.role === 'Wolny / Przerwa' ? -20 : 0);
              return (aPref + a.tasks.filter(t => t.status !== 'done').length * 20) - (bPref + b.tasks.filter(t => t.status !== 'done').length * 20);
            })[0];

          if (rampCand) {
            reservedForRec.add(rampCand.id);
            alerts.push({
              id: `ALT-RAMP-${wm.id}`,
              severity: 'warn',
              title: `Brak obsady rampy dla wydania ${wm.carrier} (${wm.dock})`,
              detail: `Na 10 min przed podjazdem ${wm.carrier} potrzebna osoba do skanowania manifestu i przekazania paczek kierowcy.`
            });
            localRecs.push({
              id: `REC-RAMP-${wm.id}`,
              source: 'local',
              type: 'assign_ramp_handover',
              priority: 90,
              severity: 'warn',
              title: `Wyznacz ${rampCand.name} do wydania ${wm.carrier} na ${wm.dock}`,
              reason: `Posiada uprawnienia Rampa, nie osłabia pakowania i zabezpieczy 10-minutowy bufor wydania manifestu ${wm.carrier}.`,
              beforeText: `${wm.dock} (${wm.carrier}): brak wyznaczonej osoby`,
              afterText: `${wm.dock} (${wm.carrier}): ${rampCand.name} · start 10 min przed podjazdem`,
              payload: { waveId: wm.id, workerId: rampCand.id }
            });
          }
        }
      }

      // 3. Machine inspection / fault with HARD UDT LOCK
      for (const m of state.machines) {
        if ((m.status === 'inspection_due' || m.status === 'fault') && !m.assignedWorkerId) {
          alerts.push({
            id: `ALT-MCH-${m.id}`,
            severity: m.status === 'fault' ? 'crit' : 'warn',
            title: m.status === 'fault' ? `Usterka urządzenia: ${m.name}` : `Wymagany przegląd: ${m.name}`,
            detail: `${m.note || m.type}${m.requiresUdt ? ' (wymagane ważne UDT)' : ''}.`
          });

          const mCand = state.workers
            .filter(w => isWorkerAvailable(w, { requireUdt: m.requiresUdt, requireMaszyny: m.requiresMachines, refDate }) && !reservedForRec.has(w.id))
            .sort((a, b) => a.tasks.filter(t => t.status !== 'done').length - b.tasks.filter(t => t.status !== 'done').length)[0]
            || state.workers
              .filter(w => isWorkerAvailable(w, { requireUdt: m.requiresUdt, requireMaszyny: m.requiresMachines, refDate }))
              .sort((a, b) => a.tasks.filter(t => t.status !== 'done').length - b.tasks.filter(t => t.status !== 'done').length)[0];

          if (mCand) {
            reservedForRec.add(mCand.id);
            localRecs.push({
              id: `REC-MCH-${m.id}`,
              source: 'local',
              type: 'assign_machine_inspection',
              priority: m.status === 'fault' ? 88 : 70,
              severity: m.status === 'fault' ? 'crit' : 'warn',
              title: `Wyślij ${mCand.name} do kontroli: ${m.name}`,
              reason: m.requiresUdt
                ? `${mCand.name} posiada ważne uprawnienia UDT (do ${mCand.certs.udt.expires}) oraz kwalifikacje BHP/Maszyny.`
                : `${mCand.name} posiada uprawnienia Maszyny/BHP i może wykonać kontrolę.`,
              beforeText: `${m.name}: ${m.status === 'fault' ? 'usterka bez obsady' : 'przegląd bez obsady'}`,
              afterText: `${m.name}: kontrola krok po kroku przypisana → ${mCand.name}`,
              payload: { machineId: m.id, workerId: mCand.id }
            });
          } else if (m.requiresUdt) {
            alerts.push({
              id: `ALT-MCH-NOUDT-${m.id}`,
              severity: 'crit',
              title: `Blokada UDT: brak operatora do ${m.name}`,
              detail: 'Żaden dostępny pracownik na zmianie nie posiada ważnego certyfikatu UDT — przydział zablokowany ze względów BHP.'
            });
          }
        }
      }

      // 4. Returns queue assignment
      if (state.returnsQueue.pendingCount > 0 && !state.returnsQueue.assignedWorkerId) {
        const retCand = state.workers
          .filter(w => isWorkerAvailable(w, { requireZwroty: true }) && !reservedForRec.has(w.id) && !waveMetrics[0]?.assignedWorkerIds.includes(w.id))
          .sort((a, b) => {
            const aFree = a.role === 'Wolny / Przerwa' ? -30 : 0;
            const bFree = b.role === 'Wolny / Przerwa' ? -30 : 0;
            return (aFree + a.tasks.filter(t => t.status !== 'done').length * 15) - (bFree + b.tasks.filter(t => t.status !== 'done').length * 15);
          })[0];

        if (retCand) {
          reservedForRec.add(retCand.id);
          localRecs.push({
            id: 'REC-RET-TODAY',
            source: 'local',
            type: 'assign_returns',
            priority: 60,
            severity: 'info',
            title: `Przydziel ${state.returnsQueue.pendingCount} zwrotów → ${retCand.name}`,
            reason: `${retCand.name} ma uprawnienia do obsługi zwrotów i może przejąć kolejkę bez osłabiania najpilniejszej fali.`,
            beforeText: `Zwroty: ${state.returnsQueue.pendingCount} szt. bez obsady`,
            afterText: `Zwroty: ${retCand.name} (~${state.returnsQueue.estMinutes} min, 3 kroki)`,
            payload: { workerId: retCand.id }
          });
        }
      }

      // Merge live AI recommendations (validated) first when available
      const recommendations = [];
      if (aiState.mode === 'live_ai' && aiState.liveRecommendations.length) {
        for (const lr of aiState.liveRecommendations) recommendations.push(lr);
      } else {
        for (const r of localRecs) recommendations.push(r);
      }
      recommendations.sort((a, b) => b.priority - a.priority);

      const totalPacks = state.waves.reduce((s, w) => s + Number(w.totalPacks || 0), 0);
      const packedPacks = state.waves.reduce((s, w) => s + Number(w.packedPacks || 0), 0);
      const remainingPacks = Math.max(0, totalPacks - packedPacks);
      const activeWorkers = state.workers.filter(w => w.status === 'Aktywny').length;
      const riskWavesCount = waveMetrics.filter(w => w.status === 'crit').length;
      const machinesNeedingCheck = state.machines.filter(m => m.status === 'inspection_due' || m.status === 'fault').length;

      return {
        kpis: {
          totalPacks,
          packedPacks,
          remainingPacks,
          activeWorkers,
          totalWorkers: state.workers.length,
          riskWavesCount,
          pendingReturns: state.returnsQueue.pendingCount,
          machinesNeedingCheck,
          udtAlertsCount: udtAlerts.length
        },
        waveMetrics,
        alerts,
        recommendations,
        localRecommendations: localRecs,
        udtAlerts
      };
    }

    function buildLiveSnapshot(refDate = todayIso()) {
      const a = analyze(refDate);
      return {
        dataMode: state.dataMode,
        clock: nowTimeStr(),
        kpis: a.kpis,
        waves: a.waveMetrics.map(w => ({
          id: w.id,
          carrier: w.carrier,
          dock: w.dock,
          remaining: w.remaining,
          totalPacks: w.totalPacks,
          cutoffMin: w.cutoffMin,
          unassigned: w.unassigned,
          riskScorePct: w.riskScorePct,
          status: w.status,
          assignedPackers: w.assignedNames,
          rampWorker: w.rampWorkerName || null
        })),
        workers: state.workers.map(w => ({
          id: w.id,
          name: w.name,
          role: w.role,
          status: w.status,
          zone: w.zone,
          shift: `${w.shiftCode} (${w.shiftStart}-${w.shiftEnd})`,
          shiftMinsLeft: w.shiftMinsLeft,
          packPerHour: w.stats.packPerHour,
          pickPerHour: w.stats.pickPerHour,
          receivePerHour: w.stats.receivePerHour,
          udtValid: hasValidUdt(w, refDate),
          udtExpires: w.certs?.udt?.expires || null,
          certs: { rampa: Boolean(w.certs?.rampa), zwroty: Boolean(w.certs?.zwroty), maszyny: Boolean(w.certs?.maszyny) },
          openTasks: w.tasks.filter(t => t.status !== 'done').map(t => t.title)
        })),
        deliveries: state.deliveries.map(d => ({
          id: d.id,
          supplier: d.supplier,
          pallets: d.pallets,
          dock: d.dock,
          etaMin: d.etaMin,
          status: d.status,
          delayMin: d.delayMin || 0,
          assignedWorkers: d.assignedWorkerIds.map(id => state.workers.find(w => w.id === id)?.name).filter(Boolean)
        })),
        returnsQueue: {
          pendingCount: state.returnsQueue.pendingCount,
          assignedWorker: state.workers.find(w => w.id === state.returnsQueue.assignedWorkerId)?.name || null
        },
        machines: state.machines.map(m => ({
          id: m.id,
          name: m.name,
          status: m.status,
          requiresUdt: Boolean(m.requiresUdt),
          assignedWorker: state.workers.find(w => w.id === m.assignedWorkerId)?.name || null
        }))
      };
    }

    function matchWorkerByName(name) {
      const q = stripEmoji(name).toLowerCase();
      if (!q) return null;
      return state.workers.find(w => w.name.toLowerCase() === q)
        || state.workers.find(w => w.name.toLowerCase().includes(q) || q.includes(w.name.toLowerCase()))
        || state.workers.find(w => q.split(/\s+/).some(part => part.length > 2 && w.name.toLowerCase().includes(part)))
        || null;
    }

    function validateAiActions(rawActions = [], refDate = todayIso()) {
      const waveMetrics = state.waves.map(w => computeWaveMetric(w, state.workers));
      const validated = [];
      const rejected = [];
      let idx = 0;

      for (const raw of (Array.isArray(rawActions) ? rawActions : [])) {
        idx++;
        const type = String(raw?.type || '').trim();
        const w = matchWorkerByName(raw?.workerName || '');
        if (!w) {
          rejected.push(`Pominięto nieznanego pracownika: ${stripEmoji(raw?.workerName || '?')}`);
          continue;
        }
        if (!isWorkerAvailable(w, { refDate })) {
          rejected.push(`Pominięto ${w.name} (niedostępny lub koniec zmiany < ${MIN_SHIFT_MINS_FOR_ASSIGN} min).`);
          continue;
        }
        const customSteps = Array.isArray(raw?.steps) && raw.steps.length
          ? raw.steps.map(humanizeAiText).filter(Boolean)
          : undefined;
        const reason = humanizeAiText(raw?.reason || 'Rekomendacja modelu AI na podstawie bieżącego obciążenia magazynu.');

        if (type === 'boost_carrier_pack') {
          const wm = waveMetrics.find(x => raw.carrier && x.carrier.toLowerCase() === String(raw.carrier).toLowerCase())
            || waveMetrics.find(x => x.status !== 'ok')
            || waveMetrics[0];
          if (!wm || wm.assignedWorkerIds.includes(w.id)) continue;
          const newRate = wm.combinedRatePerHour + Number(w.stats.packPerHour || 24);
          const afterNeeded = Math.ceil((Math.max(1, wm.remaining) / Math.max(1, newRate)) * 60 + RAMP_BUFFER_MIN);
          const afterSlack = wm.cutoffMin - afterNeeded;
          const afterPct = Math.round(((Math.max(0, wm.cutoffMin - RAMP_BUFFER_MIN) * (newRate / 60)) / Math.max(1, wm.remaining)) * 100);
          validated.push({
            id: `AI-REC-${idx}-${wm.id}-${w.id}`,
            source: 'ai',
            type,
            priority: wm.status === 'crit' ? 99 : 80,
            severity: wm.status === 'crit' ? 'crit' : 'warn',
            title: `Dołóż ${w.name} do pakowania ${wm.carrier}`,
            reason,
            beforeText: wm.unassigned ? `${wm.carrier}: brak przypisanego pakowacza` : `${wm.carrier}: ${wm.riskScorePct}% (${wm.slackMin >= 0 ? '+' : ''}${wm.slackMin} min)`,
            afterText: humanizeAiText(raw.expectedEffect) || `${wm.carrier}: ${afterPct}% (${afterSlack >= 0 ? '+' : ''}${afterSlack} min zapasu)`,
            payload: { waveId: wm.id, workerIds: [w.id], steps: customSteps }
          });
        } else if (type === 'assign_ramp_handover') {
          if (!w.certs?.rampa) {
            rejected.push(`Zablokowano rampę dla ${w.name} (brak uprawnień Rampa).`);
            continue;
          }
          const wm = waveMetrics.find(x => raw.carrier && x.carrier.toLowerCase() === String(raw.carrier).toLowerCase())
            || waveMetrics.find(x => !x.rampWorkerName)
            || waveMetrics[0];
          if (!wm) continue;
          validated.push({
            id: `AI-REC-${idx}-RAMP-${wm.id}-${w.id}`,
            source: 'ai',
            type,
            priority: 92,
            severity: 'warn',
            title: `Wyznacz ${w.name} na rampę ${wm.carrier} (${wm.dock})`,
            reason,
            beforeText: `${wm.dock} (${wm.carrier}): brak obsady rampy`,
            afterText: humanizeAiText(raw.expectedEffect) || `${wm.dock}: ${w.name} zabezpieczy wydanie manifestu`,
            payload: { waveId: wm.id, workerId: w.id, steps: customSteps }
          });
        } else if (type === 'redeploy_delayed_delivery') {
          const del = state.deliveries.find(d => d.status === 'delayed') || state.deliveries[0];
          const wm = waveMetrics.find(x => raw.carrier && x.carrier.toLowerCase() === String(raw.carrier).toLowerCase()) || waveMetrics[0];
          if (!del || !wm) continue;
          validated.push({
            id: `AI-REC-${idx}-DEL-${del.id}-${w.id}`,
            source: 'ai',
            type,
            priority: 100,
            severity: 'crit',
            title: `Przerzuć ${w.name} z dostawy ${del.supplier} do ${wm.carrier}`,
            reason,
            beforeText: `Dostawa ${del.supplier}: opóźniona`,
            afterText: humanizeAiText(raw.expectedEffect) || `${w.name} wzmocni pakowanie ${wm.carrier}`,
            payload: { deliveryId: del.id, targetWaveId: wm.id, workerIds: [w.id], steps: customSteps }
          });
        } else if (type === 'support_receiving') {
          const del = state.deliveries.find(d => raw.target && d.supplier.toLowerCase().includes(String(raw.target).toLowerCase())) || state.deliveries[0];
          if (!del) continue;
          validated.push({
            id: `AI-REC-${idx}-INB-${del.id}-${w.id}`,
            source: 'ai',
            type,
            priority: 65,
            severity: 'warn',
            title: `Wsparcie przyjęć: ${w.name} → ${del.supplier}`,
            reason,
            beforeText: `${del.supplier} (${del.dock}): ${del.pallets} pal.`,
            afterText: humanizeAiText(raw.expectedEffect) || `Szybszy rozładunek z ${w.name}`,
            payload: { deliveryId: del.id, workerId: w.id, steps: customSteps }
          });
        } else if (type === 'assign_returns') {
          if (!w.certs?.zwroty) {
            rejected.push(`Pominięto zwroty dla ${w.name} (brak uprawnień Zwroty).`);
            continue;
          }
          if (state.returnsQueue.pendingCount <= 0) continue;
          validated.push({
            id: `AI-REC-${idx}-RET-${w.id}`,
            source: 'ai',
            type,
            priority: 62,
            severity: 'info',
            title: `Przydziel zwroty (${state.returnsQueue.pendingCount} szt.) → ${w.name}`,
            reason,
            beforeText: `Zwroty: ${state.returnsQueue.pendingCount} szt. oczekuje`,
            afterText: humanizeAiText(raw.expectedEffect) || `${w.name} obsłuży kolejkę zwrotów`,
            payload: { workerId: w.id, steps: customSteps }
          });
        } else if (type === 'assign_machine_inspection') {
          const m = state.machines.find(x => raw.target && x.name.toLowerCase().includes(String(raw.target).toLowerCase()))
            || state.machines.find(x => (x.status === 'fault' || x.status === 'inspection_due') && !x.assignedWorkerId);
          if (!m) continue;
          if (m.requiresUdt && !hasValidUdt(w, refDate)) {
            rejected.push(`Blokada UDT: odrzucono propozycję AI dla ${w.name} (${m.name} wymaga ważnego UDT).`);
            continue;
          }
          if (m.requiresMachines && !w.certs?.maszyny) {
            rejected.push(`Odrzucono kontrolę ${m.name} dla ${w.name} (brak uprawnień Maszyny/BHP).`);
            continue;
          }
          validated.push({
            id: `AI-REC-${idx}-MCH-${m.id}-${w.id}`,
            source: 'ai',
            type,
            priority: m.status === 'fault' ? 89 : 72,
            severity: m.status === 'fault' ? 'crit' : 'warn',
            title: `Kontrola ${m.name} → ${w.name}`,
            reason,
            beforeText: `${m.name}: wymaga kontroli`,
            afterText: humanizeAiText(raw.expectedEffect) || `${w.name}${m.requiresUdt ? ' (ważne UDT)' : ''} wykona przegląd BHP`,
            payload: { machineId: m.id, workerId: w.id, steps: customSteps }
          });
        }
      }
      return { validated, rejected };
    }

    async function runLiveAiAnalysis(onProgress = null) {
      if (state.dataMode === 'live') refreshLiveMetricsFromHost();
      const snapshot = buildLiveSnapshot();
      aiState.loading = true;
      aiState.stageIndex = 0;
      if (typeof onProgress === 'function') onProgress(aiState);

      const stageTimer = typeof setInterval === 'function' ? setInterval(() => {
        aiState.stageIndex = Math.min(2, aiState.stageIndex + 1);
        if (typeof onProgress === 'function') onProgress(aiState);
      }, 900) : null;

      const clearStage = () => { if (stageTimer && typeof clearInterval === 'function') clearInterval(stageTimer); };

      try {
        if (typeof fetch !== 'function') throw new Error('offline');
        const lang = isDe() ? 'de' : 'pl';
        let data = null;

        const r1 = await fetch('/api/ai/labor-analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ snapshot, lang })
        });
        if (r1.status === 404 || r1.status === 405) {
          // Fallback to existing /api/ai/chat if server was not restarted yet
          const chatRes = await fetch('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: [
                {
                  role: 'system',
                  content: 'Jesteś dyspozytorem magazynu WMS. Zwróć WYŁĄCZNIE czysty JSON bez markdown i bez emoji: {"summary":"1-2 zdania","reasoning":"2-3 zdania z liczbami","actions":[{"type":"boost_carrier_pack|assign_ramp_handover|redeploy_delayed_delivery|support_receiving|assign_returns|assign_machine_inspection","workerName":"Dokładne imię i nazwisko z listy pracowników","carrier":"DPD|InPost|DHL|UPS","target":"nazwa dostawy lub maszyny","reason":"powód","steps":["Krok 1","Krok 2","Krok 3"],"expectedEffect":"efekt"}]}. Zadania wymagające UDT tylko dla aktywnych operatorów z ważnym UDT. ZAKAZ TECHNICZNYCH NAZW ZMIENNYCH: nigdy nie używaj w tekście nazw pól z JSON (np. riskWavesCount, packPerHour, carrierId, cutoffMin, udtValid, requiresUdt) — pisz wyłącznie naturalnym językiem kierownika magazynu.'
                },
                { role: 'user', content: `LIVE_WMS_SNAPSHOT=${JSON.stringify(snapshot).slice(0, 10000)}` }
              ],
              maxTokens: 900,
              temperature: 0.15
            })
          });
          const chatJson = await chatRes.json();
          if (!chatRes.ok || !chatJson.ok) throw new Error(chatJson.error || 'AI offline');
          const raw = String(chatJson.message?.content || '').trim();
          let parsed = {};
          try {
            const c = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
            const s = c.indexOf('{');
            const e = c.lastIndexOf('}');
            if (s >= 0 && e > s) parsed = JSON.parse(c.slice(s, e + 1));
          } catch {}
          data = {
            ok: true,
            provider: chatJson.provider || 'opencode',
            resolvedModel: chatJson.resolvedModel || '',
            latencyMs: chatJson.latencyMs || 0,
            analyzedAt: new Date().toISOString(),
            summary: humanizeAiText(parsed.summary || raw.slice(0, 220)),
            reasoning: humanizeAiText(parsed.reasoning || ''),
            actions: Array.isArray(parsed.actions) ? parsed.actions : []
          };
        } else {
          data = await r1.json();
          if (!r1.ok || !data.ok) throw new Error(data.error || 'AI offline');
        }

        const { validated, rejected } = validateAiActions(data.actions || []);
        const providerNice = /opencode/i.test(data.provider || '') ? 'OpenCode' : (data.provider || 'AI WMS');
        aiState.loading = false;
        aiState.mode = 'live_ai';
        aiState.provider = providerNice;
        aiState.model = data.resolvedModel || '';
        aiState.analyzedAt = nowTimeStr();
        aiState.latencyMs = Number(data.latencyMs || 0);
        aiState.summary = humanizeAiText(data.summary || 'Model AI przeanalizował aktualny stan magazynu.');
        aiState.reasoning = humanizeAiText(data.reasoning || '');
        aiState.liveRecommendations = validated;
        aiState.rejectedNotes = rejected;
        clearStage();

        notify('ai', `Analiza AI zakończona (${providerNice})`, `${aiState.summary}${validated.length ? ` Propozycje: ${validated.length}.` : ''}`);
        wmsLogSafe('AI Dyspozytor', `Analiza ${providerNice}: ${validated.length} propozycji przesunięć`);
        save();
        if (typeof onProgress === 'function') onProgress(aiState);
        return { ok: true, aiState };
      } catch (err) {
        clearStage();
        const localA = analyze();
        aiState.loading = false;
        aiState.mode = 'offline_fallback';
        aiState.provider = 'Tryb lokalny (offline)';
        aiState.model = 'SLA Cut-off Engine';
        aiState.analyzedAt = nowTimeStr();
        aiState.latencyMs = 0;
        aiState.summary = localA.recommendations.length
          ? `Silnik lokalny wykrył ${localA.recommendations.length} propozycji optymalizacji dla bieżącego stanu zmiany.`
          : 'Wszystkie aktywne fale, dostawy i stanowiska mieszczą się w bezpiecznych limitach czasu.';
        aiState.reasoning = `Backend AI chwilowo niedostępny (${stripEmoji(err?.message || 'offline')}). Zastosowano lokalny model matematyczny SLA i walidację UDT.`;
        aiState.liveRecommendations = [];
        aiState.rejectedNotes = [];
        if (typeof onProgress === 'function') onProgress(aiState);
        return { ok: false, offline: true, aiState };
      }
    }

    function executeRecommendationInternal(rec, refDate = todayIso()) {
      if (!rec) return { ok: false, error: 'Brak rekomendacji.' };
      const customSteps = Array.isArray(rec.payload?.steps) && rec.payload.steps.length ? rec.payload.steps : undefined;

      if (rec.type === 'boost_carrier_pack') {
        const wave = state.waves.find(w => w.id === rec.payload.waveId);
        if (!wave) return { ok: false, error: 'Nie znaleziono fali kurierskiej.' };
        const addedNames = [];
        for (const wid of (rec.payload.workerIds || [])) {
          const w = state.workers.find(x => x.id === wid);
          if (!isWorkerAvailable(w)) continue;
          for (const ow of state.waves) {
            if (ow.id !== wave.id) ow.assignedWorkerIds = ow.assignedWorkerIds.filter(id => id !== wid);
          }
          if (!wave.assignedWorkerIds.includes(wid)) wave.assignedWorkerIds.push(wid);
          w.role = 'Pakowanie';
          const rem = Math.max(1, wave.totalPacks - wave.packedPacks);
          if (!w.tasks.some(t => t.refId === wave.id && t.kind === 'pack_carrier' && t.status !== 'done')) {
            w.tasks.unshift(createStepTask('pack_carrier', {
              carrier: wave.carrier, dock: wave.dock, qty: rem, refId: wave.id, etaMin: wave.cutoffMin, steps: customSteps, status: 'in_progress', assignedBy: 'Dyspozytor AI'
            }));
          }
          notifyWorkerScanner(wid, 'high', `Pilne: Wesprzyj pakowanie ${wave.carrier}`, `Podjazd za ${wave.cutoffMin} min (${wave.dock}). Dołącz do fali ${wave.carrier} (${rem} paczek) i odhaczaj kolejne kroki.`);
          markWorkerFlash(wid, true);
          addedNames.push(w.name);
        }
        if (!addedNames.length) return { ok: false, error: 'Brak dostępnych pracowników.' };
        notify('ai', `Wzmocniono falę ${wave.carrier}`, `Przydzielono: ${addedNames.join(', ')}. ${rec.afterText}`);
        wmsLogSafe('Dyspozytor', `Fala ${wave.carrier}: przydzielono ${addedNames.join(', ')}`);
        return { ok: true, summary: `Przydzielono ${addedNames.join(', ')} do pakowania ${wave.carrier}.` };
      }

      if (rec.type === 'assign_ramp_handover') {
        const wave = state.waves.find(w => w.id === rec.payload.waveId);
        const w = state.workers.find(x => x.id === rec.payload.workerId);
        if (!wave || !isWorkerAvailable(w, { requireRampa: true })) return { ok: false, error: 'Brak pracownika z uprawnieniami Rampa.' };
        wave.rampWorkerId = w.id;
        w.role = 'Rampa / Wydania';
        if (!w.tasks.some(t => t.refId === wave.id && t.kind === 'ramp_handover' && t.status !== 'done')) {
          w.tasks.unshift(createStepTask('ramp_handover', {
            carrier: wave.carrier, dock: wave.dock, refId: wave.id, etaMin: Math.max(5, wave.cutoffMin - 10), steps: customSteps, status: 'pending', assignedBy: 'Dyspozytor AI'
          }));
        }
        notifyWorkerScanner(w.id, 'high', `Wydanie kurierowi ${wave.carrier} (${wave.dock})`, `Zgłoś się na ${wave.dock} na 10 min przed podjazdem (${wave.cutoffClockLabel || formatEtaClock(wave.cutoffMin)}). Zeskanuj manifest i przekaż paczki.`);
        markWorkerFlash(w.id, true);
        notify('ai', `Wyznaczono obsadę rampy dla ${wave.carrier}`, `${w.name} obsłuży ${wave.dock} i wydanie manifestu ${wave.carrier}.`, w.id);
        wmsLogSafe('Dyspozytor', `Rampa ${wave.dock} (${wave.carrier}): ${w.name}`);
        return { ok: true, summary: `${w.name} wyznaczony na ${wave.dock} dla ${wave.carrier}.` };
      }

      if (rec.type === 'redeploy_delayed_delivery') {
        const del = state.deliveries.find(d => d.id === rec.payload.deliveryId);
        const wave = state.waves.find(w => w.id === rec.payload.targetWaveId);
        if (!del || !wave) return { ok: false, error: 'Brak dostawy lub fali docelowej.' };
        const movedNames = [];
        for (const wid of (rec.payload.workerIds || [])) {
          const w = state.workers.find(x => x.id === wid);
          if (!isWorkerAvailable(w)) continue;
          del.assignedWorkerIds = del.assignedWorkerIds.filter(id => id !== wid);
          w.tasks = w.tasks.filter(t => !(t.refId === del.id && t.kind === 'receive_delivery' && t.status !== 'done'));
          if (!wave.assignedWorkerIds.includes(wid)) wave.assignedWorkerIds.push(wid);
          w.role = 'Pakowanie';
          const rem = Math.max(1, wave.totalPacks - wave.packedPacks);
          w.tasks.unshift(createStepTask('pack_carrier', {
            carrier: wave.carrier, dock: wave.dock, qty: rem, refId: wave.id, etaMin: wave.cutoffMin, steps: customSteps, status: 'in_progress', assignedBy: 'Dyspozytor AI'
          }));
          notifyWorkerScanner(wid, 'high', `Zmiana zadania: dostawa ${del.supplier} opóźniona`, `Dostawa przesunięta o +${del.delayMin || 90} min. Przejdź od razu do pakowania ${wave.carrier} (${wave.dock}).`);
          markWorkerFlash(wid, true);
          movedNames.push(w.name);
        }
        if (!movedNames.length) return { ok: false, error: 'Brak osób do przesunięcia.' };
        notify('ai', `Przerzut z opóźnionej dostawy → ${wave.carrier}`, `Zwolniono ${movedNames.join(', ')} z przyjęć (${del.supplier}) i przekierowano do pakowania ${wave.carrier}.`);
        wmsLogSafe('Dyspozytor', `Przerzut ${movedNames.join(', ')} z opóźnionej dostawy do ${wave.carrier}`);
        return { ok: true, summary: `Przekierowano ${movedNames.join(', ')} z dostawy ${del.supplier} do ${wave.carrier}.` };
      }

      if (rec.type === 'support_receiving') {
        const del = state.deliveries.find(d => d.id === rec.payload.deliveryId);
        const w = state.workers.find(x => x.id === rec.payload.workerId);
        if (!del || !isWorkerAvailable(w)) return { ok: false, error: 'Brak dostawy lub pracownika.' };
        if (!del.assignedWorkerIds.includes(w.id)) del.assignedWorkerIds.push(w.id);
        w.role = 'Przyjęcia';
        w.tasks.unshift(createStepTask('receive_delivery', {
          supplier: del.supplier, dock: del.dock, pallets: del.pallets, refId: del.id, etaMin: del.etaMin, steps: customSteps, status: 'pending', assignedBy: 'Dyspozytor AI'
        }));
        notifyWorkerScanner(w.id, 'normal', `Wsparcie przyjęć: ${del.supplier}`, `Zgłoś się na ${del.dock} (${del.pallets} pal., przyjazd za ${del.etaMin} min).`);
        markWorkerFlash(w.id, true);
        notify('ai', `Wsparcie przyjęć: ${del.supplier}`, `${w.name} dołączył do rozładunku na ${del.dock}.`, w.id);
        wmsLogSafe('Dyspozytor', `Wsparcie przyjęć ${del.supplier}: ${w.name}`);
        return { ok: true, summary: `${w.name} przydzielony do przyjęcia ${del.supplier}.` };
      }

      if (rec.type === 'assign_returns') {
        const w = state.workers.find(x => x.id === rec.payload.workerId);
        if (!isWorkerAvailable(w, { requireZwroty: true })) return { ok: false, error: 'Brak pracownika z uprawnieniami Zwroty.' };
        state.returnsQueue.assignedWorkerId = w.id;
        w.role = 'Zwroty';
        w.tasks.unshift(createStepTask('process_returns', {
          qty: state.returnsQueue.pendingCount, refId: state.returnsQueue.id, etaMin: state.returnsQueue.estMinutes, steps: customSteps, status: 'in_progress', assignedBy: 'Dyspozytor AI'
        }));
        notifyWorkerScanner(w.id, 'normal', `Obsługa zwrotów (${state.returnsQueue.pendingCount} szt.)`, 'Sprawdź stan zwracanych towarów, oznacz decyzję (powrót na stan / uszkodzony) i zaksięguj.');
        markWorkerFlash(w.id, true);
        notify('ai', `Przydzielono zwroty (${state.returnsQueue.pendingCount} szt.)`, `${w.name} przejął kolejkę zwrotów.`, w.id);
        wmsLogSafe('Dyspozytor', `Zwroty (${state.returnsQueue.pendingCount} szt.): ${w.name}`);
        return { ok: true, summary: `${w.name} przejął ${state.returnsQueue.pendingCount} zwrotów.` };
      }

      if (rec.type === 'assign_machine_inspection') {
        const m = state.machines.find(x => x.id === rec.payload.machineId);
        const w = state.workers.find(x => x.id === rec.payload.workerId);
        if (!m || !w) return { ok: false, error: 'Brak urządzenia lub pracownika.' };
        if (m.requiresUdt && !hasValidUdt(w, refDate)) {
          return { ok: false, blockedUdt: true, error: `Blokada UDT: ${w.name} nie posiada ważnych uprawnień UDT dla ${m.name}.` };
        }
        if (!isWorkerAvailable(w, { requireUdt: m.requiresUdt, requireMaszyny: m.requiresMachines, refDate })) {
          return { ok: false, error: `${w.name} nie spełnia wymagań dla kontroli ${m.name}.` };
        }
        m.assignedWorkerId = w.id;
        w.role = 'Kontrola maszyn / BHP';
        w.tasks.unshift(createStepTask('machine_inspection', {
          machineName: m.name, refId: m.id, requiresUdt: m.requiresUdt, etaMin: 15, steps: customSteps, status: 'in_progress', assignedBy: 'Dyspozytor AI'
        }));
        notifyWorkerScanner(w.id, 'high', `Kontrola BHP: ${m.name}`, `${m.note || 'Wykonaj przegląd przed dopuszczeniem do pracy.'} Odhacz wszystkie kroki na skanerze.`);
        markWorkerFlash(w.id, true);
        notify('ai', `Kontrola maszyny: ${m.name}`, `Wyznaczono ${w.name}${m.requiresUdt ? ' (ważne UDT)' : ''} do przeglądu ${m.name}.`, w.id);
        wmsLogSafe('Dyspozytor', `Kontrola ${m.name}: ${w.name}`);
        return { ok: true, summary: `${w.name} wyznaczony do kontroli ${m.name}.` };
      }

      return { ok: false, error: 'Nieznany typ rekomendacji.' };
    }

    function applyRecommendation(recId, refDate = todayIso()) {
      const analysis = analyze(refDate);
      const rec = analysis.recommendations.find(r => r.id === recId);
      if (!rec) return { ok: false, error: 'Rekomendacja jest już nieaktualna.' };
      pushUndo(rec.title);
      const res = executeRecommendationInternal(rec, refDate);
      if (!res.ok) {
        state.undoStack.shift();
      } else if (aiState.mode === 'live_ai') {
        aiState.liveRecommendations = aiState.liveRecommendations.filter(r => r.id !== recId);
      }
      save();
      return res;
    }

    function applyAllRecommendations(label = 'Zastosowano pełny plan Dyspozytora AI', refDate = todayIso()) {
      const initial = analyze(refDate);
      if (!initial.recommendations.length) {
        return { ok: true, appliedCount: 0, summaries: [], message: 'Wszystkie procesy są już optymalnie obsadzone.' };
      }
      pushUndo(label);
      const summaries = [];
      let guard = 0;
      while (guard < 12) {
        guard++;
        const cur = analyze(refDate);
        if (!cur.recommendations.length) break;
        const nextRec = cur.recommendations[0];
        const res = executeRecommendationInternal(nextRec, refDate);
        if (aiState.mode === 'live_ai') {
          aiState.liveRecommendations = aiState.liveRecommendations.filter(r => r.id !== nextRec.id);
        }
        if (!res.ok) continue;
        summaries.push(res.summary);
      }
      if (!summaries.length) state.undoStack.shift();
      save();
      return { ok: true, appliedCount: summaries.length, summaries };
    }

    function undoLastDecision() {
      const entry = state.undoStack.shift();
      if (!entry) return { ok: false, error: 'Brak decyzji AI do cofnięcia.' };
      state.workers = entry.snap.workers;
      state.waves = entry.snap.waves;
      state.deliveries = entry.snap.deliveries;
      state.returnsQueue = entry.snap.returnsQueue;
      state.machines = entry.snap.machines;
      state.lastDecisionLabel = state.undoStack[0]?.label || '';
      aiState.liveRecommendations = [];
      if (aiState.mode === 'live_ai') aiState.mode = 'idle';
      notify('team', 'Cofnięto decyzję', `Przywrócono stan sprzed: ${entry.label}.`);
      wmsLogSafe('Dyspozytor', `Cofnięto decyzję: ${entry.label}`);
      save();
      return { ok: true, undoneLabel: entry.label };
    }

    function assignManualTask({ workerId, kind, title, refId, qty, carrier, dock, zone, priority, steps, supplier, pallets, machineName, requiresUdt, etaMin }, refDate = todayIso()) {
      const w = state.workers.find(x => x.id === Number(workerId));
      if (!w) return { ok: false, error: 'Nie znaleziono pracownika.' };
      if (w.status !== 'Aktywny') return { ok: false, error: `${w.name} ma status „${w.status}” i nie może przyjąć zadania.` };
      const needUdt = Boolean(requiresUdt || (kind === 'machine_inspection' && /wózek|wozek|widł|widl/i.test(machineName || title || '')));
      if (needUdt && !hasValidUdt(w, refDate)) {
        notify('crit', `Blokada UDT przy ręcznym przydziale (${w.name})`, `Zadanie „${title || machineName || kind}” wymaga ważnych uprawnień UDT.`, w.id);
        save();
        return { ok: false, blockedUdt: true, error: `Twarda blokada UDT: ${w.name} nie ma ważnego certyfikatu UDT.` };
      }

      const cleanSteps = Array.isArray(steps)
        ? steps.map(s => stripEmoji(s)).filter(Boolean)
        : undefined;

      pushUndo(`Ręczne zadanie → ${w.name}`);
      const task = createStepTask(kind, {
        title,
        refId,
        qty,
        carrier,
        dock: dock || zone,
        zone: zone || dock || w.zone,
        priority: priority || 'high',
        steps: cleanSteps && cleanSteps.length ? cleanSteps : undefined,
        supplier,
        pallets,
        machineName,
        requiresUdt: needUdt,
        etaMin,
        status: 'in_progress',
        assignedBy: 'Menedżer'
      });
      w.role = task.role;
      if (zone && String(zone).trim()) w.zone = stripEmoji(zone);
      w.tasks.unshift(task);
      markWorkerFlash(w.id, true);
      window.wmsOpsLog?.({
        eventType: 'TASK_ASSIGN',
        entityType: 'task',
        entityId: task.id || refId || kind,
        title: `Przydzielono ${w.name}: ${task.title || kind}`,
        fromLoc: 'DYSPOZYTOR',
        toLoc: w.zone || 'HALA',
        carrier: carrier || '',
        zone: w.zone || ''
      });

      if (kind === 'pack_carrier') {
        const wave = state.waves.find(x => (refId && x.id === refId) || (carrier && x.carrier.toLowerCase() === String(carrier).toLowerCase()));
        if (wave) {
          task.refId = wave.id;
          if (!wave.assignedWorkerIds.includes(w.id)) wave.assignedWorkerIds.push(w.id);
        }
      } else if (kind === 'ramp_handover') {
        const wave = state.waves.find(x => (refId && x.id === refId) || (carrier && x.carrier.toLowerCase() === String(carrier).toLowerCase()));
        if (wave) {
          task.refId = wave.id;
          wave.rampWorkerId = w.id;
        }
      } else if (kind === 'receive_delivery' && refId) {
        const del = state.deliveries.find(x => x.id === refId);
        if (del && !del.assignedWorkerIds.includes(w.id)) del.assignedWorkerIds.push(w.id);
      } else if (kind === 'process_returns') {
        state.returnsQueue.assignedWorkerId = w.id;
      } else if (kind === 'machine_inspection' && refId) {
        const m = state.machines.find(x => x.id === refId);
        if (m) m.assignedWorkerId = w.id;
      }

      notifyWorkerScanner(w.id, priority === 'normal' ? 'normal' : 'high', `Nowe zadanie od menedżera: ${task.title}`, `Rozpocznij realizację i odhacz kolejne ${task.steps.length} kroki na skanerze.`);
      notify('team', `Przydzielono zadanie → ${w.name}`, task.title, w.id);
      wmsLogSafe('Dyspozytor', `${w.name}: ${task.title}`);
      save();
      return { ok: true, task };
    }

    function simulateEvent(eventType, refDate = todayIso()) {
      let summary = '';
      if (eventType === 'delayed_delivery') {
        const del = state.deliveries.find(d => d.status !== 'done') || state.deliveries[0];
        if (del) {
          del.status = 'delayed';
          del.delayMin = (del.delayMin || 0) + 90;
          del.etaMin = (del.etaMin || 15) + 90;
          summary = `Dostawa ${del.supplier} opóźniona o +90 min (nowy ETA za ${del.etaMin} min).`;
          notify('crit', 'Zdarzenie: Opóźniona dostawa (+90 min)', `${del.supplier} (${del.dock}) opóźni się. Ekipa przyjęć może wesprzeć pakowanie.`);
        }
      } else if (eventType === 'dpd_surge') {
        const dpd = state.waves.find(w => w.carrier === 'DPD') || state.waves[0];
        if (dpd) {
          dpd.totalPacks += 15;
          summary = `Napłynęło +15 pilnych paczek ${dpd.carrier} (razem ${dpd.totalPacks} paczek, podjazd za ${dpd.cutoffMin} min).`;
          notify('crit', `Zdarzenie: Nagły napływ +15 paczek ${dpd.carrier}`, summary);
        }
      } else if (eventType === 'machine_fault') {
        const m = state.machines.find(x => x.status === 'ok') || state.machines[0];
        if (m) {
          m.status = 'fault';
          m.assignedWorkerId = null;
          m.note = 'Zgłoszona usterka podczas pracy zmiany — wymagana natychmiastowa kontrola';
          summary = `Usterka urządzenia: ${m.name}${m.requiresUdt ? ' (wymagane UDT)' : ''}.`;
          notify('crit', `Zdarzenie: Usterka ${m.name}`, summary);
        }
      } else if (eventType === 'worker_unavailable') {
        const target = state.workers.find(w => w.status === 'Aktywny' && w.role === 'Pakowanie')
          || state.workers.find(w => w.status === 'Aktywny');
        if (target) {
          target.status = 'L4/Urlop';
          target.role = 'Wolny / Przerwa';
          for (const wave of state.waves) {
            wave.assignedWorkerIds = wave.assignedWorkerIds.filter(id => id !== target.id);
            if (wave.rampWorkerId === target.id) wave.rampWorkerId = null;
          }
          for (const del of state.deliveries) {
            del.assignedWorkerIds = del.assignedWorkerIds.filter(id => id !== target.id);
          }
          if (state.returnsQueue.assignedWorkerId === target.id) state.returnsQueue.assignedWorkerId = null;
          for (const m of state.machines) {
            if (m.assignedWorkerId === target.id) m.assignedWorkerId = null;
          }
          summary = `${target.name} zgłosił niedostępność (L4 / pilna przerwa). Zadania wymagają przejęcia.`;
          notify('crit', `Zdarzenie: ${target.name} niedostępny`, summary, target.id);
        }
      } else {
        return { ok: false, error: 'Nieznany typ zdarzenia.' };
      }

      aiState.liveRecommendations = [];
      if (aiState.mode === 'live_ai') aiState.mode = 'idle';

      let autopilotResult = null;
      if (state.autopilot) {
        autopilotResult = applyAllRecommendations(`Autopilot AI po zdarzeniu: ${eventType}`, refDate);
      }
      save();
      return { ok: true, summary, autopilotResult, analysis: analyze(refDate) };
    }

    function setAutopilot(enabled, refDate = todayIso()) {
      state.autopilot = Boolean(enabled);
      notify('ai', state.autopilot ? 'Włączono tryb Autopilot AI' : 'Przełączono na tryb Sugestii (1-Click)',
        state.autopilot ? 'Dyspozytor AI będzie automatycznie przegrupowywać zespół i wysyłać powiadomienia.' : 'Propozycje AI wymagają zatwierdzenia jednym kliknięciem.');
      let autoRes = null;
      if (state.autopilot) {
        autoRes = applyAllRecommendations('Autopilot AI: automatyczne wyrównanie zmiany', refDate);
      }
      save();
      return { ok: true, autopilot: state.autopilot, autoRes };
    }

    function updateTaskStep(workerId, taskId, action, payload = {}) {
      const w = state.workers.find(x => x.id === Number(workerId));
      if (!w) return { ok: false, error: 'Nie znaleziono pracownika.' };
      const task = w.tasks.find(t => t.id === taskId);
      if (!task) return { ok: false, error: 'Nie znaleziono zadania.' };

      if (action === 'start') {
        task.status = 'in_progress';
        notify('team', `${w.name} rozpoczął zadanie`, task.title, w.id);
      } else if (action === 'advance_next_step') {
        const nextStep = task.steps.find(s => !s.done);
        if (nextStep) {
          nextStep.done = true;
          if (task.status === 'pending') task.status = 'in_progress';
          if (task.steps.every(s => s.done)) finishTaskEffects(w, task);
        }
      } else if (action === 'toggle_step') {
        const step = task.steps.find(s => s.id === payload.stepId) || task.steps[Number(payload.stepIndex || 0)];
        if (step) {
          step.done = !step.done;
          if (task.status === 'pending' && step.done) task.status = 'in_progress';
          if (task.steps.every(s => s.done)) {
            finishTaskEffects(w, task);
          }
        }
      } else if (action === 'complete') {
        task.steps.forEach(s => { s.done = true; });
        finishTaskEffects(w, task);
      } else if (action === 'report_issue') {
        task.status = 'issue';
        task.issueNote = stripEmoji(payload.note || 'Zgłoszono problem ze skanera pracownika');
        notify('crit', `Zgłoszenie ze skanera (${w.name})`, `${task.title}: ${task.issueNote}`, w.id);
        wmsLogSafe('Dyspozytor', `Zgłoszenie problemu (${w.name}): ${task.issueNote}`);
        if (task.kind === 'machine_inspection' && task.refId) {
          const m = state.machines.find(x => x.id === task.refId);
          if (m) { m.status = 'fault'; m.note = task.issueNote; }
        }
        if (state.autopilot) {
          applyAllRecommendations(`Autopilot AI po zgłoszeniu problemu przez ${w.name}`);
        }
      }
      save();
      return { ok: true, task };
    }

    function finishTaskEffects(w, task) {
      task.status = 'done';
      markWorkerFlash(w.id, true);
      notify('team', `${w.name} zakończył zadanie`, task.title, w.id);
      wmsLogSafe('Dyspozytor', `${w.name} zakończył: ${task.title}`);
      if (task.kind === 'pack_carrier' && task.refId) {
        const wave = state.waves.find(x => x.id === task.refId);
        if (wave) {
          const remaining = Math.max(0, wave.totalPacks - wave.packedPacks);
          const share = Math.max(1, Math.ceil(remaining / Math.max(1, wave.assignedWorkerIds.length)));
          wave.packedPacks = Math.min(wave.totalPacks, wave.packedPacks + share);
        }
      } else if (task.kind === 'receive_delivery' && task.refId) {
        const del = state.deliveries.find(x => x.id === task.refId);
        if (del) { del.status = 'done'; del.assignedWorkerIds = []; }
      } else if (task.kind === 'process_returns') {
        state.returnsQueue.processedCount += state.returnsQueue.pendingCount;
        state.returnsQueue.pendingCount = 0;
        state.returnsQueue.assignedWorkerId = null;
      } else if (task.kind === 'machine_inspection' && task.refId) {
        const m = state.machines.find(x => x.id === task.refId);
        if (m) {
          m.status = 'ok';
          m.nextCheck = addDaysIso(90);
          m.assignedWorkerId = null;
          m.note = `Zatwierdzono przez ${w.name} (${nowTimeStr()})`;
        }
      }
    }

    function ackScannerMessage(workerId, msgId) {
      const w = state.workers.find(x => x.id === Number(workerId));
      const m = w?.scannerInbox?.find(x => x.id === msgId);
      if (m) m.ack = true;
      save();
    }

    function setWorkerStatus(workerId, newStatus) {
      if (!STATUSES.includes(newStatus)) return { ok: false };
      const w = state.workers.find(x => x.id === Number(workerId));
      if (!w) return { ok: false };
      pushUndo(`Zmiana statusu ${w.name} → ${newStatus}`);
      w.status = newStatus;
      if (newStatus !== 'Aktywny') {
        w.role = 'Wolny / Przerwa';
        for (const wave of state.waves) {
          wave.assignedWorkerIds = wave.assignedWorkerIds.filter(id => id !== w.id);
          if (wave.rampWorkerId === w.id) wave.rampWorkerId = null;
        }
        for (const del of state.deliveries) del.assignedWorkerIds = del.assignedWorkerIds.filter(id => id !== w.id);
        if (state.returnsQueue.assignedWorkerId === w.id) state.returnsQueue.assignedWorkerId = null;
        for (const m of state.machines) if (m.assignedWorkerId === w.id) m.assignedWorkerId = null;
      }
      notify('team', `Status pracownika: ${w.name}`, `Nowy status: ${newStatus}`, w.id);
      markWorkerFlash(w.id, true);
      if (state.autopilot && newStatus !== 'Aktywny') {
        applyAllRecommendations(`Autopilot AI: zastępstwo za ${w.name}`);
      }
      save();
      return { ok: true };
    }

    function setWorkerRoleAndStatus(workerId, { role, status, zone } = {}) {
      const w = state.workers.find(x => x.id === Number(workerId));
      if (!w) return { ok: false, error: 'Nie znaleziono pracownika.' };
      const nextStatus = status && STATUSES.includes(status) ? status : w.status;
      const nextRole = role && ROLES.includes(role) ? role : w.role;
      const nextZone = zone && String(zone).trim() ? stripEmoji(zone) : w.zone;
      pushUndo(`Zmiana roli/statusu ${w.name} → ${nextRole} (${nextStatus})`);
      w.status = nextStatus;
      w.role = nextStatus === 'Aktywny' ? nextRole : 'Wolny / Przerwa';
      w.zone = nextZone;
      if (nextStatus !== 'Aktywny') {
        for (const wave of state.waves) {
          wave.assignedWorkerIds = wave.assignedWorkerIds.filter(id => id !== w.id);
          if (wave.rampWorkerId === w.id) wave.rampWorkerId = null;
        }
        for (const del of state.deliveries) del.assignedWorkerIds = del.assignedWorkerIds.filter(id => id !== w.id);
        if (state.returnsQueue.assignedWorkerId === w.id) state.returnsQueue.assignedWorkerId = null;
        for (const m of state.machines) if (m.assignedWorkerId === w.id) m.assignedWorkerId = null;
      }
      markWorkerFlash(w.id, true);
      notifyWorkerScanner(w.id, 'normal', `Zmiana przydziału: ${w.role}`, `Status: ${w.status} · Strefa: ${w.zone}.`);
      notify('team', `Zmieniono rolę/status: ${w.name}`, `${w.role} · ${w.status} · ${w.zone}`, w.id);
      wmsLogSafe('Dyspozytor', `${w.name}: ${w.role} (${w.status})`);
      if (state.autopilot && nextStatus !== 'Aktywny') {
        applyAllRecommendations(`Autopilot AI: zastępstwo za ${w.name}`);
      }
      save();
      return { ok: true, worker: w };
    }

    function updateWave(waveId, patch = {}) {
      const wave = state.waves.find(w => w.id === waveId);
      if (!wave) return { ok: false };
      if (patch.totalPacks !== undefined) wave.totalPacks = Math.max(0, Number(patch.totalPacks) || 0);
      if (patch.packedPacks !== undefined) wave.packedPacks = Math.max(0, Math.min(wave.totalPacks, Number(patch.packedPacks) || 0));
      if (patch.cutoffMin !== undefined) wave.cutoffMin = Math.max(5, Number(patch.cutoffMin) || 5);
      if (patch.handedOver !== undefined) wave.handedOver = Boolean(patch.handedOver);
      save();
      return { ok: true, wave };
    }

    function ensureDemoWaveOrders(wave) {
      const total = Math.max(0, Number(wave.totalPacks || 0));
      if (!Array.isArray(wave.demoOrders)) wave.demoOrders = [];
      const channels = ['Allegro Smart!', 'Sklep WWW', 'Allegro Lokalnie', 'Hurtownia B2B', 'Amazon DE'];
      const clients = ['Jan Kowalski', 'Karolina Zielińska', 'BiuroTech Sp. z o.o.', 'Michał Nowak', 'Magda Wiśniewska', 'ProDom Sklep', 'Tomasz Kamiński', 'Studio Forma', 'Ewelina Dąbrowska', 'Krzysztof Mazur'];
      const tag = String(wave.carrier || 'CAR').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      while (wave.demoOrders.length < total) {
        const idx = wave.demoOrders.length;
        wave.demoOrders.push({
          id: `ZAM-${tag}-${String(101 + idx)}`,
          cust: clients[idx % clients.length],
          channel: channels[idx % channels.length],
          itemsCount: 1 + (idx % 3),
          qtyTotal: 1 + ((idx * 2) % 5),
          packed: idx < Number(wave.packedPacks || 0)
        });
      }
      if (wave.demoOrders.length > total) wave.demoOrders.length = total;
      return wave.demoOrders;
    }

    function getWaveOrders(waveId) {
      const wave = state.waves.find(w => w.id === waveId);
      if (!wave) return [];
      const firstAssignedName = (wave.assignedWorkerIds || [])
        .map(id => state.workers.find(w => w.id === id && w.status === 'Aktywny')?.name)
        .filter(Boolean)[0] || '';
      const rampName = state.workers.find(w => w.id === wave.rampWorkerId && w.status === 'Aktywny')?.name || '';

      const hostCtx = readLiveHostContext();
      const hostOrders = Array.isArray(hostCtx.orders) && hostCtx.orders.length
        ? hostCtx.orders
        : (Array.isArray(liveHostCtx?.orders) ? liveHostCtx.orders : []);

      if (state.dataMode === 'live' && hostOrders.length) {
        const matching = hostOrders.filter(o => o.carrier === wave.carrier);
        return matching.map((o) => {
          const items = Array.isArray(o.items) ? o.items : [];
          const itemsCount = items.length || 1;
          const qtyTotal = items.reduce((s, it) => s + Math.max(1, Number(it.qty || 1)), 0) || 1;
          const packed = o.status === 'sent';
          const stKey = packed ? (rampName ? 'on_ramp' : 'packed') : (o.status === 'pack' ? 'packing' : 'to_pack');
          return {
            id: o.id,
            cust: o.cust || tr('Klient detaliczny', 'Privatkunde'),
            channel: o.storeName || (o.city ? `${o.city}${o.cc ? ' (' + o.cc + ')' : ''}` : tr('Zamówienie WMS', 'WMS-Auftrag')),
            itemsCount,
            qtyTotal,
            packed,
            statusKey: stKey,
            assignee: o.assignee || firstAssignedName || '',
            isRealOrder: true
          };
        });
      }

      const demoList = ensureDemoWaveOrders(wave);
      return demoList.map((d, idx) => {
        const stKey = d.packed ? (rampName ? 'on_ramp' : 'packed') : (idx === wave.packedPacks && firstAssignedName ? 'packing' : 'to_pack');
        return {
          id: d.id,
          cust: d.cust,
          channel: d.channel,
          itemsCount: d.itemsCount,
          qtyTotal: d.qtyTotal,
          packed: Boolean(d.packed),
          statusKey: stKey,
          assignee: firstAssignedName || '',
          isRealOrder: false
        };
      });
    }

    function toggleWaveOrderPacked(waveId, orderId) {
      const wave = state.waves.find(w => w.id === waveId);
      if (!wave) return { ok: false, error: 'Nie znaleziono fali.' };
      const hostCtx = readLiveHostContext();
      const hostOrders = Array.isArray(hostCtx.orders) && hostCtx.orders.length
        ? hostCtx.orders
        : (Array.isArray(liveHostCtx?.orders) ? liveHostCtx.orders : []);

      if (state.dataMode === 'live' && hostOrders.length) {
        const ord = hostOrders.find(o => o.id === orderId && o.carrier === wave.carrier);
        if (ord) {
          const nextPacked = ord.status !== 'sent';
          ord.status = nextPacked ? 'sent' : 'pack';
          if (nextPacked && !ord.track) {
            try { if (typeof mkTrack === 'function') ord.track = mkTrack(ord); } catch {}
          }
          const cOrders = hostOrders.filter(o => o.carrier === wave.carrier);
          wave.totalPacks = cOrders.length;
          wave.packedPacks = cOrders.filter(o => o.status === 'sent').length;
          notify('team', `${wave.carrier}: ${ord.id}`, nextPacked ? 'Oznaczono jako spakowane i gotowe na rampę.' : 'Cofnięto status pakowania do realizacji.');
          wmsLogSafe('Pakowanie', `${ord.id} (${wave.carrier}): ${nextPacked ? 'spakowane' : 'w trakcie'}`);
          save();
          return { ok: true, packed: nextPacked, wave };
        }
      }

      const demoList = ensureDemoWaveOrders(wave);
      const item = demoList.find(d => d.id === orderId);
      if (!item) return { ok: false, error: 'Nie znaleziono zamówienia w fali.' };
      item.packed = !item.packed;
      wave.packedPacks = demoList.filter(d => d.packed).length;
      notify('team', `${wave.carrier}: ${item.id}`, item.packed ? 'Oznaczono paczkę jako spakowaną.' : 'Przywrócono paczkę do pakowania.');
      wmsLogSafe('Pakowanie', `${item.id} (${wave.carrier}): ${item.packed ? 'spakowane' : 'do spakowania'}`);
      save();
      return { ok: true, packed: item.packed, wave };
    }

    function assignWorkerToWave(waveId, workerId, mode = 'pack') {
      const wave = state.waves.find(w => w.id === waveId);
      const w = state.workers.find(x => x.id === Number(workerId));
      if (!wave || !w) return { ok: false, error: 'Nie znaleziono fali lub pracownika.' };

      if (mode === 'remove_pack') {
        pushUndo(`Odłączono ${w.name} od fali ${wave.carrier}`);
        wave.assignedWorkerIds = wave.assignedWorkerIds.filter(id => id !== w.id);
        notify('team', `Zmiana obsady ${wave.carrier}`, `Odłączono ${w.name} od pakowania fali ${wave.carrier}.`, w.id);
        wmsLogSafe('Dyspozytor', `Odłączono ${w.name} od ${wave.carrier}`);
        save();
        return { ok: true, summary: `Odłączono ${w.name} od fali ${wave.carrier}.` };
      }

      if (!isWorkerAvailable(w)) {
        return { ok: false, error: `${w.name} jest obecnie niedostępny (${w.status}).` };
      }

      if (mode === 'ramp') {
        if (!w.certs?.rampa) return { ok: false, error: `${w.name} nie posiada uprawnień Rampa.` };
        pushUndo(`Rampa ${wave.carrier} → ${w.name}`);
        wave.rampWorkerId = w.id;
        w.role = 'Rampa / Wydania';
        if (!w.tasks.some(t => t.refId === wave.id && t.kind === 'ramp_handover' && t.status !== 'done')) {
          w.tasks.unshift(createStepTask('ramp_handover', {
            carrier: wave.carrier, dock: wave.dock, refId: wave.id, etaMin: Math.max(5, wave.cutoffMin - 10), status: 'pending', assignedBy: 'Menedżer'
          }));
        }
        markWorkerFlash(w.id, true);
        notifyWorkerScanner(w.id, 'high', `Wydanie kurierowi ${wave.carrier} (${wave.dock})`, `Wyznaczono Cię do obsługi rampy i skanowania manifestu ${wave.carrier} (podjazd za ${wave.cutoffMin} min).`);
        notify('team', `Wyznaczono rampę ${wave.carrier}`, `${w.name} obsłuży ${wave.dock}.`, w.id);
        wmsLogSafe('Dyspozytor', `Rampa ${wave.carrier} (${wave.dock}): ${w.name}`);
        save();
        return { ok: true, summary: `${w.name} wyznaczony na rampę ${wave.carrier}.` };
      }

      pushUndo(`Pakowanie ${wave.carrier} → ${w.name}`);
      if (!wave.assignedWorkerIds.includes(w.id)) wave.assignedWorkerIds.push(w.id);
      w.role = 'Pakowanie';
      const rem = Math.max(1, wave.totalPacks - wave.packedPacks);
      if (!w.tasks.some(t => t.refId === wave.id && t.kind === 'pack_carrier' && t.status !== 'done')) {
        w.tasks.unshift(createStepTask('pack_carrier', {
          carrier: wave.carrier, dock: wave.dock, qty: rem, refId: wave.id, etaMin: wave.cutoffMin, status: 'in_progress', assignedBy: 'Menedżer'
        }));
      }
      markWorkerFlash(w.id, true);
      notifyWorkerScanner(w.id, 'high', `Dołącz do pakowania ${wave.carrier}`, `Podjazd za ${wave.cutoffMin} min (${wave.dock}). Pozostało ${rem} paczek.`);
      notify('team', `Wzmocniono falę ${wave.carrier}`, `Dołożono ${w.name} (${w.stats.packPerHour} pacz./h).`, w.id);
      wmsLogSafe('Dyspozytor', `Pakowanie ${wave.carrier}: dołożono ${w.name}`);
      save();
      return { ok: true, summary: `Dołożono ${w.name} do pakowania ${wave.carrier}.` };
    }

    function loadPeakScenario(hostStaff = initialHostStaff, hostGear = initialHostGear) {
      const ctx = readLiveHostContext();
      state = buildPeakScenarioState(hostStaff || ctx.staff, hostGear || ctx.gear, ctx.leaves);
      aiState.mode = 'idle';
      aiState.liveRecommendations = [];
      save();
      return state;
    }

    function loadLiveWmsData(hostCtx = null) {
      const ctx = hostCtx || readLiveHostContext();
      if (ctx && Array.isArray(ctx.orders) && ctx.orders.length) {
        state = buildLiveWmsState(ctx);
      } else {
        state = buildPeakScenarioState(ctx?.staff || initialHostStaff, ctx?.gear || initialHostGear, ctx?.leaves);
      }
      aiState.mode = 'idle';
      aiState.liveRecommendations = [];
      save();
      return state;
    }

    function resetScenario(hostStaff = initialHostStaff, hostGear = initialHostGear) {
      return loadPeakScenario(hostStaff, hostGear);
    }

    function getAiContextSummary() {
      const a = analyze();
      const topWave = a.waveMetrics[0];
      const del = state.deliveries[0];
      const dueM = state.machines.filter(m => m.status !== 'ok').map(m => m.name);
      return [
        `DYSPOZYTOR(${state.dataMode}/${state.autopilot ? 'Autopilot' : 'Sugestie'}):`,
        `paczki=${a.kpis.remainingPacks}/${a.kpis.totalPacks}`,
        topWave ? `pilny=${topWave.carrier}(${topWave.remaining}pacz.,cut=${topWave.cutoffMin}m,zapas=${topWave.unassigned ? 'brak_obsady' : topWave.riskScorePct + '%'},status=${topWave.status})` : '',
        del ? `dostawa=${del.supplier}(${del.status},ETA=${del.etaMin}m)` : '',
        `zwroty=${a.kpis.pendingReturns}`,
        dueM.length ? `maszyny_do_kontroli=${dueM.join('/')}` : 'maszyny=OK',
        `rekomendacje=${a.recommendations.length}`
      ].filter(Boolean).join('; ');
    }

    load();

    return {
      getState: () => state,
      getAiState: () => aiState,
      syncWithHostStaff,
      refreshLiveMetricsFromHost,
      analyze,
      buildLiveSnapshot,
      validateAiActions,
      runLiveAiAnalysis,
      applyRecommendation,
      applyAllRecommendations,
      undoLastDecision,
      assignManualTask,
      simulateEvent,
      setAutopilot,
      updateTaskStep,
      ackScannerMessage,
      setWorkerStatus,
      setWorkerRoleAndStatus,
      isWorkerFlashing,
      isWorkerRecentlyConfirmed,
      updateWave,
      getWaveOrders,
      toggleWaveOrderPacked,
      assignWorkerToWave,
      loadPeakScenario,
      loadLiveWmsData,
      resetScenario,
      getAiContextSummary,
      hasValidUdt,
      udtDaysLeft,
      createStepTask,
      ROLES,
      STATUSES
    };
  }

  /* ==================== UI Renderer (Browser Integration) ==================== */

  let engine = null;

  function ensureEngine() {
    if (!engine) {
      const hostCtx = readLiveHostContext();
      engine = createEngine(hostCtx.staff, hostCtx.gear, { useLiveWms: true, hostContext: hostCtx });
    } else {
      const hostCtx = readLiveHostContext();
      if (hostCtx.staff) engine.syncWithHostStaff(hostCtx.staff);
      if (engine.getState().dataMode === 'live') engine.refreshLiveMetricsFromHost(hostCtx);
    }
    return engine;
  }

  function waveStatusDotHtml(w) {
    if (w.remaining <= 0) {
      return `<span class="ld-dot-stat is-ok"><i class="ld-dot is-ok"></i>${tr('Gotowe', 'Fertig')}</span>`;
    }
    if (w.unassigned) {
      const cls = w.status === 'crit' ? 'is-crit' : 'is-warn';
      const pulse = w.status === 'crit' ? ' is-pulse' : '';
      return `<span class="ld-dot-stat ${cls}"><i class="ld-dot ${cls}${pulse}"></i>${tr('Wymaga obsady', 'Besetzung nötig')}</span>`;
    }
    if (w.status === 'ok') {
      return `<span class="ld-dot-stat is-ok"><i class="ld-dot is-ok"></i>${tr('Bezpieczny', 'Sicher')}</span>`;
    }
    if (w.status === 'warn') {
      return `<span class="ld-dot-stat is-warn"><i class="ld-dot is-warn"></i>${tr('Na styk', 'Knapp')}</span>`;
    }
    return `<span class="ld-dot-stat is-crit"><i class="ld-dot is-crit is-pulse"></i>${tr('Pilne', 'Kritisch')}</span>`;
  }

  function workerStatusDotHtml(st, hasIssue = false) {
    if (hasIssue) return `<span class="ld-dot-stat is-crit"><i class="ld-dot is-crit is-pulse"></i>${tr('Zgłoszony problem', 'Problem gemeldet')}</span>`;
    if (st === 'Aktywny') return `<span class="ld-dot-stat is-ok"><i class="ld-dot is-ok"></i>${tr('Aktywny', 'Aktiv')}</span>`;
    if (st === 'Przerwa') return `<span class="ld-dot-stat is-warn"><i class="ld-dot is-warn"></i>${tr('Przerwa', 'Pause')}</span>`;
    return `<span class="ld-dot-stat is-muted"><i class="ld-dot is-off"></i>${tr('L4 / Urlop', 'Krank / Urlaub')}</span>`;
  }

  function shortStepLabel(label, maxLen = 30) {
    const s = String(label || '').trim();
    return s.length > maxLen ? s.slice(0, maxLen - 1).trimEnd() + '...' : s;
  }

  function renderStepTimelineHtml(task) {
    if (!task?.steps?.length) return '';
    const firstOpenIdx = task.steps.findIndex(s => !s.done);
    return `<div class="ld-stepper" aria-label="${tr('Oś kroków zadania', 'Aufgabenschritte')}">${task.steps.map((s, idx) => {
      const isDone = Boolean(s.done);
      const isCurr = !isDone && idx === firstOpenIdx && task.status !== 'done';
      const cls = isDone ? 'is-done' : (isCurr ? 'is-curr' : '');
      const stateTag = isDone ? ` ${svgIco('check')}` : (isCurr ? ` (${tr('w toku', 'läuft')})` : '');
      return `${idx > 0 ? '<span class="ld-stp-arrow" aria-hidden="true">/</span>' : ''}<span class="ld-stp ${cls}" title="${escHtml(s.label)}">${tr('Krok', 'Schritt')} ${idx + 1}${stateTag}</span>`;
    }).join('')}</div>`;
  }

  function computeTaskProgress(task, st) {
    const steps = Array.isArray(task?.steps) ? task.steps : [];
    const doneSteps = steps.filter(s => s.done).length;
    const totalSteps = steps.length || 1;
    const stepPct = Math.round((doneSteps / totalSteps) * 100);
    let counterLabel = `${doneSteps} / ${totalSteps} ${tr('kroków', 'Schritte')}`;
    let badgeLabel = task.carrier || task.dock || task.zone || '';
    let deadlineLabel = task.etaMin ? `${tr('cel za', 'Ziel in')} ${task.etaMin} min` : '';
    let pct = stepPct;

    if (task.refId && (task.kind === 'pack_carrier' || task.kind === 'ramp_handover')) {
      const wave = st?.waves?.find(x => x.id === task.refId);
      if (wave) {
        badgeLabel = `${wave.carrier} · ${wave.dock}`;
        deadlineLabel = `${tr('odbiór za', 'Abholung in')} ${wave.cutoffMin} min (${wave.cutoffClockLabel || formatEtaClock(wave.cutoffMin)})`;
        if (task.kind === 'pack_carrier' && wave.totalPacks > 0) {
          const wavePct = Math.round((wave.packedPacks / wave.totalPacks) * 100);
          counterLabel = `${wave.packedPacks} / ${wave.totalPacks} ${tr('paczek', 'Pakete')}`;
          pct = Math.max(stepPct, wavePct);
        }
      }
    } else if (task.refId && task.kind === 'receive_delivery') {
      const del = st?.deliveries?.find(x => x.id === task.refId);
      if (del) {
        badgeLabel = `${del.supplier} · ${del.dock}`;
        counterLabel = `${del.status === 'done' ? del.pallets : Math.round((doneSteps / totalSteps) * del.pallets)} / ${del.pallets} ${tr('pal.', 'Pal.')}`;
        deadlineLabel = del.status === 'delayed' ? `ETA +${del.delayMin || 90} min` : `ETA ${del.etaMin} min`;
      }
    } else if (task.kind === 'process_returns') {
      const rq = st?.returnsQueue;
      const tot = Math.max(1, (rq?.pendingCount || 0) + (rq?.processedCount || 0) || task.qty || 3);
      const done = rq ? rq.processedCount : Math.round((doneSteps / totalSteps) * tot);
      badgeLabel = tr('Strefa zwrotów', 'Retourenzone');
      counterLabel = `${done} / ${tot} ${tr('szt.', 'Stk.')}`;
    } else if (task.qty > 0) {
      const estDone = task.status === 'done' ? task.qty : Math.max(task.doneQty || 0, Math.round((doneSteps / totalSteps) * task.qty));
      counterLabel = `${estDone} / ${task.qty} ${task.kind === 'pick_wave' ? tr('linii', 'Pos.') : tr('szt.', 'Stk.')}`;
    }

    return { doneSteps, totalSteps, pct: Math.min(100, Math.max(0, pct)), counterLabel, badgeLabel, deadlineLabel };
  }

  function renderTaskStepsHtml(workerId, task, compact = false, st = null, lastCheckedStepId = '') {
    const prog = computeTaskProgress(task, st);
    const stCls = task.status === 'done' ? 'is-done' : task.status === 'issue' ? 'is-issue' : task.status === 'in_progress' ? 'is-active' : '';
    return `<div class="ld-task ${stCls}">
      <div class="ld-task-hd">
        <b>${escHtml(task.title)}</b>
        <span class="ld-task-meta">${escHtml(prog.counterLabel)} · ${prog.pct}%</span>
      </div>
      <div class="ld-bar"><i style="width:${prog.pct}%"></i></div>
      ${renderStepTimelineHtml(task)}
      ${compact ? '' : `<ol class="ld-steps" style="margin-top:8px">${task.steps.map((s, i) => `<li>
        <label class="ld-step-lbl ${s.done ? 'done' : ''}">
          <input type="checkbox" ${s.done ? 'checked' : ''} data-ld-step="${workerId}|${escHtml(task.id)}|${escHtml(s.id)}">
          ${s.done && s.id === lastCheckedStepId ? animatedCheckSvg(true) : ''}
          <span>${i + 1}. ${escHtml(s.label)}</span>
        </label>
      </li>`).join('')}</ol>`}
      ${task.issueNote ? `<div class="ld-issue-note">${svgIco('alert')} ${escHtml(task.issueNote)}</div>` : ''}
    </div>`;
  }

  function renderWorkerCardHtml(w, eng, st, a, opts = {}) {
    const detailed = Boolean(opts.detailed);
    const udtOk = eng.hasValidUdt(w);
    const udtDays = eng.udtDaysLeft(w);
    const openTasks = w.tasks.filter(t => t.status !== 'done');
    const currentTask = openTasks.find(t => t.status === 'issue') || openTasks.find(t => t.status === 'in_progress') || openTasks[0] || null;
    const queuedTasks = currentTask ? openTasks.filter(t => t.id !== currentTask.id) : [];
    const unread = w.scannerInbox.filter(m => !m.ack).length;
    const hasIssue = openTasks.some(t => t.status === 'issue');
    const isFlash = eng.isWorkerFlashing(w.id);
    const isConfirmed = eng.isWorkerRecentlyConfirmed(w.id);
    const prog = currentTask ? computeTaskProgress(currentTask, st) : null;

    const udtTag = udtOk
      ? `<span class="ld-tag ${udtDays <= 30 ? 'is-udt-warn' : 'is-udt-ok'}" title="${tr('Ważne UDT do', 'Gültiges UDT bis')} ${escHtml(w.certs.udt.expires)}">UDT ${escHtml(w.certs.udt.expires)}${udtDays <= 30 ? ` (${udtDays}d)` : ''}</span>`
      : (w.certs?.udt?.active
        ? `<span class="ld-tag is-udt-crit">UDT ${tr('wygasłe', 'abgelaufen')}</span>`
        : `<span class="ld-tag">${tr('Brak UDT', 'Kein UDT')}</span>`);

    const nowHtml = currentTask
      ? `<div class="ld-now-box ${currentTask.status === 'issue' ? 'is-issue' : 'is-active'}">
          <div class="ld-now-eyebrow">
            <span>${currentTask.status === 'issue' ? tr('Zgłoszony problem', 'Problem gemeldet') : tr('Bieżące zadanie', 'Aktuelle Aufgabe')}</span>
            <span>${escHtml(prog.badgeLabel || currentTask.role)}</span>
          </div>
          <div class="ld-now-title">${escHtml(currentTask.title)}</div>
          <div class="ld-now-meta">
            <span>${tr('Postęp', 'Fortschritt')}: <b>${escHtml(prog.counterLabel)}</b> (${prog.pct}%)</span>
            <span>${prog.deadlineLabel ? `${svgIco('clock')} <b>${escHtml(prog.deadlineLabel)}</b>` : ''}</span>
          </div>
          <div class="ld-bar"><i style="width:${prog.pct}%"></i></div>
          ${renderStepTimelineHtml(currentTask)}
          ${detailed ? `<ol class="ld-steps" style="margin-top:5px">${currentTask.steps.map((s, i) => `<li>
            <label class="ld-step-lbl ${s.done ? 'done' : ''}">
              <input type="checkbox" ${s.done ? 'checked' : ''} data-ld-step="${w.id}|${escHtml(currentTask.id)}|${escHtml(s.id)}">
              <span>${i + 1}. ${escHtml(s.label)}</span>
            </label>
          </li>`).join('')}</ol>` : ''}
          ${currentTask.issueNote ? `<div class="ld-issue-note">${svgIco('alert')} ${escHtml(currentTask.issueNote)}</div>` : ''}
        </div>`
      : `<div class="ld-now-box is-idle">
          <div class="ld-now-eyebrow"><span>${w.status === 'Aktywny' ? tr('Dostępny', 'Verfügbar') : escHtml(w.status)}</span><span>${escHtml(w.zone)}</span></div>
          <div style="font-size:12px">${w.status === 'Aktywny'
            ? tr('Brak aktywnego zadania — gotowy do przydziału ręcznego lub przez dyspozytora AI.', 'Keine aktive Aufgabe — bereit für Zuweisung.')
            : tr('Pracownik znajduje się poza bieżącą obsadą operacyjną.', 'Mitarbeiter ist derzeit nicht im Einsatz.')}</div>
        </div>`;

    const nextTask = queuedTasks[0] || null;
    const nextWaveHint = !nextTask && w.status === 'Aktywny'
      ? a.waveMetrics.find(wm => wm.remaining > 0 && !wm.assignedWorkerIds.includes(w.id))
      : null;

    const nextHtml = nextTask
      ? `<div class="ld-next-box">
          <span>${tr('Następne w kolejce', 'Als Nächstes')}: <b>${escHtml(nextTask.title)}</b>${queuedTasks.length > 1 ? ` (+${queuedTasks.length - 1})` : ''}</span>
          <span class="ld-tag">${nextTask.steps.length} ${tr('kr.', 'Schr.')}</span>
        </div>`
      : `<div class="ld-next-box">
          <span>${tr('Następne w kolejce', 'Als Nächstes')}: <b>${nextWaveHint ? `${tr('Wsparcie fali', 'Reserve für')} ${escHtml(nextWaveHint.carrier)} (${nextWaveHint.cutoffMin} min)` : tr('Brak oczekujących zadań', 'Keine wartenden Aufgaben')}</b></span>
        </div>`;

    return `<div class="ld-worker-card${w.status !== 'Aktywny' ? ' is-off' : ''}${isFlash ? ' ld-flash' : ''}" data-ld-worker="${w.id}">
      <div class="ld-w-top">
        <div>
          <div class="ld-w-name">
            <h4>${escHtml(w.name)}</h4>
            ${workerStatusDotHtml(w.status, hasIssue)}
            ${isConfirmed ? `<span class="ld-worker-confirm">${animatedCheckSvg(true)} ${tr('Zaktualizowano', 'Aktualisiert')}</span>` : ''}
          </div>
          <span class="ld-w-sub">${escHtml(w.zone)} · ${tr('Zmiana', 'Schicht')} ${escHtml(w.shiftCode)} (${escHtml(w.shiftStart)}-${escHtml(w.shiftEnd)})</span>
        </div>
        <span class="ld-tag is-role">${escHtml(w.role)}</span>
      </div>

      ${nowHtml}
      ${nextHtml}

      <div class="ld-w-stats">
        <span>${tr('Pakowanie', 'Packen')}: <b>${w.stats.packPerHour}/h</b></span>
        <span>${tr('Zbiórka', 'Pick')}: <b>${w.stats.pickPerHour}/h</b></span>
        <span>${tr('Błędy', 'Fehler')}: <b>${w.stats.errorRate}%</b></span>
        ${udtTag}
      </div>

      ${detailed && queuedTasks.length > 1 ? `<div class="ld-w-tasks">${queuedTasks.slice(0, 2).map(t => renderTaskStepsHtml(w.id, t, true, st)).join('')}</div>` : ''}

      <div class="ld-w-foot">
        <button type="button" class="btn dark row-btn" data-ld-assign-to="${w.id}">${svgIco('plus')} ${tr('Przydziel zadanie', 'Aufgabe zuweisen')}</button>
        <button type="button" class="btn ghost row-btn" data-ld-edit-worker="${w.id}">${svgIco('sliders')} ${tr('Zmień rolę / status', 'Rolle / Status')}</button>
        <button type="button" class="btn row-btn" data-ld-scanner="${w.id}">${svgIco('smartphone')} ${tr('Widok pracownika', 'Scanner')}${unread ? ` (${unread})` : ''}</button>
      </div>
    </div>`;
  }

  function openWorkerRoleModal(workerId) {
    const eng = ensureEngine();
    const st = eng.getState();
    const w = st.workers.find(x => x.id === Number(workerId));
    if (!w || typeof modal !== 'function') return;

    modal(`<form class="form" id="ld-role-form">
      <h2>${tr('Zmień rolę i status pracownika', 'Rolle & Status ändern')}</h2>
      <p class="muted" style="margin:-4px 0 10px;font-size:12.5px"><b>${escHtml(w.name)}</b> · ${tr('Zmiana', 'Schicht')} ${escHtml(w.shiftCode)} (${escHtml(w.shiftStart)}-${escHtml(w.shiftEnd)})</p>
      <div class="ld-form-grid">
        <label>${tr('Status operacyjny', 'Status')}
          <select name="status">${STATUSES.map(s => `<option value="${escHtml(s)}" ${w.status === s ? 'selected' : ''}>${escHtml(s)}</option>`).join('')}</select>
        </label>
        <label>${tr('Rola na zmianie', 'Rolle in der Schicht')}
          <select name="role">${ROLES.map(r => `<option value="${escHtml(r)}" ${w.role === r ? 'selected' : ''}>${escHtml(r)}</option>`).join('')}</select>
        </label>
      </div>
      <label>${tr('Strefa / stanowisko', 'Zone / Arbeitsplatz')}
        <input type="text" name="zone" value="${escHtml(w.zone || 'Strefa 1')}" maxlength="40">
      </label>
      <div class="act">
        <button class="btn dark">${tr('Zapisz i powiadom pracownika', 'Speichern & benachrichtigen')}</button>
        <button type="button" class="btn ghost" onclick="close_()">${tr('Anuluj', 'Abbrechen')}</button>
      </div>
    </form>`);

    const f = document.getElementById('ld-role-form');
    if (!f) return;
    f.onsubmit = (ev) => {
      ev.preventDefault();
      const res = eng.setWorkerRoleAndStatus(w.id, {
        status: f.status.value,
        role: f.role.value,
        zone: f.zone.value.trim()
      });
      if (!res.ok) {
        if (typeof toast === 'function') toast(res.error || 'Błąd zmiany statusu');
        return;
      }
      if (typeof close_ === 'function') close_();
      if (typeof render === 'function') render();
      if (typeof toast === 'function') toast(`${w.name}: ${res.worker.role} (${res.worker.status})`);
    };
  }

  function openScannerModal(workerId, lastCheckedStepId = '') {
    const eng = ensureEngine();
    const st = eng.getState();
    const a = eng.analyze();
    const w = st.workers.find(x => x.id === Number(workerId));
    if (!w || typeof modal !== 'function') return;
    st.selectedScannerWorkerId = w.id;
    const udtValid = eng.hasValidUdt(w);
    const udtDays = eng.udtDaysLeft(w);
    const unreadMsgs = w.scannerInbox.filter(m => !m.ack);
    const openTasks = w.tasks.filter(t => t.status !== 'done');
    const activeTask = openTasks.find(t => t.status === 'issue') || openTasks.find(t => t.status === 'in_progress') || openTasks[0] || null;
    const queuedTasks = activeTask ? openTasks.filter(t => t.id !== activeTask.id) : [];
    const doneTasks = w.tasks.filter(t => t.status === 'done');
    const nearestWave = a.waveMetrics.filter(w=>w.cutoffMin>0).sort((a,b)=>a.cutoffMin-b.cutoffMin)[0];

    modal(`<div class="ld-scanner-modal">
      <div class="ld-scn-phone-bar">
        <span style="display:inline-flex;align-items:center;gap:6px">${svgIco('smartphone')} ${tr('Terminal pracownika WMS', 'WMS Mitarbeiter-Terminal')}</span>
        <span style="display:inline-flex;align-items:center;gap:6px;color:var(--mut)">${svgIco('clock')} ${escHtml(nowTimeStr())}${nearestWave ? ` · ${escHtml(nearestWave.carrier)} ${tr('za', 'in')} ${nearestWave.cutoffMin} min` : ''}</span>
      </div>

      <div class="ld-scn-top">
        <div>
          <span class="ld-scn-tag">${tr('Widok stanowiska i skanera', 'Arbeitsplatz- & Scanner-Ansicht')}</span>
          <h2>${escHtml(w.name)}</h2>
          <div class="ld-scn-sub">${escHtml(w.role)} · ${escHtml(w.zone)} · ${tr('Zmiana', 'Schicht')} ${escHtml(w.shiftCode)} (${escHtml(w.shiftStart)}-${escHtml(w.shiftEnd)}) · ${workerStatusDotHtml(w.status)}</div>
        </div>
        <div class="ld-scn-certs">
          ${udtValid ? `<span class="ld-tag ${udtDays <= 30 ? 'is-udt-warn' : 'is-udt-ok'}">UDT ${escHtml(w.certs.udt.expires)}</span>` : (w.certs?.udt?.active ? `<span class="ld-tag is-udt-crit">UDT ${tr('wygasłe', 'abgelaufen')}</span>` : `<span class="ld-tag">${tr('Brak UDT', 'Kein UDT')}</span>`)}
          ${w.certs?.rampa ? '<span class="ld-tag">Rampa</span>' : ''}
          ${w.certs?.zwroty ? '<span class="ld-tag">Zwroty</span>' : ''}
          ${w.certs?.maszyny ? '<span class="ld-tag">Maszyny/BHP</span>' : ''}
        </div>
      </div>

      <div class="ld-scn-sec">
        <h4><span>${svgIco('bell')} ${tr('Komunikaty dyspozytora', 'Meldungen vom Disponenten')}</span><span class="ld-tag">${unreadMsgs.length} ${tr('nieprzeczytanych', 'ungelesen')}</span></h4>
        <div class="ld-scn-inbox">
          ${w.scannerInbox.length ? w.scannerInbox.slice(0, 4).map(m => `
            <div class="ld-scn-msg ${m.ack ? 'is-ack' : ''}">
              <div>
                <div style="display:flex;align-items:center;gap:6px"><i class="ld-dot ${m.priority === 'high' ? 'is-crit' : 'is-info'}"></i><b>${escHtml(m.title)}</b> <small class="muted">${escHtml(m.time)}</small></div>
                <p>${escHtml(m.body)}</p>
              </div>
              ${m.ack ? `<span class="ld-worker-confirm">${svgIco('check')} ${tr('Potwierdzono', 'Bestätigt')}</span>` : `<button type="button" class="btn ghost row-btn" data-ld-ack="${w.id}|${escHtml(m.id)}">${tr('Potwierdzam', 'Bestätigen')}</button>`}
            </div>`).join('') : `<div class="muted" style="font-size:12.5px">${tr('Brak nowych komunikatów priorytetowych.', 'Keine neuen Prioritätsmeldungen.')}</div>`}
        </div>
      </div>

      <div class="ld-scn-sec">
        <h4><span>${svgIco('activity')} ${tr('Bieżące zadanie (krok po kroku)', 'Aktuelle Aufgabe (Schritt für Schritt)')}</span></h4>
        ${activeTask ? `
          <div class="ld-scn-taskwrap">
            ${activeTask.guide ? `<div class="ld-scn-guide"><b>${tr('Instrukcja wykonania:', 'Anleitung:')}</b> ${escHtml(activeTask.guide)}</div>` : ''}
            ${renderTaskStepsHtml(w.id, activeTask, false, st, lastCheckedStepId)}
            <div class="ld-scn-acts">
              ${activeTask.status === 'pending' ? `<button type="button" class="btn" data-ld-tact="start|${w.id}|${escHtml(activeTask.id)}">${svgIco('play')} ${tr('Zaczynam', 'Starten')}</button>` : ''}
              <button type="button" class="btn" data-ld-tact="advance_next_step|${w.id}|${escHtml(activeTask.id)}">${svgIco('check')} ${tr('Odhacz kolejny krok', 'Nächsten Schritt abhaken')}</button>
              <button type="button" class="btn dark" data-ld-tact="complete|${w.id}|${escHtml(activeTask.id)}">${svgIco('check')} ${tr('Zakończ zadanie', 'Aufgabe abschließen')}</button>
              <button type="button" class="btn ghost" data-ld-tact="issue|${w.id}|${escHtml(activeTask.id)}">${svgIco('alert')} ${tr('Zgłoś problem', 'Problem melden')}</button>
            </div>
          </div>` : `<div class="muted" style="font-size:12.5px">${tr('Brak aktywnych zadań — pracownik oczekuje na przydział.', 'Keine aktiven Aufgaben — Mitarbeiter wartet auf Zuweisung.')}</div>`}
      </div>

      <div class="ld-scn-sec">
        <h4><span>${tr('Następne w kolejce', 'Als Nächstes in der Warteschlange')} (${queuedTasks.length})</span></h4>
        ${queuedTasks.length ? queuedTasks.map(qt => `<div class="ld-scn-next" style="margin-bottom:6px">
          <b>${escHtml(qt.title)}</b> · ${qt.steps.length} ${tr('kroki', 'Schritte')} · ${tr('cel za', 'Ziel in')} ${qt.etaMin} min
        </div>`).join('') : `<div class="ld-scn-next">${tr('Brak kolejnych zadań w kolejce pracownika.', 'Keine weiteren Aufgaben in der Warteschlange.')}${doneTasks.length ? ` · <b>${tr('Ukończone dziś', 'Heute erledigt')}: ${doneTasks.length}</b>` : ''}</div>`}
      </div>

      <div class="act" style="margin-top:14px;justify-content:space-between">
        <button type="button" class="btn ghost" data-ld-scn-assign="${w.id}">${svgIco('plus')} ${tr('Przydziel kolejne zadanie', 'Weitere Aufgabe zuweisen')}</button>
        <button type="button" class="btn dark" onclick="close_()">${tr('Zamknij podgląd', 'Vorschau schließen')}</button>
      </div>
    </div>`);

    const sheet = document.getElementById('sheet');
    if (!sheet) return;
    sheet.querySelectorAll('[data-ld-step]').forEach(cb => {
      cb.onchange = () => {
        const [wid, tid, sid] = cb.dataset.ldStep.split('|');
        eng.updateTaskStep(wid, tid, 'toggle_step', { stepId: sid });
        openScannerModal(wid, cb.checked ? sid : '');
        if (typeof render === 'function') render();
      };
    });
    sheet.querySelectorAll('[data-ld-ack]').forEach(btn => {
      btn.onclick = () => {
        const [wid, mid] = btn.dataset.ldAck.split('|');
        eng.ackScannerMessage(wid, mid);
        openScannerModal(wid);
      };
    });
    sheet.querySelectorAll('[data-ld-tact]').forEach(btn => {
      btn.onclick = () => {
        const [act, wid, tid] = btn.dataset.ldTact.split('|');
        if (act === 'issue') {
          const note = (typeof prompt === 'function' ? prompt(tr('Opisz problem lub usterkę:', 'Problem oder Störung beschreiben:'), tr('Brak etykiet / zacięcie sprzętu', 'Fehlende Etiketten / Gerätestörung')) : '') || tr('Zgłoszono problem na stanowisku', 'Problem am Arbeitsplatz gemeldet');
          eng.updateTaskStep(wid, tid, 'report_issue', { note });
          if (typeof toast === 'function') toast(tr('Zgłoszono problem do Menedżera i Dyspozytora AI', 'Problem an Manager & Disponenten gemeldet'));
          openScannerModal(wid);
          if (typeof render === 'function') render();
          return;
        }
        const taskBefore = w.tasks.find(t => t.id === tid);
        const nextStepId = act === 'advance_next_step' ? (taskBefore?.steps?.find(s => !s.done)?.id || '') : '';
        if (act === 'complete') {
          btn.classList.add('ld-btn-approved');
          btn.innerHTML = `${animatedCheckSvg(true)} ${tr('Zakończono', 'Abgeschlossen')}`;
          setTimeout(() => {
            eng.updateTaskStep(wid, tid, act);
            if (typeof toast === 'function') toast(tr('Zadanie ukończone — zaktualizowano postęp zmiany', 'Aufgabe abgeschlossen — Schichtfortschritt aktualisiert'));
            openScannerModal(wid);
            if (typeof render === 'function') render();
          }, 520);
          return;
        }
        eng.updateTaskStep(wid, tid, act);
        openScannerModal(wid, nextStepId);
        if (typeof render === 'function') render();
      };
    });
    const addBtn = sheet.querySelector('[data-ld-scn-assign]');
    if (addBtn) addBtn.onclick = () => openManualTaskModal(addBtn.dataset.ldScnAssign);
  }

  function openManualTaskModal(preselectedWorkerId = null) {
    const eng = ensureEngine();
    const st = eng.getState();
    if (typeof modal !== 'function') return;

    modal(`<form class="form" id="ld-task-form">
      <h2>${tr('Przydziel zadanie krok po kroku', 'Schritt-für-Schritt-Aufgabe zuweisen')}</h2>
      <div class="ld-form-grid">
        <label>${tr('Pracownik', 'Mitarbeiter')}
          <select name="workerId">${st.workers.map(w => `<option value="${w.id}" ${Number(preselectedWorkerId) === w.id ? 'selected' : ''}>${escHtml(w.name)} · ${escHtml(w.role)} (${w.status}${eng.hasValidUdt(w) ? ' · UDT' : ''})</option>`).join('')}</select>
        </label>
        <label>${tr('Rodzaj zadania', 'Aufgabenart')}
          <select name="kind">
            <option value="pack_carrier">${tr('Pakowanie', 'Verpacken')}</option>
            <option value="pick_wave">${tr('Kompletacja', 'Kommissionierung')}</option>
            <option value="receive_delivery">${tr('Przyjęcie dostawy', 'Wareneingang')}</option>
            <option value="ramp_handover">${tr('Wydanie kurierowi na rampie', 'Kurierübergabe Rampe')}</option>
            <option value="process_returns">${tr('Zwroty', 'Retouren')}</option>
            <option value="machine_inspection">${tr('Inspekcja maszyny / BHP', 'Maschinenprüfung / BHP')}</option>
            <option value="inventory_count">${tr('Inwentaryzacja', 'Inventur')}</option>
          </select>
        </label>
      </div>

      <div class="ld-form-grid">
        <label>${tr('Kurier / obiekt / dostawa', 'Kurier / Objekt / Lieferung')}
          <select name="refId">
            <optgroup label="${tr('Fale kurierskie', 'Kurierwellen')}">${st.waves.map(w => `<option value="${w.id}" data-carrier="${escHtml(w.carrier)}" data-dock="${escHtml(w.dock)}" data-qty="${Math.max(1, w.totalPacks - w.packedPacks)}">${escHtml(w.carrier)} (${Math.max(0, w.totalPacks - w.packedPacks)} paczek · ${escHtml(w.dock)})</option>`).join('')}</optgroup>
            <optgroup label="${tr('Dostawy', 'Anlieferungen')}">${st.deliveries.map(d => `<option value="${d.id}" data-supplier="${escHtml(d.supplier)}" data-dock="${escHtml(d.dock)}" data-pallets="${d.pallets}">${escHtml(d.supplier)} (${d.pallets} pal. · ${escHtml(d.dock)})</option>`).join('')}</optgroup>
            <optgroup label="${tr('Maszyny', 'Maschinen')}">${st.machines.map(m => `<option value="${m.id}" data-machine="${escHtml(m.name)}" data-udt="${m.requiresUdt ? '1' : '0'}">${escHtml(m.name)}${m.requiresUdt ? ' [UDT]' : ''}</option>`).join('')}</optgroup>
            <option value="" data-dock="Strefa 1">${tr('Inne / własna strefa', 'Sonstiges / eigene Zone')}</option>
          </select>
        </label>
        <label>${tr('Strefa / brama', 'Zone / Tor')}
          <input type="text" name="zone" value="Brama 1" maxlength="40" placeholder="${tr('np. Brama 1, Strefa 2, Regał A', 'z.B. Tor 1, Zone 2')}">
        </label>
      </div>

      <div class="ld-form-grid">
        <label>${tr('Priorytet', 'Priorität')}
          <select name="priority">
            <option value="crit">${tr('Krytyczny / Pilny', 'Kritisch / Eilig')}</option>
            <option value="high" selected>${tr('Wysoki', 'Hoch')}</option>
            <option value="normal">${tr('Normalny', 'Normal')}</option>
          </select>
        </label>
        <label>${tr('Liczba sztuk / paczek / linii', 'Menge (Pakete / Pos. / Pal.)')}
          <input type="number" name="qty" min="1" max="500" value="10">
        </label>
      </div>

      <label>${tr('Własny tytuł (opcjonalnie)', 'Eigener Titel (optional)')}
        <input type="text" name="title" maxlength="90" placeholder="${tr('Zostaw puste dla automatycznego tytułu z szablonu', 'Leer lassen für automatischen Titel')}">
      </label>

      <label>
        <span style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span>${tr('Kroki zadania (edytowalne, 1 linia = 1 krok)', 'Arbeitsschritte (editierbar, 1 Zeile = 1 Schritt)')}</span>
          <button type="button" class="btn ghost row-btn" id="ld-steps-reset" style="font-size:11px;padding:2px 7px">${tr('Domyślne kroki', 'Standard-Schritte')}</button>
        </span>
        <textarea name="stepsText" class="ld-steps-editor" rows="4"></textarea>
        <span class="ld-steps-hint">${tr('Pracownik zobaczy te kroki na swoim skanerze i będzie je odhaczał po kolei.', 'Der Mitarbeiter sieht diese Schritte auf seinem Scanner und hakt sie ab.')}</span>
      </label>

      <label class="chk"><input type="checkbox" name="requiresUdt"> ${tr('Wymaga ważnych uprawnień UDT (twarda blokada BHP)', 'Erfordert gültigen UDT-Nachweis (harte BHP-Sperre)')}</label>
      <div class="act"><button class="btn dark">${tr('Przydziel i powiadom skaner', 'Zuweisen & Scanner benachrichtigen')}</button><button type="button" class="btn ghost" onclick="close_()">${tr('Anuluj', 'Abbrechen')}</button></div>
    </form>`);

    const f = document.getElementById('ld-task-form');
    if (!f) return;
    let stepsTouched = false;

    const fillTemplateDefaults = (forceSteps = false) => {
      const selOpt = f.refId.selectedOptions[0];
      const kind = f.kind.value;
      const carrier = selOpt?.dataset?.carrier || 'DPD';
      const dock = f.zone.value.trim() || selOpt?.dataset?.dock || 'Brama 1';
      const qty = Math.max(1, Number(f.qty.value || selOpt?.dataset?.qty || 10));
      const supplier = selOpt?.dataset?.supplier || 'Dostawca';
      const pallets = Math.max(1, Number(f.qty.value || selOpt?.dataset?.pallets || 4));
      const machineName = selOpt?.dataset?.machine || 'Wózek widłowy #2';
      const preview = createStepTask(kind, { carrier, dock, zone: dock, qty, supplier, pallets, machineName });
      if (forceSteps || !stepsTouched) {
        f.stepsText.value = preview.steps.map(s => s.label).join('\n');
      }
      if (kind === 'machine_inspection' && selOpt?.dataset?.udt === '1') {
        f.requiresUdt.checked = true;
      }
    };

    f.refId.onchange = () => {
      const selOpt = f.refId.selectedOptions[0];
      if (selOpt?.dataset?.dock) f.zone.value = selOpt.dataset.dock;
      if (selOpt?.dataset?.qty) f.qty.value = selOpt.dataset.qty;
      else if (selOpt?.dataset?.pallets) f.qty.value = selOpt.dataset.pallets;
      if (selOpt?.dataset?.udt === '1') f.requiresUdt.checked = true;
      fillTemplateDefaults(false);
    };
    f.kind.onchange = () => fillTemplateDefaults(false);
    f.qty.oninput = () => fillTemplateDefaults(false);
    f.zone.oninput = () => fillTemplateDefaults(false);
    f.stepsText.oninput = () => { stepsTouched = true; };
    const resetStepsBtn = document.getElementById('ld-steps-reset');
    if (resetStepsBtn) resetStepsBtn.onclick = () => { stepsTouched = false; fillTemplateDefaults(true); };
    fillTemplateDefaults(true);

    f.onsubmit = (ev) => {
      ev.preventDefault();
      const selOpt = f.refId.selectedOptions[0];
      const kind = f.kind.value;
      const customSteps = f.stepsText.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const qtyVal = Math.max(1, Number(f.qty.value || selOpt?.dataset?.qty || 10));
      const zoneVal = f.zone.value.trim() || selOpt?.dataset?.dock || 'Brama 1';
      const res = eng.assignManualTask({
        workerId: Number(f.workerId.value),
        kind,
        title: f.title.value.trim(),
        refId: f.refId.value,
        carrier: selOpt?.dataset?.carrier || 'DPD',
        dock: zoneVal,
        zone: zoneVal,
        priority: f.priority.value,
        qty: qtyVal,
        steps: customSteps.length ? customSteps : undefined,
        supplier: selOpt?.dataset?.supplier || 'Dostawca',
        pallets: kind === 'receive_delivery' ? qtyVal : Number(selOpt?.dataset?.pallets || 4),
        machineName: selOpt?.dataset?.machine || 'Wózek widłowy #2',
        requiresUdt: f.requiresUdt.checked || (kind === 'machine_inspection' && selOpt?.dataset?.udt === '1')
      });
      if (!res.ok) {
        if (typeof toast === 'function') toast(res.error);
        return;
      }
      if (typeof close_ === 'function') close_();
      if (typeof render === 'function') render();
      if (typeof toast === 'function') toast(tr('Zadanie przydzielone i wysłane na skaner pracownika', 'Aufgabe zugewiesen und an Mitarbeiter-Scanner gesendet'));
    };
  }

  /* ==================== UI State & Wave Detail / AI Banner / Schedule ==================== */

  let lastRenderedSubTab = null;
  let openShiftPopoverKey = null;
  let schedRangeDays = 5;
  let schedUdtAuditOpen = false;
  let leaveFilter = 'all';
  let aiDetailsOpen = false;
  let schedWeekOffsetLocal = 0;

  function getHostScheduleHelpers() {
    const out = {
      staffList: null,
      leavesList: null,
      taskAssigns: [],
      isHoliday: (d) => ['01-01', '01-06', '05-01', '05-03', '08-15', '11-01', '11-11', '12-24', '12-25', '12-26'].includes(addDaysIso(0, d).slice(5)),
      isWorkday: (d) => d.getDay() % 6 !== 0 && !out.isHoliday(d),
      getWeek: () => { try { return typeof week === 'number' ? week : schedWeekOffsetLocal; } catch { return schedWeekOffsetLocal; } },
      setWeek: (n) => {
        schedWeekOffsetLocal = n;
        try { if (typeof week !== 'undefined') week = n; } catch {}
      },
      getStab: () => { try { return typeof stab === 'string' && stab === 'leave' ? 'leave' : 'plan'; } catch { return 'plan'; } },
      setStab: (s) => { try { if (typeof stab !== 'undefined') stab = s; } catch {} },
      fromPoolFn: (t) => t === 'Wypoczynkowy' || t === 'Na żądanie',
      ldaysFn: (l) => {
        try { if (typeof ldays === 'function') return ldays(l); } catch {}
        const res = [];
        if (!l?.from || !l?.to) return res;
        const curD = new Date(l.from + 'T12:00:00');
        const endD = new Date(l.to + 'T12:00:00');
        while (curD <= endD) {
          if (out.isWorkday(curD)) res.push(addDaysIso(0, curD));
          curD.setDate(curD.getDate() + 1);
        }
        return res;
      },
      leftFn: (e) => {
        try { if (typeof left === 'function') return left(e); } catch {}
        const lim = Number(e?.limit || 26);
        const used = Number(e?.used || 0);
        const appr = (out.leavesList || []).filter(l => l.emp === e.id && l.st === 'ok' && out.fromPoolFn(l.type))
          .reduce((s, l) => s + out.ldaysFn(l).length, 0);
        return Math.max(0, lim - used - appr);
      },
      onLeaveFn: (e, dIso) => (out.leavesList || []).some(l => l.emp === e.id && l.st === 'ok' && l.from <= dIso && dIso <= l.to),
      shiftOfFn: (e, dIso) => (e?.plan && e.plan[dIso]) ? e.plan[dIso] : (e?.shift || 'I')
    };
    try { if (typeof staff !== 'undefined' && Array.isArray(staff)) out.staffList = staff; } catch {}
    try { if (typeof leaves !== 'undefined' && Array.isArray(leaves)) out.leavesList = leaves; } catch {}
    try { if (typeof taskAssignments !== 'undefined' && Array.isArray(taskAssignments)) out.taskAssigns = taskAssignments; } catch {}
    try { if (typeof holiday === 'function') out.isHoliday = holiday; } catch {}
    try { if (typeof workday === 'function') out.isWorkday = workday; } catch {}
    return out;
  }

  function getMondayForOffset(offsetWeeks = 0) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    if (d.getDay() === 6) d.setDate(d.getDate() + 2);
    else if (d.getDay() === 0) d.setDate(d.getDate() + 1);
    const diffToMon = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - diffToMon + Number(offsetWeeks || 0) * 7);
    return d;
  }

  function fmtShortDm(isoStr) {
    if (!isoStr) return '';
    const [y, m, d] = isoStr.split('-');
    return `${d}.${m}`;
  }

  function fmtWeekdayShort(d) {
    const names = isDe()
      ? ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
      : ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb'];
    return names[d.getDay()] || '';
  }

  function openWaveDetailModal(waveId, lastPackedOrderId = '') {
    const eng = ensureEngine();
    const st = eng.getState();
    const a = eng.analyze();
    const wave = st.waves.find(w => w.id === waveId);
    const wm = a.waveMetrics.find(w => w.id === waveId);
    if (!wave || !wm || typeof modal !== 'function') return;

    const ordersList = eng.getWaveOrders(waveId);
    const packedCount = ordersList.length ? ordersList.filter(o => o.packed).length : wave.packedPacks;
    const totalCount = ordersList.length || wave.totalPacks;
    const pct = totalCount > 0 ? Math.round((packedCount / totalCount) * 100) : 100;
    const allPacked = totalCount === 0 || packedCount >= totalCount;

    // 5 closure stages
    const stageStates = [
      { label: tr('Kompletacja', 'Kommissionierung'), state: (packedCount > 0 || wm.assignedWorkerIds.length > 0) ? 'done' : 'curr' },
      { label: tr('Pakowanie', 'Verpackung'), state: allPacked ? 'done' : (wm.assignedWorkerIds.length > 0 || packedCount > 0 ? 'curr' : 'pending') },
      { label: tr('Strefa bramy', 'Tor-Zone'), state: (allPacked && (wm.rampWorkerId || wave.handedOver)) ? 'done' : (allPacked ? 'curr' : 'pending') },
      { label: tr('Skan manifestu', 'Manifest-Scan'), state: wave.handedOver ? 'done' : (allPacked && wm.rampWorkerId ? 'curr' : 'pending') },
      { label: tr('Wydanie kierowcy', 'Übergabe Fahrer'), state: wave.handedOver ? 'done' : 'pending' }
    ];

    const assignedWorkers = wm.assignedWorkerIds
      .map(id => st.workers.find(w => w.id === id))
      .filter(Boolean);
    const availablePackers = st.workers.filter(w => w.status === 'Aktywny' && !wm.assignedWorkerIds.includes(w.id));
    const availableRamp = st.workers.filter(w => w.status === 'Aktywny' && w.certs?.rampa && w.id !== wm.rampWorkerId);
    const rampWorker = st.workers.find(w => w.id === wm.rampWorkerId);

    const statusBadgeText = {
      to_pack: { cls: 'is-warn', lbl: tr('Do spakowania', 'Zu packen') },
      packing: { cls: 'is-info', lbl: tr('W trakcie', 'In Arbeit') },
      packed: { cls: 'is-ok', lbl: tr('Spakowane', 'Verpackt') },
      on_ramp: { cls: 'is-ok', lbl: tr('Na rampie', 'An Rampe') }
    };

    modal(`<div class="ld-wave-modal" data-ld-wave-modal="${escHtml(wave.id)}">
      <div class="ld-wm-head">
        <div>
          <div class="ld-wm-brand">
            ${carrierBrandHtml(wave.carrier)}
            <span class="ld-tag">${escHtml(wave.dock)}</span>
            ${waveStatusDotHtml(wm)}
          </div>
          <div style="font-size:12px;color:var(--mut);margin-top:5px">${tr('Szczegóły fali wysyłkowej i obsady stanowisk', 'Details der Versandwelle & Team-Besetzung')}</div>
        </div>
        <div style="display:flex;align-items:center;gap:7px">
          ${!wave.handedOver && allPacked ? `<button type="button" class="btn dark row-btn" id="ld-wm-handover">${svgIco('check')} ${tr('Potwierdź wydanie kierowcy', 'Übergabe bestätigen')}</button>` : ''}
          <button type="button" class="btn ghost row-btn" onclick="close_()">${tr('Zamknij', 'Schließen')}</button>
        </div>
      </div>

      <div class="ld-wm-kpis">
        <div class="ld-wm-kpi"><small>${tr('Postęp pakowania', 'Packfortschritt')}</small><b>${packedCount} / ${totalCount} (${pct}%)</b></div>
        <div class="ld-wm-kpi"><small>${tr('Podjazd kuriera', 'Kurier-Abholung')}</small><b>${wm.cutoffMin} min (${wm.cutoffClock})</b></div>
        <div class="ld-wm-kpi"><small>${tr('Zapas czasu', 'Zeitpuffer')}</small><b class="ld-txt-${wm.status}">${escHtml(formatWaveCapacity(wm))}</b></div>
        <div class="ld-wm-kpi"><small>${tr('Przepustowość', 'Durchsatz')}</small><b>${wm.combinedRatePerHour ? `${wm.combinedRatePerHour} ${tr('pacz./h', 'Pak./h')}` : tr('Brak obsady', 'Unbesetzt')}</b></div>
      </div>

      <div class="ld-wave-bar is-${wm.status}" style="height:7px;margin-bottom:13px"><i style="width:${pct}%"></i></div>

      <div class="ld-wm-stages" aria-label="${tr('Etapy zamknięcia kuriera', 'Versandphasen')}">
        ${stageStates.map((s, idx) => `<div class="ld-wm-stage is-${s.state}">
          <div class="ld-wm-stage-top">${s.state === 'done' ? svgIco('check') : `<span>${idx + 1}.</span>`}<span>${escHtml(s.label)}</span></div>
          <span>${s.state === 'done' ? tr('Gotowe', 'Fertig') : (s.state === 'curr' ? tr('W toku', 'Aktiv') : tr('Oczekuje', 'Offen'))}</span>
        </div>`).join('')}
      </div>

      <div class="ld-wm-sec">
        <h4><span>${svgIco('users')} ${tr('Kto obsługuje tę falę teraz', 'Aktuelle Besetzung dieser Welle')}</span></h4>
        <div class="ld-wm-crew">
          <div class="ld-wm-crew-box">
            <div style="font-size:12px;font-weight:700;color:var(--ink)">${tr('Pakowanie fali', 'Verpackungsteam')} (${assignedWorkers.length})</div>
            ${assignedWorkers.length ? assignedWorkers.map(w => {
              const t = w.tasks.find(x => x.refId === wave.id && x.status !== 'done') || w.tasks.find(x => x.status !== 'done');
              const doneSt = t ? t.steps.filter(s => s.done).length : 0;
              const totSt = t ? t.steps.length : 0;
              return `<div class="ld-wm-crew-row">
                <div>
                  <b>${escHtml(w.name)}</b> <small class="muted">(${w.stats.packPerHour} ${tr('pacz./h', 'Pak./h')})</small>
                  <div style="font-size:11px;color:var(--mut)">${t ? `${escHtml(shortStepLabel(t.title, 34))} · ${doneSt}/${totSt}` : escHtml(w.role)}</div>
                </div>
                <div style="display:flex;gap:4px">
                  <button type="button" class="btn ghost row-btn" data-ld-wm-scanner="${w.id}">${tr('Skaner', 'Scanner')}</button>
                  <button type="button" class="btn ghost row-btn" data-ld-wm-rmpack="${w.id}" title="${tr('Odłącz od fali', 'Von Welle lösen')}">x</button>
                </div>
              </div>`;
            }).join('') : `<div class="muted" style="font-size:12px">${tr('Brak przypisanych pakowaczy do tej fali.', 'Keine Packer dieser Welle zugewiesen.')}</div>`}
            ${availablePackers.length ? `<div class="ld-wm-crew-add">
              <select id="ld-wm-add-pack-sel">${availablePackers.map(w => `<option value="${w.id}">${escHtml(w.name)} (${w.stats.packPerHour} ${tr('pacz./h', 'Pak./h')} · ${escHtml(w.role)})</option>`).join('')}</select>
              <button type="button" class="btn dark row-btn" id="ld-wm-add-pack-btn">${svgIco('plus')} ${tr('Dołóż pracownika', 'Hinzufügen')}</button>
            </div>` : ''}
          </div>

          <div class="ld-wm-crew-box">
            <div style="font-size:12px;font-weight:700;color:var(--ink)">${tr('Rampa i wydanie kierowcy', 'Rampe & Fahrerübergabe')} (${escHtml(wave.dock)})</div>
            ${rampWorker ? `<div class="ld-wm-crew-row">
              <div>
                <b>${escHtml(rampWorker.name)}</b>
                <div style="font-size:11px;color:var(--mut)">${tr('Wyznaczony na', 'Zugewiesen für')} ${escHtml(wave.dock)} · ${tr('bufor 10 min', '10 Min. Puffer')}</div>
              </div>
              <button type="button" class="btn ghost row-btn" data-ld-wm-scanner="${rampWorker.id}">${tr('Skaner', 'Scanner')}</button>
            </div>` : `<div class="muted" style="font-size:12px">${tr('Brak wyznaczonej osoby na rampie.', 'Noch niemand für die Rampe eingeteilt.')}</div>`}
            ${availableRamp.length ? `<div class="ld-wm-crew-add">
              <select id="ld-wm-ramp-sel">${availableRamp.map(w => `<option value="${w.id}">${escHtml(w.name)} (${escHtml(w.role)})</option>`).join('')}</select>
              <button type="button" class="btn row-btn" id="ld-wm-ramp-btn">${tr('Wyznacz na rampę', 'Für Rampe einteilen')}</button>
            </div>` : ''}
          </div>
        </div>
      </div>

      <div class="ld-wm-sec" style="margin-bottom:0">
        <h4>
          <span>${svgIco('package')} ${tr('Lista paczek i zamówień w fali', 'Paket- & Auftragsliste der Welle')} (${ordersList.length})</span>
          <small class="muted" style="font-weight:500">${tr('Odhacz „Spakowane”, aby zaktualizować pasek fali na żywo', '„Verpackt” abhaken für Live-Fortschritt')}</small>
        </h4>
        <div class="ld-wm-orders">
          ${ordersList.length ? ordersList.map(o => {
            const stInfo = statusBadgeText[o.statusKey] || statusBadgeText.to_pack;
            const justChecked = o.packed && o.id === lastPackedOrderId;
            return `<div class="ld-wm-ord${o.packed ? ' is-packed' : ''}">
              <div class="ld-wm-ord-main">
                <div class="ld-wm-ord-top">
                  <b>${escHtml(o.id)}</b>
                  <span>${escHtml(o.cust)}</span>
                  <span class="ld-tag">${escHtml(o.channel)}</span>
                  <span class="ld-dot-stat ${stInfo.cls}"><i class="ld-dot ${stInfo.cls}"></i>${escHtml(stInfo.lbl)}</span>
                </div>
                <div class="ld-wm-ord-sub">${o.itemsCount} ${tr('poz.', 'Pos.')} · ${o.qtyTotal} ${tr('szt.', 'Stk.')} · ${tr('Pracownik', 'Mitarbeiter')}: <b>${escHtml(o.assignee || tr('do przypisania', 'offen'))}</b></div>
              </div>
              <div class="ld-wm-ord-acts">
                ${o.isRealOrder && typeof orderCard === 'function' ? `<button type="button" class="btn ghost row-btn" data-ld-wm-ocard="${escHtml(o.id)}">${svgIco('externalLink')} ${tr('Zamówienie', 'Auftrag')}</button>` : ''}
                <button type="button" class="btn ${o.packed ? 'soft' : 'dark'} row-btn${justChecked ? ' ld-btn-approved' : ''}" data-ld-wm-pack="${escHtml(o.id)}">
                  ${justChecked ? animatedCheckSvg(true) : svgIco('check')}
                  <span>${o.packed ? tr('Spakowane', 'Verpackt') : tr('Oznacz spakowane', 'Als verpackt')}</span>
                </button>
              </div>
            </div>`;
          }).join('') : `<div class="muted" style="font-size:12.5px;padding:10px">${tr('Brak zamówień przypisanych do tego kuriera.', 'Keine Bestellungen für diesen Kurier.')}</div>`}
        </div>
      </div>
    </div>`);

    const sheet = document.getElementById('sheet');
    if (!sheet) return;
    const addPackBtn = sheet.querySelector('#ld-wm-add-pack-btn');
    if (addPackBtn) {
      addPackBtn.onclick = () => {
        const sel = sheet.querySelector('#ld-wm-add-pack-sel');
        if (!sel?.value) return;
        const res = eng.assignWorkerToWave(wave.id, Number(sel.value), 'pack');
        if (typeof toast === 'function') toast(res.ok ? res.summary : res.error);
        openWaveDetailModal(wave.id);
        if (typeof render === 'function') render();
      };
    }
    const rampBtn = sheet.querySelector('#ld-wm-ramp-btn');
    if (rampBtn) {
      rampBtn.onclick = () => {
        const sel = sheet.querySelector('#ld-wm-ramp-sel');
        if (!sel?.value) return;
        const res = eng.assignWorkerToWave(wave.id, Number(sel.value), 'ramp');
        if (typeof toast === 'function') toast(res.ok ? res.summary : res.error);
        openWaveDetailModal(wave.id);
        if (typeof render === 'function') render();
      };
    }
    sheet.querySelectorAll('[data-ld-wm-rmpack]').forEach(btn => {
      btn.onclick = () => {
        const res = eng.assignWorkerToWave(wave.id, Number(btn.dataset.ldWmRmpack), 'remove_pack');
        if (typeof toast === 'function') toast(res.ok ? res.summary : res.error);
        openWaveDetailModal(wave.id);
        if (typeof render === 'function') render();
      };
    });
    sheet.querySelectorAll('[data-ld-wm-scanner]').forEach(btn => {
      btn.onclick = () => openScannerModal(btn.dataset.ldWmScanner);
    });
    sheet.querySelectorAll('[data-ld-wm-ocard]').forEach(btn => {
      btn.onclick = () => {
        const oid = btn.dataset.ldWmOcard;
        if (typeof close_ === 'function') close_();
        if (typeof orderCard === 'function') orderCard(oid);
      };
    });
    sheet.querySelectorAll('[data-ld-wm-pack]').forEach(btn => {
      btn.onclick = () => {
        const oid = btn.dataset.ldWmPack;
        const res = eng.toggleWaveOrderPacked(wave.id, oid);
        if (res.ok) {
          openWaveDetailModal(wave.id, res.packed ? oid : '');
          if (typeof render === 'function') render();
        }
      };
    });
    const handBtn = sheet.querySelector('#ld-wm-handover');
    if (handBtn) {
      handBtn.onclick = () => {
        eng.updateWave(wave.id, { handedOver: true });
        if (typeof toast === 'function') toast(tr(`Fala ${wave.carrier} została wydana kierowcy`, `Welle ${wave.carrier} an Fahrer übergeben`));
        openWaveDetailModal(wave.id);
        if (typeof render === 'function') render();
      };
    }
  }

  function getAiStages() {
    return [
      tr('Sprawdzam bieżące zamówienia i godziny podjazdów kurierów...', 'Prüfe aktuelle Bestellungen und Kurier-Cut-offs...'),
      tr('Analizuję obciążenie, wydajność i uprawnienia UDT zespołu...', 'Analysiere Auslastung, Leistung und UDT-Berechtigungen...'),
      tr('Układam plan przesunięć i sprawdzam bufor rampy...', 'Erstelle Einsatzplan und prüfe Rampenpuffer...')
    ];
  }

  function renderAiBannerInnerHtml(eng, st, a) {
    const ai = eng.getAiState();
    const aiStages = getAiStages();
    if (ai.loading) {
      const barW = ai.stageIndex === 0 ? 34 : (ai.stageIndex === 1 ? 68 : 92);
      return `<div class="ld-ai-banner">
        <div class="ld-ai-thinking">
          ${svgIco('loader', 'spin')}
          <div style="flex:1;min-width:0">
            <b data-ld-ai-stage-text>${escHtml(aiStages[ai.stageIndex] || aiStages[0])}</b>
            <div class="ld-ai-thinking-bar"><i data-ld-ai-stage-bar style="width:${barW}%"></i></div>
          </div>
        </div>
      </div>`;
    }
    if (ai.mode !== 'live_ai' && ai.mode !== 'offline_fallback') return '';

    const hasActions = a.recommendations.length > 0 || a.kpis.riskWavesCount > 0;
    const pillCls = hasActions ? 'is-warn' : 'is-ok';
    const pillLabel = hasActions
      ? tr('Zalecane przesunięcia', 'Anpassungen empfohlen')
      : tr('Zmiana stabilna', 'Schicht stabil');

    const delayedDel = st.deliveries.filter(d => d.status === 'delayed').length;
    const activeDel = st.deliveries.filter(d => d.status !== 'done').length;
    const validUdtCount = st.workers.filter(w => w.status === 'Aktywny' && eng.hasValidUdt(w)).length;
    const topRiskWave = a.waveMetrics.find(w => w.status === 'crit') || a.waveMetrics.find(w => w.status === 'warn');

    const areas = [
      {
        ico: 'truck',
        name: tr('Wysyłki i kurierzy', 'Versand & Kuriere'),
        dot: a.kpis.riskWavesCount ? 'is-crit' : (topRiskWave ? 'is-warn' : 'is-ok'),
        val: topRiskWave
          ? `${escHtml(topRiskWave.carrier)} · ${topRiskWave.cutoffMin} min (${topRiskWave.remaining} ${tr('pacz.', 'Pak.')})`
          : `${a.kpis.remainingPacks} ${tr('otwartych paczek · bez opóźnień', 'offene Pakete · im Plan')}`
      },
      {
        ico: 'inbox',
        name: tr('Przyjęcia', 'Wareneingang'),
        dot: delayedDel ? 'is-warn' : 'is-ok',
        val: delayedDel
          ? `${delayedDel} ${tr('opóźniona dostawa', 'verspätete Lieferung')}`
          : (activeDel ? `${activeDel} ${tr('aktywne dostawy · zgodnie z planem', 'aktive Lieferungen · im Plan')}` : tr('Brak oczekujących dostaw', 'Keine offenen Lieferungen'))
      },
      {
        ico: 'wrench',
        name: tr('Zwroty i sprzęt', 'Retouren & Geräte'),
        dot: a.kpis.machinesNeedingCheck ? 'is-warn' : 'is-ok',
        val: `${a.kpis.pendingReturns} ${tr('zwrotów', 'Retouren')} · ${a.kpis.machinesNeedingCheck ? `${a.kpis.machinesNeedingCheck} ${tr('do kontroli', 'zu prüfen')}` : tr('sprzęt sprawny', 'Geräte OK')}`
      },
      {
        ico: 'shield',
        name: tr('Uprawnienia UDT', 'UDT-Nachweise'),
        dot: a.kpis.udtAlertsCount ? 'is-warn' : (validUdtCount ? 'is-ok' : 'is-crit'),
        val: `${validUdtCount} ${tr('aktywnych operatorów', 'aktive Fahrer')}${a.kpis.udtAlertsCount ? ` · ${a.kpis.udtAlertsCount} ${tr('uwaga', 'Hinweis')}` : ''}`
      }
    ];

    const hasDetails = Boolean(ai.reasoning || ai.rejectedNotes.length);

    return `<div class="ld-ai-banner">
      <div class="ld-ai-banner-top">
        <div class="ld-ai-title-wrap">
          <h4>${svgIco('sparkles')} ${tr('Podsumowanie analizy AI', 'KI-Analyse Zusammenfassung')}</h4>
          <span class="ld-ai-pill ${pillCls}"><i class="ld-dot ${pillCls}"></i>${escHtml(pillLabel)}</span>
        </div>
        <div class="ld-ai-meta-right">
          <span class="ld-ai-meta"><b>${escHtml(ai.provider)}</b> · ${escHtml(ai.analyzedAt)}${ai.latencyMs ? ` · ${(ai.latencyMs / 1000).toFixed(1)} s` : ''}</span>
          <button type="button" class="btn ghost row-btn" data-ld-run-ai-inline>${svgIco('refresh')} ${tr('Odśwież analizę', 'Neu analysieren')}</button>
        </div>
      </div>

      <p class="ld-ai-summary">${escHtml(humanizeAiText(ai.summary))}</p>

      <div class="ld-ai-areas">
        ${areas.map(ar => `<div class="ld-ai-area">
          <div class="ld-ai-area-hd"><span>${svgIco(ar.ico)} ${escHtml(ar.name)}</span><i class="ld-dot ${ar.dot}"></i></div>
          <div class="ld-ai-area-val">${ar.val}</div>
        </div>`).join('')}
      </div>

      ${hasDetails ? `<div class="ld-ai-details-wrap">
        <button type="button" class="ld-ai-toggle" data-ld-ai-details-btn aria-expanded="${aiDetailsOpen ? 'true' : 'false'}">
          <span>${tr('Szczegółowe uzasadnienie', 'Ausführliche Begründung')}</span>
          ${svgIco('chevronDown')}
        </button>
        <div class="ld-ai-details-body${aiDetailsOpen ? ' is-open' : ''}" data-ld-ai-details-body>
          ${escHtml(humanizeAiText(ai.reasoning))}
          ${ai.rejectedNotes.length ? `<div style="margin-top:8px"><b>${tr('Walidacja BHP / UDT:', 'BHP-/UDT-Prüfung:')}</b> ${escHtml(ai.rejectedNotes.join(' '))}</div>` : ''}
        </div>
      </div>` : ''}
    </div>`;
  }

  function bindAiBannerEvents(box, eng, onRunAi) {
    const slot = box?.querySelector?.('[data-ld-ai-banner]');
    if (!slot) return;
    const inlineBtn = slot.querySelector('[data-ld-run-ai-inline]');
    if (inlineBtn) inlineBtn.onclick = () => onRunAi();
    const detBtn = slot.querySelector('[data-ld-ai-details-btn]');
    const detBody = slot.querySelector('[data-ld-ai-details-body]');
    if (detBtn && detBody) {
      detBtn.onclick = () => {
        aiDetailsOpen = !aiDetailsOpen;
        detBtn.setAttribute('aria-expanded', aiDetailsOpen ? 'true' : 'false');
        detBody.classList.toggle('is-open', aiDetailsOpen);
      };
    }
  }

  function updateAiBannerInPlace(box, eng, onRunAi) {
    const ai = eng.getAiState();
    const st = eng.getState();
    const runBtn = box?.querySelector?.('#ld-run-ai');
    if (runBtn) {
      runBtn.disabled = Boolean(ai.loading);
      runBtn.innerHTML = `${ai.loading ? svgIco('loader', 'spin') : svgIco('sparkles')} <span>${ai.loading ? tr('Analizuję magazyn...', 'Analysiere Lager...') : tr('Przeanalizuj z AI', 'Mit KI analysieren')}</span>`;
    }
    const slot = box?.querySelector?.('[data-ld-ai-banner]');
    if (!slot) return;
    if (ai.loading) {
      const stageTxt = slot.querySelector('[data-ld-ai-stage-text]');
      const stageBar = slot.querySelector('[data-ld-ai-stage-bar]');
      const stages = getAiStages();
      const barW = ai.stageIndex === 0 ? 34 : (ai.stageIndex === 1 ? 68 : 92);
      if (stageTxt && stageBar) {
        stageTxt.textContent = stages[ai.stageIndex] || stages[0];
        stageBar.style.width = `${barW}%`;
        return;
      }
    }
    const a = eng.analyze();
    slot.innerHTML = renderAiBannerInnerHtml(eng, st, a);
    bindAiBannerEvents(box, eng, onRunAi);
  }

  /* ==================== Modern Schedule & Leaves Renderer ==================== */

  function analyzeLeaveImpact(leaveObj, staffList, leavesList) {
    const emp = staffList.find(e => e.id === leaveObj.emp);
    if (!emp) return { hasCollision: false, udtRisk: false, notes: [] };
    const overlaps = leavesList.filter(x => x.id !== leaveObj.id && x.st !== 'no' && x.from <= leaveObj.to && leaveObj.from <= x.to);
    const notes = [];
    let hasCollision = false;
    let udtRisk = false;

    if (overlaps.length) {
      hasCollision = true;
      const names = overlaps.map(x => {
        const oe = staffList.find(s => s.id === x.emp);
        return `${oe ? oe.name : '#' + x.emp} (${fmtShortDm(x.from)}-${fmtShortDm(x.to)})`;
      });
      notes.push(tr(`Nakłada się z nieobecnością: ${names.join(', ')}`, `Überschneidung mit Abwesenheit: ${names.join(', ')}`));
    }

    if (emp.udt) {
      const otherShiftUdt = staffList.filter(s =>
        s.id !== emp.id &&
        s.udt &&
        s.shift === emp.shift &&
        !overlaps.some(x => x.emp === s.id)
      );
      if (otherShiftUdt.length === 0) {
        udtRisk = true;
        hasCollision = true;
        notes.push(tr(`Uwaga UDT: znika jedyny operator UDT na zmianie ${emp.shift}`, `UDT-Warnung: kein weiterer UDT-Fahrer in Schicht ${emp.shift}`));
      } else {
        notes.push(tr(`UDT na zmianie ${emp.shift}: pozostaje ${otherShiftUdt.map(x => x.name).join(', ')}`, `UDT in Schicht ${emp.shift}: verbleibt ${otherShiftUdt.map(x => x.name).join(', ')}`));
      }
    }

    return { hasCollision, udtRisk, overlaps, notes };
  }

  function renderModernScheduleHtml(eng, legacyScheduleHtml) {
    const h = getHostScheduleHelpers();
    const staffList = h.staffList;
    const leavesList = h.leavesList;
    if (!Array.isArray(staffList) || !Array.isArray(leavesList)) {
      return legacyScheduleHtml || '';
    }

    const schedTab = h.getStab();
    const waitCount = leavesList.filter(l => !l.st).length;
    const topNav = `<div class="ld-sched-top">
      <div class="seg">
        <button type="button" data-ld-stab="plan" class="${schedTab === 'plan' ? 'on' : ''}">${svgIco('calendar')} ${tr('Grafik zmian', 'Schichtplan')}</button>
        <button type="button" data-ld-stab="leave" class="${schedTab === 'leave' ? 'on' : ''}">${tr('Urlopy i nieobecności', 'Urlaub & Abwesenheit')} (${waitCount})</button>
      </div>
      <button type="button" class="btn dark" data-act="leaveNew">${svgIco('plus')} ${tr('Nowy wniosek', 'Neuer Antrag')}</button>
    </div>`;

    const legacyTasksHtml = h.taskAssigns.length ? `<div class="card" style="margin-top:14px">
      <div class="ld-card-hd"><h3>${tr('Aktywne przydziały zamówień', 'Aktive Auftragszuweisungen')}</h3></div>
      <div style="display:flex;flex-direction:column;gap:7px">${h.taskAssigns.map(ta => `<div class="ld-ops-row">
        <div>
          <b>${escHtml(ta.workerName)}</b> <span class="muted">(${escHtml(ta.workerRole)} · ${escHtml(ta.zone)})</span>
          <small>${ta.orderIds.join(', ')}${ta.note ? ` · ${escHtml(ta.note)}` : ''}</small>
        </div>
        <button type="button" class="btn ghost row-btn" data-act="unassignItem:${escHtml(ta.id)}">${tr('Cofnij', 'Rückgängig')}</button>
      </div>`).join('')}</div>
    </div>` : '';

    if (schedTab === 'leave') {
      const curMonth = todayIso().slice(0, 7);
      const approvedMonthCount = leavesList.filter(l => l.st === 'ok' && (String(l.from).startsWith(curMonth) || String(l.to).startsWith(curMonth))).length;
      const impactMap = new Map();
      let collisionCount = 0;
      for (const l of leavesList) {
        const imp = analyzeLeaveImpact(l, staffList, leavesList);
        impactMap.set(l.id, imp);
        if (l.st !== 'no' && (imp.hasCollision || imp.udtRisk)) collisionCount++;
      }

      const filtered = [...leavesList]
        .filter(l => {
          if (leaveFilter === 'pending') return !l.st;
          if (leaveFilter === 'approved') return l.st === 'ok';
          if (leaveFilter === 'rejected') return l.st === 'no';
          return true;
        })
        .sort((x, y) => (!!x.st - !!y.st) || String(x.from).localeCompare(String(y.from)));

      const leaveBody = `
        <div class="ld-leave-kpis">
          <div class="ld-leave-kpi"><div><small>${tr('Oczekujące wnioski', 'Offene Anträge')}</small><b>${waitCount}</b></div><i class="ld-dot ${waitCount ? 'is-warn' : 'is-ok'}"></i></div>
          <div class="ld-leave-kpi"><div><small>${tr('Zatwierdzone w tym miesiącu', 'Diesen Monat genehmigt')}</small><b>${approvedMonthCount}</b></div><i class="ld-dot is-ok"></i></div>
          <div class="ld-leave-kpi"><div><small>${tr('Kolizje obsady / UDT', 'Besetzungs- / UDT-Konflikte')}</small><b>${collisionCount}</b></div><i class="ld-dot ${collisionCount ? 'is-crit' : 'is-ok'}"></i></div>
        </div>

        <div class="ld-leave-bar">
          <div class="ld-nfilt" style="margin:0">
            ${[['all', tr('Wszystkie', 'Alle')], ['pending', tr('Oczekujące', 'Offen')], ['approved', tr('Zatwierdzone', 'Genehmigt')], ['rejected', tr('Odrzucone', 'Abgelehnt')]].map(([k, lbl]) =>
              `<button type="button" class="${leaveFilter === k ? 'on' : ''}" data-ld-lfilt="${k}">${escHtml(lbl)}</button>`
            ).join('')}
          </div>
          <span class="muted" style="font-size:12px">${tr('Wyświetlono wniosków', 'Angezeigte Anträge')}: <b>${filtered.length}</b></span>
        </div>

        <div class="ld-leave-list">
          ${filtered.length ? filtered.map(l => {
            const emp = staffList.find(e => e.id === l.emp);
            if (!emp) return '';
            const daysCnt = h.ldaysFn(l).length;
            const remDays = h.leftFn(emp);
            const totalLimit = Number(emp.limit || 26);
            const poolPct = Math.max(0, Math.min(100, Math.round((remDays / Math.max(1, totalLimit)) * 100)));
            const imp = impactMap.get(l.id) || { hasCollision: false, udtRisk: false, notes: [] };
            const statusDot = !l.st
              ? `<span class="ld-dot-stat is-warn"><i class="ld-dot is-warn"></i>${tr('Oczekuje', 'Offen')}</span>`
              : (l.st === 'ok'
                ? `<span class="ld-dot-stat is-ok"><i class="ld-dot is-ok"></i>${tr('Zatwierdzony', 'Genehmigt')}</span>`
                : `<span class="ld-dot-stat is-crit"><i class="ld-dot is-crit"></i>${tr('Odrzucony', 'Abgelehnt')}</span>`);

            return `<div class="ld-leave-card" data-ld-leave-card="${l.id}">
              <div class="ld-leave-hd">
                <div class="ld-leave-who">
                  <span class="ld-avatar">${escHtml(getInitials(emp.name))}</span>
                  <div>
                    <div class="ld-emp-name">
                      <span>${escHtml(emp.name)}</span>
                      ${emp.udt ? '<span class="ld-tag is-udt-ok">UDT</span>' : ''}
                      <span class="ld-tag">${escHtml(l.type)}</span>
                    </div>
                    <div class="ld-leave-meta">
                      <span>${escHtml(emp.role)} · ${tr('Zmiana', 'Schicht')} ${escHtml(emp.shift)}</span>
                      <span>·</span>
                      <b>${escHtml(fmtShortDm(l.from))} – ${escHtml(fmtShortDm(l.to))}</b>
                      <span>(${daysCnt} ${tr(daysCnt === 1 ? 'dzień rob.' : 'dni rob.', daysCnt === 1 ? 'Arbeitstag' : 'Arbeitstage')})</span>
                    </div>
                  </div>
                </div>
                ${statusDot}
              </div>

              <div class="ld-leave-mid">
                <div class="ld-leave-comment">
                  <small>${svgIco('messageSquare')} ${tr('Komentarz pracownika', 'Kommentar des Mitarbeiters')}</small>
                  <span>${escHtml(l.comment || tr('Brak dodatkowego komentarza do wniosku.', 'Kein zusätzlicher Kommentar angegeben.'))}</span>
                </div>
                <div class="ld-leave-pool">
                  <div class="ld-leave-pool-hd">
                    <span>${tr('Pula urlopowa', 'Urlaubskontingent')}</span>
                    <b>${tr(`Pozostało ${remDays} z ${totalLimit} dni`, `${remDays} von ${totalLimit} Tagen frei`)}</b>
                  </div>
                  <div class="ld-bar" style="margin:0"><i style="width:${poolPct}%;background:${remDays < daysCnt && h.fromPoolFn(l.type) ? '#dc2626' : '#10b981'}"></i></div>
                  <small class="muted">${tr('Po zatwierdzeniu', 'Nach Genehmigung')}: ${Math.max(0, remDays - (l.st === 'ok' || !h.fromPoolFn(l.type) ? 0 : daysCnt))} ${tr('dni', 'Tage')}</small>
                </div>
              </div>

              <div class="ld-leave-impact">
                <i class="ld-dot ${imp.udtRisk ? 'is-crit' : (imp.hasCollision ? 'is-warn' : 'is-ok')}"></i>
                <b>${tr('Wpływ na obsadę:', 'Auswirkung auf Besetzung:')}</b>
                <span>${imp.notes.length ? escHtml(imp.notes.join(' · ')) : tr('Brak kolizji urlopowych i pełna ciągłość obsady.', 'Keine Überschneidungen, volle Besetzung gesichert.')}</span>
              </div>

              <div class="ld-leave-foot">
                ${!l.st ? `
                  <input type="text" class="ld-leave-note-inp" data-ld-leave-note="${l.id}" maxlength="140" placeholder="${tr('Notatka kierownika (opcjonalnie)...', 'Notiz der Leitung (optional)...')}" value="${escHtml(l.managerNote || '')}">
                  <div class="act" style="margin:0">
                    <button type="button" class="btn dark row-btn" data-ld-leave-act="${l.id}|ok">${svgIco('check')} ${tr('Zatwierdź', 'Genehmigen')}</button>
                    <button type="button" class="btn ghost row-btn" data-ld-leave-act="${l.id}|no">${tr('Odrzuć', 'Ablehnen')}</button>
                  </div>
                ` : `
                  <div class="ld-leave-mgr-note">${l.managerNote ? `<b>${tr('Notatka kierownika:', 'Notiz:')}</b> ${escHtml(l.managerNote)}` : tr('Decyzja zapisana w grafiku zmian.', 'Entscheidung im Schichtplan hinterlegt.')}</div>
                  <button type="button" class="btn ghost row-btn" data-ld-leave-act="${l.id}|">${svgIco('undo')} ${tr('Cofnij decyzję', 'Rückgängig')}</button>
                `}
              </div>
            </div>`;
          }).join('') : `<div class="card"><div class="muted" style="font-size:13px">${tr('Brak wniosków urlopowych w wybranym filtrze.', 'Keine Urlaubsanträge in diesem Filter.')}</div></div>`}
        </div>
      `;

      return topNav + leaveBody + legacyTasksHtml;
    }

    // Modern Shift Planner ("Grafik zmian")
    const wOff = h.getWeek();
    const mon = getMondayForOffset(wOff);
    const days = [];
    for (let i = 0; i < schedRangeDays; i++) {
      const d = new Date(mon.getTime());
      d.setDate(mon.getDate() + i);
      days.push(d);
    }
    const todayStr = todayIso();

    const dayMeta = days.map(d => {
      const k = addDaysIso(0, d);
      const isHol = Boolean(h.isHoliday(d));
      const isWknd = d.getDay() === 0 || d.getDay() === 6;
      let s1 = 0, s2 = 0, udtTotal = 0, udt1 = 0, udt2 = 0;
      if (!isHol) {
        for (const e of staffList) {
          if (h.onLeaveFn(e, k)) continue;
          const sh = h.shiftOfFn(e, k);
          if (sh === 'I') { s1++; if (e.udt) { udtTotal++; udt1++; } }
          else if (sh === 'II') { s2++; if (e.udt) { udtTotal++; udt2++; } }
        }
      }
      const udtWarn = !isHol && !isWknd && (udtTotal === 0 || (s1 > 0 && udt1 === 0) || (s2 > 0 && udt2 === 0));
      const staffWarn = !isHol && !isWknd && (s1 < 2 || s2 < 2);
      return { date: d, iso: k, isToday: k === todayStr, isHol, isWknd, s1, s2, udtTotal, udt1, udt2, udtWarn, staffWarn };
    });

    const auditIssues = dayMeta.filter(dm => dm.udtWarn || dm.staffWarn);
    const auditHtml = schedUdtAuditOpen ? `<div class="ld-sched-audit">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span style="display:inline-flex;align-items:center;gap:7px;font-weight:700"><i class="ld-dot ${auditIssues.length ? 'is-warn' : 'is-ok'}"></i>${tr('Audyt obsady i uprawnień UDT w tygodniu', 'UDT- & Schichtbesetzungs-Prüfung')}</span>
        <button type="button" class="btn ghost row-btn" data-ld-sched-audit-close>${tr('Ukryj', 'Ausblenden')}</button>
      </div>
      ${auditIssues.length ? auditIssues.map(dm => `<div style="font-size:12px;color:var(--ink)">
        <b>${escHtml(fmtWeekdayShort(dm.date))} ${escHtml(fmtShortDm(dm.iso))}:</b>
        ${dm.udt1 === 0 && dm.s1 > 0 ? tr('Brak operatora UDT na Zmianie I. ', 'Kein UDT-Fahrer in Schicht I. ') : ''}
        ${dm.udt2 === 0 && dm.s2 > 0 ? tr('Brak operatora UDT na Zmianie II. ', 'Kein UDT-Fahrer in Schicht II. ') : ''}
        ${dm.staffWarn ? tr(`Niska obsada (Zmiana I: ${dm.s1}, Zmiana II: ${dm.s2}).`, `Geringe Besetzung (Schicht I: ${dm.s1}, Schicht II: ${dm.s2}).`) : ''}
      </div>`).join('')
        : `<div style="font-size:12px;color:#15803d">${tr('Każdy dzień roboczy ma prawidłową obsadę na obu zmianach oraz pokrycie operatorów UDT.', 'Jeder Werktag hat vollständige Besetzung und UDT-Abdeckung.')}</div>`}
    </div>` : '';

    const shiftOpts = [
      ['I', tr('Zmiana I', 'Schicht I'), '06–14'],
      ['II', tr('Zmiana II', 'Schicht II'), '14–22'],
      ['-', tr('Wolne', 'Frei'), ''],
      ['L4', 'L4', tr('Chorobowe', 'Krank')]
    ];

    const planHtml = `<div class="card">
      <div class="ld-sched-bar">
        <div class="ld-sched-nav">
          <button type="button" class="btn ghost row-btn" data-ld-week="-1">${tr('Poprzedni', 'Vorherige')}</button>
          <button type="button" class="btn ghost row-btn" data-ld-week="0">${tr('Dziś', 'Heute')}</button>
          <button type="button" class="btn ghost row-btn" data-ld-week="1">${tr('Następny', 'Nächste')}</button>
          <span class="ld-sched-range">${escHtml(fmtShortDm(dayMeta[0].iso))} – ${escHtml(fmtShortDm(dayMeta[dayMeta.length - 1].iso))}</span>
        </div>
        <div class="ld-sched-nav">
          <div class="seg">
            <button type="button" data-ld-srange="5" class="${schedRangeDays === 5 ? 'on' : ''}">${tr('Pn–Pt', 'Mo–Fr')}</button>
            <button type="button" data-ld-srange="7" class="${schedRangeDays === 7 ? 'on' : ''}">${tr('Pn–Nd', 'Mo–So')}</button>
          </div>
          <button type="button" class="btn ghost row-btn" data-ld-sched-copy>${svgIco('copy')} ${tr('Kopiuj poprzedni tydzień', 'Vorwoche kopieren')}</button>
          <button type="button" class="btn row-btn" data-ld-sched-audit>${svgIco('shield')} ${tr('Sprawdź obsadę UDT', 'UDT-Besetzung prüfen')}</button>
        </div>
      </div>

      ${auditHtml}

      <div class="ld-sched-wrap">
        <table class="ld-sched-tbl">
          <thead>
            <tr>
              <th>${tr('Pracownik', 'Mitarbeiter')}</th>
              <th>${tr('Godziny', 'Std.')}</th>
              ${dayMeta.map(dm => `<th>
                <div class="ld-sched-day-hd${dm.isToday ? ' is-today' : ''}${dm.isHol || dm.isWknd ? ' is-off' : ''}">
                  <div class="ld-sched-day-name">
                    <span>${escHtml(fmtWeekdayShort(dm.date))} ${escHtml(fmtShortDm(dm.iso))}</span>
                    ${dm.isToday ? `<span class="ld-tag">${tr('Dziś', 'Heute')}</span>` : (dm.isHol ? `<span class="ld-tag">${tr('Święto', 'Feiertag')}</span>` : '')}
                  </div>
                  ${dm.isHol ? `<div class="ld-sched-sum"><span class="ld-sched-chip">${tr('Dzień wolny', 'Feiertag')}</span></div>` : `<div class="ld-sched-sum">
                    <span class="ld-sched-chip${!dm.isWknd && dm.s1 < 2 ? ' is-warn' : ''}">I: ${dm.s1}</span>
                    <span class="ld-sched-chip${!dm.isWknd && dm.s2 < 2 ? ' is-warn' : ''}">II: ${dm.s2}</span>
                    <span class="ld-sched-chip${dm.udtWarn ? ' is-crit' : ''}" title="${tr(`UDT: Zmiana I=${dm.udt1}, Zmiana II=${dm.udt2}`, `UDT: Schicht I=${dm.udt1}, Schicht II=${dm.udt2}`)}">UDT: ${dm.udtTotal}</span>
                  </div>`}
                </div>
              </th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${staffList.map(e => {
              let weekHours = 0;
              const cellsHtml = dayMeta.map(dm => {
                if (dm.isHol) {
                  return `<td><div class="ld-shift-tile is-holiday"><span>${tr('Święto', 'Feiertag')}</span><small>0h</small></div></td>`;
                }
                if (h.onLeaveFn(e, dm.iso)) {
                  return `<td><div class="ld-shift-tile is-leave"><span>${tr('Urlop', 'Urlaub')}</span><small>${tr('zatwierdzony', 'genehmigt')}</small></div></td>`;
                }
                const sh = h.shiftOfFn(e, dm.iso);
                if (sh === 'I' || sh === 'II') weekHours += 8;
                const cellKey = `${e.id}|${dm.iso}`;
                const isOpen = openShiftPopoverKey === cellKey;
                const tileCls = sh === 'I' ? 'is-s1' : sh === 'II' ? 'is-s2' : sh === 'L4' ? 'is-l4' : 'is-off';
                const tileTitle = sh === 'I' ? tr('Zmiana I', 'Schicht I') : sh === 'II' ? tr('Zmiana II', 'Schicht II') : sh === 'L4' ? 'L4' : tr('Wolne', 'Frei');
                const tileSub = sh === 'I' ? '06–14' : sh === 'II' ? '14–22' : sh === 'L4' ? tr('chorobowe', 'krank') : '—';
                return `<td class="ld-shift-cell">
                  <button type="button" class="ld-shift-tile ${tileCls}" data-ld-shift-open="${escHtml(cellKey)}">
                    <span>${escHtml(tileTitle)}</span>
                    <small>${escHtml(tileSub)}</small>
                  </button>
                  ${isOpen ? `<div class="ld-shift-pop" data-ld-shift-pop>
                    ${shiftOpts.map(([val, lbl, hrs]) => `<button type="button" class="${sh === val ? 'is-sel' : ''}" data-ld-shift-set="${escHtml(cellKey)}|${escHtml(val)}"><span>${escHtml(lbl)}</span><small>${escHtml(hrs)}</small></button>`).join('')}
                  </div>` : ''}
                </td>`;
              }).join('');
              return `<tr>
                <td>
                  <div class="ld-emp-cell">
                    <span class="ld-avatar">${escHtml(getInitials(e.name))}</span>
                    <div class="ld-emp-info">
                      <div class="ld-emp-name"><span>${escHtml(e.name)}</span>${e.udt ? '<span class="ld-tag is-udt-ok">UDT</span>' : ''}</div>
                      <span class="ld-emp-role">${escHtml(e.role)}</span>
                    </div>
                  </div>
                </td>
                <td><span class="ld-hours-pill">${weekHours}h</span></td>
                ${cellsHtml}
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

    return topNav + planHtml + legacyTasksHtml;
  }

  function bindModernScheduleEvents(box, eng, legacyScheduleHtml) {
    const h = getHostScheduleHelpers();
    const rerenderSilent = () => renderView(box, legacyScheduleHtml, { silent: true });

    box.querySelectorAll('[data-ld-stab]').forEach(btn => {
      btn.onclick = () => {
        openShiftPopoverKey = null;
        h.setStab(btn.dataset.ldStab);
        rerenderSilent();
      };
    });

    box.querySelectorAll('[data-ld-week]').forEach(btn => {
      btn.onclick = () => {
        openShiftPopoverKey = null;
        const delta = Number(btn.dataset.ldWeek);
        h.setWeek(delta === 0 ? 0 : h.getWeek() + delta);
        rerenderSilent();
      };
    });

    box.querySelectorAll('[data-ld-srange]').forEach(btn => {
      btn.onclick = () => {
        openShiftPopoverKey = null;
        schedRangeDays = Number(btn.dataset.ldSrange) === 7 ? 7 : 5;
        rerenderSilent();
      };
    });

    const copyBtn = box.querySelector('[data-ld-sched-copy]');
    if (copyBtn && Array.isArray(h.staffList)) {
      copyBtn.onclick = () => {
        openShiftPopoverKey = null;
        const wOff = h.getWeek();
        const curMon = getMondayForOffset(wOff);
        const prevMon = getMondayForOffset(wOff - 1);
        let copied = 0;
        for (let i = 0; i < schedRangeDays; i++) {
          const cd = new Date(curMon.getTime()); cd.setDate(curMon.getDate() + i);
          const pd = new Date(prevMon.getTime()); pd.setDate(prevMon.getDate() + i);
          const ck = addDaysIso(0, cd);
          const pk = addDaysIso(0, pd);
          if (h.isHoliday(cd)) continue;
          for (const e of h.staffList) {
            if (h.onLeaveFn(e, ck)) continue;
            if (!e.plan) e.plan = {};
            e.plan[ck] = h.shiftOfFn(e, pk);
            copied++;
          }
        }
        wmsLogSafe('Grafik', `Skopiowano obsadę z poprzedniego tygodnia (${copied} wpisów)`);
        if (typeof toast === 'function') toast(tr('Skopiowano grafik z poprzedniego tygodnia', 'Schichtplan aus der Vorwoche kopiert'));
        rerenderSilent();
      };
    }

    const auditBtn = box.querySelector('[data-ld-sched-audit]');
    if (auditBtn) {
      auditBtn.onclick = () => {
        schedUdtAuditOpen = !schedUdtAuditOpen;
        rerenderSilent();
      };
    }
    const auditClose = box.querySelector('[data-ld-sched-audit-close]');
    if (auditClose) {
      auditClose.onclick = () => {
        schedUdtAuditOpen = false;
        rerenderSilent();
      };
    }

    box.querySelectorAll('[data-ld-shift-open]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const key = btn.dataset.ldShiftOpen;
        openShiftPopoverKey = openShiftPopoverKey === key ? null : key;
        rerenderSilent();
      };
    });

    box.querySelectorAll('[data-ld-shift-set]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const [empIdStr, dateIso, val] = btn.dataset.ldShiftSet.split('|');
        const e = (h.staffList || []).find(x => String(x.id) === empIdStr);
        if (e) {
          if (!e.plan) e.plan = {};
          e.plan[dateIso] = val;
          wmsLogSafe('Grafik', `${e.name} (${fmtShortDm(dateIso)}): ${val}`);
        }
        openShiftPopoverKey = null;
        rerenderSilent();
      };
    });

    box.querySelectorAll('[data-ld-lfilt]').forEach(btn => {
      btn.onclick = () => {
        leaveFilter = btn.dataset.ldLfilt;
        rerenderSilent();
      };
    });

    box.querySelectorAll('[data-ld-leave-act]').forEach(btn => {
      btn.onclick = () => {
        const [idStr, decision] = btn.dataset.ldLeaveAct.split('|');
        const cardEl = btn.closest('[data-ld-leave-card]');
        const noteInp = cardEl ? cardEl.querySelector(`[data-ld-leave-note="${idStr}"]`) : null;
        const mgrNote = noteInp ? noteInp.value.trim() : undefined;

        const commitLeave = () => {
          if (typeof setLeave === 'function') {
            setLeave(Number(idStr), decision, mgrNote);
          } else if (Array.isArray(h.leavesList)) {
            const l = h.leavesList.find(x => String(x.id) === idStr);
            if (l) {
              l.st = decision || null;
              if (mgrNote !== undefined) l.managerNote = mgrNote;
            }
            rerenderSilent();
          }
        };

        if (decision === 'ok') {
          btn.classList.add('ld-btn-approved');
          btn.innerHTML = `${animatedCheckSvg(true)} ${tr('Zatwierdzono', 'Genehmigt')}`;
          setTimeout(commitLeave, 520);
        } else {
          commitLeave();
        }
      };
    });
  }

  function renderView(box, legacyScheduleHtml, opts = {}) {
    const eng = ensureEngine();
    const st = eng.getState();
    const ai = eng.getAiState();
    const a = eng.analyze();
    const topWave = a.waveMetrics.filter(w=>w.cutoffMin>0).sort((a,b)=>a.cutoffMin-b.cutoffMin)[0];

    const hadRoot = Boolean(box?.querySelector?.('.ld-root'));
    const shouldAnimateEnter = opts.forceAnimate === true || (!opts.silent && (!hadRoot || lastRenderedSubTab !== st.subTab));
    lastRenderedSubTab = st.subTab;

    const prevScrollY = typeof window !== 'undefined' && typeof window.scrollY === 'number' ? window.scrollY : 0;
    const prevScrollX = typeof window !== 'undefined' && typeof window.scrollX === 'number' ? window.scrollX : 0;
    const prevNotifScroll = box?.querySelector?.('.ld-notif-feed')?.scrollTop || 0;

    const subTabs = [
      ['tower', tr('Dyspozytor zmiany', 'Schichtdisponent')],
      ['team', tr('Zespół i zadania', 'Team & Aufgaben')],
      ['ops', tr('Kurierzy, dostawy i sprzęt', 'Kuriere, Eingänge & Geräte')],
      ['schedule', tr('Grafik i urlopy', 'Schichtplan & Urlaub')]
    ];

    const kpiHtml = typeof kpis === 'function' ? kpis([
      [tr('Paczki dziś', 'Pakete heute'), `${a.kpis.remainingPacks} / ${a.kpis.totalPacks}`, a.kpis.riskWavesCount ? 'warn' : '', st.dataMode === 'live' ? tr('otwarte / łącznie (dane na żywo WMS)', 'offen / gesamt (Live WMS)') : tr('do spakowania / łącznie (test szczytu)', 'offen / gesamt (Lasttest)')],
      [tr('Najbliższy odbiór', 'Nächste Abholung'), topWave ? `${topWave.carrier} · ${topWave.cutoffMin} min` : '-', topWave?.status === 'crit' ? 'err' : topWave?.status === 'warn' ? 'warn' : '', topWave ? `${formatWaveCapacity(topWave)} (${topWave.dock})` : ''],
      [tr('Aktywny zespół', 'Aktives Team'), `${a.kpis.activeWorkers} / ${a.kpis.totalWorkers}`, '', `${a.recommendations.length} ${tr('sugestii dyspozytora', 'Vorschläge')}`],
      [tr('Zwroty / Sprzęt', 'Retouren / Geräte'), `${a.kpis.pendingReturns} / ${a.kpis.machinesNeedingCheck}`, a.kpis.machinesNeedingCheck ? 'warn' : '', `${a.kpis.udtAlertsCount} ${tr('alerty UDT', 'UDT-Hinweise')}`]
    ]) : '';

    // Calm operational summary bar
    const critCount = a.alerts.filter(x => x.severity === 'crit').length;
    const statusDotCls = critCount ? 'is-crit is-pulse' : (a.alerts.length ? 'is-warn' : 'is-ok');
    const statusBarHtml = `<div class="ld-status-bar">
      <div class="ld-status-hd">
        <div class="ld-status-title">
          <i class="ld-dot ${statusDotCls}"></i>
          <span>${tr('Stan operacyjny zmiany', 'Operativer Schichtstatus')}</span>
          <span class="ld-data-tag">${tr('Źródło', 'Quelle')}: <b>${st.dataMode === 'live' ? tr('Dane na żywo WMS', 'Live-Daten WMS') : tr('Scenariusz szczytu (60 paczek)', 'Spitzenlast-Test (60 Pakete)')}</b></span>
        </div>
        <div class="ld-status-controls">
          <button type="button" class="btn dark row-btn" id="ld-run-ai" ${ai.loading ? 'disabled' : ''}>
            ${ai.loading ? svgIco('loader', 'spin') : svgIco('sparkles')}
            <span>${ai.loading ? tr('Analizuję magazyn...', 'Analysiere Lager...') : tr('Przeanalizuj z AI', 'Mit KI analysieren')}</span>
          </button>
          <label class="ld-mode-toggle" title="${tr('Włącz automatyczne przydzielanie i powiadamianie', 'Automatisches Zuweisen aktivieren')}">
            <input type="checkbox" id="ld-autopilot-chk" ${st.autopilot ? 'checked' : ''}>
            <span>${st.autopilot ? tr('Autopilot AI: włączony', 'KI-Autopilot: aktiv') : tr('Tryb sugestii (1-Click)', 'Vorschlagsmodus (1-Click)')}</span>
          </label>
          ${a.recommendations.length ? `<button type="button" class="btn row-btn" id="ld-apply-all">${svgIco('check')} ${tr('Zatwierdź cały plan', 'Gesamten Plan anwenden')} (${a.recommendations.length})</button>` : ''}
          ${st.undoStack.length ? `<button type="button" class="btn ghost row-btn" id="ld-undo-btn">${svgIco('undo')} ${tr('Cofnij decyzję', 'Rückgängig')}</button>` : ''}
        </div>
      </div>
      <div class="ld-alert-grid">
        ${a.alerts.length ? a.alerts.slice(0, 4).map(al => `<div class="ld-alert-card">
          <div class="ld-alert-card-hd"><i class="ld-dot ${al.severity === 'crit' ? 'is-crit is-pulse' : 'is-warn'}"></i><span>${escHtml(al.title)}</span></div>
          <span>${escHtml(al.detail)}</span>
        </div>`).join('')
          : `<div class="ld-alert-card"><div class="ld-alert-card-hd"><i class="ld-dot is-ok"></i><span>${tr('Wszystkie fale i stanowiska są bezpieczne', 'Alle Wellen & Stationen im grünen Bereich')}</span></div><span>${tr('Brak zagrożonych podjazdów kurierów, usterek ani nieobsadzonych zadań.', 'Keine gefährdeten Cut-offs, Störungen oder offenen Aufgaben.')}</span></div>`}
      </div>
    </div>`;

    const aiBannerSlotHtml = `<div data-ld-ai-banner>${renderAiBannerInnerHtml(eng, st, a)}</div>`;

    const navHtml = `<div class="ld-toolbar">
      <div class="seg">${subTabs.map(([id, lbl]) => `<button type="button" data-ld-tab="${id}" class="${st.subTab === id ? 'on' : ''}">${escHtml(lbl)}</button>`).join('')}</div>
      <div class="ld-toolbar-right">
        <button type="button" class="btn dark" id="ld-assign-manual">${svgIco('plus')} ${tr('Przydziel zadanie', 'Aufgabe zuweisen')}</button>
        <button type="button" class="btn" data-act="empNew">${tr('Dodaj pracownika', 'Mitarbeiter hinzufügen')}</button>
        <details class="ld-menu">
          <summary class="btn ghost">${svgIco('sliders')} ${tr('Test scenariusza', 'Szenario-Test')} ${svgIco('chevronDown')}</summary>
          <div class="ld-menu-pop">
            <button type="button" id="ld-mode-live"><span>${tr('Wróć do danych na żywo z WMS', 'Live-Daten aus WMS laden')}</span><small>${st.dataMode === 'live' ? tr('aktywne', 'aktiv') : ''}</small></button>
            <button type="button" id="ld-mode-peak"><span>${tr('Załaduj szczyt (60 paczek)', 'Spitzenlast laden (60 Pakete)')}</span><small>${st.dataMode === 'peak_60' ? tr('aktywne', 'aktiv') : ''}</small></button>
            <hr>
            <button type="button" data-ld-sim="delayed_delivery"><span>${tr('Opóźniona dostawa (+90 min)', 'Verspätete Lieferung (+90 Min.)')}</span><small>${tr('symulacja', 'Test')}</small></button>
            <button type="button" data-ld-sim="dpd_surge"><span>${tr('Napływ pilnych paczek (+15)', 'Zusätzliche Pakete (+15)')}</span><small>${tr('symulacja', 'Test')}</small></button>
            <button type="button" data-ld-sim="machine_fault"><span>${tr('Usterka sprzętu / wózka', 'Geräte-/Staplerstörung')}</span><small>${tr('symulacja', 'Test')}</small></button>
            <button type="button" data-ld-sim="worker_unavailable"><span>${tr('Nieobecność pracownika (L4)', 'Mitarbeiter-Ausfall (Krank)')}</span><small>${tr('symulacja', 'Test')}</small></button>
          </div>
        </details>
      </div>
    </div>`;

    let bodyHtml = '';

    if (st.subTab === 'tower') {
      const filteredNotifs = st.notifications.filter(n => st.notifFilter === 'all' || n.category === st.notifFilter);
      const sortedWorkers = [...st.workers].sort((x, y) => {
        const ax = x.status === 'Aktywny' ? (x.tasks.some(t => t.status !== 'done') ? 0 : 1) : 2;
        const ay = y.status === 'Aktywny' ? (y.tasks.some(t => t.status !== 'done') ? 0 : 1) : 2;
        return ax - ay || x.id - y.id;
      });
      bodyHtml = `<div class="ld-tower-grid ld-panel-in">
        <div class="ld-col-main">
          <div class="card">
            <div class="ld-card-hd">
              <h3>${svgIco('truck')} ${tr('Plan wysyłek i kurierów', 'Versand- & Kurierplan')}</h3>
              <span class="muted" style="font-size:12px">${a.kpis.remainingPacks} ${tr('paczek do spakowania · kliknij kartę po szczegóły', 'Pakete offen · Karte für Details klicken')}</span>
            </div>
            <div class="ld-waves-grid">
              ${a.waveMetrics.map((w, idx) => {
                const barPct = w.remaining <= 0
                  ? 100
                  : (w.unassigned ? 8 : Math.max(10, Math.min(100, Math.round((w.packedPacks / Math.max(1, w.totalPacks)) * 100) || Math.min(100, Math.round(w.riskScorePct * 0.72)))));
                const neededLabel = w.remaining <= 0
                  ? tr('Spakowano', 'Verpackt')
                  : (w.unassigned ? tr('Brak przypisanego pakowacza', 'Kein Packer zugewiesen') : `${w.neededMin} min`);
                const capLabel = formatWaveCapacity(w);
                return `<div class="ld-wave-card is-clickable" role="button" tabindex="0" data-ld-wave-detail="${escHtml(w.id)}"${shouldAnimateEnter ? ` style="animation-delay:${idx * 35}ms"` : ''}>
                  <div class="ld-wave-top">
                    <div class="ld-wave-brand">
                      ${carrierBrandHtml(w.carrier)}
                      <span class="ld-wave-dock">${escHtml(w.dock)}</span>
                    </div>
                    ${waveStatusDotHtml(w)}
                  </div>
                  <div class="ld-wave-nums">
                    <span>${tr('Do spakowania', 'Offen')}: <b>${w.remaining} / ${w.totalPacks}</b></span>
                    <span>${tr('Podjazd', 'Abholung')}: <b>${w.cutoffMin} min</b> (${w.cutoffClock})</span>
                    <span>${tr('Czas potrzebny', 'Zeitbedarf')}: <b>${escHtml(neededLabel)}</b></span>
                    <span>${tr('Zapas mocy', 'Kapazität')}: <b class="ld-txt-${w.status}">${escHtml(capLabel)}</b></span>
                  </div>
                  <div class="ld-wave-bar is-${w.status}"><i style="width:${barPct}%"></i></div>
                  <div class="ld-wave-team">
                    <small>${tr('Pakowanie', 'Packen')}: <b>${w.assignedNames.length ? escHtml(w.assignedNames.join(', ')) : tr('brak obsady', 'unbesetzt')}</b>${w.combinedRatePerHour ? ` (${w.combinedRatePerHour} ${tr('pacz./h', 'Pak./h')})` : ''}</small>
                    <div class="ld-wave-foot">
                      <small>${tr('Rampa', 'Rampe')}: <b>${w.rampWorkerName ? escHtml(w.rampWorkerName) : tr('do wyznaczenia', 'offen')}</b></small>
                      <span class="ld-wave-more">${tr('Szczegóły', 'Details')} ${svgIco('chevronRight')}</span>
                    </div>
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>

          <div class="card" style="margin-top:14px">
            <div class="ld-card-hd">
              <h3>${svgIco('sparkles')} ${tr('Sugestie dyspozytora AI', 'Vorschläge des KI-Disponenten')}</h3>
              ${a.recommendations.length ? `<button type="button" class="btn dark row-btn" id="ld-apply-all-2">${svgIco('check')} ${tr('Zatwierdź cały plan', 'Alle anwenden')} (${a.recommendations.length})</button>` : ''}
            </div>
            ${a.recommendations.length ? `<div class="ld-rec-list">${a.recommendations.map((r, idx) => `
              <div class="ld-rec-card" data-ld-rec-card="${escHtml(r.id)}"${shouldAnimateEnter ? ` style="animation-delay:${idx * 35}ms"` : ''}>
                <div class="ld-rec-body">
                  <div class="ld-rec-title">
                    <i class="ld-dot ${r.severity === 'crit' ? 'is-crit is-pulse' : r.severity === 'warn' ? 'is-warn' : 'is-info'}"></i>
                    <b>${escHtml(r.title)}</b>
                    ${r.source === 'ai' ? `<span class="ld-tag">${escHtml(ai.provider || 'AI')}</span>` : ''}
                  </div>
                  <p class="ld-rec-reason">${escHtml(r.reason)}</p>
                  <div class="ld-before-after">
                    <span class="ld-ba-before">${tr('Przed', 'Vorher')}: ${escHtml(r.beforeText)}</span>
                    <span class="ld-ba-arrow">${svgIco('arrowRight')}</span>
                    <span class="ld-ba-after">${tr('Po', 'Nachher')}: ${escHtml(r.afterText)}</span>
                  </div>
                </div>
                <button type="button" class="btn dark row-btn" data-ld-apply="${escHtml(r.id)}">${tr('Zatwierdź', 'Bestätigen')}</button>
              </div>`).join('')}</div>`
              : `<div class="ld-empty-ok">${animatedCheckSvg(true)} ${tr('Brak pilnych korekt — zespół jest optymalnie rozłożony pod bieżące podjazdy, dostawy, zwroty i przeglądy.', 'Keine Korrekturen nötig — Team ist optimal verteilt.')}</div>`}
          </div>

          <div class="card" style="margin-top:14px">
            <div class="ld-card-hd">
              <h3>${svgIco('users')} ${tr('Aktywność zespołu teraz', 'Team-Aktivität aktuell')}</h3>
              <button type="button" class="btn ghost row-btn" data-ld-tab="team">${tr('Pełny widok zespołu', 'Vollansicht Team')} ${svgIco('arrowRight')}</button>
            </div>
            <div class="ld-live-grid">
              ${sortedWorkers.map(w => renderWorkerCardHtml(w, eng, st, a, { detailed: false })).join('')}
            </div>
          </div>
        </div>

        <div class="ld-col-side">
          <div class="card">
            <div class="ld-card-hd">
              <h3>${svgIco('bell')} ${tr('Powiadomienia operacyjne', 'Betriebsmeldungen')}</h3>
              <span class="muted" style="font-size:12px">${filteredNotifs.length}</span>
            </div>
            <div class="ld-nfilt">
              ${[['all', tr('Wszystkie', 'Alle')], ['crit', tr('Pilne', 'Kritisch')], ['ai', tr('Decyzje AI', 'KI')], ['team', tr('Zespół', 'Team')]].map(([k, l]) =>
                `<button type="button" class="${st.notifFilter === k ? 'on' : ''}" data-ld-nfilt="${k}">${escHtml(l)}</button>`
              ).join('')}
            </div>
            <div class="ld-notif-feed">
              ${filteredNotifs.slice(0, 14).map(n => `<div class="ld-notif">
                <div class="ld-notif-top">
                  <span class="ld-notif-title"><i class="ld-dot ${n.category === 'crit' ? 'is-crit' : n.category === 'ai' ? 'is-info' : 'is-ok'}"></i>${escHtml(n.title)}</span>
                  <small>${escHtml(n.time)}</small>
                </div>
                <p>${escHtml(n.detail)}</p>
              </div>`).join('') || `<div class="muted" style="font-size:12.5px">${tr('Brak powiadomień w tej kategorii.', 'Keine Meldungen in dieser Kategorie.')}</div>`}
            </div>
          </div>

          <div class="card" style="margin-top:14px">
            <div class="ld-card-hd">
              <h3>${svgIco('smartphone')} ${tr('Podgląd stanowisk', 'Arbeitsplatz-Vorschau')}</h3>
            </div>
            <div class="ld-mini-workers">
              ${st.workers.map(w => {
                const openTasks = w.tasks.filter(t => t.status !== 'done');
                const unread = w.scannerInbox.filter(m => !m.ack).length;
                const dotCls = openTasks.some(t => t.status === 'issue') ? 'is-crit is-pulse' : (w.status === 'Aktywny' ? 'is-ok' : 'is-off');
                return `<div class="ld-mw-row">
                  <div>
                    <b style="display:inline-flex;align-items:center;gap:6px"><i class="ld-dot ${dotCls}"></i>${escHtml(w.name)}</b>
                    <small>${escHtml(w.role)} · ${openTasks[0] ? escHtml(shortStepLabel(openTasks[0].title, 28)) : tr('dostępny', 'verfügbar')}${unread ? ` · ${unread} ${tr('nowe', 'neu')}` : ''}</small>
                  </div>
                  <button type="button" class="btn ghost row-btn" data-ld-scanner="${w.id}">${tr('Skaner', 'Scanner')}</button>
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>
      </div>`;
    }

    if (st.subTab === 'team') {
      bodyHtml = `<div class="ld-team-grid ld-panel-in">
        ${st.workers.map(w => renderWorkerCardHtml(w, eng, st, a, { detailed: true })).join('')}
      </div>`;
    }

    if (st.subTab === 'ops') {
      bodyHtml = `<div class="ld-ops-grid ld-panel-in">
        <div class="card">
          <div class="ld-card-hd"><h3>${svgIco('truck')} ${tr('Oś czasu odbiorów kurierskich', 'Kurier-Abholzeiten')}</h3></div>
          <div class="ld-ops-list">
            ${a.waveMetrics.map(w => `<div class="ld-ops-row">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${carrierBrandHtml(w.carrier)} <span class="muted">${escHtml(w.dock)}</span> ${waveStatusDotHtml(w)} <button type="button" class="btn ghost row-btn" data-ld-wave-detail="${escHtml(w.id)}">${tr('Szczegóły', 'Details')}</button></div>
                <small>${tr('Pakowanie', 'Packen')}: ${escHtml(w.assignedNames.join(', ') || 'brak obsady')} · ${tr('Rampa', 'Rampe')}: ${escHtml(w.rampWorkerName || 'do wyznaczenia')} · ${w.unassigned ? tr('Brak przypisanego pakowacza', 'Kein Packer zugewiesen') : `${tr('Potrzeba', 'Bedarf')}: ${w.neededMin} min`}</small>
              </div>
              <div class="ld-ops-inputs">
                <label>${tr('Paczki', 'Pakete')}<input type="number" min="0" max="500" value="${w.totalPacks}" data-ld-wedit="${w.id}|totalPacks"></label>
                <label>${tr('Podjazd (min)', 'Cut-off (Min)')}<input type="number" min="5" max="480" value="${w.cutoffMin}" data-ld-wedit="${w.id}|cutoffMin"></label>
              </div>
            </div>`).join('')}
          </div>
        </div>

        <div class="card">
          <div class="ld-card-hd"><h3>${svgIco('inbox')} ${tr('Awiza dostaw i kolejka zwrotów', 'Lieferavise & Retouren')}</h3></div>
          ${st.deliveries.length ? st.deliveries.map(d => `<div class="ld-ops-row" style="margin-bottom:8px">
            <div>
              <div style="display:flex;align-items:center;gap:7px"><i class="ld-dot ${d.status === 'delayed' ? 'is-warn' : 'is-ok'}"></i><b>${escHtml(d.supplier)} (${d.pallets} pal. · ${escHtml(d.dock)})</b></div>
              <small>Status: <b>${escHtml(d.status)}</b> · ETA: ${d.etaMin} min${d.delayMin ? ` (+${d.delayMin} min opóźnienia)` : ''} · ${tr('Ekipa', 'Team')}: ${d.assignedWorkerIds.map(id => st.workers.find(x => x.id === id)?.name).filter(Boolean).join(', ') || tr('brak', 'keine')}</small>
            </div>
            <button type="button" class="btn ghost row-btn" data-ld-sim="delayed_delivery">+90 min</button>
          </div>`).join('') : `<div class="muted" style="font-size:12.5px;margin-bottom:8px">${tr('Brak aktywnych dostaw w kolejce.', 'Keine aktiven Anlieferungen.')}</div>`}
          <div class="ld-ops-row" style="margin-top:8px">
            <div>
              <b>${tr('Zwroty klientów', 'Kundenretouren')}: ${st.returnsQueue.pendingCount} ${tr('szt. oczekuje', 'Stk. offen')}</b>
              <small>${tr('Szacowany czas', 'Geschätzte Zeit')}: ~${st.returnsQueue.estMinutes} min · ${tr('Przypisany', 'Zugewiesen')}: ${escHtml(st.workers.find(x => x.id === st.returnsQueue.assignedWorkerId)?.name || tr('nieprzydzielony', 'nicht zugewiesen'))}</small>
            </div>
            <span class="ld-tag">${tr('Przetworzone', 'Erledigt')}: ${st.returnsQueue.processedCount}</span>
          </div>
        </div>

        <div class="card" style="grid-column:1/-1">
          <div class="ld-card-hd"><h3>${svgIco('wrench')} ${tr('Sprzęt i kontrole BHP (z twardą blokadą UDT)', 'Geräte & BHP-Prüfungen (mit harter UDT-Sperre)')}</h3></div>
          <div class="ld-mch-grid">
            ${st.machines.map(m => `<div class="ld-ops-row">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <b>${escHtml(m.name)}</b>
                  ${m.requiresUdt ? '<span class="ld-tag">Wymaga UDT</span>' : ''}
                  <span class="ld-dot-stat ${m.status === 'ok' ? 'is-ok' : m.status === 'fault' ? 'is-crit' : 'is-warn'}"><i class="ld-dot ${m.status === 'ok' ? 'is-ok' : m.status === 'fault' ? 'is-crit is-pulse' : 'is-warn'}"></i>${m.status === 'ok' ? tr('Sprawny', 'OK') : m.status === 'fault' ? tr('Usterka', 'Störung') : tr('Wymaga przeglądu', 'Prüfung fällig')}</span>
                </div>
                <small>${escHtml(m.note || m.type)} · ${tr('Termin', 'Termin')}: ${escHtml(m.nextCheck)} · ${tr('Kontroler', 'Prüfer')}: <b>${escHtml(st.workers.find(x => x.id === m.assignedWorkerId)?.name || '-')}</b></small>
              </div>
            </div>`).join('')}
          </div>
        </div>
      </div>`;
    }

    if (st.subTab === 'schedule') {
      bodyHtml = `<div class="ld-panel-in" style="margin-top:14px">${renderModernScheduleHtml(eng, legacyScheduleHtml)}</div>`;
    }

    box.innerHTML = `<div class="ld-root${shouldAnimateEnter ? ' ld-animate-enter' : ''}" data-ld-cur-tab="${escHtml(st.subTab)}">${kpiHtml}${statusBarHtml}${aiBannerSlotHtml}${navHtml}${bodyHtml}</div>`;

    if (!shouldAnimateEnter) {
      if (prevScrollY > 0 && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        try { window.scrollTo(prevScrollX, prevScrollY); } catch {}
      }
      const nf = box?.querySelector?.('.ld-notif-feed');
      if (nf && prevNotifScroll > 0) nf.scrollTop = prevNotifScroll;
    }

    const triggerLiveAi = () => {
      eng.runLiveAiAnalysis(() => {
        // Update ONLY the lightweight AI progress banner in place — never overwrite box.innerHTML during ticks!
        updateAiBannerInPlace(box, eng, triggerLiveAi);
      }).then((res) => {
        if (typeof toast === 'function') {
          toast(res.ok
            ? tr(`Analiza AI ukończona (${res.aiState.provider})`, `KI-Analyse abgeschlossen (${res.aiState.provider})`)
            : tr('Backend AI niedostępny — użyto lokalnego silnika SLA', 'KI-Backend offline — lokales SLA-Modell aktiv'));
        }
        // Refresh recommendations silently (no entrance animations, scroll preserved)
        renderView(box, legacyScheduleHtml, { silent: true });
      });
    };

    bindAiBannerEvents(box, eng, triggerLiveAi);

    // Bind events
    box.querySelectorAll('[data-ld-tab]').forEach(btn => {
      btn.onclick = () => {
        openShiftPopoverKey = null;
        st.subTab = btn.dataset.ldTab;
        renderView(box, legacyScheduleHtml);
      };
    });

    const runAiBtn = box.querySelector('#ld-run-ai');
    if (runAiBtn) runAiBtn.onclick = triggerLiveAi;

    const autoChk = box.querySelector('#ld-autopilot-chk');
    if (autoChk) {
      autoChk.onchange = () => {
        const res = eng.setAutopilot(autoChk.checked);
        if (typeof toast === 'function') {
          toast(autoChk.checked
            ? tr(`Autopilot AI aktywny (${res.autoRes?.appliedCount || 0} akcji wykonano)`, `KI-Autopilot aktiv (${res.autoRes?.appliedCount || 0} Aktionen ausgeführt)`)
            : tr('Przełączono na tryb Sugestii (1-Click)', 'Auf Vorschlagsmodus (1-Click) umgestellt'));
        }
        renderView(box, legacyScheduleHtml, { silent: true });
      };
    }

    const animateApproveAll = (btnEl) => {
      if (!btnEl) return;
      btnEl.onclick = () => {
        btnEl.classList.add('ld-btn-approved');
        btnEl.innerHTML = `${animatedCheckSvg(true)} ${tr('Zatwierdzono', 'Bestätigt')}`;
        const cards = [...box.querySelectorAll('[data-ld-rec-card]')];
        cards.forEach(c => c.classList.add('is-approving'));
        setTimeout(() => cards.forEach(c => c.classList.add('is-collapsing')), 380);
        setTimeout(() => {
          const res = eng.applyAllRecommendations();
          if (typeof toast === 'function') toast(tr(`Zatwierdzono plan AI (${res.appliedCount} decyzji) i wysłano powiadomienia`, `KI-Plan angewendet (${res.appliedCount} Entscheidungen) & Meldungen gesendet`));
          renderView(box, legacyScheduleHtml, { silent: true });
        }, 740);
      };
    };
    animateApproveAll(box.querySelector('#ld-apply-all'));
    animateApproveAll(box.querySelector('#ld-apply-all-2'));

    const undoBtnEl = box.querySelector('#ld-undo-btn');
    if (undoBtnEl) {
      undoBtnEl.onclick = () => {
        const res = eng.undoLastDecision();
        if (typeof toast === 'function') toast(res.ok ? `${tr('Cofnięto:', 'Rückgängig:')} ${res.undoneLabel}` : res.error);
        renderView(box, legacyScheduleHtml, { silent: true });
      };
    }

    const assignBtn = box.querySelector('#ld-assign-manual');
    if (assignBtn) assignBtn.onclick = () => openManualTaskModal();

    const modeLiveBtn = box.querySelector('#ld-mode-live');
    if (modeLiveBtn) {
      modeLiveBtn.onclick = () => {
        eng.loadLiveWmsData();
        if (typeof toast === 'function') toast(tr('Załadowano bieżące dane na żywo z WMS', 'Aktuelle Live-Daten aus WMS geladen'));
        renderView(box, legacyScheduleHtml, { silent: true });
      };
    }
    const modePeakBtn = box.querySelector('#ld-mode-peak');
    if (modePeakBtn) {
      modePeakBtn.onclick = () => {
        eng.loadPeakScenario();
        if (typeof toast === 'function') toast(tr('Załadowano scenariusz szczytu (60 paczek)', 'Spitzenlast-Szenario (60 Pakete) geladen'));
        renderView(box, legacyScheduleHtml, { silent: true });
      };
    }

    box.querySelectorAll('[data-ld-wave-detail]').forEach(el => {
      el.onclick = () => openWaveDetailModal(el.dataset.ldWaveDetail);
      el.onkeydown = (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          openWaveDetailModal(el.dataset.ldWaveDetail);
        }
      };
    });

    box.querySelectorAll('[data-ld-apply]').forEach(btn => {
      btn.onclick = () => {
        const recId = btn.dataset.ldApply;
        const cardEl = btn.closest('[data-ld-rec-card]');
        btn.classList.add('ld-btn-approved');
        btn.innerHTML = `${animatedCheckSvg(true)} ${tr('Zatwierdzono', 'Bestätigt')}`;
        if (cardEl) {
          cardEl.classList.add('is-approving');
          setTimeout(() => cardEl.classList.add('is-collapsing'), 400);
        }
        setTimeout(() => {
          const res = eng.applyRecommendation(recId);
          if (typeof toast === 'function') toast(res.ok ? res.summary : res.error);
          renderView(box, legacyScheduleHtml, { silent: true });
        }, 740);
      };
    });

    box.querySelectorAll('[data-ld-sim]').forEach(btn => {
      btn.onclick = () => {
        const res = eng.simulateEvent(btn.dataset.ldSim);
        if (typeof toast === 'function') toast(res.summary || res.error);
        renderView(box, legacyScheduleHtml, { silent: true });
      };
    });
    box.querySelectorAll('[data-ld-nfilt]').forEach(btn => {
      btn.onclick = () => { st.notifFilter = btn.dataset.ldNfilt; renderView(box, legacyScheduleHtml, { silent: true }); };
    });
    box.querySelectorAll('[data-ld-scanner]').forEach(btn => {
      btn.onclick = () => openScannerModal(btn.dataset.ldScanner);
    });
    box.querySelectorAll('[data-ld-assign-to]').forEach(btn => {
      btn.onclick = () => openManualTaskModal(btn.dataset.ldAssignTo);
    });
    box.querySelectorAll('[data-ld-edit-worker]').forEach(btn => {
      btn.onclick = () => openWorkerRoleModal(btn.dataset.ldEditWorker);
    });
    box.querySelectorAll('[data-ld-step]').forEach(cb => {
      cb.onchange = () => {
        const [wid, tid, sid] = cb.dataset.ldStep.split('|');
        eng.updateTaskStep(wid, tid, 'toggle_step', { stepId: sid });
        renderView(box, legacyScheduleHtml, { silent: true });
      };
    });
    box.querySelectorAll('[data-ld-wedit]').forEach(inp => {
      inp.onchange = () => {
        const [waveId, field] = inp.dataset.ldWedit.split('|');
        eng.updateWave(waveId, { [field]: Number(inp.value) });
        renderView(box, legacyScheduleHtml, { silent: true });
      };
    });

    if (st.subTab === 'schedule') {
      bindModernScheduleEvents(box, eng, legacyScheduleHtml);
    }
  }

  // AI Chat tool bridge
  function executeAiDispatchTool(args = {}) {
    const eng = ensureEngine();
    const action = String(args.action || 'status').trim().toLowerCase();

    if (action === 'apply_ai_plan' || action === 'rebalance') {
      const res = eng.applyAllRecommendations('Plan Dyspozytora AI (z czatu WMS)');
      const a = eng.analyze();
      if (typeof render === 'function' && typeof cur !== 'undefined' && cur === 'staff') render();
      return {
        ok: true,
        action,
        applied_count: res.appliedCount,
        changes: res.summaries,
        waves: a.waveMetrics.map(w => ({ carrier: w.carrier, remaining: w.remaining, cutoff_min: w.cutoffMin, risk_pct: w.riskScorePct, status: w.status, packers: w.assignedNames, ramp: w.rampWorkerName })),
        remaining_alerts: a.alerts.length
      };
    }

    if (action === 'handle_delayed_delivery' || action === 'delayed_delivery') {
      const sim = eng.simulateEvent('delayed_delivery');
      const applied = eng.applyAllRecommendations('Reakcja AI z czatu: opóźniona dostawa');
      const a = eng.analyze();
      if (typeof render === 'function' && typeof cur !== 'undefined' && cur === 'staff') render();
      return {
        ok: true,
        action,
        event: sim.summary,
        applied_count: applied.appliedCount,
        changes: applied.summaries,
        waves: a.waveMetrics.map(w => ({ carrier: w.carrier, remaining: w.remaining, cutoff_min: w.cutoffMin, risk_pct: w.riskScorePct, status: w.status, packers: w.assignedNames }))
      };
    }

    if (action === 'assign_machine_check') {
      const a0 = eng.analyze();
      const rec = a0.recommendations.find(r => r.type === 'assign_machine_inspection');
      if (rec) {
        const res = eng.applyRecommendation(rec.id);
        if (typeof render === 'function' && typeof cur !== 'undefined' && cur === 'staff') render();
        return { ok: res.ok, action, summary: res.summary || res.error, blocked_udt: Boolean(res.blockedUdt) };
      }
      const st = eng.getState();
      const m = st.machines.find(x => !args.machine_name || x.name.toLowerCase().includes(String(args.machine_name).toLowerCase())) || st.machines[0];
      const cand = st.workers.find(w => isWorkerAvailable(w, { requireUdt: m.requiresUdt, requireMaszyny: true }));
      if (!cand) return { ok: false, blocked_udt: true, error: 'Brak dostępnego pracownika z ważnymi uprawnieniami UDT/Maszyny.' };
      const res = eng.assignManualTask({ workerId: cand.id, kind: 'machine_inspection', refId: m.id, machineName: m.name, requiresUdt: m.requiresUdt });
      if (typeof render === 'function' && typeof cur !== 'undefined' && cur === 'staff') render();
      return { ok: res.ok, action, worker: cand.name, machine: m.name, summary: res.ok ? `${cand.name} wyznaczony do kontroli ${m.name}.` : res.error };
    }

    if (action === 'assign_task') {
      const st = eng.getState();
      const qName = String(args.worker_name || '').trim().toLowerCase();
      const w = qName ? st.workers.find(x => x.name.toLowerCase().includes(qName)) : st.workers.find(x => x.status === 'Aktywny');
      if (!w) return { ok: false, error: 'Nie znaleziono wskazanego pracownika.' };
      const res = eng.assignManualTask({
        workerId: w.id,
        kind: args.task_kind || 'pack_carrier',
        title: args.title || '',
        carrier: args.carrier || 'DPD',
        machineName: args.machine_name || '',
        requiresUdt: Boolean(args.requires_udt)
      });
      if (typeof render === 'function' && typeof cur !== 'undefined' && cur === 'staff') render();
      return { ok: res.ok, worker: w.name, task: res.task?.title, error: res.error, blocked_udt: Boolean(res.blockedUdt) };
    }

    if (action === 'undo') {
      const res = eng.undoLastDecision();
      if (typeof render === 'function' && typeof cur !== 'undefined' && cur === 'staff') render();
      return res;
    }

    const a = eng.analyze();
    const st = eng.getState();
    return {
      ok: true,
      dataMode: st.dataMode,
      mode: st.autopilot ? 'autopilot' : 'suggestions',
      kpis: a.kpis,
      waves: a.waveMetrics.map(w => ({ carrier: w.carrier, remaining: w.remaining, cutoff_min: w.cutoffMin, needed_min: w.unassigned ? null : w.neededMin, risk_pct: w.riskScorePct, status: w.status, packers: w.assignedNames, ramp: w.rampWorkerName })),
      deliveries: st.deliveries,
      returns_pending: st.returnsQueue.pendingCount,
      machines: st.machines.map(m => ({ name: m.name, status: m.status, requires_udt: m.requiresUdt, assigned_to: st.workers.find(w => w.id === m.assignedWorkerId)?.name || null })),
      recommendations: a.recommendations.map(r => ({ id: r.id, title: r.title, before: r.beforeText, after: r.afterText })),
      alerts: a.alerts
    };
  }

  const api = {
    createEngine,
    getEngine: ensureEngine,
    renderView,
    openScannerModal,
    openManualTaskModal,
    openWorkerRoleModal,
    openWaveDetailModal,
    analyzeLeaveImpact,
    formatWaveCapacity,
    humanizeAiText,
    executeAiDispatchTool,
    getAiContextSummary: () => ensureEngine().getAiContextSummary(),
    setSubTab: (tab) => { const st = ensureEngine().getState(); st.subTab = tab; }
  };

  if (typeof window !== 'undefined') window.WMS_LABOR_DISPATCH = api;
  if (typeof globalThis !== 'undefined') globalThis.WMS_LABOR_DISPATCH = api;
})();
