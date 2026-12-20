import http from 'node:http';
import {createScanPipeline,createCopyCache} from './scan-pipeline.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  STORE_CATALOG,
  getPlatformMeta,
  getSecretFieldKeys,
  testStoreConnection,
  syncStoreNow,
  generateDemoOrder,
  buildOAuthStartUrl,
  exchangeOAuthCode,
  publishProductToStore,
  updateProductOnStore
} from './stores-connectors.mjs';
import {
  CARRIER_CATALOG,
  getCarrierMeta,
  getCarrierSecretFields,
  getCarrierPublicFields,
  getCarrierAdapter,
  createDefaultAccountConfig,
  createInitialCarriersConfig,
  createInitialCarriersData,
  createEmptyCompanyData,
  evaluateCarrierRules,
  confirmPickupHandover,
  computeCarrierStats,
  generateSampleParcels,
  normalizeInboundItems,
  hydrateSeedInboundItems,
  resolveRampCollisions,
  localDateIso,
  localTimeHm,
  timeToMinutes
} from './carriers-connectors.mjs';
import {
  DEFAULT_COMPANY_ID as AUTO_DEFAULT_COMPANY_ID,
  loadAutomationsStore,
  saveAutomationsStore,
  ensureCompanyAutomations,
  buildCompanyAutomationsState,
  addCustomRule,
  updateRule,
  deleteOrResetRule,
  evaluateEvent,
  runPeriodicSuite,
  decideApproval,
  undoExecutionLog,
  recordPalletMovement,
  runSimulationScenario
} from './automations-engine.mjs';
import { createReorderStore } from './wms-reorder-engine.mjs';
import { createShopifyMailService } from './wms-shopify-mail.mjs';
import { hallRoutes } from './wms-hall-layout.mjs';
import { createOpsStore } from './wms-ops-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const SERVER_VERSION = '2.14.0';
const shopifyCheckOnly = process.argv.includes('--check-shopify');
const DATA_DIR = process.env.WMS_DATA_DIR ? path.resolve(process.env.WMS_DATA_DIR) : __dirname;
if (!shopifyCheckOnly && DATA_DIR !== __dirname) fs.mkdirSync(DATA_DIR, { recursive: true });
const KEY_FILE = path.join(DATA_DIR, '.ai-secret.key');
const CONFIG_FILE = path.join(DATA_DIR, 'ai-config.enc.json');
const STORES_CONFIG_FILE = path.join(DATA_DIR, 'stores-config.enc.json');
const STORES_DATA_FILE = path.join(DATA_DIR, 'stores-data.json');
const CARRIERS_CONFIG_FILE = path.join(DATA_DIR, 'carriers-config.enc.json');
const CARRIERS_DATA_FILE = path.join(DATA_DIR, 'carriers-data.json');
const PRODUCTS_CATALOG_FILE = path.join(DATA_DIR, 'products-catalog.json');
const PRODUCT_IMAGES_DIR = path.join(DATA_DIR, 'product-images');
const LOCAL_CLI_DIR = path.join(DATA_DIR, '.cli-tools');

const DEFAULT_MODELS = {
  opencode: 'opencode/mimo-v2.6-flash-free',
  antigravity: 'gemini-4-hydrogen',
  chatgpt: 'gpt-6-luna',
  claude_account: 'sonnet',
  openrouter: 'openrouter/free',
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
  demo: 'wms-system-v2'
};

const AI_PROVIDER_LABELS = {
  opencode: 'OpenCode (Darmowy AI)',
  antigravity: 'Google Antigravity',
  chatgpt: 'ChatGPT',
  claude_account: 'Claude',
  openrouter: 'OpenRouter',
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic (Claude)',
  demo: 'Tryb testowy'
};

const OPENCODE_FALLBACK_MODELS = [
  'opencode/mimo-v2.6-flash-free',
  'opencode/big-pickle',
  'opencode/deepseek-v4.1-flash-free',
  'opencode/nemotron-3.5-lightning-free',
  'opencode/nemotron-3.5-super-vl-free',
  'opencode/hy4-flash-free',
  'opencode/subq-savant-1.4-free',
  'opencode/flint-v1.1-free',
  'opencode/muse-ember-1.1-free',
  'opencode/iceman-free'
];

// Runtime tracking when a provider returns an explicit quota/rate-limit error during chat
const runtimeQuotaState = new Map();

function normalizeResetIso(raw) {
  if (!raw && raw !== 0) return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{9,13}$/.test(s)) {
    const num = Number(s);
    const ms = num < 1e12 ? num * 1000 : num;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function clampPct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function normalizePercentValue(val, isUsed = false) {
  if (val === undefined || val === null || val === '') return null;
  let n = typeof val === 'string' ? Number(val.replace('%', '').replace(',', '.').trim()) : Number(val);
  if (!Number.isFinite(n)) return null;
  // Fractions like 0.72 -> 72% (unless exact 0 or 1 when already a small percent; handle 0 < n <= 1 for fraction fields explicitly too)
  if (n > 0 && n <= 1) n = n * 100;
  const pct = clampPct(n);
  if (pct === null) return null;
  return isUsed ? Math.max(0, Math.min(100, 100 - pct)) : pct;
}

function makeQuotaWindow({ remainingPct = null, usedPct = null, windowMins = null, resetsAt = '', label = '' } = {}) {
  let rem = remainingPct !== null && remainingPct !== undefined ? clampPct(remainingPct) : null;
  let used = usedPct !== null && usedPct !== undefined ? clampPct(usedPct) : null;
  if (rem === null && used !== null) rem = Math.max(0, Math.min(100, 100 - used));
  if (used === null && rem !== null) used = Math.max(0, Math.min(100, 100 - rem));
  if (rem === null) return null;
  return {
    available: true,
    remainingPct: rem,
    usedPct: used,
    windowMins: windowMins ? Number(windowMins) : null,
    resetsAt: normalizeResetIso(resetsAt),
    label: label || ''
  };
}

function buildQuotaSummary({ provider = '', fiveHour = null, weekly = null, unlimited = false, exhausted = false, exhaustedReason = '', fallbackText = '' } = {}) {
  const rt = provider ? runtimeQuotaState.get(provider) : null;
  const rtActive = rt && (Date.now() - rt.at < 30 * 60 * 1000);

  let fh = fiveHour || null;
  let wk = weekly || null;

  // Clear stale runtime exhaustion if live API now reports fresh remaining > 0
  if (rtActive && ((fh && fh.remainingPct > 0) || (wk && wk.remainingPct > 0)) && !(fh && fh.remainingPct === 0) && !(wk && wk.remainingPct === 0)) {
    runtimeQuotaState.delete(provider);
  } else if (rtActive && rt.exhausted) {
    exhausted = true;
    exhaustedReason = exhaustedReason || rt.reason || 'Wykorzystano limit bieżącego planu AI';
    if (rt.window === '5h' && (!fh || fh.remainingPct > 0)) {
      fh = makeQuotaWindow({ remainingPct: 0, windowMins: 300, resetsAt: rt.resetsAt || fh?.resetsAt || '', label: 'Limit 5h' });
    } else if (rt.window === 'weekly' && (!wk || wk.remainingPct > 0)) {
      wk = makeQuotaWindow({ remainingPct: 0, windowMins: 10080, resetsAt: rt.resetsAt || wk?.resetsAt || '', label: 'Limit tygodniowy' });
    }
  }

  if (fh && fh.remainingPct <= 0) {
    exhausted = true;
    exhaustedReason = exhaustedReason || 'Wykorzystano limit 5-godzinny (0%)';
  }
  if (wk && wk.remainingPct <= 0) {
    exhausted = true;
    exhaustedReason = exhaustedReason || `Wykorzystano ${wk.label ? wk.label.toLowerCase() : 'limit tygodniowy'} (0%)`;
  }

  const parts = [];
  if (fh) parts.push(`5h: ${fh.remainingPct}%`);
  if (wk) {
    const shortLbl = wk.windowMins && wk.windowMins > 11520 ? 'Plan (30d)' : 'Tydzień';
    parts.push(`${shortLbl}: ${wk.remainingPct}%`);
  }
  const text = unlimited
    ? 'Limit: bez ograniczeń'
    : (parts.length ? parts.join(' · ') : (fallbackText || ''));

  return {
    provider,
    unlimited: Boolean(unlimited),
    exhausted: Boolean(exhausted),
    exhaustedReason: exhaustedReason || '',
    fiveHour: fh,
    weekly: wk,
    text,
    checkedAt: new Date().toISOString()
  };
}

function detectQuotaError(status, message) {
  const txt = String(message || '');
  const isQuota = status === 429 || status === 402 || /quota|rate[\s_-]?limit|usage[\s_-]?limit|limit.*(reach|exceed|exhaust|wyczerp|przekrocz)|insufficient[\s_-]?quota|out of (credits|quota)|credit balance|too many requests|wykorzystano limit|skończył się limit|brak środków|free_model_daily_requests/i.test(txt);
  if (!isQuota) return { isQuota: false, window: 'plan' };
  let win = 'plan';
  if (/5[\s-]?h|five[\s-]?hour|5[\s-]?godzin|session limit|burst/i.test(txt)) win = '5h';
  else if (/week|7[\s-]?d|tygodni|monthly|miesi[eę]cz/i.test(txt)) win = 'weekly';
  return { isQuota: true, window: win };
}

function recordRuntimeQuotaError(provider, status, message) {
  const det = detectQuotaError(status, message);
  if (det.isQuota && provider) {
    runtimeQuotaState.set(provider, {
      exhausted: true,
      window: det.window,
      reason: det.window === '5h'
        ? 'Wykorzystano limit 5-godzinny (0%)'
        : det.window === 'weekly'
          ? 'Wykorzystano limit tygodniowy (0%)'
          : 'Wykorzystano limit bieżącego planu AI',
      at: Date.now()
    });
  }
  return det;
}

function parseCodexRateLimits(rlRes) {
  const rl = rlRes?.rateLimits || {};
  const candidates = [];
  const pushWin = (w, hint) => {
    if (!w || typeof w !== 'object') return;
    if (typeof w.usedPercent !== 'number' && typeof w.remainingPercent !== 'number') return;
    candidates.push({ w, hint });
  };
  pushWin(rl.primary, 'primary');
  pushWin(rl.secondary, 'secondary');
  if (rlRes?.rateLimitsByLimitId && typeof rlRes.rateLimitsByLimitId === 'object') {
    for (const entry of Object.values(rlRes.rateLimitsByLimitId)) {
      if (!entry || entry === rl) continue;
      pushWin(entry.primary, 'primary');
      pushWin(entry.secondary, 'secondary');
    }
  }

  let fiveHour = null;
  let weekly = null;
  for (const { w, hint } of candidates) {
    const mins = Number(w.windowDurationMins || w.windowMins || 0);
    const rem = typeof w.remainingPercent === 'number'
      ? clampPct(w.remainingPercent)
      : clampPct(100 - Number(w.usedPercent));
    const used = typeof w.usedPercent === 'number'
      ? clampPct(w.usedPercent)
      : (rem !== null ? 100 - rem : null);
    const resetsAt = normalizeResetIso(w.resetsAt || w.resetAt);

    if (mins > 0 && mins <= 600) {
      if (!fiveHour || rem < fiveHour.remainingPct) {
        fiveHour = makeQuotaWindow({ remainingPct: rem, usedPct: used, windowMins: mins, resetsAt, label: 'Limit 5h' });
      }
    } else if (mins > 600) {
      const lbl = mins <= 11520 ? 'Limit tygodniowy' : `Limit planu (${Math.round(mins / 1440)} dni)`;
      if (!weekly || rem < weekly.remainingPct) {
        weekly = makeQuotaWindow({ remainingPct: rem, usedPct: used, windowMins: mins, resetsAt, label: lbl });
      }
    } else if (hint === 'primary' && !fiveHour) {
      fiveHour = makeQuotaWindow({ remainingPct: rem, usedPct: used, windowMins: 300, resetsAt, label: 'Limit 5h' });
    } else if (hint === 'secondary' && !weekly) {
      weekly = makeQuotaWindow({ remainingPct: rem, usedPct: used, windowMins: 10080, resetsAt, label: 'Limit tygodniowy' });
    }
  }

  const exhausted = rlRes?.ordinaryUsageAllowed === false
    || Boolean(rl.rateLimitReachedType)
    || Boolean(rl.spendControlReached);
  let exhaustedReason = '';
  if (exhausted) {
    const rt = String(rl.rateLimitReachedType || '').toLowerCase();
    if (rt.includes('primary') || rt.includes('five') || rt.includes('5h')) exhaustedReason = 'Wykorzystano limit 5-godzinny';
    else if (rt.includes('secondary') || rt.includes('week')) exhaustedReason = 'Wykorzystano limit tygodniowy';
    else exhaustedReason = 'Osiągnięto limit planu ChatGPT';
  }
  const unlimited = Boolean(rl?.credits?.unlimited);
  const fallbackText = rl?.credits?.balance ? `Kredyty: ${rl.credits.balance}` : '';
  return buildQuotaSummary({ provider: 'chatgpt', fiveHour, weekly, unlimited, exhausted, exhaustedReason, fallbackText });
}

function parseAntigravityUsage(rawJsonText, rawPlainText, activeModel = '') {
  let planLabel = '';
  let fiveHour = null;
  let weekly = null;
  let fallbackText = '';
  const buckets5h = [];
  const bucketsWk = [];
  const bucketsOther = [];

  const classifyEntry = (obj, keyHint = '') => {
    if (!obj || typeof obj !== 'object') return;
    const labelStr = String(obj.window || obj.period || obj.bucket || obj.type || obj.name || obj.group || obj.modelGroup || obj.model || keyHint || '').trim();
    const low = (labelStr + ' ' + keyHint).toLowerCase();

    let rem = null;
    if (obj.remainingFraction !== undefined && obj.remainingFraction !== null) {
      rem = clampPct(Number(obj.remainingFraction) * 100);
    } else if (obj.remaining_fraction !== undefined && obj.remaining_fraction !== null) {
      rem = clampPct(Number(obj.remaining_fraction) * 100);
    } else if (obj.remainingPercent !== undefined && obj.remainingPercent !== null) {
      rem = normalizePercentValue(obj.remainingPercent, false);
    } else if (obj.remaining_percent !== undefined && obj.remaining_percent !== null) {
      rem = normalizePercentValue(obj.remaining_percent, false);
    } else if (obj.remainingPercentage !== undefined && obj.remainingPercentage !== null) {
      rem = normalizePercentValue(obj.remainingPercentage, false);
    } else if (obj.remaining !== undefined && obj.remaining !== null && typeof obj.remaining !== 'object') {
      rem = normalizePercentValue(obj.remaining, false);
    } else if (obj.usedPercent !== undefined && obj.usedPercent !== null) {
      rem = normalizePercentValue(obj.usedPercent, true);
    } else if (obj.used_percent !== undefined && obj.used_percent !== null) {
      rem = normalizePercentValue(obj.used_percent, true);
    } else if (obj.usedFraction !== undefined && obj.usedFraction !== null) {
      rem = clampPct((1 - Number(obj.usedFraction)) * 100);
    } else if (obj.percent !== undefined && obj.percent !== null) {
      rem = normalizePercentValue(obj.percent, false);
    }

    const resetsAt = normalizeResetIso(obj.resetsAt || obj.resetAt || obj.resetTime || obj.reset_time || obj.nextReset || obj.resets_at);
    const durMins = Number(obj.windowDurationMins || obj.windowMinutes || (obj.windowSeconds ? obj.windowSeconds / 60 : 0) || (obj.windowHours ? obj.windowHours * 60 : 0) || 0);

    if (rem === null) return;
    const isModelHit = activeModel && labelStr && low.includes(activeModel.toLowerCase().split('-').slice(0, 2).join('-'));
    const rec = { rem, resetsAt, durMins, labelStr, isModelHit };

    const resetDeltaH = resetsAt ? (new Date(resetsAt).getTime() - Date.now()) / 3600000 : null;
    const is5h = /5\s*h|five.?hour|5.?godz|short|session|burst|primary/.test(low)
      || (durMins > 0 && durMins <= 600)
      || (resetDeltaH !== null && resetDeltaH > -0.2 && resetDeltaH <= 6.5);
    const isWk = /week|7\s*d|7.?day|tygod|long|secondary|weekly/.test(low)
      || (durMins > 600)
      || (resetDeltaH !== null && resetDeltaH > 6.5);

    if (is5h && !/week|7\s*d/.test(low)) buckets5h.push(rec);
    else if (isWk) bucketsWk.push(rec);
    else bucketsOther.push(rec);
  };

  if (rawJsonText) {
    try {
      const raw = rawJsonText.trim();
      const jStart = raw.indexOf('{');
      const aStart = raw.indexOf('[');
      const start = (aStart >= 0 && (jStart < 0 || aStart < jStart)) ? aStart : jStart;
      if (start >= 0) {
        const uj = JSON.parse(raw.slice(start));
        if (uj?.tier || uj?.plan || uj?.planName) {
          planLabel = formatAgyTier(uj.tier || uj.plan || uj.planName) || '';
        }
        if (Array.isArray(uj)) {
          uj.forEach(item => classifyEntry(item));
        } else if (uj && typeof uj === 'object') {
          for (const key of ['fiveHour', 'five_hour', '5h', 'shortWindow', 'primary', 'session', 'weekly', 'sevenDay', 'seven_day', '7d', 'longWindow', 'secondary']) {
            if (uj[key] && typeof uj[key] === 'object') classifyEntry(uj[key], key);
          }
          for (const arrKey of ['quotas', 'limits', 'windows', 'groups', 'models', 'buckets']) {
            if (Array.isArray(uj[arrKey])) {
              uj[arrKey].forEach(item => {
                classifyEntry(item, arrKey);
                if (item && typeof item === 'object') {
                  for (const subK of ['fiveHour', 'five_hour', '5h', 'primary', 'weekly', 'sevenDay', 'seven_day', '7d', 'secondary']) {
                    if (item[subK] && typeof item[subK] === 'object') classifyEntry(item[subK], `${item.name || item.group || ''}_${subK}`);
                  }
                }
              });
            }
          }
        }
      }
    } catch {}
  }

  // Fallback: parse plain text output of `agy usage`
  if (!buckets5h.length && !bucketsWk.length && rawPlainText) {
    const lines = String(rawPlainText).split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/(\d{1,3}(?:[.,]\d+)?)\s*%/);
      if (!m) continue;
      const pctVal = Number(m[1].replace(',', '.'));
      const isUsed = /used|zużyt|wykorzyst/i.test(line) && !/remain|left|pozosta|dostępn/i.test(line);
      const rem = isUsed ? clampPct(100 - pctVal) : clampPct(pctVal);
      if (/5\s*h|5\s*hour|5\s*godz|session/i.test(line)) buckets5h.push({ rem, resetsAt: '', durMins: 300, labelStr: 'Limit 5h', isModelHit: false });
      else if (/week|7\s*d|tygod/i.test(line)) bucketsWk.push({ rem, resetsAt: '', durMins: 10080, labelStr: 'Limit tygodniowy', isModelHit: false });
      else bucketsOther.push({ rem, resetsAt: '', durMins: 0, labelStr: line.slice(0, 28), isModelHit: false });
    }
  }

  const pickBest = arr => {
    if (!arr.length) return null;
    const matched = arr.filter(x => x.isModelHit);
    const pool = matched.length ? matched : arr;
    pool.sort((a, b) => a.rem - b.rem);
    return pool[0];
  };

  const b5 = pickBest(buckets5h) || (bucketsOther.length ? bucketsOther[0] : null);
  const bW = pickBest(bucketsWk) || (bucketsOther.length > 1 ? bucketsOther[1] : null);

  if (b5) fiveHour = makeQuotaWindow({ remainingPct: b5.rem, windowMins: b5.durMins || 300, resetsAt: b5.resetsAt, label: 'Limit 5h' });
  if (bW) weekly = makeQuotaWindow({ remainingPct: bW.rem, windowMins: bW.durMins || 10080, resetsAt: bW.resetsAt, label: 'Limit tygodniowy' });

  const quota = buildQuotaSummary({ provider: 'antigravity', fiveHour, weekly, fallbackText });
  return { planLabel, quota };
}

// OpenRouter enforces a strict limit of 3 items or fewer in the `models` array.
const OPENROUTER_FAST_FREE_CHAIN = [
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
  'openrouter/free'
];

const MIME = {
  '.wasm':'application/wasm', '.onnx':'application/octet-stream',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.txt': 'text/plain; charset=utf-8'
};

/* ==================== Encryption, Atomic Storage & Memory Cache ==================== */

let cachedMasterKey = null;
let cachedMasterKeyMtime = -1;
const jsonFileCache = new Map(); // filePath -> { mtimeMs, data }

function readJsonCached(filePath) {
  try {
    const st = fs.statSync(filePath);
    const hit = jsonFileCache.get(filePath);
    if (hit && hit.mtimeMs === st.mtimeMs) {
      return structuredClone(hit.data);
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    jsonFileCache.set(filePath, { mtimeMs: st.mtimeMs, data: parsed });
    return structuredClone(parsed);
  } catch {
    jsonFileCache.delete(filePath);
    return null;
  }
}

function writeJsonAtomic(filePath, obj, mode = 0o600) {
  if (shopifyCheckOnly) throw new Error('Tryb diagnostyczny nie zapisuje danych.');
  const serialized = JSON.stringify(obj, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode });
    fs.renameSync(tmpPath, filePath);
  } catch {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    fs.writeFileSync(filePath, serialized, { encoding: 'utf8', mode });
  }
  try {
    const st = fs.statSync(filePath);
    jsonFileCache.set(filePath, { mtimeMs: st.mtimeMs, data: structuredClone(obj) });
  } catch {
    jsonFileCache.delete(filePath);
  }
}

function getOrCreateMasterKey() {
  try {
    if (fs.existsSync(KEY_FILE)) {
      const st = fs.statSync(KEY_FILE);
      if (cachedMasterKey && cachedMasterKeyMtime === st.mtimeMs) return cachedMasterKey;
      const raw = fs.readFileSync(KEY_FILE, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(raw)) {
        cachedMasterKey = Buffer.from(raw, 'hex');
        cachedMasterKeyMtime = st.mtimeMs;
        return cachedMasterKey;
      }
    }
  } catch {}
  if (shopifyCheckOnly) throw new Error('Nie można otworzyć zapisanej konfiguracji WMS.');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, key.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  try {
    cachedMasterKeyMtime = fs.statSync(KEY_FILE).mtimeMs;
  } catch {
    cachedMasterKeyMtime = Date.now();
  }
  cachedMasterKey = key;
  return key;
}

function encryptSecret(plaintext) {
  if (!plaintext) return null;
  const key = getOrCreateMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: enc.toString('base64')
  };
}

function decryptSecret(blob) {
  if (!blob || !blob.iv || !blob.tag || !blob.data) return '';
  try {
    const key = getOrCreateMasterKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(blob.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
    const dec = Buffer.concat([decipher.update(Buffer.from(blob.data, 'base64')), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return '';
  }
}

function maskKey(k) {
  if (!k) return '';
  const s = String(k).trim();
  if (s.length <= 8) return '••••' + s.slice(-2);
  return s.slice(0, Math.min(6, s.length - 4)) + '••••' + s.slice(-4);
}

function maskEmail(email) {
  const s = String(email || '').trim();
  if (!s || !s.includes('@')) return '';
  const [user, dom] = s.split('@');
  const safeUser = user.length <= 2 ? user[0] + '••' : user.slice(0, 2) + '•••' + user.slice(-1);
  return `${safeUser}@${dom}`;
}

function isCliProvider(p) {
  return p === 'opencode' || p === 'antigravity' || p === 'chatgpt' || p === 'claude_account';
}

function defaultConfig() {
  return {
    mode: 'cli_account', // 'cli_account' | 'openrouter_oauth' | 'byok'
    provider: 'opencode', // 'opencode' | 'antigravity' | 'chatgpt' | 'claude_account' | 'openrouter' | 'gemini' | 'openai' | 'anthropic'
    model: DEFAULT_MODELS.opencode,
    authType: 'cli_oauth', // 'cli_oauth' | 'oauth_pkce' | 'api_key' | 'none'
    localFastPath: false,
    localFastPathExplicit: true,
    precisionRouter: true,
    precisionProvider: '', // '' (auto) | 'antigravity' | 'chatgpt' | 'claude_account'
    encryptedKey: null,
    keyProvider: '',
    keyMask: '',
    savedMode: '',
    savedProvider: '',
    savedModel: '',
    planLabel: '',
    opencodeGuidelines: '',
    updatedAt: null
  };
}

function loadConfig() {
  const parsed = readJsonCached(CONFIG_FILE);
  if (!parsed || typeof parsed !== 'object') return defaultConfig();
  const merged = { ...defaultConfig(), ...parsed };
  if (merged.precisionRouter === undefined) merged.precisionRouter = true;
  if (merged.mode === 'demo' || merged.provider === 'demo') {
    merged.mode = 'cli_account';
    merged.provider = 'opencode';
    merged.model = DEFAULT_MODELS.opencode;
    merged.authType = 'cli_oauth';
  }
  return merged;
}

function saveConfig(cfg) {
  const next = { ...defaultConfig(), ...cfg, updatedAt: new Date().toISOString() };
  writeJsonAtomic(CONFIG_FILE, next, 0o600);
  return next;
}

function publicConfig(cfg) {
  const hasAnyKey = Boolean(cfg.encryptedKey && decryptSecret(cfg.encryptedKey));
  const hasActiveKey = hasAnyKey && (!cfg.keyProvider || cfg.keyProvider === cfg.provider);
  const cliMode = cfg.mode === 'cli_account' || isCliProvider(cfg.provider);
  const savedProvider = cfg.savedProvider || (hasAnyKey ? (cfg.keyProvider || '') : '');
  const savedMode = cfg.savedMode || (cfg.mode !== 'demo' ? cfg.mode : (hasAnyKey ? (cfg.keyProvider === 'openrouter' ? 'openrouter_oauth' : 'byok') : ''));
  const savedModel = cfg.savedModel || (cfg.mode !== 'demo' ? cfg.model : (DEFAULT_MODELS[savedProvider] || ''));
  const hasSavedAccount = Boolean(hasAnyKey || (savedMode === 'cli_account' && isCliProvider(savedProvider)));

  return {
    mode: cfg.mode,
    provider: cfg.provider,
    model: cfg.model || DEFAULT_MODELS[cfg.provider] || DEFAULT_MODELS.demo,
    authType: cfg.authType,
    localFastPath: false,
    precisionRouter: cfg.precisionRouter === undefined ? true : Boolean(cfg.precisionRouter),
    precisionProvider: ['antigravity', 'chatgpt', 'claude_account'].includes(cfg.precisionProvider) ? cfg.precisionProvider : '',
    hasKey: hasActiveKey,
    hasSavedAccount,
    savedKeyProvider: hasAnyKey ? (cfg.keyProvider || '') : '',
    savedProvider,
    savedMode,
    savedModel,
    keyMask: hasAnyKey ? (cfg.keyMask || '••••') : '',
    planLabel: cfg.planLabel || '',
    opencodeGuidelines: typeof cfg.opencodeGuidelines === 'string' ? cfg.opencodeGuidelines : '',
    connected: cfg.mode === 'demo' ? true : (cliMode ? true : hasActiveKey),
    updatedAt: cfg.updatedAt,
    storage: cliMode ? 'os-keyring-cli' : 'server-aes-256-gcm'
  };
}

/* ==================== HTTP Helpers ==================== */

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readRawBody(req, limitBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limitBytes) {
        const mb = Math.max(1, Math.round(limitBytes / (1024 * 1024)));
        reject(Object.assign(new Error(`Żądanie jest zbyt duże (limit ${mb} MB).`), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function readBody(req, limitBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limitBytes) {
        const mb = Math.max(1, Math.round(limitBytes / (1024 * 1024)));
        reject(Object.assign(new Error(`Żądanie jest zbyt duże (limit ${mb} MB). Zmniejsz liczbę lub rozmiar załączonych zdjęć.`), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Nieprawidłowy format JSON w treści żądania.'));
      }
    });
    req.on('error', reject);
  });
}

function friendlyUpstreamError(provider, status, rawText) {
  let detail = '';
  try {
    const j = JSON.parse(rawText);
    detail = j?.error?.message || j?.message || j?.error || '';
    if (typeof detail === 'object') detail = JSON.stringify(detail);
  } catch {
    detail = String(rawText || '').slice(0, 260);
  }
  const pName = {
    opencode: 'OpenCode (Darmowy AI)',
    antigravity: 'Google Antigravity',
    chatgpt: 'ChatGPT (OpenAI)',
    claude_account: 'Claude (Anthropic)',
    openrouter: 'OpenRouter',
    gemini: 'Google Gemini',
    openai: 'OpenAI',
    anthropic: 'Anthropic (Claude)'
  }[provider] || provider;

  if (status === 401 || status === 403 || (status === 400 && /api[_ ]?key.*(not valid|invalid)|invalid[_ ]?api[_ ]?key/i.test(rawText))) {
    return `${pName}: nieprawidłowy lub wygasły dostęp (${status}). Sprawdź połączenie w Ustawieniach AI.${detail ? ' Szczegóły: ' + detail : ''}`;
  }
  if (status === 402) {
    return `${pName}: brak środków lub limit konta (402). Wybierz darmowy model lub inny plan.${detail ? ' Szczegóły: ' + detail : ''}`;
  }
  if (status === 404) {
    return `${pName}: wybrany model nie jest dostępny (404). Wybierz inny model z listy.${detail ? ' Szczegóły: ' + detail : ''}`;
  }
  if (status === 429) {
    return `${pName}: przekroczony limit zapytań (429). Odczekaj chwilę albo przełącz model.${detail ? ' Szczegóły: ' + detail : ''}`;
  }
  return `${pName}: błąd API (${status}). ${detail || 'Sprawdź połączenie z internetem i wybór modelu.'}`;
}

/* ==================== CLI Binary Discovery & Installation ==================== */

function findExecutable(candidates) {
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function whichCmd(name) {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const r = spawnSync(cmd, [name], { encoding: 'utf8', timeout: 4000, windowsHide: true });
    if (r.status === 0 && r.stdout) {
      const lines = r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      if (process.platform === 'win32') {
        const preferred = lines.find(l => /\.(exe|cmd|bat)$/i.test(l));
        return preferred || lines[0] || null;
      }
      return lines[0] || null;
    }
  } catch {}
  return null;
}

const cliPathCache = new Map(); // provider -> { path, at }
const CLI_PATH_CACHE_TTL_MS = 60 * 1000;

function invalidateCliPathCache(provider = '') {
  if (provider) cliPathCache.delete(provider);
  else cliPathCache.clear();
}

function resolveCliPath(provider) {
  const cached = cliPathCache.get(provider);
  if (cached && (Date.now() - cached.at < CLI_PATH_CACHE_TTL_MS)) {
    if (!cached.path || fs.existsSync(cached.path)) return cached.path;
  }
  const localAppData = process.env.LOCALAPPDATA || '';
  const appData = process.env.APPDATA || '';
  const userProfile = process.env.USERPROFILE || process.env.HOME || '';
  let found = null;

  if (provider === 'opencode') {
    const runtimeRoot = path.join(appData, 'OpenBot', 'provider-runtimes', 'opencode', 'win32-x64');
    const runtimeBins = [];
    try {
      if (appData && fs.existsSync(runtimeRoot)) {
        const cmpVer = (a, b) => {
          const pa = String(a).split(/[^0-9]+/).filter(Boolean).map(Number);
          const pb = String(b).split(/[^0-9]+/).filter(Boolean).map(Number);
          const len = Math.max(pa.length, pb.length);
          for (let i = 0; i < len; i++) {
            const d = (pb[i] || 0) - (pa[i] || 0);
            if (d !== 0) return d;
          }
          return String(b).localeCompare(String(a));
        };
        const dirs = fs.readdirSync(runtimeRoot, { withFileTypes: true })
          .filter(d => d.isDirectory())
          .map(d => d.name)
          .sort(cmpVer);
        for (const ver of dirs) {
          runtimeBins.push(path.join(runtimeRoot, ver, 'bin', 'opencode.exe'));
          runtimeBins.push(path.join(runtimeRoot, ver, 'bin', 'opencode'));
        }
      }
    } catch {}
    found = findExecutable([
      ...runtimeBins,
      path.join(userProfile, '.opencode', 'bin', 'opencode.exe'),
      path.join(userProfile, '.opencode', 'bin', 'opencode'),
      path.join(localAppData, 'opencode', 'opencode.exe'),
      path.join(localAppData, 'opencode', 'bin', 'opencode.exe'),
      path.join(LOCAL_CLI_DIR, 'opencode', 'bin', 'opencode.exe'),
      path.join(LOCAL_CLI_DIR, 'opencode', 'opencode.exe'),
      path.join(LOCAL_CLI_DIR, 'opencode.exe')
    ]) || whichCmd('opencode');
  } else if (provider === 'antigravity') {
    found = findExecutable([
      path.join(localAppData, 'agy', 'bin', 'agy.exe'),
      path.join(LOCAL_CLI_DIR, 'agy', 'agy.exe'),
      path.join(userProfile, '.local', 'bin', 'agy.exe'),
      path.join(userProfile, '.local', 'bin', 'agy')
    ]) || whichCmd('agy');
  } else if (provider === 'chatgpt') {
    const ext = process.platform === 'win32' ? '.cmd' : '';
    found = findExecutable([
      path.join(appData, 'npm', 'codex' + ext),
      path.join(LOCAL_CLI_DIR, 'node_modules', '.bin', 'codex' + ext)
    ]) || whichCmd('codex');
  } else if (provider === 'claude_account') {
    const ext = process.platform === 'win32' ? '.cmd' : '';
    found = findExecutable([
      path.join(appData, 'npm', 'claude' + ext),
      path.join(LOCAL_CLI_DIR, 'node_modules', '.bin', 'claude' + ext),
      path.join(userProfile, '.local', 'bin', 'claude.exe')
    ]) || whichCmd('claude');
  }
  cliPathCache.set(provider, { path: found, at: Date.now() });
  return found;
}

const accountFingerprints=new Map();
function rememberIdentity(provider,value){
  // If the CLI withholds identity, only share results until the next account inspection.
  const id=Array.isArray(value)?value[0]:value;
  accountFingerprints.set(provider,id?crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex'):crypto.randomUUID());
}
let assistantWorkdir;
function emptyWorkspace(){
  if(!assistantWorkdir)assistantWorkdir=fs.mkdtempSync(path.join(os.tmpdir(),'wms-ai-'));
  return assistantWorkdir;
}
function spawnCli(binPath, args, opts = {}) {
  const env={...(opts.env||process.env)};
  for(const key of Object.keys(env))if(/^(?:OPENAI_API_KEY|CODEX_API_KEY|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|GOOGLE_API_KEY|GEMINI_API_KEY|GOOGLE_GENAI_USE_VERTEXAI|CLAUDE_CODE_USE_(?:BEDROCK|VERTEX|FOUNDRY))$/i.test(key))delete env[key];
  opts={...opts,env};
  if(['app-server','acp','-p','--input-format'].includes(args[0]))opts.cwd=emptyWorkspace();
  const isBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(binPath);
  if (isBatch) {
    return spawn('cmd.exe', ['/d', '/s', '/c', binPath, ...args], {
      windowsHide: true,
      ...opts
    });
  }
  return spawn(binPath, args, {
    windowsHide: true,
    ...opts
  });
}

function execCliAsync(binPath, args, { timeoutMs = 25000, input = null, env = null, cwd = null } = {}) {
  return new Promise((resolve, reject) => {
    const spawnOpts = {
      stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      env: env ? { ...process.env, ...env } : process.env
    };
    if (cwd) spawnOpts.cwd = cwd;
    const child = spawnCli(binPath, args, spawnOpts);
    let stdout = '';
    let stderr = '';
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { child.kill(); } catch {}
      reject(new Error(`Przekroczono czas oczekiwania (${Math.round(timeoutMs / 1000)} s).`));
    }, timeoutMs);

    child.stdout.on('data', d => { stdout += d.toString(); });
    child.stderr.on('data', d => { stderr += d.toString(); });
    child.on('error', err => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', code => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code: code ?? 0, stdout, stderr });
    });

    if (input !== null && child.stdin) {
      child.stdin.write(input);
      child.stdin.end();
    }
  });
}

const installJobs = new Map();

function startCliInstall(provider) {
  const existing = installJobs.get(provider);
  if (existing && existing.status === 'running') return existing;

  const job = { provider, status: 'running', message: 'Rozpoczynam instalację…', startedAt: Date.now(), error: '' };
  installJobs.set(provider, job);

  (async () => {
    try {
      if (provider === 'antigravity') {
        job.message = 'Pobieram oficjalny moduł Google Antigravity (agy.exe)…';
        const r = await execCliAsync('powershell.exe', [
          '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
          'irm https://antigravity.google/cli/install.ps1 | iex'
        ], { timeoutMs: 180000 });
        if (r.code !== 0 && !resolveCliPath('antigravity')) {
          throw new Error((r.stderr || r.stdout || 'Instalacja Antigravity nie powiodła się.').slice(0, 260));
        }
      } else if (provider === 'chatgpt') {
        job.message = 'Pobieram oficjalny moduł ChatGPT / OpenAI Codex…';
        fs.mkdirSync(LOCAL_CLI_DIR, { recursive: true });
        const npmBin = whichCmd('npm') || 'npm.cmd';
        const r = await execCliAsync(npmBin, ['install', '--prefix', LOCAL_CLI_DIR, '@openai/codex'], { timeoutMs: 240000 });
        if (r.code !== 0 && !resolveCliPath('chatgpt')) {
          throw new Error((r.stderr || r.stdout || 'Instalacja @openai/codex nie powiodła się.').slice(0, 260));
        }
      } else if (provider === 'claude_account') {
        job.message = 'Pobieram oficjalny moduł Claude Code…';
        fs.mkdirSync(LOCAL_CLI_DIR, { recursive: true });
        const npmBin = whichCmd('npm') || 'npm.cmd';
        const r = await execCliAsync(npmBin, ['install', '--prefix', LOCAL_CLI_DIR, '@anthropic-ai/claude-code'], { timeoutMs: 240000 });
        if (r.code !== 0 && !resolveCliPath('claude_account')) {
          throw new Error((r.stderr || r.stdout || 'Instalacja @anthropic-ai/claude-code nie powiodła się.').slice(0, 260));
        }
      } else {
        throw new Error('Nieznany dostawca do instalacji.');
      }
      invalidateCliPathCache(provider);
      job.status = 'done';
      job.message = 'Zainstalowano pomyślnie.';
    } catch (err) {
      invalidateCliPathCache(provider);
      job.status = 'error';
      job.error = err?.message || String(err);
      job.message = 'Błąd instalacji: ' + job.error;
    }
  })();

  return job;
}

/* ==================== Universal Tool-Calling & Vision Bridge for CLI Providers ==================== */

function parseDataUrlImage(rawUrl) {
  const s = String(rawUrl || '').trim();
  const m = s.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  let mimeType = m[1].toLowerCase();
  if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/gif' ? 'gif' : 'jpg';
  const base64 = m[2].replace(/\s+/g, '');
  return { dataUrl: `data:${mimeType};base64,${base64}`, mimeType, ext, base64 };
}

function extractMessageContentAndImages(content) {
  if (typeof content === 'string') return { text: content, images: [] };
  if (!Array.isArray(content)) return { text: content ? JSON.stringify(content) : '', images: [] };
  const textParts = [];
  const images = [];
  for (const part of content) {
    if (!part || typeof part !== 'object') continue;
    if (part.type === 'text' && part.text) {
      textParts.push(String(part.text));
    } else if (part.type === 'image_url' && part.image_url?.url) {
      const parsed = parseDataUrlImage(part.image_url.url);
      if (parsed) {
        images.push({ ...parsed, name: String(part.name || `obraz-${images.length + 1}.${parsed.ext}`) });
      }
    }
  }
  return { text: textParts.join('\n').trim(), images };
}

function buildCliPromptWithTools(messages, tools = []) {
  const sysParts = [];
  const convLines = [];
  let latestImages = [];
  for (const m of messages) {
    if (m.role === 'system') {
      if (m.content) sysParts.push(String(m.content));
    } else if (m.role === 'user') {
      const { text, images } = extractMessageContentAndImages(m.content);
      if (images.length) latestImages = images;
      const imgNote = images.length ? ` [Załączono ${images.length} obraz(ów): ${images.map(i => i.name).join(', ')}]` : '';
      convLines.push(`Użytkownik: ${(text || 'Przeanalizuj załączony obraz.') + imgNote}`);
    } else if (m.role === 'assistant') {
      if (m.tool_calls?.length) {
        const callsStr = m.tool_calls.map(tc => `${tc.function?.name}(${tc.function?.arguments || '{}'})`).join(', ');
        convLines.push(`Asystent [wywołanie narzędzia]: ${callsStr}`);
      } else if (m.content) {
        convLines.push(`Asystent: ${m.content}`);
      }
    } else if (m.role === 'tool') {
      convLines.push(`Wynik narzędzia ${m.name || ''}: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content || {})}`);
    }
  }

  let toolSpec = '';
  if (Array.isArray(tools) && tools.length > 0) {
    const compactTools = tools.map(({function:f})=>({
      name:f.name,description:f.description,parameters:f.parameters
    }));
    toolSpec = [
      'Bez plików i terminala. Używaj tylko poniższych funkcji WMS. Analizuj załączone obrazy.',
      'Wywołania tylko jako JSON {"tool_calls":[{"name":"funkcja","arguments":{}}]}. Gdy masz dane, odpowiedz zwięźle w wymaganym języku bez JSON.',
      JSON.stringify(compactTools)
    ].join('\n');
  } else {
    toolSpec = 'Bez plików, terminala i narzędzi. Uwzględnij obrazy, język i wymagany format.';
  }

  const baseInstructions = (sysParts.join('\n\n') + '\n' + toolSpec).trim();
  const userTurnText = convLines.join('\n\n');
  return { baseInstructions, userTurnText, images: latestImages };
}

function parseCliAssistantReply(rawText, toolsAllowed = false) {
  const txt = String(rawText || '').trim();
  if (toolsAllowed && txt) {
    let jsonCandidate = txt;
    const fence = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) jsonCandidate = fence[1].trim();
    const firstBrace = jsonCandidate.indexOf('{');
    const lastBrace = jsonCandidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const slice = jsonCandidate.slice(firstBrace, lastBrace + 1);
      if (slice.includes('"tool_calls"')) {
        try {
          const parsed = JSON.parse(slice);
          if (Array.isArray(parsed.tool_calls) && parsed.tool_calls.length) {
            const toolCalls = parsed.tool_calls
              .filter(tc => tc && tc.name)
              .map((tc, idx) => ({
                id: `call_cli_${Date.now()}_${idx}_${crypto.randomBytes(2).toString('hex')}`,
                type: 'function',
                function: {
                  name: String(tc.name),
                  arguments: typeof tc.arguments === 'string' ? tc.arguments : JSON.stringify(tc.arguments || {})
                }
              }));
            if (toolCalls.length) {
              return { role: 'assistant', content: '', tool_calls: toolCalls };
            }
          }
        } catch {}
      }
    }
  }
  return { role: 'assistant', content: txt };
}

