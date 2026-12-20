/* ============================================================================
 * Magazyn WMS — Konektory sklepów e-commerce i marketplace (v2.10.1)
 * Zero zewnętrznych zależności npm (czysty Node.js: crypto, fetch, URL).
 * Obsługuje:
 *  - Shopify, WooCommerce, Allegro, Temu, AliExpress, eBay
 *  - Amazon, eMAG, PrestaShop, Shoper, Zalando, Erli, Własny sklep (REST JSON / BaseLinker)
 *  - Tryb na żywo (API / OAuth: odczyt, publikacja i aktualizacja ofert) oraz Tryb testowy (podgląd 1 klikiem)
 * ============================================================================ */

import crypto from 'node:crypto';

const DEFAULT_TIMEOUT_MS = 14000;
const WMS_CATEGORIES = ['Dom', 'Biuro', 'Sport', 'Elektronika', 'Kosmetyki'];
const WMS_CARRIERS = ['InPost', 'DHL', 'DPD', 'UPS'];

/* ==================== Katalog obsługiwanych platform ==================== */

export const STORE_CATALOG = [
  {
    id: 'shopify',
    name: 'Shopify',
    featured: true,
    category: 'sklep',
    supportsOAuth: true,
    badgeColor: '#95bf47',
    shortDesc: 'Sklep Shopify — nowy Dev Dashboard (ID klienta + Klucz tajny) lub starszy token shpat_.',
    helpSteps: [
      'W Shopify Dev Dashboard otwórz Wersje i dodaj zakresy read_products, read_orders, read_inventory, write_products, write_inventory, read_locations. Wydaj wersję i zatwierdź zmianę w sklepie.',
      'Zainstaluj wydaną wersję aplikacji na swoim sklepie Shopify (sklep i aplikacja muszą być w tej samej organizacji Shopify).',
      'W Dev Dashboard otwórz Ustawienia -> Poświadczenia, skopiuj „ID klienta” oraz „Klucz tajny klienta” (zaczyna się od shpss_...) i wklej w pola poniżej.',
      'Domena sklepu to adres *.myshopify.com (np. twoj-sklep.myshopify.com). System sam pobierze i odświeży token Admin API co 24 godziny — pole tokena na dole zostaw puste.'
    ],
    fields: [
      { key: 'shopDomain', label: 'Domena sklepu Shopify', type: 'text', required: true, placeholder: 'twoj-sklep.myshopify.com' },
      { key: 'clientId', label: 'ID klienta (Client ID)', type: 'text', required: false, placeholder: 'ID klienta z Shopify Dev Dashboard' },
      { key: 'clientSecret', label: 'Klucz tajny klienta (Client Secret)', type: 'password', secret: true, required: false, placeholder: 'shpss_xxxxxxxxxxxxxxxx' },
      { key: 'accessToken', label: 'Admin API Access Token (opcjonalnie — starsze aplikacje)', type: 'password', secret: true, required: false, placeholder: 'shpat_... (zostaw puste przy ID klienta + Kluczu tajnym)' },
      { key: 'locationId', label: 'ID lokalizacji / magazynu Shopify (opcjonalnie)', type: 'text', required: false, placeholder: 'np. 655441491 (gdy sklep ma wiele magazynów — listę pokaże Test połączenia)' }
    ]
  },
  {
    id: 'woocommerce',
    name: 'WooCommerce',
    featured: true,
    category: 'sklep',
    supportsOAuth: false,
    badgeColor: '#7f54b3',
    shortDesc: 'Sklep WordPress / WooCommerce — REST API v3 (Consumer Key & Secret).',
    helpSteps: [
      'W panelu WordPress wejdź w WooCommerce -> Ustawienia -> Zaawansowane -> REST API.',
      'Kliknij „Dodaj klucz”, wpisz opis „Magazyn WMS” i ustaw uprawnienia na „Odczyt/Zapis” (Read/Write), aby możliwa była synchronizacja oraz publikacja i edycja produktów.',
      'Skopiuj wygenerowany Consumer Key (ck_...) oraz Consumer Secret (cs_...) wraz z adresem sklepu.'
    ],
    fields: [
      { key: 'storeUrl', label: 'Adres sklepu (URL)', type: 'text', required: true, placeholder: 'https://twojsklep.pl' },
      { key: 'consumerKey', label: 'Consumer Key', type: 'password', secret: true, required: true, placeholder: 'ck_xxxxxxxxxxxxxxxx' },
      { key: 'consumerSecret', label: 'Consumer Secret', type: 'password', secret: true, required: true, placeholder: 'cs_xxxxxxxxxxxxxxxx' }
    ]
  },
  {
    id: 'allegro',
    name: 'Allegro',
    featured: true,
    category: 'marketplace',
    supportsOAuth: true,
    badgeColor: '#ff5a00',
    shortDesc: 'Marketplace Allegro — OAuth 2.0 (Produkcja / Sandbox) lub Access Token.',
    helpSteps: [
      'Wejdź na apps.developer.allegro.pl (lub Sandbox: apps.developer.allegro.pl.allegrosandbox.pl) i zarejestruj aplikację z uprawnieniami odczytu zamówień oraz wystawiania i edycji ofert (allegro:api:sale:offers:read, allegro:api:sale:offers:write, allegro:api:orders:read).',
      'Jako adres przekierowania (Redirect URI) wpisz: http://127.0.0.1:4173/ustawienia/sklep-callback.',
      'Skopiuj Client ID i Client Secret, zapisz sklep i kliknij „Autoryzuj OAuth”, albo wklej gotowy Access Token.'
    ],
    fields: [
      { key: 'environment', label: 'Środowisko', type: 'select', required: true, defaultValue: 'production', options: [['production', 'Produkcja (allegro.pl)'], ['sandbox', 'Sandbox (testowe Allegro)']] },
      { key: 'clientId', label: 'Client ID', type: 'text', required: false, placeholder: 'Client ID z panelu Allegro Developer' },
      { key: 'clientSecret', label: 'Client Secret', type: 'password', secret: true, required: false, placeholder: 'Client Secret' },
      { key: 'accessToken', label: 'Access Token (opcjonalnie zamiast OAuth)', type: 'password', secret: true, required: false, placeholder: 'eyJhbGciOi...' },
      { key: 'refreshToken', label: 'Refresh Token (uzupełniany przez OAuth)', type: 'password', secret: true, required: false, placeholder: 'Opcjonalny token odświeżania' }
    ]
  },
  {
    id: 'temu',
    name: 'Temu',
    featured: true,
    category: 'marketplace',
    supportsOAuth: false,
    badgeColor: '#fb7701',
    shortDesc: 'Temu Open Platform — podpisywanie zapytań MD5 (region EU / US / Global).',
    helpSteps: [
      'Zaloguj się do Temu Seller Center -> Partner / Open Platform i utwórz aplikację sprzedawcy.',
      'Wybierz właściwy region (dla Polski i UE wybierz EU).',
      'Skopiuj App Key, App Secret oraz Access Token przypisany do Twojego sklepu.'
    ],
    fields: [
      { key: 'region', label: 'Region API', type: 'select', required: true, defaultValue: 'EU', options: [['EU', 'Europa (EU)'], ['US', 'USA (US)'], ['Global', 'Global']] },
      { key: 'appKey', label: 'App Key', type: 'text', required: true, placeholder: 'App Key z Temu Open Platform' },
      { key: 'appSecret', label: 'App Secret', type: 'password', secret: true, required: true, placeholder: 'App Secret' },
      { key: 'accessToken', label: 'Access Token', type: 'password', secret: true, required: true, placeholder: 'Access Token sklepu' }
    ]
  },
  {
    id: 'aliexpress',
    name: 'AliExpress',
    featured: true,
    category: 'marketplace',
    supportsOAuth: false,
    badgeColor: '#e43225',
    shortDesc: 'AliExpress Open Platform — podpisywane zapytania API (produkty i zamówienia).',
    helpSteps: [
      'Zarejestruj aplikację w portalu openservice.aliexpress.com (AliExpress Open Platform).',
      'Autoryzuj konto sprzedawcy, aby uzyskać token sesji (Access Token).',
      'Wklej App Key, App Secret oraz Access Token poniżej.'
    ],
    fields: [
      { key: 'appKey', label: 'App Key', type: 'text', required: true, placeholder: 'np. 502918...' },
      { key: 'appSecret', label: 'App Secret', type: 'password', secret: true, required: true, placeholder: 'App Secret' },
      { key: 'accessToken', label: 'Access Token (Session)', type: 'password', secret: true, required: true, placeholder: '50000800...' }
    ]
  },
  {
    id: 'ebay',
    name: 'eBay',
    featured: true,
    category: 'marketplace',
    supportsOAuth: true,
    badgeColor: '#0064d2',
    shortDesc: 'eBay Fulfillment & Inventory API — OAuth 2.0 / User Access Token.',
    helpSteps: [
      'Zaloguj się do developer.ebay.com -> Application Keys i utwórz klucz (Produkcja lub Sandbox).',
      'Wygeneruj User Access Token (OAuth) z uprawnieniami sell.inventory.readonly oraz sell.fulfillment.readonly.',
      'Wybierz rynek (np. EBAY_PL lub EBAY_DE) i wklej token poniżej.'
    ],
    fields: [
      { key: 'environment', label: 'Środowisko', type: 'select', required: true, defaultValue: 'production', options: [['production', 'Produkcja (api.ebay.com)'], ['sandbox', 'Sandbox (api.sandbox.ebay.com)']] },
      { key: 'marketplaceId', label: 'Rynek (Marketplace ID)', type: 'select', required: true, defaultValue: 'EBAY_PL', options: [['EBAY_PL', 'Polska (EBAY_PL)'], ['EBAY_DE', 'Niemcy (EBAY_DE)'], ['EBAY_US', 'USA (EBAY_US)'], ['EBAY_GB', 'Wielka Brytania (EBAY_GB)']] },
      { key: 'accessToken', label: 'User Access Token', type: 'password', secret: true, required: false, placeholder: 'v^1.1#i^1#...' },
      { key: 'clientId', label: 'App ID / Client ID (opcjonalnie dla OAuth)', type: 'text', required: false, placeholder: 'Opcjonalnie dla OAuth' },
      { key: 'clientSecret', label: 'Cert ID / Client Secret (opcjonalnie)', type: 'password', secret: true, required: false, placeholder: 'Opcjonalnie dla OAuth' }
    ]
  },
  {
    id: 'amazon',
    name: 'Amazon',
    featured: false,
    category: 'marketplace',
    supportsOAuth: false,
    badgeColor: '#ff9900',
    shortDesc: 'Amazon Selling Partner API (SP-API) — region EU / NA, LWA token.',
    helpSteps: [
      'W Seller Central -> Aplikacje i usługi -> Twórz aplikacje zarejestruj aplikację SP-API.',
      'Skopiuj LWA Access Token (lub Refresh Token + Client ID/Secret) i wybierz rynek (np. Polska A1C3SOZRARQ6R3).'
    ],
    fields: [
      { key: 'region', label: 'Region SP-API', type: 'select', required: true, defaultValue: 'EU', options: [['EU', 'Europa (EU)'], ['NA', 'Ameryka Płn. (NA)']] },
      { key: 'marketplaceId', label: 'Marketplace ID', type: 'select', required: true, defaultValue: 'A1C3SOZRARQ6R3', options: [['A1C3SOZRARQ6R3', 'Amazon Polska (A1C3SOZRARQ6R3)'], ['A1PA6795UKMFR9', 'Amazon Niemcy (A1PA6795UKMFR9)'], ['ATVPDKIKX0DER', 'Amazon USA (ATVPDKIKX0DER)']] },
      { key: 'accessToken', label: 'LWA Access Token', type: 'password', secret: true, required: false, placeholder: 'Atza|IwEB...' },
      { key: 'refreshToken', label: 'LWA Refresh Token (opcjonalnie)', type: 'password', secret: true, required: false, placeholder: 'Atzr|IwEB...' },
      { key: 'clientId', label: 'LWA Client ID (do odświeżania)', type: 'text', required: false, placeholder: 'amzn1.application-oa2-client...' },
      { key: 'clientSecret', label: 'LWA Client Secret', type: 'password', secret: true, required: false, placeholder: 'amzn1.oa2-cs...' }
    ]
  },
  {
    id: 'emag',
    name: 'eMAG',
    featured: false,
    category: 'marketplace',
    supportsOAuth: false,
    badgeColor: '#005eb8',
    shortDesc: 'eMAG Marketplace API v3 (PL / RO / BG / HU) — Basic Auth.',
    helpSteps: [
      'W panelu eMAG Marketplace wejdź w Konto -> Profil -> Dane techniczne API.',
      'Dodaj swój adres IP do listy dozwolonych i skopiuj login (Username) oraz hasło API.'
    ],
    fields: [
      { key: 'country', label: 'Kraj eMAG', type: 'select', required: true, defaultValue: 'PL', options: [['PL', 'Polska (emag.pl)'], ['RO', 'Rumunia (emag.ro)'], ['BG', 'Bułgaria (emag.bg)'], ['HU', 'Węgry (emag.hu)']] },
      { key: 'username', label: 'Nazwa użytkownika API', type: 'text', required: true, placeholder: 'np. sklep@firma.pl' },
      { key: 'apiPassword', label: 'Hasło API', type: 'password', secret: true, required: true, placeholder: 'Hasło API eMAG' }
    ]
  },
  {
    id: 'prestashop',
    name: 'PrestaShop',
    featured: false,
    category: 'sklep',
    supportsOAuth: false,
    badgeColor: '#df0067',
    shortDesc: 'PrestaShop Webservice API (JSON) — klucz API sklepu.',
    helpSteps: [
      'W panelu PrestaShop wejdź w Zaawansowane -> Webservice i włącz obsługę Webservice.',
      'Dodaj nowy klucz API z uprawnieniami GET (tylko odczyt) dla zasobów products i orders.'
    ],
    fields: [
      { key: 'storeUrl', label: 'Adres sklepu (URL)', type: 'text', required: true, placeholder: 'https://sklep-presta.pl' },
      { key: 'apiKey', label: 'Webservice API Key', type: 'password', secret: true, required: true, placeholder: '32-znakowy klucz API PrestaShop' }
    ]
  },
  {
    id: 'shoper',
    name: 'Shoper',
    featured: false,
    category: 'sklep',
    supportsOAuth: false,
    badgeColor: '#1b64f2',
    shortDesc: 'Shoper REST API (/webapi/rest) — Bearer Access Token.',
    helpSteps: [
      'W panelu Shoper utwórz konto administratora API lub aplikację w App Store.',
      'Wygeneruj Bearer Access Token przez /webapi/rest/auth i wklej poniżej wraz z adresem sklepu.'
    ],
    fields: [
      { key: 'storeUrl', label: 'Adres sklepu Shoper', type: 'text', required: true, placeholder: 'https://twojsklep.shoper.pl' },
      { key: 'accessToken', label: 'Bearer Access Token', type: 'password', secret: true, required: true, placeholder: 'Token dostępu Shoper REST' }
    ]
  },
  {
    id: 'zalando',
    name: 'Zalando',
    featured: false,
    category: 'marketplace',
    supportsOAuth: false,
    badgeColor: '#ff6900',
    shortDesc: 'Zalando Partner API (zDirect) — Merchant ID + Bearer Token.',
    helpSteps: [
      'W panelu Zalando zDirect wygeneruj klucz dostępu (Access Token) oraz sprawdź swój Merchant ID.',
      'Wpisz dane poniżej — system pobierze listę produktów i zamówień w trybie tylko do odczytu.'
    ],
    fields: [
      { key: 'merchantId', label: 'Merchant ID', type: 'text', required: true, placeholder: 'np. 12345678-aaaa-bbbb-cccc-1234567890ab' },
      { key: 'accessToken', label: 'Bearer Access Token', type: 'password', secret: true, required: true, placeholder: 'Token API Zalando' },
      { key: 'apiBaseUrl', label: 'Bazowy URL API (opcjonalnie)', type: 'text', required: false, placeholder: 'https://api.merchants.zalando.com' }
    ]
  },
  {
    id: 'erli',
    name: 'Erli',
    featured: false,
    category: 'marketplace',
    supportsOAuth: false,
    badgeColor: '#00a650',
    shortDesc: 'Erli.pl Shop API — klucz API sprzedawcy.',
    helpSteps: [
      'W panelu sprzedawcy Erli.pl przejdź do Ustawienia sklepu -> Integracje -> Klucze API.',
      'Wygeneruj nowy klucz API i wklej go poniżej.'
    ],
    fields: [
      { key: 'apiKey', label: 'Klucz API Erli', type: 'password', secret: true, required: true, placeholder: 'Klucz API z panelu Erli' },
      { key: 'apiBaseUrl', label: 'Bazowy URL API (opcjonalnie)', type: 'text', required: false, placeholder: 'https://erli.pl/svc/shop-api' }
    ]
  },
  {
    id: 'custom',
    name: 'Własny sklep (REST / BaseLinker)',
    featured: false,
    category: 'custom',
    supportsOAuth: false,
    badgeColor: '#475569',
    shortDesc: 'Dowolny sklep przez endpoint JSON (produkty/zamówienia) lub BaseLinker X-BLToken.',
    helpSteps: [
      'Podaj adres URL zwracający listę produktów (JSON) oraz adres URL zwracający zamówienia (JSON).',
      'Jeśli endpoint wymaga autoryzacji, wpisz nazwę nagłówka (np. Authorization lub X-Token) i jego wartość.',
      'Dla BaseLinker możesz wpisać adres https://api.baselinker.com/connector.php oraz nagłówek X-BLToken.'
    ],
    fields: [
      { key: 'productsUrl', label: 'URL endpointu produktów (JSON)', type: 'text', required: true, placeholder: 'https://twoj-sklep.pl/api/products' },
      { key: 'ordersUrl', label: 'URL endpointu zamówień (JSON)', type: 'text', required: false, placeholder: 'https://twoj-sklep.pl/api/orders' },
      { key: 'authHeaderName', label: 'Nazwa nagłówka autoryzacji (opcjonalnie)', type: 'text', required: false, placeholder: 'Authorization lub X-Token' },
      { key: 'authHeaderValue', label: 'Wartość nagłówka / token (opcjonalnie)', type: 'password', secret: true, required: false, placeholder: 'Bearer ... lub klucz API' }
    ]
  }
];

export function getPlatformMeta(platformId) {
  return STORE_CATALOG.find(p => p.id === platformId) || null;
}

export function getSecretFieldKeys(platformId) {
  const meta = getPlatformMeta(platformId);
  if (!meta) return ['accessToken', 'refreshToken', 'apiKey', 'apiPassword', 'clientSecret', 'consumerKey', 'consumerSecret', 'appSecret', 'authHeaderValue'];
  return meta.fields.filter(f => f.secret).map(f => f.key);
}

/* ==================== Pomocniki HTTP i normalizacji ==================== */

function cleanBaseUrl(raw, fallbackProtocol = 'https://') {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = fallbackProtocol + s;
  return s.replace(/\/+$/, '');
}

async function fetchJson(url, { method = 'GET', headers = {}, body = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const opts = {
      method,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MagazynWMS/2.10.1 (+local-server)',
        ...headers
      },
      signal: ctrl.signal
    };
    if (body !== null && body !== undefined) {
      if (typeof body === 'string' || Buffer.isBuffer(body) || body instanceof Uint8Array) {
        opts.body = body;
      } else {
        opts.body = JSON.stringify(body);
      }
      if (!opts.headers['Content-Type'] && !opts.headers['content-type']) {
        opts.headers['Content-Type'] = 'application/json';
      }
    }
    const resp = await fetch(url, opts);
    const ms = Date.now() - t0;
    const text = await resp.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (!resp.ok) {
      const apiMsg = json?.errors?.[0]?.userMessage
        || json?.errors?.[0]?.message
        || (typeof json?.errors === 'string' ? json.errors : '')
        || json?.error_description
        || json?.error?.message
        || json?.message
        || json?.errorMsg
        || json?.error
        || text.slice(0, 220);
      const err = new Error(humanHttpError(resp.status, apiMsg));
      err.status = resp.status;
      err.ms = ms;
      err.rawBody = json || text.slice(0, 300);
      throw err;
    }
    return { data: json, text, status: resp.status, ms };
  } catch (err) {
    if (err.name === 'AbortError') {
      const e = new Error(`Przekroczono czas oczekiwania na serwer sklepu (${Math.round(timeoutMs / 1000)} s). Sprawdź adres URL i połączenie z internetem.`);
      e.status = 504;
      throw e;
    }
    if (!err.status) {
      const e = new Error(`Nie udało się połączyć ze sklepem: ${err.message}`);
      e.status = 502;
      throw e;
    }
    throw err;
  } finally {
    clearTimeout(tm);
  }
}

