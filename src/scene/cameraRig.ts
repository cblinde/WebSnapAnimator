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
import { flightDuration, isLoopingMode, type CameraSettings, type LayoutMode } from '../types';
import { clamp, hashSeed, mod, mulberry32 } from '../util/math';
import type { LayoutResult } from './layoutEngine';
import { MAX_SWAY_X, MAX_SWAY_Y } from './layoutEngine';
import { isMotionMode, orbitPhase, type MotionExtent, type MotionMode } from './motion';

/** Share of the lateral drift that tilts the view direction (0 = straight ahead, 1 = full tangent). */
const SWAY_LEAN = 0.25;

/**
 * Sway reference size of the motion modes (the default Spread X / Spread Y).
 * The motion modes use a fixed basis so that Spread X and Spread Y do not move
 * the camera, also where the panel hides them because the mode does not use them.
 */
const MOTION_SWAY_BASIS_X = 3.2;
const MOTION_SWAY_BASIS_Y = 2.1;

/** Camera motion of a motion mode with a fixed camera in front of the scene, looking at its centre. */
interface FrontCamera {
  /** Lateral sway amplitude as a share of the sway range. */
  swayX: number;
  /** Vertical sway amplitude as a share of the sway range. */
  swayY: number;
  /** Depth sway amplitude as a share of the sway range (cosine). */
  swayZ: number;
  /** Roll amplitude as a share of the roll setting. */
  roll: number;
  /** Optional slow push and pull along Z (share of the wobble radius, wave only). */
  push?: boolean;
  /** Start the camera in front of the ring radius (carousel: the rack has its own radius). */
  ring?: boolean;
}

