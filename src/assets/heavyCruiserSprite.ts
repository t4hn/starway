import heavyCruiserSrc from './heavy-cruiser.png';

export interface ProcessedShipSprite {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  /** Cropped width / height ratio. */
  aspectRatio: number;
  /** Cropped height / width ratio for portrait-preserving drawHeight = drawWidth * heightToWidth. */
  heightToWidth: number;
  dataUrl: string;
}

let cachedSprite: ProcessedShipSprite | null = null;
let loadPromise: Promise<ProcessedShipSprite | null> | null = null;

/**
 * Processes the obsidian-and-emerald Heavy Cruiser artwork onto an offscreen canvas:
 * 1. Flood-fills ONLY contiguous exterior background pixels seeded from the 4 outer borders
 *    (using a 2px morphological barrier so thin dark hull seams never leak into interior armor,
 *    followed by tight rim expansion up to max(r, g, b) < 28).
 * 2. Applies a smooth 1-pixel anti-aliased alpha feather strictly along the outer silhouette boundary.
 * 3. Forces every interior hull pixel to strictly opaque alpha = 255 so dark obsidian armor plates,
 *    panel seams, and emerald vents never let bright planets bleed through.
 * 4. Tightly crops around the hull with symmetric padding so rotation pivots around true center.
 */
function processHeavyCruiserImage(
  img: HTMLImageElement,
): ProcessedShipSprite | null {
  if (typeof document === 'undefined') return null;

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW <= 0 || naturalH <= 0) return null;

  // Scale to <= 768px max dimension for Retina crispness while keeping load-time BFS < 5ms
  const maxDim = 768;
  const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const w = Math.max(1, Math.round(naturalW * scale));
  const h = Math.max(1, Math.round(naturalH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) return null;

  workCtx.drawImage(img, 0, 0, w, h);
  const imageData = workCtx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const totalPixels = w * h;
  const maxChannel = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const o = i * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    maxChannel[i] = r > g ? (r > b ? r : b) : g > b ? g : b;
  }

  // Separable radius-2 dilation of solid hull pixels (maxChannel >= 22) prevents BFS from leaking
  // through narrow 1-4px dark bevel seams into interior obsidian armor plates while still entering
  // both open crescent-wing V-gaps cleanly.
  const BARRIER_RADIUS = 2;
  const BARRIER_THRESHOLD = 22;
  const horizBlocked = new Uint8Array(totalPixels);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (maxChannel[row + x] >= BARRIER_THRESHOLD) {
        const x0 = Math.max(0, x - BARRIER_RADIUS);
        const x1 = Math.min(w - 1, x + BARRIER_RADIUS);
        for (let nx = x0; nx <= x1; nx++) {
          horizBlocked[row + nx] = 1;
        }
      }
    }
  }

  const blocked = new Uint8Array(totalPixels);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (horizBlocked[row + x] === 1) {
        const y0 = Math.max(0, y - BARRIER_RADIUS);
        const y1 = Math.min(h - 1, y + BARRIER_RADIUS);
        for (let ny = y0; ny <= y1; ny++) {
          blocked[ny * w + x] = 1;
        }
      }
    }
  }

  // Border-seeded 4-connected exterior BFS flood-fill
  const bgMask = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    const idx = y * w + x;
    if (bgMask[idx] === 1 || blocked[idx] === 1) return;
    bgMask[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    tryEnqueue(0, y);
    tryEnqueue(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;

    if (x > 0) tryEnqueue(x - 1, y);
    if (x + 1 < w) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y + 1 < h) tryEnqueue(x, y + 1);
  }

  // Expand exterior background back across the 2px barrier rim strictly where max(r, g, b) < 28
  // so the cutout hugs the true outer silhouette tightly without penetrating interior armor
  const EXTERIOR_MAX_THRESHOLD = 28;
  const expandScratch = new Uint8Array(totalPixels);
  for (let step = 0; step <= BARRIER_RADIUS; step++) {
    expandScratch.fill(0);
    let expandedAny = false;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        if (bgMask[idx] === 1 || maxChannel[idx] >= EXTERIOR_MAX_THRESHOLD) {
          continue;
        }
        const touchesBg =
          (x > 0 && bgMask[idx - 1] === 1) ||
          (x + 1 < w && bgMask[idx + 1] === 1) ||
          (y > 0 && bgMask[idx - w] === 1) ||
          (y + 1 < h && bgMask[idx + w] === 1);
        if (touchesBg) {
          expandScratch[idx] = 1;
          expandedAny = true;
        }
      }
    }
    if (!expandedAny) break;
    for (let i = 0; i < totalPixels; i++) {
      if (expandScratch[i] === 1) bgMask[i] = 1;
    }
  }

  // Set exterior background to alpha = 0, smooth 1px outer silhouette edge feathering,
  // and guarantee every interior pixel of the ship remains strictly opaque (alpha = 255)
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      const idx = rowOffset + x;
      const o = idx * 4;
      if (bgMask[idx] === 1) {
        data[o + 3] = 0;
        continue;
      }

      const touchesBg =
        (x > 0 && bgMask[idx - 1] === 1) ||
        (x + 1 < w && bgMask[idx + 1] === 1) ||
        (y > 0 && bgMask[idx - w] === 1) ||
        (y + 1 < h && bgMask[idx + w] === 1);

      if (touchesBg) {
        const maxC = maxChannel[idx];
        const feathered = Math.round(((maxC - 10) / 22) * 255);
        data[o + 3] = Math.max(0, Math.min(255, feathered));
      } else {
        data[o + 3] = 255;
      }

      if (data[o + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  workCtx.putImageData(imageData, 0, 0);

  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = w - 1;
    maxY = h - 1;
  }

  // Tightly crop hull with small symmetric padding for accurate geometric centering
  const pad = 4;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = sw;
  outCanvas.height = sh;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return null;

  outCtx.drawImage(workCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  let dataUrl = '';
  try {
    dataUrl = outCanvas.toDataURL('image/png');
  } catch {
    dataUrl = heavyCruiserSrc;
  }

  return {
    canvas: outCanvas,
    width: sw,
    height: sh,
    naturalWidth: naturalW,
    naturalHeight: naturalH,
    aspectRatio: sw / sh,
    heightToWidth: sh / sw,
    dataUrl,
  };
}

/**
 * Initiates asynchronous loading & alpha-processing of the Heavy Cruiser sprite (singleton).
 */
export function preloadHeavyCruiserSprite(): Promise<ProcessedShipSprite | null> {
  if (cachedSprite) return Promise.resolve(cachedSprite);
  if (loadPromise) return loadPromise;
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  loadPromise = new Promise<ProcessedShipSprite | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        cachedSprite = processHeavyCruiserImage(img);
      } catch {
        cachedSprite = null;
      }
      resolve(cachedSprite);
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = heavyCruiserSrc;
  });

  return loadPromise;
}

/**
 * Synchronous accessor for real-time canvas rendering.
 * Kicks off background loading on first access and returns null until processed,
 * allowing callers to render a clean vector fallback while initializing.
 */
export function getHeavyCruiserSprite(): ProcessedShipSprite | null {
  if (cachedSprite) return cachedSprite;
  if (!loadPromise) {
    void preloadHeavyCruiserSprite();
  }
  return null;
}
