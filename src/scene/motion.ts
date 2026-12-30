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
import {
  CARD_GAP,
  CARD_HEIGHT,
  CARD_RADIUS,
  DEFAULT_CARD_ASPECT,
  cardHalfDiagonal,
  type CardPlacement,
  type LayoutResult,
} from './layoutEngine';

/**
 * No two cards intersect: every layout keeps the card centres far enough apart.
 *
 * A card's whole geometry is inside the circle of radius `cardHalfDiagonal()`
 * (half of the card diagonal) around its centre, whatever its rotation. Two
 * cards whose centre distance is at least the sum of these radii plus CARD_GAP
 * therefore never touch. The layout builders follow two rules:
 *
 *  - Cards that share a plane or a grid are separated along a fixed axis (x, y
 *    or depth z) by at least the sum of their bounding radii (or by the exact
 *    projected half extents), see the tunnel (layoutEngine), pile, wave,
 *    carousel, ferris, rain and flipbook.
 *  - Cards that move freely (orbit, drift, warp, vortex) are placed one after
 *    another with a deterministic rejection test against all earlier cards.
 *    Moving cards are sampled over the loop (CLEAR_SAMPLES positions) and need
 *    CLEAR_MARGIN extra clearance; if a cloud is too small for the photo count,
 *    its size grows step by step (boost) until every card finds a clear spot.
 *  - Bloom gathers cards in the centre: cards fade out before they would get
 *    closer than their bounding radii and fade in again when they burst out.
 */

export type MotionMode = 'rain' | 'pile' | 'orbit' | 'carousel' | 'bloom' | 'wave' | 'warp' | 'flipbook' | 'vortex' | 'ferris' | 'drift';

export const MOTION_MODES: readonly MotionMode[] = ['rain', 'pile', 'orbit', 'carousel', 'bloom', 'wave', 'warp', 'flipbook', 'vortex', 'ferris', 'drift'];

export function isMotionMode(mode: LayoutMode): mode is MotionMode {
  return mode === 'rain' || mode === 'pile' || mode === 'orbit' || mode === 'carousel' || mode === 'bloom' || mode === 'wave' || mode === 'warp' || mode === 'flipbook' || mode === 'vortex' || mode === 'ferris' || mode === 'drift';
}

/**
 * Settings paths (`layout.*`, `camera.*`) of the panel sliders that have no effect
 * in a motion mode. The panel hides these sliders while the mode is selected.
 * The tunnel uses every slider (not listed here).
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

/**
 * Tangents of the view the layouts are framed for. The framing uses the video
 * aspect only and the reference FOV of 50°: the FOV slider is not compensated
 * by the camera distance, so it stays a visible zoom in every motion mode
 * (wide angle shows more cards, tele pushes them together).
 */
function viewTangents(view: MotionView): { hTan: number; vTan: number; aspect: number } {
  const vTan = Math.tan((DEFAULT_MOTION_VIEW.fov * Math.PI) / 360);
  const aspect = clamp(view.aspect, 0.2, 5);
  return { hTan: vTan * aspect, vTan, aspect };
}

/** Smallest camera distance at which a half width and half height fit the view. */
function fitDistance(halfW: number, halfH: number, view: MotionView, margin: number): number {
  const { hTan, vTan } = viewTangents(view);
  return Math.max(halfW / (hTan * FIT_WIDTH), halfH / (vTan * FIT_HEIGHT)) + margin;
}

/**
 * Shape factors of the video format (landscape 16:9 = 1 / 1). Narrow formats
 * spread the cards up and down instead of sideways: `wide` shrinks the
 * horizontal extent, `tall` grows the vertical one.
 */
export function frameShape(view: MotionView): { wide: number; tall: number } {
  const aspect = clamp(view.aspect, 0.2, 5);
  const wide = clamp(aspect / DEFAULT_MOTION_VIEW.aspect, 0.3, 1.5);
  const tall = clamp(1 / Math.sqrt(wide), 1, 1.6);
  return { wide, tall };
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
  /** Ferris: distance between the wheel centres (depends on the card size). */
  pitch?: number;
  /** Bloom: radius below which a card fades out (it would intersect the others there). */
  gather?: number;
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
/** Pile: one layer covers the vertical extent of two almost flat cards (tilt ±0.03 rad). */
const PILE_LAYER = 0.15;
/** Pile: extra room (world units) around the exact footprint when stacking. */
const PILE_FOOTPRINT_MARGIN = 0.06;
/**
 * Pile: share of the loop in which the cards fly in. Card i starts at
 * (i/n)·0.66 and lands FLIGHT_DURATION later; the flight time is at most the
 * gap between two starts, so only one card is in the air at a time.
 */
const PILE_LAUNCH_SPAN = 0.66;
const PILE_FLIGHT_MAX = 0.16;
/** Pile: during the first share of a flight the card travels sideways high above
 *  the heap; during the rest it sinks straight down onto its place. */
const PILE_MOVE_SHARE = 0.45;
/** Bloom: card radius at the gather point (hidden) and share of the loop for the pull. */
const BLOOM_START_R = 0.35;
const BLOOM_PULL = 0.12;
/** Ferris: chord between two neighbouring gondolas on one wheel and gap between wheels. */
const FERRIS_CHORD = 3.0;
const FERRIS_WHEEL_GAP = 0.6;
/** Wave: hard upper bounds of the absolute card rotation (base pose + wave motion). */
const WAVE_RX_MAX = 0.24;
const WAVE_RY_MAX = 0.18;
const WAVE_RZ_MAX = 0.2;
/** Wave: jitter of a card inside its grid cell as a share of the cell pitch. */
const WAVE_JITTER = 0.08;
/** Number of loop positions at which moving cards are checked while a layout is built. */
const CLEAR_SAMPLES = 64;
/**
 * Extra clearance (world units) for moving cards. It covers the distance a card
 * can travel between two of the CLEAR_SAMPLES check positions (at most about
 * 0.2 units at the speeds of drift, warp and vortex).
 */
const CLEAR_MARGIN = 0.3;
/** Warp: depth at which the photos appear; they travel from -WARP_FAR to the camera at z = 0. */
const WARP_FAR = 24;
/** Warp: share of the depth the cards cover; the last bit before the lens is the fade-out zone. */
const WARP_TRAVEL = 0.985;
/** Flipbook: phase offset, flip-up length, start of the flip-away and active window (in slot units). */
const FLIPBOOK_START = 0.6;
const FLIPBOOK_UP = 0.5;
const FLIPBOOK_OUT = 1.0;
const FLIPBOOK_ACTIVE = 1.15;
/** Flipbook: gap in front of the upright plane for the incoming page (pages never touch). */
const FLIPBOOK_HINGE_GAP = 0.05;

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
/**
 * Ferris: wheel radius for a given number of cards on it. Neighbouring cards
 * keep a chord of about FERRIS_CHORD, so no two gondolas overlap.
 */
function ferrisRadius(perWheel: number): number {
  return Math.max(2.6, (perWheel * FERRIS_CHORD) / TAU);
}
/**
 * Ferris: wheel grid (columns / rows) and card spacing of the wheels for n
 * photos. The grid only depends on n; the wheel pitch (which depends on the
 * card size) is stored in the layout extent (`pitch`).
 */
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
    pitch: 2 * radius + FERRIS_CHORD + FERRIS_WHEEL_GAP,
  };
}

