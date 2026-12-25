// SPDX-License-Identifier: MIT
/**
 * Canvas-2D generator for Polaroid frames.
 *
 * Every photo is drawn into a paper frame with equal side/top borders and a wider
 * bottom border. The photo keeps its original aspect ratio; mixed portrait and
 * landscape photos therefore produce differently shaped cards.
 */
import type { CaptionMode } from '../types';
import { clamp, hashSeed, mulberry32 } from '../util/math';

export interface FrameOptions {
  enabled: boolean;
  border: number;
  paperColor: string;
  caption: CaptionMode;
  gloss: number;
  /** Length of the longer photo edge in pixels inside the generated card. */
  longSide: number;
}

export interface GeneratedFrame {
  index: number;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** width / height of the generated card (photo + frame). */
  aspect: number;
}

/** Texture budget: keeps 200+ photos within a reasonable GPU memory footprint. */
const TEXTURE_BUDGET_PX = 44_000_000;

/** Long side (px) for the photo area, depending on the number of photos. */
export function longSideForCount(count: number): number {
  const n = Math.max(1, count);
  const side = Math.sqrt(TEXTURE_BUDGET_PX / (0.9 * n));
  return Math.max(384, Math.min(1024, Math.round(side / 4) * 4));
}

/** Stable cache key: frames are regenerated only when their inputs change. */
export function frameCacheKey(
  photoId: string,
  index: number,
  total: number,
  name: string,
  o: FrameOptions,
): string {
  const captionPart =
    o.caption === 'filename' ? name : o.caption === 'index' ? `${index + 1}/${total}` : '';
  return [
    photoId,
    index,
    o.enabled ? 'f' : 'p',
    o.border,
    o.paperColor,
    o.caption,
    o.gloss,
    o.longSide,
    captionPart,
  ].join('|');
}

/** Caption text for a card. */
export function captionLabel(index: number, total: number, mode: CaptionMode, name: string): string {
  if (mode === 'none') return '';
  if (mode === 'index') {
    const pad = Math.max(2, String(Math.max(1, total)).length);
    return `#${String(index + 1).padStart(pad, '0')}`;
  }
  return name;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

/** Subtle paper grain: deterministic per card index, so re-renders do not flicker. */
function drawPaperTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
): void {
  const rng = mulberry32(hashSeed(seed, 0x9a9e));
  const specks = Math.round((w * h) / 240);
  for (let i = 0; i < specks; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const light = rng() > 0.5;
    const alpha = 0.015 + rng() * 0.035;
    ctx.fillStyle = light ? `rgba(255,255,255,${alpha})` : `rgba(60,50,35,${alpha})`;
    const size = rng() > 0.86 ? 2 : 1;
    ctx.fillRect(x, y, size, size);
  }
  // A few faint fibres for a paper-like feel.
  const fibres = Math.max(6, Math.round((w + h) / 120));
  ctx.lineWidth = 1;
  for (let i = 0; i < fibres; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 8 + rng() * 26;
    const ang = rng() * Math.PI;
    ctx.strokeStyle = `rgba(90,80,60,${0.02 + rng() * 0.03})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
}

function drawEdgeShading(ctx: CanvasRenderingContext2D, w: number, h: number, depth: number): void {
  const d = Math.max(3, depth);
  const sides: Array<[number, number, number, number, number, number, number, number]> = [
    // gradient start x,y -> end x,y (with rect x,y,w,h)
    [0, 0, 0, d, 0, 0, w, d],
    [0, h, 0, h - d, 0, h - d, w, d],
    [0, 0, d, 0, 0, 0, d, h],
    [w, 0, w - d, 0, w - d, 0, d, h],
  ];
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of sides) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(40,32,20,0.10)');
    g.addColorStop(1, 'rgba(40,32,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  }
}

/** Creates one finished card (photo + optional frame) as a canvas. */
export function generateFrame(
  bitmap: ImageBitmap,
  index: number,
  total: number,
  name: string,
  o: FrameOptions,
): GeneratedFrame {
  const bw = Math.max(1, bitmap.width);
  const bh = Math.max(1, bitmap.height);
  const longSide = Math.max(64, Math.round(o.longSide));
  const s = longSide / Math.max(bw, bh);
  const pw = Math.max(1, Math.round(bw * s));
  const ph = Math.max(1, Math.round(bh * s));

  if (!o.enabled) {
    const canvas = createCanvas(pw, ph);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is not available.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, pw, ph);
    return { index, canvas, width: pw, height: ph, aspect: pw / ph };
  }

  const border = clamp(o.border, 0.2, 4);
  const side = Math.max(10, Math.round(longSide * 0.055 * border));
  const caption = captionLabel(index, total, o.caption, name);
  const bottom = Math.round(side * (caption ? 3.0 : 2.55));
  const W = pw + side * 2;
  const H = ph + side + bottom;
  const gloss = clamp(o.gloss, 0, 1);

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const radius = clamp(side * 0.42, 3, 26);

  // Paper base (clipped to rounded corners -> transparent corners, cut by alphaTest).
  ctx.save();
  roundRectPath(ctx, 0, 0, W, H, radius);
  ctx.clip();
  ctx.fillStyle = o.paperColor;
  ctx.fillRect(0, 0, W, H);
  drawPaperTexture(ctx, W, H, index + 1);
  drawEdgeShading(ctx, W, H, side * 0.42);

  // Soft inner shadow below the photo window.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = Math.max(2, side * 0.42);
  ctx.shadowOffsetY = Math.max(1, side * 0.09);
  ctx.fillStyle = '#000';
  ctx.fillRect(side, side, pw, ph);
  ctx.restore();

  // Photo, aspect ratio preserved (pw/ph == bitmap.width/bitmap.height).
  ctx.drawImage(bitmap, side, side, pw, ph);

  // Thin dark hairline around the photo window.
  ctx.strokeStyle = 'rgba(20,16,10,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(side + 0.5, side + 0.5, pw - 1, ph - 1);
  ctx.restore(); // end rounded clip for base; gloss/caption are drawn inside another clip

  // Gloss highlight and slight vignette stay inside the rounded shape.
  if (gloss > 0.001) {
    ctx.save();
    roundRectPath(ctx, 0, 0, W, H, radius);
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, `rgba(255,255,255,${0.1 * gloss})`);
    g.addColorStop(0.32, `rgba(255,255,255,${0.015 * gloss})`);
    g.addColorStop(0.52, `rgba(255,255,255,${0.07 * gloss})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  if (caption) {
    const fs = Math.max(9, Math.round(Math.min(bottom * 0.34, W * 0.07, longSide * 0.072)));
    ctx.font = `600 ${fs}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(36,33,28,0.82)';
    const text = fitText(ctx, caption, W - side * 2.4);
    ctx.save();
    roundRectPath(ctx, 0, 0, W, H, radius);
    ctx.clip();
    ctx.fillText(text, W / 2, side + ph + bottom * 0.47);
    ctx.restore();
  }

  return { index, canvas, width: W, height: H, aspect: W / H };
}

/** Small thumbnail (JPEG data URL) for the photo list in the panel. */
export function makeThumb(bitmap: ImageBitmap, size = 96): string {
  const s = size / Math.max(bitmap.width, bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * s));
  const h = Math.max(1, Math.round(bitmap.height * s));
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.82);
}