/* ==================== 1. Codex App-Server Client (ChatGPT Free / Plus / Pro) ==================== */

function formatChatGptPlan(planType) {
  const map = {
    free: 'ChatGPT Free (darmowy)',
    go: 'ChatGPT Go',
    plus: 'ChatGPT Plus',
    pro: 'ChatGPT Pro',
    prolite: 'ChatGPT Pro Lite',
    promax: 'ChatGPT Pro Max',
    team: 'ChatGPT Team',
    business: 'ChatGPT Business',
    enterprise: 'ChatGPT Enterprise',
    edu: 'ChatGPT Edu',
    edu_plus: 'ChatGPT Edu Plus',
    edu_pro: 'ChatGPT Edu Pro'
  };
  const key = String(planType || '').toLowerCase();
  return map[key] || (planType ? `ChatGPT (${planType})` : 'ChatGPT');
}

class CodexAppClient {
  constructor() {
    this.proc = null;
    this.buf = '';
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    this.readyPromise = null;
    this.loginState = { active: false, status: 'idle', authUrl: '', loginId: '', error: '' };
  }

  async ensureStarted() {
    if (this.proc && !this.proc.killed && this.readyPromise) return this.readyPromise;
    const bin = resolveCliPath('chatgpt');
    if (!bin) throw Object.assign(new Error('Moduł ChatGPT (Codex CLI) nie jest jeszcze zainstalowany.'), { status: 400 });

    this.readyPromise = new Promise((resolve, reject) => {
      const proc = spawnCli(bin, ['app-server', '--stdio'], { stdio: ['pipe', 'pipe', 'pipe'] });
      this.proc = proc;
      this.buf = '';

      proc.stdout.on('data', chunk => {
        this.buf += chunk.toString('utf8');
        let idx;
        while ((idx = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, idx).trim();
          this.buf = this.buf.slice(idx + 1);
          if (!line) continue;
          let msg;
          try { msg = JSON.parse(line); } catch { continue; }
          if (msg.id !== undefined && this.pending.has(msg.id)) {
            const p = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            p.resolve(msg);
          } else if (msg.method) {
            if (msg.method === 'account/login/completed') {
              const ok = Boolean(msg.params?.success);
              this.loginState = {
                active: false,
                status: ok ? 'success' : 'error',
                authUrl: this.loginState.authUrl,
                loginId: msg.params?.loginId || this.loginState.loginId,
                error: ok ? '' : (msg.params?.error || 'Logowanie ChatGPT zostało przerwane.')
              };
            }
            for (const fn of this.listeners) {
              try { fn(msg); } catch {}
            }
          }
        }
      });

      proc.on('exit', () => {
        for (const p of this.pending.values()) p.reject(new Error('Proces ChatGPT (Codex) został zamknięty.'));
        this.pending.clear();
        this.proc = null;
        this.readyPromise = null;
      });

      proc.on('error', err => {
        this.proc = null;
        this.readyPromise = null;
        reject(err);
      });

      this._rawRequest('initialize', {
        clientInfo: { name: 'magazyn-wms', title: 'Magazyn WMS', version: SERVER_VERSION },
        capabilities: {}
      }, 15000).then(res => {
        if (res.error) return reject(new Error(res.error.message || 'Błąd inicjalizacji Codex app-server.'));
        this._rawNotify('initialized', {});
        resolve(res.result);
      }).catch(reject);
    });

    return this.readyPromise;
  }

  _rawNotify(method, params) {
    if (!this.proc || this.proc.killed) return;
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  _rawRequest(method, params, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      if (!this.proc || this.proc.killed) return reject(new Error('Codex app-server nie jest uruchomiony.'));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Przekroczono czas oczekiwania na odpowiedź ChatGPT (${method}).`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: msg => { clearTimeout(timer); resolve(msg); },
        reject: err => { clearTimeout(timer); reject(err); }
      });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  async request(method, params, timeoutMs = 20000) {
    await this.ensureStarted();
    const res = await this._rawRequest(method, params, timeoutMs);
    if (res.error) throw Object.assign(new Error(res.error.message || `Błąd Codex (${method})`), { status: 400 });
    return res.result;
  }

  async inspectAccount() {
    const installed = Boolean(resolveCliPath('chatgpt'));
    if (!installed) {
      return {
        provider: 'chatgpt',
        name: 'ChatGPT (OpenAI)',
        installed: false,
        loggedIn: false,
        planType: '',
        planLabel: 'Nie zainstalowano modułu',
        accountMask: '',
        quotaText: '',
        models: [],
        defaultModel: DEFAULT_MODELS.chatgpt
      };
    }
    try {
      const accRes = await this.request('account/read', { refreshToken: false }, 10000);
      const acc = accRes?.account || null;
      const loggedIn = Boolean(acc && acc.type === 'chatgpt');
      rememberIdentity('chatgpt',[acc?.email,acc?.workspaceName]);
      let models = [];
      let defaultModel = DEFAULT_MODELS.chatgpt;
      let quota = buildQuotaSummary({ provider: 'chatgpt' });
      let quotaText = '';
      let planType = acc?.planType || '';

      if (loggedIn) {
        try {
          const modRes = await this.request('model/list', {}, 10000);
          const list = Array.isArray(modRes?.data) ? modRes.data : [];
          models = list.map(m => ({
            id: m.model || m.id,
            name: m.displayName || m.model || m.id,
            description: m.description || '',
            isDefault: Boolean(m.isDefault),
            tier: planType || 'chatgpt'
          }));
          const def = models.find(m => m.isDefault) || models[0];
          if (def) defaultModel = def.id;
        } catch {}

        try {
          const rlRes = await this.request('account/rateLimits/read', null, 8000);
          if (rlRes?.rateLimits?.planType && !planType) planType = rlRes.rateLimits.planType;
          quota = parseCodexRateLimits(rlRes);
          quotaText = quota.text;
        } catch {}
      }

      return {
        provider: 'chatgpt',
        name: 'ChatGPT (OpenAI)',
        installed: true,
        loggedIn,
        planType,
        planLabel: loggedIn ? formatChatGptPlan(planType) : 'Nie zalogowano',
        accountMask: loggedIn ? maskEmail(acc?.email) : '',
        quota,
        quotaText,
        models,
        defaultModel
      };
    } catch (err) {
      return {
        provider: 'chatgpt',
        name: 'ChatGPT (OpenAI)',
        installed: true,
        loggedIn: false,
        planType: '',
        planLabel: 'Wymagane logowanie',
        accountMask: '',
        quotaText: '',
        models: [],
        defaultModel: DEFAULT_MODELS.chatgpt,
        error: err.message
      };
    }
  }

  async startLogin() {
    await this.ensureStarted();
    this.loginState = { active: true, status: 'pending', authUrl: '', loginId: '', error: '' };
    const res = await this.request('account/login/start', { type: 'chatgpt' }, 15000);
    const authUrl = res?.authUrl || '';
    this.loginState.authUrl = authUrl;
    this.loginState.loginId = res?.loginId || '';
    if (authUrl && process.platform === 'win32') {
      try { spawn('cmd.exe', ['/c', 'start', '', authUrl], { windowsHide: true, detached: true, stdio: 'ignore' }).unref(); } catch {}
    }
    return { ok: true, pending: true, provider: 'chatgpt', authUrl, loginId: res?.loginId || '' };
  }

  async logout() {
    runtimeQuotaState.delete('chatgpt');
    if (!resolveCliPath('chatgpt')) return { ok: true };
    try {
      await this.request('account/logout', null, 10000);
    } catch {}
    this.loginState = { active: false, status: 'idle', authUrl: '', loginId: '', error: '' };
    return { ok: true };
  }

  async chat({ model, messages, tools = [] }) {
    const started = Date.now();
    await this.ensureStarted();
    const { baseInstructions, userTurnText, images } = buildCliPromptWithTools(messages, tools);
    const useModel = (model || DEFAULT_MODELS.chatgpt).trim();

    const th = await this.request('thread/start', {
      model: useModel,
      ephemeral: true,
      cwd: emptyWorkspace(),
      config:{project_doc_max_bytes:0,web_search:'disabled',
        features:{apps:false,plugins:false,shell_tool:false,multi_agent:false,skip_host_skill_discovery:true}},
      approvalPolicy: 'never',
      sandbox: 'read-only',
      baseInstructions
    }, 20000);

    const threadId = th?.thread?.id;
    if (!threadId) throw Object.assign(new Error('ChatGPT nie otworzył sesji rozmowy.'), { status: 502 });

    const tmpPaths = [];
    for (const img of (images || []).slice(0, 6)) {
      const tmpPath = path.join(os.tmpdir(), `wms-ai-img-${crypto.randomUUID()}.${img.ext || 'png'}`);
      fs.writeFileSync(tmpPath, Buffer.from(img.base64, 'base64'));
      tmpPaths.push(tmpPath);
    }

    let deltas = '';
    let thoughtDeltas = '';
    let completedTurn = null, usage=null;
    const timeoutMs = tmpPaths.length ? 65000 : 45000;
    let cleanupTurn;

    try {
      const turnDone = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.listeners.delete(onNotify);
          reject(new Error(`ChatGPT przekroczył czas odpowiedzi (${Math.round(timeoutMs / 1000)} s). Spróbuj ponownie.`));
        }, timeoutMs);

        const onNotify = msg => {
          if(msg.method==='thread/tokenUsage/updated'&&msg.params?.threadId===threadId)
            usage=msg.params.tokenUsage?.last||usage;
          if (msg.method === 'item/agentMessage/delta' && msg.params?.threadId === threadId) {
            deltas += msg.params?.delta || '';
          } else if ((msg.method === 'item/reasoning/summaryTextDelta' || msg.method === 'item/reasoning/textDelta') && msg.params?.threadId === threadId) {
            thoughtDeltas += msg.params?.delta || '';
          } else if (msg.method === 'item/completed' && msg.params?.threadId === threadId) {
            const item = msg.params?.item;
            if (item?.type === 'agentMessage' && item?.text && !deltas) {
              deltas = item.text;
            } else if (item?.type === 'reasoning' && !thoughtDeltas) {
              const sum = Array.isArray(item.summary) ? item.summary.join('\n') : (item.summary || item.text || '');
              if (sum) thoughtDeltas = String(sum);
            }
          } else if (msg.method === 'turn/completed' && msg.params?.threadId === threadId) {
            clearTimeout(timer);
            this.listeners.delete(onNotify);
            completedTurn = msg.params?.turn || null;
            resolve(completedTurn);
          }
        };
        cleanupTurn=()=>{clearTimeout(timer);this.listeners.delete(onNotify)};
        this.listeners.add(onNotify);
      });

      const turnInput = [{ type: 'text', text: userTurnText || 'Przeanalizuj załączony obraz.' }];
      for (const p of tmpPaths) {
        turnInput.push({ type: 'localImage', path: p });
      }

      await this.request('turn/start', {
        threadId,
        model: useModel,
        effort: 'low',
        input: turnInput
      }, 25000);

      await turnDone;
    } finally {
      cleanupTurn?.();
      for (const p of tmpPaths) {
        try { fs.unlinkSync(p); } catch {}
      }
    }
    if (completedTurn?.status === 'failed') {
      const errMsg = completedTurn?.error?.message || 'Nie udało się wygenerować odpowiedzi ChatGPT.';
      const det = recordRuntimeQuotaError('chatgpt', 429, errMsg);
      throw Object.assign(new Error(errMsg), {
        status: det.isQuota ? 429 : 502,
        provider: 'chatgpt',
        quotaExceeded: det.isQuota,
        quotaWindow: det.window
      });
    }

    const assistantMsg = parseCliAssistantReply(deltas, tools.length > 0);
    return {
      provider: 'chatgpt',
      resolvedModel: th?.model || useModel,
      latencyMs: Date.now() - started,
      thinking: thoughtDeltas.trim(),
      message: assistantMsg,
      usage
    };
  }

  stop() {
    try { this.proc?.kill(); } catch {}
    this.proc = null;
    this.readyPromise = null;
  }
}

/* ==================== 2. Google Antigravity ACP Client (antigravity.google) ==================== */

function formatAgyTier(rawTier) {
  if (!rawTier) return '';
  const s = String(typeof rawTier === 'object' ? (rawTier.name || rawTier.tier || rawTier.plan || rawTier.label || '') : rawTier).trim();
  if (!s) return '';
  const low = s.toLowerCase();
  if (low.includes('ultra')) return 'Google AI Ultra';
  if (low.includes('pro')) return 'Google AI Pro';
  if (low.includes('enterprise')) return 'Gemini Enterprise';
  if (low.includes('plus')) return 'Google AI Plus';
  if (low.includes('free') || low.includes('standard')) return 'Google Antigravity Free (darmowy)';
  return s;
}

class AntigravityAcpClient {
  constructor() {
    this.proc = null;
    this.buf = '';
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    this.readyPromise = null;
    this.loginState = { active: false, status: 'idle', authUrl: '', error: '' };
  }

  async ensureStarted() {
    if (this.proc && !this.proc.killed && this.readyPromise) return this.readyPromise;
    const bin = resolveCliPath('antigravity');
    if (!bin) throw Object.assign(new Error('Moduł Google Antigravity (agy) nie jest jeszcze zainstalowany.'), { status: 400 });

    this.readyPromise = new Promise((resolve, reject) => {
      const proc = spawnCli(bin, ['acp', '--stdio'], { stdio: ['pipe', 'pipe', 'pipe'] });
      this.proc = proc;
      this.buf = '';

      proc.stdout.on('data', chunk => {
        this.buf += chunk.toString('utf8');
        let idx;
        while ((idx = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, idx).trim();
          this.buf = this.buf.slice(idx + 1);
          if (!line) continue;
          let msg;
          try { msg = JSON.parse(line); } catch { continue; }

          // Server->Client request (e.g., permission prompt for disk/shell): always cancel safely so WMS chat stays pure
          if (msg.id !== undefined && msg.method && !this.pending.has(msg.id)) {
            const reply = msg.method.includes('permission')
              ? { jsonrpc: '2.0', id: msg.id, result: { outcome: { outcome: 'cancelled' } } }
              : { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not handled by WMS client' } };
            try { proc.stdin.write(JSON.stringify(reply) + '\n'); } catch {}
            continue;
          }

          if (msg.id !== undefined && this.pending.has(msg.id)) {
            const p = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            p.resolve(msg);
          } else if (msg.method) {
            for (const fn of this.listeners) {
              try { fn(msg); } catch {}
            }
          }
        }
      });

      proc.stderr.on('data', chunk => {
        const s = chunk.toString('utf8');
        const urlM = s.match(/https:\/\/[^\s"'<>]+/);
        if (urlM && this.loginState.active && !this.loginState.authUrl) {
          this.loginState.authUrl = urlM[0];
        }
      });

      proc.on('exit', () => {
        for (const p of this.pending.values()) p.reject(new Error('Proces Google Antigravity ACP został zamknięty.'));
        this.pending.clear();
        this.proc = null;
        this.readyPromise = null;
      });

      proc.on('error', err => {
        this.proc = null;
        this.readyPromise = null;
        reject(err);
      });

      this._rawRequest('initialize', {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: 'magazyn-wms', version: SERVER_VERSION }
      }, 15000).then(res => {
        if (res.error) return reject(new Error(res.error.message || 'Błąd inicjalizacji Antigravity ACP.'));
        resolve(res.result);
      }).catch(reject);
    });

    return this.readyPromise;
  }

  _rawRequest(method, params, timeoutMs = 25000) {
    return new Promise((resolve, reject) => {
      if (!this.proc || this.proc.killed) return reject(new Error('Antigravity ACP nie jest uruchomiony.'));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Przekroczono czas oczekiwania na Google Antigravity (${method}).`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: msg => { clearTimeout(timer); resolve(msg); },
        reject: err => { clearTimeout(timer); reject(err); }
      });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  async request(method, params, timeoutMs = 25000) {
    await this.ensureStarted();
    const res = await this._rawRequest(method, params, timeoutMs);
    if (res.error) throw Object.assign(new Error(res.error.message || `Błąd Antigravity (${method})`), { code: res.error.code, status: res.error.code === -32000 ? 401 : 400 });
    return res.result;
  }

  async inspectAccount() {
    const bin = resolveCliPath('antigravity');
    if (!bin) {
      return {
        provider: 'antigravity',
        name: 'Google Antigravity',
        installed: false,
        loggedIn: false,
        planType: '',
        planLabel: 'Nie zainstalowano modułu',
        accountMask: '',
        quotaText: '',
        models: [],
        defaultModel: DEFAULT_MODELS.antigravity
      };
    }

    let loggedIn = false;
    try {
      const st = await execCliAsync(bin, ['login', '--status'], { timeoutMs: 7000 });
      loggedIn = st.code === 0;
      rememberIdentity('antigravity',st.stdout.match(/[\w.+-]+@[\w.-]+/)?.[0]||'');
    } catch {
      loggedIn = false;
    }

    if (!loggedIn) {
      return {
        provider: 'antigravity',
        name: 'Google Antigravity',
        installed: true,
        loggedIn: false,
        planType: '',
        planLabel: 'Nie zalogowano',
        accountMask: '',
        quotaText: '',
        models: [],
        defaultModel: DEFAULT_MODELS.antigravity
      };
    }

    let planLabel = 'Konto Google (Antigravity)';
    let planType = 'antigravity';
    let quotaText = '';
    let models = [];
    let defaultModel = DEFAULT_MODELS.antigravity;

    // 1. Inspect via ACP session/new (returns tier + configOptions/models directly from user's Google account)
    try {
      const sess = await this.request('session/new', { cwd: emptyWorkspace(), mcpServers: [] }, 15000);
      const agMeta = sess?._meta?.antigravity || {};
      if (agMeta.tier || agMeta.plan) {
        const fmt = formatAgyTier(agMeta.tier || agMeta.plan);
        if (fmt) planLabel = fmt;
        planType = String(agMeta.tier || agMeta.plan || 'antigravity');
      }
      const cfgModel = (sess?.configOptions || []).find(o => o.id === 'model' || o.category === 'model');
      if (cfgModel && Array.isArray(cfgModel.options) && cfgModel.options.length) {
        models = cfgModel.options.map(opt => ({
          id: opt.value || opt.id,
          name: opt.name || opt.label || opt.value,
          description: opt.description || '',
          isDefault: (opt.value || opt.id) === cfgModel.currentValue
        }));
        if (cfgModel.currentValue) defaultModel = cfgModel.currentValue;
      } else if (Array.isArray(sess?.models?.availableModels)) {
        models = sess.models.availableModels.map(m => ({
          id: m.modelId || m.id,
          name: m.name || m.modelId || m.id,
          description: m.description || '',
          isDefault: (m.modelId || m.id) === sess.models.currentModelId
        }));
        if (sess.models.currentModelId) defaultModel = sess.models.currentModelId;
      }
      if (sess?.sessionId) {
        try { await this.request('session/close', { sessionId: sess.sessionId }, 4000); } catch {}
      }
    } catch {}

    // 2. Complement with `agy models` if ACP didn't return list
    if (!models.length) {
      try {
        const mr = await execCliAsync(bin, ['models'], { timeoutMs: 12000 });
        if (mr.code === 0 && mr.stdout) {
          const lines = mr.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
          for (const line of lines) {
            if (/^(fetching|available|model|---)/i.test(line)) continue;
            const m = line.match(/^([a-z0-9][a-z0-9._\-:/]+)\s*(?:[-–|]\s*(.+))?$/i);
            if (m && !models.some(x => x.id === m[1])) {
              models.push({ id: m[1], name: (m[2] || m[1]).trim(), description: '', isDefault: models.length === 0 });
            }
          }
          if (models.length) defaultModel = models[0].id;
        }
      } catch {}
    }

    // 3. Read real quotas (5h & weekly) & tier from `agy usage --json` (with plain-text fallback)
    let quota = buildQuotaSummary({ provider: 'antigravity' });
    try {
      const cfgCur = loadConfig();
      const ur = await execCliAsync(bin, ['usage', '--json'], { timeoutMs: 12000 });
      let rawJson = ur.code === 0 ? (ur.stdout || '') : '';
      let rawTxt = '';
      let parsedU = parseAntigravityUsage(rawJson, '', cfgCur.model || defaultModel);
      if (!parsedU.quota.fiveHour && !parsedU.quota.weekly) {
        const ut = await execCliAsync(bin, ['usage'], { timeoutMs: 10000 });
        if (ut.code === 0 && ut.stdout) {
          rawTxt = ut.stdout;
          parsedU = parseAntigravityUsage(rawJson, rawTxt, cfgCur.model || defaultModel);
        }
      }
      if (parsedU.planLabel) planLabel = parsedU.planLabel;
      quota = parsedU.quota;
      quotaText = quota.text;
    } catch {}

    // Infer tier from available models if API didn't spell it out
    if (planLabel === 'Konto Google (Antigravity)' && models.length) {
      const hasNeon = models.some(m => /neon|carbon|opus|sonnet/i.test(m.id + ' ' + m.name));
      planLabel = hasNeon ? 'Google AI Pro / Ultra' : 'Google Antigravity Free (darmowy)';
    }

    return {
      provider: 'antigravity',
      name: 'Google Antigravity',
      installed: true,
      loggedIn: true,
      planType,
      planLabel,
      accountMask: '',
      quota,
      quotaText,
      models,
      defaultModel
    };
  }

  async startLogin() {
    const bin = resolveCliPath('antigravity');
    if (!bin) throw Object.assign(new Error('Moduł Google Antigravity nie jest zainstalowany.'), { status: 400 });

    this.loginState = { active: true, status: 'pending', authUrl: '', error: '' };

    // Use ACP `authenticate({ methodId: "oauth-personal" })`, which directly triggers Google / antigravity.google browser OAuth
    (async () => {
      try {
        await this.ensureStarted();
        const res = await this._rawRequest('authenticate', { methodId: 'oauth-personal' }, 300000);
        if (res.error) throw new Error(res.error.message || 'Logowanie Google Antigravity nie powiodło się.');
        this.loginState = { active: false, status: 'success', authUrl: this.loginState.authUrl, error: '' };
      } catch (err) {
        // Fallback: try `agy login` directly if ACP authenticate isn't supported
        try {
          const r = await execCliAsync(bin, ['login'], { timeoutMs: 240000 });
          if (r.code === 0) {
            this.loginState = { active: false, status: 'success', authUrl: '', error: '' };
            return;
          }
          throw new Error(r.stderr || r.stdout || err.message);
        } catch (err2) {
          this.loginState = { active: false, status: 'error', authUrl: this.loginState.authUrl, error: err2?.message || err.message };
        }
      }
    })();

    return { ok: true, pending: true, provider: 'antigravity', message: 'Otwieram logowanie przez konto Google (antigravity.google) w przeglądarce…' };
  }

  async logout() {
    runtimeQuotaState.delete('antigravity');
    const bin = resolveCliPath('antigravity');
    this.stop();
    if (bin) {
      try { await execCliAsync(bin, ['logout'], { timeoutMs: 10000 }); } catch {}
    }
    this.loginState = { active: false, status: 'idle', authUrl: '', error: '' };
    return { ok: true };
  }

  async chat({ model, messages, tools = [] }) {
    const started = Date.now();
    const { baseInstructions, userTurnText, images } = buildCliPromptWithTools(messages, tools);
    const fullPrompt = `${baseInstructions}\n\n---\n${userTurnText}`;
    const useModel = (model || DEFAULT_MODELS.antigravity).trim();

    let promptSent=false;
    // Primary path: warm ACP session
    try {
      await this.ensureStarted();
      const sess = await this.request('session/new', { cwd: emptyWorkspace(), mcpServers: [] }, 20000);
      const sessionId = sess?.sessionId;
      if (!sessionId) throw new Error('Brak sessionId w Antigravity ACP.');

      // Apply requested model
      if (useModel) {
        try {
          await this.request('session/set_config_option', { sessionId, configId: 'model', value: useModel }, 8000);
        } catch {
          try { await this.request('session/set_model', { sessionId, modelId: useModel }, 8000); } catch {}
        }
        // Keep latency snappy for warehouse chat
        try {
          await this.request('session/set_config_option', { sessionId, configId: 'thought_level', value: 'low' }, 5000);
        } catch {}
      }

      let chunks = '';
      let thoughtChunks = '', usage=null;
      const onNotify = msg => {
        if (msg.method === 'session/update' && msg.params?.sessionId === sessionId) {
          const upd = msg.params?.update || msg.params;
          const kind = upd?.sessionUpdate || upd?.type;
          if (kind === 'agent_message_chunk' || kind === 'agent_message') {
            const c = upd?.content;
            if (typeof c === 'string') chunks += c;
            else if (c?.text) chunks += c.text;
            else if (Array.isArray(c)) chunks += c.map(x => x?.text || '').join('');
          } else if (kind === 'agent_thought_chunk' || kind === 'agent_thought' || kind === 'thought') {
            const c = upd?.content;
            if (typeof c === 'string') thoughtChunks += c;
            else if (c?.text) thoughtChunks += c.text;
            else if (Array.isArray(c)) thoughtChunks += c.map(x => x?.text || '').join('');
          }
        }
      };
      this.listeners.add(onNotify);
      try {
        const promptBlocks = [{ type: 'text', text: fullPrompt }];
        for (const img of (images || []).slice(0, 6)) {
          promptBlocks.push({ type: 'image', mimeType: img.mimeType, data: img.base64 });
        }
        promptSent=true;
        const pr = await this.request('session/prompt', {
          sessionId,
          prompt: promptBlocks
        }, 65000);
        usage=pr?.usage||null;
        if (!chunks && typeof pr?.text === 'string') chunks = pr.text;
      } finally {
        this.listeners.delete(onNotify);
        try { await this.request('session/close', { sessionId }, 4000); } catch {}
      }

      const assistantMsg = parseCliAssistantReply(chunks, tools.length > 0);
      return {
        provider: 'antigravity',
        resolvedModel: useModel,
        latencyMs: Date.now() - started,
        thinking: thoughtChunks.trim(),
        message: assistantMsg,
        usage
      };
    } catch (acpErr) {
      if (acpErr?.status === 401 || acpErr?.code === -32000) {
        throw Object.assign(new Error('Konto Google Antigravity wymaga ponownego zalogowania. Kliknij „Połącz przez Google (Antigravity)” w Ustawieniach AI.'), { status: 401 });
      }
      const detAcp = recordRuntimeQuotaError('antigravity', acpErr?.status || 0, acpErr?.message);
      if (detAcp.isQuota) {
        throw Object.assign(new Error(acpErr.message || 'Wykorzystano limit planu Google Antigravity.'), {
          status: 429,
          provider: 'antigravity',
          quotaExceeded: true,
          quotaWindow: detAcp.window
        });
      }
      if(promptSent || images.length)throw acpErr;
      // Fallback: headless `agy -p --output-format json`
      const bin = resolveCliPath('antigravity');
      if (!bin) throw acpErr;
      const args = ['-p', fullPrompt, '--output-format', 'json', '--disable-slash-commands', '--effort', 'low'];
      if (useModel) args.push('--model', useModel);
      const r = await execCliAsync(bin, args, { timeoutMs: 60000 });
      if (r.code !== 0) {
        const em = (r.stderr || r.stdout || acpErr.message).slice(0, 260);
        const det = recordRuntimeQuotaError('antigravity', 0, em);
        throw Object.assign(new Error(em), {
          status: det.isQuota ? 429 : 502,
          provider: 'antigravity',
          quotaExceeded: det.isQuota,
          quotaWindow: det.window
        });
      }
      let replyText = r.stdout.trim();
      try {
        const j = JSON.parse(replyText);
        replyText = j.response || j.result || j.text || replyText;
      } catch {}
      return {
        provider: 'antigravity',
        resolvedModel: useModel,
        latencyMs: Date.now() - started,
        thinking: '',
        message: parseCliAssistantReply(replyText, tools.length > 0),
        usage: null
      };
    }
  }

  stop() {
    try { this.proc?.kill(); } catch {}
    this.proc = null;
    this.readyPromise = null;
  }
}

/* ==================== 3. Claude Account CLI Client (claude.ai Free / Pro / Max) ==================== */

const claudeLoginState = { active: false, status: 'idle', authUrl: '', error: '' };

function formatClaudePlan(subType) {
  const m = {
    pro: 'Claude Pro',
    max: 'Claude Max',
    team: 'Claude Team',
    enterprise: 'Claude Enterprise',
    free: 'Claude Free'
  };
  const key = String(subType || '').toLowerCase();
  return m[key] || (subType ? `Claude (${subType})` : 'Konto Claude');
}

