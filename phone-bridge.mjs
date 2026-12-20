import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const ZXing = require('./phone-zxing.js');

const DEFAULT_TTL_MS = 10 * 60 * 1000;      // 10 minutes default short-lived session
const MAX_TOTAL_TTL_MS = 30 * 60 * 1000;    // 30 minutes hard maximum even with active scans
const MIN_TTL_MS = 1000;                    // 1s floor (allows fast TTL tests on loopback)
const SLIDING_EXTEND_MS = 5 * 60 * 1000;    // keep at least 5 min left during active warehouse scanning
const MAX_SCAN_BODY_BYTES = 1024;
const MAX_BUFFERED_CODES = 1000;
const PRODUCT_CODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;

const VIRTUAL_IFACE_RE = /vethernet|wsl|hyper-v|virtualbox|vbox|vmware|docker|loopback|isatap|teredo|tailscale|zerotier|hamachi|tun|tap|bluetooth|npcap/i;
const PREFERRED_IFACE_RE = /wi-?fi|wlan|wireless|ethernet|eth|en\d|lan/i;

// Strictly monotonic scan ID across the entire Node process lifetime (`after` is strictly increasing)
let nextCodeId = 0;

// Retained scan buffer from the current/latest session so neither `stop` nor a trailing `status` poll loses scans
let codeBuffer = [];
let lastDeliveredId = 0;
let lastAckedId = 0;

// Current temporary bridge state (at most one active LAN bridge instance at any time)
let currentSession = null;

function normalizeLang(raw, fallback = 'pl') {
  if (!raw || typeof raw !== 'string') return fallback;
  const s = raw.trim().toLowerCase();
  if (s.startsWith('de')) return 'de';
  if (s.startsWith('pl')) return 'pl';
  return fallback;
}

function sha256Buf(str) {
  return crypto.createHash('sha256').update(String(str || ''), 'utf8').digest();
}

function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  return crypto.timingSafeEqual(sha256Buf(a), sha256Buf(b));
}

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  return false;
}

function scoreLanIpv4(ifaceName, ip) {
  if (!ip || ip.startsWith('127.') || ip.startsWith('169.254.')) return -1000;
  let score = 0;
  if (isPrivateIpv4(ip)) {
    score += 100;
    if (ip.startsWith('192.168.')) score += 30;
    else if (ip.startsWith('10.')) score += 20;
    else if (ip.startsWith('172.')) score += 10;
  } else if (ip.startsWith('100.')) {
    // CGNAT / overlay VPN — fallback only if no physical LAN exists
    score -= 40;
  }
  if (ip.startsWith('192.168.56.')) {
    // Classic VirtualBox Host-Only subnet
    score -= 90;
  }
  if (VIRTUAL_IFACE_RE.test(ifaceName)) {
    score -= 120;
  }
  if (PREFERRED_IFACE_RE.test(ifaceName)) {
    score += 35;
    if (/wi-?fi|wlan|wireless/i.test(ifaceName)) score += 10;
  }
  return score;
}

function detectLanIpv4() {
  const nets = os.networkInterfaces();
  let bestIp = '127.0.0.1';
  let bestScore = -999;
  for (const [name, list] of Object.entries(nets || {})) {
    if (!Array.isArray(list)) continue;
    for (const addr of list) {
      if (!addr || addr.internal) continue;
      const fam = addr.family === 4 ? 'IPv4' : String(addr.family || '');
      if (fam !== 'IPv4') continue;
      const sc = scoreLanIpv4(name, addr.address);
      if (sc > bestScore) {
        bestScore = sc;
        bestIp = addr.address;
      }
    }
  }
  return bestIp;
}

/**
 * Encodes a pairing URL into a compact, crisp SVG QR Code data URL (`data:image/svg+xml;base64,...`)
 * using the local vendored ZXing QRCodeEncoder (zero external calls).
 */
