import fs from 'node:fs';
import path from 'node:path';

/* ==========================================================================
 * Magazyn WMS — Silnik operacji na żywo i alertów SLA (24/7)
 * Plik backendowy: wms-ops-engine.mjs (czysty Node.js, zero zewnętrznych paczek)
 * ========================================================================== */

const MAX_EVENTS = 1500;
const MIN_MS = 60 * 1000;

export const VALID_EVENT_TYPES = new Set([
  'INBOUND_RECEIVE',
  'PUTAWAY',
  'PICK_SCAN',
  'PACK_COMPLETE',
  'CARRIER_HANDOVER',
  'MOVE_BIN',
  'STOCK_ADJUST',
  'SHORT_PICK',
  'TASK_ASSIGN',
  'TASK_PING',
  'TASK_REASSIGN',
  'TASK_SPLIT',
  'ALERT_SNOOZE',
  'ALERT_RESOLVE'
]);

const VALID_ENTITY_TYPES = new Set(['order', 'sku', 'lpn', 'task', 'carrier']);
const VALID_SOURCES = new Set(['scanner', 'panel', 'ai', 'system']);
const VALID_SEVERITIES = new Set(['info', 'warn', 'critical']);

function cleanStr(v, max = 240) {
  return String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

function isoOffset(nowMs, offsetMinutes) {
  return new Date(nowMs + offsetMinutes * MIN_MS).toISOString();
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function createSeedStore(nowMs = Date.now()) {
  const workers = [
    {
      id: 'W-KAMIL',
      name: 'Kamil K.',
      role: 'Pakowanie / Kurierzy',
      zone: 'Strefa Pakowania A',
      shift: 'I (06:00–14:00)',
      status: 'idle',
      udt: false,
      lastScanAt: isoOffset(nowMs, -24)
    },
    {
      id: 'W-OLA',
      name: 'Ola M.',
      role: 'Pakowanie / Etykiety',
      zone: 'Strefa Pakowania B',
      shift: 'I (06:00–14:00)',
      status: 'active',
      udt: false,
      lastScanAt: isoOffset(nowMs, -2)
    },
    {
      id: 'W-EWA',
      name: 'Ewa N.',
      role: 'Kompletacja Golden Zone',
      zone: 'Strefa A (Regały A–C)',
      shift: 'I (06:00–14:00)',
      status: 'active',
      udt: false,
      lastScanAt: isoOffset(nowMs, -1)
    },
    {
      id: 'W-PIOTR',
      name: 'Piotr W.',
      role: 'Przyjęcia / Widłowy UDT',
      zone: 'Rampa 2 / Regał F',
      shift: 'I (06:00–14:00)',
      status: 'active',
      udt: true,
      lastScanAt: isoOffset(nowMs, -4)
    },
    {
      id: 'W-MAREK',
      name: 'Marek S.',
      role: 'Pakowanie / Wsparcie',
      zone: 'Strefa Pakowania B',
      shift: 'I (06:00–14:00)',
      status: 'active',
      udt: true,
      lastScanAt: isoOffset(nowMs, -5)
    }
  ];

  // Najbliższe 3 odjazdy kurierów (relatywne do startu, żeby zawsze były aktualne)
  const cutoffs = [
    {
      carrier: 'InPost',
      cutoffAt: isoOffset(nowMs, 15),
      baseReady: 15,
      baseTotal: 15,
      dock: 'Rampa 1',
      avgPackMin: 2.6
    },
    {
      carrier: 'DPD',
      cutoffAt: isoOffset(nowMs, 52),
      baseReady: 14,
      baseTotal: 17,
      dock: 'Rampa 2',
      avgPackMin: 2.5
    },
    {
      carrier: 'DHL',
      cutoffAt: isoOffset(nowMs, 115),
      baseReady: 9,
      baseTotal: 12,
      dock: 'Rampa 3',
      avgPackMin: 2.8
    }
  ];

  // Aktywne zadania — w tym obowiązkowy przypadek wzorcowy użytkownika (Kamil K., InPost 0/5 po 15 min)
  const tasks = [
    {
      id: 'TSK-INPOST-01',
      title: 'Spakuj 5 paczek do odjazdu InPost',
      carrier: 'InPost',
      workerId: 'W-KAMIL',
      workerName: 'Kamil K.',
      zone: 'Strefa Pakowania A',
      status: 'open',
      totalUnits: 5,
      doneUnits: 0,
      windowMin: 30,
      avgPackMin: 2.8,
      assignedAt: isoOffset(nowMs, -15),
      cutoffAt: isoOffset(nowMs, 15),
      lastActivityAt: null,
      lastPingAt: null,
      orderIds: ['ZAM-24321', 'ZAM-24322', 'ZAM-24323', 'ZAM-24324', 'ZAM-24325']
    },
    {
      id: 'TSK-DPD-02',
      title: 'Spakuj 5 paczek do odjazdu DPD',
      carrier: 'DPD',
      workerId: 'W-OLA',
      workerName: 'Ola M.',
      zone: 'Strefa Pakowania B',
      status: 'in_progress',
      totalUnits: 5,
      doneUnits: 4,
      windowMin: 45,
      avgPackMin: 2.4,
      assignedAt: isoOffset(nowMs, -22),
      cutoffAt: isoOffset(nowMs, 52),
      lastActivityAt: isoOffset(nowMs, -2),
      lastPingAt: null,
      orderIds: ['ZAM-24314', 'ZAM-24316', 'ZAM-24317', 'ZAM-24318', 'ZAM-24319']
    },
    {
      id: 'TSK-DHL-03',
      title: 'Kompletacja i pakowanie fali DHL (10 szt.)',
      carrier: 'DHL',
      workerId: 'W-EWA',
      workerName: 'Ewa N.',
      zone: 'Strefa A (Regały A–C)',
      status: 'in_progress',
      totalUnits: 10,
      doneUnits: 8,
      windowMin: 60,
      avgPackMin: 2.5,
      assignedAt: isoOffset(nowMs, -28),
      cutoffAt: isoOffset(nowMs, 115),
      lastActivityAt: isoOffset(nowMs, -1),
      lastPingAt: null,
      orderIds: ['ZAM-24308', 'ZAM-24309', 'ZAM-24310']
    },
    {
      id: 'TSK-PUT-04',
      title: 'Rozlokowanie przyjęcia PZ-2026-014 (Regał F)',
      carrier: '',
      workerId: 'W-PIOTR',
      workerName: 'Piotr W.',
      zone: 'Rampa 2 / Regał F',
      status: 'in_progress',
      totalUnits: 8,
      doneUnits: 6,
      windowMin: 50,
      avgPackMin: 3.0,
      assignedAt: isoOffset(nowMs, -19),
      cutoffAt: isoOffset(nowMs, 65),
      lastActivityAt: isoOffset(nowMs, -4),
      lastPingAt: null,
      orderIds: []
    }
  ];

  // Dostawy na rampie (dla reguły DOCK_BACKLOG — domyślnie brak zatoru, 22 min w toku)
  const dockDeliveries = [
    {
      id: 'PZ-2026-015',
      supplier: 'Nordic Home DE',
      dock: 'STAGE-IN',
      arrivedAt: isoOffset(nowMs, -22),
      units: 64,
      status: 'processing'
    }
  ];

  // 14 realistycznych ostatnich operacji (w tym seria skanów z ostatnich 5 min do grupowania roll-up i pełna ścieżka ZAM-24319 do audytu)
  const events = [
    {
      id: 'EVT-SEED-14',
      ts: isoOffset(nowMs, -1),
      actorId: 'W-EWA',
      actorName: 'Ewa N.',
      eventType: 'PICK_SCAN',
      entityType: 'order',
      entityId: 'ZAM-24310',
      title: 'Zeskanowano SKU-1025 (LEGO Kwiatki 10280) do koszyka DHL',
      fromLoc: 'A-02-2',
      toLoc: 'PACK-DHL',
      qtyDelta: -2,
      qtyBefore: 20,
      qtyAfter: 18,
      carrier: 'DHL',
      source: 'scanner',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa A (Regały A–C)'
    },
    {
      id: 'EVT-SEED-13',
      ts: isoOffset(nowMs, -2),
      actorId: 'W-OLA',
      actorName: 'Ola M.',
      eventType: 'PACK_COMPLETE',
      entityType: 'order',
      entityId: 'ZAM-24319',
      title: 'Spakowano paczkę i wydrukowano etykietę DPD',
      fromLoc: 'PACK-B2',
      toLoc: 'RAMPA-2',
      qtyDelta: 0,
      qtyBefore: null,
      qtyAfter: null,
      carrier: 'DPD',
      source: 'scanner',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa Pakowania B'
    },
    {
      id: 'EVT-SEED-12',
      ts: isoOffset(nowMs, -3),
      actorId: 'W-EWA',
      actorName: 'Ewa N.',
      eventType: 'PICK_SCAN',
      entityType: 'order',
      entityId: 'ZAM-24309',
      title: 'Zeskanowano SKU-1002 (Świeca sojowa 200 g) do fali DHL',
      fromLoc: 'E-01-1',
      toLoc: 'PACK-DHL',
      qtyDelta: -3,
      qtyBefore: 433,
      qtyAfter: 430,
      carrier: 'DHL',
      source: 'scanner',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa A (Regały A–C)'
    },
    {
      id: 'EVT-SEED-11',
      ts: isoOffset(nowMs, -4),
      actorId: 'W-EWA',
      actorName: 'Ewa N.',
      eventType: 'PICK_SCAN',
      entityType: 'order',
      entityId: 'ZAM-24308',
      title: 'Zeskanowano SKU-1001 (Dyfuzor zapachowy Vesu) do fali DHL',
      fromLoc: 'B-02-2',
      toLoc: 'PACK-DHL',
      qtyDelta: -1,
      qtyBefore: 86,
      qtyAfter: 85,
      carrier: 'DHL',
      source: 'scanner',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa A (Regały A–C)'
    },
    {
      id: 'EVT-SEED-10',
      ts: isoOffset(nowMs, -4),
      actorId: 'W-PIOTR',
      actorName: 'Piotr W.',
      eventType: 'PUTAWAY',
      entityType: 'lpn',
      entityId: 'LPN-2026-081',
      title: 'Odłożono karton SKU-1014 (Kabel USB-C 2m) na półkę docelową',
      fromLoc: 'STAGE-IN',
      toLoc: 'F-02-2',
      qtyDelta: 24,
      qtyBefore: 4,
      qtyAfter: 28,
      carrier: '',
      source: 'scanner',
      severity: 'info',
      reasonCode: '',
      zone: 'Rampa 2 / Regał F'
    },
    {
      id: 'EVT-SEED-09',
      ts: isoOffset(nowMs, -7),
      actorId: 'W-MAREK',
      actorName: 'Marek S.',
      eventType: 'MOVE_BIN',
      entityType: 'sku',
      entityId: 'SKU-1025',
      title: 'Przesunięto zapas uzupełniający LEGO Kwiatki do Golden Zone',
      fromLoc: 'F-04-3',
      toLoc: 'A-02-2',
      qtyDelta: 12,
      qtyBefore: 8,
      qtyAfter: 20,
      carrier: '',
      source: 'panel',
      severity: 'info',
      reasonCode: 'REPLENISH',
      zone: 'Strefa A (Regały A–C)'
    },
    {
      id: 'EVT-SEED-08',
      ts: isoOffset(nowMs, -10),
      actorId: 'W-EWA',
      actorName: 'Ewa N.',
      eventType: 'PICK_SCAN',
      entityType: 'order',
      entityId: 'ZAM-24319',
      title: 'Skompletowano 2 szt. SKU-1001 dla zamówienia ZAM-24319',
      fromLoc: 'B-02-2',
      toLoc: 'PACK-B2',
      qtyDelta: -2,
      qtyBefore: 88,
      qtyAfter: 86,
      carrier: 'DPD',
      source: 'scanner',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa A (Regały A–C)'
    },
    {
      id: 'EVT-SEED-07',
      ts: isoOffset(nowMs, -15),
      actorId: 'SYS-DISP',
      actorName: 'Anna Kaczmarek',
      eventType: 'TASK_ASSIGN',
      entityType: 'task',
      entityId: 'TSK-INPOST-01',
      title: 'Przydzielono Kamil K.: Spakuj 5 paczek do odjazdu InPost (okno 30 min)',
      fromLoc: 'KOLEJKA',
      toLoc: 'Strefa Pakowania A',
      qtyDelta: 5,
      qtyBefore: 0,
      qtyAfter: 5,
      carrier: 'InPost',
      source: 'panel',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa Pakowania A'
    },
    {
      id: 'EVT-SEED-06',
      ts: isoOffset(nowMs, -18),
      actorId: 'W-OLA',
      actorName: 'Ola M.',
      eventType: 'PACK_COMPLETE',
      entityType: 'order',
      entityId: 'ZAM-24318',
      title: 'Spakowano paczkę i nadano numer przesyłki DPD',
      fromLoc: 'PACK-B2',
      toLoc: 'RAMPA-2',
      qtyDelta: 0,
      qtyBefore: null,
      qtyAfter: null,
      carrier: 'DPD',
      source: 'scanner',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa Pakowania B'
    },
    {
      id: 'EVT-SEED-05',
      ts: isoOffset(nowMs, -23),
      actorId: 'W-PIOTR',
      actorName: 'Piotr W.',
      eventType: 'INBOUND_RECEIVE',
      entityType: 'lpn',
      entityId: 'PZ-2026-014',
      title: 'Przyjęto dostawę od Hurtownia Elektro PL (48 szt., 3 pozycje)',
      fromLoc: 'RAMPA-2',
      toLoc: 'STAGE-IN',
      qtyDelta: 48,
      qtyBefore: 0,
      qtyAfter: 48,
      carrier: '',
      source: 'panel',
      severity: 'info',
      reasonCode: '',
      zone: 'Rampa 2 / Regał F'
    },
    {
      id: 'EVT-SEED-04',
      ts: isoOffset(nowMs, -27),
      actorId: 'W-MAREK',
      actorName: 'Marek S.',
      eventType: 'STOCK_ADJUST',
      entityType: 'sku',
      entityId: 'SKU-1009',
      title: 'Korekta stanu po uszkodzeniu opakowania w transporcie',
      fromLoc: 'C-03-1',
      toLoc: 'QUAR-01',
      qtyDelta: -2,
      qtyBefore: 44,
      qtyAfter: 42,
      carrier: '',
      source: 'panel',
      severity: 'warn',
      reasonCode: 'DAMAGED',
      zone: 'Strefa C'
    },
    {
      id: 'EVT-SEED-03',
      ts: isoOffset(nowMs, -34),
      actorId: 'W-OLA',
      actorName: 'Ola M.',
      eventType: 'PACK_COMPLETE',
      entityType: 'order',
      entityId: 'ZAM-24316',
      title: 'Spakowano zamówienie ZAM-24316 do fali InPost',
      fromLoc: 'PACK-A1',
      toLoc: 'RAMPA-1',
      qtyDelta: 0,
      qtyBefore: null,
      qtyAfter: null,
      carrier: 'InPost',
      source: 'scanner',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa Pakowania A'
    },
    {
      id: 'EVT-SEED-02',
      ts: isoOffset(nowMs, -42),
      actorId: 'W-PIOTR',
      actorName: 'Piotr W.',
      eventType: 'CARRIER_HANDOVER',
      entityType: 'carrier',
      entityId: 'UPS-R1',
      title: 'Wydano kierowcy UPS 14/14 paczek z porannej fali',
      fromLoc: 'RAMPA-1',
      toLoc: 'UPS',
      qtyDelta: -14,
      qtyBefore: 14,
      qtyAfter: 0,
      carrier: 'UPS',
      source: 'panel',
      severity: 'info',
      reasonCode: '',
      zone: 'Rampa 1'
    },
    {
      id: 'EVT-SEED-01',
      ts: isoOffset(nowMs, -51),
      actorId: 'SYS-AI',
      actorName: 'Planer WMS',
      eventType: 'TASK_ASSIGN',
      entityType: 'order',
      entityId: 'ZAM-24319',
      title: 'Utworzono falę kompletacji DPD dla zamówienia ZAM-24319',
      fromLoc: 'NOWE',
      toLoc: 'Strefa A (Regały A–C)',
      qtyDelta: 2,
      qtyBefore: 0,
      qtyAfter: 2,
      carrier: 'DPD',
      source: 'ai',
      severity: 'info',
      reasonCode: '',
      zone: 'Strefa A (Regały A–C)'
    }
  ];

  return {
    version: 1,
    seededAt: new Date(nowMs).toISOString(),
    workers,
    cutoffs,
    tasks,
    dockDeliveries,
    events,
    snoozedAlerts: {},
    resolvedAlerts: {}
  };
}

function csvEscape(v) {
  const s = String(v ?? '');
  if (/[;"\r\n,]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function createOpsStore(dataFilePath) {
  let lastAlertsCache = [];
  let lastEvalAt = null;

  function loadRaw() {
    try {
      if (fs.existsSync(dataFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(dataFilePath, 'utf8'));
        if (parsed && Array.isArray(parsed.events) && Array.isArray(parsed.tasks)) {
          if (!Array.isArray(parsed.workers)) parsed.workers = [];
          if (!Array.isArray(parsed.cutoffs)) parsed.cutoffs = [];
          if (!Array.isArray(parsed.dockDeliveries)) parsed.dockDeliveries = [];
          if (!parsed.snoozedAlerts || typeof parsed.snoozedAlerts !== 'object') parsed.snoozedAlerts = {};
          if (!parsed.resolvedAlerts || typeof parsed.resolvedAlerts !== 'object') parsed.resolvedAlerts = {};
          // Jeśli wszystkie odjazdy z seeda wygasły ponad 4 godziny temu (np. otwarcie na drugi dzień), odśwież okna odjazdów i zadania wzorcowego
          const nowMs = Date.now();
          const allOld = parsed.cutoffs.length > 0 && parsed.cutoffs.every(c => (Date.parse(c.cutoffAt) || 0) < nowMs - 240 * MIN_MS);
          if (allOld) {
            const fresh = createSeedStore(nowMs);
            parsed.cutoffs = fresh.cutoffs;
            const demoTask = parsed.tasks.find(t => t.id === 'TSK-INPOST-01');
            if (demoTask && demoTask.status !== 'done' && demoTask.doneUnits === 0) {
              demoTask.assignedAt = isoOffset(nowMs, -15);
              demoTask.cutoffAt = isoOffset(nowMs, 15);
            }
            saveRaw(parsed);
          }
          return parsed;
        }
      }
    } catch {}
    const seed = createSeedStore(Date.now());
    saveRaw(seed);
    return seed;
  }

  function saveRaw(store) {
    fs.mkdirSync(path.dirname(dataFilePath), { recursive: true });
    if (Array.isArray(store.events) && store.events.length > MAX_EVENTS) {
      store.events = store.events.slice(0, MAX_EVENTS);
    }
    const tmp = dataFilePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, dataFilePath);
    return store;
  }

  function appendEvent(store, raw = {}) {
    const nowIso = raw.ts && Number.isFinite(Date.parse(raw.ts)) ? new Date(raw.ts).toISOString() : new Date().toISOString();
    const eventType = VALID_EVENT_TYPES.has(String(raw.eventType || '').toUpperCase())
      ? String(raw.eventType).toUpperCase()
      : 'STOCK_ADJUST';
    const entityType = VALID_ENTITY_TYPES.has(String(raw.entityType || '').toLowerCase())
      ? String(raw.entityType).toLowerCase()
      : 'sku';
    const source = VALID_SOURCES.has(String(raw.source || '').toLowerCase())
      ? String(raw.source).toLowerCase()
      : 'panel';
    const severity = VALID_SEVERITIES.has(String(raw.severity || '').toLowerCase())
      ? String(raw.severity).toLowerCase()
      : (eventType === 'SHORT_PICK' ? 'critical' : (eventType === 'STOCK_ADJUST' && Number(raw.qtyDelta) < 0 ? 'warn' : 'info'));

    const evt = {
      id: raw.id || makeId('EVT'),
      ts: nowIso,
      actorId: cleanStr(raw.actorId || '', 60) || 'USR-PANEL',
      actorName: cleanStr(raw.actorName || 'Operator WMS', 90) || 'Operator WMS',
      eventType,
      entityType,
      entityId: cleanStr(raw.entityId || 'WMS', 80) || 'WMS',
      title: cleanStr(raw.title || eventType, 220),
      fromLoc: cleanStr(raw.fromLoc || '', 60),
      toLoc: cleanStr(raw.toLoc || '', 60),
      qtyDelta: raw.qtyDelta !== undefined && raw.qtyDelta !== null && raw.qtyDelta !== '' ? Number(raw.qtyDelta) : 0,
      qtyBefore: raw.qtyBefore !== undefined && raw.qtyBefore !== null && raw.qtyBefore !== '' ? Number(raw.qtyBefore) : null,
      qtyAfter: raw.qtyAfter !== undefined && raw.qtyAfter !== null && raw.qtyAfter !== '' ? Number(raw.qtyAfter) : null,
      carrier: cleanStr(raw.carrier || '', 40),
      source,
      severity,
      reasonCode: cleanStr(raw.reasonCode || '', 60),
      zone: cleanStr(raw.zone || '', 80)
    };

    store.events.unshift(evt);

    // Zaktualizuj aktywność pracownika jeśli istnieje na liście
    const w = store.workers.find(x => x.id === evt.actorId || x.name.toLowerCase() === evt.actorName.toLowerCase());
    if (w) {
      w.lastScanAt = nowIso;
      if (w.status === 'idle') w.status = 'active';
    }

    // Jeśli to PACK_COMPLETE lub PICK_SCAN powiązane z zadaniem lub kurierem, zaktualizuj postęp jeśli wskazano taskId
    if (raw.taskId) {
      const tsk = store.tasks.find(t => t.id === raw.taskId);
      if (tsk && tsk.status !== 'done') {
        const inc = Math.max(1, Math.abs(Number(raw.unitsDone) || 1));
        tsk.doneUnits = Math.min(tsk.totalUnits, (Number(tsk.doneUnits) || 0) + inc);
        tsk.lastActivityAt = nowIso;
        tsk.status = tsk.doneUnits >= tsk.totalUnits ? 'done' : 'in_progress';
      }
    }

    return evt;
  }

  function computeCutoffRadar(store, nowMs) {
    return (store.cutoffs || []).map(c => {
      const cutoffMs = Date.parse(c.cutoffAt) || (nowMs + 60 * MIN_MS);
      const minutesLeft = Math.round((cutoffMs - nowMs) / MIN_MS);
      const carrierTasks = (store.tasks || []).filter(
        t => String(t.carrier || '').toLowerCase() === String(c.carrier || '').toLowerCase()
      );
      const openTasks = carrierTasks.filter(t => t.status !== 'done');
      const taskDone = carrierTasks.reduce((s, t) => s + (Number(t.doneUnits) || 0), 0);
      const taskTotal = carrierTasks.reduce((s, t) => s + (Number(t.totalUnits) || 0), 0);
      const readyParcels = c.openCount!=null ? 0 : (Number(c.baseReady) || 0) + taskDone;
      const totalParcels = c.openCount!=null ? readyParcels+c.openCount : Math.max(readyParcels, (Number(c.baseTotal) || 0) + taskTotal);
      const remainingParcels = Math.max(0, totalParcels - readyParcels);
      const pct = totalParcels > 0 ? Math.round((readyParcels / totalParcels) * 100) : 100;

      // Aktywni pakowacze: przypisani do otwartych zadań tego kuriera z realną pracą lub min 1 jeśli są zadania
      const activeWorkersSet = new Set(openTasks.map(t => t.workerId || t.workerName).filter(Boolean));
      const activePackers = Math.max(1, activeWorkersSet.size);
      const avgPackMin = Number(c.avgPackMin) || 2.5;
      const neededMin = Number((remainingParcels * avgPackMin * 1.15).toFixed(1));
      const availMin = Number((Math.max(1, minutesLeft) * activePackers).toFixed(1));
      const loadRatio = remainingParcels === 0 ? 0 : (minutesLeft <= 0 ? 2 : neededMin / availMin);
      const loadPct = Math.round(loadRatio * 100);

      let status = 'ok';
      if (remainingParcels > 0) {
        if (minutesLeft <= 0 || loadRatio > 1.0 || openTasks.some(t => (Number(t.doneUnits) || 0) === 0 && ((nowMs - Date.parse(t.assignedAt)) / MIN_MS) >= Math.min(10, 0.5 * (Number(t.windowMin) || 30)))) {
          status = 'critical';
        } else if (loadRatio > 0.85 || minutesLeft <= 25) {
          status = 'warn';
        }
      }

      return {
        carrier: c.carrier,
        dock: c.dock || 'Rampa 1',
        cutoffAt: c.cutoffAt,
        minutesLeft,
        readyParcels,
        totalParcels,
        remainingParcels,
        pct,
        activePackers,
        neededMin,
        availMin,
        loadPct,
        status
      };
    }).sort((a, b) => a.minutesLeft - b.minutesLeft);
  }

  function evaluateAlerts(store, nowMs = Date.now()) {
    const alerts = [];
    const snoozed = store.snoozedAlerts || {};
    const resolved = store.resolvedAlerts || {};

    const isSuppressed = (alertId) => {
      if (resolved[alertId]) return true;
      const until = snoozed[alertId];
      if (until && Date.parse(until) > nowMs) return true;
      return false;
    };

    // 1. IDLE_START (dokładny scenariusz użytkownika: progress === 0 && elapsedMin >= min(10, 0.5 * totalWindowMin))
    for (const t of (store.tasks || [])) {
      if (t.status === 'done') continue;
      const done = Number(t.doneUnits) || 0;
      const total = Math.max(1, Number(t.totalUnits) || 1);
      const assignedMs = Date.parse(t.assignedAt) || nowMs;
      const cutoffMs = Date.parse(t.cutoffAt) || (nowMs + 60 * MIN_MS);
      const elapsedMin = Math.max(0, Math.round((nowMs - assignedMs) / MIN_MS));
      const minutesToCutoff = Math.round((cutoffMs - nowMs) / MIN_MS);
      const totalWindowMin = Math.max(10, Number(t.windowMin) || Math.max(15, Math.round((cutoffMs - assignedMs) / MIN_MS)));
      const idleThresholdMin = Math.min(10, 0.5 * totalWindowMin);

      if (done === 0 && elapsedMin >= idleThresholdMin) {
        const alertId = `ALT-IDLE-${t.id}`;
        if (!isSuppressed(alertId)) {
          const isCrit = minutesToCutoff <= 45 || elapsedMin >= 15;
          const carrierTxt = t.carrier ? ` ${t.carrier}` : '';
          alerts.push({
            id: alertId,
            code: 'IDLE_START',
            severity: isCrit ? 'critical' : 'warn',
            taskId: t.id,
            workerId: t.workerId,
            workerName: t.workerName,
            zone: t.zone || '',
            carrier: t.carrier || '',
            minutesToCutoff,
            elapsedMin,
            progressText: `${done}/${total}`,
            titlePl: `Brak startu zadania: ${t.workerName} (${done}/${total})`,
            titleDe: `Aufgabe nicht gestartet: ${t.workerName} (${done}/${total})`,
            descPl: `${t.title} · Po ${elapsedMin} min od przydziału nadal ${done}/${total}${carrierTxt ? ` · Odjazd${carrierTxt} za ${Math.max(0, minutesToCutoff)} min` : ''}.`,
            descDe: `${t.title} · Nach ${elapsedMin} Min. weiterhin ${done}/${total}${carrierTxt ? ` · Abholung${carrierTxt} in ${Math.max(0, minutesToCutoff)} Min.` : ''}.`,
            suggestedActions: ['ping', 'reassign', 'split', 'snooze'],
            createdAt: new Date(assignedMs + idleThresholdMin * MIN_MS).toISOString()
          });
        }
      }
    }

    // 2. CUTOFF_RISK (neededMin = remainingParcels * avgPackMin * 1.15 vs availMin = (cutoffAt - now) * activePackers)
    const radar = computeCutoffRadar(store, nowMs);
    for (const r of radar) {
      if (r.remainingParcels <= 0) continue;
      const ratio = r.minutesLeft <= 0 ? 2 : (r.neededMin / Math.max(1, r.availMin));
      if (ratio > 0.85) {
        const alertId = `ALT-CUTOFF-${r.carrier.toUpperCase()}`;
        if (!isSuppressed(alertId)) {
          const isCrit = ratio > 1.0 || r.minutesLeft <= 15;
          const linkedTask = (store.tasks || []).find(t => t.status !== 'done' && String(t.carrier || '').toLowerCase() === r.carrier.toLowerCase());
          alerts.push({
            id: alertId,
            code: 'CUTOFF_RISK',
            severity: isCrit ? 'critical' : 'warn',
            taskId: linkedTask?.id || null,
            workerId: linkedTask?.workerId || null,
            workerName: linkedTask?.workerName || '',
            zone: r.dock,
            carrier: r.carrier,
            minutesToCutoff: r.minutesLeft,
            progressText: `${r.readyParcels}/${r.totalParcels}`,
            titlePl: `Zagrożony odjazd ${r.carrier} (${r.remainingParcels} paczek otwartych)`,
            titleDe: `Abholung ${r.carrier} gefährdet (${r.remainingParcels} offene Pakete)`,
            descPl: `Potrzeba ok. ${r.neededMin} min pracy, dostępne ${r.availMin} min (${r.activePackers} os., obciążenie ${r.loadPct}%). Odjazd za ${Math.max(0, r.minutesLeft)} min.`,
            descDe: `Bedarf ca. ${r.neededMin} Min., verfügbar ${r.availMin} Min. (${r.activePackers} Pers., Auslastung ${r.loadPct}%). Abholung in ${Math.max(0, r.minutesLeft)} Min.`,
            suggestedActions: linkedTask ? ['reassign', 'split', 'ping', 'snooze'] : ['snooze', 'resolve'],
            createdAt: new Date(nowMs).toISOString()
          });
        }
      }
    }

    // 3. TASK_STALLED (brak postępu/skanu > 10 min na otwartym zadaniu; >= 2 w tej samej strefie -> Zator strefowy)
    const stalledByZone = new Map();
    for (const t of (store.tasks || [])) {
      if (t.status === 'done') continue;
      const done = Number(t.doneUnits) || 0;
      const total = Math.max(1, Number(t.totalUnits) || 1);
      if (done === 0 || done >= total) continue;
      const lastMs = Date.parse(t.lastActivityAt || t.assignedAt) || nowMs;
      const stalledMin = Math.round((nowMs - lastMs) / MIN_MS);
      if (stalledMin > 10) {
        const zone = t.zone || 'Hala główna';
        if (!stalledByZone.has(zone)) stalledByZone.set(zone, []);
        stalledByZone.get(zone).push({ task: t, stalledMin });
      }
    }

    for (const [zone, list] of stalledByZone.entries()) {
      if (list.length >= 2) {
        const alertId = `ALT-ZONE-${zone.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}`;
        if (!isSuppressed(alertId)) {
          const minCut = Math.min(...list.map(x => Math.round(((Date.parse(x.task.cutoffAt) || (nowMs + 60 * MIN_MS)) - nowMs) / MIN_MS)));
          const names = list.map(x => x.task.workerName).join(', ');
          alerts.push({
            id: alertId,
            code: 'TASK_STALLED',
            subCode: 'ZONE_CONGESTION',
            severity: 'critical',
            taskId: list[0].task.id,
            workerId: list[0].task.workerId,
            workerName: names,
            zone,
            carrier: list[0].task.carrier || '',
            minutesToCutoff: minCut,
            progressText: `${list.length} os.`,
            titlePl: `Zator strefowy: ${zone} (${list.length} osoby wstrzymane)`,
            titleDe: `Zonenstau: ${zone} (${list.length} Personen gestoppt)`,
            descPl: `Pracownicy ${names} bez skanu powyżej 10 min w tej samej strefie — sprawdź wąskie gardło (drukarka / wózek / braki).`,
            descDe: `Mitarbeiter ${names} seit >10 Min. ohne Scan in derselben Zone — Engpass prüfen.`,
            suggestedActions: ['ping', 'reassign', 'snooze', 'resolve'],
            createdAt: new Date(nowMs).toISOString()
          });
        }
      } else {
        const { task: t, stalledMin } = list[0];
        const alertId = `ALT-STALL-${t.id}`;
        if (!isSuppressed(alertId)) {
          const minCut = Math.round(((Date.parse(t.cutoffAt) || (nowMs + 60 * MIN_MS)) - nowMs) / MIN_MS);
          alerts.push({
            id: alertId,
            code: 'TASK_STALLED',
            severity: 'warn',
            taskId: t.id,
            workerId: t.workerId,
            workerName: t.workerName,
            zone: t.zone || '',
            carrier: t.carrier || '',
            minutesToCutoff: minCut,
            progressText: `${t.doneUnits}/${t.totalUnits}`,
            titlePl: `Zastój w pracy: ${t.workerName} (${stalledMin} min bez skanu)`,
            titleDe: `Stillstand: ${t.workerName} (${stalledMin} Min. ohne Scan)`,
            descPl: `${t.title} zatrzymało się na ${t.doneUnits}/${t.totalUnits} od ${stalledMin} min.`,
            descDe: `${t.title} steht seit ${stalledMin} Min. bei ${t.doneUnits}/${t.totalUnits}.`,
            suggestedActions: ['ping', 'reassign', 'split', 'snooze'],
            createdAt: new Date(nowMs).toISOString()
          });
        }
      }
    }

    // 4. SHORT_PICK (brak na półce dla pilnego zamówienia z odjazdem < 60 min)
    for (const ev of (store.events || [])) {
      if (ev.eventType !== 'SHORT_PICK') continue;
      const ageMin = (nowMs - (Date.parse(ev.ts) || 0)) / MIN_MS;
      if (ageMin > 90) continue;
      const cMatch = radar.find(r => r.carrier.toLowerCase() === String(ev.carrier || '').toLowerCase());
      const minCut = cMatch ? cMatch.minutesLeft : 35;
      if (minCut < 60) {
        const alertId = `ALT-SHORT-${ev.id}`;
        if (!isSuppressed(alertId)) {
          alerts.push({
            id: alertId,
            code: 'SHORT_PICK',
            severity: 'critical',
            taskId: null,
            workerId: ev.actorId,
            workerName: ev.actorName,
            zone: ev.fromLoc || ev.zone || '',
            carrier: ev.carrier || '',
            minutesToCutoff: minCut,
            progressText: ev.entityId,
            titlePl: `Brak na półce (Short Pick): ${ev.entityId}`,
            titleDe: `Fehlbestand am Fach (Short Pick): ${ev.entityId}`,
            descPl: `${ev.title}${ev.fromLoc ? ` (półka ${ev.fromLoc})` : ''} · Pilny odjazd ${ev.carrier || 'kuriera'} za ${Math.max(0, minCut)} min.`,
            descDe: `${ev.title}${ev.fromLoc ? ` (Fach ${ev.fromLoc})` : ''} · Eilige Abholung in ${Math.max(0, minCut)} Min.`,
            suggestedActions: ['ping', 'resolve', 'snooze'],
            createdAt: ev.ts
          });
        }
      }
    }

    // 5. SHRINKAGE (korekta ujemna <= -10 LUB >= 3 korekty ujemne tego samego SKU w 24h)
    const negBySku = new Map();
    for (const ev of (store.events || [])) {
      if (ev.eventType !== 'STOCK_ADJUST') continue;
      const ageH = (nowMs - (Date.parse(ev.ts) || 0)) / (60 * MIN_MS);
      if (ageH > 24) continue;
      const d = Number(ev.qtyDelta) || 0;
      if (d >= 0) continue;
      const sku = ev.entityId || 'SKU';
      if (!negBySku.has(sku)) negBySku.set(sku, { count: 0, totalDelta: 0, lastEv: ev });
      const rec = negBySku.get(sku);
      rec.count += 1;
      rec.totalDelta += d;
    }
    for (const [sku, rec] of negBySku.entries()) {
      if (rec.totalDelta <= -10 || rec.count >= 3) {
        const alertId = `ALT-SHRINK-${sku.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}`;
        if (!isSuppressed(alertId)) {
          alerts.push({
            id: alertId,
            code: 'SHRINKAGE',
            severity: 'warn',
            taskId: null,
            workerId: rec.lastEv.actorId,
            workerName: rec.lastEv.actorName,
            zone: rec.lastEv.fromLoc || rec.lastEv.zone || '',
            carrier: '',
            minutesToCutoff: 999,
            progressText: `${rec.totalDelta} szt.`,
            titlePl: `Duża korekta ujemna: ${sku} (${rec.totalDelta} szt.)`,
            titleDe: `Hohe Minuskorrektur: ${sku} (${rec.totalDelta} Stk.)`,
            descPl: `W ostatnich 24h zarejestrowano ${rec.count} korekt ujemnych dla ${sku} (łącznie ${rec.totalDelta} szt.). Zalecana weryfikacja półki.`,
            descDe: `In den letzten 24 Std. wurden ${rec.count} Minuskorrekturen für ${sku} erfasst (gesamt ${rec.totalDelta} Stk.).`,
            suggestedActions: ['resolve', 'snooze'],
            createdAt: rec.lastEv.ts
          });
        }
      }
    }

    // 6. DOCK_BACKLOG (dostawa w STAGE-IN czeka > 45 min)
    for (const d of (store.dockDeliveries || [])) {
      if (d.status !== 'waiting') continue;
      const waitMin = Math.round((nowMs - (Date.parse(d.arrivedAt) || nowMs)) / MIN_MS);
      if (waitMin > 45) {
        const alertId = `ALT-DOCK-${d.id}`;
        if (!isSuppressed(alertId)) {
          alerts.push({
            id: alertId,
            code: 'DOCK_BACKLOG',
            severity: 'warn',
            taskId: null,
            workerId: null,
            workerName: '',
            zone: d.dock || 'STAGE-IN',
            carrier: '',
            minutesToCutoff: 180,
            progressText: `${waitMin} min`,
            titlePl: `Zator na przyjęciach: ${d.id} czeka ${waitMin} min`,
            titleDe: `Wareneingangsstau: ${d.id} wartet ${waitMin} Min.`,
            descPl: `Dostawa od ${d.supplier} (${d.units} szt.) leży w strefie ${d.dock || 'STAGE-IN'} ponad 45 min bez rozlokowania.`,
            descDe: `Lieferung von ${d.supplier} (${d.units} Stk.) liegt über 45 Min. in ${d.dock || 'STAGE-IN'}.`,
            suggestedActions: ['resolve', 'snooze'],
            createdAt: d.arrivedAt
          });
        }
      }
    }

    const sevOrder = { critical: 0, warn: 1, info: 2 };
    alerts.sort((a, b) => {
      const ds = (sevOrder[a.severity] ?? 2) - (sevOrder[b.severity] ?? 2);
      if (ds !== 0) return ds;
      return (a.minutesToCutoff ?? 999) - (b.minutesToCutoff ?? 999);
    });

    lastAlertsCache = alerts;
    lastEvalAt = new Date(nowMs).toISOString();
    return { alerts, radar };
  }

  function buildPresence(store, nowMs) {
    return (store.workers || []).map(w => {
      const openTasks = (store.tasks || []).filter(t => t.status !== 'done' && (t.workerId === w.id || t.workerName === w.name));
      const curTask = openTasks[0] || null;
      const lastMs = Date.parse(curTask?.lastActivityAt || w.lastScanAt || store.seededAt) || nowMs;
      const idleMin = Math.max(0, Math.round((nowMs - lastMs) / MIN_MS));
      let liveStatus = 'active';
      if (curTask && curTask.doneUnits === 0 && ((nowMs - Date.parse(curTask.assignedAt)) / MIN_MS) >= Math.min(10, 0.5 * (Number(curTask.windowMin) || 30))) {
        liveStatus = 'critical';
      } else if (curTask && idleMin > 10) {
        liveStatus = 'warn';
      } else if (!curTask) {
        liveStatus = 'free';
      }
      return {
        id: w.id,
        name: w.name,
        role: w.role,
        zone: curTask?.zone || w.zone,
        udt: Boolean(w.udt),
        liveStatus,
        idleMin,
        lastScanAt: curTask?.lastActivityAt || w.lastScanAt,
        activeTask: curTask
          ? {
              id: curTask.id,
              title: curTask.title,
              carrier: curTask.carrier,
              doneUnits: curTask.doneUnits,
              totalUnits: curTask.totalUnits,
              cutoffAt: curTask.cutoffAt,
              minutesToCutoff: Math.round(((Date.parse(curTask.cutoffAt) || nowMs) - nowMs) / MIN_MS)
            }
          : null
      };
    });
  }

  // Request-scoped projection: preserve original tasks and demo data on disk.
  function withPlan(store, raw) {
    if(typeof raw!=='string'||raw.length>160)return store;
    const rows=raw.split(',');
    const times=new Map(), cutoffs=[];
    for(const row of rows){
      const match=/^(InPost|DHL|DPD|UPS)\|([01]\d|2[0-3]):([0-5]\d)\|(\d{1,8})$/.exec(row);
      if(!match||times.has(match[1]))return store;
      const [,carrier,h,m,count]=match, date=new Date();
      date.setHours(+h,+m,0,0);
      const cutoffAt=date.toISOString();
      times.set(carrier,cutoffAt);
      cutoffs.push({...store.cutoffs.find(c=>c.carrier===carrier),carrier,cutoffAt,openCount:+count});
    }
    if(times.size!==4)return store;
    return {...store,cutoffs,tasks:store.tasks.map(t=>times.has(t.carrier)?{...t,cutoffAt:times.get(t.carrier)}:t)};
  }
  function getState(opts = {}) {
    const store = withPlan(loadRaw(),opts.plan);
    const nowMs = Date.now();
    const { alerts, radar } = evaluateAlerts(store, nowMs);
    const presence = buildPresence(store, nowMs);
    const limit = Math.max(10, Math.min(300, Number(opts.limit) || 120));

    const tasksView = (store.tasks || []).map(t => {
      const assignedMs = Date.parse(t.assignedAt) || nowMs;
      const cutoffMs = Date.parse(t.cutoffAt) || (nowMs + 60 * MIN_MS);
      return {
        ...t,
        elapsedMin: Math.max(0, Math.round((nowMs - assignedMs) / MIN_MS)),
        minutesToCutoff: Math.round((cutoffMs - nowMs) / MIN_MS)
      };
    });

    const criticalCount = alerts.filter(a => a.severity === 'critical').length;
    const warnCount = alerts.filter(a => a.severity === 'warn').length;
    const eventsLastHour = (store.events || []).filter(e => (nowMs - (Date.parse(e.ts) || 0)) <= 60 * MIN_MS).length;

    return {
      ok: true,
      serverNow: new Date(nowMs).toISOString(),
      lastEvalAt,
      kpis: {
        activeAlerts: alerts.length,
        criticalAlerts: criticalCount,
        warnAlerts: warnCount,
        openTasks: tasksView.filter(t => t.status !== 'done').length,
        eventsLastHour,
        totalEvents: store.events.length
      },
      radar,
      alerts,
      tasks: tasksView,
      presence,
      workers: store.workers,
      events: store.events.slice(0, limit)
    };
  }

  function recordEvent(payload = {}) {
    const store = loadRaw();
    const event = appendEvent(store, payload);
    saveRaw(store);
    const state = getState({ limit: 80 });
    return { ok: true, event, state };
  }

  function createTask(payload = {}) {
    const store = loadRaw();
    const nowMs = Date.now();

    // Preset 1-klik: odtwórz lub dodaj wzorcowy scenariusz InPost 0/5 po 15 min (do natychmiastowego testu alertu)
    if (payload.preset === 'inpost_idle_demo') {
      const existing = store.tasks.find(t => t.id === 'TSK-INPOST-01');
      if (existing) {
        existing.workerId = 'W-KAMIL';
        existing.workerName = 'Kamil K.';
        existing.status = 'open';
        existing.doneUnits = 0;
        existing.totalUnits = 5;
        existing.assignedAt = isoOffset(nowMs, -15);
        existing.cutoffAt = isoOffset(nowMs, 15);
        existing.windowMin = 30;
        existing.lastActivityAt = null;
      } else {
        store.tasks.unshift({
          id: 'TSK-INPOST-01',
          title: 'Spakuj 5 paczek do odjazdu InPost',
          carrier: 'InPost',
          workerId: 'W-KAMIL',
          workerName: 'Kamil K.',
          zone: 'Strefa Pakowania A',
          status: 'open',
          totalUnits: 5,
          doneUnits: 0,
          windowMin: 30,
          avgPackMin: 2.8,
          assignedAt: isoOffset(nowMs, -15),
          cutoffAt: isoOffset(nowMs, 15),
          lastActivityAt: null,
          lastPingAt: null,
          orderIds: ['ZAM-24321', 'ZAM-24322', 'ZAM-24323', 'ZAM-24324', 'ZAM-24325']
        });
      }
      delete store.resolvedAlerts['ALT-IDLE-TSK-INPOST-01'];
      delete store.snoozedAlerts['ALT-IDLE-TSK-INPOST-01'];
      const inpostCut = store.cutoffs.find(c => c.carrier === 'InPost');
      if (inpostCut) inpostCut.cutoffAt = isoOffset(nowMs, 15);

      appendEvent(store, {
        actorId: 'SYS-DEMO',
        actorName: cleanStr(payload.actorName || 'Kierownik zmiany', 80),
        eventType: 'TASK_ASSIGN',
        entityType: 'task',
        entityId: 'TSK-INPOST-01',
        title: 'Test alertu SLA: Kamil K. · 5 paczek InPost (0/5 po 15 min, odjazd za 15 min)',
        fromLoc: 'KOLEJKA',
        toLoc: 'Strefa Pakowania A',
        qtyDelta: 5,
        carrier: 'InPost',
        source: 'panel',
        severity: 'warn',
        zone: 'Strefa Pakowania A'
      });
      saveRaw(store);
      return { ok: true, task: store.tasks.find(t => t.id === 'TSK-INPOST-01'), state: getState({ limit: 80 }) };
    }

    const title = cleanStr(payload.title || 'Nowe zadanie pakowania', 180);
    const carrier = cleanStr(payload.carrier || 'InPost', 40);
    const totalUnits = Math.max(1, Math.min(200, Number(payload.totalUnits) || 5));
    const windowMin = Math.max(10, Math.min(240, Number(payload.windowMin) || 30));
    const elapsedMin = Math.max(0, Math.min(windowMin, Number(payload.simulateElapsedMin) || 0));
    const minutesToCutoff = Math.max(5, windowMin - elapsedMin);

    let worker = store.workers.find(w => w.id === payload.workerId || w.name === payload.workerName);
    if (!worker && payload.workerName) {
      worker = { id: makeId('W'), name: cleanStr(payload.workerName, 80), zone: cleanStr(payload.zone || 'Strefa Pakowania A', 80) };
    }
    if (!worker) worker = store.workers[0] || { id: 'W-KAMIL', name: 'Kamil K.', zone: 'Strefa Pakowania A' };

    const task = {
      id: makeId('TSK'),
      title,
      carrier,
      workerId: worker.id,
      workerName: worker.name,
      zone: cleanStr(payload.zone || worker.zone || 'Strefa Pakowania A', 80),
      status: 'open',
      totalUnits,
      doneUnits: 0,
      windowMin,
      avgPackMin: Number(payload.avgPackMin) || 2.6,
      assignedAt: isoOffset(nowMs, -elapsedMin),
      cutoffAt: isoOffset(nowMs, minutesToCutoff),
      lastActivityAt: elapsedMin > 0 ? null : new Date(nowMs).toISOString(),
      lastPingAt: null,
      orderIds: Array.isArray(payload.orderIds) ? payload.orderIds.slice(0, 20) : []
    };

    store.tasks.unshift(task);
    appendEvent(store, {
      actorId: 'USR-PANEL',
      actorName: cleanStr(payload.actorName || 'Kierownik zmiany', 80),
      eventType: 'TASK_ASSIGN',
      entityType: 'task',
      entityId: task.id,
      title: `Przydzielono ${task.workerName}: ${task.title} (${totalUnits} szt., okno ${windowMin} min)`,
      fromLoc: 'KOLEJKA',
      toLoc: task.zone,
      qtyDelta: totalUnits,
      carrier: task.carrier,
      source: 'panel',
      severity: 'info',
      zone: task.zone
    });

    saveRaw(store);
    return { ok: true, task, state: getState({ limit: 80 }) };
  }

  function performAlertAction(alertId, payload = {}) {
    const store = loadRaw();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const { alerts } = evaluateAlerts(withPlan(store,payload.plan), nowMs);
    const alert = alerts.find(a => a.id === alertId);
    if (!alert) {
      return { ok: false, status: 404, error: `Nie znaleziono aktywnego alertu "${alertId}".` };
    }

    const action = String(payload.action || '').trim().toLowerCase();
    const actorName = cleanStr(payload.actorName || 'Kierownik zmiany', 80);
    const task = alert.taskId ? store.tasks.find(t => t.id === alert.taskId) : null;
    let summary = '';
    let auditEvent = null;

    if (action === 'ping') {
      if (task) task.lastPingAt = nowIso;
      summary = `Wysłano ponaglenie na skaner do ${alert.workerName || 'operatora'} (${alert.carrier || alert.code}).`;
      auditEvent = appendEvent(store, {
        actorId: 'USR-PANEL',
        actorName,
        eventType: 'TASK_PING',
        entityType: task ? 'task' : 'carrier',
        entityId: task?.id || alert.id,
        title: `Ponaglenie SLA do ${alert.workerName || 'operatora'}: ${task ? task.title : alert.titlePl}`,
        fromLoc: 'PANEL',
        toLoc: alert.zone || 'SKANER',
        carrier: alert.carrier,
        source: 'panel',
        severity: 'warn',
        reasonCode: alert.code,
        zone: alert.zone
      });
    } else if (action === 'reassign') {
      const targetWorker = store.workers.find(
        w => (payload.targetWorkerId && w.id === payload.targetWorkerId) ||
             (payload.targetWorkerName && w.name === payload.targetWorkerName)
      ) || store.workers.find(w => w.id !== task?.workerId && !store.tasks.some(t => t.status !== 'done' && t.workerId === w.id))
        || store.workers.find(w => w.id !== task?.workerId)
        || { id: 'W-MAREK', name: 'Marek S.', zone: 'Strefa Pakowania B' };

      const prevWorker = task?.workerName || alert.workerName || 'operatora';
      if (task) {
        task.workerId = targetWorker.id;
        task.workerName = targetWorker.name;
        task.assignedAt = nowIso;
        task.lastActivityAt = nowIso;
        task.status = 'in_progress';
      }
      store.resolvedAlerts[alert.id] = nowIso;
      summary = `Przepisano zadanie z ${prevWorker} na ${targetWorker.name}.`;
      auditEvent = appendEvent(store, {
        actorId: 'USR-PANEL',
        actorName,
        eventType: 'TASK_REASSIGN',
        entityType: 'task',
        entityId: task?.id || alert.id,
        title: `Przepisano zadanie (${task ? task.title : alert.titlePl}): ${prevWorker} → ${targetWorker.name}`,
        fromLoc: prevWorker,
        toLoc: targetWorker.name,
        carrier: alert.carrier,
        source: 'panel',
        severity: 'info',
        reasonCode: alert.code,
        zone: targetWorker.zone || alert.zone
      });
    } else if (action === 'split') {
      if (!task) {
        return { ok: false, status: 400, error: 'Ten alert nie ma przypisanego zadania do podziału partii.' };
      }
      const remaining = Math.max(1, (Number(task.totalUnits) || 1) - (Number(task.doneUnits) || 0));
      if (remaining < 2) {
        return { ok: false, status: 400, error: 'Została tylko 1 sztuka — zamiast podziału użyj Przepisz.' };
      }
      const helper = store.workers.find(
        w => (payload.targetWorkerId && w.id === payload.targetWorkerId) ||
             (payload.targetWorkerName && w.name === payload.targetWorkerName)
      ) || store.workers.find(w => w.id !== task.workerId && !store.tasks.some(t => t.status !== 'done' && t.workerId === w.id))
        || store.workers.find(w => w.id !== task.workerId)
        || { id: 'W-MAREK', name: 'Marek S.', zone: 'Strefa Pakowania B' };

      const splitForHelper = Math.ceil(remaining / 2);
      const keepOnOriginal = remaining - splitForHelper;
      task.totalUnits = (Number(task.doneUnits) || 0) + keepOnOriginal;
      task.assignedAt = nowIso;
      task.lastActivityAt = nowIso;
      task.status = 'in_progress';

      const splitTask = {
        id: makeId('TSK'),
        title: `${task.title} (część 2/2 — wsparcie)`,
        carrier: task.carrier,
        workerId: helper.id,
        workerName: helper.name,
        zone: helper.zone || task.zone,
        status: 'in_progress',
        totalUnits: splitForHelper,
        doneUnits: 0,
        windowMin: Math.max(10, Number(task.windowMin) || 30),
        avgPackMin: task.avgPackMin || 2.5,
        assignedAt: nowIso,
        cutoffAt: task.cutoffAt,
        lastActivityAt: nowIso,
        lastPingAt: null,
        orderIds: Array.isArray(task.orderIds) ? task.orderIds.slice(keepOnOriginal) : []
      };
      store.tasks.unshift(splitTask);
      store.resolvedAlerts[alert.id] = nowIso;

      summary = `Podzielono partię (${remaining} szt.): ${keepOnOriginal} szt. zostaje u ${task.workerName}, ${splitForHelper} szt. przejął ${helper.name}.`;
      auditEvent = appendEvent(store, {
        actorId: 'USR-PANEL',
        actorName,
        eventType: 'TASK_SPLIT',
        entityType: 'task',
        entityId: task.id,
        title: `Podzielono partię ${task.carrier || task.id}: ${keepOnOriginal} szt. (${task.workerName}) + ${splitForHelper} szt. (${helper.name})`,
        fromLoc: task.workerName,
        toLoc: helper.name,
        qtyDelta: splitForHelper,
        qtyBefore: remaining,
        qtyAfter: keepOnOriginal,
        carrier: task.carrier,
        source: 'panel',
        severity: 'info',
        reasonCode: alert.code,
        zone: task.zone
      });
    } else if (action === 'snooze') {
      const mins = Math.max(5, Math.min(120, Number(payload.minutes) || 15));
      store.snoozedAlerts[alert.id] = isoOffset(nowMs, mins);
      summary = `Wyciszono alert na ${mins} min.`;
      auditEvent = appendEvent(store, {
        actorId: 'USR-PANEL',
        actorName,
        eventType: 'ALERT_SNOOZE',
        entityType: task ? 'task' : 'carrier',
        entityId: task?.id || alert.id,
        title: `Wyciszono alert (${alert.titlePl}) na ${mins} min`,
        fromLoc: 'ALERT',
        toLoc: `SNOOZE-${mins}M`,
        carrier: alert.carrier,
        source: 'panel',
        severity: 'info',
        reasonCode: alert.code,
        zone: alert.zone
      });
    } else if (action === 'resolve') {
      store.resolvedAlerts[alert.id] = nowIso;
      summary = `Oznaczono alert jako rozwiązany.`;
      auditEvent = appendEvent(store, {
        actorId: 'USR-PANEL',
        actorName,
        eventType: 'ALERT_RESOLVE',
        entityType: task ? 'task' : 'carrier',
        entityId: task?.id || alert.id,
        title: `Zamknięto alert: ${alert.titlePl}`,
        fromLoc: 'ALERT',
        toLoc: 'RESOLVED',
        carrier: alert.carrier,
        source: 'panel',
        severity: 'info',
        reasonCode: alert.code,
        zone: alert.zone
      });
    } else {
      return { ok: false, status: 400, error: `Nieobsługiwana akcja alertu "${action}". Dozwolone: ping, reassign, split, snooze, resolve.` };
    }

    saveRaw(store);
    return {
      ok: true,
      action,
      alertId,
      summary,
      event: auditEvent,
      state: getState({ limit: 80 })
    };
  }

  function queryAudit(rawQuery = '') {
    const store = loadRaw();
    const q = cleanStr(rawQuery, 120).toLowerCase();
    const matched = (store.events || []).filter(ev => {
      if (!q) return true;
      const hay = [ev.entityId, ev.title, ev.actorName, ev.fromLoc, ev.toLoc, ev.carrier, ev.eventType, ev.reasonCode].join(' ').toLowerCase();
      return hay.includes(q);
    });
    // Oś czasu chronologicznie od najstarszego do najnowszego dla śledzenia historii zamówienia/SKU
    const timeline = [...matched].sort((a, b) => (Date.parse(a.ts) || 0) - (Date.parse(b.ts) || 0));
    const picker = timeline.find(e => e.eventType === 'PICK_SCAN')?.actorName || null;
    const packer = timeline.find(e => e.eventType === 'PACK_COMPLETE')?.actorName || null;
    const handover = timeline.find(e => e.eventType === 'CARRIER_HANDOVER')?.actorName || null;
    return {
      ok: true,
      query: rawQuery,
      count: timeline.length,
      summary: { picker, packer, handover },
      timeline
    };
  }

  function exportCsv(filters = {}) {
    const store = loadRaw();
    const q = cleanStr(filters.q || '', 120).toLowerCase();
    const carrier = cleanStr(filters.carrier || '', 40).toLowerCase();
    const rows = (store.events || []).filter(ev => {
      if (carrier && String(ev.carrier || '').toLowerCase() !== carrier) return false;
      if (q) {
        const hay = [ev.entityId, ev.title, ev.actorName, ev.fromLoc, ev.toLoc, ev.carrier, ev.eventType].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const header = ['ID', 'Czas', 'Pracownik', 'Typ', 'Obiekt', 'Opis', 'Skad', 'Dokad', 'Zmiana', 'Przed', 'Po', 'Kurier', 'Zrodlo', 'Priorytet', 'Powod'];
    const lines = [header.map(csvEscape).join(';')];
    for (const ev of rows) {
      lines.push([
        ev.id,
        ev.ts,
        ev.actorName,
        ev.eventType,
        ev.entityId,
        ev.title,
        ev.fromLoc,
        ev.toLoc,
        ev.qtyDelta,
        ev.qtyBefore ?? '',
        ev.qtyAfter ?? '',
        ev.carrier,
        ev.source,
        ev.severity,
        ev.reasonCode
      ].map(csvEscape).join(';'));
    }
    // BOM UTF-8 dla poprawnego otwierania w polskim Excelu
    return '\uFEFF' + lines.join('\r\n');
  }

  function tickSla() {
    const store = loadRaw();
    return evaluateAlerts(store, Date.now());
  }

  return {
    getState,
    recordEvent,
    createTask,
    performAlertAction,
    queryAudit,
    exportCsv,
    tickSla,
    getLastAlerts: () => lastAlertsCache
  };
}