async function inspectClaudeAccount() {
  const bin = resolveCliPath('claude_account');
  if (!bin) {
    return {
      provider: 'claude_account',
      name: 'Claude (Anthropic)',
      installed: false,
      loggedIn: false,
      planType: '',
      planLabel: 'Nie zainstalowano modułu',
      accountMask: '',
      quotaText: '',
      models: [],
      defaultModel: DEFAULT_MODELS.claude_account
    };
  }
  try {
    const r = await execCliAsync(bin, ['auth', 'status', '--json'], { timeoutMs: 8000 });
    const raw = (r.stdout || '').trim();
    const j = raw ? JSON.parse(raw) : {};
    const loggedIn = Boolean(j.loggedIn)&&!/api.?key|bedrock|vertex|foundry/i.test(j.authMethod||'');
    rememberIdentity('claude_account',[j.email,j.orgId]);
    const subType = j.subscriptionType || '';
    const models = loggedIn ? [
      { id: 'sonnet', name: 'Claude Sonnet (zalecany)', description: 'Najlepszy balans szybkości i jakości', isDefault: true },
      { id: 'haiku', name: 'Claude Haiku (najszybszy)', description: 'Ekspresowe odpowiedzi magazynowe', isDefault: false },
      { id: 'opus', name: 'Claude Opus (najmocniejszy)', description: 'Złożone analizy i raporty', isDefault: false }
    ] : [];

    const quota = buildQuotaSummary({
      provider: 'claude_account',
      fallbackText: loggedIn && j.authMethod ? `Metoda: ${j.authMethod}` : ''
    });

    return {
      provider: 'claude_account',
      name: 'Claude (Anthropic)',
      installed: true,
      loggedIn,
      planType: subType,
      planLabel: loggedIn ? formatClaudePlan(subType) : 'Nie zalogowano',
      accountMask: loggedIn ? maskEmail(j.email) : '',
      quota,
      quotaText: quota.text,
      models,
      defaultModel: 'sonnet'
    };
  } catch (err) {
    return {
      provider: 'claude_account',
      name: 'Claude (Anthropic)',
      installed: true,
      loggedIn: false,
      planType: '',
      planLabel: 'Nie zalogowano',
      accountMask: '',
      quotaText: '',
      models: [],
      defaultModel: 'sonnet',
      error: err.message
    };
  }
}

async function startClaudeLogin() {
  const bin = resolveCliPath('claude_account');
  if (!bin) throw Object.assign(new Error('Moduł Claude Code nie jest zainstalowany.'), { status: 400 });
  claudeLoginState.active = true;
  claudeLoginState.status = 'pending';
  claudeLoginState.authUrl = '';
  claudeLoginState.error = '';

  const child = spawnCli(bin, ['auth', 'login', '--claudeai'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const grabUrl = d => {
    const m = d.toString('utf8').match(/https:\/\/[^\s"'<>]+/);
    if (m && !claudeLoginState.authUrl) claudeLoginState.authUrl = m[0];
  };
  child.stdout.on('data', grabUrl);
  child.stderr.on('data', grabUrl);
  child.on('close', async code => {
    const st = await inspectClaudeAccount();
    claudeLoginState.active = false;
    if (st.loggedIn || code === 0) {
      claudeLoginState.status = 'success';
      claudeLoginState.error = '';
    } else {
      claudeLoginState.status = 'error';
      claudeLoginState.error = 'Logowanie do konta Claude zostało przerwane lub nie powiodło się.';
    }
  });

  return { ok: true, pending: true, provider: 'claude_account', message: 'Otwieram logowanie do konta Claude (claude.ai) w przeglądarce…' };
}

async function chatViaClaudeAccount({ model, messages, tools = [] }) {
  const started = Date.now();
  const bin = resolveCliPath('claude_account');
  if (!bin) throw Object.assign(new Error('Moduł Claude Code nie jest zainstalowany.'), { status: 400 });
  const { baseInstructions, userTurnText, images } = buildCliPromptWithTools(messages, tools);
  const useModel = (model || 'sonnet').trim();

  let r;
  if (images && images.length > 0) {
    const streamArgs = [
      '--input-format', 'stream-json',
      '--output-format', 'json',
      '--model', useModel,
      '--tools', '',
      '--disable-slash-commands',
      '--no-session-persistence',
      '--system-prompt', baseInstructions
    ];
    const contentBlocks = [{ type: 'text', text: userTurnText || 'Przeanalizuj załączony obraz.' }];
    for (const img of images.slice(0, 6)) {
      contentBlocks.push({
        type: 'image',
        source: { type: 'base64', media_type: img.mimeType, data: img.base64 }
      });
    }
    const stdinPayload = JSON.stringify({
      type: 'user',
      message: { role: 'user', content: contentBlocks }
    }) + '\n';
    r = await execCliAsync(bin, streamArgs, { timeoutMs: 60000, input: stdinPayload });
  } else {
    const args = [
      '-p', userTurnText || 'Cześć',
      '--model', useModel,
      '--output-format', 'json',
      '--tools', '',
      '--disable-slash-commands',
      '--no-session-persistence',
      '--system-prompt', baseInstructions
    ];
    r = await execCliAsync(bin, args, { timeoutMs: 55000 });
  }
  if (r.code !== 0) {
    const em = (r.stderr || r.stdout || 'Błąd wywołania konta Claude.').slice(0, 260);
    const det = recordRuntimeQuotaError('claude_account', 0, em);
    throw Object.assign(new Error(em), {
      status: det.isQuota ? 429 : 502,
      provider: 'claude_account',
      quotaExceeded: det.isQuota,
      quotaWindow: det.window
    });
  }
  let replyText = r.stdout.trim();
  let resolvedModel = useModel, usage=null;
  try {
    const j = JSON.parse(replyText);
    if (j.is_error) {
      const em = j.result || 'Błąd odpowiedzi Claude.';
      const det = recordRuntimeQuotaError('claude_account', 0, em);
      throw Object.assign(new Error(em), {
        status: det.isQuota ? 429 : 502,
        provider: 'claude_account',
        quotaExceeded: det.isQuota,
        quotaWindow: det.window
      });
    }
    usage=j.usage||null;
    replyText = j.result || '';
    if (j.modelUsage && typeof j.modelUsage === 'object') {
      const keys = Object.keys(j.modelUsage);
      if (keys.length) resolvedModel = keys[0];
    }
  } catch (e) {
    if (e.quotaExceeded || (e.message && replyText.includes('"is_error":true'))) throw e;
  }
  return {
    provider: 'claude_account',
    resolvedModel,
    latencyMs: Date.now() - started,
    message: parseCliAssistantReply(replyText, tools.length > 0),
    usage
  };
}

function formatOpenCodeModelLabel(id) {
  const custom = {
    'opencode/big-pickle': 'Big Pickle (zalecany · 0 zł)',
    'opencode/deepseek-v4.1-flash-free': 'DeepSeek v4.1 Flash Free (0 zł)',
    'opencode/mimo-v2.6-flash-free': 'MiMo v2.6 Flash Free (szybki · 0 zł)',
    'opencode/nemotron-3.5-lightning-free': 'Nemotron 3.5 Lightning Free (0 zł)',
    'opencode/nemotron-3.5-super-vl-free': 'Nemotron 3.5 Super VL Free (obrazy · 0 zł)',
    'opencode/hy4-flash-free': 'HY4 Flash Free (0 zł)',
    'opencode/subq-savant-1.4-free': 'SubQ Savant 1.4 Free (0 zł)',
    'opencode/flint-v1.1-free': 'Flint v1.1 Free (0 zł)',
    'opencode/muse-ember-1.1-free': 'Muse Ember 1.1 Free (0 zł)',
    'opencode/iceman-free': 'Iceman Free (0 zł)'
  };
  if (custom[id]) return custom[id];
  const short = String(id || '').replace(/^opencode\//i, '');
  return `${short} (darmowy · 0 zł)`;
}

async function inspectOpenCodeAccount() {
  const bin = resolveCliPath('opencode');
  if (!bin) {
    const quota = buildQuotaSummary({
      provider: 'opencode',
      unlimited: false,
      fallbackText: 'Moduł opencode.exe nie został znaleziony'
    });
    return {
      provider: 'opencode',
      name: 'OpenCode (Darmowy AI)',
      installed: false,
      loggedIn: false,
      planType: '',
      planLabel: 'Nie zainstalowano modułu',
      accountMask: '',
      quota,
      quotaText: quota.text,
      models: [],
      defaultModel: DEFAULT_MODELS.opencode
    };
  }

  let ids = [];
  try {
    const r = await execCliAsync(bin, ['models'], { timeoutMs: 8000, cwd: emptyWorkspace() });
    if (r.code === 0 && r.stdout) {
      const seen = new Set();
      for (const rawLine of r.stdout.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (/^opencode\/[a-z0-9._-]+$/i.test(line) && !seen.has(line)) {
          seen.add(line);
          ids.push(line);
        }
      }
    }
  } catch {}
  if (!ids.length) ids = [...OPENCODE_FALLBACK_MODELS];
  if (ids.includes(DEFAULT_MODELS.opencode)) {
    ids = [DEFAULT_MODELS.opencode, ...ids.filter(id => id !== DEFAULT_MODELS.opencode)];
  }
  const models = ids.map(id => ({
    id,
    name: formatOpenCodeModelLabel(id),
    description: 'Darmowy model OpenCode · 0 zł · bez logowania',
    isDefault: id === DEFAULT_MODELS.opencode,
    free: true
  }));

  rememberIdentity('opencode', ['opencode-local-free', bin]);
  const quota = buildQuotaSummary({
    provider: 'opencode',
    unlimited: true,
    fallbackText: 'Darmowe modele · bez logowania'
  });

  return {
    provider: 'opencode',
    name: 'OpenCode (Darmowy AI)',
    installed: true,
    loggedIn: true,
    planType: 'free',
    planLabel: 'OpenCode Free (bez logowania)',
    accountMask: 'Lokalne CLI · bez konta',
    quota,
    quotaText: quota.text || 'Darmowe modele · bez logowania',
    models,
    defaultModel: DEFAULT_MODELS.opencode
  };
}

async function chatViaOpenCode({ model, messages, tools = [] }) {
  const started = Date.now();
  const bin = resolveCliPath('opencode');
  if (!bin) throw Object.assign(new Error('Moduł OpenCode CLI (opencode.exe) nie został znaleziony.'), { status: 400 });

  const { baseInstructions, userTurnText, images } = buildCliPromptWithTools(messages, tools);
  const useModel = (model || DEFAULT_MODELS.opencode || 'opencode/mimo-v2.6-flash-free').trim();
  const fullPrompt = [baseInstructions, userTurnText].filter(Boolean).join('\n\n') || 'Cześć';

  const tmpFiles = [];
  try {
    const args = ['run', '--standalone', '--format', 'json', '--archived', '-m', useModel];
    for (const img of (images || []).slice(0, 6)) {
      const ext = img.ext || 'jpg';
      const imgPath = path.join(os.tmpdir(), `wms-oc-img-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`);
      fs.writeFileSync(imgPath, Buffer.from(img.base64, 'base64'));
      tmpFiles.push(imgPath);
      args.push('-f', imgPath);
    }

    if (fullPrompt.length > 3800) {
      const promptPath = path.join(os.tmpdir(), `wms-oc-prompt-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.txt`);
      fs.writeFileSync(promptPath, fullPrompt, 'utf8');
      tmpFiles.push(promptPath);
      args.push('-f', promptPath);
      args.push('Przeczytaj załączony plik z pełnymi instrukcjami i treścią rozmowy, a następnie odpowiedz dokładnie zgodnie z tymi instrukcjami.');
    } else {
      args.push(fullPrompt);
    }

    const r = await execCliAsync(bin, args, { timeoutMs: 240000, cwd: emptyWorkspace() });

    const textParts = [];
    const thinkingParts = [];
    let usage = null;
    let ndjsonErr = '';
    for (const rawLine of String(r.stdout || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || !line.startsWith('{')) continue;
      try {
        const obj = JSON.parse(line);
        if (obj.type === 'text' && obj.part?.text) {
          textParts.push(String(obj.part.text));
        } else if (obj.type === 'reasoning' && obj.part?.text) {
          thinkingParts.push(String(obj.part.text));
        } else if (obj.type === 'step_finish' && obj.part?.tokens) {
          usage = obj.part.tokens;
        } else if (obj.type === 'error') {
          ndjsonErr = obj.error?.data?.message || obj.error?.message || obj.message || JSON.stringify(obj.error || obj);
        }
      } catch {}
    }

    const replyText = textParts.join('').trim();
    if (r.code !== 0 && !replyText) {
      const em = (ndjsonErr || r.stderr || r.stdout || 'Błąd wywołania OpenCode CLI.').slice(0, 300);
      const det = recordRuntimeQuotaError('opencode', 0, em);
      throw Object.assign(new Error(em), {
        status: det.isQuota ? 429 : 502,
        provider: 'opencode',
        quotaExceeded: det.isQuota,
        quotaWindow: det.window
      });
    }
    if (!replyText && ndjsonErr) {
      throw Object.assign(new Error(String(ndjsonErr).slice(0, 300)), { status: 502, provider: 'opencode' });
    }

    return {
      provider: 'opencode',
      resolvedModel: useModel,
      latencyMs: Date.now() - started,
      message: parseCliAssistantReply(replyText, tools.length > 0),
      thinking: thinkingParts.join('\n').trim() || undefined,
      usage
    };
  } finally {
    for (const fp of tmpFiles) {
      try { fs.unlinkSync(fp); } catch {}
    }
  }
}

const codexClient = new CodexAppClient();
const agyClient = new AntigravityAcpClient();

const providerInspectCache = new Map(); // provider -> { at, data, inFlight }
const PROVIDER_INSPECT_TTL_MS = 8000;

function invalidateProviderInspectCache(provider = '') {
  if (provider) providerInspectCache.delete(provider);
  else providerInspectCache.clear();
}

async function inspectCliProviderCached(provider, force = false) {
  const nowMs = Date.now();
  const entry = providerInspectCache.get(provider);
  if (!force && entry) {
    if (entry.inFlight) return entry.inFlight;
    if (entry.data && (nowMs - entry.at < PROVIDER_INSPECT_TTL_MS)) return entry.data;
  }
  const fn = provider === 'opencode'
    ? () => inspectOpenCodeAccount()
    : provider === 'antigravity'
      ? () => agyClient.inspectAccount()
      : provider === 'chatgpt'
        ? () => codexClient.inspectAccount()
        : () => inspectClaudeAccount();
  const promise = fn()
    .then(data => {
      providerInspectCache.set(provider, { at: Date.now(), data, inFlight: null });
      return data;
    })
    .catch(err => {
      providerInspectCache.delete(provider);
      throw err;
    });
  providerInspectCache.set(provider, { at: entry?.at || 0, data: entry?.data || null, inFlight: promise });
  return promise;
}

/* ==================== 4. HTTP API Account Plan & Live Models Inspection ==================== */

async function inspectApiAccount(provider, apiKey) {
  if (!apiKey) {
    return { provider, loggedIn: false, planLabel: 'Brak klucza API', quotaText: '', models: [] };
  }

  if (provider === 'openrouter') {
    let planLabel = 'OpenRouter';
    let quotaText = '';
    let isFreeTier = true;
    let orFiveHour = null;
    let orWeekly = null;
    try {
      const kr = await fetch('https://openrouter.ai/api/v1/key', {
        headers: { 'Authorization': `Bearer ${apiKey}` }
      });
      if (kr.ok) {
        const kd = (await kr.json())?.data || {};
        isFreeTier = Boolean(kd.is_free_tier);
        planLabel = isFreeTier ? 'OpenRouter Free (darmowy)' : 'OpenRouter Płatny (kredyty)';
        const parts = [];
        if (kd.free_model_daily_requests && typeof kd.free_model_daily_requests.remaining === 'number') {
          const lim = Number(kd.free_model_daily_requests.limit) || 50;
          const rem = Number(kd.free_model_daily_requests.remaining);
          parts.push(`Darmowe dziś: ${rem}/${lim}`);
          orFiveHour = makeQuotaWindow({
            remainingPct: Math.round((rem / Math.max(1, lim)) * 100),
            windowMins: 1440,
            label: 'Limit dzienny'
          });
        }
        if (typeof kd.limit_remaining === 'number' && typeof kd.limit === 'number' && kd.limit > 0) {
          parts.push(`Pozostały limit: $${kd.limit_remaining.toFixed(2)}`);
          orWeekly = makeQuotaWindow({
            remainingPct: Math.round((kd.limit_remaining / kd.limit) * 100),
            windowMins: 10080,
            label: 'Limit kredytów'
          });
        } else if (typeof kd.limit_remaining === 'number') {
          parts.push(`Pozostały limit: $${kd.limit_remaining.toFixed(2)}`);
        } else if (typeof kd.usage === 'number' && !isFreeTier) {
          parts.push(`Zużycie: $${kd.usage.toFixed(3)}`);
        }
        quotaText = parts.join(' · ');
      }
    } catch {}
    const orQuota = buildQuotaSummary({ provider: 'openrouter', fiveHour: orFiveHour, weekly: orWeekly, fallbackText: quotaText });

    const models = [
      { id: 'openrouter/free', name: 'Automatyczny szybki (darmowy · Gemma 4 / Nemotron)', isDefault: true, free: true }
    ];
    try {
      const mr = await fetch('https://openrouter.ai/api/v1/models');
      if (mr.ok) {
        const md = (await mr.json())?.data || [];
        const freeList = md
          .filter(m => String(m.id || '').endsWith(':free') || (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0))
          .slice(0, 22)
          .map(m => ({ id: m.id, name: `${m.name || m.id} (0 zł)`, free: true }));
        models.push(...freeList);
        if (!isFreeTier) {
          const paidPopular = ['openai/gpt-4o-mini', 'openai/gpt-4.1-mini', 'google/gemini-2.5-flash', 'anthropic/claude-sonnet-4'];
          for (const pid of paidPopular) {
            const hit = md.find(x => x.id === pid);
            if (hit) models.push({ id: hit.id, name: `${hit.name || hit.id} (płatny)`, free: false });
          }
        }
      }
    } catch {}

    return { provider, loggedIn: true, planType: isFreeTier ? 'free' : 'paid', planLabel, quota: orQuota, quotaText: quotaText || orQuota.text, models, defaultModel: 'openrouter/free' };
  }

  if (provider === 'gemini') {
    const models = [];
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
      if (r.ok) {
        const d = await r.json();
        for (const m of (d.models || [])) {
          const id = String(m.name || '').replace(/^models\//, '');
          if (!/^gemini-/i.test(id)) continue;
          if (!Array.isArray(m.supportedGenerationMethods) || !m.supportedGenerationMethods.includes('generateContent')) continue;
          models.push({ id, name: m.displayName ? `${m.displayName} (${id})` : id, isDefault: id === 'gemini-2.5-flash' });
        }
      }
    } catch {}
    return {
      provider,
      loggedIn: true,
      planType: 'api_key',
      planLabel: 'Google AI Studio (klucz API)',
      quotaText: 'Bezpośrednie połączenie Google Gemini',
      models: models.slice(0, 24),
      defaultModel: 'gemini-2.5-flash'
    };
  }

  if (provider === 'openai') {
    const models = [];
    try {
      const r = await fetch('https://api.openai.com/v1/models', { headers: { 'Authorization': `Bearer ${apiKey}` } });
      if (r.ok) {
        const d = await r.json();
        const filtered = (d.data || [])
          .map(m => m.id)
          .filter(id => /^(gpt-|o1|o3|o4)/i.test(id) && !/realtime|audio|transcribe|tts|image|search|instruct/i.test(id))
          .sort()
          .reverse()
          .slice(0, 24);
        for (const id of filtered) models.push({ id, name: id, isDefault: id === 'gpt-4o-mini' });
      }
    } catch {}
    return {
      provider,
      loggedIn: true,
      planType: 'api_key',
      planLabel: 'OpenAI Platform (klucz API)',
      quotaText: 'Rozliczanie wg tokenów API',
      models,
      defaultModel: 'gpt-4o-mini'
    };
  }

  if (provider === 'anthropic') {
    const models = [];
    try {
      const r = await fetch('https://api.anthropic.com/v1/models', {
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
      });
      if (r.ok) {
        const d = await r.json();
        for (const m of (d.data || []).slice(0, 20)) {
          models.push({ id: m.id, name: m.display_name ? `${m.display_name} (${m.id})` : m.id });
        }
      }
    } catch {}
    return {
      provider,
      loggedIn: true,
      planType: 'api_key',
      planLabel: 'Anthropic Console (klucz API)',
      quotaText: 'Rozliczanie wg tokenów API',
      models,
      defaultModel: 'claude-sonnet-4-20250514'
    };
  }

  return { provider, loggedIn: false, planLabel: '', quotaText: '', models: [] };
}

/* ==================== 5. HTTP API Chat Execution ==================== */

function normalizeOpenAIMessagesForUpstream(messages) {
  return messages.map(m => {
    const out = { role: m.role };
    if (Array.isArray(m.content)) {
      out.content = m.content
        .filter(p => p && typeof p === 'object')
        .map(p => {
          if (p.type === 'text') return { type: 'text', text: String(p.text || '') };
          if (p.type === 'image_url' && p.image_url?.url) {
            return {
              type: 'image_url',
              image_url: {
                url: String(p.image_url.url),
                ...(p.image_url.detail ? { detail: p.image_url.detail } : {})
              }
            };
          }
          return p;
        });
    } else if (m.content !== undefined && m.content !== null) {
      out.content = m.content;
    } else if (m.role === 'assistant' && m.tool_calls) {
      out.content = null;
    } else {
      out.content = '';
    }
    if (m.tool_calls) out.tool_calls = m.tool_calls;
    if (m.tool_call_id) out.tool_call_id = m.tool_call_id;
    if (m.name) out.name = m.name;
    if (m.extra_content) out.extra_content = m.extra_content;
    return out;
  });
}

function convertToolsToAnthropic(openaiTools = []) {
  return openaiTools
    .filter(t => t?.type === 'function' && t?.function?.name)
    .map(t => ({
      name: t.function.name,
      description: t.function.description || '',
      input_schema: t.function.parameters || { type: 'object', properties: {} }
    }));
}

function convertMessagesToAnthropic(messages = []) {
  const systemParts = [];
  const out = [];
  for (const m of messages) {
    if (m.role === 'system') {
      if (m.content) systemParts.push(String(m.content));
      continue;
    }
    if (m.role === 'user') {
      let blocks = [];
      if (Array.isArray(m.content)) {
        for (const p of m.content) {
          if (!p || typeof p !== 'object') continue;
          if (p.type === 'text' && p.text) {
            blocks.push({ type: 'text', text: String(p.text) });
          } else if (p.type === 'image_url' && p.image_url?.url) {
            const parsed = parseDataUrlImage(p.image_url.url);
            if (parsed) {
              blocks.push({
                type: 'image',
                source: { type: 'base64', media_type: parsed.mimeType, data: parsed.base64 }
              });
            }
          }
        }
        if (!blocks.length) blocks.push({ type: 'text', text: '' });
      } else {
        const txt = typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '');
        blocks = [{ type: 'text', text: txt }];
      }
      if (out.length && out[out.length - 1].role === 'user') {
        const prev = out[out.length - 1];
        if (!Array.isArray(prev.content)) prev.content = [{ type: 'text', text: String(prev.content || '') }];
        prev.content.push(...blocks);
      } else {
        out.push({ role: 'user', content: blocks.length === 1 && blocks[0].type === 'text' ? blocks[0].text : blocks });
      }
      continue;
    }
    if (m.role === 'assistant') {
      const blocks = [];
      if (m.content && String(m.content).trim()) blocks.push({ type: 'text', text: String(m.content) });
      if (Array.isArray(m.tool_calls)) {
        for (const tc of m.tool_calls) {
          let input = {};
          try {
            input = typeof tc.function?.arguments === 'string' ? JSON.parse(tc.function.arguments || '{}') : (tc.function?.arguments || {});
          } catch { input = {}; }
          blocks.push({
            type: 'tool_use',
            id: tc.id || 'toolu_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16),
            name: tc.function?.name || 'unknown',
            input
          });
        }
      }
      out.push({ role: 'assistant', content: blocks.length ? blocks : [{ type: 'text', text: '' }] });
      continue;
    }
    if (m.role === 'tool') {
      const toolResultBlock = {
        type: 'tool_result',
        tool_use_id: m.tool_call_id || 'toolu_missing',
        content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content || {})
      };
      if (out.length && out[out.length - 1].role === 'user' && Array.isArray(out[out.length - 1].content)) {
        out[out.length - 1].content.push(toolResultBlock);
      } else {
        out.push({ role: 'user', content: [toolResultBlock] });
      }
    }
  }
  return { system: systemParts.join('\n\n'), messages: out };
}

async function callProviderChat({ provider, apiKey, model, messages, tools = [], maxTokens = 900, temperature = 0.2, originUrl }) {
  if (provider === 'opencode') return chatViaOpenCode({ model, messages, tools });
  if (provider === 'chatgpt') return codexClient.chat({ model, messages, tools });
  if (provider === 'antigravity') return agyClient.chat({ model, messages, tools });
  if (provider === 'claude_account') return chatViaClaudeAccount({ model, messages, tools });

  const started = Date.now();
  const chosenModel = (model || DEFAULT_MODELS[provider] || '').trim();

  if (provider === 'anthropic') {
    const { system, messages: anthMsgs } = convertMessagesToAnthropic(messages);
    const body = { model: chosenModel, max_tokens: maxTokens, temperature, messages: anthMsgs };
    if (system) body.system = system;
    const anthTools = convertToolsToAnthropic(tools);
    if (anthTools.length) body.tools = anthTools;

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body)
    });
    const raw = await r.text();
    if (!r.ok) {
      const errTxt = friendlyUpstreamError(provider, r.status, raw);
      const det = recordRuntimeQuotaError(provider, r.status, raw + ' ' + errTxt);
      throw Object.assign(new Error(errTxt), { status: r.status, provider, quotaExceeded: det.isQuota, quotaWindow: det.window });
    }
    const data = JSON.parse(raw);
    const textParts = [];
    const toolCalls = [];
    for (const block of (data.content || [])) {
      if (block.type === 'text' && block.text) textParts.push(block.text);
      if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id || 'call_' + crypto.randomUUID().slice(0, 12),
          type: 'function',
          function: { name: block.name, arguments: JSON.stringify(block.input || {}) }
        });
      }
    }
    return {
      provider,
      resolvedModel: data.model || chosenModel,
      latencyMs: Date.now() - started,
      message: { role: 'assistant', content: textParts.join('\n').trim(), ...(toolCalls.length ? { tool_calls: toolCalls } : {}) },
      usage: data.usage || null
    };
  }

  const endpointMap = {
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    openai: 'https://api.openai.com/v1/chat/completions'
  };
  const url = endpointMap[provider];
  if (!url) throw Object.assign(new Error(`Nieobsługiwany dostawca AI: ${provider}`), { status: 400 });

  const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = originUrl || `http://${HOST}:${PORT}`;
    headers['X-Title'] = 'Magazyn WMS';
  }

  const normalizedMsgs = normalizeOpenAIMessagesForUpstream(messages);
  const buildBody = ({ withTools, fastReasoning, useChain }) => {
    const applyChain = useChain && provider === 'openrouter' && chosenModel === 'openrouter/free';
    const b = {
      model: applyChain ? OPENROUTER_FAST_FREE_CHAIN[0] : chosenModel,
      messages: normalizedMsgs,
      temperature
    };
    if (applyChain) {
      b.models = OPENROUTER_FAST_FREE_CHAIN.slice(0, 3);
    }
    if (provider === 'openrouter') {
      b.provider = { sort: 'latency' };
      if (fastReasoning) b.reasoning = { enabled: false };
    }
    if (provider === 'gemini' && fastReasoning && /gemini-2\.5-flash/i.test(chosenModel)) {
      b.reasoning_effort = 'none';
    }
    if (provider === 'openai' && /^(o1|o3|o4|gpt-5)/i.test(chosenModel)) {
      b.max_completion_tokens = maxTokens;
    } else {
      b.max_tokens = maxTokens;
    }
    if (withTools && Array.isArray(tools) && tools.length) {
      b.tools = tools;
      b.tool_choice = 'auto';
    }
    return b;
  };

  let withTools = Array.isArray(tools) && tools.length > 0;
  let fastReasoning = true;
  let useChain = true;

  let r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(buildBody({ withTools, fastReasoning, useChain })) });
  let raw = await r.text();

  if (!r.ok && useChain && provider === 'openrouter' && (r.status === 400 || r.status === 404) && /models|array|not a valid model/i.test(raw)) {
    useChain = false;
    r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(buildBody({ withTools, fastReasoning, useChain })) });
    raw = await r.text();
  }
  if (!r.ok && fastReasoning && r.status === 400 && /reason|think|effort|unknown field/i.test(raw)) {
    fastReasoning = false;
    r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(buildBody({ withTools, fastReasoning, useChain })) });
    raw = await r.text();
  }
  if (!r.ok && withTools && (r.status === 400 || r.status === 404) && /tool|function|endpoint/i.test(raw)) {
    withTools = false;
    r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(buildBody({ withTools, fastReasoning, useChain })) });
    raw = await r.text();
  }

  if (!r.ok) {
    const errTxt = friendlyUpstreamError(provider, r.status, raw);
    const det = recordRuntimeQuotaError(provider, r.status, raw + ' ' + errTxt);
    throw Object.assign(new Error(errTxt), { status: r.status, provider, quotaExceeded: det.isQuota, quotaWindow: det.window });
  }

  const data = JSON.parse(raw);
  const rawMsg = data?.choices?.[0]?.message || { role: 'assistant', content: '' };
  const thinkingText = typeof rawMsg.reasoning === 'string'
    ? rawMsg.reasoning
    : (typeof rawMsg.reasoning_content === 'string' ? rawMsg.reasoning_content : '');
  const toolCalls = Array.isArray(rawMsg.tool_calls) ? rawMsg.tool_calls.map((tc, idx) => ({
    ...tc,
    id: (tc.id && String(tc.id).trim()) ? tc.id : `call_${Date.now()}_${idx}_${crypto.randomBytes(3).toString('hex')}`,
    type: tc.type || 'function'
  })) : [];

  const assistantMsg = {
    ...rawMsg,
    role: 'assistant',
    content: typeof rawMsg.content === 'string'
      ? rawMsg.content
      : Array.isArray(rawMsg.content)
        ? rawMsg.content.map(c => (typeof c === 'string' ? c : c?.text || '')).join('')
        : '',
    ...(toolCalls.length ? { tool_calls: toolCalls } : {})
  };
  if (!toolCalls.length) delete assistantMsg.tool_calls;

  return {
    provider,
    resolvedModel: data.model || chosenModel,
    latencyMs: Date.now() - started,
    thinking: thinkingText.trim(),
    message: assistantMsg,
    usage: data.usage || null
  };
}

/* ==================== Integracje Sklepów (AES-256-GCM + Read-Only Sync) ==================== */

const storeOAuthStates = new Map(); // state -> { storeId, createdAt }
const storeSyncInFlight = new Set();
const productSyncInFlight = new Set();
const storeBackoffUntil = new Map(); // storeId -> epochMs (ochrona anty-429)
const ALLOWED_AUTO_SYNC_MINUTES = [0, 0.25, 0.5, 1, 5, 15, 30];

function isSecretStoreKey(platformId, key) {
  const known = getSecretFieldKeys(platformId);
  if (known.includes(key)) return true;
  return /secret|token|password|apikey|consumerkey|authheadervalue/i.test(key);
}

function loadStoresConfig() {
  const raw = readJsonCached(STORES_CONFIG_FILE);
  return { stores: Array.isArray(raw?.stores) ? raw.stores : [] };
}

function saveStoresConfig(cfg) {
  writeJsonAtomic(STORES_CONFIG_FILE, { stores: cfg.stores || [], updatedAt: new Date().toISOString() }, 0o600);
}

function loadStoresData() {
  const raw = readJsonCached(STORES_DATA_FILE);
  if (!raw || typeof raw !== 'object') return { products: [], orders: [], syncLogs: [], updatedAt: '' };
  return {
    products: Array.isArray(raw?.products) ? raw.products : [],
    orders: Array.isArray(raw?.orders) ? raw.orders : [],
    syncLogs: Array.isArray(raw?.syncLogs) ? raw.syncLogs : [],
    updatedAt: String(raw?.updatedAt || '')
  };
}

function saveStoresData(data) {
  writeJsonAtomic(STORES_DATA_FILE, {
    products: data.products || [],
    orders: data.orders || [],
    syncLogs: (data.syncLogs || []).slice(0, 60),
    updatedAt: new Date().toISOString()
  }, 0o600);
}

function hydratedStoreForConnector(rec) {
  const credentials = { ...(rec.publicConfig || {}) };
  for (const [k, blob] of Object.entries(rec.encryptedSecrets || {})) {
    const dec = decryptSecret(blob);
    if (dec) credentials[k] = dec;
  }
  return {
    id: rec.id,
    name: rec.name,
    platform: rec.platform,
    mode: rec.mode || 'live',
    accountTag: rec.accountTag || '',
    credentials
  };
}

function publicStoreView(rec) {
  const secretMasks = {};
  const hasSecrets = {};
  for (const [k, blob] of Object.entries(rec.encryptedSecrets || {})) {
    const dec = decryptSecret(blob);
    if (dec) {
      secretMasks[k] = maskKey(dec);
      hasSecrets[k] = true;
    }
  }
  const meta = getPlatformMeta(rec.platform);
  return {
    id: rec.id,
    name: rec.name,
    platform: rec.platform,
    platformName: meta?.name || rec.platform,
    supportsOAuth: Boolean(meta?.supportsOAuth),
    mode: rec.mode || 'live',
    enabled: rec.enabled !== false,
    autoSyncMinutes: Number(rec.autoSyncMinutes || 0),
    publicConfig: rec.publicConfig || {},
    secretMasks,
    hasSecrets,
    createdAt: rec.createdAt || '',
    updatedAt: rec.updatedAt || '',
    lastSyncAt: rec.lastSyncAt || '',
    lastSyncStatus: rec.lastSyncStatus || 'never',
    lastError: rec.lastError || '',
    lastWarning: rec.lastWarning || '',
    productsCount: Number(rec.productsCount || 0),
    ordersCount: Number(rec.ordersCount || 0)
  };
}

function splitAndEncryptCredentials(platformId, rawCreds = {}, existingRec = null) {
  const publicConfig = { ...(existingRec?.publicConfig || {}) };
  const encryptedSecrets = { ...(existingRec?.encryptedSecrets || {}) };
  const creds = { ...(rawCreds || {}) };

  if (platformId === 'shopify') {
    // Autonaprawa: jeśli wklejono Klucz tajny klienta (shpss_...) w pole Admin API Access Token
    const incomingToken = String(creds.accessToken || '').trim();
    const incomingSecret = String(creds.clientSecret || '').trim();
    if (incomingToken.startsWith('shpss_')) {
      if (!incomingSecret) creds.clientSecret = incomingToken;
      delete creds.accessToken;
    }
    // Wyczyść wcześniej błędnie zapisany shpss_ z pola accessToken
    if (encryptedSecrets.accessToken) {
      const prevToken = decryptSecret(encryptedSecrets.accessToken);
      if (prevToken.startsWith('shpss_')) {
        if (!encryptedSecrets.clientSecret && !creds.clientSecret) {
          encryptedSecrets.clientSecret = encryptedSecrets.accessToken;
        }
        delete encryptedSecrets.accessToken;
      }
    }
  }

  for (const [k, val] of Object.entries(creds)) {
    if (val === undefined || val === null) continue;
    const str = String(val).trim();
    if (isSecretStoreKey(platformId, k)) {
      if (str) encryptedSecrets[k] = encryptSecret(str);
    } else {
      publicConfig[k] = str;
    }
  }
  return { publicConfig, encryptedSecrets };
}

function persistRefreshedTokens(storeId, tokens) {
  if (!tokens || (!tokens.accessToken && !tokens.refreshToken && !tokens.clientSecret)) return;
  const cfg = loadStoresConfig();
  const rec = cfg.stores.find(s => s.id === storeId);
  if (!rec) return;
  if (!rec.encryptedSecrets) rec.encryptedSecrets = {};
  if (tokens.accessToken) rec.encryptedSecrets.accessToken = encryptSecret(tokens.accessToken);
  if (tokens.refreshToken) rec.encryptedSecrets.refreshToken = encryptSecret(tokens.refreshToken);
  if (tokens.clientSecret) rec.encryptedSecrets.clientSecret = encryptSecret(tokens.clientSecret);
  rec.updatedAt = new Date().toISOString();
  saveStoresConfig(cfg);
}

