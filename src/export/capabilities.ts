// SPDX-License-Identifier: MIT
/**
 * Export profiles, browser capability detection and the export plan.
 *
 * Primary engine: WebCodecs (VideoEncoder) + mediabunny muxer with deterministic
 * frame stepping. For VP8/VP9 in WebM, mediabunny encodes the alpha channel as
 * a second video stream and muxes it as WebM "BlockAdditional" alpha data.
 * Fallback engine: MediaRecorder (real-time, no deterministic stepping). It is
 * always treated as opaque: its alpha output depends on the browser and cannot
 * be guaranteed, so the plan uses the matte colour instead of claiming alpha.
 *
 * This module also owns all export wording (summaries, hint, warnings), so the
 * UI only renders what the plan says.
 */
import { Quality, canEncodeVideo, type VideoCodec } from 'mediabunny';
import type { ExportProfileId, ExportSettings, ResolutionId, Settings, VideoAspect } from '../types';
import { flightDuration, resolutionSize } from '../types';
import { clamp } from '../util/math';
import { formatSeconds } from '../util/async';

export type ProfileId = Exclude<ExportProfileId, 'auto'>;
export type ExportCodec = 'vp9' | 'vp8' | 'av1' | 'avc';

export interface ExportProfileCapability {
  id: ProfileId;
  label: string;
  shortLabel: string;
  container: 'webm' | 'mp4';
  codec: ExportCodec;
  extension: 'webm' | 'mp4';
  mime: string;
  engine: 'webcodecs' | 'mediarecorder';
  /** Whether the codec/container combination can carry an alpha channel. */
  supportsAlpha: boolean;
  /** Whether this browser can actually produce alpha with this profile. */
  alphaCapable: boolean;
  supported: boolean;
  reason: string | null;
}

export interface ExportCapabilities {
  webcodecs: boolean;
  profiles: ExportProfileCapability[];
  recorderMime: string | null;
  checkedAt: { width: number; height: number; fps: number };
}

export type HintLevel = 'neutral' | 'info' | 'warn' | 'error';

export interface ExportPlan {
  profile: ExportProfileCapability;
  resolution: ResolutionId;
  width: number;
  height: number;
  fps: number;
  frames: number;
  duration: number;
  bitrate: number;
  /** Rough expected file size in bytes (bitrate × duration / 8), shown before export. */
  estimatedBytes: number;
  /** True when the exported file has a real alpha channel. */
  transparent: boolean;
  /** Opaque replacement colour when no background image is used and alpha is off. */
  matteColor: string | null;
  /** Short one-line summary for the control panel. */
  quickSummary: string;
  /** Full one-line summary for the export dialog. */
  summary: string;
  /** Main explanation in the dialog (alpha status, fallback or blocking reason). */
  hint: string;
  hintLevel: HintLevel;
  /** Additional warnings, rendered as a list below the hint. */
  warnings: string[];
  /** Non-null when the export cannot start (explicit profile unsupported). */
  blockingReason: string | null;
}

interface ProfileDefinition {
  id: ProfileId;
  label: string;
  shortLabel: string;
  container: 'webm' | 'mp4';
  codec: ExportCodec;
  extension: 'webm' | 'mp4';
  mime: string;
  engine: 'webcodecs' | 'mediarecorder';
  supportsAlpha: boolean;
}

export const PROFILE_DEFINITIONS: ProfileDefinition[] = [
  {
    id: 'webm-vp9',
    label: 'WebM · VP9 (alpha possible)',
    shortLabel: 'WebM VP9',
    container: 'webm',
    codec: 'vp9',
    extension: 'webm',
    mime: 'video/webm',
    engine: 'webcodecs',
    supportsAlpha: true,
  },
  {
    id: 'webm-vp8',
    label: 'WebM · VP8 (alpha possible)',
    shortLabel: 'WebM VP8',
    container: 'webm',
    codec: 'vp8',
    extension: 'webm',
    mime: 'video/webm',
    engine: 'webcodecs',
    supportsAlpha: true,
  },
  {
    id: 'webm-av1',
    label: 'WebM · AV1 (no alpha)',
    shortLabel: 'WebM AV1',
    container: 'webm',
    codec: 'av1',
    extension: 'webm',
    mime: 'video/webm',
    engine: 'webcodecs',
    supportsAlpha: false,
  },
  {
    id: 'mp4-avc',
    label: 'MP4 · H.264 / AVC (no alpha)',
    shortLabel: 'MP4 H.264',
    container: 'mp4',
    codec: 'avc',
    extension: 'mp4',
    mime: 'video/mp4',
    engine: 'webcodecs',
    supportsAlpha: false,
  },
  {
    id: 'mp4-av1',
    label: 'MP4 · AV1 (no alpha)',
    shortLabel: 'MP4 AV1',
    container: 'mp4',
    codec: 'av1',
    extension: 'mp4',
    mime: 'video/mp4',
    engine: 'webcodecs',
    supportsAlpha: false,
  },
  {
    id: 'mediarecorder',
    label: 'MediaRecorder · real-time fallback (WebM, no alpha guarantee)',
    shortLabel: 'MediaRecorder',
    container: 'webm',
    codec: 'vp9',
    extension: 'webm',
    mime: 'video/webm',
    engine: 'mediarecorder',
    supportsAlpha: false,
  },
];

