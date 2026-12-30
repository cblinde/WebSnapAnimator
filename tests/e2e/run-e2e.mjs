#!/usr/bin/env node
// SPDX-License-Identifier: MIT
/**
 * End-to-end browser test for Web Snap Animator.
 *
 *   node tests/e2e/run-e2e.mjs            (or: npm run test:e2e)
 *
 * Starts the bundled mini server on a free port, drives the built app in the
 * locally installed Chrome/Chromium (playwright-core, no browser download) and
 * validates real exports with ffprobe/ffmpeg. Screenshots, exported videos and
 * report.json are written to tests/e2e/artifacts/.
 */
import { chromium } from 'playwright-core';
import { fixtureFiles as requiredFixtures, generateFixtures, photoFiles } from '../fixtures/make-fixtures.mjs';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const fixtures = path.join(root, 'tests', 'fixtures');
const artifacts = path.join(here, 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) {
  console.error('No Chrome/Chromium/Edge found. Set CHROME_PATH.');
  process.exit(2);
}

if (!requiredFixtures.every((f) => fs.existsSync(path.join(fixtures, f)))) {
  console.log('Test images missing. Generating them with ffmpeg ...');
  if (generateFixtures(true) > 0) {
    console.error('Could not generate the test images. ffmpeg must be installed.');
    process.exit(2);
  }
}

const PORT = Number(process.env.E2E_PORT || 5199);
const BASE = `http://127.0.0.1:${PORT}/`;

// ---------------------------------------------------------------- helpers

const results = [];
let failed = 0;
function check(condition, message) {
  if (!condition) throw new Error(message);
}
async function test(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`  PASS  ${name} (${Date.now() - started} ms)`);
  } catch (err) {
    failed++;
    results.push({ name, ok: false, ms: Date.now() - started, error: err instanceof Error ? err.message : String(err) });
    console.log(`  FAIL  ${name} (${Date.now() - started} ms)\n        ${err instanceof Error ? err.message : String(err)}`);
  }
}
function section(title) {
  console.log(`\n== ${title}`);
}
function near(a, b, tol) {
  return Math.abs(a - b) <= tol;
}
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, ...opts });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
function hasFfmpeg() {
  return run('ffprobe', ['-version']).status === 0 && run('ffmpeg', ['-version']).status === 0;
}
function ffprobe(file) {
  const r = run('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file]);
  check(r.status === 0, `ffprobe failed: ${r.stderr}`);
  return JSON.parse(r.stdout);
}
function alphaPlaneStats(file, frames) {
  const sel = frames.map((n) => `eq(n\\,${n})`).join('+');
  const r = run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-c:v', 'libvpx-vp9', '-i', file,
    '-vf', `select='${sel}',alphaextract,signalstats,metadata=print:file=-`,
    '-vsync', '0', '-f', 'null', '-',
  ]);
  check(r.status === 0, `alpha decode failed: ${r.stderr}`);
  const stats = [];
  let cur = null;
  for (const line of r.stdout.split(/\r?\n/)) {
    if (line.startsWith('frame:')) {
      cur = {};
      stats.push(cur);
    } else if (cur && line.includes('signalstats.YMIN=')) cur.ymin = Number(line.split('=')[1]);
    else if (cur && line.includes('signalstats.YMAX=')) cur.ymax = Number(line.split('=')[1]);
  }
  return stats;
}
function cornerPixels(file, time = 0.2) {
  const r = spawnSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-ss', String(time), '-i', file, '-frames:v', '1',
    '-vf', 'crop=12:12:0:0,scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ], { encoding: 'buffer', maxBuffer: 1024 * 1024 });
  const tl = [r.stdout[0], r.stdout[1], r.stdout[2]];
  const r2 = spawnSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-ss', String(time), '-i', file, '-frames:v', '1',
    '-vf', 'crop=12:12:iw-12:ih-12,scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ], { encoding: 'buffer', maxBuffer: 1024 * 1024 });
  const br = [r2.stdout[0], r2.stdout[1], r2.stdout[2]];
  return { tl, br };
}
function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function colorNear(actual, expected, tol = 28) {
  return actual.every((v, i) => Math.abs(v - expected[i]) <= tol);
}
function fileB64(name) {
  return fs.readFileSync(path.join(fixtures, name)).toString('base64');
}

// ------------------------------------------------------------- test server

const server = spawn(process.execPath, [path.join(root, 'server', 'serve.mjs'), `--port=${PORT}`, '--no-open'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not start');
}
await waitForServer();

// ----------------------------------------------------------------- browser

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
});
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
const externalRequests = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) externalRequests.push(u);
});

const snap = async (name) => page.screenshot({ path: path.join(artifacts, name) });
const state = (fn, arg) => page.evaluate(fn, arg);
const setSetting = (pathName, value) => page.evaluate(([p, v]) => window.__polaroidApp.controller.setSetting(p, v), [pathName, value]);
const setExport = (resolution, fps, profile, alphaMode) =>
  page.evaluate(({ resolution, fps, profile, alphaMode }) => {
    const c = window.__polaroidApp.controller;
    c.setSetting('export.resolution', resolution);
    c.setSetting('export.fps', fps);
    c.setSetting('export.profile', profile);
    if (alphaMode) c.setSetting('export.alphaMode', alphaMode);
  }, { resolution, fps, profile, alphaMode: alphaMode ?? null });
const waitFramesReady = (expected, timeout = 90000) =>
  page.waitForFunction((n) => {
    const c = window.__polaroidApp?.controller;
    return c && c.photos.length === n && !c.busyFrames && c.frames.length === n && c.scene.getCardCount() === n;
  }, expected, { timeout });
const waitCaps = () =>
  page.waitForFunction(() => {
    const c = window.__polaroidApp?.controller;
    return c && c.getPlan() !== null;
  }, null, { timeout: 30000 });
const openDialog = async () => {
  await waitCaps();
  await page.click('#btn-export-top');
  await page.waitForSelector('#export-dialog[open]');
  await page.waitForFunction(() => window.__polaroidApp.controller.getPlan() !== null);
  await page.waitForTimeout(150);
};
const closeDialog = async () => {
  await page.waitForFunction(() => !window.__polaroidApp.controller.exporting, null, { timeout: 300000 });
  if (await page.locator('#export-dialog').evaluate((d) => d.open)) {
    await page.click('#btn-export-close');
    await page.waitForFunction(() => !document.getElementById('export-dialog').open);
  }
};
const readDialogText = () =>
  page.evaluate(() => ({
    summary: document.getElementById('export-plan-summary')?.textContent ?? '',
    hint: document.getElementById('export-alpha-hint')?.textContent ?? '',
    hintClass: document.getElementById('export-alpha-hint')?.className ?? '',
    warnings: [...document.querySelectorAll('#export-warnings li')].map((li) => li.textContent),
    startDisabled: document.getElementById('btn-export-start')?.disabled,
    startText: document.getElementById('btn-export-start')?.textContent,
    result: document.getElementById('export-result')?.textContent ?? '',
    resultHidden: document.getElementById('export-result')?.hidden,
    progressHidden: document.getElementById('export-progress-block')?.hidden,
  }));

async function runExport(fileName, { timeout = 600000, verifyProgress = false, during } = {}) {
  if (verifyProgress) {
    await page.evaluate(() => {
      const c = window.__polaroidApp.controller;
      window.__progress = [];
      if (!c.view.__origProgress) c.view.__origProgress = c.view.onExportProgress.bind(c.view);
      c.view.onExportProgress = (p) => {
        window.__progress.push({ phase: p.phase, frame: p.frame, fraction: p.fraction, eta: p.etaSeconds });
        c.view.__origProgress(p);
      };
    });
  }
  const downloadPromise = page.waitForEvent('download', { timeout });
  await page.click('#btn-export-start');
  if (during) await during();
  const download = await downloadPromise;
  const file = path.join(artifacts, fileName);
  await download.saveAs(file);
  await closeDialog();
  const progress = verifyProgress ? await state(() => window.__progress) : null;
  return { file, suggested: download.suggestedFilename(), progress };
}

// ================================================================ TESTS

await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => Boolean(window.__polaroidApp));
await page.waitForTimeout(500);

const info0 = await state(() => {
  const c = window.__polaroidApp.controller;
  const gl = c.scene.renderer.getContext();
  return {
    webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
    alpha: gl.getContextAttributes()?.alpha,
    premultiplied: gl.getContextAttributes()?.premultipliedAlpha,
    preserve: gl.getContextAttributes()?.preserveDrawingBuffer,
    background: c.scene.scene.background,
    version: document.getElementById('version-badge')?.textContent,
    title: document.title,
  };
});

section('Basics');
await test('App starts: version, empty state, no error', async () => {
  check(info0.version === 'v0.20.0', `Versionsbadge: ${info0.version}`);
  check(info0.background === null, 'scene.background must be null (transparent)');
  check(await page.locator('#empty-state').isVisible(), 'Empty state visible');
  check(await page.locator('#transport').isHidden(), 'Transport hidden with 0 photos');
  check(info0.title === 'Web Snap Animator', 'Title');
});
await test('Renderer: Alpha, premultipliedAlpha=false, preserveDrawingBuffer=true, WebGL2', async () => {
  check(info0.alpha === true, 'alpha must be true');
  check(info0.premultiplied === false, 'premultipliedAlpha must be false');
  check(info0.preserve === true, 'preserveDrawingBuffer must be true');
  check(info0.webgl2 === true, 'WebGL2 expected');
});
await snap('01_empty.png');

section('Photo upload & polaroid frames');
const fixtureFiles = photoFiles.map((f) => path.join(fixtures, f));

await test('File picker: 7 images (JPEG/PNG/WebP/AVIF) + 1 invalid file', async () => {
  await page.setInputFiles('#file-input', [...fixtureFiles, path.join(fixtures, 'not_an_image.txt')]);
  await waitFramesReady(7);
  const s = await page.evaluate(() => {
    const c = window.__polaroidApp.controller;
    return {
      names: c.photos.map((p) => p.name),
      dims: c.photos.map((p) => [p.width, p.height]),
      frames: c.frames.map((f) => ({ w: f.width, h: f.height, aspect: f.aspect })),
      cards: c.scene.getCardCount(),
      atlas: c.scene.getAtlasTextureCount(),
      emptyHidden: document.getElementById('empty-state').hidden,
      transportVisible: !document.getElementById('transport').hidden,
      toast: document.getElementById('toast').textContent,
      toastError: document.getElementById('toast').classList.contains('is-error'),
      count: document.getElementById('photo-count').textContent,
      listItems: document.querySelectorAll('#photo-list .photo-item').length,
    };
  });
  check(s.names.length === 7, `expected 7 photos, got ${s.names.length}`);
  check(s.names[5] === 'photo_avif_06.avif', 'AVIF must be loaded');
  check(s.dims[5][0] === 1400 && s.dims[5][1] === 933, `AVIF dimensions: ${s.dims[5]}`);
  check(s.cards === 7 && s.atlas >= 1, `cards/atlas: ${s.cards}/${s.atlas}`);
  check(s.emptyHidden && s.transportVisible, 'UI must show photos');
  check(s.toast.includes('7 photos added') && s.toast.includes('skipped') && s.toastError, `Toast: ${s.toast}`);
  check(s.listItems === 7 && s.count === '7 / 400', `List: ${s.listItems}, count: ${s.count}`);
});
await test('Frames: aspect ratio kept, portrait/landscape mixed, caption band at the bottom', async () => {
  const s = await state(() => {
    const c = window.__polaroidApp.controller;
    return {
      frames: c.frames.map((f) => ({ w: f.width, h: f.height, aspect: f.aspect, canvasW: f.canvas.width, canvasH: f.canvas.height })),
      photos: c.photos.map((p) => ({ w: p.width, h: p.height, name: p.name })),
    };
  });
  const expectPhotoAspect = (i) => s.photos[i].w / s.photos[i].h;
  const expectFrame = (i) => {
    // longSide 1024, border 1: side = round(1024*0.055) = 56, bottom = 168 (caption #..)
    const pw = Math.round(1024 * (s.photos[i].w / Math.max(s.photos[i].w, s.photos[i].h)));
    const ph = Math.round(1024 * (s.photos[i].h / Math.max(s.photos[i].w, s.photos[i].h)));
    const side = Math.round(1024 * 0.055);
    // Top/side border = side, bottom border = 3 * side (caption band).
    return { w: pw + side * 2, h: ph + side * 4, photoAspect: pw / ph };
  };
  for (let i = 0; i < 7; i++) {
    const f = s.frames[i];
    const e = expectFrame(i);
    check(f.canvasW === e.w && f.canvasH === e.h, `Frame ${i}: ${f.canvasW}x${f.canvasH}, expected ${e.w}x${e.h}`);
    // The photo area inside the frame keeps the exact photo aspect.
    check(near(e.photoAspect, expectPhotoAspect(i), 0.004), `Photo aspect ratio ${i} changed: ${e.photoAspect} vs ${expectPhotoAspect(i)}`);
  }
  check(s.frames[0].aspect > 1.15, `Landscape frame: ${s.frames[0].aspect}`);
  check(s.frames[1].aspect < 0.75, `Portrait frame: ${s.frames[1].aspect}`);
  check(s.frames[3].aspect > 1.3, `Wide frame: ${s.frames[3].aspect}`);
});
await test('Frames off: borderless card with original aspect ratio; back on', async () => {
  const before = await state(() => window.__polaroidApp.controller.scene.getStats());
  await setSetting('frame.enabled', false);
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return c.frames.length === 7 && !c.busyFrames && c.frames[0].aspect > 1.45 && c.settings.frame.enabled === false;
  }, null, { timeout: 20000 });
  const off = await state(() => {
    const c = window.__polaroidApp.controller;
    return {
      f0: { w: c.frames[0].width, h: c.frames[0].height, aspect: c.frames[0].aspect },
      f1: { aspect: c.frames[1].aspect },
      hintVisible: !document.getElementById('frame-off-hint').hidden,
      fieldsDisabled: [...document.querySelectorAll('#frame-fields input, #frame-fields select')].every((el) => el.disabled),
      stats: c.scene.getStats(),
    };
  });
  check(off.f0.w === 1024 && off.f0.h === 683, `Borderless: ${off.f0.w}x${off.f0.h}`);
  check(near(off.f0.aspect, 1600 / 1067, 0.002), `Borderless landscape: ${off.f0.aspect}`);
  check(near(off.f1.aspect, 1067 / 1600, 0.002), `Borderless portrait: ${off.f1.aspect}`);
  check(off.hintVisible && off.fieldsDisabled, 'Frames-off hint and disabled fields');
  check(off.stats.texturesDisposed > before.texturesDisposed && off.stats.materialsDisposed > before.materialsDisposed && off.stats.geometriesDisposed > before.geometriesDisposed, `Dispose counters: ${JSON.stringify(off.stats)}`);
  await page.waitForTimeout(150);
  await snap('03_frames_off.png');
  await setSetting('frame.enabled', true);
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return c.frames.length === 7 && !c.busyFrames && c.frames[0].aspect > 1.2 && c.frames[0].aspect < 1.3 && c.settings.frame.enabled === true;
  }, null, { timeout: 20000 });
});
await test('Frame parameters live: border width, paper color, caption, gloss', async () => {
  const base = await state(() => ({ f0: { w: window.__polaroidApp.controller.frames[0].width, h: window.__polaroidApp.controller.frames[0].height } }));
  await page.locator('[data-setting="frame.border"]').first().fill('2');
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return !c.busyFrames && c.settings.frame.border === 2 && c.frames[0].width > 1150;
  }, null, { timeout: 20000 });
  const thick = await state(() => ({ w: window.__polaroidApp.controller.frames[0].width, h: window.__polaroidApp.controller.frames[0].height }));
  check(thick.w === 1024 + 2 * Math.round(1024 * 0.055 * 2), `Border width 2: width ${thick.w}`);
  check(thick.h > base.f0.h, 'Height must grow with the border width');

  await page.locator('[data-setting="frame.caption"]').first().selectOption('filename');
  await page.waitForFunction(() => !window.__polaroidApp.controller.busyFrames && window.__polaroidApp.controller.settings.frame.caption === 'filename', null, { timeout: 20000 });
  const capName = await state(() => window.__polaroidApp.controller.frames[0].width);
  check(capName === thick.w, 'Caption does not change the card size');

  await page.locator('[data-setting="frame.paperColor"]').first().evaluate((el) => {
    el.value = '#ffeedd';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() => !window.__polaroidApp.controller.busyFrames && window.__polaroidApp.controller.settings.frame.paperColor === '#ffeedd', null, { timeout: 20000 });
  await page.locator('[data-setting="frame.gloss"]').first().fill('1');
  await page.waitForFunction(() => !window.__polaroidApp.controller.busyFrames && window.__polaroidApp.controller.settings.frame.gloss === 1, null, { timeout: 20000 });
  const mat = await state(() => {
    const c = window.__polaroidApp.controller;
    const mesh = c.scene.getCardMesh(0);
    return { roughness: mesh.material.roughness, influence: mesh.material.map?.anisotropy };
  });
  check(near(mat.roughness, 0.5, 0.001), `Gloss 1 → roughness 0.5, is ${mat.roughness}`);
  // Reset to defaults for the following tests.
  await page.evaluate(() => {
    const c = window.__polaroidApp.controller;
    c.setSetting('frame.border', 1);
    c.setSetting('frame.caption', 'index');
    c.setSetting('frame.paperColor', '#f6f3ec');
    c.setSetting('frame.gloss', 0.35);
  });
  await page.waitForFunction(() => !window.__polaroidApp.controller.busyFrames && window.__polaroidApp.controller.frames[0].width === 1136, null, { timeout: 20000 });
});