async function performStoreSync(storeId) {
  if (storeSyncInFlight.has(storeId)) {
    const err = new Error('Synchronizacja tego sklepu już trwa.');
    err.status = 409;
    throw err;
  }
  const cfg = loadStoresConfig();
  const rec = cfg.stores.find(s => s.id === storeId);
  if (!rec) {
    const err = new Error('Nie znaleziono sklepu o podanym identyfikatorze.');
    err.status = 404;
    throw err;
  }
  storeSyncInFlight.add(storeId);
  const t0 = Date.now();
  try {
    const hydrated = hydratedStoreForConnector(rec);
    const result = await syncStoreNow(hydrated, tokens => persistRefreshedTokens(storeId, tokens));
    const ms = Date.now() - t0;
    const nowIso = new Date().toISOString();

    const data = loadStoresData();
    // Zastąp produkty tego sklepu bez duplikatów; dla trybu demo zachowaj opublikowane z WMS (demo-pub-*) i ręczne edycje
    const otherProducts = data.products.filter(p => p.storeId !== storeId);
    const prevStoreProducts = data.products.filter(p => p.storeId === storeId);
    let mergedStoreProducts = Array.isArray(result.products) ? result.products : [];
    if (rec.mode === 'demo') {
      const editedByExt = new Map();
      const editedBySku = new Map();
      const keptDemoPub = [];
      for (const prev of prevStoreProducts) {
        if (String(prev.externalId || '').startsWith('demo-pub-')) {
          keptDemoPub.push(prev);
        } else if (prev.manualEdited) {
          if (prev.externalId) editedByExt.set(String(prev.externalId), prev);
          if (prev.sku) editedBySku.set(String(prev.sku), prev);
        }
      }
      mergedStoreProducts = mergedStoreProducts.map(prod => {
        const override = editedByExt.get(String(prod.externalId)) || editedBySku.get(String(prod.sku));
        return override ? { ...prod, ...override, syncedAt: nowIso } : prod;
      });
      for (const pub of keptDemoPub) {
        if (!mergedStoreProducts.some(p => p.externalId === pub.externalId || (pub.wmsSku && p.wmsSku === pub.wmsSku))) {
          mergedStoreProducts.push({ ...pub, syncedAt: nowIso });
        }
      }
    }
    data.products = [...otherProducts, ...mergedStoreProducts];

    // Zastąp zamówienia tego sklepu, zachowując dogenerowane zamówienia testowe (demo-live-*)
    const otherOrders = data.orders.filter(o => o.storeId !== storeId);
    const syncedOrders = Array.isArray(result.orders) ? result.orders : [];
    const keptDemoOrders = rec.mode === 'demo'
      ? data.orders.filter(o => o.storeId === storeId && String(o.externalId || '').startsWith('demo-live-') && !syncedOrders.some(n => n.externalId === o.externalId))
      : [];
    const mergedStoreOrders = [...keptDemoOrders, ...syncedOrders];
    data.orders = [...otherOrders, ...mergedStoreOrders];

    const warningMsg = String(result.warning || '').trim();
    data.syncLogs.unshift({
      at: nowIso,
      storeId: rec.id,
      storeName: rec.name,
      platform: rec.platform,
      mode: rec.mode || 'live',
      ok: true,
      productsCount: mergedStoreProducts.length,
      ordersCount: mergedStoreOrders.length,
      ms,
      error: '',
      warning: warningMsg
    });
    saveStoresData(data);

    const cfg2 = loadStoresConfig();
    const rec2 = cfg2.stores.find(s => s.id === storeId);
    if (rec2) {
      rec2.lastSyncAt = nowIso;
      rec2.lastSyncStatus = 'ok';
      rec2.lastError = '';
      rec2.lastWarning = warningMsg;
      rec2.productsCount = mergedStoreProducts.length;
      rec2.ordersCount = mergedStoreOrders.length;
      rec2.updatedAt = nowIso;
      saveStoresConfig(cfg2);
    }

    return {
      ok: true,
      store: publicStoreView(rec2 || rec),
      productsCount: mergedStoreProducts.length,
      ordersCount: mergedStoreOrders.length,
      ms,
      syncedAt: nowIso,
      warning: warningMsg
    };
  } catch (err) {
    if (err?.status === 429) {
      storeBackoffUntil.set(storeId, Date.now() + 60 * 1000);
    }
    const ms = Date.now() - t0;
    const nowIso = new Date().toISOString();
    const msg = err?.message || 'Błąd synchronizacji sklepu.';
    const data = loadStoresData();
    data.syncLogs.unshift({
      at: nowIso,
      storeId: rec.id,
      storeName: rec.name,
      platform: rec.platform,
      mode: rec.mode || 'live',
      ok: false,
      productsCount: 0,
      ordersCount: 0,
      ms,
      error: msg
    });
    saveStoresData(data);

    const cfg2 = loadStoresConfig();
    const rec2 = cfg2.stores.find(s => s.id === storeId);
    if (rec2) {
      rec2.lastSyncStatus = 'error';
      rec2.lastError = msg;
      rec2.updatedAt = nowIso;
      saveStoresConfig(cfg2);
    }
    throw err;
  } finally {
    storeSyncInFlight.delete(storeId);
  }
}

// Legacy imports use the variant ID as externalId. A completed publication
// stores a product ID and a separate variant ID. Never guess between duplicates.
function shopifyStockDifferences(rec) {
  if (rec.platform !== 'shopify' || rec.mode !== 'live' || rec.enabled === false) return [];
  const catalog = loadProductsCatalog().items;
  const matches = new Map();
  for (const raw of loadStoresData().products) {
    if (raw.storeId !== rec.id || !raw.sku) continue;
    matches.set(raw.sku, matches.has(raw.sku) ? null : raw);
  }
  const rows = [];
  for (const [sku, raw] of matches) {
    const item = catalog[sku];
    if (!raw || !item?.isBase || !Number.isSafeInteger(item.qty) || item.qty <= 0 || raw.qty !== 0) continue;
    const link = item.publications?.[rec.id];
    if (link && (link.status !== 'partial' || (link.failedStage && link.failedStage !== 'inventory_set'))) continue;
    const variantId = String(raw.variantId || raw.externalId || '');
    if (!/^\d+$/.test(variantId) || (link?.variantId && String(link.variantId) !== variantId)) continue;
    if (!link && String(item.name).trim() !== String(raw.name).trim()) continue;
    rows.push({sku, name:item.name, variantId, qty:item.qty, shopQty:raw.qty});
  }
  return rows;
}

// Explicit user action on an existing variant. No creation, images or product edits.
async function repairShopifyStock(rec, body) {
  const row = shopifyStockDifferences(rec).find(r => r.sku === body.sku &&
    r.variantId === body.variantId && r.qty === body.qty && r.shopQty === body.shopQty);
  if (!row || body.confirm !== true || !/^\d+$/.test(String(body.locationId || '')) || productSyncInFlight.has(row.sku)) {
    throw Object.assign(new Error('Dane uległy zmianie. Sprawdź ponownie stan produktu.'), {status:409});
  }
  productSyncInFlight.add(row.sku);
  try {
    const item = loadProductsCatalog().items[row.sku];
    const result = await updateProductOnStore(hydratedStoreForConnector(rec), item,
      {variantId:row.variantId}, {inventoryOnly:true, qty:row.qty, expectedQty:row.shopQty, expectedLocationId:body.locationId},
      tokens => persistRefreshedTokens(rec.id, tokens));
    const now = new Date().toISOString();
    const data = loadStoresData();
    const prod = data.products.find(p => p.storeId === rec.id && p.sku === row.sku &&
      String(p.variantId || p.externalId) === row.variantId);
    if (prod) Object.assign(prod, {qty:row.qty, syncedAt:now, variantId:row.variantId});
    data.syncLogs.unshift({at:now, storeId:rec.id, storeName:rec.name, platform:'shopify', mode:'live',
      action:'inventory_update', sku:row.sku, ok:true, productsCount:rec.productsCount, ordersCount:rec.ordersCount});
    saveStoresData(data);
    const catalog = loadProductsCatalog();
    const current = catalog.items[row.sku];
    if (current) {
      current.publications ||= {};
      const prev = current.publications[rec.id];
      current.publications[rec.id] = {
        ...prev, storeId:rec.id, storeName:rec.name, platform:'shopify', platformName:'Shopify', mode:'live',
        externalId:String(result.externalId || prev?.externalId || ''), variantId:row.variantId,
        inventoryItemId:String(result.inventoryItemId || prev?.inventoryItemId || ''),
        externalUrl:result.externalUrl || prod?.externalUrl || prev?.externalUrl || '',
        price:prod?.price ?? prev?.price ?? item.price, qty:row.qty, status:'updated', syncedAt:now, lastError:''
      };
      saveProductsCatalog(catalog);
    }
    return {ok:true, sku:row.sku, qty:row.qty, publication:current?.publications?.[rec.id]};
  } finally {
    productSyncInFlight.delete(row.sku);
  }
}

