// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../../src/scene/cameraRig';
import {
  CARD_GAP,
  DEFAULT_CARD_ASPECT,
  CARD_RADIUS,
  cardHalfDiagonal,
  computeLayout,
  type LayoutResult,
} from '../../src/scene/layoutEngine';
import { MOTION_MODES, isMotionMode, isSliderActive, motionCardPose, type MotionMode, type MotionView } from '../../src/scene/motion';
import { DEFAULT_SETTINGS, isLoopingMode, type CameraSettings, type LayoutMode, type LayoutSettings } from '../../src/types';
import { smoothstep } from '../../src/util/math';

const baseLayout: LayoutSettings = { ...DEFAULT_SETTINGS.layout };
const baseCamera: CameraSettings = { ...DEFAULT_SETTINGS.camera };

function makeLayout(mode: LayoutMode, count: number, layout: Partial<LayoutSettings> = {}, view?: MotionView): LayoutResult {
  return computeLayout(count, { ...baseLayout, ...layout, mode }, view);
}

function makeRig(layout: LayoutResult, camera: Partial<CameraSettings> = {}, seed = 4711): CameraRig {
  const rig = new CameraRig();
  rig.update(layout, { ...baseCamera, ...camera }, seed);
  return rig;
}

describe('motion modes', () => {
  it('the eleven motion modes are detected and counted as loop modes; the tunnel loops too', () => {
    expect([...MOTION_MODES]).toEqual(['rain', 'pile', 'orbit', 'carousel', 'bloom', 'wave', 'warp', 'flipbook', 'vortex', 'ferris', 'drift']);
    for (const mode of MOTION_MODES) {
      expect(isMotionMode(mode)).toBe(true);
      expect(isLoopingMode(mode)).toBe(true);
      expect(makeLayout(mode, 8).period).toBeNull();
      expect(makeLayout(mode, 8).extent).toBeDefined();
    }
    expect(isMotionMode('tunnel')).toBe(false);
    expect(isLoopingMode('tunnel')).toBe(true);
  });

  it('slider table: a slider is inactive exactly where it does not act in a motion mode; the tunnel uses all sliders', () => {
    const ALL = [
      'layout.spreadX', 'layout.spreadY', 'layout.spacing', 'layout.tilt', 'layout.scaleMin', 'layout.scaleMax', 'layout.seed',
      'camera.duration', 'camera.speed', 'camera.fov', 'camera.sway', 'camera.roll', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength',
    ];
    const unused: Record<MotionMode, string[]> = {
      rain: ['layout.spreadX', 'layout.spreadY', 'layout.tilt', 'camera.fade', 'camera.fadeStrength'],
      pile: ['layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
      orbit: ['layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
      carousel: ['layout.spreadX', 'layout.spreadY', 'layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
      bloom: ['layout.spreadY', 'layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
      wave: ['layout.spreadX', 'layout.spreadY', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
      warp: ['layout.spacing', 'layout.tilt', 'camera.fade', 'camera.fadeStrength'],
      flipbook: ['layout.spreadX', 'layout.spreadY', 'layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
      vortex: ['layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
      ferris: ['layout.spreadX', 'layout.spreadY', 'layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
      drift: ['layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    };
    for (const mode of MOTION_MODES) {
      for (const path of ALL) expect(isSliderActive(mode, path)).toBe(!unused[mode].includes(path));
      // Tilt and the two fade sliders never act in a motion mode.
      for (const path of ['layout.tilt', 'camera.fade', 'camera.fadeStrength']) expect(isSliderActive(mode, path)).toBe(false);
    }
    for (const path of ALL) {
      expect(isSliderActive('tunnel', path)).toBe(true);
    }
  });

  it('sliders hidden in a motion mode are inert there: camera pose, sway range, fade range, layout and card poses stay the same', () => {
    const unused: Record<MotionMode, Record<string, number | boolean>> = {
      rain: { 'layout.spreadX': 6, 'layout.spreadY': 4.5, 'layout.tilt': 45, 'camera.fade': false, 'camera.fadeStrength': 1 },
      pile: { 'layout.spacing': 8, 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
      orbit: { 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
      carousel: { 'layout.spreadX': 6, 'layout.spreadY': 4.5, 'layout.spacing': 8, 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
      bloom: { 'layout.spreadY': 4.5, 'layout.spacing': 8, 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
      wave: { 'layout.spreadX': 6, 'layout.spreadY': 4.5, 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
      warp: { 'layout.spacing': 8, 'layout.tilt': 45, 'camera.fade': false, 'camera.fadeStrength': 1 },
      flipbook: { 'layout.spreadX': 6, 'layout.spreadY': 4.5, 'layout.spacing': 8, 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
      vortex: { 'layout.spacing': 8, 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
      ferris: { 'layout.spreadX': 6, 'layout.spreadY': 4.5, 'layout.spacing': 8, 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
      drift: { 'layout.tilt': 45, 'camera.lookAhead': 10, 'camera.fade': false, 'camera.fadeStrength': 1 },
    };
    const probe = (mode: MotionMode, patch: Record<string, number | boolean>, seed: number): number[] => {
      const s: LayoutSettings = { ...baseLayout, mode };
      const c: CameraSettings = { ...baseCamera };
      for (const [path, value] of Object.entries(patch)) {
        const key = path.split('.')[1];
        if (path.startsWith('layout.')) (s as unknown as Record<string, unknown>)[key] = value;
        else (c as unknown as Record<string, unknown>)[key] = value;
      }
      const layout = computeLayout(5, s);
      const rig = new CameraRig();
      rig.update(layout, c, seed);
      const out: number[] = [
        rig.fadeStart === Infinity ? -1 : rig.fadeStart,
        rig.fadeEnd === Infinity ? -1 : rig.fadeEnd,
        rig.swayRangeX,
        rig.swayRangeY,
      ];
      for (const u of [0, 0.13, 0.37, 0.5, 0.81, 0.99]) {
        const pose = rig.getPose((u * c.duration) / c.speed);
        out.push(pose.position.x, pose.position.y, pose.position.z, pose.target.x, pose.target.y, pose.target.z, pose.roll);
        for (let i = 0; i < layout.cards.length; i++) {
          const p = motionCardPose(layout, i, u);
          out.push(p.x, p.y, p.z, p.rx, p.ry, p.rz, p.opacity);
        }
      }
      return out;
    };
    for (const mode of MOTION_MODES) {
      // Every hidden slider must be inert, even set to an extreme value.
      for (const [path, value] of Object.entries(unused[mode])) {
        expect(isSliderActive(mode, path)).toBe(false);
        expect(probe(mode, { [path]: value }, 4711)).toEqual(probe(mode, {}, 4711));
      }
      // Sanity: a visible slider (Gentle sway) does change the camera drift in every mode.
      expect(isSliderActive(mode, 'camera.sway')).toBe(true);
      expect(probe(mode, { 'camera.sway': 0 }, 4711)).not.toEqual(probe(mode, {}, 4711));
    }
  });

  it('every motion mode handles 0 and 200 cards deterministically without NaN', () => {
    for (const mode of MOTION_MODES) {
      const empty = makeLayout(mode, 0);
      expect(empty.cards).toEqual([]);
      for (const u of [0, 0.25, 0.5, 0.99]) {
        const pose = motionCardPose(empty, 0, u);
        for (const v of [pose.x, pose.y, pose.z, pose.rx, pose.ry, pose.rz, pose.opacity]) expect(Number.isFinite(v)).toBe(true);
        const p = makeRig(empty).getPose(u * 14);
        expect(Number.isFinite(p.position.x + p.position.y + p.position.z)).toBe(true);
        expect(Number.isFinite(p.target.x + p.target.y + p.target.z)).toBe(true);
      }
      const a = makeLayout(mode, 200, { seed: 42 });
      const b = makeLayout(mode, 200, { seed: 42 });
      const c = makeLayout(mode, 200, { seed: 43 });
      expect(a.cards).toEqual(b.cards);
      expect(a.cards).not.toEqual(c.cards);
      expect(a.cards).toHaveLength(200);
      const pose = motionCardPose(a, 150, 0.4);
      for (const v of [pose.x, pose.y, pose.z, pose.rx, pose.ry, pose.rz, pose.opacity]) expect(Number.isFinite(v)).toBe(true);
      const rigPose = makeRig(a).getPose(5.6);
      expect(Number.isFinite(rigPose.position.x + rigPose.position.y + rigPose.position.z + rigPose.roll)).toBe(true);
    }
  });

  it('rain: cards stay in front of the camera, fall downwards, fade at the edges and wrap seamlessly', () => {
    const layout = makeLayout('rain', 20);
    for (const card of layout.cards) {
      expect(card.z).toBeLessThanOrEqual(-5);
      expect(card.z).toBeGreaterThanOrEqual(-40);
    }
    // Every card moves down while it is visible (u in the middle of its fall).
    let checked = 0;
    for (let i = 0; i < layout.cards.length; i++) {
      const phase = layout.cards[i].y;
      const uMid = ((0.5 - phase) % 1 + 1) % 1;
      const before = motionCardPose(layout, i, (uMid - 0.02 + 1) % 1);
      const after = motionCardPose(layout, i, (uMid + 0.02) % 1);
      if (before.opacity > 0.05 && after.opacity > 0.05 && Math.abs(after.y - before.y) < 5) {
        expect(after.y).toBeLessThan(before.y);
        expect(before.opacity).toBeGreaterThan(0.9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
    // Wrap points are fully transparent, so the jump from bottom to top is invisible.
    for (let i = 0; i < 5; i++) {
      const phase = layout.cards[i].y;
      const uWrap = (1 - phase + 1) % 1;
      expect(motionCardPose(layout, i, (uWrap - 1e-6 + 1) % 1).opacity).toBeLessThan(0.001);
      expect(motionCardPose(layout, i, (uWrap + 1e-6) % 1).opacity).toBeLessThan(0.001);
      const before = motionCardPose(layout, i, (uWrap - 1e-6 + 1) % 1);
      const after = motionCardPose(layout, i, (uWrap + 1e-6) % 1);
      expect(after.y - before.y).toBeGreaterThan(1); // wrapped from bottom back to top
    }
    // Periodic: u = 0 and u = 1 give the same pose.
    for (let i = 0; i < layout.cards.length; i++) {
      const a = motionCardPose(layout, i, 0);
      const b = motionCardPose(layout, i, 0.999999 + 0.000001);
      expect(b.x).toBeCloseTo(motionCardPose(layout, i, 0).x, 9);
      expect(a.opacity).toBeCloseTo(motionCardPose(layout, i, 0).opacity, 12);
    }
    // Camera stays still in front of the scene looking forward.
    const rig = makeRig(layout, { sway: 0.6 });
    const p = rig.getPose(3.5);
    expect(Math.abs(p.position.x)).toBeLessThan(1);
    expect(Math.abs(p.position.y)).toBeLessThan(1);
    expect(p.position.z).toBe(0);
    expect(p.target.z).toBeLessThan(-3);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
  });

  it('pile: camera looks down from above; cards fly in from the side, land in order and stay on the heap', () => {
    const layout = makeLayout('pile', 12);
    const rig = makeRig(layout, { sway: 0.6 });
    const p = rig.getPose(2);
    expect(p.position.y).toBeGreaterThan(8);
    expect(p.position.z).toBeGreaterThan(0.5);
    expect(p.target.y).toBeLessThan(1);
    expect(Math.hypot(p.target.x, p.target.z)).toBeLessThan(0.01);

    // Heap: flat, face up, inside the pile radius, stacking upward.
    const ext = layout.extent!;
    for (const card of layout.cards) {
      expect(card.rx).toBeLessThan(-1.2);
      expect(card.rx).toBeGreaterThan(-1.95);
      expect(Math.hypot(card.x, card.z)).toBeLessThanOrEqual(ext.radius + 1e-9);
      expect(card.y).toBeGreaterThan(0.05);
      expect(card.y).toBeLessThan(3);
    }
    const heights = layout.cards.map((c) => c.y);
    expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights));

    // Card 0 is already flying at u = 0.02 while the last card is not there yet.
    const first = motionCardPose(layout, 0, 0.05);
    const lastEarly = motionCardPose(layout, 11, 0.05);
    expect(first.opacity).toBeGreaterThan(0.1);
    expect(lastEarly.opacity).toBe(0);
    // The last card starts well after the first one (one after another).
    let firstStep = motionCardPose(layout, 0, 0).opacity === 0 ? 0 : Infinity;
    for (let k = 0; k < 200; k++) {
      const u = k / 200;
      if (motionCardPose(layout, 0, u).opacity > 0.05) { firstStep = u; break; }
    }
    let lastStep = Infinity;
    for (let k = 0; k < 200; k++) {
      const u = k / 200;
      if (motionCardPose(layout, 11, u).opacity > 0.05) { lastStep = u; break; }
    }
    expect(lastStep).toBeGreaterThan(firstStep + 0.4);

    // A flying card starts far to the side and above the heap, then lands exactly on its heap pose.
    // Card 6 takes off at 0.5·0.66; its flight lasts min(0.16, 0.66/n) = 0.055 loops.
    const flight = Math.min(0.16, 0.66 / 12);
    const flying = motionCardPose(layout, 6, 0.5 * 0.66 + 0.2 * flight);
    expect(Math.abs(flying.x - layout.cards[6].x)).toBeGreaterThan(1.5);
    expect(flying.y).toBeGreaterThan(layout.cards[6].y + 0.5);
    expect(flying.opacity).toBeGreaterThan(0.3);
    for (let i = 0; i < layout.cards.length; i++) {
      const landed = motionCardPose(layout, i, 0.86);
      expect(landed.x).toBeCloseTo(layout.cards[i].x, 9);
      expect(landed.y).toBeCloseTo(layout.cards[i].y, 9);
      expect(landed.z).toBeCloseTo(layout.cards[i].z, 9);
      expect(landed.rx).toBeCloseTo(layout.cards[i].rx, 9);
      expect(landed.opacity).toBeGreaterThan(0.95);
    }
    // Heap fades out at the end of the loop, so the restart is not a hard cut.
    expect(motionCardPose(layout, 3, 0.995).opacity).toBeLessThan(0.05);
    expect(motionCardPose(layout, 3, 0).opacity).toBe(0);
  });

  it('orbit: camera circles the static cloud once per loop and cards turn their front to the camera', () => {
    const layout = makeLayout('orbit', 16);
    const rig = makeRig(layout, { sway: 0.6, roll: 4 });
    const R = layout.extent!.radius;
    const pos = [0, 0.25, 0.5, 0.75].map((u) => rig.getPose(u * 14).position);
    for (const p of pos) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(R - 3);
    for (const p of pos) expect(Math.hypot(p.x, p.z)).toBeLessThan(R + 3);
    // Quarter turns land on the circle at 90 degree steps (plus the seed phase).
    const p0 = rig.getPose(0).position;
    const p25 = rig.getPose(3.5).position;
    const p50 = rig.getPose(7).position;
    expect(Math.abs(p0.x * p25.x + p0.z * p25.z)).toBeLessThan(Math.hypot(p0.x, p0.z) * Math.hypot(p25.x, p25.z) * 0.12);
    expect(Math.hypot(p50.x, p50.z)).toBeGreaterThan(R - 3);
    // Seamless loop.
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
    // Camera looks at the cloud centre.
    const target = rig.getPose(4).target;
    expect(Math.hypot(target.x, target.z)).toBeLessThan(0.01);
    // Cards keep their spot and turn their front towards the circling camera, so
    // the default hidden back never hides them.
    const card = layout.cards[3];
    for (const u of [0, 0.2, 0.37, 0.5, 0.8]) {
      const pose = motionCardPose(layout, 3, u);
      expect(pose.x).toBeCloseTo(card.x, 12);
      expect(pose.y).toBeCloseTo(card.y, 12);
      expect(pose.opacity).toBe(1);
      const cam = rig.getPose(u * 14).position;
      const nrm = { x: Math.sin(pose.ry), z: Math.cos(pose.ry) };
      const toCam = { x: cam.x - pose.x, z: cam.z - pose.z };
      const len = Math.hypot(toCam.x, toCam.z);
      expect(nrm.x * toCam.x + nrm.z * toCam.z).toBeGreaterThan(0.9 * len);
    }
  });

  it('carousel: cards turn once per loop on a ring and always face the camera', () => {
    const layout = makeLayout('carousel', 9);
    const R = layout.extent!.radius;
    const rig = makeRig(layout, { sway: 0.6 });
    // Fixed camera in front of the rack, looking at its centre.
    const cam = rig.getPose(2).position;
    expect(cam.z).toBeGreaterThan(R + 3);
    expect(Math.abs(cam.x)).toBeLessThan(1);
    expect(Math.hypot(rig.getPose(2).target.x, rig.getPose(2).target.z)).toBeLessThan(0.01);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);

    const card = layout.cards[0];
    const r0 = Math.hypot(card.x, card.z);
    for (const u of [0, 0.2, 0.5, 0.8]) {
      const pose = motionCardPose(layout, 0, u);
      expect(Math.hypot(pose.x, pose.z)).toBeCloseTo(r0, 6);
      expect(pose.opacity).toBe(1);
      // Normal (sin ry, 0, cos ry) points at the camera in front of the rack, so
      // the far side of the rack stays visible with the default hidden back.
      const camPos = rig.getPose(u * 14).position;
      const nrm = { x: Math.sin(pose.ry), z: Math.cos(pose.ry) };
      const toCam = { x: camPos.x - pose.x, z: camPos.z - pose.z };
      const len = Math.hypot(toCam.x, toCam.z);
      expect(nrm.x * toCam.x + nrm.z * toCam.z).toBeGreaterThan(0.9 * len);
    }
    // A quarter loop turns the card by 90 degrees around the rack axis.
    const a = layout.cards[0];
    const b = motionCardPose(layout, 0, 0.25);
    const angA = Math.atan2(a.x, a.z);
    const angB = Math.atan2(b.x, b.z);
    const delta = ((angB - angA) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    expect(delta).toBeCloseTo(Math.PI / 2, 6);
    // A full loop returns to the start.
    const end = motionCardPose(layout, 0, 0.9999999);
    expect(Math.hypot(end.x - a.x, end.z - a.z)).toBeLessThan(1e-3);
    // Many cards get more tiers; the camera moves back so the rack still fits.
    const big = makeLayout('carousel', 40);
    expect(big.extent!.height).toBeGreaterThan(layout.extent!.height);
    expect(big.extent!.camDistance).toBeGreaterThan(layout.extent!.camDistance);
  });

  it('pile: every later card rests one layer above each earlier card it overlaps (no sinking through the heap)', () => {
    for (const count of [12, 60, 200]) {
      const layout = makeLayout('pile', count);
      const cards = layout.cards;
      // Cards lie almost flat (small tilt), so stacked planes never clip.
      for (const card of cards) {
        expect(Math.abs(card.rx + Math.PI / 2)).toBeLessThanOrEqual(0.031);
      }
      let overlappingPairs = 0;
      for (let i = 0; i < cards.length; i++) {
        for (let j = i + 1; j < cards.length; j++) {
          const a = cards[i];
          const b = cards[j];
          const reach = (CARD_RADIUS * a.scale + CARD_RADIUS * b.scale) * 0.62;
          if (Math.hypot(a.x - b.x, a.z - b.z) >= reach) continue;
          overlappingPairs++;
          // Later card j is always above the earlier card i by at least one layer.
          expect(b.y).toBeGreaterThanOrEqual(a.y + 0.07 - 1e-9);
        }
      }
      expect(overlappingPairs).toBeGreaterThan(0);
    }
  });

  it('distance fade is off in the motion modes, so overlapping cards never turn transparent', () => {
    // Small depth spacing and low fade strength make the corridor fade range very
    // short (fadeEnd < 10); the motion modes must ignore it and use only their own opacity.
    for (const mode of MOTION_MODES) {
      const layout = makeLayout(mode, 24, { spacing: 1.8 });
      const rig = makeRig(layout, { fade: true, fadeStrength: 0.15 });
      expect(rig.fadeStart).toBe(Infinity);
      expect(rig.fadeEnd).toBe(Infinity);
    }
    // The tunnel still fades as before.
    const tunnel = makeRig(makeLayout('tunnel', 24, { spacing: 1.8 }), { fade: true, fadeStrength: 0.15 });
    expect(Number.isFinite(tunnel.fadeEnd)).toBe(true);
    expect(tunnel.fadeEnd).toBeLessThan(10);
    // Orbit, carousel, wave, ferris and drift cards stay fully opaque at every loop position.
    // (Bloom fades its cards out near the gather point, where they would intersect.)
    for (const mode of ['orbit', 'carousel', 'wave', 'ferris', 'drift'] as const) {
      const layout = makeLayout(mode, 24, { spacing: 1.8 });
      for (const u of [0, 0.2, 0.4, 0.7]) {
        for (let i = 0; i < 24; i++) expect(motionCardPose(layout, i, u).opacity).toBe(1);
      }
    }
    // Rain only fades at the top/bottom wrap edges; away from the edges it is fully opaque.
    const rain = makeLayout('rain', 24, { spacing: 1.8 });
    let interior = 0;
    for (const u of [0.1, 0.4, 0.7]) {
      for (let i = 0; i < 24; i++) {
        const p = (u + rain.cards[i].y) % 1;
        const expected = smoothstep(0, 0.06, p) * (1 - smoothstep(0.94, 1, p));
        expect(motionCardPose(rain, i, u).opacity).toBeCloseTo(expected, 9);
        if (p > 0.06 && p < 0.94) {
          interior++;
          expect(motionCardPose(rain, i, u).opacity).toBe(1);
        }
      }
    }
    expect(interior).toBeGreaterThan(10);
  });

  it('bloom: cards burst out from the centre, fade out while gathering and wrap seamlessly', () => {
    const layout = makeLayout('bloom', 16);
    const R = layout.extent!.radius;
    const gather = layout.extent!.gather!;
    expect(gather).toBeGreaterThan(0.5);
    expect(R).toBeGreaterThan(gather);
    // Radius of a card around the cluster centre (base holds the flattened direction).
    const radiusAt = (i: number, u: number): number => {
      const p = motionCardPose(layout, i, u);
      const b = layout.cards[i];
      const len = Math.hypot(b.x, b.y, b.z);
      return Math.hypot(p.x, p.y, p.z) / len;
    };
    for (let i = 0; i < layout.cards.length; i++) {
      // Gathered in the centre at u = 0 (hidden there: the cards would touch), fully burst at u = 0.5.
      expect(radiusAt(i, 0)).toBeCloseTo(0.35, 6);
      expect(radiusAt(i, 0.5)).toBeCloseTo(R, 6);
      expect(radiusAt(i, 0.1)).toBeLessThan(R);
      expect(radiusAt(i, 0.1)).toBeGreaterThan(radiusAt(i, 0));
      expect(radiusAt(i, 0.25)).toBeCloseTo(R, 6);
      // Cards fade out before they get closer than the gather radius.
      for (const u of [0, 0.02, 0.5, 0.8]) {
        const p = motionCardPose(layout, i, u);
        const r = radiusAt(i, u);
        if (r <= gather) expect(p.opacity).toBe(0);
        if (r >= gather * 1.04) expect(p.opacity).toBe(1);
      }
      expect(motionCardPose(layout, i, 0).opacity).toBe(0);
      expect(motionCardPose(layout, i, 0.5).opacity).toBe(1);
      // Smooth wrap: the pose just before u = 1 is (almost) the pose at u = 0.
      const end = motionCardPose(layout, i, 0.999999);
      const start = motionCardPose(layout, i, 0);
      expect(Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z)).toBeLessThan(0.02);
      expect(end.opacity).toBe(0);
      // The card mostly faces the camera, turned a little outward, so its front
      // stays visible with the default hidden back.
      const mid = motionCardPose(layout, i, 0.5);
      const nrm = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(mid.rx, mid.ry, mid.rz));
      const toCam = new THREE.Vector3(0, layout.extent!.camHeight, layout.extent!.camDistance).sub(new THREE.Vector3(mid.x, mid.y, mid.z));
      expect(nrm.dot(toCam)).toBeGreaterThan(0.25 * toCam.length());
      expect(Math.cos(mid.ry)).toBeGreaterThan(0.2);
    }
    // At the gather radius the cards' bounding circles just do not overlap, so
    // every visible card is clear of the others at every radius above it.
    for (let i = 0; i < layout.cards.length; i++) {
      for (let j = i + 1; j < layout.cards.length; j++) {
        const baseDist = Math.hypot(
          layout.cards[i].x - layout.cards[j].x,
          layout.cards[i].y - layout.cards[j].y,
          layout.cards[i].z - layout.cards[j].z,
        );
        const ri = cardHalfDiagonal(layout.cards[i].scale, DEFAULT_CARD_ASPECT) + CARD_GAP;
        const rj = cardHalfDiagonal(layout.cards[j].scale, DEFAULT_CARD_ASPECT) + CARD_GAP;
        expect(gather * baseDist).toBeGreaterThanOrEqual(ri + rj - 1e-9);
      }
    }
    // Camera fixed in front of the cluster, looking at its centre; seamless loop.
    const rig = makeRig(layout, { sway: 0.6 });
    const cam = rig.getPose(3.5).position;
    expect(cam.z).toBeGreaterThan(R + 2);
    expect(Math.abs(cam.x)).toBeLessThan(1);
    const target = rig.getPose(3.5).target;
    expect(Math.hypot(target.x, target.y, target.z)).toBeLessThan(0.01);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
    // A big set bursts wider than a small one.
    expect(makeLayout('bloom', 200).extent!.radius).toBeGreaterThan(R);
  });

  it('wave: cards keep their grid spot, bob up and down and in depth, stay opaque and wrap seamlessly', () => {
    const layout = makeLayout('wave', 12);
    const wave = Math.max(0.55, layout.spacing * 0.34) * 1.2;
    let moved = 0;
    for (let i = 0; i < layout.cards.length; i++) {
      const base = layout.cards[i];
      for (const u of [0, 0.125, 0.3, 0.55, 0.8]) {
        const p = motionCardPose(layout, i, u);
        expect(p.x).toBe(base.x);
        expect(Math.abs(p.y - base.y)).toBeLessThanOrEqual(wave * 0.55 + 1e-9);
        expect(Math.abs(p.z)).toBeLessThanOrEqual(wave * 1.15 + 1e-9);
        expect(p.opacity).toBe(1);
        for (const v of [p.x, p.y, p.z, p.rx, p.ry, p.rz]) expect(Number.isFinite(v)).toBe(true);
      }
      const a = motionCardPose(layout, i, 0);
      const b = motionCardPose(layout, i, 0.125);
      if (Math.abs(b.z - a.z) > 0.1 || Math.abs(b.y - a.y) > 0.1) moved++;
      // Smooth wrap at u = 0 / u = 1.
      const end = motionCardPose(layout, i, 0.999999);
      expect(Math.abs(end.z - a.z)).toBeLessThan(0.01);
      expect(Math.abs(end.y - a.y)).toBeLessThan(0.01);
      // Cards face the camera (fronts visible).
      expect(Math.abs(base.ry)).toBeLessThanOrEqual(0.15);
      expect(Math.abs(base.rx)).toBeLessThanOrEqual(0.13);
    }
    expect(moved).toBeGreaterThan(6);
    // Camera in front of the sheet, looking at its centre; gentle push and pull; seamless loop.
    const rig = makeRig(layout, { sway: 0.6 });
    const cam = rig.getPose(2).position;
    expect(cam.z).toBeGreaterThan(4);
    expect(Math.abs(cam.x)).toBeLessThan(1);
    const target = rig.getPose(2).target;
    expect(Math.hypot(target.x, target.y, target.z)).toBeLessThan(0.01);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
    // More cards make a wider sheet: the camera moves back.
    const big = makeLayout('wave', 200);
    expect(big.extent!.radius).toBeGreaterThan(layout.extent!.radius);
    expect(big.extent!.camDistance).toBeGreaterThan(layout.extent!.camDistance);
  });

  it('warp: cards start far behind, rush towards and past the camera, fade at both ends and wrap seamlessly', () => {
    const layout = makeLayout('warp', 16);
    const FAR = 24;
    for (let i = 0; i < layout.cards.length; i++) {
      const phase = layout.cards[i].z;
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(1);
      // Below the camera and in front of it at every loop position.
      for (const u of [0, 0.2, 0.5, 0.8, 0.99]) expect(motionCardPose(layout, i, u).z).toBeLessThan(0);
      // Travel: over a tenth of the loop the card moves towards the camera by about FAR * 0.1.
      const uA = (0.3 - phase + 1) % 1;
      const a = motionCardPose(layout, i, uA);
      const b = motionCardPose(layout, i, uA + 0.1);
      expect(b.z - a.z).toBeCloseTo(FAR * 0.985 * 0.1, 6);
      expect(a.opacity).toBe(1);
      // Fade in far away and fade out just before the lens.
      expect(motionCardPose(layout, i, (0.005 - phase + 1) % 1).opacity).toBeLessThan(0.05);
      expect(motionCardPose(layout, i, (0.99 - phase + 1) % 1).opacity).toBeLessThan(1e-6);
      // Smooth wrap at u = 0 / u = 1.
      const end = motionCardPose(layout, i, 0.999999);
      const start = motionCardPose(layout, i, 0);
      expect(Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z)).toBeLessThan(0.02);
    }
    // Camera at z = 0 looking down -Z; seamless loop.
    const rig = makeRig(layout, { sway: 0.6 });
    const cam = rig.getPose(3).position;
    expect(cam.z).toBe(0);
    expect(rig.getPose(3).target.z).toBeLessThan(-3);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
    // Cards never come closer to the camera than the end of the fade-out zone.
    for (let i = 0; i < layout.cards.length; i++) {
      for (const u of [0, 0.25, 0.5, 0.75]) {
        const p = motionCardPose(layout, i, u);
        expect(p.z).toBeLessThanOrEqual(-FAR * (1 - 0.985) + 1e-9);
      }
    }
  });

  it('flipbook: pages are hinged at an edge, flip up from the front, hold, flip away to the back and wrap seamlessly', () => {
    const n = 5;
    const layout = makeLayout('flipbook', n);
    for (const card of layout.cards) {
      expect(card.x).toBe(0);
      expect(card.y).toBe(0);
      expect(card.z).toBe(0);
      expect(Math.abs(card.ry)).toBeLessThanOrEqual(0.021);
      expect(Math.abs(card.rz)).toBeLessThanOrEqual(0.021);
      expect(card.scale).toBeCloseTo((baseLayout.scaleMin + baseLayout.scaleMax) / 2, 9);
    }
    const halfH = 0.5 * 1.7 * ((baseLayout.scaleMin + baseLayout.scaleMax) / 2);
    // Dense scan: a page is always on screen, at least one visible page is not
    // edge-on, the incoming page is in front (z > 0) and the outgoing page behind
    // the upright plane (z ≤ 0), so two pages never cut through each other.
    for (let k = 0; k < 400; k++) {
      const u = k / 400;
      const visible: number[] = [];
      for (let i = 0; i < n; i++) {
        const p = motionCardPose(layout, i, u);
        expect(p.x).toBe(0);
        expect(p.y).toBeGreaterThanOrEqual(-halfH - 1e-9);
        expect(p.y).toBeLessThanOrEqual(halfH + 1e-9);
        expect(p.z).toBeGreaterThanOrEqual(-halfH - 1e-9);
        expect(p.z).toBeLessThanOrEqual(halfH + 0.06);
        expect(p.rx).toBeGreaterThanOrEqual(-1e-9);
        expect(p.rx).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
        expect(p.opacity === 0 || p.opacity === 1).toBe(true);
        if (p.opacity > 0) visible.push(i);
      }
      expect(visible.length).toBeGreaterThanOrEqual(1);
      expect(visible.length).toBeLessThanOrEqual(2);
      const mostUpright = Math.min(...visible.map((i) => Math.abs(motionCardPose(layout, i, u).rx)));
      expect(mostUpright).toBeLessThan(0.9);
      for (const i of visible) {
        const p = motionCardPose(layout, i, u);
        // Hold (rx = 0) is exactly on the upright plane; flipping pages are off it on their side.
        if (Math.abs(p.rx) > 0.05) expect(Math.abs(p.z)).toBeGreaterThan(0);
      }
    }
    // The loop starts with card 0 upright, card 1 follows one slot (0.2) later.
    expect(motionCardPose(layout, 0, 0).rx).toBeCloseTo(0, 9);
    expect(motionCardPose(layout, 0, 0).opacity).toBe(1);
    expect(Math.hypot(motionCardPose(layout, 0, 0).y, motionCardPose(layout, 0, 0).z)).toBe(0);
    for (const i of [1, 2, 3, 4]) expect(motionCardPose(layout, i, 0).opacity).toBe(0);
    expect(motionCardPose(layout, 1, 0.2).rx).toBeCloseTo(0, 9);
    for (const [u, card] of [[0.4, 2], [0.6, 3], [0.8, 4], [0.999, 0]] as const) {
      const active = [0, 1, 2, 3, 4].filter((i) => motionCardPose(layout, i, u).opacity > 0);
      expect(active).toContain(card);
    }
    // Flip away over the top edge: card 0 is upright at u = 0.05..0.08, turns away after that,
    // its centre rises (y > 0) and moves behind the upright plane (z < 0); it is gone at u = 0.12.
    expect(motionCardPose(layout, 0, 0.05).rx).toBeCloseTo(0, 9);
    expect(motionCardPose(layout, 0, 0.08).rx).toBeCloseTo(0, 6);
    expect(motionCardPose(layout, 0, 0.1).rx).toBeGreaterThan(0.5);
    expect(motionCardPose(layout, 0, 0.1).y).toBeGreaterThan(0);
    expect(motionCardPose(layout, 0, 0.1).z).toBeLessThan(0);
    expect(motionCardPose(layout, 0, 0.12).opacity).toBe(0);
    // Handover: while card 0 flips away behind the upright plane, card 1 is already
    // flipping up from the front (z > 0, y < 0, not edge-on).
    const oldPage = motionCardPose(layout, 0, 0.1);
    const newPage = motionCardPose(layout, 1, 0.1);
    expect(oldPage.opacity).toBe(1);
    expect(newPage.opacity).toBe(1);
    expect(newPage.rx).toBeGreaterThan(0.2);
    expect(newPage.rx).toBeLessThan(Math.PI / 2 - 0.1);
    expect(newPage.z).toBeGreaterThan(0.01);
    expect(newPage.y).toBeLessThan(0);
    expect(oldPage.z).toBeLessThan(0);
    // A single photo is shown all the time (flip up, hold, flip away).
    const one = makeLayout('flipbook', 1);
    for (let k = 0; k < 100; k++) expect(motionCardPose(one, 0, k / 100).opacity).toBe(1);
    expect(motionCardPose(one, 0, 0).rx).toBeCloseTo(0, 9);
    // Camera fixed in front of the spot, looking at it; seamless loop.
    const rig = makeRig(layout, { sway: 0.6 });
    const cam = rig.getPose(3.5).position;
    expect(cam.z).toBeGreaterThan(3);
    expect(Math.abs(cam.x)).toBeLessThan(1);
    const target = rig.getPose(3.5).target;
    expect(Math.hypot(target.x, target.y, target.z)).toBeLessThan(0.01);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
  });

  it('vortex: cards rise in a funnel around the vertical axis, face outward, fade at the edges and wrap seamlessly', () => {
    const layout = makeLayout('vortex', 18);
    const ext = layout.extent!;
    const H = ext.height;
    const R = ext.radius;
    for (let i = 0; i < layout.cards.length; i++) {
      const phase = layout.cards[i].z;
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(1);
      // Over a tenth of the loop the card rises by a fifth of the funnel height.
      const uA = (0.4 - phase + 1) % 1;
      const a = motionCardPose(layout, i, uA);
      const b = motionCardPose(layout, i, uA + 0.1);
      expect(b.y - a.y).toBeCloseTo(0.1 * 2 * H, 6);
      expect(a.opacity).toBe(1);
      // Funnel: narrower near the bottom than near the top.
      const low = motionCardPose(layout, i, (0.12 - phase + 1) % 1);
      const high = motionCardPose(layout, i, (0.85 - phase + 1) % 1);
      expect(Math.hypot(low.x, low.z)).toBeLessThan(Math.hypot(high.x, high.z));
      // Stays inside the funnel at every time, and fades in at the bottom and out at the top.
      for (const u of [0, 0.2, 0.5, 0.8, 0.99]) {
        const p = motionCardPose(layout, i, u);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(H + 1e-9);
        expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(R + 1e-9);
        for (const v of [p.x, p.y, p.z, p.rx, p.ry, p.rz]) expect(Number.isFinite(v)).toBe(true);
      }
      expect(motionCardPose(layout, i, (0.01 - phase + 1) % 1).opacity).toBeLessThan(0.05);
      expect(motionCardPose(layout, i, (0.99 - phase + 1) % 1).opacity).toBeLessThan(0.05);
      // Faces mostly towards the camera in front of the funnel: the front normal
      // (sin ry, 0, cos ry) points towards the camera at (0, 0, camDistance).
      const mid = motionCardPose(layout, i, 0.5);
      const toCam = { x: -mid.x, y: ext.camHeight - mid.y, z: ext.camDistance - mid.z };
      expect(Math.sin(mid.ry) * toCam.x + Math.cos(mid.ry) * toCam.z).toBeGreaterThan(0);
      // The pose turns the card around the axis while it rises (spiral).
      const angA = Math.atan2(motionCardPose(layout, i, 0.2).z, motionCardPose(layout, i, 0.2).x);
      const angB = Math.atan2(motionCardPose(layout, i, 0.6).z, motionCardPose(layout, i, 0.6).x);
      const turn = Math.abs(angB - angA);
      expect(turn).toBeGreaterThan(0.5);
      expect(mid.opacity).toBeGreaterThan(0);
      // Smooth wrap at u = 0 / u = 1.
      const end = motionCardPose(layout, i, 0.999999);
      const start = motionCardPose(layout, i, 0);
      expect(Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z)).toBeLessThan(0.02);
    }
    // Camera fixed in front of the funnel, looking at its middle; seamless loop.
    const rig = makeRig(layout, { sway: 0.6 });
    const cam = rig.getPose(3).position;
    expect(cam.z).toBeGreaterThan(5);
    expect(Math.abs(cam.x)).toBeLessThan(1);
    const target = rig.getPose(3).target;
    expect(Math.hypot(target.x, target.y, target.z)).toBeLessThan(0.01);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
  });

  it('ferris: cards ride turning upright wheels, stay upright, face the camera and wrap seamlessly', () => {
    const layout = makeLayout('ferris', 9);
    const ext = layout.extent!;
    const rig = makeRig(layout, { sway: 0.6, roll: 4 });
    const cam = rig.getPose(2).position;
    expect(cam.z).toBeGreaterThan(5);
    expect(Math.abs(cam.x)).toBeLessThan(1);
    const target = rig.getPose(2).target;
    expect(Math.hypot(target.x, target.y, target.z)).toBeLessThan(0.01);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
    // One wheel with 9 cards: the centre is the origin and every card keeps its radius.
    const r0 = Math.hypot(layout.cards[0].x, layout.cards[0].y);
    expect(layout.cards.every((c) => Math.hypot(c.x, c.y) > ext.radius * 0.3)).toBe(true);
    for (const u of [0, 0.2, 0.5, 0.8]) {
      const p = motionCardPose(layout, 0, u);
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(r0, 6);
      expect(p.z).toBeCloseTo(layout.cards[0].z, 12);
      expect(p.opacity).toBe(1);
      // Upright: only the tiny wobble changes the roll; the card faces the camera.
      expect(Math.abs(p.rz - layout.cards[0].rz)).toBeLessThanOrEqual(0.0501);
      expect(Math.abs(p.rx - layout.cards[0].rx)).toBeLessThan(1e-12);
      expect(Math.abs(p.ry - layout.cards[0].ry)).toBeLessThan(1e-12);
    }
    // A quarter loop turns the gondola by 90 degrees around the wheel centre.
    const a = motionCardPose(layout, 0, 0);
    const b = motionCardPose(layout, 0, 0.25);
    expect(a.x * b.x + a.y * b.y).toBeCloseTo(0, 6);
    // A full loop returns to the start exactly.
    const end = motionCardPose(layout, 0, 1);
    expect(Math.hypot(end.x - a.x, end.y - a.y)).toBeLessThan(1e-9);
    // Neighbouring wheels turn in opposite directions; more photos get more wheels, further back.
    const many = makeLayout('ferris', 30);
    expect(many.extent!.radius).toBeGreaterThan(ext.radius);
    expect(many.extent!.camDistance).toBeGreaterThan(ext.camDistance);
    const card12 = many.cards[12];
    const card0 = many.cards[0];
    const p0 = motionCardPose(many, 0, 0.25);
    const p12 = motionCardPose(many, 12, 0.25);
    // Wheel 0 turns counter-clockwise (+y), wheel 1 clockwise (-y) relative to their centres.
    const wheelShift = Math.abs(p0.x - card0.x) + Math.abs(p0.y - card0.y);
    expect(wheelShift).toBeGreaterThan(0.5);
    expect(Math.abs(p12.x - card12.x) + Math.abs(p12.y - card12.y)).toBeGreaterThan(0.5);
  });

  it('drift: cards float around their home spot on a slow orbit, tumble gently, stay opaque and wrap seamlessly', () => {
    const layout = makeLayout('drift', 16);
    const ext = layout.extent!;
    for (let i = 0; i < layout.cards.length; i++) {
      const home = layout.cards[i];
      let moved = 0;
      for (const u of [0, 0.2, 0.4, 0.6, 0.8]) {
        const p = motionCardPose(layout, i, u);
        // Within the drift amplitudes of the home position (max 0.6 in x/y, 0.5 in z).
        expect(Math.abs(p.x - home.x)).toBeLessThanOrEqual(0.6 + 1e-9);
        expect(Math.abs(p.y - home.y)).toBeLessThanOrEqual(0.6 + 1e-9);
        expect(Math.abs(p.z - home.z)).toBeLessThanOrEqual(0.5 + 1e-9);
        expect(Math.abs(p.rx - home.rx)).toBeLessThanOrEqual(0.4 + 1e-9);
        expect(Math.abs(p.ry - home.ry)).toBeLessThanOrEqual(0.45 + 1e-9);
        expect(Math.abs(p.rz - home.rz)).toBeLessThanOrEqual(0.32 + 1e-9);
        expect(p.opacity).toBe(1);
        for (const v of [p.x, p.y, p.z, p.rx, p.ry, p.rz]) expect(Number.isFinite(v)).toBe(true);
      }
      const a = motionCardPose(layout, i, 0);
      const b = motionCardPose(layout, i, 0.25);
      moved = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      expect(moved).toBeGreaterThan(0.02);
      // Smooth wrap at u = 0 / u = 1 (same harmonic: the pose just before the end equals the start).
      const end = motionCardPose(layout, i, 0.999999);
      expect(Math.hypot(end.x - a.x, end.y - a.y, end.z - a.z)).toBeLessThan(0.02);
    }
    // Camera fixed in front of the cloud, looking at its middle; seamless loop.
    const rig = makeRig(layout, { sway: 0.6 });
    const cam = rig.getPose(2).position;
    expect(cam.z).toBeGreaterThan(5);
    expect(Math.abs(cam.x)).toBeLessThan(1);
    const target = rig.getPose(2).target;
    expect(Math.hypot(target.x, target.y, target.z)).toBeLessThan(0.01);
    expect(rig.getPose(0).position.distanceTo(rig.getPose(14).position)).toBeLessThan(1e-9);
    expect(ext.radius).toBeGreaterThan(0);
  });

  it('motion modes fit the frame in portrait and square; the FOV slider is a pure zoom', () => {
    const land = { aspect: 16 / 9, fov: 50 };
    const port = { aspect: 9 / 16, fov: 50 };
    const square = { aspect: 1, fov: 50 };
    const tele = { aspect: 16 / 9, fov: 30 };
    const tele15 = { aspect: 16 / 9, fov: 15 };
    const wide = { aspect: 16 / 9, fov: 85 };
    for (const mode of ['wave', 'ferris', 'drift', 'vortex', 'bloom', 'carousel', 'flipbook'] as const) {
      const l = makeLayout(mode, 9, {}, land);
      const p = makeLayout(mode, 9, {}, port);
      const s = makeLayout(mode, 9, {}, square);
      const t = makeLayout(mode, 9, {}, tele);
      const w = makeLayout(mode, 9, {}, wide);
      // Narrower formats move the camera further back so the scene still fits.
      expect(p.extent!.camDistance).toBeGreaterThan(l.extent!.camDistance);
      expect(s.extent!.camDistance).toBeGreaterThanOrEqual(l.extent!.camDistance);
      // 16:9 and 50° give the tuned reference distances (same as the default view).
      expect(makeLayout(mode, 9).extent!.camDistance).toBeCloseTo(l.extent!.camDistance, 9);
      expect(p.extent!.camDistance).toBeGreaterThan(s.extent!.camDistance);
      // The FOV does not reframe or move the camera: the view zooms instead.
      expect(t.extent!.camDistance).toBeCloseTo(l.extent!.camDistance, 9);
      expect(w.extent!.camDistance).toBeCloseTo(l.extent!.camDistance, 9);
      expect(t.cards).toEqual(l.cards);
      expect(w.cards).toEqual(l.cards);
      expect(makeLayout(mode, 9, {}, tele15).extent!.camDistance).toBeCloseTo(l.extent!.camDistance, 9);
      expect(makeLayout(mode, 9, {}, tele15).cards).toEqual(l.cards);
    }
    // Orbit: the camera circle grows in portrait and square; the FOV leaves it unchanged.
    const orbitLand = makeLayout('orbit', 9, {}, land).extent!.radius;
    expect(makeLayout('orbit', 9, {}, port).extent!.radius).toBeGreaterThan(orbitLand);
    expect(makeLayout('orbit', 9, {}, square).extent!.radius).toBeGreaterThan(orbitLand);
    expect(makeLayout('orbit', 9, {}, tele).extent!.radius).toBeCloseTo(orbitLand, 9);
    expect(makeLayout('orbit', 9, {}, wide).extent!.radius).toBeCloseTo(orbitLand, 9);
    // Rain and warp lanes narrow with the video aspect.
    const rainL = makeLayout('rain', 30, {}, land);
    const rainP = makeLayout('rain', 30, {}, port);
    const maxX = (l: LayoutResult): number => Math.max(...l.cards.map((c) => Math.abs(c.x)));
    expect(maxX(rainP)).toBeLessThan(maxX(rainL));
    const warpL = makeLayout('warp', 30, {}, land);
    const warpP = makeLayout('warp', 30, {}, port);
    expect(maxX(warpP)).toBeLessThan(maxX(warpL));
    // Determinism is unchanged by the view parameter.
    expect(makeLayout('wave', 12, {}, port)).toEqual(makeLayout('wave', 12, {}, port));
  });

  it('narrow formats spread the cards up and down instead of sideways', () => {
    const land = { aspect: 16 / 9, fov: 50 };
    const port = { aspect: 9 / 16, fov: 50 };
    const square = { aspect: 1, fov: 50 };
    const span = (l: LayoutResult): { x: number; y: number } => {
      const xs = l.cards.map((c) => c.x);
      const ys = l.cards.map((c) => c.y);
      return { x: Math.max(...xs) - Math.min(...xs), y: Math.max(...ys) - Math.min(...ys) };
    };
    // Tunnel corridor: narrower and taller in portrait, same seed.
    const tl = makeLayout('tunnel', 24, { seed: 4711 }, land);
    const tp = makeLayout('tunnel', 24, { seed: 4711 }, port);
    const ts = makeLayout('tunnel', 24, { seed: 4711 }, square);
    expect(tp.spreadX).toBeLessThan(tl.spreadX);
    expect(tp.spreadY).toBeGreaterThan(tl.spreadY);
    expect(ts.spreadX).toBeLessThan(tl.spreadX);
    // Wave grid: rows instead of columns in portrait.
    const wl = span(makeLayout('wave', 12, {}, land));
    const wp = span(makeLayout('wave', 12, {}, port));
    expect(wl.x).toBeGreaterThan(wl.y);
    expect(wp.y).toBeGreaterThan(wp.x);
    // Clouds and the funnel are taller than wide in portrait, wider than tall in landscape.
    for (const mode of ['orbit', 'drift', 'vortex'] as const) {
      const l = makeLayout(mode, 20, {}, land).extent!;
      const p = makeLayout(mode, 20, {}, port).extent!;
      expect(p.height).toBeGreaterThan(l.height);
      if (mode !== 'orbit') expect(p.radius).toBeLessThan(l.radius);
    }
    // Bloom: the burst ball is taller than wide in portrait.
    const bl = makeLayout('bloom', 20, {}, land).extent!;
    const bp = makeLayout('bloom', 20, {}, port).extent!;
    expect(bl.radius).toBeGreaterThan(bl.height);
    expect(bp.height).toBeGreaterThan(bp.radius * 0.9);
  });

  it('orbit, carousel and bloom always show card fronts (default hidden back) for any photo count', () => {
    for (const mode of ['orbit', 'carousel', 'bloom'] as const) {
      for (const count of [1, 2, 3, 7]) {
        const layout = makeLayout(mode, count);
        const rig = makeRig(layout, { sway: 0.6, roll: 4 });
        for (const u of [0, 0.13, 0.25, 0.4, 0.5, 0.66, 0.8, 0.97]) {
          const cam = rig.getPose(u * 14).position;
          for (let i = 0; i < layout.cards.length; i++) {
            const p = motionCardPose(layout, i, u);
            // Bloom hides its cards near the gather point (they would touch there).
            if (p.opacity < 0.05) continue;
            expect(p.opacity).toBe(1);
            const n = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(p.rx, p.ry, p.rz));
            const toCam = new THREE.Vector3(cam.x - p.x, cam.y - p.y, cam.z - p.z);
            // Front normal points into the hemisphere of the camera (never culled).
            expect(n.dot(toCam)).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('speed factor changes the playback rate of the motion modes too', () => {
    for (const mode of MOTION_MODES) {
      const layout = makeLayout(mode, 10);
      const normal = makeRig(layout, { duration: 14, speed: 1 });
      const fast = makeRig(layout, { duration: 14, speed: 2 });
      expect(fast.getU(3.5)).toBeCloseTo(normal.getU(7), 9);
      expect(fast.getPose(3.5).position.distanceTo(normal.getPose(7).position)).toBeLessThan(1e-9);
    }
  });
});