function humanHttpError(status, detail) {
  const stripped = String(detail || '').trim().startsWith('<')
    ? String(detail || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ')
    : String(detail || '');
  const cleanDetail = stripped.replace(/\s+/g, ' ').trim().slice(0, 200);
  const suffix = cleanDetail ? ` (${cleanDetail})` : '';
  if (status === 401) return `Błąd autoryzacji (401): nieprawidłowy token lub klucz API${suffix}`;
  if (status === 403) return `Brak uprawnień (403): sprawdź zakres uprawnień (read_products / read_orders) dla klucza API${suffix}`;
  if (status === 404) return `Nie znaleziono endpointu API (404): sprawdź poprawność adresu sklepu${suffix}`;
  if (status === 429) return `Zbyt wiele zapytań (429): platforma chwilowo ograniczyła ruch API, spróbuj za chwilę${suffix}`;
  if (status >= 500) return `Błąd serwera platformy (${status})${suffix}`;
  return `Błąd API (${status})${suffix}`;
}

function mapCategory(rawCat, name = '') {
  const s = `${rawCat || ''} ${name || ''}`.toLowerCase();
  if (/elektron|kabel|usb|słuchaw|sluchaw|ładowar|ladowar|power|głośn|glosn|smart|phone|watch|laptop|mysz|klawiat|led|audio|kamera/.test(s)) return 'Elektronika';
  if (/kosmet|krem|serum|balsam|maska|szampon|perfum|uroda|beauty|skin|hair/.test(s)) return 'Kosmetyki';
  if (/sport|joga|yoga|fit|rower|butelk|bidon|hantle|opask|skakank|rolk|trening|bieg/.test(s)) return 'Sport';
  if (/biur|notat|długop|dlugop|organizer|segreg|papier|druk|tusz|kalendarz|zeszyt/.test(s)) return 'Biuro';
  if (WMS_CATEGORIES.includes(rawCat)) return rawCat;
  return 'Dom';
}

function mapCarrier(rawCarrier) {
  const s = String(rawCarrier || '').toLowerCase();
  if (/inpost|paczkomat|locker/.test(s)) return 'InPost';
  if (/dhl/.test(s)) return 'DHL';
  if (/dpd/.test(s)) return 'DPD';
  if (/ups/.test(s)) return 'UPS';
  return 'InPost';
}

function mapOrderStatus(rawStatus) {
  const s = String(rawStatus || '').toLowerCase();
  if (/sent|shipped|fulfilled|completed|delivered|done|dispatched|wyslan|zrealizow/.test(s)) return 'sent';
  if (/pack|processing|in_progress|ready_for_processing|preparing|trakcie|pakow/.test(s)) return 'pack';
  return 'new';
}

function mapPayment(rawPay) {
  const s = String(rawPay || '').toLowerCase();
  if (/blik/.test(s)) return 'BLIK';
  if (/cod|pobran|cash/.test(s)) return 'Pobranie';
  if (/card|kart|stripe|visa|master/.test(s)) return 'Karta';
  if (/paypal/.test(s)) return 'PayPal';
  if (/przelew|transfer|payu|p24|tpay|online/.test(s)) return 'Przelew';
  return rawPay ? String(rawPay).slice(0, 20) : 'Przelew';
}

function fmtHHMM(rawDate) {
  const d = rawDate ? new Date(rawDate) : new Date();
  if (Number.isNaN(d.getTime())) {
    const n = new Date();
    return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
  }
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function makePrefix(platformId) {
  const map = {
    shopify: 'SHP',
    woocommerce: 'WOO',
    allegro: 'ALG',
    temu: 'TMU',
    aliexpress: 'ALI',
    ebay: 'EBY',
    amazon: 'AMZ',
    emag: 'EMG',
    prestashop: 'PRS',
    shoper: 'SHR',
    zalando: 'ZAL',
    erli: 'ERL',
    custom: 'API'
  };
  return map[platformId] || 'EXT';
}

function sanitizeSku(raw, platformId, externalId) {
  const clean = String(raw || '').trim().replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 32);
  if (clean) return clean.toUpperCase();
  const tail = String(externalId || Math.floor(Math.random() * 90000 + 10000)).replace(/[^a-zA-Z0-9]/g, '').slice(-8);
  return `${makePrefix(platformId)}-${tail || 'ITEM'}`;
}

function normalizeProduct(raw, store, nowIso) {
  const extId = String(raw.externalId ?? raw.id ?? raw.sku ?? crypto.randomBytes(4).toString('hex'));
  const name = String(raw.name || raw.title || `Produkt ${extId}`).trim().slice(0, 120);
  const sku = sanitizeSku(raw.sku, store.platform, extId);
  const priceNum = Number(String(raw.price ?? 0).replace(',', '.'));
  const qtyNum = Math.max(0, Math.round(Number(raw.qty ?? raw.quantity ?? raw.stock ?? 0) || 0));
  const minNum = Math.max(1, Math.round(Number(raw.min ?? 8) || 8));
  const weightKg = Number(raw.weightKg ?? raw.weight ?? 0.45);
  const rawDesc = raw.description ?? raw.bodyHtml ?? raw.body_html ?? '';
  const description = String(rawDesc).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
  const imgUrl = String(raw.img || raw.imageUrl || raw.image || '').trim().slice(0, 1000);
  const wmsSku = String(raw.wmsSku || '').trim().slice(0, 48);
  return {
    sku,
    name,
    description,
    cat: mapCategory(raw.cat || raw.category, name),
    price: Number.isFinite(priceNum) && priceNum >= 0 ? Math.round(priceNum * 100) / 100 : 0,
    qty: qtyNum,
    min: minNum,
    storeId: store.id,
    storeName: store.name,
    platform: store.platform,
    platformName: getPlatformMeta(store.platform)?.name || store.platform,
    externalId: extId,
    externalUrl: String(raw.externalUrl || ''),
    currency: String(raw.currency || 'PLN').toUpperCase(),
    ean: String(raw.ean || '').replace(/\D/g, '').slice(0, 14),
    weightKg: Number.isFinite(weightKg) && weightKg > 0 ? Math.round(weightKg * 100) / 100 : 0.45,
    img: imgUrl,
    imageUrl: imgUrl,
    wmsSku,
    syncedAt: nowIso
  };
}

function normalizeOrder(raw, store, nowIso) {
  const extId = String(raw.externalId ?? raw.id ?? crypto.randomBytes(4).toString('hex'));
  const prefix = makePrefix(store.platform);
  const cleanNum = String(raw.orderNumber || extId).replace(/[^a-zA-Z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(-12)
    || String(extId).replace(/[^a-zA-Z0-9]/g, '').slice(-8)
    || crypto.randomBytes(3).toString('hex').toUpperCase();
  const id = cleanNum.toUpperCase().startsWith(prefix + '-') ? cleanNum.toUpperCase() : `${prefix}-${cleanNum}`;
  const items = (Array.isArray(raw.items) && raw.items.length ? raw.items : [{ sku: `${prefix}-ITEM`, name: 'Produkt ze sklepu', qty: 1, price: Number(raw.totalAmount || 49) }])
    .map((it, idx) => ({
      sku: sanitizeSku(it.sku, store.platform, `${extId}-${idx + 1}`),
      name: String(it.name || it.title || `Pozycja ${idx + 1}`).trim().slice(0, 120),
      qty: Math.max(1, Math.round(Number(it.qty ?? it.quantity ?? 1) || 1)),
      price: Math.max(0, Math.round((Number(String(it.price ?? 0).replace(',', '.')) || 0) * 100) / 100)
    }));
  const calcTotal = items.reduce((a, i) => a + i.price * i.qty, 0);
  const rawTotal = Number(String(raw.totalAmount ?? calcTotal).replace(',', '.'));
  const carrier = mapCarrier(raw.carrier);
  const city = String(raw.city || 'Warszawa').trim().slice(0, 60);
  return {
    id,
    externalId: extId,
    storeId: store.id,
    storeName: store.name,
    platform: store.platform,
    ch: getPlatformMeta(store.platform)?.name || store.platform,
    cust: String(raw.cust || raw.customer || 'Klient sklepu').trim().slice(0, 80),
    street: String(raw.street || 'ul. Handlowa 1').trim().slice(0, 100),
    zip: String(raw.zip || '00-001').trim().slice(0, 16),
    city,
    cc: String(raw.cc || 'PL').trim().toUpperCase().slice(0, 2) || 'PL',
    items,
    carrier,
    pay: mapPayment(raw.pay),
    point: String(raw.point || (carrier === 'InPost' ? `${city.slice(0, 3).toUpperCase()}01M` : 'Kurier drzwi')).slice(0, 60),
    kg: Math.max(0.2, Math.round((Number(raw.kg || items.reduce((a, i) => a + i.qty * 0.45, 0)) || 0.8) * 10) / 10),
    prio: Boolean(raw.prio),
    smart: Boolean(raw.smart),
    status: mapOrderStatus(raw.status),
    createdAt: Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0
      ? new Date(Number(raw.createdAt) < 1e12 ? Number(raw.createdAt) * 1000 : Number(raw.createdAt)).toISOString()
      : (raw.createdAt && Number.isFinite(Date.parse(raw.createdAt)) ? new Date(raw.createdAt).toISOString() : null),
    time: raw.time && /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : fmtHHMM(raw.createdAt),
    totalAmount: Number.isFinite(rawTotal) && rawTotal >= 0 ? Math.round(rawTotal * 100) / 100 : Math.round(calcTotal * 100) / 100,
    currency: String(raw.currency || 'PLN').toUpperCase(),
    syncedAt: nowIso
  };
}

/* ==================== Podpisywanie API (Temu MD5 / AliExpress HMAC) ==================== */

export function signTemuParams(params, appSecret) {
  const keys = Object.keys(params).filter(k => k !== 'sign' && params[k] !== undefined && params[k] !== null).sort();
  let str = String(appSecret || '');
  for (const k of keys) {
    const val = typeof params[k] === 'object' ? JSON.stringify(params[k]) : String(params[k]);
    str += `${k}${val}`;
  }
  str += String(appSecret || '');
  return crypto.createHash('md5').update(str, 'utf8').digest('hex').toUpperCase();
}

export function signAliExpressParams(params, appSecret) {
  const keys = Object.keys(params).filter(k => k !== 'sign' && params[k] !== undefined && params[k] !== null).sort();
  let str = '';
  for (const k of keys) {
    str += `${k}${String(params[k])}`;
  }
  return crypto.createHmac('sha256', String(appSecret || '')).update(str, 'utf8').digest('hex').toUpperCase();
}

/* ==================== OAuth 2.0 (Allegro, Shopify, eBay) ==================== */

export function buildOAuthStartUrl(store, originUrl, state) {
  const cfg = store.credentials || {};
  const redirectUri = `${originUrl.replace(/\/+$/, '')}/ustawienia/sklep-callback`;
  if (store.platform === 'allegro') {
    if (!cfg.clientId) throw new Error('Podaj Client ID aplikacji Allegro przed rozpoczęciem OAuth.');
    const isSand = cfg.environment === 'sandbox';
    const base = isSand ? 'https://allegro.pl.allegrosandbox.pl' : 'https://allegro.pl';
    const u = new URL(`${base}/auth/oauth/authorize`);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('client_id', cfg.clientId);
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('state', state);
    return u.toString();
  }
  if (store.platform === 'shopify') {
    if (!cfg.shopDomain || !cfg.clientId) throw new Error('Podaj domenę sklepu Shopify oraz ID klienta przed rozpoczęciem OAuth.');
    const base = normalizeShopifyBaseUrl(cfg.shopDomain);
    const u = new URL(`${base}/admin/oauth/authorize`);
    u.searchParams.set('client_id', cfg.clientId);
    u.searchParams.set('scope', 'read_products,write_products,read_orders,read_inventory,write_inventory,read_locations');
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('state', state);
    return u.toString();
  }
  if (store.platform === 'ebay') {
    if (!cfg.clientId) throw new Error('Podaj Client ID (App ID) eBay przed rozpoczęciem OAuth.');
    const isSand = cfg.environment === 'sandbox';
    const base = isSand ? 'https://auth.sandbox.ebay.com' : 'https://auth.ebay.com';
    const u = new URL(`${base}/oauth2/authorize`);
    u.searchParams.set('client_id', cfg.clientId);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('scope', 'https://api.ebay.com/oauth/api_scope/sell.inventory.readonly https://api.ebay.com/oauth/api_scope/sell.fulfillment.readonly');
    u.searchParams.set('state', state);
    return u.toString();
  }
  throw new Error(`Platforma ${store.platform} nie używa przepływu OAuth — użyj kluczy API.`);
}

export async function exchangeOAuthCode(store, code, originUrl) {
  const cfg = store.credentials || {};
  const redirectUri = `${originUrl.replace(/\/+$/, '')}/ustawienia/sklep-callback`;
  if (store.platform === 'allegro') {
    const isSand = cfg.environment === 'sandbox';
    const tokenUrl = cfg.oauthTokenUrl || (isSand ? 'https://allegro.pl.allegrosandbox.pl/auth/oauth/token' : 'https://allegro.pl/auth/oauth/token');
    const auth = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }).toString();
    const res = await fetchJson(tokenUrl, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    return { accessToken: res.data?.access_token || '', refreshToken: res.data?.refresh_token || '' };
  }
  if (store.platform === 'shopify') {
    const base = normalizeShopifyBaseUrl(cfg.shopDomain);
    const res = await fetchJson(`${base}/admin/oauth/access_token`, {
      method: 'POST',
      body: { client_id: cfg.clientId, client_secret: cfg.clientSecret, code }
    });
    return { accessToken: res.data?.access_token || '' };
  }
  if (store.platform === 'ebay') {
    const isSand = cfg.environment === 'sandbox';
    const tokenUrl = isSand ? 'https://api.sandbox.ebay.com/identity/v1/oauth2/token' : 'https://api.ebay.com/identity/v1/oauth2/token';
    const auth = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }).toString();
    const res = await fetchJson(tokenUrl, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    return { accessToken: res.data?.access_token || '', refreshToken: res.data?.refresh_token || '' };
  }
  throw new Error('Nieobsługiwana wymiana kodu OAuth dla tej platformy.');
}

export async function refreshAllegroToken(store) {
  const cfg = store.credentials || {};
  if (!cfg.refreshToken || !cfg.clientId || !cfg.clientSecret) return null;
  const isSand = cfg.environment === 'sandbox';
  const tokenUrl = cfg.oauthTokenUrl || (isSand ? 'https://allegro.pl.allegrosandbox.pl/auth/oauth/token' : 'https://allegro.pl/auth/oauth/token');
  const auth = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: cfg.refreshToken }).toString();
  const res = await fetchJson(tokenUrl, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  return { accessToken: res.data?.access_token || '', refreshToken: res.data?.refresh_token || cfg.refreshToken };
}

/* ==================== Prawdziwe konektory API (read-only) ==================== */

const SHOPIFY_API_VERSION = '2026-10';

function normalizeShopifyBaseUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  // Obsługa skopiowanego linku z panelu: https://admin.shopify.com/store/moj-sklep/...
  const adminMatch = s.match(/admin\.shopify\.com\/store\/([a-z0-9-]+)/i);
  if (adminMatch) return `https://${adminMatch[1].toLowerCase()}.myshopify.com`;
  // Sama nazwa sklepu bez domeny (np. "1nt53z-sv")
  if (/^[a-z0-9-]+$/i.test(s)) return `https://${s.toLowerCase()}.myshopify.com`;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    return `${u.protocol}//${u.host}`;
  } catch {
    return cleanBaseUrl(s);
  }
}

