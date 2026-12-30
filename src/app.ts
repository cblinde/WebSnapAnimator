// SPDX-License-Identifier: MIT
/**
 * Application controller: state, photo/background import, frame pipeline,
 * layout/camera updates, playback and export orchestration.
 */
import {
  ASPECT_RATIOS,
  DEFAULT_SETTINGS,
  MAX_PHOTOS,
  flightDuration,
  isLoopingMode,
  resolutionSize,
  type PhotoItem,
  type Settings,
} from './types';
import { computeLayout, type LayoutResult } from './scene/layoutEngine';
import { isMotionMode, type MotionView } from './scene/motion';
import { SceneManager } from './scene/sceneManager';
import {
  frameCacheKey,
  generateFrame,
  longSideForCount,
  makeThumb,
  type FrameOptions,
  type GeneratedFrame,
} from './polaroid/frameGenerator';
import {
  detectCapabilities,
  planForSettings,
  type ExportCapabilities,
  type ExportPlan,
} from './export/capabilities';
import {
  ExportCancelledError,
  downloadBlob,
  exportVideo,
  type ExportProgress,
  type ExportResult,
} from './export/videoExporter';
import { clamp } from './util/math';
import { yieldForPaint, yieldToMain } from './util/async';

export type ChangeScope =
  | 'photos'
  | 'settings'
  | 'layout'
  | 'backdrop'
  | 'export'
  | 'caps'
  | 'playback'
  | 'busy';

/** View interface implemented by the UI layer. */
export interface AppView {
  sync(scopes: ChangeScope[]): void;
  toast(text: string, kind?: 'info' | 'error'): void;
  onExportProgress(progress: ExportProgress): void;
  onExportFinished(result: ExportResult | null, error: string | null): void;
}

const SUPPORTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const SUPPORTED_EXT = /\.(jpe?g|png|webp|avif)$/i;

export function isSupportedImageFile(file: File): boolean {
  if (file.type) return SUPPORTED_TYPES.has(file.type.toLowerCase());
  return SUPPORTED_EXT.test(file.name);
}

async function decodeImage(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Some browsers reject the options object or the image orientation hint.
    return createImageBitmap(file);
  }
}

export class AppController {
  readonly scene: SceneManager;
  view: AppView | null = null;

  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  photos: PhotoItem[] = [];
  backgroundBitmap: ImageBitmap | null = null;
  backgroundName: string | null = null;

  time = 0;
  playing = false;
  loop = true;
  exporting = false;
  busyFrames = false;

  layout: LayoutResult;
  frames: GeneratedFrame[] = [];

  caps: ExportCapabilities | null = null;
  lastExport: ExportResult | null = null;
  /** Plan of the export that is currently running (null when idle). */
  activePlan: ExportPlan | null = null;