/** One card's motion at the check positions: x, y, z and a visibility flag (0/1) every 4 numbers. */
function sampleMotion(layout: LayoutResult, index: number): Float64Array {
  const out = new Float64Array(CLEAR_SAMPLES * 4);
  for (let k = 0; k < CLEAR_SAMPLES; k++) {
    const p = motionCardPose(layout, index, k / CLEAR_SAMPLES);
    out[k * 4] = p.x;
    out[k * 4 + 1] = p.y;
    out[k * 4 + 2] = p.z;
    out[k * 4 + 3] = p.opacity > 0.02 ? 1 : 0;
  }
  return out;
}

/** True when the candidate stays clear of every earlier card wherever both are visible. */
function isClear(candidate: Float64Array, radius: number, earlier: Float64Array[], radii: number[]): boolean {
  for (let j = 0; j < earlier.length; j++) {
    const need = radius + radii[j] + CLEAR_MARGIN;
    const need2 = need * need;
    const e = earlier[j];
    for (let k = 0; k < CLEAR_SAMPLES; k++) {
      if (candidate[k * 4 + 3] === 0 || e[k * 4 + 3] === 0) continue;
      const dx = candidate[k * 4] - e[k * 4];
      const dy = candidate[k * 4 + 1] - e[k * 4 + 1];
      const dz = candidate[k * 4 + 2] - e[k * 4 + 2];
      if (dx * dx + dy * dy + dz * dz < need2) return false;
    }
  }
  return true;
}

/** 2D overlap test of two rotated rectangles (centre x/z, half sizes, rotation angle). */
function rectsOverlap(
  ax: number,
  az: number,
  aw: number,
  ah: number,
  aa: number,
  bx: number,
  bz: number,
  bw: number,
  bh: number,
  ba: number,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  for (const ang of [aa, ba]) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    for (const k of [0, 1]) {
      // Axes of the rectangle: its width and height directions in the x/z plane.
      const ux = k === 0 ? c : -s;
      const uz = k === 0 ? s : c;
      const project = (w: number, h: number, a: number): number =>
        w * Math.abs(ux * Math.cos(a) + uz * Math.sin(a)) + h * Math.abs(-ux * Math.sin(a) + uz * Math.cos(a));
      if (Math.abs(dx * ux + dz * uz) > project(aw, ah, aa) + project(bw, bh, ba)) return false;
    }
  }
  return true;
}

/**
 * Largest half extents along world x and y of an upright card (halfW × halfH)
 * whose Euler angles stay within the given limits. Used to size grid cells so
 * that neighbours can never overlap whatever their small rotations are.
 */
function projectedHalfExtents(halfW: number, halfH: number, rxMax: number, ryMax: number, rzMax: number): { x: number; y: number } {
  let ex = 0;
  let ey = 0;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rx = sx * rxMax;
        const ry = sy * ryMax;
        const rz = sz * rzMax;
        const cx = Math.cos(rx);
        const sxr = Math.sin(rx);
        const cy = Math.cos(ry);
        const syr = Math.sin(ry);
        const cz = Math.cos(rz);
        const szr = Math.sin(rz);
        // Rotation matrix R = Rx · Ry · Rz (Euler order 'XYZ'); the card plane axes are columns 0 and 1.
        const r00 = cy * cz;
        const r01 = -cy * szr;
        const r10 = sxr * syr * cz + cx * szr;
        const r11 = -sxr * syr * szr + cx * cz;
        ex = Math.max(ex, Math.abs(r00) * halfW + Math.abs(r01) * halfH);
        ey = Math.max(ey, Math.abs(r10) * halfW + Math.abs(r11) * halfH);
      }
    }
  }
  return { x: ex, y: ey };
}

/** Volume estimate of a box, ellipsoid or cone for growing a cloud until it fits all cards. */
function sphereVolume(radius: number): number {
  return (4 / 3) * Math.PI * radius * radius * radius;
}

/** Evenly spread unit directions on a sphere (Fibonacci lattice), rotated deterministically by the seed. */
function fibonacciDirections(n: number, seed: number): Array<{ x: number; y: number; z: number }> {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const rot = (hashSeed(seed, 0, 0xf1b0) / 4294967296) * TAU;
  const flip = hashSeed(seed, 1, 0xf1b0) & 1;
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < n; i++) {
    const y = flip ? (i + 0.5) * (2 / n) - 1 : 1 - (i + 0.5) * (2 / n);
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const ang = golden * i + rot;
    out.push({ x: Math.cos(ang) * ring, y, z: Math.sin(ang) * ring });
  }
  return out;
}

