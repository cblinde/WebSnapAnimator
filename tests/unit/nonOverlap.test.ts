// SPDX-License-Identifier: MIT
/**
 * Cards never intersect. The test samples every mode over the loop (tunnel and
 * shot are static) and checks every pair of visible cards with an exact
 * oriented-bounding-box test: two card planes overlap only if the 2D rectangles
 * intersect (the cards are thin boxes). All layouts must report zero hits.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CARD_HEIGHT, computeLayout } from '../../src/scene/layoutEngine';
import { MOTION_MODES, motionCardPose } from '../../src/scene/motion';
import { DEFAULT_SETTINGS, type LayoutSettings } from '../../src/types';

const ALL_MODES = ['tunnel', 'shot', ...MOTION_MODES] as const;
const CARD_THICKNESS = 0.006;

interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  opacity: number;
}

interface Obb {
  c: THREE.Vector3;
  u: THREE.Vector3[];
  e: number[];
}

function cardObb(p: Pose, scale: number, aspect: number): Obb {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.rx, p.ry, p.rz));
  return {
    c: new THREE.Vector3(p.x, p.y, p.z),
    u: [
      new THREE.Vector3().setFromMatrixColumn(m, 0),
      new THREE.Vector3().setFromMatrixColumn(m, 1),
      new THREE.Vector3().setFromMatrixColumn(m, 2),
    ],
    e: [(CARD_HEIGHT * aspect * scale) / 2, (CARD_HEIGHT * scale) / 2, CARD_THICKNESS],
  };
}

/** Separating axis test for two oriented boxes (thickness = card thickness). */
function boxesOverlap(a: Obb, b: Obb): boolean {
  const t = new THREE.Vector3().subVectors(b.c, a.c);
  const axes: THREE.Vector3[] = [];
  for (let i = 0; i < 3; i++) axes.push(a.u[i].clone(), b.u[i].clone());
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) axes.push(new THREE.Vector3().crossVectors(a.u[i], b.u[j]));
  for (const ax of axes) {
    if (ax.lengthSq() < 1e-12) continue;
    const n = ax.clone().normalize();
    let ra = 0;
    let rb = 0;
    for (let i = 0; i < 3; i++) {
      ra += Math.abs(a.u[i].dot(n)) * a.e[i];
      rb += Math.abs(b.u[i].dot(n)) * b.e[i];
    }
    if (Math.abs(t.dot(n)) > ra + rb - 1e-6) return false;
  }
  return true;
}

type Extra = Partial<LayoutSettings> & { view?: { aspect: number; fov: number } };

/** Returns the number of intersecting card pairs over the sampled loop. */
function intersections(mode: string, aspects: number[], steps: number, extra: Extra = {}, seed = 4711): number {
  const { view, ...layout } = extra;
  const n = aspects.length;
  const layoutResult = computeLayout(
    n,
    { ...DEFAULT_SETTINGS.layout, seed, ...layout, mode: mode as LayoutSettings['mode'] },
    view,
    aspects,
  );
  const staticMode = mode === 'tunnel' || mode === 'shot';
  let hits = 0;
  for (let k = 0; k < steps; k++) {
    const u = k / steps;
    const poses: Pose[] = layoutResult.cards.map((card, i) =>
      staticMode ? { ...card, opacity: 1 } : motionCardPose(layoutResult, i, u),
    );
    for (let i = 0; i < n; i++) {
      if (poses[i].opacity < 0.05) continue;
      for (let j = i + 1; j < n; j++) {
        if (poses[j].opacity < 0.05) continue;
        if (!staticMode) {
          // Quick cull: cards further apart than the largest possible card cannot touch.
          const gap = Math.hypot(poses[i].x - poses[j].x, poses[i].y - poses[j].y, poses[i].z - poses[j].z);
          if (gap > 30) continue;
        }
        if (
          boxesOverlap(
            cardObb(poses[i], layoutResult.cards[i].scale, aspects[i]),
            cardObb(poses[j], layoutResult.cards[j].scale, aspects[j]),
          )
        ) {
          hits++;
        }
      }
    }
  }
  return hits;
}

describe('cards never intersect', () => {
  it('no two visible cards touch in any mode (mixed photo shapes, several counts and seeds)', () => {
    const mixed = [0.64, 1.25, 1.42, 0.8, 2.0, 1.0];
    for (const seed of [77, 4711]) {
      for (const mode of ALL_MODES) {
        const aspects = Array.from({ length: 9 }, (_, i) => mixed[(i + (seed % 3)) % mixed.length]);
        expect(intersections(mode, aspects, 120, {}, seed), `${mode} n=9 seed=${seed}`).toBe(0);
        const more = Array.from({ length: 14 }, (_, i) => mixed[(i * 2 + 1) % mixed.length]);
        expect(intersections(mode, more, 90, {}, seed), `${mode} n=14 seed=${seed}`).toBe(0);
      }
    }
  });

  it('holds for extreme layout settings, narrow and wide views (all modes)', () => {
    const modes = ALL_MODES;
    for (const mode of modes) {
      const wide = Array(8).fill(1.6);
      expect(intersections(mode, wide, 90, { view: { aspect: 9 / 16, fov: 70 } }), `${mode} portrait`).toBe(0);
      expect(intersections(mode, wide, 90, { view: { aspect: 1, fov: 25 } }), `${mode} square`).toBe(0);
      expect(
        intersections(mode, Array(8).fill(1.25), 90, { spreadX: 0.4, spreadY: 0.4, spacing: 0.5, scaleMin: 0.4, scaleMax: 0.6 }),
        `${mode} compact`,
      ).toBe(0);
      expect(
        intersections(mode, Array(8).fill(1.25), 90, { spreadX: 8, spreadY: 6, spacing: 8, scaleMin: 1.2, scaleMax: 1.6 }),
        `${mode} large`,
      ).toBe(0);
    }
    // Tunnel and shot with tiny depth spacing and steep tilt: cards are pushed apart sideways.
    for (const mode of ['tunnel', 'shot'] as const) {
      for (const spacing of [0.5, 1.0, 3.4]) {
        for (const tilt of [0, 14, 45, 89]) {
          expect(intersections(mode, Array(14).fill(1.25), 1, { spacing, tilt }), `${mode} spacing=${spacing} tilt=${tilt}`).toBe(0);
          expect(intersections(mode, Array(14).fill(2.2), 1, { spacing, tilt }), `${mode} wide spacing=${spacing} tilt=${tilt}`).toBe(0);
        }
      }
    }
  });

  it('holds for larger photo sets in the cloud, funnel, wave and rack modes', () => {
    for (const mode of ['orbit', 'drift', 'vortex', 'warp', 'bloom', 'rain', 'wave', 'carousel', 'ferris', 'pile'] as const) {
      expect(intersections(mode, Array(40).fill(1.25), 36), `${mode} n=40`).toBe(0);
    }
    for (const mode of ['orbit', 'drift', 'vortex', 'warp', 'bloom', 'rain'] as const) {
      expect(intersections(mode, Array(120).fill(1.25), 12), `${mode} n=120`).toBe(0);
    }
  });
});
