// SPDX-License-Identifier: MIT
/**
 * Motion modes: "rain", "pile", "orbit" and "carousel".
 *
 * In these modes the camera and/or the cards move over one loop (one flight
 * duration, u in [0, 1]). Everything is analytic and deterministic: the pose of
 * a card is a closed-form function of u, so preview, export and tests always
 * see the same motion, and the loop is seamless (pose at u = 0 equals u = 1).
 *
 *  - rain:     photos fall from top to bottom in front of a still camera,
 *              with a soft flutter, like leaves/rain in a light breeze.
 *  - pile:     the camera looks down at a heap; photos fly in one after another
 *              from the side, tumble and land on the heap; then the heap fades
 *              out and the cycle starts again.
 *  - orbit:    photos float in a loose cloud facing outward; the camera circles
 *              the cloud once per loop.
 *  - carousel: photos stand on a round, tiered rack that turns once per loop
 *              in front of the camera (fronts face outward, back side is culled).
 */
import type { LayoutMode, LayoutSettings } from '../types';
import { hashSeed, mod, mulberry32, smoothstep } from '../util/math';
import { CARD_HEIGHT, CARD_RADIUS, type CardPlacement, type LayoutResult } from './layoutEngine';

export type MotionMode = 'rain' | 'pile' | 'orbit' | 'carousel';

export const MOTION_MODES: readonly MotionMode[] = ['rain', 'pile', 'orbit', 'carousel'];

export function isMotionMode(mode: LayoutMode): mode is MotionMode {
  return mode === 'rain' || mode === 'pile' || mode === 'orbit' || mode === 'carousel';
}

/** Geometry derived by the layout for the motion modes (used by the camera rig). */
export interface MotionExtent {
  /** Horizontal radius of the arrangement (lanes, heap, cloud, ring). */
  radius: number;
  /** Vertical half height (heap height, cloud height, rack height). */
  height: number;
  /** Camera base height above the scene centre. */
  camHeight: number;
  /** Extra camera distance from the scene centre. */
  camDistance: number;
}

/** Pose of one card at loop position u in [0, 1); opacity 0 hides the card. */
export interface MotionPose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  opacity: number;
}

const TAU = Math.PI * 2;
/** Pile: lowest card height above the ground and the height of one stacked card layer. */
const PILE_BASE_Y = 0.07;
const PILE_LAYER = 0.07;

// Separate random streams for layout (tag ...01) and motion (tag ...02) so the
// phases of a card are independent of its placement but still deterministic.
const TAG_RAIN_LAYOUT = 0x7a1d01;
const TAG_RAIN_MOTION = 0x7a1d02;
const TAG_PILE_LAYOUT = 0x911e01;
const TAG_PILE_MOTION = 0x911e02;
const TAG_ORBIT_LAYOUT = 0x0b17a1;
const TAG_CAROUSEL_LAYOUT = 0xca2001;
const TAG_CAROUSEL_MOTION = 0xca2002;

export interface BuiltMotion {
  cards: CardPlacement[];
  extent: MotionExtent;
}