function generateQrDataUrl(text) {
  const ecLevel = ZXing.QRCodeDecoderErrorCorrectionLevel.M;
  const hints = new Map();
  hints.set(ZXing.EncodeHintType.CHARACTER_SET, 'UTF-8');
  const qrObj = ZXing.QRCodeEncoder.encode(String(text), ecLevel, hints);
  const matrix = qrObj.getMatrix();
  const w = matrix.getWidth();
  const h = matrix.getHeight();
  const quiet = 4;
  const totalW = w + quiet * 2;
  const totalH = h + quiet * 2;

  const segments = [];
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (matrix.get(x, y) === 1) {
        const startX = x;
        while (x < w && matrix.get(x, y) === 1) x++;
        const run = x - startX;
        segments.push(`M${startX + quiet} ${y + quiet}h${run}v1h-${run}z`);
      } else {
        x++;
      }
    }
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="264" height="264" shape-rendering="crispEdges" role="img" aria-label="QR">` +
    `<rect width="${totalW}" height="${totalH}" fill="#ffffff"/>` +
    `<path fill="#101719" d="${segments.join('')}"/>` +
    `</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

let cachedAssets = null;

function loadStaticAssets() {
  if (cachedAssets) return cachedAssets;
  const htmlTemplate = fs.readFileSync(path.join(__dirname, 'phone-scan.html'), 'utf8');
  const zxingJs = fs.readFileSync(path.join(__dirname, 'phone-zxing.js'));
  const decoderJs = fs.readFileSync(path.join(__dirname, 'phone-decoder.js'));
  cachedAssets = { htmlTemplate, zxingJs, decoderJs };
  return cachedAssets;
}

function setSecurityHeaders(res, isHtml = false) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (isHtml) {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    );
  }
}

function sendJson(res, statusCode, payload) {
  setSecurityHeaders(res, false);
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': raw.length
  });
  res.end(raw);
}

function renderInactiveHtml(lang) {
  const isDe = lang === 'de';
  const title = isDe ? 'Scanner-Sitzung beendet' : 'Sesja skanera wygasła';
  const msg = isDe
    ? 'Diese temporäre Kopplung ist nicht mehr aktiv. Erzeugen Sie im WMS am Computer einen neuen QR-Code.'
    : 'To tymczasowe połączenie nie jest już aktywne. Wygeneruj nowy kod QR w systemie WMS na komputerze.';
  return `<!doctype html><html lang="${isDe ? 'de' : 'pl'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>` +
    `<style>body{margin:0;font-family:"Segoe UI",system-ui,sans-serif;background:#101719;color:#edf5f5;display:grid;place-items:center;min-height:100vh;padding:20px}` +
    `.box{max-width:400px;background:#192225;border:1px solid #2c3b40;border-radius:12px;padding:22px;text-align:center}` +
    `h1{font-size:18px;margin:0 0 8px}p{font-size:14px;color:#a4b7bc;line-height:1.45;margin:0}</style></head>` +
    `<body><div class="box"><h1>${title}</h1><p>${msg}</p></div></body></html>`;
}

function readSmallJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let failed = false;

    req.on('data', (chunk) => {
      if (failed) return;
      total += chunk.length;
      if (total > maxBytes) {
        failed = true;
        const err = new Error('PAYLOAD_TOO_LARGE');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (failed) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        const err = new Error('INVALID_JSON');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (!failed) {
        failed = true;
        reject(err);
      }
    });
  });
}