section('Order & management');
await test('Shuffle, reverse, move, remove (with dispose and rebuild)', async () => {
  const before = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  await page.locator('[data-action="shuffle"]').click();
  await page.waitForFunction((b) => window.__polaroidApp.controller.photos.map((p) => p.name).join() !== b.join(), before, { timeout: 5000 }).catch(() => {});
  const shuffled = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  check(shuffled.slice().sort().join() === before.slice().sort().join(), 'Shuffle must not lose photos');
  await page.locator('[data-action="reverse"]').click();
  await page.waitForFunction((s) => window.__polaroidApp.controller.photos.map((p) => p.name).join() === s.slice().reverse().join(), shuffled);
  const reversed = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  await page.evaluate(() => window.__polaroidApp.controller.movePhoto(0, 2));
  const moved = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  check(moved[2] === reversed[0] && moved[0] === reversed[1] && moved[1] === reversed[2], `Move: ${moved.join(' | ')}`);
  await waitFramesReady(7);
  // Remove via list button (third item after move).
  const removedName = moved[2];
  await page.locator('#photo-list .photo-item').nth(2).locator('[data-remove]').click();
  await waitFramesReady(6);
  const after = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  check(after.length === 6 && !after.includes(removedName), 'Removed photo must disappear');
  check(await page.locator('#photo-list .photo-item').count() === 6, 'List must show 6 entries');
});

section('Spatial layout & camera');
await test('Seed: deterministic, reroll changes the layout, restoring the seed restores the layout', async () => {
  const a = await state(() => JSON.parse(JSON.stringify(window.__polaroidApp.controller.layout.cards)));
  await setSetting('layout.seed', 123456);
  await page.waitForTimeout(80);
  const b = await state(() => JSON.parse(JSON.stringify(window.__polaroidApp.controller.layout.cards)));
  check(JSON.stringify(a) !== JSON.stringify(b), 'Another seed must give another layout');
  const meshPos = await state(() => {
    const c = window.__polaroidApp.controller;
    return c.scene.getCardMesh(0).position.toArray();
  });
  const card0 = await state(() => { const p = window.__polaroidApp.controller.layout.cards[0]; return [p.x, p.y, p.z]; });
  check(meshPos.every((v, i) => near(v, card0[i], 1e-6)), 'Mesh position must match the layout');
  await page.locator('[data-action="reroll-seed"]').click();
  await page.waitForTimeout(80);
  const seeded = await state(() => window.__polaroidApp.controller.settings.layout.seed);
  check(seeded !== 123456, 'Reroll must change the seed');
  await setSetting('layout.seed', 123456);
  await page.waitForTimeout(80);
  const c = await state(() => JSON.parse(JSON.stringify(window.__polaroidApp.controller.layout.cards)));
  check(JSON.stringify(b) === JSON.stringify(c), 'Same seed must give the same layout');
  await setSetting('layout.seed', 4711);
});
await test('Spread, spacing, tilt, scale, mode apply live', async () => {
  const t0 = await state(() => {
    const c = window.__polaroidApp.controller;
    return { period: c.layout.period, cards: JSON.parse(JSON.stringify(c.layout.cards)), info: document.getElementById('layout-info').textContent };
  });
  check(t0.period !== null, 'Tunnel: period must be set');
  check(t0.info.includes('in the tunnel'), `Info text: ${t0.info}`);
  const shotOptions = await page.locator('[data-setting="layout.mode"] option[value="shot"]').count();
  check(shotOptions === 0, 'Mode menu has no Finite shot option');
  await setSetting('layout.spacing', 5);
  await page.waitForTimeout(80);
  const t1 = await state(() => { const l = window.__polaroidApp.controller.layout; return { period: l.period, z0: l.cards[0].z, cards: l.cards.length }; });
  check(near(t1.period, 5 * 6, 1e-6) && near(t1.z0, -2.5, 1e-6), `Depth spacing: ${JSON.stringify(t1)}`);
  // Camera never clashes with a card centre in the tunnel: clearance ellipse holds.
  const clearanceOk = await state(() => {
    const c = window.__polaroidApp.controller;
    const l = c.layout;
    return l.cards.every((p) => Math.hypot(p.x / l.clearanceX, p.y / l.clearanceY) >= 0.999);
  });
  check(clearanceOk, 'Cards outside the camera clearance');
  await setSetting('layout.spacing', 3.4);
  await setSetting('layout.seed', 4711);
});
await test('Transport: play/pause, timeline scrubbing, loop toggle, keyboard', async () => {
  await setSetting('camera.duration', 4);
  await page.locator('#btn-play').click();
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return c.playing && c.time > 0.25;
  }, null, { timeout: 6000 });
  const playing = await state(() => ({ playing: window.__polaroidApp.controller.playing, time: window.__polaroidApp.controller.time, label: document.getElementById('btn-play').textContent }));
  check(playing.playing && playing.time > 0.25, `Play: ${JSON.stringify(playing)}`);
  check(playing.label === '❚❚', `Play label: ${playing.label}`);
  // Scrub via the timeline input (real DOM event).
  await page.locator('#timeline').evaluate((el) => { el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const scrubbed = await state(() => window.__polaroidApp.controller.time);
  check(near(scrubbed, 2, 0.6), `Scrub time: ${scrubbed}`);
  await page.locator('#btn-play').click();
  const paused = await state(() => window.__polaroidApp.controller.playing);
  check(paused === false, 'Pause');
  // Loop off: playback stops at the end.
  await page.locator('#loop-toggle').uncheck();
  await page.locator('#btn-play').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.playing === false, null, { timeout: 8000 });
  const ended = await state(() => ({ time: window.__polaroidApp.controller.time, dur: window.__polaroidApp.controller.settings.camera.duration }));
  check(near(ended.time, ended.dur, 1e-6), `End without loop: ${JSON.stringify(ended)}`);
  // Loop on + tunnel wraps around.
  await page.locator('#loop-toggle').check();
  await page.evaluate(() => window.__polaroidApp.controller.seek(3.85));
  await page.locator('#btn-play').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.time < 1.5 && window.__polaroidApp.controller.playing, null, { timeout: 5000 });
  // Keyboard: Space pauses.
  await page.locator('#stage').click({ position: { x: 30, y: 80 } });
  await page.keyboard.press('Space');
  const kbd = await state(() => ({ playing: window.__polaroidApp.controller.playing, loop: window.__polaroidApp.controller.loop }));
  check(kbd.playing === false, 'Space must pause');
  await page.keyboard.press('f');
  check((await state(() => window.__polaroidApp.controller.settings.frame.enabled)) === false, 'F switches frames off');
  await page.keyboard.press('f');
  await waitFramesReady(6);
  await page.waitForTimeout(300);
  await page.keyboard.press('l');
  check((await state(() => window.__polaroidApp.controller.loop)) === false, 'L toggles the loop');
  await page.keyboard.press('l');
  await setSetting('camera.duration', 6);
  await page.evaluate(() => window.__polaroidApp.controller.seek(0));
  await page.waitForTimeout(150);
  await snap('02_loaded.png');
});

section('Drag & drop, background image');
await test('Drag & drop: overlay appears, file is added as a photo', async () => {
  const b64 = fileB64('photo_landscape_07.jpg');
  await page.evaluate((data) => {
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], 'drag_drop_foto.jpg', { type: 'image/jpeg' });
    const dt = new DataTransfer();
    dt.items.add(file);
    window.__dt = dt;
    window.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
    window.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, b64);
  check(await page.locator('#drop-overlay').isVisible(), 'Drop overlay must be visible');
  await page.evaluate(() => {
    window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt }));
  });
  await waitFramesReady(7);
  const s = await state(() => ({
    names: window.__polaroidApp.controller.photos.map((p) => p.name),
    overlayHidden: document.getElementById('drop-overlay').hidden,
    cards: window.__polaroidApp.controller.scene.getCardCount(),
  }));
  check(s.names.includes('drag_drop_foto.jpg'), 'Dropped file must be in the list');
  check(s.overlayHidden && s.cards === 7, `Overlay/cards: ${JSON.stringify(s)}`);
});
await test('Background image: cover backdrop, opaque export plan, removing restores transparency', async () => {
  await page.setInputFiles('#bg-input', path.join(fixtures, 'bg_sky.jpg'));
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap !== null, null, { timeout: 10000 });
  await setSetting('camera.duration', 6);
  await page.evaluate(() => window.__polaroidApp.controller.seek(1.2));
  await page.waitForTimeout(350);
  const withBg = await state(() => {
    const c = window.__polaroidApp.controller;
    return {
      name: c.backgroundName,
      status: document.getElementById('bg-status').textContent,
      plan: c.getPlan() ? { profile: c.getPlan().profile.id, transparent: c.getPlan().transparent, matte: c.getPlan().matteColor } : null,
      hasBackdropMesh: c.scene.camera.children.some((o) => o.renderOrder === -100),
      backdropDepth: c.scene.camera.children.find((o) => o.renderOrder === -100)?.position.z ?? null,
      sceneBackground: c.scene.scene.background,
    };
  });
  check(withBg.name === 'bg_sky.jpg' && withBg.hasBackdropMesh && withBg.backdropDepth < 0, 'Backdrop mesh must exist as a camera child');
  check(withBg.status.includes('bg_sky.jpg'), `Status: ${withBg.status}`);
  check(withBg.sceneBackground === null, 'scene.background stays null (the backdrop is a mesh)');
  check(withBg.plan && withBg.plan.profile === 'mp4-avc' && withBg.plan.transparent === false && withBg.plan.matte === null, `Plan with background: ${JSON.stringify(withBg.plan)}`);
  await page.waitForTimeout(350);
  await snap('04_background.png');
  // Remove background again → transparent plan.
  await page.locator('#btn-bg-clear').click();
  await waitCaps();
  const without = await state(() => {
    const c = window.__polaroidApp.controller;
    return {
      bg: c.backgroundBitmap,
      plan: c.getPlan() ? { profile: c.getPlan().profile.id, transparent: c.getPlan().transparent } : null,
      hasBackdropMesh: c.scene.camera.children.some((o) => o.renderOrder === -100),
    };
  });
  check(without.bg === null && !without.hasBackdropMesh, 'Backdrop must be removed');
  check(without.plan && without.plan.profile === 'webm-vp9' && without.plan.transparent === true, `Plan without background: ${JSON.stringify(without.plan)}`);
});

const HAS_FFMPEG = hasFfmpeg();
console.log(`\nffprobe/ffmpeg available: ${HAS_FFMPEG}`);

const VIDEO = {
  alphaHd: path.join(artifacts, 'alpha_hd_720p_vp9.webm'),
  mp4Fhd: path.join(artifacts, 'opaque_fhd_1080p_h264_bg.mp4'),
  matteHd: path.join(artifacts, 'matte_hd_720p_h264.mp4'),
  uhd: path.join(artifacts, 'opaque_4k_2160p_vp9.webm'),
  recorder: path.join(artifacts, 'recorder_hd_720p.webm'),
};

section('Video export (WebCodecs + muxer)');
await test('Dialog: capabilities, plan, alpha hint, start button', async () => {
  await setExport('hd', 30, 'auto', 'auto');
  await openDialog();
  const d = await readDialogText();
  const caps = await state(() => window.__polaroidApp.controller.caps);
  check(caps.webcodecs === true, 'WebCodecs must be available');
  const byId = Object.fromEntries(caps.profiles.map((p) => [p.id, p]));
  check(byId['webm-vp9'].supported && byId['webm-vp9'].alphaCapable, 'VP9 with alpha must be supported');
  check(byId['mp4-avc'].supported && !byId['mp4-avc'].alphaCapable, 'H.264 without alpha');
  check(byId['mediarecorder'].supported, 'MediaRecorder fallback available');
  check(d.summary.includes('1280×720') && d.summary.includes('30 fps') && d.summary.includes('with alpha channel') && d.summary.includes('WebM · VP9'), `Summary: ${d.summary}`);
  check(d.hint.includes('Transparency on') && !d.hintClass.includes('is-warn'), `Alpha-Hint: ${d.hint}`);
  check(d.startDisabled === false, 'Start button must be active');
  const listCount = await page.locator('#export-caps li').count();
  check(listCount === 6, `Capability list: ${listCount}`);
  await snap('05_export_dialog.png');

  // Explicit non-alpha profile without background: the dialog must warn clearly and
  // announce the replacement background (never silently render black).
  await page.locator('#export-controls-dialog [data-setting="export.profile"]').selectOption('mp4-avc');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mp4-avc'; });
  const warn = await readDialogText();
  check(warn.hintClass.includes('is-warn') && /no alpha/i.test(warn.hint) && warn.hint.includes('#101014'), `Alpha warning: ${warn.hint}`);
  check(warn.summary.includes('replacement background #101014'), `Plan with matte: ${warn.summary}`);
  check((await page.locator('#export-controls-panel [data-setting="export.profile"]').inputValue()) === 'mp4-avc', 'Panel and dialog controls must be in sync');
  await page.locator('#export-controls-dialog [data-setting="export.profile"]').selectOption('auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'webm-vp9' && p.transparent === true; });
  const back = await readDialogText();
  check(back.hint.includes('Transparency on') && !back.hintClass.includes('is-warn'), `Hint after switching back: ${back.hint}`);
});

await test('Export 1: HD 1280×720, 30 fps, 2 s, WebM VP9 with real alpha + progress + auto download', async () => {
  await setSetting('camera.duration', 2);
  await waitCaps();
  await page.evaluate(() => { window.__polaroidApp.controller.resetExportResult(); });
  const beforeViewport = await state(() => window.__polaroidApp.controller.scene.getViewport());
  const { file, suggested, progress } = await runExport('alpha_hd_720p_vp9.webm', { verifyProgress: true });
  check(suggested === 'web-snap-animator_1280x720_30fps_webm-vp9_alpha.webm', `File name: ${suggested}`);
  check(fs.statSync(file).size > 20_000, 'File too small');
  const d = await readDialogText();
  check(d.result.includes('Done:') && d.result.includes('download started automatically'), `Result: ${d.result}`);
  check(progress.some((p) => p.phase === 'encode') && progress[progress.length - 1].phase === 'done', `Progress phases: ${progress.map((p) => p.phase).join(',')}`);
  const framesSeen = progress.filter((p) => p.phase === 'encode' || p.phase === 'finalize').map((p) => p.frame);
  check(Math.max(...framesSeen) === 60, `Progress up to frame 60: ${Math.max(...framesSeen)}`);
  check(progress.some((p) => p.fraction > 0.3 && p.fraction < 0.7 && p.eta !== null), 'ETA must be provided during the export');
  const afterViewport = await state(() => {
    const c = window.__polaroidApp.controller;
    return { viewport: c.scene.getViewport(), canvasW: c.scene.canvas.width, canvasH: c.scene.canvas.height, stage: [document.getElementById('stage').clientWidth, document.getElementById('stage').clientHeight], exporting: c.exporting };
  });
  check(afterViewport.exporting === false, 'Export must be finished');
  check(afterViewport.viewport.width === beforeViewport.width && afterViewport.viewport.dpr === beforeViewport.dpr, `Preview viewport restored: ${JSON.stringify(afterViewport.viewport)} vs ${JSON.stringify(beforeViewport)}`);
  check(afterViewport.canvasW === afterViewport.stage[0] && afterViewport.canvasH === afterViewport.stage[1], `Canvas size after export: ${afterViewport.canvasW}x${afterViewport.canvasH} vs Stage ${afterViewport.stage}`);
  check(afterViewport.viewport.width === afterViewport.stage[0], 'Viewport width = stage width');
  await page.waitForTimeout(250);
  await snap('06_after_alpha_export.png');
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9', `Codec: ${v.codec_name}`);
    check(v.width === 1280 && v.height === 720, `Resolution: ${v.width}x${v.height}`);
    check(v.r_frame_rate === '30/1' && v.avg_frame_rate === '30/1', `FPS: ${v.r_frame_rate}/${v.avg_frame_rate}`);
    check(Number(v.nb_read_frames) === 60, `Frames: ${v.nb_read_frames}`);
    check(near(Number(p.format.duration), 2, 0.05), `Duration: ${p.format.duration}`);
    check(p.format.format_name.includes('webm'), `Container: ${p.format.format_name}`);
    check(v.tags?.alpha_mode === '1', `alpha_mode tag missing: ${JSON.stringify(v.tags)}`);
    const stats = alphaPlaneStats(file, [0, 15, 30, 45, 59]);
    check(stats.length === 5, `Alpha frames decoded: ${stats.length}`);
    for (const s of stats) {
      check(s.ymin !== undefined && s.ymin <= 8, `Alpha must contain transparent pixels (YMIN=${s.ymin})`);
      check(s.ymax !== undefined && s.ymax >= 240, `Alpha must contain opaque cards (YMAX=${s.ymax})`);
    }
    const probePath = file.replace(/\.webm$/, '_frame30.png');
    const ex = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-c:v', 'libvpx-vp9', '-i', file, '-vf', 'select=eq(n\\,30)', '-frames:v', '1', probePath]);
    check(ex.status === 0, `Frame extraction: ${ex.stderr}`);
  }
});