/** Creates the base placements and the camera extent for a motion mode. */
export function buildMotionCards(
  mode: MotionMode,
  n: number,
  s: LayoutSettings,
  seed: number,
  scaleLo: number,
  scaleHi: number,
): BuiltMotion {
  const cards: CardPlacement[] = [];
  const rand = (rng: () => number): number => scaleLo + (scaleHi - scaleLo) * rng();

  if (mode === 'rain') {
    const depthNear = 5;
    const depthSpan = Math.max(3.5, s.spacing * 2.2) + 2;
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_RAIN_LAYOUT));
      const scale = rand(rng);
      const z = -(depthNear + Math.pow(rng(), 0.8) * depthSpan);
      // Lanes widen with depth so the rain fills the whole frame like a volume.
      const laneHalf = Math.max(1.4, 0.7 * Math.abs(z));
      const x = (rng() * 2 - 1) * laneHalf;
      const phase = rng();
      const rx = (rng() * 2 - 1) * 0.2;
      const ry = (rng() * 2 - 1) * 0.35;
      const rz = (rng() * 2 - 1) * 0.35;
      cards.push({ x, y: phase, z, rx, ry, rz, scale });
    }
    // y holds the fall phase (0..1) for rain, not a height.
    return { cards, extent: { radius: 0.7 * depthSpan, height: 0, camHeight: 0, camDistance: 0 } };
  }

  if (mode === 'pile') {
    const avgScale = (scaleLo + scaleHi) / 2;
    const pileR = Math.max(1.3, CARD_RADIUS * avgScale * 0.78 * Math.sqrt(Math.max(1, n)));
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_PILE_LAYOUT));
      const scale = rand(rng);
      const angle = rng() * TAU;
      const r = pileR * Math.sqrt(rng());
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r * 0.92;
      const spin = (rng() * 2 - 1) * Math.PI;
      // Lying almost flat on the heap (small tilt, so stacked cards never clip).
      const tiltX = (rng() * 2 - 1) * 0.03;
      const tiltZ = (rng() * 2 - 1) * 0.03;
      // Lying flat, face up towards the top-view camera.
      const rx = -Math.PI / 2 + tiltX;
      const ry = tiltZ;
      // Stacking in landing order: a card rests exactly one layer on top of the
      // highest earlier card whose footprint it overlaps. Later cards are always
      // on top of earlier ones, so nothing sinks through the heap.
      let y = PILE_BASE_Y;
      for (let j = 0; j < i; j++) {
        const other = cards[j];
        const reach = (CARD_RADIUS * scale + CARD_RADIUS * other.scale) * 0.62;
        if (Math.hypot(x - other.x, z - other.z) < reach) y = Math.max(y, other.y + PILE_LAYER);
      }
      y += 0.003 + 0.006 * rng();
      cards.push({ x, y, z, rx, ry, rz: spin, scale });
    }
    return {
      cards,
      extent: {
        radius: pileR,
        height: pileR * 0.8,
        camHeight: Math.max(9, pileR * 2.2 + 4.4),
        camDistance: pileR * 0.5 + 1.6,
      },
    };
  }

  if (mode === 'orbit') {
    const rx = s.spreadX * 1.2;
    const ry = s.spreadY * 1.2;
    const rz = Math.max(1.8, s.spacing * 1.0);
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_ORBIT_LAYOUT));
      const scale = rand(rng);
      // Point in a loose ellipsoid shell, mostly in the outer part.
      const up = rng() * 2 - 1;
      const ang = rng() * TAU;
      const ring = Math.sqrt(Math.max(0, 1 - up * up));
      const fill = 0.3 + 0.7 * Math.cbrt(rng());
      const x = ring * Math.cos(ang) * rx * fill;
      const y = up * ry * fill;
      const z = ring * Math.sin(ang) * rz * fill;
      // Face outward from the cloud centre (towards the orbiting camera).
      const yaw = Math.atan2(x, z) + (rng() * 2 - 1) * 0.28;
      const tiltX = (rng() * 2 - 1) * 0.16 - 0.06;
      const tiltZ = (rng() * 2 - 1) * 0.22;
      cards.push({ x, y, z, rx: tiltX, ry: yaw, rz: tiltZ, scale });
    }
    return {
      cards,
      extent: {
        radius: 1.55 * Math.max(rx, rz) + 3.6,
        height: ry,
        camHeight: 0.6 + ry * 0.35,
        camDistance: 0,
      },
    };
  }

  // carousel: tiered round rack with up to 10 cards per tier, one turn per loop.
  const perRow = Math.max(1, Math.min(10, n));
  const rows = Math.max(1, Math.ceil(n / perRow));
  const ringR = Math.max(3.4, (perRow * 2.35) / TAU);
  for (let i = 0; i < n; i++) {
    const rng = mulberry32(hashSeed(seed, i, TAG_CAROUSEL_LAYOUT));
    const scale = rand(rng);
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const angle = (TAU * col) / perRow + (row % 2) * (Math.PI / perRow) + (rng() * 2 - 1) * 0.06;
    const r = ringR + (rng() * 2 - 1) * 0.16;
    const y = (row - (rows - 1) / 2) * CARD_HEIGHT * 1.18 + (rng() * 2 - 1) * 0.12;
    const rx = (rng() * 2 - 1) * 0.1;
    const rz = (rng() * 2 - 1) * 0.1;
    // Facing outward: the card normal points away from the rack axis.
    cards.push({ x: r * Math.sin(angle), y, z: r * Math.cos(angle), rx, ry: angle, rz, scale });
  }
  const halfHeight = (rows * CARD_HEIGHT * 1.18) / 2 + 0.4;
  return {
    cards,
    extent: {
      radius: ringR,
      height: halfHeight,
      camHeight: 0,
      camDistance: Math.max(5.2, 2.15 * (halfHeight + 1.5)),
    },
  };
}

/** Ease-out cubic: fast start, soft arrival. */
function easeOutCubic(t: number): number {
  const k = 1 - t;
  return 1 - k * k * k;
}

/**
 * Closed-form pose of card `index` at loop position u in [0, 1) for a motion
 * mode layout. For u = 0 and u = 1 the pose (and opacity) is identical, so the
 * loop wraps without a visible jump.
 */
