// SPDX-License-Identifier: MIT
/**
 * Camera rig: analytic flight path with a gentle elliptical sway, look-ahead,
 * gentle roll and an endless loop in tunnel mode.
 *
 * The path is evaluated in closed form (no spline, no arc-length lookup), so
 * forward speed is exactly constant and every derivative is continuous. The
 * sway is a single harmonic per loop (one ellipse), and the view direction only
 * leans slightly toward the lateral drift instead of following the full tangent:
 * the camera drifts sideways while looking down the corridor, which reads as a
 * calm glide rather than a swinging heading.
 */
import * as THREE from 'three';
import { flightDuration, type CameraSettings, type LayoutMode } from '../types';
import { clamp, hashSeed, mod, mulberry32 } from '../util/math';
import type { LayoutResult } from './layoutEngine';
import { MAX_SWAY_X, MAX_SWAY_Y } from './layoutEngine';

/** Share of the lateral drift that tilts the view direction (0 = straight ahead, 1 = full tangent). */
const SWAY_LEAN = 0.25;

export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  /** Roll angle in radians around the view axis. */
  roll: number;
}

export class CameraRig {
  mode: LayoutMode = 'shot';
  settings: CameraSettings | null = null;
  layout: LayoutResult | null = null;
  /** Camera travel speed in world units per second. */
  speed = 0;
  /** Distance from the camera where cards start/stop fading. */
  fadeStart = Infinity;
  fadeEnd = Infinity;

  // Path: z(u) = zStart - zSlope * u, lateral offset = one ellipse over u in [0, 1].
  private zStart = 0;
  private zSlope = 1;
  private swayX = 0;
  private swayY = 0;
  private phaseX = 0;
  private phaseY = 0;
  private rollAmp = 0;
  private rollPhase = 0;

  update(layout: LayoutResult, camera: CameraSettings, seed: number): void {
    this.layout = layout;
    this.settings = camera;
    this.mode = layout.mode;
    const duration = flightDuration(camera);
    const rng = mulberry32(hashSeed(seed >>> 0, 0xca3e1a));
    this.phaseX = rng() * Math.PI * 2;
    this.phaseY = rng() * Math.PI * 2;
    this.rollPhase = rng() * Math.PI * 2;

    const sway = clamp(camera.sway, 0, 1);
    this.swayX = layout.spreadX * MAX_SWAY_X * sway;
    this.swayY = layout.spreadY * MAX_SWAY_Y * sway;
    this.rollAmp = (camera.roll * Math.PI) / 180;

    if (layout.mode === 'tunnel' && (layout.period ?? 0) > 1e-3) {
      const P = layout.period as number;
      // One full sway cycle per loop: position, velocity and acceleration are
      // identical at u = 0 and u = 1, so the flight wraps seamlessly.
      this.zStart = 0;
      this.zSlope = P;
      this.speed = P / duration;
    } else if (layout.mode === 'tunnel') {
      // No cards: straight endless corridor, no sway.
      this.swayX = 0;
      this.swayY = 0;
      this.zStart = 0;
      this.zSlope = 1;
      this.speed = 1 / duration;
    } else {
      const s = layout.spacing;
      const n = layout.cards.length;
      const zStart = s * 1.25;
      const zEnd = -(s * Math.max(0, n - 0.5)) - s * 1.25;
      this.zStart = zStart;
      this.zSlope = zStart - zEnd;
      this.speed = this.zSlope / duration;
    }

    if (camera.fade) {
      this.fadeEnd = Math.max(6, layout.spacing * (2 + 12 * camera.fadeStrength));
      this.fadeStart = this.fadeEnd * 0.55;
    } else {
      this.fadeStart = Infinity;
      this.fadeEnd = Infinity;
    }
  }

  /** Normalised path parameter for a timeline time in seconds. */
  getU(time: number): number {
    const duration = flightDuration(this.settings ?? { duration: 1, speed: 1 });
    if (this.mode === 'tunnel') return mod(time / duration, 1);
    return clamp(time / duration, 0, 1);
  }

  getPose(time: number): CameraPose {
    const u = this.getU(time);
    const theta = 2 * Math.PI * u;
    const position = new THREE.Vector3(
      this.swayX * Math.sin(theta + this.phaseX),
      this.swayY * Math.sin(theta + this.phaseY),
      this.zStart - this.zSlope * u,
    );
    // Heading: the corridor axis (-Z) plus a small, smooth share of the lateral
    // drift speed (d/dtheta). This keeps the view steady while the camera glides.
    const dir = new THREE.Vector3(
      this.swayX * Math.cos(theta + this.phaseX) * SWAY_LEAN,
      this.swayY * Math.cos(theta + this.phaseY) * SWAY_LEAN,
      -this.zSlope / (2 * Math.PI),
    );
    if (!Number.isFinite(dir.x) || !Number.isFinite(dir.y) || dir.lengthSq() < 1e-12) dir.set(0, 0, -1);
    else dir.normalize();
    const lookAhead = Math.max(0.5, this.settings?.lookAhead ?? 4);
    const target = position.clone().addScaledVector(dir, lookAhead);
    const waves = this.mode === 'tunnel' ? 2 : 1.5;
    const roll = this.rollAmp * Math.sin(2 * Math.PI * waves * u + this.rollPhase);
    return { position, target, roll };
  }
}
