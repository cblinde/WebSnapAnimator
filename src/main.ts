// SPDX-License-Identifier: MIT
import './styles.css';
import { AppController } from './app';
import { AppUi } from './ui/ui';

function boot(): void {
  const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
  const stage = document.getElementById('stage') as HTMLElement | null;
  if (!canvas || !stage) throw new Error('Stage elements are missing.');

  const controller = new AppController(canvas);
  const ui = new AppUi(controller);

  // Keep the renderer in sync with the stage size (panel collapse, window resize).
  const resize = (): void => {
    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) controller.resizeStage(rect.width, rect.height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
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

  // Expose for diagnostics / automated browser tests (read-mostly handle).
  (window as unknown as { __polaroidApp?: unknown }).__polaroidApp = { controller, ui };
}

boot();
