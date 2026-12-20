import tls from 'node:tls';
import fs from 'node:fs';
import path from 'node:path';

/* ==================== Stałe i pomocniki ==================== */

const DEFAULT_HOST = 'imap.gmail.com';
const DEFAULT_PORT = 993;
const DEFAULT_FOLDER = 'INBOX';
const DEFAULT_INTERVAL_SEC = 45;
const DEFAULT_LOOKBACK_DAYS = 14;
const MAX_IMPORTED_IDS = 1200;
const MAX_FETCH_HEADERS = 80;
const MAX_SYNC_PER_RUN = 25;

const IMAP_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const SHOPIFY_SENDER_RE = /(@|\.)shopify\.com\b|shopifyemail\.com\b|mailer@shopify\.com/i;
const SHOPIFY_SUBJECT_RE = /new customer message|nowa wiadomo[sś][cć] od klienta|neue kundennachricht|contact form|formularz kontaktowy|kontaktformular|customer message on/i;

export function maskEmailAddress(raw) {
  const s = String(raw || '').trim();
  const at = s.indexOf('@');
  if (at <= 0) return s ? '***' : '';
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  if (local.length <= 2) return local[0] + '***@' + domain;
  return local.slice(0, 2) + '***' + local.slice(-1) + '@' + domain;
}

function cleanLine(v, max = 240) {
  return String(v || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeAppPassword(raw) {
  return String(raw || '').replace(/\s+/g, '').trim();
}

function formatImapDate(dateObj) {
  const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
  const day = String(d.getUTCDate()).padStart(2, '0');
  const mon = IMAP_MONTHS[d.getUTCMonth()] || 'Jan';
  const year = d.getUTCFullYear();
  return `${day}-${mon}-${year}`;
}

function escapeImapQuoted(str) {
  return '"' + String(str || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

/* ==================== Dekodowanie MIME / UTF-8 / Quoted-Printable / Base64 ==================== */

function decodeBytesWithCharset(buf, rawCharset = 'utf-8') {
  const cs = String(rawCharset || 'utf-8').trim().toLowerCase().replace(/^["']|["']$/g, '');
  const map = {
    'utf8': 'utf-8',
    'utf-8': 'utf-8',
    'us-ascii': 'utf-8',
    'ascii': 'utf-8',
    'latin1': 'iso-8859-1',
    'latin2': 'iso-8859-2',
    'iso-8859-2': 'iso-8859-2',
    'iso8859-2': 'iso-8859-2',
    'iso-8859-1': 'iso-8859-1',
    'windows-1250': 'windows-1250',
    'cp1250': 'windows-1250',
    'windows-1252': 'windows-1252',
    'cp1252': 'windows-1252'
  };
  const target = map[cs] || cs || 'utf-8';
  try {
    return new TextDecoder(target, { fatal: false }).decode(buf);
  } catch {
    return buf.toString('utf8');
  }
}

export function decodeQuotedPrintable(input, charset = 'utf-8', isHeaderQ = false) {
  let str = String(input || '');
  if (isHeaderQ) {
    str = str.replace(/_/g, ' ');
  } else {
    str = str.replace(/=\r?\n/g, '');
  }
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '=' && i + 2 < str.length && /^[0-9A-Fa-f]{2}$/.test(str.slice(i + 1, i + 3))) {
      bytes.push(parseInt(str.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = str.charCodeAt(i);
      if (code <= 0xff) {
        bytes.push(code);
      } else {
        const enc = Buffer.from(ch, 'utf8');
        for (const b of enc) bytes.push(b);
      }
    }
  }
  return decodeBytesWithCharset(Buffer.from(bytes), charset);
}

export function decodeBase64Text(input, charset = 'utf-8') {
  const clean = String(input || '').replace(/\s+/g, '');
  if (!clean) return '';
  const buf = Buffer.from(clean, 'base64');
  return decodeBytesWithCharset(buf, charset);
}

export function decodeMimeWords(input) {
  const raw = String(input || '');
  if (!raw.includes('=?')) return raw;
  // Zgodnie z RFC 2047 białe znaki między sąsiednimi zakodowanymi wyrazami są usuwane
  const collapsed = raw.replace(/\?=\s+=\?/g, '?==?');
  return collapsed.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_, charset, enc, text) => {
    try {
      if (enc.toUpperCase() === 'B') return decodeBase64Text(text, charset);
      return decodeQuotedPrintable(text, charset, true);
    } catch {
      return text;
    }
  });
}

function decodeHtmlEntities(html) {
  return String(html || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(parseInt(dec, 10)); } catch { return ''; }
    });
}

function stripHtmlToText(html) {
  let s = String(html || '');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|tr|li|h[1-6]|section|article|blockquote)>/gi, '\n');
  s = s.replace(/<td[^>]*>/gi, ' ');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeHtmlEntities(s);
  return s.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function parseHeaderBlock(rawHeaders) {
  const unfolded = String(rawHeaders || '').replace(/\r\n/g, '\n').replace(/\n[ \t]+/g, ' ');
  const headers = {};
  for (const line of unfolded.split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (!key) continue;
    if (headers[key]) headers[key] += ', ' + val;
    else headers[key] = val;
  }
  return headers;
}

function parseContentTypeParams(ctHeader) {
  const s = String(ctHeader || 'text/plain; charset=utf-8');
  const parts = s.split(';');
  const mime = (parts[0] || 'text/plain').trim().toLowerCase();
  const params = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq <= 0) continue;
    const k = p.slice(0, eq).trim().toLowerCase();
    const v = p.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    params[k] = v;
  }
  return { mime, params };
}