  private photoSeq = 0;
  private capsToken = 0;
  private abortController: AbortController | null = null;
  private frameToken = 0;
  private frameCache = new Map<string, GeneratedFrame>();
  private pending = new Set<'layout' | 'frames'>();
  /** Card aspects the current layout was built with (null when the frame aspects were not known yet). */
  private layoutAspects: number[] | null = null;
  private flushScheduled = false;
  private needsRender = true;
  private stageSize = { width: 1, height: 1 };

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new SceneManager(canvas);
    this.layout = computeLayout(0, this.settings.layout, this.motionView());
    this.scene.setRender({ ...this.settings.render });
    this.scene.setCards([], this.layout, { ...this.settings.frame });
    this.scene.setCamera(this.layout, { ...this.settings.camera }, this.settings.layout.seed);
  }

  // ------------------------------------------------------------------ stage

  /** Video aspect and field of view the motion modes are framed for. */
  private motionView(): MotionView {
    return {
      aspect: ASPECT_RATIOS[this.settings.export.aspect] ?? 16 / 9,
      fov: clamp(this.settings.camera.fov, 10, 120),
    };
  }

  resizeStage(width: number, height: number): void {
    this.stageSize = { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
    if (this.exporting) return; // keep the export buffer untouched
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.scene.resize(this.stageSize.width, this.stageSize.height, dpr);
    this.needsRender = true;
  }

  // ------------------------------------------------------------------ photos

  async addPhotoFiles(files: File[] | FileList): Promise<void> {
    const all = Array.from(files);
    if (all.length === 0) return;
    const imageFiles = all.filter(isSupportedImageFile);
    const failed: string[] = [];
    let added = 0;

    if (imageFiles.length < all.length) {
      failed.push(`${all.length - imageFiles.length} file(s) with an unsupported format`);
    }
    for (const file of imageFiles) {
      if (this.photos.length >= MAX_PHOTOS) {
        failed.push(`Limit of ${MAX_PHOTOS} photos reached (${file.name} skipped)`);
        continue;
      }
      try {
        const bitmap = await decodeImage(file);
        if (!bitmap.width || !bitmap.height) throw new Error('empty image');
        const thumb = makeThumb(bitmap, 96);
        this.photos.push({
          id: `p${++this.photoSeq}`,
          name: file.name,
          bitmap,
          width: bitmap.width,
          height: bitmap.height,
          thumb,
        });
        added++;
      } catch {
        failed.push(`${file.name}: could not be read`);
      }
    }

    if (added > 0) {
      this.photosChanged();
      this.view?.toast(
        `${added} photo${added === 1 ? '' : 's'} added${failed.length ? ` · ${failed.length} skipped` : ''}`,
        failed.length ? 'error' : 'info',
      );
    } else if (failed.length) {
      this.view?.toast(`${failed[0]}${failed.length > 1 ? ` (+${failed.length - 1} more)` : ''}`, 'error');
    }
    this.view?.sync(['photos', 'settings', 'playback', 'export']);
  }

  removePhoto(id: string): void {
    const index = this.photos.findIndex((p) => p.id === id);
    if (index < 0) return;
    const [removed] = this.photos.splice(index, 1);
    removed.bitmap.close();
    this.afterOrderChange();
  }

  movePhoto(from: number, to: number): void {
    if (from === to) return;
    if (from < 0 || from >= this.photos.length) return;
    const target = clamp(to, 0, this.photos.length - 1);
    const [item] = this.photos.splice(from, 1);
    this.photos.splice(target, 0, item);
    this.afterOrderChange();
  }

  shufflePhotos(): void {
    for (let i = this.photos.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.photos[i], this.photos[j]] = [this.photos[j], this.photos[i]];
    }
    this.afterOrderChange();
  }

  reversePhotos(): void {
    this.photos.reverse();
    this.afterOrderChange();
  }

  clearPhotos(): void {
    for (const p of this.photos) p.bitmap.close();
    this.photos = [];
    this.frames = [];
    this.frameCache.clear();
    this.frameToken++;
    this.busyFrames = false;
    this.playing = false;
    this.time = 0;
    this.scene.setCards([], this.layout, { ...this.settings.frame });
    this.photosChanged();
    this.view?.sync(['photos', 'settings', 'playback', 'export', 'busy']);
  }

  private afterOrderChange(): void {
    this.photosChanged();
    this.view?.sync(['photos', 'settings', 'playback', 'export']);
  }

  private photosChanged(): void {
    if (this.photos.length === 0) {
      this.playing = false;
      this.time = 0;
    }
    this.pending.add('layout');
    this.pending.add('frames');
    this.scheduleFlush();
  }

  // -------------------------------------------------------------- background

  async setBackgroundFile(file: File): Promise<void> {
    if (!isSupportedImageFile(file)) {
      this.view?.toast('Unsupported image format for the background (JPEG, PNG, WebP, AVIF).', 'error');
      return;
    }
    try {
      const bitmap = await decodeImage(file);
      const old = this.backgroundBitmap;
      this.backgroundBitmap = bitmap;
      this.backgroundName = file.name;
      this.lastExport = null;
      this.scene.setBackdrop(bitmap, { ...this.settings.backdrop });
      old?.close();
      this.needsRender = true;
      this.view?.toast(`Background image set: ${file.name}`);
    } catch {
      this.view?.toast(`${file.name}: background image could not be read.`, 'error');
    }
    this.view?.sync(['backdrop', 'settings', 'export']);
  }

  clearBackground(): void {
    if (!this.backgroundBitmap) return;
    this.scene.disposeBackdrop();
    this.backgroundBitmap.close();
    this.backgroundBitmap = null;
    this.backgroundName = null;
    this.lastExport = null;
    this.needsRender = true;
    this.view?.sync(['backdrop', 'settings', 'export']);
  }

  // ---------------------------------------------------------------- settings

  setSetting(path: string, rawValue: unknown): void {
    const [group, key] = path.split('.');
    const bucket = (this.settings as unknown as Record<string, Record<string, unknown>>)[group];
    if (!bucket || !(key in bucket)) return;
    let value: unknown = rawValue;
    if (group === 'layout' && key === 'seed') {
      const n = Number(rawValue);
      value = clamp(Math.floor(Number.isFinite(n) ? n : 0), 0, 999_999);
    }
    if (bucket[key] === value) {
      this.view?.sync(['settings']);
      return;
    }
    bucket[key] = value;
    // A "last export" note belongs to the old plan; drop it when the plan inputs change.
    if (!this.exporting && (path === 'camera.duration' || path === 'camera.speed' || group === 'export')) this.lastExport = null;

    switch (group) {
      case 'frame':
        this.pending.add('frames');
        this.scheduleFlush();
        this.view?.sync(['settings', 'layout']);
        break;
      case 'layout':
        this.pending.add('layout');
        this.scheduleFlush();
        this.view?.sync(['settings']);
        break;
      case 'camera': {
        const duration = flightDuration(this.settings.camera);
        if (this.time > duration) this.time = isLoopingMode(this.settings.layout.mode) ? this.time % duration : duration;
        // The motion modes are framed for the field of view, so a new FOV reframes them.
        if (key === 'fov' && isMotionMode(this.settings.layout.mode)) {
          this.pending.add('layout');
          this.scheduleFlush();
        }
        this.scene.setCamera(this.layout, { ...this.settings.camera }, this.settings.layout.seed);
        this.needsRender = true;
        this.view?.sync(['settings', 'playback', 'layout', 'export']);
        break;
      }
      case 'backdrop':
        this.scene.setBackdropParallax(this.settings.backdrop.parallax);
        this.needsRender = true;
        this.view?.sync(['settings']);
        break;
      case 'render':
        this.scene.setRender({ ...this.settings.render });
        this.needsRender = true;
        this.view?.sync(['settings']);
        break;
      case 'export':
        // The motion modes are framed for the video aspect, so a new aspect reframes them.
        if (key === 'aspect' && isMotionMode(this.settings.layout.mode)) {
          this.pending.add('layout');
          this.scheduleFlush();
        }
        void this.refreshCapabilities(false);
        this.view?.sync(['settings', 'export']);
        break;
      default:
        this.view?.sync(['settings']);
    }
  }

  rerollSeed(): void {
    const next = Math.floor(Math.random() * 1_000_000);
    this.setSetting('layout.seed', next === this.settings.layout.seed ? (next + 1) % 1_000_000 : next);
  }

  /**
   * Restores every setting to its default value. Photos and the background
   * image are content, not settings, so they stay. Ignored during an export.
   */
  resetSettings(): void {
    if (this.exporting) return;
    this.settings = structuredClone(DEFAULT_SETTINGS);
    this.lastExport = null;
    const duration = flightDuration(this.settings.camera);
    if (this.time > duration) this.time = isLoopingMode(this.settings.layout.mode) ? this.time % duration : duration;
    this.scene.setRender({ ...this.settings.render });
    this.scene.setBackdropParallax(this.settings.backdrop.parallax);
    this.scene.setCamera(this.layout, { ...this.settings.camera }, this.settings.layout.seed);
    this.pending.add('layout');
    this.pending.add('frames');
    this.scheduleFlush();
    this.needsRender = true;
    void this.refreshCapabilities(false);
    this.view?.sync(['settings', 'layout', 'playback', 'export', 'backdrop']);
    this.view?.toast('Settings reset to defaults.');
  }

  // ------------------------------------------------------- layout & frames

  private scheduleFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      this.flush();
    });
  }

  private flush(): void {
    if (this.pending.has('layout')) {
      this.pending.delete('layout');
      this.rebuildLayout();
    }
    if (this.pending.has('frames')) {
      this.pending.delete('frames');
      void this.regenerateFrames();
    }
  }

  /** Card aspect (width / height) of every photo, when the frames are up to date. */
  private frameAspects(): number[] | undefined {
    if (this.photos.length === 0 || this.frames.length !== this.photos.length) return undefined;
    return this.frames.map((f) => f.aspect);
  }

  private rebuildLayout(): void {
    const aspects = this.frameAspects();
    this.layoutAspects = aspects ? [...aspects] : null;
    this.layout = computeLayout(this.photos.length, this.settings.layout, this.motionView(), aspects);
    this.scene.setLayout(this.layout);
    this.scene.setCamera(this.layout, { ...this.settings.camera }, this.settings.layout.seed);
    this.needsRender = true;
    this.view?.sync(['layout', 'playback']);
  }

  private frameOptionsFor(longSide: number): FrameOptions {
    const f = this.settings.frame;
    return {
      enabled: f.enabled,
      border: f.border,
      paperColor: f.paperColor,
      caption: f.caption,
      gloss: f.gloss,
      longSide,
    };
  }

  private async regenerateFrames(): Promise<void> {
    const token = ++this.frameToken;
    const photos = [...this.photos];
    const total = photos.length;
    const longSide = longSideForCount(total);
    const opts = this.frameOptionsFor(longSide);

    // Determine which cards can be reused from the cache.
    const keys = photos.map((p, i) => frameCacheKey(p.id, i, total, p.name, opts));
    const keep = new Set(keys);
    for (const key of [...this.frameCache.keys()]) {
      if (!keep.has(key)) this.frameCache.delete(key);
    }
    const results: Array<GeneratedFrame | undefined> = new Array(total);
    let missing = 0;
    for (let i = 0; i < total; i++) {
      const cached = this.frameCache.get(keys[i]);
      if (cached) results[i] = cached;
      else missing++;
    }

    if (missing > 0) {
      this.busyFrames = true;
      this.view?.sync(['busy']);
      for (let i = 0; i < total; i++) {
        if (results[i]) continue;
        if (token !== this.frameToken) return; // a newer run took over
        try {
          const generated = generateFrame(photos[i].bitmap, i, total, photos[i].name, opts);
          results[i] = generated;
          this.frameCache.set(keys[i], generated);
        } catch (err) {
          console.error('Frame generation failed', err);
        }
        if (i % 4 === 3) {
          if (i % 24 === 23) await yieldForPaint();
          else await yieldToMain();
          if (token !== this.frameToken) return;
        }
      }
    }
    if (token !== this.frameToken) return;

    this.frames = results.filter((f): f is GeneratedFrame => f !== undefined);
    this.busyFrames = false;
    // The layout keeps cards from intersecting and depends on the card widths,
    // so rebuild it when the frame shapes are new or changed.
    const aspects = this.frames.map((f) => f.aspect);
    const aspectsChanged =
      this.frames.length === this.photos.length &&
      (!this.layoutAspects ||
        this.layoutAspects.length !== aspects.length ||
        aspects.some((a, i) => Math.abs(a - this.layoutAspects![i]) > 0.02 * Math.max(1, a)));
    if (aspectsChanged) {
      this.layoutAspects = aspects;
      this.layout = computeLayout(this.photos.length, this.settings.layout, this.motionView(), aspects);
      this.scene.setLayout(this.layout);
      this.scene.setCamera(this.layout, { ...this.settings.camera }, this.settings.layout.seed);
    }
    this.scene.setCards(this.frames, this.layout, { ...this.settings.frame });
    this.needsRender = true;
    this.scene.renderAt(this.time, null);
    this.view?.sync(['busy', 'layout', 'playback']);
  }

  // --------------------------------------------------------------- playback

  play(): void {
    if (this.exporting) return;
    if (this.photos.length === 0) {
      this.view?.toast('Add photos first.');
      return;
    }
    const duration = flightDuration(this.settings.camera);
    if (this.time >= duration - 1e-3) this.time = 0;
    this.playing = true;
    this.view?.sync(['playback']);
  }

  pause(): void {
    this.playing = false;
    this.view?.sync(['playback']);
  }

  togglePlay(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  seek(time: number): void {
    this.time = clamp(time, 0, flightDuration(this.settings.camera));
    this.needsRender = true;
    this.view?.sync(['playback']);
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
    this.view?.sync(['playback']);
  }

  /** Called every animation frame by main.ts. */
  tick(dt: number): void {
    if (this.exporting) return;
    let playbackChanged = false;
    if (this.playing) {
      const duration = flightDuration(this.settings.camera);
      let t = this.time + dt;
      if (t >= duration) {
        if (this.loop) {
          t = t % duration;
        } else {
          t = duration;
          this.playing = false;
        }
        playbackChanged = true;
      }
      this.time = t;
      this.needsRender = true;
    }
    if (this.needsRender) {
      this.scene.renderAt(this.time, null);
      this.needsRender = false;
    }
    if (this.playing || playbackChanged) this.view?.sync(['playback']);
  }

  // ----------------------------------------------------------------- export

  async refreshCapabilities(force: boolean): Promise<void> {
    const token = ++this.capsToken;
    const { resolution, fps, aspect } = this.settings.export;
    const caps = await detectCapabilities(resolution, fps, force, aspect);
    if (token !== this.capsToken) return;
    this.caps = caps;
    this.view?.sync(['caps', 'export', 'settings']);
  }

  getPlan(): ExportPlan | null {
    if (!this.caps) return null;
    const { width, height } = resolutionSize(this.settings.export.resolution, this.settings.export.aspect);
    const c = this.caps.checkedAt;
    if (c.width !== width || c.height !== height || c.fps !== this.settings.export.fps) return null;
    return planForSettings(this.settings, this.caps, this.backgroundBitmap !== null);
  }

  resetExportResult(): void {
    this.lastExport = null;
    this.view?.sync(['export']);
  }

  async startExport(): Promise<void> {
    if (this.exporting) return;
    if (this.photos.length === 0) {
      this.view?.toast('Add photos before exporting.', 'error');
      return;
    }
    if (this.busyFrames) {
      this.view?.toast('The polaroid frames are still being generated – please wait a moment.', 'error');
      return;
    }
    if (!this.caps) {
      await this.refreshCapabilities(false);
    }
    const plan = this.getPlan();
    if (!plan) {
      this.view?.toast('The codec check is still running – please wait a moment.', 'error');
      return;
    }
    if (plan.blockingReason) {
      this.view?.toast(plan.blockingReason, 'error');
      return;
    }

    this.exporting = true;
    this.activePlan = plan;
    this.lastExport = null;
    this.playing = false;
    this.abortController = new AbortController();
    this.view?.sync(['playback', 'export']);

    let errorText: string | null = null;
    let result: ExportResult | null = null;
    try {
      result = await exportVideo({
        plan,
        scene: this.scene,
        signal: this.abortController.signal,
        onProgress: (p) => this.view?.onExportProgress(p),
      });
      this.lastExport = result;
      downloadBlob(result.blob, result.filename);
    } catch (err) {
      if (err instanceof ExportCancelledError) {
        errorText = 'Export cancelled.';
      } else {
        console.error('Export failed', err);
        errorText = err instanceof Error ? err.message : String(err);
      }
    } finally {
      this.exporting = false;
      this.activePlan = null;
      this.abortController = null;
      // Re-apply the latest stage size (the window may have been resized during export).
      this.resizeStage(this.stageSize.width, this.stageSize.height);
      this.needsRender = true;
      this.scene.renderAt(this.time, null);
      this.view?.sync(['playback', 'export', 'settings']);
      this.view?.onExportFinished(errorText ? null : result, errorText);
    }
  }

  cancelExport(): void {
    this.abortController?.abort();
  }

  dispose(): void {
    this.frameToken++;
    this.abortController?.abort();
    for (const p of this.photos) p.bitmap.close();
    this.frameCache.clear();
    this.scene.dispose();
  }
}
