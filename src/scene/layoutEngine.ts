// SPDX-License-Identifier: MIT
/**
 * Deterministic, seedable 3D distribution of the Polaroids.
 *
 * "tunnel": cards repeat around the Z axis with period = spacing * count, so the
 * camera can fly in an endless looping tunnel.
 * "shot":   one finite corridor, the camera flies through it once.
 * "rain", "pile", "orbit", "carousel": motion modes (see motion.ts) where the
 * cards and/or the camera move over one loop.
 */
import type { LayoutMode, LayoutSettings } from '../types';
import { clamp, hashSeed, mulberry32 } from '../util/math';
import { DEFAULT_MOTION_VIEW, buildMotionCards, isMotionMode, type MotionExtent, type MotionView } from './motion';

/** Base world height of a card with scale 1 (before aspect ratio is applied). */
export const CARD_HEIGHT = 1.7;
/** Rough card radius used for overlap damping. */
export const CARD_RADIUS = 0.95;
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
  /** Z period of the endless tunnel (null for "shot"). */
  period: number | null;
  /** Camera travel distance of a finite shot. */
  travel: number;
  spacing: number;
  spreadX: number;
  spreadY: number;
  /** Elliptical clearance around the camera axis (no card centre inside). */
  clearanceX: number;
  clearanceY: number;
  /** Seed of the layout (the motion modes derive their card phases from it). */
  seed: number;
  /** Geometry of the motion modes (undefined for tunnel/shot). */
  extent?: MotionExtent;
}

const DAMPING_ITERATIONS = 16;

/** Card z position for index i (same formula for both modes). */
export function cardZ(index: number, spacing: number): number {
  return -spacing * (index + 0.5);
}

export function computeLayout(count: number, s: LayoutSettings, view: MotionView = DEFAULT_MOTION_VIEW): LayoutResult {
  const n = Math.max(0, Math.floor(count));
  const spacing = Math.max(0.5, s.spacing);
  const spreadX = Math.max(0.2, s.spreadX);
  const spreadY = Math.max(0.2, s.spreadY);
  const scaleLo = Math.min(s.scaleMin, s.scaleMax);
  const scaleHi = Math.max(s.scaleMin, s.scaleMax);
  const period = s.mode === 'tunnel' ? spacing * n : null;

  // The camera can sway by up to MAX_SWAY_* of the corridor at any time, and the
  // card has to clear its own half width, so keep the centre outside this ellipse.
  const swayX = spreadX * MAX_SWAY_X;
  const swayY = spreadY * MAX_SWAY_Y;
  const clearanceX = CARD_RADIUS * 1.1 * scaleHi + 0.35 + swayX;
  const clearanceY = CARD_RADIUS * 0.92 * scaleHi + 0.3 + swayY;

  const tiltRad = (clamp(s.tilt, 0, 89) * Math.PI) / 180;
  const cards: CardPlacement[] = [];
  const seed = s.seed >>> 0;

  if (isMotionMode(s.mode)) {
    const built = buildMotionCards(s.mode, n, s, seed, scaleLo, scaleHi, view);
    return {
      mode: s.mode,
      cards: built.cards,
      period: null,
      travel: 0,
      spacing,
      spreadX,
      spreadY,
      clearanceX,
      clearanceY,
      seed,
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

  const radius = (c: CardPlacement): number => CARD_RADIUS * c.scale;
  const wrap = period !== null;

  for (let iter = 0; iter < DAMPING_ITERATIONS; iter++) {
    let moved = false;

    // 1) Overlap damping in screen space (approximated in the corridor's XY plane).
    for (let i = 0; i < n; i++) {
      const a = cards[i];
      for (let j = i + 1; j < n; j++) {
        const b = cards[j];
        let dz = Math.abs(a.z - b.z);
        if (wrap && period) dz = Math.min(dz, period - dz);
        if (dz >= spacing * 1.05) continue;
        // Cards further apart in Z may overlap more before it looks cluttered.
        const minDist = (0.8 + 0.45 * (dz / spacing)) * (radius(a) + radius(b));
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
    travel: spacing * (n + 2),
    spacing,
    spreadX,
    spreadY,
    clearanceX,
    clearanceY,
    seed,
  };
}

/** Minimum XY distance two cards at the given Z distance should keep. */
export function requiredOverlapDistance(
  a: CardPlacement,
  b: CardPlacement,
  spacing: number,
  period: number | null,
): number {
  let dz = Math.abs(a.z - b.z);
  if (period !== null) dz = Math.min(dz, Math.abs(period - dz));
  if (dz >= spacing * 1.05) return 0;
  return (0.8 + 0.45 * (dz / spacing)) * (CARD_RADIUS * a.scale + CARD_RADIUS * b.scale);
}