export function bitrateFor(width: number, height: number, fps: number, codec: ExportCodec): number {
  const base = clamp(width * height * fps * 0.16, 4_000_000, 80_000_000);
  const factor = codec === 'avc' ? 1.25 : codec === 'av1' ? 0.7 : 1.0;
  return Math.round((base * factor) / 1000) * 1000;
}

const MEDIARECORDER_MIMES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4;codecs=avc1',
  'video/mp4',
];

function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return null;
  for (const mime of MEDIARECORDER_MIMES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore
    }
  }
  return null;
}

function recorderCodec(mime: string | null): ExportCodec {
  if (!mime) return 'vp9';
  if (mime.includes('vp8')) return 'vp8';
  if (mime.includes('vp9')) return 'vp9';
  if (mime.startsWith('video/mp4')) return 'avc';
  return 'vp9';
}

const capabilityCache = new Map<string, ExportCapabilities>();

/** Detects which export profiles the current browser supports at the given size/fps. */
export async function detectCapabilities(
  resolution: ResolutionId,
  fps: number,
  force = false,
  aspect: VideoAspect = 'landscape',
): Promise<ExportCapabilities> {
  const { width, height } = resolutionSize(resolution, aspect);
  const key = `${resolution}|${aspect}|${fps}`;
  const cached = capabilityCache.get(key);
  if (cached && !force) return cached;

  const webcodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  const recorderMime = pickRecorderMime();
  const profiles: ExportProfileCapability[] = [];

  for (const def of PROFILE_DEFINITIONS) {
    const base = {
      id: def.id,
      label: def.label,
      shortLabel: def.shortLabel,
      container: def.container,
      codec: def.codec,
      extension: def.extension,
      mime: def.mime,
      engine: def.engine,
      supportsAlpha: def.supportsAlpha,
    };
    if (def.engine === 'mediarecorder') {
      const codec = recorderCodec(recorderMime);
      profiles.push({
        ...base,
        codec,
        // Never advertised as alpha-capable: MediaRecorder alpha depends on the
        // browser and is not guaranteed, so plans render on the matte colour.
        alphaCapable: false,
        mime: recorderMime ?? 'video/webm',
        extension: recorderMime?.startsWith('video/mp4') ? 'mp4' : 'webm',
        container: recorderMime?.startsWith('video/mp4') ? 'mp4' : 'webm',
        supported: recorderMime !== null,
        reason: recorderMime ? `Real-time capture via ${recorderMime}` : 'MediaRecorder not available',
      });
      continue;
    }

    let supported = false;
    let reason: string | null = null;
    if (!webcodecs) {
      reason = 'WebCodecs (VideoEncoder) not available';
    } else {
      try {
        supported = await canEncodeVideo(def.codec as VideoCodec, {
          width,
          height,
          frameRate: fps,
          quality: new Quality({ bitrate: bitrateFor(width, height, fps, def.codec) }),
          alpha: def.supportsAlpha ? 'keep' : 'discard',
        });
        if (!supported) reason = `Encoder for ${def.shortLabel} at ${width}×${height} not available`;
      } catch (err) {
        reason = err instanceof Error ? err.message : 'Encoder check failed';
      }
    }
    profiles.push({
      ...base,
      alphaCapable: supported && def.supportsAlpha,
      supported,
      reason,
    });
  }

  const caps: ExportCapabilities = {
    webcodecs,
    profiles,
    recorderMime,
    checkedAt: { width, height, fps },
  };
  capabilityCache.set(key, caps);
  return caps;
}

