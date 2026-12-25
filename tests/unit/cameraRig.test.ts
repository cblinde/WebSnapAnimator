// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../../src/scene/cameraRig';
import { computeLayout } from '../../src/scene/layoutEngine';
import { DEFAULT_SETTINGS, travelSpeed, type CameraSettings, type LayoutSettings } from '../../src/types';

const layoutSettings: LayoutSettings = { ...DEFAULT_SETTINGS.layout };
const baseCamera: CameraSettings = { ...DEFAULT_SETTINGS.camera };

function makeRig(n: number, mode: 'tunnel' | 'shot', cameraOverrides: Partial<CameraSettings> = {}, seed = 4711) {
  const layout = computeLayout(n, { ...layoutSettings, mode, seed });
  const camera = { ...baseCamera, ...cameraOverrides };
  const rig = new CameraRig();
  rig.update(layout, camera, seed);
  return { layout, camera, rig };
}

describe('cameraRig', () => {
  it('tunnel: one lap covers exactly one period and wraps deterministically', () => {
    const { layout, camera, rig } = makeRig(10, 'tunnel', { duration: 10 });
    expect(rig.speed).toBeCloseTo((layout.period as number) / 10, 6);
    expect(rig.speed).toBeCloseTo(travelSpeed(layout, camera.duration), 6);

    const atStart = rig.getPose(0);
    const atEnd = rig.getPose(camera.duration);
    expect(atStart.position.distanceTo(atEnd.position)).toBeLessThan(1e-6);
    expect(atStart.target.distanceTo(atEnd.target)).toBeLessThan(1e-6);

    const mid = rig.getPose(5);
    expect(mid.position.z).toBeCloseTo(-(layout.period as number) / 2, 1);
    // Poses are continuous around the wrap point (in tunnel space, Z is periodic).
    const period = layout.period as number;
    const before = rig.getPose(camera.duration - 0.001);
    const after = rig.getPose(camera.duration + 0.001);
    expect(Math.abs(before.position.x - after.position.x)).toBeLessThan(0.1);
    expect(Math.abs(before.position.y - after.position.y)).toBeLessThan(0.1);
    const dz = Math.abs(before.position.z - after.position.z);
    expect(Math.min(dz, Math.abs(dz - period))).toBeLessThan(0.1);
  });

  it('tunnel: the camera always flies down the corridor (-Z) and never enters the clearance ellipse', () => {
    const { layout, camera, rig } = makeRig(24, 'tunnel', { sway: 1, duration: 8 });
    for (let i = 0; i < 200; i++) {
      const t = (i / 200) * camera.duration;
      const pose = rig.getPose(t);
      const dir = pose.target.clone().sub(pose.position).normalize();
      expect(dir.z).toBeLessThan(-0.5);
      expect(Math.hypot(pose.position.x / layout.clearanceX, pose.position.y / layout.clearanceY)).toBeLessThan(1);
      expect(Math.abs(pose.position.x)).toBeLessThanOrEqual(layout.spreadX + 1e-6);
      expect(Math.abs(pose.position.y)).toBeLessThanOrEqual(layout.spreadY + 1e-6);
    }
  });

  it('shot: starts before the first card, ends after the last card, no wrap without loop', () => {
    const { layout, camera, rig } = makeRig(12, 'shot', { duration: 12 });
    const firstCardZ = layout.cards[0].z;
    const lastCardZ = layout.cards[layout.cards.length - 1].z;
    const start = rig.getPose(0);
    const end = rig.getPose(camera.duration);
    expect(start.position.z).toBeGreaterThan(firstCardZ);
    expect(end.position.z).toBeLessThan(lastCardZ);
    // Clamped at the end.
    expect(rig.getPose(camera.duration + 5).position.z).toBeCloseTo(end.position.z, 6);
    expect(rig.speed).toBeCloseTo(layout.travel / camera.duration, 6);
  });

  it('sway = 0 produces a straight centred path; roll = 0 produces no roll', () => {
    const { rig, camera } = makeRig(10, 'tunnel', { sway: 0, roll: 0 });
    for (let i = 0; i <= 10; i++) {
      const pose = rig.getPose((i / 10) * camera.duration);
      expect(pose.position.x).toBeCloseTo(0, 5);
      expect(pose.position.y).toBeCloseTo(0, 5);
      expect(Math.abs(pose.roll)).toBe(0);
    }
  });

  it('roll stays within the configured amplitude and look-ahead distance is respected', () => {
    const { rig, camera } = makeRig(16, 'tunnel', { roll: 6, lookAhead: 4.5, duration: 9 });
    const limit = (6 * Math.PI) / 180 + 1e-9;
    for (let i = 0; i <= 30; i++) {
      const pose = rig.getPose((i / 30) * camera.duration);
      expect(Math.abs(pose.roll)).toBeLessThanOrEqual(limit);
      expect(pose.target.distanceTo(pose.position)).toBeCloseTo(4.5, 4);
    }
  });

  it('fade distances follow spacing and fadeStrength; disabled fade means infinite', () => {
    const on = makeRig(10, 'tunnel', { fade: true, fadeStrength: 0.5 });
    expect(on.rig.fadeEnd).toBeCloseTo(on.layout.spacing * (2 + 12 * 0.5), 6);
    expect(on.rig.fadeStart).toBeCloseTo(on.rig.fadeEnd * 0.55, 6);
    const off = makeRig(10, 'tunnel', { fade: false });
    expect(off.rig.fadeEnd).toBe(Infinity);
    expect(off.rig.fadeStart).toBe(Infinity);
  });

  it('works with zero photos (does not produce NaN)', () => {
    const { rig } = makeRig(0, 'tunnel');
    const pose = rig.getPose(1.23);
    expect(Number.isFinite(pose.position.x + pose.position.y + pose.position.z)).toBe(true);
    expect(Number.isFinite(pose.target.x + pose.target.y + pose.target.z)).toBe(true);
    const shot = makeRig(0, 'shot');
    const p2 = shot.rig.getPose(3.3);
    expect(Number.isFinite(p2.position.x + p2.position.y + p2.position.z)).toBe(true);
  });

  it('sway: one smooth ellipse per loop, constant forward speed, calm heading', () => {
    const { layout, camera, rig } = makeRig(10, 'tunnel', { sway: 0.6, roll: 4, duration: 14 });
    const P = layout.period as number;
    const N = 280;
    const dt = camera.duration / N;
    const pos: { x: number; y: number; z: number; yaw: number }[] = [];
    for (let i = 0; i < N; i++) {
      const p = rig.getPose(i * dt);
      const dir = p.target.clone().sub(p.position).normalize();
      pos.push({ x: p.position.x, y: p.position.y, z: p.position.z, yaw: (Math.atan2(dir.x, -dir.z) * 180) / Math.PI });
    }
    // Forward speed is exactly constant: z(u) = -P*u, no arc-length wobble.
    for (let i = 1; i < N; i++) expect((pos[i - 1].z - pos[i].z) / dt).toBeCloseTo(P / camera.duration, 9);
    // A single harmonic per loop gives exactly two sign changes of lateral acceleration.
    const xAt = (i: number) => pos[((i % N) + N) % N].x;
    const accX = (i: number) => (xAt(i + 1) - 2 * xAt(i) + xAt(i - 1)) / (dt * dt);
    let flips = 0;
    for (let i = 0; i < N; i++) if (Math.sign(accX(i)) !== Math.sign(accX(i + 1))) flips++;
    expect(flips).toBe(2);
    // Heading stays close to the corridor axis and changes smoothly.
    let maxYaw = 0;
    let maxYawStep = 0;
    for (let i = 0; i < N; i++) {
      maxYaw = Math.max(maxYaw, Math.abs(pos[i].yaw));
      maxYawStep = Math.max(maxYawStep, Math.abs(pos[(i + 1) % N].yaw - pos[i].yaw));
    }
    expect(maxYaw).toBeLessThan(4);
    expect(maxYawStep).toBeLessThan(0.08);
    // Sway amplitude follows spread and sway value and stays inside the clearance ellipse.
    const ampX = layout.spreadX * 0.38 * 0.6;
    const ampY = layout.spreadY * 0.34 * 0.6;
    const maxX = Math.max(...pos.map((p) => Math.abs(p.x)));
    const maxY = Math.max(...pos.map((p) => Math.abs(p.y)));
    expect(maxX).toBeLessThanOrEqual(ampX + 1e-9);
    expect(maxX).toBeGreaterThan(ampX * 0.9);
    expect(maxY).toBeLessThanOrEqual(ampY + 1e-9);
    expect(maxY).toBeGreaterThan(ampY * 0.9);
  });

  it('shot: constant forward speed and the same calm sway, even at full sway', () => {
    const { layout, camera, rig } = makeRig(12, 'shot', { sway: 1, duration: 12 });
    expect(rig.speed).toBeCloseTo(layout.travel / camera.duration, 9);
    const N = 240;
    const dt = camera.duration / N;
    let maxYaw = 0;
    let prevZ = rig.getPose(0).position.z;
    for (let i = 1; i <= N; i++) {
      const pose = rig.getPose(i * dt);
      const dir = pose.target.clone().sub(pose.position).normalize();
      maxYaw = Math.max(maxYaw, Math.abs((Math.atan2(dir.x, -dir.z) * 180) / Math.PI));
      if (i < N) expect((prevZ - pose.position.z) / dt).toBeCloseTo(rig.speed, 9);
      prevZ = pose.position.z;
    }
    expect(maxYaw).toBeLessThan(6);
  });

  it('speed factor: the same path flown faster; loop stays seamless after duration / speed', () => {
    const base = makeRig(10, 'tunnel', { duration: 14, speed: 1 });
    const fast = makeRig(10, 'tunnel', { duration: 14, speed: 2 });
    expect(fast.rig.speed).toBeCloseTo(base.rig.speed * 2, 6);
    expect(travelSpeed(fast.layout, 14, 2)).toBeCloseTo(fast.rig.speed, 9);
    // Half the time, same place on the path.
    expect(fast.rig.getPose(3.5).position.distanceTo(base.rig.getPose(7).position)).toBeLessThan(1e-6);
    // One full lap (sway, roll, period) is complete after duration / speed.
    expect(fast.rig.getPose(7).position.distanceTo(fast.rig.getPose(0).position)).toBeLessThan(1e-6);
    expect(fast.rig.getPose(7).roll).toBeCloseTo(fast.rig.getPose(0).roll, 9);
    // Shot: the path is complete after duration / speed and stays clamped.
    const shot = makeRig(12, 'shot', { duration: 12, speed: 3 });
    expect(shot.rig.getPose(4).position.distanceTo(shot.rig.getPose(12).position)).toBeLessThan(1e-9);
    expect(shot.rig.getPose(4).position.z).toBeLessThan(shot.layout.cards[0].z);
  });

  it('same seed gives the same path, another seed a different path', () => {
    const a = makeRig(20, 'tunnel', { sway: 1 }, 5);
    const b = makeRig(20, 'tunnel', { sway: 1 }, 5);
    const c = makeRig(20, 'tunnel', { sway: 1 }, 6);
    const pa = a.rig.getPose(1.5).position;
    expect(pa.distanceTo(b.rig.getPose(1.5).position)).toBe(0);
    expect(pa.distanceTo(c.rig.getPose(1.5).position)).toBeGreaterThan(0.01);
  });
});
