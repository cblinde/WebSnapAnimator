// SPDX-License-Identifier: MIT
/**
 * Simple shelf packer that puts many generated cards onto a few atlas pages.
 * 200+ cards therefore need only a handful of GPU textures instead of 200+.
 */
import type { GeneratedFrame } from './frameGenerator';

export interface AtlasPageLayout {
  /** Final canvas size of the page (a multiple of 256, at most maxSize). */
  width: number;
  height: number;
}

export interface AtlasRectPx {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AtlasLayout {
  pages: AtlasPageLayout[];
  rects: AtlasRectPx[];
}

export interface AtlasPage {
  canvas: HTMLCanvasElement;
}

export interface AtlasUvRect {
  page: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface PackedAtlas {
  pages: AtlasPage[];
  /** Same order as the input frames. */
  rects: AtlasUvRect[];
}

export interface FrameSize {
  width: number;
  height: number;
}

function roundUp(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

/** Pure packing step (no canvas): returns page sizes and pixel rects in input order. */
export function computeAtlasLayout(sizes: FrameSize[], maxSize = 4096, padding = 2): AtlasLayout {
  const rects: AtlasRectPx[] = new Array(sizes.length);
  const pages: AtlasPageLayout[] = [];
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].height - sizes[a].height || sizes[b].width - sizes[a].width);

  let page = -1;
  let cursorX = 0;
  let cursorY = 0;
  let shelfHeight = 0;
  let usedW = 0;
  let usedH = 0;

  const finishPage = (): void => {
    if (page < 0) return;
    const w = Math.min(maxSize, roundUp(Math.max(256, usedW + padding), 256));
    const h = Math.min(maxSize, roundUp(Math.max(256, usedH + padding), 256));
    pages[page].width = w;
    pages[page].height = h;
  };

  for (const idx of order) {
    const w = sizes[idx].width;
    const h = sizes[idx].height;
    const rw = w + padding * 2;
    const rh = h + padding * 2;
    if (rw > maxSize || rh > maxSize) {
      throw new Error(`Frame ${w}x${h} does not fit into an atlas page of ${maxSize}px.`);
    }
    if (page < 0 || cursorX + rw > maxSize) {
      // Start a new shelf.
      cursorX = 0;
      cursorY += shelfHeight;
      shelfHeight = 0;
    }
    if (page < 0 || cursorY + rh > maxSize) {
      // Start a new page.
      finishPage();
      page = pages.length;
      pages.push({ width: maxSize, height: maxSize });
      cursorX = 0;
      cursorY = 0;
      shelfHeight = 0;
      usedW = 0;
      usedH = 0;
    }
    rects[idx] = { page, x: cursorX + padding, y: cursorY + padding, w, h };
    cursorX += rw;
    shelfHeight = Math.max(shelfHeight, rh);
    usedW = Math.max(usedW, cursorX);
    usedH = Math.max(usedH, cursorY + rh);
  }
  finishPage();
  return { pages, rects };
}

/** Packs generated frames into atlas page canvases and returns UV rects. */
export function packFrames(frames: GeneratedFrame[], maxSize = 4096, padding = 2): PackedAtlas {
  const layout = computeAtlasLayout(frames, maxSize, padding);
  const pages: AtlasPage[] = layout.pages.map((p) => {
    const canvas = document.createElement('canvas');
    canvas.width = p.width;
    canvas.height = p.height;
    return { canvas };
  });
  const rects: AtlasUvRect[] = [];
  for (let i = 0; i < frames.length; i++) {
    const r = layout.rects[i];
    const p = layout.pages[r.page];
    const page = pages[r.page];
    const ctx = page.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is not available.');
    ctx.drawImage(frames[i].canvas, r.x, r.y);
    rects.push({
      page: r.page,
      u0: r.x / p.width,
      u1: (r.x + r.w) / p.width,
      // Texture flipY = true: canvas y=0 is v=1.
      v0: 1 - (r.y + r.h) / p.height,
      v1: 1 - r.y / p.height,
    });
  }
  return { pages, rects };
}
