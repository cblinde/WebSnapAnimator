// SPDX-License-Identifier: MIT
/**
 * Motion modes: "rain", "pile", "orbit", "carousel", "bloom", "wave", "warp",
 * "flipbook", "vortex", "ferris" and "drift".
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
 *  - orbit:    photos float in a loose cloud and turn to face the camera; the
 *              camera circles the cloud once per loop.
 *  - carousel: photos stand on a round, tiered rack that turns once per loop
 *              in front of the camera; every card turns its front to the lens.
 *  - bloom:    the photos form a tight cluster in the middle, burst out into a
 *              ball of cards (turned slightly outward) and gather back in, like
 *              a heartbeat; the camera stays in front of the cluster.
 *  - wave:     the photos float on a sheet in front of the camera; a travelling
 *              wave runs across the sheet so the cards bob up and down and in
 *              depth, leaning with the wave.
 *  - warp:     the photos rush from far behind towards and past the camera
 *              (flights through a star field); they fade in far away and fade
 *              out just before they reach the lens.
 *  - flipbook: all photos share one spot in front of the camera; one card at a
 *              time flips up from below like a page, holds briefly and flips
 *              away upwards while the next card flips up (a thumb cinema).
 *  - vortex:   the photos spiral upwards around a vertical axis in a funnel
 *              shape (a photo tornado); they fade in at the narrow bottom and
 *              out at the wide top.
 *  - ferris:   the photos are the gondolas of one or more big wheels in front
 *              of the camera; the wheels turn once per loop and the cards stay
 *              upright while their fronts face the camera.
 *  - drift:    the photos float weightless in a loose cloud in front of the
 *              camera and each one drifts on a small, slow orbit while it
 *              gently tumbles.
 */
import type { LayoutMode, LayoutSettings } from '../types';
import { clamp, hashSeed, mod, mulberry32, smoothstep } from '../util/math';
import { CARD_HEIGHT, CARD_RADIUS, type CardPlacement, type LayoutResult } from './layoutEngine';

export type MotionMode = 'rain' | 'pile' | 'orbit' | 'carousel' | 'bloom' | 'wave' | 'warp' | 'flipbook' | 'vortex' | 'ferris' | 'drift';

export const MOTION_MODES: readonly MotionMode[] = ['rain', 'pile', 'orbit', 'carousel', 'bloom', 'wave', 'warp', 'flipbook', 'vortex', 'ferris', 'drift'];

export function isMotionMode(mode: LayoutMode): mode is MotionMode {
  return mode === 'rain' || mode === 'pile' || mode === 'orbit' || mode === 'carousel' || mode === 'bloom' || mode === 'wave' || mode === 'warp' || mode === 'flipbook' || mode === 'vortex' || mode === 'ferris' || mode === 'drift';
}

/**
 * Settings paths (`layout.*`, `camera.*`) of the panel sliders that have no effect
 * in a motion mode. The panel hides these sliders while the mode is selected.
 * Tunnel and shot use every slider (not listed here).
 */
