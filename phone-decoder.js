/*!
 * WMS 2.11 — Local Product Barcode Decoder (phone-decoder.js)
 * Supports 8 / 12 / 13 / 14 digit product barcodes (EAN-8, UPC-E, UPC-A, EAN-13, ITF-14, Code 128 / GS1-128).
 * Works 100% locally offline (Native BarcodeDetector fast-path + @zxing/library multi-pass pipeline).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    let zxingMod = null;
    try {
      zxingMod = require('./phone-zxing.js');
    } catch (_) {}
    module.exports = factory(root || globalThis, zxingMod);
  } else {
    const api = factory(root || globalThis, (root || globalThis).ZXing || null);
    (root || globalThis).WMSPhoneDecoder = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : this, function (globalObj, initialZXing) {
  'use strict';

  const ALLOWED_LENGTHS = new Set([8, 12, 13, 14]);
  const PRODUCT_CODE_RE = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;

  let zxingRef = initialZXing || (globalObj && globalObj.ZXing) || null;
  let zxingLoadPromise = null;
  let scriptBaseUrl = '';

  if (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) {
    try {
      const src = document.currentScript.src;
      scriptBaseUrl = src.slice(0, src.lastIndexOf('/') + 1);
    } catch (_) {}
  }

  function getZXingSync() {
    if (zxingRef) return zxingRef;
    if (globalObj && globalObj.ZXing) {
      zxingRef = globalObj.ZXing;
      return zxingRef;
    }
    return null;
  }

  async function ensureZXing(customUrl) {
    const existing = getZXingSync();
    if (existing) return existing;
    if (typeof document === 'undefined') {
      throw new Error('ZXing library is not loaded');
    }
    if (zxingLoadPromise) return zxingLoadPromise;
    const url = customUrl || (scriptBaseUrl ? scriptBaseUrl + 'phone-zxing.js' : './phone-zxing.js');
    zxingLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = () => {
        const loaded = getZXingSync();
        if (loaded) resolve(loaded);
        else {
          zxingLoadPromise = null;
          reject(new Error('phone-zxing.js loaded without global ZXing'));
        }
      };
      s.onerror = () => {
        zxingLoadPromise = null;
        reject(new Error('Failed to load phone-zxing.js'));
      };
      (document.head || document.documentElement).appendChild(s);
    });
    return zxingLoadPromise;
  }

  function isValidGs1Checksum(digits) {
    const s = String(digits || '');
    if (!PRODUCT_CODE_RE.test(s)) return false;
    const len = s.length;
    const expected = s.charCodeAt(len - 1) - 48;
    let sum = 0;
    let weightThree = true;
    for (let i = len - 2; i >= 0; i--) {
      const d = s.charCodeAt(i) - 48;
      sum += weightThree ? d * 3 : d;
      weightThree = !weightThree;
    }
    const check = (10 - (sum % 10)) % 10;
    return check === expected;
  }

  function classifyCodeKind(code) {
    switch (code.length) {
      case 8: return 'EAN-8';
      case 12: return 'UPC-A';
      case 13: return code.startsWith('20') || code.startsWith('29') ? 'EAN-13 / WMS' : 'EAN-13';
      case 14: return 'GTIN-14';
      default: return 'BARCODE';
    }
  }

  /**
   * Normalizes a raw decoded string from a barcode engine into an 8/12/13/14-digit product code,
   * or returns null if the value is not a valid product barcode length.
   */
  function normalizeProductCode(rawText, formatHint) {
    if (rawText === null || rawText === undefined) return null;
    let s = String(rawText).trim();
    if (!s) return null;

    // Strip GS1 symbology prefixes like ]C1, ]e0, ]E0 and leading FNC1 (ASCII 29)
    s = s.replace(/^\][A-Za-z]\d/, '').replace(/^[\x1d\u001d]+/, '').trim();
    const fmt = String(formatHint || '').toUpperCase();

    // ITF (Interleaved 2 of 5) is prone to short false positives on striped textures;
    // require 14 digits (standard ITF-14 outer carton) or valid GS1 12-digit check.
    if (fmt === 'ITF' || fmt === 'ITF_14' || fmt === 'ITF-14') {
      if (/^\d{14}$/.test(s)) return s;
      if (/^\d{12}$/.test(s) && isValidGs1Checksum(s)) return s;
      return null;
    }

    if (PRODUCT_CODE_RE.test(s)) {
      return s;
    }

    // GS1-128 with Application Identifier (01) GTIN-14, e.g. "(01)05901234123457(17)261231" or "0105901234123457..."
    const parenMatch = s.match(/^\(01\)(\d{14})(?:$|\(|\x1d)/);
    if (parenMatch) {
      return parenMatch[1];
    }
    if (s.length >= 16 && s.startsWith('01')) {
      const candidate14 = s.slice(2, 16);
      if (/^\d{14}$/.test(candidate14) && isValidGs1Checksum(candidate14)) {
        return candidate14;
      }
    }

    return null;
  }

  function normalizeManualCode(input) {
    if (input === null || input === undefined) return null;
    const cleaned = String(input).trim().replace(/[\s\-_.]+/g, '');
    return PRODUCT_CODE_RE.test(cleaned) ? cleaned : null;
  }

  function buildHit(code, formatName, sourceEngine) {
    return {
      ok: true,
      code,
      length: code.length,
      kind: classifyCodeKind(code),
      gs1Valid: isValidGs1Checksum(code),
      format: String(formatName || 'UNKNOWN'),
      engine: String(sourceEngine || 'zxing')
    };
  }

  // --- Grayscale image manipulation helpers (fast TypedArray ops, 0 DOM dependencies) ---

  function rgbaToGrayscale(rgba, width, height) {
    const len = width * height;
    const gray = new Uint8ClampedArray(len);
    for (let i = 0, p = 0; i < len; i++, p += 4) {
      // BT.601 luma approximation: (77*R + 150*G + 29*B) >> 8
      gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }
    return gray;
  }

  function rotateGray90CW(gray, w, h) {
    const out = new Uint8ClampedArray(w * h);
    // New dimensions: width = h, height = w
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      const dstX = h - 1 - y;
      for (let x = 0; x < w; x++) {
        out[x * h + dstX] = gray[rowOffset + x];
      }
    }
    return { gray: out, width: h, height: w };
  }

  function rotateGray180(gray, w, h) {
    const len = w * h;
    const out = new Uint8ClampedArray(len);
    for (let i = 0; i < len; i++) {
      out[len - 1 - i] = gray[i];
    }
    return { gray: out, width: w, height: h };
  }

  function cropGray(gray, w, h, leftRatio, topRatio, widthRatio, heightRatio) {
    const x0 = Math.max(0, Math.min(w - 1, Math.floor(w * leftRatio)));
    const y0 = Math.max(0, Math.min(h - 1, Math.floor(h * topRatio)));
    const cw = Math.max(16, Math.min(w - x0, Math.floor(w * widthRatio)));
    const ch = Math.max(16, Math.min(h - y0, Math.floor(h * heightRatio)));
    const out = new Uint8ClampedArray(cw * ch);
    for (let y = 0; y < ch; y++) {
      const srcStart = (y0 + y) * w + x0;
      out.set(gray.subarray(srcStart, srcStart + cw), y * cw);
    }
    return { gray: out, width: cw, height: ch };
  }

  function enhanceContrastAndSharpenGray(gray, w, h) {
    const len = w * h;
    if (len === 0) return gray;
    // Sample histogram percentiles (2% .. 98%) to stretch washed-out camera shots
    const hist = new Uint32Array(256);
    const step = len > 200000 ? 4 : 1;
    let count = 0;
    for (let i = 0; i < len; i += step) {
      hist[gray[i]]++;
      count++;
    }
    const lowTarget = Math.floor(count * 0.02);
    const highTarget = Math.ceil(count * 0.98);
    let acc = 0;
    let lo = 0;
    let hi = 255;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= lowTarget) {
        lo = v;
        break;
      }
    }
    acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= highTarget) {
        hi = v;
        break;
      }
    }
    if (hi - lo < 20) {
      lo = 0;
      hi = 255;
    }
    const scale = 255 / Math.max(1, hi - lo);
    const stretched = new Uint8ClampedArray(len);
    for (let i = 0; i < len; i++) {
      const v = (gray[i] - lo) * scale;
      stretched[i] = v <= 0 ? 0 : v >= 255 ? 255 : v | 0;
    }

    // Mild horizontal 1D unsharp mask [-0.5, 2.0, -0.5] to crisp vertical barcode edges
    const out = new Uint8ClampedArray(len);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      out[row] = stretched[row];
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const val = (stretched[idx] << 1) - ((stretched[idx - 1] + stretched[idx + 1]) >> 1);
        out[idx] = val <= 0 ? 0 : val >= 255 ? 255 : val;
      }
      if (w > 1) out[row + w - 1] = stretched[row + w - 1];
    }
    return out;
  }

  let cachedReader = null;
  let cachedZXingForReader = null;
  let cachedFormatNames = null;

  function getOneDReader(Z) {
    if (cachedReader && cachedZXingForReader === Z) {
      return { reader: cachedReader, formatNames: cachedFormatNames };
    }
    const BF = Z.BarcodeFormat;
    const DHT = Z.DecodeHintType;
    const formats = [
      BF.EAN_13,
      BF.EAN_8,
      BF.UPC_A,
      BF.UPC_E,
      BF.ITF,
      BF.CODE_128
    ].filter(v => v !== undefined);

    const hints = new Map();
    hints.set(DHT.POSSIBLE_FORMATS, formats);
    hints.set(DHT.TRY_HARDER, true);

    const formatNames = new Map();
    for (const key of Object.keys(BF)) {
      if (typeof BF[key] === 'number' || typeof BF[key] === 'string') {
        formatNames.set(BF[key], key);
      }
    }

    const reader = new Z.MultiFormatOneDReader(hints);
    cachedReader = reader;
    cachedZXingForReader = Z;
    cachedFormatNames = formatNames;
    return { reader, formatNames };
  }

  function tryZXingOnLuminance(Z, reader, formatNames, gray, width, height, tryInverted) {
    if (width < 16 || height < 8) return null;
    const source = new Z.RGBLuminanceSource(gray, width, height);
    const binarizers = [
      new Z.HybridBinarizer(source),
      new Z.GlobalHistogramBinarizer(source)
    ];
    if (tryInverted && Z.InvertedLuminanceSource) {
      const inv = new Z.InvertedLuminanceSource(source);
      binarizers.push(new Z.HybridBinarizer(inv));
    }

    for (let i = 0; i < binarizers.length; i++) {
      try {
        reader.reset();
        const res = reader.decode(new Z.BinaryBitmap(binarizers[i]));
        if (res) {
          const raw = res.getText();
          const fmtId = typeof res.getBarcodeFormat === 'function' ? res.getBarcodeFormat() : '';
          const fmtName = formatNames.get(fmtId) || String(fmtId);
          const code = normalizeProductCode(raw, fmtName);
          if (code) {
            return buildHit(code, fmtName, 'zxing');
          }
          // Remember non-product barcode text only as diagnostic if nothing matches
        }
      } catch (_) {
        // NotFoundException / ChecksumException / FormatException -> continue next pass
      }
    }
    return null;
  }

  /**
   * Decodes an 8/12/13/14-digit product barcode from a 1-channel grayscale Uint8ClampedArray.
   * Pure JS: runs identically in Node.js and in every browser.
   */
  function decodeGrayscaleBuffer(gray, width, height, opts) {
    const Z = getZXingSync();
    if (!Z) throw new Error('ZXing is not initialized; call ensureZXing() first');
    const options = opts || {};
    const fastOnly = Boolean(options.fast);
    const { reader, formatNames } = getOneDReader(Z);

    // Pass 1: 0 deg full frame
    let hit = tryZXingOnLuminance(Z, reader, formatNames, gray, width, height, false);
    if (hit) return hit;

    // Pass 2: 90 deg CW full frame (portrait phone camera shots)
    const rot90 = rotateGray90CW(gray, width, height);
    hit = tryZXingOnLuminance(Z, reader, formatNames, rot90.gray, rot90.width, rot90.height, false);
    if (hit) return hit;

    if (fastOnly) {
      // Quick center horizontal band for live continuous mode
      const centerBand = cropGray(gray, width, height, 0.08, 0.25, 0.84, 0.50);
      return tryZXingOnLuminance(Z, reader, formatNames, centerBand.gray, centerBand.width, centerBand.height, false);
    }

    // Pass 3: Center 66% crop (0 deg & 90 deg) — removes busy shelf/table edges
    const center = cropGray(gray, width, height, 0.17, 0.17, 0.66, 0.66);
    hit = tryZXingOnLuminance(Z, reader, formatNames, center.gray, center.width, center.height, false);
    if (hit) return hit;

    const center90 = rotateGray90CW(center.gray, center.width, center.height);
    hit = tryZXingOnLuminance(Z, reader, formatNames, center90.gray, center90.width, center90.height, false);
    if (hit) return hit;

    // Pass 4: Contrast-stretched + sharpened (0 deg & 90 deg) + inverted support
    const enhanced = enhanceContrastAndSharpenGray(gray, width, height);
    hit = tryZXingOnLuminance(Z, reader, formatNames, enhanced, width, height, true);
    if (hit) return hit;

    const enhanced90 = rotateGray90CW(enhanced, width, height);
    hit = tryZXingOnLuminance(Z, reader, formatNames, enhanced90.gray, enhanced90.width, enhanced90.height, true);
    if (hit) return hit;

    // Pass 5: 180 deg & 270 deg (for asymmetric barcodes photographed upside-down)
    const rot180 = rotateGray180(enhanced, width, height);
    hit = tryZXingOnLuminance(Z, reader, formatNames, rot180.gray, rot180.width, rot180.height, false);
    if (hit) return hit;

    const rot270 = rotateGray180(enhanced90.gray, enhanced90.width, enhanced90.height);
    hit = tryZXingOnLuminance(Z, reader, formatNames, rot270.gray, rot270.width, rot270.height, false);
    if (hit) return hit;

    return null;
  }

  function decodeImageData(imageData, opts) {
    if (!imageData || !imageData.data || !imageData.width || !imageData.height) return null;
    const gray = rgbaToGrayscale(imageData.data, imageData.width, imageData.height);
    return decodeGrayscaleBuffer(gray, imageData.width, imageData.height, opts);
  }

  // --- Browser Native BarcodeDetector fast-path ---

  let nativeDetectorPromise = null;

  async function getNativeBarcodeDetector() {
    if (typeof globalObj.BarcodeDetector !== 'function') return null;
    if (nativeDetectorPromise) return nativeDetectorPromise;
    nativeDetectorPromise = (async () => {
      try {
        const desired = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'code_128'];
        let formats = desired;
        if (typeof globalObj.BarcodeDetector.getSupportedFormats === 'function') {
          const sup = await globalObj.BarcodeDetector.getSupportedFormats();
          formats = desired.filter(f => sup.includes(f));
        }
        if (!formats.length) return null;
        return new globalObj.BarcodeDetector({ formats });
      } catch (_) {
        return null;
      }
    })();
    return nativeDetectorPromise;
  }

  function getSourceDimensions(source) {
    const w = source.naturalWidth || source.videoWidth || source.width || 0;
    const h = source.naturalHeight || source.videoHeight || source.height || 0;
    return { width: Number(w) || 0, height: Number(h) || 0 };
  }

  function createScratchCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w | 0);
    c.height = Math.max(1, h | 0);
    return c;
  }

  function drawScaledToGray(source, srcX, srcY, srcW, srcH, maxDim) {
    const longest = Math.max(srcW, srcH);
    const scale = longest > maxDim ? maxDim / longest : 1;
    const dstW = Math.max(16, Math.round(srcW * scale));
    const dstH = Math.max(16, Math.round(srcH * scale));
    const canvas = createScratchCanvas(dstW, dstH);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(source, srcX, srcY, srcW, srcH, 0, 0, dstW, dstH);
    const imgData = ctx.getImageData(0, 0, dstW, dstH);
    const gray = rgbaToGrayscale(imgData.data, dstW, dstH);
    // Release backing store early on mobile WebKit
    canvas.width = 1;
    canvas.height = 1;
    return { gray, width: dstW, height: dstH };
  }

  async function tryNativeDetector(detector, source, srcW, srcH, maxDim) {
    if (!detector) return null;
    try {
      const longest = Math.max(srcW, srcH);
      let target = source;
      let tempCanvas = null;
      if (longest > maxDim) {
        const scale = maxDim / longest;
        const w = Math.max(16, Math.round(srcW * scale));
        const h = Math.max(16, Math.round(srcH * scale));
        tempCanvas = createScratchCanvas(w, h);
        const ctx = tempCanvas.getContext('2d');
        ctx.drawImage(source, 0, 0, w, h);
        target = tempCanvas;
      }
      const detections = await detector.detect(target);
      if (tempCanvas) {
        tempCanvas.width = 1;
        tempCanvas.height = 1;
      }
      if (Array.isArray(detections)) {
        for (let i = 0; i < detections.length; i++) {
          const d = detections[i];
          const code = normalizeProductCode(d && d.rawValue, d && d.format);
          if (code) {
            return buildHit(code, d.format || 'BARCODE', 'native');
          }
        }
      }
    } catch (_) {}
    return null;
  }

  /**
   * Decodes a product barcode from HTMLImageElement, ImageBitmap, HTMLCanvasElement, or HTMLVideoElement.
   */
  async function decodeImageSource(source, opts) {
    const options = opts || {};
    const { width: srcW, height: srcH } = getSourceDimensions(source);
    if (!srcW || !srcH) {
      return { ok: false, error: 'EMPTY_IMAGE' };
    }

    // Stage 1: Native OS/browser BarcodeDetector (if available and not disabled)
    if (!options.disableNative) {
      const detector = await getNativeBarcodeDetector();
      if (detector) {
        const nativeHit = await tryNativeDetector(detector, source, srcW, srcH, options.fast ? 1280 : 1800);
        if (nativeHit) return nativeHit;
      }
    }

    // Stage 2: Local ZXing multi-scale & multi-angle pipeline
    await ensureZXing(options.zxingUrl);

    if (options.fast) {
      const frame = drawScaledToGray(source, 0, 0, srcW, srcH, 960);
      const hit = decodeGrayscaleBuffer(frame.gray, frame.width, frame.height, { fast: true });
      return hit || { ok: false, error: 'NOT_FOUND' };
    }

    // Scale A: 1280px balanced full image
    const scaleA = drawScaledToGray(source, 0, 0, srcW, srcH, 1280);
    let hit = decodeGrayscaleBuffer(scaleA.gray, scaleA.width, scaleA.height, { fast: false });
    if (hit) return hit;

    // Yield briefly so mobile browser UI remains responsive during deep photo analysis
    await new Promise(r => setTimeout(r, 0));

    // Scale B: High-res 2048px full image (small barcode labels on large boxes)
    if (Math.max(srcW, srcH) > 1450) {
      const scaleB = drawScaledToGray(source, 0, 0, srcW, srcH, 2048);
      hit = decodeGrayscaleBuffer(scaleB.gray, scaleB.width, scaleB.height, { fast: false });
      if (hit) return hit;
      await new Promise(r => setTimeout(r, 0));
    }

    // Scale C: Optical zoom into central 52% of original photo at full resolution
    if (Math.max(srcW, srcH) >= 900) {
      const cx = Math.floor(srcW * 0.24);
      const cy = Math.floor(srcH * 0.24);
      const cw = Math.floor(srcW * 0.52);
      const ch = Math.floor(srcH * 0.52);
      const zoomCenter = drawScaledToGray(source, cx, cy, cw, ch, 1280);
      hit = decodeGrayscaleBuffer(zoomCenter.gray, zoomCenter.width, zoomCenter.height, { fast: false });
      if (hit) return hit;
    }

    // Scale D: 768px downsampled anti-noise pass (grainy low-light camera shots)
    if (Math.max(srcW, srcH) > 950) {
      const scaleD = drawScaledToGray(source, 0, 0, srcW, srcH, 768);
      hit = decodeGrayscaleBuffer(scaleD.gray, scaleD.width, scaleD.height, { fast: false });
      if (hit) return hit;
    }

    return { ok: false, error: 'NOT_FOUND' };
  }

  async function loadBlobToDrawable(fileOrBlob) {
    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(fileOrBlob);
        return { drawable: bmp, cleanup: () => { try { bmp.close(); } catch (_) {} } };
      } catch (_) {
        // Fallback to HTMLImageElement below
      }
    }
    const url = URL.createObjectURL(fileOrBlob);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.decoding = 'async';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'));
        el.src = url;
      });
      return { drawable: img, cleanup: () => { try { URL.revokeObjectURL(url); } catch (_) {} } };
    } catch (err) {
      try { URL.revokeObjectURL(url); } catch (_) {}
      throw err;
    }
  }

  /**
   * Decodes an 8/12/13/14-digit product barcode from a File or Blob (e.g. <input type="file" capture="environment">).
   */
  async function decodeFile(fileOrBlob, opts) {
    if (!fileOrBlob) return { ok: false, error: 'NO_FILE' };
    let loaded = null;
    try {
      loaded = await loadBlobToDrawable(fileOrBlob);
      return await decodeImageSource(loaded.drawable, opts);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'DECODE_FAILED' };
    } finally {
      if (loaded && loaded.cleanup) loaded.cleanup();
    }
  }

  /**
   * Opens a native file/camera picker and decodes the chosen photo locally.
   * Useful both in mobile fallback and in the main desktop WMS UI ("Zdekoduj ze zdjęcia").
   */
  function pickAndDecodePhoto(opts) {
    const options = opts || {};
    if (typeof document === 'undefined') {
      return Promise.reject(new Error('DOM is required for pickAndDecodePhoto'));
    }
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = options.accept || 'image/*';
      if (options.capture) {
        input.setAttribute('capture', typeof options.capture === 'string' ? options.capture : 'environment');
      }
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      input.style.opacity = '0';
      document.body.appendChild(input);

      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        try { input.remove(); } catch (_) {}
        resolve(result);
      };

      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        if (!file) {
          finish({ ok: false, cancelled: true });
          return;
        }
        const res = await decodeFile(file, options);
        finish({ ...res, file });
      }, { once: true });

      input.addEventListener('cancel', () => {
        finish({ ok: false, cancelled: true });
      }, { once: true });

      input.click();
    });
  }

  function canUseContinuousCamera() {
    return Boolean(
      globalObj &&
      globalObj.isSecureContext &&
      globalObj.navigator &&
      globalObj.navigator.mediaDevices &&
      typeof globalObj.navigator.mediaDevices.getUserMedia === 'function'
    );
  }

  /**
   * Starts continuous live camera barcode scanning in secure contexts (HTTPS / localhost / 127.0.0.1).
   * Returns a controller: { stop(), pause(), resume(), resetCooldown(), hasTorch(), toggleTorch(force?) }.
   */
  async function startContinuous(videoEl, onDetect, opts) {
    const options = opts || {};
    if (!canUseContinuousCamera()) {
      const err = new Error('CONTINUOUS_CAMERA_REQUIRES_SECURE_CONTEXT');
      err.code = 'INSECURE_CONTEXT';
      throw err;
    }
    if (!videoEl || typeof onDetect !== 'function') {
      throw new Error('videoEl and onDetect callback are required');
    }

    await ensureZXing(options.zxingUrl);

    const constraints = {
      audio: false,
      video: options.deviceId
        ? { deviceId: { exact: options.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: { ideal: options.facingMode || 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
    };

    const stream = await globalObj.navigator.mediaDevices.getUserMedia(constraints);
    const track = stream.getVideoTracks()[0] || null;

    // Enable continuous autofocus on mobile cameras if supported
    if (track && typeof track.getCapabilities === 'function' && typeof track.applyConstraints === 'function') {
      try {
        const caps = track.getCapabilities();
        if (caps && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
          await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
        }
      } catch (_) {}
    }

    videoEl.setAttribute('playsinline', 'true');
    videoEl.setAttribute('muted', 'true');
    videoEl.playsInline = true;
    videoEl.muted = true;
    videoEl.srcObject = stream;
    await videoEl.play();

    const intervalMs = Math.max(70, Number(options.intervalMs) || 120);
    const cooldownMs = Math.max(300, Number(options.cooldownMs) || 2400);
    const recentEmits = new Map();
    let pendingNonGs1 = null; // Require 2 matching frames within 900ms if code has no GS1 check digit
    let stopped = false;
    let paused = false;
    let busy = false;
    let torchOn = false;
    let timerId = null;

    const tick = async () => {
      if (stopped) return;
      if (!paused && !busy && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        busy = true;
        try {
          const res = await decodeImageSource(videoEl, {
            fast: true,
            disableNative: options.disableNative,
            zxingUrl: options.zxingUrl
          });
          if (!stopped && !paused && res && res.ok && res.code) {
            const now = Date.now();
            let confirmed = res.gs1Valid;
            if (!confirmed) {
              if (pendingNonGs1 && pendingNonGs1.code === res.code && now - pendingNonGs1.at <= 900) {
                confirmed = true;
                pendingNonGs1 = null;
              } else {
                pendingNonGs1 = { code: res.code, at: now };
              }
            } else {
              pendingNonGs1 = null;
            }

            if (confirmed) {
              const prevAt = recentEmits.get(res.code) || 0;
              if (now - prevAt >= cooldownMs) {
                recentEmits.set(res.code, now);
                try {
                  onDetect(res);
                } catch (_) {}
              }
            }
          }
        } catch (_) {
        } finally {
          busy = false;
        }
      }
      if (!stopped) {
        timerId = setTimeout(tick, intervalMs);
      }
    };

    timerId = setTimeout(tick, intervalMs);

    return {
      stream,
      pause() {
        paused = true;
      },
      resume() {
        paused = false;
      },
      isPaused() {
        return paused;
      },
      resetCooldown(code) {
        if (code) recentEmits.delete(String(code));
        else recentEmits.clear();
      },
      hasTorch() {
        if (!track || typeof track.getCapabilities !== 'function') return false;
        try {
          const caps = track.getCapabilities();
          return Boolean(caps && caps.torch);
        } catch (_) {
          return false;
        }
      },
      async toggleTorch(forceState) {
        if (!track || typeof track.applyConstraints !== 'function') return false;
        const next = typeof forceState === 'boolean' ? forceState : !torchOn;
        try {
          await track.applyConstraints({ advanced: [{ torch: next }] });
          torchOn = next;
          return torchOn;
        } catch (_) {
          return torchOn;
        }
      },
      stop() {
        if (stopped) return;
        stopped = true;
        if (timerId) {
          clearTimeout(timerId);
          timerId = null;
        }
        try { videoEl.pause(); } catch (_) {}
        try { videoEl.srcObject = null; } catch (_) {}
        try {
          const tracks = stream.getTracks();
          for (let i = 0; i < tracks.length; i++) tracks[i].stop();
        } catch (_) {}
      }
    };
  }

  return {
    VERSION: '2.11.0',
    ALLOWED_LENGTHS: [8, 12, 13, 14],
    ensureZXing,
    isValidGs1Checksum,
    classifyCodeKind,
    normalizeProductCode,
    normalizeManualCode,
    decodeGrayscaleBuffer,
    decodeImageData,
    decodeImageSource,
    decodeFile,
    pickAndDecodePhoto,
    canUseContinuousCamera,
    startContinuous
  };
});
