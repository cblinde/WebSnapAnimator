// SPDX-License-Identifier: MIT
import './styles.css';
import { AppController } from './app';
import { AppUi } from './ui/ui';
import { ASPECT_RATIOS } from './types';

function boot(): void {
  const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
  const stage = document.getElementById('stage') as HTMLElement | null;
  const area = (document.getElementById('stage-area') as HTMLElement | null) ?? stage?.parentElement ?? null;
  if (!canvas || !stage || !area) throw new Error('Stage elements are missing.');

  const controller = new AppController(canvas);
  const ui = new AppUi(controller);

  // Fit the preview box into the free stage area with the chosen video aspect
  // (landscape 16:9, portrait 9:16, square 1:1) and keep the renderer in sync.
  const resize = (): void => {
    const rect = area.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ratio = ASPECT_RATIOS[controller.settings.export.aspect] ?? 16 / 9;
    const w = Math.floor(Math.min(rect.width, rect.height * ratio));
    const h = Math.floor(Math.min(rect.height, rect.width / ratio));
    if (w < 1 || h < 1) return;
    stage.style.width = `${w}px`;
    stage.style.height = `${h}px`;
    controller.resizeStage(w, h);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(area);
  window.addEventListener('resize', resize);
  resize();

  // Single animation loop drives playback and preview rendering.
  let last = performance.now();
  const loop = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    controller.tick(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // Release GPU memory and bitmaps when the page is left for good (not on a
  // back-forward cache entry, which keeps the page alive).
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) controller.dispose();
  });

  // Expose for diagnostics / automated browser tests (read-mostly handle).
  (window as unknown as { __polaroidApp?: unknown }).__polaroidApp = { controller, ui };
}

boot();