const UNUSED_SLIDERS: Record<MotionMode, readonly string[]> = {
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

/**
 * True when the slider with this settings path changes the look of the selected
 * mode. False for sliders that have no effect in a motion mode; the panel hides
 * those and keeps their stored value for other modes.
 */
export function isSliderActive(mode: LayoutMode, path: string): boolean {
  if (!isMotionMode(mode)) return true;
  return !UNUSED_SLIDERS[mode].includes(path);
}

/** View the motion layout is framed for (video aspect and vertical field of view in degrees). */
export interface MotionView {
  aspect: number;
  fov: number;
}

/** Reference view the camera distances were tuned for (landscape 16:9, 50° FOV). */
export const DEFAULT_MOTION_VIEW: MotionView = { aspect: 16 / 9, fov: 50 };

/** Share of the visible width and height a motion layout may fill (leaves a small border). */
const FIT_WIDTH = 0.965;
const FIT_HEIGHT = 0.9;

function viewTangents(view: MotionView): { hTan: number; vTan: number; aspect: number } {
  const vTan = Math.tan((clamp(view.fov, 10, 120) * Math.PI) / 360);
  const aspect = clamp(view.aspect, 0.2, 5);
  return { hTan: vTan * aspect, vTan, aspect };
}

/** Smallest camera distance at which a half width and half height fit the view. */
function fitDistance(halfW: number, halfH: number, view: MotionView, margin: number): number {
  const { hTan, vTan } = viewTangents(view);
  return Math.max(halfW / (hTan * FIT_WIDTH), halfH / (vTan * FIT_HEIGHT)) + margin;
}

/** Factor >= 1 that keeps a 16:9 / 50° tuned distance large enough for a narrower view. */
function viewScale(view: MotionView): number {
  const { hTan, vTan } = viewTangents(view);
  const refVTan = Math.tan((DEFAULT_MOTION_VIEW.fov * Math.PI) / 360);
  const refHTan = refVTan * DEFAULT_MOTION_VIEW.aspect;
  return Math.max(1, refHTan / hTan, refVTan / vTan);
}

/** Phase of the orbit circle for a seed; shared with CameraRig so Orbit cards face the camera. */
export function orbitPhase(seed: number): number {
  const rng = mulberry32(hashSeed(seed >>> 0, 0xca3e1a));
  rng();
  rng();
  rng();
  return rng() * TAU;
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
/** Warp: depth at which the photos appear; they travel from -WARP_FAR to the camera at z = 0. */
const WARP_FAR = 24;
/** Warp: share of the depth the cards cover; the last bit before the lens is the fade-out zone. */
const WARP_TRAVEL = 0.985;
/** Flipbook: phase offset, flip-up length, start of the flip-away and active window (in slot units). */
const FLIPBOOK_START = 0.6;
const FLIPBOOK_UP = 0.5;
const FLIPBOOK_OUT = 1.0;
const FLIPBOOK_ACTIVE = 1.15;

// Separate random streams for layout (tag ...01) and motion (tag ...02) so the
// phases of a card are independent of its placement but still deterministic.
const TAG_RAIN_LAYOUT = 0x7a1d01;
const TAG_RAIN_MOTION = 0x7a1d02;
const TAG_PILE_LAYOUT = 0x911e01;
const TAG_PILE_MOTION = 0x911e02;
const TAG_ORBIT_LAYOUT = 0x0b17a1;
const TAG_CAROUSEL_LAYOUT = 0xca2001;
const TAG_CAROUSEL_MOTION = 0xca2002;
const TAG_BLOOM_LAYOUT = 0xb10001;
const TAG_BLOOM_MOTION = 0xb10002;
const TAG_WAVE_LAYOUT = 0x3a7e01;
const TAG_WAVE_MOTION = 0x3a7e02;
const TAG_WARP_LAYOUT = 0x3a9b01;
const TAG_WARP_MOTION = 0x3a9b02;
const TAG_FLIPBOOK_LAYOUT = 0xf11b01;
const TAG_VORTEX_LAYOUT = 0x407e01;
const TAG_VORTEX_MOTION = 0x407e02;
const TAG_FERRIS_LAYOUT = 0xfe7701;
const TAG_FERRIS_MOTION = 0xfe7702;
const TAG_DRIFT_LAYOUT = 0xd21f01;
const TAG_DRIFT_MOTION = 0xd21f02;

/** Ferris: at most this many cards ride on one wheel; more photos get more wheels. */
const FERRIS_PER_WHEEL = 12;
/** Ferris: wheel radius for a given number of cards on it. */
function ferrisRadius(perWheel: number): number {
  return Math.max(2.5, (perWheel * 2.45) / TAU);
}
/** Ferris: wheel grid (columns / rows) and card spacing of the wheels for n photos. */
function ferrisGrid(n: number): { perWheel: number; cols: number; rows: number; radius: number; pitch: number } {
  const perWheel = Math.max(1, Math.min(FERRIS_PER_WHEEL, n));
  const wheels = Math.max(1, Math.ceil(n / perWheel));
  const radius = ferrisRadius(perWheel);
  const cols = Math.max(1, Math.round(Math.sqrt(wheels * 1.4)));
  return {
    perWheel,
    cols,
    rows: Math.max(1, Math.ceil(wheels / cols)),
    radius,
    pitch: 2 * radius + 1.4,
  };
}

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
  view: MotionView = DEFAULT_MOTION_VIEW,
): BuiltMotion {
  const cards: CardPlacement[] = [];
  const { hTan } = viewTangents(view);
  const rand = (rng: () => number): number => scaleLo + (scaleHi - scaleLo) * rng();

  if (mode === 'rain') {
    const depthNear = 5;
    const depthSpan = Math.max(3.5, s.spacing * 2.2) + 2;
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_RAIN_LAYOUT));
      const scale = rand(rng);
      const z = -(depthNear + Math.pow(rng(), 0.8) * depthSpan);
      // Lanes widen with depth so the rain fills the whole frame like a volume;
      // the lane width follows the visible width of the chosen video aspect.
      const laneHalf = Math.max(0.5, Math.abs(z) * hTan * 0.85);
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
        radius: (1.55 * Math.max(rx, rz) + 3.6) * viewScale(view),
        height: ry,
        camHeight: 0.6 + ry * 0.35,
        camDistance: 0,
      },
    };
  }

  if (mode === 'bloom') {
    const avgScale = (scaleLo + scaleHi) / 2;
    // Burst radius: grows a little with the photo count so a big set still fits around one card.
    const burst = Math.max(2.6, s.spreadX + CARD_RADIUS * avgScale * Math.cbrt(Math.max(1, n)) * 0.9);
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_BLOOM_LAYOUT));
      const scale = rand(rng);
      // Direction on a slightly flattened ball (y squashed to 0.78, so the burst
      // stays inside the wide video frame); base.x/y/z hold this direction.
      const up = rng() * 2 - 1;
      const ang = rng() * TAU;
      const ring = Math.sqrt(Math.max(0, 1 - up * up));
      const dx = ring * Math.cos(ang);
      const dy = up * 0.78;
      const dz = ring * Math.sin(ang);
      // Mostly towards the camera, turned a little outward (at most ~75° away
      // from the lens), so the front stays visible with the default hidden back.
      const ry = 0.35 * Math.atan2(dx, dz) + (rng() * 2 - 1) * 0.2;
      const rx = -0.3 * Math.asin(clamp(dy, -1, 1)) + (rng() * 2 - 1) * 0.15;
      const rz = (rng() * 2 - 1) * 0.5;
      cards.push({ x: dx, y: dy, z: dz, rx, ry, rz, scale });
    }
    return {
      cards,
      extent: {
        radius: burst,
        height: burst * 0.78,
        camHeight: burst * 0.1,
        // The pulse adds up to 10 % jitter to the burst radius.
        camDistance: fitDistance(burst * 1.1, burst * 0.78 * 1.1, view, 3.2),
      },
    };
  }

  if (mode === 'wave') {
    // Staggered-looking sheet of cards in the XY plane (facing +Z), centred on the origin.
    const gap = Math.max(1.9, s.spacing * 0.62);
    const cols = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, n) * 1.6)));
    const rows = Math.max(1, Math.ceil(n / cols));
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_WAVE_LAYOUT));
      const scale = rand(rng);
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = (col - (cols - 1) / 2) * gap + (rng() * 2 - 1) * 0.18 * gap;
      const y = ((rows - 1) / 2 - row) * gap * 0.86 + (rng() * 2 - 1) * 0.18 * gap;
      const rx = (rng() * 2 - 1) * 0.12;
      const ry = (rng() * 2 - 1) * 0.14;
      const rz = (rng() * 2 - 1) * 0.12;
      cards.push({ x, y, z: 0, rx, ry, rz, scale });
    }
    const halfW = (cols * gap) / 2 + 0.6;
    const halfH = (rows * gap * 0.86) / 2 + 0.6;
    return {
      cards,
      extent: {
        radius: halfW,
        height: halfH,
        camHeight: 0,
        // Fit the whole sheet into the view of the chosen aspect and field of view.
        camDistance: fitDistance(halfW, halfH, view, 1.4),
      },
    };
  }

  if (mode === 'warp') {
    // Lanes around the view axis; base.z holds the travel phase (0..1), not a depth.
    // Narrower video aspects get narrower lanes so the cards start inside the frame.
    const laneNarrow = clamp(view.aspect / DEFAULT_MOTION_VIEW.aspect, 0.5, 1);
    const laneX = (s.spreadX * 1.25 + 1.2) * laneNarrow;
    const laneY = s.spreadY * 1.25 + 0.8;
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_WARP_LAYOUT));
      const scale = rand(rng);
      const x = (rng() * 2 - 1) * laneX;
      const y = (rng() * 2 - 1) * laneY;
      const phase = rng();
      const rx = (rng() * 2 - 1) * 0.25;
      const ry = (rng() * 2 - 1) * 0.35;
      const rz = (rng() * 2 - 1) * 1.2;
      cards.push({ x, y, z: phase, rx, ry, rz, scale });
    }
    return {
      cards,
      extent: { radius: Math.max(laneX, laneY), height: laneY, camHeight: 0, camDistance: 0 },
    };
  }

  if (mode === 'flipbook') {
    // Every photo shares one spot in front of the camera; the flipbook turns them over in order.
    const avgScale = (scaleLo + scaleHi) / 2;
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_FLIPBOOK_LAYOUT));
      const ry = (rng() * 2 - 1) * 0.02;
      const rz = (rng() * 2 - 1) * 0.02;
      cards.push({ x: 0, y: 0, z: 0, rx: 0, ry, rz, scale: avgScale });
    }
    return {
      cards,
      extent: { radius: 1.2, height: 1.0, camHeight: 0, camDistance: Math.max(4.6, fitDistance(1.8, 0.95, view, 1.2)) },
    };
  }

  if (mode === 'vortex') {
    // Funnel around the vertical axis: base.x = start angle, base.y = radius share, base.z = rise phase.
    const topR = Math.max(2.2, s.spreadX * 0.9);
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_VORTEX_LAYOUT));
      const scale = rand(rng);
      const angle = (i / Math.max(1, n)) * TAU + rng() * 0.8;
      const lane = 0.65 + 0.35 * rng();
      const phase = rng();
      const tilt = (rng() * 2 - 1) * 0.2;
      const spin = (rng() * 2 - 1) * 0.5;
      cards.push({ x: angle, y: lane, z: phase, rx: tilt, ry: 0, rz: spin, scale });
    }
    return {
      cards,
      extent: {
        radius: topR,
        height: Math.max(2.4, s.spreadY * 1.35),
        camHeight: 0,
        camDistance: fitDistance(topR, Math.max(2.4, s.spreadY * 1.35), view, 2.2),
      },
    };
  }

  if (mode === 'ferris') {
    // One or more upright wheels in the XY plane; base.x/base.y hold the offset from the wheel centre.
    const grid = ferrisGrid(Math.max(1, n));
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_FERRIS_LAYOUT));
      const scale = rand(rng);
      const angle = (TAU * (i % grid.perWheel)) / grid.perWheel + (rng() * 2 - 1) * 0.05;
      const x = grid.radius * Math.cos(angle);
      const y = grid.radius * Math.sin(angle);
      const rx = (rng() * 2 - 1) * 0.04;
      const ry = (rng() * 2 - 1) * 0.05;
      const rz = (rng() * 2 - 1) * 0.05;
      cards.push({ x, y, z: 0, rx, ry, rz, scale });
    }
    const halfW = (grid.cols * grid.pitch) / 2 + 1.1;
    const halfH = (grid.rows * grid.pitch) / 2 + 1.1;
    return {
      cards,
      extent: {
        radius: halfW,
        height: halfH,
        camHeight: 0,
        camDistance: fitDistance(halfW, halfH, view, 1.2),
      },
    };
  }

  if (mode === 'drift') {
    // Loose cloud around the origin, in front of the camera; base.x/y/z is the home position.
    const halfX = s.spreadX * 1.2;
    const halfY = s.spreadY * 1.2;
    const halfZ = Math.max(1.4, s.spacing * 0.6);
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_DRIFT_LAYOUT));
      const scale = rand(rng);
      const x = (rng() * 2 - 1) * halfX;
      const y = (rng() * 2 - 1) * halfY;
      const z = (rng() * 2 - 1) * halfZ;
      const rx = (rng() * 2 - 1) * 0.22;
      const ry = (rng() * 2 - 1) * 0.25;
      const rz = (rng() * 2 - 1) * 0.25;
      cards.push({ x, y, z, rx, ry, rz, scale });
    }
    return {
      cards,
      extent: {
        radius: halfX + 1.4,
        height: halfY + 1.6,
        camHeight: 0,
        camDistance: fitDistance(halfX + 1.4, halfY + 1.6, view, 1.4),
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
      // The rack (ring plus the cards standing on it) must fit the chosen view.
      camDistance: Math.max(5.2, fitDistance(ringR + CARD_HEIGHT * scaleHi * 0.9, halfHeight, view, 1.2)),
    },
  };
}

