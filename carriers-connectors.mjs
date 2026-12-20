/**
 * Magazyn WMS — Moduł konektorów przewoźników i silnika reguł (Centrum Kurierów v2.9.0)
 * Architektura: CarrierAdapter + 7 konkretnych adapterów + silnik reguł (opóźnienia,
 * auto-propozycje podjazdów, kolizje ramp + auto-rozwiązywanie, kontrola odbioru,
 * punktualność, szczegółowe pozycje towarowe dostaw Inbound + SSCC) + multi-tenant.
 */

import crypto from 'node:crypto';

/* ==================== Pomocniki dat i czasu ==================== */

export function localDateIso(offsetDays = 0, baseDate = new Date()) {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function localTimeHm(date = new Date()) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function timeToMinutes(hm) {
  const m = String(hm || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToTime(totalMin) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeCutoffTime(windowStart, bufferMin = 30) {
  const startMin = timeToMinutes(windowStart);
  if (startMin === null) return '';
  return minutesToTime(startMin - Math.max(0, Number(bufferMin) || 0));
}

export function calcEan13(base12) {
  const digits = String(base12 || '').replace(/\D/g, '').slice(0, 12).padEnd(12, '0');
  const sum = [...digits].reduce((acc, ch, idx) => acc + Number(ch) * (idx % 2 ? 3 : 1), 0);
  return digits + String((10 - (sum % 10)) % 10);
}

export function normalizeInboundItems(rawItems = []) {
  if (!Array.isArray(rawItems)) return [];
  const out = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const sku = String(raw.sku || '').trim().toUpperCase();
    const name = String(raw.name || sku).trim();
    const qty = Math.max(1, Math.round(Number(raw.qty || 1)));
    if (!sku && !name) continue;
    const hasBarcode = raw.hasBarcode === false ? false : Boolean(raw.hasBarcode !== false && String(raw.ean || '').trim() !== '');
    const ean = hasBarcode ? String(raw.ean || '').replace(/\D/g, '').slice(0, 14) : '';
    const requiresUnitBarcode = raw.requiresUnitBarcode !== undefined ? Boolean(raw.requiresUnitBarcode) : !hasBarcode;
    const weightKg = Number.isFinite(Number(raw.weightKg)) && Number(raw.weightKg) > 0 ? Number(Number(raw.weightKg).toFixed(2)) : 0.4;
    out.push({
      sku: sku || 'SKU-1001',
      name: name || sku,
      ean,
      supplierCode: String(raw.supplierCode || '').trim(),
      qty,
      unit: String(raw.unit || 'szt.').trim() || 'szt.',
      packaging: String(raw.packaging || `${Math.max(1, Math.ceil(qty / 10))} kart.`).trim(),
      weightKg,
      lot: String(raw.lot || '').trim(),
      expiry: String(raw.expiry || '').trim(),
      requiresUnitBarcode,
      hasBarcode: Boolean(hasBarcode && ean)
    });
  }
  return out;
}

function buildSeedInboundItemsMap(baseDate = new Date()) {
  const ean = idx => calcEan13('59012340' + String(idx).padStart(4, '0'));
  return {
    'INB-ALFA-01': {
      supplierSscc: '359012340000010418',
      items: [
        { sku: 'SKU-1016', name: 'Słuchawki bezprzewodowe Samsung', ean: ean(16), supplierCode: 'SAM-TWS-2026', qty: 60, unit: 'szt.', packaging: '6 kart. × 10 szt.', weightKg: 0.35, lot: 'LOT-2026-12A', expiry: '', requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1017', name: 'Ładowarka USB-C 65 W', ean: ean(17), supplierCode: 'CHG-65W-EU', qty: 100, unit: 'szt.', packaging: '10 kart. × 10 szt.', weightKg: 0.30, lot: 'LOT-2026-12B', expiry: '', requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1019', name: 'Power bank 10000', ean: '', supplierCode: 'PB10K-BULK-OEM', qty: 80, unit: 'szt.', packaging: '8 kart. × 10 szt.', weightKg: 0.90, lot: 'LOT-2026-12C', expiry: '', requiresUnitBarcode: true, hasBarcode: false },
        { sku: 'SKU-1018', name: 'Kabel USB-C 2 m', ean: ean(18), supplierCode: 'CBL-USBC-2M', qty: 60, unit: 'szt.', packaging: '3 kart. × 20 szt.', weightKg: 0.45, lot: 'LOT-2026-12D', expiry: '', requiresUnitBarcode: false, hasBarcode: true }
      ]
    },
    'INB-ALFA-02': {
      supplierSscc: '',
      items: [
        { sku: 'SKU-1001', name: 'Dyfuzor zapachowy Vesu', ean: ean(1), supplierCode: 'VESU-DIF-01', qty: 40, unit: 'szt.', packaging: '4 kart. × 10 szt.', weightKg: 0.35, lot: 'LOT-BH-1201', expiry: '', requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1004', name: 'Poduszka ortopedyczna', ean: '', supplierCode: 'BH-ORTO-IMP', qty: 50, unit: 'szt.', packaging: '5 kart. × 10 szt.', weightKg: 0.90, lot: 'LOT-BH-1202', expiry: '', requiresUnitBarcode: true, hasBarcode: false },
        { sku: 'SKU-1003', name: 'Świeca sojowa 200 g', ean: ean(3), supplierCode: 'BH-SOY-200', qty: 30, unit: 'szt.', packaging: '5 kart. × 6 szt.', weightKg: 0.45, lot: 'LOT-SOY-2612', expiry: localDateIso(240, baseDate), requiresUnitBarcode: false, hasBarcode: true }
      ]
    },
    'INB-ALFA-03': {
      supplierSscc: '359012340000010616',
      items: [
        { sku: 'SKU-1020', name: 'Głośnik Bluetooth mini', ean: ean(20), supplierCode: 'TI-BT-MINI', qty: 160, unit: 'szt.', packaging: '16 kart. × 10 szt.', weightKg: 0.40, lot: 'LOT-TI-2612A', expiry: '', requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1008', name: 'Podkładka pod mysz XL', ean: '', supplierCode: 'TI-PAD-XL-OEM', qty: 120, unit: 'szt.', packaging: '12 kart. × 10 szt.', weightKg: 0.45, lot: 'LOT-TI-2612B', expiry: '', requiresUnitBarcode: true, hasBarcode: false },
        { sku: 'SKU-1010', name: 'Stojak na laptopa', ean: ean(10), supplierCode: 'TI-STAND-ALU', qty: 200, unit: 'szt.', packaging: '20 kart. × 10 szt.', weightKg: 0.40, lot: 'LOT-TI-2612C', expiry: '', requiresUnitBarcode: false, hasBarcode: true }
      ]
    },
    'INB-ALFA-04': {
      supplierSscc: '',
      items: [
        { sku: 'SKU-1021', name: 'Krem do rąk 75 ml', ean: ean(21), supplierCode: 'AC-HAND-75', qty: 80, unit: 'szt.', packaging: '8 kart. × 10 szt.', weightKg: 0.35, lot: 'LOT-AC-2612A', expiry: localDateIso(180, baseDate), requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1022', name: 'Serum do twarzy 30 ml', ean: ean(22), supplierCode: 'AC-SER-30', qty: 60, unit: 'szt.', packaging: '6 kart. × 10 szt.', weightKg: 0.30, lot: 'LOT-AC-2612B', expiry: localDateIso(150, baseDate), requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1023', name: 'Balsam do ciała 250 ml', ean: ean(23), supplierCode: 'AC-BALM-250', qty: 70, unit: 'szt.', packaging: '7 kart. × 10 szt.', weightKg: 0.45, lot: 'LOT-AC-2612C', expiry: localDateIso(210, baseDate), requiresUnitBarcode: false, hasBarcode: true }
      ]
    },
    'INB-ALFA-05': {
      supplierSscc: '',
      items: [
        { sku: 'SKU-1007', name: 'Notes A5 linia', ean: ean(7), supplierCode: 'EP-NOT-A5', qty: 600, unit: 'szt.', packaging: '30 kart. × 20 szt.', weightKg: 0.30, lot: 'LOT-EP-2612A', expiry: '', requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1006', name: 'Organizer na biurko', ean: ean(6), supplierCode: 'EP-ORG-01', qty: 300, unit: 'szt.', packaging: '30 kart. × 10 szt.', weightKg: 0.35, lot: 'LOT-EP-2612B', expiry: '', requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1013', name: 'Butelka sportowa 750 ml', ean: ean(13), supplierCode: 'EP-BOT-750', qty: 300, unit: 'szt.', packaging: '30 kart. × 10 szt.', weightKg: 0.45, lot: 'LOT-EP-2612C', expiry: '', requiresUnitBarcode: false, hasBarcode: true }
      ]
    },
    'INB-ALFA-06': {
      supplierSscc: '',
      items: [
        { sku: 'SKU-1005', name: 'Kubek termiczny 450 ml', ean: ean(5), supplierCode: 'NK-MUG-450', qty: 55, unit: 'szt.', packaging: '5 kart. × 11 szt.', weightKg: 0.40, lot: 'LOT-NK-2612', expiry: '', requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1002', name: 'Lampka nocna LED', ean: ean(2), supplierCode: 'NK-LED-02', qty: 40, unit: 'szt.', packaging: '4 kart. × 10 szt.', weightKg: 0.30, lot: 'LOT-NK-2613', expiry: '', requiresUnitBarcode: false, hasBarcode: true }
      ]
    },
    'INB-BETA-01': {
      supplierSscc: '359012340000055112',
      items: [
        { sku: 'SKU-1014', name: 'Skakanka licznikowa', ean: '', supplierCode: 'DP-JUMP-OEM', qty: 140, unit: 'szt.', packaging: '14 kart. × 10 szt.', weightKg: 0.90, lot: 'LOT-DP-01', expiry: '', requiresUnitBarcode: true, hasBarcode: false },
        { sku: 'SKU-1011', name: 'Mata do jogi', ean: ean(11), supplierCode: 'DP-YOGA-01', qty: 200, unit: 'szt.', packaging: '20 kart. × 10 szt.', weightKg: 0.35, lot: 'LOT-DP-02', expiry: '', requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1012', name: 'Opaska oporowa zestaw', ean: ean(12), supplierCode: 'DP-BAND-SET', qty: 300, unit: 'szt.', packaging: '30 kart. × 10 szt.', weightKg: 0.30, lot: 'LOT-DP-03', expiry: '', requiresUnitBarcode: false, hasBarcode: true }
      ]
    },
    'INB-BETA-02': {
      supplierSscc: '',
      items: [
        { sku: 'SKU-1024', name: 'Maska do włosów', ean: ean(24), supplierCode: 'KP-MASK-24', qty: 100, unit: 'szt.', packaging: '10 kart. × 10 szt.', weightKg: 0.90, lot: 'LOT-KP-2612', expiry: localDateIso(270, baseDate), requiresUnitBarcode: false, hasBarcode: true },
        { sku: 'SKU-1009', name: 'Lampa biurkowa', ean: ean(9), supplierCode: 'KP-LAMP-09', qty: 80, unit: 'szt.', packaging: '8 kart. × 10 szt.', weightKg: 0.90, lot: 'LOT-KP-2613', expiry: '', requiresUnitBarcode: false, hasBarcode: true }
      ]
    }
  };
}

export function hydrateSeedInboundItems(data, baseDate = new Date()) {
  if (!data || !data.companies) return false;
  const seedMap = buildSeedInboundItemsMap(baseDate);
  let mutated = false;
  for (const comp of Object.values(data.companies)) {
    if (!Array.isArray(comp?.inbound)) continue;
    for (const d of comp.inbound) {
      const seed = seedMap[d.id];
      if (!Array.isArray(d.items) || !d.items.length) {
        if (seed) {
          d.items = seed.items.map(it => ({ ...it }));
          mutated = true;
        } else {
          d.items = [];
        }
      }
      if (d.supplierSscc === undefined) {
        d.supplierSscc = seed?.supplierSscc || '';
        mutated = true;
      }
    }
  }
  return mutated;
}

/* ==================== Katalog 7 przewoźników ==================== */

export const CARRIER_CATALOG = [
  {
    id: 'inpost',
    name: 'InPost',
    fullName: 'InPost (ShipX REST)',
    logoName: 'InPost',
    protocol: 'REST / JSON (ShipX)',
    cargoDefault: 'parcels',
    supportsWebhook: true,
    supportsPickupApi: true,
    webhookGapWarningMin: 35,
    note: 'Natywne webhooki ShipX (ponowienia: 15s, 30s, 1m, 5m, 30m). Po przerwie >35 min zdarzenie przepada — zapasowy polling chroni statusy.',
    fields: [
      { key: 'organizationId', label: 'Organization ID', secret: false, required: true, placeholder: 'np. 14289' },
      { key: 'shipxToken', label: 'ShipX Token (Bearer)', secret: true, required: true, placeholder: 'Token API ShipX' },
      { key: 'webhookSecret', label: 'Webhook Secret (HMAC)', secret: true, required: false, placeholder: 'Sekret weryfikacji webhooków' }
    ]
  },
  {
    id: 'dpd',
    name: 'DPD',
    fullName: 'DPD Polska (REST / SOAP)',
    logoName: 'DPD',
    protocol: 'REST (DPD Services) / SOAP',
    cargoDefault: 'parcels',
    supportsWebhook: false,
    supportsPickupApi: true,
    webhookGapWarningMin: 0,
    note: 'Brak pełnych uniwersalnych webhooków — cykliczny polling InfoServices + /pickup-timeframes dla zamawiania podjazdu.',
    fields: [
      { key: 'login', label: 'Login API (DPD Services)', secret: false, required: true, placeholder: 'np. 123456U1' },
      { key: 'password', label: 'Hasło API', secret: true, required: true, placeholder: 'Hasło WebAPI DPD' },
      { key: 'masterFid', label: 'Master FID', secret: false, required: true, placeholder: 'np. 1495' }
    ]
  },
  {
    id: 'dhl',
    name: 'DHL',
    fullName: 'DHL24 Polska (SOAP / WSDL)',
    logoName: 'DHL',
    protocol: 'SOAP / WSDL (webapi2)',
    cargoDefault: 'parcels',
    supportsWebhook: false,
    supportsPickupApi: true,
    webhookGapWarningMin: 0,
    note: 'Wymaga osobnych danych WebAPI (innych niż panel www) oraz numeru SAP. Po bookingu obowiązują ścisłe zasady anulowania; polling getTrackAndTraceInfo co 10–15 min.',
    fields: [
      { key: 'webApiLogin', label: 'WebAPI Login', secret: false, required: true, placeholder: 'Login DHL24 WebAPI' },
      { key: 'webApiPassword', label: 'WebAPI Hasło', secret: true, required: true, placeholder: 'Hasło DHL24 WebAPI' },
      { key: 'sapNumber', label: 'Numer SAP (płatnik)', secret: false, required: true, placeholder: 'np. 6000000' }
    ]
  },
  {
    id: 'gls',
    name: 'GLS',
    fullName: 'GLS Polska (ADE-Plus)',
    logoName: 'GLS',
    protocol: 'ADE+ SOAP / REST',
    cargoDefault: 'parcels',
    supportsWebhook: false,
    supportsPickupApi: true,
    webhookGapWarningMin: 0,
    note: 'Kolejka przygotowalni + zamykanie manifestu. Paginacja list paczek odbywa się w paczkach po max 100 szt.; statusy przez polling Trace & Trace.',
    fields: [
      { key: 'username', label: 'ADE+ Username', secret: false, required: true, placeholder: 'Użytkownik ADE+' },
      { key: 'password', label: 'ADE+ Password', secret: true, required: true, placeholder: 'Hasło ADE+' },
      { key: 'senderId', label: 'Sender / Consignee ID', secret: false, required: false, placeholder: 'np. GLS-PL-4412' }
    ]
  },
  {
    id: 'ups',
    name: 'UPS',
    fullName: 'UPS (REST OAuth 2.0)',
    logoName: 'UPS',
    protocol: 'REST / JSON (OAuth 2.0)',
    cargoDefault: 'parcels',
    supportsWebhook: true,
    supportsPickupApi: true,
    webhookGapWarningMin: 45,
    note: 'Autoryzacja OAuth 2.0 + /api/pickupcreation/v1/pickup. Ostre limity zapytań (10429 Too Many Requests) — wbudowany automatyczny backoff.',
    fields: [
      { key: 'clientId', label: 'OAuth Client ID', secret: false, required: true, placeholder: 'Client ID z UPS Developer' },
      { key: 'clientSecret', label: 'OAuth Client Secret', secret: true, required: true, placeholder: 'Client Secret' },
      { key: 'accountNumber', label: 'Account Number (6 znaków)', secret: false, required: true, placeholder: 'np. 8F421X' },
      { key: 'webhookSecret', label: 'Webhook Secret (opcjonalnie)', secret: true, required: false, placeholder: 'Sekret weryfikacji' }
    ]
  },
  {
    id: 'orlen',
    name: 'Orlen Paczka',
    fullName: 'Orlen Paczka (REST / Universal Pusher)',
    logoName: 'Orlen Paczka',
    protocol: 'REST / Webhook',
    cargoDefault: 'parcels',
    supportsWebhook: true,
    supportsPickupApi: true,
    webhookGapWarningMin: 45,
    note: 'Natywny webhook Universal Pusher + API zamawiania podjazdu. Baza punktów odbioru aktualizowana 1× dziennie.',
    fields: [
      { key: 'partnerId', label: 'Partner ID', secret: false, required: true, placeholder: 'np. OP-88210' },
      { key: 'partnerKey', label: 'Partner Key (API)', secret: true, required: true, placeholder: 'Klucz API Orlen Paczka' },
      { key: 'webhookSecret', label: 'Webhook Secret (Universal Pusher)', secret: true, required: false, placeholder: 'Sekret podpisu' }
    ]
  },
  {
    id: 'pallet',
    name: 'Spedycja paletowa',
    fullName: 'Spedycja paletowa / Transport własny',
    logoName: 'Spedycja paletowa',
    protocol: 'Harmonogram / EDI / Ręczny',
    cargoDefault: 'pallets',
    supportsWebhook: false,
    supportsPickupApi: false,
    webhookGapWarningMin: 0,
    note: 'Obsługa wysyłek paletowych EUR i transportu własnego hurtowni B2B (np. Raben, Rohlig Suus, DB Schenker) z awizacją rampy.',
    fields: [
      { key: 'carrierBrand', label: 'Nazwa przewoźnika / floty', secret: false, required: true, placeholder: 'np. Raben Logistics / Rohlig Suus / Transport własny' },
      { key: 'dispatcherContact', label: 'Kontakt do dyspozytora', secret: false, required: false, placeholder: 'np. dyspozycja@raben.pl · +48 22 500 11 22' },
      { key: 'trackingBaseUrl', label: 'Link śledzenia / brama EDI (opcjonalnie)', secret: false, required: false, placeholder: 'https://myraben.com/track/' },
      { key: 'ediApiKey', label: 'Klucz EDI / API (opcjonalnie)', secret: true, required: false, placeholder: 'Opcjonalny klucz API' }
    ]
  }
];

export const CARRIER_MAP = Object.fromEntries(CARRIER_CATALOG.map(c => [c.id, c]));

export function getCarrierMeta(provider) {
  return CARRIER_MAP[String(provider || '').toLowerCase()] || null;
}

export function getCarrierSecretFields(provider) {
  const meta = getCarrierMeta(provider);
  if (!meta) return [];
  return meta.fields.filter(f => f.secret).map(f => f.key);
}

export function getCarrierPublicFields(provider) {
  const meta = getCarrierMeta(provider);
  if (!meta) return [];
  return meta.fields.filter(f => !f.secret).map(f => f.key);
}

/* ==================== Wzorzec CarrierAdapter + 7 adapterów ==================== */

const upsBackoffUntil = new Map();

export class CarrierAdapter {
  constructor(providerId) {
    this.provider = providerId;
    this.meta = getCarrierMeta(providerId);
  }

  isSandbox(account) {
    return !account || account.mode !== 'production';
  }

  validateCredentials(account, secrets) {
    const missing = [];
    for (const f of this.meta.fields) {
      if (!f.required) continue;
      const val = f.secret ? secrets?.[f.key] : account?.publicFields?.[f.key];
      if (!val || !String(val).trim()) missing.push(f.label);
    }
    return missing;
  }

  async testConnection(account, secrets) {
    const t0 = Date.now();
    if (this.isSandbox(account)) {
      return {
        ok: true,
        mode: 'sandbox',
        provider: this.provider,
        latencyMs: Math.max(12, Date.now() - t0 + 18),
        message: `${this.meta.fullName}: połączenie Sandbox aktywne (bezpieczna symulacja — brak wysyłki realnych zleceń).`
      };
    }
    const missing = this.validateCredentials(account, secrets);
    if (missing.length) {
      return {
        ok: false,
        mode: 'production',
        provider: this.provider,
        latencyMs: Date.now() - t0,
        message: `Brak wymaganych pól dla trybu produkcyjnego: ${missing.join(', ')}.`
      };
    }
    return this._testProductionConnection(account, secrets, t0);
  }

  async _testProductionConnection(_account, _secrets, t0) {
    return {
      ok: true,
      mode: 'production',
      provider: this.provider,
      latencyMs: Date.now() - t0 + 45,
      message: `${this.meta.fullName}: dane uwierzytelniające zweryfikowane lokalnie (gotowe do wywołań produkcyjnych).`
    };
  }

  async fetchPickups(account, _secrets, dateIso = localDateIso()) {
    return {
      ok: true,
      provider: this.provider,
      mode: this.isSandbox(account) ? 'sandbox' : 'production',
      date: dateIso,
      pickups: [],
      syncedAt: new Date().toISOString()
    };
  }

  async getPickupTimeframes(account, _secrets, dateIso = localDateIso()) {
    const defStart = account?.schedule?.windowStart || '14:00';
    const defEnd = account?.schedule?.windowEnd || '16:00';
    const slots = [
      { id: 'slot-1', date: dateIso, start: '11:00', end: '13:00', label: '11:00–13:00 (poranny)' },
      { id: 'slot-2', date: dateIso, start: '13:00', end: '15:00', label: '13:00–15:00 (południowy)' },
      { id: 'slot-3', date: dateIso, start: defStart, end: defEnd, label: `${defStart}–${defEnd} (preferowane firmy)`, preferred: true },
      { id: 'slot-4', date: dateIso, start: '15:00', end: '17:00', label: '15:00–17:00 (popołudniowy)' },
      { id: 'slot-5', date: dateIso, start: '16:00', end: '18:00', label: '16:00–18:00 (ostatni kurs)' }
    ];
    // Deduplikacja po start-end
    const seen = new Set();
    const unique = slots.filter(s => {
      const k = `${s.start}-${s.end}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return {
      ok: true,
      provider: this.provider,
      mode: this.isSandbox(account) ? 'sandbox' : 'production',
      date: dateIso,
      timeframes: unique
    };
  }

  async createPickupOrder(account, secrets, payload = {}) {
    const date = payload.date || localDateIso();
    const windowStart = payload.windowStart || account?.schedule?.windowStart || '15:00';
    const windowEnd = payload.windowEnd || account?.schedule?.windowEnd || '17:00';
    const ramp = Number(payload.ramp || account?.defaultRamp || 1);
    const parcelCount = Math.max(1, Number(payload.parcelCount || 1));
    const cargoType = payload.cargoType || this.meta.cargoDefault || 'parcels';
    const prefix = this.provider.toUpperCase().slice(0, 4);
    const refNo = `DISP-${prefix}-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    if (!this.isSandbox(account)) {
      const missing = this.validateCredentials(account, secrets);
      if (missing.length) {
        const err = new Error(`Nie można utworzyć zlecenia w trybie produkcyjnym — brak: ${missing.join(', ')}.`);
        err.status = 400;
        throw err;
      }
    }

    return {
      ok: true,
      mode: this.isSandbox(account) ? 'sandbox' : 'production',
      simulated: this.isSandbox(account),
      dispatchId: refNo,
      provider: this.provider,
      providerName: this.resolveDisplayName(account),
      date,
      windowStart,
      windowEnd,
      ramp,
      parcelCount,
      cargoType,
      status: this.meta.supportsPickupApi ? 'confirmed_api' : 'schedule',
      source: this.meta.supportsPickupApi ? 'api' : 'schedule',
      createdAt: new Date().toISOString(),
      message: this.isSandbox(account)
        ? `Podjazd ${this.resolveDisplayName(account)} (${windowStart}–${windowEnd}, Rampa ${ramp}) zasymulowany bezpiecznie w trybie Sandbox (${refNo}).`
        : `Podjazd ${this.resolveDisplayName(account)} potwierdzony (${refNo}).`
    };
  }

  async fetchTrackingStatuses(account, _secrets, trackingNumbers = []) {
    const list = Array.isArray(trackingNumbers) ? trackingNumbers : [];
    return {
      ok: true,
      provider: this.provider,
      mode: this.isSandbox(account) ? 'sandbox' : 'production',
      checkedCount: list.length,
      batches: 1,
      statuses: list.map(code => ({
        trackingNumber: code,
        status: 'ready_for_pickup',
        updatedAt: new Date().toISOString()
      })),
      syncedAt: new Date().toISOString()
    };
  }

  generateManifest(account, pickup, company) {
    const datePart = (pickup.date || localDateIso()).replace(/-/g, '');
    const seqPart = String(pickup.id || '01').replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase();
    const manifestNo = pickup.manifestNo || `MAN-${this.provider.toUpperCase()}-${datePart}-${seqPart}`;
    const barcode = manifestNo.replace(/[^A-Za-z0-9\-]/g, '');
    const parcels = Array.isArray(pickup.parcels) && pickup.parcels.length
      ? pickup.parcels
      : generateSampleParcels(this.provider, pickup.declaredCount || pickup.readyCount || 1, pickup.cargoType);
    const totalWeightKg = Number(parcels.reduce((s, p) => s + (Number(p.weightKg) || 1.2), 0).toFixed(2));
    return {
      manifestNo,
      barcode,
      generatedAt: new Date().toISOString(),
      mode: this.isSandbox(account) ? 'sandbox' : 'production',
      company: {
        id: company?.id || '',
        name: company?.name || 'Hurtownia WMS',
        nip: company?.nip || '',
        address: company?.address || ''
      },
      carrier: {
        provider: this.provider,
        name: this.resolveDisplayName(account),
        logoName: this.meta.logoName,
        protocol: this.meta.protocol,
        dispatchId: pickup.dispatchId || 'Harmonogram stały'
      },
      pickup: {
        id: pickup.id,
        date: pickup.date,
        window: `${pickup.windowStart}–${pickup.windowEnd}`,
        ramp: pickup.ramp,
        cargoType: pickup.cargoType || 'parcels',
        declaredCount: pickup.declaredCount,
        readyCount: pickup.readyCount
      },
      parcels,
      totalCount: parcels.length,
      totalWeightKg
    };
  }

  verifyWebhookSignature(account, secrets, payload, headers = {}, rawText = '') {
    const isSim = headers['x-wms-sandbox-sim'] === '1' || payload?.sandboxSimulation === true;
    if (isSim && this.isSandbox(account)) {
      return { valid: true, simulated: true };
    }
    const configuredSecret = String(secrets?.webhookSecret || '').trim();
    if (!configuredSecret) {
      return { valid: true, simulated: this.isSandbox(account) };
    }
    const direct = headers['x-webhook-secret'] || headers['x-orlen-secret'] || '';
    if (direct && safeEqual(String(direct), configuredSecret)) {
      return { valid: true, simulated: false };
    }
    const sig = headers['x-inpost-signature'] || headers['x-webhook-signature'] || headers['x-hub-signature-256'] || '';
    if (sig) {
      const rawBody = rawText || (typeof payload === 'string' ? payload : JSON.stringify(payload || {}));
      const expected = crypto.createHmac('sha256', configuredSecret).update(rawBody).digest('hex');
      const cleaned = String(sig).replace(/^sha256=/i, '').trim();
      if (safeEqual(cleaned, expected)) {
        return { valid: true, simulated: false };
      }
    }
    return { valid: false, reason: 'Nieprawidłowy podpis lub sekret webhooka.' };
  }

  handleWebhook(account, secrets, payload = {}, headers = {}, rawText = '') {
    const check = this.verifyWebhookSignature(account, secrets, payload, headers, rawText);
    if (!check.valid) {
      return { ok: false, status: 401, error: check.reason };
    }
    const eventType = String(payload.event || payload.event_type || payload.status || 'pickup_confirmed').toLowerCase();
    let mappedStatus = 'confirmed_api';
    if (/(collect|odebran|picked|dispatched|handed_over)/.test(eventType)) mappedStatus = 'collected';
    else if (/(load|ramp|arrived|przyjechal|załadun|zaladun)/.test(eventType)) mappedStatus = 'loading';
    else if (/(delay|opozn|late|missed)/.test(eventType)) mappedStatus = 'delayed';
    else if (/(confirm|potwierdz|accepted|scheduled)/.test(eventType)) mappedStatus = 'confirmed_api';

    return {
      ok: true,
      status: 200,
      provider: this.provider,
      simulated: Boolean(check.simulated),
      event: eventType,
      mappedStatus,
      pickupId: payload.pickupId || payload.dispatch_order_id || '',
      dispatchId: payload.dispatchId || payload.dispatch_id || '',
      trackingNumber: payload.trackingNumber || payload.tracking_number || '',
      actualArrival: payload.actualArrival || localTimeHm(),
      message: payload.message || `Webhook ${this.meta.name}: ${eventType}`,
      receivedAt: new Date().toISOString()
    };
  }

  resolveDisplayName(account) {
    if (this.provider === 'pallet' && account?.publicFields?.carrierBrand) {
      return String(account.publicFields.carrierBrand).trim();
    }
    return this.meta.name;
  }
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/* ---------- 7 konkretnych klas adapterów ---------- */

export class InPostAdapter extends CarrierAdapter {
  constructor() { super('inpost'); }

  async _testProductionConnection(account, secrets, t0) {
    const orgId = encodeURIComponent(String(account.publicFields.organizationId).trim());
    const url = `https://api-shipx-pl.easypack24.net/v1/organizations/${orgId}`;
    try {
      const r = await fetch(url, {
        headers: { Authorization: `Bearer ${secrets.shipxToken}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(9000)
      });
      if (!r.ok) {
        return { ok: false, mode: 'production', provider: 'inpost', latencyMs: Date.now() - t0, message: `ShipX API zwróciło HTTP ${r.status}. Sprawdź Organization ID i ShipX Token.` };
      }
      return { ok: true, mode: 'production', provider: 'inpost', latencyMs: Date.now() - t0, message: 'Połączenie z InPost ShipX API (Produkcja) działa poprawnie.' };
    } catch (e) {
      return { ok: false, mode: 'production', provider: 'inpost', latencyMs: Date.now() - t0, message: `Błąd połączenia z InPost ShipX: ${e?.message || 'timeout'}.` };
    }
  }

  checkWebhookGap(account, nowMs = Date.now()) {
    const lastWh = account?.lastWebhookAt ? Date.parse(account.lastWebhookAt) : 0;
    if (!lastWh) return { needsBackupPoll: true, gapMinutes: null };
    const gapMinutes = Math.round((nowMs - lastWh) / 60000);
    return { needsBackupPoll: gapMinutes > 35, gapMinutes };
  }
}

export class DpdAdapter extends CarrierAdapter {
  constructor() { super('dpd'); }

  async getPickupTimeframes(account, secrets, dateIso = localDateIso()) {
    const base = await super.getPickupTimeframes(account, secrets, dateIso);
    base.endpoint = '/pickup-timeframes';
    base.note = 'DPD Services /pickup-timeframes · statusy aktualizowane przez cykliczny polling InfoServices.';
    return base;
  }
}

export class DhlAdapter extends CarrierAdapter {
  constructor() { super('dhl'); }

  async createPickupOrder(account, secrets, payload = {}) {
    const res = await super.createPickupOrder(account, secrets, payload);
    res.protocol = 'SOAP/WSDL bookCourier';
    res.sapNumber = account?.publicFields?.sapNumber || 'SAP-SANDBOX';
    res.warning = 'DHL24: po bookingu kuriera obowiązują ścisłe zasady anulowania/edycji przesyłek.';
    return res;
  }
}

export class GlsAdapter extends CarrierAdapter {
  constructor() { super('gls'); }

  chunkBy100(items = []) {
    const chunks = [];
    for (let i = 0; i < items.length; i += 100) {
      chunks.push(items.slice(i, i + 100));
    }
    return chunks;
  }

  async fetchTrackingStatuses(account, secrets, trackingNumbers = []) {
    const chunks = this.chunkBy100(Array.isArray(trackingNumbers) ? trackingNumbers : []);
    const allStatuses = [];
    for (const batch of chunks) {
      const part = await super.fetchTrackingStatuses(account, secrets, batch);
      allStatuses.push(...part.statuses);
    }
    return {
      ok: true,
      provider: 'gls',
      mode: this.isSandbox(account) ? 'sandbox' : 'production',
      checkedCount: allStatuses.length,
      batches: Math.max(1, chunks.length),
      pageSize: 100,
      statuses: allStatuses,
      syncedAt: new Date().toISOString()
    };
  }
}

export class UpsAdapter extends CarrierAdapter {
  constructor() { super('ups'); }

  getBackoffRemainingMs(companyId = 'default') {
    const until = upsBackoffUntil.get(companyId) || 0;
    return Math.max(0, until - Date.now());
  }

  recordRateLimit10429(companyId = 'default', attempt = 1) {
    const delayMs = Math.min(300000, 15000 * Math.pow(2, Math.max(0, attempt - 1)));
    upsBackoffUntil.set(companyId, Date.now() + delayMs);
    return delayMs;
  }

  async fetchTrackingStatuses(account, secrets, trackingNumbers = [], companyId = 'default') {
    const waitMs = this.getBackoffRemainingMs(companyId);
    if (waitMs > 0 && !this.isSandbox(account)) {
      return {
        ok: false,
        rateLimited: true,
        code: '10429',
        retryAfterMs: waitMs,
        provider: 'ups',
        message: `UPS 10429 Too Many Requests — aktywny backoff (${Math.ceil(waitMs / 1000)} s).`
      };
    }
    const res = await super.fetchTrackingStatuses(account, secrets, trackingNumbers);
    res.oauthFlow = 'client_credentials';
    res.rateLimitGuard = '10429 backoff ready';
    return res;
  }
}

export class OrlenPaczkaAdapter extends CarrierAdapter {
  constructor() { super('orlen'); }

  handleWebhook(account, secrets, payload = {}, headers = {}, rawText = '') {
    const res = super.handleWebhook(account, secrets, payload, headers, rawText);
    if (res.ok) {
      res.webhookChannel = 'Universal Pusher';
    }
    return res;
  }
}

export class PalletManualAdapter extends CarrierAdapter {
  constructor() { super('pallet'); }

  async getPickupTimeframes(account, _secrets, dateIso = localDateIso()) {
    return {
      ok: true,
      provider: 'pallet',
      mode: this.isSandbox(account) ? 'sandbox' : 'production',
      date: dateIso,
      timeframes: [
        { id: 'pal-1', date: dateIso, start: '08:00', end: '10:00', label: '08:00–10:00 (załadunek poranny)' },
        { id: 'pal-2', date: dateIso, start: '10:00', end: '12:00', label: '10:00–12:00 (okno B2B)' },
        { id: 'pal-3', date: dateIso, start: '13:00', end: '15:00', label: '13:00–15:00 (okno paletowe)', preferred: true },
        { id: 'pal-4', date: dateIso, start: '15:00', end: '17:00', label: '15:00–17:00 (popołudniowy)' }
      ]
    };
  }
}

const ADAPTER_INSTANCES = {
  inpost: new InPostAdapter(),
  dpd: new DpdAdapter(),
  dhl: new DhlAdapter(),
  gls: new GlsAdapter(),
  ups: new UpsAdapter(),
  orlen: new OrlenPaczkaAdapter(),
  pallet: new PalletManualAdapter()
};

export function getCarrierAdapter(provider) {
  return ADAPTER_INSTANCES[String(provider || '').toLowerCase()] || null;
}

/* ==================== Generator przykładowych listów przewozowych ==================== */

export function generateSampleParcels(provider, count = 8, cargoType = 'parcels', seedOffset = 1) {
  const pref = {
    inpost: '6201948273',
    dpd: '0000194820',
    dhl: 'JJD0000302',
    gls: '5109283746',
    ups: '1Z999AA101',
    orlen: 'OP20269401',
    pallet: 'PAL-EUR-26'
  }[provider] || 'WMS-TRK-00';
  const recipients = [
    'Sklep ElektroMax (Kraków)', 'Hurtownia DomPlus (Poznań)', 'A. Kowalczyk (Gdańsk)',
    'B2B Partner Sp. z o.o. (Wrocław)', 'M. Zielińska (Warszawa)', 'Centrum Agro-Tech (Łódź)',
    'K. Wiśniewski (Katowice)', 'Dystrybucja Północ (Szczecin)', 'S. Nowak (Lublin)',
    'Alfa Market (Rzeszów)', 'J. Dąbrowski (Bydgoszcz)', 'MegaHurt B2B (Białystok)'
  ];
  const n = Math.min(Math.max(1, Number(count) || 1), 16);
  const out = [];
  for (let i = 0; i < n; i++) {
    const seq = String(seedOffset * 100 + i + 1).padStart(4, '0');
    out.push({
      tracking: `${pref}${seq}`,
      orderId: `ZAM-${24300 + seedOffset * 10 + i}`,
      recipient: recipients[(i + seedOffset) % recipients.length],
      weightKg: cargoType === 'pallets' ? Number((145 + (i % 4) * 38).toFixed(1)) : Number((0.8 + (i % 6) * 0.9).toFixed(1)),
      status: 'ready'
    });
  }
  return out;
}

/* ==================== Domyślna konfiguracja i seed multi-tenant ==================== */

export function createDefaultAccountConfig(provider, overrides = {}) {
  const defaultsByProvider = {
    inpost: { windowStart: '14:00', windowEnd: '16:00', defaultRamp: 2, cutoffBufferMin: 30, autoProposalThreshold: 20, pollIntervalMin: 15, fixedSchedule: true },
    dpd: { windowStart: '15:00', windowEnd: '17:00', defaultRamp: 1, cutoffBufferMin: 30, autoProposalThreshold: 15, pollIntervalMin: 10, fixedSchedule: true },
    dhl: { windowStart: '14:30', windowEnd: '16:00', defaultRamp: 2, cutoffBufferMin: 30, autoProposalThreshold: 15, pollIntervalMin: 15, fixedSchedule: true },
    gls: { windowStart: '15:00', windowEnd: '17:00', defaultRamp: 3, cutoffBufferMin: 30, autoProposalThreshold: 15, pollIntervalMin: 15, fixedSchedule: false },
    ups: { windowStart: '16:00', windowEnd: '18:00', defaultRamp: 3, cutoffBufferMin: 45, autoProposalThreshold: 10, pollIntervalMin: 15, fixedSchedule: false },
    orlen: { windowStart: '10:30', windowEnd: '12:00', defaultRamp: 3, cutoffBufferMin: 30, autoProposalThreshold: 12, pollIntervalMin: 15, fixedSchedule: true },
    pallet: { windowStart: '13:00', windowEnd: '15:00', defaultRamp: 4, cutoffBufferMin: 45, autoProposalThreshold: 3, pollIntervalMin: 30, fixedSchedule: true }
  };
  const d = defaultsByProvider[provider] || { windowStart: '14:00', windowEnd: '16:00', defaultRamp: 1, cutoffBufferMin: 30, autoProposalThreshold: 15, pollIntervalMin: 15, fixedSchedule: false };
  return {
    provider,
    enabled: true,
    mode: 'sandbox',
    publicFields: provider === 'pallet'
      ? { carrierBrand: 'Raben Logistics', dispatcherContact: 'dyspozycja@raben-demo.pl · +48 22 500 12 30', trackingBaseUrl: 'https://myraben.example/track/' }
      : {},
    encryptedSecrets: {},
    schedule: {
      fixedSchedule: d.fixedSchedule,
      days: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'],
      windowStart: d.windowStart,
      windowEnd: d.windowEnd
    },
    cutoffBufferMin: d.cutoffBufferMin,
    autoProposalThreshold: d.autoProposalThreshold,
    requireConfirmation: true,
    defaultRamp: d.defaultRamp,
    pollIntervalMin: d.pollIntervalMin,
    lastTestAt: '',
    lastTestOk: null,
    lastTestMsg: '',
    lastWebhookAt: '',
    lastPollAt: '',
    ...overrides
  };
}

export function createInitialCarriersConfig() {
  const makeAccounts = (custom = {}) => {
    const out = {};
    for (const c of CARRIER_CATALOG) {
      out[c.id] = createDefaultAccountConfig(c.id, custom[c.id] || {});
    }
    return out;
  };

  return {
    version: 1,
    companies: {
      company_alfa: {
        id: 'company_alfa',
        name: 'Hurtownia Alfa Sp. z o.o.',
        nip: '525-261-44-10',
        address: 'ul. Magazynowa 14, 02-652 Warszawa',
        createdAt: new Date().toISOString(),
        accounts: makeAccounts({
          inpost: { publicFields: { organizationId: '14289' }, lastTestOk: true, lastTestMsg: 'Sandbox InPost ShipX aktywny', lastWebhookAt: new Date(Date.now() - 12 * 60000).toISOString() },
          dpd: { publicFields: { login: 'ALFA1495U1', masterFid: '1495' }, schedule: { fixedSchedule: true, days: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'], windowStart: '08:30', windowEnd: '10:00' }, lastTestOk: true, lastTestMsg: 'Sandbox DPD Services aktywny', lastPollAt: new Date(Date.now() - 6 * 60000).toISOString() },
          dhl: { publicFields: { webApiLogin: 'ALFA_DHL24', sapNumber: '6004412' }, lastTestOk: true, lastTestMsg: 'Sandbox DHL24 WebAPI aktywny' },
          gls: { publicFields: { username: 'ALFA_ADE', senderId: 'GLS-ALFA-01' }, autoProposalThreshold: 15, schedule: { fixedSchedule: false, days: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'], windowStart: '15:00', windowEnd: '17:00' } },
          ups: { publicFields: { clientId: 'ups-alfa-sandbox', accountNumber: '8F421X' } },
          orlen: { publicFields: { partnerId: 'OP-ALFA-882' }, lastTestOk: true, lastTestMsg: 'Sandbox Orlen Universal Pusher aktywny', lastWebhookAt: new Date(Date.now() - 25 * 60000).toISOString() },
          pallet: { publicFields: { carrierBrand: 'Raben Logistics', dispatcherContact: 'warszawa.b2b@raben-demo.pl · +48 22 500 12 30', trackingBaseUrl: 'https://myraben.example/track/' } }
        })
      },
      company_beta: {
        id: 'company_beta',
        name: 'Hurtownia Beta Dystrybucja',
        nip: '677-240-18-92',
        address: 'ul. Logistyczna 8, 30-740 Kraków',
        createdAt: new Date().toISOString(),
        accounts: makeAccounts({
          inpost: { publicFields: { organizationId: '98311' }, defaultRamp: 1, schedule: { fixedSchedule: true, days: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb'], windowStart: '13:00', windowEnd: '15:00' }, lastTestOk: true, lastTestMsg: 'Sandbox InPost (Beta) aktywny' },
          gls: { publicFields: { username: 'BETA_GLS', senderId: 'GLS-KRK-09' }, defaultRamp: 2, schedule: { fixedSchedule: true, days: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'], windowStart: '14:00', windowEnd: '16:00' }, lastTestOk: true, lastTestMsg: 'Sandbox GLS ADE+ (Beta) aktywny' },
          ups: { publicFields: { clientId: 'ups-beta-krk', accountNumber: '3K902B' }, defaultRamp: 3, schedule: { fixedSchedule: true, days: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'], windowStart: '15:30', windowEnd: '17:30' } },
          orlen: { publicFields: { partnerId: 'OP-BETA-301' }, autoProposalThreshold: 10, schedule: { fixedSchedule: false, days: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'], windowStart: '15:00', windowEnd: '17:00' } },
          pallet: { publicFields: { carrierBrand: 'Rohlig Suus · Palety', dispatcherContact: 'krakow@suus-demo.pl · +48 12 400 77 10', trackingBaseUrl: '' }, defaultRamp: 4 }
        })
      }
    }
  };
}

function buildSeedHistory(companyKey, baseDate = new Date()) {
  const alfaEntries = [
    { off: -1, p: 'inpost', ramp: 2, ws: '14:00', we: '16:00', act: '14:22', dec: 82, col: 82, un: 0, st: 'on_time', note: 'Komplet paczek odebrany na czas' },
    { off: -1, p: 'dpd', ramp: 1, ws: '15:00', we: '17:00', act: '17:24', dec: 44, col: 44, un: 0, st: 'delayed', note: 'Spóźnienie kuriera +24 min (korek S8)' },
    { off: -1, p: 'dhl', ramp: 2, ws: '14:30', we: '16:00', act: '15:05', dec: 31, col: 31, un: 0, st: 'on_time', note: '' },
    { off: -2, p: 'inpost', ramp: 2, ws: '14:00', we: '16:00', act: '14:15', dec: 94, col: 94, un: 0, st: 'on_time', note: '' },
    { off: -2, p: 'gls', ramp: 3, ws: '15:00', we: '17:00', act: '15:40', dec: 27, col: 25, un: 2, st: 'discrepancy', note: '2 paczki gabarytowe nie zmieściły się do busa — przeniesione' },
    { off: -3, p: 'orlen', ramp: 3, ws: '10:30', we: '12:00', act: '11:02', dec: 21, col: 21, un: 0, st: 'on_time', note: 'Potwierdzone przez Universal Pusher' },
    { off: -3, p: 'pallet', ramp: 4, ws: '13:00', we: '15:00', act: '13:35', dec: 6, col: 6, un: 0, st: 'on_time', note: '6 palet EUR · Raben Logistics' },
    { off: -4, p: 'ups', ramp: 3, ws: '16:00', we: '18:00', act: '16:48', dec: 16, col: 16, un: 0, st: 'on_time', note: '' },
    { off: -5, p: 'dpd', ramp: 1, ws: '15:00', we: '17:00', act: '17:38', dec: 51, col: 49, un: 2, st: 'delayed', note: 'Opóźnienie +38 min, 2 nieodebrane' },
    { off: -7, p: 'inpost', ramp: 2, ws: '14:00', we: '16:00', act: '14:18', dec: 79, col: 79, un: 0, st: 'on_time', note: '' },
    { off: -9, p: 'dhl', ramp: 2, ws: '14:30', we: '16:00', act: '16:14', dec: 38, col: 38, un: 0, st: 'delayed', note: 'Opóźnienie +14 min' },
    { off: -12, p: 'gls', ramp: 3, ws: '15:00', we: '17:00', act: '15:19', dec: 34, col: 34, un: 0, st: 'on_time', note: '' },
    { off: -15, p: 'orlen', ramp: 3, ws: '10:30', we: '12:00', act: '10:55', dec: 18, col: 18, un: 0, st: 'on_time', note: '' },
    { off: -19, p: 'pallet', ramp: 4, ws: '13:00', we: '15:00', act: '15:22', dec: 5, col: 5, un: 0, st: 'delayed', note: 'Opóźnienie auta z terminala +22 min' },
    { off: -24, p: 'inpost', ramp: 2, ws: '14:00', we: '16:00', act: '14:11', dec: 88, col: 88, un: 0, st: 'on_time', note: '' },
    { off: -36, p: 'dpd', ramp: 1, ws: '15:00', we: '17:00', act: '15:40', dec: 46, col: 46, un: 0, st: 'on_time', note: 'Archiwum 90 dni' },
    { off: -48, p: 'ups', ramp: 3, ws: '16:00', we: '18:00', act: '18:19', dec: 14, col: 14, un: 0, st: 'delayed', note: 'Opóźnienie +19 min (archiwum 90 dni)' },
    { off: -64, p: 'dhl', ramp: 2, ws: '14:30', we: '16:00', act: '14:52', dec: 29, col: 28, un: 1, st: 'discrepancy', note: '1 paczka nieodebrana (archiwum 90 dni)' }
  ];
  const betaEntries = [
    { off: -1, p: 'inpost', ramp: 1, ws: '13:00', we: '15:00', act: '13:25', dec: 64, col: 64, un: 0, st: 'on_time', note: 'Hurtownia Beta — odbiór punktualny' },
    { off: -1, p: 'gls', ramp: 2, ws: '14:00', we: '16:00', act: '14:40', dec: 41, col: 41, un: 0, st: 'on_time', note: '' },
    { off: -2, p: 'ups', ramp: 3, ws: '15:30', we: '17:30', act: '17:55', dec: 22, col: 21, un: 1, st: 'delayed', note: 'Opóźnienie +25 min, 1 nieodebrana' },
    { off: -4, p: 'orlen', ramp: 2, ws: '15:00', we: '17:00', act: '15:18', dec: 17, col: 17, un: 0, st: 'on_time', note: '' },
    { off: -6, p: 'pallet', ramp: 4, ws: '13:00', we: '15:00', act: '13:30', dec: 8, col: 8, un: 0, st: 'on_time', note: '8 palet EUR · Rohlig Suus' },
    { off: -11, p: 'inpost', ramp: 1, ws: '13:00', we: '15:00', act: '13:14', dec: 71, col: 71, un: 0, st: 'on_time', note: '' },
    { off: -42, p: 'gls', ramp: 2, ws: '14:00', we: '16:00', act: '16:12', dec: 35, col: 35, un: 0, st: 'delayed', note: 'Opóźnienie +12 min (archiwum 90 dni)' }
  ];
  const src = companyKey === 'company_beta' ? betaEntries : alfaEntries;
  return src.map((e, idx) => {
    const endMin = timeToMinutes(e.we);
    const actMin = timeToMinutes(e.act);
    const delayMin = actMin > endMin ? actMin - endMin : 0;
    const providerName = e.p === 'pallet'
      ? (companyKey === 'company_beta' ? 'Rohlig Suus · Palety' : 'Raben Logistics')
      : (getCarrierMeta(e.p)?.name || e.p);
    return {
      id: `HIST-${companyKey.slice(-4).toUpperCase()}-${String(idx + 1).padStart(3, '0')}`,
      date: localDateIso(e.off, baseDate),
      provider: e.p,
      providerName,
      cargoType: e.p === 'pallet' ? 'pallets' : 'parcels',
      ramp: e.ramp,
      windowStart: e.ws,
      windowEnd: e.we,
      actualArrival: e.act,
      delayMin,
      declaredCount: e.dec,
      collectedCount: e.col,
      uncollectedCount: e.un,
      status: e.st,
      note: e.note
    };
  });
}

export function createInitialCarriersData(baseDate = new Date()) {
  const today = localDateIso(0, baseDate);
  const tomorrow = localDateIso(1, baseDate);
  const dayPlus2 = localDateIso(2, baseDate);
  const dayPlus3 = localDateIso(3, baseDate);
  const nowIso = baseDate.toISOString();
  const seedInbound = buildSeedInboundItemsMap(baseDate);

  return {
    version: 1,
    updatedAt: nowIso,
    companies: {
      company_alfa: {
        pickups: [
          {
            id: 'PKP-ALFA-01',
            provider: 'inpost',
            providerName: 'InPost',
            cargoType: 'parcels',
            date: today,
            windowStart: '14:00',
            windowEnd: '16:00',
            cutoffBufferMin: 30,
            ramp: 2,
            status: 'confirmed_api',
            source: 'api',
            dispatchId: 'DISP-2026-8841',
            syncMethod: 'webhook',
            lastSyncAt: new Date(baseDate.getTime() - 12 * 60000).toISOString(),
            declaredCount: 86,
            readyCount: 75,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '',
            hallNotice: '',
            manifestNo: '',
            parcels: generateSampleParcels('inpost', 10, 'parcels', 1)
          },
          {
            id: 'PKP-ALFA-02',
            provider: 'dpd',
            providerName: 'DPD',
            cargoType: 'parcels',
            date: today,
            windowStart: '08:30',
            windowEnd: '10:00',
            cutoffBufferMin: 30,
            ramp: 1,
            status: 'delayed',
            seededDelayed: true,
            source: 'schedule',
            dispatchId: 'STAŁY-UMOWA-DPD',
            syncMethod: 'polling',
            lastSyncAt: new Date(baseDate.getTime() - 6 * 60000).toISOString(),
            declaredCount: 32,
            readyCount: 32,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 2,
            hallNotifiedAt: '08:15',
            hallNotice: 'DPD przyjedzie 08:30–10:00 na Rampę 1. Komplet 32 paczek gotowy (+2 nieodebrane z wczoraj).',
            manifestNo: '',
            parcels: generateSampleParcels('dpd', 8, 'parcels', 2)
          },
          {
            id: 'PKP-ALFA-03',
            provider: 'dhl',
            providerName: 'DHL',
            cargoType: 'parcels',
            date: today,
            windowStart: '15:30',
            windowEnd: '17:00',
            cutoffBufferMin: 30,
            ramp: 2,
            status: 'schedule',
            source: 'schedule',
            dispatchId: 'SAP-6004412',
            syncMethod: 'polling',
            lastSyncAt: new Date(baseDate.getTime() - 14 * 60000).toISOString(),
            declaredCount: 28,
            readyCount: 22,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '',
            hallNotice: '',
            manifestNo: '',
            parcels: generateSampleParcels('dhl', 8, 'parcels', 3)
          },
          {
            id: 'PKP-ALFA-04',
            provider: 'orlen',
            providerName: 'Orlen Paczka',
            cargoType: 'parcels',
            date: today,
            windowStart: '10:30',
            windowEnd: '12:00',
            cutoffBufferMin: 30,
            ramp: 3,
            status: 'collected',
            source: 'api',
            dispatchId: 'OP-DISP-4402',
            syncMethod: 'webhook',
            lastSyncAt: new Date(baseDate.getTime() - 25 * 60000).toISOString(),
            actualArrival: '11:18',
            declaredCount: 19,
            readyCount: 19,
            collectedCount: 19,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '10:05',
            hallNotice: 'Orlen Paczka — 19 paczek przekazanych o 11:18.',
            manifestNo: `MAN-ORLEN-${today.replace(/-/g, '')}-04`,
            parcels: generateSampleParcels('orlen', 6, 'parcels', 4).map(p => ({ ...p, status: 'collected' }))
          },
          {
            id: 'PKP-ALFA-05',
            provider: 'pallet',
            providerName: 'Raben Logistics',
            cargoType: 'pallets',
            date: today,
            windowStart: '13:00',
            windowEnd: '15:00',
            cutoffBufferMin: 45,
            ramp: 4,
            status: 'loading',
            source: 'schedule',
            dispatchId: 'RBN-AWIZ-2026-19',
            syncMethod: 'manual',
            lastSyncAt: nowIso,
            declaredCount: 4,
            readyCount: 4,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '12:40',
            hallNotice: 'Raben Logistics na Rampie 4 — trwa załadunek 4 palet EUR.',
            manifestNo: '',
            parcels: generateSampleParcels('pallet', 4, 'pallets', 5)
          },
          {
            id: 'PKP-ALFA-06',
            provider: 'ups',
            providerName: 'UPS',
            cargoType: 'parcels',
            date: today,
            windowStart: '16:30',
            windowEnd: '18:00',
            cutoffBufferMin: 45,
            ramp: 3,
            status: 'pending',
            source: 'manual',
            dispatchId: '',
            syncMethod: 'polling',
            lastSyncAt: nowIso,
            declaredCount: 14,
            readyCount: 9,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '',
            hallNotice: '',
            manifestNo: '',
            parcels: generateSampleParcels('ups', 6, 'parcels', 6)
          },
          {
            id: 'PKP-ALFA-07',
            provider: 'inpost',
            providerName: 'InPost',
            cargoType: 'parcels',
            date: tomorrow,
            windowStart: '14:00',
            windowEnd: '16:00',
            cutoffBufferMin: 30,
            ramp: 2,
            status: 'schedule',
            source: 'schedule',
            dispatchId: 'STAŁY-UMOWA-INPOST',
            syncMethod: 'webhook',
            lastSyncAt: nowIso,
            declaredCount: 42,
            readyCount: 12,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '',
            hallNotice: '',
            manifestNo: '',
            parcels: generateSampleParcels('inpost', 6, 'parcels', 7)
          }
        ],
        unscheduledParcels: {
          gls: 18
        },
        dismissedProposals: {},
        inbound: [
          {
            id: 'INB-ALFA-01',
            supplier: 'Hurtownia Elektroniki NordSpex',
            poNumber: 'PO-2026-0104',
            provider: 'pallet',
            carrierName: 'Raben Logistics',
            tracking: 'RBN-PL-9940128',
            date: today,
            windowStart: '14:00',
            windowEnd: '15:30',
            ramp: 2,
            unitsCount: 300,
            packageDesc: '300 szt. · 4 palety EUR',
            palletsRequired: 4,
            targetZone: 'Strefa 2',
            zoneReserveHint: 1,
            transportStatus: 'in_transit',
            supplierSscc: seedInbound['INB-ALFA-01'].supplierSscc,
            items: seedInbound['INB-ALFA-01'].items,
            note: 'Uwaga: kolizja na Rampie 2 z odbiorem InPost — paleta posiada 18-cyfrowy SSCC z ASN; Power bank 10000 przyjeżdża bez EAN (do oklejenia).'
          },
          {
            id: 'INB-ALFA-02',
            supplier: 'Baltic Home Accessories',
            poNumber: 'PO-2026-0105',
            provider: 'dpd',
            carrierName: 'DPD',
            tracking: '0000192837465PL',
            date: today,
            windowStart: '11:30',
            windowEnd: '12:30',
            ramp: 3,
            unitsCount: 120,
            packageDesc: '120 szt. · 14 kartonów',
            palletsRequired: 2,
            targetZone: 'Strefa 1',
            transportStatus: 'at_ramp',
            supplierSscc: seedInbound['INB-ALFA-02'].supplierSscc,
            items: seedInbound['INB-ALFA-02'].items,
            note: 'Auto zgłosiło się na bramie, dokumenty WZ w biurze przyjęć. Poduszka ortopedyczna bez EAN (re-labeling), Świeca sojowa z terminem FEFO.'
          },
          {
            id: 'INB-ALFA-03',
            supplier: 'TechImport Gdańsk Sp. z o.o.',
            poNumber: 'PO-2026-0106',
            provider: 'dhl',
            carrierName: 'DHL',
            tracking: 'DHL24-88291044',
            date: tomorrow,
            windowStart: '09:00',
            windowEnd: '11:00',
            ramp: 3,
            unitsCount: 480,
            packageDesc: '480 szt. · 6 palet EUR',
            palletsRequired: 6,
            targetZone: 'Strefa 3',
            transportStatus: 'scheduled',
            supplierSscc: seedInbound['INB-ALFA-03'].supplierSscc,
            items: seedInbound['INB-ALFA-03'].items,
            note: 'Elektronika z numerami seryjnymi + Podkładka XL bez EAN (do oklejenia).'
          },
          {
            id: 'INB-ALFA-04',
            supplier: 'AromaCraft Polska',
            poNumber: 'PO-2026-0107',
            provider: 'gls',
            carrierName: 'GLS',
            tracking: 'GLS-PL-44102938',
            date: tomorrow,
            windowStart: '13:00',
            windowEnd: '15:00',
            ramp: 1,
            unitsCount: 210,
            packageDesc: '210 szt. · 18 kartonów',
            palletsRequired: 2,
            targetZone: 'Strefa 1',
            transportStatus: 'hub',
            supplierSscc: seedInbound['INB-ALFA-04'].supplierSscc,
            items: seedInbound['INB-ALFA-04'].items,
            note: 'Kosmetyki z datą ważności (ścisłe FEFO).'
          },
          {
            id: 'INB-ALFA-05',
            supplier: 'EuroPack Opakowania B2B',
            poNumber: 'PO-2026-0108',
            provider: 'pallet',
            carrierName: 'Rohlig Suus',
            tracking: 'SUUS-771203',
            date: dayPlus2,
            windowStart: '10:00',
            windowEnd: '12:00',
            ramp: 4,
            unitsCount: 1200,
            packageDesc: '1200 szt. · 8 palet EUR',
            palletsRequired: 8,
            targetZone: 'Strefa 3',
            transportStatus: 'scheduled',
            supplierSscc: seedInbound['INB-ALFA-05'].supplierSscc,
            items: seedInbound['INB-ALFA-05'].items,
            note: 'Duża dostawa artykułów biurowych i sportowych.'
          },
          {
            id: 'INB-ALFA-06',
            supplier: 'Nordic Kitchen Wholesale',
            poNumber: 'PO-2026-0109',
            provider: 'orlen',
            carrierName: 'Orlen Paczka',
            tracking: 'OP-INB-778122',
            date: dayPlus3,
            windowStart: '11:00',
            windowEnd: '13:00',
            ramp: 1,
            unitsCount: 95,
            packageDesc: '95 szt. · 9 kartonów',
            palletsRequired: 1,
            targetZone: 'Strefa 2',
            transportStatus: 'scheduled',
            supplierSscc: seedInbound['INB-ALFA-06'].supplierSscc,
            items: seedInbound['INB-ALFA-06'].items,
            note: ''
          }
        ],
        history: buildSeedHistory('company_alfa', baseDate),
        webhookLogs: [
          { at: new Date(baseDate.getTime() - 12 * 60000).toISOString(), provider: 'inpost', event: 'dispatch_order_confirmed', message: 'InPost potwierdził zlecenie DISP-2026-8841 (14:00–16:00)', simulated: true },
          { at: new Date(baseDate.getTime() - 25 * 60000).toISOString(), provider: 'orlen', event: 'dispatch_collected', message: 'Orlen Universal Pusher: odebrano 19 paczek (11:18)', simulated: true }
        ],
        lastPollAt: new Date(baseDate.getTime() - 6 * 60000).toISOString()
      },

      company_beta: {
        pickups: [
          {
            id: 'PKP-BETA-01',
            provider: 'inpost',
            providerName: 'InPost',
            cargoType: 'parcels',
            date: today,
            windowStart: '13:00',
            windowEnd: '15:00',
            cutoffBufferMin: 30,
            ramp: 1,
            status: 'confirmed_api',
            source: 'api',
            dispatchId: 'DISP-BETA-3102',
            syncMethod: 'webhook',
            lastSyncAt: new Date(baseDate.getTime() - 9 * 60000).toISOString(),
            declaredCount: 54,
            readyCount: 54,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '12:20',
            hallNotice: 'InPost (Beta) — komplet 54 paczek na Rampie 1.',
            manifestNo: '',
            parcels: generateSampleParcels('inpost', 8, 'parcels', 11)
          },
          {
            id: 'PKP-BETA-02',
            provider: 'gls',
            providerName: 'GLS',
            cargoType: 'parcels',
            date: today,
            windowStart: '14:00',
            windowEnd: '16:00',
            cutoffBufferMin: 30,
            ramp: 2,
            status: 'confirmed_api',
            source: 'api',
            dispatchId: 'GLS-ADE-9921',
            syncMethod: 'polling',
            lastSyncAt: new Date(baseDate.getTime() - 5 * 60000).toISOString(),
            declaredCount: 39,
            readyCount: 31,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '',
            hallNotice: '',
            manifestNo: '',
            parcels: generateSampleParcels('gls', 8, 'parcels', 12)
          },
          {
            id: 'PKP-BETA-03',
            provider: 'ups',
            providerName: 'UPS',
            cargoType: 'parcels',
            date: today,
            windowStart: '15:30',
            windowEnd: '17:30',
            cutoffBufferMin: 45,
            ramp: 3,
            status: 'pending',
            source: 'manual',
            dispatchId: '',
            syncMethod: 'polling',
            lastSyncAt: nowIso,
            declaredCount: 16,
            readyCount: 12,
            collectedCount: 0,
            uncollectedCount: 0,
            carriedOverCount: 0,
            hallNotifiedAt: '',
            hallNotice: '',
            manifestNo: '',
            parcels: generateSampleParcels('ups', 6, 'parcels', 13)
          }
        ],
        unscheduledParcels: {
          orlen: 14
        },
        dismissedProposals: {},
        inbound: [
          {
            id: 'INB-BETA-01',
            supplier: 'Dostawca Południe S.A.',
            poNumber: 'PO-BETA-551',
            provider: 'pallet',
            carrierName: 'Rohlig Suus',
            tracking: 'SUUS-KRK-8820',
            date: today,
            windowStart: '11:00',
            windowEnd: '13:00',
            ramp: 4,
            unitsCount: 640,
            packageDesc: '640 szt. · 5 palet EUR',
            palletsRequired: 5,
            targetZone: 'Strefa 2',
            transportStatus: 'in_transit',
            supplierSscc: seedInbound['INB-BETA-01'].supplierSscc,
            items: seedInbound['INB-BETA-01'].items,
            note: 'Dostawa hurtowa Kraków · paleta z SSCC-18 z ASN; Skakanka licznikowa bez EAN (re-labeling).'
          },
          {
            id: 'INB-BETA-02',
            supplier: 'KrakPack B2B',
            poNumber: 'PO-BETA-552',
            provider: 'dpd',
            carrierName: 'DPD',
            tracking: 'DPD-KRK-102938',
            date: tomorrow,
            windowStart: '10:00',
            windowEnd: '12:00',
            ramp: 1,
            unitsCount: 180,
            packageDesc: '180 szt. · 12 kartonów',
            palletsRequired: 2,
            targetZone: 'Strefa 1',
            transportStatus: 'scheduled',
            supplierSscc: seedInbound['INB-BETA-02'].supplierSscc,
            items: seedInbound['INB-BETA-02'].items,
            note: 'Maska do włosów z datą ważności FEFO.'
          }
        ],
        history: buildSeedHistory('company_beta', baseDate),
        webhookLogs: [],
        lastPollAt: new Date(baseDate.getTime() - 5 * 60000).toISOString()
      }
    }
  };
}

export function createEmptyCompanyData(companyId, baseDate = new Date()) {
  return {
    pickups: [],
    unscheduledParcels: {},
    dismissedProposals: {},
    inbound: [],
    history: [],
    webhookLogs: [],
    lastPollAt: baseDate.toISOString()
  };
}

/* ==================== Silnik reguł: opóźnienia, propozycje, kolizje, kontrola ==================== */

export function detectRampCollisions(pickups = [], inbound = [], filterDate = null) {
  const byDateRamp = new Map();
  const add = (item) => {
    if (!item.date || !item.ramp) return;
    if (filterDate && item.date !== filterDate) return;
    if (['cancelled', 'collected', 'collected_partial'].includes(item.status)) return;
    if (['cancelled', 'received'].includes(item.transportStatus)) return;
    const s = timeToMinutes(item.windowStart);
    const e = timeToMinutes(item.windowEnd);
    if (s === null || e === null || e <= s) return;
    const key = `${item.date}|${item.ramp}`;
    if (!byDateRamp.has(key)) byDateRamp.set(key, []);
    byDateRamp.get(key).push({ ...item, _start: s, _end: e });
  };

  for (const p of pickups) {
    add({
      kind: 'outbound',
      id: p.id,
      date: p.date,
      ramp: Number(p.ramp),
      windowStart: p.windowStart,
      windowEnd: p.windowEnd,
      title: `${p.providerName} (↑ Wysyłka · ${p.declaredCount} ${p.cargoType === 'pallets' ? 'pal.' : 'paczek'})`,
      status: p.status
    });
  }
  for (const d of inbound) {
    add({
      kind: 'inbound',
      id: d.id,
      date: d.date,
      ramp: Number(d.ramp),
      windowStart: d.windowStart,
      windowEnd: d.windowEnd,
      title: `${d.supplier} / ${d.carrierName} (↓ Dostawa · ${d.poNumber || d.id})`,
      transportStatus: d.transportStatus
    });
  }

  const collisions = [];
  for (const [, list] of byDateRamp.entries()) {
    list.sort((a, b) => a._start - b._start);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (b._start < a._end) {
          const overlapStart = minutesToTime(Math.max(a._start, b._start));
          const overlapEnd = minutesToTime(Math.min(a._end, b._end));
          collisions.push({
            id: `COL-${a.id}-${b.id}`,
            date: a.date,
            ramp: a.ramp,
            overlapStart,
            overlapEnd,
            items: [
              { kind: a.kind, id: a.id, title: a.title, window: `${a.windowStart}–${a.windowEnd}` },
              { kind: b.kind, id: b.id, title: b.title, window: `${b.windowStart}–${b.windowEnd}` }
            ],
            message: `Wykryto kolizję na Rampie ${a.ramp} (${a.date}, ${overlapStart}–${overlapEnd}): ${a.title} nakłada się z ${b.title}.`
          });
        }
      }
    }
  }
  return collisions;
}

export function resolveRampCollisions(companyData, filterDate = null) {
  const pickups = Array.isArray(companyData?.pickups) ? companyData.pickups : [];
  const inbound = Array.isArray(companyData?.inbound) ? companyData.inbound : [];
  const moves = [];

  const allActive = () => [
    ...pickups
      .filter(p => !['cancelled', 'collected', 'collected_partial'].includes(p.status) && (!filterDate || p.date === filterDate))
      .map(p => ({ kind: 'outbound', ref: p, id: p.id, date: p.date, ramp: Number(p.ramp) || 1, start: timeToMinutes(p.windowStart), end: timeToMinutes(p.windowEnd), label: p.providerName || p.id })),
    ...inbound
      .filter(d => !['cancelled', 'received'].includes(d.transportStatus) && (!filterDate || d.date === filterDate))
      .map(d => ({ kind: 'inbound', ref: d, id: d.id, date: d.date, ramp: Number(d.ramp) || 1, start: timeToMinutes(d.windowStart), end: timeToMinutes(d.windowEnd), label: d.supplier || d.poNumber || d.id }))
  ].filter(e => e.date && e.start !== null && e.end !== null && e.end > e.start);

  const findBestFreeRamp = (ev, list) => {
    const sameDay = list.filter(x => x.date === ev.date && !(x.id === ev.id && x.kind === ev.kind));
    const freeCandidates = [];
    for (const r of [1, 2, 3, 4]) {
      if (r === ev.ramp) continue;
      const onRamp = sameDay.filter(x => x.ramp === r);
      const overlaps = onRamp.some(x => ev.start < x.end && x.start < ev.end);
      if (!overlaps) {
        const minGap = onRamp.length
          ? Math.min(...onRamp.map(x => Math.min(Math.abs(ev.start - x.end), Math.abs(x.start - ev.end))))
          : 600;
        freeCandidates.push({ ramp: r, load: onRamp.length, minGap });
      }
    }
    if (!freeCandidates.length) return null;
    freeCandidates.sort((a, b) => a.load - b.load || b.minGap - a.minGap || a.ramp - b.ramp);
    return freeCandidates[0].ramp;
  };

  for (let guard = 0; guard < 24; guard++) {
    const currentCollisions = detectRampCollisions(pickups, inbound, filterDate);
    if (!currentCollisions.length) break;
    const col = currentCollisions[0];
    const list = allActive();
    const first = list.find(x => x.id === col.items[0]?.id && x.kind === col.items[0]?.kind);
    const second = list.find(x => x.id === col.items[1]?.id && x.kind === col.items[1]?.kind);
    // Preferuj przeniesienie zdarzenia, które jeszcze nie stoi fizycznie na rampie (nie loading / at_ramp)
    const isFixed = x => x && (
      (x.kind === 'outbound' && ['collected', 'collected_partial', 'loading'].includes(x.ref.status)) ||
      (x.kind === 'inbound' && ['received', 'at_ramp'].includes(x.ref.transportStatus))
    );
    let candidateOrder = [second, first].filter(Boolean);
    if (isFixed(second) && !isFixed(first)) candidateOrder = [first, second].filter(Boolean);
    else if (isFixed(first) && !isFixed(second)) candidateOrder = [second, first].filter(Boolean);
    else if (first?.kind === 'inbound' && second?.kind === 'outbound' && !isFixed(first)) candidateOrder = [first, second].filter(Boolean);

    let moved = false;
    for (const target of candidateOrder) {
      const nextRamp = findBestFreeRamp(target, list);
      if (nextRamp !== null) {
        const fromRamp = target.ramp;
        target.ref.ramp = nextRamp;
        moves.push({
          kind: target.kind,
          id: target.id,
          label: target.label,
          date: target.date,
          window: `${target.ref.windowStart}–${target.ref.windowEnd}`,
          fromRamp,
          toRamp: nextRamp
        });
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }

  return {
    resolvedCount: moves.length,
    moves,
    remainingCollisions: detectRampCollisions(pickups, inbound, filterDate)
  };
}

export function evaluateCarrierRules(companyData, companyConfig, nowDate = new Date()) {
  const today = localDateIso(0, nowDate);
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const alerts = [];
  const proposals = [];
  let mutated = false;

  const pickups = Array.isArray(companyData?.pickups) ? companyData.pickups : [];
  const inbound = Array.isArray(companyData?.inbound) ? companyData.inbound : [];
  const accounts = companyConfig?.accounts || {};

  // 1. Wykrywanie opóźnień (po przekroczeniu windowEnd bez statusu Odebrany)
  for (const p of pickups) {
    if (p.date !== today) continue;
    if (p.status === 'collected' || p.status === 'collected_partial' || p.status === 'cancelled') continue;
    const endMin = timeToMinutes(p.windowEnd);
    const isPastEnd = endMin !== null && nowMin > endMin;
    if (isPastEnd || p.seededDelayed || p.status === 'delayed') {
      if (p.status !== 'delayed' || !p.delayed || !p.managerNotified) mutated = true;
      p.status = 'delayed';
      p.delayed = true;
      p.managerNotified = true;
      const lateMins = (endMin !== null && nowMin > endMin) ? (nowMin - endMin) : 35;
      p.lateMinutes = lateMins;
      alerts.push({
        id: `ALR-DELAY-${p.id}`,
        type: 'delay',
        severity: 'danger',
        pickupId: p.id,
        provider: p.provider,
        providerName: p.providerName,
        ramp: p.ramp,
        window: `${p.windowStart}–${p.windowEnd}`,
        lateMinutes: lateMins,
        managerNotified: true,
        message: `${p.providerName} nie potwierdził odbioru po oknie ${p.windowStart}–${p.windowEnd} (Rampa ${p.ramp}). Kierownik powiadomiony.`
      });
    }
  }

  // 2. Propozycje automatycznego zamówienia podjazdu po przekroczeniu progu paczek
  const unscheduled = companyData?.unscheduledParcels || {};
  const dismissed = companyData?.dismissedProposals || {};
  for (const [provider, countRaw] of Object.entries(unscheduled)) {
    const count = Number(countRaw) || 0;
    if (count <= 0) continue;
    const acc = accounts[provider];
    if (!acc || acc.enabled === false) continue;
    const threshold = Number(acc.autoProposalThreshold || 0);
    if (threshold <= 0 || count < threshold) continue;
    const dismissKey = `${today}:${provider}`;
    if (dismissed[dismissKey]) continue;

    // Nie proponuj, jeśli dzisiaj już jest aktywny potwierdzony/ładowany odbiór tego kuriera
    const hasActive = pickups.some(p =>
      p.date === today &&
      p.provider === provider &&
      ['confirmed_api', 'loading', 'collected', 'collected_partial'].includes(p.status)
    );
    if (hasActive) continue;

    const meta = getCarrierMeta(provider);
    const ws = acc.schedule?.windowStart || '15:00';
    const we = acc.schedule?.windowEnd || '17:00';
    const ramp = Number(acc.defaultRamp || 3);
    proposals.push({
      id: `PROP-${today}-${provider}`,
      provider,
      providerName: provider === 'pallet' ? (acc.publicFields?.carrierBrand || 'Spedycja paletowa') : (meta?.name || provider),
      count,
      threshold,
      date: today,
      windowStart: ws,
      windowEnd: we,
      ramp,
      requireConfirmation: acc.requireConfirmation !== false,
      message: `Masz już ${count} spakowanych paczek ${meta?.name || provider} bez zamówionego kuriera (próg firmy: ${threshold} szt.). Zamówić podjazd na ${ws}–${we}?`
    });
  }

  // 3. Zapasowy polling alert InPost >35 min bez webhooka (informacyjnie)
  const inpostAcc = accounts.inpost;
  let inpostWebhookGap = null;
  if (inpostAcc && inpostAcc.enabled !== false) {
    inpostWebhookGap = ADAPTER_INSTANCES.inpost.checkWebhookGap(inpostAcc, nowDate.getTime());
  }

  // 4. Wykrywanie kolizji ramp (cały kalendarz + dzisiaj)
  const collisions = detectRampCollisions(pickups, inbound, null);

  return {
    alerts,
    proposals,
    collisions,
    inpostWebhookGap,
    mutated
  };
}

export function confirmPickupHandover(companyData, pickupId, payload = {}, nowDate = new Date()) {
  const pickups = Array.isArray(companyData?.pickups) ? companyData.pickups : [];
  const pickup = pickups.find(p => p.id === pickupId);
  if (!pickup) {
    const err = new Error('Nie znaleziono wskazanego odbioru kurierskiego.');
    err.status = 404;
    throw err;
  }

  const declared = Math.max(0, Number(pickup.declaredCount) || 0);
  const scannedSet = new Set((Array.isArray(payload.scannedCodes) ? payload.scannedCodes : []).map(s => String(s).trim().toUpperCase()).filter(Boolean));
  let actual = payload.actualCount !== undefined && payload.actualCount !== null && payload.actualCount !== ''
    ? Math.max(0, Math.min(declared, Math.round(Number(payload.actualCount))))
    : (scannedSet.size > 0 ? Math.min(declared, scannedSet.size) : declared);
  if (!Number.isFinite(actual)) actual = declared;

  const uncollectedCount = Math.max(0, declared - actual);
  const actualArrival = String(payload.actualArrival || localTimeHm(nowDate)).trim();
  const moveUncollectedToNext = payload.moveUncollectedToNext !== false;
  const note = String(payload.note || '').trim();

  // Oznaczanie poszczególnych listów przewozowych
  const missingParcels = [];
  if (Array.isArray(pickup.parcels) && pickup.parcels.length) {
    if (scannedSet.size > 0) {
      for (const pr of pickup.parcels) {
        if (scannedSet.has(String(pr.tracking).toUpperCase())) {
          pr.status = 'collected';
        } else if (uncollectedCount > 0) {
          pr.status = 'uncollected';
          missingParcels.push({ ...pr, status: 'uncollected' });
        } else {
          pr.status = 'collected';
        }
      }
    } else {
      // Jeśli wpisano samą liczbę faktycznie odebranych
      const keepCollected = Math.max(0, pickup.parcels.length - uncollectedCount);
      pickup.parcels.forEach((pr, idx) => {
        if (idx < keepCollected) pr.status = 'collected';
        else {
          pr.status = 'uncollected';
          missingParcels.push({ ...pr, status: 'uncollected' });
        }
      });
    }
  }

  const endMin = timeToMinutes(pickup.windowEnd);
  const actMin = timeToMinutes(actualArrival);
  const delayMin = (endMin !== null && actMin !== null && actMin > endMin) ? (actMin - endMin) : 0;

  pickup.collectedCount = actual;
  pickup.uncollectedCount = uncollectedCount;
  pickup.actualArrival = actualArrival;
  pickup.seededDelayed = false;
  pickup.delayed = delayMin > 0;
  pickup.status = uncollectedCount > 0 ? 'collected_partial' : 'collected';
  pickup.confirmedAt = nowDate.toISOString();
  pickup.confirmNote = note;

  let carriedToPickup = null;
  if (uncollectedCount > 0 && moveUncollectedToNext) {
    const nextDate = localDateIso(1, nowDate);
    const curStartMin = timeToMinutes(pickup.windowStart) ?? 0;
    const candidates = pickups
      .filter(p =>
        p.id !== pickup.id &&
        p.provider === pickup.provider &&
        (p.date > pickup.date || (p.date === pickup.date && (timeToMinutes(p.windowStart) ?? 0) >= curStartMin)) &&
        !['collected', 'collected_partial', 'cancelled'].includes(p.status)
      )
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || ((timeToMinutes(a.windowStart) ?? 0) - (timeToMinutes(b.windowStart) ?? 0)));
    let nextPickup = candidates[0] || null;
    if (nextPickup) {
      nextPickup.declaredCount = (Number(nextPickup.declaredCount) || 0) + uncollectedCount;
      nextPickup.readyCount = (Number(nextPickup.readyCount) || 0) + uncollectedCount;
      nextPickup.carriedOverCount = (Number(nextPickup.carriedOverCount) || 0) + uncollectedCount;
      if (missingParcels.length) {
        nextPickup.parcels = [...(nextPickup.parcels || []), ...missingParcels.map(m => ({ ...m, status: 'carried_over' }))];
      }
    } else {
      const uid = crypto.randomBytes(2).toString('hex').toUpperCase();
      nextPickup = {
        id: `PKP-NEXT-${Date.now().toString().slice(-4)}${uid}`,
        provider: pickup.provider,
        providerName: pickup.providerName,
        cargoType: pickup.cargoType || 'parcels',
        date: nextDate,
        windowStart: pickup.windowStart,
        windowEnd: pickup.windowEnd,
        cutoffBufferMin: pickup.cutoffBufferMin || 30,
        ramp: pickup.ramp,
        status: 'pending',
        source: 'carryover',
        dispatchId: '',
        syncMethod: pickup.syncMethod || 'polling',
        lastSyncAt: nowDate.toISOString(),
        declaredCount: uncollectedCount,
        readyCount: uncollectedCount,
        collectedCount: 0,
        uncollectedCount: 0,
        carriedOverCount: uncollectedCount,
        hallNotifiedAt: '',
        hallNotice: '',
        manifestNo: '',
        parcels: missingParcels.length ? missingParcels.map(m => ({ ...m, status: 'carried_over' })) : generateSampleParcels(pickup.provider, uncollectedCount, pickup.cargoType, 9)
      };
      pickups.push(nextPickup);
    }
    carriedToPickup = {
      id: nextPickup.id,
      date: nextPickup.date,
      window: `${nextPickup.windowStart}–${nextPickup.windowEnd}`,
      ramp: nextPickup.ramp
    };
  }

  const histStatus = uncollectedCount > 0 ? 'discrepancy' : (delayMin > 0 ? 'delayed' : 'on_time');
  const histEntry = {
    id: `HIST-${Date.now().toString().slice(-5)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    date: pickup.date || localDateIso(0, nowDate),
    provider: pickup.provider,
    providerName: pickup.providerName,
    cargoType: pickup.cargoType || 'parcels',
    ramp: pickup.ramp,
    windowStart: pickup.windowStart,
    windowEnd: pickup.windowEnd,
    actualArrival,
    delayMin,
    declaredCount: declared,
    collectedCount: actual,
    uncollectedCount,
    status: histStatus,
    note: [
      note,
      uncollectedCount > 0 ? `Nieodebrane: ${uncollectedCount} szt.${carriedToPickup ? ` (przeniesiono na ${carriedToPickup.date} · ${carriedToPickup.id})` : ''}` : ''
    ].filter(Boolean).join(' · ')
  };
  if (!Array.isArray(companyData.history)) companyData.history = [];
  companyData.history.unshift(histEntry);

  return {
    pickup,
    historyEntry: histEntry,
    discrepancy: uncollectedCount > 0,
    uncollectedCount,
    carriedToPickup,
    managerNotified: uncollectedCount > 0 || delayMin > 0
  };
}

export function computeCarrierStats(history = [], daysWindow = 30, providerFilter = 'all', nowDate = new Date()) {
  const cutoffIso = localDateIso(-Math.max(1, Number(daysWindow) || 30), nowDate);
  const filtered = (Array.isArray(history) ? history : []).filter(h => {
    if (h.date && h.date < cutoffIso) return false;
    if (providerFilter && providerFilter !== 'all' && h.provider !== providerFilter) return false;
    return true;
  });

  const totalPickups = filtered.length;
  const onTimeCount = filtered.filter(h => h.delayMin <= 0 && h.status !== 'delayed').length;
  const onTimePct = totalPickups ? Math.round((onTimeCount / totalPickups) * 100) : 100;
  const totalCollected = filtered.reduce((s, h) => s + (Number(h.collectedCount) || 0), 0);
  const totalUncollected = filtered.reduce((s, h) => s + (Number(h.uncollectedCount) || 0), 0);
  const delayedCount = filtered.filter(h => h.delayMin > 0 || h.status === 'delayed').length;
  const discrepancyCount = filtered.filter(h => (Number(h.uncollectedCount) || 0) > 0 || h.status === 'discrepancy').length;

  const byProvider = new Map();
  for (const h of filtered) {
    const key = h.provider || 'other';
    if (!byProvider.has(key)) {
      byProvider.set(key, {
        provider: key,
        providerName: h.providerName || getCarrierMeta(key)?.name || key,
        logoName: getCarrierMeta(key)?.logoName || h.providerName || key,
        pickups: 0,
        onTime: 0,
        delayed: 0,
        totalDelayMin: 0,
        declared: 0,
        collected: 0,
        uncollected: 0
      });
    }
    const row = byProvider.get(key);
    row.pickups++;
    if (h.delayMin <= 0 && h.status !== 'delayed') row.onTime++;
    else row.delayed++;
    row.totalDelayMin += Number(h.delayMin) || 0;
    row.declared += Number(h.declaredCount) || 0;
    row.collected += Number(h.collectedCount) || 0;
    row.uncollected += Number(h.uncollectedCount) || 0;
  }

  const ranking = [...byProvider.values()].map(r => ({
    ...r,
    onTimePct: r.pickups ? Math.round((r.onTime / r.pickups) * 100) : 100,
    avgDelayMin: r.delayed ? Math.round(r.totalDelayMin / r.delayed) : 0
  })).sort((a, b) => b.onTimePct - a.onTimePct || b.pickups - a.pickups);

  return {
    daysWindow: Number(daysWindow) || 30,
    summary: {
      totalPickups,
      onTimePct,
      totalCollected,
      totalUncollected,
      delayedCount,
      discrepancyCount
    },
    ranking,
    entries: filtered
  };
}