async function closeSessionServer(sess) {
  if (!sess) return;
  sess.closing = true;
  if (sess.expiryTimer) {
    clearTimeout(sess.expiryTimer);
    sess.expiryTimer = null;
  }

  // Drain any in-flight POST /api/scan requests already arriving on sockets (up to 250ms grace)
  if (sess.inflightScans.size > 0) {
    await Promise.race([
      Promise.allSettled(Array.from(sess.inflightScans)),
      new Promise(r => setTimeout(r, 250))
    ]);
  }

  sess.active = false;

  if (sess.server) {
    const srv = sess.server;
    sess.server = null;
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const fallback = setTimeout(finish, 200);
      if (typeof fallback.unref === 'function') fallback.unref();

      try {
        if (typeof srv.closeIdleConnections === 'function') srv.closeIdleConnections();
        srv.close(() => {
          clearTimeout(fallback);
          finish();
        });
        for (const sock of sess.sockets) {
          try { sock.destroy(); } catch (_) {}
        }
        sess.sockets.clear();
      } catch (_) {
        clearTimeout(fallback);
        finish();
      }
    });
  }
}

function scheduleExpiry(sess) {
  if (sess.expiryTimer) {
    clearTimeout(sess.expiryTimer);
    sess.expiryTimer = null;
  }
  const delay = Math.max(10, sess.expiresAtMs - Date.now());
  sess.expiryTimer = setTimeout(() => {
    closeSessionServer(sess).catch(() => {});
  }, delay);
  if (typeof sess.expiryTimer.unref === 'function') {
    sess.expiryTimer.unref();
  }
}

function isSessionLive(sess) {
  if (!sess || !sess.active || sess.closing) return false;
  if (Date.now() >= sess.expiresAtMs) {
    closeSessionServer(sess).catch(() => {});
    return false;
  }
  return true;
}

function checkRateLimit(sess, ipKey, bucketMap, limitPerWindow, windowMs) {
  const now = Date.now();
  let rec = bucketMap.get(ipKey);
  if (!rec || now - rec.start >= windowMs) {
    rec = { start: now, count: 0 };
    bucketMap.set(ipKey, rec);
  }
  rec.count++;
  return rec.count <= limitPerWindow;
}