/** Ease-out cubic: fast start, soft arrival. */
function easeOutCubic(t: number): number {
  const k = 1 - t;
  return 1 - k * k * k;
}

/** Ease-in-out cubic: soft start and soft stop. */
function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
    // Static cloud: the camera circles it (see CameraRig). Each card turns its
    // front to the camera position, so no card hides its back while the camera
    // passes (the camera phase comes from the same seed helper as the rig).
    const ext = layout.extent;
    if (!ext) return { x: base.x, y: base.y, z: base.z, rx: base.rx, ry: base.ry, rz: base.rz, opacity: 1 };
    const ang = TAU * w + orbitPhase(seed);
    const ry = Math.atan2(ext.radius * Math.sin(ang) - base.x, ext.radius * Math.cos(ang) - base.z);
    return { x: base.x, y: base.y, z: base.z, rx: base.rx, ry, rz: base.rz, opacity: 1 };
  }

  if (layout.mode === 'bloom') {
    const rng = mulberry32(hashSeed(seed, index, TAG_BLOOM_MOTION));
    const startR = 0.25 + 0.3 * rng();
    const jitter = 0.9 + 0.2 * rng();
    const spinDir = rng() < 0.5 ? -1 : 1;
    const spinAmp = 0.25 + 0.5 * rng();
    const spinPhase = rng();
    const burst = layout.extent?.radius ?? 3;
    // One heartbeat per loop: gathered at u = 0, fully burst at u = 0.5, gathered again at u = 1.
    const pulse = 0.5 - 0.5 * Math.cos(TAU * w);
    const r = (startR + (burst - startR) * pulse) * jitter;
    // base.x/y/z hold the unit direction from the centre.
    const x = base.x * r;
    const y = base.y * r;
    const z = base.z * r;
    // The cards twist while they fly out and twist back when they return.
    const rz = base.rz + spinDir * spinAmp * Math.sin(TAU * w + spinPhase * TAU);
    const ry = base.ry + 0.12 * Math.sin(TAU * w + spinPhase * TAU);
    return { x, y, z, rx: base.rx, ry, rz, opacity: 1 };
  }

  if (layout.mode === 'wave') {
    const rng = mulberry32(hashSeed(seed, index, TAG_WAVE_MOTION));
    const amp = 0.8 + 0.4 * rng();
    const phaseOffset = rng() * 0.6;
    const gap = Math.max(1.9, layout.spacing * 0.62);
    // One wavelength per ~4 gaps; the wave travels along +X as u grows.
    const k = TAU / (gap * 4.2);
    const theta = TAU * w - base.x * k + phaseOffset;
    const wave = Math.max(0.55, layout.spacing * 0.34) * amp;
    const y = base.y + wave * 0.55 * Math.sin(theta + 1.1);
    const z = base.z + wave * 1.15 * Math.sin(theta);
    // Lean with the wave: pitch follows the depth slope, a small roll adds life.
    const rx = base.rx + 0.22 * Math.cos(theta);
    const ry = base.ry + 0.14 * Math.cos(theta + 0.4);
    const rz = base.rz + 0.16 * Math.sin(theta + 0.7);
    return { x: base.x, y, z, rx, ry, rz, opacity: 1 };
  }

  if (layout.mode === 'warp') {
    const rng = mulberry32(hashSeed(seed, index, TAG_WARP_MOTION));
    const spinDir = rng() < 0.5 ? -1 : 1;
    const spinAmp = 0.6 + 1.2 * rng();
    const swirlPhase = rng();
    // base.z holds the travel phase; p goes 0 (far) -> 1 (at the camera).
    const p = mod(w + base.z, 1);
    const z = -WARP_FAR + p * WARP_FAR * WARP_TRAVEL;
    const theta = TAU * p;
    // A small swirl in the lane and a turn while the card rushes towards the lens.
    const x = base.x + 0.18 * Math.sin(2 * theta + swirlPhase * TAU);
    const y = base.y + 0.18 * Math.cos(2 * theta + swirlPhase * TAU);
    const rx = base.rx + 0.12 * Math.sin(theta + swirlPhase * TAU);
    const rz = base.rz + spinDir * spinAmp * p;
    // Fade in far away and fade out just before the card reaches the camera.
    const opacity = smoothstep(0, 0.09, p) * (1 - smoothstep(0.86, WARP_TRAVEL, p));
    return { x, y, z, rx, ry: base.ry, rz, opacity };
  }

  if (layout.mode === 'flipbook') {
    // Each card owns one slot of the loop (one slot per card, length 1) but stays
    // on screen a little longer than one slot, so the next card already flips up
    // while the current one flips away: there is no empty frame at a handover.
    // The phase offset puts card 0 upright at u = 0 (the first frame is not blank).
    const delta = mod(w * n - index + FLIPBOOK_START, n);
    if (delta >= FLIPBOOK_ACTIVE) {
      // Waiting behind the spot: lying flat, hidden.
      return { x: 0, y: 0, z: 0, rx: Math.PI / 2, ry: base.ry, rz: base.rz, opacity: 0 };
    }
    // 0..0.5: flip up from edge-on to upright; 0.5..1.0: hold; 1.0..1.15: flip away upwards.
    let rx: number;
    if (delta < FLIPBOOK_UP) rx = -(Math.PI / 2) * (1 - easeOutCubic(delta / FLIPBOOK_UP));
    else if (delta < FLIPBOOK_OUT) rx = 0;
    else rx = (Math.PI / 2) * easeInOutCubic((delta - FLIPBOOK_OUT) / (FLIPBOOK_ACTIVE - FLIPBOOK_OUT));
    return { x: 0, y: 0, z: 0, rx, ry: base.ry, rz: base.rz, opacity: 1 };
  }

  if (layout.mode === 'vortex') {
    const rng = mulberry32(hashSeed(seed, index, TAG_VORTEX_MOTION));
    const turns = 0.85 + 0.4 * rng();
    const wobble = rng();
    const halfH = layout.extent?.height ?? 2.6;
    const topR = layout.extent?.radius ?? 2.6;
    // base.z holds the rise phase: p = 0 at the narrow bottom, p = 1 at the wide top.
    const p = mod(w + base.z, 1);
    const y = -halfH + p * 2 * halfH;
    const r = topR * (0.15 + 0.85 * Math.sqrt(p)) * base.y;
    const angle = base.x + TAU * turns * p;
    const x = r * Math.cos(angle);
    const z = r * Math.sin(angle);
    // Face mostly towards the camera so every photo stays visible, turned a little
    // outward like the wall of a funnel, with a small twist while rising. The
    // outward yaw is wrapped to (-π, π], so the blend never turns a card past edge-on.
    const outward = Math.atan2(Math.cos(angle), Math.sin(angle));
    const ry = 0.35 * outward + 0.18 * Math.sin(TAU * p + wobble * TAU);
    const rx = base.rx + 0.12 * Math.cos(TAU * p + wobble * TAU);
    const rz = base.rz + 0.3 * Math.sin(TAU * p + wobble * TAU);
    // Fade in at the bottom, fade out at the top, so the wrap is invisible.
    const opacity = smoothstep(0, 0.1, p) * (1 - smoothstep(0.88, 1, p));
    return { x, y, z, rx, ry, rz, opacity };
  }

  if (layout.mode === 'ferris') {
    const rng = mulberry32(hashSeed(seed, index, TAG_FERRIS_MOTION));
    const grid = ferrisGrid(n);
    const wheel = Math.floor(index / grid.perWheel);
    const wx = ((wheel % grid.cols) - (grid.cols - 1) / 2) * grid.pitch;
    const wy = ((grid.rows - 1) / 2 - Math.floor(wheel / grid.cols)) * grid.pitch;
    // Neighbouring wheels turn in opposite directions, once per loop.
    const theta = (wheel % 2 === 0 ? 1 : -1) * TAU * w;
    const cs = Math.cos(theta);
    const sn = Math.sin(theta);
    const x = wx + base.x * cs - base.y * sn;
    const y = wy + base.x * sn + base.y * cs;
    // The cards stay upright like gondolas; only a tiny wobble on top.
    const wobble = 0.05 * Math.sin(TAU * w + rng() * TAU);
    return { x, y, z: base.z, rx: base.rx, ry: base.ry, rz: base.rz + wobble, opacity: 1 };
  }

  if (layout.mode === 'drift') {
    const rng = mulberry32(hashSeed(seed, index, TAG_DRIFT_MOTION));
    // One slow harmonic per axis; amplitudes and phases are per card.
    const ax = 0.25 + 0.35 * rng();
    const ay = 0.25 + 0.35 * rng();
    const az = 0.2 + 0.3 * rng();
    const phaseX = rng() * TAU;
    const phaseY = rng() * TAU;
    const phaseZ = rng() * TAU;
    const tumbleX = 0.15 + 0.25 * rng();
    const tumbleY = 0.15 + 0.3 * rng();
    const tumbleZ = 0.12 + 0.2 * rng();
    const turnX = rng() * TAU;
    const turnY = rng() * TAU;
    const turnZ = rng() * TAU;
    const theta = TAU * w;
    return {
      x: base.x + ax * Math.sin(theta + phaseX),
      y: base.y + ay * Math.cos(theta + phaseY),
      z: base.z + az * Math.sin(theta + phaseZ),
      rx: base.rx + tumbleX * Math.sin(theta + turnX),
      ry: base.ry + tumbleY * Math.cos(theta + turnY),
      rz: base.rz + tumbleZ * Math.sin(theta + turnZ),
      opacity: 1,
    };
  }

  // carousel: the whole rack turns once per loop around the Y axis. Every card
  // turns its front to the camera, so cards on the far side stay visible with
  // the default hidden back (no empty frame with only one or two photos).
  const rng = mulberry32(hashSeed(seed, index, TAG_CAROUSEL_MOTION));
  const flutterPhase = rng();
  const angle = Math.atan2(base.x, base.z) + TAU * w;
  const r = Math.hypot(base.x, base.z);
  const x = r * Math.sin(angle);
  const z = r * Math.cos(angle);
  const camZ = (layout.extent?.radius ?? 0) + (layout.extent?.camDistance ?? 8);
  const rz = base.rz + 0.04 * Math.sin(TAU * w + flutterPhase * TAU);
  return {
    x,
    y: base.y,
    z,
    rx: base.rx,
    ry: Math.atan2(-x, camZ - z),
    rz,
    opacity: 1,
  };
}
