// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import {
  PROFILE_DEFINITIONS,
  bitrateFor,
  exportFilename,
  getProfile,
  planForSettings,
  resolveExportPlan,
  type ExportCapabilities,
  type ProfileId,
} from '../../src/export/capabilities';
import { DEFAULT_SETTINGS, resolutionSize, type ExportSettings } from '../../src/types';

// Plans for the "Automatic" option; the app default is MP4 H.264 (see below).
const exportSettings: ExportSettings = { ...DEFAULT_SETTINGS.export, profile: 'auto' };

interface CapOverrides {
  supported?: ProfileId[];
  alphaCapable?: ProfileId[];
}

function makeCaps(over: CapOverrides = {}): ExportCapabilities {
  const supported = new Set<ProfileId>(
    over.supported ?? ['webm-vp9', 'webm-vp8', 'webm-av1', 'mp4-avc', 'mp4-av1', 'mediarecorder'],
  );
  const alphaCapable = new Set<ProfileId>(over.alphaCapable ?? ['webm-vp9', 'webm-vp8']);
  return {
    webcodecs: true,
    checkedAt: { width: 1920, height: 1080, fps: 30 },
    profiles: PROFILE_DEFINITIONS.map((d) => ({
      ...d,
      supported: supported.has(d.id),
      alphaCapable: supported.has(d.id) && alphaCapable.has(d.id),
      reason: supported.has(d.id) ? null : 'not supported (test)',
    })),
  };
}