/** Front-camera modes: bloom, wave, flipbook, vortex, ferris, drift and carousel. */
const FRONT_CAMERAS: Record<'bloom' | 'wave' | 'flipbook' | 'vortex' | 'ferris' | 'drift' | 'carousel', FrontCamera> = {
  bloom: { swayX: 0.25, swayY: 0.15, swayZ: 0.1, roll: 0.4 },
  wave: { swayX: 0.2, swayY: 0.15, swayZ: 0, roll: 0.45, push: true },
  flipbook: { swayX: 0.2, swayY: 0.12, swayZ: 0.08, roll: 0.35 },
  vortex: { swayX: 0.2, swayY: 0.12, swayZ: 0.08, roll: 0.45 },
  ferris: { swayX: 0.2, swayY: 0.12, swayZ: 0.08, roll: 0.4 },
  drift: { swayX: 0.25, swayY: 0.15, swayZ: 0.1, roll: 0.4 },
  carousel: { swayX: 0.3, swayY: 0.2, swayZ: 0.12, roll: 0.5, ring: true },
};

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
  /** Lateral and vertical sway amplitude of the current mode (world units). */
  swayRangeX = 0;
  swayRangeY = 0;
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
  // Motion modes only (rain, pile, orbit, carousel, bloom, wave, warp, flipbook, vortex, ferris, drift).
  private orbitPhase = 0;
  private motionExtent: MotionExtent = { radius: 5, height: 0, camHeight: 0, camDistance: 5 };

  update(layout: LayoutResult, camera: CameraSettings, seed: number): void {
    this.layout = layout;
    this.settings = camera;
    this.mode = layout.mode;
    const duration = flightDuration(camera);
    const rng = mulberry32(hashSeed(seed >>> 0, 0xca3e1a));
    this.phaseX = rng() * Math.PI * 2;
    this.phaseY = rng() * Math.PI * 2;
    this.rollPhase = rng() * Math.PI * 2;
    this.orbitPhase = orbitPhase(seed >>> 0);

    const sway = clamp(camera.sway, 0, 1);
    const motion = isMotionMode(layout.mode);
    // Spread X/Y only steer the sway in tunnel and shot. In the motion modes
    // they are hidden in several modes (or move only the scene), so the camera
    // drift uses a fixed reference size there.
    this.swayRangeX = (motion ? MOTION_SWAY_BASIS_X : layout.spreadX) * MAX_SWAY_X * sway;
    this.swayRangeY = (motion ? MOTION_SWAY_BASIS_Y : layout.spreadY) * MAX_SWAY_Y * sway;
    this.swayX = this.swayRangeX;
    this.swayY = this.swayRangeY;
    this.rollAmp = (camera.roll * Math.PI) / 180;

    if (isMotionMode(layout.mode)) {
      this.motionExtent = layout.extent ?? { radius: 5, height: 0, camHeight: 0, camDistance: 5 };
      this.zStart = 0;
      this.zSlope = 0;
      this.speed = 0;
    } else if (layout.mode === 'tunnel' && (layout.period ?? 0) > 1e-3) {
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
      this.swayRangeX = 0;
      this.swayRangeY = 0;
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

    // The distance fade belongs to the corridor modes (tunnel, shot), where it
    // hides the far end of the corridor. Its range grows with the depth spacing,
    // so in the motion modes a small spacing (or a low fade strength) would make
    // cards far from the camera semi-transparent. The motion modes handle their
    // own opacity (rain edge fade, pile fade-out), so the distance fade is off.
    if (camera.fade && !isMotionMode(layout.mode)) {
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
    if (isLoopingMode(this.mode)) return mod(time / duration, 1);
    return clamp(time / duration, 0, 1);
  }

  /** Camera pose for a motion mode at loop position u. */
  private motionPose(u: number): CameraPose {
    const ext = this.motionExtent;
    const theta = 2 * Math.PI * u;
    const lookAhead = Math.max(0.5, this.settings?.lookAhead ?? 4);
    const sx = this.swayX;
    const sy = this.swayY;
    const rollAt = (amp: number): number => this.rollAmp * amp * Math.sin(theta + this.rollPhase);
    // Still camera looking down -Z: soft breathing drift plus a slight sway lean.
    const still = (ax: number, ay: number, rollAmp: number): CameraPose => {
      const position = new THREE.Vector3(sx * ax * Math.sin(theta + this.phaseX), sy * ay * Math.sin(theta + this.phaseY), 0);
      const target = new THREE.Vector3(
        position.x + sx * 0.08 * Math.cos(theta + this.phaseX),
        position.y + sy * 0.08 * Math.cos(theta + this.phaseY),
        -lookAhead,
      );
      return { position, target, roll: rollAt(rollAmp) };
    };

    const mode = this.mode as MotionMode;
    switch (mode) {
      case 'rain':
        // Still camera in front of the falling photos, just a soft breathing drift.
        return still(0.45, 0.45, 0.6);
      case 'warp':
        // Static camera looking down -Z while the photos rush towards and past it.
        return still(0.3, 0.3, 0.5);
      case 'pile': {
        // Top view: camera above the heap, tilted a little towards the viewer.
        const position = new THREE.Vector3(
          sx * 0.3 * Math.sin(theta + this.phaseX),
          ext.camHeight + sy * 0.1 * Math.sin(theta + this.phaseY),
          ext.camDistance + sx * 0.18 * Math.cos(theta + this.phaseX),
        );
        return { position, target: new THREE.Vector3(0, 0.35, 0), roll: rollAt(0.35) };
      }
      case 'orbit': {
        // Camera circles the static cloud once per loop.
        const ang = theta + this.orbitPhase;
        const r = ext.radius + sx * 0.45 * Math.sin(2 * theta + this.phaseX);
        const position = new THREE.Vector3(r * Math.sin(ang), ext.camHeight + sy * 0.6 * Math.sin(theta + this.phaseY), r * Math.cos(ang));
        return { position, target: new THREE.Vector3(0, 0.15, 0), roll: rollAt(0.7) };
      }
      case 'bloom':
      case 'wave':
      case 'flipbook':
      case 'vortex':
      case 'ferris':
      case 'drift':
      case 'carousel': {
        // Fixed camera in front of the scene, looking at its centre. The scene is
        // fitted to the view by the layout (extent.camDistance).
        const spec = FRONT_CAMERAS[mode];
        const push = spec.push ? Math.min(1.2, ext.radius * 0.04) * Math.cos(theta) : 0;
        const position = new THREE.Vector3(
          sx * spec.swayX * Math.sin(theta + this.phaseX),
          ext.camHeight + sy * spec.swayY * Math.sin(theta + this.phaseY),
          (spec.ring ? ext.radius : 0) + ext.camDistance + push + sx * spec.swayZ * Math.cos(theta + this.phaseX),
        );
        return { position, target: new THREE.Vector3(0, 0, 0), roll: rollAt(spec.roll) };
      }
      default: {
        // Exhaustive: a new motion mode must be added here, it cannot fall through.
        const unreachable: never = mode;
        return unreachable;
      }
    }
  }

  getPose(time: number): CameraPose {
    const u = this.getU(time);
    if (isMotionMode(this.mode)) return this.motionPose(u);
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