function decodePartBody(rawBody, headers) {
  const { mime, params } = parseContentTypeParams(headers['content-type']);
  const enc = String(headers['content-transfer-encoding'] || '7bit').trim().toLowerCase();
  const charset = params.charset || 'utf-8';

  if (mime.startsWith('multipart/') && params.boundary) {
    const boundary = params.boundary;
    const delim = '--' + boundary;
    const norm = String(rawBody || '').replace(/\r\n/g, '\n');
    const chunks = norm.split(delim);
    let bestPlain = '';
    let bestHtml = '';
    for (let i = 1; i < chunks.length; i++) {
      let chunk = chunks[i];
      if (!chunk || chunk.startsWith('--')) continue;
      chunk = chunk.replace(/^\n/, '');
      const sep = chunk.indexOf('\n\n');
      if (sep < 0) continue;
      const pHeaders = parseHeaderBlock(chunk.slice(0, sep));
      const pBody = chunk.slice(sep + 2).replace(/\n$/, '');
      const res = decodePartBody(pBody, pHeaders);
      if (res.text && !bestPlain) bestPlain = res.text;
      if (res.html && !bestHtml) bestHtml = res.html;
    }
    return {
      text: bestPlain || (bestHtml ? stripHtmlToText(bestHtml) : ''),
      html: bestHtml
    };
  }

  let decoded = '';
  if (enc === 'quoted-printable') {
    decoded = decodeQuotedPrintable(rawBody, charset, false);
  } else if (enc === 'base64') {
    decoded = decodeBase64Text(rawBody, charset);
  } else {
    decoded = decodeBytesWithCharset(Buffer.from(String(rawBody || ''), 'binary'), charset);
  }

  if (mime === 'text/html') {
    return { text: '', html: decoded };
  }
  if (mime.startsWith('text/')) {
    return { text: decoded.replace(/\r\n/g, '\n').trim(), html: '' };
  }
  return { text: '', html: '' };
}

export function parseRawRfc822(rawEmail) {
  const norm = String(rawEmail || '').replace(/\r\n/g, '\n');
  const sep = norm.indexOf('\n\n');
  const headStr = sep >= 0 ? norm.slice(0, sep) : norm;
  const bodyStr = sep >= 0 ? norm.slice(sep + 2) : '';
  const headers = parseHeaderBlock(headStr);
  const decoded = decodePartBody(bodyStr, headers);
  const textBody = (decoded.text || (decoded.html ? stripHtmlToText(decoded.html) : '')).trim();
  return {
    headers,
    from: decodeMimeWords(headers['from'] || ''),
    replyTo: decodeMimeWords(headers['reply-to'] || ''),
    to: decodeMimeWords(headers['to'] || ''),
    subject: decodeMimeWords(headers['subject'] || ''),
    date: headers['date'] || '',
    messageId: cleanLine(headers['message-id'] || '', 260),
    text: textBody,
    html: decoded.html || ''
  };
}

function extractEmailAddress(headerVal) {
  const s = String(headerVal || '').trim();
  const angle = s.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (angle) return angle[1].trim();
  const plain = s.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return plain ? plain[0].trim() : '';
}

