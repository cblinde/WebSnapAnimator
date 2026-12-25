// SPDX-License-Identifier: MIT
/**
 * Client-side video exporter.
 *
 * WebCodecs path (primary): deterministic frame stepping t = frameIndex / fps,
 * rendered into the WebGL canvas at the target size (devicePixelRatio = 1) and
 * muxed with mediabunny into WebM or MP4.
 * MediaRecorder path (fallback): canvas.captureStream(fps) recorded in real time.
 */
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from 'mediabunny';
import type { ExportPlan } from './capabilities';
import { exportFilename } from './capabilities';
import type { SceneManager } from '../scene/sceneManager';
import { formatSeconds, yieldForPaint, yieldToMain } from '../util/async';

export class ExportCancelledError extends Error {
  constructor() {
    super('Export abgebrochen.');
    this.name = 'ExportCancelledError';
  }
}

export type ExportPhase = 'prepare' | 'encode' | 'finalize' | 'done';

export interface ExportProgress {
  phase: ExportPhase;
  frame: number;
  totalFrames: number;
  /** 0..1 */
  fraction: number;
  etaSeconds: number | null;
  elapsedSeconds: number;
  message: string;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  plan: ExportPlan;
  engine: 'webcodecs' | 'mediarecorder';
  frames: number;
  sizeBytes: number;
  elapsedMs: number;
}

export interface ExportRequest {
  plan: ExportPlan;
  scene: SceneManager;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}

function buildOutput(plan: ExportPlan, target: BufferTarget): Output {
  const format =
    plan.profile.container === 'webm'
      ? new WebMOutputFormat()
      : new Mp4OutputFormat({ fastStart: 'in-memory' });
  return new Output({ format, target });
}

async function exportWithWebCodecs(
  plan: ExportPlan,
  scene: SceneManager,
  signal: AbortSignal,
  onProgress: (p: ExportProgress) => void,
  startedAt: number,
): Promise<Blob> {
  const target = new BufferTarget();
  const output = buildOutput(plan, target);
  const source = new CanvasSource(scene.canvas, {
    codec: plan.profile.codec,
    quality: new Quality({ bitrate: plan.bitrate }),
    alpha: plan.transparent ? 'keep' : 'discard',
    keyFrameInterval: 2,
    latencyMode: 'quality',
  });
  output.addVideoTrack(source, { frameRate: plan.fps });

  onProgress({
    phase: 'prepare',
    frame: 0,
    totalFrames: plan.frames,
    fraction: 0,
    etaSeconds: null,
    elapsedSeconds: 0,
    message: plan.transparent
      ? 'Encoder werden vorbereitet (Farbe + Alpha) …'
      : 'Encoder werden vorbereitet …',
  });

  await output.start();
  const frameDuration = 1 / plan.fps;
  const keyInterval = Math.max(1, Math.round(plan.fps * 2));
  let completed = false;

  try {
    for (let i = 0; i < plan.frames; i++) {
      if (signal.aborted) throw new ExportCancelledError();
      const t = i / plan.fps;
      scene.renderAt(t, plan.matteColor);
      await source.add(t, frameDuration, { keyFrame: i % keyInterval === 0 });

      const fraction = (i + 1) / plan.frames;
      const elapsed = (performance.now() - startedAt) / 1000;
      const etaSeconds = fraction > 0.01 ? Math.max(0, elapsed / fraction - elapsed) : null;
      onProgress({
        phase: fraction < 0.9 ? 'encode' : 'finalize',
        frame: i + 1,
        totalFrames: plan.frames,
        fraction: Math.min(0.97, fraction * 0.97),
        etaSeconds,
        elapsedSeconds: elapsed,
        message: `Frame ${i + 1} / ${plan.frames}`,
      });

      // Keep the UI responsive: yield every frame and allow a paint regularly.
      if (i % 4 === 3) await yieldForPaint();
      else await yieldToMain();
    }

    onProgress({
      phase: 'finalize',
      frame: plan.frames,
      totalFrames: plan.frames,
      fraction: 0.98,
      etaSeconds: 0,
      elapsedSeconds: (performance.now() - startedAt) / 1000,
      message: 'Container wird abgeschlossen …',
    });
    await output.finalize();
    completed = true;
  } catch (err) {
    if (!completed) {
      try {
        await output.cancel();
      } catch {
        // output may already be finalized/cancelled
      }
    }
    throw err;
  }

  const buffer = target.buffer;
  if (!buffer) throw new Error('Der Muxer hat keine Daten geliefert.');
  return new Blob([buffer], { type: output.format.mimeType });
}