describe('export plan resolution', () => {
  it('auto + no background + alpha auto → WebM VP9 with real alpha', () => {
    const plan = resolveExportPlan({ ...exportSettings, resolution: 'fhd', fps: 30 }, makeCaps(), false, 14);
    expect(plan.profile.id).toBe('webm-vp9');
    expect(plan.transparent).toBe(true);
    expect(plan.matteColor).toBeNull();
    expect(plan.width).toBe(1920);
    expect(plan.height).toBe(1080);
    expect(plan.frames).toBe(420);
    expect(plan.blockingReason).toBeNull();
    expect(plan.warnings).toEqual([]);
    expect(plan.hintLevel).toBe('neutral');
    expect(plan.hint).toContain('Transparency on');
    expect(plan.summary).toContain('with alpha channel');
    expect(plan.summary).toContain('WebM · VP9');
    expect(plan.quickSummary).toContain('with alpha');
    expect(exportFilename(plan)).toBe('web-snap-animator_1920x1080_30fps_webm-vp9_alpha.webm');
  });

  it('4K and HD resolutions produce the right sizes and frame counts', () => {
    const caps = makeCaps();
    const hd = resolveExportPlan({ ...exportSettings, resolution: 'hd', fps: 24 }, caps, false, 5);
    expect([hd.width, hd.height, hd.frames]).toEqual([1280, 720, 120]);
    const uhd = resolveExportPlan({ ...exportSettings, resolution: '4k', fps: 60 }, caps, false, 3);
    expect([uhd.width, uhd.height, uhd.frames]).toEqual([3840, 2160, 180]);
    expect(uhd.bitrate).toBeGreaterThan(hd.bitrate);
  });

  it('background image → opaque, no matte colour, auto prefers MP4 H.264', () => {
    const plan = resolveExportPlan({ ...exportSettings }, makeCaps(), true, 10);
    expect(plan.profile.id).toBe('mp4-avc');
    expect(plan.transparent).toBe(false);
    expect(plan.matteColor).toBeNull();
    expect(plan.warnings).toEqual([]);
    expect(plan.hintLevel).toBe('info');
    expect(plan.hint).toContain('Background image active');
    expect(plan.summary).toContain('opaque (background image)');
  });

  it('alpha mode "opaque" uses the matte colour and no alpha channel', () => {
    const plan = resolveExportPlan({ ...exportSettings, alphaMode: 'opaque', matteColor: '#112233' }, makeCaps(), false, 10);
    expect(plan.profile.id).toBe('mp4-avc');
    expect(plan.transparent).toBe(false);
    expect(plan.matteColor).toBe('#112233');
    expect(plan.warnings).toEqual([]);
  });

  it('alpha mode "opaque" with an alpha-capable profile explains the matte background', () => {
    const plan = resolveExportPlan(
      { ...exportSettings, alphaMode: 'opaque', profile: 'webm-vp9', matteColor: '#445566' },
      makeCaps(),
      false,
      10,
    );
    expect(plan.transparent).toBe(false);
    expect(plan.matteColor).toBe('#445566');
    expect(plan.hintLevel).toBe('info');
    expect(plan.hint).toMatch(/Opaque export/);
    expect(plan.summary).toContain('replacement background #445566');
  });

  it('explicit non-alpha profile without background → matte colour + clear warning (never silent black)', () => {
    const plan = resolveExportPlan({ ...exportSettings, profile: 'mp4-avc', matteColor: '#101014' }, makeCaps(), false, 10);
    expect(plan.profile.id).toBe('mp4-avc');
    expect(plan.transparent).toBe(false);
    expect(plan.matteColor).toBe('#101014');
    expect(plan.hintLevel).toBe('warn');
    expect(plan.hint).toMatch(/no alpha/i);
    expect(plan.hint).toContain('#101014');
    expect(plan.blockingReason).toBeNull();
    expect(exportFilename(plan)).not.toContain('_alpha');
  });

  it('auto falls back to the matte colour with a warning when no browser profile can do alpha', () => {
    const caps = makeCaps({ alphaCapable: [] });
    const plan = resolveExportPlan({ ...exportSettings, matteColor: '#0a0a0a' }, caps, false, 10);
    expect(plan.transparent).toBe(false);
    expect(plan.matteColor).toBe('#0a0a0a');
    expect(plan.hintLevel).toBe('warn');
    expect(plan.hint).toMatch(/no alpha/i);
  });

  it('explicit unsupported profile blocks the export with a reason', () => {
    const caps = makeCaps({ supported: ['webm-vp9', 'mediarecorder'], alphaCapable: ['webm-vp9'] });
    const plan = resolveExportPlan({ ...exportSettings, profile: 'mp4-avc' }, caps, true, 10);
    expect(plan.blockingReason).toMatch(/not supported/);
  });

  it('auto without any supported profile blocks the export', () => {
    const caps = makeCaps({ supported: [], alphaCapable: [] });
    const plan = resolveExportPlan({ ...exportSettings }, caps, true, 10);
    expect(plan.blockingReason).toMatch(/neither WebCodecs nor MediaRecorder/);
    expect(plan.hintLevel).toBe('error');
    expect(plan.hint).toBe(plan.blockingReason);
  });

  it('auto with only MediaRecorder falls back with realtime warnings', () => {
    const plan = resolveExportPlan({ ...exportSettings, alphaMode: 'opaque' }, makeCaps({ supported: ['mediarecorder'], alphaCapable: [] }), false, 10);
    expect(plan.profile.id).toBe('mediarecorder');
    expect(plan.warnings.some((w) => w.includes('real time'))).toBe(true);
    expect(plan.matteColor).toBe(exportSettings.matteColor);
  });

  it('MediaRecorder is never planned as transparent (no alpha overclaim)', () => {
    const caps = makeCaps({ supported: ['mediarecorder'], alphaCapable: [] });
    const plan = resolveExportPlan({ ...exportSettings, matteColor: '#101014' }, caps, false, 10);
    expect(plan.profile.id).toBe('mediarecorder');
    expect(plan.transparent).toBe(false);
    expect(plan.matteColor).toBe('#101014');
    expect(plan.hintLevel).toBe('warn');
    expect(plan.hint).toMatch(/no alpha/i);
    expect(plan.warnings.some((w) => w.toLowerCase().includes('alpha') && w.includes('replacement background'))).toBe(true);
    expect(exportFilename(plan)).not.toContain('_alpha');
    expect(exportFilename(plan)).toMatch(/mediarecorder\.webm$/);
  });

  it('default export format is MP4 H.264 (opaque)', () => {
    expect(DEFAULT_SETTINGS.export.profile).toBe('mp4-avc');
    const plan = resolveExportPlan({ ...DEFAULT_SETTINGS.export, resolution: 'fhd', fps: 30 }, makeCaps(), false, 14);
    expect(plan.profile.id).toBe('mp4-avc');
    expect(plan.transparent).toBe(false);
    expect(plan.matteColor).toBe('#101014');
    expect(exportFilename(plan)).toBe('web-snap-animator_1920x1080_30fps_mp4-avc.mp4');
  });

  it('auto + alpha prefers VP8 when VP9 is unavailable', () => {
    const caps = makeCaps({ supported: ['webm-vp8', 'mp4-avc'], alphaCapable: ['webm-vp8'] });
    const plan = resolveExportPlan({ ...exportSettings }, caps, false, 4);
    expect(plan.profile.id).toBe('webm-vp8');
    expect(plan.transparent).toBe(true);
    expect(exportFilename(plan)).toMatch(/_alpha\.webm$/);
  });

  it('bitrate heuristic scales with pixels and stays within bounds', () => {
    const hd = bitrateFor(1280, 720, 30, 'vp9');
    const fhd = bitrateFor(1920, 1080, 30, 'vp9');
    const uhd = bitrateFor(3840, 2160, 30, 'vp9');
    expect(hd).toBeGreaterThanOrEqual(4_000_000);
    expect(fhd).toBeGreaterThan(hd);
    expect(uhd).toBeGreaterThan(fhd);
    expect(bitrateFor(3840, 2160, 60, 'avc')).toBeLessThanOrEqual(80_000_000 * 1.25 + 125_000);
    expect(bitrateFor(1920, 1080, 30, 'av1')).toBeLessThan(fhd);
    expect(bitrateFor(1920, 1080, 30, 'avc')).toBeGreaterThan(fhd);
  });

  it('estimated file size follows bitrate × duration and appears in both summaries', () => {
    const plan = resolveExportPlan({ ...exportSettings, resolution: 'fhd', fps: 30 }, makeCaps(), false, 14);
    expect(plan.estimatedBytes).toBe(Math.round((plan.bitrate * 14) / 8));
    expect(plan.estimatedBytes).toBeGreaterThan(10 * 1024 * 1024);
    expect(plan.summary).toMatch(/file size ≈ \d+\.\d{2} MB \(estimated\)/);
    expect(plan.summary).toContain('Mbit/s');
    expect(plan.quickSummary).toMatch(/≈ \d+\.\d{2} MB/);
    const short = resolveExportPlan({ ...exportSettings, resolution: 'hd', fps: 24 }, makeCaps(), false, 1);
    const long = resolveExportPlan({ ...exportSettings, resolution: 'hd', fps: 24 }, makeCaps(), false, 10);
    expect(long.estimatedBytes).toBe(short.estimatedBytes * 10);
    const rec = resolveExportPlan({ ...exportSettings, profile: 'mediarecorder', resolution: 'hd', fps: 24 }, makeCaps(), false, 4);
    expect(rec.estimatedBytes).toBe(Math.round((rec.bitrate * 4) / 8));
  });

  it('camera speed shortens the planned video (duration / speed)', () => {
    const settings = { ...DEFAULT_SETTINGS, camera: { ...DEFAULT_SETTINGS.camera, duration: 14, speed: 2 } };
    const plan = planForSettings(settings, makeCaps(), false);
    expect(plan.duration).toBe(7);
    expect(plan.frames).toBe(210);
    expect(plan.estimatedBytes).toBe(Math.round((plan.bitrate * 7) / 8));
    const slow = planForSettings({ ...settings, camera: { ...settings.camera, speed: 0.5 } }, makeCaps(), false);
    expect(slow.duration).toBe(28);
    expect(slow.frames).toBe(840);
  });

  it('video format: landscape 16:9, portrait 9:16 and square 1:1 set the size and labels', () => {
    expect(resolutionSize('hd')).toEqual({ width: 1280, height: 720, label: 'HD · 1280×720' });
    expect(resolutionSize('hd', 'portrait')).toEqual({ width: 720, height: 1280, label: 'HD · 720×1280' });
    expect(resolutionSize('hd', 'square')).toEqual({ width: 720, height: 720, label: 'HD · 720×720' });
    expect(resolutionSize('fhd', 'portrait')).toEqual({ width: 1080, height: 1920, label: 'Full HD · 1080×1920' });
    expect(resolutionSize('fhd', 'square')).toEqual({ width: 1080, height: 1080, label: 'Full HD · 1080×1080' });
    expect(resolutionSize('4k', 'portrait')).toEqual({ width: 2160, height: 3840, label: '4K · 2160×3840' });
    expect(resolutionSize('4k', 'square')).toEqual({ width: 2160, height: 2160, label: '4K · 2160×2160' });

    const portrait = resolveExportPlan({ ...exportSettings, resolution: 'fhd', aspect: 'portrait', fps: 30 }, makeCaps(), false, 14);
    expect(portrait.width).toBe(1080);
    expect(portrait.height).toBe(1920);
    expect(portrait.summary).toContain('1080×1920 · 30 fps');
    expect(portrait.quickSummary).toContain('1080×1920');
    expect(exportFilename(portrait)).toContain('_1080x1920_');
    const square = resolveExportPlan({ ...exportSettings, resolution: 'hd', aspect: 'square', fps: 24, profile: 'mp4-avc' }, makeCaps(), false, 2);
    expect(square.width).toBe(720);
    expect(square.height).toBe(720);
    expect(exportFilename(square)).toBe('web-snap-animator_720x720_24fps_mp4-avc.mp4');
    const plan = planForSettings({ ...DEFAULT_SETTINGS, export: { ...DEFAULT_SETTINGS.export, aspect: 'portrait' } }, makeCaps(), false);
    expect(plan.width).toBe(1080);
    expect(plan.height).toBe(1920);
    // Default stays landscape 16:9.
    expect(resolveExportPlan(exportSettings, makeCaps(), false, 14).width).toBe(1920);
  });

  it('getProfile returns the matching profile', () => {
    const caps = makeCaps();
    expect(getProfile(caps, 'mp4-av1').container).toBe('mp4');
    expect(getProfile(caps, 'webm-vp9').engine).toBe('webcodecs');
  });
});
