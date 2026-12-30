// SPDX-License-Identifier: MIT
/**
 * Deterministic, seedable 3D distribution of the Polaroids.
 *
 * "tunnel": cards repeat around the Z axis with period = spacing * count, so the
 * camera can fly in an endless looping tunnel.
 * "rain", "pile", "orbit", "carousel": motion modes (see motion.ts) where the
 * cards and/or the camera move over one loop.
 */
import type { LayoutMode, LayoutSettings } from '../types';
import { clamp, hashSeed, mulberry32 } from '../util/math';
import { DEFAULT_MOTION_VIEW, buildMotionCards, frameShape, isMotionMode, type MotionExtent, type MotionView } from './motion';

/** Base world height of a card with scale 1 (before aspect ratio is applied). */
export const CARD_HEIGHT = 1.7;
/** Rough card radius used for overlap damping. */
export const CARD_RADIUS = 0.95;
/** Card aspect (width / height) assumed when the real frame aspects are not known yet. */
export const DEFAULT_CARD_ASPECT = 1.5;
/** Safety gap between two cards so they never touch. */
export const CARD_GAP = 0.06;

/**
 * Radius of the circle around a card centre that contains the whole card
 * (`PlaneGeometry(CARD_HEIGHT * aspect, CARD_HEIGHT)` scaled by `scale`).
 * Two cards whose centre distance is at least the sum of these radii can
 * never intersect, whatever their rotation.
 */
export function cardHalfDiagonal(scale: number, aspect: number): number {
  return 0.5 * CARD_HEIGHT * scale * Math.sqrt(1 + aspect * aspect);
}
/** Maximum lateral crossing of the camera path relative to the corridor radius. */
export const MAX_SWAY_X = 0.38;
export const MAX_SWAY_Y = 0.34;

export interface CardPlacement {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
}

export interface LayoutResult {
  mode: LayoutMode;
  cards: CardPlacement[];
  /** Z period of the endless tunnel (null in the motion modes). */
  period: number | null;
  spacing: number;
  spreadX: number;
  spreadY: number;
  /** Elliptical clearance around the camera axis (no card centre inside). */
  clearanceX: number;
  clearanceY: number;
  /** Seed of the layout (the motion modes derive their card phases from it). */
  seed: number;
  /** Card aspect (width / height) per card, when the caller passed the frame aspects. */
  aspects?: number[];
  /** Geometry of the motion modes (undefined for the tunnel). */
  extent?: MotionExtent;
}

const DAMPING_ITERATIONS = 16;

/** Card z position for index i in the tunnel. */
export function cardZ(index: number, spacing: number): number {
  return -spacing * (index + 0.5);
}

/**
 * Builds the card layout. `aspects` gives the card aspect (width / height) of
 * every photo; it is optional and defaults to DEFAULT_CARD_ASPECT. The layout
 * uses it to keep cards from intersecting each other.
 */