function createBridgeHttpServer(sess) {
  const assets = loadStaticAssets();

  const server = http.createServer((req, res) => {
    const ipKey = String(req.socket?.remoteAddress || 'unknown');
    const method = String(req.method || 'GET').toUpperCase();
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', 'http://bridge.local');
    } catch (_) {
      sendJson(res, 400, { ok: false, error: 'BAD_URL' });
      return;
    }
    const pathname = urlObj.pathname;

    // 0. Ignore browser favicon noise cleanly
    if (method === 'GET' && pathname === '/favicon.ico') {
      setSecurityHeaders(res, false);
      res.writeHead(204);
      res.end();
      return;
    }

    // 1. Static local decoder JS assets (served only while session is active)
    if (method === 'GET' && (pathname === '/phone-zxing.js' || pathname === '/phone-decoder.js')) {
      if (!isSessionLive(sess)) {
        sendJson(res, 410, { ok: false, error: 'SESSION_EXPIRED' });
        return;
      }
      const buf = pathname === '/phone-zxing.js' ? assets.zxingJs : assets.decoderJs;
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Content-Length': buf.length
      });
      res.end(buf);
      return;
    }

    // 2. Pairing scanner page: GET /s/<token>
    if (method === 'GET' && pathname.startsWith('/s/')) {
      const candidateToken = decodeURIComponent(pathname.slice(3).replace(/\/+$/, ''));
      if (!checkRateLimit(sess, ipKey, sess.badAuthBuckets, 25, 60_000)) {
        sendJson(res, 429, { ok: false, error: 'TOO_MANY_ATTEMPTS' });
        return;
      }
      if (!isSessionLive(sess)) {
        const html = Buffer.from(renderInactiveHtml(sess.lang), 'utf8');
        setSecurityHeaders(res, true);
        res.writeHead(410, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length });
        res.end(html);
        return;
      }
      if (!safeEqualStrings(candidateToken, sess.token)) {
        const html = Buffer.from(renderInactiveHtml(sess.lang), 'utf8');
        setSecurityHeaders(res, true);
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length });
        res.end(html);
        return;
      }

      const reqLang = urlObj.searchParams.get('lang');
      const effectiveLang = reqLang ? normalizeLang(reqLang, sess.lang) : sess.lang;
      const bootJson = JSON.stringify({
        lang: effectiveLang,
        token: sess.token,
        expiresAt: new Date(sess.expiresAtMs).toISOString()
      }).replace(/</g, '\\u003c');

      const htmlStr = assets.htmlTemplate
        .replace('__WMS_PHONE_LANG__', effectiveLang)
        .replace('__WMS_PHONE_BOOT_JSON__', bootJson);
      const htmlBuf = Buffer.from(htmlStr, 'utf8');
      setSecurityHeaders(res, true);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': htmlBuf.length
      });
      res.end(htmlBuf);
      return;
    }

    // 3. Session heartbeat check for paired phone UI: GET /api/session
    if (method === 'GET' && pathname === '/api/session') {
      const headerToken = String(req.headers['x-bridge-token'] || '');
      if (!isSessionLive(sess)) {
        sendJson(res, 410, { ok: false, active: false, error: 'SESSION_EXPIRED' });
        return;
      }
      if (!safeEqualStrings(headerToken, sess.token)) {
        if (!checkRateLimit(sess, ipKey, sess.badAuthBuckets, 20, 60_000)) {
          sendJson(res, 429, { ok: false, error: 'TOO_MANY_ATTEMPTS' });
          return;
        }
        sendJson(res, 403, { ok: false, active: false, error: 'FORBIDDEN' });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        active: true,
        lang: sess.lang,
        expiresAt: new Date(sess.expiresAtMs).toISOString()
      });
      return;
    }

    // 4. Receive scanned 8/12/13/14-digit product barcode: POST /api/scan
    if (method === 'POST' && pathname === '/api/scan') {
      // Allow scan only if session was active when connection arrived (drains cleanly if stop() happens mid-packet)
      if (!sess.active || Date.now() >= sess.expiresAtMs) {
        sendJson(res, 410, { ok: false, active: false, error: 'SESSION_EXPIRED' });
        return;
      }
      if (!checkRateLimit(sess, ipKey, sess.scanRateBuckets, 20, 1000)) {
        sendJson(res, 429, { ok: false, error: 'RATE_LIMITED' });
        return;
      }

      const workPromise = (async () => {
        try {
          const payload = await readSmallJsonBody(req, MAX_SCAN_BODY_BYTES);
          if (!sess.active && !sess.closing) {
            sendJson(res, 410, { ok: false, active: false, error: 'SESSION_CLOSED' });
            return;
          }
          if (Date.now() >= sess.expiresAtMs) {
            sendJson(res, 410, { ok: false, active: false, error: 'SESSION_EXPIRED' });
            return;
          }

          const tokenCandidate = String(req.headers['x-bridge-token'] || payload?.token || '');
          if (!safeEqualStrings(tokenCandidate, sess.token)) {
            if (!checkRateLimit(sess, ipKey, sess.badAuthBuckets, 20, 60_000)) {
              sendJson(res, 429, { ok: false, error: 'TOO_MANY_ATTEMPTS' });
              return;
            }
            sendJson(res, 403, { ok: false, error: 'FORBIDDEN' });
            return;
          }

          const rawCode = typeof payload?.code === 'string' || typeof payload?.code === 'number'
            ? String(payload.code).trim()
            : '';

          if (!PRODUCT_CODE_RE.test(rawCode)) {
            sendJson(res, 400, {
              ok: false,
              error: 'INVALID_CODE_FORMAT',
              allowedLengths: [8, 12, 13, 14]
            });
            return;
          }

          const entry = {
            id: ++nextCodeId,
            code: rawCode
          };
          codeBuffer.push(entry);
          if (codeBuffer.length > MAX_BUFFERED_CODES) {
            codeBuffer.splice(0, codeBuffer.length - MAX_BUFFERED_CODES);
          }

          // Sliding TTL extension during normal warehouse sessions (skipped for short test TTLs < 60s)
          const now = Date.now();
          if (!sess.closing && sess.initialTtlMs >= 60_000) {
            const hardCap = sess.startedAtMs + MAX_TOTAL_TTL_MS;
            const extended = Math.min(hardCap, Math.max(sess.expiresAtMs, now + SLIDING_EXTEND_MS));
            if (extended > sess.expiresAtMs) {
              sess.expiresAtMs = extended;
              scheduleExpiry(sess);
            }
          }

          sendJson(res, 200, {
            ok: true,
            id: entry.id,
            code: entry.code,
            expiresAt: new Date(sess.expiresAtMs).toISOString()
          });
        } catch (err) {
          const code = err && err.statusCode ? err.statusCode : 400;
          sendJson(res, code, { ok: false, error: err && err.message ? err.message : 'BAD_REQUEST' });
        }
      })();

      sess.inflightScans.add(workPromise);
      workPromise.finally(() => {
        sess.inflightScans.delete(workPromise);
      });
      return;
    }

    // 5. Everything else on LAN bridge is strictly 404 (zero access to WMS data/routes)
    sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
  });

  server.keepAliveTimeout = 5000;
  server.headersTimeout = 10000;
  server.requestTimeout = 10000;

  server.on('connection', (socket) => {
    sess.sockets.add(socket);
    socket.on('close', () => {
      sess.sockets.delete(socket);
    });
  });

  return server;
}

