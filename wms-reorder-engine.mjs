import fs from 'node:fs';
import path from 'node:path';

export const REORDER_ENGINE_VERSION = '2.15.1';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_NAMES_PL = ['Nd', 'Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob'];
const DAY_NAMES_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const DAY_FULL_PL = ['niedzielę', 'poniedziałek', 'wtorek', 'środę', 'czwartek', 'piątek', 'sobotę'];
const DAY_FULL_DE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

export const DEFAULT_SETTINGS = {
  reviewCycleDays: 14,
  reviewBufferDays: 2,
  serviceLevel: 95, // 90 -> Z=1.28, 95 -> Z=1.645, 98 -> Z=2.054
  maxCoverDaysOnHype: 45,
  overstockDays: 90,
  spikeRatioThreshold: 1.8,
  spikeMinDailyUnits: 3,
  recalcIntervalSec: 60
};

export const DEFAULT_SEASONAL_PEAKS = [
  {
    id: 'peak-childrens-day',
    name: 'Dzień Dziecka',
    nameDe: 'Kindertag',
    categories: ['Zabawki'],
    startMMDD: '05-15',
    endMMDD: '06-01',
    multiplier: 1.6,
    taperDays: 2,
    enabled: true
  },
  {
    id: 'peak-back-to-school',
    name: 'Początek roku szkolnego',
    nameDe: 'Schulanfang',
    categories: ['Biuro', 'Książki'],
    startMMDD: '08-18',
    endMMDD: '09-10',
    multiplier: 1.5,
    taperDays: 3,
    enabled: true
  },
  {
    id: 'peak-black-friday',
    name: 'Black Friday / Cyber Week',
    nameDe: 'Black Friday / Cyber Week',
    categories: ['Elektronika', 'Dom', 'Zabawki', 'Kosmetyki'],
    startMMDD: '11-15',
    endMMDD: '11-30',
    multiplier: 1.8,
    taperDays: 2,
    enabled: true
  },
  {
    id: 'peak-christmas',
    name: 'Święta Bożego Narodzenia',
    nameDe: 'Weihnachtsgeschäft',
    categories: ['Zabawki', 'Dom', 'Kosmetyki', 'Elektronika'],
    startMMDD: '12-01',
    endMMDD: '12-20',
    multiplier: 2.2,
    taperDays: 3,
    enabled: true
  }
];

/* Bazowy katalog produktów zgodny z PR w dashboard.html + 2 produkty wzorcowe (SKU-1025 LEGO Kwiatki, SKU-1026 wolnorotujący PL) */
export const DEFAULT_PRODUCTS = [
  { sku: 'SKU-1001', name: 'Dyfuzor zapachowy Vesu', cat: 'Dom', qty: 140, reserved: 4, min: 40, abc: 'A', cost: 48, price: 89, out30: 135 },
  { sku: 'SKU-1002', name: 'Lampka nocna LED', cat: 'Dom', qty: 85, reserved: 2, min: 30, abc: 'B', cost: 34, price: 69, out30: 78 },
  { sku: 'SKU-1003', name: 'Świeca sojowa 200 g', cat: 'Dom', qty: 210, reserved: 6, min: 60, abc: 'A', cost: 19, price: 42, out30: 190 },
  { sku: 'SKU-1004', name: 'Poduszka ortopedyczna', cat: 'Dom', qty: 34, reserved: 3, min: 40, abc: 'A', cost: 62, price: 129, out30: 128 },
  { sku: 'SKU-1005', name: 'Kubek termiczny 450 ml', cat: 'Dom', qty: 120, reserved: 2, min: 50, abc: 'B', cost: 28, price: 59, out30: 95 },
  { sku: 'SKU-1006', name: 'Organizer na biurko', cat: 'Biuro', qty: 64, reserved: 1, min: 25, abc: 'B', cost: 24, price: 49, out30: 54 },
  { sku: 'SKU-1007', name: 'Notes A5 linia', cat: 'Biuro', qty: 320, reserved: 4, min: 100, abc: 'C', cost: 9, price: 22, out30: 68 },
  { sku: 'SKU-1008', name: 'Podkładka pod mysz XL', cat: 'Biuro', qty: 18, reserved: 2, min: 30, abc: 'A', cost: 22, price: 49, out30: 168 },
  { sku: 'SKU-1009', name: 'Lampa biurkowa', cat: 'Biuro', qty: 47, reserved: 1, min: 20, abc: 'B', cost: 58, price: 119, out30: 42 },
  { sku: 'SKU-1010', name: 'Stojak na laptopa', cat: 'Biuro', qty: 52, reserved: 2, min: 20, abc: 'B', cost: 44, price: 89, out30: 58 },
  { sku: 'SKU-1011', name: 'Mata do jogi', cat: 'Sport', qty: 73, reserved: 2, min: 25, abc: 'B', cost: 39, price: 79, out30: 66 },
  { sku: 'SKU-1012', name: 'Opaska oporowa zestaw', cat: 'Sport', qty: 160, reserved: 3, min: 50, abc: 'B', cost: 16, price: 39, out30: 112 },
  { sku: 'SKU-1013', name: 'Butelka sportowa 750 ml', cat: 'Sport', qty: 240, reserved: 4, min: 80, abc: 'C', cost: 18, price: 39, out30: 58 },
  { sku: 'SKU-1014', name: 'Skakanka licznikowa', cat: 'Sport', qty: 0, reserved: 0, min: 20, abc: 'A', cost: 21, price: 45, out30: 110 },
  { sku: 'SKU-1015', name: 'Rolka do masażu', cat: 'Sport', qty: 58, reserved: 1, min: 20, abc: 'C', cost: 29, price: 62, out30: 36 },
  { sku: 'SKU-1016', name: 'Słuchawki bezprzewodowe Samsung', cat: 'Elektronika', qty: 92, reserved: 3, min: 30, abc: 'A', cost: 185, price: 329, out30: 105 },
  { sku: 'SKU-1017', name: 'Ładowarka USB-C 65 W', cat: 'Elektronika', qty: 130, reserved: 4, min: 40, abc: 'A', cost: 54, price: 109, out30: 145 },
  { sku: 'SKU-1018', name: 'Kabel USB-C 2 m', cat: 'Elektronika', qty: 410, reserved: 6, min: 120, abc: 'C', cost: 11, price: 29, out30: 96 },
  { sku: 'SKU-1019', name: 'Power bank 10000', cat: 'Elektronika', qty: 26, reserved: 2, min: 30, abc: 'A', cost: 64, price: 119, out30: 124 },
  { sku: 'SKU-1020', name: 'Głośnik Bluetooth mini', cat: 'Elektronika', qty: 66, reserved: 2, min: 25, abc: 'B', cost: 52, price: 99, out30: 62 },
  { sku: 'SKU-1021', name: 'Krem do rąk 75 ml', cat: 'Kosmetyki', qty: 180, reserved: 4, min: 60, abc: 'B', cost: 12, price: 27, out30: 120 },
  { sku: 'SKU-1022', name: 'Serum do twarzy 30 ml', cat: 'Kosmetyki', qty: 96, reserved: 2, min: 40, abc: 'B', cost: 36, price: 79, out30: 84 },
  { sku: 'SKU-1023', name: 'Balsam do ciała 250 ml', cat: 'Kosmetyki', qty: 22, reserved: 2, min: 35, abc: 'A', cost: 19, price: 42, out30: 108 },
  { sku: 'SKU-1024', name: 'Maska do włosów', cat: 'Kosmetyki', qty: 140, reserved: 2, min: 40, abc: 'B', cost: 24, price: 54, out30: 82 },
  { sku: 'SKU-1025', name: 'LEGO Kwiatki (Bukiet 10280)', cat: 'Zabawki', qty: 18, reserved: 0, min: 12, abc: 'A', cost: 132, price: 219.99, out30: 84 },
  { sku: 'SKU-1026', name: 'Stojak na słuchawki drewniany', cat: 'Dom', qty: 10, reserved: 0, min: 12, abc: 'C', cost: 38, price: 79, out30: 15 }
];