await test('Export 2: Full HD 1920×1080, 30 fps, H.264/MP4, background image (opaque)', async () => {
  await page.setInputFiles('#bg-input', path.join(fixtures, 'bg_sky.jpg'));
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap !== null, null, { timeout: 10000 });
  await setSetting('camera.duration', 1.5);
  await setExport('fhd', 30, 'auto', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mp4-avc' && p.frames === 45; }, null, { timeout: 30000 });
  await openDialog();
  const d = await readDialogText();
  check(d.summary.includes('1920×1080') && d.summary.includes('MP4 · H.264') && d.summary.includes('opaque (background image)'), `Summary: ${d.summary}`);
  check(d.hint.includes('Background image active'), `Hint: ${d.hint}`);
  const { file, suggested } = await runExport('opaque_fhd_1080p_h264_bg.mp4');
  check(suggested === 'web-snap-animator_1920x1080_30fps_mp4-avc.mp4', `File name: ${suggested}`);
  await snap('07_background_export_done.png');
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'h264', `Codec: ${v.codec_name}`);
    check(v.width === 1920 && v.height === 1080, `Resolution: ${v.width}x${v.height}`);
    check(Number(v.nb_read_frames) === 45, `Frames: ${v.nb_read_frames}`);
    check(near(Number(p.format.duration), 1.5, 0.06), `Duration: ${p.format.duration}`);
    check(!v.tags?.alpha_mode, 'MP4 H.264 must not carry an alpha tag');
    const corners = cornerPixels(file, 0.5);
    const matte = hexToRgb('#101014');
    const bgColor = corners.tl;
    // Background image pixels are not the matte colour and not transparent black.
    check(!colorNear(bgColor, matte, 6), `Corner should be background image, not matte: ${bgColor}`);
    check(bgColor.some((c) => c > 12), `Corner must not be black/transparent: ${bgColor}`);
    const ex = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '0.7', '-i', file, '-frames:v', '1', path.join(artifacts, 'opaque_fhd_frame.png')]);
    check(ex.status === 0, `Frame extraction: ${ex.stderr}`);
  }
  await page.locator('#btn-bg-clear').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap === null, null, { timeout: 5000 });
});

await test('Export 3: HD 1280×720, 24 fps, 1 s, opaque replacement background (matte) instead of alpha', async () => {
  await setSetting('camera.duration', 1);
  await setExport('hd', 24, 'auto', 'opaque');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mp4-avc' && p.frames === 24 && p.matteColor !== null; }, null, { timeout: 30000 });
  await openDialog();
  const d = await readDialogText();
  check(d.summary.includes('1280×720') && d.summary.includes('24 frames') && d.summary.includes('replacement background #101014'), `Summary: ${d.summary}`);
  check(d.hint.includes('Opaque export selected') && d.hint.includes('#101014'), `Hint: ${d.hint}`);
  const { file } = await runExport('matte_hd_720p_h264.mp4');
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.width === 1280 && v.height === 720 && v.codec_name === 'h264' && Number(v.nb_read_frames) === 24, `Stream: ${v.codec_name} ${v.width}x${v.height} ${v.nb_read_frames}f`);
    check(!v.tags?.alpha_mode, 'No alpha tag expected');
    const corners = cornerPixels(file, 0.5);
    const matte = hexToRgb('#101014');
    const hits = [corners.tl, corners.br].filter((c) => colorNear(c, matte, 14)).length;
    check(hits >= 1, `Matte color ${matte} not found in the corners: ${JSON.stringify(corners)}`);
  }
  await setExport('hd', 30, 'auto', 'auto');
});

section('4K export');
await test('Export 4: 4K 3840×2160, 24 fps, 1 s, VP9 – UI stays responsive', async () => {
  await setSetting('camera.duration', 1);
  // Explicit profile: with "Automatic" the app prefers MP4/H.264 for opaque exports; here we
  // want to exercise the 4K VP9 WebCodecs path.
  await setExport('4k', 24, 'webm-vp9', 'opaque');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.width === 3840 && p.height === 2160 && p.frames === 24 && p.profile.id === 'webm-vp9'; }, null, { timeout: 30000 });
  await openDialog();
  const d = await readDialogText();
  check(d.summary.includes('3840×2160') && d.summary.includes('24 frames') && d.summary.includes('WebM · VP9'), `Summary: ${d.summary}`);
  await page.evaluate(() => {
    window.__raf = 0;
    window.__rafOn = true;
    const loop = () => {
      if (!window.__rafOn) return;
      window.__raf++;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    const c = window.__polaroidApp.controller;
    window.__progress = [];
    if (!c.view.__origProgress) c.view.__origProgress = c.view.onExportProgress.bind(c.view);
    c.view.onExportProgress = (p) => {
      window.__progress.push({ phase: p.phase, frame: p.frame, fraction: p.fraction });
      c.view.__origProgress(p);
    };
  });
  // Register the download listener BEFORE the export starts (it may finish quickly).
  const downloadPromise = page.waitForEvent('download', { timeout: 180000 });
  await page.click('#btn-export-start');
  await page.waitForFunction(() => window.__polaroidApp.controller.exporting === true);
  // Sample the DOM progress while the 4K encoder is busy, like a user watching the dialog.
  const samples = [];
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(300);
    samples.push(await state(() => ({
      exporting: window.__polaroidApp.controller.exporting,
      percent: document.getElementById('export-progress-percent')?.textContent,
      label: document.getElementById('export-progress-label')?.textContent,
      raf: window.__raf,
    })));
    if (!samples[samples.length - 1].exporting) break;
  }
  const download = await downloadPromise;
  const file = path.join(artifacts, 'opaque_4k_2160p_vp9.webm');
  await download.saveAs(file);
  await closeDialog();
  const final = await state(() => ({ raf: window.__raf, exporting: window.__polaroidApp.controller.exporting, last: window.__polaroidApp.controller.lastExport ? { frames: window.__polaroidApp.controller.lastExport.frames, elapsedMs: Math.round(window.__polaroidApp.controller.lastExport.elapsedMs), size: window.__polaroidApp.controller.lastExport.sizeBytes } : null, viewport: window.__polaroidApp.controller.scene.getViewport(), canvasW: window.__polaroidApp.controller.scene.canvas.width, canvasH: window.__polaroidApp.controller.scene.canvas.height, progress: window.__progress }));
  await state(() => { window.__rafOn = false; });
  check(final.last && final.last.frames === 24, `4K export: ${JSON.stringify(final.last)}`);
  check(final.canvasW === 1088 && final.canvasH === 612, `Preview canvas restored after 4K: ${final.canvasW}x${final.canvasH}`);
  const duringSamples = samples.filter((x) => x.exporting);
  check(duringSamples.length >= 1, `At least one progress sample during the 4K export: ${samples.length}`);
  const lastRaf = Math.max(...duringSamples.map((x) => x.raf));
  check(lastRaf >= 5, `UI must keep rendering during the 4K export (rAF count: ${lastRaf}, Exportzeit ${final.last.elapsedMs} ms)`);
  console.log(`        4K: ${final.last.elapsedMs} ms, rAF ticks during export: ${final.raf}, samples: ${duringSamples.map((x) => x.percent).join(' → ')}`);
  check(final.progress.some((p) => p.phase === 'encode' || p.phase === 'finalize'), 'Progress during 4K');
  await snap('08_4k_done.png');
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.width === 3840 && v.height === 2160, `4K-Resolution: ${v.width}x${v.height}`);
    check(v.codec_name === 'vp9', `4K codec: ${v.codec_name}`);
    check(Number(v.nb_read_frames) === 24, `4K frames: ${v.nb_read_frames}`);
    check(near(Number(p.format.duration), 1, 0.08), `4K-Duration: ${p.format.duration}`);
    check(!v.tags?.alpha_mode, 'Opaque 4K export must not carry an alpha tag');
    const frames = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'null', '-']);
    check(frames.status === 0, `4K decoding: ${frames.stderr}`);
    const ex4k = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '0.5', '-i', file, '-frames:v', '1', '-vf', 'scale=1280:-1', path.join(artifacts, 'opaque_4k_frame_small.png')]);
    check(ex4k.status === 0, `4K-Frame extraction: ${ex4k.stderr}`);
  }
  await setExport('hd', 30, 'auto', 'auto');
});

section('MediaRecorder fallback & cancel');
await test('Export 5: MediaRecorder fallback, HD 1280×720, 24 fps, 1.5 s real time', async () => {
  await setSetting('camera.duration', 1.5);
  await setExport('hd', 24, 'mediarecorder', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mediarecorder' && p.frames === 36; }, null, { timeout: 30000 });
  await openDialog();
  const d = await readDialogText();
  check(d.summary.includes('MediaRecorder') && d.summary.includes('replacement background #101014'), `Summary: ${d.summary}`);
  check(d.hintClass.includes('is-warn') && /no alpha/i.test(d.hint) && d.hint.includes('#101014'), `Hint (no alpha promise): ${d.hint}`);
  check(d.warnings.some((w) => w.includes('real time')) && d.warnings.some((w) => w.toLowerCase().includes('alpha')), `Warnings: ${JSON.stringify(d.warnings)}`);
  const recPlan = await state(() => { const p = window.__polaroidApp.controller.getPlan(); return { transparent: p.transparent, matte: p.matteColor }; });
  check(recPlan.transparent === false && recPlan.matte === '#101014', `MediaRecorder plan opaque: ${JSON.stringify(recPlan)}`);
  const started = Date.now();
  const { file, suggested, progress } = await runExport('recorder_hd_720p.webm', { verifyProgress: true });
  const elapsed = Date.now() - started;
  check(suggested === 'web-snap-animator_1280x720_24fps_mediarecorder.webm', `File name without alpha claim: ${suggested}`);
  check(elapsed >= 1400 && elapsed < 15000, `Real-time duration plausible: ${elapsed} ms`);
  check(progress.some((p) => p.phase === 'encode'), 'Progress with MediaRecorder');
  const result = await state(() => ({
    engine: window.__polaroidApp.controller.lastExport?.engine ?? null,
    viewport: window.__polaroidApp.controller.scene.getViewport(),
    canvasW: window.__polaroidApp.controller.scene.canvas.width,
    exporting: window.__polaroidApp.controller.exporting,
  }));
  check(result.engine === 'mediarecorder' && result.exporting === false, `Engine: ${result.engine}`);
  check(result.canvasW === 1088, `Preview restored: ${result.canvasW}`);
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9' || v.codec_name === 'vp8', `Recorder codec: ${v.codec_name}`);
    check(v.width === 1280 && v.height === 720, `Recorder-Resolution: ${v.width}x${v.height}`);
    const frames = Number(v.nb_read_frames);
    check(frames >= 12 && frames <= 45, `Recorder frames (real time, slight deviation ok): ${frames}`);
  }
  await setExport('hd', 30, 'auto', 'auto');
});

await test('Export 6: cancel via cancel button, state is restored cleanly', async () => {
  await setSetting('camera.duration', 8);
  await setExport('fhd', 30, 'auto', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'webm-vp9' && p.frames === 240; }, null, { timeout: 30000 });
  await openDialog();
  const beforeViewport = await state(() => window.__polaroidApp.controller.scene.getViewport());
  await page.click('#btn-export-start');
  await page.waitForFunction(() => window.__polaroidApp.controller.exporting === true, null, { timeout: 10000 });
  await page.waitForFunction(() => document.getElementById('export-progress-block')?.hidden === false, null, { timeout: 10000 });
  await page.waitForTimeout(900);
  const during = await state(() => ({
    cancelVisible: !document.getElementById('btn-export-cancel').hidden,
    startDisabled: document.getElementById('btn-export-start').disabled,
    closeDisabled: document.getElementById('btn-export-close').disabled,
    percent: document.getElementById('export-progress-percent').textContent,
  }));
  check(during.cancelVisible && during.startDisabled && during.closeDisabled, `During export: ${JSON.stringify(during)}`);
  await page.waitForTimeout(500);
  await page.click('#btn-export-cancel');
  await page.waitForFunction(() => window.__polaroidApp.controller.exporting === false, null, { timeout: 30000 });
  await page.waitForTimeout(200);
  const after = await state(() => {
    const c = window.__polaroidApp.controller;
    return {
      result: document.getElementById('export-result').textContent,
      resultHidden: document.getElementById('export-result').hidden,
      resultError: document.getElementById('export-result').classList.contains('is-error'),
      dialogOpen: document.getElementById('export-dialog').open,
      startDisabled: document.getElementById('btn-export-start').disabled,
      cancelHidden: document.getElementById('btn-export-cancel').hidden,
      lastExport: c.lastExport,
      viewport: c.scene.getViewport(),
      canvasW: c.scene.canvas.width,
      canvasH: c.scene.canvas.height,
      stageW: document.getElementById('stage').clientWidth,
      stageH: document.getElementById('stage').clientHeight,
    };
  });
  check(after.result.includes('cancelled') && after.resultError && !after.resultHidden, `Result: ${after.result}`);
  check(after.dialogOpen && after.startDisabled === false && after.cancelHidden, `Dialog state: ${JSON.stringify(after)}`);
  check(after.lastExport === null, 'No export result after cancel');
  check(after.viewport.width === beforeViewport.width && after.canvasW === after.stageW && after.canvasH === after.stageH, `Preview after cancel: ${after.canvasW}x${after.canvasH} / Stage ${after.stageW}x${after.stageH}`);
  await closeDialog();
  await setSetting('camera.duration', 6);
  await setExport('hd', 30, 'auto', 'auto');
});

section('Panel, layout UI & stability');
await test('Collapsing/expanding the panel enlarges the stage and the renderer', async () => {
  const w0 = await state(() => window.__polaroidApp.controller.scene.getViewport().width);
  await page.click('#btn-panel');
  await page.waitForFunction((w) => window.__polaroidApp.controller.scene.getViewport().width > w + 100, w0, { timeout: 5000 });
  const collapsed = await state(() => ({ w: window.__polaroidApp.controller.scene.getViewport().width, aria: document.getElementById('btn-panel').getAttribute('aria-expanded'), collapsed: document.getElementById('app').classList.contains('panel-collapsed'), canvasW: window.__polaroidApp.controller.scene.canvas.width }));
  check(collapsed.collapsed && collapsed.aria === 'false' && collapsed.w > w0 + 100 && collapsed.canvasW === collapsed.w, `Collapsed: ${JSON.stringify(collapsed)}`);
  await page.evaluate(() => window.__polaroidApp.controller.seek(2.5));
  await page.waitForTimeout(250);
  await snap('10_panel_collapsed.png');
  await page.click('#btn-panel');
  await page.waitForFunction((w) => Math.abs(window.__polaroidApp.controller.scene.getViewport().width - w) <= 1, w0, { timeout: 5000 });
  check((await state(() => document.getElementById('btn-panel').getAttribute('aria-expanded'))) === 'true', 'Expanded again');
});
await test('Appearance: ACES tone mapping on/off, exposure, parallax, fade – no errors', async () => {
  await page.locator('[data-setting="render.toneMapping"]').first().uncheck();
  await page.waitForTimeout(100);
  const off = await state(() => ({ tone: window.__polaroidApp.controller.scene.renderer.toneMapping, s: window.__polaroidApp.controller.settings.render.toneMapping }));
  check(off.s === false && off.tone === 0, `Tone mapping off: ${JSON.stringify(off)}`);
  await page.locator('[data-setting="render.toneMapping"]').first().check();
  const on = await state(() => window.__polaroidApp.controller.scene.renderer.toneMapping);
  check(on === 4, `ACES on: ${on}`);
  await page.locator('[data-setting="render.exposure"]').first().fill('1.2');
  await page.locator('[data-setting="backdrop.parallax"]').first().fill('0.9');
  await page.locator('[data-setting="camera.fade"]').first().uncheck();
  await page.waitForTimeout(120);
  const s = await state(() => {
    const c = window.__polaroidApp.controller;
    return { exposure: c.scene.renderer.toneMappingExposure, fadeEnd: c.scene.rig.fadeEnd, opacity: c.scene.getCardMesh(0).material.opacity };
  });
  check(near(s.exposure, 1.2, 0.001) && s.fadeEnd === Infinity && s.opacity === 1, `Appearance: ${JSON.stringify(s)}`);
  await page.locator('[data-setting="camera.fade"]').first().check();
  await page.locator('[data-setting="render.exposure"]').first().fill('1');
  await page.locator('[data-setting="backdrop.parallax"]').first().fill('0.5');
});
await test('Camera parameters: duration, FOV, sway, roll, look-ahead, fade strength', async () => {
  await page.locator('[data-setting="camera.fov"]').first().fill('70');
  await page.locator('[data-setting="camera.sway"]').first().fill('1');
  await page.locator('[data-setting="camera.roll"]').first().fill('8');
  await page.locator('[data-setting="camera.lookAhead"]').first().fill('7');
  await page.locator('[data-setting="camera.fadeStrength"]').first().fill('0.8');
  await page.waitForTimeout(150);
  const s = await state(() => {
    const c = window.__polaroidApp.controller;
    const pose = c.scene.rig.getPose(1.1);
    return { cam: c.settings.camera, fov: c.scene.camera.fov, fadeEnd: c.scene.rig.fadeEnd, spacing: c.layout.spacing, look: pose.target.distanceTo(pose.position), rollMax: (8 * Math.PI) / 180, roll: Math.abs(pose.roll), label: document.getElementById('time-label').textContent, out: [...document.querySelectorAll('output[data-output]')].map((o) => `${o.dataset.output}=${o.textContent}`) };
  });
  check(s.fov === 70 && near(s.look, 7, 1e-3), `FOV/Look-Ahead: ${JSON.stringify({ fov: s.fov, look: s.look })}`);
  check(near(s.fadeEnd, s.spacing * (2 + 12 * 0.8), 1e-6), `Fade range: ${s.fadeEnd}`);
  check(s.roll <= s.rollMax + 1e-9, 'Roll within the amplitude');
  check(s.label.includes('/ 0:06'), `Time label: ${s.label}`);
  check(s.out.includes('camera.fov=70°') && s.out.includes('camera.lookAhead=7.0'), `Outputs: ${s.out.join(' ')}`);
  await page.evaluate(() => {
    const c = window.__polaroidApp.controller;
    c.setSetting('camera.fov', 50);
    c.setSetting('camera.sway', 0.6);
    c.setSetting('camera.roll', 4);
    c.setSetting('camera.lookAhead', 4.5);
    c.setSetting('camera.fadeStrength', 0.5);
  });
  await waitFramesReady(7);
});
await test('Frame regeneration: single source of truth for cache/dispose', async () => {
  const s0 = await state(() => {
    const c = window.__polaroidApp.controller;
    return { stats: c.scene.getStats(), atlas: c.scene.getAtlasTextureCount(), layoutCards: c.layout.cards.length };
  });
  const expected = await state(() => {
    const c = window.__polaroidApp.controller;
    const p = c.photos[0];
    const long = Math.max(p.width, p.height);
    const pw = Math.round(1024 * (p.width / long));
    return { width: pw + 2 * Math.round(1024 * 0.055), count: c.photos.length };
  });
  // Rapid slider changes must not crash or leave stale cards; last value wins.
  for (const v of ['0.5', '1.3', '0.8', '1.6', '1.0']) {
    await page.locator('[data-setting="frame.border"]').first().fill(v);
    await page.waitForTimeout(30);
  }
  await page.waitForFunction((exp) => {
    const c = window.__polaroidApp.controller;
    return !c.busyFrames && c.settings.frame.border === 1 && c.frames.length === exp.count && c.scene.getCardCount() === exp.count && c.frames[0].width === exp.width;
  }, expected, { timeout: 20000 });
  const s1 = await state(() => ({ stats: window.__polaroidApp.controller.scene.getStats(), cards: window.__polaroidApp.controller.scene.getCardCount(), atlas: window.__polaroidApp.controller.scene.getAtlasTextureCount(), anims: window.__polaroidApp.controller.scene.scene.children.length }));
  check(s1.cards === 7, 'Exactly 7 cards after rapid changes');
  check(s1.stats.texturesDisposed >= s0.stats.texturesDisposed && s1.stats.geometriesDisposed > s0.stats.geometriesDisposed, `Dispose counters: ${JSON.stringify(s1.stats)}`);
  check(s1.atlas <= 2, `Atlas textures did not grow: ${s1.atlas}`);
});