async function exportWithMediaRecorder(
  plan: ExportPlan,
  scene: SceneManager,
  signal: AbortSignal,
  onProgress: (p: ExportProgress) => void,
  startedAt: number,
): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder ist nicht verfügbar.');
  const stream = scene.canvas.captureStream(plan.fps);
  const mime = plan.profile.mime;
  const chunks: BlobPart[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: plan.bitrate });
  } catch {
    // Some browsers reject mimeType/videoBitsPerSecond combinations.
    recorder = new MediaRecorder(stream);
  }
  const actualMime = recorder.mimeType || mime;

  const blob = await new Promise<Blob>((resolve, reject) => {
    let finished = false;
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => {
      if (!finished) {
        finished = true;
        reject(new Error('MediaRecorder-Fehler während der Aufnahme.'));
      }
    };
    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      resolve(new Blob(chunks, { type: actualMime.split(';')[0] }));
    };

    recorder.start(250);
    const frameMs = 1000 / plan.fps;

    const tick = (): void => {
      if (finished) return;
      if (signal.aborted) {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
        return;
      }
      const elapsed = (performance.now() - startedAt) / 1000;
      const t = Math.min(Math.max(0, elapsed), plan.duration);
      scene.renderAt(t, plan.matteColor);
      const fraction = Math.min(1, elapsed / plan.duration);
      onProgress({
        phase: 'encode',
        frame: Math.min(plan.frames, Math.round(fraction * plan.frames)),
        totalFrames: plan.frames,
        fraction: Math.min(0.97, fraction * 0.97),
        etaSeconds: Math.max(0, plan.duration - elapsed),
        elapsedSeconds: elapsed,
        message: `Echtzeitaufnahme ${formatSeconds(elapsed)} / ${formatSeconds(plan.duration)}`,
      });
      if (elapsed >= plan.duration) {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
        return;
      }
      window.setTimeout(tick, frameMs);
    };
    tick();
  });

  stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) throw new ExportCancelledError();
  return blob;
}

/** Runs the export and restores the preview viewport afterwards. */
export async function exportVideo(req: ExportRequest): Promise<ExportResult> {
  const { plan, scene, signal, onProgress } = req;
  if (plan.blockingReason) throw new Error(plan.blockingReason);

  const preview = scene.getViewport();
  const matte = plan.matteColor;
  const startedAt = performance.now();

  try {
    // Staging render: target resolution, devicePixelRatio = 1.
    scene.resize(plan.width, plan.height, 1);
    onProgress({
      phase: 'prepare',
      frame: 0,
      totalFrames: plan.frames,
      fraction: 0,
      etaSeconds: null,
      elapsedSeconds: 0,
      message: 'Export wird vorbereitet …',
    });

    let blob: Blob;
    if (plan.profile.engine === 'mediarecorder') {
      scene.renderAt(0, matte);
      await yieldForPaint();
      blob = await exportWithMediaRecorder(plan, scene, signal, onProgress, performance.now());
    } else {
      blob = await exportWithWebCodecs(plan, scene, signal, onProgress, startedAt);
    }

    const elapsedMs = performance.now() - startedAt;
    onProgress({
      phase: 'done',
      frame: plan.frames,
      totalFrames: plan.frames,
      fraction: 1,
      etaSeconds: 0,
      elapsedSeconds: elapsedMs / 1000,
      message: `Fertig in ${formatSeconds(elapsedMs / 1000)} · ${(blob.size / (1024 * 1024)).toFixed(2)} MB`,
    });
    return {
      blob,
      filename: exportFilename(plan),
      plan,
      engine: plan.profile.engine,
      frames: plan.frames,
      sizeBytes: blob.size,
      elapsedMs,
    };
  } finally {
    // Restore the preview state (size, dpr and transparent/matte clear colour on next render).
    scene.resize(preview.width, preview.height, preview.dpr);
    scene.renderAt(0, null);
  }
}

/** Triggers a browser download for a blob. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