async function requestShopifyClientCredentialsToken(base, clientId, clientSecret) {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret
  }).toString();
  try {
    const res = await fetchJson(`${base}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body
    });
    const token = String(res.data?.access_token || '').trim();
    if (!token) {
      throw new Error('Shopify nie zwróciło tokena dostępu po wymianie ID klienta i Klucza tajnego.');
    }
    return { accessToken: token, scope: res.data?.scope || '', expiresIn: res.data?.expires_in || 86399 };
  } catch (err) {
    const rawStr = typeof err?.rawBody === 'string' ? err.rawBody : JSON.stringify(err?.rawBody || '');
    const msgLower = `${err?.message || ''} ${rawStr}`.toLowerCase();
    if (msgLower.includes('shop_not_permitted') || msgLower.includes('not_installed') || msgLower.includes('app_not_installed')) {
      const e = new Error('Shopify odrzuciło połączenie (aplikacja nie jest zainstalowana lub inna organizacja): w Shopify Dev Dashboard ustaw uprawnienia (read_products, read_orders), kliknij Wydaj (Release) i zainstaluj aplikację na tym sklepie.');
      e.status = 403;
      throw e;
    }
    if (msgLower.includes('invalid_client') || err?.status === 401 || err?.status === 403) {
      const e = new Error('Nieprawidłowe ID klienta lub Klucz tajny klienta (shpss_...) dla Shopify. Sprawdź dane w Shopify Dev Dashboard -> Ustawienia -> Poświadczenia.');
      e.status = 401;
      throw e;
    }
    throw err;
  }
}

async function shopifyGraphql(apiBase, token, query, variables = null) {
  const body = variables ? { query, variables } : { query };
  const res = await fetchJson(`${apiBase}/graphql.json`, {
    method: 'POST',
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    body
  });
  return res;
}

const SHOPIFY_WRITE_REQUIRED_SCOPES = ['write_products', 'write_inventory'];

function stripShopifyGid(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/\/(\d+)$/);
  return m ? m[1] : s;
}

function redactShopifySecrets(text) {
  return String(text || '')
    .replace(/\b(shpss|shpat|shpca|shppa)_[A-Za-z0-9_-]+\b/gi, '[ukryty-klucz]')
    .replace(/(client_secret|access_token|x-shopify-access-token|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[ukryty]');
}

function extractGraphqlPathError(errors, pathKey) {
  if (!Array.isArray(errors) || !errors.length) return '';
  const hit = errors.find(e => {
    const p = Array.isArray(e?.path) ? e.path.join('.') : '';
    return p === pathKey || p.startsWith(pathKey + '.');
  });
  return hit ? redactShopifySecrets(hit.message || hit.extensions?.code || 'ACCESS_DENIED') : '';
}

// Shopify may deny the locations query even when read_inventory permits nested Location fields.
function shopifyMissingScopes(scopes, required, locationError) {
  const granted = new Set((scopes || []).map(x => String(x).trim().toLowerCase()));
  const missing = Array.isArray(scopes) ? required.filter(key => !granted.has(key)) : [];
  if (/read_locations/i.test(locationError) && !granted.has('read_locations') && !granted.has('write_locations')) missing.push('read_locations');
  return missing;
}

function evaluateShopifyAccess({ scopes = null, locations = [], configuredLocationId = '', locationsError = '', scopesError = '', graphqlSupported = true } = {}) {
  const cleanLocations = (Array.isArray(locations) ? locations : [])
    .map(l => ({
      id: stripShopifyGid(l?.id),
      name: String(l?.name || '').trim() || `Lokalizacja ${stripShopifyGid(l?.id)}`
    }))
    .filter(l => Boolean(l.id));

  const missing = shopifyMissingScopes(scopes, SHOPIFY_WRITE_REQUIRED_SCOPES, locationsError);

  const wantedLocId = stripShopifyGid(configuredLocationId);
  const locSummary = cleanLocations.map(l => `${l.name} (ID: ${l.id})`).join(', ');

  let ready = true;
  let message = '';

  if (missing.length) {
    ready = false;
    message = 'Brakuje dostępu w Shopify (' + missing.join(', ') + '). Dodaj go w wersji aplikacji i zatwierdź w sklepie.';
  } else if (!Array.isArray(scopes)) {
    ready = false;
    message = 'Nie udało się potwierdzić przyznanych uprawnień Shopify. Sprawdź połączenie.';
  } else if (locationsError && !cleanLocations.length) {
    ready = false;
    message = 'Nie udało się pobrać magazynów Shopify. ' + redactShopifySecrets(locationsError);
  } else if (cleanLocations.length === 0) {
    ready = false;
    message = 'Sklep Shopify nie zwrócił żadnej aktywnej lokalizacji (magazynu) do ustawiania stanów magazynowych.';
  } else if (cleanLocations.length > 1) {
    if (!wantedLocId) {
      ready = false;
      message = `Sklep Shopify ma wiele lokalizacji (${locSummary}). Wybierz jedną i wpisz jej ID w polu „ID lokalizacji / magazynu Shopify” w ustawieniach sklepu.`;
    } else {
      const matched = cleanLocations.find(l => l.id === wantedLocId);
      if (!matched) {
        ready = false;
        message = `Podane ID lokalizacji Shopify (${wantedLocId}) nie pasuje do żadnej aktywnej lokalizacji sklepu: ${locSummary}.`;
      } else {
        ready = true;
        message = `Uprawnienia zapisu aktywne. Wybrana lokalizacja magazynowa: ${matched.name} (ID: ${matched.id}).`;
      }
    }
  } else {
    const onlyLoc = cleanLocations[0];
    if (wantedLocId && wantedLocId !== onlyLoc.id) {
      ready = false;
      message = `Podane ID lokalizacji Shopify (${wantedLocId}) nie pasuje do lokalizacji sklepu: ${onlyLoc.name} (ID: ${onlyLoc.id}).`;
    } else {
      ready = true;
      message = graphqlSupported
        ? `Uprawnienia zapisu aktywne. Lokalizacja magazynowa: ${onlyLoc.name} (ID: ${onlyLoc.id}).`
        : `Połączenie REST aktywne. Lokalizacja magazynowa: ${onlyLoc.name} (ID: ${onlyLoc.id}).`;
    }
  }

  return {
    ready,
    missing,
    message,
    locations: cleanLocations
  };
}

function resolveShopifyTargetLocation(locations, configuredLocationId, { locationsError = '', graphqlSupported = true } = {}) {
  const cleanLocations = (Array.isArray(locations) ? locations : [])
    .map(l => ({
      id: stripShopifyGid(l?.id),
      name: String(l?.name || '').trim() || `Lokalizacja ${stripShopifyGid(l?.id)}`
    }))
    .filter(l => Boolean(l.id));

  const wantedLocId = stripShopifyGid(configuredLocationId);
  const locSummary = cleanLocations.map(l => `${l.name} (ID: ${l.id})`).join(', ');

  if (cleanLocations.length === 0) {
    const status = locationsError && /access|denied|forbidden|403|permission/i.test(locationsError) ? 403 : 400;
    const hint = locationsError
      ? (graphqlSupported
        ? `Błąd odczytu lokalizacji Shopify (etap: lokalizacja, kod: ${status}): ${redactShopifySecrets(locationsError)}. Sprawdź zakres read_locations dla listy magazynów.`
        : `Błąd odczytu lokalizacji Shopify (etap: lokalizacja, kod: ${status}): ${redactShopifySecrets(locationsError)}.`)
      : 'Brak aktywnej lokalizacji (magazynu) w Shopify (etap: lokalizacja, kod: 400). Nie można zapisać stanu magazynowego.';
    const err = new Error(hint);
    err.status = status;
    err.stage = 'location';
    throw err;
  }

  if (cleanLocations.length === 1) {
    const onlyLoc = cleanLocations[0];
    if (wantedLocId && wantedLocId !== onlyLoc.id) {
      const err = new Error(`Nieprawidłowe ID lokalizacji Shopify (etap: lokalizacja, kod: 400): wpisano „${wantedLocId}”, a dostępna lokalizacja to ${onlyLoc.name} (ID: ${onlyLoc.id}).`);
      err.status = 400;
      err.stage = 'location';
      throw err;
    }
    return onlyLoc;
  }

  if (!wantedLocId) {
    const err = new Error(`Sklep Shopify ma wiele lokalizacji magazynowych (etap: lokalizacja, kod: 400): ${locSummary}. Wpisz docelowe ID w polu „ID lokalizacji / magazynu Shopify” w ustawieniach sklepu — system nie zgaduje magazynu.`);
    err.status = 400;
    err.stage = 'location';
    throw err;
  }

  const matched = cleanLocations.find(l => l.id === wantedLocId);
  if (!matched) {
    const err = new Error(`Nie znaleziono wskazanej lokalizacji Shopify (etap: lokalizacja, kod: 400): wpisano ID „${wantedLocId}”, dostępne lokalizacje: ${locSummary}.`);
    err.status = 400;
    err.stage = 'location';
    throw err;
  }
  return matched;
}

async function fetchShopifyPreflight(api, activeToken, { includeShopAndOrders = false } = {}) {
  const query = includeShopAndOrders
    ? `{
        shop { name myshopifyDomain currencyCode }
        orders(first: 1) { nodes { id } }
        currentAppInstallation { accessScopes { handle } }
        locations(first: 50) { nodes { id name } }
      }`
    : `{
        currentAppInstallation { accessScopes { handle } }
        locations(first: 50) { nodes { id name } }
      }`;

  const gRes = await shopifyGraphql(api, activeToken, query);
  let data = gRes.data?.data || {};
  const errors = Array.isArray(gRes.data?.errors) ? [...gRes.data.errors] : [];
  // ACCESS_DENIED on the non-null locations query can invalidate the whole data object.
  // Recover the granted scopes independently without trying a write or losing the original error.
  if (!data.currentAppInstallation && errors.length) {
    const basic = await shopifyGraphql(api, activeToken, '{ currentAppInstallation { accessScopes { handle } } shop { name } }');
    data = { ...data, ...basic.data?.data };
    errors.push(...(basic.data?.errors || []));
  }

  const scopesArr = Array.isArray(data.currentAppInstallation?.accessScopes)
    ? data.currentAppInstallation.accessScopes.map(s => String(s?.handle || '').trim()).filter(Boolean)
    : null;
  const locNodes = Array.isArray(data.locations?.nodes) ? data.locations.nodes : [];
  const locations = locNodes
    .map(n => ({ id: stripShopifyGid(n?.id), name: String(n?.name || '').trim() || stripShopifyGid(n?.id) }))
    .filter(l => Boolean(l.id));

  const scopesError = extractGraphqlPathError(errors, 'currentAppInstallation');
  const locationsError = extractGraphqlPathError(errors, 'locations');

  return {
    ms: gRes.ms,
    shop: data.shop || null,
    errors,
    scopes: scopesArr,
    locations,
    scopesError,
    locationsError,
    graphqlSupported: true
  };
}

function mapShopifyGraphqlOrders(orderNodes, store, nowIso) {
  return (orderNodes || []).map(o => {
    const addr = o.shippingAddress || {};
    const custName = addr.name || o.customer?.displayName || 'Klient Shopify';
    const fStatus = String(o.displayFulfillmentStatus || '').toUpperCase();
    const mappedStatus = fStatus === 'FULFILLED' ? 'sent' : ((fStatus === 'PARTIALLY_FULFILLED' || fStatus === 'IN_PROGRESS') ? 'pack' : 'new');
    const lineNodes = o.lineItems?.nodes || o.lineItems?.edges?.map(e => e.node) || [];
    const hasShipAddr = Boolean(addr.address1 || addr.address2 || addr.city);
    return normalizeOrder({
      externalId: String(o.legacyResourceId || o.id || '').replace(/^gid:\/\/shopify\/Order\//, ''),
      orderNumber: o.name ? String(o.name).replace('#', '') : String(o.legacyResourceId || o.id || ''),
      cust: custName,
      street: [addr.address1, addr.address2].filter(Boolean).join(' ') || (o.shippingLine?.title ? 'Adres ukryty (dane chronione Shopify)' : 'Bez wysyłki / odbiór'),
      zip: addr.zip || '00-001',
      city: addr.city || (hasShipAddr ? 'Warszawa' : 'Bez wysyłki'),
      cc: addr.countryCodeV2 || 'PL',
      items: lineNodes.map(li => ({
        sku: li.sku || `SHP-${String(li.id || '').replace(/\D/g, '').slice(-8) || 'ITEM'}`,
        name: li.title || 'Produkt Shopify',
        qty: li.quantity || 1,
        price: li.originalUnitPriceSet?.shopMoney?.amount ?? 0
      })),
      carrier: o.shippingLine?.title || 'InPost',
      pay: Array.isArray(o.paymentGatewayNames) && o.paymentGatewayNames[0] ? o.paymentGatewayNames[0] : 'Przelew',
      status: mappedStatus,
      createdAt: o.createdAt,
      totalAmount: o.totalPriceSet?.shopMoney?.amount ?? 0,
      currency: o.totalPriceSet?.shopMoney?.currencyCode || 'PLN'
    }, store, nowIso);
  });
}

async function shopifyConnector(store, action, onTokenRefresh) {
  const cfg = store.credentials || {};
  const base = cfg.apiBaseUrl ? cleanBaseUrl(cfg.apiBaseUrl) : normalizeShopifyBaseUrl(cfg.shopDomain);
  if (!base) throw new Error('Podaj domenę sklepu Shopify (np. twoj-sklep.myshopify.com).');

  let rawToken = String(cfg.accessToken || '').trim();
  const clientId = String(cfg.clientId || '').trim();
  let clientSecret = String(cfg.clientSecret || '').trim();

  // Autonaprawa: jeśli użytkownik wkleił Klucz tajny klienta (shpss_...) w pole Admin API Access Token
  if (rawToken.startsWith('shpss_')) {
    if (!clientSecret) clientSecret = rawToken;
    rawToken = '';
  }

  let token = rawToken;
  let freshlyMinted = false;

  const ensureToken = async (forceRefresh = false) => {
    if (!forceRefresh && token) return token;
    if (clientId && clientSecret) {
      const minted = await requestShopifyClientCredentialsToken(base, clientId, clientSecret);
      token = minted.accessToken;
      freshlyMinted = true;
      if (typeof onTokenRefresh === 'function') {
        try { onTokenRefresh({ accessToken: token, clientSecret }); } catch { /* ignore */ }
      }
      return token;
    }
    if (clientSecret && !clientId) {
      throw new Error('Brakuje ID klienta (Client ID) z Shopify Dev Dashboard. Wklej oba pola: ID klienta oraz Klucz tajny klienta.');
    }
    throw new Error('Podaj ID klienta i Klucz tajny klienta z Shopify Dev Dashboard (albo starszy token Admin API shpat_...).');
  };

  await ensureToken(false);

  const api = `${base}/admin/api/${SHOPIFY_API_VERSION}`;
  const runWithAutoRefresh = async fn => {
    try {
      return await fn(token);
    } catch (err) {
      if (err?.status === 401 && !freshlyMinted && clientId && clientSecret) {
        await ensureToken(true);
        return await fn(token);
      }
      throw err;
    }
  };

  if (action === 'test') {
    const canRefresh = Boolean(clientId && clientSecret);
    const probeLegacyLocationStatus = async activeToken => {
      if (store.checkLegacyLocation !== true) return undefined;
      try {
        const lr = await fetchJson(`${api}/locations.json`, { headers: { 'X-Shopify-Access-Token': activeToken } });
        return Number(lr.status || 200);
      } catch (le) {
        return Number(le?.status || 0);
      }
    };

    const runTestOnce = async activeToken => {
      try {
        const pf = await fetchShopifyPreflight(api, activeToken, { includeShopAndOrders: true });
        if (pf.shop?.name) {
          const shopName = pf.shop.name;
          const ordErrs = (pf.errors || []).filter(e => {
            const p = Array.isArray(e?.path) ? e.path.join('.') : '';
            return p === 'orders' || p.startsWith('orders.');
          });
          const warnTxt = ordErrs.length
            ? ` — UWAGA: brak dostępu do zamówień (${redactShopifySecrets(ordErrs[0].message)}). Dodaj read_orders w Shopify Dev Dashboard -> Wersje -> Wydaj.`
            : '';
          const shopifyAccess = evaluateShopifyAccess({
            scopes: pf.scopes,
            locations: pf.locations,
            configuredLocationId: cfg.locationId,
            locationsError: pf.locationsError,
            scopesError: pf.scopesError,
            graphqlSupported: true
          });
          if (store.checkLegacyLocation === true) {
            shopifyAccess.legacyLocationStatus = await probeLegacyLocationStatus(activeToken);
          }
          return {
            ok: true,
            shopName,
            ms: pf.ms,
            warning: warnTxt ? warnTxt.replace(/^ — /, '') : '',
            message: `Połączono ze sklepem Shopify: ${shopName}${freshlyMinted ? ' (token pobrany automatycznie przez Client Credentials)' : ''}${warnTxt}`,
            shopifyAccess
          };
        }
        if (Array.isArray(pf.errors) && pf.errors.length) {
          throw Object.assign(new Error(redactShopifySecrets(pf.errors.map(e => e.message).join('; '))), { status: 403 });
        }
      } catch (gErr) {
        if (gErr?.status === 401) throw gErr;
        // Fallback do REST wyłącznie dla starszych proxy/mocków bez GraphQL
        if (gErr?.status !== 404 && gErr?.status !== 405 && gErr?.status !== 501) {
          try {
            const r = await fetchJson(`${api}/shop.json`, { headers: { 'X-Shopify-Access-Token': activeToken } });
            const shopName = r.data?.shop?.name || cfg.shopDomain;
            let restLocs = [];
            let restLocErr = '';
            let legacyStatus = undefined;
            try {
              const lr = await fetchJson(`${api}/locations.json`, { headers: { 'X-Shopify-Access-Token': activeToken } });
              legacyStatus = Number(lr.status || 200);
              restLocs = (lr.data?.locations || []).filter(l => l.active !== false).map(l => ({ id: stripShopifyGid(l.id), name: String(l.name || '').trim() }));
            } catch (le) {
              legacyStatus = Number(le?.status || 0);
              restLocErr = redactShopifySecrets(le?.message || 'Błąd odczytu lokalizacji');
            }
            const shopifyAccess = evaluateShopifyAccess({
              scopes: null,
              locations: restLocs,
              configuredLocationId: cfg.locationId,
              locationsError: restLocErr,
              graphqlSupported: false
            });
            if (store.checkLegacyLocation === true) {
              shopifyAccess.legacyLocationStatus = legacyStatus;
            }
            return { ok: true, shopName, ms: r.ms, message: `Połączono ze sklepem Shopify: ${shopName}`, shopifyAccess };
          } catch {
            throw gErr;
          }
        }
      }
      const r = await fetchJson(`${api}/shop.json`, { headers: { 'X-Shopify-Access-Token': activeToken } });
      const shopName = r.data?.shop?.name || cfg.shopDomain;
      let restLocs = [];
      let restLocErr = '';
      let legacyStatus = undefined;
      try {
        const lr = await fetchJson(`${api}/locations.json`, { headers: { 'X-Shopify-Access-Token': activeToken } });
        legacyStatus = Number(lr.status || 200);
        restLocs = (lr.data?.locations || []).filter(l => l.active !== false).map(l => ({ id: stripShopifyGid(l.id), name: String(l.name || '').trim() }));
      } catch (le) {
        legacyStatus = Number(le?.status || 0);
        restLocErr = redactShopifySecrets(le?.message || 'Błąd odczytu lokalizacji');
      }
      const shopifyAccess = evaluateShopifyAccess({
        scopes: null,
        locations: restLocs,
        configuredLocationId: cfg.locationId,
        locationsError: restLocErr,
        graphqlSupported: false
      });
      if (store.checkLegacyLocation === true) {
        shopifyAccess.legacyLocationStatus = legacyStatus;
      }
      return { ok: true, shopName, ms: r.ms, message: `Połączono ze sklepem Shopify: ${shopName}`, shopifyAccess };
    };

    let testRes = await runWithAutoRefresh(runTestOnce);
    // Jeśli w istniejącym tokenie brakuje write_products / write_inventory, a mamy Client Credentials i nie odświeżaliśmy jeszcze tokena -> jednorazowe odświeżenie i ponowny odczyt!
    if (testRes?.shopifyAccess?.missing?.length > 0 && canRefresh && !freshlyMinted && !store.checkLegacyLocation) {
      await ensureToken(true);
      testRes = await runTestOnce(token);
    }
    return testRes;
  }

  return await runWithAutoRefresh(async activeToken => {
    const nowIso = new Date().toISOString();
    // 1. Preferowany Shopify GraphQL Admin API (wymagany dla nowych aplikacji Shopify 2025/2026)
    let useRestFallback = false;
    try {
      const prodQueryFull = `{
        shop { currencyCode }
        products(first: 100) {
          nodes {
            id
            legacyResourceId
            title
            description
            productType
            tags
            handle
            featuredImage { url }
            variants(first: 50) {
              nodes {
                id
                legacyResourceId
                title
                sku
                price
                inventoryQuantity
                barcode
              }
            }
          }
        }
      }`;
      const prodQueryNoInv = `{
        shop { currencyCode }
        products(first: 100) {
          nodes {
            id
            legacyResourceId
            title
            description
            productType
            tags
            handle
            featuredImage { url }
            variants(first: 50) {
              nodes {
                id
                legacyResourceId
                title
                sku
                price
                barcode
              }
            }
          }
        }
      }`;
      const ordQueryFull = `{
        orders(first: 100, sortKey: CREATED_AT, reverse: true) {
          nodes {
            id
            legacyResourceId
            name
            createdAt
            displayFulfillmentStatus
            totalPriceSet { shopMoney { amount currencyCode } }
            shippingLine { title }
            paymentGatewayNames
            customer { displayName }
            shippingAddress { name address1 address2 zip city countryCodeV2 }
            lineItems(first: 50) {
              nodes {
                id
                sku
                title
                quantity
                originalUnitPriceSet { shopMoney { amount } }
              }
            }
          }
        }
      }`;
      const ordQueryNoPii = `{
        orders(first: 100, sortKey: CREATED_AT, reverse: true) {
          nodes {
            id
            legacyResourceId
            name
            createdAt
            displayFulfillmentStatus
            totalPriceSet { shopMoney { amount currencyCode } }
            shippingLine { title }
            paymentGatewayNames
            lineItems(first: 50) {
              nodes {
                id
                sku
                title
                quantity
                originalUnitPriceSet { shopMoney { amount } }
              }
            }
          }
        }
      }`;
      const ordQueryMinimal = `{
        orders(first: 100, sortKey: CREATED_AT, reverse: true) {
          nodes {
            id
            legacyResourceId
            name
            createdAt
            displayFulfillmentStatus
            totalPriceSet { shopMoney { amount currencyCode } }
            lineItems(first: 50) {
              nodes {
                id
                sku
                title
                quantity
                originalUnitPriceSet { shopMoney { amount } }
              }
            }
          }
        }
      }`;

      const [pGqlInitial, oGqlInitial] = await Promise.all([
        shopifyGraphql(api, activeToken, prodQueryFull),
        shopifyGraphql(api, activeToken, ordQueryFull)
      ]);

      let pGql = pGqlInitial;
      if (!Array.isArray(pGql.data?.data?.products?.nodes) && Array.isArray(pGql.data?.errors) && pGql.data.errors.length) {
        const pErrText = pGql.data.errors.map(e => `${e.extensions?.code || ''} ${e.message || ''}`).join(' ').toLowerCase();
        if (pErrText.includes('inventory') || pErrText.includes('read_inventory')) {
          pGql = await shopifyGraphql(api, activeToken, prodQueryNoInv);
        }
      }

      const prodNodes = pGql.data?.data?.products?.nodes;
      const shopCurrency = pGql.data?.data?.shop?.currencyCode || 'PLN';
      let oGql = oGqlInitial;
      let ordNodes = oGql.data?.data?.orders?.nodes;

      if (!Array.isArray(ordNodes) && Array.isArray(oGql.data?.errors) && oGql.data.errors.length) {
        const errText = oGql.data.errors.map(e => `${e.extensions?.code || ''} ${e.message || ''}`).join(' ').toLowerCase();
        if (errText.includes('protected customer') || errText.includes('shippingaddress') || errText.includes('customer') || errText.includes('access_denied')) {
          oGql = await shopifyGraphql(api, activeToken, ordQueryNoPii);
          if (Array.isArray(oGql.data?.data?.orders?.nodes)) {
            ordNodes = oGql.data.data.orders.nodes;
          } else if (Array.isArray(oGql.data?.errors) && oGql.data.errors.length) {
            oGql = await shopifyGraphql(api, activeToken, ordQueryMinimal);
            if (Array.isArray(oGql.data?.data?.orders?.nodes)) {
              ordNodes = oGql.data.data.orders.nodes;
            }
          }
        }
      }

      let syncWarning = '';
      if (!Array.isArray(ordNodes) && Array.isArray(oGql.data?.errors) && oGql.data.errors.length) {
        const oMsg = oGql.data.errors.map(e => e.message).join('; ');
        syncWarning = `Shopify odmówiło odczytu zamówień (${oMsg}). W Shopify Dev Dashboard -> Wersje upewnij się, że aplikacja ma uprawnienie read_orders, kliknij Wydaj (Release) i zaktualizuj ją w sklepie.`;
      }

      if (Array.isArray(prodNodes) || Array.isArray(ordNodes)) {
        const products = [];
        for (const prod of (prodNodes || [])) {
          const vNodes = prod.variants?.nodes?.length ? prod.variants.nodes : [{}];
          const prodIdClean = String(prod.legacyResourceId || prod.id || '').replace(/^gid:\/\/shopify\/Product\//, '');
          for (const v of vNodes) {
            const vIdClean = String(v.legacyResourceId || v.id || prodIdClean).replace(/^gid:\/\/shopify\/ProductVariant\//, '');
            const title = vNodes.length > 1 && v.title && v.title !== 'Default Title' ? `${prod.title} (${v.title})` : prod.title;
            products.push(normalizeProduct({
              externalId: vIdClean,
              sku: v.sku || `SHP-${vIdClean}`,
              name: title,
              description: prod.description || '',
              cat: prod.productType || (Array.isArray(prod.tags) ? prod.tags.join(',') : prod.tags),
              price: v.price ?? 0,
              qty: v.inventoryQuantity ?? 0,
              currency: shopCurrency,
              ean: v.barcode || '',
              weightKg: 0.45,
              img: prod.featuredImage?.url || '',
              imageUrl: prod.featuredImage?.url || '',
              externalUrl: prod.handle ? `${base}/products/${prod.handle}` : ''
            }, store, nowIso));
          }
        }
        const orders = mapShopifyGraphqlOrders(ordNodes || [], store, nowIso);
        return { products, orders, ...(syncWarning ? { warning: syncWarning } : {}) };
      }

      const combinedErrs = [...(pGql.data?.errors || []), ...(oGql.data?.errors || [])];
      if (combinedErrs.length) {
        const msg = combinedErrs.map(e => e.message).join('; ');
        if (/access denied|read_products|read_orders|read_inventory/i.test(msg)) {
          const e = new Error(`Brak uprawnień w aplikacji Shopify (${msg}). W Dev Dashboard dodaj uprawnienia read_products, read_orders, read_inventory, kliknij Wydaj (Release) i zaktualizuj aplikację w sklepie.`);
          e.status = 403;
          throw e;
        }
        throw Object.assign(new Error(`Shopify GraphQL: ${msg}`), { status: 400 });
      }
      useRestFallback = true;
    } catch (gErr) {
      if (gErr?.status === 401) throw gErr;
      if (gErr?.status === 404 || gErr?.status === 405 || gErr?.status === 501) {
        useRestFallback = true;
      } else {
        throw gErr;
      }
    }

    if (!useRestFallback) return { products: [], orders: [] };

    // 2. Fallback REST Admin API (starsze proxy/mocki)
    const headers = { 'X-Shopify-Access-Token': activeToken };
    const [pRes, oRes] = await Promise.all([
      fetchJson(`${api}/products.json?limit=250`, { headers }),
      fetchJson(`${api}/orders.json?status=any&limit=250`, { headers })
    ]);

    const fallbackCurrency = oRes.data?.orders?.[0]?.currency || 'PLN';
    const products = [];
    for (const prod of (pRes.data?.products || [])) {
      const variants = Array.isArray(prod.variants) && prod.variants.length ? prod.variants : [{}];
      for (const v of variants) {
        const title = variants.length > 1 && v.title && v.title !== 'Default Title' ? `${prod.title} (${v.title})` : prod.title;
        products.push(normalizeProduct({
          externalId: String(v.id || prod.id),
          sku: v.sku || `SHP-${v.id || prod.id}`,
          name: title,
          description: prod.body_html || '',
          cat: prod.product_type || prod.tags,
          price: v.price ?? 0,
          qty: v.inventory_quantity ?? 0,
          currency: v.currency || fallbackCurrency,
          ean: v.barcode || '',
          weightKg: v.grams ? v.grams / 1000 : 0.45,
          img: prod.image?.src || prod.images?.[0]?.src || '',
          imageUrl: prod.image?.src || prod.images?.[0]?.src || '',
          externalUrl: prod.handle ? `${base}/products/${prod.handle}` : ''
        }, store, nowIso));
      }
    }

    const orders = (oRes.data?.orders || []).map(o => {
      const addr = o.shipping_address || o.billing_address || {};
      const custName = addr.name || [o.customer?.first_name, o.customer?.last_name].filter(Boolean).join(' ') || o.email || 'Klient Shopify';
      return normalizeOrder({
        externalId: String(o.id),
        orderNumber: o.name ? String(o.name).replace('#', '') : String(o.order_number || o.id),
        cust: custName,
        street: [addr.address1, addr.address2].filter(Boolean).join(' '),
        zip: addr.zip || '00-001',
        city: addr.city || 'Warszawa',
        cc: addr.country_code || 'PL',
        items: (o.line_items || []).map(li => ({
          sku: li.sku || `SHP-${li.variant_id || li.product_id || li.id}`,
          name: li.title || li.name,
          qty: li.quantity || 1,
          price: li.price || 0
        })),
        carrier: o.shipping_lines?.[0]?.title || 'InPost',
        pay: o.payment_gateway_names?.[0] || 'Przelew',
        status: o.fulfillment_status === 'fulfilled' ? 'sent' : (o.fulfillment_status === 'partial' ? 'pack' : 'new'),
        createdAt: o.created_at,
        totalAmount: o.total_price,
        currency: o.currency || 'PLN'
      }, store, nowIso);
    });

    return { products, orders };
  });
}

async function woocommerceConnector(store, action) {
  const cfg = store.credentials || {};
  const base = cleanBaseUrl(cfg.apiBaseUrl || cfg.storeUrl);
  if (!base) throw new Error('Podaj adres sklepu WooCommerce (np. https://twojsklep.pl).');
  if (!cfg.consumerKey || !cfg.consumerSecret) throw new Error('Podaj Consumer Key (ck_...) oraz Consumer Secret (cs_...) dla WooCommerce.');
  const auth = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString('base64');
  const headers = { Authorization: `Basic ${auth}` };
  const api = `${base}/wp-json/wc/v3`;

  if (action === 'test') {
    const r = await fetchJson(`${api}/products?per_page=1`, { headers });
    const count = Array.isArray(r.data) ? r.data.length : 0;
    return { ok: true, shopName: base.replace(/^https?:\/\//, ''), ms: r.ms, message: `Połączono z WooCommerce (${base.replace(/^https?:\/\//, '')}) — API aktywne${count ? '' : ', brak produktów'}` };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    fetchJson(`${api}/products?per_page=100`, { headers }),
    fetchJson(`${api}/orders?per_page=100`, { headers })
  ]);

  const products = (Array.isArray(pRes.data) ? pRes.data : []).map(p => normalizeProduct({
    externalId: String(p.id),
    sku: p.sku || `WOO-${p.id}`,
    name: p.name,
    description: p.short_description || p.description || '',
    cat: p.categories?.[0]?.name || '',
    price: p.price || p.regular_price || 0,
    qty: p.stock_quantity ?? (p.stock_status === 'instock' ? 15 : 0),
    currency: 'PLN',
    weightKg: Number(p.weight || 0.45),
    img: p.images?.[0]?.src || '',
    imageUrl: p.images?.[0]?.src || '',
    externalUrl: p.permalink || ''
  }, store, nowIso));

  const orders = (Array.isArray(oRes.data) ? oRes.data : []).map(o => {
    const sh = o.shipping?.address_1 ? o.shipping : (o.billing || {});
    const cust = [sh.first_name || o.billing?.first_name, sh.last_name || o.billing?.last_name].filter(Boolean).join(' ') || o.billing?.email || 'Klient WooCommerce';
    const st = o.status === 'completed' ? 'sent' : (o.status === 'on-hold' || o.status === 'pending' ? 'new' : (o.status === 'processing' ? 'new' : 'pack'));
    return normalizeOrder({
      externalId: String(o.id),
      orderNumber: String(o.number || o.id),
      cust,
      street: [sh.address_1, sh.address_2].filter(Boolean).join(' '),
      zip: sh.postcode || '00-001',
      city: sh.city || 'Warszawa',
      cc: sh.country || 'PL',
      items: (o.line_items || []).map(li => ({
        sku: li.sku || `WOO-${li.product_id || li.id}`,
        name: li.name,
        qty: li.quantity || 1,
        price: li.price || (li.total && li.quantity ? Number(li.total) / li.quantity : 0)
      })),
      carrier: o.shipping_lines?.[0]?.method_title || 'InPost',
      pay: o.payment_method_title || o.payment_method || 'Przelew',
      status: st,
      createdAt: o.date_created,
      totalAmount: o.total,
      currency: o.currency || 'PLN'
    }, store, nowIso);
  });

  return { products, orders };
}

async function allegroConnector(store, action, onTokenRefresh) {
  const cfg = store.credentials || {};
  const isSand = cfg.environment === 'sandbox';
  const base = cleanBaseUrl(cfg.apiBaseUrl || (isSand ? 'https://api.allegro.pl.allegrosandbox.pl' : 'https://api.allegro.pl'));
  let token = cfg.accessToken || '';
  if (!token) throw new Error('Brak Access Token dla Allegro. Kliknij „Autoryzuj OAuth” albo wklej własny Access Token.');

  const callAllegro = async (ep) => {
    const hdrs = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.allegro.public.v1+json'
    };
    try {
      return await fetchJson(`${base}${ep}`, { headers: hdrs });
    } catch (err) {
      if (err.status === 401 && cfg.refreshToken && cfg.clientId && cfg.clientSecret) {
        const ref = await refreshAllegroToken(store);
        if (ref?.accessToken) {
          token = ref.accessToken;
          if (typeof onTokenRefresh === 'function') onTokenRefresh(ref);
          return fetchJson(`${base}${ep}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.allegro.public.v1+json' }
          });
        }
      }
      throw err;
    }
  };

  if (action === 'test') {
    const r = await callAllegro('/me');
    const login = r.data?.login || r.data?.company?.name || 'Konto Allegro';
    return { ok: true, shopName: login, ms: r.ms, message: `Połączono z Allegro (${isSand ? 'Sandbox' : 'Produkcja'}): ${login}` };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    callAllegro('/sale/offers?limit=100'),
    callAllegro('/order/checkout-forms?limit=100')
  ]);

  const offers = pRes.data?.offers || [];
  const products = offers.map(of => {
    const rawSections = Array.isArray(of.description?.sections) ? of.description.sections : [];
    const textDesc = rawSections
      .flatMap(sec => Array.isArray(sec?.items) ? sec.items : [])
      .filter(it => it?.type === 'TEXT' && it.content)
      .map(it => it.content)
      .join(' ');
    return normalizeProduct({
      externalId: String(of.id),
      sku: of.external?.id || `ALG-${of.id}`,
      name: of.name,
      description: textDesc || of.description?.sections?.[0]?.items?.[0]?.content || '',
      cat: of.category?.id || '',
      price: of.sellingMode?.price?.amount ?? 0,
      qty: of.stock?.available ?? 0,
      currency: of.sellingMode?.price?.currency || 'PLN',
      img: of.primaryImage?.url || '',
      imageUrl: of.primaryImage?.url || '',
      externalUrl: `${isSand ? 'https://allegro.pl.allegrosandbox.pl/oferta/' : 'https://allegro.pl/oferta/'}${of.id}`
    }, store, nowIso);
  });

  const forms = oRes.data?.checkoutForms || [];
  const orders = forms.map(f => {
    const addr = f.delivery?.address || {};
    const cust = [addr.firstName || f.buyer?.firstName, addr.lastName || f.buyer?.lastName].filter(Boolean).join(' ') || f.buyer?.login || 'Klient Allegro';
    const st = f.fulfillment?.status === 'SENT' ? 'sent' : (f.fulfillment?.status === 'PROCESSING' ? 'pack' : 'new');
    return normalizeOrder({
      externalId: String(f.id),
      orderNumber: String(f.id).slice(-8),
      cust,
      street: addr.street || 'ul. Allegro 1',
      zip: addr.zipCode || '00-001',
      city: addr.city || 'Warszawa',
      cc: addr.countryCode || 'PL',
      items: (f.lineItems || []).map(li => ({
        sku: li.offer?.external?.id || `ALG-${li.offer?.id || li.id}`,
        name: li.offer?.name || 'Oferta Allegro',
        qty: li.quantity || 1,
        price: li.price?.amount ?? 0
      })),
      carrier: f.delivery?.method?.name || 'InPost',
      point: f.delivery?.pickupPoint?.id || f.delivery?.pickupPoint?.name || '',
      pay: f.payment?.type === 'CASH_ON_DELIVERY' ? 'Pobranie' : (f.payment?.provider || 'BLIK'),
      smart: Boolean(f.delivery?.isSmart),
      status: st,
      createdAt: f.updatedAt || f.boughtAt,
      totalAmount: f.summary?.totalToPay?.amount ?? 0,
      currency: f.summary?.totalToPay?.currency || 'PLN'
    }, store, nowIso);
  });

  return { products, orders };
}

async function temuConnector(store, action) {
  const cfg = store.credentials || {};
  if (!cfg.appKey || !cfg.appSecret || !cfg.accessToken) {
    throw new Error('Podaj App Key, App Secret i Access Token dla Temu Open Platform.');
  }
  const regionUrls = {
    EU: 'https://openapi-b-eu.temu.com/openapi/router',
    US: 'https://openapi-b-us.temu.com/openapi/router',
    Global: 'https://openapi-b-global.temu.com/openapi/router'
  };
  const endpoint = cleanBaseUrl(cfg.apiBaseUrl || regionUrls[cfg.region || 'EU'] || regionUrls.EU);

  const callTemu = async (type, extra = {}) => {
    const params = {
      type,
      app_key: cfg.appKey,
      access_token: cfg.accessToken,
      timestamp: Math.floor(Date.now() / 1000),
      data_type: 'JSON',
      ...extra
    };
    params.sign = signTemuParams(params, cfg.appSecret);
    const r = await fetchJson(endpoint, { method: 'POST', body: params });
    if (r.data && r.data.success === false) {
      throw new Error(`Temu API zwróciło błąd (${r.data.errorCode || 'ERR'}): ${r.data.errorMsg || 'nieznany błąd'}`);
    }
    return r;
  };

  if (action === 'test') {
    const r = await callTemu('bg.local.goods.list.query', { pageNo: 1, pageSize: 1 });
    return { ok: true, shopName: `Temu (${cfg.region || 'EU'})`, ms: r.ms, message: `Połączono z Temu Open Platform (${cfg.region || 'EU'}) — podpis MD5 zweryfikowany.` };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    callTemu('bg.local.goods.list.query', { pageNo: 1, pageSize: 50 }),
    callTemu('bg.order.list.v2.get', { pageNumber: 1, pageSize: 50 })
  ]);

  const rawGoods = pRes.data?.result?.goodsList || pRes.data?.goodsList || [];
  const products = rawGoods.map(g => normalizeProduct({
    externalId: String(g.goodsId || g.id),
    sku: g.outGoodsSn || g.skuCode || `TMU-${g.goodsId || g.id}`,
    name: g.goodsName || g.title,
    cat: g.catName || '',
    price: g.price ? Number(g.price) : (g.skuList?.[0]?.price || 0),
    qty: g.quantity ?? g.skuList?.[0]?.quantity ?? 0,
    currency: g.currency || 'PLN'
  }, store, nowIso));

  const rawOrders = oRes.data?.result?.pageItems || oRes.data?.orderList || [];
  const orders = rawOrders.map(o => normalizeOrder({
    externalId: String(o.parentOrderMap?.parentOrderSn || o.orderSn || o.id),
    orderNumber: String(o.parentOrderMap?.parentOrderSn || o.orderSn || o.id),
    cust: o.parentOrderMap?.regionName ? `Klient Temu (${o.parentOrderMap.regionName})` : (o.customerName || 'Klient Temu'),
    street: o.shippingAddress?.addressLine1 || 'Adres Temu',
    zip: o.shippingAddress?.postalCode || '00-001',
    city: o.shippingAddress?.city || 'Warszawa',
    cc: o.shippingAddress?.countryCode || 'PL',
    items: (o.orderList || o.items || []).map(li => ({
      sku: li.skuCode || li.outSkuSn || `TMU-${li.goodsId || li.skuId || '1'}`,
      name: li.goodsName || li.title || 'Produkt Temu',
      qty: li.goodsQuantity || li.quantity || 1,
      price: li.goodsPrice || li.price || 0
    })),
    carrier: o.carrierName || 'InPost',
    pay: 'Karta',
    status: o.parentOrderMap?.parentOrderStatus === 4 || o.status === 'SHIPPED' ? 'sent' : (o.parentOrderMap?.parentOrderStatus === 2 ? 'new' : 'pack'),
    createdAt: o.parentOrderMap?.parentOrderTime ? o.parentOrderMap.parentOrderTime * 1000 : o.createdAt,
    totalAmount: o.totalAmount,
    currency: o.currency || 'PLN'
  }, store, nowIso));

  return { products, orders };
}

async function aliexpressConnector(store, action) {
  const cfg = store.credentials || {};
  if (!cfg.appKey || !cfg.appSecret || !cfg.accessToken) {
    throw new Error('Podaj App Key, App Secret i Access Token dla AliExpress Open Platform.');
  }
  const endpoint = cleanBaseUrl(cfg.apiBaseUrl || 'https://api-sg.aliexpress.com/sync');

  const callAli = async (methodName, extra = {}) => {
    const params = {
      app_key: cfg.appKey,
      method: methodName,
      session: cfg.accessToken,
      timestamp: String(Date.now()),
      sign_method: 'sha256',
      format: 'json',
      v: '2.0',
      ...extra
    };
    params.sign = signAliExpressParams(params, cfg.appSecret);
    const qs = new URLSearchParams(params).toString();
    const r = await fetchJson(`${endpoint}?${qs}`, { method: 'GET' });
    if (r.data?.error_response) {
      throw new Error(`AliExpress API błąd (${r.data.error_response.code || 'ERR'}): ${r.data.error_response.msg || r.data.error_response.sub_msg || 'nieznany błąd'}`);
    }
    return r;
  };

  if (action === 'test') {
    const r = await callAli('aliexpress.solution.product.list.get', { aeop_a_e_product_list_query: JSON.stringify({ page_size: 1, current_page: 1 }) });
    return { ok: true, shopName: 'AliExpress Seller', ms: r.ms, message: 'Połączono z AliExpress Open Platform — podpis SHA-256 zweryfikowany.' };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    callAli('aliexpress.solution.product.list.get', { aeop_a_e_product_list_query: JSON.stringify({ page_size: 50, current_page: 1 }) }),
    callAli('aliexpress.solution.order.get', { param0: JSON.stringify({ page_size: 50, current_page: 1 }) })
  ]);

  const rawProds = pRes.data?.aliexpress_solution_product_list_get_response?.result?.aeop_a_e_product_display_d_t_o_list?.item_display_dto
    || pRes.data?.products || [];
  const products = rawProds.map(p => normalizeProduct({
    externalId: String(p.product_id || p.id),
    sku: p.sku_code || `ALI-${p.product_id || p.id}`,
    name: p.subject || p.name,
    cat: p.category_name || '',
    price: p.product_min_price || p.price || 0,
    qty: p.ws_offline_date ? 0 : (p.stock ?? p.quantity ?? 12),
    currency: p.currency_code || 'PLN'
  }, store, nowIso));

  const rawOrders = oRes.data?.aliexpress_solution_order_get_response?.result?.target_list?.order_dto
    || oRes.data?.orders || [];
  const orders = rawOrders.map(o => normalizeOrder({
    externalId: String(o.order_id || o.id),
    orderNumber: String(o.order_id || o.id),
    cust: o.buyer_signer_fullname || o.customer || 'Klient AliExpress',
    street: o.receipt_address?.detail_address || 'ul. Zagraniczna 1',
    zip: o.receipt_address?.zip || '00-001',
    city: o.receipt_address?.city || 'Warszawa',
    cc: o.receipt_address?.country || 'PL',
    items: (o.product_list?.order_product_dto || o.items || []).map(li => ({
      sku: li.sku_code || `ALI-${li.product_id || '1'}`,
      name: li.product_name || li.name || 'Produkt AliExpress',
      qty: li.product_count || li.qty || 1,
      price: li.product_unit_price?.amount ?? li.price ?? 0
    })),
    carrier: o.logistics_type || 'DHL',
    pay: 'Karta',
    status: o.order_status === 'FINISH' || o.order_status === 'WAIT_BUYER_ACCEPT_GOODS' ? 'sent' : 'new',
    createdAt: o.gmt_create,
    totalAmount: o.pay_amount?.amount ?? o.totalAmount,
    currency: o.pay_amount?.currency_code || 'PLN'
  }, store, nowIso));

  return { products, orders };
}

async function ebayConnector(store, action) {
  const cfg = store.credentials || {};
  const isSand = cfg.environment === 'sandbox';
  const base = cleanBaseUrl(cfg.apiBaseUrl || (isSand ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com'));
  if (!cfg.accessToken) throw new Error('Brak User Access Token dla eBay. Wklej token lub autoryzuj OAuth.');
  const headers = {
    Authorization: `Bearer ${cfg.accessToken}`,
    'X-EBAY-C-MARKETPLACE-ID': cfg.marketplaceId || 'EBAY_PL'
  };

  if (action === 'test') {
    const r = await fetchJson(`${base}/sell/inventory/v1/inventory_item?limit=1`, { headers });
    return { ok: true, shopName: `eBay (${cfg.marketplaceId || 'EBAY_PL'})`, ms: r.ms, message: `Połączono z eBay (${cfg.marketplaceId || 'EBAY_PL'})` };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    fetchJson(`${base}/sell/inventory/v1/inventory_item?limit=100`, { headers }),
    fetchJson(`${base}/sell/fulfillment/v1/order?limit=100`, { headers })
  ]);

  const products = (pRes.data?.inventoryItems || []).map(it => normalizeProduct({
    externalId: String(it.sku),
    sku: it.sku,
    name: it.product?.title || it.sku,
    cat: it.product?.aspects?.Category?.[0] || '',
    price: it.price?.value ?? 99,
    qty: it.availability?.shipToLocationAvailability?.quantity ?? 0,
    currency: it.price?.currency || 'PLN',
    ean: it.product?.ean?.[0] || ''
  }, store, nowIso));

  const orders = (oRes.data?.orders || []).map(o => {
    const sh = o.fulfillmentStartInstructions?.[0]?.shippingStep?.shipTo || {};
    const addr = sh.contactAddress || {};
    return normalizeOrder({
      externalId: String(o.orderId),
      orderNumber: String(o.orderId),
      cust: sh.fullName || o.buyer?.username || 'Klient eBay',
      street: addr.addressLine1 || 'ul. eBay 1',
      zip: addr.postalCode || '00-001',
      city: addr.city || 'Warszawa',
      cc: addr.countryCode || 'PL',
      items: (o.lineItems || []).map(li => ({
        sku: li.sku || `EBY-${li.legacyItemId || li.lineItemId}`,
        name: li.title || 'Produkt eBay',
        qty: li.quantity || 1,
        price: li.lineItemCost?.value ?? 0
      })),
      carrier: o.fulfillmentStartInstructions?.[0]?.shippingStep?.shippingCarrierCode || 'DHL',
      pay: 'PayPal',
      status: o.orderFulfillmentStatus === 'FULFILLED' ? 'sent' : (o.orderFulfillmentStatus === 'IN_PROGRESS' ? 'pack' : 'new'),
      createdAt: o.creationDate,
      totalAmount: o.pricingSummary?.total?.value ?? 0,
      currency: o.pricingSummary?.total?.currency || 'PLN'
    }, store, nowIso);
  });

  return { products, orders };
}

async function amazonConnector(store, action) {
  const cfg = store.credentials || {};
  const base = cleanBaseUrl(cfg.apiBaseUrl || (cfg.region === 'NA' ? 'https://sellingpartnerapi-na.amazon.com' : 'https://sellingpartnerapi-eu.amazon.com'));
  if (!cfg.accessToken) throw new Error('Podaj LWA Access Token dla Amazon SP-API.');
  const headers = { 'x-amz-access-token': cfg.accessToken };
  const mkt = cfg.marketplaceId || 'A1C3SOZRARQ6R3';
  const since = new Date(Date.now() - 30 * 86400 * 1000).toISOString();

  if (action === 'test') {
    const r = await fetchJson(`${base}/orders/v0/orders?MarketplaceIds=${encodeURIComponent(mkt)}&CreatedAfter=${encodeURIComponent(since)}&MaxResultsPerPage=1`, { headers });
    return { ok: true, shopName: `Amazon SP-API (${mkt})`, ms: r.ms, message: `Połączono z Amazon SP-API (${cfg.region || 'EU'})` };
  }

  const nowIso = new Date().toISOString();
  const oRes = await fetchJson(`${base}/orders/v0/orders?MarketplaceIds=${encodeURIComponent(mkt)}&CreatedAfter=${encodeURIComponent(since)}&MaxResultsPerPage=50`, { headers });
  const rawOrders = oRes.data?.payload?.Orders || oRes.data?.Orders || [];
  const orders = rawOrders.map(o => normalizeOrder({
    externalId: String(o.AmazonOrderId),
    orderNumber: String(o.AmazonOrderId),
    cust: o.BuyerInfo?.BuyerName || o.ShippingAddress?.Name || 'Klient Amazon',
    street: o.ShippingAddress?.AddressLine1 || 'Adres Amazon',
    zip: o.ShippingAddress?.PostalCode || '00-001',
    city: o.ShippingAddress?.City || 'Warszawa',
    cc: o.ShippingAddress?.CountryCode || 'PL',
    items: (o.OrderItems || [{ SellerSKU: `AMZ-${String(o.AmazonOrderId).slice(-6)}`, Title: 'Zamówienie Amazon', QuantityOrdered: o.NumberOfItemsUnshipped || 1, ItemPrice: { Amount: o.OrderTotal?.Amount || 99 } }]).map(li => ({
      sku: li.SellerSKU || `AMZ-${li.ASIN || 'ITEM'}`,
      name: li.Title || 'Produkt Amazon',
      qty: li.QuantityOrdered || 1,
      price: li.ItemPrice?.Amount ?? 0
    })),
    carrier: 'DHL',
    pay: 'Karta',
    status: o.OrderStatus === 'Shipped' ? 'sent' : (o.OrderStatus === 'Pending' ? 'new' : 'pack'),
    createdAt: o.PurchaseDate,
    totalAmount: o.OrderTotal?.Amount ?? 0,
    currency: o.OrderTotal?.CurrencyCode || 'PLN'
  }, store, nowIso));

  const products = [];
  for (const o of orders) {
    for (const it of o.items) {
      if (!products.some(p => p.sku === it.sku)) {
        products.push(normalizeProduct({ externalId: it.sku, sku: it.sku, name: it.name, price: it.price, qty: 20, currency: o.currency }, store, nowIso));
      }
    }
  }
  return { products, orders };
}

async function emagConnector(store, action) {
  const cfg = store.credentials || {};
  if (!cfg.username || !cfg.apiPassword) throw new Error('Podaj nazwę użytkownika oraz hasło API dla eMAG.');
  const tld = (cfg.country || 'PL').toLowerCase();
  const base = cleanBaseUrl(cfg.apiBaseUrl || `https://marketplace-api.emag.${tld}/api-3`);
  const auth = Buffer.from(`${cfg.username}:${cfg.apiPassword}`).toString('base64');
  const headers = { Authorization: `Basic ${auth}` };

  if (action === 'test') {
    const r = await fetchJson(`${base}/product_offer/read`, { method: 'POST', headers, body: { currentPage: 1, itemsPerPage: 1 } });
    return { ok: true, shopName: `eMAG.${tld}`, ms: r.ms, message: `Połączono z eMAG Marketplace (${tld.toUpperCase()})` };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    fetchJson(`${base}/product_offer/read`, { method: 'POST', headers, body: { currentPage: 1, itemsPerPage: 50 } }),
    fetchJson(`${base}/order/read`, { method: 'POST', headers, body: { currentPage: 1, itemsPerPage: 50 } })
  ]);

  const products = (pRes.data?.results || []).map(p => normalizeProduct({
    externalId: String(p.id),
    sku: p.part_number || `EMG-${p.id}`,
    name: p.name,
    price: p.sale_price || 0,
    qty: p.stock?.[0]?.value ?? 0,
    currency: tld === 'pl' ? 'PLN' : 'EUR',
    ean: p.ean?.[0] || ''
  }, store, nowIso));

  const orders = (oRes.data?.results || []).map(o => normalizeOrder({
    externalId: String(o.id),
    orderNumber: String(o.id),
    cust: o.customer?.name || 'Klient eMAG',
    street: o.customer?.shipping_street || 'ul. eMAG 1',
    zip: o.customer?.shipping_postal_code || '00-001',
    city: o.customer?.shipping_city || 'Warszawa',
    cc: o.customer?.shipping_country || 'PL',
    items: (o.products || []).map(li => ({
      sku: li.part_number || `EMG-${li.product_id || li.id}`,
      name: li.name || 'Produkt eMAG',
      qty: li.quantity || 1,
      price: li.sale_price || 0
    })),
    carrier: o.courier_name || 'DPD',
    pay: o.payment_mode || 'Przelew',
    status: o.status === 4 ? 'sent' : (o.status === 3 ? 'pack' : 'new'),
    createdAt: o.date,
    currency: tld === 'pl' ? 'PLN' : 'EUR'
  }, store, nowIso));

  return { products, orders };
}

async function prestashopConnector(store, action) {
  const cfg = store.credentials || {};
  const base = cleanBaseUrl(cfg.apiBaseUrl || cfg.storeUrl);
  if (!base || !cfg.apiKey) throw new Error('Podaj adres sklepu oraz Webservice API Key dla PrestaShop.');
  const auth = Buffer.from(`${cfg.apiKey}:`).toString('base64');
  const headers = { Authorization: `Basic ${auth}` };

  if (action === 'test') {
    const r = await fetchJson(`${base}/api/products?display=full&output_format=JSON&limit=1`, { headers });
    return { ok: true, shopName: base.replace(/^https?:\/\//, ''), ms: r.ms, message: `Połączono z PrestaShop (${base.replace(/^https?:\/\//, '')})` };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    fetchJson(`${base}/api/products?display=full&output_format=JSON&limit=100`, { headers }),
    fetchJson(`${base}/api/orders?display=full&output_format=JSON&limit=100`, { headers })
  ]);

  const readName = (v) => Array.isArray(v) ? (v[0]?.value || '') : (typeof v === 'object' && v ? (v.value || Object.values(v)[0] || '') : String(v || ''));
  const products = (pRes.data?.products || []).map(p => normalizeProduct({
    externalId: String(p.id),
    sku: p.reference || `PRS-${p.id}`,
    name: readName(p.name) || `Produkt #${p.id}`,
    price: Number(p.price || 0),
    qty: Number(p.quantity ?? 10),
    ean: p.ean13 || ''
  }, store, nowIso));

  const orders = (oRes.data?.orders || []).map(o => normalizeOrder({
    externalId: String(o.id),
    orderNumber: o.reference || String(o.id),
    cust: o.customer_name || `Klient #${o.id_customer || o.id}`,
    street: o.address || 'ul. Sklepowa 1',
    zip: o.postcode || '00-001',
    city: o.city || 'Warszawa',
    cc: 'PL',
    items: (o.associations?.order_rows || []).map(li => ({
      sku: li.product_reference || `PRS-${li.product_id}`,
      name: li.product_name || 'Produkt PrestaShop',
      qty: Number(li.product_quantity || 1),
      price: Number(li.unit_price_tax_incl || li.product_price || 0)
    })),
    carrier: 'DPD',
    pay: o.payment || 'Przelew',
    status: Number(o.current_state) === 4 || Number(o.current_state) === 5 ? 'sent' : 'new',
    createdAt: o.date_add,
    totalAmount: o.total_paid_tax_incl || o.total_paid
  }, store, nowIso));

  return { products, orders };
}

async function shoperConnector(store, action) {
  const cfg = store.credentials || {};
  const base = cleanBaseUrl(cfg.apiBaseUrl || cfg.storeUrl);
  if (!base || !cfg.accessToken) throw new Error('Podaj adres sklepu Shoper oraz Bearer Access Token.');
  const headers = { Authorization: `Bearer ${cfg.accessToken}` };

  if (action === 'test') {
    const r = await fetchJson(`${base}/webapi/rest/products?limit=1`, { headers });
    return { ok: true, shopName: base.replace(/^https?:\/\//, ''), ms: r.ms, message: `Połączono z Shoper (${base.replace(/^https?:\/\//, '')})` };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    fetchJson(`${base}/webapi/rest/products?limit=50`, { headers }),
    fetchJson(`${base}/webapi/rest/orders?limit=50`, { headers })
  ]);

  const products = (pRes.data?.list || []).map(p => normalizeProduct({
    externalId: String(p.product_id || p.id),
    sku: p.code || `SHR-${p.product_id || p.id}`,
    name: p.translations?.pl_PL?.name || p.name || `Produkt ${p.product_id}`,
    price: p.stock?.price || p.price || 0,
    qty: p.stock?.stock ?? p.qty ?? 0,
    ean: p.ean || ''
  }, store, nowIso));

  const orders = (oRes.data?.list || []).map(o => normalizeOrder({
    externalId: String(o.order_id || o.id),
    orderNumber: String(o.order_id || o.id),
    cust: [o.delivery_address?.firstname, o.delivery_address?.lastname].filter(Boolean).join(' ') || o.email || 'Klient Shoper',
    street: o.delivery_address?.street1 || 'ul. Shoper 1',
    zip: o.delivery_address?.postcode || '00-001',
    city: o.delivery_address?.city || 'Warszawa',
    cc: o.delivery_address?.country_code || 'PL',
    items: (o.products || []).map(li => ({
      sku: li.code || `SHR-${li.product_id}`,
      name: li.name || 'Produkt Shoper',
      qty: li.quantity || 1,
      price: li.price || 0
    })),
    carrier: o.shipping_name || 'InPost',
    pay: o.payment_name || 'Przelew',
    status: Number(o.status_id) >= 4 ? 'sent' : 'new',
    createdAt: o.date,
    totalAmount: o.sum
  }, store, nowIso));

  return { products, orders };
}

async function zalandoConnector(store, action) {
  const cfg = store.credentials || {};
  if (!cfg.merchantId || !cfg.accessToken) throw new Error('Podaj Merchant ID oraz Access Token dla Zalando.');
  const base = cleanBaseUrl(cfg.apiBaseUrl || 'https://api.merchants.zalando.com');
  const headers = { Authorization: `Bearer ${cfg.accessToken}` };

  if (action === 'test') {
    const r = await fetchJson(`${base}/merchants/${encodeURIComponent(cfg.merchantId)}/orders?page[size]=1`, { headers });
    return { ok: true, shopName: `Zalando (${cfg.merchantId.slice(0, 8)})`, ms: r.ms, message: 'Połączono z Zalando Partner API.' };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    fetchJson(`${base}/merchants/${encodeURIComponent(cfg.merchantId)}/products?page[size]=50`, { headers }).catch(() => ({ data: { items: [] } })),
    fetchJson(`${base}/merchants/${encodeURIComponent(cfg.merchantId)}/orders?page[size]=50`, { headers })
  ]);

  const products = (pRes.data?.items || pRes.data?.data || []).map(p => normalizeProduct({
    externalId: String(p.id || p.sku),
    sku: p.sku || p.merchant_sku || `ZAL-${p.id}`,
    name: p.name || p.title || 'Produkt Zalando',
    price: p.price || 149,
    qty: p.quantity ?? 10
  }, store, nowIso));

  const orders = (oRes.data?.data || oRes.data?.items || []).map(o => {
    const a = o.attributes || o;
    return normalizeOrder({
      externalId: String(o.id || a.order_number),
      orderNumber: String(a.order_number || o.id),
      cust: [a.shipping_address?.first_name, a.shipping_address?.last_name].filter(Boolean).join(' ') || 'Klient Zalando',
      street: a.shipping_address?.address_line_1 || 'ul. Modowa 1',
      zip: a.shipping_address?.zip_code || '00-001',
      city: a.shipping_address?.city || 'Warszawa',
      cc: a.shipping_address?.country_code || 'PL',
      items: (a.items || []).map(li => ({
        sku: li.sku || `ZAL-${li.id || '1'}`,
        name: li.name || 'Produkt Zalando',
        qty: li.quantity || 1,
        price: li.price || 149
      })),
      carrier: 'DHL',
      pay: 'Karta',
      status: a.status === 'fulfilled' ? 'sent' : 'new',
      createdAt: a.order_date,
      totalAmount: a.order_lines_price_amount
    }, store, nowIso);
  });

  return { products, orders };
}

async function erliConnector(store, action) {
  const cfg = store.credentials || {};
  if (!cfg.apiKey) throw new Error('Podaj klucz API dla Erli.pl.');
  const base = cleanBaseUrl(cfg.apiBaseUrl || 'https://erli.pl/svc/shop-api');
  const headers = { Authorization: `Bearer ${cfg.apiKey}` };

  if (action === 'test') {
    const r = await fetchJson(`${base}/products?limit=1`, { headers });
    return { ok: true, shopName: 'Erli.pl', ms: r.ms, message: 'Połączono z Erli Shop API.' };
  }

  const nowIso = new Date().toISOString();
  const [pRes, oRes] = await Promise.all([
    fetchJson(`${base}/products?limit=100`, { headers }),
    fetchJson(`${base}/orders?limit=100`, { headers })
  ]);

  const products = (Array.isArray(pRes.data) ? pRes.data : (pRes.data?.products || [])).map(p => normalizeProduct({
    externalId: String(p.externalId || p.id),
    sku: p.sku || p.externalId || `ERL-${p.id}`,
    name: p.name,
    price: p.price ? (p.price > 1000 ? p.price / 100 : p.price) : 0,
    qty: p.stock ?? 0,
    ean: p.ean || ''
  }, store, nowIso));

  const orders = (Array.isArray(oRes.data) ? oRes.data : (oRes.data?.orders || [])).map(o => normalizeOrder({
    externalId: String(o.id),
    orderNumber: String(o.id),
    cust: [o.deliveryAddress?.firstName, o.deliveryAddress?.lastName].filter(Boolean).join(' ') || 'Klient Erli',
    street: o.deliveryAddress?.address || 'ul. Erli 1',
    zip: o.deliveryAddress?.zip || '00-001',
    city: o.deliveryAddress?.city || 'Warszawa',
    cc: o.deliveryAddress?.country || 'PL',
    items: (o.items || []).map(li => ({
      sku: li.sku || li.externalId || `ERL-${li.id}`,
      name: li.name || 'Produkt Erli',
      qty: li.quantity || 1,
      price: li.unitPrice ? (li.unitPrice > 1000 ? li.unitPrice / 100 : li.unitPrice) : 0
    })),
    carrier: o.delivery?.name || 'InPost',
    pay: 'Przelew',
    status: o.status === 'shipped' || o.status === 'completed' ? 'sent' : 'new',
    createdAt: o.createdAt,
    totalAmount: o.totalPrice ? (o.totalPrice > 1000 ? o.totalPrice / 100 : o.totalPrice) : 0
  }, store, nowIso));

  return { products, orders };
}

async function customConnector(store, action) {
  const cfg = store.credentials || {};
  const prodUrl = cleanBaseUrl(cfg.productsUrl);
  if (!prodUrl) throw new Error('Podaj URL endpointu produktów (JSON) dla własnego sklepu.');
  const headers = {};
  if (cfg.authHeaderName && cfg.authHeaderValue) {
    headers[String(cfg.authHeaderName).trim()] = String(cfg.authHeaderValue).trim();
  }

  if (action === 'test') {
    const r = await fetchJson(prodUrl, { headers });
    const list = Array.isArray(r.data) ? r.data : (r.data?.products || r.data?.items || r.data?.data || []);
    return { ok: true, shopName: store.name, ms: r.ms, message: `Endpoint JSON odpowiada (${Array.isArray(list) ? list.length : 0} pozycji).` };
  }

  const nowIso = new Date().toISOString();
  const pRes = await fetchJson(prodUrl, { headers });
  const rawProds = Array.isArray(pRes.data) ? pRes.data : (pRes.data?.products || pRes.data?.items || pRes.data?.data || []);
  const products = rawProds.map((p, idx) => normalizeProduct({
    externalId: String(p.id ?? p.externalId ?? p.sku ?? idx + 1),
    sku: p.sku || p.code,
    name: p.name || p.title,
    description: p.description || '',
    cat: p.category || p.cat,
    price: p.price ?? p.amount ?? 0,
    qty: p.qty ?? p.quantity ?? p.stock ?? 0,
    currency: p.currency || 'PLN',
    ean: p.ean || '',
    img: p.img || p.imageUrl || p.image || '',
    imageUrl: p.img || p.imageUrl || p.image || ''
  }, store, nowIso));

  let orders = [];
  const ordUrl = cleanBaseUrl(cfg.ordersUrl);
  if (ordUrl) {
    const oRes = await fetchJson(ordUrl, { headers });
    const rawOrds = Array.isArray(oRes.data) ? oRes.data : (oRes.data?.orders || oRes.data?.items || oRes.data?.data || []);
    orders = rawOrds.map((o, idx) => normalizeOrder({
      externalId: String(o.id ?? o.externalId ?? o.orderNumber ?? idx + 1),
      orderNumber: o.orderNumber || o.number || o.id,
      cust: o.customer || o.cust || o.buyer || 'Klient API',
      street: o.street || o.address?.street || 'ul. API 1',
      zip: o.zip || o.address?.zip || '00-001',
      city: o.city || o.address?.city || 'Warszawa',
      cc: o.cc || o.country || 'PL',
      items: o.items || o.products || [],
      carrier: o.carrier || o.shipping || 'InPost',
      pay: o.payment || o.pay || 'Przelew',
      status: o.status || 'new',
      createdAt: o.createdAt || o.date,
      totalAmount: o.totalAmount ?? o.total,
      currency: o.currency || 'PLN'
    }, store, nowIso));
  }

  return { products, orders };
}

/* ==================== Generator realistycznych sklepów testowych (Demo) ==================== */

const DEMO_CATALOG_BY_PLATFORM = {
  shopify: {
    products: [
      { sku: 'SHP-MUG-01', name: 'Kubek termiczny Nordic 450 ml (czarny)', cat: 'Dom', price: 89, qty: 42, min: 12 },
      { sku: 'SHP-LAMP-02', name: 'Lampka biurkowa LED z ładowarką Qi', cat: 'Biuro', price: 179, qty: 18, min: 8 },
      { sku: 'SHP-BOT-03', name: 'Butelka filtrująca Active 700 ml', cat: 'Sport', price: 69, qty: 65, min: 15 },
      { sku: 'SHP-HUB-04', name: 'Hub USB-C 8w1 Aluminium 4K HDMI', cat: 'Elektronika', price: 149, qty: 24, min: 10 }
    ],
    orders: [
      { orderNumber: '1042', cust: 'M. Kowalczyk', street: 'ul. Mokotowska 14/6', zip: '00-561', city: 'Warszawa', cc: 'PL', carrier: 'InPost', pay: 'BLIK', status: 'new', prio: true, items: [{ sku: 'SHP-LAMP-02', qty: 1 }, { sku: 'SHP-MUG-01', qty: 2 }] },
      { orderNumber: '1043', cust: 'A. Szymańska', street: 'ul. Długa 82', zip: '80-831', city: 'Gdańsk', cc: 'PL', carrier: 'DPD', pay: 'Karta', status: 'pack', items: [{ sku: 'SHP-HUB-04', qty: 1 }] },
      { orderNumber: '1044', cust: 'L. Weber', street: 'Friedrichstr. 94', zip: '10117', city: 'Berlin', cc: 'DE', carrier: 'DHL', pay: 'Karta', status: 'sent', items: [{ sku: 'SHP-BOT-03', qty: 3 }] }
    ]
  },
  woocommerce: {
    products: [
      { sku: 'WOO-DESK-01', name: 'Podkładka filcowa na biurko 90×40 cm', cat: 'Biuro', price: 74, qty: 54, min: 15 },
      { sku: 'WOO-SER-02', name: 'Serum witaminowe C+E 30 ml BIO', cat: 'Kosmetyki', price: 92, qty: 19, min: 10 },
      { sku: 'WOO-MAT-03', name: 'Mata korek + kauczuk do pilatesu', cat: 'Sport', price: 165, qty: 14, min: 6 },
      { sku: 'WOO-ORG-04', name: 'Organizer bambusowy na kable i zasilacze', cat: 'Dom', price: 59, qty: 38, min: 10 }
    ],
    orders: [
      { orderNumber: '5512', cust: 'K. Majewski', street: 'ul. Karmelicka 27', zip: '31-131', city: 'Kraków', cc: 'PL', carrier: 'InPost', pay: 'Przelew', status: 'new', items: [{ sku: 'WOO-DESK-01', qty: 2 }, { sku: 'WOO-ORG-04', qty: 1 }] },
      { orderNumber: '5513', cust: 'Z. Wróbel', street: 'ul. Świdnicka 19', zip: '50-066', city: 'Wrocław', cc: 'PL', carrier: 'DPD', pay: 'BLIK', status: 'new', prio: true, items: [{ sku: 'WOO-SER-02', qty: 2 }] },
      { orderNumber: '5514', cust: 'P. Dudek', street: 'ul. Półwiejska 32', zip: '61-888', city: 'Poznań', cc: 'PL', carrier: 'InPost', pay: 'BLIK', status: 'sent', items: [{ sku: 'WOO-MAT-03', qty: 1 }] }
    ]
  },
  allegro: {
    products: [
      { sku: 'ALG-CHG-01', name: 'Ładowarka sieciowa GaN 100W 3×USB-C', cat: 'Elektronika', price: 139, qty: 68, min: 20 },
      { sku: 'ALG-CBL-02', name: 'Kabel USB-C 240W w oplocie 2 m (zestaw 2 szt.)', cat: 'Elektronika', price: 44, qty: 140, min: 40 },
      { sku: 'ALG-DIF-03', name: 'Nawilżacz powietrza ultradźwiękowy 3 L', cat: 'Dom', price: 129, qty: 22, min: 10 },
      { sku: 'ALG-KRM-04', name: 'Krem regenerujący do rąk z mocznikiem 100 ml', cat: 'Kosmetyki', price: 29, qty: 85, min: 25 }
    ],
    orders: [
      { orderNumber: '882104', cust: 'T. Piotrowski', street: 'ul. Piotrkowska 115', zip: '90-430', city: 'Łódź', cc: 'PL', carrier: 'InPost', pay: 'BLIK', status: 'new', smart: true, prio: true, items: [{ sku: 'ALG-CHG-01', qty: 1 }, { sku: 'ALG-CBL-02', qty: 2 }] },
      { orderNumber: '882105', cust: 'N. Górska', street: 'ul. Marszałkowska 88', zip: '00-517', city: 'Warszawa', cc: 'PL', carrier: 'InPost', pay: 'Przelew', status: 'pack', smart: true, items: [{ sku: 'ALG-DIF-03', qty: 1 }] },
      { orderNumber: '882106', cust: 'R. Kaczmarek', street: 'ul. 3 Maja 12', zip: '40-096', city: 'Katowice', cc: 'PL', carrier: 'DPD', pay: 'Pobranie', status: 'new', items: [{ sku: 'ALG-KRM-04', qty: 3 }] }
    ]
  },
  temu: {
    products: [
      { sku: 'TMU-LED-01', name: 'Taśma LED RGBIC 5 m z pilotem i aplikacją', cat: 'Dom', price: 49, qty: 95, min: 25 },
      { sku: 'TMU-ORG-02', name: 'Zestaw 6 pojemników próżniowych do kuchni', cat: 'Dom', price: 64, qty: 34, min: 10 },
      { sku: 'TMU-BAN-03', name: 'Zestaw gum oporowych 5 poziomów + worek', cat: 'Sport', price: 39, qty: 76, min: 20 },
      { sku: 'TMU-STN-04', name: 'Składany stojak aluminiowy pod laptopa 11–17"', cat: 'Biuro', price: 54, qty: 48, min: 15 }
    ],
    orders: [
      { orderNumber: 'EU90211', cust: 'W. Rutkowska', street: 'ul. Grunwaldzka 44', zip: '80-241', city: 'Gdańsk', cc: 'PL', carrier: 'InPost', pay: 'Karta', status: 'new', items: [{ sku: 'TMU-LED-01', qty: 2 }, { sku: 'TMU-STN-04', qty: 1 }] },
      { orderNumber: 'EU90212', cust: 'J. Nowakowski', street: 'ul. Krakowska 5', zip: '35-111', city: 'Rzeszów', cc: 'PL', carrier: 'DPD', pay: 'BLIK', status: 'pack', items: [{ sku: 'TMU-ORG-02', qty: 1 }] }
    ]
  },
  aliexpress: {
    products: [
      { sku: 'ALI-TWS-01', name: 'Słuchawki dokanałowe ANC Pro Bluetooth 5.4', cat: 'Elektronika', price: 119, qty: 52, min: 15 },
      { sku: 'ALI-PWR-02', name: 'Power bank MagSafe 10000 mAh 22.5W', cat: 'Elektronika', price: 109, qty: 29, min: 10 },
      { sku: 'ALI-SKP-03', name: 'Skakanka treningowa stalowa z łożyskami', cat: 'Sport', price: 34, qty: 64, min: 15 }
    ],
    orders: [
      { orderNumber: '81944201', cust: 'D. Pawlak', street: 'ul. Lipowa 18', zip: '15-427', city: 'Białystok', cc: 'PL', carrier: 'DHL', pay: 'Karta', status: 'new', items: [{ sku: 'ALI-TWS-01', qty: 1 }, { sku: 'ALI-PWR-02', qty: 1 }] },
      { orderNumber: '81944202', cust: 'E. Sikora', street: 'ul. Kościuszki 9', zip: '20-006', city: 'Lublin', cc: 'PL', carrier: 'InPost', pay: 'BLIK', status: 'sent', items: [{ sku: 'ALI-SKP-03', qty: 2 }] }
    ]
  },
  ebay: {
    products: [
      { sku: 'EBY-MIC-01', name: 'Mikrofon pojemnościowy USB Studio Podcast', cat: 'Elektronika', price: 219, qty: 16, min: 5 },
      { sku: 'EBY-ROL-02', name: 'Wałek rehabilitacyjny EPP 45 cm (twardy)', cat: 'Sport', price: 59, qty: 31, min: 10 },
      { sku: 'EBY-NOT-03', name: 'Notatnik skórzany A5 kropkowany 120 g', cat: 'Biuro', price: 48, qty: 44, min: 12 }
    ],
    orders: [
      { orderNumber: '24-11820', cust: 'M. Fischer', street: 'Alexanderplatz 7', zip: '10178', city: 'Berlin', cc: 'DE', carrier: 'DHL', pay: 'PayPal', status: 'new', prio: true, items: [{ sku: 'EBY-MIC-01', qty: 1 }] },
      { orderNumber: '24-11821', cust: 'H. Novák', street: 'Václavské nám. 22', zip: '110 00', city: 'Praga', cc: 'CZ', carrier: 'UPS', pay: 'PayPal', status: 'pack', items: [{ sku: 'EBY-NOT-03', qty: 3 }] }
    ]
  }
};

function getDemoSeedForStore(store) {
  const base = DEMO_CATALOG_BY_PLATFORM[store.platform];
  if (base) return base;
  const pref = makePrefix(store.platform);
  const pName = getPlatformMeta(store.platform)?.name || store.platform;
  return {
    products: [
      { sku: `${pref}-PRO-01`, name: `Zestaw prezentowy ${pName} Home`, cat: 'Dom', price: 115, qty: 36, min: 10 },
      { sku: `${pref}-PRO-02`, name: `Akcesorium biurowe ${pName} Premium`, cat: 'Biuro', price: 69, qty: 28, min: 8 },
      { sku: `${pref}-PRO-03`, name: `Głośnik mobilny ${pName} Mini`, cat: 'Elektronika', price: 135, qty: 19, min: 6 }
    ],
    orders: [
      { orderNumber: `${Math.floor(4100 + Math.random() * 800)}`, cust: 'A. Kowalska', street: 'ul. Słoneczna 12', zip: '02-797', city: 'Warszawa', cc: 'PL', carrier: 'InPost', pay: 'BLIK', status: 'new', items: [{ sku: `${pref}-PRO-01`, qty: 1 }, { sku: `${pref}-PRO-02`, qty: 1 }] },
      { orderNumber: `${Math.floor(5100 + Math.random() * 800)}`, cust: 'M. Zieliński', street: 'ul. Ogrodowa 4', zip: '30-001', city: 'Kraków', cc: 'PL', carrier: 'DPD', pay: 'Przelew', status: 'pack', items: [{ sku: `${pref}-PRO-03`, qty: 1 }] }
    ]
  };
}

function buildDemoStoreData(store) {
  const nowIso = new Date().toISOString();
  const seed = getDemoSeedForStore(store);
  // Dodaj krótki sufiks konta, jeśli użytkownik podłączył więcej niż 1 sklep testowy tej samej platformy
  const suffix = store.accountTag ? `-${store.accountTag}` : '';
  const products = seed.products.map((p, i) => normalizeProduct({
    externalId: `demo-${store.platform}-${i + 1}${suffix}`,
    sku: `${p.sku}${suffix}`,
    name: p.name,
    cat: p.cat,
    price: p.price,
    qty: p.qty,
    min: p.min,
    currency: 'PLN'
  }, store, nowIso));

  const bySku = Object.fromEntries(products.map(p => [p.sku, p]));
  const orders = seed.orders.map((o, i) => normalizeOrder({
    externalId: `demo-ord-${store.platform}-${o.orderNumber}${suffix}`,
    orderNumber: `${o.orderNumber}${suffix}`,
    cust: o.cust,
    street: o.street,
    zip: o.zip,
    city: o.city,
    cc: o.cc,
    carrier: o.carrier,
    pay: o.pay,
    status: o.status,
    prio: Boolean(o.prio),
    smart: Boolean(o.smart),
    items: o.items.map(it => {
      const fullSku = `${it.sku}${suffix}`;
      const prod = bySku[fullSku];
      return { sku: fullSku, name: prod?.name || fullSku, qty: it.qty, price: prod?.price || 59 };
    }),
    currency: 'PLN'
  }, store, nowIso));

  return { products, orders };
}

export function generateDemoOrder(store, existingProducts = []) {
  const nowIso = new Date().toISOString();
  const demoCustomers = [
    ['K. Wiśniewski', 'ul. Złota 44', '00-120', 'Warszawa', 'PL'],
    ['M. Kamińska', 'ul. Floriańska 18', '31-021', 'Kraków', 'PL'],
    ['P. Dąbrowski', 'ul. Święty Marcin 29', '61-806', 'Poznań', 'PL'],
    ['A. Lewandowska', 'ul. Rajska 10', '80-850', 'Gdańsk', 'PL'],
    ['T. Wójcik', 'ul. Oławska 15', '50-123', 'Wrocław', 'PL']
  ];
  const pickCust = demoCustomers[Math.floor(Math.random() * demoCustomers.length)];
  const pool = existingProducts.length ? existingProducts : buildDemoStoreData(store).products;
  const p1 = pool[Math.floor(Math.random() * pool.length)];
  const p2 = pool.length > 1 && Math.random() > 0.45 ? pool.find(x => x.sku !== p1.sku) : null;
  const items = [{ sku: p1.sku, name: p1.name, qty: 1 + Math.floor(Math.random() * 2), price: p1.price }];
  if (p2) items.push({ sku: p2.sku, name: p2.name, qty: 1, price: p2.price });
  const num = String(Math.floor(10000 + Math.random() * 89999));
  return normalizeOrder({
    externalId: `demo-live-${Date.now()}-${num}`,
    orderNumber: num,
    cust: pickCust[0],
    street: pickCust[1],
    zip: pickCust[2],
    city: pickCust[3],
    cc: pickCust[4],
    items,
    carrier: WMS_CARRIERS[Math.floor(Math.random() * WMS_CARRIERS.length)],
    pay: ['BLIK', 'Karta', 'Przelew'][Math.floor(Math.random() * 3)],
    status: 'new',
    prio: Math.random() > 0.65,
    smart: store.platform === 'allegro',
    currency: 'PLN'
  }, store, nowIso);
}

/* ==================== Główne funkcje wywoływane przez server.mjs ==================== */

const CONNECTOR_MAP = {
  shopify: shopifyConnector,
  woocommerce: woocommerceConnector,
  allegro: allegroConnector,
  temu: temuConnector,
  aliexpress: aliexpressConnector,
  ebay: ebayConnector,
  amazon: amazonConnector,
  emag: emagConnector,
  prestashop: prestashopConnector,
  shoper: shoperConnector,
  zalando: zalandoConnector,
  erli: erliConnector,
  custom: customConnector
};

export async function testStoreConnection(store, onTokenRefresh) {
  if (store.mode === 'demo') {
    return {
      ok: true,
      mode: 'demo',
      shopName: store.name,
      ms: 18,
      message: `Sklep testowy „${store.name}” (${getPlatformMeta(store.platform)?.name || store.platform}) jest gotowy do synchronizacji.`
    };
  }
  const fn = CONNECTOR_MAP[store.platform];
  if (!fn) throw new Error(`Nieobsługiwana platforma: ${store.platform}`);
  return fn(store, 'test', onTokenRefresh);
}

export async function syncStoreNow(store, onTokenRefresh) {
  if (store.mode === 'demo') {
    return buildDemoStoreData(store);
  }
  const fn = CONNECTOR_MAP[store.platform];
  if (!fn) throw new Error(`Nieobsługiwana platforma: ${store.platform}`);
  return fn(store, 'sync', onTokenRefresh);
}

/* ==================== Publikacja i aktualizacja produktów (Write API) ==================== */

const MAX_DESCRIPTION_CHARS = 8000;
const MAX_PRODUCT_GALLERY_IMAGES = 6;

function stripUnsafeControlChars(raw) {
  return String(raw || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

function sliceUtf16Safe(str, maxChars) {
  const s = String(str || '');
  if (s.length <= maxChars) return s;
  let cut = s.slice(0, maxChars);
  const lastCode = cut.charCodeAt(cut.length - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    cut = cut.slice(0, -1);
  }
  return cut;
}

function escapeHtmlText(raw) {
  return stripUnsafeControlChars(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SPEC_HEADING_RE = /\b(parametr\w*|specyfikacj\w*|dane\s+technicz\w*|wymiar\w*|rozmiar\w*|skład\w*|waga|szczegół\w*\s+technicz\w*|zawartość\s+zestawu|w\s+zestawie|technische\s+daten|spezifikation\w*|abmessung\w*|maße|lieferumfang|wady|uszkodzeni\w*|uwagi|mängel)\b/i;
const CODE_PARAM_PREFIX_RE = /^(?:ean|gtin|sku|isbn|mpn|asin|kod(?:\s+producenta|\s+produktu)?)\s*:/i;
const LEADING_LIST_SYMBOL_RE = /^(?:✅|✔|☑|✓|❌|✖|⚠|⭐|🔹|🔸|👉|▶|•)/u;
const PLAIN_KV_LINE_RE = /^([A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźżÄÖÜäöüß0-9][A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźżÄÖÜäöüß0-9 ./()_-]{1,36}):\s+(\S.+)$/;

function renderInlineBoldSafe(rawLine, boldTag = 'b') {
  const src = stripUnsafeControlChars(rawLine);
  const re = /\*\*([^\n*]+(?:\*(?!\*)[^\n*]+)*)\*\*/g;
  let out = '';
  let lastIdx = 0;
  let match;
  while ((match = re.exec(src)) !== null) {
    const inner = match[1];
    if (!inner.trim()) continue;
    if (match.index > lastIdx) {
      out += escapeHtmlText(src.slice(lastIdx, match.index));
    }
    out += `<${boldTag}>${escapeHtmlText(inner.trim())}</${boldTag}>`;
    lastIdx = re.lastIndex;
  }
  if (lastIdx < src.length) {
    out += escapeHtmlText(src.slice(lastIdx));
  }
  return out;
}

function stripInlineBoldMarkers(rawLine) {
  return stripUnsafeControlChars(rawLine)
    .replace(/\*\*([^\n*]+(?:\*(?!\*)[^\n*]+)*)\*\*/g, (_m, inner) => (inner.trim() ? inner.trim() : _m))
    .trim();
}

function formatKeyValueInline(rawLine, boldTag = 'b') {
  const trimmed = String(rawLine || '').trim();
  if (trimmed.includes('**')) return renderInlineBoldSafe(trimmed, boldTag);
  const kv = trimmed.match(PLAIN_KV_LINE_RE);
  if (kv && !/^https?$/i.test(kv[1].trim())) {
    return `<${boldTag}>${escapeHtmlText(kv[1].trim())}:</${boldTag}> ${renderInlineBoldSafe(kv[2].trim(), boldTag)}`;
  }
  return renderInlineBoldSafe(trimmed, boldTag);
}

function formatBulletItemHtml(rawItem, { isSpecSection = false, boldTag = 'b' } = {}) {
  const trimmed = String(rawItem || '').trim();
  if (!trimmed) return '';
  const isCodeLine = CODE_PARAM_PREFIX_RE.test(trimmed);
  if (isSpecSection || isCodeLine) {
    return formatKeyValueInline(trimmed, boldTag);
  }
  const hasLeadingSymbol = LEADING_LIST_SYMBOL_RE.test(trimmed);
  const formatted = renderInlineBoldSafe(trimmed, boldTag);
  return hasLeadingSymbol ? formatted : `✅ ${formatted}`;
}

function parseStructuredDescription(description, fallbackName = '') {
  const rawDesc = sliceUtf16Safe(stripUnsafeControlChars(description).replace(/\r\n?/g, '\n'), MAX_DESCRIPTION_CHARS).trim();
  const fallback = sliceUtf16Safe(stripUnsafeControlChars(fallbackName), 300).trim();
  const source = rawDesc || fallback || 'Produkt z katalogu Magazyn WMS.';

  const lines = source.split('\n');
  const sections = [];
  let currentSection = { heading: '', headingLevel: 0, blocks: [] };
  let paraLines = [];
  let listType = null; // 'ul' | 'ol'
  let listItems = [];

  const flushParagraph = () => {
    if (!paraLines.length) return;
    const isSpec = SPEC_HEADING_RE.test(currentSection.heading);
    const allKv = paraLines.length >= (isSpec ? 2 : 3)
      && paraLines.every(l => PLAIN_KV_LINE_RE.test(l) && !/^https?:/i.test(l));
    if (allKv) {
      currentSection.blocks.push({ type: 'kv_list', items: [...paraLines] });
    } else {
      currentSection.blocks.push({ type: 'p', lines: [...paraLines] });
    }
    paraLines = [];
  };

  const flushList = () => {
    if (!listItems.length || !listType) return;
    currentSection.blocks.push({ type: listType, items: [...listItems] });
    listItems = [];
    listType = null;
  };

  const hasSectionContent = sec => Boolean(sec.heading || sec.blocks.length);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+?)(?:\s+#+)?$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length;
      const cleanHeading = stripInlineBoldMarkers(headingMatch[2]);
      if (!cleanHeading) continue;
      if (level <= 2) {
        if (hasSectionContent(currentSection)) {
          sections.push(currentSection);
        }
        currentSection = { heading: cleanHeading, headingLevel: level, blocks: [] };
      } else {
        currentSection.blocks.push({ type: 'subheading', text: cleanHeading });
      }
      continue;
    }

    const ulMatch = line.match(/^(?:[-•]|\*(?!\*))\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push(ulMatch[1].trim());
      continue;
    }

    const olMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push(olMatch[1].trim());
      continue;
    }

    flushList();
    paraLines.push(line);
  }

  flushParagraph();
  flushList();
  if (hasSectionContent(currentSection)) {
    sections.push(currentSection);
  }

  if (!sections.length) {
    sections.push({
      heading: '',
      headingLevel: 0,
      blocks: [{ type: 'p', lines: [fallback || 'Produkt z katalogu Magazyn WMS.'] }]
    });
  }
  return sections;
}

function renderBlockForStoreHtml(block, isSpecSection) {
  if (block.type === 'subheading') {
    return `<h3>${escapeHtmlText(block.text)}</h3>`;
  }
  if (block.type === 'ul') {
    const lis = block.items
      .map(it => formatBulletItemHtml(it, { isSpecSection, boldTag: 'strong' }))
      .filter(Boolean)
      .map(html => `<li>${html}</li>`)
      .join('');
    return lis ? `<ul>${lis}</ul>` : '';
  }
  if (block.type === 'ol') {
    const lis = block.items
      .map(it => renderInlineBoldSafe(it, 'strong'))
      .filter(Boolean)
      .map(html => `<li>${html}</li>`)
      .join('');
    return lis ? `<ol>${lis}</ol>` : '';
  }
  if (block.type === 'kv_list') {
    const lis = block.items
      .map(it => formatKeyValueInline(it, 'strong'))
      .filter(Boolean)
      .map(html => `<li>${html}</li>`)
      .join('');
    return lis ? `<ul>${lis}</ul>` : '';
  }
  if (block.type === 'p') {
    const renderedLines = block.lines
      .map(l => (isSpecSection ? formatKeyValueInline(l, 'strong') : renderInlineBoldSafe(l, 'strong')))
      .filter(Boolean);
    return renderedLines.length ? `<p>${renderedLines.join('<br/>')}</p>` : '';
  }
  return '';
}

export function buildSafeProductHtml(description, fallbackName = '') {
  const sections = parseStructuredDescription(description, fallbackName);
  const parts = [];
  for (const sec of sections) {
    const isSpec = SPEC_HEADING_RE.test(sec.heading);
    if (sec.heading) {
      // W sklepach (Shopify / WooCommerce / Shoper) nagłówek H1 jest zarezerwowany dla tytułu strony produktu w motywie.
      parts.push(`<h2>${escapeHtmlText(sec.heading)}</h2>`);
    }
    for (const block of sec.blocks) {
      const html = renderBlockForStoreHtml(block, isSpec);
      if (html) parts.push(html);
    }
  }
  return parts.length ? parts.join('\n') : `<p>${escapeHtmlText(fallbackName || 'Produkt z katalogu Magazyn WMS.')}</p>`;
}

function renderBlockForAllegroHtml(block, isSpecSection) {
  // Allegro dozwolony podzbiór HTML: wyłącznie h1, h2, p, ul, ol, li, b (małe litery, zero atrybutów, bez <br> i bez tagów wewnątrz h1/h2).
  if (block.type === 'subheading') {
    return `<h2>${escapeHtmlText(block.text)}</h2>`;
  }
  if (block.type === 'ul') {
    const lis = block.items
      .map(it => formatBulletItemHtml(it, { isSpecSection, boldTag: 'b' }))
      .filter(Boolean)
      .map(html => `<li>${html}</li>`)
      .join('');
    return lis ? `<ul>${lis}</ul>` : '';
  }
  if (block.type === 'ol') {
    const lis = block.items
      .map(it => renderInlineBoldSafe(it, 'b'))
      .filter(Boolean)
      .map(html => `<li>${html}</li>`)
      .join('');
    return lis ? `<ol>${lis}</ol>` : '';
  }
  if (block.type === 'kv_list') {
    const lis = block.items
      .map(it => formatKeyValueInline(it, 'b'))
      .filter(Boolean)
      .map(html => `<li>${html}</li>`)
      .join('');
    return lis ? `<ul>${lis}</ul>` : '';
  }
  if (block.type === 'p') {
    return block.lines
      .map(l => (isSpecSection ? formatKeyValueInline(l, 'b') : renderInlineBoldSafe(l, 'b')))
      .filter(Boolean)
      .map(html => `<p>${html}</p>`)
      .join('');
  }
  return '';
}

function renderAllegroSectionText(sec) {
  const isSpec = SPEC_HEADING_RE.test(sec.heading);
  const parts = [];
  if (sec.heading) {
    const hTag = sec.headingLevel === 1 ? 'h1' : 'h2';
    parts.push(`<${hTag}>${escapeHtmlText(sec.heading)}</${hTag}>`);
  }
  for (const block of sec.blocks) {
    const html = renderBlockForAllegroHtml(block, isSpec);
    if (html) parts.push(html);
  }
  return parts.join('');
}

export function buildSafeAllegroHtml(description, fallbackName = '') {
  const sections = parseStructuredDescription(description, fallbackName);
  const html = sections.map(renderAllegroSectionText).filter(Boolean).join('');
  return html || `<p>${escapeHtmlText(fallbackName || 'Produkt z katalogu Magazyn WMS.')}</p>`;
}

export function buildAllegroDescriptionSections(description, fallbackName = '', productImageUrls = [], brandLogoUrl = '') {
  const parsedSections = parseStructuredDescription(description, fallbackName);
  const cleanProductUrls = [];
  for (const rawUrl of (Array.isArray(productImageUrls) ? productImageUrls : [])) {
    const u = String(rawUrl || '').trim();
    if (u && !cleanProductUrls.includes(u)) cleanProductUrls.push(u);
    if (cleanProductUrls.length >= MAX_PRODUCT_GALLERY_IMAGES) break;
  }
  const cleanBrandLogoUrl = cleanProductUrls.length > 0 ? String(brandLogoUrl || '').trim() : '';

  const outSections = [];

  // Jeśli dostępna jest osobna grafika logo marki (7. element z brandLogo:true) oraz co najmniej 1 zdjęcie produktu:
  // umieść ją jako osobną pełnoszerokościową sekcję IMAGE nad tekstem (nigdy jako miniaturę oferty).
  if (cleanBrandLogoUrl) {
    outSections.push({ items: [{ type: 'IMAGE', url: cleanBrandLogoUrl }] });
  }

  let workingSections = parsedSections;
  // Gdy opis nie używa nagłówków ## (1 sekcja), ale ma wiele akapitów/list i mamy zdjęcia galerii — podziel bloki, aby przeplatać je ze zdjęciami.
  if (workingSections.length === 1 && !workingSections[0].heading && workingSections[0].blocks.length > 1 && cleanProductUrls.length > 0) {
    const rawBlocks = workingSections[0].blocks;
    const groupedBlocks = [];
    for (let i = 0; i < rawBlocks.length; i++) {
      const cur = rawBlocks[i];
      const next = rawBlocks[i + 1];
      // Krótki jednowierszowy wstęp zakończony dwukropkiem trzymaj razem z listą pod spodem.
      if (
        cur.type === 'p'
        && cur.lines.length === 1
        && /:\s*$/.test(cur.lines[0])
        && next
        && (next.type === 'ul' || next.type === 'ol' || next.type === 'kv_list')
      ) {
        groupedBlocks.push({ heading: '', headingLevel: 0, blocks: [cur, next] });
        i++;
      } else {
        groupedBlocks.push({ heading: '', headingLevel: 0, blocks: [cur] });
      }
    }
    if (groupedBlocks.length > 1) {
      workingSections = groupedBlocks;
    }
  }

  const ALLEGRO_MAX_TEXT_BYTES = 39500;
  let usedTextBytes = 0;
  let imgCursor = 0;
  let sideToggle = 0; // 0 => [TEXT, IMAGE], 1 => [IMAGE, TEXT]

  const fitAllegroHtmlBudget = (html, budget) => {
    if (Buffer.byteLength(html, 'utf8') <= budget) return html;
    // Przycinaj wyłącznie na poziomie kompletnych bloków top-level (<h1..</h1>, <h2..</h2>, <p..</p>, <ul..</ul>, <ol..</ol>)
    const blocks = html.match(/<(?:h1|h2|p|ul|ol)>[\s\S]*?<\/(?:h1|h2|p|ul|ol)>/g) || [];
    let acc = '';
    for (const b of blocks) {
      if (Buffer.byteLength(acc + b, 'utf8') <= budget) {
        acc += b;
      } else if (!acc && b.startsWith('<p>')) {
        // Pojedynczy gigantyczny akapit pełen encji (&quot;): przytnij bezpiecznie czysty tekst
        const plain = b.replace(/<\/?(?:p|b)>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        let lo = 0;
        let hi = plain.length;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          const cand = `<p>${escapeHtmlText(sliceUtf16Safe(plain, mid))}</p>`;
          if (Buffer.byteLength(cand, 'utf8') <= budget) lo = mid;
          else hi = mid - 1;
        }
        if (lo > 0) acc = `<p>${escapeHtmlText(sliceUtf16Safe(plain, lo))}</p>`;
        break;
      } else {
        break;
      }
    }
    return acc;
  };

  for (let i = 0; i < workingSections.length; i++) {
    const remainingBudget = ALLEGRO_MAX_TEXT_BYTES - usedTextBytes;
    if (remainingBudget < 32) break;
    const sec = workingSections[i];
    const rawHtml = renderAllegroSectionText(sec);
    if (!rawHtml) continue;
    const html = fitAllegroHtmlBudget(rawHtml, remainingBudget);
    if (!html) break;
    usedTextBytes += Buffer.byteLength(html, 'utf8');

    // Samodzielny tytuł główny (# Tytuł bez treści pod spodem przed kolejnym ##) — pełna szerokość.
    const isStandaloneMainTitle = sec.headingLevel === 1 && sec.blocks.length === 0 && workingSections.length > 1;
    if (isStandaloneMainTitle || imgCursor >= cleanProductUrls.length) {
      outSections.push({ items: [{ type: 'TEXT', content: html }] });
      continue;
    }

    const txtItem = { type: 'TEXT', content: html };
    const imgItem = { type: 'IMAGE', url: cleanProductUrls[imgCursor++] };
    outSections.push({
      items: sideToggle % 2 === 0 ? [txtItem, imgItem] : [imgItem, txtItem]
    });
    sideToggle++;
  }

  // Pozostałe niewykorzystane jeszcze zdjęcia galerii dołącz w parach 2-kolumnowych (lub pojedynczo na końcu).
  while (imgCursor < cleanProductUrls.length && outSections.length < 98) {
    const firstUrl = cleanProductUrls[imgCursor++];
    if (imgCursor < cleanProductUrls.length) {
      const secondUrl = cleanProductUrls[imgCursor++];
      outSections.push({
        items: [
          { type: 'IMAGE', url: firstUrl },
          { type: 'IMAGE', url: secondUrl }
        ]
      });
    } else {
      outSections.push({ items: [{ type: 'IMAGE', url: firstUrl }] });
    }
  }

  if (!outSections.length) {
    outSections.push({
      items: [{ type: 'TEXT', content: `<p>${escapeHtmlText(fallbackName || 'Produkt z katalogu Magazyn WMS.')}</p>` }]
    });
  }

  return outSections.slice(0, 100);
}

function detectBinaryImageMime(buf, declaredMime = '', filename = '') {
  if (Buffer.isBuffer(buf) && buf.length >= 12) {
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (
      buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
      && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
    ) {
      return 'image/webp';
    }
  }
  const m = String(declaredMime || '').trim().toLowerCase();
  if (m === 'image/jpg' || m === 'image/jpeg') return 'image/jpeg';
  if (m === 'image/png') return 'image/png';
  if (m === 'image/webp') return 'image/webp';
  const extMatch = String(filename || '').toLowerCase().match(/\.(png|jpe?g|webp)$/);
  if (extMatch) {
    if (extMatch[1] === 'png') return 'image/png';
    if (extMatch[1] === 'webp') return 'image/webp';
    return 'image/jpeg';
  }
  return 'image/png';
}

function extFromImageMime(mime) {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  return 'png';
}

function sanitizeImageFilename(rawFilename, sku, index, mime, isBrandLogo = false) {
  const ext = extFromImageMime(mime);
  const safeSku = String(sku || 'product').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'product';
  const raw = String(rawFilename || '').trim().split(/[\\/]/).pop() || '';
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  if (cleaned) {
    const withoutExt = cleaned.replace(/\.(png|jpe?g|webp|gif|bmp)$/i, '').slice(0, 64) || `${safeSku}-${index + 1}`;
    return `${withoutExt}.${ext}`;
  }
  return isBrandLogo ? `${safeSku}-brand-logo.${ext}` : `${safeSku}-${index + 1}.${ext}`;
}

function normalizeSingleGalleryEntry(entry, sku, index) {
  if (!entry || typeof entry !== 'object') return null;
  const brandLogo = entry.brandLogo === true;

  let buf = null;
  let base64 = '';
  let declaredMime = String(entry.mime || '').trim();

  if (Buffer.isBuffer(entry.buffer)) {
    buf = entry.buffer;
  } else if (entry.buffer instanceof Uint8Array) {
    buf = Buffer.from(entry.buffer);
  } else if (entry.buffer && entry.buffer.type === 'Buffer' && Array.isArray(entry.buffer.data)) {
    buf = Buffer.from(entry.buffer.data);
  }

  if (typeof entry.base64 === 'string' && entry.base64.trim()) {
    const rawB64 = entry.base64.trim();
    const dataUrlMatch = rawB64.match(/^data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
    const cleanB64 = (dataUrlMatch ? dataUrlMatch[2] : rawB64).replace(/\s+/g, '');
    if (dataUrlMatch && !declaredMime) declaredMime = dataUrlMatch[1];
    if (cleanB64) {
      if (!buf) {
        try { buf = Buffer.from(cleanB64, 'base64'); } catch { buf = null; }
      }
      base64 = buf && buf.length ? buf.toString('base64') : '';
    }
  } else if (buf && buf.length) {
    base64 = buf.toString('base64');
  }

  if (buf && buf.length > 0 && base64) {
    const mime = detectBinaryImageMime(buf, declaredMime, entry.filename);
    const filename = sanitizeImageFilename(entry.filename, sku, index, mime, brandLogo);
    return {
      kind: 'binary',
      buffer: buf,
      base64,
      mime,
      filename,
      brandLogo
    };
  }

  const rawUrl = String(entry.url || '').trim();
  if (rawUrl && /^https?:\/\/\S+$/i.test(rawUrl)) {
    try {
      const parsed = new URL(rawUrl);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.username && !parsed.password) {
        return {
          kind: 'url',
          url: parsed.toString(),
          brandLogo
        };
      }
    } catch { /* ignore invalid URL */ }
  }

  return null;
}

export function normalizeGalleryOptions(input = {}, options = {}) {
  const sku = input.sku || 'product';
  const hasExplicitGallery = Array.isArray(options?.gallery);

  if (hasExplicitGallery) {
    if (options.gallery.length === 0) {
      return {
        hasExplicitGallery: true,
        explicitEmpty: true,
        productImages: [],
        brandLogoImage: null
      };
    }
    const productImages = [];
    let brandLogoImage = null;
    for (let i = 0; i < options.gallery.length; i++) {
      const norm = normalizeSingleGalleryEntry(options.gallery[i], sku, i);
      if (!norm) continue;
      if (norm.brandLogo) {
        brandLogoImage = norm;
      } else if (productImages.length < MAX_PRODUCT_GALLERY_IMAGES) {
        productImages.push(norm);
      }
    }
    return {
      hasExplicitGallery: true,
      explicitEmpty: false,
      productImages,
      brandLogoImage
    };
  }

  // Kompatybilność wsteczna, gdy options.gallery nie zostało przekazane
  const productImages = [];
  if (options?.imageBase64 || options?.imageBuffer) {
    const legacyBin = normalizeSingleGalleryEntry({
      base64: options.imageBase64,
      buffer: options.imageBuffer,
      mime: options.imageMime,
      filename: options.imageFilename,
      brandLogo: false
    }, sku, 0);
    if (legacyBin) productImages.push(legacyBin);
  } else if (input.publicImgUrl) {
    const legacyUrl = normalizeSingleGalleryEntry({ url: input.publicImgUrl, brandLogo: false }, sku, 0);
    if (legacyUrl) productImages.push(legacyUrl);
  }

  return {
    hasExplicitGallery: false,
    explicitEmpty: false,
    productImages,
    brandLogoImage: null
  };
}

function isPriceOrStockOnlyUpdate(options = {}) {
  return Boolean(
    options?.inventoryOnly === true
    || options?.priceStockOnly === true
    || options?.stockOnly === true
    || options?.priceOnly === true
  );
}

function normalizeWriteInput(product = {}, options = {}) {
  const sku = String(product.sku || '').trim();
  const name = String(product.name || product.title || sku || 'Produkt WMS').trim().slice(0, 180);
  const description = sliceUtf16Safe(stripUnsafeControlChars(product.description || '').trim(), MAX_DESCRIPTION_CHARS);
  const cat = String(product.cat || product.category || 'Dom').trim().slice(0, 80);
  const rawPrice = options.price !== undefined && options.price !== null && options.price !== ''
    ? options.price
    : (product.price ?? 0);
  const priceNum = Number(String(rawPrice).replace(',', '.'));
  const price = Number.isFinite(priceNum) && priceNum >= 0 ? Math.round(priceNum * 100) / 100 : 0;
  const rawQty = options.qty !== undefined && options.qty !== null ? options.qty : (product.qty ?? 0);
  const qty = Math.max(0, Math.round(Number(rawQty) || 0));
  const rawKg = product.kg ?? product.weightKg ?? product.weight ?? 0.45;
  const kgNum = Number(String(rawKg).replace(',', '.'));
  const kg = Number.isFinite(kgNum) && kgNum >= 0 ? Math.round(kgNum * 1000) / 1000 : 0.45;
  const rawEan = product.ean || (Array.isArray(product.eans) ? (product.eans[0]?.code ?? product.eans[0]) : '') || '';
  const ean = String(rawEan).replace(/\D/g, '').slice(0, 14);
  const currency = String(options.currency || product.currency || 'PLN').trim().toUpperCase() || 'PLN';
  const publishMode = options.publishMode === 'draft' ? 'draft' : 'active';
  const publicImgUrl = [options.imageUrl, product.img, product.imageUrl]
    .map(v => String(v || '').trim())
    .find(v => /^https?:\/\//i.test(v)) || '';
  return { sku, name, brand: String(product.brand || '').trim().slice(0, 100), description, cat, price, qty, rawQty, kg, ean, currency, publishMode, publicImgUrl };
}

const SHOPIFY_STAGE_LABELS = {
  preflight: 'weryfikacja dostępu',
  location: 'wybór lokalizacji',
  duplicate_check: 'sprawdzenie duplikatu SKU',
  product_lookup: 'odczyt produktu',
  variant_lookup: 'odczyt wariantu',
  product_create: 'utworzenie produktu',
  product_update: 'aktualizacja produktu',
  images_update: 'aktualizacja galerii zdjęć',
  variant_update: 'aktualizacja wariantu',
  inventory_check: 'porównanie stanu w sklepie',
  inventory_set: 'ustawienie stanu magazynowego'
};

function extractShopifyErrorDetail(err) {
  const raw = err?.rawBody;
  let detail = '';
  if (raw && typeof raw === 'object') {
    if (typeof raw.errors === 'string') detail = raw.errors;
    else if (Array.isArray(raw.errors)) detail = raw.errors.map(e => e?.message || String(e)).join('; ');
    else if (raw.errors && typeof raw.errors === 'object') {
      detail = Object.entries(raw.errors)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
        .join('; ');
    } else if (raw.error_description) detail = String(raw.error_description);
    else if (raw.error) detail = typeof raw.error === 'string' ? raw.error : JSON.stringify(raw.error);
    else if (raw.message) detail = String(raw.message);
  }
  if (!detail) detail = String(err?.message || '');
  return redactShopifySecrets(detail).replace(/\s+/g, ' ').trim().slice(0, 260);
}

function buildShopifyStageError(stage, err, { partial = null, prefix = '' } = {}) {
  const status = Number(err?.status || 0);
  const stageLabel = SHOPIFY_STAGE_LABELS[stage] || stage;
  const detail = extractShopifyErrorDetail(err);
  let hint = '';

  if (status === 403) {
    if (stage === 'product_create' || stage === 'product_update' || stage === 'images_update' || stage === 'variant_update') {
      hint = 'Wymagane uprawnienie: write_products (sprawdź zakresy aplikacji w Shopify Dev Dashboard -> Wersje -> Wydaj i odśwież instalację).';
    } else if (stage === 'product_lookup' || stage === 'variant_lookup' || stage === 'duplicate_check') {
      hint = 'Wymagane uprawnienie: read_products.';
    } else if (stage === 'location') {
      hint = 'Sprawdź, czy aplikacja ma dostęp do listy magazynów (read_locations).';
    } else if (stage === 'inventory_set') {
      hint = 'Wymagane uprawnienie: write_inventory oraz aktywna przypisana lokalizacja magazynowa.';
    }
  } else if (status === 401) {
    hint = 'Token dostępu Shopify jest nieprawidłowy lub wygasł — sprawdź poświadczenia i powtórz test połączenia.';
  } else if (status === 404) {
    if (stage === 'product_lookup' || stage === 'product_update' || stage === 'images_update') {
      hint = 'Produkt o podanym ID nie istnieje już w Shopify (mógł zostać usunięty) — wykonaj synchronizację sklepu w WMS.';
    } else if (stage === 'variant_lookup' || stage === 'variant_update') {
      hint = 'Wariant o podanym ID nie istnieje w Shopify — wykonaj synchronizację sklepu w WMS.';
    } else if (stage === 'inventory_set') {
      hint = 'Nie znaleziono pozycji magazynowej (inventory_item_id) lub wskazanej lokalizacji w Shopify.';
    }
  } else if (status === 422) {
    if (stage === 'inventory_set') {
      hint = 'Shopify odrzuciło aktualizację stanu dla wybranej lokalizacji (sprawdź śledzenie stanów i przypisanie produktu do magazynu).';
    } else if (stage === 'images_update') {
      hint = 'Shopify odrzuciło plik lub adres URL zdjęcia w galerii (dozwolone PNG/JPEG/WEBP, publiczny adres HTTP/HTTPS).';
    }
  }

  const codePart = status ? `, kod: ${status}` : '';
  const lead = prefix ? `${prefix} ` : '';
  const parts = [`${lead}Błąd Shopify (etap: ${stageLabel}${codePart}): ${detail || 'nieznany błąd'}.`];
  if (hint) parts.push(hint);

  const out = new Error(parts.join(' '));
  out.status = status || 500;
  out.stage = stage;
  if (partial && (partial.externalId || partial.variantId || partial.inventoryItemId)) {
    out.partial = {
      externalId: String(partial.externalId || ''),
      variantId: String(partial.variantId || ''),
      inventoryItemId: String(partial.inventoryItemId || ''),
      externalUrl: String(partial.externalUrl || '')
    };
  }
  return out;
}

function escapeGraphqlSearchTerm(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function createShopifyWriteContext(store, onTokenRefresh) {
  const cfg = store.credentials || {};
  const base = cfg.apiBaseUrl ? cleanBaseUrl(cfg.apiBaseUrl) : normalizeShopifyBaseUrl(cfg.shopDomain);
  if (!base) throw new Error('Podaj domenę sklepu Shopify (np. twoj-sklep.myshopify.com).');

  let rawToken = String(cfg.accessToken || '').trim();
  const clientId = String(cfg.clientId || '').trim();
  let clientSecret = String(cfg.clientSecret || '').trim();
  if (rawToken.startsWith('shpss_')) {
    if (!clientSecret) clientSecret = rawToken;
    rawToken = '';
  }

  let token = rawToken;
  let freshlyMinted = false;
  const canRefresh = Boolean(clientId && clientSecret);

  const ensureToken = async (forceRefresh = false) => {
    if (!forceRefresh && token) return token;
    if (canRefresh) {
      const minted = await requestShopifyClientCredentialsToken(base, clientId, clientSecret);
      token = minted.accessToken;
      freshlyMinted = true;
      if (typeof onTokenRefresh === 'function') {
        try { onTokenRefresh({ accessToken: token, clientSecret }); } catch { /* ignore */ }
      }
      return token;
    }
    if (clientSecret && !clientId) {
      throw new Error('Brakuje ID klienta (Client ID) z Shopify Dev Dashboard. Wklej oba pola: ID klienta oraz Klucz tajny klienta.');
    }
    throw new Error('Podaj ID klienta i Klucz tajny klienta z Shopify Dev Dashboard (albo starszy token Admin API shpat_...).');
  };

  const api = `${base}/admin/api/${SHOPIFY_API_VERSION}`;

  /**
   * Preflight przed jakimkolwiek zapisem:
   * - sprawdza rzeczywiste uprawnienia (currentAppInstallation.accessScopes) oraz lokalizacje w GraphQL,
   * - przy 401 lub braku wymaganych zakresów i dostępnych client credentials wykonuje JEDNORAZOWE odświeżenie tokena i ponowny odczyt preflight,
   * - NIGDY nie powtarza mutacji zapisu (POST/PUT),
   * - weryfikuje wybór lokalizacji przed tworzeniem produktu (nie zgaduje przy wielu lokalizacjach).
   */
  const runWritePreflight = async ({ requiredScopes = SHOPIFY_WRITE_REQUIRED_SCOPES } = {}) => {
    await ensureToken(false);

    const readPreflight = async activeToken => {
      try {
        return await fetchShopifyPreflight(api, activeToken, { includeShopAndOrders: false });
      } catch (gErr) {
        if (gErr?.status === 401) throw gErr;
        // Fallback REST wyłącznie gdy mock/proxy nie obsługuje GraphQL (404/405/501)
        if (gErr?.status === 404 || gErr?.status === 405 || gErr?.status === 501) {
          let restLocs = [];
          let restLocErr = '';
          try {
            const lr = await fetchJson(`${api}/locations.json`, { headers: { 'X-Shopify-Access-Token': activeToken } });
            restLocs = (lr.data?.locations || [])
              .filter(l => l.active !== false)
              .map(l => ({ id: stripShopifyGid(l.id), name: String(l.name || '').trim() }));
          } catch (le) {
            if (le?.status === 401) throw le;
            restLocErr = extractShopifyErrorDetail(le);
          }
          return {
            ms: 0,
            shop: null,
            errors: [],
            scopes: null,
            locations: restLocs,
            scopesError: '',
            locationsError: restLocErr,
            graphqlSupported: false
          };
        }
        throw buildShopifyStageError('preflight', gErr);
      }
    };

    let pf;
    try {
      pf = await readPreflight(token);
    } catch (err) {
      if (err?.status === 401 && canRefresh && !freshlyMinted) {
        await ensureToken(true);
        try {
          pf = await readPreflight(token);
        } catch (retryErr) {
          throw buildShopifyStageError('preflight', retryErr);
        }
      } else {
        throw err?.stage ? err : buildShopifyStageError('preflight', err);
      }
    }

    const computeMissing = scopes => shopifyMissingScopes(scopes, requiredScopes, pf.locationsError);

    let missing = computeMissing(pf.scopes);
    if (missing.length > 0 && canRefresh && !freshlyMinted) {
      await ensureToken(true);
      try {
        pf = await readPreflight(token);
      } catch (retryErr) {
        throw buildShopifyStageError('preflight', retryErr);
      }
      missing = computeMissing(pf.scopes);
    }

    if (missing.length > 0) {
      const e = new Error(
        `Shopify nie przyznało dostępu do ${missing.join(', ')}. Dodaj brakujący zakres w Dev Dashboard, wydaj wersję i zaakceptuj zmianę w sklepie. Zapis wstrzymany przed zmianą produktu.`
      );
      e.status = 403;
      e.stage = 'preflight';
      e.missingScopes = missing;
      throw e;
    }

    if (!Array.isArray(pf.scopes)) {
      throw Object.assign(new Error('Nie udało się potwierdzić dostępu do Shopify. Zapis wstrzymany.'), {stage:'preflight', status:502});
    }
    const targetLocation = resolveShopifyTargetLocation(pf.locations, cfg.locationId, {
      locationsError: pf.locationsError,
      graphqlSupported: pf.graphqlSupported
    });

    return {
      token,
      targetLocation,
      locations: pf.locations,
      graphqlSupported: pf.graphqlSupported
    };
  };

  return { base, api, cfg, runWritePreflight };
}

function validateShopifyStockQty(rawQty) {
  const n = Number(rawQty);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
    const err = new Error(`Nieprawidłowy stan magazynowy do zapisu w Shopify (etap: weryfikacja stanu, kod: 400): wartość „${rawQty}” musi być liczbą całkowitą >= 0.`);
    err.status = 400;
    err.stage = 'preflight';
    throw err;
  }
  return n;
}

async function checkShopifyDuplicateSku(api, activeToken, base, sku) {
  const cleanSku = String(sku || '').trim();
  if (!cleanSku) return null;

  const query = `query FindVariantBySku($q: String!) {
    productVariants(first: 20, query: $q) {
      nodes {
        id
        legacyResourceId
        sku
        title
        product {
          id
          legacyResourceId
          title
          handle
        }
      }
    }
  }`;

  let gRes;
  try {
    gRes = await shopifyGraphql(api, activeToken, query, { q: `sku:"${escapeGraphqlSearchTerm(cleanSku)}"` });
  } catch (err) {
    throw buildShopifyStageError('duplicate_check', err);
  }

  const gqlErrors = Array.isArray(gRes.data?.errors) ? gRes.data.errors : [];
  const nodes = gRes.data?.data?.productVariants?.nodes;
  if (!Array.isArray(nodes) || gqlErrors.length) {
    const isDenied = gqlErrors.some(e => e?.extensions?.code === 'ACCESS_DENIED' || /access denied/i.test(String(e?.message || '')));
    throw buildShopifyStageError('duplicate_check', Object.assign(new Error(gqlErrors.map(e => e.message).join('; ')), { status: isDenied ? 403 : 400 }));
  }

  if (nodes.length >= 20) throw Object.assign(new Error('Niejednoznaczny wynik wyszukiwania SKU. Sprawdź oferty w Shopify.'),{status:409,stage:'duplicate_check'});
  const wanted = cleanSku.toLowerCase();
  const exact = (nodes || []).find(n => String(n?.sku || '').trim().toLowerCase() === wanted);
  if (!exact) return null;

  const existingProdId = stripShopifyGid(exact.product?.legacyResourceId || exact.product?.id || '');
  const existingVarId = stripShopifyGid(exact.legacyResourceId || exact.id || '');
  const existingTitle = String(exact.product?.title || exact.title || cleanSku).trim();
  const existingUrl = exact.product?.handle ? `${base}/products/${exact.product.handle}` : '';

  const err = new Error(
    `Produkt o SKU „${cleanSku}” już istnieje w sklepie Shopify („${existingTitle}”, ID produktu: ${existingProdId || '—'}, ID wariantu: ${existingVarId || '—'}) (etap: sprawdzenie duplikatu SKU, kod: 409). Zablokowano tworzenie duplikatu — wykonaj synchronizację sklepu w WMS, aby powiązać istniejący produkt, i dopiero wtedy go aktualizuj.`
  );
  err.status = 409;
  err.code = 'DUPLICATE_SKU';
  err.stage = 'duplicate_check';
  err.existing = {
    externalId: existingProdId,
    variantId: existingVarId,
    externalUrl: existingUrl,
    sku: String(exact.sku || cleanSku)
  };
  throw err;
}

async function shopifySetInventoryLevel(api, token, inventoryItemId, locationId, qty, { partial = null, productAlreadySaved = false } = {}) {
  const cleanItemId = stripShopifyGid(inventoryItemId);
  const cleanLocId = stripShopifyGid(locationId);
  if (!cleanItemId) {
    const err = new Error(
      `${productAlreadySaved ? 'Produkt został zapisany w Shopify, ale zabrakło inventory_item_id wariantu.' : 'Brak inventory_item_id wariantu.'} Błąd Shopify (etap: ustawienie stanu magazynowego, kod: 422): nie można ustawić stanu.`
    );
    err.status = 422;
    err.stage = 'inventory_set';
    if (partial) err.partial = partial;
    throw err;
  }
  if (!cleanLocId) {
    const err = new Error(
      `${productAlreadySaved ? 'Produkt został zapisany w Shopify, ale brakuje ID lokalizacji.' : 'Brak ID lokalizacji Shopify.'} Błąd Shopify (etap: wybór lokalizacji, kod: 400).`
    );
    err.status = 400;
    err.stage = 'location';
    if (partial) err.partial = partial;
    throw err;
  }

  const headers = { 'X-Shopify-Access-Token': token };
  try {
    const saved = await fetchJson(`${api}/inventory_levels/set.json`, {
      method: 'POST',
      headers,
      body: {
        location_id: /^\d+$/.test(cleanLocId) ? Number(cleanLocId) : cleanLocId,
        inventory_item_id: /^\d+$/.test(cleanItemId) ? Number(cleanItemId) : cleanItemId,
        available: qty
      }
    });
    const level = saved.data?.inventory_level;
    if (!level || level.available !== qty || String(level.location_id) !== cleanLocId || String(level.inventory_item_id) !== cleanItemId) {
      throw Object.assign(new Error('Shopify nie potwierdziło docelowego stanu. Zsynchronizuj sklep przed kolejną próbą.'), {status:502});
    }
    return true;
  } catch (err) {
    const prefix = productAlreadySaved
      ? `Produkt zapisano w Shopify (ID: ${partial?.externalId || '—'}), ale ustawienie stanu (${qty} szt., lokalizacja ID: ${cleanLocId}) nie powiodło się.`
      : `Ustawienie stanu (${qty} szt., lokalizacja ID: ${cleanLocId}) nie powiodło się.`;
    throw buildShopifyStageError('inventory_set', err, { partial, prefix });
  }
}

function buildShopifyImagesPayload(productImages = []) {
  return productImages.map((img, idx) => (
    img.kind === 'binary'
      ? { attachment: img.base64, filename: img.filename, position: idx + 1 }
      : { src: img.url, position: idx + 1 }
  ));
}

function normalizeImageComparisonUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    // Shopify CDN dopisuje parametr cache ?v=1234567890
    u.searchParams.delete('v');
    u.hash = '';
    return u.toString().replace(/\/+$/, '');
  } catch {
    return s.split('#')[0].replace(/[?&]v=\d+/g, '').replace(/\/+$/, '');
  }
}

function matchExistingShopifyImage(desired, existingList, claimedIds) {
  if (!Array.isArray(existingList) || !existingList.length) return null;
  if (desired.kind === 'url') {
    const targetNorm = normalizeImageComparisonUrl(desired.url);
    for (const ex of existingList) {
      const exId = stripShopifyGid(ex?.id || '');
      if (exId && claimedIds.has(exId)) continue;
      if (normalizeImageComparisonUrl(ex?.src || '') === targetNorm) {
        return ex;
      }
    }
    return null;
  }
  // Dla plików lokalnych z niezmiennym sufiksem skrótu WMS (np. prod-a1b2c3d4.png) unikaj ponownego duplikowania przy edycji opisu/ceny
  if (desired.kind === 'binary' && /-[0-9a-f]{8}\.(?:png|jpe?g|webp)$/i.test(desired.filename || '')) {
    const m = desired.filename.match(/^(.+)\.(png|jpe?g|webp)$/i);
    if (m) {
      const stemEsc = m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const extEsc = m[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pathRe = new RegExp(`/${stemEsc}(?:_[a-z0-9-]+)?\\.${extEsc}$`, 'i');
      for (const ex of existingList) {
        const exId = stripShopifyGid(ex?.id || '');
        if (exId && claimedIds.has(exId)) continue;
        try {
          const pathname = new URL(String(ex?.src || '')).pathname;
          if (pathRe.test(pathname)) return ex;
        } catch { /* ignore */ }
      }
    }
  }
  return null;
}

async function syncShopifyGalleryNonDestructive(api, headers, productId, gallery, existingImagesFromPut, { partial = null } = {}) {
  const desired = gallery.productImages; // brandLogo jest zawsze odfiltrowane poza Allegro
  if (!desired.length) return;

  let existingList = Array.isArray(existingImagesFromPut) ? existingImagesFromPut : null;
  let subEndpointSupported = Array.isArray(existingImagesFromPut);
  if (!existingList) {
    try {
      const imgListRes = await fetchJson(`${api}/products/${encodeURIComponent(productId)}/images.json`, { headers });
      if (Array.isArray(imgListRes.data?.images)) {
        existingList = imgListRes.data.images;
        subEndpointSupported = true;
      }
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        throw buildShopifyStageError('images_update', err, {
          partial,
          prefix: `Zaktualizowano produkt w Shopify (ID: ${productId}), ale odczyt galerii nie powiódł się.`
        });
      }
      existingList = [];
    }
  }

  const claimedIds = new Set();

  for (let idx = 0; idx < desired.length; idx++) {
    const item = desired[idx];
    const targetPos = idx + 1;
    const matched = matchExistingShopifyImage(item, existingList, claimedIds);
    if (matched) {
      const exId = stripShopifyGid(matched.id || '');
      if (exId) claimedIds.add(exId);
      // W trybie kompatybilności bez options.gallery nie wymuszaj zmian pozycji istniejącej wielozdjęciowej galerii
      if (!gallery.hasExplicitGallery && desired.length === 1) continue;
      if (exId && Number(matched.position) !== targetPos) {
        try {
          await fetchJson(`${api}/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(exId)}.json`, {
            method: 'PUT',
            headers,
            body: {
              image: {
                id: /^\d+$/.test(exId) ? Number(exId) : exId,
                position: targetPos
              }
            }
          });
        } catch (err) {
          throw buildShopifyStageError('images_update', err, {
            partial,
            prefix: `Zaktualizowano produkt w Shopify (ID: ${productId}), ale zmiana kolejności zdjęcia (ID: ${exId}) nie powiodła się.`
          });
        }
      }
      continue;
    }

    const imageBody = item.kind === 'binary'
      ? { attachment: item.base64, filename: item.filename, position: targetPos }
      : { src: item.url, position: targetPos };

    try {
      const created = await fetchJson(`${api}/products/${encodeURIComponent(productId)}/images.json`, {
        method: 'POST',
        headers,
        body: { image: imageBody }
      });
      subEndpointSupported = true;
      const newImg = created.data?.image;
      if (newImg?.id) {
        claimedIds.add(stripShopifyGid(newImg.id));
        existingList.push(newImg);
      }
    } catch (err) {
      // Fallback wyłącznie dla prostych atrap testowych nieobsługujących sub-endpointu /images.json (gdy PUT /products nie zwrócił tablicy images)
      if (!subEndpointSupported && (err?.status === 404 || err?.status === 405 || err?.status === 501)) {
        try {
          await fetchJson(`${api}/products/${encodeURIComponent(productId)}.json`, {
            method: 'PUT',
            headers,
            body: {
              product: {
                id: /^\d+$/.test(productId) ? Number(productId) : productId,
                images: buildShopifyImagesPayload(desired)
              }
            }
          });
          return;
        } catch (putErr) {
          throw buildShopifyStageError('images_update', putErr, {
            partial,
            prefix: `Zaktualizowano produkt w Shopify (ID: ${productId}), ale zapis galerii zdjęć nie powiódł się.`
          });
        }
      }
      throw buildShopifyStageError('images_update', err, {
        partial,
        prefix: `Zaktualizowano produkt w Shopify (ID: ${productId}), ale dodanie zdjęcia #${targetPos} do galerii nie powiodło się.`
      });
    }
  }
}

async function publishProductShopify(store, input, options, onTokenRefresh) {
  const qty = validateShopifyStockQty(input.rawQty ?? input.qty);
  const gallery = normalizeGalleryOptions(input, options);
  const { base, api, runWritePreflight } = createShopifyWriteContext(store, onTokenRefresh);

  // 1. Preflight przed tworzeniem: uprawnienia (write_products, write_inventory) + weryfikacja lokalizacji (z 1x auto-refresh przy 401/braku zakresów)
  const { token: activeToken, targetLocation, graphqlSupported } = await runWritePreflight({
    requiredScopes: SHOPIFY_WRITE_REQUIRED_SCOPES
  });

  // 2. Ochrona przed duplikatem: GraphQL productVariants po dokładnym SKU PRZED POST /products.json
  if (graphqlSupported) {
    await checkShopifyDuplicateSku(api, activeToken, base, input.sku);
  }

  // 3. Tworzenie produktu (NIGDY nie powtarzane automatycznie!)
  const headers = { 'X-Shopify-Access-Token': activeToken };
  const productPayload = {
    title: input.name,
    body_html: buildSafeProductHtml(input.description, input.name),
    product_type: input.cat,
    ...(input.brand ? { vendor: input.brand } : {}),
    status: input.publishMode === 'draft' ? 'draft' : 'active',
    variants: [
      {
        sku: input.sku,
        price: String(input.price.toFixed(2)),
        ...(input.ean ? { barcode: input.ean } : {}),
        weight: input.kg,
        weight_unit: 'kg',
        inventory_management: 'shopify'
      }
    ]
  };
  if (gallery.productImages.length > 0) {
    productPayload.images = buildShopifyImagesPayload(gallery.productImages);
  }

  let res;
  try {
    res = await fetchJson(`${api}/products.json`, {
      method: 'POST',
      headers,
      body: { product: productPayload }
    });
  } catch (err) {
    throw buildShopifyStageError('product_create', err);
  }

  const prod = res.data?.product || res.data || {};
  const variant = Array.isArray(prod.variants) && prod.variants[0] ? prod.variants[0] : {};
  const externalId = stripShopifyGid(prod.id || '');
  const variantId = stripShopifyGid(variant.id || '');
  const inventoryItemId = stripShopifyGid(variant.inventory_item_id || '');
  const externalUrl = prod.handle ? `${base}/products/${prod.handle}` : '';
  const partial = { externalId, variantId, inventoryItemId, externalUrl };

  // 4. Ustawienie stanu magazynowego — błąd NIE jest ignorowany, zwraca err.partial do zapisania powiązania przez serwer
  await shopifySetInventoryLevel(api, activeToken, inventoryItemId, targetLocation.id, qty, {
    partial,
    productAlreadySaved: true
  });

  return {
    externalId,
    variantId,
    inventoryItemId,
    externalUrl,
    locationId: targetLocation.id,
    status: 'published'
  };
}

async function updateProductShopify(store, input, linkInfo, options, onTokenRefresh) {
  const qty = validateShopifyStockQty(input.rawQty ?? input.qty);
  const inventoryOnly = options?.inventoryOnly === true || options?.stockOnly === true;
  const priceStockOnly = !inventoryOnly && (options?.priceStockOnly === true || options?.priceOnly === true);
  const gallery = normalizeGalleryOptions(input, options);
  const { base, api, runWritePreflight } = createShopifyWriteContext(store, onTokenRefresh);

  // 1. Preflight przed zapisem: przy inventoryOnly wymagamy write_inventory, przy pełnej edycji lub zmianie ceny write_products + write_inventory
  const { token: activeToken, targetLocation, locations } = await runWritePreflight({
    requiredScopes: inventoryOnly
      ? ['write_inventory']
      : (options?.priceOnly === true ? ['write_products'] : SHOPIFY_WRITE_REQUIRED_SCOPES)
  });

  const headers = { 'X-Shopify-Access-Token': activeToken };
  let productId = stripShopifyGid(linkInfo?.productId || linkInfo?.externalId || '');
  let variantId = stripShopifyGid(linkInfo?.variantId || '');
  let inventoryItemId = stripShopifyGid(linkInfo?.inventoryItemId || '');
  let resolvedVariantSku = '';
  let resolvedHandle = '';
  let resolvedExistingImages = null;

  const resolveFromVariant = async vId => {
    let vRes;
    try {
      vRes = await fetchJson(`${api}/variants/${encodeURIComponent(vId)}.json`, { headers });
    } catch (err) {
      throw buildShopifyStageError('variant_lookup', err);
    }
    const v = vRes.data?.variant || vRes.data || {};
    if (v.product_id) productId = stripShopifyGid(v.product_id);
    if (v.id) variantId = stripShopifyGid(v.id);
    if (v.inventory_item_id) inventoryItemId = stripShopifyGid(v.inventory_item_id);
    if (v.sku !== undefined && v.sku !== null) resolvedVariantSku = String(v.sku).trim();
  };

  const resolveFromProduct = async pId => {
    const pRes = await fetchJson(`${api}/products/${encodeURIComponent(pId)}.json`, { headers });
    const p = pRes.data?.product || pRes.data || {};
    if (p.id) productId = stripShopifyGid(p.id);
    if (p.handle) resolvedHandle = String(p.handle);
    if (Array.isArray(p.images)) resolvedExistingImages = p.images;
    const v0 = Array.isArray(p.variants) && p.variants[0] ? p.variants[0] : null;
    if (v0?.id) variantId = stripShopifyGid(v0.id);
    if (v0?.inventory_item_id) inventoryItemId = stripShopifyGid(v0.inventory_item_id);
    if (v0?.sku !== undefined && v0?.sku !== null) resolvedVariantSku = String(v0.sku).trim();
  };

  // Obsługa starszych powiązań: linkInfo.variantId bez externalId, albo externalId będące starym variantId
  if (!productId && variantId) {
    await resolveFromVariant(variantId);
  } else if (productId && variantId && productId === variantId) {
    try {
      await resolveFromVariant(variantId);
    } catch (vErr) {
      if (vErr?.status === 404) {
        try { await resolveFromProduct(productId); } catch (pErr) { throw buildShopifyStageError('product_lookup', pErr); }
      } else {
        throw vErr;
      }
    }
  } else if (productId && !variantId) {
    try {
      await resolveFromProduct(productId);
    } catch (pErr) {
      if (pErr?.status === 404) {
        await resolveFromVariant(productId);
      } else {
        throw buildShopifyStageError('product_lookup', pErr);
      }
    }
  } else if ((inventoryOnly || priceStockOnly) && variantId && (!inventoryItemId || !resolvedVariantSku)) {
    // W trybie inventoryOnly / priceStockOnly zweryfikuj wariant przed zapisem
    await resolveFromVariant(variantId);
  }

  if (!productId && !variantId) {
    const err = new Error('Brak identyfikatora produktu ani wariantu Shopify do aktualizacji (etap: odczyt produktu, kod: 400).');
    err.status = 400;
    err.stage = 'product_lookup';
    throw err;
  }

  // Tryb inventoryOnly: wyłącznie weryfikacja SKU wariantu i ustawienie stanu (bez PUT /products i PUT /variants!)
  if (inventoryOnly) {
    if (variantId && !resolvedVariantSku) {
      await resolveFromVariant(variantId);
    } else if (!variantId && productId) {
      try {
        await resolveFromProduct(productId);
      } catch (pErr) {
        throw buildShopifyStageError('product_lookup', pErr);
      }
    }
    const expectedSku = String(input.sku || '').trim();
    if (!expectedSku || !resolvedVariantSku || resolvedVariantSku !== expectedSku || !inventoryItemId || variantId !== stripShopifyGid(linkInfo.variantId)) {
      const err = new Error(
        `Niezgodność SKU wariantu w Shopify (etap: odczyt wariantu, kod: 409): w WMS jest „${expectedSku}”, a wariant ID ${variantId || '—'} w Shopify ma SKU „${resolvedVariantSku}”. Zablokowano zmianę stanu — wykonaj synchronizację sklepu.`
      );
      err.status = 409;
      err.code = 'SKU_MISMATCH';
      err.stage = 'variant_lookup';
      throw err;
    }

    if (options.expectedQty !== undefined) {
      const stale = () => Object.assign(new Error('Stan lub magazyn Shopify uległ zmianie. Zsynchronizuj sklep i sprawdź ponownie.'), { status: 409, stage: 'inventory_check' });
      if (locations.length !== 1 || String(options.expectedLocationId) !== targetLocation.id) throw stale();
      const query = new URLSearchParams({ inventory_item_ids: inventoryItemId, location_ids: targetLocation.id });
      let levels;
      try {
        levels = (await fetchJson(api + '/inventory_levels.json?' + query, { headers })).data?.inventory_levels;
      } catch (e) { throw buildShopifyStageError('inventory_check', e); }
      if (levels?.length !== 1 || String(levels[0].inventory_item_id) !== inventoryItemId ||
          String(levels[0].location_id) !== targetLocation.id || levels[0].available !== options.expectedQty) throw stale();
    }
    const partial = {
      externalId: productId,
      variantId,
      inventoryItemId,
      externalUrl: resolvedHandle ? `${base}/products/${resolvedHandle}` : String(linkInfo?.externalUrl || '')
    };
    await shopifySetInventoryLevel(api, activeToken, inventoryItemId, targetLocation.id, qty, {
      partial,
      productAlreadySaved: false
    });
    return {
      externalId: productId,
      variantId,
      inventoryItemId,
      externalUrl: partial.externalUrl,
      locationId: targetLocation.id,
      inventoryOnly: true,
      status: 'updated'
    };
  }

  // Tryb priceStockOnly / priceOnly: aktualizacja wyłącznie ceny wariantu i opcjonalnie stanu (bez ruszania tytułu, opisu ani galerii!)
  if (priceStockOnly) {
    if (!variantId && productId) {
      try {
        await resolveFromProduct(productId);
      } catch (pErr) {
        throw buildShopifyStageError('product_lookup', pErr);
      }
    }
    if (!variantId) {
      const err = new Error('Brak identyfikatora wariantu Shopify do aktualizacji ceny (etap: odczyt wariantu, kod: 400).');
      err.status = 400;
      err.stage = 'variant_lookup';
      throw err;
    }
    const externalUrl = resolvedHandle ? `${base}/products/${resolvedHandle}` : String(linkInfo?.externalUrl || '');
    const partial = { externalId: productId, variantId, inventoryItemId, externalUrl };
    let vUpd;
    try {
      vUpd = await fetchJson(`${api}/variants/${encodeURIComponent(variantId)}.json`, {
        method: 'PUT',
        headers,
        body: {
          variant: {
            id: /^\d+$/.test(variantId) ? Number(variantId) : variantId,
            price: String(input.price.toFixed(2))
          }
        }
      });
    } catch (err) {
      throw buildShopifyStageError('variant_update', err, { partial });
    }
    const vObj = vUpd.data?.variant || vUpd.data || {};
    if (!inventoryItemId && vObj.inventory_item_id) {
      inventoryItemId = stripShopifyGid(vObj.inventory_item_id);
      partial.inventoryItemId = inventoryItemId;
    }
    if (options?.priceOnly !== true) {
      await shopifySetInventoryLevel(api, activeToken, inventoryItemId, targetLocation.id, qty, {
        partial,
        productAlreadySaved: true
      });
    }
    return {
      externalId: productId,
      variantId,
      inventoryItemId,
      externalUrl,
      locationId: targetLocation.id,
      priceStockOnly: true,
      status: 'updated'
    };
  }

  if (!productId) {
    const err = new Error('Nie udało się ustalić identyfikatora produktu w Shopify do aktualizacji (etap: odczyt produktu, kod: 400).');
    err.status = 400;
    err.stage = 'product_lookup';
    throw err;
  }

  // UWAGA: W PUT /products/{id}.json celowo NIE przekazujemy pola `images`, ponieważ Shopify REST API traktuje je destrukcyjnie
  // (kasuje wszystkie istniejące zdjęcia produktu nieujęte po ID). Galerię synchronizujemy bez kasowania poniżej.
  const prodPatch = {
    id: /^\d+$/.test(productId) ? Number(productId) : productId,
    title: input.name,
    body_html: buildSafeProductHtml(input.description, input.name),
    product_type: input.cat,
    ...(input.brand ? { vendor: input.brand } : {}),
    status: input.publishMode === 'draft' ? 'draft' : 'active'
  };

  let pUpd;
  try {
    pUpd = await fetchJson(`${api}/products/${encodeURIComponent(productId)}.json`, {
      method: 'PUT',
      headers,
      body: { product: prodPatch }
    });
  } catch (err) {
    throw buildShopifyStageError('product_update', err);
  }

  const updatedProd = pUpd.data?.product || pUpd.data || {};
  const firstVar = Array.isArray(updatedProd.variants)
    ? updatedProd.variants.find(v => variantId ? stripShopifyGid(v.id) === variantId : updatedProd.variants.length === 1)
    : null;
  if (!variantId && firstVar?.id) variantId = stripShopifyGid(firstVar.id);
  if (!inventoryItemId && firstVar?.inventory_item_id) inventoryItemId = stripShopifyGid(firstVar.inventory_item_id);
  const externalUrl = updatedProd.handle
    ? `${base}/products/${updatedProd.handle}`
    : (resolvedHandle ? `${base}/products/${resolvedHandle}` : String(linkInfo?.externalUrl || ''));

  const partial = { externalId: productId, variantId, inventoryItemId, externalUrl };

  if (variantId) {
    let vUpd;
    try {
      vUpd = await fetchJson(`${api}/variants/${encodeURIComponent(variantId)}.json`, {
        method: 'PUT',
        headers,
        body: {
          variant: {
            id: /^\d+$/.test(variantId) ? Number(variantId) : variantId,
            sku: input.sku,
            price: String(input.price.toFixed(2)),
            ...(input.ean ? { barcode: input.ean } : {}),
            weight: input.kg,
            weight_unit: 'kg'
          }
        }
      });
    } catch (err) {
      throw buildShopifyStageError('variant_update', err, {
        partial,
        prefix: `Zaktualizowano produkt w Shopify (ID: ${productId}), ale aktualizacja wariantu (ID: ${variantId}) nie powiodła się.`
      });
    }
    const vObj = vUpd.data?.variant || vUpd.data || {};
    if (!inventoryItemId && vObj.inventory_item_id) {
      inventoryItemId = stripShopifyGid(vObj.inventory_item_id);
      partial.inventoryItemId = inventoryItemId;
    }
  }

  await shopifySetInventoryLevel(api, activeToken, inventoryItemId, targetLocation.id, qty, {
    partial,
    productAlreadySaved: true
  });

  if (gallery.productImages.length > 0) {
    const existingImgs = Array.isArray(updatedProd.images) ? updatedProd.images : resolvedExistingImages;
    await syncShopifyGalleryNonDestructive(api, headers, productId, gallery, existingImgs, { partial });
  }

  return {
    externalId: productId,
    variantId,
    inventoryItemId,
    externalUrl,
    locationId: targetLocation.id,
    status: 'updated'
  };
}

function createAllegroWriteContext(store, onTokenRefresh) {
  const cfg = store.credentials || {};
  const isSand = cfg.environment === 'sandbox';
  const base = cleanBaseUrl(cfg.apiBaseUrl || (isSand ? 'https://api.allegro.pl.allegrosandbox.pl' : 'https://api.allegro.pl'));
  const uploadBase = cleanBaseUrl(cfg.apiBaseUrl || (isSand ? 'https://upload.allegro.pl.allegrosandbox.pl' : 'https://upload.allegro.pl'));
  const offerWebBase = isSand ? 'https://allegro.pl.allegrosandbox.pl/oferta/' : 'https://allegro.pl/oferta/';
  let token = String(cfg.accessToken || '').trim();
  if (!token) throw new Error('Brak Access Token dla Allegro. Kliknij „Autoryzuj OAuth” albo wklej własny Access Token.');

  const formatAllegroError = err => {
    const raw = err?.rawBody;
    const detail = raw?.errors?.[0]?.userMessage
      || raw?.errors?.[0]?.message
      || raw?.error_description
      || raw?.message
      || '';
    if (err?.status === 403) {
      const e = new Error(`Brak uprawnień w Allegro (403): sprawdź uprawnienia wystawiania i edycji ofert (allegro:api:sale:offers:write)${detail ? ` — ${detail}` : ''}.`);
      e.status = 403;
      return e;
    }
    if (err?.status === 422) {
      const e = new Error(`Allegro odrzuciło dane oferty (422): ${detail || err.message}`);
      e.status = 422;
      return e;
    }
    return err;
  };

  const callAllegro = async (ep, { method = 'GET', body = null, headers = {}, useUploadBase = false } = {}) => {
    const url = `${useUploadBase ? uploadBase : base}${ep}`;
    const buildHeaders = activeTok => {
      const h = {
        Authorization: `Bearer ${activeTok}`,
        Accept: 'application/vnd.allegro.public.v1+json',
        ...headers
      };
      if (body !== null && body !== undefined && !h['Content-Type'] && !h['content-type']) {
        h['Content-Type'] = 'application/vnd.allegro.public.v1+json';
      }
      return h;
    };
    try {
      return await fetchJson(url, { method, headers: buildHeaders(token), body });
    } catch (err) {
      if (err?.status === 401 && cfg.refreshToken && cfg.clientId && cfg.clientSecret) {
        const ref = await refreshAllegroToken(store);
        if (ref?.accessToken) {
          token = ref.accessToken;
          if (typeof onTokenRefresh === 'function') {
            try { onTokenRefresh(ref); } catch { /* ignore */ }
          }
          try {
            return await fetchJson(url, { method, headers: buildHeaders(token), body });
          } catch (retryErr) {
            throw formatAllegroError(retryErr);
          }
        }
      }
      throw formatAllegroError(err);
    }
  };

  return { isSand, offerWebBase, callAllegro };
}

async function resolveAllegroImageEntry(entry, callAllegro, uploadCache) {
  if (!entry) return '';
  if (entry.kind === 'binary') {
    const hashKey = `bin:${crypto.createHash('sha1').update(entry.buffer).digest('hex')}`;
    if (uploadCache.has(hashKey)) return uploadCache.get(hashKey);
    try {
      const imgRes = await callAllegro('/sale/images', {
        method: 'POST',
        headers: { 'Content-Type': String(entry.mime) },
        body: entry.buffer,
        useUploadBase: true
      });
      const loc = String(imgRes.data?.location || imgRes.data?.url || '').trim();
      if (loc) uploadCache.set(hashKey, loc);
      return loc;
    } catch {
      return '';
    }
  }
  if (entry.kind === 'url') {
    const rawUrl = String(entry.url || '').trim();
    if (!rawUrl) return '';
    const urlKey = `url:${rawUrl}`;
    if (uploadCache.has(urlKey)) return uploadCache.get(urlKey);
    // Zdjęcia już hostowane na serwerach Allegro (allegroimg.com) nie wymagają ponownego przesyłania przez /sale/images
    if (/^https?:\/\/[^/]*allegroimg\.com\//i.test(rawUrl)) {
      uploadCache.set(urlKey, rawUrl);
      return rawUrl;
    }
    try {
      const imgRes = await callAllegro('/sale/images', {
        method: 'POST',
        body: { url: rawUrl },
        useUploadBase: true
      });
      const loc = String(imgRes.data?.location || imgRes.data?.url || '').trim();
      const finalUrl = loc || rawUrl;
      uploadCache.set(urlKey, finalUrl);
      return finalUrl;
    } catch {
      // W razie braku endpointu JSON /sale/images na atrapie testowej użyj oryginalnego publicznego URL
      uploadCache.set(urlKey, rawUrl);
      return rawUrl;
    }
  }
  return '';
}

async function prepareAllegroImagesAndDescription(input, options, callAllegro) {
  const gallery = normalizeGalleryOptions(input, options);
  const uploadCache = new Map();
  const productUrls = [];

  for (const item of gallery.productImages) {
    const resolved = await resolveAllegroImageEntry(item, callAllegro, uploadCache);
    if (!resolved && Array.isArray(options?.gallery)) throw new Error('Nie udało się przesłać zdjęcia do Allegro. Sprawdź pliki w galerii.');
    if (resolved && !productUrls.includes(resolved)) {
      productUrls.push(resolved);
    }
  }

  let brandLogoUrl = '';
  // Logo marki (7. element z brandLogo:true) jest dozwolone wyłącznie wtedy, gdy mamy co najmniej 1 zdjęcie produktu (nigdy nie może być miniaturą images[0])
  if (gallery.brandLogoImage && productUrls.length > 0) {
    const resolvedLogo = await resolveAllegroImageEntry(gallery.brandLogoImage, callAllegro, uploadCache);
    if (!resolvedLogo) throw new Error('Allegro nie przyjęło logo marki. Sprawdź plik.');
    if (resolvedLogo && resolvedLogo !== productUrls[0]) {
      brandLogoUrl = resolvedLogo;
    }
  }

  let offerImages = [];
  if (productUrls.length > 0) {
    if (brandLogoUrl) {
      // Upewnij się, że logo marki zawsze znajduje się na samym końcu listy images i bez duplikatów
      const withoutLogo = productUrls.filter(u => u !== brandLogoUrl);
      if (withoutLogo.length > 0) {
        offerImages = [...withoutLogo, brandLogoUrl];
      } else {
        offerImages = [...productUrls];
        brandLogoUrl = '';
      }
    } else {
      offerImages = [...productUrls];
    }
  }

  const sectionProductUrls = brandLogoUrl ? offerImages.slice(0, -1) : offerImages;
  const sections = buildAllegroDescriptionSections(
    input.description,
    input.name,
    sectionProductUrls,
    brandLogoUrl
  );

  return { offerImages, sections };
}

async function publishProductAllegro(store, input, options, onTokenRefresh) {
  const { offerWebBase, callAllegro } = createAllegroWriteContext(store, onTokenRefresh);
  const { offerImages, sections } = await prepareAllegroImagesAndDescription(input, options, callAllegro);

  const payload = {
    name: input.name.slice(0, 75),
    description: { sections },
    sellingMode: {
      format: 'BUY_NOW',
      price: { amount: String(input.price.toFixed(2)), currency: input.currency || 'PLN' }
    },
    stock: { available: input.qty, unit: 'UNIT' },
    external: { id: input.sku },
    publication: { status: input.publishMode === 'draft' ? 'INACTIVE' : 'ACTIVE' }
  };
  if (input.ean && /^\d{8,14}$/.test(input.ean)) {
    payload.productSet = [{ product: { id: input.ean, idType: 'GTIN' } }];
  }
  if (offerImages.length > 0) {
    payload.images = offerImages;
  }

  const res = await callAllegro('/sale/product-offers', { method: 'POST', body: payload });
  const offerId = String(res.data?.id || '');
  return {
    externalId: offerId,
    externalUrl: offerId ? `${offerWebBase}${offerId}` : '',
    status: 'published'
  };
}

async function updateProductAllegro(store, input, linkInfo, options, onTokenRefresh) {
  const { offerWebBase, callAllegro } = createAllegroWriteContext(store, onTokenRefresh);
  const offerId = String(linkInfo.externalId || '').trim();
  if (!offerId) throw new Error('Brak ID oferty Allegro do aktualizacji.');

  // Aktualizacja wyłącznie ceny i/lub stanu: nie ruszaj tytułu, opisu ani galerii zdjęć
  if (isPriceOrStockOnlyUpdate(options)) {
    const partialPayload = {};
    if (options?.inventoryOnly !== true && options?.stockOnly !== true) {
      partialPayload.sellingMode = {
        price: { amount: String(input.price.toFixed(2)), currency: input.currency || 'PLN' }
      };
    }
    if (options?.priceOnly !== true) {
      partialPayload.stock = { available: input.qty };
    }
    await callAllegro(`/sale/product-offers/${encodeURIComponent(offerId)}`, { method: 'PATCH', body: partialPayload });
    return {
      externalId: offerId,
      externalUrl: String(linkInfo.externalUrl || `${offerWebBase}${offerId}`),
      status: 'updated'
    };
  }

  const { offerImages, sections } = await prepareAllegroImagesAndDescription(input, options, callAllegro);

  const payload = {
    name: input.name.slice(0, 75),
    description: { sections },
    sellingMode: {
      price: { amount: String(input.price.toFixed(2)), currency: input.currency || 'PLN' }
    },
    stock: { available: input.qty },
    external: { id: input.sku }
  };
  if (offerImages.length > 0) {
    payload.images = offerImages;
  }

  await callAllegro(`/sale/product-offers/${encodeURIComponent(offerId)}`, { method: 'PATCH', body: payload });
  return {
    externalId: offerId,
    externalUrl: String(linkInfo.externalUrl || `${offerWebBase}${offerId}`),
    status: 'updated'
  };
}

async function writeProductWooCommerce(store, input, linkInfo, isUpdate, options = {}) {
  const cfg = store.credentials || {};
  const base = cleanBaseUrl(cfg.apiBaseUrl || cfg.storeUrl);
  if (!base) throw new Error('Podaj adres sklepu WooCommerce (np. https://twojsklep.pl).');
  if (!cfg.consumerKey || !cfg.consumerSecret) throw new Error('Podaj Consumer Key (ck_...) oraz Consumer Secret (cs_...) dla WooCommerce.');
  const auth = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString('base64');
  const headers = { Authorization: `Basic ${auth}` };
  const api = `${base}/wp-json/wc/v3`;

  if (isUpdate && isPriceOrStockOnlyUpdate(options)) {
    const extId = String(linkInfo.externalId || '').trim();
    if (!extId) throw new Error('Brak identyfikatora produktu WooCommerce do aktualizacji.');
    const minPayload = {};
    if (options?.inventoryOnly !== true && options?.stockOnly !== true) {
      minPayload.regular_price = String(input.price.toFixed(2));
    }
    if (options?.priceOnly !== true) {
      minPayload.manage_stock = true;
      minPayload.stock_quantity = input.qty;
    }
    const res = await fetchJson(`${api}/products/${encodeURIComponent(extId)}`, { method: 'PUT', headers, body: minPayload });
    return {
      externalId: String(res.data?.id || extId),
      externalUrl: String(res.data?.permalink || linkInfo.externalUrl || ''),
      status: 'updated'
    };
  }

  const gallery = normalizeGalleryOptions(input, options);
  const wooImages = gallery.productImages
    .filter(img => img.kind === 'url')
    .map((img, idx) => ({ src: img.url, position: idx }));

  const payload = {
    name: input.name,
    type: 'simple',
    status: input.publishMode === 'draft' ? 'draft' : 'publish',
    regular_price: String(input.price.toFixed(2)),
    description: buildSafeProductHtml(input.description, input.name),
    sku: input.sku,
    manage_stock: true,
    stock_quantity: input.qty,
    weight: String(input.kg)
  };
  if (wooImages.length > 0) {
    payload.images = wooImages;
  }

  try {
    if (isUpdate) {
      const extId = String(linkInfo.externalId || '').trim();
      if (!extId) throw new Error('Brak identyfikatora produktu WooCommerce do aktualizacji.');
      const res = await fetchJson(`${api}/products/${encodeURIComponent(extId)}`, { method: 'PUT', headers, body: payload });
      return {
        externalId: String(res.data?.id || extId),
        externalUrl: String(res.data?.permalink || linkInfo.externalUrl || ''),
        status: 'updated'
      };
    }
    const res = await fetchJson(`${api}/products`, { method: 'POST', headers, body: payload });
    return {
      externalId: String(res.data?.id || ''),
      externalUrl: String(res.data?.permalink || ''),
      status: 'published'
    };
  } catch (err) {
    if (err?.status === 401 || err?.status === 403) {
      const e = new Error('Brak uprawnień zapisu w WooCommerce (401/403). Ustaw uprawnienia klucza REST API na „Odczyt/Zapis” (Read/Write) w panelu WordPress.');
      e.status = err.status;
      throw e;
    }
    throw err;
  }
}

async function syncShoperGalleryBestEffort(base, headers, extId, gallery, isUpdate) {
  const urlItems = gallery.productImages.filter(img => img.kind === 'url');
  if (!urlItems.length || !extId) return;
  const prodIdVal = /^\d+$/.test(String(extId)) ? Number(extId) : extId;
  let existingUrls = new Set();
  if (isUpdate) {
    try {
      const q = encodeURIComponent(JSON.stringify({ product_id: prodIdVal }));
      const cur = await fetchJson(`${base}/webapi/rest/product-images?filters=${q}&limit=50`, { headers });
      for (const item of (cur.data?.list || [])) {
        if (item?.url) existingUrls.add(normalizeImageComparisonUrl(item.url));
      }
    } catch { /* opcjonalny odczyt listy zdjęć Shoper */ }
  }
  for (let idx = 0; idx < urlItems.length; idx++) {
    const img = urlItems[idx];
    if (existingUrls.has(normalizeImageComparisonUrl(img.url))) continue;
    try {
      await fetchJson(`${base}/webapi/rest/product-images`, {
        method: 'POST',
        headers,
        body: {
          product_id: prodIdVal,
          url: img.url,
          is_featured: idx === 0 ? 1 : 0
        }
      });
    } catch {
      // Brak lub błąd pobocznego zasobu /product-images nie blokuje zapisu produktu w Shoper
      break;
    }
  }
}

async function writeProductShoper(store, input, linkInfo, isUpdate, options = {}) {
  const cfg = store.credentials || {};
  const base = cleanBaseUrl(cfg.apiBaseUrl || cfg.storeUrl);
  if (!base || !cfg.accessToken) throw new Error('Podaj adres sklepu Shoper oraz Bearer Access Token.');
  const headers = { Authorization: `Bearer ${cfg.accessToken}` };

  if (isUpdate && isPriceOrStockOnlyUpdate(options)) {
    const extId = String(linkInfo.externalId || '').trim();
    if (!extId) throw new Error('Brak identyfikatora produktu Shoper do aktualizacji.');
    const stockPatch = {};
    if (options?.inventoryOnly !== true && options?.stockOnly !== true) stockPatch.price = input.price;
    if (options?.priceOnly !== true) stockPatch.stock = input.qty;
    await fetchJson(`${base}/webapi/rest/products/${encodeURIComponent(extId)}`, {
      method: 'PUT',
      headers,
      body: { stock: stockPatch }
    });
    return { externalId: extId, externalUrl: String(linkInfo.externalUrl || ''), status: 'updated' };
  }

  const gallery = normalizeGalleryOptions(input, options);
  const payload = {
    code: input.sku,
    ...(input.ean ? { ean: input.ean } : {}),
    translations: {
      pl_PL: {
        name: input.name,
        description: buildSafeProductHtml(input.description, input.name),
        active: input.publishMode === 'draft' ? 0 : 1
      }
    },
    stock: {
      price: input.price,
      stock: input.qty,
      weight: input.kg
    }
  };
  if (isUpdate) {
    const extId = String(linkInfo.externalId || '').trim();
    if (!extId) throw new Error('Brak identyfikatora produktu Shoper do aktualizacji.');
    await fetchJson(`${base}/webapi/rest/products/${encodeURIComponent(extId)}`, { method: 'PUT', headers, body: payload });
    await syncShoperGalleryBestEffort(base, headers, extId, gallery, true);
    return { externalId: extId, externalUrl: String(linkInfo.externalUrl || ''), status: 'updated' };
  }
  const res = await fetchJson(`${base}/webapi/rest/products`, { method: 'POST', headers, body: payload });
  const extId = String(res.data?.product_id || res.data?.id || (typeof res.data === 'number' || typeof res.data === 'string' ? res.data : input.sku));
  await syncShoperGalleryBestEffort(base, headers, extId, gallery, false);
  return { externalId: extId, externalUrl: '', status: 'published' };
}

async function writeProductErli(store, input, linkInfo, isUpdate, options = {}) {
  const cfg = store.credentials || {};
  if (!cfg.apiKey) throw new Error('Podaj klucz API dla Erli.pl.');
  const base = cleanBaseUrl(cfg.apiBaseUrl || 'https://erli.pl/svc/shop-api');
  const headers = { Authorization: `Bearer ${cfg.apiKey}` };
  const extId = String(linkInfo.externalId || input.sku).trim();

  if (isUpdate && isPriceOrStockOnlyUpdate(options)) {
    const minPatch = {};
    if (options?.inventoryOnly !== true && options?.stockOnly !== true) minPatch.price = Math.round(input.price * 100);
    if (options?.priceOnly !== true) minPatch.stock = input.qty;
    await fetchJson(`${base}/products/${encodeURIComponent(extId)}`, { method: 'PATCH', headers, body: minPatch });
    return { externalId: extId, externalUrl: String(linkInfo.externalUrl || ''), status: 'updated' };
  }

  const gallery = normalizeGalleryOptions(input, options);
  const erliImages = gallery.productImages
    .filter(img => img.kind === 'url')
    .map(img => ({ url: img.url }));

  const payload = {
    externalId: extId,
    sku: input.sku,
    name: input.name,
    description: buildSafeProductHtml(input.description, input.name),
    price: Math.round(input.price * 100),
    stock: input.qty,
    ...(input.ean ? { ean: input.ean } : {}),
    ...(erliImages.length > 0 ? { images: erliImages } : {}),
    status: input.publishMode === 'draft' ? 'inactive' : 'active'
  };
  if (isUpdate) {
    await fetchJson(`${base}/products/${encodeURIComponent(extId)}`, { method: 'PATCH', headers, body: payload });
    return { externalId: extId, externalUrl: String(linkInfo.externalUrl || ''), status: 'updated' };
  }
  const res = await fetchJson(`${base}/products`, { method: 'POST', headers, body: payload });
  return { externalId: String(res.data?.externalId || res.data?.id || extId), externalUrl: '', status: 'published' };
}

async function writeProductCustom(store, input, linkInfo, isUpdate, options = {}) {
  const cfg = store.credentials || {};
  const prodUrl = cleanBaseUrl(cfg.productsUrl || (cfg.apiBaseUrl ? `${cleanBaseUrl(cfg.apiBaseUrl)}/products` : ''));
  if (!prodUrl) throw new Error('Podaj URL endpointu produktów (JSON) dla własnego sklepu.');
  const headers = {};
  if (cfg.authHeaderName && cfg.authHeaderValue) {
    headers[String(cfg.authHeaderName).trim()] = String(cfg.authHeaderValue).trim();
  }

  if (isUpdate && isPriceOrStockOnlyUpdate(options)) {
    const extId = String(linkInfo.externalId || input.sku).trim();
    const minPayload = { sku: input.sku };
    if (options?.inventoryOnly !== true && options?.stockOnly !== true) minPayload.price = input.price;
    if (options?.priceOnly !== true) minPayload.qty = input.qty;
    const res = await fetchJson(`${prodUrl}/${encodeURIComponent(extId)}`, { method: 'PUT', headers, body: minPayload });
    return {
      externalId: String(res.data?.id || res.data?.externalId || extId),
      externalUrl: String(res.data?.externalUrl || linkInfo.externalUrl || ''),
      status: 'updated'
    };
  }

  const gallery = normalizeGalleryOptions(input, options);
  const customImages = gallery.productImages.map((img, idx) => (
    img.kind === 'binary'
      ? { base64: img.base64, mime: img.mime, filename: img.filename, position: idx + 1 }
      : { url: img.url, position: idx + 1 }
  ));

  const payload = {
    sku: input.sku,
    name: input.name,
    description: input.description,
    descriptionHtml: buildSafeProductHtml(input.description, input.name),
    cat: input.cat,
    price: input.price,
    qty: input.qty,
    kg: input.kg,
    ean: input.ean,
    currency: input.currency,
    status: input.publishMode,
    ...(customImages.length > 0 ? {
      images: customImages,
      ...(customImages[0].url ? { imageUrl: customImages[0].url } : {})
    } : {})
  };
  if (isUpdate) {
    const extId = String(linkInfo.externalId || input.sku).trim();
    const res = await fetchJson(`${prodUrl}/${encodeURIComponent(extId)}`, { method: 'PUT', headers, body: payload });
    return {
      externalId: String(res.data?.id || res.data?.externalId || extId),
      externalUrl: String(res.data?.externalUrl || linkInfo.externalUrl || ''),
      status: 'updated'
    };
  }
  const res = await fetchJson(prodUrl, { method: 'POST', headers, body: payload });
  return {
    externalId: String(res.data?.id || res.data?.externalId || input.sku),
    externalUrl: String(res.data?.externalUrl || ''),
    status: 'published'
  };
}

function makeUnsupportedWriteError(platformId) {
  const name = getPlatformMeta(platformId)?.name || platformId;
  const err = new Error(`Produkt został zapisany w WMS, ale automatyczny zapis przez API dla platformy ${name} nie jest jeszcze wspierany. Użyj eksportu lub panelu ${name}.`);
  err.unsupportedWrite = true;
  err.status = 501;
  return err;
}

export async function publishProductToStore(store, product, options = {}, onTokenRefresh) {
  const input = normalizeWriteInput(product, options);
  if (!input.sku) throw new Error('Brak symbolu SKU produktu do publikacji.');
  switch (store.platform) {
    case 'shopify':
      return publishProductShopify(store, input, options, onTokenRefresh);
    case 'allegro':
      return publishProductAllegro(store, input, options, onTokenRefresh);
    case 'woocommerce':
      return writeProductWooCommerce(store, input, {}, false, options);
    case 'shoper':
      return writeProductShoper(store, input, {}, false, options);
    case 'erli':
      return writeProductErli(store, input, {}, false, options);
    case 'custom':
      return writeProductCustom(store, input, {}, false, options);
    default:
      throw makeUnsupportedWriteError(store.platform);
  }
}

export async function updateProductOnStore(store, product, linkInfo = {}, options = {}, onTokenRefresh) {
  const input = normalizeWriteInput(product, options);
  if (!input.sku) throw new Error('Brak symbolu SKU produktu do aktualizacji.');
  switch (store.platform) {
    case 'shopify':
      return updateProductShopify(store, input, linkInfo, options, onTokenRefresh);
    case 'allegro':
      return updateProductAllegro(store, input, linkInfo, options, onTokenRefresh);
    case 'woocommerce':
      return writeProductWooCommerce(store, input, linkInfo, true, options);
    case 'shoper':
      return writeProductShoper(store, input, linkInfo, true, options);
    case 'erli':
      return writeProductErli(store, input, linkInfo, true, options);
    case 'custom':
      return writeProductCustom(store, input, linkInfo, true, options);
    default:
      throw makeUnsupportedWriteError(store.platform);
  }
}