section('Stress: 210 photos');
let stressInfo = null;
await test('210 photos (mixed portrait/landscape) without crash: upload, frames, atlas, layout, preview', async () => {
  const started = Date.now();
  await page.evaluate(async () => {
    const files = [];
    for (let i = 0; i < 210; i++) {
      const portrait = i % 3 === 0;
      const w = portrait ? 480 : 720;
      const h = portrait ? 720 : i % 3 === 1 ? 480 : 400;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      const hue = (i * 37) % 360;
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, `hsl(${hue} 70% 45%)`);
      g.addColorStop(1, `hsl(${(hue + 80) % 360} 65% 30%)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = 'bold 96px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), w / 2, h / 2);
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
      files.push(new File([blob], `stress_${String(i + 1).padStart(3, '0')}.jpg`, { type: 'image/jpeg' }));
    }
    await window.__polaroidApp.controller.addPhotoFiles(files);
  });
  // 7 existing + 210 new = 217
  await waitFramesReady(217, 120000);
  const s = await state(() => {
    const c = window.__polaroidApp.controller;
    const meshPositions = [];
    for (let i = 0; i < c.scene.getCardCount(); i++) {
      const m = c.scene.getCardMesh(i);
      meshPositions.push(Math.hypot(m.position.x, m.position.y, m.position.z));
    }
    return {
      photos: c.photos.length,
      frames: c.frames.length,
      cards: c.scene.getCardCount(),
      atlas: c.scene.getAtlasTextureCount(),
      frameSizes: [c.frames[0].width, c.frames[0].height, c.frames[10].width, c.frames[10].height],
      allFinite: meshPositions.every((v) => Number.isFinite(v)),
      minDist: Math.min(...meshPositions),
      contentHeight: c.layout.clearanceY,
      cleanupCount: c.scene.getStats(),
      selected: document.getElementById('photo-count').textContent,
      listItems: document.querySelectorAll('#photo-list .photo-item').length,
      atlasInfo: document.getElementById('scene-info').textContent,
    };
  });
  stressInfo = { ...s, uploadMs: Date.now() - started };
  check(s.photos === 217 && s.frames === 217 && s.cards === 217, `Count: ${s.photos}/${s.frames}/${s.cards}`);
  check(s.atlas >= 3 && s.atlas <= 6, `Atlas pages: ${s.atlas}`);
  check(s.allFinite, 'All card positions finite');
  check(s.atlasInfo.includes('217 cards'), `Scene info: ${s.atlasInfo}`);
  check(s.listItems === 217 && s.selected === '217 / 400', 'List and counter');
  // Play for a moment with 217 cards and confirm playback advances.
  await page.evaluate(() => { const c = window.__polaroidApp.controller; c.seek(0); c.play(); });
  await page.waitForFunction(() => { const c = window.__polaroidApp.controller; return c.playing && c.time > 0.3; }, null, { timeout: 8000 });
  const t = await state(() => ({ time: window.__polaroidApp.controller.time, playing: window.__polaroidApp.controller.playing }));
  check(t.playing && t.time > 0.3, `Playback with 217 cards: ${JSON.stringify(t)}`);
  await page.evaluate(() => window.__polaroidApp.controller.pause());
  await page.evaluate(() => window.__polaroidApp.controller.seek(1.4));
  await page.waitForTimeout(400);
  await snap('09_217_photos.png');
});
await test('Reducing a large set: 217 → 5 photos, dispose and restart without errors', async () => {
  await page.evaluate(() => window.__polaroidApp.controller.clearPhotos());
  await page.waitForFunction(() => window.__polaroidApp.controller.photos.length === 0 && !window.__polaroidApp.controller.busyFrames, null, { timeout: 10000 });
  await page.setInputFiles('#file-input', fixtureFiles.slice(0, 5));
  await waitFramesReady(5);
  const s = await state(() => {
    const c = window.__polaroidApp.controller;
    return { cards: c.scene.getCardCount(), atlas: c.scene.getAtlasTextureCount(), frames: c.frames.length, dispose: c.scene.getStats(), meshCount: c.scene.getMeshCount() };
  });
  check(s.cards === 5 && s.frames === 5 && s.atlas === 1, `After restart: ${JSON.stringify(s)}`);
  // Tunnel mode: every card exists twice (original + loop copy at z - period).
  check(s.meshCount === 10, `Meshes in the tunnel (5 cards + 5 loop copies): ${s.meshCount}`);
  check(s.atlas === 1, `Atlas small again: ${s.atlas}`);
});

await test('1 photo: single frame through to playback without errors', async () => {
  await page.evaluate(() => window.__polaroidApp.controller.clearPhotos());
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return c.photos.length === 0 && !c.busyFrames && c.scene.getCardCount() === 0;
  }, null, { timeout: 10000 });
  await page.setInputFiles('#file-input', [fixtureFiles[1]]);
  await waitFramesReady(1);
  const s = await state(() => {
    const c = window.__polaroidApp.controller;
    return {
      photos: c.photos.length,
      frames: c.frames.length,
      cards: c.scene.getCardCount(),
      meshes: c.scene.getMeshCount(),
      atlas: c.scene.getAtlasTextureCount(),
      aspect: c.frames[0].aspect,
      period: c.layout.period,
    };
  });
  check(s.photos === 1 && s.frames === 1 && s.cards === 1 && s.meshes === 2 && s.atlas === 1, `1 photo: ${JSON.stringify(s)}`);
  check(s.aspect < 0.8 && near(s.period, 3.4, 1e-6), `1 photo frame/period: ${JSON.stringify(s)}`);
  await page.evaluate(() => { const c = window.__polaroidApp.controller; c.seek(0); c.play(); });
  await page.waitForFunction(() => { const c = window.__polaroidApp.controller; return c.playing && c.time > 0.2; }, null, { timeout: 6000 });
  const t = await state(() => ({ playing: window.__polaroidApp.controller.playing, time: window.__polaroidApp.controller.time }));
  check(t.playing && t.time > 0.2, `Playback with 1 photo: ${JSON.stringify(t)}`);
  await page.evaluate(() => window.__polaroidApp.controller.pause());
  await page.waitForTimeout(200);
  await snap('11_single_photo.png');
});

section('License, keyboard & accessibility');
await test('License & Credits: dialog, entries, license texts, meta and footer', async () => {
  const head = await state(() => ({
    metaLicense: document.querySelector('meta[name="license"]')?.getAttribute('content') ?? '',
    metaAuthor: document.querySelector('meta[name="author"]')?.getAttribute('content') ?? '',
    comment: document.documentElement.previousSibling?.textContent ?? '',
    footer: document.querySelector('.panel-footer .license-line')?.textContent ?? '',
    empty: document.getElementById('empty-state')?.textContent ?? '',
  }));
  check(head.metaLicense === 'MIT' && head.metaAuthor === 'cblinde', `Head-Meta: ${JSON.stringify(head)}`);
  check(head.footer.includes('© 2026 cblinde') && !head.footer.includes('Christian') && !head.empty.includes('Christian'), 'Footer and empty state show only the short handle cblinde');
  check(head.comment.includes('SPDX-License-Identifier: MIT'), 'SPDX comment in the HTML head');
  check(head.footer.includes('MIT License') && head.footer.includes('three.js (MIT)') && head.footer.includes('mediabunny (MPL-2.0)'), `Footer: ${head.footer}`);
  check(head.empty.includes('MIT License') && head.empty.includes('License & Credits'), 'Note in the empty state');
  check(await page.locator('#license-dialog').evaluate((d) => !d.open), 'License dialog closed at first');
  await page.locator('.panel-footer [data-open-license]').click();
  await page.waitForSelector('#license-dialog[open]');
  const info = await page.evaluate(() => ({
    title: document.getElementById('license-dialog-title')?.textContent ?? '',
    text: document.getElementById('license-body')?.textContent ?? '',
    entries: [...document.querySelectorAll('#license-body .license-entry')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
    dev: [...document.querySelectorAll('#license-body .license-dev-list li')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
    internalLinks: [...document.querySelectorAll('#license-body a')].map((a) => a.getAttribute('href') ?? '').filter((h) => h.startsWith('./licenses/')),
    externalLinks: [...document.querySelectorAll('#license-body a')].map((a) => a.getAttribute('href') ?? '').filter((h) => h.startsWith('https://')),
  }));
  check(info.title === 'License & Credits', `Title: ${info.title}`);
  check(/MIT License/.test(info.text) && info.text.includes('cblinde') && info.text.includes('2026'), 'App license in the dialog');
  check(info.text.includes('Creator: Christian Blinde (cblinde)'), 'Creator full name in the info dialog');
  check(info.entries.length === 2, `Runtime entries: ${info.entries.length}`);
  check(info.entries[0].includes('three.js') && info.entries[0].includes('MIT') && info.entries[0].includes('0.188.0'), `three.js: ${info.entries[0]}`);
  check(info.entries[1].includes('mediabunny') && info.entries[1].includes('MPL-2.0') && info.entries[1].includes('1.66.8') && info.entries[1].includes('github.com/Vanilagy/mediabunny'), `mediabunny: ${info.entries[1]}`);
  check(info.dev.length === 5 && info.dev.some((t) => t.includes('TypeScript') && t.includes('Apache-2.0')), `Development tools: ${JSON.stringify(info.dev)}`);
  await snap('12_license_dialog.png');
  // Every license text linked in the dialog must be served by the mini server.
  const linked = new Set(info.internalLinks);
  check(linked.has('./licenses/LICENSE.txt') && linked.has('./licenses/three.js-LICENSE.txt') && linked.has('./licenses/mediabunny-LICENSE.txt'), `License links: ${JSON.stringify([...linked])}`);
  for (const rel of linked) {
    const res = await fetch(new URL(rel, BASE).toString());
    const body = await res.text();
    check(res.ok && (res.headers.get('content-type') ?? '').includes('text/plain'), `${rel}: HTTP ${res.status} ${res.headers.get('content-type')}`);
    check(body.length > 500, `${rel} too short: ${body.length}`);
    if (rel === './licenses/LICENSE.txt') check(body.includes('MIT License') && body.includes('cblinde (Christian Blinde)'), 'App license text');
    if (rel === './licenses/three.js-LICENSE.txt') check(body.includes('three.js authors') && body.includes('Permission is hereby granted'), 'three.js license text');
    if (rel === './licenses/mediabunny-LICENSE.txt') check(body.includes('Mozilla Public License Version 2.0'), 'mediabunny license text');
  }
  for (const rel of ['./licenses/THIRD_PARTY_NOTICES.txt', './licenses/LICENSE.txt']) {
    const res = await fetch(new URL(rel, BASE).toString());
    check(res.ok, `${rel} not reachable: ${res.status}`);
  }
  const notices = await (await fetch(new URL('./licenses/THIRD_PARTY_NOTICES.txt', BASE).toString())).text();
  check(notices.includes('three.js 0.188.0') && notices.includes('mediabunny 1.66.8') && notices.includes('Mozilla Public License 2.0'), 'Third-party notices in the build');
  check(info.externalLinks.includes('https://threejs.org/') && info.externalLinks.includes('https://mediabunny.dev/'), 'Project links present');
  // While the dialog is open the app shortcuts are inactive; Escape closes it.
  const before = await state(() => ({ playing: window.__polaroidApp.controller.playing, loop: window.__polaroidApp.controller.loop }));
  await page.keyboard.press('l');
  const during = await state(() => ({ playing: window.__polaroidApp.controller.playing, loop: window.__polaroidApp.controller.loop }));
  check(during.loop === before.loop && during.playing === before.playing, 'Shortcuts must not work in the license dialog');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('license-dialog').open);
});
await test('Keyboard: Space activates a focused button (no play toggle)', async () => {
  await page.evaluate(() => window.__polaroidApp.controller.pause());
  const expandedBefore = await page.evaluate(() => document.getElementById('btn-panel').getAttribute('aria-expanded'));
  check(expandedBefore === 'true', 'Panel must be expanded');
  await page.focus('#btn-panel');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.getElementById('app').classList.contains('panel-collapsed'));
  const pressed = await state(() => ({ playing: window.__polaroidApp.controller.playing, expanded: document.getElementById('btn-panel').getAttribute('aria-expanded') }));
  check(pressed.expanded === 'false', 'Space must activate the focused panel button');
  check(pressed.playing === false, 'Space on a button must not start playback');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.getElementById('btn-panel').getAttribute('aria-expanded') === 'true');
  check((await state(() => window.__polaroidApp.controller.playing)) === false, 'Still paused');
  // Without a focused control (stage click) Space still toggles playback.
  await page.locator('#stage').click({ position: { x: 30, y: 80 } });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__polaroidApp.controller.playing === true, null, { timeout: 4000 });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__polaroidApp.controller.playing === false, null, { timeout: 4000 });
});

section('Phone, LAN & mobile');
await test('LAN mode: server reports phone addresses and serves app, manifest and icons', async () => {
  const lanPort = Number(process.env.E2E_LAN_PORT || 5205);
  const proc = spawn(process.execPath, [path.join(root, 'server', 'serve.mjs'), `--port=${lanPort}`, '--lan', '--no-open'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  proc.stdout.on('data', (d) => { out += String(d); });
  try {
    // Wait for the complete block (the firewall note comes after the phone addresses);
    // checking right after the first "Phone:" line was a stream-chunk race.
    for (let i = 0; i < 80 && !out.includes('Press Ctrl+C to stop'); i++) await new Promise((r) => setTimeout(r, 100));
    check(out.includes(`http://127.0.0.1:${lanPort}/`), `Local URL in the output: ${out}`);
    check(out.includes('open on a phone in the same Wi-Fi'), `Phone hint in the output: ${out}`);
    check(out.includes('firewall'), `Firewall hint in the output: ${out}`);
    const urls = [...out.matchAll(/(https?:\/\/[^\s]+)\s+\(open on a phone in the same Wi-Fi\)/g)].map((m) => m[1].replace(/\/$/, ''));
    console.log(`        LAN addresses: ${urls.join(', ') || '(none)'}`);
    const base = `http://127.0.0.1:${lanPort}`;
    const local = await fetch(`${base}/`);
    const html = await local.text();
    check(local.ok && (local.headers.get('content-type') ?? '').includes('text/html') && html.includes('Web Snap Animator'), `Local: ${local.status}`);
    const asset = html.match(/assets\/index-[^"']+\.js/)?.[0];
    check(Boolean(asset), 'JS asset in the HTML');
    const js = await fetch(`${base}/${asset}`);
    check(js.ok && (js.headers.get('content-type') ?? '').includes('text/javascript'), `JS: ${js.status}`);
    const man = await fetch(`${base}/manifest.webmanifest`);
    check(man.ok && (man.headers.get('content-type') ?? '').includes('application/manifest+json'), `Manifest: ${man.status} ${man.headers.get('content-type')}`);
    const icon = await fetch(`${base}/icons/icon-192.png`);
    check(icon.ok && (icon.headers.get('content-type') ?? '').startsWith('image/png'), `Icon: ${icon.status}`);
    const outside = await fetch(`${base}/package.json`);
    check(outside.status === 404, `No access outside dist/: ${outside.status}`);
    const method = await fetch(`${base}/`, { method: 'POST' });
    check(method.status === 405, `GET/HEAD only: ${method.status}`);
    // Real LAN access from this machine. Some sandboxed shells force Node sockets
    // to loopback (NODE_OPTIONS preload); then this is an environment limit, not a bug.
    const loopbackForced = /node-loopback/.test(process.env.NODE_OPTIONS ?? '');
    if (urls.length > 0) {
      try {
        const lan = await fetch(`${urls[0]}/`);
        check(lan.ok, `LAN address ${urls[0]}: HTTP ${lan.status}`);
        console.log(`        LAN access via ${urls[0]} confirmed`);
      } catch (err) {
        if (!loopbackForced) throw err;
        console.log('        Note: LAN access not possible here (NODE_OPTIONS loopback preload of the environment) – not counted as an error');
      }
    }
  } finally {
    proc.kill();
  }
});

const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  acceptDownloads: true,
});
const mob = await mobile.newPage();
mob.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[mobile] ${m.text()}`); });
mob.on('pageerror', (e) => pageErrors.push(`[mobile] ${e.message}`));
mob.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) externalRequests.push(`[mobile] ${u}`);
});
const mobState = (fn, arg) => mob.evaluate(fn, arg);
const mobSnap = (name) => mob.screenshot({ path: path.join(artifacts, name) });
const mobWaitFrames = (n) => mob.waitForFunction((count) => {
  const c = window.__polaroidApp?.controller;
  return c && c.photos.length === count && !c.busyFrames && c.frames.length === count && c.scene.getCardCount() === count;
}, n, { timeout: 60000 });

await test('Mobile: starts with collapsed panel, drawer with backdrop, no overflow, manifest & icons', async () => {
  await mob.goto(BASE, { waitUntil: 'load' });
  await mob.waitForFunction(() => Boolean(window.__polaroidApp));
  await mob.waitForFunction(() => document.getElementById('panel').getBoundingClientRect().width < 2, null, { timeout: 3000 });
  const start = await mobState(() => ({
    collapsed: document.getElementById('app').classList.contains('panel-collapsed'),
    aria: document.getElementById('btn-panel').getAttribute('aria-expanded'),
    panelWidth: document.getElementById('panel').getBoundingClientRect().width,
    backdropShown: getComputedStyle(document.getElementById('panel-backdrop')).display !== 'none',
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    stageW: document.getElementById('stage').clientWidth,
    manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? '',
    themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? '',
    appleIcon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') ?? '',
    mobileHint: getComputedStyle(document.querySelector('.mobile-only')).display,
    viewport: document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '',
  }));
  check(start.collapsed && start.aria === 'false', `Panel collapsed: ${JSON.stringify(start)}`);
  check(start.panelWidth < 2 && !start.backdropShown, `Panel closed, no backdrop: ${JSON.stringify(start)}`);
  check(start.scrollW <= start.innerW && start.stageW === start.innerW, `No overflow, stage full width: ${JSON.stringify(start)}`);
  const emptyBox = await mobState(() => {
    const es = document.getElementById('empty-state');
    const r = es.getBoundingClientRect();
    const btn = document.getElementById('btn-empty-add').getBoundingClientRect();
    return {
      top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom),
      innerW: window.innerWidth, innerH: window.innerHeight,
      scrollH: es.scrollHeight, clientH: es.clientHeight,
      btnTop: Math.round(btn.top), btnBottom: Math.round(btn.bottom), btnW: Math.round(btn.width), btnH: Math.round(btn.height),
      stageH: document.getElementById('stage').clientHeight,
    };
  });
  check(emptyBox.left <= 0.5 && emptyBox.right >= emptyBox.innerW - 0.5 && emptyBox.bottom >= emptyBox.innerH - 0.5 && emptyBox.top >= 44 && emptyBox.top <= 60, `Empty state covers the stage area: ${JSON.stringify(emptyBox)}`);
  check(emptyBox.btnTop >= 0 && emptyBox.btnBottom <= emptyBox.innerH - 12 && emptyBox.btnH >= 38 && emptyBox.btnW >= 100, `Select photos button fully visible without scrolling: ${JSON.stringify(emptyBox)}`);
  check(emptyBox.scrollH <= emptyBox.clientH, `No inner scrolling in the empty state: ${JSON.stringify(emptyBox)}`);
  // The start screen fills the stage area at every window size: short desktop windows
  // and small landscape phones must not scroll inside a letterboxed preview box either.
  for (const [vw, vh] of [[1000, 560], [568, 320]]) {
    await mob.setViewportSize({ width: vw, height: vh });
    await mob.waitForTimeout(200);
    const box = await mobState(() => {
      const es = document.getElementById('empty-state');
      const r = es.getBoundingClientRect();
      const btn = document.getElementById('btn-empty-add').getBoundingClientRect();
      return {
        top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom),
        innerW: window.innerWidth, innerH: window.innerHeight,
        scrollH: es.scrollHeight, clientH: es.clientHeight,
        btnTop: Math.round(btn.top), btnBottom: Math.round(btn.bottom),
      };
    });
    check(box.left <= 0.5 && box.right >= box.innerW - 0.5 && box.bottom >= box.innerH - 0.5 && box.top <= 62, `Start screen covers the stage area at ${vw}×${vh}: ${JSON.stringify(box)}`);
    check(box.btnTop >= 0 && box.btnBottom <= box.innerH && box.scrollH <= box.clientH, `Start screen fits ${vw}×${vh} without scrolling: ${JSON.stringify(box)}`);
  }
  await mob.setViewportSize({ width: 390, height: 844 });
  await mob.waitForTimeout(200);
  check(start.mobileHint !== 'none', 'Phone hint visible in the empty state');
  check(start.viewport.includes('viewport-fit=cover'), `Viewport-Meta: ${start.viewport}`);
  check(start.manifest === './manifest.webmanifest' && start.appleIcon === './icons/apple-touch-icon.png' && start.themeColor === '#0f0f13', `Manifest/Theme: ${JSON.stringify(start)}`);
  const man = await fetch(new URL('./manifest.webmanifest', BASE).toString());
  const manJson = await man.json();
  check(man.ok && (man.headers.get('content-type') ?? '').includes('application/manifest+json'), `Manifest: ${man.status} ${man.headers.get('content-type')}`);
  check(manJson.short_name === 'Web Snap' && manJson.name === 'Web Snap Animator' && manJson.display === 'standalone' && manJson.icons.length === 3, `Manifest content: ${JSON.stringify(manJson)}`);
  for (const rel of ['./icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png']) {
    const res = await fetch(new URL(rel, BASE).toString());
    check(res.ok && (res.headers.get('content-type') ?? '').startsWith('image/png'), `${rel}: ${res.status} ${res.headers.get('content-type')}`);
  }
  await mobSnap('13_mobile_empty.png');
  // Open the settings drawer with a touch tap (wait until the slide-in finished).
  await mob.tap('#btn-panel');
  await mob.waitForFunction(() => !document.getElementById('app').classList.contains('panel-collapsed') && document.getElementById('panel').getBoundingClientRect().width > 280);
  const open = await mobState(() => {
    const p = document.getElementById('panel').getBoundingClientRect();
    const bd = document.getElementById('panel-backdrop');
    const r = bd.getBoundingClientRect();
    return { left: p.left, right: p.right, width: p.width, innerW: window.innerWidth, backdrop: getComputedStyle(bd).display !== 'none', backdropLeft: r.left, backdropW: r.width, scrollW: document.documentElement.scrollWidth };
  });
  check(open.width > 280 && open.right <= open.innerW + 0.5 && open.left >= 0, `Drawer fits: ${JSON.stringify(open)}`);
  check(open.backdrop && open.backdropW >= open.innerW - 1, `Backdrop: ${JSON.stringify(open)}`);
  check(open.scrollW <= open.innerW, 'No overflow with the drawer open');
  const sizes = await mobState(() => {
    const h = (sel) => { const el = document.querySelector(sel); return el ? Math.round(el.getBoundingClientRect().height) : -1; };
    const fs = (sel) => { const el = document.querySelector(sel); return el ? parseFloat(getComputedStyle(el).fontSize) : -1; };
    return {
      add: h('#btn-add-photos'), select: h('[data-setting="layout.mode"]'), selectFont: fs('[data-setting="layout.mode"]'),
      seed: h('[data-setting="layout.seed"]'), inputFont: fs('[data-setting="layout.seed"]'), range: h('[data-setting="frame.border"]'),
      clear: h('[data-action="clear-photos"]'),
    };
  });
  check(sizes.add >= 34 && sizes.clear >= 34 && sizes.select >= 38 && sizes.seed >= 38, `Touch targets: ${JSON.stringify(sizes)}`);
  check(sizes.selectFont >= 16 && sizes.inputFont >= 16, `Form font size (no iOS zoom): ${JSON.stringify(sizes)}`);
  check(sizes.range >= 24, `Slider: ${sizes.range}`);
  await mob.waitForTimeout(300);
  await mobSnap('14_mobile_panel.png');
  // Tapping the backdrop closes the drawer again.
  await mob.tap('#panel-backdrop', { position: { x: 16, y: 300 } });
  await mob.waitForFunction(() => document.getElementById('app').classList.contains('panel-collapsed'));
  check(!(await mobState(() => getComputedStyle(document.getElementById('panel-backdrop')).display !== 'none')), 'Backdrop hidden after closing');
});

await test('Mobile: photos, transport by touch, sorting, frame switch and export in portrait', async () => {
  const pick = ['photo_landscape_01.jpg', 'photo_portrait_02.jpg', 'photo_landscape_07.jpg'].map((f) => path.join(fixtures, f));
  await mob.setInputFiles('#file-input', pick);
  await mobWaitFrames(3);
  const after = await mobState(() => ({
    collapsed: document.getElementById('app').classList.contains('panel-collapsed'),
    transportHidden: document.getElementById('transport').hidden,
    transportW: Math.round(document.getElementById('transport').getBoundingClientRect().width),
    innerW: window.innerWidth,
    info: document.getElementById('scene-info').textContent,
  }));
  check(after.collapsed && !after.transportHidden, `After upload: ${JSON.stringify(after)}`);
  check(after.transportW <= after.innerW - 10, `Transport fits: ${after.transportW} <= ${after.innerW}`);
  check(after.info.includes('3 cards'), `Scene info: ${after.info}`);
  await mob.tap('#btn-play');
  await mob.waitForFunction(() => { const c = window.__polaroidApp.controller; return c.playing && c.time > 0.15; }, null, { timeout: 5000 });
  await mob.tap('#btn-play');
  check((await mobState(() => window.__polaroidApp.controller.playing)) === false, 'Pause by touch');
  // Open drawer and reorder with the touch buttons (drag & drop is mouse-only).
  await mob.tap('#btn-panel');
  await mob.waitForFunction(() => !document.getElementById('app').classList.contains('panel-collapsed') && document.getElementById('panel').getBoundingClientRect().width > 280);
  const beforeNames = await mobState(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  await mob.locator('#photo-list .photo-item').nth(1).locator('[data-move="-1"]').tap();
  await mob.waitForFunction(() => window.__polaroidApp.controller.photos[0].name === 'photo_portrait_02.jpg', null, { timeout: 5000 });
  await mobWaitFrames(3);
  const movedNames = await mobState(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  check(movedNames[0] === 'photo_portrait_02.jpg' && movedNames[1] === beforeNames[0] && movedNames[2] === beforeNames[2], `Order: ${movedNames}`);
  // Frame on/off via the switch (labelled checkbox) with touch.
  const frameLabel = mob.locator('label.check', { hasText: 'Frames on' });
  await frameLabel.tap();
  await mob.waitForFunction(() => window.__polaroidApp.controller.settings.frame.enabled === false, null, { timeout: 5000 });
  await frameLabel.tap();
  await mob.waitForFunction(() => window.__polaroidApp.controller.settings.frame.enabled === true, null, { timeout: 5000 });
  await mobWaitFrames(3);
  // Short alpha export in portrait layout.
  await mobState(() => {
    const c = window.__polaroidApp.controller;
    c.setSetting('camera.duration', 1);
    c.setSetting('export.resolution', 'hd');
    c.setSetting('export.fps', 24);
  });
  await mob.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'webm-vp9' && p.transparent === true && p.frames === 24; }, null, { timeout: 30000 });
  await mob.tap('#panel-backdrop', { position: { x: 10, y: 300 } });
  await mob.waitForFunction(() => document.getElementById('app').classList.contains('panel-collapsed'));
  await mob.tap('#btn-export-top');
  await mob.waitForSelector('#export-dialog[open]');
  await mob.waitForTimeout(200);
  const dlg = await mobState(() => {
    const r = document.getElementById('export-dialog').getBoundingClientRect();
    const b = document.getElementById('btn-export-start').getBoundingClientRect();
    return {
      w: Math.round(r.width), h: Math.round(r.height), innerW: window.innerWidth, innerH: window.innerHeight,
      fits: r.left >= -0.5 && r.right <= window.innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5,
      startH: Math.round(b.height), startW: Math.round(b.width),
      summary: document.getElementById('export-plan-summary').textContent,
      hint: document.getElementById('export-alpha-hint').textContent,
      scrollW: document.documentElement.scrollWidth,
    };
  });
  check(dlg.fits, `Dialog fits in portrait: ${JSON.stringify(dlg)}`);
  check(dlg.startH >= 38 && dlg.startW >= 80, `Start button big enough: ${dlg.startW}x${dlg.startH}`);
  check(dlg.summary.includes('1280×720') && dlg.hint.includes('Transparency on'), `Plan: ${dlg.summary} / ${dlg.hint}`);
  check(dlg.scrollW <= dlg.innerW, 'No overflow in the dialog');
  await mobSnap('15_mobile_export_dialog.png');
  const dlPromise = mob.waitForEvent('download', { timeout: 120000 });
  await mob.tap('#btn-export-start');
  const dl = await dlPromise;
  const out = path.join(artifacts, 'mobile_hd_720p_vp9_alpha.webm');
  await dl.saveAs(out);
  check(dl.suggestedFilename() === 'web-snap-animator_1280x720_24fps_webm-vp9_alpha.webm', `File name: ${dl.suggestedFilename()}`);
  await mob.waitForFunction(() => !window.__polaroidApp.controller.exporting, null, { timeout: 60000 });
  if (HAS_FFMPEG) {
    const v = ffprobe(out).streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9' && v.width === 1280 && v.height === 720 && Number(v.nb_read_frames) === 24 && v.tags?.alpha_mode === '1', `Mobile export: ${JSON.stringify({ codec: v.codec_name, w: v.width, h: v.height, frames: v.nb_read_frames, tags: v.tags })}`);
  }
  await mob.tap('#btn-export-close');
  await mob.waitForFunction(() => !document.getElementById('export-dialog').open);
  await mobSnap('16_mobile_stage.png');
  await mobile.close();
});

section('Long export, file size & tab hint');
await test('Export 7: long export – estimated file size, live panel summary, hidden tab (WebCodecs keeps running)', async () => {
  await state(() => window.__polaroidApp.controller.clearPhotos());
  await page.setInputFiles('#file-input', ['photo_landscape_01.jpg', 'photo_portrait_02.jpg', 'photo_landscape_07.jpg'].map((f) => path.join(fixtures, f)));
  await waitFramesReady(3);
  await setSetting('camera.duration', 4);
  await setExport('hd', 30, 'auto', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'webm-vp9' && p.transparent === true && p.frames === 120; }, null, { timeout: 30000 });
  await openDialog();
  // Estimated size before the export starts: in the dialog plan and in the panel summary.
  const before = await state(() => {
    const p = window.__polaroidApp.controller.getPlan();
    return {
      bitrate: p.bitrate,
      estimatedBytes: p.estimatedBytes,
      summary: document.getElementById('export-plan-summary').textContent,
      quick: document.getElementById('export-quick-panel').textContent,
      quickPlan: p.quickSummary,
    };
  });
  check(before.estimatedBytes === Math.round((before.bitrate * 4) / 8), `Estimated size: ${before.estimatedBytes} bei ${before.bitrate} bit/s`);
  check(/file size ≈ \d+\.\d{2} MB \(estimated\)/.test(before.summary), `Plan with estimated size: ${before.summary}`);
  check(/≈ \d+\.\d{2} MB/.test(before.quick) && before.quick === before.quickPlan, `Panel summary before export: ${before.quick}`);
  await snap('17_export_estimate.png');

  const downloadPromise = page.waitForEvent('download', { timeout: 180000 });
  await page.click('#btn-export-start');
  await page.waitForFunction(() => window.__polaroidApp.controller.exporting === true && document.getElementById('export-progress-block').hidden === false);
  // Emulate a hidden tab while the WebCodecs export runs.
  await state(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.getElementById('export-tab-hint')?.hidden === false);
  const mid = await state(() => ({
    exporting: window.__polaroidApp.controller.exporting,
    hint: document.getElementById('export-tab-hint').textContent,
    hintWarn: document.getElementById('export-tab-hint').classList.contains('is-warn'),
    hintVisible: document.getElementById('export-tab-hint').hidden === false && document.getElementById('export-tab-hint').getBoundingClientRect().height > 10,
    hintInDialog: (() => {
      const h = document.getElementById('export-tab-hint').getBoundingClientRect();
      const d = document.getElementById('export-dialog').getBoundingClientRect();
      return h.top >= d.top && h.bottom <= d.bottom && h.left >= d.left && h.right <= d.right;
    })(),
    quick: document.getElementById('export-quick-panel').textContent,
    panelExportDisabled: [...document.querySelectorAll('#export-controls-panel [data-setting^="export."]')].every((el) => el.disabled),
    dialogExportDisabled: [...document.querySelectorAll('#export-controls-dialog [data-setting^="export."]')].every((el) => el.disabled),
  }));
  check(mid.hintVisible && mid.hintInDialog && mid.hint.includes('keeps running') && mid.hint.includes('WebCodecs') && !mid.hintWarn, `Hint with hidden tab (visible in dialog: ${mid.hintInDialog}): ${mid.hint}`);
  check(mid.quick.includes('Export running:') && /\d+%/.test(mid.quick) && mid.quick.includes('tab hidden'), `Panel during export: ${mid.quick}`);
  check(mid.panelExportDisabled && mid.dialogExportDisabled, `Export settings locked during the export (panel ${mid.panelExportDisabled}, dialog ${mid.dialogExportDisabled})`);
  await snap('18_export_tab_hidden.png');
  // The export keeps running while the tab is hidden and finishes with a download.
  const download = await downloadPromise;
  const file = path.join(artifacts, 'long_hd_720p_vp9_alpha.webm');
  await download.saveAs(file);
  check(download.suggestedFilename() === 'web-snap-animator_1280x720_30fps_webm-vp9_alpha.webm', `File name: ${download.suggestedFilename()}`);
  await page.waitForFunction(() => window.__polaroidApp.controller.exporting === false, null, { timeout: 120000 });
  // Restore visibility: hint disappears, panel shows the finished export.
  await state(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.getElementById('export-tab-hint')?.hidden === true);
  const done = await state(() => ({
    quick: document.getElementById('export-quick-panel').textContent,
    result: document.getElementById('export-result').textContent,
    startDisabled: document.getElementById('btn-export-start').disabled,
    panelExportDisabled: [...document.querySelectorAll('#export-controls-panel [data-setting^="export."]')].some((el) => el.disabled),
    tabHint: document.getElementById('export-tab-hint').textContent,
    size: window.__polaroidApp.controller.lastExport?.sizeBytes ?? 0,
  }));
  check(done.result.includes('Done:') && /MB/.test(done.result), `Result: ${done.result}`);
  check(done.quick.startsWith('Last export: web-snap-animator_1280x720_30fps_webm-vp9_alpha.webm') && /MB/.test(done.quick), `Panel after export: ${done.quick}`);
  check(!done.startDisabled && !done.panelExportDisabled && done.tabHint === '', `State after export: ${JSON.stringify(done)}`);
  if (HAS_FFMPEG) {
    const v = ffprobe(file).streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9' && v.width === 1280 && v.height === 720 && Number(v.nb_read_frames) === 120 && v.tags?.alpha_mode === '1', `Long export: ${JSON.stringify({ codec: v.codec_name, w: v.width, h: v.height, f: v.nb_read_frames, tags: v.tags })}`);
  }
  // A changed plan replaces the result note in the panel; the dialog resets to the plan.
  await setSetting('camera.duration', 2);
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.frames === 60 && document.getElementById('export-quick-panel').textContent === p.quickSummary; }, null, { timeout: 10000 });
  const afterChange = await state(() => ({ quick: document.getElementById('export-quick-panel').textContent }));
  check(afterChange.quick.includes('60 frames') && afterChange.quick.includes('≈'), `Panel follows the new plan: ${afterChange.quick}`);
  await closeDialog();
});

await test('Export 8: hidden tab with MediaRecorder – clear warning', async () => {
  await setSetting('camera.duration', 2);
  await setExport('hd', 24, 'mediarecorder', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mediarecorder' && p.frames === 48; }, null, { timeout: 30000 });
  await openDialog();
  const before = await state(() => ({ hintHidden: document.getElementById('export-tab-hint').hidden, quick: document.getElementById('export-quick-panel').textContent }));
  check(before.hintHidden === true, 'No tab hint without a running export');
  check(before.quick.includes('MediaRecorder') && before.quick.includes('≈'), `Panel summary MediaRecorder: ${before.quick}`);
  await page.click('#btn-export-start');
  await page.waitForFunction(() => window.__polaroidApp.controller.exporting === true && document.getElementById('export-progress-block').hidden === false);
  await state(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.getElementById('export-tab-hint')?.hidden === false);
  const mid = await state(() => ({
    hint: document.getElementById('export-tab-hint').textContent,
    hintWarn: document.getElementById('export-tab-hint').classList.contains('is-warn'),
    quick: document.getElementById('export-quick-panel').textContent,
  }));
  check(mid.hintWarn && mid.hint.includes('Real-time capture') && (mid.hint.includes('stutter') || mid.hint.includes('drop frames')), `MediaRecorder hint: ${mid.hint}`);
  check(mid.quick.includes('tab hidden') && mid.quick.includes('stutter'), `Panel hint MediaRecorder: ${mid.quick}`);
  // Back to the foreground: the warning goes away and the export is cancelled cleanly.
  await state(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.getElementById('export-tab-hint')?.hidden === true);
  await page.click('#btn-export-cancel');
  await page.waitForFunction(() => window.__polaroidApp.controller.exporting === false, null, { timeout: 30000 });
  const after = await state(() => ({ hintHidden: document.getElementById('export-tab-hint').hidden, result: document.getElementById('export-result').textContent }));
  check(after.hintHidden && after.result.includes('cancelled'), `After cancel: ${JSON.stringify(after)}`);
  await closeDialog();
  await setExport('hd', 30, 'auto', 'auto');
  await setSetting('camera.duration', 6);
});

section('Speed, background & parallax');
await test('Speed: tempo factor shortens flight time, plan and timeline; loop stays seamless', async () => {
  await state(() => window.__polaroidApp.controller.clearPhotos());
  await page.setInputFiles('#file-input', ['photo_landscape_01.jpg', 'photo_portrait_02.jpg', 'photo_landscape_07.jpg'].map((f) => path.join(fixtures, f)));
  await waitFramesReady(3);
  await setSetting('camera.duration', 14);
  await setSetting('camera.speed', 2);
  await setExport('hd', 30, 'auto', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.duration === 7 && p.frames === 210; }, null, { timeout: 30000 });
  const fast = await state(() => {
    const c = window.__polaroidApp.controller;
    const P = c.layout.period;
    return {
      speed: c.settings.camera.speed,
      period: P,
      rigSpeed: c.scene.rig.speed,
      wraps: c.scene.rig.getPose(0).position.distanceTo(c.scene.rig.getPose(7).position),
      timelineMax: document.getElementById('timeline').max,
      label: document.getElementById('time-label').textContent,
      info: document.getElementById('layout-info').textContent,
      out: document.querySelector('#panel [data-output="camera.speed"]')?.textContent ?? '',
      slider: document.querySelector('#panel [data-setting="camera.speed"]')?.value ?? '',
    };
  });
  check(fast.speed === 2 && fast.slider === '2', `Speed control: ${JSON.stringify({ speed: fast.speed, slider: fast.slider })}`);
  check(fast.out === '2.00×', `Tempo display: ${fast.out}`);
  check(near(fast.rigSpeed, fast.period / 7, 1e-6), `Camera tempo: ${fast.rigSpeed} vs ${fast.period / 7}`);
  check(fast.wraps < 1e-6, `Loop seamless after 7 s: distance ${fast.wraps}`);
  check(fast.timelineMax === '7' && fast.label.includes('/ 0:07'), `Timeline: max ${fast.timelineMax}, label ${fast.label}`);
  check(fast.info.includes('over 7.0 s') && fast.info.includes('speed 2.00×'), `Info line: ${fast.info}`);
  // Slider path: half speed doubles the video length.
  await page.locator('#panel [data-setting="camera.speed"]').fill('0.5');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.duration === 28 && p.frames === 840; }, null, { timeout: 30000 });
  const slow = await state(() => ({
    slider: document.querySelector('#panel [data-setting="camera.speed"]').value,
    out: document.querySelector('#panel [data-output="camera.speed"]').textContent,
    timelineMax: document.getElementById('timeline').max,
    label: document.getElementById('time-label').textContent,
    info: document.getElementById('layout-info').textContent,
  }));
  check(slow.slider === '0.5' && slow.out === '0.50×' && slow.timelineMax === '28' && slow.label.includes('/ 0:28'), `Half speed: ${JSON.stringify(slow)}`);
  check(slow.info.includes('over 28.0 s') && slow.info.includes('speed 0.50×'), `Info line half speed: ${slow.info}`);
  // Back to normal for the following tests.
  await state(() => { const c = window.__polaroidApp.controller; c.setSetting('camera.speed', 1); c.setSetting('camera.duration', 6); });
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.duration === 6 && p.frames === 180; }, null, { timeout: 30000 });
});

await test('Background image is upright (top = top)', async () => {
  if (!HAS_FFMPEG) return;
  const bgPath = path.join(artifacts, 'bg_topred_botblue.png');
  const gen = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x180', '-f', 'lavfi', '-i', 'color=c=blue:s=320x180', '-filter_complex', 'vstack=inputs=2', '-frames:v', '1', bgPath]);
  check(gen.status === 0, `Test image: ${gen.stderr}`);
  await page.setInputFiles('#bg-input', bgPath);
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap !== null, null, { timeout: 10000 });
  const px = await state(() => {
    const c = window.__polaroidApp.controller;
    c.scene.renderAt(0, null);
    const gl = c.scene.canvas;
    const c2 = document.createElement('canvas');
    c2.width = gl.width;
    c2.height = gl.height;
    const ctx = c2.getContext('2d');
    ctx.drawImage(gl, 0, 0);
    const top = ctx.getImageData(Math.floor(gl.width / 2), 4, 1, 1).data;
    const bottom = ctx.getImageData(Math.floor(gl.width / 2), gl.height - 5, 1, 1).data;
    return { top: [top[0], top[1], top[2]], bottom: [bottom[0], bottom[1], bottom[2]], size: [gl.width, gl.height] };
  });
  check(px.top[0] > 180 && px.top[2] < 70, `Top must be red (test image top red): ${JSON.stringify(px)}`);
  check(px.bottom[2] > 180 && px.bottom[0] < 70, `Bottom must be blue (test image bottom blue): ${JSON.stringify(px)}`);
  await page.locator('#btn-bg-clear').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap === null, null, { timeout: 5000 });
});

await test('Parallax shifts the background visibly against the camera movement', async () => {
  await page.setInputFiles('#bg-input', path.join(fixtures, 'bg_sky.jpg'));
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap !== null, null, { timeout: 10000 });
  await setSetting('camera.sway', 0.6);
  await setSetting('backdrop.parallax', 0.5);
  const m = await state(() => {
    const c = window.__polaroidApp.controller;
    const D = c.settings.camera.duration;
    let tX = 0, xBest = 0, tY = 0, yBest = 0;
    for (let t = 0; t < D; t += 0.25) {
      const p = c.scene.rig.getPose(t).position;
      if (Math.abs(p.x) > Math.abs(xBest)) { xBest = p.x; tX = t; }
      if (Math.abs(p.y) > Math.abs(yBest)) { yBest = p.y; tY = t; }
    }
    const bd = () => c.scene.camera.children.find((o) => o.renderOrder === -100 && o.geometry);
    const meas = (v, t) => {
      c.setSetting('backdrop.parallax', v);
      c.scene.renderAt(t, null);
      const mesh = bd();
      const cam = c.scene.camera;
      const halfViewW = Math.tan((cam.fov * Math.PI) / 360) * 80 * cam.aspect;
      const halfViewH = Math.tan((cam.fov * Math.PI) / 360) * 80;
      const p = c.scene.rig.getPose(t).position;
      return { par: v, meshX: mesh.position.x, meshY: mesh.position.y, camX: p.x, camY: p.y, fracX: mesh.position.x / halfViewW, fracY: mesh.position.y / halfViewH, scaleX: mesh.scale.x };
    };
    return {
      x: { par0: meas(0, tX), par05: meas(0.5, tX), par1: meas(1, tX) },
      y: { par0: meas(0, tY), par1: meas(1, tY) },
    };
  });
  check(Math.abs(m.x.par1.camX) > 0.2, `Camera must sway sideways (sway): camX=${m.x.par1.camX}`);
  check(Math.abs(m.x.par0.meshX) < 1e-9 && Math.abs(m.x.par0.meshY) < 1e-9, `Parallax 0 = fixed: ${JSON.stringify(m.x.par0)}`);
  check(m.x.par1.meshX * m.x.par1.camX < 0, `Parallax must shift against the camera movement: ${JSON.stringify({ camX: m.x.par1.camX, meshX: m.x.par1.meshX })}`);
  check(Math.abs(m.x.par1.fracX) > 0.05 && Math.abs(m.x.par1.fracX) <= 0.125, `Parallax visible (share of half the view width): ${m.x.par1.fracX}`);
  check(Math.abs(m.x.par05.fracX) > 0.02 && Math.abs(m.x.par1.fracX) > Math.abs(m.x.par05.fracX) + 0.02, `Parallax scales with the slider: ${JSON.stringify([m.x.par0.fracX, m.x.par05.fracX, m.x.par1.fracX])}`);
  check(Math.abs(m.y.par0.meshY) < 1e-9 && Math.abs(m.y.par1.fracY) > 0.03 && Math.abs(m.y.par1.fracY) <= 0.097 && m.y.par1.meshY * m.y.par1.camY < 0, `Vertical shift: ${JSON.stringify({ camY: m.y.par1.camY, fracY: m.y.par1.fracY })}`);
  check(m.x.par1.scaleX > m.x.par0.scaleX, 'Edge margin grows with the parallax value');
  await state(() => window.__polaroidApp.controller.setSetting('backdrop.parallax', 0.5));
  await page.locator('#btn-bg-clear').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap === null, null, { timeout: 5000 });
});

section('Reset');

const RESET_DEFAULTS = {
  frame: { enabled: true, border: 1, paperColor: '#f6f3ec', caption: 'index', gloss: 0.35, back: 'hidden' },
  layout: { seed: 4711, mode: 'tunnel', spreadX: 3.2, spreadY: 2.1, spacing: 3.4, tilt: 14, scaleMin: 0.72, scaleMax: 1.08 },
  camera: { duration: 14, speed: 1, fov: 50, sway: 0.6, roll: 4, fade: true, fadeStrength: 0.5, lookAhead: 4.5 },
  backdrop: { parallax: 0.5 },
  render: { toneMapping: true, exposure: 1 },
  export: { resolution: 'fhd', aspect: 'landscape', fps: 30, profile: 'auto', alphaMode: 'auto', matteColor: '#101014' },
};

await test('Reset settings restores all defaults; photos and the background image stay', async () => {
  // Make sure there are photos and a background image (content must survive the reset).
  const count = await state(() => window.__polaroidApp.controller.photos.length);
  if (count !== 3) {
    await state(() => window.__polaroidApp.controller.clearPhotos());
    await page.setInputFiles('#file-input', ['photo_landscape_01.jpg', 'photo_portrait_02.jpg', 'photo_landscape_07.jpg'].map((f) => path.join(fixtures, f)));
    await waitFramesReady(3);
  }
  await page.setInputFiles('#bg-input', path.join(fixtures, 'bg_sky.jpg'));
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap !== null, null, { timeout: 10000 });

  const changed = [
    ['camera.duration', 20], ['camera.speed', 5], ['camera.fov', 70], ['camera.sway', 0], ['camera.roll', 9],
    ['camera.lookAhead', 8], ['camera.fade', false], ['camera.fadeStrength', 0.8],
    ['layout.seed', 424242], ['layout.spreadX', 5], ['layout.spreadY', 3], ['layout.spacing', 5], ['layout.tilt', 30],
    ['layout.scaleMin', 0.9], ['layout.scaleMax', 1.4],
    ['backdrop.parallax', 1],
    ['render.toneMapping', false], ['render.exposure', 1.3],
    ['frame.enabled', false], ['frame.border', 2], ['frame.paperColor', '#112233'], ['frame.caption', 'filename'], ['frame.gloss', 0.9], ['frame.back', 'white'],
    ['export.resolution', '4k'], ['export.aspect', 'portrait'], ['export.fps', 60], ['export.profile', 'mp4-avc'], ['export.alphaMode', 'opaque'], ['export.matteColor', '#334455'],
  ];
  for (const [p, v] of changed) await setSetting(p, v);
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    const p = c.getPlan();
    return p !== null && p.width === 2160 && p.height === 3840 && p.fps === 60 && !c.busyFrames && c.settings.frame.border === 2;
  }, null, { timeout: 30000 });
  // Sanity: nothing is at its default value any more.
  for (const [p, v] of changed) {
    const now = await page.evaluate((pathName) => {
      const [g, k] = pathName.split('.');
      return window.__polaroidApp.controller.settings[g][k];
    }, p);
    check(now === v, `setting ${p} = ${String(now)} (expected ${String(v)})`);
  }

  await page.locator('#btn-reset-settings').click();
  await page.waitForFunction((defs) => {
    const c = window.__polaroidApp.controller;
    const p = c.getPlan();
    return JSON.stringify(c.settings) === JSON.stringify(defs) && p !== null && p.width === 1920 && p.height === 1080 && p.fps === 30 && p.frames === 420 && !c.busyFrames;
  }, RESET_DEFAULTS, { timeout: 30000 });

  const r = await state(() => {
    const c = window.__polaroidApp.controller;
    const val = (pathName) => {
      const el = document.querySelector(`#panel [data-setting="${pathName}"]`);
      return el ? (el.type === 'checkbox' ? String(el.checked) : el.value) : null;
    };
    const out = (pathName) => document.querySelector(`#panel [data-output="${pathName}"]`)?.textContent ?? null;
    return {
      settings: JSON.stringify(c.settings),
      photos: c.photos.length,
      bgName: c.backgroundName,
      hasBg: c.backgroundBitmap !== null,
      bgStatus: document.getElementById('bg-status').textContent,
      toast: document.getElementById('toast').textContent,
      toastHidden: document.getElementById('toast').hidden,
      speed: val('camera.speed'), speedOut: out('camera.speed'),
      durationOut: out('camera.duration'),
      seed: val('layout.seed'), tiltOut: out('layout.tilt'),
      enabled: val('frame.enabled'), caption: val('frame.caption'), glossOut: out('frame.gloss'),
      parallax: val('backdrop.parallax'),
      resolution: val('export.resolution'), fps: val('export.fps'), profile: val('export.profile'),
      timelineMax: document.getElementById('timeline').max,
      layoutInfo: document.getElementById('layout-info').textContent,
      alphaBadge: document.getElementById('alpha-badge').textContent,
      summary: document.getElementById('export-plan-summary').textContent,
      cardCount: c.scene.getCardCount(),
      bgMesh: c.scene.camera.children.some((o) => o.renderOrder === -100 && o.geometry),
    };
  });
  check(r.settings === JSON.stringify(RESET_DEFAULTS), `Settings after reset: ${r.settings}`);
  check(r.photos === 3 && r.cardCount === 3, `Photos kept: ${r.photos}/${r.cardCount}`);
  check(r.hasBg && r.bgName === 'bg_sky.jpg' && r.bgMesh && r.bgStatus.startsWith('Background image: '), `Background kept: ${JSON.stringify({ hasBg: r.hasBg, bgName: r.bgName, bgStatus: r.bgStatus })}`);
  check(r.toast === 'Settings reset to defaults.' && !r.toastHidden, `Toast: ${r.toast}`);
  check(r.speed === '1' && r.speedOut === '1.00×' && r.durationOut === '14.0 s', `Camera controls: ${JSON.stringify({ speed: r.speed, speedOut: r.speedOut, durationOut: r.durationOut })}`);
  check(r.seed === '4711' && r.tiltOut === '14°', `Layout controls: ${JSON.stringify({ seed: r.seed, tiltOut: r.tiltOut })}`);
  check(r.enabled === 'true' && r.caption === 'index' && r.glossOut === '0.35', `Frame controls: ${JSON.stringify({ enabled: r.enabled, caption: r.caption, glossOut: r.glossOut })}`);
  check(r.parallax === '0.5', `Parallax control: ${r.parallax}`);
  check(r.resolution === 'fhd' && r.fps === '30' && r.profile === 'auto', `Export controls: ${JSON.stringify({ resolution: r.resolution, fps: r.fps, profile: r.profile })}`);
  check(r.timelineMax === '14', `Timeline: ${r.timelineMax}`);
  check(r.layoutInfo.includes('14.0 s') && r.layoutInfo.includes('speed 1.00×'), `Info line: ${r.layoutInfo}`);
  check(r.alphaBadge === 'Opaque', `Alpha badge: ${r.alphaBadge}`);
  check(r.summary.includes('1920×1080 · 30 fps · 420 frames') && r.summary.includes('opaque (background image)'), `Plan summary: ${r.summary}`);

  // Clean up for the following tests.
  await page.locator('#btn-bg-clear').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap === null, null, { timeout: 5000 });
});