export function motionCardPose(layout: LayoutResult, index: number, u: number): MotionPose {
  const base = layout.cards[index];
  if (!base) return { x: 0, y: 0, z: -1, rx: 0, ry: 0, rz: 0, opacity: 0 };
  const seed = layout.seed >>> 0;
  const n = Math.max(1, layout.cards.length);
  const w = mod(u, 1);

  if (layout.mode === 'rain') {
    const rng = mulberry32(hashSeed(seed, index, TAG_RAIN_MOTION));
    const wobbleAmp = 0.08 + 0.26 * rng();
    const wobbleCycles = 1 + Math.floor(rng() * 2);
    const wobblePhase = rng();
    const rotAmp = 0.1 + 0.22 * rng();
    const rotCycles = 1 + Math.floor(rng() * 2);
    const rotPhase = rng();
    const pitchAmp = 0.06 + 0.12 * rng();
    const depth = Math.abs(base.z);
    // The fall range covers the whole visible height at this depth, so the
    // wrap from bottom to top happens just outside the frame.
    const fallHalf = 0.5 * depth + 2.1;
    // base.y holds the stagger phase of this card.
    const p = mod(w + base.y, 1);
    const y = fallHalf - p * 2 * fallHalf;
    const theta = TAU * w;
    const x = base.x + wobbleAmp * Math.sin(theta * wobbleCycles + wobblePhase * TAU);
    const rx = base.rx + pitchAmp * Math.sin(theta + wobblePhase * TAU);
    const ry = base.ry + rotAmp * 0.8 * Math.cos(theta * rotCycles + rotPhase * TAU);
    const rz = base.rz + rotAmp * Math.sin(theta * rotCycles + rotPhase * TAU);
    const opacity = smoothstep(0, 0.06, p) * (1 - smoothstep(0.94, 1, p));
    return { x, y, z: base.z, rx, ry, rz, opacity };
  }

  if (layout.mode === 'pile') {
    const pileR = layout.extent?.radius ?? 2;
    const rng = mulberry32(hashSeed(seed, index, TAG_PILE_MOTION));
    const side = rng() < 0.5 ? -1 : 1;
    const launchDist = pileR + layout.spreadX * 1.5 + 4.8;
    const startX = base.x + side * launchDist;
    const startZ = base.z + (rng() * 2 - 1) * (pileR * 0.5 + layout.spreadY * 0.9);
    const startY = pileR * 1.1 + 2.8 + rng() * 1.8;
    const arc = 1.0 + rng() * 1.6;
    const spin = (rng() * 2 - 1) * 2.4;
    const tiltIn = 0.9 + rng() * 0.8;
    // One after another: card i starts at (i / n) * 0.66, flight lasts 0.16 loops.
    const start = (index / n) * 0.66;
    const flight = 0.16;
    const t = (w - start) / flight;
    // After everyone has landed the heap rests briefly, then fades out.
    const fadeOut = 1 - smoothstep(0.93, 1, w);
    if (t <= 0) {
      return { x: startX, y: startY, z: startZ, rx: base.rx - tiltIn, ry: base.ry + side * 0.9, rz: base.rz + spin, opacity: 0 };
    }
    if (t >= 1) {
      return { x: base.x, y: base.y, z: base.z, rx: base.rx, ry: base.ry, rz: base.rz, opacity: fadeOut };
    }
    const e = easeOutCubic(t);
    const x = startX + (base.x - startX) * e;
    const z = startZ + (base.z - startZ) * e;
    const y = startY + (base.y - startY) * e + arc * 4 * t * (1 - t) * 0.55;
    const rx = base.rx - tiltIn * (1 - e);
    const ry = base.ry + side * 0.9 * (1 - e);
    const rz = base.rz + spin * (1 - e);
    const opacity = smoothstep(0, 0.1, t) * fadeOut;
    return { x, y, z, rx, ry, rz, opacity };
  }

  if (layout.mode === 'orbit') {
    // Static cloud: the camera does the moving (see CameraRig).
    return { x: base.x, y: base.y, z: base.z, rx: base.rx, ry: base.ry, rz: base.rz, opacity: 1 };
  }

  // carousel: the whole rack turns once per loop around the Y axis.
  const rng = mulberry32(hashSeed(seed, index, TAG_CAROUSEL_MOTION));
  const flutterPhase = rng();
  const angle = Math.atan2(base.x, base.z) + TAU * w;
  const r = Math.hypot(base.x, base.z);
  const rz = base.rz + 0.04 * Math.sin(TAU * w + flutterPhase * TAU);
  return {
    x: r * Math.sin(angle),
    y: base.y,
    z: r * Math.cos(angle),
    rx: base.rx,
    ry: base.ry + TAU * w,
    rz,
    opacity: 1,
  };
}
