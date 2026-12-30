// SPDX-License-Identifier: MIT
/**
 * UI layer: binds the static markup in index.html to the controller, renders
 * the photo list, transport, export dialog, capability list and progress.
 */
import type { AppController, AppView, ChangeScope } from '../app';
import type { ExportProgress, ExportResult } from '../export/videoExporter';
import { formatBytes, formatSeconds } from '../util/async';
import { APP_VERSION } from '../version';
import { MAX_PHOTOS, flightDuration, resolutionSize, travelSpeed, type LayoutMode, type ResolutionId, type VideoAspect } from '../types';
import { isMotionMode, isSliderActive } from '../scene/motion';
import { initLicenseDialog } from './licenseDialog';

type ControlEl = HTMLInputElement | HTMLSelectElement;

interface BoundControl {
  el: ControlEl;
  path: string;
  kind: 'bool' | 'number' | 'string';
}

const OUTPUT_FORMATTERS: Record<string, (v: number) => string> = {
  'frame.border': (v) => v.toFixed(2),
  'frame.gloss': (v) => v.toFixed(2),
  'backdrop.parallax': (v) => v.toFixed(2),
  'layout.spreadX': (v) => v.toFixed(2),
  'layout.spreadY': (v) => v.toFixed(2),
  'layout.spacing': (v) => v.toFixed(2),
  'layout.tilt': (v) => `${v.toFixed(0)}°`,
  'layout.scaleMin': (v) => v.toFixed(2),
  'layout.scaleMax': (v) => v.toFixed(2),
  'camera.duration': (v) => `${v.toFixed(1)} s`,
  'camera.speed': (v) => `${v.toFixed(2)}×`,
  'camera.fov': (v) => `${v.toFixed(0)}°`,
  'camera.sway': (v) => v.toFixed(2),
  'camera.roll': (v) => `${v.toFixed(1)}°`,
  'camera.lookAhead': (v) => v.toFixed(1),
  'camera.fadeStrength': (v) => v.toFixed(2),
  'render.exposure': (v) => v.toFixed(2),
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || el.isContentEditable;
}

/** Form fields, buttons, links and summaries keep their own keyboard keys (Space, Enter). */
function ownsKeyboard(target: EventTarget | null): boolean {
  if (isTypingTarget(target)) return true;
  const el = target instanceof HTMLElement ? target : null;
  return el !== null && el.closest('button, a, summary, [role="button"]') !== null;
}

function hasFiles(event: DragEvent): boolean {
  const dt = event.dataTransfer;
  if (!dt) return false;
  return Array.from(dt.types ?? []).includes('Files');
}

export class AppUi implements AppView {
  private readonly ctrl: AppController;
  private readonly app = byId<HTMLDivElement>('app');
  private readonly fileInput = byId<HTMLInputElement>('file-input');
  private readonly bgInput = byId<HTMLInputElement>('bg-input');
  private readonly photoList = byId<HTMLUListElement>('photo-list');
  private readonly photoCount = byId<HTMLSpanElement>('photo-count');
  private readonly bgStatus = byId<HTMLParagraphElement>('bg-status');
  private readonly bgClear = byId<HTMLButtonElement>('btn-bg-clear');
  private readonly frameFields = byId<HTMLDivElement>('frame-fields');
  private readonly frameOffHint = byId<HTMLParagraphElement>('frame-off-hint');
  private readonly frameSection = document.querySelector<HTMLElement>('#frame-fields')?.closest('section') ?? null;
  private readonly emptyState = byId<HTMLDivElement>('empty-state');
  private readonly dropOverlay = byId<HTMLDivElement>('drop-overlay');
  private readonly renderStatus = byId<HTMLDivElement>('render-status');
  private readonly renderStatusText = byId<HTMLSpanElement>('render-status-text');
  private readonly sceneInfo = byId<HTMLDivElement>('scene-info');
  private readonly transport = byId<HTMLDivElement>('transport');
  private readonly playBtn = byId<HTMLButtonElement>('btn-play');
  private readonly timeLabel = byId<HTMLSpanElement>('time-label');
  private readonly timeline = byId<HTMLInputElement>('timeline');
  private readonly loopToggle = byId<HTMLInputElement>('loop-toggle');
  private readonly layoutInfo = byId<HTMLParagraphElement>('layout-info');
  private readonly exportQuick = byId<HTMLParagraphElement>('export-quick-panel');
  private readonly alphaBadge = byId<HTMLSpanElement>('alpha-badge');
  private readonly toastEl = byId<HTMLDivElement>('toast');
  private readonly panelBtn = byId<HTMLButtonElement>('btn-panel');
  private readonly resetBtn = byId<HTMLButtonElement>('btn-reset-settings');

