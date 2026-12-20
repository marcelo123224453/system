// Dostęp z telefonu w tej samej sieci Wi-Fi: TYLKO apka pracownika i wymiana danych, na kod.
// Panel szefa zostaje dostępny wyłącznie na tym komputerze.
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import crypto from 'node:crypto';
const PORT = Number(process.env.PHONE_PORT || 4174), WMS = Number(process.env.PORT || 4173);
const FILE = new URL('./wms-phone-code.txt', import.meta.url);
if (!fs.existsSync(FILE)) fs.writeFileSync(FILE, crypto.randomBytes(9).toString('base64url'));
const CODE = fs.readFileSync(FILE, 'utf8').trim();

function forward(res, method, path, body, headers = {}) {
  const r = http.request({ host: '127.0.0.1', port: WMS, method, path, headers: body ? { 'Content-Type': 'application/json' } : {} }, up => {
    res.writeHead(up.statusCode, { 'Content-Type': up.headers['content-type'] || 'text/plain', 'Cache-Control': 'no-store', ...headers });
    up.pipe(res);
  });
  r.on('error', () => { res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('System WMS jest wyłączony. Uruchom START_WMS.bat na komputerze.'); });
  r.end(body);
}
const deny = (res, n) => { res.writeHead(n); res.end(); };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const linked = u.searchParams.get('kod') === CODE;
  if (!linked && !(req.headers.cookie || '').split('; ').includes('wms=' + CODE)) return deny(res, 403);
  if (req.method === 'GET' && u.pathname === '/pracownik')
    return forward(res, 'GET', '/pracownik', null, linked ? { 'Set-Cookie': `wms=${CODE}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict` } : {});
  if (req.method === 'GET' && u.pathname === '/api/wms/shared') {
    const photo = u.searchParams.get('photo');
    return forward(res, 'GET', '/api/wms/shared?since=1e9' + (photo ? '&photo=' + encodeURIComponent(photo) : ''));
  }
  // Zdjęcia towarów i czytnik kodów.
  if (req.method === 'GET' && (/^\/products\/[\w-]+\.(jpg|png|webp)$/.test(u.pathname) || /^\/phone-(zxing|decoder)\.js$/.test(u.pathname))) return forward(res, 'GET', u.pathname);
  if (req.method === 'GET' && /^\/api\/products\/image\/[\w.-]+$/.test(u.pathname)) return forward(res, 'GET', u.pathname);
  if (req.method !== 'POST' || !['/api/wms/shared', '/api/ai/chat'].includes(u.pathname)) return deny(res, 404);
  // Strona z innego adresu nie może wysyłać w imieniu telefonu.
  if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return deny(res, 403);
  let raw = '';
  req.on('data', c => { raw += c; if (raw.length > 600000) req.destroy(); });
  req.on('end', () => {
    try {
      const b = JSON.parse(raw);
      // Telefon może tylko dopisać zdarzenie, nie nadpisać stanu magazynu.
      const out = u.pathname !== '/api/wms/shared' ? b : b.login ? { login: b.login } : b.claim ? { claim: String(b.claim), who: b.who } : { event: b.event };
      forward(res, 'POST', u.pathname, JSON.stringify(out));
    } catch { deny(res, 400); }
  });
}).listen(PORT, '0.0.0.0', () => {
  console.log('\nNa iPhonie (to samo Wi-Fi) otwórz w Safari:\n');
  for (const [name, list] of Object.entries(os.networkInterfaces()))
    for (const a of list) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254'))
      console.log(`   http://${a.address}:${PORT}/pracownik?kod=${CODE}   (${name})`);
  console.log('\nPotem: Udostępnij > Do ekranu początkowego. Nie zamykaj tego okna.');
});