section('Motion modes');
await test('Motion modes: rain, pile, orbit, carousel, bloom, wave, warp, flipbook, vortex, ferris and drift move cards or camera, loop seamlessly and render non-empty frames', async () => {
  await state(() => window.__polaroidApp.controller.clearPhotos());
  await page.setInputFiles('#file-input', ['photo_landscape_01.jpg', 'photo_portrait_02.jpg', 'photo_landscape_07.jpg'].map((f) => path.join(fixtures, f)));
  await waitFramesReady(3);
  await setSetting('camera.duration', 8);
  await setSetting('camera.speed', 1);
  const names = { rain: 'Rain', pile: 'Pile', orbit: 'Orbit', carousel: 'Carousel', bloom: 'Bloom', wave: 'Wave', warp: 'Warp', flipbook: 'Flipbook', vortex: 'Vortex', ferris: 'Ferris wheel', drift: 'Drift' };
  // Sliders that the panel must hide while the mode is selected (no effect in it).
  const unusedSliders = {
    rain: ['layout.spreadX', 'layout.spreadY', 'layout.tilt', 'camera.fade', 'camera.fadeStrength'],
    pile: ['layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    orbit: ['layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    carousel: ['layout.spreadX', 'layout.spreadY', 'layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    bloom: ['layout.spreadY', 'layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    wave: ['layout.spreadX', 'layout.spreadY', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    warp: ['layout.spacing', 'layout.tilt', 'camera.fade', 'camera.fadeStrength'],
    flipbook: ['layout.spreadX', 'layout.spreadY', 'layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    vortex: ['layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    ferris: ['layout.spreadX', 'layout.spreadY', 'layout.spacing', 'layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
    drift: ['layout.tilt', 'camera.lookAhead', 'camera.fade', 'camera.fadeStrength'],
  };
  for (const mode of ['rain', 'pile', 'orbit', 'carousel', 'bloom', 'wave', 'warp', 'flipbook', 'vortex', 'ferris', 'drift']) {
    await page.locator('#panel [data-setting="layout.mode"]').selectOption(mode);
    await page.waitForFunction((m) => { const c = window.__polaroidApp.controller; return c.layout.mode === m && c.layout.cards.length === 3; }, mode, { timeout: 10000 });
    const r = await state((m) => {
      const c = window.__polaroidApp.controller;
      const cam = c.scene.camera;
      const D = c.settings.camera.duration;
      const sample = (t) => {
        c.scene.renderAt(t, null);
        return {
          cam: cam.position.toArray(),
          cards: [0, 1, 2].map((i) => {
            const mesh = c.scene.getCardMesh(i);
            return { p: mesh.position.toArray(), r: mesh.rotation.toArray().slice(0, 3), visible: mesh.visible, opacity: mesh.material.opacity };
          }),
        };
      };
      const a = sample(0);
      const b = sample(0.3 * D);
      const end = sample(D);
      // Read back a small copy of the rendered canvas at mid-cycle: the frame must not be empty.
      c.scene.renderAt(0.45 * D, null);
      const gl = c.scene.canvas;
      const c2 = document.createElement('canvas');
      c2.width = 160;
      c2.height = 90;
      const ctx = c2.getContext('2d');
      ctx.drawImage(gl, 0, 0, 160, 90);
      const countOpaque = () => {
        ctx.drawImage(gl, 0, 0, 160, 90);
        const px = ctx.getImageData(0, 0, 160, 90).data;
        let n = 0;
        for (let k = 3; k < px.length; k += 4) if (px[k] > 40) n++;
        return n;
      };
      const opaqueAt = (t) => {
        c.scene.renderAt(t, null);
        return countOpaque();
      };
      const opaque = opaqueAt(0.45 * D);
      // Dense scan over the loop, including t = 0: the frame must not be empty.
      const dense = [];
      for (let k = 0; k < 16; k++) dense.push(opaqueAt((k / 16) * D));
      c.scene.renderAt(0.45 * D, null);
      return {
        mode: c.layout.mode,
        meshes: c.scene.getMeshCount(),
        hidden: [...document.querySelectorAll('#panel .field[hidden], #panel .check[hidden]')].map((el) => el.querySelector('[data-setting]')?.dataset.setting).filter(Boolean).sort(),
        info: document.getElementById('layout-info').textContent,
        sceneInfo: document.getElementById('scene-info').textContent,
        a,
        b,
        end,
        opaque,
        dense,
      };
    }, mode);
    check(r.mode === mode && r.meshes === 3, `${mode}: mode active, 3 cards (${JSON.stringify({ mode: r.mode, meshes: r.meshes })}`);
    check(r.info.includes('· 8.0 s ') && r.info.includes('speed 1.00×'), `${mode}: layout info line "${r.info}"`);
    const wantHidden = [...unusedSliders[mode]].sort();
    check(JSON.stringify(r.hidden) === JSON.stringify(wantHidden), `${mode}: hidden sliders ${r.hidden.join(', ')} (expected ${wantHidden.join(', ')})`);
    check(r.sceneInfo.includes(names[mode]), `${mode}: scene info "${r.sceneInfo}"`);
    check(r.opaque > 120, `${mode}: frame is not empty (${r.opaque} opaque pixels)`);
    // Rain, pile, warp and bloom let cards leave the frame or fade on purpose
    // (bloom fades its cards out while they gather in the centre, so they cannot
    // intersect there); all other modes keep at least one card in view at every
    // time of the loop.
    if (!['rain', 'pile', 'warp', 'bloom'].includes(mode)) {
      const minOpaque = Math.min(...r.dense);
      check(minOpaque > 120, `${mode}: no empty frame at 16 times over the loop, incl. t = 0 (min ${minOpaque} opaque pixels)`);
    }
    const dist3 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const camMoved = dist3(r.a.cam, r.b.cam);
    const cardMoved = r.a.cards.map((card, i) => dist3(card.p, r.b.cards[i].p));
    if (mode === 'orbit') {
      check(camMoved > 0.5, `orbit: camera orbits the cloud (moved ${camMoved.toFixed(2)} u)`);
      check(Math.hypot(r.a.cam[0], r.a.cam[2]) > 5 && r.a.cam[1] > 0.5, `orbit: camera on the circle above the centre (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
      check(cardMoved.every((d) => d < 1e-6), 'orbit: cards stay still while the camera moves');
    } else if (mode === 'rain') {
      const falling = r.a.cards.some((card, i) => card.visible && r.b.cards[i].visible && r.b.cards[i].p[1] < card.p[1] - 0.3);
      check(falling, `rain: at least one card falls down between t=0 and t=2.4 s (${JSON.stringify(r.a.cards.map((c, i) => [c.visible, +r.b.cards[i].p[1].toFixed(2) - +c.p[1].toFixed(2)]))})`);
      check(r.a.cards.every((card) => card.p[2] < -4), 'rain: cards are in front of the camera');
      check(Math.abs(r.a.cam[2]) < 1e-9, 'rain: camera stays at z = 0');
    } else if (mode === 'pile') {
      check(r.a.cam[1] > 8 && Math.abs(r.a.cam[0]) < 1, `pile: camera looks down from above (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
      const flying = r.b.cards.some((card, i) => (card.visible && (!r.a.cards[i].visible || cardMoved[i] > 0.3)) || (card.visible && cardMoved[i] > 0.3));
      check(flying, `pile: a card flies in from the side (moved ${cardMoved.map((d) => d.toFixed(2)).join(', ')})`);
    } else if (mode === 'carousel') {
      check(cardMoved.some((d) => d > 0.3), `carousel: cards turn with the rack (moved ${cardMoved.map((d) => d.toFixed(2)).join(', ')})`);
      check(r.a.cam[2] > 5 && Math.abs(r.a.cam[0]) < 1, `carousel: camera in front of the rack (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
    } else if (mode === 'bloom') {
      check(cardMoved.every((d) => d > 0.3), `bloom: every card bursts outward between t=0 and t=2.4 s (moved ${cardMoved.map((d) => d.toFixed(2)).join(', ')})`);
      const nearCentre = r.a.cards.every((card) => Math.hypot(card.p[0], card.p[1], card.p[2]) < 1.2);
      check(nearCentre, `bloom: cards gather in the centre at t=0 (${JSON.stringify(r.a.cards.map((c) => +Math.hypot(c.p[0], c.p[1], c.p[2]).toFixed(2)))})`);
      check(r.a.cam[2] > 5 && Math.abs(r.a.cam[0]) < 1, `bloom: camera in front of the cluster (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
    } else if (mode === 'wave') {
      check(cardMoved.some((d) => d > 0.1), `wave: cards bob with the wave (moved ${cardMoved.map((d) => d.toFixed(2)).join(', ')})`);
      check(r.a.cards.every((card, i) => Math.abs(card.p[0] - r.b.cards[i].p[0]) < 1e-6), 'wave: cards keep their column (x stays)');
      check(r.a.cam[2] > 4 && Math.abs(r.a.cam[0]) < 1, `wave: camera in front of the sheet (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
    } else if (mode === 'warp') {
      const rushing = r.a.cards.some((card, i) => r.b.cards[i].p[2] > card.p[2] + 1);
      check(rushing, `warp: cards rush towards the camera (dz ${r.a.cards.map((c, i) => +(r.b.cards[i].p[2] - c.p[2]).toFixed(2)).join(', ')})`);
      check(r.a.cards.every((card) => card.p[2] < 0), 'warp: cards stay in front of the camera');
      check(Math.abs(r.a.cam[2]) < 1e-9, 'warp: camera stays at z = 0');
    } else if (mode === 'vortex') {
      const rising = r.a.cards.some((card, i) => r.b.cards[i].p[1] > card.p[1] + 0.3);
      check(rising, `vortex: a card rises between t=0 and t=2.4 s (dy ${r.a.cards.map((c, i) => +(r.b.cards[i].p[1] - c.p[1]).toFixed(2)).join(', ')})`);
      check(r.a.cam[2] > 5 && Math.abs(r.a.cam[0]) < 1, `vortex: camera in front of the funnel (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
    } else if (mode === 'ferris') {
      check(cardMoved.some((d) => d > 0.3), `ferris: cards ride the turning wheel (moved ${cardMoved.map((d) => d.toFixed(2)).join(', ')})`);
      check(r.a.cards.every((card, i) => Math.abs(card.p[2] - r.b.cards[i].p[2]) < 1e-6), 'ferris: cards stay in the wheel plane (z stays)');
      check(r.a.cam[2] > 5 && Math.abs(r.a.cam[0]) < 1, `ferris: camera in front of the wheel (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
    } else if (mode === 'drift') {
      check(cardMoved.some((d) => d > 0.1), `drift: cards float around their spot (moved ${cardMoved.map((d) => d.toFixed(2)).join(', ')})`);
      check(r.a.cards.every((card) => card.opacity === 1), 'drift: cards stay fully opaque');
      check(r.a.cam[2] > 5 && Math.abs(r.a.cam[0]) < 1, `drift: camera in front of the cloud (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
    } else {
      const visibleA = r.a.cards.filter((card) => card.visible).length;
      const visibleB = r.b.cards.filter((card) => card.visible).length;
      check(visibleA === 1 && visibleB === 1, `flipbook: exactly one card is on screen (${visibleA}, ${visibleB})`);
      const turned = Math.abs(r.b.cards[0].r[0] - r.a.cards[0].r[0]);
      check(turned > 0.3, `flipbook: the page turns over time (tilt ${r.a.cards[0].r[0].toFixed(2)} -> ${r.b.cards[0].r[0].toFixed(2)})`);
      check(r.a.cards.every((card) => Math.hypot(card.p[0], card.p[1], card.p[2]) < 1e-9), 'flipbook: all cards share one spot');
      check(r.a.cam[2] > 3 && Math.abs(r.a.cam[0]) < 1, `flipbook: camera in front of the spot (${r.a.cam.map((v) => v.toFixed(2)).join(', ')})`);
    }
    // Seamless loop: the pose at the end of the cycle equals the start for camera and cards.
    check(dist3(r.a.cam, r.end.cam) < 1e-6, `${mode}: camera wraps seamlessly (delta ${dist3(r.a.cam, r.end.cam)})`);
    check(r.a.cards.every((card, i) => dist3(card.p, r.end.cards[i].p) < 1e-6), `${mode}: cards wrap seamlessly`);
  }
  // Tunnel uses every slider: all layout and camera fields are visible again.
  await page.locator('#panel [data-setting="layout.mode"]').selectOption('tunnel');
  await page.waitForFunction(() => { const c = window.__polaroidApp.controller; return c.layout.mode === 'tunnel' && c.layout.cards.length === 3; }, null, { timeout: 10000 });
  const tunnelSliders = await state(() => ({
    hidden: [...document.querySelectorAll('#panel .field[hidden], #panel .check[hidden]')].map((el) => el.querySelector('[data-setting]')?.dataset.setting).filter(Boolean),
    shown: [...document.querySelectorAll('#panel [data-setting^="layout."], #panel [data-setting^="camera."]')].filter((el) => el.closest('.field, .check')?.hidden === false).length,
    spreadX: document.querySelector('#panel [data-setting="layout.spreadX"]')?.closest('.field')?.hidden,
  }));
  check(tunnelSliders.hidden.length === 0, `tunnel: all sliders visible again (hidden: ${tunnelSliders.hidden.join(', ')})`);
  check(tunnelSliders.shown === 16 && tunnelSliders.spreadX === false, `tunnel: 16 layout and camera fields visible (${tunnelSliders.shown}, spreadX hidden ${tunnelSliders.spreadX})`);
  // Distance fade is off in the motion modes: a short corridor fade range (small depth
  // spacing, low fade strength) must not turn overlapping cards semi-transparent.
  await setSetting('layout.spacing', 1.8);
  await setSetting('camera.fadeStrength', 0.15);
  for (const mode of ['rain', 'orbit', 'pile', 'carousel', 'bloom', 'wave', 'warp', 'flipbook', 'vortex', 'ferris', 'drift']) {
    await page.locator('#panel [data-setting="layout.mode"]').selectOption(mode);
    await page.waitForFunction((m) => window.__polaroidApp.controller.layout.mode === m, mode, { timeout: 10000 });
    const o = await state((m) => {
      const c = window.__polaroidApp.controller;
      const D = c.settings.camera.duration;
      const n = c.layout.cards.length;
      const sm = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
      let checked = 0;
      let minOpacity = 1;
      for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
        c.scene.renderAt(t * D, null);
        const w = (t % 1);
        for (let i = 0; i < n; i++) {
          const mesh = c.scene.getCardMesh(i);
          let full = true;
          if (m === 'rain') {
            const p = (w + c.layout.cards[i].y) % 1;
            full = p > 0.06 && p < 0.94;
          } else if (m === 'pile') {
            const start = (i / n) * 0.66;
            full = w >= start + 0.16 && w <= 0.93;
          } else if (m === 'warp') {
            const p = (w + c.layout.cards[i].z) % 1;
            full = p > 0.09 && p < 0.86;
          } else if (m === 'flipbook') {
            // Active cards are fully opaque (a page stays 1.15 slots on screen, so two
            // pages overlap briefly at a handover); waiting cards are hidden.
            const delta = ((((w * n - i + 0.6) % n) + n) % n);
            full = delta < 1.15;
          } else if (m === 'vortex') {
            const p = (w + c.layout.cards[i].z) % 1;
            full = p > 0.1 && p < 0.88;
          }
          if (!full) continue;
          checked++;
          minOpacity = Math.min(minOpacity, mesh.material.opacity);
        }
      }
      c.scene.renderAt(0.45 * D, null);
      return { fadeStart: c.scene.rig.fadeStart, fadeEnd: c.scene.rig.fadeEnd, checked, minOpacity };
    }, mode);
    check(!Number.isFinite(o.fadeStart) && !Number.isFinite(o.fadeEnd), `${mode}: distance fade is off (${o.fadeStart}, ${o.fadeEnd})`);
    check(o.checked > 0 && o.minOpacity === 1, `${mode}: away from the mode's own fade, cards stay fully opaque (${JSON.stringify(o)})`);
  }
  await setSetting('layout.spacing', 3.4);
  await setSetting('camera.fadeStrength', 0.5);

  // One photo, default hidden back: the front-facing modes must still show the card
  // at every time of the loop (no empty frames). Rain, pile, warp and vortex fade or
  // leave the frame on purpose and are not part of this check.
  await state(() => window.__polaroidApp.controller.clearPhotos());
  await page.setInputFiles('#file-input', path.join(fixtures, 'photo_landscape_01.jpg'));
  await waitFramesReady(1);
  for (const mode of ['orbit', 'carousel', 'bloom', 'flipbook', 'ferris', 'drift', 'wave']) {
    await page.locator('#panel [data-setting="layout.mode"]').selectOption(mode);
    await page.waitForFunction((m) => { const c = window.__polaroidApp.controller; return c.layout.mode === m && c.layout.cards.length === 1; }, mode, { timeout: 10000 });
    const one = await state((m) => {
      const c = window.__polaroidApp.controller;
      const D = c.settings.camera.duration;
      const gl = c.scene.canvas;
      const c2 = document.createElement('canvas');
      c2.width = 160;
      c2.height = 90;
      const ctx = c2.getContext('2d');
      const vals = [];
      for (let k = 0; k < 24; k++) {
        c.scene.renderAt((k / 24) * D, null);
        ctx.drawImage(gl, 0, 0, 160, 90);
        const px = ctx.getImageData(0, 0, 160, 90).data;
        let n = 0;
        for (let j = 3; j < px.length; j += 4) if (px[j] > 40) n++;
        vals.push(n);
      }
      c.scene.renderAt(0.45 * D, null);
      return { mode: c.layout.mode, min: Math.min(...vals), vals };
    }, mode);
    check(one.min > 120, `${mode} with 1 photo: no empty frame over the loop (min ${one.min} of 24 samples: ${one.vals.join(',')})`);
  }

  // Framing follows the video aspect: in portrait and square every card centre of the
  // fitted modes stays inside the frame and the frame is not empty.
  await state(() => window.__polaroidApp.controller.clearPhotos());
  await page.setInputFiles('#file-input', ['photo_landscape_01.jpg', 'photo_portrait_02.jpg', 'photo_landscape_07.jpg'].map((f) => path.join(fixtures, f)));
  await waitFramesReady(3);
  for (const [aspect, ratio] of [['portrait', 9 / 16], ['square', 1]]) {
    await setSetting('export.aspect', aspect);
    for (const mode of ['wave', 'ferris', 'drift', 'carousel', 'orbit', 'vortex', 'bloom', 'flipbook']) {
      await page.locator('#panel [data-setting="layout.mode"]').selectOption(mode);
      await page.waitForFunction(([m, r]) => {
        const c = window.__polaroidApp.controller;
        return c.layout.mode === m && c.layout.cards.length === 3 && Math.abs(c.scene.camera.aspect - r) < 0.01;
      }, [mode, ratio], { timeout: 10000 });
      const f = await state((m) => {
        const c = window.__polaroidApp.controller;
        const cam = c.scene.camera;
        const D = c.settings.camera.duration;
        const gl = c.scene.canvas;
        const c2 = document.createElement('canvas');
        c2.width = 160;
        c2.height = 90;
        const ctx = c2.getContext('2d');
        let inView = 0;
        let total = 0;
        let maxOut = 0;
        let minOpaque = Infinity;
        for (let k = 0; k < 8; k++) {
          c.scene.renderAt((k / 8) * D, null);
          // Bloom is hidden at the gather point (u = 0): skip that sample for the frame check.
          if (m === 'bloom' && k === 0) continue;
          for (let i = 0; i < c.layout.cards.length; i++) {
            const ndc = c.scene.getCardMesh(i).position.clone().project(cam);
            total++;
            if (Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1) inView++;
            maxOut = Math.max(maxOut, Math.abs(ndc.x), Math.abs(ndc.y));
          }
          ctx.drawImage(gl, 0, 0, 160, 90);
          const px = ctx.getImageData(0, 0, 160, 90).data;
          let n = 0;
          for (let j = 3; j < px.length; j += 4) if (px[j] > 40) n++;
          minOpaque = Math.min(minOpaque, n);
        }
        c.scene.renderAt(0.45 * D, null);
        return { mode: c.layout.mode, inView, total, maxOut, minOpaque };
      }, mode);
      check(f.inView === f.total, `${aspect} ${mode}: all card centres inside the frame (${f.inView}/${f.total}, max |ndc| ${f.maxOut.toFixed(2)})`);
      check(f.minOpaque > 120, `${aspect} ${mode}: frame is not empty (min ${f.minOpaque} opaque pixels)`);
    }
  }
  await setSetting('export.aspect', 'landscape');
  await page.waitForFunction(() => { const c = window.__polaroidApp.controller; return Math.abs(c.scene.camera.aspect - 16 / 9) < 0.01; }, null, { timeout: 10000 });

  // The FOV slider is a visible zoom in the motion modes: with the same layout,
  // tele enlarges the projected card positions and wide angle shrinks them.
  await page.locator('#panel [data-setting="layout.mode"]').selectOption('wave');
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return c.layout.mode === 'wave' && c.layout.cards.length === 3 && Math.abs(c.scene.camera.aspect - 16 / 9) < 0.01;
  }, null, { timeout: 10000 });
  const zoom = await state(() => {
    const c = window.__polaroidApp.controller;
    const cam = c.scene.camera;
    const D = c.settings.camera.duration;
    const span = () => {
      c.scene.renderAt(0.45 * D, null);
      let m = 0;
      for (let i = 0; i < c.layout.cards.length; i++) {
        const p = c.scene.getCardMesh(i).position.clone().project(cam);
        m = Math.max(m, Math.abs(p.x), Math.abs(p.y));
      }
      return m;
    };
    c.setSetting('camera.fov', 50);
    const at50 = span();
    c.setSetting('camera.fov', 30);
    const at30 = span();
    c.setSetting('camera.fov', 15);
    const at15 = span();
    c.setSetting('camera.fov', 85);
    const at85 = span();
    c.setSetting('camera.fov', 50);
    return { at50, at30, at15, at85 };
  });
  const fovMin = await page.locator('[data-setting="camera.fov"]').first().getAttribute('min');
  check(fovMin === '15', `FOV slider minimum: ${fovMin}`);
  check(zoom.at30 > zoom.at50 * 1.3, `FOV 30° zooms in (${zoom.at50.toFixed(2)} -> ${zoom.at30.toFixed(2)})`);
  check(zoom.at15 > zoom.at30 * 1.3, `FOV 15° zooms in further (${zoom.at30.toFixed(2)} -> ${zoom.at15.toFixed(2)})`);
  check(zoom.at85 < zoom.at50 * 0.85, `FOV 85° zooms out (${zoom.at50.toFixed(2)} -> ${zoom.at85.toFixed(2)})`);

  // Back to the default mode and state for the final test.
  await page.locator('#panel [data-setting="layout.mode"]').selectOption('tunnel');
  await setSetting('camera.duration', 14);
  await state(() => window.__polaroidApp.controller.clearPhotos());
  await page.waitForFunction(() => window.__polaroidApp.controller.layout.mode === 'tunnel' && window.__polaroidApp.controller.photos.length === 0, null, { timeout: 10000 });
});

section('Card backs & video format');
await test('Card backs (white, same photo, another photo) show when a card turns away; portrait/square format changes preview, plan and export', async () => {
  await state(() => window.__polaroidApp.controller.clearPhotos());
  await page.setInputFiles('#file-input', ['photo_landscape_01.jpg', 'photo_portrait_02.jpg', 'photo_landscape_07.jpg'].map((f) => path.join(fixtures, f)));
  await waitFramesReady(3);
  await setSetting('camera.duration', 8);
  await page.locator('#panel [data-setting="layout.mode"]').selectOption('orbit');
  await page.waitForFunction(() => window.__polaroidApp.controller.layout.mode === 'orbit' && window.__polaroidApp.controller.layout.cards.length === 3, null, { timeout: 10000 });

  // Probe: put card 0 alone at the origin, look at it from the front and from behind, read the centre pixel.
  const probe = (back) => state((b) => {
    const c = window.__polaroidApp.controller;
    c.scene.renderAt(0, null);
    const sc = c.scene;
    const m = sc.getCardMesh(0);
    const saved = sc.cards.map((e) => ({ e, v: e.mesh.visible, p: e.mesh.position.clone(), r: e.mesh.rotation.clone() }));
    const cam = sc.camera;
    const read = (rot) => {
      m.position.set(0, 0, 0);
      m.scale.setScalar(1);
      m.rotation.set(0, rot, 0);
      cam.position.set(0, 0, 7);
      cam.up.set(0, 1, 0);
      cam.lookAt(0, 0, 0);
      cam.fov = 50;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      sc.renderer.setClearColor(0x000000, 0);
      sc.renderer.render(sc.scene, cam);
      const cv = sc.canvas;
      const c2 = document.createElement('canvas');
      c2.width = 9;
      c2.height = 9;
      const ctx = c2.getContext('2d');
      ctx.drawImage(cv, Math.round(cv.width / 2 - 9), Math.round(cv.height / 2 - 9), 18, 18, 0, 0, 9, 9);
      return Array.from(ctx.getImageData(4, 4, 1, 1).data);
    };
    const uvBox = (geom) => {
      const uv = geom.attributes.uv;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let k = 0; k < uv.count; k++) {
        u0 = Math.min(u0, uv.getX(k));
        u1 = Math.max(u1, uv.getX(k));
        v0 = Math.min(v0, uv.getY(k));
        v1 = Math.max(v1, uv.getY(k));
      }
      return [u0, u1, v0, v1];
    };
    const out = { front: null, back: null, backChildren: 0, frontUv: uvBox(m.geometry), backUv: null };
    for (const e of sc.cards) e.mesh.visible = e.mesh === m;
    out.backChildren = m.children.length;
    if (m.children.length > 0) out.backUv = uvBox(m.children[0].geometry);
    out.front = read(0);
    out.back = read(Math.PI);
    for (const s of saved) {
      s.e.mesh.visible = s.v;
      s.e.mesh.position.copy(s.p);
      s.e.mesh.rotation.copy(s.r);
    }
    c.scene.renderAt(0, null);
    return out;
  }, back);
  const diff = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
  const uvDiff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  for (const back of ['hidden', 'white', 'same', 'other']) {
    await setSetting('frame.back', back);
    await page.waitForFunction((b) => { const c = window.__polaroidApp.controller; return !c.busyFrames && c.settings.frame.back === b; }, back, { timeout: 20000 });
    await page.waitForTimeout(120);
    const p = await probe(back);
    check(p.front[3] > 200, `${back}: front face is drawn (${p.front})`);
    if (back === 'hidden') {
      check(p.backChildren === 0 && p.back[3] < 10, `hidden: back face is not drawn (${p.back})`);
    } else if (back === 'white') {
      check(p.backChildren === 1 && p.back[3] > 200 && p.back[0] > 190 && p.back[1] > 190 && p.back[2] > 180 && diff(p.back, p.front) > 30, `white: back is white paper (${p.back})`);
    } else if (back === 'same') {
      check(p.backChildren === 1 && p.back[3] > 200 && diff(p.back, p.front) < 14 && uvDiff(p.backUv, p.frontUv) < 1e-6, `same: back shows the same photo (front ${p.front}, back ${p.back}, uv ${JSON.stringify({ f: p.frontUv, b: p.backUv })})`);
    } else {
      check(p.backChildren === 1 && p.back[3] > 200 && uvDiff(p.backUv, p.frontUv) > 0.01 && uvDiff(p.backUv, [0, 1, 0, 1]) > 0.01, `other: back uses another photo from the atlas (uv ${JSON.stringify({ f: p.frontUv, b: p.backUv })})`);
    }
  }
  await page.locator('#panel [data-setting="frame.back"]').selectOption('hidden');
  await page.waitForFunction(() => window.__polaroidApp.controller.settings.frame.back === 'hidden' && !window.__polaroidApp.controller.busyFrames, null, { timeout: 20000 });

  // Video format: landscape 16:9, portrait 9:16, square 1:1 change the plan and the preview box.
  const formats = [
    ['portrait', 9 / 16, 1080, 1920],
    ['square', 1, 1080, 1080],
    ['landscape', 16 / 9, 1920, 1080],
  ];
  for (const [aspect, ratio, w, h] of formats) {
    await setSetting('export.aspect', aspect);
    await page.waitForFunction(([a, ew, eh]) => {
      const c = window.__polaroidApp.controller;
      const p = c.getPlan();
      return c.settings.export.aspect === a && p !== null && p.width === ew && p.height === eh;
    }, [aspect, w, h], { timeout: 30000 });
    await page.waitForTimeout(150);
    const f = await state(() => {
      const c = window.__polaroidApp.controller;
      const st = document.getElementById('stage');
      return {
        canvas: [c.scene.canvas.width, c.scene.canvas.height],
        stage: [st.clientWidth, st.clientHeight],
        label: [...document.querySelectorAll('#panel select[data-setting="export.resolution"] option')].map((o) => o.textContent).join(' | '),
        summary: c.getPlan().summary,
      };
    });
    check(Math.abs(f.canvas[0] / f.canvas[1] - ratio) < 0.02, `${aspect}: preview aspect ${f.canvas[0]}x${f.canvas[1]} (expected ratio ${ratio.toFixed(3)})`);
    check(f.canvas[0] === f.stage[0] && f.canvas[1] === f.stage[1], `${aspect}: canvas matches the stage (${f.canvas} vs ${f.stage})`);
    check(f.label.includes(`${w}×${h}`) && f.summary.includes(`${w}×${h}`), `${aspect}: labels and plan show ${w}×${h} (${f.label} / ${f.summary.slice(0, 60)})`);
  }

  // Real short portrait export (HD 720×1280) to prove the video uses the format.
  await state(() => {
    const c = window.__polaroidApp.controller;
    c.setSetting('camera.duration', 1);
    c.setSetting('export.resolution', 'hd');
    c.setSetting('export.fps', 24);
    c.setSetting('export.aspect', 'portrait');
  });
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.width === 720 && p.height === 1280 && p.frames === 24 && p.profile.id === 'webm-vp9' && p.transparent === true; }, null, { timeout: 30000 });
  await openDialog();
  const { file, suggested } = await runExport('portrait_hd_720x1280_vp9_alpha.webm', { verifyProgress: true });
  check(suggested === 'web-snap-animator_720x1280_24fps_webm-vp9_alpha.webm', `Portrait file name: ${suggested}`);
  if (HAS_FFMPEG) {
    const v = ffprobe(file).streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9' && v.width === 720 && v.height === 1280 && Number(v.nb_read_frames) === 24 && v.tags?.alpha_mode === '1', `Portrait export: ${JSON.stringify({ codec: v.codec_name, w: v.width, h: v.height, frames: v.nb_read_frames, tags: v.tags })}`);
  }
  const restored = await state(() => {
    const c = window.__polaroidApp.controller;
    const st = document.getElementById('stage');
    return { aspect: c.settings.export.aspect, canvas: [c.scene.canvas.width, c.scene.canvas.height], stage: [st.clientWidth, st.clientHeight] };
  });
  check(Math.abs(restored.canvas[0] / restored.canvas[1] - 9 / 16) < 0.02 && restored.canvas[0] === restored.stage[0] && restored.canvas[1] === restored.stage[1], `Preview back in portrait after export: ${JSON.stringify(restored)}`);

  // Back to defaults for the final test.
  await state(() => {
    const c = window.__polaroidApp.controller;
    c.setSetting('camera.duration', 14);
    c.setSetting('export.resolution', 'fhd');
    c.setSetting('export.fps', 30);
    c.setSetting('export.aspect', 'landscape');
    c.setSetting('layout.mode', 'tunnel');
  });
  await page.waitForFunction(() => { const c = window.__polaroidApp.controller; const p = c.getPlan(); return p && p.width === 1920 && p.height === 1080 && c.layout.mode === 'tunnel'; }, null, { timeout: 30000 });
  await state(() => window.__polaroidApp.controller.clearPhotos());
  await page.waitForFunction(() => window.__polaroidApp.controller.photos.length === 0, null, { timeout: 10000 });
});

section('Final');
await test('No unexpected console/page errors, no external requests', async () => {
  check(pageErrors.length === 0, `Page-Errors: ${pageErrors.join(' | ')}`);
  // Console errors are only tolerated for expected negative probes (invalid file / export failures).
  check(consoleErrors.length === 0, `Console-Errors: ${consoleErrors.slice(0, 5).join(' | ')}`);
  check(externalRequests.length === 0, `External requests: ${externalRequests.slice(0, 5).join(' | ')}`);
});

const summary = {
  date: new Date().toISOString(),
  chrome: CHROME,
  browserVersion: browser.version(),
  url: BASE,
  total: results.length,
  failed,
  passed: results.length - failed,
  stressInfo,
  results,
};
fs.writeFileSync(path.join(artifacts, 'report.json'), JSON.stringify(summary, null, 2));

await browser.close();
server.kill();
console.log(`\nResult: ${summary.passed}/${summary.total} tests passed, ${failed} failed.`);
if (VIDEO.alphaHd) console.log(`Artifacts: ${artifacts}`);
process.exit(failed ? 1 : 0);