const SUPPLIER_DEFAULTS = {
  Zabawki: { supplierName: 'Hurtownia LEGO DE', country: 'DE', leadTimeAvgDays: 3.5, leadTimeP90Days: 5, moq: 6, casePack: 6 },
  Elektronika: { supplierName: 'Dystrybucja Tech DE-West', country: 'DE', leadTimeAvgDays: 3.5, leadTimeP90Days: 5, moq: 10, casePack: 5 },
  Kosmetyki: { supplierName: 'Beauty Logistics PL', country: 'PL', leadTimeAvgDays: 2, leadTimeP90Days: 3, moq: 12, casePack: 6 },
  Biuro: { supplierName: 'Magazyn Centralny PL', country: 'PL', leadTimeAvgDays: 2, leadTimeP90Days: 3, moq: 10, casePack: 5 },
  Sport: { supplierName: 'Import Sport NL', country: 'NL', leadTimeAvgDays: 4, leadTimeP90Days: 6, moq: 10, casePack: 5 },
  Dom: { supplierName: 'Hurtownia Polska PL', country: 'PL', leadTimeAvgDays: 2, leadTimeP90Days: 3, moq: 6, casePack: 2 }
};

function startOfDay(input) {
  const d = input ? new Date(input) : new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addCalDays(date, days) {
  const d = startOfDay(date);
  d.setDate(d.getDate() + Math.round(days));
  return d;
}

export function formatIsoDate(date) {
  const d = startOfDay(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDate(date) {
  const d = startOfDay(date);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/* Przeliczenie dni roboczych na dni kalendarzowe (z pominięciem sobót i niedziel) */
export function workingDaysToCalendarSpan(startDate, workingDays) {
  const wDays = Math.max(0, Number(workingDays) || 0);
  if (wDays === 0) return { calendarDays: 0, targetDate: startOfDay(startDate) };
  const whole = Math.floor(wDays);
  const frac = wDays - whole;
  let cur = startOfDay(startDate);
  let counted = 0;
  let cal = 0;
  while (counted < whole) {
    cur = addCalDays(cur, 1);
    cal += 1;
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) counted += 1;
  }
  if (frac > 0) {
    let next = addCalDays(cur, 1);
    let extra = 1;
    while (next.getDay() === 0 || next.getDay() === 6) {
      next = addCalDays(next, 1);
      extra += 1;
    }
    const calendarDays = +(cal + extra * frac).toFixed(2);
    return { calendarDays, targetDate: next };
  }
  return { calendarDays: cal, targetDate: cur };
}

export function subtractWorkingDays(targetDate, workingDays) {
  const wDays = Math.max(0, Math.ceil(Number(workingDays) || 0));
  let cur = startOfDay(targetDate);
  let counted = 0;
  while (counted < wDays) {
    cur = addCalDays(cur, -1);
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) counted += 1;
  }
  return cur;
}

function normalizeDowWeights(weights) {
  const arr = Array.isArray(weights) && weights.length === 7
    ? weights.map(v => Math.max(0.1, Number(v) || 1))
    : [0.85, 1.25, 1.10, 1.00, 1.00, 0.95, 0.85];
  const sum = arr.reduce((a, b) => a + b, 0) || 7;
  return arr.map(v => +((v / sum) * 7).toFixed(3));
}

function hashCode(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function buildDeterministicHistory(sku, baseDaily, dowWeights, todayDate, days = 42) {
  const out = [];
  const seedBase = hashCode(sku || 'SKU');
  const base = Math.max(0.1, Number(baseDaily) || 0.5);
  for (let i = days; i >= 1; i--) {
    const dt = addCalDays(todayDate, -i);
    const dow = dt.getDay();
    const w = dowWeights[dow] || 1;
    const n = ((seedBase + i * 37 + dow * 13) % 100) / 100;
    const jitter = 0.84 + n * 0.32;
    const raw = base * w * jitter;
    const qty = base < 0.8
      ? ((seedBase + i * 17) % 100 < raw * 100 ? 1 : 0)
      : Math.max(0, Math.round(raw));
    out.push({
      date: formatIsoDate(dt),
      qty,
      stockZero: false
    });
  }
  return out;
}

export function buildDefaultProfile(prod, todayDate = new Date()) {
  const sku = String(prod.sku || '').trim().toUpperCase();
  const cat = prod.cat || 'Dom';
  const supDef = SUPPLIER_DEFAULTS[cat] || SUPPLIER_DEFAULTS.Dom;

  // Produkt wzorcowy 1: LEGO Kwiatki (Bukiet 10280) — stan 18 szt., DE 3–5 dni, mocny pik poniedziałkowy 5–6 szt. -> status order_now
  if (sku === 'SKU-1025' || /lego\s+kwiatki/i.test(prod.name || '')) {
    const dowWeight = normalizeDowWeights([0.60, 1.75, 1.25, 0.95, 0.90, 0.85, 0.70]);
    const hist = buildDeterministicHistory(sku, 2.35, dowWeight, todayDate, 42);
    return {
      sku,
      supplierName: 'Hurtownia LEGO DE',
      country: 'DE',
      leadTimeAvgDays: 3.5,
      leadTimeP90Days: 5,
      leadTimeHistory: [3, 4, 3, 5, 4, 3],
      moq: 12,
      casePack: 6,
      dowWeight,
      yoyMonthIndex: { 1: 0.90, 2: 0.95, 3: 1.0, 4: 1.0, 5: 1.10, 6: 1.05, 7: 0.95, 8: 0.95, 9: 1.0, 10: 1.05, 11: 1.15, 12: 1.15 },
      trendMode: 'damped',
      reviewCycleDays: 14,
      baseDailyOverride: 2.35,
      dailySalesHistory: hist,
      simulatedHype: null
    };
  }

  // Produkt wzorcowy 2: wolnorotujący 10 szt. PL (3–4 szt./tydz., dostawa PL 2–3 dni -> ~20 dni pokrycia -> status OK, zero alarmu!)
  if (sku === 'SKU-1026' || /stojak na słuchawki drewniany/i.test(prod.name || '')) {
    const dowWeight = normalizeDowWeights([0.75, 1.20, 1.05, 1.00, 1.00, 1.05, 0.95]);
    const hist = buildDeterministicHistory(sku, 0.50, dowWeight, todayDate, 42);
    return {
      sku,
      supplierName: 'Hurtownia Polska PL',
      country: 'PL',
      leadTimeAvgDays: 2,
      leadTimeP90Days: 3,
      leadTimeHistory: [2, 2, 3, 2, 2],
      moq: 6,
      casePack: 2,
      dowWeight,
      yoyMonthIndex: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1, 12: 1 },
      trendMode: 'damped',
      reviewCycleDays: 14,
      baseDailyOverride: 0.50,
      dailySalesHistory: hist,
      simulatedHype: null
    };
  }

  const baseDaily = Math.max(0.25, +((Number(prod.out30) || 60) / 30).toFixed(2));
  const dowWeight = normalizeDowWeights(
    cat === 'Biuro' ? [0.45, 1.45, 1.25, 1.15, 1.05, 1.00, 0.65] :
    cat === 'Elektronika' ? [0.85, 1.35, 1.10, 1.00, 1.00, 0.90, 0.80] :
    [0.80, 1.25, 1.10, 1.00, 1.00, 0.95, 0.90]
  );
  const hist = buildDeterministicHistory(sku, baseDaily, dowWeight, todayDate, 42);
  return {
    sku,
    supplierName: supDef.supplierName,
    country: supDef.country,
    leadTimeAvgDays: supDef.leadTimeAvgDays,
    leadTimeP90Days: supDef.leadTimeP90Days,
    leadTimeHistory: [supDef.leadTimeAvgDays, supDef.leadTimeAvgDays, supDef.leadTimeP90Days],
    moq: supDef.moq,
    casePack: supDef.casePack,
    dowWeight,
    yoyMonthIndex: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 11: 1, 12: 1 },
    trendMode: 'damped',
    reviewCycleDays: null,
    baseDailyOverride: null,
    dailySalesHistory: hist,
    simulatedHype: null
  };
}

function median(values) {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values, avgVal) {
  if (values.length < 2) return 0;
  const m = avgVal != null ? avgVal : mean(values);
  const variance = values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function mmddToDayOfYear(mmdd, year) {
  const [mm, dd] = String(mmdd || '01-01').split('-').map(Number);
  const dt = new Date(year, Math.max(0, (mm || 1) - 1), Math.max(1, dd || 1));
  return startOfDay(dt).getTime();
}

export function getSeasonMultiplierForDate(date, category, profile, seasonalPeaks) {
  const d = startOfDay(date);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const yoyRaw = Number(profile?.yoyMonthIndex?.[month] ?? profile?.yoyMonthIndex?.[String(month)] ?? 1.0);
  const yoy = Math.max(0.5, Math.min(3.0, Number.isFinite(yoyRaw) ? yoyRaw : 1.0));

  let peakMult = 1.0;
  let activePeakName = null;
  const ts = d.getTime();
  for (const pk of (seasonalPeaks || [])) {
    if (!pk || pk.enabled === false) continue;
    const cats = Array.isArray(pk.categories) ? pk.categories : [];
    if (cats.length && !cats.includes(category) && !cats.includes('Wszystkie')) continue;
    const startTs = mmddToDayOfYear(pk.startMMDD, year);
    const endTs = mmddToDayOfYear(pk.endMMDD, year);
    const mult = Math.max(1.0, Math.min(3.0, Number(pk.multiplier) || 1.0));
    const taperDays = Math.max(0, Number(pk.taperDays ?? 2));
    if (ts >= startTs && ts <= endTs) {
      const daysLeft = Math.round((endTs - ts) / DAY_MS);
      let eff = mult;
      if (taperDays > 0 && daysLeft < taperDays) {
        const frac = (daysLeft + 1) / (taperDays + 1);
        eff = 1.0 + (mult - 1.0) * frac;
      }
      if (eff > peakMult) {
        peakMult = eff;
        activePeakName = pk.name;
      }
    }
  }
  const combined = Math.max(0.5, Math.min(3.0, Math.max(yoy, peakMult)));
  return { multiplier: +combined.toFixed(3), yoy, peakMult: +peakMult.toFixed(3), activePeakName };
}

function zScoreForServiceLevel(serviceLevel, abc) {
  const sl = Number(serviceLevel) || 95;
  const baseZ = sl >= 98 ? 2.054 : sl >= 95 ? 1.645 : 1.28;
  if (abc === 'A') return Math.max(1.645, baseZ);
  if (sl >= 98) return 1.645;
  return 1.28;
}

function roundToPackAndMoq(qty, casePack, moq) {
  if (qty <= 0) return 0;
  const pack = Math.max(1, Math.round(Number(casePack) || 1));
  const minOrd = Math.max(1, Math.round(Number(moq) || 1));
  const target = Math.max(qty, minOrd);
  return Math.ceil(target / pack) * pack;
}

function extractOpenPOsForSku(sku, purchaseOrders, todayDate) {
  const todayIso = formatIsoDate(todayDate);
  const arrivals = new Map();
  let totalQty = 0;
  const poIds = [];
  for (const po of (purchaseOrders || [])) {
    if (!po || ['received', 'closed', 'cancelled'].includes(po.status)) continue;
    const lines = Array.isArray(po.lines) ? po.lines : [];
    for (const line of lines) {
      if (String(line.sku || '').toUpperCase() !== sku) continue;
      const ordered = Math.max(0, Number(line.qty) || 0);
      const received = Math.max(0, Number(line.receivedQty ?? line.recvQty ?? 0));
      const rem = Math.max(0, ordered - received);
      if (rem <= 0) continue;
      totalQty += rem;
      if (po.id && !poIds.includes(po.id)) poIds.push(po.id);
      const eta = po.expectedDate && /^\d{4}-\d{2}-\d{2}$/.test(po.expectedDate)
        ? (po.expectedDate < todayIso ? todayIso : po.expectedDate)
        : formatIsoDate(addCalDays(todayDate, 3));
      arrivals.set(eta, (arrivals.get(eta) || 0) + rem);
    }
  }
  return { totalQty, arrivals, poIds };
}

function simulateTrajectory({ startStock, dEff, dowWeight, category, profile, seasonalPeaks, arrivalsMap, todayDate, horizonDays = 180, extraArrival = null }) {
  let stock = Math.max(0, Number(startStock) || 0);
  let stockoutDay = stock <= 0 ? 0 : null;
  let totalDemandInHorizon = 0;
  const series = [];

  for (let dayIdx = 0; dayIdx <= horizonDays; dayIdx++) {
    const dt = addCalDays(todayDate, dayIdx);
    const iso = formatIsoDate(dt);
    const dow = dt.getDay();

    let arriving = arrivalsMap?.get(iso) || 0;
    if (extraArrival && extraArrival.date === iso) {
      arriving += extraArrival.qty;
    }
    stock += arriving;

    const seasonInfo = getSeasonMultiplierForDate(dt, category, profile, seasonalPeaks);
    const dailyDemand = dEff * (dowWeight[dow] || 1) * seasonInfo.multiplier;
    const stockBeforeSales = stock;
    stock = stock - dailyDemand;

    if (stockoutDay === null && stock <= 0) {
      const frac = dailyDemand > 0 ? Math.max(0, Math.min(1, stockBeforeSales / dailyDemand)) : 0;
      stockoutDay = +(dayIdx + frac).toFixed(2);
    }

    if (dayIdx <= 30) {
      series.push({
        day: dayIdx,
        date: iso,
        label: formatShortDate(dt),
        dow,
        dowPl: DAY_NAMES_PL[dow],
        dowDe: DAY_NAMES_DE[dow],
        demand: +dailyDemand.toFixed(2),
        arriving,
        stockEnd: +Math.max(0, stock).toFixed(1),
        stockRaw: +stock.toFixed(1),
        seasonMult: seasonInfo.multiplier,
        peakName: seasonInfo.activePeakName
      });
    }
    totalDemandInHorizon += dailyDemand;
  }

  return {
    daysOfCover: stockoutDay === null ? horizonDays : stockoutDay,
    stockoutDay,
    stockoutDate: stockoutDay === null ? null : formatIsoDate(addCalDays(todayDate, Math.floor(stockoutDay))),
    series,
    totalDemandInHorizon
  };
}

export function evaluateProduct(prod, profileInput, settingsInput, seasonalPeaks, purchaseOrders, todayDateInput = new Date()) {
  const todayDate = startOfDay(todayDateInput);
  const settings = { ...DEFAULT_SETTINGS, ...(settingsInput || {}) };
  const sku = String(prod.sku || '').trim().toUpperCase();
  const profile = { ...buildDefaultProfile(prod, todayDate), ...(profileInput || {}), sku };
  const dowWeight = normalizeDowWeights(profile.dowWeight);

  const qty = Math.max(0, Number(prod.qty) || 0);
  const reserved = Math.max(0, Number(prod.reserved) || 0);
  const freeStock = Math.max(0, qty - reserved);
  const cost = Math.max(1, Number(prod.cost) || Math.round((Number(prod.price) || 60) * 0.52));
  const price = Math.max(1, Number(prod.price) || Math.round(cost * 1.9));
  const abc = String(prod.abc || 'B').toUpperCase();

  const rawHist = Array.isArray(profile.dailySalesHistory) && profile.dailySalesHistory.length
    ? profile.dailySalesHistory
    : buildDeterministicHistory(sku, Math.max(0.25, (Number(prod.out30) || 60) / 30), dowWeight, todayDate, 42);
  const validDays = rawHist.filter(d => !d.stockZero).map(d => Math.max(0, Number(d.qty) || 0));
  const longSlice = validDays.slice(-90);
  const last30 = validDays.slice(-30);

  const simBurst = Array.isArray(profile.simulatedHype?.burstDays) && profile.simulatedHype.burstDays.length
    ? profile.simulatedHype.burstDays.map(v => Math.max(0, Number(v) || 0))
    : null;

  const dLongComputed = longSlice.length ? mean(longSlice) : Math.max(0.2, (Number(prod.out30) || 30) / 30);
  const dLong = profile.baseDailyOverride != null ? Number(profile.baseDailyOverride) : +dLongComputed.toFixed(3);
  const median30 = +median(last30.length ? last30 : [dLong]).toFixed(3);
  const absDevs = (last30.length ? last30 : [dLong]).map(v => Math.abs(v - median30));
  const mad30 = +Math.max(0.15, median(absDevs)).toFixed(3);
  const sigmaD = +Math.max(0.2, stdDev(last30.length ? last30 : [dLong], dLong)).toFixed(3);

  const shortSlice = simBurst ? simBurst : validDays.slice(-5);
  const dShort3 = validDays.slice(-3).length ? mean(simBurst || validDays.slice(-3)) : dLong;
  const dShort = +(simBurst ? mean(simBurst) : (shortSlice.length ? mean(shortSlice) : dLong)).toFixed(3);

  const spikeRatio = +(dShort / Math.max(dLong, 0.05)).toFixed(2);
  const spikeDays = simBurst ? simBurst.length : (profile.simulatedHype?.days || 3);
  const isSpike = Boolean(
    spikeRatio >= (Number(settings.spikeRatioThreshold) || 1.8) &&
    dShort > median30 + 2.5 * mad30 &&
    dShort >= (Number(settings.spikeMinDailyUnits) || 3)
  );

  const trendMode = ['damped', 'permanent', 'ignore_spike'].includes(profile.trendMode) ? profile.trendMode : 'damped';
  let damp = 0.35;
  if (trendMode === 'ignore_spike') damp = 0;
  else if (trendMode === 'permanent') damp = 0.80;
  else damp = spikeDays <= 3 ? 0.35 : (spikeDays <= 7 ? 0.55 : 0.80);

  const dEff = +(isSpike
    ? (dLong + damp * (dShort - dLong))
    : (0.3 * dShort + 0.7 * dLong)).toFixed(3);

  const ltAvgWork = Math.max(1, Number(profile.leadTimeAvgDays) || 2);
  const ltP90Work = Math.max(ltAvgWork, Number(profile.leadTimeP90Days) || Math.ceil(ltAvgWork * 1.4));
  const ltAvgSpan = workingDaysToCalendarSpan(todayDate, ltAvgWork);
  const ltP90Span = workingDaysToCalendarSpan(todayDate, ltP90Work);
  const ltAvgCal = ltAvgSpan.calendarDays;
  const ltP90Cal = ltP90Span.calendarDays;
  const sigmaLT = +Math.max(0.25, (ltP90Work - ltAvgWork) / 1.28).toFixed(3);

  const poInfo = extractOpenPOsForSku(sku, purchaseOrders, todayDate);
  const onOrderPO = poInfo.totalQty;
  const netPosition = freeStock + onOrderPO;

  const simWithoutPO = simulateTrajectory({
    startStock: freeStock,
    dEff,
    dowWeight,
    category: prod.cat || 'Dom',
    profile,
    seasonalPeaks,
    arrivalsMap: new Map(),
    todayDate,
    horizonDays: 180
  });
  const simCurrent = simulateTrajectory({
    startStock: freeStock,
    dEff,
    dowWeight,
    category: prod.cat || 'Dom',
    profile,
    seasonalPeaks,
    arrivalsMap: poInfo.arrivals,
    todayDate,
    horizonDays: 180
  });

  const daysOfCover = +simCurrent.daysOfCover.toFixed(1);
  const daysOfCoverPhysical = +simWithoutPO.daysOfCover.toFixed(1);
  const reviewCycleDays = Math.max(3, Number(profile.reviewCycleDays || settings.reviewCycleDays) || 14);
  const reviewBufferDays = Math.max(1, Number(settings.reviewBufferDays) || 2);

  const stockoutDt = simCurrent.stockoutDate ? startOfDay(simCurrent.stockoutDate) : addCalDays(todayDate, 180);
  const orderByDt = subtractWorkingDays(stockoutDt, ltP90Work);
  const orderByDate = orderByDt <= todayDate ? formatIsoDate(todayDate) : formatIsoDate(orderByDt);
  const orderByToday = orderByDt <= todayDate;

  const horizonDaysCount = Math.max(5, Math.ceil(ltAvgCal + reviewCycleDays));
  let demandInHorizon = 0;
  let seasonPeakInHorizon = null;
  let maxSeasonMultInHorizon = 1.0;
  for (let d = 0; d < horizonDaysCount; d++) {
    const dt = addCalDays(todayDate, d);
    const sInfo = getSeasonMultiplierForDate(dt, prod.cat || 'Dom', profile, seasonalPeaks);
    if (sInfo.multiplier > maxSeasonMultInHorizon) {
      maxSeasonMultInHorizon = sInfo.multiplier;
      seasonPeakInHorizon = sInfo.activePeakName;
    }
    demandInHorizon += dEff * (dowWeight[dt.getDay()] || 1) * sInfo.multiplier;
  }
  demandInHorizon = +demandInHorizon.toFixed(2);

  const zScore = zScoreForServiceLevel(settings.serviceLevel, abc);
  const safetyStock = Math.ceil(zScore * Math.sqrt(ltAvgWork * (sigmaD ** 2) + (dEff ** 2) * (sigmaLT ** 2)));

  const rawOrder = Math.max(0, Math.ceil(demandInHorizon + safetyStock - netPosition));

  const naiveHorizonDemand = dShort * horizonDaysCount;
  const naiveHypeOrderQty = isSpike
    ? roundToPackAndMoq(Math.max(0, Math.ceil(naiveHorizonDemand + safetyStock * 1.5 - netPosition)), profile.casePack, profile.moq)
    : roundToPackAndMoq(rawOrder, profile.casePack, profile.moq);

  const maxCoverDays = Math.max(14, Number(settings.maxCoverDaysOnHype) || 45);
  const maxSafeOrderRaw = Math.max(0, Math.ceil(dLong * maxCoverDays - netPosition));
  let cappedOrder = rawOrder;
  let overstockCapApplied = false;
  if (isSpike && trendMode !== 'permanent' && rawOrder > maxSafeOrderRaw) {
    cappedOrder = maxSafeOrderRaw;
    overstockCapApplied = true;
  }

  let status = 'ok';
  const orderWindowThreshold = +(ltP90Cal + reviewBufferDays).toFixed(2);
  const soonThreshold = +(orderWindowThreshold + 4).toFixed(2);

  if (onOrderPO > 0 && ((daysOfCoverPhysical <= orderWindowThreshold && daysOfCover > orderWindowThreshold) || (daysOfCoverPhysical <= soonThreshold && rawOrder === 0))) {
    status = 'in_transit';
  } else if (freeStock <= 0 || daysOfCover < ltAvgCal) {
    status = 'critical';
  } else if (daysOfCover <= orderWindowThreshold) {
    status = 'order_now';
  } else if (daysOfCover <= soonThreshold) {
    status = 'order_soon';
  } else if (daysOfCover > (Number(settings.overstockDays) || 90)) {
    status = 'overstock';
  } else {
    status = 'ok';
  }

  let suggestedQty = 0;
  if (status === 'critical' || status === 'order_now' || status === 'order_soon' || (isSpike && status !== 'overstock' && cappedOrder > 0)) {
    const qtyToRound = overstockCapApplied ? cappedOrder : rawOrder;
    if (overstockCapApplied) {
      const pack = Math.max(1, Math.round(Number(profile.casePack) || 1));
      suggestedQty = qtyToRound <= 0 ? 0 : Math.max(pack, Math.floor(qtyToRound / pack) * pack);
      if (suggestedQty === 0 && qtyToRound > 0) suggestedQty = pack;
    } else {
      suggestedQty = roundToPackAndMoq(qtyToRound, profile.casePack, profile.moq);
    }
  }
  if (status === 'overstock' || status === 'in_transit') {
    suggestedQty = 0;
  }

  const daysToClearIfHypeEnds = Math.round((netPosition + suggestedQty) / Math.max(dLong, 0.05));
  const overstockRiskLevel = daysToClearIfHypeEnds <= 45 ? 'low' : (daysToClearIfHypeEnds <= 70 ? 'medium' : 'high');

  const etaAvgDate = formatIsoDate(ltAvgSpan.targetDate);
  const etaP90Date = formatIsoDate(ltP90Span.targetDate);
  const simWithOrder = simulateTrajectory({
    startStock: freeStock,
    dEff,
    dowWeight,
    category: prod.cat || 'Dom',
    profile,
    seasonalPeaks,
    arrivalsMap: poInfo.arrivals,
    todayDate,
    horizonDays: 30,
    extraArrival: suggestedQty > 0 ? { date: etaP90Date, qty: suggestedQty } : null
  });

  const todayDowNamePl = DAY_FULL_PL[todayDate.getDay()];
  const todayDowNameDe = DAY_FULL_DE[todayDate.getDay()];
  const etaP90Short = formatShortDate(ltP90Span.targetDate);
  const stockoutShort = simCurrent.stockoutDate ? formatShortDate(simCurrent.stockoutDate) : '—';
  const mondayPeak = +(dEff * dowWeight[1]).toFixed(1);

  let actionHintPl = `Zapas bezpieczny (${Math.round(daysOfCover)} dni). Brak potrzeby zamówienia.`;
  let actionHintDe = `Sicherer Bestand (${Math.round(daysOfCover)} Tage). Keine Bestellung nötig.`;
  if (status === 'critical') {
    actionHintPl = freeStock === 0
      ? `Brak towaru (0 szt.). Zamów natychmiast — dostawa ${profile.country} trwa ${ltAvgWork}–${ltP90Work} dni rob.`
      : `Ryzyko przestoju przed dostawą (${daysOfCover} dni pokrycia < ${ltAvgCal} dni dostawy). Zamów natychmiast.`;
    actionHintDe = freeStock === 0
      ? `Kein Bestand (0 Stk.). Sofort bestellen — Lieferung ${profile.country} dauert ${ltAvgWork}–${ltP90Work} Werktage.`
      : `Fehlbestandsrisiko vor Lieferung (${daysOfCover} Tage Reichweite < ${ltAvgCal} Tage Lieferzeit). Sofort bestellen.`;
  } else if (status === 'order_now') {
    actionHintPl = `Zamów dziś (${todayDowNamePl}), żeby dojechało do ${etaP90Short} bez przestoju (pokrycie ${daysOfCover} dni, brak ok. ${stockoutShort}).`;
    actionHintDe = `Heute (${todayDowNameDe}) bestellen, damit Ware bis ${etaP90Short} ohne Ausfall ankommt (${daysOfCover} Tage Reichweite, Leerlauf ca. ${stockoutShort}).`;
  } else if (status === 'order_soon') {
    actionHintPl = `Zamów najpóźniej do ${formatShortDate(orderByDt)} (zapas na ${Math.round(daysOfCover)} dni).`;
    actionHintDe = `Spätestens bis ${formatShortDate(orderByDt)} bestellen (Reichweite ${Math.round(daysOfCover)} Tage).`;
  } else if (status === 'in_transit') {
    actionHintPl = `Zabezpieczone zamówieniem ${poInfo.poIds.join(', ')} (+${onOrderPO} szt. w drodze).`;
    actionHintDe = `Abgesichert durch Bestellung ${poInfo.poIds.join(', ')} (+${onOrderPO} Stk. unterwegs).`;
  } else if (status === 'overstock') {
    actionHintPl = `Nadwyżka zapasu (${Math.round(daysOfCover)} dni pokrycia > ${settings.overstockDays} dni). Wstrzymaj zakupy.`;
    actionHintDe = `Überbestand (${Math.round(daysOfCover)} Tage Reichweite > ${settings.overstockDays} Tage). Einkauf pausieren.`;
  }

  return {
    sku,
    name: prod.name || sku,
    cat: prod.cat || 'Dom',
    abc,
    qty,
    reserved,
    freeStock,
    onOrderPO,
    poIds: poInfo.poIds,
    netPosition,
    cost,
    price,
    supplierName: profile.supplierName,
    country: profile.country,
    leadTimeAvgDays: ltAvgWork,
    leadTimeP90Days: ltP90Work,
    leadTimeAvgCalDays: ltAvgCal,
    leadTimeP90CalDays: ltP90Cal,
    moq: profile.moq,
    casePack: profile.casePack,
    dowWeight,
    mondayPeak,
    dShort: +dShort.toFixed(2),
    dShort3: +dShort3.toFixed(2),
    dLong: +dLong.toFixed(2),
    dEff: +dEff.toFixed(2),
    median30,
    mad30,
    sigmaD,
    spikeRatio,
    isSpike,
    trendMode,
    damp,
    simulatedHype: profile.simulatedHype || null,
    daysOfCover,
    daysOfCoverPhysical,
    stockoutDate: simCurrent.stockoutDate,
    orderByDate,
    orderByToday,
    etaAvgDate,
    etaP90Date,
    demandInHorizon,
    horizonDaysCount,
    safetyStock,
    rawOrder,
    suggestedQty,
    suggestedValuePln: +(suggestedQty * cost).toFixed(2),
    naiveHypeOrderQty,
    overstockCapApplied,
    maxSafeOrder: maxSafeOrderRaw,
    daysToClearIfHypeEnds,
    overstockRiskLevel,
    seasonPeakInHorizon,
    maxSeasonMultInHorizon,
    status,
    requiresRedAlert: status === 'critical' || status === 'order_now',
    actionHintPl,
    actionHintDe,
    chart: {
      current: simCurrent.series,
      withOrder: simWithOrder.series,
      etaAvgDay: Math.round(ltAvgCal),
      etaP90Day: Math.round(ltP90Cal),
      stockoutDay: simCurrent.stockoutDay
    }
  };
}

export function createReorderStore(dataFilePath) {
  let state = {
    version: REORDER_ENGINE_VERSION,
    updatedAt: null,
    lastRecalcAt: null,
    recalcCount: 0,
    settings: { ...DEFAULT_SETTINGS },
    seasonalPeaks: DEFAULT_SEASONAL_PEAKS.map(p => ({ ...p, categories: [...p.categories] })),
    profiles: {},
    productsSnapshot: DEFAULT_PRODUCTS.map(p => ({ ...p })),
    purchaseOrdersSnapshot: []
  };

  function ensureDefaultProductsInSnapshot(list) {
    const map = new Map();
    for (const p of (Array.isArray(list) ? list : [])) {
      if (!p || !p.sku) continue;
      map.set(String(p.sku).trim().toUpperCase(), { ...p, sku: String(p.sku).trim().toUpperCase() });
    }
    if (map.size === 0) {
      for (const p of DEFAULT_PRODUCTS) map.set(p.sku, { ...p });
    } else {
      for (const key of ['SKU-1025', 'SKU-1026']) {
        if (!map.has(key)) {
          const def = DEFAULT_PRODUCTS.find(x => x.sku === key);
          if (def) map.set(key, { ...def });
        }
      }
    }
    return [...map.values()];
  }

  function load() {
    try {
      if (fs.existsSync(dataFilePath)) {
        const raw = JSON.parse(fs.readFileSync(dataFilePath, 'utf8'));
        if (raw && typeof raw === 'object') {
          state = {
            ...state,
            ...raw,
            settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
            seasonalPeaks: Array.isArray(raw.seasonalPeaks) && raw.seasonalPeaks.length
              ? raw.seasonalPeaks
              : DEFAULT_SEASONAL_PEAKS.map(p => ({ ...p, categories: [...p.categories] })),
            profiles: raw.profiles && typeof raw.profiles === 'object' ? raw.profiles : {},
            productsSnapshot: ensureDefaultProductsInSnapshot(raw.productsSnapshot),
            purchaseOrdersSnapshot: Array.isArray(raw.purchaseOrdersSnapshot) ? raw.purchaseOrdersSnapshot : []
          };
        }
      }
    } catch {
      // Fallback do stanu domyślnego
    }
    const now = new Date();
    for (const p of state.productsSnapshot) {
      if (!state.profiles[p.sku]) {
        state.profiles[p.sku] = buildDefaultProfile(p, now);
      }
    }
  }

  function save() {
    try {
      const dir = path.dirname(dataFilePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      state.updatedAt = new Date().toISOString();
      const tmp = dataFilePath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
      fs.renameSync(tmp, dataFilePath);
    } catch {
      // Bezpieczny zapis bez crasha
    }
  }

  load();

  function computeState(todayDate = new Date()) {
    const items = state.productsSnapshot.map(p => {
      if (!state.profiles[p.sku]) {
        state.profiles[p.sku] = buildDefaultProfile(p, todayDate);
      }
      return evaluateProduct(p, state.profiles[p.sku], state.settings, state.seasonalPeaks, state.purchaseOrdersSnapshot, todayDate);
    });

    const rank = { critical: 0, order_now: 1, order_soon: 2, in_transit: 3, ok: 4, overstock: 5 };
    items.sort((a, b) => (rank[a.status] - rank[b.status]) || (a.daysOfCover - b.daysOfCover));

    const urgentItems = items.filter(x => x.status === 'critical' || x.status === 'order_now');
    const hypeItems = items.filter(x => x.isSpike);
    const inTransitItems = items.filter(x => x.status === 'in_transit');
    const soonItems = items.filter(x => x.status === 'order_soon');
    const overstockItems = items.filter(x => x.status === 'overstock');
    const okItems = items.filter(x => x.status === 'ok');

    const suggestedPurchaseValuePln = +items
      .filter(x => x.status === 'critical' || x.status === 'order_now' || (x.isSpike && x.suggestedQty > 0))
      .reduce((acc, x) => acc + x.suggestedValuePln, 0)
      .toFixed(2);

    const suppliersMap = new Map();
    for (const item of items) {
      const supKey = `${item.supplierName}||${item.country}`;
      if (!suppliersMap.has(supKey)) {
        suppliersMap.set(supKey, {
          supplierName: item.supplierName,
          country: item.country,
          leadTimeAvgDays: item.leadTimeAvgDays,
          leadTimeP90Days: item.leadTimeP90Days,
          items: [],
          urgentCount: 0,
          totalSuggestedQty: 0,
          totalSuggestedValuePln: 0
        });
      }
      const grp = suppliersMap.get(supKey);
      grp.items.push(item.sku);
      if (item.requiresRedAlert) grp.urgentCount += 1;
      if (item.suggestedQty > 0 && (item.requiresRedAlert || item.isSpike)) {
        grp.totalSuggestedQty += item.suggestedQty;
        grp.totalSuggestedValuePln = +(grp.totalSuggestedValuePln + item.suggestedValuePln).toFixed(2);
      }
    }

    const alerts = items
      .filter(x => x.status === 'critical' || x.status === 'order_now' || x.isSpike)
      .map(x => ({
        id: `reorder-${x.sku}`,
        sku: x.sku,
        name: x.name,
        status: x.status,
        isSpike: x.isSpike,
        daysOfCover: x.daysOfCover,
        suggestedQty: x.suggestedQty,
        supplierName: x.supplierName,
        country: x.country,
        titlePl: x.isSpike && !x.requiresRedAlert
          ? `Wykryty Hype: ${x.name} (×${x.spikeRatio})`
          : (x.status === 'critical' ? `Pilny brak: ${x.name}` : `Zamów dziś: ${x.name}`),
        titleDe: x.isSpike && !x.requiresRedAlert
          ? `Hype erkannt: ${x.name} (×${x.spikeRatio})`
          : (x.status === 'critical' ? `Kritisch: ${x.name}` : `Heute bestellen: ${x.name}`),
        bodyPl: x.actionHintPl,
        bodyDe: x.actionHintDe
      }));

    state.lastRecalcAt = new Date().toISOString();
    state.recalcCount = (state.recalcCount || 0) + 1;

    return {
      ok: true,
      version: REORDER_ENGINE_VERSION,
      calculatedAt: state.lastRecalcAt,
      recalcCount: state.recalcCount,
      settings: state.settings,
      seasonalPeaks: state.seasonalPeaks,
      kpis: {
        urgentCount: urgentItems.length,
        criticalCount: items.filter(x => x.status === 'critical').length,
        orderNowCount: items.filter(x => x.status === 'order_now').length,
        orderSoonCount: soonItems.length,
        hypeCount: hypeItems.length,
        inTransitCount: inTransitItems.length,
        okCount: okItems.length,
        overstockCount: overstockItems.length,
        totalProducts: items.length,
        suggestedPurchaseValuePln
      },
      alerts,
      suppliers: [...suppliersMap.values()].sort((a, b) => b.urgentCount - a.urgentCount || b.totalSuggestedValuePln - a.totalSuggestedValuePln),
      items
    };
  }

  function recalculate({ products, purchaseOrders, todayDate } = {}) {
    if (Array.isArray(products) && products.length) {
      state.productsSnapshot = products.map(p => ({
        sku: String(p.sku || '').trim().toUpperCase(),
        name: String(p.name || p.sku || ''),
        cat: String(p.cat || 'Dom'),
        qty: Math.max(0, Number(p.qty) || 0),
        reserved: Math.max(0, Number(p.reserved) || 0),
        min: Math.max(0, Number(p.min) || 10),
        abc: String(p.abc || 'B').toUpperCase(),
        cost: Number(p.cost) || 0,
        price: Number(p.price) || 0,
        out30: Number(p.out30) || 60
      })).filter(p => p.sku);
    }
    if (Array.isArray(purchaseOrders)) {
      state.purchaseOrdersSnapshot = purchaseOrders;
    }
    const result = computeState(todayDate ? new Date(todayDate) : new Date());
    save();
    return result;
  }

  function updateProductProfile(skuRaw, patch = {}) {
    const sku = String(skuRaw || '').trim().toUpperCase();
    if (!sku) throw new Error('Brak kodu SKU.');
    const prod = state.productsSnapshot.find(p => p.sku === sku) || { sku, name: sku, cat: 'Dom', qty: 0, out30: 30 };
    const prev = state.profiles[sku] || buildDefaultProfile(prod);
    const next = { ...prev, sku };

    if (typeof patch.supplierName === 'string' && patch.supplierName.trim()) {
      next.supplierName = patch.supplierName.trim().slice(0, 80);
    }
    if (typeof patch.country === 'string' && /^[A-Z]{2}$/i.test(patch.country.trim())) {
      next.country = patch.country.trim().toUpperCase();
    }
    if (patch.leadTimeAvgDays != null && Number.isFinite(Number(patch.leadTimeAvgDays))) {
      next.leadTimeAvgDays = Math.max(1, Math.min(60, +Number(patch.leadTimeAvgDays).toFixed(1)));
    }
    if (patch.leadTimeP90Days != null && Number.isFinite(Number(patch.leadTimeP90Days))) {
      next.leadTimeP90Days = Math.max(next.leadTimeAvgDays, Math.min(90, +Number(patch.leadTimeP90Days).toFixed(1)));
    }
    if (patch.moq != null && Number.isFinite(Number(patch.moq))) {
      next.moq = Math.max(1, Math.min(10000, Math.round(Number(patch.moq))));
    }
    if (patch.casePack != null && Number.isFinite(Number(patch.casePack))) {
      next.casePack = Math.max(1, Math.min(1000, Math.round(Number(patch.casePack))));
    }
    if (['damped', 'permanent', 'ignore_spike'].includes(patch.trendMode)) {
      next.trendMode = patch.trendMode;
    }
    if (patch.reviewCycleDays != null) {
      next.reviewCycleDays = patch.reviewCycleDays === '' || patch.reviewCycleDays === null
        ? null
        : Math.max(3, Math.min(90, Math.round(Number(patch.reviewCycleDays))));
    }
    if (Array.isArray(patch.dowWeight) && patch.dowWeight.length === 7) {
      next.dowWeight = normalizeDowWeights(patch.dowWeight);
    }
    if (patch.yoyMonthIndex && typeof patch.yoyMonthIndex === 'object') {
      const merged = { ...(next.yoyMonthIndex || {}) };
      for (let m = 1; m <= 12; m++) {
        if (patch.yoyMonthIndex[m] != null || patch.yoyMonthIndex[String(m)] != null) {
          const val = Number(patch.yoyMonthIndex[m] ?? patch.yoyMonthIndex[String(m)]);
          if (Number.isFinite(val)) merged[m] = Math.max(0.5, Math.min(3.0, +val.toFixed(2)));
        }
      }
      next.yoyMonthIndex = merged;
    }
    if (patch.recordActualLeadTimeDays != null && Number.isFinite(Number(patch.recordActualLeadTimeDays))) {
      const actual = Math.max(1, Math.min(60, Number(patch.recordActualLeadTimeDays)));
      const hist = Array.isArray(next.leadTimeHistory) ? next.leadTimeHistory.slice(-11) : [];
      hist.push(actual);
      next.leadTimeHistory = hist;
      next.leadTimeAvgDays = +mean(hist).toFixed(1);
      const sorted = hist.slice().sort((a, b) => a - b);
      next.leadTimeP90Days = Math.max(next.leadTimeAvgDays, sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))]);
    }
    if (patch.clearSimulatedHype) {
      next.simulatedHype = null;
    }

    state.profiles[sku] = next;
    const computed = computeState();
    save();
    return {
      ok: true,
      profile: next,
      item: computed.items.find(x => x.sku === sku) || null,
      state: computed
    };
  }

  function updateSettings({ settings, seasonalPeaks } = {}) {
    if (settings && typeof settings === 'object') {
      const s = { ...state.settings };
      if (settings.reviewCycleDays != null) s.reviewCycleDays = Math.max(3, Math.min(90, Math.round(Number(settings.reviewCycleDays) || 14)));
      if (settings.reviewBufferDays != null) s.reviewBufferDays = Math.max(1, Math.min(14, Math.round(Number(settings.reviewBufferDays) || 2)));
      if ([90, 95, 98].includes(Number(settings.serviceLevel))) s.serviceLevel = Number(settings.serviceLevel);
      if (settings.maxCoverDaysOnHype != null) s.maxCoverDaysOnHype = Math.max(14, Math.min(120, Math.round(Number(settings.maxCoverDaysOnHype) || 45)));
      if (settings.overstockDays != null) s.overstockDays = Math.max(45, Math.min(365, Math.round(Number(settings.overstockDays) || 90)));
      if (settings.spikeRatioThreshold != null) s.spikeRatioThreshold = Math.max(1.3, Math.min(5.0, +Number(settings.spikeRatioThreshold).toFixed(2)));
      if (settings.spikeMinDailyUnits != null) s.spikeMinDailyUnits = Math.max(1, Math.min(50, +Number(settings.spikeMinDailyUnits).toFixed(1)));
      if (settings.recalcIntervalSec != null) s.recalcIntervalSec = Math.max(15, Math.min(600, Math.round(Number(settings.recalcIntervalSec) || 60)));
      state.settings = s;
    }
    if (Array.isArray(seasonalPeaks)) {
      state.seasonalPeaks = seasonalPeaks
        .filter(pk => pk && typeof pk === 'object' && pk.name)
        .map((pk, idx) => ({
          id: String(pk.id || `peak-custom-${Date.now()}-${idx}`),
          name: String(pk.name).trim().slice(0, 80),
          nameDe: String(pk.nameDe || pk.name).trim().slice(0, 80),
          categories: Array.isArray(pk.categories) && pk.categories.length ? pk.categories.map(String) : ['Wszystkie'],
          startMMDD: /^\d{2}-\d{2}$/.test(String(pk.startMMDD || '')) ? String(pk.startMMDD) : '12-01',
          endMMDD: /^\d{2}-\d{2}$/.test(String(pk.endMMDD || '')) ? String(pk.endMMDD) : '12-20',
          multiplier: Math.max(1.0, Math.min(3.0, +Number(pk.multiplier || 1.5).toFixed(2))),
          taperDays: Math.max(0, Math.min(10, Math.round(Number(pk.taperDays ?? 2)))),
          enabled: pk.enabled !== false
        }));
    }
    const computed = computeState();
    save();
    return computed;
  }

  function simulateHype({ sku: skuRaw, burstDays, reset = false, days = 3 } = {}) {
    const sku = String(skuRaw || 'SKU-1025').trim().toUpperCase();
    const prod = state.productsSnapshot.find(p => p.sku === sku);
    if (!prod) throw new Error(`Nie znaleziono produktu ${sku}.`);
    const prof = state.profiles[sku] || buildDefaultProfile(prod);
    if (reset) {
      prof.simulatedHype = null;
    } else {
      const baseEval = evaluateProduct(prod, { ...prof, simulatedHype: null }, state.settings, state.seasonalPeaks, state.purchaseOrdersSnapshot);
      const defaultBurst = baseEval.dLong < 1.5
        ? [5, 4, 3]
        : [Math.ceil(baseEval.dLong * 3.1), Math.ceil(baseEval.dLong * 2.8), Math.ceil(baseEval.dLong * 2.5)];
      const cleanBurst = Array.isArray(burstDays) && burstDays.length
        ? burstDays.map(v => Math.max(1, Number(v) || 3))
        : defaultBurst;
      prof.simulatedHype = {
        active: true,
        startedAt: new Date().toISOString(),
        days: Math.max(1, Math.min(14, Number(days) || cleanBurst.length)),
        burstDays: cleanBurst
      };
    }
    state.profiles[sku] = prof;
    const computed = computeState();
    save();
    return {
      ok: true,
      sku,
      reset: Boolean(reset),
      item: computed.items.find(x => x.sku === sku) || null,
      state: computed
    };
  }

  return {
    getState: () => computeState(),
    recalculate,
    updateProductProfile,
    updateSettings,
    simulateHype
  };
}
