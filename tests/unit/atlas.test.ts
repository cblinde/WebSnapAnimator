// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { computeAtlasLayout } from '../../src/polaroid/atlas';

function overlaps(
  a: { page: number; x: number; y: number; w: number; h: number },
  b: { page: number; x: number; y: number; w: number; h: number },
): boolean {
  if (a.page !== b.page) return false;
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe('atlas packing', () => {
  it('packs a single small frame into a small page', () => {
    const l = computeAtlasLayout([{ width: 500, height: 400 }], 4096, 2);
    expect(l.rects).toHaveLength(1);
    expect(l.rects[0]).toMatchObject({ page: 0, x: 2, y: 2, w: 500, h: 400 });
    // 500 + 2*2 + 2 padding = 506 -> rounded up to the next 256 step.
    expect(l.pages[0].width).toBe(512);
    expect(l.pages[0].height).toBe(512);
  });

  it('packs 250 mixed portrait/landscape cards without overlap and within page bounds', () => {
    const sizes = Array.from({ length: 250 }, (_, i) => {
      const portrait = i % 3 === 0;
      return portrait ? { width: 344, height: 560 } : { width: 560, height: 430 };
    });
    const l = computeAtlasLayout(sizes, 4096, 2);
    expect(l.rects).toHaveLength(250);
    expect(l.pages.length).toBeGreaterThanOrEqual(2);
    expect(l.pages.length).toBeLessThan(10);
    for (let i = 0; i < l.rects.length; i++) {
      const r = l.rects[i];
      const p = l.pages[r.page];
      expect(r.w).toBe(sizes[i].width);
      expect(r.h).toBe(sizes[i].height);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(p.width);
      expect(r.y + r.h).toBeLessThanOrEqual(p.height);
      expect(p.width).toBeLessThanOrEqual(4096);
      expect(p.height).toBeLessThanOrEqual(4096);
      for (let j = i + 1; j < l.rects.length; j++) {
        expect(overlaps(r, l.rects[j])).toBe(false);
      }
    }
  });

  it('respects the 1-photo and 200-photo cases', () => {
    const one = computeAtlasLayout([{ width: 1024, height: 800 }], 4096, 2);
    expect(one.pages).toHaveLength(1);
    const many = computeAtlasLayout(
      Array.from({ length: 200 }, () => ({ width: 500, height: 420 })),
      4096,
      2,
    );
    expect(many.rects).toHaveLength(200);
    // 8 cards per shelf, 9 shelves per 4096 px page -> 72 cards per page -> 3 pages.
    expect(many.pages.length).toBe(3);
    for (const p of many.pages) {
      expect(p.width).toBeLessThanOrEqual(4096);
      expect(p.height).toBeLessThanOrEqual(4096);
    }
  });

  it('throws a clear error when a frame cannot fit', () => {
    expect(() => computeAtlasLayout([{ width: 5000, height: 100 }], 4096, 2)).toThrow(/does not fit/);
  });
});