function selectCodesAfter(afterRaw, fallbackAfterId) {
  let threshold = fallbackAfterId;
  if (afterRaw !== undefined && afterRaw !== null && afterRaw !== '') {
    const parsed = Number(afterRaw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      threshold = parsed;
    }
  }
  const items = [];
  for (let i = 0; i < codeBuffer.length; i++) {
    const c = codeBuffer[i];
    if (c.id > threshold) {
      items.push({ id: c.id, code: c.code });
    }
  }
  return { threshold, items };
}

/**
 * Temporary LAN Phone Barcode Bridge for WMS 2.11.
 *
 * Contract:
 *   phoneBridge(action, body)
 *   - action: 'start' | 'status' | 'stop'
 *   - body: { lang?: 'pl' | 'de', after?: number, initiator?: string, ttlMs?: number, bindHost?: string }
 *   - returns: { active: boolean, url: string, qr: string, expiresAt: string, codes: Array<{ id: number, code: string }> }
 */
export async function phoneBridge(action, body = {}) {
  const act = String(action || '').trim().toLowerCase();
  const opts = body && typeof body === 'object' ? body : {};

  if (act === 'start') {
    const lang = normalizeLang(opts.lang, currentSession ? currentSession.lang : 'pl');
    const wasActive = isSessionLive(currentSession);

    if (currentSession) {
      await closeSessionServer(currentSession);
    }

    // If re-starting while an active session had undelivered scans, keep only those undelivered scans;
    // otherwise start a fresh session buffer while keeping `nextCodeId` strictly monotonic.
    if (wasActive) {
      const keepAfter = (opts.after !== undefined && opts.after !== null && Number.isFinite(Number(opts.after)))
        ? Number(opts.after)
        : lastDeliveredId;
      codeBuffer = codeBuffer.filter(c => c.id > keepAfter);
    } else {
      codeBuffer = [];
    }

    const rawTtl = Number(opts.ttlMs);
    const ttlMs = Number.isFinite(rawTtl) && rawTtl > 0
      ? Math.max(MIN_TTL_MS, Math.min(MAX_TOTAL_TTL_MS, Math.round(rawTtl)))
      : DEFAULT_TTL_MS;

    const bindHost = String(opts.bindHost || process.env.WMS_PHONE_BRIDGE_HOST || '0.0.0.0').trim() || '0.0.0.0';
    const isLoopbackBind = bindHost === '127.0.0.1' || bindHost === 'localhost' || bindHost === '::1';
    const listenHost = bindHost === 'localhost' ? '127.0.0.1' : bindHost;

    const token = crypto.randomBytes(18).toString('base64url');
    const initiatorSecret = typeof opts.initiator === 'string' && opts.initiator.trim()
      ? opts.initiator.trim()
      : null;

    const now = Date.now();
    const sess = {
      active: true,
      closing: false,
      lang,
      token,
      initiatorSecret,
      startedAtMs: now,
      initialTtlMs: ttlMs,
      expiresAtMs: now + ttlMs,
      url: '',
      qr: '',
      server: null,
      sockets: new Set(),
      inflightScans: new Set(),
      badAuthBuckets: new Map(),
      scanRateBuckets: new Map(),
      expiryTimer: null
    };

    const server = createBridgeHttpServer(sess);
    sess.server = server;

    const port = await new Promise((resolve, reject) => {
      const onError = (err) => {
        server.removeListener('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        resolve(typeof addr === 'object' && addr ? addr.port : 0);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(0, listenHost);
    });

    const publicHost = isLoopbackBind
      ? '127.0.0.1'
      : (listenHost !== '0.0.0.0' && listenHost !== '::' ? listenHost : detectLanIpv4());

    sess.url = `http://${publicHost}:${port}/s/${token}`;
    sess.qr = generateQrDataUrl(sess.url);
    scheduleExpiry(sess);
    currentSession = sess;

    const { items } = selectCodesAfter(opts.after, lastDeliveredId);
    if (items.length > 0) {
      lastDeliveredId = Math.max(lastDeliveredId, items[items.length - 1].id);
    }

    return {
      active: true,
      url: sess.url,
      qr: sess.qr,
      expiresAt: new Date(sess.expiresAtMs).toISOString(),
      codes: items
    };
  }

  if (act === 'status') {
    const active = isSessionLive(currentSession);
    if (currentSession && opts.lang) {
      currentSession.lang = normalizeLang(opts.lang, currentSession.lang);
    }

    const { threshold, items } = selectCodesAfter(opts.after, 0);
    if (threshold > lastAckedId) {
      lastAckedId = threshold;
    }
    if (items.length > 0) {
      lastDeliveredId = Math.max(lastDeliveredId, items[items.length - 1].id);
    }

    // Security requirement: `status` must NOT reveal the pairing QR or secret pairing URL
    // outside the initiator (the `start` response itself, or a verified initiator token if supplied).
    const isVerifiedInitiator = Boolean(
      active &&
      currentSession &&
      currentSession.initiatorSecret &&
      typeof opts.initiator === 'string' &&
      safeEqualStrings(opts.initiator.trim(), currentSession.initiatorSecret)
    );

    return {
      active,
      url: isVerifiedInitiator ? currentSession.url : '',
      qr: isVerifiedInitiator ? currentSession.qr : '',
      expiresAt: active ? new Date(currentSession.expiresAtMs).toISOString() : '',
      codes: items
    };
  }

  if (act === 'stop') {
    if (currentSession) {
      await closeSessionServer(currentSession);
    }

    // Reliability requirement: never lose scans arriving right before/during `stop`.
    // If `after` is passed, return everything with `id > after`; otherwise return everything not yet delivered.
    const { threshold, items } = selectCodesAfter(opts.after, lastDeliveredId);
    if (threshold > lastAckedId) {
      lastAckedId = threshold;
    }
    if (items.length > 0) {
      lastDeliveredId = Math.max(lastDeliveredId, items[items.length - 1].id);
    }

    return {
      active: false,
      url: '',
      qr: '',
      expiresAt: '',
      codes: items
    };
  }

  const err = new Error(`Unsupported phoneBridge action: ${String(action)}`);
  err.statusCode = 400;
  throw err;
}

process.once('exit', () => {
  if (currentSession && currentSession.server) {
    try { currentSession.server.close(); } catch (_) {}
  }
});

export default phoneBridge;