function extractDisplayName(headerVal) {
  const s = decodeMimeWords(String(headerVal || '').trim());
  const angle = s.match(/^([^<]+)<[^>]+>/);
  if (angle) return angle[1].replace(/^["']|["']$/g, '').trim();
  return '';
}

/* ==================== Parser wbudowanego formularza kontaktowego Shopify ==================== */

const FIELD_DEFS = [
  { key: 'country', re: /^(?:country\s*code|country|kod\s+kraju|kraj|land)\s*:\s*(.*)$/i },
  { key: 'name', re: /^(?:name|full\s*name|imi[eę]\s+i\s+nazwisko|imi[eę]|nazwa(?:\s+klienta)?|klient|customer|vorname|name\s+und\s+nachname)\s*:\s*(.*)$/i },
  { key: 'email', re: /^(?:e-?mail(?:\s+address)?|adres\s+e-?mail|e-?mail-?adresse)\s*:\s*(.*)$/i },
  { key: 'phone', re: /^(?:phone(?:\s+number)?|telefon|numer\s+telefonu|nr\s+telefonu|tel\.?|telefonnummer)\s*:\s*(.*)$/i },
  { key: 'orderId', re: /^(?:order(?:\s+number|\s+id)?|numer\s+zam[oó]wienia|nr\s+zam[oó]wienia|zam[oó]wienie|bestellnummer)\s*:\s*(.*)$/i },
  { key: 'body', re: /^(?:body|wiadomo[sś][cć]|tre[sś][cć](?:\s+wiadomo[sś]ci)?|komentarz|comment|message|nachricht)\s*:\s*(.*)$/i }
];

function matchFieldLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return null;
  for (const def of FIELD_DEFS) {
    const m = trimmed.match(def.re);
    if (m) return { key: def.key, rest: (m[1] || '').trim() };
  }
  return null;
}

export function isShopifyContactHeaderMatch(headers, { folder = DEFAULT_FOLDER, subjectFilter = '' } = {}) {
  const from = decodeMimeWords(headers?.from || '');
  const subject = decodeMimeWords(headers?.subject || '');
  const filter = String(subjectFilter || '').trim().toLowerCase();

  if (filter) {
    return subject.toLowerCase().includes(filter) || from.toLowerCase().includes(filter);
  }
  if (SHOPIFY_SENDER_RE.test(from)) return true;
  if (SHOPIFY_SUBJECT_RE.test(subject)) return true;
  // Jeśli użytkownik wskazał dedykowaną etykietę/folder (np. "Shopify"), bierzemy maile z tego folderu
  if (String(folder || DEFAULT_FOLDER).trim().toUpperCase() !== 'INBOX') return true;
  return false;
}

export function parseShopifyContactEmail(rawRfc822, opts = {}) {
  const parsed = typeof rawRfc822 === 'string' ? parseRawRfc822(rawRfc822) : rawRfc822;
  const folder = opts.folder || DEFAULT_FOLDER;
  const subjectFilter = opts.subjectFilter || '';

  const headerMatched = isShopifyContactHeaderMatch(
    { from: parsed.from, subject: parsed.subject },
    { folder, subjectFilter }
  );

  const lines = String(parsed.text || '').replace(/\r\n/g, '\n').split('\n');
  const fields = { country: '', name: '', email: '', phone: '', orderId: '', body: '' };
  let activeKey = null;
  let matchedFieldCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const hit = matchFieldLine(rawLine);
    if (hit) {
      matchedFieldCount++;
      activeKey = hit.key;
      if (hit.rest) {
        fields[activeKey] = fields[activeKey] ? (fields[activeKey] + '\n' + hit.rest) : hit.rest;
      }
      continue;
    }
    if (activeKey === 'body') {
      fields.body = fields.body ? (fields.body + '\n' + rawLine) : rawLine;
    } else if (activeKey && !fields[activeKey]) {
      const t = rawLine.trim();
      if (t) {
        fields[activeKey] = t;
      }
    }
  }

  // Usuń typowe stopki Shopify na końcu Body
  let bodyText = String(fields.body || '')
    .replace(/\n--\s*\n[\s\S]*$/m, '')
    .replace(/\nThis email was sent from your online store[\s\S]*$/i, '')
    .replace(/\nTa wiadomo[sś][cć] zosta[łl]a wys[łl]ana z formularza[\s\S]*$/i, '')
    .trim();

  const looksLikeShopifyForm = headerMatched || (matchedFieldCount >= 2 && Boolean(fields.email || fields.body));
  if (!looksLikeShopifyForm) return null;

  const replyToEmail = extractEmailAddress(parsed.replyTo);
  const fromEmail = extractEmailAddress(parsed.from);
  const customerEmail = cleanLine(extractEmailAddress(fields.email) || fields.email || replyToEmail || (SHOPIFY_SENDER_RE.test(fromEmail) ? '' : fromEmail), 140);

  let customerName = cleanLine(fields.name, 120);
  if (!customerName) {
    const replyName = extractDisplayName(parsed.replyTo);
    const fromName = SHOPIFY_SENDER_RE.test(parsed.from) ? '' : extractDisplayName(parsed.from);
    customerName = cleanLine(replyName || fromName || customerEmail || 'Klient Shopify', 120);
  }

  const phone = cleanLine(fields.phone, 40);
  const messageText = (bodyText || String(parsed.text || '').trim()).slice(0, 4000);
  if (!messageText) return null;

  let orderId = cleanLine(fields.orderId, 60);
  if (!orderId) {
    const ordMatch = (parsed.subject + ' ' + messageText).match(/\b((?:ZAM|SHP|ORD)[-\s]?\d{3,8}|#\d{4,7})\b/i);
    if (ordMatch) orderId = ordMatch[1].replace(/\s+/g, '-').toUpperCase();
  }

  const subject = cleanLine(parsed.subject || 'Formularz kontaktowy Shopify', 160);
  const msgIdClean = cleanLine(parsed.messageId || '', 260);
  const uidPart = opts.uid !== undefined && opts.uid !== null ? `uid:${folder}:${opts.uid}` : '';
  const dedupeKey = msgIdClean ? `mid:${msgIdClean.toLowerCase()}` : (uidPart || `hash:${customerEmail}:${messageText.slice(0, 80)}`);

  let receivedAt = new Date().toISOString();
  if (parsed.date) {
    const ts = Date.parse(parsed.date);
    if (Number.isFinite(ts)) receivedAt = new Date(ts).toISOString();
  }

  return {
    dedupeKey,
    messageId: msgIdClean,
    uid: opts.uid ?? null,
    name: customerName,
    email: customerEmail,
    phone,
    orderId,
    subject,
    message: messageText,
    channel: 'Shopify',
    source: 'shopify_gmail_imap',
    receivedAt
  };
}

/* ==================== Minimalny klient IMAP over TLS (czysty Node.js) ==================== */

class SimpleImapClient {
  constructor({ host = DEFAULT_HOST, port = DEFAULT_PORT, timeoutMs = 15000 } = {}) {
    this.host = host;
    this.port = Number(port) || DEFAULT_PORT;
    this.timeoutMs = timeoutMs;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.tagSeq = 0;
    this.waiter = null;
    this.closed = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err, val) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve(val);
      };

      const sock = tls.connect({
        host: this.host,
        port: this.port,
        servername: this.host,
        rejectUnauthorized: true
      });
      this.socket = sock;
      sock.setTimeout(this.timeoutMs);

      sock.on('timeout', () => {
        const err = new Error(`Przekroczono limit czasu połączenia IMAP (${this.host}:${this.port}).`);
        sock.destroy(err);
        this._rejectWaiter(err);
        done(err);
      });

      sock.on('error', (err) => {
        this._rejectWaiter(err);
        done(err);
      });

      sock.on('close', () => {
        this.closed = true;
        if (this.waiter) {
          this._rejectWaiter(new Error('Połączenie IMAP zostało niespodziewanie zamknięte przez serwer.'));
        }
      });

      sock.on('data', (chunk) => {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        this._pump();
      });

      // Czekamy na powitalną linię "* OK ..."
      this.waiter = {
        mode: 'greeting',
        resolve: (line) => done(null, line),
        reject: (err) => done(err)
      };
    });
  }

  _rejectWaiter(err) {
    if (!this.waiter) return;
    const w = this.waiter;
    this.waiter = null;
    w.reject(err);
  }

  _pump() {
    if (!this.waiter) return;
    const w = this.waiter;

    if (w.mode === 'greeting') {
      const nl = this.buffer.indexOf('\r\n');
      if (nl < 0) return;
      const line = this.buffer.slice(0, nl).toString('utf8');
      this.buffer = this.buffer.slice(nl + 2);
      this.waiter = null;
      if (/^\*\s+(OK|PREAUTH)/i.test(line)) w.resolve(line);
      else w.reject(new Error(`Nieoczekiwana odpowiedź serwera IMAP: ${line}`));
      return;
    }

    // Tryb odpowiedzi na komendę z obsługą literałów {N}\r\n<N bajtów>
    while (this.waiter === w) {
      if (w.literalRemaining > 0) {
        if (this.buffer.length < w.literalRemaining) return;
        const litBuf = this.buffer.slice(0, w.literalRemaining);
        this.buffer = this.buffer.slice(w.literalRemaining);
        w.currentLiterals.push(litBuf);
        w.literalRemaining = 0;
        // Po literale ciąg dalszy tej samej odpowiedzi kończy się \r\n (np. ")\r\n")
        continue;
      }

      const nl = this.buffer.indexOf('\r\n');
      if (nl < 0) return;
      const lineBuf = this.buffer.slice(0, nl);
      this.buffer = this.buffer.slice(nl + 2);
      const line = lineBuf.toString('utf8');

      // Sprawdź czy linia kończy się IMAP literalem {1234}
      const litMatch = line.match(/\{(\d+)\}$/);
      if (litMatch) {
        if (!w.pendingHeaderLine) w.pendingHeaderLine = line;
        else w.pendingHeaderLine += '\n' + line;
        w.literalRemaining = Number(litMatch[1]) || 0;
        continue;
      }

      if (w.pendingHeaderLine) {
        w.entries.push({
          line: w.pendingHeaderLine + ' ' + line,
          literals: w.currentLiterals
        });
        w.pendingHeaderLine = '';
        w.currentLiterals = [];
        continue;
      }

      // Sprawdź czy to linia kończąca nasz tag
      if (line.startsWith(w.tag + ' ')) {
        const rest = line.slice(w.tag.length + 1).trim();
        const status = rest.split(/\s+/)[0].toUpperCase();
        this.waiter = null;
        if (status === 'OK') {
          w.resolve({ status, line: rest, lines: w.lines, entries: w.entries });
        } else {
          w.reject(new Error(rest || `Polecenie IMAP odrzucone (${status})`));
        }
        return;
      }

      w.lines.push(line);
    }
  }

  command(cmdStr) {
    if (!this.socket || this.closed) {
      return Promise.reject(new Error('Brak aktywnego połączenia IMAP.'));
    }
    const tag = 'A' + String(++this.tagSeq).padStart(4, '0');
    return new Promise((resolve, reject) => {
      this.waiter = {
        mode: 'command',
        tag,
        lines: [],
        entries: [],
        pendingHeaderLine: '',
        currentLiterals: [],
        literalRemaining: 0,
        resolve,
        reject
      };
      this.socket.write(`${tag} ${cmdStr}\r\n`);
    });
  }

  async login(email, appPassword) {
    try {
      return await this.command(`LOGIN ${escapeImapQuoted(email)} ${escapeImapQuoted(appPassword)}`);
    } catch (err) {
      const msg = String(err?.message || '');
      if (/AUTHENTICATIONFAILED|Invalid credentials|Application-specific password|Web login required/i.test(msg)) {
        throw new Error('Logowanie do Gmaila odrzucone. Upewnij się, że używasz 16-znakowego hasła aplikacji Google (przy włączonej weryfikacji 2-etapowej) oraz włączonego dostępu IMAP w ustawieniach Gmaila.');
      }
      throw err;
    }
  }

  async select(folder = DEFAULT_FOLDER) {
    const res = await this.command(`SELECT ${escapeImapQuoted(folder)}`);
    let exists = 0;
    for (const l of res.lines) {
      const m = l.match(/^\*\s+(\d+)\s+EXISTS/i);
      if (m) exists = Number(m[1]) || 0;
    }
    return { exists, raw: res };
  }

  async uidSearchSince(sinceDate) {
    const res = await this.command(`UID SEARCH SINCE ${formatImapDate(sinceDate)}`);
    const uids = [];
    for (const l of res.lines) {
      const m = l.match(/^\*\s+SEARCH(?:\s+(.*))?$/i);
      if (m && m[1]) {
        for (const tok of m[1].trim().split(/\s+/)) {
          if (/^\d+$/.test(tok)) uids.push(Number(tok));
        }
      }
    }
    return uids;
  }

  async fetchHeadersByUids(uids) {
    if (!uids.length) return [];
    const seq = uids.join(',');
    const res = await this.command(`UID FETCH ${seq} (UID BODY.PEEK[HEADER.FIELDS (FROM REPLY-TO SUBJECT MESSAGE-ID DATE)])`);
    const out = [];
    for (const entry of res.entries) {
      const uidMatch = entry.line.match(/\bUID\s+(\d+)/i);
      const uid = uidMatch ? Number(uidMatch[1]) : null;
      const rawHdr = entry.literals.length ? entry.literals[0].toString('utf8') : '';
      if (uid !== null) {
        out.push({ uid, headers: parseHeaderBlock(rawHdr) });
      }
    }
    return out;
  }

  async fetchFullMessageByUid(uid) {
    const res = await this.command(`UID FETCH ${Number(uid)} (UID BODY.PEEK[])`);
    for (const entry of res.entries) {
      if (entry.literals.length) {
        return entry.literals[0].toString('binary');
      }
    }
    return '';
  }

  async close() {
    if (!this.socket || this.closed) return;
    try {
      await Promise.race([
        this.command('LOGOUT').catch(() => {}),
        new Promise(r => setTimeout(r, 1500))
      ]);
    } catch {}
    try { this.socket.destroy(); } catch {}
    this.closed = true;
  }
}

