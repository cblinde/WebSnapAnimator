// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { clamp, hashSeed, lerp, mod, mulberry32, smoothstep } from '../../src/util/math';

describe('math helpers', () => {
  it('mulberry32 is deterministic for the same seed and differs for other seeds', () => {
    const a = mulberry32(1234);
    const b = mulberry32(1234);
    const c = mulberry32(1235);
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    const seqC = Array.from({ length: 5 }, () => c());
    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('hashSeed mixes inputs and stays in uint32 range', () => {
    expect(hashSeed(1, 2, 3)).toBe(hashSeed(1, 2, 3));
    expect(hashSeed(1, 2, 3)).not.toBe(hashSeed(1, 2, 4));
    expect(hashSeed(-5, 999999)).toBeGreaterThanOrEqual(0);
    expect(hashSeed(-5, 999999)).toBeLessThanOrEqual(0xffffffff);
  });

  it('clamp / lerp / smoothstep / mod behave as specified', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(smoothstep(0, 1, 0)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 1)).toBe(1);
    expect(smoothstep(2, 2, 3)).toBe(1);
    expect(smoothstep(2, 2, 1)).toBe(0);
    expect(mod(-1, 5)).toBe(4);
    expect(mod(7, 5)).toBe(2);
  });
});