export function getProfile(caps: ExportCapabilities, id: ProfileId): ExportProfileCapability {
  const p = caps.profiles.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown export profile: ${id}`);
  return p;
}

export function autoProfileOrder(wantsAlpha: boolean): ProfileId[] {
  if (wantsAlpha) return ['webm-vp9', 'webm-vp8', 'mp4-avc', 'webm-av1', 'mp4-av1', 'mediarecorder'];
  return ['mp4-avc', 'webm-vp9', 'webm-vp8', 'mp4-av1', 'webm-av1', 'mediarecorder'];
}

/** Builds the concrete export plan: profile, size, alpha/matte decision, warnings. */
export function resolveExportPlan(
  exportSettings: ExportSettings,
  caps: ExportCapabilities,
  hasBackground: boolean,
  duration: number,
): ExportPlan {
  const { width, height } = resolutionSize(exportSettings.resolution, exportSettings.aspect ?? 'landscape');
  const fps = exportSettings.fps;
  const frames = Math.max(1, Math.round(duration * fps));
  const warnings: string[] = [];
  const wantsAlpha = !hasBackground && exportSettings.alphaMode === 'auto';
  let blockingReason: string | null = null;
  let profile: ExportProfileCapability | undefined;

  if (exportSettings.profile === 'auto') {
    const order = autoProfileOrder(wantsAlpha);
    if (wantsAlpha) {
      profile = order
        .map((id) => getProfile(caps, id))
        .find((p) => p.supported && p.alphaCapable);
    }
    if (!profile) {
      profile = order
        .map((id) => getProfile(caps, id))
        .find((p) => p.supported);
    }
    if (!profile) {
      // Nothing is supported: show the problem on the primary WebCodecs profile.
      profile = getProfile(caps, 'webm-vp9');
      blockingReason = 'This browser supports neither WebCodecs nor MediaRecorder for video export.';
    }
  } else {
    profile = getProfile(caps, exportSettings.profile);
    if (!profile.supported) {
      blockingReason = `Profile “${profile.label}” is not supported by this browser.${profile.reason ? ` (${profile.reason})` : ''}`;
    }
  }

  let transparent = false;
  let matteColor: string | null = null;
  if (hasBackground) {
    transparent = false;
    matteColor = null;
  } else if (!wantsAlpha) {
    matteColor = exportSettings.matteColor;
  } else if (profile.alphaCapable) {
    transparent = true;
  } else {
    matteColor = exportSettings.matteColor;
  }

  // The hint tells the main story (alpha status or blocking reason). Warnings
  // below it only list extra caveats.
  let hint: string;
  let hintLevel: HintLevel;
  if (blockingReason) {
    hint = blockingReason;
    hintLevel = 'error';
  } else if (hasBackground) {
    hint = 'Background image active: the export is opaque. Remove the background image to get transparency.';
    hintLevel = 'info';
  } else if (!wantsAlpha) {
    hint = `Opaque export selected: the video gets the replacement background ${matteColor}.`;
    hintLevel = 'info';
  } else if (transparent) {
    hint = `Transparency on: ${profile.label} writes real alpha (color + alpha channel). Ideal for overlays in video editors.`;
    hintLevel = 'neutral';
  } else {
    hint = `No alpha with “${profile.shortLabel}” in this browser. Instead of silently rendering black, the video is rendered with the replacement background ${matteColor}. For transparency choose “WebM · VP9” (or Automatic).`;
    hintLevel = 'warn';
  }

  if (profile.engine === 'mediarecorder') {
    warnings.push(
      'MediaRecorder is the fallback: the export runs in real time (≈ video length) and frames may be dropped at 4K. The tab must stay visible.',
    );
    warnings.push(
      'MediaRecorder does not guarantee an alpha channel here: the video is rendered with the replacement background. For real alpha use “WebM · VP9” with WebCodecs.',
    );
  }

  const bitrate = bitrateFor(width, height, fps, profile.codec);
  // Rough estimate only: the bitrate is a quality target for the encoder, the real
  // file size depends on the content (and on alpha, which adds a second encoder).
  const estimatedBytes = Math.round((bitrate * duration) / 8);
  const sizeMb = (estimatedBytes / (1024 * 1024)).toFixed(2);
  const alphaText = transparent
    ? 'with alpha channel'
    : matteColor
      ? `opaque, replacement background ${matteColor}`
      : 'opaque (background image)';
  const summary = `${width}×${height} · ${fps} fps · ${frames} frames (${formatSeconds(duration)}) · ${profile.label} · ${alphaText} · bitrate ≈ ${(bitrate / 1_000_000).toFixed(1)} Mbit/s · file size ≈ ${sizeMb} MB (estimated)`;
  const quickSummary = `${width}×${height} · ${fps} fps · ${profile.shortLabel} · ${transparent ? 'with alpha' : 'opaque'} · ${frames} frames · ≈ ${sizeMb} MB`;

  return {
    profile,
    resolution: exportSettings.resolution,
    width,
    height,
    fps,
    frames,
    duration,
    bitrate,
    estimatedBytes,
    transparent,
    matteColor,
    quickSummary,
    summary,
    hint,
    hintLevel,
    warnings,
    blockingReason,
  };
}

/** Convenience wrapper used by the UI. */
export function planForSettings(settings: Settings, caps: ExportCapabilities, hasBackground: boolean): ExportPlan {
  return resolveExportPlan(settings.export, caps, hasBackground, flightDuration(settings.camera));
}

export function exportFilename(plan: ExportPlan): string {
  return `polaroid-flythrough_${plan.width}x${plan.height}_${plan.fps}fps_${plan.profile.id}${plan.transparent ? '_alpha' : ''}.${plan.profile.extension}`;
}