async function handleStoreRoutes(req, res, parsedUrl, pathname, originUrl) {
  if (req.method === 'GET' && pathname === '/api/stores/catalog') {
    sendJson(res, 200, { ok: true, platforms: STORE_CATALOG });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/stores') {
    const cfg = loadStoresConfig();
    sendJson(res, 200, { ok: true, stores: cfg.stores.map(publicStoreView) });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/stores/data') {
    const cfg = loadStoresConfig();
    const data = loadStoresData();
    const byStore = {};
    for (const s of cfg.stores) {
      const sProds = data.products.filter(p => p.storeId === s.id);
      const sOrds = data.orders.filter(o => o.storeId === s.id);
      byStore[s.id] = {
        storeId: s.id,
        storeName: s.name,
        platform: s.platform,
        platformName: getPlatformMeta(s.platform)?.name || s.platform,
        mode: s.mode || 'live',
        productsCount: sProds.length,
        ordersCount: sOrds.length,
        openOrdersCount: sOrds.filter(o => o.status !== 'sent').length,
        lastSyncAt: s.lastSyncAt || '',
        lastSyncStatus: s.lastSyncStatus || 'never',
        lastWarning: s.lastWarning || ''
      };
    }
    sendJson(res, 200, {
      ok: true,
      updatedAt: data.updatedAt || '',
      products: data.products,
      orders: data.orders,
      syncLogs: data.syncLogs.slice(0, 25),
      stats: {
        storesCount: cfg.stores.length,
        productsCount: data.products.length,
        ordersCount: data.orders.length,
        byStore
      }
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/stores/test-draft') {
    const body = await readBody(req);
    const platform = String(body.platform || '').trim().toLowerCase();
    const meta = getPlatformMeta(platform);
    if (!meta) return sendJson(res, 400, { ok: false, error: 'Nieznana platforma sklepu.' }), true;
    const mode = body.mode === 'demo' ? 'demo' : 'live';
    let existingRec = null;
    if (body.storeId) {
      const cfg = loadStoresConfig();
      existingRec = cfg.stores.find(s => s.id === body.storeId) || null;
    }
    const { publicConfig, encryptedSecrets } = splitAndEncryptCredentials(platform, body.credentials || {}, existingRec);
    const tempStore = hydratedStoreForConnector({
      id: existingRec?.id || 'draft',
      name: String(body.name || meta.name).trim() || meta.name,
      platform,
      mode,
      publicConfig,
      encryptedSecrets
    });
    const testRes = await testStoreConnection(tempStore);
    sendJson(res, 200, { ok: true, ...testRes });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/stores') {
    const body = await readBody(req);
    const platform = String(body.platform || '').trim().toLowerCase();
    const meta = getPlatformMeta(platform);
    if (!meta) return sendJson(res, 400, { ok: false, error: 'Nieobsługiwana platforma sklepu.' }), true;
    const mode = body.mode === 'demo' ? 'demo' : 'live';
    const cfg = loadStoresConfig();
    const samePlatformCount = cfg.stores.filter(s => s.platform === platform).length;
    const defaultName = samePlatformCount > 0 ? `${meta.name} #${samePlatformCount + 1}` : `${meta.name}${mode === 'demo' ? ' (Testowy)' : ''}`;
    const name = String(body.name || defaultName).trim().slice(0, 80) || defaultName;
    const defaultAutoMins = mode === 'live' ? 0.25 : 0;
    const autoSyncMinutes = body.autoSyncMinutes !== undefined && ALLOWED_AUTO_SYNC_MINUTES.includes(Number(body.autoSyncMinutes))
      ? Number(body.autoSyncMinutes)
      : defaultAutoMins;
    const { publicConfig, encryptedSecrets } = splitAndEncryptCredentials(platform, body.credentials || {}, null);
    const nowIso = new Date().toISOString();
    const id = `store-${platform}-${crypto.randomBytes(4).toString('hex')}`;
    const rec = {
      id,
      name,
      platform,
      mode,
      accountTag: samePlatformCount > 0 ? String(samePlatformCount + 1) : '',
      enabled: true,
      autoSyncMinutes,
      publicConfig,
      encryptedSecrets,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastSyncAt: '',
      lastSyncStatus: 'never',
      lastError: '',
      productsCount: 0,
      ordersCount: 0
    };
    cfg.stores.push(rec);
    saveStoresConfig(cfg);
    sendJson(res, 201, { ok: true, store: publicStoreView(rec) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/stores/sync-all') {
    const cfg = loadStoresConfig();
    const results = [];
    for (const s of cfg.stores.filter(x => x.enabled !== false)) {
      try {
        const r = await performStoreSync(s.id);
        results.push({ storeId: s.id, storeName: s.name, ok: true, productsCount: r.productsCount, ordersCount: r.ordersCount, ms: r.ms, warning: r.warning || '' });
      } catch (err) {
        results.push({ storeId: s.id, storeName: s.name, ok: false, error: err?.message || 'Błąd synchronizacji' });
      }
    }
    sendJson(res, 200, { ok: true, results });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/stores/products/sync') {
    const body = await readBody(req, 2 * 1024 * 1024);
    const rawProduct = body?.product && typeof body.product === 'object' ? body.product : null;
    const sku = String(rawProduct?.sku || '').trim().slice(0, 48);
    if (!rawProduct || !sku) {
      return sendJson(res, 400, { ok: false, error: 'Podaj dane produktu wraz z niepustym symbolem SKU.' }), true;
    }

    if (productSyncInFlight.has(sku)) {
      return sendJson(res, 409, {ok:false, error:'Zapis tego produktu już trwa. Poczekaj na wynik.'}), true;
    }
    productSyncInFlight.add(sku);
    try {
      return await syncProductTargets(body, rawProduct, sku);
    } finally {
      productSyncInFlight.delete(sku);
    }
  }

  async function syncProductTargets(body, rawProduct, sku) {
    const nowIso = new Date().toISOString();
    const catalog = loadProductsCatalog();
    if (catalog.removed?.[sku]) return sendJson(res,409,{ok:false,error:'Usunięty produkt. Odśwież magazyn.'}),true;
    const existingItem = catalog.items[sku] || null;
    const item = normalizeCatalogRecord(sku, rawProduct, existingItem, nowIso);
    let gallery = [];
    if (Array.isArray(body.targets) && body.targets.some(target=>target && target.enabled!==false)) {
      const media = [...item.gallery, ...(item.logo ? [item.logo] : [])];
      if (media.some(m=>!m.approved) || (item.logo && !item.gallery.length)) {
        return sendJson(res,422,{ok:false,error:'Potwierdź prawa do zdjęć i logo. Logo wymaga zdjęcia głównego.'}),true;
      }
      gallery = media.map(m=>resolveLocalProductImage(m.src));
      if(gallery.some(g=>!g))return sendJson(res,422,{ok:false,error:'Plik zdjęcia jest niedostępny lub zbyt duży.'}),true;
      if(item.logo)gallery.at(-1).brandLogo=true;
    }
    if (!item.publications || typeof item.publications !== 'object') item.publications = {};

    const storesCfg = loadStoresConfig();
    const storesData = loadStoresData();
    let storesDataChanged = false;
    const initialLogs = new Set(storesData.syncLogs);
    const seenStoreIds = new Set();
    const touchedStoreIds = new Set();

    const unlinkStoreIds = Array.isArray(body.unlinkStoreIds)
      ? body.unlinkStoreIds.map(s => String(s || '').trim()).filter(Boolean)
      : [];
    for (const sid of unlinkStoreIds) {
      if (item.publications[sid]) {
        delete item.publications[sid];
      }
      const rec = storesCfg.stores.find(s => s.id === sid);
      if (rec && rec.mode === 'demo') {
        const beforeLen = storesData.products.length;
        storesData.products = storesData.products.filter(p => !(
          p.storeId === sid
          && String(p.externalId || '').startsWith('demo-pub-')
          && (p.wmsSku === sku || p.sku === sku)
        ));
        if (storesData.products.length !== beforeLen) {
          storesDataChanged = true;
          touchedStoreIds.add(sid);
        }
      }
    }

    const targets = Array.isArray(body.targets) ? body.targets : [];
    const results = [];
    for (const target of targets) {
      if (!target || typeof target !== 'object' || target.enabled === false) continue;
      const storeId = String(target.storeId || '').trim();
      if (!storeId || seenStoreIds.has(storeId)) continue;
      seenStoreIds.add(storeId);

      const rec = storesCfg.stores.find(s => s.id === storeId);
      if (!rec) {
        results.push({
          storeId,
          storeName: '',
          platform: '',
          platformName: '',
          mode: '',
          action: 'sync',
          ok: false,
          externalId: '',
          externalUrl: '',
          price: Number(item.price || 0),
          qty: Number(item.qty || 0),
          syncedAt: nowIso,
          message: '',
          error: 'Nie znaleziono sklepu o podanym identyfikatorze.',
          unsupportedWrite: false
        });
        continue;
      }

      const meta = getPlatformMeta(rec.platform);
      const platformName = meta?.name || rec.platform;
      const prevPub = item.publications[rec.id] || null;
      const rawTargetPrice = target.price !== undefined && target.price !== null && target.price !== ''
        ? Number(String(target.price).replace(',', '.'))
        : Number(item.price || 0);
      const targetPrice = Number.isFinite(rawTargetPrice) && rawTargetPrice >= 0
        ? Math.round(rawTargetPrice * 100) / 100
        : Number(item.price || 0);
      const targetQty = Math.max(0, Math.round(Number(item.qty) || 0));
      const publishMode = target.publishMode === 'draft' ? 'draft' : 'active';
      const existingExternalId = String(
        target.externalId
        || prevPub?.externalId
        || (rawProduct.storeId === rec.id ? rawProduct.externalId : '')
        || ''
      ).trim();
      const firstEan = (Array.isArray(item.eans) && item.eans[0])
        ? String(item.eans[0]).replace(/\D/g, '').slice(0, 14)
        : String(rawProduct.ean || '').replace(/\D/g, '').slice(0, 14);

      if (rec.mode === 'demo') {
        let existingIdx = -1;
        if (existingExternalId) {
          existingIdx = storesData.products.findIndex(p => p.storeId === rec.id && String(p.externalId) === existingExternalId);
        }
        if (existingIdx === -1) {
          existingIdx = storesData.products.findIndex(p => p.storeId === rec.id && (p.wmsSku === sku || p.sku === sku));
        }
        const existed = existingIdx !== -1;
        const extId = existingExternalId
          || (existed ? String(storesData.products[existingIdx].externalId || '') : '')
          || `demo-pub-${rec.platform}-${sku}`;
        const extUrl = (existed ? String(storesData.products[existingIdx].externalUrl || '') : '')
          || `https://${rec.platform}.demo.local/offer/${encodeURIComponent(extId)}`;

        const nextStoreProd = {
          ...(existed ? storesData.products[existingIdx] : {}),
          sku,
          wmsSku: sku,
          name: item.name,
          description: item.description || '',
          cat: item.cat || 'Dom',
          price: targetPrice,
          qty: targetQty,
          min: Math.max(1, Math.round(Number(item.min) || 8)),
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          platformName,
          externalId: extId,
          externalUrl: extUrl,
          currency: item.currency || 'PLN',
          ean: firstEan,
          weightKg: Number(item.kg || 0.45),
          img: item.img || '',
          imageUrl: item.img || '',
          manualEdited: true,
          syncedAt: nowIso
        };
        if (existed) storesData.products[existingIdx] = nextStoreProd;
        else storesData.products.push(nextStoreProd);

        const storeCount = storesData.products.filter(p => p.storeId === rec.id).length;
        storesData.syncLogs.unshift({
          at: nowIso,
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          mode: 'demo',
          ok: true,
          action: existed ? 'product_update' : 'product_publish',
          sku,
          productsCount: storeCount,
          ordersCount: Number(rec.ordersCount || 0),
          ms: 4,
          error: '',
          warning: ''
        });
        storesDataChanged = true;
        touchedStoreIds.add(rec.id);

        item.publications[rec.id] = {
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          platformName,
          mode: 'demo',
          externalId: extId,
          externalUrl: extUrl,
          price: targetPrice,
          qty: targetQty,
          publishMode,
          status: existed ? 'updated' : 'published',
          syncedAt: nowIso,
          lastError: ''
        };

        results.push({
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          platformName,
          mode: 'demo',
          action: existed ? 'update' : 'publish',
          ok: true,
          externalId: extId,
          externalUrl: extUrl,
          price: targetPrice,
          qty: targetQty,
          syncedAt: nowIso,
          message: existed ? `Zaktualizowano produkt w ${rec.name} (Demo).` : `Opublikowano produkt w ${rec.name} (Demo).`,
          error: '',
          unsupportedWrite: false
        });
        continue;
      }

      // Tryb live
      const t0 = Date.now();
      const hydrated = hydratedStoreForConnector(rec);
      const localImg = gallery[0];
      const writeOpts = {
        gallery: rec.platform==='allegro' ? gallery : gallery.filter(g=>!g.brandLogo),
        price: targetPrice,
        qty: targetQty,
        publishMode,
        currency: item.currency || 'PLN',
        ...(localImg?.base64 ? {
          imageBase64: localImg.base64,
          imageBuffer: localImg.buffer,
          imageMime: localImg.mime,
          imageFilename: localImg.filename
        } : {}),
        ...(localImg?.url ? { imageUrl: localImg.url } : {})
      };
      const linkInfo = {
        externalId: existingExternalId,
        variantId: String(target.variantId || prevPub?.variantId || '').trim(),
        inventoryItemId: String(target.inventoryItemId || prevPub?.inventoryItemId || '').trim(),
        externalUrl: String(prevPub?.externalUrl || '').trim()
      };
      let isUpdate = Boolean(linkInfo.externalId || linkInfo.variantId);
      const payloadProduct = {
        ...item,
        ean: firstEan,
        price: targetPrice,
        qty: targetQty
      };

      try {
        if (rec.platform === 'shopify') {
          const matches = storesData.products.filter(p => p.storeId === rec.id && p.sku === sku);
          const existingLink = existingItem?.publications?.[rec.id];
          if (matches.length > 1 && !existingLink?.variantId) {
            throw new Error('W Shopify jest kilka wariantów z tym samym SKU. Sprawdź ich kody przed zapisem.');
          }
          if (existingLink?.variantId) {
            isUpdate = true;
            linkInfo.externalId = existingLink.externalId || '';
            linkInfo.variantId = existingLink.variantId;
            linkInfo.inventoryItemId = existingLink.inventoryItemId || '';
          } else if (matches.length === 1 && matches[0].externalId === linkInfo.externalId && !linkInfo.variantId) {
            // A Shopify catalogue import uses the variant, not the product, as the external ID.
            linkInfo.variantId = matches[0].variantId || matches[0].externalId;
            linkInfo.externalId = matches[0].productId || '';
          }
          if (!isUpdate && matches.length) {
            throw new Error('Ten kod SKU już istnieje w Shopify. Zsynchronizuj sklep i wybierz Edytuj w Magazynie.');
          }
        }
        const writeRes = isUpdate
          ? await updateProductOnStore(hydrated, payloadProduct, linkInfo, writeOpts, tokens => persistRefreshedTokens(rec.id, tokens))
          : await publishProductToStore(hydrated, payloadProduct, writeOpts, tokens => persistRefreshedTokens(rec.id, tokens));

        const resExtId = String(writeRes?.externalId || linkInfo.externalId || '').trim();
        const resVarId = String(writeRes?.variantId || linkInfo.variantId || '').trim();
        const resInvId = String(writeRes?.inventoryItemId || linkInfo.inventoryItemId || '').trim();
        const resExtUrl = String(writeRes?.externalUrl || linkInfo.externalUrl || '').trim();
        const statusLabel = isUpdate ? 'updated' : 'published';

        item.publications[rec.id] = {
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          platformName,
          mode: 'live',
          externalId: resExtId,
          ...(resVarId ? { variantId: resVarId } : {}),
          ...(resInvId ? { inventoryItemId: resInvId } : {}),
          externalUrl: resExtUrl,
          price: targetPrice,
          qty: targetQty,
          publishMode,
          status: statusLabel,
          syncedAt: nowIso,
          lastError: ''
        };

        let existingIdx = -1;
        if (resExtId) {
          existingIdx = storesData.products.findIndex(p => p.storeId === rec.id && (String(p.externalId) === resExtId || (resVarId && String(p.externalId) === resVarId)));
        }
        if (existingIdx === -1) {
          existingIdx = storesData.products.findIndex(p => p.storeId === rec.id && (p.wmsSku === sku || p.sku === sku));
        }
        const nextLiveStoreProd = {
          ...(existingIdx !== -1 ? storesData.products[existingIdx] : {}),
          sku,
          wmsSku: sku,
          name: item.name,
          description: item.description || '',
          cat: item.cat || 'Dom',
          price: targetPrice,
          qty: targetQty,
          min: Math.max(1, Math.round(Number(item.min) || 8)),
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          platformName,
          externalId: (rec.platform === 'shopify' && resVarId) || resExtId || sku,
          ...(rec.platform === 'shopify' && resVarId ? {variantId: resVarId, productId:resExtId} : {}),
          externalUrl: resExtUrl,
          currency: item.currency || 'PLN',
          ean: firstEan,
          weightKg: Number(item.kg || 0.45),
          img: item.img || '',
          imageUrl: item.img || '',
          syncedAt: nowIso
        };
        if (existingIdx !== -1) storesData.products[existingIdx] = nextLiveStoreProd;
        else storesData.products.push(nextLiveStoreProd);

        const storeCount = storesData.products.filter(p => p.storeId === rec.id).length;
        storesData.syncLogs.unshift({
          at: nowIso,
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          mode: 'live',
          ok: true,
          action: isUpdate ? 'product_update' : 'product_publish',
          sku,
          productsCount: storeCount,
          ordersCount: Number(rec.ordersCount || 0),
          ms: Date.now() - t0,
          error: '',
          warning: ''
        });
        storesDataChanged = true;
        touchedStoreIds.add(rec.id);

        results.push({
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          platformName,
          mode: 'live',
          action: isUpdate ? 'update' : 'publish',
          ok: true,
          externalId: resExtId,
          ...(resVarId ? { variantId: resVarId } : {}),
          ...(resInvId ? { inventoryItemId: resInvId } : {}),
          externalUrl: resExtUrl,
          price: targetPrice,
          qty: targetQty,
          syncedAt: nowIso,
          message: isUpdate ? `Zaktualizowano produkt w ${rec.name}.` : `Opublikowano produkt w ${rec.name}.`,
          error: '',
          unsupportedWrite: false
        });
      } catch (err) {
        const partial = rec.platform === 'shopify' && err?.partial?.externalId ? err.partial : null;
        const errMsg = err?.message || 'Błąd synchronizacji produktu z platformą.';
        if (partial) {
          item.publications[rec.id] = {
            ...prevPub, storeId:rec.id, storeName:rec.name, platform:rec.platform, platformName, mode:'live',
            externalId:String(partial.externalId), variantId:String(partial.variantId || linkInfo.variantId || ''),
            inventoryItemId:String(partial.inventoryItemId || linkInfo.inventoryItemId || ''),
            externalUrl:String(partial.externalUrl || linkInfo.externalUrl || ''), publishMode,
            price:prevPub?.price ?? targetPrice, qty:prevPub?.qty ?? null, status:'partial',
            failedStage:err.stage || '', lastError:errMsg
          };
          // Keep the link even if a different sales channel subsequently fails.
          const pending = loadProductsCatalog();
          pending.items[sku] = item;
          saveProductsCatalog(pending);
        } else if (item.publications[rec.id]) {
          item.publications[rec.id] = { ...item.publications[rec.id], lastError: errMsg };
        }
        storesData.syncLogs.unshift({
          at: nowIso,
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          mode: 'live',
          ok: false,
          action: isUpdate ? 'product_update' : 'product_publish',
          sku,
          productsCount: Number(rec.productsCount || 0),
          ordersCount: Number(rec.ordersCount || 0),
          ms: Date.now() - t0,
          error: errMsg,
          warning: ''
        });
        storesDataChanged = true;
        results.push({
          storeId: rec.id,
          storeName: rec.name,
          platform: rec.platform,
          platformName,
          mode: 'live',
          action: isUpdate ? 'update' : 'publish',
          ok: false,
          partial: Boolean(partial),
          stage:err.stage || '',
          missing:err.missingScopes || [],
          externalId: partial?.externalId || linkInfo.externalId || '',
          externalUrl: partial?.externalUrl || linkInfo.externalUrl || '',
          price: targetPrice,
          qty: targetQty,
          syncedAt: nowIso,
          message: '',
          error: errMsg,
          unsupportedWrite: Boolean(err?.unsupportedWrite)
        });
      }
    }

    const latestCatalog = loadProductsCatalog();
    latestCatalog.items[sku] = item;
    saveProductsCatalog(latestCatalog);

    if (storesDataChanged) {
      // Background sync may have added orders or products while Shopify was answering.
      const current = loadStoresData();
      const affected = p => touchedStoreIds.has(p.storeId) && (p.sku === sku || p.wmsSku === sku);
      const changed = storesData.products.filter(affected);
      const replaced = new Set(changed.map(p => p.storeId + ':' + p.externalId));
      current.products = current.products.filter(p => !replaced.has(p.storeId + ':' + p.externalId) &&
        !(affected(p) && unlinkStoreIds.includes(p.storeId) && String(p.externalId).startsWith('demo-pub-')));
      current.products.push(...changed);
      current.syncLogs.unshift(...storesData.syncLogs.filter(log => !initialLogs.has(log)));
      saveStoresData(current);
      storesData.products = current.products;
    }
    if (touchedStoreIds.size > 0) {
      // Przeładuj konfigurację sklepów, aby nie nadpisać odświeżonych tokenów OAuth/Client Credentials
      const freshCfg = loadStoresConfig();
      for (const sid of touchedStoreIds) {
        const r2 = freshCfg.stores.find(s => s.id === sid);
        if (r2) {
          r2.productsCount = storesData.products.filter(p => p.storeId === sid).length;
          r2.updatedAt = nowIso;
        }
      }
      saveStoresConfig(freshCfg);
    }

    sendJson(res, 200, {
      ok: true,
      allSucceeded: results.every(r => r.ok),
      item,
      results
    });
    return true;
  }

  // OAuth callback: GET /ustawienia/sklep-callback
  if (req.method === 'GET' && (pathname === '/ustawienia/sklep-callback' || pathname === '/ustawienia/sklep-callback/')) {
    const code = parsedUrl.searchParams.get('code');
    const state = parsedUrl.searchParams.get('state');
    const errParam = parsedUrl.searchParams.get('error');
    if (errParam) {
      res.writeHead(302, { Location: `/?storeOAuth=error&msg=${encodeURIComponent(errParam)}#settings` });
      res.end();
      return true;
    }
    if (!code || !state) {
      serveStatic(req, res, '/dashboard.html');
      return true;
    }
    const pending = storeOAuthStates.get(state);
    storeOAuthStates.delete(state);
    if (!pending) {
      res.writeHead(302, { Location: `/?storeOAuth=error&msg=${encodeURIComponent('Wygasła lub nieprawidłowa sesja OAuth.')}#settings` });
      res.end();
      return true;
    }
    try {
      const cfg = loadStoresConfig();
      const rec = cfg.stores.find(s => s.id === pending.storeId);
      if (!rec) throw new Error('Nie znaleziono sklepu do autoryzacji OAuth.');
      const tokens = await exchangeOAuthCode(hydratedStoreForConnector(rec), code, originUrl);
      if (!tokens?.accessToken) throw new Error('Platforma nie zwróciła tokenu dostępu.');
      persistRefreshedTokens(rec.id, tokens);
      try { await performStoreSync(rec.id); } catch { /* użytkownik zobaczy status w UI */ }
      res.writeHead(302, { Location: `/?storeOAuth=ok&storeId=${encodeURIComponent(rec.id)}#settings` });
      res.end();
    } catch (err) {
      res.writeHead(302, { Location: `/?storeOAuth=error&msg=${encodeURIComponent(err?.message || 'Błąd wymiany kodu OAuth.')}#settings` });
      res.end();
    }
    return true;
  }

  // Trasy z :id: /api/stores/:id[/action]
  const m = pathname.match(/^\/api\/stores\/([^/]+)(?:\/(test|sync|shopify-stock|demo-order|oauth\/start))?$/);
  if (!m) return false;
  const storeId = decodeURIComponent(m[1]);
  const action = m[2] || '';

  if (req.method === 'PUT' && !action) {
    const body = await readBody(req);
    const cfg = loadStoresConfig();
    const rec = cfg.stores.find(s => s.id === storeId);
    if (!rec) return sendJson(res, 404, { ok: false, error: 'Nie znaleziono sklepu.' }), true;
    if (body.name !== undefined) rec.name = String(body.name).trim().slice(0, 80) || rec.name;
    if (body.mode === 'demo' || body.mode === 'live') rec.mode = body.mode;
    if (body.enabled !== undefined) rec.enabled = Boolean(body.enabled);
    if (body.autoSyncMinutes !== undefined && ALLOWED_AUTO_SYNC_MINUTES.includes(Number(body.autoSyncMinutes))) {
      rec.autoSyncMinutes = Number(body.autoSyncMinutes);
    }
    if (body.credentials && typeof body.credentials === 'object') {
      const merged = splitAndEncryptCredentials(rec.platform, body.credentials, rec);
      rec.publicConfig = merged.publicConfig;
      rec.encryptedSecrets = merged.encryptedSecrets;
    }
    rec.updatedAt = new Date().toISOString();
    saveStoresConfig(cfg);
    sendJson(res, 200, { ok: true, store: publicStoreView(rec) });
    return true;
  }

  if (req.method === 'DELETE' && !action) {
    const cfg = loadStoresConfig();
    const idx = cfg.stores.findIndex(s => s.id === storeId);
    if (idx === -1) return sendJson(res, 404, { ok: false, error: 'Nie znaleziono sklepu.' }), true;
    const [removed] = cfg.stores.splice(idx, 1);
    saveStoresConfig(cfg);
    const data = loadStoresData();
    data.products = data.products.filter(p => p.storeId !== storeId);
    data.orders = data.orders.filter(o => o.storeId !== storeId);
    saveStoresData(data);
    sendJson(res, 200, { ok: true, deletedId: storeId, name: removed.name });
    return true;
  }

  if (req.method === 'POST' && action === 'shopify-stock') {
    const body = await readBody(req);
    const rec = loadStoresConfig().stores.find(s => s.id === storeId && s.platform === 'shopify' && s.mode === 'live' && s.enabled !== false);
    if (!rec) return sendJson(res, 404, {ok:false, error:'Brak aktywnego sklepu Shopify.'}), true;
    sendJson(res, 200, await repairShopifyStock(rec, body));
    return true;
  }

  if (req.method === 'POST' && action === 'test') {
    const cfg = loadStoresConfig();
    const rec = cfg.stores.find(s => s.id === storeId);
    if (!rec) return sendJson(res, 404, { ok: false, error: 'Nie znaleziono sklepu.' }), true;
    const testRes = await testStoreConnection(hydratedStoreForConnector(rec), tokens => persistRefreshedTokens(storeId, tokens));
    if (testRes.shopifyAccess) {
      testRes.stockDifferences = shopifyStockDifferences(rec);
    }
    sendJson(res, 200, { ok: true, ...testRes });
    return true;
  }

  if (req.method === 'POST' && action === 'sync') {
    const resSync = await performStoreSync(storeId);
    sendJson(res, 200, resSync);
    return true;
  }

  if (req.method === 'POST' && action === 'demo-order') {
    const cfg = loadStoresConfig();
    const rec = cfg.stores.find(s => s.id === storeId);
    if (!rec) return sendJson(res, 404, { ok: false, error: 'Nie znaleziono sklepu.' }), true;
    if (rec.mode !== 'demo') return sendJson(res, 400, { ok: false, error: 'Generowanie zamówień testowych działa tylko dla sklepów w trybie testowym.' }), true;
    const data = loadStoresData();
    const storeProds = data.products.filter(p => p.storeId === storeId);
    const newOrder = generateDemoOrder(hydratedStoreForConnector(rec), storeProds);
    data.orders.unshift(newOrder);
    saveStoresData(data);
    rec.ordersCount = data.orders.filter(o => o.storeId === storeId).length;
    rec.updatedAt = new Date().toISOString();
    saveStoresConfig(cfg);
    sendJson(res, 201, { ok: true, order: newOrder, store: publicStoreView(rec) });
    return true;
  }

  if (req.method === 'POST' && action === 'oauth/start') {
    const cfg = loadStoresConfig();
    const rec = cfg.stores.find(s => s.id === storeId);
    if (!rec) return sendJson(res, 404, { ok: false, error: 'Nie znaleziono sklepu.' }), true;
    const state = crypto.randomBytes(18).toString('hex');
    storeOAuthStates.set(state, { storeId: rec.id, createdAt: Date.now() });
    // Czyść wygasłe stany OAuth (> 15 min)
    for (const [k, v] of storeOAuthStates.entries()) {
      if (Date.now() - v.createdAt > 15 * 60 * 1000) storeOAuthStates.delete(k);
    }
    const authUrl = buildOAuthStartUrl(hydratedStoreForConnector(rec), originUrl, state);
    sendJson(res, 200, { ok: true, authUrl, state });
    return true;
  }

  return false;
}

const storeAutoSyncTimer = setInterval(async () => {
  try {
    const cfg = loadStoresConfig();
    const nowMs = Date.now();
    for (const s of cfg.stores) {
      const mins = Number(s.autoSyncMinutes || 0);
      if (!mins || s.enabled === false || storeSyncInFlight.has(s.id)) continue;
      const backoff = storeBackoffUntil.get(s.id) || 0;
      if (backoff > nowMs) continue;
      const lastMs = s.lastSyncAt ? new Date(s.lastSyncAt).getTime() : 0;
      if (!lastMs || nowMs - lastMs >= mins * 60 * 1000) {
        performStoreSync(s.id).catch(() => {});
      }
    }
  } catch { /* ignore background tick error */ }
}, 5 * 1000);
storeAutoSyncTimer.unref?.();

/* ==================== Centrum Kurierów — Multi-tenant API, Szyfrowanie AES-256-GCM & Webhooki ==================== */

function isValidCarrierWindow(windowStart, windowEnd) {
  const s = timeToMinutes(windowStart);
  const e = timeToMinutes(windowEnd);
  return s !== null && e !== null && s >= 0 && e <= 24 * 60 && e > s;
}

function loadCarriersConfig() {
  const parsed = readJsonCached(CARRIERS_CONFIG_FILE);
  if (parsed && parsed.companies && Object.keys(parsed.companies).length) {
    let patched = false;
    for (const comp of Object.values(parsed.companies)) {
      if (!comp.accounts || typeof comp.accounts !== 'object') {
        comp.accounts = {};
        patched = true;
      }
      for (const c of CARRIER_CATALOG) {
        if (!comp.accounts[c.id]) {
          comp.accounts[c.id] = createDefaultAccountConfig(c.id);
          patched = true;
        }
      }
    }
    if (patched) saveCarriersConfig(parsed);
    return parsed;
  }
  const initial = createInitialCarriersConfig();
  saveCarriersConfig(initial);
  return initial;
}

function saveCarriersConfig(cfg) {
  const payload = { version: 1, updatedAt: new Date().toISOString(), companies: cfg?.companies || {} };
  writeJsonAtomic(CARRIERS_CONFIG_FILE, payload, 0o600);
  return payload;
}

function loadCarriersData() {
  const parsed = readJsonCached(CARRIERS_DATA_FILE);
  if (parsed && parsed.companies && Object.keys(parsed.companies).length) {
    if (hydrateSeedInboundItems(parsed, new Date())) {
      saveCarriersData(parsed);
    }
    return parsed;
  }
  const initial = createInitialCarriersData(new Date());
  saveCarriersData(initial);
  return initial;
}

function saveCarriersData(data) {
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    companies: data?.companies || {}
  };
  writeJsonAtomic(CARRIERS_DATA_FILE, payload, 0o600);
  return payload;
}

function decryptCarrierSecrets(account) {
  const out = {};
  for (const [k, blob] of Object.entries(account?.encryptedSecrets || {})) {
    const dec = decryptSecret(blob);
    if (dec) out[k] = dec;
  }
  return out;
}

function maskCarrierSecretLast4(plaintext) {
  const s = String(plaintext || '').trim();
  if (!s) return '';
  if (s.length <= 4) return '••••';
  return '••••' + s.slice(-4);
}

function publicCarrierAccount(account, provider, originUrl, companyId) {
  const meta = getCarrierMeta(provider);
  const acc = account || createDefaultAccountConfig(provider);
  const secretKeys = getCarrierSecretFields(provider);
  const publicKeys = getCarrierPublicFields(provider);
  const secretStatus = {};
  let hasAnySecret = false;
  for (const k of secretKeys) {
    const blob = acc.encryptedSecrets?.[k];
    const dec = blob ? decryptSecret(blob) : '';
    const ok = Boolean(dec);
    if (ok) hasAnySecret = true;
    secretStatus[k] = { configured: ok, masked: ok ? maskCarrierSecretLast4(dec) : '' };
  }
  const safePublicFields = {};
  for (const k of publicKeys) {
    safePublicFields[k] = String(acc.publicFields?.[k] || '');
  }
  const requiredFieldsOk = (meta?.fields || []).every(f => {
    if (!f.required) return true;
    return f.secret ? Boolean(secretStatus[f.key]?.configured) : Boolean(safePublicFields[f.key]);
  });
  return {
    provider,
    name: meta?.name || provider,
    fullName: meta?.fullName || provider,
    logoName: meta?.logoName || provider,
    protocol: meta?.protocol || '',
    enabled: acc.enabled !== false,
    mode: acc.mode === 'production' ? 'production' : 'sandbox',
    configured: acc.mode === 'production' ? requiredFieldsOk : (requiredFieldsOk || hasAnySecret || Object.values(safePublicFields).some(Boolean)),
    hasSecrets: hasAnySecret,
    publicFields: safePublicFields,
    secretStatus,
    webhookUrl: meta?.supportsWebhook ? `${originUrl}/api/carriers/webhooks/${provider}/${encodeURIComponent(companyId)}` : '',
    schedule: {
      fixedSchedule: Boolean(acc.schedule?.fixedSchedule),
      days: Array.isArray(acc.schedule?.days) ? acc.schedule.days : ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'],
      windowStart: String(acc.schedule?.windowStart || '14:00'),
      windowEnd: String(acc.schedule?.windowEnd || '16:00')
    },
    cutoffBufferMin: Number(acc.cutoffBufferMin ?? 30),
    autoProposalThreshold: Number(acc.autoProposalThreshold ?? 15),
    requireConfirmation: acc.requireConfirmation !== false,
    defaultRamp: Number(acc.defaultRamp || 1),
    pollIntervalMin: Number(acc.pollIntervalMin || 15),
    lastTestAt: acc.lastTestAt || '',
    lastTestOk: acc.lastTestOk ?? null,
    lastTestMsg: acc.lastTestMsg || '',
    lastWebhookAt: acc.lastWebhookAt || '',
    lastPollAt: acc.lastPollAt || ''
  };
}

function resolveCompanyId(cfg, requestedId) {
  const ids = Object.keys(cfg.companies || {});
  if (requestedId && cfg.companies?.[requestedId]) return requestedId;
  return ids[0] || 'company_alfa';
}

function ensureCompanyData(data, companyId) {
  if (!data.companies[companyId]) {
    data.companies[companyId] = createEmptyCompanyData(companyId);
  }
  return data.companies[companyId];
}

function buildCompanyCarrierState(companyIdInput, originUrl) {
  const cfg = loadCarriersConfig();
  const data = loadCarriersData();
  const companyId = resolveCompanyId(cfg, companyIdInput);
  const compCfg = cfg.companies[companyId];
  const hadCompanyData = Boolean(data.companies[companyId]);
  const compData = ensureCompanyData(data, companyId);
  const nowDate = new Date();
  const evalRes = evaluateCarrierRules(compData, compCfg, nowDate);
  if (!hadCompanyData || evalRes.mutated) {
    saveCarriersData(data);
  }

  const accounts = {};
  for (const c of CARRIER_CATALOG) {
    accounts[c.id] = publicCarrierAccount(compCfg.accounts?.[c.id], c.id, originUrl, companyId);
  }

  const companiesList = Object.values(cfg.companies).map(c => ({
    id: c.id,
    name: c.name,
    nip: c.nip || '',
    address: c.address || ''
  }));

  const stats30 = computeCarrierStats(compData.history || [], 30, 'all', nowDate);
  const stats90 = computeCarrierStats(compData.history || [], 90, 'all', nowDate);

  return {
    ok: true,
    today: localDateIso(0, nowDate),
    tomorrow: localDateIso(1, nowDate),
    company: {
      id: compCfg.id,
      name: compCfg.name,
      nip: compCfg.nip || '',
      address: compCfg.address || ''
    },
    companies: companiesList,
    catalog: CARRIER_CATALOG,
    accounts,
    pickups: compData.pickups || [],
    inbound: compData.inbound || [],
    unscheduledParcels: compData.unscheduledParcels || {},
    alerts: evalRes.alerts,
    proposals: evalRes.proposals,
    collisions: evalRes.collisions,
    inpostWebhookGap: evalRes.inpostWebhookGap,
    history: compData.history || [],
    stats30,
    stats90,
    webhookLogs: (compData.webhookLogs || []).slice(0, 20),
    lastPollAt: compData.lastPollAt || ''
  };
}

async function runCarrierPollingForCompany(companyIdInput) {
  const cfg = loadCarriersConfig();
  const data = loadCarriersData();
  const companyId = resolveCompanyId(cfg, companyIdInput);
  const compCfg = cfg.companies[companyId];
  const compData = ensureCompanyData(data, companyId);
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const results = [];

  for (const c of CARRIER_CATALOG) {
    const acc = compCfg.accounts?.[c.id];
    if (!acc || acc.enabled === false) continue;
    const adapter = getCarrierAdapter(c.id);
    if (!adapter) continue;
    const secrets = decryptCarrierSecrets(acc);
    const trackingList = (compData.pickups || [])
      .filter(p => p.provider === c.id && p.date === localDateIso(0, nowDate) && !['collected', 'cancelled'].includes(p.status))
      .flatMap(p => (p.parcels || []).map(x => x.tracking));

    const pollRes = await adapter.fetchTrackingStatuses(acc, secrets, trackingList, companyId);
    acc.lastPollAt = nowIso;
    for (const p of (compData.pickups || [])) {
      if (p.provider === c.id && p.date === localDateIso(0, nowDate) && !['collected', 'cancelled'].includes(p.status)) {
        p.lastSyncAt = nowIso;
        if (!p.syncMethod) p.syncMethod = 'polling';
      }
    }
    results.push({
      provider: c.id,
      ok: Boolean(pollRes?.ok),
      mode: pollRes?.mode || acc.mode || 'sandbox',
      checkedCount: pollRes?.checkedCount || 0,
      batches: pollRes?.batches || 1
    });
  }

  compData.lastPollAt = nowIso;
  const evalRes = evaluateCarrierRules(compData, compCfg, nowDate);
  saveCarriersConfig(cfg);
  saveCarriersData(data);
  return {
    ok: true,
    companyId,
    polledAt: nowIso,
    results,
    alertsCount: evalRes.alerts.length,
    proposalsCount: evalRes.proposals.length,
    collisionsCount: evalRes.collisions.length
  };
}

async function handleCarrierRoutes(req, res, parsedUrl, pathname, originUrl) {
  if (!pathname.startsWith('/api/carriers')) return false;

  // 1. Odbiornik webhooków: POST /api/carriers/webhooks/:provider/:companyId
  const whMatch = pathname.match(/^\/api\/carriers\/webhooks\/([a-z0-9_-]+)\/([a-zA-Z0-9_-]+)$/);
  if (req.method === 'POST' && whMatch) {
    const provider = whMatch[1].toLowerCase();
    const companyId = decodeURIComponent(whMatch[2]);
    const adapter = getCarrierAdapter(provider);
    if (!adapter) {
      sendJson(res, 404, { ok: false, error: 'Nieznany przewoźnik webhooka.' });
      return true;
    }
    const cfg = loadCarriersConfig();
    const compCfg = cfg.companies?.[companyId];
    if (!compCfg) {
      sendJson(res, 404, { ok: false, error: 'Nieznana firma (companyId).' });
      return true;
    }
    const rawText = await readRawBody(req, 512 * 1024);
    let body = {};
    if (rawText.trim()) {
      try { body = JSON.parse(rawText); } catch {
        sendJson(res, 400, { ok: false, error: 'Nieprawidłowy JSON w payloadzie webhooka.' });
        return true;
      }
    }
    const acc = compCfg.accounts?.[provider] || createDefaultAccountConfig(provider);
    const secrets = decryptCarrierSecrets(acc);
    const handled = adapter.handleWebhook(acc, secrets, body, req.headers, rawText);
    if (!handled.ok) {
      sendJson(res, handled.status || 401, { ok: false, error: handled.error || 'Błąd weryfikacji webhooka.' });
      return true;
    }

    const data = loadCarriersData();
    const compData = ensureCompanyData(data, companyId);
    const today = localDateIso();
    let targetPickup = null;
    if (handled.pickupId) {
      targetPickup = compData.pickups.find(p => p.id === handled.pickupId || p.dispatchId === handled.pickupId);
    }
    if (!targetPickup && handled.dispatchId) {
      targetPickup = compData.pickups.find(p => p.dispatchId === handled.dispatchId);
    }
    if (!targetPickup) {
      targetPickup = compData.pickups.find(p => p.provider === provider && p.date === today && !['collected', 'cancelled'].includes(p.status))
        || compData.pickups.find(p => p.provider === provider && p.date === today);
    }

    if (targetPickup) {
      targetPickup.status = handled.mappedStatus;
      targetPickup.syncMethod = 'webhook';
      targetPickup.lastSyncAt = handled.receivedAt;
      if (handled.mappedStatus === 'collected') {
        targetPickup.actualArrival = handled.actualArrival || localTimeHm();
        targetPickup.collectedCount = targetPickup.declaredCount;
        targetPickup.uncollectedCount = 0;
        targetPickup.seededDelayed = false;
        targetPickup.delayed = false;
        (targetPickup.parcels || []).forEach(pr => { pr.status = 'collected'; });
      } else if (handled.mappedStatus === 'delayed') {
        targetPickup.delayed = true;
      } else {
        targetPickup.seededDelayed = false;
        targetPickup.delayed = false;
      }
    }

    acc.lastWebhookAt = handled.receivedAt;
    if (!Array.isArray(compData.webhookLogs)) compData.webhookLogs = [];
    compData.webhookLogs.unshift({
      at: handled.receivedAt,
      provider,
      event: handled.event,
      mappedStatus: handled.mappedStatus,
      pickupId: targetPickup?.id || '',
      message: handled.message,
      simulated: handled.simulated
    });
    compData.webhookLogs = compData.webhookLogs.slice(0, 40);
    saveCarriersConfig(cfg);
    saveCarriersData(data);

    sendJson(res, 200, {
      ok: true,
      received: true,
      provider,
      companyId,
      event: handled.event,
      mappedStatus: handled.mappedStatus,
      updatedPickupId: targetPickup?.id || null,
      simulated: handled.simulated,
      receivedAt: handled.receivedAt
    });
    return true;
  }

  // 2. Lista firm + dodawanie nowej firmy (multi-tenant)
  if (req.method === 'GET' && pathname === '/api/carriers/companies') {
    const cfg = loadCarriersConfig();
    const companies = Object.values(cfg.companies).map(c => ({
      id: c.id, name: c.name, nip: c.nip || '', address: c.address || ''
    }));
    sendJson(res, 200, { ok: true, companies, catalog: CARRIER_CATALOG });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/carriers/companies') {
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    if (!name) {
      sendJson(res, 400, { ok: false, error: 'Podaj nazwę firmy / hurtowni.' });
      return true;
    }
    const cfg = loadCarriersConfig();
    const data = loadCarriersData();
    const slug = name.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'firma';
    let id = `company_${slug}`;
    let n = 2;
    while (cfg.companies[id]) { id = `company_${slug}_${n++}`; }

    const accounts = {};
    for (const c of CARRIER_CATALOG) accounts[c.id] = createDefaultAccountConfig(c.id);
    cfg.companies[id] = {
      id,
      name,
      nip: String(body.nip || '').trim(),
      address: String(body.address || '').trim(),
      createdAt: new Date().toISOString(),
      accounts
    };
    data.companies[id] = createEmptyCompanyData(id);
    saveCarriersConfig(cfg);
    saveCarriersData(data);
    sendJson(res, 201, {
      ok: true,
      company: { id, name, nip: cfg.companies[id].nip, address: cfg.companies[id].address },
      state: buildCompanyCarrierState(id, originUrl)
    });
    return true;
  }

  // 3. Pełny stan modułu dla wybranej firmy
  if (req.method === 'GET' && pathname === '/api/carriers/state') {
    const companyId = parsedUrl.searchParams.get('companyId') || '';
    sendJson(res, 200, buildCompanyCarrierState(companyId, originUrl));
    return true;
  }

  // 4. Zapis konfiguracji konta przewoźnika (AES-256-GCM per companyId)
  const accPutMatch = pathname.match(/^\/api\/carriers\/accounts\/([a-z0-9_-]+)$/);
  if ((req.method === 'POST' && pathname === '/api/carriers/accounts') || (req.method === 'PUT' && accPutMatch)) {
    const body = await readBody(req);
    const provider = String(accPutMatch ? accPutMatch[1] : body.provider || '').toLowerCase();
    const meta = getCarrierMeta(provider);
    if (!meta) {
      sendJson(res, 400, { ok: false, error: 'Nieznany przewoźnik.' });
      return true;
    }
    const cfg = loadCarriersConfig();
    const companyId = resolveCompanyId(cfg, body.companyId);
    const compCfg = cfg.companies[companyId];
    const existing = compCfg.accounts[provider] || createDefaultAccountConfig(provider);

    const nextPublic = { ...(existing.publicFields || {}) };
    const pubKeys = getCarrierPublicFields(provider);
    if (body.publicFields && typeof body.publicFields === 'object') {
      for (const k of pubKeys) {
        if (body.publicFields[k] !== undefined) nextPublic[k] = String(body.publicFields[k]).trim();
      }
    }

    const nextEncrypted = body.clearSecrets ? {} : { ...(existing.encryptedSecrets || {}) };
    const secKeys = getCarrierSecretFields(provider);
    if (!body.clearSecrets && body.secrets && typeof body.secrets === 'object') {
      for (const k of secKeys) {
        const val = body.secrets[k];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          nextEncrypted[k] = encryptSecret(String(val).trim());
        }
      }
    }

    const sch = body.schedule && typeof body.schedule === 'object' ? body.schedule : existing.schedule;
    const nextWs = String(sch?.windowStart || existing.schedule?.windowStart || '14:00').trim();
    const nextWe = String(sch?.windowEnd || existing.schedule?.windowEnd || '16:00').trim();
    if (!isValidCarrierWindow(nextWs, nextWe)) {
      sendJson(res, 400, { ok: false, error: 'Godzina zakończenia okna odbioru musi być późniejsza niż godzina rozpoczęcia.' });
      return true;
    }
    compCfg.accounts[provider] = {
      ...existing,
      provider,
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : existing.enabled,
      mode: body.mode === 'production' ? 'production' : 'sandbox',
      publicFields: nextPublic,
      encryptedSecrets: nextEncrypted,
      schedule: {
        fixedSchedule: Boolean(sch?.fixedSchedule),
        days: Array.isArray(sch?.days) && sch.days.length ? sch.days : ['Pn', 'Wt', 'Śr', 'Cz', 'Pt'],
        windowStart: nextWs,
        windowEnd: nextWe
      },
      cutoffBufferMin: Math.max(0, Math.min(240, Number(body.cutoffBufferMin ?? existing.cutoffBufferMin ?? 30))),
      autoProposalThreshold: Math.max(0, Math.min(5000, Number(body.autoProposalThreshold ?? existing.autoProposalThreshold ?? 15))),
      requireConfirmation: body.requireConfirmation !== undefined ? Boolean(body.requireConfirmation) : existing.requireConfirmation,
      defaultRamp: Math.max(1, Math.min(4, Number(body.defaultRamp ?? existing.defaultRamp ?? 1))),
      pollIntervalMin: Math.max(5, Math.min(180, Number(body.pollIntervalMin ?? existing.pollIntervalMin ?? 15))),
      updatedAt: new Date().toISOString()
    };

    saveCarriersConfig(cfg);
    sendJson(res, 200, {
      ok: true,
      companyId,
      account: publicCarrierAccount(compCfg.accounts[provider], provider, originUrl, companyId),
      state: buildCompanyCarrierState(companyId, originUrl)
    });
    return true;
  }

  // 5. Test połączenia z kontem przewoźnika
  const testMatch = pathname.match(/^\/api\/carriers\/accounts\/([a-z0-9_-]+)\/test$/);
  if (req.method === 'POST' && testMatch) {
    const provider = testMatch[1].toLowerCase();
    const adapter = getCarrierAdapter(provider);
    if (!adapter) {
      sendJson(res, 404, { ok: false, error: 'Nieznany przewoźnik.' });
      return true;
    }
    const body = await readBody(req);
    const cfg = loadCarriersConfig();
    const companyId = resolveCompanyId(cfg, body.companyId);
    const compCfg = cfg.companies[companyId];
    const stored = compCfg.accounts[provider] || createDefaultAccountConfig(provider);
    const mergedAccount = {
      ...stored,
      mode: body.mode ? (body.mode === 'production' ? 'production' : 'sandbox') : stored.mode,
      publicFields: { ...(stored.publicFields || {}), ...(body.publicFields || {}) }
    };
    const storedSecrets = decryptCarrierSecrets(stored);
    const mergedSecrets = { ...storedSecrets };
    if (body.secrets && typeof body.secrets === 'object') {
      for (const [k, v] of Object.entries(body.secrets)) {
        if (v && String(v).trim()) mergedSecrets[k] = String(v).trim();
      }
    }

    const result = await adapter.testConnection(mergedAccount, mergedSecrets);
    stored.lastTestAt = new Date().toISOString();
    stored.lastTestOk = Boolean(result.ok);
    stored.lastTestMsg = String(result.message || '');
    saveCarriersConfig(cfg);

    sendJson(res, 200, {
      ok: true,
      test: result,
      account: publicCarrierAccount(stored, provider, originUrl, companyId)
    });
    return true;
  }

  // 6. Dostępne okna podjazdu (timeframes)
  if (req.method === 'GET' && pathname === '/api/carriers/timeframes') {
    const companyId = parsedUrl.searchParams.get('companyId') || '';
    const provider = String(parsedUrl.searchParams.get('provider') || 'inpost').toLowerCase();
    const dateIso = parsedUrl.searchParams.get('date') || localDateIso();
    const adapter = getCarrierAdapter(provider);
    if (!adapter) {
      sendJson(res, 400, { ok: false, error: 'Nieznany przewoźnik.' });
      return true;
    }
    const cfg = loadCarriersConfig();
    const cid = resolveCompanyId(cfg, companyId);
    const acc = cfg.companies[cid].accounts?.[provider] || createDefaultAccountConfig(provider);
    const secrets = decryptCarrierSecrets(acc);
    const tf = await adapter.getPickupTimeframes(acc, secrets, dateIso);
    sendJson(res, 200, tf);
    return true;
  }

  // 7. Zamówienie / dodanie nowego podjazdu
  if (req.method === 'POST' && pathname === '/api/carriers/pickups') {
    const body = await readBody(req);
    const provider = String(body.provider || 'inpost').toLowerCase();
    const adapter = getCarrierAdapter(provider);
    if (!adapter) {
      sendJson(res, 400, { ok: false, error: 'Nieznany przewoźnik.' });
      return true;
    }
    const cfg = loadCarriersConfig();
    const data = loadCarriersData();
    const companyId = resolveCompanyId(cfg, body.companyId);
    const compCfg = cfg.companies[companyId];
    const compData = ensureCompanyData(data, companyId);
    const acc = compCfg.accounts?.[provider] || createDefaultAccountConfig(provider);
    const secrets = decryptCarrierSecrets(acc);

    const reqWs = String(body.windowStart || acc.schedule?.windowStart || '15:00').trim();
    const reqWe = String(body.windowEnd || acc.schedule?.windowEnd || '17:00').trim();
    if (!isValidCarrierWindow(reqWs, reqWe)) {
      sendJson(res, 400, { ok: false, error: 'Godzina zakończenia okna podjazdu musi być późniejsza niż godzina rozpoczęcia.' });
      return true;
    }

    const created = await adapter.createPickupOrder(acc, secrets, {
      date: body.date || localDateIso(),
      windowStart: reqWs,
      windowEnd: reqWe,
      ramp: Number(body.ramp || acc.defaultRamp || 1),
      parcelCount: Math.max(1, Number(body.parcelCount || 1)),
      cargoType: body.cargoType || adapter.meta.cargoDefault || 'parcels'
    });

    // Jeśli aktualizujemy istniejący pickup o statusie 'pending'
    let savedPickup = null;
    if (body.existingPickupId) {
      const ex = compData.pickups.find(p => p.id === body.existingPickupId);
      if (ex) {
        ex.windowStart = created.windowStart;
        ex.windowEnd = created.windowEnd;
        ex.ramp = created.ramp;
        ex.status = created.status;
        ex.source = created.source;
        ex.dispatchId = created.dispatchId;
        ex.lastSyncAt = created.createdAt;
        ex.seededDelayed = false;
        ex.delayed = false;
        savedPickup = ex;
      }
    }

    if (!savedPickup) {
      const readyN = body.readyCount !== undefined ? Number(body.readyCount) : created.parcelCount;
      const uid = crypto.randomBytes(2).toString('hex').toUpperCase();
      savedPickup = {
        id: `PKP-${companyId.slice(-4).toUpperCase()}-${Date.now().toString().slice(-4)}${uid}`,
        provider,
        providerName: created.providerName,
        cargoType: created.cargoType,
        date: created.date,
        windowStart: created.windowStart,
        windowEnd: created.windowEnd,
        cutoffBufferMin: Number(acc.cutoffBufferMin ?? 30),
        ramp: created.ramp,
        status: created.status,
        source: created.source,
        dispatchId: created.dispatchId,
        syncMethod: adapter.meta.supportsWebhook ? 'webhook' : 'polling',
        lastSyncAt: created.createdAt,
        declaredCount: created.parcelCount,
        readyCount: Math.min(created.parcelCount, Math.max(0, readyN)),
        collectedCount: 0,
        uncollectedCount: 0,
        carriedOverCount: 0,
        hallNotifiedAt: '',
        hallNotice: '',
        manifestNo: '',
        parcels: generateSampleParcels(provider, created.parcelCount, created.cargoType, compData.pickups.length + 1)
      };
      compData.pickups.push(savedPickup);
    }

    // Wyzeruj pulę niezaplanowanych paczek, jeśli zamówiono z auto-propozycji
    if (body.fromProposal && compData.unscheduledParcels?.[provider]) {
      compData.unscheduledParcels[provider] = 0;
    }

    saveCarriersData(data);
    sendJson(res, 201, {
      ok: true,
      order: created,
      pickup: savedPickup,
      state: buildCompanyCarrierState(companyId, originUrl)
    });
    return true;
  }

  // 8. Akcje na konkretnym odbiorze: /api/carriers/pickups/:id/(notify-hall|manifest|confirm|ramp)
  const pkpActMatch = pathname.match(/^\/api\/carriers\/pickups\/([^/]+)\/(notify-hall|manifest|confirm|ramp)$/);
  if (pkpActMatch) {
    const pickupId = decodeURIComponent(pkpActMatch[1]);
    const action = pkpActMatch[2];

    if (action === 'manifest' && (req.method === 'GET' || req.method === 'POST')) {
      const body = req.method === 'POST' ? await readBody(req) : {};
      const reqComp = body.companyId || parsedUrl.searchParams.get('companyId') || '';
      const cfg = loadCarriersConfig();
      const data = loadCarriersData();
      const companyId = resolveCompanyId(cfg, reqComp);
      const compCfg = cfg.companies[companyId];
      const compData = ensureCompanyData(data, companyId);
      const pickup = compData.pickups.find(p => p.id === pickupId);
      if (!pickup) {
        sendJson(res, 404, { ok: false, error: 'Nie znaleziono odbioru.' });
        return true;
      }
      const adapter = getCarrierAdapter(pickup.provider) || getCarrierAdapter('inpost');
      const acc = compCfg.accounts?.[pickup.provider] || createDefaultAccountConfig(pickup.provider);
      const manifest = adapter.generateManifest(acc, pickup, compCfg);
      pickup.manifestNo = manifest.manifestNo;
      pickup.manifestGeneratedAt = manifest.generatedAt;
      saveCarriersData(data);
      sendJson(res, 200, { ok: true, manifest });
      return true;
    }

    if (action === 'notify-hall' && req.method === 'POST') {
      const body = await readBody(req);
      const cfg = loadCarriersConfig();
      const data = loadCarriersData();
      const companyId = resolveCompanyId(cfg, body.companyId);
      const compData = ensureCompanyData(data, companyId);
      const pickup = compData.pickups.find(p => p.id === pickupId);
      if (!pickup) {
        sendJson(res, 404, { ok: false, error: 'Nie znaleziono odbioru.' });
        return true;
      }
      const missing = Math.max(0, (Number(pickup.declaredCount) || 0) - (Number(pickup.readyCount) || 0));
      const unit = pickup.cargoType === 'pallets' ? 'palet EUR' : 'paczek';
      const defaultMsg = `${pickup.providerName} przyjedzie ${pickup.windowStart}–${pickup.windowEnd} na Rampę ${pickup.ramp}. Przygotuj ${pickup.declaredCount} ${unit}${missing > 0 ? `, brakuje ${missing}` : ' (komplet gotowy)'}.`;
      pickup.hallNotifiedAt = localTimeHm();
      pickup.hallNotice = String(body.message || defaultMsg).trim();
      saveCarriersData(data);
      sendJson(res, 200, {
        ok: true,
        pickup,
        notice: pickup.hallNotice,
        notifiedAt: pickup.hallNotifiedAt,
        state: buildCompanyCarrierState(companyId, originUrl)
      });
      return true;
    }

    if (action === 'confirm' && req.method === 'POST') {
      const body = await readBody(req);
      const cfg = loadCarriersConfig();
      const data = loadCarriersData();
      const companyId = resolveCompanyId(cfg, body.companyId);
      const compData = ensureCompanyData(data, companyId);
      const handover = confirmPickupHandover(compData, pickupId, body, new Date());
      saveCarriersData(data);
      sendJson(res, 200, {
        ok: true,
        handover,
        state: buildCompanyCarrierState(companyId, originUrl)
      });
      return true;
    }

    if (action === 'ramp' && (req.method === 'POST' || req.method === 'PATCH')) {
      const body = await readBody(req);
      const cfg = loadCarriersConfig();
      const data = loadCarriersData();
      const companyId = resolveCompanyId(cfg, body.companyId);
      const compData = ensureCompanyData(data, companyId);
      const pickup = compData.pickups.find(p => p.id === pickupId);
      if (!pickup) {
        sendJson(res, 404, { ok: false, error: 'Nie znaleziono odbioru.' });
        return true;
      }
      const candWs = body.windowStart ? String(body.windowStart).trim() : pickup.windowStart;
      const candWe = body.windowEnd ? String(body.windowEnd).trim() : pickup.windowEnd;
      if ((body.windowStart || body.windowEnd) && !isValidCarrierWindow(candWs, candWe)) {
        sendJson(res, 400, { ok: false, error: 'Godzina zakończenia okna odbioru musi być późniejsza niż godzina rozpoczęcia.' });
        return true;
      }
      if (body.ramp !== undefined) pickup.ramp = Math.max(1, Math.min(4, Number(body.ramp) || 1));
      if (body.windowStart) pickup.windowStart = candWs;
      if (body.windowEnd) pickup.windowEnd = candWe;
      if (body.date) pickup.date = String(body.date).trim();
      if (body.rescheduled) {
        pickup.seededDelayed = false;
        pickup.delayed = false;
        if (pickup.status === 'delayed') pickup.status = 'confirmed_api';
      }
      saveCarriersData(data);
      sendJson(res, 200, {
        ok: true,
        pickup,
        state: buildCompanyCarrierState(companyId, originUrl)
      });
      return true;
    }
  }

  // 9. Pominięcie auto-propozycji na dziś
  const propDismissMatch = pathname.match(/^\/api\/carriers\/proposals\/([^/]+)\/dismiss$/);
  if (req.method === 'POST' && propDismissMatch) {
    const body = await readBody(req);
    const cfg = loadCarriersConfig();
    const data = loadCarriersData();
    const companyId = resolveCompanyId(cfg, body.companyId);
    const compData = ensureCompanyData(data, companyId);
    const provider = String(body.provider || '').toLowerCase();
    if (!compData.dismissedProposals) compData.dismissedProposals = {};
    if (provider) compData.dismissedProposals[`${localDateIso()}:${provider}`] = true;
    saveCarriersData(data);
    sendJson(res, 200, { ok: true, state: buildCompanyCarrierState(companyId, originUrl) });
    return true;
  }

  // 10. Dostawy DO magazynu (Inbound / Awizacje)
  if (req.method === 'GET' && pathname === '/api/carriers/inbound') {
    const cfg = loadCarriersConfig();
    const data = loadCarriersData();
    const companyId = resolveCompanyId(cfg, parsedUrl.searchParams.get('companyId') || '');
    const compData = ensureCompanyData(data, companyId);
    sendJson(res, 200, { ok: true, companyId, inbound: compData.inbound || [] });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/carriers/inbound') {
    const body = await readBody(req);
    const supplier = String(body.supplier || '').trim();
    if (!supplier) {
      sendJson(res, 400, { ok: false, error: 'Podaj nazwę dostawcy.' });
      return true;
    }
    const inbWs = String(body.windowStart || '10:00').trim();
    const inbWe = String(body.windowEnd || '12:00').trim();
    if (!isValidCarrierWindow(inbWs, inbWe)) {
      sendJson(res, 400, { ok: false, error: 'Godzina zakończenia okna dostawy musi być późniejsza niż godzina rozpoczęcia.' });
      return true;
    }
    const cfg = loadCarriersConfig();
    const data = loadCarriersData();
    const companyId = resolveCompanyId(cfg, body.companyId);
    const compData = ensureCompanyData(data, companyId);
    const provider = String(body.provider || 'pallet').toLowerCase();
    const meta = getCarrierMeta(provider);
    const items = normalizeInboundItems(body.items || []);
    const supplierSscc = String(body.supplierSscc || '').replace(/\D/g, '').slice(0, 18);
    const itemsQtySum = items.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
    const unitsCount = itemsQtySum > 0 ? itemsQtySum : Math.max(1, Number(body.unitsCount || 100));
    const palletsRequired = Math.max(1, Number(body.palletsRequired || 2));
    const uid = crypto.randomBytes(2).toString('hex').toUpperCase();
    const item = {
      id: `INB-${companyId.slice(-4).toUpperCase()}-${Date.now().toString().slice(-4)}${uid}`,
      supplier,
      poNumber: String(body.poNumber || `PO-${new Date().getFullYear()}-${String(110 + (compData.inbound?.length || 0)).padStart(4, '0')}`).trim(),
      provider,
      carrierName: String(body.carrierName || meta?.name || 'Spedycja paletowa').trim(),
      tracking: String(body.tracking || '').trim() || `TRK-${Date.now().toString().slice(-6)}`,
      date: String(body.date || localDateIso()).trim(),
      windowStart: inbWs,
      windowEnd: inbWe,
      ramp: Math.max(1, Math.min(4, Number(body.ramp || 3))),
      unitsCount,
      packageDesc: String(body.packageDesc || `${unitsCount} szt. · ${palletsRequired} palet EUR`).trim(),
      palletsRequired,
      targetZone: String(body.targetZone || 'Strefa 2').trim(),
      transportStatus: String(body.transportStatus || 'scheduled').trim(),
      supplierSscc,
      items,
      note: String(body.note || '').trim()
    };
    compData.inbound.unshift(item);
    saveCarriersData(data);
    sendJson(res, 201, { ok: true, delivery: item, state: buildCompanyCarrierState(companyId, originUrl) });
    return true;
  }

  // 10b. Automatyczne rozwiązywanie wszystkich kolizji ramp (krok po kroku, bez powielania jednej rampy)
  if (req.method === 'POST' && pathname === '/api/carriers/collisions/resolve-all') {
    const body = await readBody(req);
    const cfg = loadCarriersConfig();
    const data = loadCarriersData();
    const companyId = resolveCompanyId(cfg, body.companyId);
    const compData = ensureCompanyData(data, companyId);
    const filterDate = body.date ? String(body.date).trim() : null;
    const resolution = resolveRampCollisions(compData, filterDate);
    saveCarriersData(data);
    sendJson(res, 200, {
      ok: true,
      resolution,
      state: buildCompanyCarrierState(companyId, originUrl)
    });
    return true;
  }

  const inbActMatch = pathname.match(/^\/api\/carriers\/inbound\/([^/]+)\/(ramp|status)$/);
  if (inbActMatch && (req.method === 'POST' || req.method === 'PATCH')) {
    const inbId = decodeURIComponent(inbActMatch[1]);
    const act = inbActMatch[2];
    const body = await readBody(req);
    const cfg = loadCarriersConfig();
    const data = loadCarriersData();
    const companyId = resolveCompanyId(cfg, body.companyId);
    const compData = ensureCompanyData(data, companyId);
    const item = compData.inbound.find(x => x.id === inbId);
    if (!item) {
      sendJson(res, 404, { ok: false, error: 'Nie znaleziono awizacji dostawy.' });
      return true;
    }
    if (act === 'ramp') {
      const candWs = body.windowStart ? String(body.windowStart).trim() : item.windowStart;
      const candWe = body.windowEnd ? String(body.windowEnd).trim() : item.windowEnd;
      if ((body.windowStart || body.windowEnd) && !isValidCarrierWindow(candWs, candWe)) {
        sendJson(res, 400, { ok: false, error: 'Godzina zakończenia okna dostawy musi być późniejsza niż godzina rozpoczęcia.' });
        return true;
      }
      if (body.ramp !== undefined) item.ramp = Math.max(1, Math.min(4, Number(body.ramp) || 1));
      if (body.windowStart) item.windowStart = candWs;
      if (body.windowEnd) item.windowEnd = candWe;
      if (body.date) item.date = String(body.date).trim();
    } else if (act === 'status' && body.transportStatus) {
      const nextSt = String(body.transportStatus).trim();
      const allowedStatuses = ['at_ramp', 'in_transit', 'hub', 'scheduled', 'received', 'cancelled'];
      if (!allowedStatuses.includes(nextSt)) {
        sendJson(res, 400, { ok: false, error: 'Nieprawidłowy status dostawy.' });
        return true;
      }
      item.transportStatus = nextSt;
    }
    saveCarriersData(data);
    sendJson(res, 200, { ok: true, delivery: item, state: buildCompanyCarrierState(companyId, originUrl) });
    return true;
  }

  // 11. Ręczny cykl pollingu + uruchomienie reguł
  if (req.method === 'POST' && pathname === '/api/carriers/poll') {
    const body = await readBody(req);
    const poll = await runCarrierPollingForCompany(body.companyId || '');
    sendJson(res, 200, {
      ok: true,
      poll,
      state: buildCompanyCarrierState(poll.companyId, originUrl)
    });
    return true;
  }

  return false;
}

// Zapasowy timer pollingu w tle (bez uderzania w zewnętrzne produkcyjne API w trybie sandbox)
const carrierPollTimer = setInterval(async () => {
  try {
    const cfg = loadCarriersConfig();
    const nowMs = Date.now();
    for (const [companyId, compCfg] of Object.entries(cfg.companies || {})) {
      let needsPoll = false;
      for (const acc of Object.values(compCfg.accounts || {})) {
        if (!acc || acc.enabled === false) continue;
        // W trybie production nie odpytujemy w tle bez jawnej konfiguracji
        if (acc.mode === 'production') continue;
        const mins = Math.max(5, Number(acc.pollIntervalMin || 15));
        const lastMs = acc.lastPollAt ? Date.parse(acc.lastPollAt) : 0;
        if (!lastMs || nowMs - lastMs >= mins * 60 * 1000) {
          needsPoll = true;
          break;
        }
      }
      if (needsPoll) {
        await runCarrierPollingForCompany(companyId).catch(() => {});
      }
    }
  } catch { /* ignoruj błąd cyklu w tle */ }
}, 60 * 1000);
carrierPollTimer.unref?.();

/* ==================== Katalog Produktów WMS & Zdjęcia ==================== */

const PRODUCT_IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};

function loadProductsCatalog() {
  const raw = readJsonCached(PRODUCTS_CATALOG_FILE);
  if (!raw || typeof raw !== 'object') {
    return { updatedAt: '', items: {} };
  }
  const items = raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items) ? raw.items : {};
  return {
    updatedAt: String(raw.updatedAt || ''),
    removed: raw.removed || {},
    items
  };
}

