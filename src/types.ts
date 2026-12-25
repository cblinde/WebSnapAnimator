// SPDX-License-Identifier: MIT
/** Shared types, defaults and limits of the application state. */

export type CaptionMode = 'none' | 'index' | 'filename';
export type LayoutMode =
  | 'shot'
  | 'tunnel'
  | 'rain'
  | 'pile'
  | 'orbit'
  | 'carousel'
  | 'bloom'
  | 'wave'
  | 'warp'
  | 'flipbook'
  | 'vortex'
  | 'ferris'
  | 'drift';
export type ResolutionId = 'hd' | 'fhd' | '4k';
export type ExportProfileId =
  | 'auto'
  | 'webm-vp9'
  | 'webm-vp8'
  | 'webm-av1'
  | 'mp4-avc'
  | 'mp4-av1'
  | 'mediarecorder';
export type AlphaMode = 'auto' | 'opaque';
/** What the back of a card shows when it turns away (Orbit, Carousel, Bloom, tilted cards). */
export type CardBack = 'hidden' | 'white' | 'same' | 'other';
/** Video and preview shape. */
export type VideoAspect = 'landscape' | 'portrait' | 'square';

export interface FrameSettings {
  /** Polaroid frame on/off. When off, the photo is shown as a plain card. */
  enabled: boolean;
  /** Border thickness multiplier (0.3 = thin, 2.5 = wide). */
  border: number;
  /** Paper colour as #rrggbb. */
  paperColor: string;
  /** Caption below the photo. */
  caption: CaptionMode;
  /** Gloss intensity 0..1 (also lowers the material roughness). */
  gloss: number;
  /** Back side of the card: hidden (front only), white paper, same photo or another photo. */
  back: CardBack;
}

export interface LayoutSettings {
  seed: number;
  mode: LayoutMode;
  spreadX: number;
  spreadY: number;
  spacing: number;
  tilt: number;
  scaleMin: number;
  scaleMax: number;
}

export interface CameraSettings {
  /** Base flight duration in seconds at speed 1. The real video length is duration / speed. */
  duration: number;
  /** Speed factor 0.25..8: the camera (or the loop of a motion mode) runs this much faster. */
  speed: number;
  fov: number;
  sway: number;
  roll: number;
  fade: boolean;
  fadeStrength: number;
  lookAhead: number;
}

export interface BackdropSettings {
  parallax: number;
}

export interface RenderSettings {
  toneMapping: boolean;
  exposure: number;
}

export interface ExportSettings {
  resolution: ResolutionId;
  /** Shape of the video and of the preview: landscape 16:9, portrait 9:16 or square 1:1. */
  aspect: VideoAspect;
  fps: 24 | 30 | 60;
  profile: ExportProfileId;
  alphaMode: AlphaMode;
  /** Opaque replacement colour when no background image is set and alpha is not wanted/possible. */
  matteColor: string;
}

export interface Settings {
  frame: FrameSettings;
  layout: LayoutSettings;
  camera: CameraSettings;
  backdrop: BackdropSettings;
  render: RenderSettings;
  export: ExportSettings;
}

export interface PhotoItem {
  id: string;
  name: string;
  bitmap: ImageBitmap;
  width: number;
  height: number;
  /** Small JPEG data URL for the photo list in the panel. */
  thumb: string;
}

export const RESOLUTIONS: Record<ResolutionId, { width: number; height: number; label: string }> = {
  hd: { width: 1280, height: 720, label: 'HD · 1280×720' },
  fhd: { width: 1920, height: 1080, label: 'Full HD · 1920×1080' },
  '4k': { width: 3840, height: 2160, label: '4K · 3840×2160' },
};

/** Width / height of each video aspect. */
export const ASPECT_RATIOS: Record<VideoAspect, number> = {
  landscape: 16 / 9,
  portrait: 9 / 16,
  square: 1,
};

const RESOLUTION_PREFIX: Record<ResolutionId, string> = { hd: 'HD', fhd: 'Full HD', '4k': '4K' };

/** Pixel size and label of a resolution in the chosen video aspect (landscape = 16:9 base). */
export function resolutionSize(
  id: ResolutionId,
  aspect: VideoAspect = 'landscape',
): { width: number; height: number; label: string } {
  const base = RESOLUTIONS[id];
  let width = base.width;
  let height = base.height;
  if (aspect === 'portrait') {
    width = base.height;
    height = base.width;
  } else if (aspect === 'square') {
    width = base.height;
    height = base.height;
  }
  return { width, height, label: `${RESOLUTION_PREFIX[id]} · ${width}×${height}` };
}

/** Modes that repeat over one loop (one flight duration). Only "shot" is finite. */
export function isLoopingMode(mode: LayoutMode): boolean {
  return mode !== 'shot';
}

export const MAX_PHOTOS = 400;

export const DEFAULT_SETTINGS: Settings = {
  frame: {
    enabled: true,
    border: 1.0,
    paperColor: '#f6f3ec',
    caption: 'index',
    gloss: 0.35,
    back: 'hidden',
  },
  layout: {
    seed: 4711,
    mode: 'tunnel',
    spreadX: 3.2,
    spreadY: 2.1,
    spacing: 3.4,
    tilt: 14,
    scaleMin: 0.72,
    scaleMax: 1.08,
  },
  camera: {
    duration: 14,
    speed: 1,
    fov: 50,
    sway: 0.6,
    roll: 4,
    fade: true,
    fadeStrength: 0.5,
    lookAhead: 4.5,
  },
  backdrop: {
    parallax: 0.5,
  },
  render: {
    toneMapping: true,
    exposure: 1.0,
  },
  export: {
    resolution: 'fhd',
    aspect: 'landscape',
    fps: 30,
    profile: 'auto',
    alphaMode: 'auto',
    matteColor: '#101014',
  },
};

/**
 * Real flight (and video) length in seconds: the base duration divided by the
 * speed factor. The path itself never changes, only how fast it is flown.
 */
export function flightDuration(camera: { duration: number; speed: number }): number {
  const speed = Number.isFinite(camera.speed) && camera.speed > 0 ? camera.speed : 1;
  return Math.max(0.1, camera.duration / speed);
}

/** Camera travel units per second for a layout at the given base duration and speed factor. */
export function travelSpeed(
  layout: { mode: LayoutMode; period: number | null; travel: number },
  duration: number,
  speed = 1,
): number {
  const distance = layout.mode === 'tunnel' ? (layout.period ?? 0) : layout.travel;
  return distance / flightDuration({ duration, speed });
}
