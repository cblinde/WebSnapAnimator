// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../../src/scene/cameraRig';
import { CARD_RADIUS, computeLayout, type LayoutResult } from '../../src/scene/layoutEngine';
import { MOTION_MODES, isMotionMode, motionCardPose } from '../../src/scene/motion';
import { DEFAULT_SETTINGS, isLoopingMode, type CameraSettings, type LayoutMode, type LayoutSettings } from '../../src/types';
import { smoothstep } from '../../src/util/math';

const baseLayout: LayoutSettings = { ...DEFAULT_SETTINGS.layout };
const baseCamera: CameraSettings = { ...DEFAULT_SETTINGS.camera };

function makeLayout(mode: LayoutMode, count: number, layout: Partial<LayoutSettings> = {}): LayoutResult {
  return computeLayout(count, { ...baseLayout, ...layout, mode });
}

function makeRig(layout: LayoutResult, camera: Partial<CameraSettings> = {}, seed = 4711): CameraRig {
  const rig = new CameraRig();
  rig.update(layout, { ...baseCamera, ...camera }, seed);
  return rig;
}

describe('motion modes', () => {
  it('the four motion modes are detected and counted as loop modes; shot is finite, tunnel loops', () => {
    expect([...MOTION_MODES]).toEqual(['rain', 'pile', 'orbit', 'carousel']);
    for (const mode of MOTION_MODES) {
      expect(isMotionMode(mode)).toBe(true);
      expect(isLoopingMode(mode)).toBe(true);
      expect(makeLayout(mode, 8).period).toBeNull();
      expect(makeLayout(mode, 8).extent).toBeDefined();
    }
    expect(isMotionMode('tunnel')).toBe(false);
    expect(isMotionMode('shot')).toBe(false);
    expect(isLoopingMode('tunnel')).toBe(true);
    expect(isLoopingMode('shot')).toBe(false);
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
      expect(card.z).toBeGreaterThanOrEqual(-14);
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
    const flying = motionCardPose(layout, 6, 0.5 * 0.66 + 0.03);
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

  it('orbit: camera circles the static cloud once per loop and cards face outward', () => {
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
    // Cards are static and face outward: normal (sin ry, 0, cos ry) points away from the centre.
    const card = layout.cards[3];
    const pose = motionCardPose(layout, 3, 0.37);
    expect(pose.x).toBeCloseTo(card.x, 12);
    expect(pose.y).toBeCloseTo(card.y, 12);
    expect(pose.opacity).toBe(1);
    const nrm = { x: Math.sin(card.ry), z: Math.cos(card.ry) };
    expect(nrm.x * card.x + nrm.z * card.z).toBeGreaterThan(0);
  });

  it('carousel: cards turn once per loop on a ring and always face outward', () => {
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
      // Normal (sin ry, 0, cos ry) points radially outward.
      const nrm = { x: Math.sin(pose.ry), z: Math.cos(pose.ry) };
      expect(nrm.x * pose.x + nrm.z * pose.z).toBeGreaterThan(0);
      expect(nrm.x * pose.x + nrm.z * pose.z).toBeCloseTo(r0, 6);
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
    // Tunnel (and shot) still fade as before.
    const tunnel = makeRig(makeLayout('tunnel', 24, { spacing: 1.8 }), { fade: true, fadeStrength: 0.15 });
    expect(Number.isFinite(tunnel.fadeEnd)).toBe(true);
    expect(tunnel.fadeEnd).toBeLessThan(10);
    const shot = makeRig(makeLayout('shot', 24, { spacing: 1.8 }), { fade: true, fadeStrength: 0.15 });
    expect(shot.fadeEnd).toBeCloseTo(tunnel.fadeEnd, 9);
    // Orbit and carousel cards stay fully opaque at every loop position.
    for (const mode of ['orbit', 'carousel'] as const) {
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