function saveProductsCatalog(catalog) {
  const next = {
    updatedAt: new Date().toISOString(),
    removed: catalog?.removed || {},
    items: catalog?.items && typeof catalog.items === 'object' && !Array.isArray(catalog.items) ? catalog.items : {}
  };
  writeJsonAtomic(PRODUCTS_CATALOG_FILE, next, 0o600);
  return next;
}

function normalizeNumberOrKeep(rawVal, existingVal, fallback, { roundInt = false, minVal = null, decimals = 2 } = {}) {
  if (rawVal === undefined || rawVal === null || rawVal === '') {
    if (existingVal !== undefined && existingVal !== null && Number.isFinite(Number(existingVal))) {
      return Number(existingVal);
    }
    return fallback;
  }
  const n = Number(String(rawVal).replace(',', '.'));
  if (!Number.isFinite(n)) {
    return existingVal !== undefined && existingVal !== null && Number.isFinite(Number(existingVal))
      ? Number(existingVal)
      : fallback;
  }
  let out = roundInt ? Math.round(n) : Math.round(n * Math.pow(10, decimals)) / Math.pow(10, decimals);
  if (minVal !== null && out < minVal) out = minVal;
  return out;
}

function normalizeEansList(patch, existing) {
  const list = [];
  const pushClean = val => {
    const s = String(val?.code ?? val ?? '').trim().slice(0, 48);
    if (s === '[object Object]' || s === 'undefined') return;
    if (s && !list.includes(s)) list.push(s);
  };
  if (patch.ean !== undefined && patch.ean !== null) pushClean(patch.ean);
  if (Array.isArray(patch.eans)) {
    for (const e of patch.eans) pushClean(e);
  } else if (patch.ean === undefined && Array.isArray(existing?.eans)) {
    for (const e of existing.eans) pushClean(e);
  }
  return list.slice(0, 12);
}

// Keep the cover and the rights declaration tied to a specific photo, including edits.
function catalogMedia(patch, existing, cover) {
  function photo(value) {
    const src = String(value?.src ?? value ?? '').trim();
    if (!src || src.length > 2000) return null;
    const local = /^(?:\/api\/products\/image\/|\/?products\/)[\w.-]+\.(?:jpe?g|png|webp)$/i.test(src);
    if (!local) {
      try {
        const url = new URL(src);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
      } catch { return null; }
    }
    const origin = typeof value?.origin === 'string' ? value.origin.slice(0,2000) : '';
    return {src, origin, approved:value?.approved===true, original:String(value?.original||'').slice(0,2000),
      size:Math.max(0,Math.min(50000,Number(value?.size)||0)), fingerprint:String(value?.fingerprint||'').slice(0,64)};
  }
  const input = Array.isArray(patch.gallery) ? patch.gallery : existing?.gallery || [];
  const gallery = [], seen = new Set();
  for (const raw of input.slice(0,6)) {
    const rec = photo(raw);
    if (rec && !seen.has(rec.src)) {gallery.push(rec); seen.add(rec.src);}
  }
  if (cover && !seen.has(cover) && !Array.isArray(patch.gallery)) {
    const rec = photo(cover);
    if (rec) gallery.unshift(rec);
  }
  const logo = photo(patch.logo === undefined ? existing?.logo : patch.logo);
  return {gallery:gallery.slice(0,6),img:gallery[0]?.src||'',logo};
}

// Warehouse media library. Exact barcode only, up to six numbered views.
function warehouseImages(code) {
  if (!/^(?:\d{8}|\d{12,14})$/.test(code)) return [];
  const list=[];
  for(let i=1;i<=6;i++) {
    for(const ext of ['jpg','jpeg','png','webp']) {
      const file=`products/${code}-${i}.${ext}`;
      const stat=fs.statSync(path.join(__dirname,file),{throwIfNoEntry:false});
      if(stat?.isFile() && stat.size>0 && stat.size<=4194304){list.push(file);break;}
    }
  }
  return list;
}

function normalizeCatalogRecord(sku, patch = {}, existing = null, nowIso = new Date().toISOString()) {
  const cleanSku = String(sku || patch.sku || existing?.sku || '').trim().slice(0, 48);
  const name = patch.name !== undefined
    ? String(patch.name || '').trim().slice(0, 180)
    : String(existing?.name || cleanSku);
  const description = patch.description !== undefined
    ? String(patch.description || '').trim().slice(0, 8000)
    : String(existing?.description || '');
  const cat = patch.cat !== undefined
    ? String(patch.cat || 'Dom').trim().slice(0, 80)
    : String(existing?.cat || 'Dom');
  const price = normalizeNumberOrKeep(patch.price, existing?.price, 0, { minVal: 0, decimals: 2 });
  const cost = normalizeNumberOrKeep(patch.cost, existing?.cost, 0, { minVal: 0, decimals: 2 });
  const qty = normalizeNumberOrKeep(patch.qty, existing?.qty, 0, { roundInt: true, minVal: 0 });
  const min = normalizeNumberOrKeep(patch.min, existing?.min, 5, { roundInt: true, minVal: 0 });
  const kg = normalizeNumberOrKeep(patch.kg ?? patch.weightKg, existing?.kg, 0.45, { minVal: 0, decimals: 3 });
  const cartonCap = normalizeNumberOrKeep(patch.cartonCap, existing?.cartonCap, 24, { roundInt: true, minVal: 1 });

  let dims = existing?.dims ?? '';
  if (patch.dims !== undefined) {
    if (Array.isArray(patch.dims)) {
      dims = patch.dims.slice(0,3).map(n=>Math.max(1,Number(n)||1));
    } else if (patch.dims && typeof patch.dims === 'object') {
      dims = { ...patch.dims };
    } else {
      dims = String(patch.dims || '').trim().slice(0, 80);
    }
  }

  const supplierCode = patch.supplierCode !== undefined
    ? String(patch.supplierCode || '').trim().slice(0, 80)
    : String(existing?.supplierCode || '');
  const dated = patch.dated !== undefined ? Boolean(patch.dated) : Boolean(existing?.dated);
  const img = patch.img !== undefined
    ? String(patch.img || '').trim().slice(0, 1000)
    : String(existing?.img || '');
  const eans = normalizeEansList(patch, existing);
  const loc = patch.loc !== undefined
    ? String(patch.loc || '').trim().slice(0, 40)
    : String(existing?.loc || '');
  const isBase = patch.isBase !== undefined ? Boolean(patch.isBase) : Boolean(existing?.isBase);
  const currency = patch.currency !== undefined
    ? (String(patch.currency || 'PLN').trim().toUpperCase().slice(0, 8) || 'PLN')
    : String(existing?.currency || 'PLN');

  const publications = {
    ...(existing?.publications && typeof existing.publications === 'object' ? existing.publications : {}),
    ...(patch.publications && typeof patch.publications === 'object' && !Array.isArray(patch.publications) ? patch.publications : {})
  };

  return {
    sku: cleanSku,
    brand: String(patch.brand ?? existing?.brand ?? '').trim().slice(0,100),
    condition: String(patch.condition ?? existing?.condition ?? '').slice(0,48),
    name: name || cleanSku,
    description,
    cat: cat || 'Dom',
    price,
    cost,
    qty,
    min,
    kg,
    dims,
    cartonCap,
    supplierCode,
    dated,
    ...catalogMedia(patch,existing,img),
    model: String(patch.model ?? existing?.model ?? '').trim().slice(0,100),
    eans,
    loc,
    isBase,
    currency,
    publications,
    updatedAt: nowIso
  };
}

function detectImageMagic(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { format: 'png', ext: 'png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { format: 'jpeg', ext: 'jpg', mime: 'image/jpeg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
    && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return { format: 'webp', ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function writeBufferAtomic(filePath, buf, mode = 0o600) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, buf, { mode });
    fs.renameSync(tmpPath, filePath);
  } catch {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    fs.writeFileSync(filePath, buf, { mode });
  }
}

function resolveLocalProductImage(imgPath) {
  const raw = String(imgPath || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    return { url: raw };
  }
  try {
    if (raw.startsWith('/api/products/image/')) {
      const seg = decodeURIComponent(raw.slice('/api/products/image/'.length).split('?')[0]);
      if (!seg || seg.includes('..') || seg.includes('/') || seg.includes('\\') || !/^[a-zA-Z0-9._-]+$/.test(seg)) return null;
      const fullPath = path.resolve(PRODUCT_IMAGES_DIR, seg);
      const rel = path.relative(PRODUCT_IMAGES_DIR, fullPath);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
      if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) return null;
      const st = fs.statSync(fullPath);
      if (st.size <= 0 || st.size > 4 * 1024 * 1024) return null;
      const buf = fs.readFileSync(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const mime = PRODUCT_IMAGE_MIME[ext] || detectImageMagic(buf)?.mime || 'image/png';
      return { buffer: buf, base64: buf.toString('base64'), mime, filename: seg };
    }
    const cleanRel = raw.split('?')[0].replace(/^\/+/, '').replace(/\\/g, '/');
    if (cleanRel.startsWith('products/') && isAllowedStaticRelativePath(cleanRel)) {
      const fullPath = path.resolve(__dirname, cleanRel);
      const rel = path.relative(__dirname, fullPath).replace(/\\/g, '/');
      if (!rel.startsWith('products/') || rel.includes('..')) return null;
      if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) return null;
      const st = fs.statSync(fullPath);
      if (st.size <= 0 || st.size > 4 * 1024 * 1024) return null;
      const buf = fs.readFileSync(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const mime = PRODUCT_IMAGE_MIME[ext] || detectImageMagic(buf)?.mime || 'image/png';
      return { buffer: buf, base64: buf.toString('base64'), mime, filename: path.basename(fullPath) };
    }
  } catch {
    return null;
  }
  return null;
}

function copyScope(cfg){
  return crypto.createHash('sha256').update(JSON.stringify([DATA_DIR,cfg.provider,cfg.model||DEFAULT_MODELS[cfg.provider],cfg.updatedAt,accountFingerprints.get(cfg.provider)])).digest('hex');
}
const copyCache=createCopyCache({directory:DATA_DIR,seal:encryptSecret,open:decryptSecret});
const scans=createScanPipeline({directory:DATA_DIR});
async function handleProductRoutes(req, res, parsedUrl, pathname, originUrl = '') {
  if (req.method === 'POST' && ['/api/products/scan-draft','/api/products/lookup', '/api/products/compare', '/api/products/suggest', '/api/products/phone'].includes(pathname)) {
    const body = await readBody(req, pathname.endsWith('/suggest') ? 6 * 1024 * 1024 : 48000);
    try {
      if (pathname.endsWith('/phone')) {
        const { phoneBridge } = await import('./phone-bridge.mjs');
        if (!['start', 'stop', 'status'].includes(body.action)) throw Error('Nieznana operacja');
        return sendJson(res, 200, { ok: true, ...await phoneBridge(body.action, { lang: body.lang, after: body.after, initiator: body.initiator }) }), true;
      }
      if(pathname.endsWith('/compare')){
        const {compareProductPrices}=await import('./product-intelligence.mjs');
        const result=await compareProductPrices(body);
        return sendJson(res,200,{ok:true,result}),true;
      }
      const { lookupBarcode, suggestProduct } = await import('./product-intelligence.mjs');
      const cfg = loadConfig();
      const isCli = isCliProvider(cfg.provider);
      const selected=isCli&&cfg.mode!=='demo'&&Boolean(resolveCliPath(cfg.provider));
      const onlyLookup=pathname.endsWith('/lookup')&&(body.series===true||body.enrichWithAi===false);
      const connected=selected&&(onlyLookup||!!(await inspectCliProviderCached(cfg.provider)).loggedIn);
      const scope=copyScope(cfg);
      const usage=[];
      const resolvedOrigin = originUrl || `http://${req.headers.host || `${HOST}:${PORT}`}`;
      const account = {
        scope,provider: cfg.provider,
        model: cfg.model || DEFAULT_MODELS[cfg.provider],
        isCliAccount: isCli,
        connected,
        label: AI_PROVIDER_LABELS[cfg.provider] || cfg.provider
      };
      const callAssistantChat = (connected&&!onlyLookup)
        ? async ({ messages, maxTokens = 1600, temperature = 0.2 } = {}) => callProviderChat({
          provider: cfg.provider,
          apiKey: '',
          model: cfg.model || DEFAULT_MODELS[cfg.provider],
          messages,
          tools: [],
          maxTokens,
          temperature,
          originUrl: resolvedOrigin
        }).then(res=>{usage.push(res.usage||null);return res})
        : null;
      const ctx = {
        memo:(kind,input,run,valid)=>copyCache(scope,kind,input,run,valid),
        supplierRecord: code => readJsonCached(path.join(DATA_DIR, 'supplier-catalog.json'))?.[code]
          ?? readJsonCached(path.join(__dirname, 'supplier-examples.json'))?.[code],
        readImage: resolveLocalProductImage,
        account,
        callAssistantChat
      };
      if(pathname.endsWith('/scan-draft')){
        const result=Array.isArray(body.items)
          ? await Promise.all(body.items.slice(0,5).map(item=>scans.draft({...item,lang:body.lang},ctx)))
          : await scans.draft(body,ctx);
        return sendJson(res,200,{ok:true,result,usage}),true;
      }
      const isAI = pathname.endsWith('/suggest');
      if (isAI) {
        if (
          !body?.image
          || !String(body.context || '').trim()
          || !String(body.condition || '').trim()
          || (body.qty !== undefined && body.qty !== null && (body.qty === '' || !Number.isInteger(+body.qty) || +body.qty < 0))
        ) {
          throw Error('Dodaj zdjęcie, opis i stan.');
        }
      }
      const payload = isAI
        ? {
          image: body.image,
          name: body.name, brand: body.brand, model: body.model, description: body.description,
          weight: body.weight, length: body.length, width: body.width, height: body.height,
          context: body.context,
          condition: body.condition,
          qty: body.qty,
          reference: body.reference,
          ean: body.ean,
          lang: body.lang
        }
        : body;
      let result = !isAI && body.series===true ? await scans.lookup(payload,ctx) : await (isAI ? suggestProduct : lookupBarcode)(payload, ctx);
      if(!isAI && body.series===true) result={...result,aiAvailable:connected};
      const local = warehouseImages(String(isAI ? body.ean||'' : body.code||'').trim());
      if (local.length) {
        result = {...result, img:local[0], images:[...new Set([...local,...(result.images||[])])].slice(0,6), warehouseMedia:true};
      }
      return sendJson(res, 200, { ok: true, result, usage }), true;
    } catch (error) {
      return sendJson(res, 422, { ok: false, error: error.code === 'ERR_MODULE_NOT_FOUND' ? 'Brakuje modułu. Rozpakuj cały plik ZIP.' : String(error.message || 'Nie udało się pobrać danych.').slice(0, 480) }), true;
    }
  }
  if (req.method === 'POST' && pathname === '/api/products/image') {
    const body = await readBody(req, 6 * 1024 * 1024);
    const dataUrl = String(body?.dataUrl || '').trim();
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!m) {
      return sendJson(res, 400, { ok: false, error: 'Nieprawidłowy format zdjęcia. Dozwolone są wyłącznie pliki PNG, JPEG lub WEBP w formacie data URL (base64).' }), true;
    }
    const declaredType = m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase();
    const b64Clean = m[2].replace(/\s+/g, '');
    const buf = Buffer.from(b64Clean, 'base64');
    if (!buf.length) {
      return sendJson(res, 400, { ok: false, error: 'Przesłany plik zdjęcia jest pusty.' }), true;
    }
    if (buf.length > 4 * 1024 * 1024) {
      return sendJson(res, 400, { ok: false, error: 'Zdjęcie jest zbyt duże (maksymalny rozmiar po dekodowaniu to 4 MB).' }), true;
    }
    const magic = detectImageMagic(buf);
    if (!magic || magic.format !== declaredType) {
      return sendJson(res, 400, { ok: false, error: 'Zawartość pliku nie odpowiada deklarowanemu typowi obrazu (PNG/JPEG/WEBP).' }), true;
    }

    const rawBase = String(body.sku || body.filename || 'prod').replace(/\.[^.]+$/, '');
    const safePrefix = rawBase
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'prod';
    const savedName = `${safePrefix}-${crypto.randomBytes(4).toString('hex')}.${magic.ext}`;
    const targetPath = path.join(PRODUCT_IMAGES_DIR, savedName);
    writeBufferAtomic(targetPath, buf, 0o600);

    return sendJson(res, 201, {
      ok: true,
      url: `/api/products/image/${savedName}`,
      filename: savedName,
      size: buf.length
    }), true;
  }

  if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/api/products/image/')) {
    const rawSeg = pathname.slice('/api/products/image/'.length);
    if (!rawSeg || rawSeg.includes('/') || rawSeg.includes('\\')) {
      return sendJson(res, 400, { ok: false, error: 'Nieprawidłowa nazwa pliku zdjęcia.' }), true;
    }
    let filename = '';
    try {
      filename = decodeURIComponent(rawSeg);
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Nieprawidłowe kodowanie nazwy pliku.' }), true;
    }
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\') || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return sendJson(res, 400, { ok: false, error: 'Niedozwolona nazwa pliku zdjęcia.' }), true;
    }
    const ext = path.extname(filename).toLowerCase();
    const contentType = PRODUCT_IMAGE_MIME[ext];
    if (!contentType) {
      return sendJson(res, 400, { ok: false, error: 'Nieobsługiwane rozszerzenie pliku zdjęcia.' }), true;
    }
    const resolved = path.resolve(PRODUCT_IMAGES_DIR, filename);
    const rel = path.relative(PRODUCT_IMAGES_DIR, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      return sendJson(res, 403, { ok: false, error: 'Brak dostępu do ścieżki pliku.' }), true;
    }
    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      return sendJson(res, 404, { ok: false, error: 'Nie znaleziono zdjęcia produktu.' }), true;
    }
    const st = fs.statSync(resolved);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': st.size,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(resolved).pipe(res);
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/products/catalog') {
    const catalog = loadProductsCatalog();
    return sendJson(res, 200, {
      ok: true,
      updatedAt: catalog.updatedAt || '',
      removed: catalog.removed || {},
      items: catalog.items || {}
    }), true;
  }

  if (pathname.startsWith('/api/products/catalog/')) {
    const rawSku = pathname.slice('/api/products/catalog/'.length);
    if (!rawSku || rawSku.includes('/')) {
      return sendJson(res, 400, { ok: false, error: 'Nieprawidłowy symbol SKU w adresie.' }), true;
    }
    let sku = '';
    try {
      sku = decodeURIComponent(rawSku).trim().slice(0, 48);
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Nieprawidłowe kodowanie SKU.' }), true;
    }
    if (!sku) {
      return sendJson(res, 400, { ok: false, error: 'Podaj niepusty symbol SKU.' }), true;
    }

    if (productSyncInFlight.has(sku) && ['PUT', 'DELETE'].includes(req.method)) {
      return sendJson(res, 409, {ok:false, error:'Zapis tego produktu już trwa. Poczekaj na wynik.'}), true;
    }
    if (req.method === 'PUT') {
      const body = await readBody(req, 2 * 1024 * 1024);
      const catalog = loadProductsCatalog();
      if(catalog.removed?.[sku] || productSyncInFlight.has(sku)) return sendJson(res,409,{ok:false,error:'Karta usunięta lub w trakcie zapisu. Odśwież magazyn.'}),true;
      const existing = catalog.items[sku] || null;
      const item = normalizeCatalogRecord(sku, body && typeof body === 'object' ? body : {}, existing);
      catalog.items[sku] = item;
      saveProductsCatalog(catalog);
      return sendJson(res, 200, { ok: true, item }), true;
    }

    if (req.method === 'DELETE') {
      const body=await readBody(req,32768);
      if(body?.confirm!==sku) return sendJson(res,400,{ok:false,error:'Potwierdź kod produktu.'}),true;
      const catalog=loadProductsCatalog();
      if(productSyncInFlight.has(sku) || String(catalog.items[sku]?.updatedAt||'')!==String(body.updatedAt||'')) return sendJson(res,409,{ok:false,error:'Produkt zmieniono. Odśwież magazyn.'}),true;
      if(loadStoresData().orders.some(o=>!['sent','cancelled','canceled','delivered'].includes(o.status) && o.items?.some(i=>i.sku===sku)))return sendJson(res,409,{ok:false,error:'Produkt w aktywnym zamówieniu.'}),true;
      delete catalog.items[sku];
      catalog.removed??={};
      catalog.removed[sku]={at:new Date().toISOString(),links:Array.isArray(body.links)?body.links.filter(x=>typeof x==='string'&&x.length<256).slice(0,100):[]};
      saveProductsCatalog(catalog);
      return sendJson(res, 200, { ok: true, deletedSku: sku }), true;
    }
  }

  return false;
}

async function handleAutomationRoutes(req, res, parsedUrl, pathname) {
  if (!pathname.startsWith('/api/automations')) return false;

  const queryCompanyId = parsedUrl.searchParams.get('companyId') || '';

  // 1. GET /api/automations/state
  if (req.method === 'GET' && pathname === '/api/automations/state') {
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    sendJson(res, 200, buildCompanyAutomationsState(company));
    return true;
  }

  // 2. POST /api/automations/global-pause
  if (req.method === 'POST' && pathname === '/api/automations/global-pause') {
    const body = await readBody(req);
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    company.globalPaused = Boolean(body.paused);
    saveAutomationsStore(DATA_DIR, store);
    sendJson(res, 200, {
      ok: true,
      companyId: company.companyId,
      globalPaused: company.globalPaused,
      state: buildCompanyAutomationsState(company)
    });
    return true;
  }

  // 3. POST /api/automations/rules
  if (req.method === 'POST' && pathname === '/api/automations/rules') {
    const body = await readBody(req);
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    const added = addCustomRule(company, body);
    if (!added.ok) {
      sendJson(res, added.status || 400, { ok: false, error: added.error });
      return true;
    }
    saveAutomationsStore(DATA_DIR, store);
    sendJson(res, 201, { ok: true, rule: added.rule, state: buildCompanyAutomationsState(company) });
    return true;
  }

  // 4. PUT / PATCH / DELETE /api/automations/rules/:id
  const ruleMatch = pathname.match(/^\/api\/automations\/rules\/([^/]+)$/);
  if (ruleMatch) {
    const ruleId = decodeURIComponent(ruleMatch[1]);
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await readBody(req);
      const store = loadAutomationsStore(DATA_DIR);
      const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
      const updated = updateRule(company, ruleId, body);
      if (!updated.ok) {
        sendJson(res, updated.status || 400, { ok: false, error: updated.error });
        return true;
      }
      saveAutomationsStore(DATA_DIR, store);
      sendJson(res, 200, { ok: true, rule: updated.rule, state: buildCompanyAutomationsState(company) });
      return true;
    }
    if (req.method === 'DELETE') {
      const body = await readBody(req);
      const store = loadAutomationsStore(DATA_DIR);
      const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
      const mode = String(body.mode || parsedUrl.searchParams.get('mode') || 'delete');
      const deleted = deleteOrResetRule(company, ruleId, mode);
      if (!deleted.ok) {
        sendJson(res, deleted.status || 404, { ok: false, error: deleted.error });
        return true;
      }
      saveAutomationsStore(DATA_DIR, store);
      sendJson(res, 200, { ok: true, ...deleted, state: buildCompanyAutomationsState(company) });
      return true;
    }
  }

  // 5. POST /api/automations/evaluate
  if (req.method === 'POST' && pathname === '/api/automations/evaluate') {
    const body = await readBody(req);
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    const dryRun = Boolean(body.dryRun);
    const result = evaluateEvent(company, {
      eventType: body.eventType,
      payload: body.payload,
      dryRun,
      chainDepth: body.chainDepth
    });
    if (!result.ok) {
      sendJson(res, 400, result);
      return true;
    }
    if (!dryRun) {
      saveAutomationsStore(DATA_DIR, store);
    }
    sendJson(res, 200, result);
    return true;
  }

  // 6. POST /api/automations/run-suite
  if (req.method === 'POST' && pathname === '/api/automations/run-suite') {
    const body = await readBody(req);
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    const dryRun = Boolean(body.dryRun);
    const resSuite = runPeriodicSuite(company, { dryRun });
    if (!dryRun) {
      saveAutomationsStore(DATA_DIR, store);
    }
    sendJson(res, 200, { ...resSuite, state: buildCompanyAutomationsState(company) });
    return true;
  }

  // 7. POST /api/automations/approvals/:id/decision
  const apprMatch = pathname.match(/^\/api\/automations\/approvals\/([^/]+)\/decision$/);
  if (req.method === 'POST' && apprMatch) {
    const approvalId = decodeURIComponent(apprMatch[1]);
    const body = await readBody(req);
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    const dec = decideApproval(company, approvalId, body.decision, body.editedContent);
    if (!dec.ok) {
      sendJson(res, dec.status || 400, { ok: false, error: dec.error });
      return true;
    }
    saveAutomationsStore(DATA_DIR, store);
    // syncApprovedReplyToMessagesStore
    if (body.decision === 'approve' && dec.approval?.type === 'customer_reply' && dec.approval?.plannedAction?.threadId) {
      try {
        const mStore = loadMessagesStore();
        const mThread = mStore.threads.find(t => t.id === dec.approval.plannedAction.threadId);
        if (mThread) {
          const nowD = new Date();
          mThread.thread.push({ id: 'M-' + Date.now(), who: 'out', autoReply: true, ai: true, aiModel: 'Zatwierdzony szkic AUTO-01', ruleId: dec.approval.ruleId || 'AUTO-01', txt: dec.approval.draftContent, t: msgNowHm(nowD), at: nowD.toISOString() });
          mThread.unread = false;
          mThread.ago = 'przed chwilą';
          mThread.updatedAt = nowD.toISOString();
          saveMessagesStore(mStore);
        }
      } catch {}
    }
    sendJson(res, 200, { ...dec, state: buildCompanyAutomationsState(company) });
    return true;
  }

  // 8. POST /api/automations/logs/:id/undo
  const undoMatch = pathname.match(/^\/api\/automations\/logs\/([^/]+)\/undo$/);
  if (req.method === 'POST' && undoMatch) {
    const logId = decodeURIComponent(undoMatch[1]);
    const body = await readBody(req);
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    const undone = undoExecutionLog(company, logId);
    if (!undone.ok) {
      sendJson(res, undone.status || 400, { ok: false, error: undone.error });
      return true;
    }
    saveAutomationsStore(DATA_DIR, store);
    sendJson(res, 200, { ...undone, state: buildCompanyAutomationsState(company) });
    return true;
  }

  // 9. POST /api/automations/carrier-audit
  if (req.method === 'POST' && pathname === '/api/automations/carrier-audit') {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    let body = {};
    if (ct.startsWith('text/csv') || ct.startsWith('text/plain')) {
      const csvText = await readRawBody(req, 2 * 1024 * 1024);
      body = {
        csvText,
        dryRun: parsedUrl.searchParams.get('dryRun') === 'true',
        companyId: queryCompanyId
      };
    } else {
      body = await readBody(req, 2 * 1024 * 1024);
    }
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    const dryRun = Boolean(body.dryRun);
    const audit = evaluateEvent(company, {
      eventType: 'carrier.invoice_import',
      payload: { rows: body.rows, csvText: body.csvText },
      dryRun
    });
    if (!dryRun) {
      saveAutomationsStore(DATA_DIR, store);
    }
    sendJson(res, 200, audit);
    return true;
  }

  // 10. POST /api/automations/pallets/move
  if (req.method === 'POST' && pathname === '/api/automations/pallets/move') {
    const body = await readBody(req);
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    const dryRun = Boolean(body.dryRun);
    const moved = recordPalletMovement(company, body, { dryRun });
    if (!moved.ok) {
      sendJson(res, moved.status || 400, { ok: false, error: moved.error });
      return true;
    }
    if (!dryRun) {
      saveAutomationsStore(DATA_DIR, store);
    }
    sendJson(res, 200, { ...moved, state: buildCompanyAutomationsState(company) });
    return true;
  }

  // 11. POST /api/automations/simulate
  if (req.method === 'POST' && pathname === '/api/automations/simulate') {
    const body = await readBody(req);
    const store = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(store, body.companyId || queryCompanyId || AUTO_DEFAULT_COMPANY_ID);
    const dryRun = body.dryRun !== undefined ? Boolean(body.dryRun) : true;
    const sim = runSimulationScenario(company, String(body.scenarioId || ''), { dryRun });
    if (!sim.ok) {
      sendJson(res, sim.status || 400, sim);
      return true;
    }
    if (!dryRun) {
      saveAutomationsStore(DATA_DIR, store);
    }
    sendJson(res, 200, sim);
    return true;
  }

  sendJson(res, 404, { ok: false, error: 'Nieznany endpoint Automatyzacji WMS.' });
  return true;
}

/* ==================== Wiadomości klientów, Formularz /kontakt i Kolejka opóźnionych auto-odpowiedzi ==================== */

const MESSAGES_DATA_FILE = path.join(DATA_DIR, 'messages-data.json');

function msgNowHm(d = new Date()) {
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function createDefaultMessagesStore() {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    threads: [
      {
        id: 'MSG-1',
        ch: 'Allegro',
        cust: 'L. Piotrowska',
        email: 'l.piotrowska@example.pl',
        phone: '',
        order: 'ZAM-24321',
        subject: 'Pytanie o wysyłkę dyfuzora',
        ago: 'teraz',
        unread: true,
        demo: true,
        createdAt: nowIso,
        updatedAt: nowIso,
        thread: [{ id: 'M-SEED-1', who: 'in', txt: 'Dzień dobry, kiedy wyślecie mój dyfuzor zapachowy? Zależy mi na odbiorze jutro.', t: '15:58', at: nowIso }]
      },
      {
        id: 'MSG-2',
        ch: 'Amazon',
        cust: 'T. Kamiński',
        email: 't.kaminski@example.pl',
        phone: '',
        order: 'ZAM-24314',
        subject: 'Zmiana adresu dostawy',
        ago: '12 min',
        unread: true,
        demo: true,
        createdAt: nowIso,
        updatedAt: nowIso,
        thread: [{ id: 'M-SEED-2', who: 'in', txt: 'Czy mogę jeszcze zmienić adres dostawy na Paczkomat POZ04M?', t: '15:46', at: nowIso }]
      },
      {
        id: 'MSG-3',
        ch: 'eMAG',
        cust: 'J. Dąbrowska',
        email: 'j.dabrowska@example.pl',
        phone: '',
        order: 'ZAM-24315',
        subject: 'Zwrot produktu',
        ago: '1 godz.',
        unread: true,
        demo: true,
        createdAt: nowIso,
        updatedAt: nowIso,
        thread: [{ id: 'M-SEED-3', who: 'in', txt: 'Chciałabym zwrócić jeden produkt z paczki, jak wygenerować etykietę zwrotną?', t: '14:52', at: nowIso }]
      },
      {
        id: 'MSG-4',
        ch: 'Shopify',
        cust: 'P. Zieliński',
        email: 'p.zielinski@example.pl',
        phone: '',
        order: 'ZAM-24312',
        subject: 'Pytanie o kabel USB-C',
        ago: '3 godz.',
        unread: false,
        demo: true,
        createdAt: nowIso,
        updatedAt: nowIso,
        thread: [
          { id: 'M-SEED-4A', who: 'in', txt: 'Czy ładowarka USB-C jest w zestawie z kablem?', t: '12:40', at: nowIso },
          { id: 'M-SEED-4B', who: 'out', ai: true, txt: 'Dzień dobry! Ładowarka sprzedawana jest osobno, ale mamy kabel USB-C 2 m na stanie — mogę dorzucić go do zamówienia przed pakowaniem.', t: '12:44', at: nowIso }
        ]
      }
    ],
    scheduledReplies: []
  };
}

