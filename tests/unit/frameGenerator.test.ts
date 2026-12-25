// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import {
  captionLabel,
  frameCacheKey,
  longSideForCount,
  type FrameOptions,
} from '../../src/polaroid/frameGenerator';

const opts: FrameOptions = {
  enabled: true,
  border: 1,
  paperColor: '#f6f3ec',
  caption: 'index',
  gloss: 0.35,
  longSide: 1024,
};

describe('frameGenerator helpers', () => {
  it('captionLabel: none / zero-padded index / filename', () => {
    expect(captionLabel(0, 7, 'none', 'a.jpg')).toBe('');
    expect(captionLabel(0, 7, 'index', 'a.jpg')).toBe('#01');
    expect(captionLabel(8, 9, 'index', 'a.jpg')).toBe('#09');
    expect(captionLabel(41, 120, 'index', 'a.jpg')).toBe('#042');
    expect(captionLabel(3, 50, 'filename', 'urlaub_003.jpg')).toBe('urlaub_003.jpg');
  });

  it('longSideForCount stays within 384..1024 and shrinks for large sets', () => {
    expect(longSideForCount(1)).toBe(1024);
    expect(longSideForCount(10)).toBe(1024);
    const ls50 = longSideForCount(50);
    const ls200 = longSideForCount(200);
    const ls400 = longSideForCount(400);
    expect(ls50).toBeLessThanOrEqual(1024);
    expect(ls200).toBeLessThan(ls50);
    expect(ls400).toBeLessThan(ls200);
    expect(ls400).toBeGreaterThanOrEqual(384);
    expect(longSideForCount(0)).toBe(1024);
    for (const n of [1, 7, 50, 200, 400]) expect(longSideForCount(n) % 4).toBe(0);
  });

  it('frameCacheKey changes with every relevant input', () => {
    const base = frameCacheKey('p1', 0, 5, 'a.jpg', opts);
    expect(frameCacheKey('p1', 0, 5, 'a.jpg', { ...opts })).toBe(base);
    expect(frameCacheKey('p2', 0, 5, 'a.jpg', opts)).not.toBe(base);
    expect(frameCacheKey('p1', 1, 5, 'a.jpg', opts)).not.toBe(base);
    expect(frameCacheKey('p1', 0, 6, 'a.jpg', opts)).not.toBe(base);
    expect(frameCacheKey('p1', 0, 5, 'a.jpg', { ...opts, enabled: false })).not.toBe(base);
    expect(frameCacheKey('p1', 0, 5, 'a.jpg', { ...opts, border: 1.2 })).not.toBe(base);
    expect(frameCacheKey('p1', 0, 5, 'a.jpg', { ...opts, paperColor: '#ffffff' })).not.toBe(base);
    expect(frameCacheKey('p1', 0, 5, 'a.jpg', { ...opts, caption: 'filename' })).not.toBe(base);
    expect(frameCacheKey('p1', 0, 5, 'a.jpg', { ...opts, gloss: 0 })).not.toBe(base);
    expect(frameCacheKey('p1', 0, 5, 'a.jpg', { ...opts, longSide: 512 })).not.toBe(base);
    // Filename caption: name matters; index caption: name does not.
    expect(frameCacheKey('p1', 0, 5, 'b.jpg', opts)).toBe(base);
    expect(frameCacheKey('p1', 0, 5, 'b.jpg', { ...opts, caption: 'filename' })).not.toBe(
      frameCacheKey('p1', 0, 5, 'a.jpg', { ...opts, caption: 'filename' }),
    );
  });
});