  private readonly dialog = byId<HTMLDialogElement>('export-dialog');
  private readonly dialogForm = byId<HTMLFormElement>('export-form');
  private readonly planSummary = byId<HTMLParagraphElement>('export-plan-summary');
  private readonly alphaHint = byId<HTMLParagraphElement>('export-alpha-hint');
  private readonly warningList = byId<HTMLUListElement>('export-warnings');
  private readonly engineHint = byId<HTMLParagraphElement>('export-engine-hint');
  private readonly capsList = byId<HTMLUListElement>('export-caps');
  private readonly progressBlock = byId<HTMLDivElement>('export-progress-block');
  private readonly progressLabel = byId<HTMLSpanElement>('export-progress-label');
  private readonly progressPercent = byId<HTMLSpanElement>('export-progress-percent');
  private readonly progressFill = byId<HTMLDivElement>('export-progress-fill');
  private readonly progressBarWrap = byId<HTMLDivElement>('export-progress-bar-wrap');
  private readonly progressDetail = byId<HTMLParagraphElement>('export-progress-detail');
  private readonly tabHint = byId<HTMLParagraphElement>('export-tab-hint');
  private readonly resultBox = byId<HTMLParagraphElement>('export-result');
  private readonly startBtn = byId<HTMLButtonElement>('btn-export-start');
  private readonly cancelBtn = byId<HTMLButtonElement>('btn-export-cancel');
  private readonly closeBtn = byId<HTMLButtonElement>('btn-export-close');
  private readonly closeX = byId<HTMLButtonElement>('btn-export-x');

  private readonly controls: BoundControl[] = [];
  private toastTimer: number | null = null;
  private dragDepth = 0;
  private draggingIndex: number | null = null;
  private exportProgress: ExportProgress | null = null;
  private lastAspect: VideoAspect | null = null;
  private lastSliderMode: LayoutMode | null = null;

  constructor(controller: AppController) {
    this.ctrl = controller;
    controller.view = this;

    byId<HTMLSpanElement>('version-badge').textContent = `v${APP_VERSION}`;
    this.cloneExportControls();
    this.bindSettings();
    this.bindActions();
    this.setupResponsivePanel();
    this.bindPhotoList();
    this.bindFileDrop();
    this.bindTransport();
    this.bindDialog();
    initLicenseDialog();
    this.bindKeyboard();

    this.sync(['photos', 'settings', 'layout', 'backdrop', 'export', 'caps', 'playback', 'busy']);
    void controller.refreshCapabilities(false);
  }

  // ------------------------------------------------------------ export scope

  private cloneExportControls(): void {
    const tpl = byId<HTMLTemplateElement>('tpl-export-controls');
    for (const targetId of ['export-controls-panel', 'export-controls-dialog']) {
      const target = byId<HTMLDivElement>(targetId);
      target.innerHTML = '';
      target.appendChild(tpl.content.cloneNode(true));
    }
  }

