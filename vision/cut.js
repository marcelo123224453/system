// Local background removal worker (Silueta / U²-Net Apache-2.0). Runs strictly on this device.
import * as ort from './ort.wasm.min.mjs';
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./', import.meta.url).href;

let session;

function refineAlpha(raw, side) {
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min;
  if (!Number.isFinite(span) || span < 0.08) throw Error('contrast');

  const n = side * side;
  const prob = new Float32Array(n);
  for (let i = 0; i < n; i++) prob[i] = (raw[i] - min) / span;

  // Exterior flood-fill from image border for definite background pixels.
  // Enclosed areas inside a product silhouette (labels, translucent bags) stay solid opaque.
  const ext = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  const push = idx => {
    if (!ext[idx] && prob[idx] < 0.35) {
      ext[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let x = 0; x < side; x++) {
    push(x);
    push((side - 1) * side + x);
  }
  for (let y = 0; y < side; y++) {
    push(y * side);
    push(y * side + side - 1);
  }
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % side;
    const y = (idx - x) / side;
    if (x > 0) push(idx - 1);
    if (x + 1 < side) push(idx + 1);
    if (y > 0) push(idx - side);
    if (y + 1 < side) push(idx + side);
  }

  // Mark 1px contour next to exterior background for smooth anti-aliased edge feathering.
  const nearExt = new Uint8Array(n);
  for (let y = 1; y < side - 1; y++) {
    for (let x = 1; x < side - 1; x++) {
      const i = y * side + x;
      if (!ext[i] && (ext[i - 1] || ext[i + 1] || ext[i - side] || ext[i + side] ||
        ext[i - side - 1] || ext[i - side + 1] || ext[i + side - 1] || ext[i + side + 1])) {
        nearExt[i] = 1;
      }
    }
  }

  const alpha = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    const a = prob[i];
    if (ext[i]) {
      const t = Math.min(1, Math.max(0, (a - 0.14) / 0.28));
      alpha[i] = Math.round(255 * t * t * (3 - 2 * t));
    } else if (nearExt[i]) {
      const t = Math.min(1, Math.max(0, (a - 0.18) / 0.36));
      alpha[i] = Math.round(255 * t * t * (3 - 2 * t));
    } else {
      alpha[i] = 255;
    }
  }
  return alpha;
}

self.onmessage = async ({ data: img }) => {
  try {
    const side = 320;
    const n = side * side;
    // 5% corner-sampled border padding prevents full-bleed packaging photos from losing edges.
    const pad = Math.round(side * 0.05);
    const inner = side - 2 * pad;

    const sample = new OffscreenCanvas(16, 16);
    const sctx = sample.getContext('2d');
    sctx.drawImage(img, 0, 0, 16, 16);
    const spx = sctx.getImageData(0, 0, 16, 16).data;
    let br = 0, bg = 0, bb = 0;
    for (const [cx, cy] of [[0, 0], [15, 0], [0, 15], [15, 15]]) {
      const k = (cy * 16 + cx) * 4;
      br += spx[k]; bg += spx[k + 1]; bb += spx[k + 2];
    }

    const c = new OffscreenCanvas(side, side);
    const ctx = c.getContext('2d');
    ctx.fillStyle = `rgb(${Math.round(br / 4)},${Math.round(bg / 4)},${Math.round(bb / 4)})`;
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(img, pad, pad, inner, inner);

    const px = ctx.getImageData(0, 0, side, side).data;
    const array = new Float32Array(3 * n);
    let mx = 1;
    for (let i = 0; i < px.length; i += 4) mx = Math.max(mx, px[i], px[i + 1], px[i + 2]);
    for (let i = 0; i < n; i++) {
      array[i] = (px[4 * i] / mx - 0.485) / 0.229;
      array[n + i] = (px[4 * i + 1] / mx - 0.456) / 0.224;
      array[2 * n + i] = (px[4 * i + 2] / mx - 0.406) / 0.225;
    }

    session ??= await ort.InferenceSession.create(
      new URL('./silueta.onnx', import.meta.url).href,
      { executionProviders: ['wasm'] }
    );
    const outputs = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', array, [1, 3, side, side]) });
    const alpha = refineAlpha(outputs[session.outputNames[0]].data, side);

    const mask = ctx.createImageData(side, side);
    for (let i = 0; i < n; i++) mask.data[i * 4 + 3] = alpha[i];
    ctx.putImageData(mask, 0, 0);

    // Crop out the 5% padding back to original image coordinates
    const maskCrop = new OffscreenCanvas(inner, inner);
    maskCrop.getContext('2d').drawImage(c, pad, pad, inner, inner, 0, 0, inner, inner);

    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const out = new OffscreenCanvas(w, h);
    const g = out.getContext('2d',{willReadFrequently:true});
    g.fillStyle='white';
    g.fillRect(0,0,w,h);
    g.drawImage(img,0,0,w,h);
    const pixels=g.getImageData(0,0,w,h).data;
    g.clearRect(0,0,w,h);
    g.imageSmoothingQuality='high';
    g.drawImage(maskCrop,0,0,w,h);
    const matte=g.getImageData(0,0,w,h).data;
    const edge=new Uint8ClampedArray(w*h);
    // Edge-guided upsampling. Only blend neighbours of similar RGB near the contour.
    // Avoid sharpening uncertain transitions on nearly identical foreground and background.
    const delta=Math.max(1,Math.round(Math.max(w,h)/700));
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const n=y*w+x, k=n*4, a=matte[k+3];
      if(a===255||a===0){edge[n]=a;continue}
      let sum=a*2,weight=2;
      for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
        const xx=x+i*delta,yy=y+j*delta;
        if(xx<0||xx>=w||yy<0||yy>=h)continue;
        const q=4*(yy*w+xx);
        const diff=(pixels[k]-pixels[q])**2+(pixels[k+1]-pixels[q+1])**2+(pixels[k+2]-pixels[q+2])**2;
        const f=1/((1+diff/900)*(1+.15*(i*i+j*j)));
        sum+=matte[q+3]*f;
        weight+=f;
      }
      edge[n]=sum/weight;
    }
    self.postMessage({w,h,pixels,mask:edge},[pixels.buffer,edge.buffer]);
  } catch (e) {
    self.postMessage({ error: e?.message || 'cut_failed' });
  } finally {
    img.close();
  }
};