/* ==================== Przykładowy surowy mail Shopify do symulacji 1-klik ==================== */

export function buildRealisticShopifyRawEmail(opts = {}) {
  const now = new Date();
  const stamp = String(Date.now()).slice(-6);
  const samples = [
    {
      name: 'Karolina Wiśniewska',
      email: 'karolina.wisniewska@sklep-klient.pl',
      phone: '+48 604 318 920',
      orderId: 'ZAM-1001',
      subject: '=?UTF-8?Q?New_customer_message_on_20_gru_2026_-_ZAM-1001?=',
      body: 'Dzień dobry,\n\nchciałam zapytać o status mojego zamówienia ZAM-1001 ze sklepu Shopify oraz kiedy kurier odbierze paczkę. Zależy mi na dostawie przed piątkiem.\n\nPozdrawiam,\nKarolina Wiśniewska'
    },
    {
      name: 'Marek Kowalczyk',
      email: 'm.kowalczyk@biuro-alfa.pl',
      phone: '+48 512 880 415',
      orderId: 'ZAM-24321',
      subject: '=?UTF-8?B?Tm93YSB3aWFkb21vxZvEhyBvZCBrbGllbnRhIChTaG9waWZ5KQ==?=',
      body: 'Dzień dobry, czy dyfuzor zapachowy Vesu jest obecnie dostępny w magazynie (potrzebuję 4 szt.) i czy mogę otrzymać numer przesyłki do ZAM-24321?'
    }
  ];
  const pick = samples[Number(opts.variant || 0) % samples.length];
  const name = opts.name || pick.name;
  const email = opts.email || pick.email;
  const phone = opts.phone || pick.phone;
  const body = opts.body || pick.body;
  const subject = opts.subject || pick.subject;
  const msgId = opts.messageId || `<shopify-contact-sim-${stamp}-${Math.random().toString(36).slice(2, 6)}@shopify.com>`;

  // Kodujemy ciało w quoted-printable UTF-8, żeby symulacja testowała cały tor dekodowania
  const encodeQpUtf8 = (txt) => {
    const buf = Buffer.from(String(txt || ''), 'utf8');
    let out = '';
    for (const b of buf) {
      if (b === 0x0a) out += '\r\n';
      else if (b === 0x0d) continue;
      else if ((b >= 33 && b <= 60) || (b >= 62 && b <= 126) || b === 32 || b === 9) {
        out += String.fromCharCode(b);
      } else {
        out += '=' + b.toString(16).toUpperCase().padStart(2, '0');
      }
    }
    return out;
  };

  const plainBody = [
    'You received a new message from your online store\'s contact form.',
    '',
    'Country Code:',
    'PL',
    '',
    'Name:',
    name,
    '',
    'Email:',
    email,
    '',
    'Phone Number:',
    phone,
    '',
    'Body:',
    body
  ].join('\n');

  return [
    `From: Shopify <mailer@shopify.com>`,
    `Reply-To: ${name} <${email}>`,
    `To: Sklep WMS <obsluga@sklep-wms.pl>`,
    `Subject: ${subject}`,
    `Date: ${now.toUTCString()}`,
    `Message-ID: ${msgId}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: quoted-printable`,
    ``,
    encodeQpUtf8(plainBody)
  ].join('\r\n');
}