function loadMessagesStore() {
  try {
    if (fs.existsSync(MESSAGES_DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MESSAGES_DATA_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.threads)) {
        if (!Array.isArray(parsed.scheduledReplies)) parsed.scheduledReplies = [];
        return parsed;
      }
    }
  } catch {}
  const seed = createDefaultMessagesStore();
  saveMessagesStore(seed);
  return seed;
}

function saveMessagesStore(store) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = MESSAGES_DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, MESSAGES_DATA_FILE);
}

function readContactRequestBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        req.destroy();
        reject(new Error('Przekroczono maksymalny rozmiar formularza.'));
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      if (ct.includes('application/x-www-form-urlencoded')) {
        const sp = new URLSearchParams(raw);
        const obj = {};
        for (const [k, v] of sp.entries()) obj[k] = v;
        resolve(obj);
        return;
      }
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        const sp = new URLSearchParams(raw);
        const obj = {};
        for (const [k, v] of sp.entries()) obj[k] = v;
        if (Object.keys(obj).length) return resolve(obj);
        reject(new Error('Nieprawidłowy format danych formularza (oczekiwano JSON lub form-urlencoded).'));
      }
    });
    req.on('error', reject);
  });
}

function setContactCorsHeaders(req, res) {
  const origin = String(req.headers.origin || '').trim();
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
}

function deliverScheduledReplyJob(jobId) {
  const msgStore = loadMessagesStore();
  const idx = msgStore.scheduledReplies.findIndex(j => j.id === jobId);
  if (idx < 0) return { ok: false, status: 404, error: 'Nie znaleziono zaplanowanej auto-odpowiedzi.' };
  const job = msgStore.scheduledReplies[idx];
  msgStore.scheduledReplies.splice(idx, 1);

  const thread = msgStore.threads.find(t => t.id === job.threadId);
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  let messageEntry = null;

  if (thread) {
    messageEntry = {
      id: 'M-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      who: 'out',
      autoReply: true,
      ai: true,
      aiModel: job.aiModelLabel || job.aiModel || 'AUTO-01',
      ruleId: job.ruleId || 'AUTO-01',
      txt: String(job.text || ''),
      t: msgNowHm(nowDate),
      at: nowIso
    };
    thread.thread.push(messageEntry);
    if (job.markAsRead !== false) thread.unread = false;
    thread.ago = 'przed chwilą';
    thread.updatedAt = nowIso;
  }
  saveMessagesStore(msgStore);

  try {
    const autoStore = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(autoStore, job.companyId || AUTO_DEFAULT_COMPANY_ID);
    const rule = (company.rules || []).find(r => r.id === (job.ruleId || 'AUTO-01'));
    if (rule) {
      if (!rule.stats) rule.stats = { autoExecuted: 0, approvalsCreated: 0, skipped: 0, errors: 0, lastRunAt: null };
      rule.stats.autoExecuted = (Number(rule.stats.autoExecuted) || 0) + 1;
      rule.stats.lastRunAt = nowIso;
    }
    if (!Array.isArray(company.logs)) company.logs = [];
    company.logs.unshift({
      id: 'LOG-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      at: nowIso,
      ruleId: job.ruleId || 'AUTO-01',
      ruleName: rule?.name || 'Hybrydowe auto-odpisywanie klientom B2B',
      eventType: 'message.received',
      entityId: job.threadId,
      idempotencyKey: 'scheduled:' + job.id,
      status: 'executed',
      chainDepth: 0,
      summary: `Wysłano zaplanowaną auto-odpowiedź (${job.aiModelLabel || job.aiModel || 'AUTO-01'}) w wątku ${job.threadId}.`,
      details: { threadId: job.threadId, jobId: job.id, aiModel: job.aiModel, aiModelLabel: job.aiModelLabel, replyText: job.text }
    });
    if (company.logs.length > 500) company.logs.length = 500;
    saveAutomationsStore(DATA_DIR, autoStore);
  } catch {}

  return { ok: true, job, thread, message: messageEntry };
}

function processDueScheduledReplies() {
  try {
    if (!fs.existsSync(MESSAGES_DATA_FILE)) return;
    const msgStore = loadMessagesStore();
    if (!msgStore.scheduledReplies?.length) return;
    const nowMs = Date.now();
    const dueIds = msgStore.scheduledReplies
      .filter(j => Number.isFinite(Date.parse(j.sendAt)) && Date.parse(j.sendAt) <= nowMs)
      .map(j => j.id);
    for (const id of dueIds) {
      deliverScheduledReplyJob(id);
    }
  } catch {}
}

const scheduledRepliesTimer = setInterval(processDueScheduledReplies, 1000);
scheduledRepliesTimer.unref?.();