  private bindSettings(): void {
    document.querySelectorAll<ControlEl>('[data-setting]').forEach((el) => {
      const path = el.dataset.setting;
      if (!path) return;
      let kind: BoundControl['kind'] = 'string';
      if (el.dataset.kind === 'number') kind = 'number';
      else if (el instanceof HTMLInputElement && el.type === 'checkbox') kind = 'bool';
      else if (el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'number')) kind = 'number';
      this.controls.push({ el, path, kind });
      const live = el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'color');
      el.addEventListener(live ? 'input' : 'change', () => {
        this.ctrl.setSetting(path, this.readControl(el, kind));
      });
    });
  }

  private readControl(el: ControlEl, kind: BoundControl['kind']): unknown {
    if (el instanceof HTMLInputElement && el.type === 'checkbox') return el.checked;
    if (kind === 'number') {
      const n = Number(el.value);
      return Number.isFinite(n) ? n : 0;
    }
    return el.value;
  }

  private getPath(path: string): unknown {
    const [group, key] = path.split('.');
    const bucket = (this.ctrl.settings as unknown as Record<string, Record<string, unknown>>)[group];
    return bucket?.[key];
  }

  private syncSettingsControls(): void {
    for (const { el, path, kind } of this.controls) {
      const value = this.getPath(path);
      if (kind === 'bool' && el instanceof HTMLInputElement) {
        el.checked = Boolean(value);
      } else {
        const str = String(value ?? '');
        if (el.value !== str) el.value = str;
      }
    }
    document.querySelectorAll<HTMLOutputElement>('output[data-output]').forEach((out) => {
      const path = out.dataset.output ?? '';
      const value = this.getPath(path);
      if (typeof value !== 'number') return;
      const fmt = OUTPUT_FORMATTERS[path];
      out.textContent = fmt ? fmt(value) : String(value);
    });
    // Resolution labels show the pixel size for the current video format.
    const aspect = this.ctrl.settings.export.aspect;
    document.querySelectorAll<HTMLSelectElement>('select[data-setting="export.resolution"]').forEach((sel) => {
      for (const opt of Array.from(sel.options)) {
        opt.textContent = resolutionSize(opt.value as ResolutionId, aspect).label;
      }
    });
  }

  // --------------------------------------------------------------- buttons

  private bindActions(): void {
    const openFiles = (): void => this.fileInput.click();
    byId<HTMLButtonElement>('btn-add-photos-top').addEventListener('click', openFiles);
    byId<HTMLButtonElement>('btn-empty-add').addEventListener('click', openFiles);
    byId<HTMLButtonElement>('btn-add-photos').addEventListener('click', openFiles);
    this.fileInput.addEventListener('change', () => {
      const files = this.fileInput.files ? Array.from(this.fileInput.files) : [];
      this.fileInput.value = '';
      if (files.length) void this.ctrl.addPhotoFiles(files);
    });

    byId<HTMLButtonElement>('btn-bg-add').addEventListener('click', () => this.bgInput.click());
    this.bgInput.addEventListener('change', () => {
      const file = this.bgInput.files?.[0];
      this.bgInput.value = '';
      if (file) void this.ctrl.setBackgroundFile(file);
    });
    this.bgClear.addEventListener('click', () => this.ctrl.clearBackground());
    this.resetBtn.addEventListener('click', () => this.ctrl.resetSettings());

    document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switch (btn.dataset.action) {
          case 'shuffle':
            this.ctrl.shufflePhotos();
            break;
          case 'reverse':
            this.ctrl.reversePhotos();
            break;
          case 'clear-photos':
            this.ctrl.clearPhotos();
            break;
          case 'reroll-seed':
            this.ctrl.rerollSeed();
            break;
        }
      });
    });

    const openExport = (): void => this.openExportDialog();
    byId<HTMLButtonElement>('btn-export-top').addEventListener('click', openExport);
    byId<HTMLButtonElement>('btn-open-export').addEventListener('click', openExport);

    this.panelBtn.addEventListener('click', () => {
      this.setPanelCollapsed(!this.app.classList.contains('panel-collapsed'));
    });
    byId<HTMLButtonElement>('panel-backdrop').addEventListener('click', () => this.setPanelCollapsed(true));
  }

  /**
   * Collapses or expands the settings panel. On phones/tablets (<= 920 px) the
   * panel is a drawer: it starts collapsed so the stage is fully visible, and
   * a backdrop closes it again.
   */
  private setPanelCollapsed(collapsed: boolean): void {
    this.app.classList.toggle('panel-collapsed', collapsed);
    this.panelBtn.setAttribute('aria-expanded', String(!collapsed));
  }

  private setupResponsivePanel(): void {
    const mq = window.matchMedia('(max-width: 920px)');
    this.setPanelCollapsed(mq.matches);
    mq.addEventListener('change', (e) => this.setPanelCollapsed(e.matches));
    // Enable the panel width transition only after the initial state is applied,
    // so the drawer does not animate on page load.
    requestAnimationFrame(() => this.app.classList.add('ready'));
  }

  // -------------------------------------------------------------- photo list

  private bindPhotoList(): void {
    this.photoList.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const item = target.closest<HTMLLIElement>('.photo-item');
      if (!item) return;
      const id = item.dataset.id;
      if (!id) return;
      const index = this.ctrl.photos.findIndex((p) => p.id === id);
      if (index < 0) return;
      if (target.closest('[data-remove]')) {
        this.ctrl.removePhoto(id);
        return;
      }
      const moveBtn = target.closest<HTMLButtonElement>('[data-move]');
      if (moveBtn) {
        const delta = Number(moveBtn.dataset.move);
        this.ctrl.movePhoto(index, index + delta);
      }
    });

    this.photoList.addEventListener('dragstart', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLLIElement>('.photo-item');
      if (!item || !e.dataTransfer || this.draggingIndex !== null) return;
      const id = item.dataset.id;
      const index = this.ctrl.photos.findIndex((p) => p.id === id);
      if (index < 0) return;
      this.draggingIndex = index;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(index));
      item.classList.add('dragging');
    });

    this.photoList.addEventListener('dragover', (e) => {
      if (this.draggingIndex === null) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const item = (e.target as HTMLElement).closest<HTMLLIElement>('.photo-item');
      this.photoList.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      if (item && item.dataset.id !== this.ctrl.photos[this.draggingIndex]?.id) item.classList.add('drag-over');
    });

    this.photoList.addEventListener('drop', (e) => {
      if (this.draggingIndex === null) return; // external file drop -> bubbles to window handler
      e.preventDefault();
      e.stopPropagation();
      const from = this.draggingIndex;
      const item = (e.target as HTMLElement).closest<HTMLLIElement>('.photo-item');
      // The highlight is a line on the top edge of the target item, so the dropped
      // card lands before that item. After removing the dragged card, items below
      // it move up by one, so the target index shrinks by one when moving down.
      const id = item?.dataset.id;
      let to = id ? this.ctrl.photos.findIndex((p) => p.id === id) : this.ctrl.photos.length - 1;
      if (to < 0) to = this.ctrl.photos.length - 1;
      else if (id && to > from) to -= 1;
      this.clearDragState();
      this.ctrl.movePhoto(from, to);
    });

    this.photoList.addEventListener('dragend', () => this.clearDragState());
  }

  private clearDragState(): void {
    this.draggingIndex = null;
    this.photoList.querySelectorAll('.dragging, .drag-over').forEach((el) => el.classList.remove('dragging', 'drag-over'));
  }

  private renderPhotoList(): void {
    const photos = this.ctrl.photos;
    this.photoList.innerHTML = '';
    const pad = Math.max(2, String(Math.max(1, photos.length)).length);
    const frag = document.createDocumentFragment();
    photos.forEach((p, i) => {
      const li = document.createElement('li');
      li.className = 'photo-item';
      li.draggable = true;
      li.dataset.id = p.id;

      const grip = document.createElement('span');
      grip.className = 'grip';
      grip.setAttribute('aria-hidden', 'true');
      grip.textContent = '⋮⋮';

      const img = document.createElement('img');
      img.src = p.thumb;
      img.alt = '';
      img.draggable = false;

      const meta = document.createElement('span');
      meta.className = 'meta';
      const idx = document.createElement('span');
      idx.className = 'idx';
      idx.textContent = `#${String(i + 1).padStart(pad, '0')}`;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = p.name;
      name.title = `${p.name} · ${p.width}×${p.height}`;
      meta.append(idx, name);

      const actions = document.createElement('span');
      actions.className = 'actions';
      const makeBtn = (label: string, title: string, attr: string, value: string, cls = ''): HTMLButtonElement => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.title = title;
        b.setAttribute(attr, value);
        if (cls) b.className = cls;
        return b;
      };
      actions.append(
        makeBtn('↑', 'Move up', 'data-move', '-1'),
        makeBtn('↓', 'Move down', 'data-move', '1'),
        makeBtn('✕', 'Remove', 'data-remove', '1', 'remove'),
      );

      li.append(grip, img, meta, actions);
      frag.appendChild(li);
    });
    this.photoList.appendChild(frag);
  }

  // -------------------------------------------------------- drag & drop files

  private bindFileDrop(): void {
    window.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.dragDepth++;
      this.dropOverlay.hidden = false;
    });
    window.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', (e) => {
      if (!hasFiles(e)) return;
      this.dragDepth = Math.max(0, this.dragDepth - 1);
      if (this.dragDepth === 0) this.dropOverlay.hidden = true;
    });
    window.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.dragDepth = 0;
      this.dropOverlay.hidden = true;
      const files = e.dataTransfer ? Array.from(e.dataTransfer.files) : [];
      if (files.length) void this.ctrl.addPhotoFiles(files);
    });
  }

  // ---------------------------------------------------------------- transport

  private bindTransport(): void {
    this.playBtn.addEventListener('click', () => this.ctrl.togglePlay());
    this.timeline.addEventListener('input', () => this.ctrl.seek(Number(this.timeline.value)));
    this.loopToggle.addEventListener('change', () => this.ctrl.setLoop(this.loopToggle.checked));
  }

  private syncPlayback(): void {
    const duration = flightDuration(this.ctrl.settings.camera);
    const t = this.ctrl.time;
    this.timeLabel.textContent = `${fmtTime(t, true)} / ${fmtTime(duration, false)}`;
    if (this.timeline.max !== String(duration)) this.timeline.max = String(duration);
    const v = t.toFixed(2);
    if (this.timeline.value !== v) this.timeline.value = v;
    this.loopToggle.checked = this.ctrl.loop;
    const label = this.ctrl.playing ? '❚❚' : '▶';
    if (this.playBtn.textContent !== label) this.playBtn.textContent = label;
    this.playBtn.setAttribute('aria-label', this.ctrl.playing ? 'Pause' : 'Play');
  }

  // ------------------------------------------------------------------ dialog

  private bindDialog(): void {
    this.dialogForm.addEventListener('submit', (e) => e.preventDefault());
    this.dialog.addEventListener('cancel', (e) => {
      if (this.ctrl.exporting) e.preventDefault();
    });
    const closeIfIdle = (): void => {
      if (this.ctrl.exporting) return;
      if (this.dialog.open) this.dialog.close();
    };
    this.closeBtn.addEventListener('click', closeIfIdle);
    this.closeX.addEventListener('click', closeIfIdle);
    this.startBtn.addEventListener('click', () => void this.ctrl.startExport());
    this.cancelBtn.addEventListener('click', () => this.ctrl.cancelExport());
    this.dialog.addEventListener('click', (e) => {
      // Click on the backdrop (outside the dialog box) closes the dialog when idle.
      if (e.target === this.dialog) closeIfIdle();
    });
    document.addEventListener('visibilitychange', () => this.updateTabHint());
  }

  private openExportDialog(): void {
    this.ctrl.resetExportResult();
    this.hideResult();
    this.exportProgress = null;
    this.progressBlock.hidden = true;
    this.syncExport();
    this.updateTabHint();
    if (!this.dialog.open) this.dialog.showModal();
    void this.ctrl.refreshCapabilities(false).then(() => this.syncExport());
    this.syncExport();
  }

  /**
   * Panel summary line and alpha badge. Shows the current plan, the live status
   * of a running export or the last result, so the panel never shows a stale plan.
   */
  private renderPanelQuick(): void {
    const ctrl = this.ctrl;
    const plan = ctrl.activePlan ?? ctrl.getPlan();
    if (plan) {
      this.alphaBadge.textContent = plan.transparent ? 'Alpha on' : 'Opaque';
      this.alphaBadge.classList.toggle('alpha-on', plan.transparent);
      this.alphaBadge.classList.toggle('alpha-off', !plan.transparent);
    } else {
      this.alphaBadge.textContent = 'Alpha';
      this.alphaBadge.classList.remove('alpha-on', 'alpha-off');
    }

    const engine = plan?.profile.engine ?? 'webcodecs';
    const hidden = typeof document !== 'undefined' && document.hidden;
    const progress = this.exportProgress;
    if (ctrl.exporting && progress) {
      const percent = Math.round(progress.fraction * 100);
      const eta = progress.etaSeconds !== null && progress.phase !== 'done' ? ` · ETA ${formatSeconds(progress.etaSeconds)}` : '';
      const bg = hidden
        ? engine === 'mediarecorder'
          ? ' · tab hidden – real-time capture may stutter'
          : ' · tab hidden – still running'
        : '';
      this.exportQuick.textContent = `Export running: ${percent}% · frame ${progress.frame} / ${progress.totalFrames}${eta}${bg}`;
    } else if (ctrl.exporting) {
      this.exportQuick.textContent = 'Preparing export …';
    } else if (ctrl.lastExport) {
      this.exportQuick.textContent = `Last export: ${ctrl.lastExport.filename} · ${formatBytes(ctrl.lastExport.sizeBytes)} · ${formatSeconds(ctrl.lastExport.elapsedMs / 1000)}`;
    } else if (plan) {
      this.exportQuick.textContent = plan.quickSummary;
    } else {
      this.exportQuick.textContent = ctrl.caps ? 'Calculating export plan …' : 'Codec check running …';
    }
  }

  /**
   * While the tab is hidden during an export: WebCodecs keeps running and the
   * user gets a calm note; MediaRecorder is real-time and gets a clear warning.
   */
  private updateTabHint(): void {
    const exporting = this.ctrl.exporting;
    const hidden = typeof document !== 'undefined' && document.hidden;
    const engine = (this.ctrl.activePlan ?? this.ctrl.getPlan())?.profile.engine ?? 'webcodecs';
    if (exporting && hidden) {
      this.tabHint.hidden = false;
      this.tabHint.classList.toggle('is-warn', engine === 'mediarecorder');
      this.tabHint.textContent =
        engine === 'mediarecorder'
          ? 'The tab is hidden. Real-time capture (MediaRecorder) may now stutter or drop frames – bring the tab back to the foreground.'
          : 'The tab is hidden. The export keeps running (WebCodecs) – you do not need to do anything. Just keep the window open until the download starts.';
    } else {
      this.tabHint.hidden = true;
      this.tabHint.textContent = '';
      this.tabHint.classList.remove('is-warn');
    }
    this.renderPanelQuick();
  }

  private syncExport(): void {
    const ctrl = this.ctrl;
    const plan = ctrl.getPlan();
    const caps = ctrl.caps;
    const exporting = ctrl.exporting;

    this.renderPanelQuick();

    // All export wording (summary, hint, warnings) comes from the plan itself.
    this.planSummary.textContent = plan ? plan.summary : 'Checking browser capabilities …';

    this.alphaHint.classList.remove('is-warn', 'is-info', 'is-error');
    if (!plan) {
      this.alphaHint.classList.add('is-info');
      this.alphaHint.textContent = 'Codec check running …';
    } else {
      if (plan.hintLevel !== 'neutral') this.alphaHint.classList.add(`is-${plan.hintLevel}`);
      this.alphaHint.textContent = plan.hint;
    }

    const warnings = plan ? plan.warnings : [];
    this.warningList.innerHTML = '';
    this.warningList.hidden = warnings.length === 0;
    for (const w of warnings) {
      const li = document.createElement('li');
      li.textContent = w;
      this.warningList.appendChild(li);
    }

    // Capability list.
    if (caps) {
      this.engineHint.textContent = caps.webcodecs
        ? 'WebCodecs (VideoEncoder) is available. The export renders every frame deterministically (t = frame / FPS), even at 4K.'
        : 'WebCodecs is not available. The MediaRecorder fallback (real-time capture) is used.';
      this.capsList.innerHTML = '';
      for (const p of caps.profiles) {
        const li = document.createElement('li');
        li.className = p.supported ? 'supported' : 'unsupported';
        const state = document.createElement('span');
        state.className = 'cap-state';
        state.textContent = p.supported ? '✓' : '✗';
        const label = document.createElement('span');
        label.textContent = p.label;
        if (p.reason) label.title = p.reason;
        const tag = document.createElement('span');
        tag.className = 'cap-tag';
        tag.textContent = p.supported ? (p.alphaCapable ? 'Alpha' : 'no alpha') : 'not available';
        li.append(state, label, tag);
        this.capsList.appendChild(li);
      }
    } else {
      this.engineHint.textContent = 'Checking browser capabilities …';
      this.capsList.innerHTML = '';
    }

    // Button states and disabled controls during export.
    this.startBtn.disabled =
      exporting || ctrl.busyFrames || ctrl.photos.length === 0 || !plan || Boolean(plan.blockingReason);
    this.startBtn.textContent = exporting ? 'Export running …' : 'Start export';
    this.resetBtn.disabled = exporting;
    this.cancelBtn.hidden = !exporting;
    this.closeBtn.disabled = exporting;
    this.closeX.disabled = exporting;
    // Export settings in the panel and in the dialog stay locked while an export runs,
    // so the shown plan cannot drift away from the running export.
    document.querySelectorAll<ControlEl>('[data-setting^="export."]').forEach((el) => {
      el.disabled = exporting;
    });
  }

  onExportProgress(progress: ExportProgress): void {
    const firstProgress = this.progressBlock.hidden;
    this.progressBlock.hidden = false;
    if (firstProgress) {
      // Bring the progress bar into view so the user sees percent, frame and ETA.
      this.progressBlock.scrollIntoView({ block: 'nearest' });
    }
    this.hideResult();
    const percent = Math.round(progress.fraction * 100);
    this.progressFill.style.width = `${(progress.fraction * 100).toFixed(1)}%`;
    this.progressPercent.textContent = `${percent} %`;
    this.progressBarWrap.setAttribute('aria-valuenow', String(percent));
    const phaseLabel: Record<ExportProgress['phase'], string> = {
      prepare: 'Preparing',
      encode: 'Encoding',
      finalize: 'Finalizing',
      done: 'Done',
    };
    this.progressLabel.textContent =
      progress.phase === 'prepare'
        ? phaseLabel.prepare
        : `${phaseLabel[progress.phase]} · frame ${progress.frame} / ${progress.totalFrames}`;
    const eta = progress.etaSeconds !== null && progress.phase !== 'done' ? ` · ETA ${formatSeconds(progress.etaSeconds)}` : '';
    this.progressDetail.textContent = `${progress.message}${eta}`;
    this.exportProgress = progress;
    this.updateTabHint();
  }

  onExportFinished(result: ExportResult | null, error: string | null): void {
    this.exportProgress = null;
    this.updateTabHint();
    this.syncExport();
    this.progressBlock.hidden = true;
    this.resultBox.hidden = false;
    this.resultBox.classList.toggle('is-error', Boolean(error));
    if (error) {
      this.resultBox.textContent = error;
      return;
    }
    if (result) {
      this.resultBox.textContent = `Done: ${result.filename} · ${formatBytes(result.sizeBytes)} · ${formatSeconds(result.elapsedMs / 1000)} export time · ${result.frames} frames · download started automatically.`;
    }
  }

  private hideResult(): void {
    this.resultBox.hidden = true;
    this.resultBox.textContent = '';
    this.resultBox.classList.remove('is-error');
  }

  // -------------------------------------------------------------- chrome/sync

  /** Hides the layout and camera sliders that have no effect in the selected mode. */
  private syncModeSliders(): void {
    const mode = this.ctrl.settings.layout.mode;
    if (this.lastSliderMode === mode) return;
    this.lastSliderMode = mode;
    for (const { el, path } of this.controls) {
      if (!path.startsWith('layout.') && !path.startsWith('camera.')) continue;
      const field = el.closest<HTMLElement>('.field, .check');
      if (field) field.hidden = !isSliderActive(mode, path);
    }
  }

  private syncFrameFields(): void {
    const enabled = this.ctrl.settings.frame.enabled;
    this.frameSection?.classList.toggle('disabled-fields', !enabled);
    this.frameFields.querySelectorAll<ControlEl>('input, select').forEach((el) => {
      el.disabled = !enabled;
    });
    this.frameOffHint.hidden = enabled;
  }

  private syncBackdrop(): void {
    const name = this.ctrl.backgroundName;
    this.bgStatus.textContent = name
      ? `Background image: ${name} · cover fit, no distortion, opaque.`
      : 'No background image: the scene is transparent (checkerboard in the preview).';
    this.bgClear.disabled = !this.ctrl.backgroundBitmap;
  }

  private syncBusy(): void {
    const busy = this.ctrl.busyFrames;
    this.renderStatus.hidden = !busy;
    if (busy) {
      const n = this.ctrl.photos.length;
      this.renderStatusText.textContent = `Generating frames … (${n} photo${n === 1 ? '' : 's'})`;
    }
  }

  private syncChrome(): void {
    const ctrl = this.ctrl;
    const count = ctrl.photos.length;
    this.photoCount.textContent = `${count} / ${MAX_PHOTOS}`;
    this.emptyState.hidden = count > 0;
    this.transport.hidden = count === 0;
    this.sceneInfo.hidden = count === 0;

    const layout = ctrl.layout;
    const cam = ctrl.settings.camera;
    const dist = layout.mode === 'tunnel' ? (layout.period ?? 0) : layout.travel;
    const speed = travelSpeed(layout, cam.duration, cam.speed);
    const flight = flightDuration(cam);
    if (isMotionMode(layout.mode)) {
      this.layoutInfo.textContent = `${layout.cards.length} cards · ${MODE_NAMES[layout.mode]} · ${flight.toFixed(1)} s (speed ${cam.speed.toFixed(2)}×).`;
    } else {
      this.layoutInfo.textContent = `${layout.cards.length} cards in the ${layout.mode === 'tunnel' ? 'tunnel (period ' + dist.toFixed(1) + ' u)' : 'shot (' + dist.toFixed(1) + ' u)'} · camera: ${speed.toFixed(2)} u/s over ${flight.toFixed(1)} s (speed ${cam.speed.toFixed(2)}×).`;
    }

    const bg = ctrl.backgroundBitmap ? 'image' : 'transparent';
    const pages = ctrl.scene.getAtlasTextureCount();
    this.sceneInfo.textContent = `${count} photo${count === 1 ? '' : 's'} · ${layout.cards.length} cards · ${MODE_NAMES[layout.mode]} · ${pages} atlas texture${pages === 1 ? '' : 's'} · background: ${bg}`;
  }

  sync(scopes: ChangeScope[]): void {
    const s = new Set(scopes);
    // A new video format changes the shape of the preview box (main.ts fits the stage).
    const aspect = this.ctrl.settings.export.aspect;
    if (aspect !== this.lastAspect) {
      this.lastAspect = aspect;
      window.dispatchEvent(new Event('resize'));
    }
    if (s.has('photos')) {
      this.renderPhotoList();
    }
    if (s.has('settings')) {
      this.syncSettingsControls();
      this.syncFrameFields();
      this.syncModeSliders();
    }
    if (s.has('backdrop')) this.syncBackdrop();
    if (s.has('photos') || s.has('layout') || s.has('playback') || s.has('busy')) this.syncChrome();
    if (s.has('playback')) this.syncPlayback();
    if (s.has('busy')) {
      this.syncBusy();
      this.syncExport();
    }
    if (s.has('export') || s.has('caps') || s.has('settings')) this.syncExport();
    if (s.has('settings')) {
      // Duration/mode may change the export plan and chrome labels.
      this.syncChrome();
    }
  }

  // -------------------------------------------------------------------- toast

  toast(text: string, kind: 'info' | 'error' = 'info'): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.toggle('is-error', kind === 'error');
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 4200);
  }

  // ----------------------------------------------------------------- keyboard

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      // Any open dialog (export, license) owns the keyboard.
      if (document.querySelector('dialog[open]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Form fields and buttons keep their own keys: Space must still activate a focused button.
      if (ownsKeyboard(e.target)) return;
      if (e.code === 'Space') {
        if (e.repeat) return;
        e.preventDefault();
        this.ctrl.togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.ctrl.seek(this.ctrl.time - 0.25);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.ctrl.seek(this.ctrl.time + 0.25);
      } else if (e.key === 'l' || e.key === 'L') {
        if (e.repeat) return;
        this.ctrl.setLoop(!this.ctrl.loop);
      } else if (e.key === 'f' || e.key === 'F') {
        if (e.repeat) return;
        this.ctrl.setSetting('frame.enabled', !this.ctrl.settings.frame.enabled);
      }
    });
  }
}

const MODE_NAMES: Record<LayoutMode, string> = {
  tunnel: 'Endless tunnel',
  shot: 'Finite shot',
  rain: 'Rain',
  pile: 'Pile',
  orbit: 'Orbit',
  carousel: 'Carousel',
  bloom: 'Bloom',
  wave: 'Wave',
  warp: 'Warp',
  flipbook: 'Flipbook',
  vortex: 'Vortex',
  ferris: 'Ferris wheel',
  drift: 'Drift',
};

function fmtTime(time: number, tenths: boolean): string {
  const t = Math.max(0, time);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  if (tenths) {
    const whole = Math.floor(s);
    const frac = Math.floor((s - whole) * 10);
    return `${m}:${String(whole).padStart(2, '0')}.${frac}`;
  }
  return `${m}:${String(Math.floor(s)).padStart(2, '0')}`;
}