/* ==================== Fabryka usługi Shopify Mail Sync ==================== */

export function createShopifyMailService({
  dataDir,
  encryptSecret = (v) => String(v || ''),
  decryptSecret = (v) => String(v || ''),
  onIngestMessage = null,
  imapClientFactory = null
} = {}) {
  const configFile = path.join(dataDir, 'shopify-mail-config.json');
  let syncInProgress = false;
  let bgTimer = null;
  let lastBgRunMs = 0;

  function defaultState() {
    return {
      version: 1,
      host: DEFAULT_HOST,
      port: DEFAULT_PORT,
      email: '',
      encryptedPassword: null,
      folder: DEFAULT_FOLDER,
      subjectFilter: '',
      autoSync: false,
      intervalSec: DEFAULT_INTERVAL_SEC,
      lookbackDays: DEFAULT_LOOKBACK_DAYS,
      importedIds: [],
      stats: {
        totalImported: 0,
        lastSyncImported: 0,
        lastMatchedCount: 0
      },
      lastSyncAt: null,
      lastTestAt: null,
      lastTestSummary: '',
      lastError: ''
    };
  }

  function loadState() {
    try {
      if (fs.existsSync(configFile)) {
        const parsed = JSON.parse(fs.readFileSync(configFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          const def = defaultState();
          return {
            ...def,
            ...parsed,
            stats: { ...def.stats, ...(parsed.stats || {}) },
            importedIds: Array.isArray(parsed.importedIds) ? parsed.importedIds : []
          };
        }
      }
    } catch {}
    return defaultState();
  }

  function saveState(st) {
    fs.mkdirSync(dataDir, { recursive: true });
    const trimmedIds = Array.isArray(st.importedIds) ? st.importedIds.slice(-MAX_IMPORTED_IDS) : [];
    const payload = { ...st, importedIds: trimmedIds };
    const tmp = configFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, configFile);
    return payload;
  }

  function getDecryptedPassword(st) {
    if (!st.encryptedPassword) return '';
    try {
      return String(decryptSecret(st.encryptedPassword) || '');
    } catch {
      return '';
    }
  }

  function getPublicState() {
    const st = loadState();
    const hasPassword = Boolean(st.encryptedPassword && getDecryptedPassword(st));
    return {
      ok: true,
      configured: Boolean(st.email && hasPassword),
      emailMasked: maskEmailAddress(st.email),
      hasEmail: Boolean(st.email),
      hasPassword,
      host: st.host || DEFAULT_HOST,
      port: Number(st.port) || DEFAULT_PORT,
      folder: st.folder || DEFAULT_FOLDER,
      subjectFilter: st.subjectFilter || '',
      autoSync: Boolean(st.autoSync),
      intervalSec: Number(st.intervalSec) || DEFAULT_INTERVAL_SEC,
      lookbackDays: Number(st.lookbackDays) || DEFAULT_LOOKBACK_DAYS,
      stats: {
        totalImported: Number(st.stats?.totalImported) || 0,
        lastSyncImported: Number(st.stats?.lastSyncImported) || 0,
        lastMatchedCount: Number(st.stats?.lastMatchedCount) || 0,
        importedIdsCount: Array.isArray(st.importedIds) ? st.importedIds.length : 0
      },
      lastSyncAt: st.lastSyncAt || null,
      lastTestAt: st.lastTestAt || null,
      lastTestSummary: st.lastTestSummary || '',
      lastError: st.lastError || '',
      syncInProgress
    };
  }

  function updateConfig(patch = {}) {
    const st = loadState();
    if (patch.email !== undefined) {
      const em = cleanLine(patch.email, 160);
      if (em && !em.includes('*')) {
        st.email = em;
      } else if (!em) {
        st.email = '';
      }
    }
    if (patch.clearPassword) {
      st.encryptedPassword = null;
    } else if (patch.appPassword !== undefined || patch.password !== undefined) {
      const rawPw = normalizeAppPassword(patch.appPassword !== undefined ? patch.appPassword : patch.password);
      if (rawPw) {
        st.encryptedPassword = encryptSecret(rawPw);
      }
    }
    if (patch.host !== undefined) {
      const h = cleanLine(patch.host, 120);
      if (h) st.host = h;
    }
    if (patch.port !== undefined) {
      const p = Number(patch.port);
      if (Number.isFinite(p) && p >= 1 && p <= 65535) st.port = Math.round(p);
    }
    if (patch.folder !== undefined) {
      const f = cleanLine(patch.folder, 80) || DEFAULT_FOLDER;
      st.folder = f;
    }
    if (patch.subjectFilter !== undefined) {
      st.subjectFilter = cleanLine(patch.subjectFilter, 120);
    }
    if (patch.autoSync !== undefined) {
      st.autoSync = Boolean(patch.autoSync);
    }
    if (patch.intervalSec !== undefined) {
      const sec = Number(patch.intervalSec);
      if (Number.isFinite(sec)) st.intervalSec = Math.max(15, Math.min(600, Math.round(sec)));
    }
    if (patch.lookbackDays !== undefined) {
      const d = Number(patch.lookbackDays);
      if (Number.isFinite(d)) st.lookbackDays = Math.max(1, Math.min(90, Math.round(d)));
    }
    st.lastError = '';
    saveState(st);
    return getPublicState();
  }

  function resolveCredentials(override = {}) {
    const st = loadState();
    const rawEmail = override.email !== undefined ? cleanLine(override.email, 160) : '';
    const email = (rawEmail && !rawEmail.includes('*')) ? rawEmail : st.email;
    const rawPw = normalizeAppPassword(override.appPassword ?? override.password ?? '');
    const appPassword = rawPw || getDecryptedPassword(st);
    const host = cleanLine(override.host || st.host || DEFAULT_HOST, 120) || DEFAULT_HOST;
    const port = Number(override.port || st.port || DEFAULT_PORT) || DEFAULT_PORT;
    const folder = cleanLine(override.folder || st.folder || DEFAULT_FOLDER, 80) || DEFAULT_FOLDER;
    const subjectFilter = override.subjectFilter !== undefined ? cleanLine(override.subjectFilter, 120) : (st.subjectFilter || '');
    const lookbackDays = Math.max(1, Math.min(90, Number(override.lookbackDays || st.lookbackDays || DEFAULT_LOOKBACK_DAYS) || DEFAULT_LOOKBACK_DAYS));
    return { st, email, appPassword, host, port, folder, subjectFilter, lookbackDays };
  }

  function makeClient({ host, port }) {
    if (typeof imapClientFactory === 'function') {
      return imapClientFactory({ host, port });
    }
    return new SimpleImapClient({ host, port });
  }

  async function testConnection(override = {}) {
    const { st, email, appPassword, host, port, folder, subjectFilter, lookbackDays } = resolveCredentials(override);
    if (!email) {
      throw new Error('Podaj adres Gmail, na który Shopify wysyła wiadomości z formularza kontaktowego.');
    }
    if (!appPassword) {
      throw new Error('Podaj 16-znakowe hasło aplikacji Google (konto Google → Bezpieczeństwo → Hasła do aplikacji).');
    }

    const client = makeClient({ host, port });
    try {
      await client.connect();
      await client.login(email, appPassword);
      const sel = await client.select(folder);
      const since = new Date(Date.now() - lookbackDays * 86400000);
      const uids = await client.uidSearchSince(since);
      const recentUids = uids.slice(-MAX_FETCH_HEADERS);
      const hdrList = await client.fetchHeadersByUids(recentUids);
      const matched = hdrList.filter(item => isShopifyContactHeaderMatch(item.headers, { folder, subjectFilter }));

      const nowIso = new Date().toISOString();
      const summary = `Połączono z ${folder} (${sel.exists} wiadomości ogółem, ${matched.length} pasujących z Shopify w ostatnich ${lookbackDays} dniach).`;
      st.lastTestAt = nowIso;
      st.lastTestSummary = summary;
      st.lastError = '';
      st.stats.lastMatchedCount = matched.length;
      saveState(st);

      return {
        ok: true,
        folder,
        mailboxTotal: sel.exists,
        recentScanned: hdrList.length,
        matchedCount: matched.length,
        lookbackDays,
        summary,
        state: getPublicState()
      };
    } catch (err) {
      const msg = err?.message || 'Nie udało się połączyć z serwerem IMAP Gmail.';
      st.lastError = msg;
      saveState(st);
      throw new Error(msg);
    } finally {
      await client.close().catch(() => {});
    }
  }

  async function ingestParsedContact(parsedItem, st) {
    if (!parsedItem) return { imported: false, duplicate: false };
    const known = new Set(st.importedIds || []);
    const altUidKey = parsedItem.uid !== null && parsedItem.uid !== undefined
      ? `uid:${st.folder || DEFAULT_FOLDER}:${parsedItem.uid}`
      : '';

    if (known.has(parsedItem.dedupeKey) || (altUidKey && known.has(altUidKey))) {
      return { imported: false, duplicate: true };
    }

    if (typeof onIngestMessage !== 'function') {
      throw new Error('Brak funkcji onIngestMessage w usłudze Shopify Mail.');
    }

    const res = await onIngestMessage({
      name: parsedItem.name,
      email: parsedItem.email,
      phone: parsedItem.phone,
      orderId: parsedItem.orderId,
      subject: parsedItem.subject,
      message: parsedItem.message,
      channel: 'Shopify',
      source: parsedItem.source || 'shopify_gmail_imap',
      externalId: parsedItem.dedupeKey
    });

    st.importedIds.push(parsedItem.dedupeKey);
    if (altUidKey && altUidKey !== parsedItem.dedupeKey) {
      st.importedIds.push(altUidKey);
    }
    st.stats.totalImported = (Number(st.stats.totalImported) || 0) + 1;
    return { imported: true, duplicate: false, ingest: res };
  }

  async function syncNow(override = {}) {
    if (syncInProgress) {
      return { ok: true, skipped: true, reason: 'Synchronizacja już trwa.', importedCount: 0, state: getPublicState() };
    }
    const { st, email, appPassword, host, port, folder, subjectFilter, lookbackDays } = resolveCredentials(override);
    if (!email || !appPassword) {
      const errMsg = 'Skonfiguruj adres Gmail i 16-znakowe hasło aplikacji przed synchronizacją.';
      if (!override.silent) {
        st.lastError = errMsg;
        saveState(st);
      }
      throw new Error(errMsg);
    }

    syncInProgress = true;
    const client = makeClient({ host, port });
    try {
      await client.connect();
      await client.login(email, appPassword);
      await client.select(folder);

      const since = new Date(Date.now() - lookbackDays * 86400000);
      const uids = await client.uidSearchSince(since);
      const recentUids = uids.slice(-MAX_FETCH_HEADERS);
      const hdrList = await client.fetchHeadersByUids(recentUids);

      const known = new Set(st.importedIds || []);
      const candidates = hdrList.filter(item => {
        if (!isShopifyContactHeaderMatch(item.headers, { folder, subjectFilter })) return false;
        const mid = cleanLine(item.headers['message-id'] || '', 260).toLowerCase();
        if (mid && known.has(`mid:${mid}`)) return false;
        if (known.has(`uid:${folder}:${item.uid}`)) return false;
        return true;
      }).slice(-MAX_SYNC_PER_RUN);

      const importedThreads = [];
      let duplicateCount = 0;

      for (const cand of candidates) {
        const raw = await client.fetchFullMessageByUid(cand.uid);
        if (!raw) continue;
        const parsedItem = parseShopifyContactEmail(raw, {
          uid: cand.uid,
          folder,
          subjectFilter
        });
        if (!parsedItem) continue;
        const out = await ingestParsedContact(parsedItem, st);
        if (out.imported) {
          importedThreads.push({
            threadId: out.ingest?.thread?.id || '',
            cust: parsedItem.name,
            email: parsedItem.email,
            subject: parsedItem.subject,
            automationStatus: out.ingest?.automation?.status || null
          });
        } else if (out.duplicate) {
          duplicateCount++;
        }
      }

      const nowIso = new Date().toISOString();
      st.lastSyncAt = nowIso;
      st.lastError = '';
      st.stats.lastSyncImported = importedThreads.length;
      st.stats.lastMatchedCount = hdrList.filter(item => isShopifyContactHeaderMatch(item.headers, { folder, subjectFilter })).length;
      saveState(st);

      return {
        ok: true,
        scannedCount: hdrList.length,
        matchedCount: st.stats.lastMatchedCount,
        importedCount: importedThreads.length,
        duplicateCount,
        imported: importedThreads,
        state: getPublicState()
      };
    } catch (err) {
      const msg = err?.message || 'Błąd synchronizacji skrzynki Gmail (Shopify).';
      st.lastError = msg;
      saveState(st);
      throw new Error(msg);
    } finally {
      syncInProgress = false;
      await client.close().catch(() => {});
    }
  }

  async function simulateIncoming(opts = {}) {
    const st = loadState();
    const rawEmail = opts.rawEmail || buildRealisticShopifyRawEmail(opts);
    const parsedItem = parseShopifyContactEmail(rawEmail, {
      folder: st.folder || DEFAULT_FOLDER,
      subjectFilter: ''
    });
    if (!parsedItem) {
      throw new Error('Symulowany mail nie został rozpoznany przez parser formularza Shopify.');
    }
    parsedItem.source = 'shopify_mail_sim';
    const out = await ingestParsedContact(parsedItem, st);
    st.lastSyncAt = new Date().toISOString();
    st.stats.lastSyncImported = out.imported ? 1 : 0;
    saveState(st);
    return {
      ok: true,
      simulated: true,
      duplicate: Boolean(out.duplicate),
      parsed: parsedItem,
      ...(out.ingest || {}),
      state: getPublicState()
    };
  }

  function startBackgroundSync() {
    if (bgTimer) return bgTimer;
    bgTimer = setInterval(() => {
      try {
        const st = loadState();
        if (!st.autoSync || !st.email || !st.encryptedPassword || syncInProgress) return;
        const intervalMs = Math.max(15, Number(st.intervalSec) || DEFAULT_INTERVAL_SEC) * 1000;
        if (Date.now() - lastBgRunMs < intervalMs) return;
        lastBgRunMs = Date.now();
        syncNow({ silent: true }).catch(() => {});
      } catch {}
    }, 5000);
    bgTimer.unref?.();
    return bgTimer;
  }

  function stopBackgroundSync() {
    if (bgTimer) {
      clearInterval(bgTimer);
      bgTimer = null;
    }
  }

  return {
    getPublicState,
    updateConfig,
    testConnection,
    syncNow,
    simulateIncoming,
    startBackgroundSync,
    stopBackgroundSync
  };
}