function ingestIncomingCustomerMessage({
  name = '',
  email = '',
  phone = '',
  orderId = '',
  subject = '',
  message = '',
  channel = 'Formularz kontaktowy',
  source = 'contact_form',
  externalId = '',
  companyId = ''
} = {}) {
  const cleanStr = (v, max = 200) => String(v || '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
  const cleanName = cleanStr(name, 120);
  const cleanEmail = cleanStr(email, 140);
  const cleanPhone = cleanStr(phone, 40);
  const cleanOrderId = cleanStr(orderId, 60);
  const cleanSubject = cleanStr(subject, 160);
  const cleanMessage = String(message || '').trim().slice(0, 4000);
  const cleanChannel = cleanStr(channel || 'Formularz kontaktowy', 60) || 'Formularz kontaktowy';

  const msgStore = loadMessagesStore();
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const emailLow = cleanEmail.toLowerCase();
  const orderLow = cleanOrderId.toLowerCase();
  const chLow = cleanChannel.toLowerCase();

  let thread = null;
  if (emailLow) {
    thread = msgStore.threads.find(t => {
      const te = String(t.email || '').trim().toLowerCase();
      const to = String(t.order || '').trim().toLowerCase();
      const tc = String(t.ch || '').trim().toLowerCase();
      if (te !== emailLow) return false;
      if (tc !== chLow) return false;
      if (orderLow) return to === orderLow;
      return !to && (t.source === source || t.source === 'contact_form' || t.source === 'shopify_gmail_imap' || t.source === 'shopify_mail_sim' || t.source === 'shopify_contact_form');
    }) || null;
  }

  const msgEntry = {
    id: 'M-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    who: 'in',
    txt: cleanSubject ? `[${cleanSubject}] ${cleanMessage}` : cleanMessage,
    t: msgNowHm(nowDate),
    at: nowIso,
    ...(externalId ? { externalId: String(externalId).slice(0, 260) } : {})
  };

  if (thread) {
    thread.thread.push(msgEntry);
    thread.unread = true;
    thread.ago = 'teraz';
    thread.updatedAt = nowIso;
    if (cleanPhone && !thread.phone) thread.phone = cleanPhone;
    if (cleanOrderId && !thread.order) thread.order = cleanOrderId;
    msgStore.threads = [thread, ...msgStore.threads.filter(t => t.id !== thread.id)];
  } else {
    const idPrefix = cleanChannel.toLowerCase() === 'shopify' ? 'MSG-S-' : 'MSG-K-';
    thread = {
      id: idPrefix + String(Date.now()).slice(-6) + '-' + Math.random().toString(36).slice(2, 4).toUpperCase(),
      ch: cleanChannel,
      cust: cleanName || cleanEmail || 'Klient',
      email: cleanEmail,
      phone: cleanPhone,
      order: cleanOrderId,
      subject: cleanSubject,
      ago: 'teraz',
      unread: true,
      source,
      createdAt: nowIso,
      updatedAt: nowIso,
      thread: [msgEntry]
    };
    msgStore.threads.unshift(thread);
  }

  let autoOutcome = null;
  let scheduledJob = null;
  try {
    const autoStore = loadAutomationsStore(DATA_DIR);
    const company = ensureCompanyAutomations(autoStore, companyId || AUTO_DEFAULT_COMPANY_ID);
    const evalRes = evaluateEvent(company, {
      eventType: 'message.received',
      entityId: `${thread.id}:${msgEntry.id}`,
      dryRun: false,
      deferScheduledDelivery: true,
      payload: {
        threadId: thread.id,
        channel: cleanChannel,
        clientName: thread.cust,
        clientEmail: cleanEmail,
        phone: cleanPhone,
        orderId: cleanOrderId,
        subject: cleanSubject,
        text: cleanMessage
      }
    });
    autoOutcome = (evalRes.results || []).find(r => r.ruleId === 'AUTO-01') || null;
    if (autoOutcome?.status === 'scheduled' && autoOutcome.details?.replyText) {
      const det = autoOutcome.details;
      scheduledJob = {
        id: 'SCH-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        companyId: company.companyId,
        threadId: thread.id,
        ruleId: 'AUTO-01',
        aiModel: det.aiModel || 'default',
        aiModelLabel: det.aiModelLabel || 'AUTO-01',
        text: det.replyText,
        markAsRead: det.markAsRead !== false,
        intent: det.intent || '',
        delaySec: Number(det.delaySec) || 0,
        createdAt: nowIso,
        sendAt: det.sendAt || nowIso
      };
      msgStore.scheduledReplies.push(scheduledJob);
    } else if (autoOutcome?.status === 'executed' && autoOutcome.details?.replyText) {
      const det = autoOutcome.details;
      thread.thread.push({
        id: 'M-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        who: 'out',
        autoReply: true,
        ai: true,
        aiModel: det.aiModelLabel || det.aiModel || 'AUTO-01',
        ruleId: 'AUTO-01',
        txt: det.replyText,
        t: msgNowHm(nowDate),
        at: nowIso
      });
      if (det.markAsRead !== false) thread.unread = false;
      thread.ago = 'przed chwilą';
      thread.updatedAt = nowIso;
    }
    saveAutomationsStore(DATA_DIR, autoStore);
  } catch (err) {
    autoOutcome = { status: 'error', error: err?.message || 'Błąd wywołania AUTO-01' };
  }

  saveMessagesStore(msgStore);
  return {
    thread,
    message: msgEntry,
    automation: autoOutcome,
    scheduledReply: scheduledJob,
    unreadCount: msgStore.threads.filter(t => t.unread).length
  };
}

const shopifyMailService = createShopifyMailService({
  dataDir: DATA_DIR,
  encryptSecret,
  decryptSecret,
  onIngestMessage: async (item) => ingestIncomingCustomerMessage(item)
});
if (!shopifyCheckOnly) {
  shopifyMailService.startBackgroundSync();
}

function renderPublicContactPage(originUrl) {
  const endpoint = originUrl + '/api/messages/contact';
  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Formularz kontaktowy — Magazyn WMS</title>
<style>
  :root{--bg:#f4f6f9;--card:#ffffff;--ink:#0f172a;--mut:#64748b;--ln:#dbe2ea;--ac:#1d4ed8;--ok:#15803d;--err:#b91c1c}
  @media(prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#111a2e;--ink:#f1f5f9;--mut:#94a3b8;--ln:#24324d;--ac:#3b82f6;--ok:#22c55e;--err:#f87171}}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:"Segoe UI",system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink)}
  .wrap{width:100%;max-width:620px;background:var(--card);border:1px solid var(--ln);border-radius:16px;padding:28px;box-shadow:0 12px 34px rgba(15,23,42,.08)}
  .brand{display:flex;align-items:center;gap:10px;margin-bottom:6px}
  .badge{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--ln);color:var(--mut)}
  h1{margin:4px 0 6px;font-size:22px;letter-spacing:-.01em}
  p.sub{margin:0 0 20px;font-size:13.5px;color:var(--mut);line-height:1.5}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  @media(max-width:560px){.grid{grid-template-columns:1fr}}
  .fld{display:flex;flex-direction:column;gap:5px;margin-bottom:12px}
  label{font-size:12.5px;font-weight:600;color:var(--ink)}
  input,textarea{width:100%;font:inherit;font-size:14px;padding:10px 12px;border-radius:10px;border:1px solid var(--ln);background:transparent;color:var(--ink)}
  input:focus,textarea:focus{outline:none;border-color:var(--ac)}
  textarea{min-height:120px;resize:vertical}
  .foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:8px}
  .note{font-size:12px;color:var(--mut)}
  button{border:none;border-radius:10px;padding:11px 18px;font:inherit;font-size:14px;font-weight:600;background:var(--ac);color:#fff;cursor:pointer}
  button:disabled{opacity:.6;cursor:wait}
  .status{margin-top:14px;padding:12px 14px;border-radius:10px;font-size:13.5px;line-height:1.45;display:none}
  .status.ok{display:block;border:1px solid var(--ok);color:var(--ok)}
  .status.err{display:block;border:1px solid var(--err);color:var(--err)}
</style>
</head>
<body>
  <main class="wrap">
    <div class="brand"><span class="badge">Obsługa klienta · Magazyn WMS</span></div>
    <h1>Formularz kontaktowy</h1>
    <p class="sub">Twoje zgłoszenie trafi bezpośrednio do skrzynki WMS oraz (jeśli podłączono pocztę) jako kopia na e-mail obsługi hurtowni.</p>
    <form id="cf">
      <div class="grid">
        <div class="fld"><label for="f-name">Imię i nazwisko / Firma *</label><input id="f-name" name="name" required maxlength="120" placeholder="np. Budex Sp. z o.o."></div>
        <div class="fld"><label for="f-email">Adres e-mail *</label><input id="f-email" name="email" type="email" required maxlength="140" placeholder="zamowienia@firma.pl"></div>
      </div>
      <div class="grid">
        <div class="fld"><label for="f-phone">Telefon (opcjonalnie)</label><input id="f-phone" name="phone" maxlength="40" placeholder="+48 600 000 000"></div>
        <div class="fld"><label for="f-order">Numer zamówienia (opcjonalnie)</label><input id="f-order" name="orderId" maxlength="60" placeholder="np. ZAM-1001"></div>
      </div>
      <div class="fld"><label for="f-subj">Temat</label><input id="f-subj" name="subject" maxlength="160" placeholder="np. Status wysyłki lub faktura"></div>
      <div class="fld"><label for="f-msg">Treść wiadomości *</label><textarea id="f-msg" name="message" required maxlength="4000" placeholder="Opisz krótko swoją sprawę lub podaj numer zamówienia…"></textarea></div>
      <div class="foot">
        <span class="note">Kopia trafia bezpośrednio do panelu WMS (<code>/api/messages/contact</code>).</span>
        <button type="submit" id="cf-btn">Wyślij zgłoszenie</button>
      </div>
      <div id="cf-st" class="status" role="status"></div>
    </form>
  </main>
  <script>
    const form = document.getElementById('cf');
    const st = document.getElementById('cf-st');
    const btn = document.getElementById('cf-btn');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      st.className = 'status';
      st.textContent = '';
      btn.disabled = true;
      try {
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        payload.channel = 'Formularz kontaktowy';
        const res = await fetch(${JSON.stringify(endpoint)}, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Nie udało się wysłać zgłoszenia.');
        st.className = 'status ok';
        st.textContent = 'Dziękujemy! Zgłoszenie zostało przyjęte w systemie WMS (wątek ' + data.thread.id + '). Skontaktujemy się wkrótce.';
        form.reset();
      } catch (err) {
        st.className = 'status err';
        st.textContent = err.message || 'Wystąpił błąd podczas wysyłki.';
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}

async function handleMessageRoutes(req, res, parsedUrl, pathname, originUrl) {
  if (req.method === 'GET' && (pathname === '/kontakt' || pathname === '/kontakt/')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(renderPublicContactPage(originUrl));
    return true;
  }

  if (!pathname.startsWith('/api/messages')) return false;

  if (req.method === 'OPTIONS' && pathname === '/api/messages/contact') {
    setContactCorsHeaders(req, res);
    res.writeHead(204);
    res.end();
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/messages') {
    processDueScheduledReplies();
    const store = loadMessagesStore();
    const unreadCount = store.threads.filter(t => t.unread).length;
    sendJson(res, 200, {
      ok: true,
      threads: store.threads,
      scheduledReplies: store.scheduledReplies,
      unreadCount
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/messages/shopify-mail') {
    sendJson(res, 200, shopifyMailService.getPublicState());
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/messages/shopify-mail/config') {
    const body = await readBody(req);
    const updated = shopifyMailService.updateConfig(body || {});
    sendJson(res, 200, updated);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/messages/shopify-mail/test') {
    const body = await readBody(req).catch(() => ({}));
    try {
      const result = await shopifyMailService.testConnection(body || {});
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err?.message || 'Nie udało się połączyć z IMAP Gmail.', state: shopifyMailService.getPublicState() });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/messages/shopify-mail/sync') {
    const body = await readBody(req).catch(() => ({}));
    try {
      const result = await shopifyMailService.syncNow(body || {});
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err?.message || 'Nie udało się zsynchronizować skrzynki Gmail.', state: shopifyMailService.getPublicState() });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/messages/shopify-mail/simulate') {
    const body = await readBody(req).catch(() => ({}));
    try {
      const result = await shopifyMailService.simulateIncoming(body || {});
      sendJson(res, 201, result);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err?.message || 'Nie udało się zasymulować maila Shopify.' });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/messages/contact') {
    setContactCorsHeaders(req, res);
    let body;
    try {
      body = await readContactRequestBody(req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err?.message || 'Błędne dane formularza.' });
      return true;
    }

    const contactObj = (body.contact && typeof body.contact === 'object') ? body.contact : {};
    const hasShopifyFields = Boolean(
      body['contact[name]'] !== undefined ||
      body['contact[email]'] !== undefined ||
      body['contact[phone]'] !== undefined ||
      body['contact[body]'] !== undefined ||
      body['contact[comment]'] !== undefined ||
      body.form_type === 'contact' ||
      Object.keys(contactObj).length > 0
    );

    const cleanStr = (v, max = 200) => String(v || '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
    const name = cleanStr(
      body.name || body.cust || body.clientName || body['contact[name]'] || body['contact[Imię]'] || body['contact[first_name]'] || contactObj.name || '',
      120
    );
    const email = cleanStr(
      body.email || body.clientEmail || body['contact[email]'] || contactObj.email || '',
      140
    );
    const phone = cleanStr(
      body.phone || body['contact[phone]'] || body['contact[Telefon]'] || contactObj.phone || '',
      40
    );
    const orderId = cleanStr(
      body.orderId || body.order || body['contact[order]'] || body['contact[order_number]'] || contactObj.order || '',
      60
    );
    const subject = cleanStr(
      body.subject || body['contact[subject]'] || contactObj.subject || (hasShopifyFields ? 'Formularz kontaktowy Shopify' : ''),
      160
    );
    const message = String(
      body.message || body.text || body.txt || body['contact[body]'] || body['contact[comment]'] || body['contact[message]'] || contactObj.body || contactObj.comment || ''
    ).trim().slice(0, 4000);
    const defaultChannel = hasShopifyFields ? 'Shopify' : 'Formularz kontaktowy';
    const channel = cleanStr(body.channel || defaultChannel, 60) || defaultChannel;

    if (!message) {
      sendJson(res, 400, { ok: false, error: 'Treść wiadomości jest wymagana.' });
      return true;
    }
    if (!name && !email) {
      sendJson(res, 400, { ok: false, error: 'Podaj imię/nazwę firmy lub adres e-mail.' });
      return true;
    }

    const ingested = ingestIncomingCustomerMessage({
      name,
      email,
      phone,
      orderId,
      subject,
      message,
      channel,
      source: hasShopifyFields || channel.toLowerCase() === 'shopify' ? 'shopify_contact_form' : 'contact_form',
      companyId: body.companyId || ''
    });

    sendJson(res, 201, {
      ok: true,
      ...ingested
    });
    return true;
  }

  const sendNowMatch = pathname.match(/^\/api\/messages\/scheduled\/([^/]+)\/send-now$/);
  if (sendNowMatch && req.method === 'POST') {
    const jobId = decodeURIComponent(sendNowMatch[1]);
    const out = deliverScheduledReplyJob(jobId);
    if (!out.ok) {
      sendJson(res, out.status || 404, out);
      return true;
    }
    const store = loadMessagesStore();
    sendJson(res, 200, {
      ok: true,
      ...out,
      threads: store.threads,
      scheduledReplies: store.scheduledReplies,
      unreadCount: store.threads.filter(t => t.unread).length
    });
    return true;
  }

  const delSchedMatch = pathname.match(/^\/api\/messages\/scheduled\/([^/]+)$/);
  if (delSchedMatch && req.method === 'DELETE') {
    const jobId = decodeURIComponent(delSchedMatch[1]);
    const store = loadMessagesStore();
    const idx = store.scheduledReplies.findIndex(j => j.id === jobId);
    if (idx < 0) {
      sendJson(res, 404, { ok: false, error: 'Nie znaleziono zaplanowanej odpowiedzi.' });
      return true;
    }
    const [removed] = store.scheduledReplies.splice(idx, 1);
    saveMessagesStore(store);
    sendJson(res, 200, {
      ok: true,
      cancelled: removed,
      scheduledReplies: store.scheduledReplies,
      unreadCount: store.threads.filter(t => t.unread).length
    });
    return true;
  }

  const replyMatch = pathname.match(/^\/api\/messages\/([^/]+)\/reply$/);
  if (replyMatch && req.method === 'POST') {
    const threadId = decodeURIComponent(replyMatch[1]);
    const body = await readBody(req);
    const txt = String(body.text || body.txt || '').trim().slice(0, 4000);
    if (!txt) {
      sendJson(res, 400, { ok: false, error: 'Treść odpowiedzi nie może być pusta.' });
      return true;
    }
    const store = loadMessagesStore();
    const thread = store.threads.find(t => t.id === threadId);
    if (!thread) {
      sendJson(res, 404, { ok: false, error: `Nie znaleziono wątku "${threadId}".` });
      return true;
    }
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const entry = {
      id: 'M-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      who: 'out',
      txt,
      ai: Boolean(body.ai),
      aiModel: body.ai && body.aiModel ? String(body.aiModel).slice(0, 80) : undefined,
      autoReply: Boolean(body.autoReply),
      t: msgNowHm(nowDate),
      at: nowIso
    };
    thread.thread.push(entry);
    thread.unread = false;
    thread.ago = 'przed chwilą';
    thread.updatedAt = nowIso;
    store.scheduledReplies = store.scheduledReplies.filter(j => j.threadId !== thread.id);
    saveMessagesStore(store);
    sendJson(res, 200, {
      ok: true,
      thread,
      message: entry,
      scheduledReplies: store.scheduledReplies,
      unreadCount: store.threads.filter(t => t.unread).length
    });
    return true;
  }

  const readMatch = pathname.match(/^\/api\/messages\/([^/]+)\/read$/);
  if (readMatch && req.method === 'POST') {
    const threadId = decodeURIComponent(readMatch[1]);
    const store = loadMessagesStore();
    const thread = store.threads.find(t => t.id === threadId);
    if (!thread) {
      sendJson(res, 404, { ok: false, error: `Nie znaleziono wątku "${threadId}".` });
      return true;
    }
    thread.unread = false;
    saveMessagesStore(store);
    sendJson(res, 200, {
      ok: true,
      thread,
      unreadCount: store.threads.filter(t => t.unread).length
    });
    return true;
  }

  sendJson(res, 404, { ok: false, error: 'Nieznany endpoint wiadomości WMS.' });
  return true;
}

/* ==================== Smart Reorder Engine 24/7 (/api/reorder/*) ==================== */
const REORDER_DATA_FILE = path.join(DATA_DIR, 'reorder-data.json');
const reorderStore = createReorderStore(REORDER_DATA_FILE);

let reorderLastBgTick = Date.now();
const reorderAutoRecalcTimer = setInterval(() => {
  try {
    const st = reorderStore.getState();
    const intervalMs = Math.max(15, Number(st?.settings?.recalcIntervalSec) || 60) * 1000;
    if (Date.now() - reorderLastBgTick >= intervalMs) {
      reorderLastBgTick = Date.now();
      reorderStore.recalculate({});
    }
  } catch {
    // cichy fallback timera 24/7
  }
}, 15000);

async function handleReorderRoutes(req, res, parsedUrl, pathname) {
  if (!pathname.startsWith('/api/reorder')) return false;

  if (req.method === 'GET' && pathname === '/api/reorder/state') {
    sendJson(res, 200, reorderStore.getState());
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/reorder/recalculate') {
    const body = await readBody(req, 512 * 1024).catch(() => ({}));
    const state = reorderStore.recalculate({
      products: Array.isArray(body?.products) ? body.products : undefined,
      purchaseOrders: Array.isArray(body?.purchaseOrders) ? body.purchaseOrders : undefined,
      todayDate: body?.todayDate || undefined
    });
    sendJson(res, 200, state);
    return true;
  }

  if (req.method === 'PUT' && pathname.startsWith('/api/reorder/product/')) {
    const sku = decodeURIComponent(pathname.slice('/api/reorder/product/'.length)).trim();
    const body = await readBody(req, 64 * 1024);
    const result = reorderStore.updateProductProfile(sku, body || {});
    sendJson(res, 200, result);
    return true;
  }

  if (req.method === 'PUT' && pathname === '/api/reorder/settings') {
    const body = await readBody(req, 128 * 1024);
    const state = reorderStore.updateSettings({
      settings: body?.settings,
      seasonalPeaks: body?.seasonalPeaks
    });
    sendJson(res, 200, state);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/reorder/simulate-hype') {
    const body = await readBody(req, 64 * 1024);
    const result = reorderStore.simulateHype(body || {});
    sendJson(res, 200, result);
    return true;
  }

  sendJson(res, 404, { ok: false, error: 'Nieznany endpoint modułu Domawianie.' });
  return true;
}

/* ==================== Operacje na żywo + Alerty SLA (/api/ops/*) ==================== */
const handleHall = hallRoutes({dir:DATA_DIR,readBody,writeJsonAtomic,sendJson});
const OPS_DATA_FILE = path.join(DATA_DIR, 'ops-activity-data.json');
const opsStore = createOpsStore(OPS_DATA_FILE);

const opsSlaTimer = setInterval(() => {
  try {
    opsStore.tickSla();
  } catch {}
}, 15000);
opsSlaTimer.unref?.();

async function handleOpsRoutes(req, res, parsedUrl, pathname) {
  if (!pathname.startsWith('/api/ops')) return false;

  if (req.method === 'GET' && pathname === '/api/ops/state') {
    const limit = Number(parsedUrl.searchParams.get('limit') || 120);
    sendJson(res, 200, opsStore.getState({ limit, plan: parsedUrl.searchParams.get('plan') }));
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ops/event') {
    const body = await readBody(req, 128 * 1024).catch(() => ({}));
    const out = opsStore.recordEvent(body || {});
    sendJson(res, 201, out);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ops/tasks') {
    const body = await readBody(req, 128 * 1024).catch(() => ({}));
    const out = opsStore.createTask(body || {});
    sendJson(res, 201, out);
    return true;
  }

  const alertActMatch = pathname.match(/^\/api\/ops\/alerts\/([^/]+)\/action$/);
  if (alertActMatch && req.method === 'POST') {
    const alertId = decodeURIComponent(alertActMatch[1]);
    const body = await readBody(req, 64 * 1024).catch(() => ({}));
    const out = opsStore.performAlertAction(alertId, body || {});
    sendJson(res, out.ok ? 200 : (out.status || 400), out);
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ops/audit') {
    const q = parsedUrl.searchParams.get('q') || '';
    sendJson(res, 200, opsStore.queryAudit(q));
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ops/export.csv') {
    const q = parsedUrl.searchParams.get('q') || '';
    const carrier = parsedUrl.searchParams.get('carrier') || '';
    const csv = opsStore.exportCsv({ q, carrier });
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="wms-operacje-audyt.csv"',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(csv);
    return true;
  }

  sendJson(res, 404, { ok: false, error: 'Nieznany endpoint modułu Operacje na żywo.' });
  return true;
}

/* ==================== Static File Serving ==================== */

const ALLOWED_STATIC_FILES = new Set([
  'dashboard.html', 'wms-studio.js','wms-studio.css',
  'wms-system-ai.js',
  'wms-inbound.js',
  'wms-carriers.js',
  'wms-automations.js',
  'wms-automations.css',
  'wms-reorder.js',
  'wms-reorder.css',
  'wms-hall-model.js', 'wms-hall-builder.js', 'wms-hall-builder.css',
  'wms-ops.js',
  'wms-ops.css',
  'wms-labor-dispatch.js',
  'wms-i18n.js',
  'wms-bridge.js',
  'phone-decoder.js',
  'phone-zxing.js',
  'wms-workspace.js',
  'wms-workspace.css',
  'wms-themes.css',
  'INSTRUKCJA.txt',
  'favicon.ico'
]);

function isAllowedStaticRelativePath(relPath) {
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.includes('..')) return false;
  // Nigdy nie udostępniaj plików ukrytych (np. .ai-secret.key, .cli-tools), zaszyfrowanych konfiguracji (.enc.json) ani źródeł backendu
  if (norm.split('/').some(seg => seg.startsWith('.'))) return false;
  if ([
    'vision/cut.js',
    'vision/ort.wasm.min.mjs',
    'vision/ort-wasm-simd-threaded.mjs',
    'vision/ort-wasm-simd-threaded.wasm',
    'vision/silueta.onnx',
    'vision/u2netp.onnx',
    'vision/LICENSES.txt'
  ].includes(norm)) return true;
  const low = norm.toLowerCase();
  if (/\.(key|enc\.json|mjs|bat|zip)$/i.test(norm) || low === 'stores-data.json' || low === 'carriers-data.json' || low === 'automations-data.json' || low === 'automations-engine.mjs' || low === 'messages-data.json' || low === 'shopify-mail-config.json' || low === 'wms-shopify-mail.mjs' || low === 'reorder-data.json' || low === 'wms-reorder-engine.mjs' || low === 'hall-layout-data.json' || low === 'ops-activity-data.json' || low === 'wms-ops-engine.mjs' || low === 'products-catalog.json') return false;
  if (ALLOWED_STATIC_FILES.has(norm)) return true;
  if (norm.startsWith('logos/') && /\.(png|svg|jpg|jpeg|webp|ico)$/i.test(norm)) return true;
  if (norm.startsWith('products/') && /\.(png|jpg|jpeg|webp)$/i.test(norm)) return true;
  return false;
}

function serveStatic(req, res, pathname) {
  if (pathname === '/favicon.ico' && !fs.existsSync(path.join(__dirname, 'favicon.ico'))) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#2563eb"/><path d="M12 3.8 19.4 7.8 12 11.4 4.6 7.8Z" fill="#fff"/><path d="M4.6 9.4 11.2 12.7V19.8L4.6 16.3Z" fill="#fff" fill-opacity=".84"/><path d="M19.4 9.4 12.8 12.7V19.8L19.4 16.3Z" fill="#fff" fill-opacity=".5"/></svg>';
    res.writeHead(200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(svg);
    return;
  }
  const cleanPath = (pathname === '/' || pathname === '/ustawienia/ai-callback' || pathname === '/ustawienia/ai-callback/' || pathname === '/ustawienia/sklep-callback' || pathname === '/ustawienia/sklep-callback/')
    ? '/dashboard.html'
    : pathname;
  let decodedPath = cleanPath;
  try { decodedPath = decodeURIComponent(cleanPath); } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  const resolved = path.resolve(__dirname, '.' + decodedPath);
  const rel = path.relative(__dirname, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !isAllowedStaticRelativePath(rel)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': (ext === '.html' || ext === '.js' || ext === '.mjs' || ext === '.css' || ext === '.txt') ? 'no-store' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff'
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(resolved).pipe(res);
}

/* ==================== HTTP Router ==================== */

function isTrustedLocalOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser / same-origin navigation without Origin header
  try {
    const u = new URL(origin);
    const h = u.hostname.toLowerCase();
    return h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1' || h === String(HOST || '').toLowerCase();
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
  const pathname = parsedUrl.pathname;
  const originUrl = `http://${req.headers.host || `${HOST}:${PORT}`}`;

  try {
    if (pathname.startsWith('/api/') && !pathname.startsWith('/api/carriers/webhooks/') && pathname !== '/api/messages/contact' && (pathname.startsWith('/api/ops/') || (req.method !== 'GET' && req.method !== 'HEAD'))) {
      if (!isTrustedLocalOrigin(req)) {
        return sendJson(res, 403, { ok: false, error: 'Niedozwolone żądanie spoza lokalnego panelu WMS.' });
      }
    }

    if (req.method === 'GET' && pathname === '/api/ai/health') {
      const cfg = loadConfig();
      return sendJson(res, 200, {
        ok: true,
        serverMode: true,
        version: SERVER_VERSION,
        encryption: 'aes-256-gcm',
        origin: originUrl,
        config: publicConfig(cfg)
      });
    }

    if (req.method === 'POST' && pathname === '/api/internal/shutdown') {
      sendJson(res, 200, { ok: true, shuttingDown: true });
      setTimeout(() => {
        clearInterval(storeAutoSyncTimer);
        clearInterval(carrierPollTimer);
        clearInterval(scheduledRepliesTimer);
        clearInterval(reorderAutoRecalcTimer);
        codexClient.stop();
        agyClient.stop();
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 500);
      }, 100);
      return;
    }

    if (await handleProductRoutes(req, res, parsedUrl, pathname, originUrl)) {
      return;
    }

    if (await handleStoreRoutes(req, res, parsedUrl, pathname, originUrl)) {
      return;
    }

    if (await handleCarrierRoutes(req, res, parsedUrl, pathname, originUrl)) {
      return;
    }

    if (await handleAutomationRoutes(req, res, parsedUrl, pathname)) {
      return;
    }

    if (await handleMessageRoutes(req, res, parsedUrl, pathname, originUrl)) {
      return;
    }

    if (await handleReorderRoutes(req, res, parsedUrl, pathname)) {
      return;
    }
    if (pathname === '/api/hall-layout' || pathname.startsWith('/api/hall-layout/')) return await handleHall(req,res,pathname);
    if (await handleOpsRoutes(req, res, parsedUrl, pathname)) {
      return;
    }

    if (req.method === 'GET' && pathname === '/api/ai/config') {
      return sendJson(res, 200, { ok: true, config: publicConfig(loadConfig()) });
    }

    if (req.method === 'GET' && pathname === '/api/ai/providers') {
      const [opencode, agy, chatgpt, claude] = await Promise.all([
        inspectCliProviderCached('opencode'),
        inspectCliProviderCached('antigravity'),
        inspectCliProviderCached('chatgpt'),
        inspectCliProviderCached('claude_account')
      ]);
      return sendJson(res, 200, {
        ok: true,
        providers: {
          opencode,
          antigravity: agy,
          chatgpt,
          claude_account: claude
        },
        installJobs: Object.fromEntries(installJobs.entries())
      });
    }

    if (req.method === 'GET' && pathname === '/api/ai/quotas') {
      const cfg = loadConfig();
      const [opencode, agy, chatgpt, claude] = await Promise.all([
        inspectCliProviderCached('opencode'),
        inspectCliProviderCached('antigravity'),
        inspectCliProviderCached('chatgpt'),
        inspectCliProviderCached('claude_account')
      ]);
      const map = {
        opencode: {
          provider: 'opencode',
          name: opencode.name,
          loggedIn: opencode.loggedIn,
          planLabel: opencode.planLabel,
          quota: opencode.quota || buildQuotaSummary({ provider: 'opencode', unlimited: Boolean(opencode.loggedIn), fallbackText: 'Darmowe modele · bez logowania' })
        },
        antigravity: {
          provider: 'antigravity',
          name: agy.name,
          loggedIn: agy.loggedIn,
          planLabel: agy.planLabel,
          quota: agy.quota || buildQuotaSummary({ provider: 'antigravity' })
        },
        chatgpt: {
          provider: 'chatgpt',
          name: chatgpt.name,
          loggedIn: chatgpt.loggedIn,
          planLabel: chatgpt.planLabel,
          quota: chatgpt.quota || buildQuotaSummary({ provider: 'chatgpt' })
        },
        claude_account: {
          provider: 'claude_account',
          name: claude.name,
          loggedIn: claude.loggedIn,
          planLabel: claude.planLabel,
          quota: claude.quota || buildQuotaSummary({ provider: 'claude_account' })
        }
      };
      if (cfg.provider === 'openrouter' && cfg.keyProvider === 'openrouter' && cfg.encryptedKey) {
        const orAcc = await inspectApiAccount('openrouter', decryptSecret(cfg.encryptedKey));
        map.openrouter = {
          provider: 'openrouter',
          name: 'OpenRouter',
          loggedIn: orAcc.loggedIn,
          planLabel: orAcc.planLabel,
          quota: orAcc.quota || buildQuotaSummary({ provider: 'openrouter' })
        };
      }
      return sendJson(res, 200, {
        ok: true,
        activeProvider: cfg.provider,
        activeModel: cfg.model,
        quotas: map
      });
    }

    if (req.method === 'GET' && pathname === '/api/ai/account') {
      const cfg = loadConfig();
      const targetProvider = parsedUrl.searchParams.get('provider') || cfg.provider;
      if (targetProvider === 'demo') {
        return sendJson(res, 200, {
          ok: true,
          account: {
            provider: 'demo',
            name: 'Model systemowy WMS',
            loggedIn: true,
            planType: 'demo',
            planLabel: 'Darmowy model systemowy (0 zł)',
            quota: buildQuotaSummary({ provider: 'demo', unlimited: true }),
            quotaText: 'Bez limitów · działa offline',
            models: [{ id: 'wms-system-v2', name: 'Model systemowy WMS (0 zł · 100+ pytań)', isDefault: true }],
            defaultModel: 'wms-system-v2'
          }
        });
      }
      if (targetProvider === 'opencode') {
        const account = await inspectCliProviderCached('opencode');
        return sendJson(res, 200, { ok: true, account });
      }
      if (targetProvider === 'antigravity') {
        const account = await inspectCliProviderCached('antigravity');
        return sendJson(res, 200, { ok: true, account });
      }
      if (targetProvider === 'chatgpt') {
        const account = await inspectCliProviderCached('chatgpt');
        return sendJson(res, 200, { ok: true, account });
      }
      if (targetProvider === 'claude_account') {
        const account = await inspectCliProviderCached('claude_account');
        return sendJson(res, 200, { ok: true, account });
      }
      const apiKey = cfg.keyProvider === targetProvider ? decryptSecret(cfg.encryptedKey) : '';
      const account = await inspectApiAccount(targetProvider, apiKey);
      return sendJson(res, 200, { ok: true, account });
    }

    if (req.method === 'POST' && pathname === '/api/ai/cli/install') {
      const body = await readBody(req);
      const provider = String(body.provider || '');
      if (!isCliProvider(provider)) return sendJson(res, 400, { ok: false, error: 'Nieobsługiwany moduł CLI.' });
      const job = startCliInstall(provider);
      return sendJson(res, 200, { ok: true, job });
    }

    if (req.method === 'GET' && pathname === '/api/ai/cli/install-status') {
      const provider = parsedUrl.searchParams.get('provider') || '';
      const job = installJobs.get(provider) || { provider, status: resolveCliPath(provider) ? 'done' : 'idle', message: '' };
      return sendJson(res, 200, { ok: true, job, installed: Boolean(resolveCliPath(provider)) });
    }

    if (req.method === 'POST' && pathname === '/api/ai/cli/login') {
      const body = await readBody(req);
      const provider = String(body.provider || '');
      if (!isCliProvider(provider)) return sendJson(res, 400, { ok: false, error: 'Nieobsługiwany dostawca logowania.' });
      invalidateProviderInspectCache(provider);

      if (provider === 'opencode') {
        const info = await inspectOpenCodeAccount();
        if (!info.installed) {
          return sendJson(res, 400, { ok: false, error: 'Nie znaleziono lokalnego pliku opencode.exe (OpenCode CLI).' });
        }
        const cur = loadConfig();
        const chosenModel = (body.model && String(body.model).trim()) || (cur.provider === 'opencode' && cur.model) || info.defaultModel || DEFAULT_MODELS.opencode;
        const saved = saveConfig({
          ...cur,
          mode: 'cli_account',
          provider: 'opencode',
          model: chosenModel,
          authType: 'cli_oauth',
          savedMode: 'cli_account',
          savedProvider: 'opencode',
          savedModel: chosenModel,
          planLabel: info.planLabel
        });
        return sendJson(res, 200, { ok: true, alreadyLoggedIn: true, account: info, config: publicConfig(saved) });
      }

      if (!resolveCliPath(provider)) {
        const job = startCliInstall(provider);
        return sendJson(res, 200, { ok: true, needsInstall: true, job, provider });
      }

      if (provider === 'chatgpt') {
        const info = await codexClient.inspectAccount();
        if (info.loggedIn && !body.forceRelogin) {
          const chosenModel = info.defaultModel || DEFAULT_MODELS.chatgpt;
          const cur = loadConfig();
          const saved = saveConfig({
            ...cur,
            mode: 'cli_account',
            provider: 'chatgpt',
            model: chosenModel,
            authType: 'cli_oauth',
            savedMode: 'cli_account',
            savedProvider: 'chatgpt',
            savedModel: chosenModel,
            planLabel: info.planLabel
          });
          return sendJson(res, 200, { ok: true, alreadyLoggedIn: true, account: info, config: publicConfig(saved) });
        }
        const started = await codexClient.startLogin();
        return sendJson(res, 200, started);
      }

      if (provider === 'antigravity') {
        const info = await agyClient.inspectAccount();
        if (info.loggedIn && !body.forceRelogin) {
          const chosenModel = info.defaultModel || DEFAULT_MODELS.antigravity;
          const cur = loadConfig();
          const saved = saveConfig({
            ...cur,
            mode: 'cli_account',
            provider: 'antigravity',
            model: chosenModel,
            authType: 'cli_oauth',
            savedMode: 'cli_account',
            savedProvider: 'antigravity',
            savedModel: chosenModel,
            planLabel: info.planLabel
          });
          return sendJson(res, 200, { ok: true, alreadyLoggedIn: true, account: info, config: publicConfig(saved) });
        }
        const started = await agyClient.startLogin();
        return sendJson(res, 200, started);
      }

      if (provider === 'claude_account') {
        const info = await inspectClaudeAccount();
        if (info.loggedIn && !body.forceRelogin) {
          const chosenModel = info.defaultModel || DEFAULT_MODELS.claude_account;
          const cur = loadConfig();
          const saved = saveConfig({
            ...cur,
            mode: 'cli_account',
            provider: 'claude_account',
            model: chosenModel,
            authType: 'cli_oauth',
            savedMode: 'cli_account',
            savedProvider: 'claude_account',
            savedModel: chosenModel,
            planLabel: info.planLabel
          });
          return sendJson(res, 200, { ok: true, alreadyLoggedIn: true, account: info, config: publicConfig(saved) });
        }
        const started = await startClaudeLogin();
        return sendJson(res, 200, started);
      }
    }

    if (req.method === 'GET' && pathname === '/api/ai/cli/login-status') {
      const provider = parsedUrl.searchParams.get('provider') || '';
      if (!isCliProvider(provider)) return sendJson(res, 400, { ok: false, error: 'Nieobsługiwany dostawca.' });

      if (provider === 'opencode') {
        const account = await inspectOpenCodeAccount();
        if (account?.loggedIn) {
          const cur = loadConfig();
          const model = (cur.provider === 'opencode' && cur.model) ? cur.model : (account.defaultModel || DEFAULT_MODELS.opencode);
          const saved = saveConfig({
            ...cur,
            mode: 'cli_account',
            provider: 'opencode',
            model,
            authType: 'cli_oauth',
            savedMode: 'cli_account',
            savedProvider: 'opencode',
            savedModel: model,
            planLabel: account.planLabel
          });
          return sendJson(res, 200, { ok: true, status: 'success', authUrl: '', account, config: publicConfig(saved) });
        }
        return sendJson(res, 200, { ok: true, status: 'error', authUrl: '', error: 'Nie znaleziono lokalnego modułu OpenCode CLI.', account });
      }

      const state = provider === 'chatgpt'
        ? codexClient.loginState
        : provider === 'antigravity'
          ? agyClient.loginState
          : claudeLoginState;

      let account = null;
      if (state.status === 'success' || state.status === 'pending') {
        account = provider === 'chatgpt'
          ? await codexClient.inspectAccount()
          : provider === 'antigravity'
            ? await agyClient.inspectAccount()
            : await inspectClaudeAccount();
      }

      if (account?.loggedIn) {
        state.active = false;
        state.status = 'success';
        const cur = loadConfig();
        const model = (cur.provider === provider && cur.model) ? cur.model : (account.defaultModel || DEFAULT_MODELS[provider]);
        const saved = saveConfig({
          ...cur,
          mode: 'cli_account',
          provider,
          model,
          authType: 'cli_oauth',
          savedMode: 'cli_account',
          savedProvider: provider,
          savedModel: model,
          planLabel: account.planLabel
        });
        return sendJson(res, 200, { ok: true, status: 'success', authUrl: state.authUrl || '', account, config: publicConfig(saved) });
      }

      return sendJson(res, 200, {
        ok: true,
        status: state.status,
        authUrl: state.authUrl || '',
        error: state.error || '',
        account
      });
    }

    if (req.method === 'POST' && pathname === '/api/ai/cli/logout') {
      const body = await readBody(req);
      const provider = String(body.provider || '');
      invalidateProviderInspectCache(provider);
      if (provider === 'chatgpt') await codexClient.logout();
      else if (provider === 'antigravity') await agyClient.logout();
      else if (provider === 'claude_account') {
        const bin = resolveCliPath('claude_account');
        if (bin) { try { await execCliAsync(bin, ['auth', 'logout'], { timeoutMs: 8000 }); } catch {} }
      }
      const cur = loadConfig();
      let next = cur;
      if (cur.provider === provider) {
        next = saveConfig({ ...cur, mode: 'demo', provider: 'demo', model: DEFAULT_MODELS.demo, authType: 'none', planLabel: '' });
      }
      return sendJson(res, 200, { ok: true, config: publicConfig(next) });
    }

    if (req.method === 'POST' && pathname === '/api/ai/config') {
      const body = await readBody(req);
      const current = loadConfig();

      if (body.restoreSaved) {
        const sp = current.savedProvider || current.keyProvider;
        const sm = current.savedMode || (isCliProvider(sp) ? 'cli_account' : (sp === 'openrouter' ? 'openrouter_oauth' : 'byok'));
        const hasKey = Boolean(current.encryptedKey && decryptSecret(current.encryptedKey) && current.keyProvider);
        if (!sp || (!isCliProvider(sp) && !hasKey)) {
          return sendJson(res, 400, { ok: false, error: 'Nie ma jeszcze podłączonego konta AI. Połącz Google, ChatGPT lub Claude powyżej.' });
        }
        const rModel = current.savedModel || DEFAULT_MODELS[sp] || DEFAULT_MODELS.demo;
        const rAuth = sm === 'cli_account' ? 'cli_oauth' : (sm === 'openrouter_oauth' ? 'oauth_pkce' : 'api_key');
        const restored = saveConfig({
          ...current,
          mode: sm,
          provider: sp,
          model: rModel,
          authType: rAuth,
          savedMode: sm,
          savedProvider: sp,
          savedModel: rModel
        });
        return sendJson(res, 200, { ok: true, config: publicConfig(restored) });
      }

      const mode = ['demo', 'cli_account', 'openrouter_oauth', 'byok'].includes(body.mode) ? body.mode : current.mode;
      const validProviders = ['demo', 'opencode', 'antigravity', 'chatgpt', 'claude_account', 'openrouter', 'gemini', 'openai', 'anthropic'];
      const provider = mode === 'demo'
        ? 'demo'
        : (validProviders.includes(body.provider) ? body.provider : current.provider);
      const model = (body.model && String(body.model).trim()) || DEFAULT_MODELS[provider];
      const localFastPath = false;
      const localFastPathExplicit = true;
      const precisionRouter = body.precisionRouter !== undefined ? Boolean(body.precisionRouter) : (current.precisionRouter !== undefined ? Boolean(current.precisionRouter) : true);
      const validPrecProvs = ['', 'antigravity', 'chatgpt', 'claude_account'];
      const precisionProvider = body.precisionProvider !== undefined
        ? (validPrecProvs.includes(String(body.precisionProvider)) ? String(body.precisionProvider) : '')
        : (validPrecProvs.includes(String(current.precisionProvider || '')) ? String(current.precisionProvider || '') : '');
      const planLabel = body.planLabel !== undefined ? String(body.planLabel) : (provider === current.provider ? current.planLabel : '');
      const opencodeGuidelines = body.opencodeGuidelines !== undefined
        ? String(body.opencodeGuidelines || '').replace(/\r\n/g, '\n').slice(0, 2000)
        : (typeof current.opencodeGuidelines === 'string' ? current.opencodeGuidelines : '');

      let encryptedKey = current.encryptedKey;
      let keyProvider = current.keyProvider || '';
      let keyMask = current.keyMask;
      let authType = current.authType;
      let savedMode = current.savedMode || (current.mode !== 'demo' ? current.mode : '');
      let savedProvider = current.savedProvider || (current.provider !== 'demo' ? current.provider : '');
      let savedModel = current.savedModel || (current.mode !== 'demo' ? current.model : '');

      if (mode === 'demo') {
        authType = 'none';
      } else if (mode === 'cli_account' || isCliProvider(provider)) {
        authType = 'cli_oauth';
        savedMode = 'cli_account';
        savedProvider = provider;
        savedModel = model;
      } else if (body.apiKey && String(body.apiKey).trim()) {
        const cleanKey = String(body.apiKey).trim();
        encryptedKey = encryptSecret(cleanKey);
        keyProvider = provider;
        keyMask = maskKey(cleanKey);
        authType = mode === 'openrouter_oauth' ? 'oauth_pkce' : 'api_key';
        savedMode = mode;
        savedProvider = provider;
        savedModel = model;
      } else if (keyProvider && keyProvider !== provider) {
        encryptedKey = null;
        keyProvider = '';
        keyMask = '';
        authType = 'none';
      } else if (keyProvider === provider && encryptedKey) {
        authType = mode === 'openrouter_oauth' ? 'oauth_pkce' : 'api_key';
        savedMode = mode;
        savedProvider = provider;
        savedModel = model;
      }

      const saved = saveConfig({
        mode: isCliProvider(provider) ? 'cli_account' : mode,
        provider,
        model,
        authType,
        localFastPath,
        localFastPathExplicit,
        precisionRouter,
        precisionProvider,
        encryptedKey,
        keyProvider,
        keyMask,
        savedMode,
        savedProvider,
        savedModel,
        planLabel,
        opencodeGuidelines
      });
      return sendJson(res, 200, { ok: true, config: publicConfig(saved) });
    }

    if (req.method === 'POST' && pathname === '/api/ai/disconnect') {
      const saved = saveConfig(defaultConfig());
      return sendJson(res, 200, { ok: true, config: publicConfig(saved) });
    }

    if (req.method === 'POST' && pathname === '/api/ai/openrouter/exchange') {
      const body = await readBody(req);
      const code = String(body.code || '').trim();
      const codeVerifier = String(body.code_verifier || '').trim();
      if (!code || !codeVerifier) {
        return sendJson(res, 400, { ok: false, error: 'Brak kodu autoryzacji (code) lub code_verifier PKCE.' });
      }
      const r = await fetch('https://openrouter.ai/api/v1/auth/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: codeVerifier, code_challenge_method: 'S256' })
      });
      const raw = await r.text();
      if (!r.ok) return sendJson(res, r.status, { ok: false, error: friendlyUpstreamError('openrouter', r.status, raw) });
      const data = JSON.parse(raw);
      const apiKey = data?.key;
      if (!apiKey) return sendJson(res, 502, { ok: false, error: 'OpenRouter nie zwrócił klucza API po wymianie kodu.' });

      const current = loadConfig();
      const chosenModel = (body.model && String(body.model).trim()) || DEFAULT_MODELS.openrouter;
      const acct = await inspectApiAccount('openrouter', apiKey);
      const saved = saveConfig({
        mode: 'openrouter_oauth',
        provider: 'openrouter',
        model: chosenModel,
        authType: 'oauth_pkce',
        localFastPath: current.localFastPath !== undefined ? Boolean(current.localFastPath) : true,
        localFastPathExplicit: Boolean(current.localFastPathExplicit),
        encryptedKey: encryptSecret(apiKey),
        keyProvider: 'openrouter',
        keyMask: maskKey(apiKey),
        savedMode: 'openrouter_oauth',
        savedProvider: 'openrouter',
        savedModel: chosenModel,
        planLabel: acct.planLabel || 'OpenRouter'
      });
      return sendJson(res, 200, { ok: true, config: publicConfig(saved), account: acct });
    }

    if (req.method === 'GET' && pathname === '/api/ai/openrouter/free-models') {
      const r = await fetch('https://openrouter.ai/api/v1/models');
      if (!r.ok) return sendJson(res, 502, { ok: false, error: 'Nie udało się pobrać listy modeli z OpenRouter.' });
      const data = await r.json();
      const list = (data?.data || [])
        .filter(m => String(m?.id || '').endsWith(':free') || (Number(m?.pricing?.prompt) === 0 && Number(m?.pricing?.completion) === 0))
        .slice(0, 22)
        .map(m => ({ id: m.id, name: m.name || m.id }));
      return sendJson(res, 200, { ok: true, models: list });
    }

    if (req.method === 'POST' && pathname === '/api/ai/test') {
      const body = await readBody(req);
      const current = loadConfig();
      const provider = body.mode === 'demo' ? 'demo' : (body.provider || (current.mode === 'demo' ? 'demo' : current.provider));
      const model = (body.model && String(body.model).trim()) || current.model || DEFAULT_MODELS[provider];

      if (provider === 'demo') {
        return sendJson(res, 200, { ok: true, provider: 'demo', resolvedModel: 'Silnik lokalny WMS (0 zł)', latencyMs: 1, reply: 'OK' });
      }

      if(!isCliProvider(provider))return sendJson(res,400,{ok:false,error:'Połącz konto AI / KI-Konto verbinden.'});
      const start=Date.now();
      const info=await inspectCliProviderCached(provider,true);
      if(!info.loggedIn)return sendJson(res,401,{ok:false,error:'Połącz konto AI / KI-Konto verbinden.'});
      return sendJson(res,200,{ok:true,provider,resolvedModel:model,latencyMs:Date.now()-start,reply:'OK',accountOnly:true});
    }

    if (req.method === 'POST' && pathname === '/api/ai/labor-analyze') {
      const body = await readBody(req, 2 * 1024 * 1024);
      const current = loadConfig();
      const provider = body.provider || current.provider;
      const model = (body.model && String(body.model).trim()) || current.model || DEFAULT_MODELS[provider];
      if (!provider || provider === 'demo') {
        return sendJson(res, 400, { ok: false, offline: true, error: 'Brak aktywnego silnika AI w ustawieniach (tryb lokalny).' });
      }
      if (!isCliProvider(provider) || !(await inspectCliProviderCached(provider)).loggedIn) {
        return sendJson(res, 401, { ok: false, offline: true, error: 'Połącz konto AI w Ustawieniach, aby uruchomić analizę na żywo.' });
      }
      const snapshot = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : null;
      if (!snapshot) {
        return sendJson(res, 400, { ok: false, error: 'Brak snapshotu stanu magazynu (snapshot).' });
      }
      const isDeLang = String(body.lang || 'pl').toLowerCase() === 'de';
      const sysPrompt = isDeLang
        ? 'Du bist ein präziser WMS-Schichtdisponent. Analysiere den Live-Snapshot des Lagers (Kurierwellen, Mitarbeiter mit Leistung und UDT-Zertifikat, Wareneingänge, Retouren, Maschinen). Antworte AUSSCHLIESSLICH mit gültigem JSON ohne Markdown und ohne Emojis. Regeln: 1) Weise Stapler-/UDT-Aufgaben NUR Mitarbeitern mit gültigem UDT-Zertifikat zu. 2) Nutze nur exakte Mitarbeiternamen aus der Liste. 3) KEINE TECHNISCHEN VARIABLENNAMEN: Verwende in summary, reasoning, reason, steps und expectedEffect NIEMALS technische JSON-Feldnamen (wie riskWavesCount, packPerHour, carrierId, cutoffMin, udtValid, requiresUdt, pendingCount, assignedWorkerIds, shiftMinsLeft). Schreibe ausschließlich in natürlicher, klarer Lagerleiter-Sprache. 4) Schema: {"summary":"1-2 Sätze","reasoning":"2-4 Sätze mit konkreten Zahlen","actions":[{"type":"boost_carrier_pack|assign_ramp_handover|redeploy_delayed_delivery|support_receiving|assign_returns|assign_machine_inspection","workerName":"Name","carrier":"DPD|InPost|DHL|UPS","target":"Objekt/Lieferung/Maschine","reason":"kurze Begründung","steps":["Schritt 1","Schritt 2","Schritt 3"],"expectedEffect":"kurze Wirkung"}]}.'
        : 'Jesteś precyzyjnym dyspozytorem zmiany magazynu WMS. Przeanalizuj żywy snapshot magazynu (fale kurierskie z liczbą paczek i minutami do podjazdu, pracowników z tempem i ważnością UDT, dostawy, zwroty, stan sprzętu/maszyn). Odpowiedz WYŁĄCZNIE poprawnym JSON bez znaczników markdown i bez jakichkolwiek emoji. Twarde zasady: 1) Zadania wymagające uprawnień UDT przydzielaj WYŁĄCZNIE aktywnym pracownikom z ważnym UDT. 2) Używaj wyłącznie dokładnych imion i nazwisk z listy pracowników. 3) Jeśli wszystko jest bezpiecznie obsadzone, zwróć pustą tablicę actions=[]. 4) ZAKAZ TECHNICZNYCH NAZW ZMIENNYCH: W polach summary, reasoning, reason, steps i expectedEffect NIGDY nie używaj nazw pól z JSON ani nazw zmiennych kodu (takich jak riskWavesCount, packPerHour, pickPerHour, carrierId, cutoffMin, udtValid, requiresUdt, pendingCount, assignedWorkerIds, shiftMinsLeft, dataMode, riskScorePct). Pisz wyłącznie naturalnym, zwięzłym językiem kierownika magazynu. 5) Zwróć dokładnie schemat: {"summary":"1-2 zwięzłe zdania o stanie zmiany","reasoning":"2-4 konkretne zdania z liczbami i uzasadnieniem","actions":[{"type":"boost_carrier_pack|assign_ramp_handover|redeploy_delayed_delivery|support_receiving|assign_returns|assign_machine_inspection","workerName":"Dokładne imię i nazwisko","carrier":"DPD|InPost|DHL|UPS (gdy dotyczy)","target":"Nazwa dostawy/maszyny/strefy (gdy dotyczy)","reason":"Konkretny powód przesunięcia","steps":["Krok 1","Krok 2","Krok 3"],"expectedEffect":"Oczekiwany efekt liczbowy"}]}.';
      const userPrompt = `LIVE_WMS_SNAPSHOT=${JSON.stringify(snapshot).slice(0, 12000)}`;
      const resChat = await callProviderChat({
        provider,
        apiKey: '',
        model,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: userPrompt }
        ],
        tools: [],
        maxTokens: 1100,
        temperature: 0.15,
        originUrl
      });
      const rawText = String(resChat?.message?.content || '').trim();
      const stripEmoji = (s) => String(s || '').replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/\s+/g, ' ').trim();
      const humanizeVars = (s) => {
        const map = isDeLang ? {
          riskWavesCount: 'kritische Wellen',
          packPerHour: 'Packleistung pro Stunde',
          pickPerHour: 'Pickleistung pro Stunde',
          receivePerHour: 'Wareneingangsleistung pro Stunde',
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
        let out = stripEmoji(s);
        for (const [k, v] of Object.entries(map)) {
          out = out.replace(new RegExp(`\\b${k}\\b`, 'g'), v);
        }
        return out.replace(/\s+/g, ' ').trim();
      };
      let parsed = null;
      try {
        const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        const startIdx = cleaned.indexOf('{');
        const endIdx = cleaned.lastIndexOf('}');
        if (startIdx >= 0 && endIdx > startIdx) {
          parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
        }
      } catch {
        parsed = null;
      }
      if (!parsed || typeof parsed !== 'object') {
        return sendJson(res, 200, {
          ok: true,
          provider: resChat.provider || provider,
          resolvedModel: resChat.resolvedModel || model,
          latencyMs: resChat.latencyMs || 0,
          analyzedAt: new Date().toISOString(),
          summary: humanizeVars(rawText.slice(0, 260)) || 'Analiza AI zakończona.',
          reasoning: humanizeVars(rawText.slice(0, 900)),
          actions: []
        });
      }
      const actions = Array.isArray(parsed.actions) ? parsed.actions.slice(0, 8).map((act) => ({
        type: String(act?.type || '').trim(),
        workerName: stripEmoji(act?.workerName || ''),
        carrier: stripEmoji(act?.carrier || ''),
        target: stripEmoji(act?.target || ''),
        reason: humanizeVars(act?.reason || ''),
        steps: Array.isArray(act?.steps) ? act.steps.map(humanizeVars).filter(Boolean).slice(0, 5) : [],
        expectedEffect: humanizeVars(act?.expectedEffect || '')
      })).filter((a) => a.type && a.workerName) : [];
      return sendJson(res, 200, {
        ok: true,
        provider: resChat.provider || provider,
        resolvedModel: resChat.resolvedModel || model,
        latencyMs: resChat.latencyMs || 0,
        analyzedAt: new Date().toISOString(),
        summary: humanizeVars(parsed.summary || ''),
        reasoning: humanizeVars(parsed.reasoning || ''),
        actions
      });
    }

    if (req.method === 'POST' && pathname === '/api/ai/chat') {
      const body = await readBody(req, 16 * 1024 * 1024);
      const current = loadConfig();
      const provider = body.provider || current.provider;
      const model = (body.model && String(body.model).trim()) || current.model || DEFAULT_MODELS[provider];
      if (provider === 'demo') {
        return sendJson(res, 400, { ok: false, error: 'Aktywny jest tryb testowy (lokalny). Połącz konto AI w Ustawieniach.' });
      }

      if (!isCliProvider(provider) || !(await inspectCliProviderCached(provider)).loggedIn) {
        return sendJson(res,401,{ok:false,error:'Połącz wybrane konto AI / KI-Konto verbinden.'});
      }
      const apiKey='';
      if (!Array.isArray(body.messages) || !body.messages.length) {
        return sendJson(res, 400, { ok: false, error: 'Brak historii wiadomości (messages).' });
      }

      const isOfferDraftPrompt = !body.tools?.length && body.messages.length === 2 && body.messages[0]?.role === 'system' &&
        /^(Szkic oferty po polsku\.|Produktentwurf auf Deutsch\.)/.test(String(body.messages[0].content || ''));
      const chatMessages = Array.isArray(body.messages) ? body.messages.map((m) => (m && typeof m === 'object' ? { ...m } : m)) : [];
      const savedGuide = typeof current.opencodeGuidelines === 'string' ? current.opencodeGuidelines.trim().slice(0, 1200) : '';
      if (!isOfferDraftPrompt && provider === 'opencode' && savedGuide && chatMessages.length) {
        const firstSys = chatMessages.find((m) => m && m.role === 'system' && typeof m.content === 'string');
        if (firstSys && !/\[WYTYCZNE OPERACYJNE WMS\]|\[WMS-BETRIEBSRICHTLINIEN\]/.test(firstSys.content)) {
          firstSys.content = firstSys.content + '\n[WYTYCZNE OPERACYJNE WMS]\n' + savedGuide;
        }
      }

      const runChat = () => callProviderChat({
        provider,
        apiKey,
        model,
        messages: chatMessages,
        tools: Array.isArray(body.tools) ? body.tools : [],
        maxTokens: Math.min(2000, Number(body.maxTokens) || 900),
        temperature: typeof body.temperature === 'number' ? body.temperature : 0.2,
        originUrl
      });
      // Only isolated product-copy turns are replayable. Warehouse tools always read live data.
      const draft=!body.tools?.length&&body.messages.length===2&&body.messages[0]?.role==='system'&&
        /^(Szkic oferty po polsku\.|Produktentwurf auf Deutsch\.)/.test(body.messages[0].content);
      const resChat=draft?await copyCache(copyScope({...current,model}),'sidebar',[body.messages,body.maxTokens,body.temperature],async()=>{
        const {provider,resolvedModel,message,latencyMs,usage}=await runChat();
        return {provider,resolvedModel,message,latencyMs,usage};
      },v=>typeof v?.message?.content==='string'&&v.message.content.trim().length>40&&!v.message.tool_calls?.length):await runChat();
      return sendJson(res,200,{ok:true,...resChat,...(resChat.fromCache?{usage:null,latencyMs:0}:{})});
    }

    // Wymiana danych między panelem a aplikacją pracownika (wms-bridge.js).
    if (pathname === '/api/wms/shared') {
      const file = process.env.WMS_STATE || path.join(__dirname, 'wms-shared-state.json');
      // Najpierw całe body, potem plik: dwa zapisy naraz nie zgubią zdarzenia.
      const body = req.method === 'POST' ? await readBody(req, 40 * 1024 * 1024) : null;
      let state = { snapshot: null, events: [], db: null, rev: 0 };
      try { state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { if (e.code !== 'ENOENT') throw e; }
      const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(state)); fs.renameSync(file + '.tmp', file); };
      // Rezerwacje zadań wygasają po 15 minutach.
      const claims = Object.fromEntries(Object.entries(state.claims || {}).filter(([, c]) => Date.now() - c.at < 15 * 60000));
      if (body) {
        if (body.login) {
          // PIN pracownika: pierwsze logowanie go ustawia.
          const { id, pin } = body.login;
          if (!Number.isInteger(id) || !/^\d{4}$/.test(pin)) return sendJson(res, 400, { ok: false });
          const fail = (globalThis.wmsPinFails ||= {});
          if ((fail[id]?.until || 0) > Date.now()) return sendJson(res, 429, { ok: false, error: 'wait' });
          const hash = crypto.scryptSync(pin, 'wms-pin-' + id, 16).toString('hex');
          state.pins ||= {};
          if (state.pins[id] && state.pins[id] !== hash) {
            const n = (fail[id]?.n || 0) + 1;
            fail[id] = n >= 5 ? { n: 0, until: Date.now() + 60000 } : { n };
            return sendJson(res, 403, { ok: false });
          }
          delete fail[id];
          state.pins[id] = hash; save();
          return sendJson(res, 200, { ok: true });
        }
        if (body.claim === '*') {
          state.claims = Object.fromEntries(Object.entries(claims).filter(([, c]) => c.who !== body.who)); save();
          return sendJson(res, 200, { ok: true, claims: state.claims });
        }
        if (body.claim) {
          const taken = claims[body.claim] && claims[body.claim].who !== body.who;
          if (!taken) claims[body.claim] = { who: body.who, at: Date.now() };
          state.claims = claims; save();
          return sendJson(res, 200, { ok: !taken, claims });
        }
        if (body.db) {
          if (body.rev !== state.rev) return sendJson(res, 409, { ok: false, rev: state.rev });
          state.db = body.db;
          state.snapshot = body.snapshot;
          state.rev++;
          save();
        }
        // uid: telefon może wysłać to samo drugi raz po zerwaniu sieci.
        let n;
        if (body.event?.type) {
          n = body.event.uid ? state.events.findIndex(e => e.uid === body.event.uid) + 1 : 0;
          if (!n) { n = state.events.push(body.event); save(); }
        }
        return sendJson(res, 200, { ok: true, rev: state.rev, n });
      }
      const photo = parsedUrl.searchParams.get('photo');
      if (photo) {
        const p = state.db?.prods.find(p => p.sku === photo);
        const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(p?.gallery?.[0]?.src || p?.img || '');
        if (!m) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': m[1], 'Cache-Control': 'no-store' });
        return res.end(Buffer.from(m[2], 'base64'));
      }
      return sendJson(res, 200, { ok: true, rev: state.rev, claims, snapshot: state.snapshot, db: parsedUrl.searchParams.has('full') ? state.db : undefined, events: state.events.slice(Number(parsedUrl.searchParams.get('since')) || 0) });
    }

    if (req.method === 'GET' && pathname === '/pracownik') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(__dirname, 'aplikacja pracownika', 'index.html')));
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveStatic(req, res, pathname);
    }

    sendJson(res, 405, { ok: false, error: 'Metoda nieobsługiwana.' });
  } catch (err) {
    const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    sendJson(res, status, {
      ok: false,
      error: err?.message || 'Wewnętrzny błąd lokalnego serwera WMS.',
      ...(err?.quotaExceeded ? { quotaExceeded: true, quotaWindow: err.quotaWindow || 'plan', provider: err.provider || '' } : {})
    });
  }
});

process.on('SIGINT', () => { clearInterval(storeAutoSyncTimer); clearInterval(carrierPollTimer); shopifyMailService.stopBackgroundSync(); clearInterval(opsSlaTimer); codexClient.stop(); agyClient.stop(); process.exit(0); });
process.on('SIGTERM', () => { clearInterval(storeAutoSyncTimer); clearInterval(carrierPollTimer); shopifyMailService.stopBackgroundSync(); clearInterval(opsSlaTimer); codexClient.stop(); agyClient.stop(); process.exit(0); });

server.on('error', err => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`\n[INFO] Port ${PORT} jest juz zajety - Magazyn WMS prawdopodobnie juz dziala na http://${HOST}:${PORT}`);
    console.error(`       Otworz http://${HOST}:${PORT} w przegladarce lub zamknij poprzednie okno serwera.\n`);
  } else {
    console.error(`\n[BLAD] Nie udalo sie uruchomic serwera: ${err?.message || err}\n`);
  }
  process.exit(1);
});

if (shopifyCheckOnly) {
  clearInterval(storeAutoSyncTimer);
  clearInterval(carrierPollTimer);
  // Run the same connection test as the dashboard, with no listener or persistence.
  const shops = loadStoresConfig().stores.filter(s => s.platform === 'shopify' && s.mode === 'live' && s.enabled !== false);
  if (!shops.length) console.log('Brak aktywnego połączenia Shopify w tym folderze.');
  for (const [index, rec] of shops.entries()) {
    try {
      const report = await testStoreConnection({...hydratedStoreForConnector(rec), checkLegacyLocation: true});
      const access = report.shopifyAccess;
      console.log(JSON.stringify({
        shopify: index + 1, connected: report.ok === true, ready: access?.ready ?? null,
        missing: access?.missing?.filter(x => /^\w+$/.test(x)) ?? null,
        activeLocations: access?.locations?.length ?? null,
        legacyLocationStatus: Number(access?.legacyLocationStatus) || null,
        stockDifferences: shopifyStockDifferences(rec).length
      }));
      if (!access?.ready) process.exitCode = 1;
    } catch (error) {
      console.error(JSON.stringify({shopify: index + 1, connected: false, status: Number(error.status) || null}));
      process.exitCode = 1;
    }
  }
} else server.listen(PORT, HOST, () => {
  console.log(`\n========================================`);
  console.log(` Magazyn WMS - Lokalny serwer v${SERVER_VERSION}`);
  console.log(` Adres: http://${HOST}:${PORT}`);
  console.log(` Zatrzymanie: Ctrl+C`);
  console.log(`========================================\n`);
});