/**
 * Smallest radius at which cards placed at dir·r (directions squashed in y by
 * `squashY`) keep their bounding circles apart.
 */
function requiredRadius(dirs: Array<{ x: number; y: number; z: number }>, radii: number[], squashY: number, gap: number): number {
  let need = 0;
  for (let i = 0; i < dirs.length; i++) {
    for (let j = i + 1; j < dirs.length; j++) {
      const dx = dirs[i].x - dirs[j].x;
      const dy = (dirs[i].y - dirs[j].y) * squashY;
      const dz = dirs[i].z - dirs[j].z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 1e-9) need = Math.max(need, (radii[i] + radii[j] + gap) / d);
    }
  }
  return need;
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
  aspects?: readonly number[],
): BuiltMotion {
  const cards: CardPlacement[] = [];
  const { hTan } = viewTangents(view);
  const rand = (rng: () => number): number => scaleLo + (scaleHi - scaleLo) * rng();
  const aspectAt = (i: number): number => aspects?.[i] ?? DEFAULT_CARD_ASPECT;
  /** Bounding circle radius of card i (includes the safety gap). */
  const radiusOf = (i: number, scale: number): number => cardHalfDiagonal(scale, aspectAt(i)) + CARD_GAP;
  const blank = (): CardPlacement => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 });
  /** Layout object used to evaluate motionCardPose while cards are still being chosen. */
  const probeLayout = (list: CardPlacement[], extent: MotionExtent): LayoutResult => ({
    mode,
    cards: list,
    period: null,
    spacing: Math.max(0.5, s.spacing),
    spreadX: Math.max(0.2, s.spreadX),
    spreadY: Math.max(0.2, s.spreadY),
    clearanceX: 0,
    clearanceY: 0,
    seed,
    aspects: Array.from({ length: n }, (_, i) => aspectAt(i)),
    extent,
  });

  if (mode === 'rain') {
    // Depth rows and lanes are chosen so that two cards never touch: cards in
    // different depth bands are separated along z, cards in the same depth band
    // are separated along x. Their fall paths cross every height, so y cannot
    // separate a pair. When the depth band is full, it grows.
    const depthNear = 5;
    let depthSpan = Math.max(3.5, s.spacing * 2.2) + 2;
    // Largest sideways wobble of a card over the loop (see motionCardPose).
    const RAIN_WOBBLE = 0.34;
    for (let i = 0; i < n; i++) {
      let placed = false;
      for (let round = 0; round < 16 && !placed; round++) {
        for (let attempt = 0; attempt < 60 && !placed; attempt++) {
          const rng = mulberry32(hashSeed(seed, i, TAG_RAIN_LAYOUT, round, attempt));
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
          const r = radiusOf(i, scale);
          let clear = true;
          for (let j = 0; j < i && clear; j++) {
            const other = cards[j];
            const need = r + radiusOf(j, other.scale);
            if (Math.abs(z - other.z) >= need) continue;
            if (Math.abs(x - other.x) < need + 2 * RAIN_WOBBLE) clear = false;
          }
          if (!clear) continue;
          cards.push({ x, y: phase, z, rx, ry, rz, scale });
          placed = true;
        }
        if (!placed) depthSpan *= 1.25;
      }
      if (!placed) {
        // Practically unreachable fallback: put the card in a fresh depth band.
        const rng = mulberry32(hashSeed(seed, i, TAG_RAIN_LAYOUT, 99));
        const scale = rand(rng);
        depthSpan += 6;
        cards.push({ x: 0, y: rng(), z: -(depthNear + depthSpan), rx: 0, ry: 0, rz: 0, scale });
      }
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
      // Stacking in landing order: a card rests one layer on top of the highest
      // earlier card whose footprint (the rotated rectangle, slightly enlarged)
      // it overlaps. Later cards are always on top of earlier ones, so nothing
      // sinks through the heap. The layer height covers the tilt of both cards.
      const halfW = 0.5 * CARD_HEIGHT * aspectAt(i) * scale + PILE_FOOTPRINT_MARGIN;
      const halfH = 0.5 * CARD_HEIGHT * scale + PILE_FOOTPRINT_MARGIN;
      let y = PILE_BASE_Y;
      for (let j = 0; j < i; j++) {
        const other = cards[j];
        const ow = 0.5 * CARD_HEIGHT * aspectAt(j) * other.scale + PILE_FOOTPRINT_MARGIN;
        const oh = 0.5 * CARD_HEIGHT * other.scale + PILE_FOOTPRINT_MARGIN;
        if (rectsOverlap(x, z, halfW, halfH, -spin, other.x, other.z, ow, oh, -other.rz)) y = Math.max(y, other.y + PILE_LAYER);
      }
      y += 0.003 + 0.004 * rng();
      cards.push({ x, y, z, rx, ry, rz: spin, scale });
    }
    // The flight height (extent.height) is above the heap with room for the
    // largest card on both sides: flying cards stay clear of the heap.
    let heapTop = 0;
    let maxDiag = 0;
    for (let i = 0; i < n; i++) {
      heapTop = Math.max(heapTop, cards[i].y);
      maxDiag = Math.max(maxDiag, cardHalfDiagonal(cards[i].scale, aspectAt(i)));
    }
    return {
      cards,
      extent: {
        radius: pileR,
        height: heapTop + 2 * maxDiag + 1.0,
        // Narrow formats look down from higher up, so the whole heap fits the
        // narrower frame.
        camHeight: Math.max(9, pileR * 2.2 + 4.4) * clamp(frameShape(view).tall, 1, 1.6),
        camDistance: pileR * 0.5 + 1.6,
      },
    };
  }

  if (mode === 'orbit') {
    // Loose cloud in an ellipsoid. Each card gets a clear spot around it (the
    // bounding circles never overlap), so no card can cut through another.
    // The cloud follows the video format: narrow formats spread it up and down
    // and keep it shallow. `shape` also scales the horizontal depth radius.
    const shape = frameShape(view);
    const rx0 = s.spreadX * 1.2 * shape.wide;
    const ry0 = s.spreadY * 1.2 * shape.tall;
    const rz0 = Math.max(1.8, s.spacing * 1.0) * clamp(shape.wide, 0.45, 1.2);
    const scales = Array.from({ length: n }, (_, i) => rand(mulberry32(hashSeed(seed, i, TAG_ORBIT_LAYOUT))));
    const radii = scales.map((sc, i) => radiusOf(i, sc));
    const fallbackScale = (scaleLo + scaleHi) / 2;
    const avgR = n > 0 ? radii.reduce((a, b) => a + b, 0) / n : cardHalfDiagonal(fallbackScale, DEFAULT_CARD_ASPECT) + CARD_GAP;
    // Packing estimate: the cloud grows until its volume holds all bounding spheres.
    const volume0 = (4 / 3) * Math.PI * rx0 * ry0 * rz0;
    const estimate = Math.pow((Math.max(1, n) * sphereVolume(avgR)) / (0.28 * volume0), 1 / 3);
    let list: CardPlacement[] | null = null;
    let rx = rx0;
    let ry = ry0;
    let rz = rz0;
    for (let round = 0; round < 10 && !list; round++) {
      const boost = Math.max(1, estimate) * Math.pow(1.2, round);
      rx = rx0 * boost;
      ry = ry0 * boost;
      rz = rz0 * boost;
      const placedCards: CardPlacement[] = [];
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        let placed = false;
        for (let attempt = 0; attempt < 120 && !placed; attempt++) {
          const rng = mulberry32(hashSeed(seed, i, TAG_ORBIT_LAYOUT, round, attempt));
          rand(rng); // the first value is the card scale, which stays the same in every attempt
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
          let clear = true;
          for (let j = 0; j < i; j++) {
            const o = placedCards[j];
            if (Math.hypot(x - o.x, y - o.y, z - o.z) < radii[i] + radii[j]) {
              clear = false;
              break;
            }
          }
          if (!clear) continue;
          placedCards.push({ x, y, z, rx: tiltX, ry: yaw, rz: tiltZ, scale: scales[i] });
          placed = true;
        }
        if (!placed) ok = false;
      }
      if (ok) list = placedCards;
    }
    if (!list) {
      // Deterministic fallback: an evenly spread sphere big enough for every card.
      const dirs = fibonacciDirections(n, seed);
      const R = Math.max(1, requiredRadius(dirs, radii, 1, 0) * 1.05);
      rx = R;
      ry = R;
      rz = R;
      list = dirs.map((d, i) => ({
        x: d.x * R,
        y: d.y * R,
        z: d.z * R,
        rx: -0.06,
        ry: Math.atan2(d.x, d.z),
        rz: 0,
        scale: scales[i],
      }));
    }
    // Camera circle: far enough that the whole cloud fits the frame at every
    // camera position (horizontal and vertical), for the chosen video format.
    const { hTan, vTan } = viewTangents(view);
    const reach = Math.max(rx, rz);
    const camRadius = Math.max(
      4.5,
      reach + reach / (hTan * FIT_WIDTH) + 0.8,
      reach + ry / (vTan * FIT_HEIGHT) + 0.6,
    );
    return {
      cards: list,
      extent: {
        radius: camRadius,
        height: ry,
        camHeight: 0.6 + ry * 0.35,
        camDistance: 0,
      },
    };
  }

  if (mode === 'bloom') {
    const avgScale = (scaleLo + scaleHi) / 2;
    // Directions on a ball shaped to the video format: landscape is squashed in
    // y (0.78, so the burst stays inside the wide frame), portrait is narrower
    // and taller. base.x/y/z hold this direction already scaled (hx / vy / hx).
    const shape = frameShape(view);
    const hx = clamp(shape.wide, 0.55, 1.15);
    const vy = clamp(0.78 / hx, 0.78, 1.4);
    const dirs = fibonacciDirections(Math.max(1, n), seed);
    const scales: number[] = [];
    const radii: number[] = [];
    for (let i = 0; i < n; i++) {
      const scale = rand(mulberry32(hashSeed(seed, i, TAG_BLOOM_LAYOUT)));
      scales.push(scale);
      radii.push(cardHalfDiagonal(scale, aspectAt(i)) + CARD_GAP);
    }
    // Smallest radius at which the cards placed at dir·r do not touch each other.
    // All cards share the same radius at every loop position, so a distance that
    // is large enough at this radius stays large enough at every larger radius.
    // Scale by hx: the directions are stored already scaled by hx in x/z.
    const gather = (requiredRadius(dirs, radii, vy / hx, 0) * 1.02) / hx;
    // Burst radius: grows with the photo count, and is always larger than the
    // gather radius so that the pulse stays visible.
    // A single photo stays near the centre of the frame instead of floating far off it.
    const burstWanted = n <= 1 ? 1.8 : Math.max(2.6, s.spreadX + CARD_RADIUS * avgScale * Math.cbrt(Math.max(1, n)) * 0.9);
    const burst = Math.max(burstWanted, gather * 1.12);
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_BLOOM_LAYOUT));
      rand(rng);
      const dx = dirs[i].x * hx;
      const dy = dirs[i].y * vy;
      const dz = dirs[i].z * hx;
      // Mostly towards the camera, turned a little outward (at most ~75° away
      // from the lens), so the front stays visible with the default hidden back.
      const ry = 0.35 * Math.atan2(dirs[i].x, dirs[i].z) + (rng() * 2 - 1) * 0.2;
      const rx = -0.3 * Math.asin(clamp(dirs[i].y, -1, 1)) + (rng() * 2 - 1) * 0.15;
      const rz = (rng() * 2 - 1) * 0.5;
      cards.push({ x: dx, y: dy, z: dz, rx, ry, rz, scale: scales[i] });
    }
    return {
      cards,
      extent: {
        radius: burst,
        height: burst * vy,
        gather,
        camHeight: burst * vy * 0.1,
        camDistance: fitDistance(burst * hx + 0.7, burst * vy + 0.7, view, 3.2),
      },
    };
  }

  if (mode === 'wave') {
    // Staggered-looking sheet of cards in the XY plane (facing +Z), centred on the
    // origin. The cell pitch follows the projected card size (card plus its small
    // rotations), so neighbours never overlap even where the wave tilts them.
    let wrMax = 0;
    let hrMax = 0;
    for (let i = 0; i < n; i++) {
      const scale = rand(mulberry32(hashSeed(seed, i, TAG_WAVE_LAYOUT)));
      const halfW = 0.5 * CARD_HEIGHT * aspectAt(i) * scale;
      const halfH = 0.5 * CARD_HEIGHT * scale;
      const pe = projectedHalfExtents(halfW, halfH, WAVE_RX_MAX, WAVE_RY_MAX, WAVE_RZ_MAX);
      wrMax = Math.max(wrMax, pe.x);
      hrMax = Math.max(hrMax, pe.y);
    }
    if (n === 0) {
      wrMax = 1.2;
      hrMax = 1.0;
    }
    const pitchX = (2 * wrMax) / (1 - 2 * WAVE_JITTER);
    const pitchY = (2 * hrMax) / (1 - 2 * WAVE_JITTER);
    // The grid follows the video format: wide formats fill columns, narrow
    // formats fill rows (cards spread up and down instead of sideways).
    const shape = frameShape(view);
    const cols = Math.max(1, Math.min(Math.max(1, n), Math.ceil(Math.sqrt((Math.max(1, n) * 1.6 * shape.wide) / shape.tall))));
    const rows = Math.max(1, Math.ceil(n / cols));
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_WAVE_LAYOUT));
      const scale = rand(rng);
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = (col - (cols - 1) / 2) * pitchX + (rng() * 2 - 1) * WAVE_JITTER * pitchX;
      const y = ((rows - 1) / 2 - row) * pitchY + (rng() * 2 - 1) * WAVE_JITTER * pitchY;
      // Small base rotations; the wave adds at most ±0.16 / ±0.10 / ±0.12
      // (see motionCardPose), so the totals stay within WAVE_RX/RY/RZ_MAX above.
      const rx = (rng() * 2 - 1) * 0.08;
      const ry = (rng() * 2 - 1) * 0.08;
      const rz = (rng() * 2 - 1) * 0.08;
      cards.push({ x, y, z: 0, rx, ry, rz, scale });
    }
    const halfW = (cols * pitchX) / 2 + 0.6;
    const halfH = (rows * pitchY) / 2 + 0.6;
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
    // Cards are added only where they stay clear of all earlier cards over the
    // whole loop; the lanes grow when they are too small for the photo count.
    // Narrow formats use tall lanes instead of wide ones (up and down).
    const shape = frameShape(view);
    const laneNarrow = clamp(view.aspect / DEFAULT_MOTION_VIEW.aspect, 0.3, 1.2);
    const laneX0 = (s.spreadX * 1.25 + 1.2) * laneNarrow;
    const laneY0 = (s.spreadY * 1.25 + 0.8) * shape.tall;
    const scales = Array.from({ length: n }, (_, i) => rand(mulberry32(hashSeed(seed, i, TAG_WARP_LAYOUT))));
    const radii = scales.map((sc, i) => radiusOf(i, sc));
    const avgR = n > 0 ? radii.reduce((a, b) => a + b, 0) / n : cardHalfDiagonal((scaleLo + scaleHi) / 2, DEFAULT_CARD_ASPECT) + CARD_GAP;
    // A card sweeps a tube through the lane box along the travel depth.
    const travelDepth = WARP_FAR * WARP_TRAVEL;
    const volume0 = 2 * laneX0 * 2 * laneY0 * travelDepth;
    const estimate = Math.pow((Math.max(1, n) * sphereVolume(avgR + CLEAR_MARGIN)) / (0.14 * volume0), 1 / 3);
    let list: CardPlacement[] | null = null;
    let laneX = laneX0;
    let laneY = laneY0;
    for (let round = 0; round < 10 && !list; round++) {
      const boost = Math.max(1, estimate) * Math.pow(1.2, round);
      laneX = laneX0 * boost;
      laneY = laneY0 * boost;
      const placed: CardPlacement[] = Array.from({ length: n }, blank);
      const samples: Float64Array[] = [];
      const layout = probeLayout(placed, { radius: Math.max(laneX, laneY), height: laneY, camHeight: 0, camDistance: 0 });
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        let done = false;
        for (let attempt = 0; attempt < 100 && !done; attempt++) {
          const rng = mulberry32(hashSeed(seed, i, TAG_WARP_LAYOUT, round, attempt));
          rand(rng); // the first value is the card scale, which stays the same in every attempt
          const x = (rng() * 2 - 1) * laneX;
          const y = (rng() * 2 - 1) * laneY;
          const phase = rng();
          const rx = (rng() * 2 - 1) * 0.25;
          const ry = (rng() * 2 - 1) * 0.35;
          const rz = (rng() * 2 - 1) * 1.2;
          placed[i] = { x, y, z: phase, rx, ry, rz, scale: scales[i] };
          const cand = sampleMotion(layout, i);
          if (isClear(cand, radii[i], samples, radii)) {
            samples.push(cand);
            done = true;
          }
        }
        if (!done) ok = false;
      }
      if (ok) list = placed;
    }
    if (!list) {
      // Practically unreachable fallback: spread the cards over the travel depth.
      list = Array.from({ length: n }, (_, i) => ({ x: 0, y: 0, z: i / Math.max(1, n), rx: 0, ry: 0, rz: 0, scale: 1 }));
    }
    return {
      cards: list,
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
    // Funnel around the vertical axis: base.x = start angle, base.y = radius share,
    // base.z = rise phase. Cards are added only where they stay clear of all
    // earlier cards while both are visible; the funnel grows when it is too small.
    // Narrow formats build a slimmer, taller funnel.
    const shape = frameShape(view);
    const topR0 = Math.max(2.2, s.spreadX * 0.9 * shape.wide);
    const halfH0 = Math.max(2.4, s.spreadY * 1.35 * shape.tall);
    const scales = Array.from({ length: n }, (_, i) => rand(mulberry32(hashSeed(seed, i, TAG_VORTEX_LAYOUT))));
    const radii = scales.map((sc, i) => radiusOf(i, sc));
    const avgR = n > 0 ? radii.reduce((a, b) => a + b, 0) / n : cardHalfDiagonal((scaleLo + scaleHi) / 2, DEFAULT_CARD_ASPECT) + CARD_GAP;
    const volume0 = (1 / 3) * Math.PI * topR0 * topR0 * (2 * halfH0);
    const estimate = Math.pow((Math.max(1, n) * sphereVolume(avgR)) / (0.45 * volume0), 1 / 3);
    let list: CardPlacement[] | null = null;
    let topR = topR0;
    let halfH = halfH0;
    for (let round = 0; round < 10 && !list; round++) {
      const boost = Math.max(1, estimate) * Math.pow(1.2, round);
      topR = topR0 * boost;
      halfH = halfH0 * boost;
      // The funnel reaches topR towards the camera, so the camera sits another topR behind the fitted box.
      const extent: MotionExtent = { radius: topR, height: halfH, camHeight: 0, camDistance: topR + fitDistance(topR, halfH, view, 2.2) };
      const placed: CardPlacement[] = Array.from({ length: n }, blank);
      const samples: Float64Array[] = [];
      const layout = probeLayout(placed, extent);
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        let done = false;
        for (let attempt = 0; attempt < 100 && !done; attempt++) {
          const rng = mulberry32(hashSeed(seed, i, TAG_VORTEX_LAYOUT, round, attempt));
          rand(rng); // the first value is the card scale, which stays the same in every attempt
          const angle = (i / Math.max(1, n)) * TAU + rng() * 0.8;
          const lane = 0.65 + 0.35 * rng();
          const phase = rng();
          const tilt = (rng() * 2 - 1) * 0.2;
          const spin = (rng() * 2 - 1) * 0.5;
          placed[i] = { x: angle, y: lane, z: phase, rx: tilt, ry: 0, rz: spin, scale: scales[i] };
          const cand = sampleMotion(layout, i);
          if (isClear(cand, radii[i], samples, radii)) {
            samples.push(cand);
            done = true;
          }
        }
        if (!done) ok = false;
      }
      if (ok) list = placed;
    }
    if (!list) {
      // Practically unreachable fallback: one card per height slot.
      list = Array.from({ length: n }, (_, i) => ({ x: (i / Math.max(1, n)) * TAU, y: 0.65, z: i / Math.max(1, n), rx: 0, ry: 0, rz: 0, scale: 1 }));
    }
    return {
      cards: list,
      extent: {
        radius: topR,
        height: halfH,
        camHeight: 0,
        camDistance: topR + fitDistance(topR, halfH, view, 2.2),
      },
    };
  }

  if (mode === 'ferris') {
    // One or more upright wheels in the XY plane; base.x/base.y hold the offset from the wheel centre.
    const scales = Array.from({ length: n }, (_, i) => rand(mulberry32(hashSeed(seed, i, TAG_FERRIS_LAYOUT))));
    let maxR = 0;
    for (let i = 0; i < n; i++) maxR = Math.max(maxR, radiusOf(i, scales[i]));
    const perWheel = Math.max(1, Math.min(FERRIS_PER_WHEEL, Math.max(1, n)));
    // Neighbouring gondolas keep a chord longer than two bounding radii, and
    // neighbouring wheels keep more than two bounding radii between their rims.
    const chord = 2 * maxR * 1.08;
    const radius = Math.max(2.6, (perWheel * chord) / TAU);
    const wheels = Math.max(1, Math.ceil(Math.max(1, n) / perWheel));
    // Wheels stack in rows for narrow formats and stand side by side for wide ones.
    const shape = frameShape(view);
    const cols = Math.max(1, Math.min(wheels, Math.round(Math.sqrt((wheels * 1.4 * shape.wide) / shape.tall))));
    const rows = Math.max(1, Math.ceil(wheels / cols));
    const pitch = 2 * radius + 2 * maxR + 0.4;
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(hashSeed(seed, i, TAG_FERRIS_LAYOUT));
      rand(rng);
      const angle = (TAU * (i % perWheel)) / perWheel + (rng() * 2 - 1) * 0.02;
      const x = radius * Math.cos(angle);
      const y = radius * Math.sin(angle);
      const rx = (rng() * 2 - 1) * 0.04;
      const ry = (rng() * 2 - 1) * 0.05;
      const rz = (rng() * 2 - 1) * 0.05;
      cards.push({ x, y, z: 0, rx, ry, rz, scale: scales[i] });
    }
    // Outer half size: wheel centres of the grid plus rim, card radius and a border.
    const reach = radius + maxR + 0.5;
    const halfW = ((cols - 1) / 2) * pitch + reach;
    const halfH = ((rows - 1) / 2) * pitch + reach;
    return {
      cards,
      extent: {
        radius: halfW,
        height: halfH,
        camHeight: 0,
        camDistance: fitDistance(halfW, halfH, view, 1.2),
        pitch,
      },
    };
  }

  if (mode === 'drift') {
    // Loose cloud around the origin, in front of the camera; base.x/y/z is the
    // home position. Each card drifts on a small slow orbit around its home
    // spot, so home positions are chosen so that the moving cards never come
    // closer than their bounding radii; the cloud grows when it is too small.
    // The cloud follows the video format: narrow formats spread it up and down.
    const shape = frameShape(view);
    const halfX0 = s.spreadX * 1.2 * shape.wide;
    const halfY0 = s.spreadY * 1.2 * shape.tall;
    const halfZ0 = Math.max(1.4, s.spacing * 0.6) * clamp(shape.wide, 0.5, 1.2);
    const scales = Array.from({ length: n }, (_, i) => rand(mulberry32(hashSeed(seed, i, TAG_DRIFT_LAYOUT))));
    const radii = scales.map((sc, i) => radiusOf(i, sc));
    const avgR = n > 0 ? radii.reduce((a, b) => a + b, 0) / n : cardHalfDiagonal((scaleLo + scaleHi) / 2, DEFAULT_CARD_ASPECT) + CARD_GAP;
    const volume0 = 8 * halfX0 * halfY0 * halfZ0;
    const estimate = Math.pow((Math.max(1, n) * sphereVolume(avgR + CLEAR_MARGIN)) / (0.24 * volume0), 1 / 3);
    let list: CardPlacement[] | null = null;
    let halfX = halfX0;
    let halfY = halfY0;
    let halfZ = halfZ0;
    for (let round = 0; round < 10 && !list; round++) {
      const boost = Math.max(1, estimate) * Math.pow(1.2, round);
      halfX = halfX0 * boost;
      halfY = halfY0 * boost;
      halfZ = halfZ0 * boost;
      const extent: MotionExtent = {
        radius: halfX + 1.4,
        height: halfY + 1.6,
        camHeight: 0,
        camDistance: fitDistance(halfX + 1.4, halfY + 1.6, view, 1.4),
      };
      const placed: CardPlacement[] = Array.from({ length: n }, blank);
      const samples: Float64Array[] = [];
      const layout = probeLayout(placed, extent);
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        let done = false;
        for (let attempt = 0; attempt < 100 && !done; attempt++) {
          const rng = mulberry32(hashSeed(seed, i, TAG_DRIFT_LAYOUT, round, attempt));
          rand(rng); // the first value is the card scale, which stays the same in every attempt
          const x = (rng() * 2 - 1) * halfX;
          const y = (rng() * 2 - 1) * halfY;
          const z = (rng() * 2 - 1) * halfZ;
          const rx = (rng() * 2 - 1) * 0.22;
          const ry = (rng() * 2 - 1) * 0.25;
          const rz = (rng() * 2 - 1) * 0.25;
          placed[i] = { x, y, z, rx, ry, rz, scale: scales[i] };
          const cand = sampleMotion(layout, i);
          if (isClear(cand, radii[i], samples, radii)) {
            samples.push(cand);
            done = true;
          }
        }
        if (!done) ok = false;
      }
      if (ok) list = placed;
    }
    if (!list) {
      // Deterministic fallback: an evenly spread sphere big enough for every card.
      const dirs = fibonacciDirections(n, seed);
      const R = Math.max(1, requiredRadius(dirs, radii, 1, CLEAR_MARGIN) * 1.1);
      halfX = R;
      halfY = R;
      halfZ = R;
      list = dirs.map((d, i) => ({ x: d.x * R, y: d.y * R, z: d.z * R, rx: 0, ry: 0, rz: 0, scale: scales[i] }));
    }
    return {
      cards: list,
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
  const scales = Array.from({ length: n }, (_, i) => rand(mulberry32(hashSeed(seed, i, TAG_CAROUSEL_LAYOUT))));
  // Every card stays on its tier; bounding radii of neighbours never overlap:
  // the chord between neighbours on a tier is longer than two bounding radii,
  // and tiers are stacked higher than the projected card height.
  let maxR = 0;
  let hrMax = 0;
  for (let i = 0; i < n; i++) {
    maxR = Math.max(maxR, radiusOf(i, scales[i]));
    const pe = projectedHalfExtents(0.5 * CARD_HEIGHT * aspectAt(i) * scales[i], 0.5 * CARD_HEIGHT * scales[i], 0.1, 0.45, 0.14);
    hrMax = Math.max(hrMax, pe.y);
  }
  const chord = 2 * maxR * 1.06 + 0.1;
  const tier = n > 0 ? 2 * hrMax * 1.06 + 0.1 : CARD_HEIGHT * 1.4;
  const ringR = Math.max(3.4, (perRow * chord) / TAU);
  for (let i = 0; i < n; i++) {
    const rng = mulberry32(hashSeed(seed, i, TAG_CAROUSEL_LAYOUT));
    rand(rng);
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const angle = (TAU * col) / perRow + (row % 2) * (Math.PI / perRow) + (rng() * 2 - 1) * 0.02;
    const r = ringR + (rng() * 2 - 1) * 0.05;
    const y = (row - (rows - 1) / 2) * tier + (rng() * 2 - 1) * 0.08;
    const rx = (rng() * 2 - 1) * 0.1;
    const rz = (rng() * 2 - 1) * 0.1;
    // Facing outward: the card normal points away from the rack axis.
    cards.push({ x: r * Math.sin(angle), y, z: r * Math.cos(angle), rx, ry: angle, rz, scale: scales[i] });
  }
  const halfHeight = (rows * tier) / 2 + 0.4;
  return {
    cards,
    extent: {
      radius: ringR,
      height: halfHeight,
      camHeight: 0,
      // The rack (ring plus the cards standing on it) must fit the chosen view.
      camDistance: Math.max(5.2, fitDistance(ringR + Math.max(maxR, CARD_HEIGHT * scaleHi * 0.9), halfHeight, view, 1.2)),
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
    // The flight height (extent.height) lies above the heap with room for the
    // largest card on both sides. The card travels sideways at this height and
    // then sinks straight down onto its place, so it never crosses a card on the heap.
    const startY = layout.extent?.height ?? pileR * 1.1 + 4;
    rng(); // keep the random stream of the other values stable
    const spin = (rng() * 2 - 1) * 2.4;
    const tiltIn = 0.9 + rng() * 0.8;
    // One after another: card i starts at (i / n) · 0.66; the flight is at most
    // the gap between two starts, so only one card is in the air at a time.
    const start = (index / n) * PILE_LAUNCH_SPAN;
    const flight = Math.min(PILE_FLIGHT_MAX, PILE_LAUNCH_SPAN / n);
    const t = (w - start) / flight;
    // After everyone has landed the heap rests briefly, then fades out.
    const fadeOut = 1 - smoothstep(0.93, 1, w);
    if (t <= 0) {
      return { x: startX, y: startY, z: startZ, rx: base.rx - tiltIn, ry: base.ry + side * 0.9, rz: base.rz + spin, opacity: 0 };
    }
    if (t >= 1) {
      return { x: base.x, y: base.y, z: base.z, rx: base.rx, ry: base.ry, rz: base.rz, opacity: fadeOut };
    }
    // Sideways at flight height during the first share of the flight, then straight down.
    const move = easeOutCubic(clamp(t / PILE_MOVE_SHARE, 0, 1));
    const sink = easeInOutCubic(clamp((t - PILE_MOVE_SHARE) / (1 - PILE_MOVE_SHARE), 0, 1));
    const x = startX + (base.x - startX) * move;
    const z = startZ + (base.z - startZ) * move;
    const y = startY + (base.y - startY) * sink;
    const rx = base.rx - tiltIn * (1 - move);
    const ry = base.ry + side * 0.9 * (1 - move);
    const rz = base.rz + spin * (1 - move);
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
    rng(); // keep the random stream of the other values stable
    rng();
    const spinDir = rng() < 0.5 ? -1 : 1;
    const spinAmp = 0.25 + 0.5 * rng();
    const spinPhase = rng();
    const burst = layout.extent?.radius ?? 3;
    const gather = layout.extent?.gather ?? 0;
    // One heartbeat per loop: gathered in the centre at u = 0 and u = 1; the
    // pull back to the centre lasts BLOOM_PULL at each end, in between the cards
    // stay fully burst out.
    // A single card has no neighbour to avoid, so it simply stays burst out.
    const d = Math.min(w, 1 - w);
    const pull = gather > 0 ? 1 - smoothstep(0, BLOOM_PULL, d) : 0;
    const r = burst - (burst - BLOOM_START_R) * pull;
    // All cards share the radius r(u) and keep fixed directions, so every
    // distance between two cards grows with r. Below the gather radius a card
    // would touch its neighbours: it fades out there and fades in while bursting out.
    const opacity = gather > 0 ? smoothstep(gather, gather * 1.04, r) : 1;
    // base.x/y/z hold the flattened unit direction from the centre.
    const x = base.x * r;
    const y = base.y * r;
    const z = base.z * r;
    // The cards twist out and back during the burst.
    const twist = Math.sin(TAU * w + spinPhase * TAU);
    const rz = base.rz + spinDir * spinAmp * twist;
    const ry = base.ry + 0.12 * twist;
    return { x, y, z, rx: base.rx, ry, rz, opacity };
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
    // The amplitudes keep the total rotation within WAVE_RX/RY/RZ_MAX (used to size the grid).
    const rx = base.rx + 0.16 * Math.cos(theta);
    const ry = base.ry + 0.1 * Math.cos(theta + 0.4);
    const rz = base.rz + 0.12 * Math.sin(theta + 0.7);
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
    // Pages are hinged at an edge like a tear-off calendar: a new page flips up
    // from the front around its bottom edge, holds upright, then flips away over
    // its top edge to the back. The outgoing page is behind the upright plane
    // (z ≤ 0) and the incoming page in front of it (z > 0), so the two pages meet
    // only at the hinge line and never cut through each other. Each card owns one
    // slot of the loop (length 1) but stays on screen 1.15 slots, so the next card
    // already flips up while the current one flips away (no empty handover frame);
    // the phase offset puts card 0 upright at u = 0 (the first frame is not blank).
    const halfH = 0.5 * CARD_HEIGHT * base.scale;
    const delta = mod(w * n - index + FLIPBOOK_START, n);
    if (delta >= FLIPBOOK_ACTIVE) {
      // Waiting behind the spot: lying flat, hidden.
      return { x: 0, y: 0, z: 0, rx: Math.PI / 2, ry: base.ry, rz: base.rz, opacity: 0 };
    }
    if (delta < FLIPBOOK_UP) {
      // 0..0.5: flip up from the front around the bottom edge (hinge at y = -halfH).
      const rx = (Math.PI / 2) * (1 - easeOutCubic(delta / FLIPBOOK_UP));
      return {
        x: 0,
        y: -halfH * (1 - Math.cos(rx)),
        z: halfH * Math.sin(rx) + FLIPBOOK_HINGE_GAP * clamp(rx / 0.3, 0, 1),
        rx,
        ry: base.ry,
        rz: base.rz,
        opacity: 1,
      };
    }
    if (delta < FLIPBOOK_OUT) {
      // 0.5..1.0: hold upright.
      return { x: 0, y: 0, z: 0, rx: 0, ry: base.ry, rz: base.rz, opacity: 1 };
    }
    // 1.0..1.15: flip away over the top edge (hinge at y = +halfH) to the back.
    const rx = (Math.PI / 2) * easeInOutCubic((delta - FLIPBOOK_OUT) / (FLIPBOOK_ACTIVE - FLIPBOOK_OUT));
    return { x: 0, y: halfH * (1 - Math.cos(rx)), z: -halfH * Math.sin(rx), rx, ry: base.ry, rz: base.rz, opacity: 1 };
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
    const pitch = layout.extent?.pitch ?? grid.pitch;
    const wheel = Math.floor(index / grid.perWheel);
    const wx = ((wheel % grid.cols) - (grid.cols - 1) / 2) * pitch;
    const wy = ((grid.rows - 1) / 2 - Math.floor(wheel / grid.cols)) * pitch;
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
