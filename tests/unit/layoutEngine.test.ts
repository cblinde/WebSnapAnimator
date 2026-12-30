// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import {
  CARD_GAP,
  DEFAULT_CARD_ASPECT,
  cardHalfDiagonal,
  cardZ,
  computeLayout,
  requiredOverlapDistance,
  type CardPlacement,
} from '../../src/scene/layoutEngine';
import { DEFAULT_SETTINGS, type LayoutSettings } from '../../src/types';

const base: LayoutSettings = { ...DEFAULT_SETTINGS.layout };

function layoutWith(overrides: Partial<LayoutSettings>, count: number) {
  return computeLayout(count, { ...base, ...overrides });
}

function distanceToAxis(c: CardPlacement, clearanceX: number, clearanceY: number): number {
  return Math.hypot(c.x / clearanceX, c.y / clearanceY);
}

describe('layoutEngine', () => {
  it('is deterministic for the same seed and differs for another seed', () => {
    const a = layoutWith({ seed: 42 }, 25);
    const b = layoutWith({ seed: 42 }, 25);
    const c = layoutWith({ seed: 43 }, 25);
    expect(a.cards).toEqual(b.cards);
    expect(a.cards).not.toEqual(c.cards);
  });

  it('returns exactly count cards and is stable per index when the count changes', () => {
    const small = layoutWith({ seed: 7 }, 5);
    const large = layoutWith({ seed: 7 }, 40);
    expect(small.cards).toHaveLength(5);
    expect(large.cards).toHaveLength(40);
    // With 40 cards the clearance/damping may move cards slightly, but the Z positions stay.
    for (let i = 0; i < 5; i++) expect(large.cards[i].z).toBeCloseTo(small.cards[i].z, 6);
  });

  it('tunnel mode: period = spacing * count, cards inside (-period, 0], evenly spaced', () => {
    const l = layoutWith({ mode: 'tunnel', spacing: 4, seed: 3 }, 10);
    expect(l.period).toBe(40);
    expect(l.cards[0].z).toBeCloseTo(-2, 6);
    expect(l.cards[9].z).toBeCloseTo(-38, 6);
    for (let i = 0; i < 10; i++) expect(l.cards[i].z).toBeCloseTo(cardZ(i, 4), 6);
  });

  it('shot mode: no period, travel distance covers all cards plus lead-in/out', () => {
    const l = layoutWith({ mode: 'shot', spacing: 3, seed: 3 }, 10);
    expect(l.period).toBeNull();
    expect(l.travel).toBeCloseTo(3 * 12, 6);
    const lastZ = l.cards[9].z;
    expect(lastZ).toBeCloseTo(-3 * 9.5, 6);
  });

  it('handles 0, 1 and 250 cards including portrait/landscape independent placement', () => {
    expect(layoutWith({}, 0).cards).toEqual([]);
    expect(layoutWith({}, 1).cards).toHaveLength(1);
    const many = layoutWith({ seed: 99 }, 250);
    expect(many.cards).toHaveLength(250);
    for (const c of many.cards) {
      expect(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z)).toBe(true);
      expect(c.scale).toBeGreaterThanOrEqual(base.scaleMin - 1e-9);
      expect(c.scale).toBeLessThanOrEqual(base.scaleMax + 1e-9);
    }
  });

  it('keeps every card centre outside the camera clearance ellipse', () => {
    for (const n of [1, 8, 60, 200]) {
      for (const mode of ['tunnel', 'shot'] as const) {
        const l = layoutWith({ mode, seed: 4711 }, n);
        for (const c of l.cards) {
          expect(distanceToAxis(c, l.clearanceX, l.clearanceY)).toBeGreaterThanOrEqual(0.999);
        }
      }
    }
  });

  it('damps heavy overlaps of cards at similar depth', () => {
    for (const n of [12, 40, 120]) {
      for (const mode of ['tunnel', 'shot'] as const) {
        const l = layoutWith({ mode, seed: 2024 }, n);
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const a = l.cards[i];
            const b = l.cards[j];
            const req = requiredOverlapDistance(a, b, l.period);
            if (req === 0) continue;
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            // The hard clearance step may push a pair slightly together again.
            expect(dist).toBeGreaterThanOrEqual(req * 0.9);
          }
        }
      }
    }
  });

  it('respects tilt and scale limits (also when min > max is passed)', () => {
    const l = layoutWith({ tilt: 30, scaleMin: 1.2, scaleMax: 0.6, seed: 5 }, 30);
    const tiltRad = (30 * Math.PI) / 180;
    for (const c of l.cards) {
      expect(c.scale).toBeGreaterThanOrEqual(0.6 - 1e-9);
      expect(c.scale).toBeLessThanOrEqual(1.2 + 1e-9);
      expect(Math.abs(c.ry)).toBeLessThanOrEqual(tiltRad + 1e-9);
      expect(Math.abs(c.rz)).toBeLessThanOrEqual(tiltRad + 1e-9);
      expect(Math.abs(c.rx)).toBeLessThanOrEqual(tiltRad * 0.45 + 1e-9);
    }
  });

  it('zero tilt produces axis-aligned cards', () => {
    const l = layoutWith({ tilt: 0 }, 20);
    for (const c of l.cards) {
      expect(c.rx).toBeCloseTo(0, 12);
      expect(c.ry).toBeCloseTo(0, 12);
      expect(c.rz).toBeCloseTo(0, 12);
    }
  });

  it('spread increases average distance from the axis', () => {
    const near = layoutWith({ spreadX: 1.5, spreadY: 1.2, seed: 11 }, 80);
    const far = layoutWith({ spreadX: 5.5, spreadY: 3.8, seed: 11 }, 80);
    const avg = (l: typeof near) => l.cards.reduce((s, c) => s + Math.hypot(c.x, c.y), 0) / l.cards.length;
    expect(avg(far)).toBeGreaterThan(avg(near));
  });

  it('requiredOverlapDistance is wrap-aware in tunnel mode and uses the card half diagonals', () => {
    const l = layoutWith({ mode: 'tunnel', spacing: 1, seed: 1 }, 4);
    const first = l.cards[0];
    const last = l.cards[3];
    // Across the loop boundary the Z distance is one spacing step (1): the depth
    // ranges overlap, so the XY bounding circles must be disjoint.
    const need =
      cardHalfDiagonal(first.scale, DEFAULT_CARD_ASPECT) + cardHalfDiagonal(last.scale, DEFAULT_CARD_ASPECT) + 2 * CARD_GAP;
    expect(requiredOverlapDistance(first, last, l.period)).toBeCloseTo(need, 6);
    // In finite shot mode a pair far apart in depth has no requirement.
    expect(requiredOverlapDistance(first, { ...last, z: first.z - 9 }, null)).toBe(0);
    // Cards at the same depth must keep the sum of their bounding radii.
    const a: CardPlacement = { ...first, x: 0, y: 0, z: -1, scale: 1 };
    const b: CardPlacement = { ...first, x: 0.1, y: 0, z: -1.1, scale: 1 };
    expect(requiredOverlapDistance(a, b, 12)).toBeCloseTo(2 * (cardHalfDiagonal(1, DEFAULT_CARD_ASPECT) + CARD_GAP), 6);
    // The aspect of the cards matters: wide cards need more room.
    expect(requiredOverlapDistance(a, b, 12, 2.5, 2.5)).toBeGreaterThan(requiredOverlapDistance(a, b, 12, 0.5, 0.5));
    // Cards far apart in depth have no requirement.
    expect(requiredOverlapDistance(a, { ...b, z: -8 }, null)).toBe(0);
  });
});