export function computeLayout(
  count: number,
  s: LayoutSettings,
  view: MotionView = DEFAULT_MOTION_VIEW,
  aspects?: readonly number[],
): LayoutResult {
  const n = Math.max(0, Math.floor(count));
  const spacing = Math.max(0.5, s.spacing);
  // Corridor cross-section follows the video format: narrow formats spread the
  // cards up and down (tall, narrow corridor) instead of sideways.
  const shape = frameShape(view);
  const spreadX = Math.max(0.2, s.spreadX) * shape.wide;
  const spreadY = Math.max(0.2, s.spreadY) * shape.tall;
  const scaleLo = Math.min(s.scaleMin, s.scaleMax);
  const scaleHi = Math.max(s.scaleMin, s.scaleMax);
  const period = s.mode === 'tunnel' ? spacing * n : null;
  const aspectList: number[] | undefined = aspects
    ? Array.from({ length: n }, (_, i) => clamp(aspects[i] ?? DEFAULT_CARD_ASPECT, 0.2, 5))
    : undefined;
  const aspectAt = (i: number): number => aspectList?.[i] ?? DEFAULT_CARD_ASPECT;
  /** Bounding circle radius of card i including the safety gap. */
  const cardR = (i: number): number => cardHalfDiagonal(scaleHi, aspectAt(i)) + CARD_GAP;

  // The camera can sway by up to MAX_SWAY_* of the corridor at any time, and the
  // card has to clear its own footprint, so keep the centre outside this ellipse.
  const swayX = spreadX * MAX_SWAY_X;
  const swayY = spreadY * MAX_SWAY_Y;
  const clearanceX = Math.max(...Array.from({ length: Math.max(1, n) }, (_, i) => cardR(i))) + 0.35 + swayX;
  const clearanceY = Math.max(...Array.from({ length: Math.max(1, n) }, (_, i) => cardR(i))) * 0.92 + 0.3 + swayY;

  const tiltRad = (clamp(s.tilt, 0, 89) * Math.PI) / 180;
  const cards: CardPlacement[] = [];
  const seed = s.seed >>> 0;

  if (isMotionMode(s.mode)) {
    const built = buildMotionCards(s.mode, n, s, seed, scaleLo, scaleHi, view, aspectList);
    return {
      mode: s.mode,
      cards: built.cards,
      period: null,
      spacing,
      spreadX,
      spreadY,
      clearanceX,
      clearanceY,
      seed,
      aspects: aspectList,
      extent: built.extent,
    };
  }

  for (let i = 0; i < n; i++) {
    // Independent random stream per card: changing the photo count keeps the
    // placement of existing indices stable, and the same seed always gives
    // the same layout.
    const rng = mulberry32(hashSeed(seed, i, 0x51ed270b));
    const scale = scaleLo + (scaleHi - scaleLo) * rng();
    const angle = rng() * Math.PI * 2;
    const rx = spreadX * (0.55 + 0.45 * rng());
    const ry = spreadY * (0.55 + 0.45 * rng());
    const x = Math.cos(angle) * rx;
    const y = Math.sin(angle) * ry;
    const rxRot = (rng() * 2 - 1) * tiltRad * 0.45;
    const ryRot = (rng() * 2 - 1) * tiltRad;
    const rzRot = (rng() * 2 - 1) * tiltRad;
    cards.push({ x, y, z: cardZ(i, spacing), rx: rxRot, ry: ryRot, rz: rzRot, scale });
  }

  // Bounding circle radius per card (includes the safety gap).
  const radii = cards.map((c, i) => cardHalfDiagonal(c.scale, aspectAt(i)) + CARD_GAP);
  const wrap = period !== null;

  for (let iter = 0; iter < DAMPING_ITERATIONS; iter++) {
    let moved = false;

    // 1) Keep cards apart in the corridor's XY plane. A card's depth extent is
    //    at most its half diagonal (bounding circle radius). Two cards whose Z
    //    distance is smaller than the sum of their radii are therefore pushed
    //    until their XY bounding circles are disjoint: the cards cannot intersect.
    for (let i = 0; i < n; i++) {
      const a = cards[i];
      for (let j = i + 1; j < n; j++) {
        const b = cards[j];
        let dz = Math.abs(a.z - b.z);
        if (wrap && period) dz = Math.min(dz, period - dz);
        const minDist = radii[i] + radii[j];
        if (dz >= minDist) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        if (d < 1e-4) {
          const ang = mulberry32(hashSeed(seed, i, j, iter, 0xd1ce))() * Math.PI * 2;
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          d = 1;
        }
        const push = ((minDist - d) * 0.5) / d;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
        moved = true;
      }
    }

    // 2) Keep the camera axis free.
    for (const c of cards) {
      const m = Math.hypot(c.x / clearanceX, c.y / clearanceY);
      if (m < 1) {
        const f = m < 1e-6 ? 1 : 1 / m;
        c.x *= f;
        c.y *= f;
        moved = true;
      }
    }

    if (!moved) break;
  }

  return {
    mode: s.mode,
    cards,
    period,
    spacing,
    spreadX,
    spreadY,
    clearanceX,
    clearanceY,
    seed,
    aspects: aspectList,
  };
}

/**
 * Minimum XY distance two cards at the given Z distance must keep. Cards closer
 * in Z than the sum of their bounding circle radii (half diagonals) must have
 * disjoint XY bounding circles, otherwise they could intersect.
 */
export function requiredOverlapDistance(
  a: CardPlacement,
  b: CardPlacement,
  period: number | null,
  aspectA: number = DEFAULT_CARD_ASPECT,
  aspectB: number = DEFAULT_CARD_ASPECT,
): number {
  let dz = Math.abs(a.z - b.z);
  if (period !== null) dz = Math.min(dz, Math.abs(period - dz));
  const ra = cardHalfDiagonal(a.scale, aspectA) + CARD_GAP;
  const rb = cardHalfDiagonal(b.scale, aspectB) + CARD_GAP;
  return dz < ra + rb ? ra + rb : 0;
}
