#!/usr/bin/env node
/**
 * End-to-end browser test for Polaroid Flythrough.
 *
 *   node tests/e2e/run-e2e.mjs            (or: npm run test:e2e)
 *
 * Starts the bundled mini server on a free port, drives the built app in the
 * locally installed Chrome/Chromium (playwright-core, no browser download) and
 * validates real exports with ffprobe/ffmpeg. Screenshots, exported videos and
 * report.json are written to tests/e2e/artifacts/.
 */
import { chromium } from 'playwright-core';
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
  console.error('Kein Chrome/Chromium/Edge gefunden. CHROME_PATH setzen.');
  process.exit(2);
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

section('Grundlagen');
await test('App startet: Version, leerer Zustand, kein Fehler', async () => {
  check(info0.version === 'v0.2.0', `Versionsbadge: ${info0.version}`);
  check(info0.background === null, 'scene.background muss null (transparent) sein');
  check(await page.locator('#empty-state').isVisible(), 'Empty-State sichtbar');
  check(await page.locator('#transport').isHidden(), 'Transport bei 0 Fotos versteckt');
  check(info0.title.includes('Polaroid'), 'Titel');
});
await test('Renderer: Alpha, premultipliedAlpha=false, preserveDrawingBuffer=true, WebGL2', async () => {
  check(info0.alpha === true, 'alpha muss true sein');
  check(info0.premultiplied === false, 'premultipliedAlpha muss false sein');
  check(info0.preserve === true, 'preserveDrawingBuffer muss true sein');
  check(info0.webgl2 === true, 'WebGL2 erwartet');
});
await snap('01_empty.png');

section('Foto-Upload & Polaroid-Rahmen');
const fixtureFiles = [
  'photo_landscape_01.jpg', 'photo_portrait_02.jpg', 'photo_square_03.png', 'photo_wide_04.webp',
  'photo_portrait_05.webp', 'photo_avif_06.avif', 'photo_landscape_07.jpg',
].map((f) => path.join(fixtures, f));

await test('Datei-Picker: 7 Bilder (JPEG/PNG/WebP/AVIF) + 1 ungültige Datei', async () => {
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
  check(s.names.length === 7, `7 Fotos erwartet, erhalten ${s.names.length}`);
  check(s.names[5] === 'photo_avif_06.avif', 'AVIF muss geladen sein');
  check(s.dims[5][0] === 1400 && s.dims[5][1] === 933, `AVIF-Dimensionen: ${s.dims[5]}`);
  check(s.cards === 7 && s.atlas >= 1, `Karten/Atlas: ${s.cards}/${s.atlas}`);
  check(s.emptyHidden && s.transportVisible, 'UI muss Fotos zeigen');
  check(s.toast.includes('7 Fotos hinzugefügt') && s.toast.includes('übersprungen') && s.toastError, `Toast: ${s.toast}`);
  check(s.listItems === 7 && s.count === '7 / 400', `Liste: ${s.listItems}, Count: ${s.count}`);
});
await test('Rahmen: Seitenverhältnis erhalten, Hoch-/Querformat gemischt, Caption-Band unten', async () => {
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
    check(f.canvasW === e.w && f.canvasH === e.h, `Frame ${i}: ${f.canvasW}x${f.canvasH}, erwartet ${e.w}x${e.h}`);
    // The photo area inside the frame keeps the exact photo aspect.
    check(near(e.photoAspect, expectPhotoAspect(i), 0.004), `Foto-Seitenverhältnis ${i} verändert: ${e.photoAspect} vs ${expectPhotoAspect(i)}`);
  }
  check(s.frames[0].aspect > 1.15, `Querformat-Rahmen: ${s.frames[0].aspect}`);
  check(s.frames[1].aspect < 0.75, `Hochformat-Rahmen: ${s.frames[1].aspect}`);
  check(s.frames[3].aspect > 1.3, `Weitwinkel-Rahmen: ${s.frames[3].aspect}`);
});
await test('Rahmen aus: randlose Karte mit Original-Seitenverhältnis; wieder an', async () => {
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
  check(off.f0.w === 1024 && off.f0.h === 683, `Rahmenlos: ${off.f0.w}x${off.f0.h}`);
  check(near(off.f0.aspect, 1600 / 1067, 0.002), `Rahmenlos Querformat: ${off.f0.aspect}`);
  check(near(off.f1.aspect, 1067 / 1600, 0.002), `Rahmenlos Hochformat: ${off.f1.aspect}`);
  check(off.hintVisible && off.fieldsDisabled, 'Rahmen-aus-Hinweis und deaktivierte Felder');
  check(off.stats.texturesDisposed > before.texturesDisposed && off.stats.materialsDisposed > before.materialsDisposed && off.stats.geometriesDisposed > before.geometriesDisposed, `Dispose-Zähler: ${JSON.stringify(off.stats)}`);
  await page.waitForTimeout(150);
  await snap('03_frames_off.png');
  await setSetting('frame.enabled', true);
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return c.frames.length === 7 && !c.busyFrames && c.frames[0].aspect > 1.2 && c.frames[0].aspect < 1.3 && c.settings.frame.enabled === true;
  }, null, { timeout: 20000 });
});
await test('Rahmen-Parameter live: Randstärke, Papierfarbe, Caption, Glanz', async () => {
  const base = await state(() => ({ f0: { w: window.__polaroidApp.controller.frames[0].width, h: window.__polaroidApp.controller.frames[0].height } }));
  await page.locator('[data-setting="frame.border"]').first().fill('2');
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return !c.busyFrames && c.settings.frame.border === 2 && c.frames[0].width > 1150;
  }, null, { timeout: 20000 });
  const thick = await state(() => ({ w: window.__polaroidApp.controller.frames[0].width, h: window.__polaroidApp.controller.frames[0].height }));
  check(thick.w === 1024 + 2 * Math.round(1024 * 0.055 * 2), `Randstärke 2: Breite ${thick.w}`);
  check(thick.h > base.f0.h, 'Höhe muss mit Randstärke wachsen');

  await page.locator('[data-setting="frame.caption"]').first().selectOption('filename');
  await page.waitForFunction(() => !window.__polaroidApp.controller.busyFrames && window.__polaroidApp.controller.settings.frame.caption === 'filename', null, { timeout: 20000 });
  const capName = await state(() => window.__polaroidApp.controller.frames[0].width);
  check(capName === thick.w, 'Caption ändert die Kartengröße nicht');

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
  check(near(mat.roughness, 0.5, 0.001), `Gloss 1 → roughness 0.5, ist ${mat.roughness}`);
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

section('Reihenfolge & Verwaltung');
await test('Mischen, Umkehren, Verschieben, Entfernen (mit Dispose und Neuaufbau)', async () => {
  const before = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  await page.locator('[data-action="shuffle"]').click();
  await page.waitForFunction((b) => window.__polaroidApp.controller.photos.map((p) => p.name).join() !== b.join(), before, { timeout: 5000 }).catch(() => {});
  const shuffled = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  check(shuffled.slice().sort().join() === before.slice().sort().join(), 'Shuffle darf keine Fotos verlieren');
  await page.locator('[data-action="reverse"]').click();
  await page.waitForFunction((s) => window.__polaroidApp.controller.photos.map((p) => p.name).join() === s.slice().reverse().join(), shuffled);
  const reversed = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  await page.evaluate(() => window.__polaroidApp.controller.movePhoto(0, 2));
  const moved = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  check(moved[2] === reversed[0] && moved[0] === reversed[1] && moved[1] === reversed[2], `Verschieben: ${moved.join(' | ')}`);
  await waitFramesReady(7);
  // Remove via list button (third item after move).
  const removedName = moved[2];
  await page.locator('#photo-list .photo-item').nth(2).locator('[data-remove]').click();
  await waitFramesReady(6);
  const after = await state(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  check(after.length === 6 && !after.includes(removedName), 'Entferntes Foto muss verschwinden');
  check(await page.locator('#photo-list .photo-item').count() === 6, 'Liste muss 6 Einträge zeigen');
});

section('Raumverteilung & Kamera');
await test('Seed: deterministisch, Neu würfeln ändert Layout, Seed zurück stellt es wieder her', async () => {
  const a = await state(() => JSON.parse(JSON.stringify(window.__polaroidApp.controller.layout.cards)));
  await setSetting('layout.seed', 123456);
  await page.waitForTimeout(80);
  const b = await state(() => JSON.parse(JSON.stringify(window.__polaroidApp.controller.layout.cards)));
  check(JSON.stringify(a) !== JSON.stringify(b), 'Anderer Seed muss anderes Layout liefern');
  const meshPos = await state(() => {
    const c = window.__polaroidApp.controller;
    return c.scene.getCardMesh(0).position.toArray();
  });
  const card0 = await state(() => { const p = window.__polaroidApp.controller.layout.cards[0]; return [p.x, p.y, p.z]; });
  check(meshPos.every((v, i) => near(v, card0[i], 1e-6)), 'Mesh-Position muss zum Layout passen');
  await page.locator('[data-action="reroll-seed"]').click();
  await page.waitForTimeout(80);
  const seeded = await state(() => window.__polaroidApp.controller.settings.layout.seed);
  check(seeded !== 123456, 'Neu würfeln muss Seed ändern');
  await setSetting('layout.seed', 123456);
  await page.waitForTimeout(80);
  const c = await state(() => JSON.parse(JSON.stringify(window.__polaroidApp.controller.layout.cards)));
  check(JSON.stringify(b) === JSON.stringify(c), 'Gleicher Seed muss gleiches Layout liefern');
  await setSetting('layout.seed', 4711);
});
await test('Streuung, Abstand, Tilt, Skalierung, Modus (Tunnel/Shot) wirken live', async () => {
  const t0 = await state(() => {
    const c = window.__polaroidApp.controller;
    return { travel: c.layout.travel, period: c.layout.period, cards: JSON.parse(JSON.stringify(c.layout.cards)), info: document.getElementById('layout-info').textContent };
  });
  check(t0.period !== null, 'Tunnel: Periode muss gesetzt sein');
  await setSetting('layout.spacing', 5);
  await page.waitForTimeout(80);
  const t1 = await state(() => { const l = window.__polaroidApp.controller.layout; return { period: l.period, z0: l.cards[0].z, cards: l.cards.length }; });
  check(near(t1.period, 5 * 6, 1e-6) && near(t1.z0, -2.5, 1e-6), `Tiefenabstand: ${JSON.stringify(t1)}`);
  await page.locator('[data-setting="layout.mode"]').first().selectOption('shot');
  await page.waitForTimeout(100);
  const shot = await state(() => {
    const c = window.__polaroidApp.controller;
    return { period: c.layout.period, mode: c.layout.mode, travel: c.layout.travel, info: document.getElementById('layout-info').textContent, timelineMax: document.getElementById('timeline').max };
  });
  check(shot.mode === 'shot' && shot.period === null, 'Shot-Modus: keine Periode');
  check(near(shot.travel, 5 * (6 + 2), 1e-6), `Shot-Reisestrecke: ${shot.travel}`);
  check(shot.info.includes('Shot'), `Info-Text: ${shot.info}`);
  // Camera never clashes with a card centre in shot mode: clearance ellipse holds.
  const clearanceOk = await state(() => {
    const c = window.__polaroidApp.controller;
    const l = c.layout;
    return l.cards.every((p) => Math.hypot(p.x / l.clearanceX, p.y / l.clearanceY) >= 0.999);
  });
  check(clearanceOk, 'Karten außerhalb des Kamera-Freiraums');
  await page.locator('[data-setting="layout.mode"]').first().selectOption('tunnel');
  await setSetting('layout.spacing', 3.4);
  await setSetting('layout.seed', 4711);
});
await test('Transport: Play/Pause, Timeline-Scrubbing, Loop-Toggle, Tastatur', async () => {
  await setSetting('camera.duration', 4);
  await page.locator('#btn-play').click();
  await page.waitForFunction(() => {
    const c = window.__polaroidApp.controller;
    return c.playing && c.time > 0.25;
  }, null, { timeout: 6000 });
  const playing = await state(() => ({ playing: window.__polaroidApp.controller.playing, time: window.__polaroidApp.controller.time, label: document.getElementById('btn-play').textContent }));
  check(playing.playing && playing.time > 0.25, `Play: ${JSON.stringify(playing)}`);
  check(playing.label === '❚❚', `Play-Label: ${playing.label}`);
  // Scrub via the timeline input (real DOM event).
  await page.locator('#timeline').evaluate((el) => { el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const scrubbed = await state(() => window.__polaroidApp.controller.time);
  check(near(scrubbed, 2, 0.6), `Scrub-Zeit: ${scrubbed}`);
  await page.locator('#btn-play').click();
  const paused = await state(() => window.__polaroidApp.controller.playing);
  check(paused === false, 'Pause');
  // Loop off: playback stops at the end.
  await page.locator('#loop-toggle').uncheck();
  await page.locator('#btn-play').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.playing === false, null, { timeout: 8000 });
  const ended = await state(() => ({ time: window.__polaroidApp.controller.time, dur: window.__polaroidApp.controller.settings.camera.duration }));
  check(near(ended.time, ended.dur, 1e-6), `Ende ohne Loop: ${JSON.stringify(ended)}`);
  // Loop on + tunnel wraps around.
  await page.locator('#loop-toggle').check();
  await page.evaluate(() => window.__polaroidApp.controller.seek(3.85));
  await page.locator('#btn-play').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.time < 1.5 && window.__polaroidApp.controller.playing, null, { timeout: 5000 });
  // Keyboard: Space pauses.
  await page.locator('#stage').click({ position: { x: 30, y: 80 } });
  await page.keyboard.press('Space');
  const kbd = await state(() => ({ playing: window.__polaroidApp.controller.playing, loop: window.__polaroidApp.controller.loop }));
  check(kbd.playing === false, 'Leertaste muss pausieren');
  await page.keyboard.press('f');
  check((await state(() => window.__polaroidApp.controller.settings.frame.enabled)) === false, 'F schaltet Rahmen aus');
  await page.keyboard.press('f');
  await waitFramesReady(6);
  await page.waitForTimeout(300);
  await page.keyboard.press('l');
  check((await state(() => window.__polaroidApp.controller.loop)) === false, 'L schaltet Loop um');
  await page.keyboard.press('l');
  await setSetting('camera.duration', 6);
  await page.evaluate(() => window.__polaroidApp.controller.seek(0));
  await page.waitForTimeout(150);
  await snap('02_loaded.png');
});

section('Drag & Drop, Hintergrundbild');
await test('Drag & Drop: Overlay erscheint, Datei wird als Foto übernommen', async () => {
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
  check(await page.locator('#drop-overlay').isVisible(), 'Drop-Overlay muss sichtbar sein');
  await page.evaluate(() => {
    window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt }));
  });
  await waitFramesReady(7);
  const s = await state(() => ({
    names: window.__polaroidApp.controller.photos.map((p) => p.name),
    overlayHidden: document.getElementById('drop-overlay').hidden,
    cards: window.__polaroidApp.controller.scene.getCardCount(),
  }));
  check(s.names.includes('drag_drop_foto.jpg'), 'Drop-Datei muss in der Liste sein');
  check(s.overlayHidden && s.cards === 7, `Overlay/Karten: ${JSON.stringify(s)}`);
});
await test('Hintergrundbild: Cover-Backdrop, Exportplan opak, Entfernen stellt Transparenz her', async () => {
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
  check(withBg.name === 'bg_sky.jpg' && withBg.hasBackdropMesh && withBg.backdropDepth < 0, 'Backdrop-Mesh muss als Kamera-Kind existieren');
  check(withBg.status.includes('bg_sky.jpg'), `Status: ${withBg.status}`);
  check(withBg.sceneBackground === null, 'scene.background bleibt null (Backdrop ist ein Mesh)');
  check(withBg.plan && withBg.plan.profile === 'mp4-avc' && withBg.plan.transparent === false && withBg.plan.matte === null, `Plan mit Hintergrund: ${JSON.stringify(withBg.plan)}`);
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
  check(without.bg === null && !without.hasBackdropMesh, 'Backdrop muss entfernt sein');
  check(without.plan && without.plan.profile === 'webm-vp9' && without.plan.transparent === true, `Plan ohne Hintergrund: ${JSON.stringify(without.plan)}`);
});

const HAS_FFMPEG = hasFfmpeg();
console.log(`\nffprobe/ffmpeg verfügbar: ${HAS_FFMPEG}`);

const VIDEO = {
  alphaHd: path.join(artifacts, 'alpha_hd_720p_vp9.webm'),
  mp4Fhd: path.join(artifacts, 'opaque_fhd_1080p_h264_bg.mp4'),
  matteHd: path.join(artifacts, 'matte_hd_720p_h264.mp4'),
  uhd: path.join(artifacts, 'opaque_4k_2160p_vp9.webm'),
  recorder: path.join(artifacts, 'recorder_hd_720p.webm'),
};

section('Video-Export (WebCodecs + Muxer)');
await test('Dialog: Capabilities, Plan, Alpha-Hinweis, Start-Button', async () => {
  await setExport('hd', 30, 'auto', 'auto');
  await openDialog();
  const d = await readDialogText();
  const caps = await state(() => window.__polaroidApp.controller.caps);
  check(caps.webcodecs === true, 'WebCodecs muss verfügbar sein');
  const byId = Object.fromEntries(caps.profiles.map((p) => [p.id, p]));
  check(byId['webm-vp9'].supported && byId['webm-vp9'].alphaCapable, 'VP9 mit Alpha muss unterstützt sein');
  check(byId['mp4-avc'].supported && !byId['mp4-avc'].alphaCapable, 'H.264 ohne Alpha');
  check(byId['mediarecorder'].supported, 'MediaRecorder-Fallback verfügbar');
  check(d.summary.includes('1280×720') && d.summary.includes('30 fps') && d.summary.includes('mit Alpha-Kanal') && d.summary.includes('WebM · VP9'), `Summary: ${d.summary}`);
  check(d.hint.includes('Transparenz aktiv') && !d.hintClass.includes('is-warn'), `Alpha-Hinweis: ${d.hint}`);
  check(d.startDisabled === false, 'Start-Button muss aktiv sein');
  const listCount = await page.locator('#export-caps li').count();
  check(listCount === 6, `Capability-Liste: ${listCount}`);
  await snap('05_export_dialog.png');

  // Explicit non-alpha profile without background: the dialog must warn clearly and
  // announce the replacement background (never silently render black).
  await page.locator('#export-controls-dialog [data-setting="export.profile"]').selectOption('mp4-avc');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mp4-avc'; });
  const warn = await readDialogText();
  check(warn.hintClass.includes('is-warn') && /kein alpha/i.test(warn.hint) && warn.hint.includes('#101014'), `Alpha-Warnung: ${warn.hint}`);
  check(warn.summary.includes('Ersatz-Hintergrund #101014'), `Plan mit Matte: ${warn.summary}`);
  check((await page.locator('#export-controls-panel [data-setting="export.profile"]').inputValue()) === 'mp4-avc', 'Panel- und Dialogsteuerung müssen synchron sein');
  await page.locator('#export-controls-dialog [data-setting="export.profile"]').selectOption('auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'webm-vp9' && p.transparent === true; });
  const back = await readDialogText();
  check(back.hint.includes('Transparenz aktiv') && !back.hintClass.includes('is-warn'), `Hinweis nach Zurückschalten: ${back.hint}`);
});

await test('Export 1: HD 1280×720, 30 fps, 2 s, WebM VP9 mit echtem Alpha + Fortschritt + Auto-Download', async () => {
  await setSetting('camera.duration', 2);
  await waitCaps();
  await page.evaluate(() => { window.__polaroidApp.controller.resetExportResult(); });
  const beforeViewport = await state(() => window.__polaroidApp.controller.scene.getViewport());
  const { file, suggested, progress } = await runExport('alpha_hd_720p_vp9.webm', { verifyProgress: true });
  check(suggested === 'polaroid-flythrough_1280x720_30fps_webm-vp9_alpha.webm', `Dateiname: ${suggested}`);
  check(fs.statSync(file).size > 20_000, 'Datei zu klein');
  const d = await readDialogText();
  check(d.result.includes('Fertig') && d.result.includes('Download automatisch gestartet'), `Ergebnis: ${d.result}`);
  check(progress.some((p) => p.phase === 'encode') && progress[progress.length - 1].phase === 'done', `Fortschrittsphasen: ${progress.map((p) => p.phase).join(',')}`);
  const framesSeen = progress.filter((p) => p.phase === 'encode' || p.phase === 'finalize').map((p) => p.frame);
  check(Math.max(...framesSeen) === 60, `Fortschritt bis Frame 60: ${Math.max(...framesSeen)}`);
  check(progress.some((p) => p.fraction > 0.3 && p.fraction < 0.7 && p.eta !== null), 'ETA muss während des Exports geliefert werden');
  const afterViewport = await state(() => {
    const c = window.__polaroidApp.controller;
    return { viewport: c.scene.getViewport(), canvasW: c.scene.canvas.width, canvasH: c.scene.canvas.height, stage: [document.getElementById('stage').clientWidth, document.getElementById('stage').clientHeight], exporting: c.exporting };
  });
  check(afterViewport.exporting === false, 'Export muss beendet sein');
  check(afterViewport.viewport.width === beforeViewport.width && afterViewport.viewport.dpr === beforeViewport.dpr, `Preview-Viewport wiederhergestellt: ${JSON.stringify(afterViewport.viewport)} vs ${JSON.stringify(beforeViewport)}`);
  check(afterViewport.canvasW === afterViewport.stage[0] && afterViewport.canvasH === afterViewport.stage[1], `Canvas-Größe nach Export: ${afterViewport.canvasW}x${afterViewport.canvasH} vs Stage ${afterViewport.stage}`);
  check(afterViewport.viewport.width === afterViewport.stage[0], 'Viewport-Breite = Stage-Breite');
  await page.waitForTimeout(250);
  await snap('06_after_alpha_export.png');
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9', `Codec: ${v.codec_name}`);
    check(v.width === 1280 && v.height === 720, `Auflösung: ${v.width}x${v.height}`);
    check(v.r_frame_rate === '30/1' && v.avg_frame_rate === '30/1', `FPS: ${v.r_frame_rate}/${v.avg_frame_rate}`);
    check(Number(v.nb_read_frames) === 60, `Frames: ${v.nb_read_frames}`);
    check(near(Number(p.format.duration), 2, 0.05), `Dauer: ${p.format.duration}`);
    check(p.format.format_name.includes('webm'), `Container: ${p.format.format_name}`);
    check(v.tags?.alpha_mode === '1', `alpha_mode Tag fehlt: ${JSON.stringify(v.tags)}`);
    const stats = alphaPlaneStats(file, [0, 15, 30, 45, 59]);
    check(stats.length === 5, `Alpha-Frames dekodiert: ${stats.length}`);
    for (const s of stats) {
      check(s.ymin !== undefined && s.ymin <= 8, `Alpha muss transparente Pixel enthalten (YMIN=${s.ymin})`);
      check(s.ymax !== undefined && s.ymax >= 240, `Alpha muss opake Karten enthalten (YMAX=${s.ymax})`);
    }
    const probePath = file.replace(/\.webm$/, '_frame30.png');
    const ex = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-c:v', 'libvpx-vp9', '-i', file, '-vf', 'select=eq(n\\,30)', '-frames:v', '1', probePath]);
    check(ex.status === 0, `Frame-Extraktion: ${ex.stderr}`);
  }
});

await test('Export 2: Full HD 1920×1080, 30 fps, H.264/MP4, Hintergrundbild (opak)', async () => {
  await page.setInputFiles('#bg-input', path.join(fixtures, 'bg_sky.jpg'));
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap !== null, null, { timeout: 10000 });
  await setSetting('camera.duration', 1.5);
  await setExport('fhd', 30, 'auto', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mp4-avc' && p.frames === 45; }, null, { timeout: 30000 });
  await openDialog();
  const d = await readDialogText();
  check(d.summary.includes('1920×1080') && d.summary.includes('MP4 · H.264') && d.summary.includes('opak (Hintergrundbild)'), `Summary: ${d.summary}`);
  check(d.hint.includes('Hintergrundbild aktiv'), `Hinweis: ${d.hint}`);
  const { file, suggested } = await runExport('opaque_fhd_1080p_h264_bg.mp4');
  check(suggested === 'polaroid-flythrough_1920x1080_30fps_mp4-avc.mp4', `Dateiname: ${suggested}`);
  await snap('07_background_export_done.png');
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'h264', `Codec: ${v.codec_name}`);
    check(v.width === 1920 && v.height === 1080, `Auflösung: ${v.width}x${v.height}`);
    check(Number(v.nb_read_frames) === 45, `Frames: ${v.nb_read_frames}`);
    check(near(Number(p.format.duration), 1.5, 0.06), `Dauer: ${p.format.duration}`);
    check(!v.tags?.alpha_mode, 'MP4 H.264 darf kein Alpha-Tag tragen');
    const corners = cornerPixels(file, 0.5);
    const matte = hexToRgb('#101014');
    const bgColor = corners.tl;
    // Background image pixels are not the matte colour and not transparent black.
    check(!colorNear(bgColor, matte, 6), `Ecke sollte Hintergrundbild sein, nicht Matte: ${bgColor}`);
    check(bgColor.some((c) => c > 12), `Ecke darf nicht schwarz/transparent sein: ${bgColor}`);
    const ex = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '0.7', '-i', file, '-frames:v', '1', path.join(artifacts, 'opaque_fhd_frame.png')]);
    check(ex.status === 0, `Frame-Extraktion: ${ex.stderr}`);
  }
  await page.locator('#btn-bg-clear').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap === null, null, { timeout: 5000 });
});

await test('Export 3: HD 1280×720, 24 fps, 1 s, opaker Ersatz-Hintergrund (Matte) statt Alpha', async () => {
  await setSetting('camera.duration', 1);
  await setExport('hd', 24, 'auto', 'opaque');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mp4-avc' && p.frames === 24 && p.matteColor !== null; }, null, { timeout: 30000 });
  await openDialog();
  const d = await readDialogText();
  check(d.summary.includes('1280×720') && d.summary.includes('24 Frames') && d.summary.includes('Ersatz-Hintergrund #101014'), `Summary: ${d.summary}`);
  check(d.hint.includes('Opaker Export gewählt') && d.hint.includes('#101014'), `Hinweis: ${d.hint}`);
  const { file } = await runExport('matte_hd_720p_h264.mp4');
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.width === 1280 && v.height === 720 && v.codec_name === 'h264' && Number(v.nb_read_frames) === 24, `Stream: ${v.codec_name} ${v.width}x${v.height} ${v.nb_read_frames}f`);
    check(!v.tags?.alpha_mode, 'Kein Alpha-Tag erwartet');
    const corners = cornerPixels(file, 0.5);
    const matte = hexToRgb('#101014');
    const hits = [corners.tl, corners.br].filter((c) => colorNear(c, matte, 14)).length;
    check(hits >= 1, `Matte-Farbe ${matte} nicht in den Ecken gefunden: ${JSON.stringify(corners)}`);
  }
  await setExport('hd', 30, 'auto', 'auto');
});

section('4K-Export');
await test('Export 4: 4K 3840×2160, 24 fps, 1 s, VP9 – UI bleibt reaktionsfähig', async () => {
  await setSetting('camera.duration', 1);
  // Explicit profile: with "Automatisch" the app prefers MP4/H.264 for opaque exports; here we
  // want to exercise the 4K VP9 WebCodecs path.
  await setExport('4k', 24, 'webm-vp9', 'opaque');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.width === 3840 && p.height === 2160 && p.frames === 24 && p.profile.id === 'webm-vp9'; }, null, { timeout: 30000 });
  await openDialog();
  const d = await readDialogText();
  check(d.summary.includes('3840×2160') && d.summary.includes('24 Frames') && d.summary.includes('WebM · VP9'), `Summary: ${d.summary}`);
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
  check(final.last && final.last.frames === 24, `4K-Export: ${JSON.stringify(final.last)}`);
  check(final.canvasW === 1088 && final.canvasH === 848, `Preview-Canvas nach 4K wiederhergestellt: ${final.canvasW}x${final.canvasH}`);
  const duringSamples = samples.filter((x) => x.exporting);
  check(duringSamples.length >= 1, `Mindestens eine Fortschrittsmessung während des 4K-Exports: ${samples.length}`);
  const lastRaf = Math.max(...duringSamples.map((x) => x.raf));
  check(lastRaf >= 5, `UI muss während des 4K-Exports weiter rendern (rAF-Zähler: ${lastRaf}, Exportzeit ${final.last.elapsedMs} ms)`);
  console.log(`        4K: ${final.last.elapsedMs} ms, rAF-Ticks während Export: ${final.raf}, Messpunkte: ${duringSamples.map((x) => x.percent).join(' → ')}`);
  check(final.progress.some((p) => p.phase === 'encode' || p.phase === 'finalize'), 'Fortschritt während 4K');
  await snap('08_4k_done.png');
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.width === 3840 && v.height === 2160, `4K-Auflösung: ${v.width}x${v.height}`);
    check(v.codec_name === 'vp9', `4K-Codec: ${v.codec_name}`);
    check(Number(v.nb_read_frames) === 24, `4K-Frames: ${v.nb_read_frames}`);
    check(near(Number(p.format.duration), 1, 0.08), `4K-Dauer: ${p.format.duration}`);
    check(!v.tags?.alpha_mode, 'Opaker 4K-Export darf kein Alpha-Tag tragen');
    const frames = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'null', '-']);
    check(frames.status === 0, `4K-Dekodierung: ${frames.stderr}`);
    const ex4k = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '0.5', '-i', file, '-frames:v', '1', '-vf', 'scale=1280:-1', path.join(artifacts, 'opaque_4k_frame_small.png')]);
    check(ex4k.status === 0, `4K-Frame-Extraktion: ${ex4k.stderr}`);
  }
  await setExport('hd', 30, 'auto', 'auto');
});

section('MediaRecorder-Fallback & Abbruch');
await test('Export 5: MediaRecorder-Fallback, HD 1280×720, 24 fps, 1,5 s Echtzeit', async () => {
  await setSetting('camera.duration', 1.5);
  await setExport('hd', 24, 'mediarecorder', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mediarecorder' && p.frames === 36; }, null, { timeout: 30000 });
  await openDialog();
  const d = await readDialogText();
  check(d.summary.includes('MediaRecorder') && d.summary.includes('Ersatz-Hintergrund #101014'), `Summary: ${d.summary}`);
  check(d.hintClass.includes('is-warn') && /kein alpha/i.test(d.hint) && d.hint.includes('#101014'), `Hinweis (kein Alpha-Versprechen): ${d.hint}`);
  check(d.warnings.some((w) => w.includes('Echtzeit')) && d.warnings.some((w) => w.includes('Alpha')), `Warnungen: ${JSON.stringify(d.warnings)}`);
  const recPlan = await state(() => { const p = window.__polaroidApp.controller.getPlan(); return { transparent: p.transparent, matte: p.matteColor }; });
  check(recPlan.transparent === false && recPlan.matte === '#101014', `MediaRecorder-Plan opak: ${JSON.stringify(recPlan)}`);
  const started = Date.now();
  const { file, suggested, progress } = await runExport('recorder_hd_720p.webm', { verifyProgress: true });
  const elapsed = Date.now() - started;
  check(suggested === 'polaroid-flythrough_1280x720_24fps_mediarecorder.webm', `Dateiname ohne Alpha-Anspruch: ${suggested}`);
  check(elapsed >= 1400 && elapsed < 15000, `Echtzeitdauer plausibel: ${elapsed} ms`);
  check(progress.some((p) => p.phase === 'encode'), 'Fortschritt bei MediaRecorder');
  const result = await state(() => ({
    engine: window.__polaroidApp.controller.lastExport?.engine ?? null,
    viewport: window.__polaroidApp.controller.scene.getViewport(),
    canvasW: window.__polaroidApp.controller.scene.canvas.width,
    exporting: window.__polaroidApp.controller.exporting,
  }));
  check(result.engine === 'mediarecorder' && result.exporting === false, `Engine: ${result.engine}`);
  check(result.canvasW === 1088, `Preview wiederhergestellt: ${result.canvasW}`);
  if (HAS_FFMPEG) {
    const p = ffprobe(file);
    const v = p.streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9' || v.codec_name === 'vp8', `Recorder-Codec: ${v.codec_name}`);
    check(v.width === 1280 && v.height === 720, `Recorder-Auflösung: ${v.width}x${v.height}`);
    const frames = Number(v.nb_read_frames);
    check(frames >= 12 && frames <= 45, `Recorder-Frames (Echtzeit, leichte Abweichung ok): ${frames}`);
  }
  await setExport('hd', 30, 'auto', 'auto');
});

await test('Export 6: Abbruch per Cancel-Button, Zustand wird sauber wiederhergestellt', async () => {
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
  check(during.cancelVisible && during.startDisabled && during.closeDisabled, `Während Export: ${JSON.stringify(during)}`);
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
  check(after.result.includes('abgebrochen') && after.resultError && !after.resultHidden, `Ergebnis: ${after.result}`);
  check(after.dialogOpen && after.startDisabled === false && after.cancelHidden, `Dialogzustand: ${JSON.stringify(after)}`);
  check(after.lastExport === null, 'Kein Exportergebnis nach Abbruch');
  check(after.viewport.width === beforeViewport.width && after.canvasW === after.stageW && after.canvasH === after.stageH, `Preview nach Abbruch: ${after.canvasW}x${after.canvasH} / Stage ${after.stageW}x${after.stageH}`);
  await closeDialog();
  await setSetting('camera.duration', 6);
  await setExport('hd', 30, 'auto', 'auto');
});

section('Panel, Layout-UI & Stabilität');
await test('Panel einklappen/ausklappen vergrößert die Bühne und den Renderer', async () => {
  const w0 = await state(() => window.__polaroidApp.controller.scene.getViewport().width);
  await page.click('#btn-panel');
  await page.waitForFunction((w) => window.__polaroidApp.controller.scene.getViewport().width > w + 100, w0, { timeout: 5000 });
  const collapsed = await state(() => ({ w: window.__polaroidApp.controller.scene.getViewport().width, aria: document.getElementById('btn-panel').getAttribute('aria-expanded'), collapsed: document.getElementById('app').classList.contains('panel-collapsed'), canvasW: window.__polaroidApp.controller.scene.canvas.width }));
  check(collapsed.collapsed && collapsed.aria === 'false' && collapsed.w > w0 + 100 && collapsed.canvasW === collapsed.w, `Eingeklappt: ${JSON.stringify(collapsed)}`);
  await page.evaluate(() => window.__polaroidApp.controller.seek(2.5));
  await page.waitForTimeout(250);
  await snap('10_panel_collapsed.png');
  await page.click('#btn-panel');
  await page.waitForFunction((w) => Math.abs(window.__polaroidApp.controller.scene.getViewport().width - w) <= 1, w0, { timeout: 5000 });
  check((await state(() => document.getElementById('btn-panel').getAttribute('aria-expanded'))) === 'true', 'Wieder ausgeklappt');
});
await test('Darstellung: ACES-Tonemapping an/aus, Belichtung, Parallax, Fade – ohne Fehler', async () => {
  await page.locator('[data-setting="render.toneMapping"]').first().uncheck();
  await page.waitForTimeout(100);
  const off = await state(() => ({ tone: window.__polaroidApp.controller.scene.renderer.toneMapping, s: window.__polaroidApp.controller.settings.render.toneMapping }));
  check(off.s === false && off.tone === 0, `Tonemapping aus: ${JSON.stringify(off)}`);
  await page.locator('[data-setting="render.toneMapping"]').first().check();
  const on = await state(() => window.__polaroidApp.controller.scene.renderer.toneMapping);
  check(on === 4, `ACES an: ${on}`);
  await page.locator('[data-setting="render.exposure"]').first().fill('1.2');
  await page.locator('[data-setting="backdrop.parallax"]').first().fill('0.9');
  await page.locator('[data-setting="camera.fade"]').first().uncheck();
  await page.waitForTimeout(120);
  const s = await state(() => {
    const c = window.__polaroidApp.controller;
    return { exposure: c.scene.renderer.toneMappingExposure, fadeEnd: c.scene.rig.fadeEnd, opacity: c.scene.getCardMesh(0).material.opacity };
  });
  check(near(s.exposure, 1.2, 0.001) && s.fadeEnd === Infinity && s.opacity === 1, `Darstellung: ${JSON.stringify(s)}`);
  await page.locator('[data-setting="camera.fade"]').first().check();
  await page.locator('[data-setting="render.exposure"]').first().fill('1');
  await page.locator('[data-setting="backdrop.parallax"]').first().fill('0.5');
});
await test('Kamera-Parameter: Dauer, FOV, Sway, Roll, Look-Ahead, Fade-Stärke', async () => {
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
  check(near(s.fadeEnd, s.spacing * (2 + 12 * 0.8), 1e-6), `Fade-Reichweite: ${s.fadeEnd}`);
  check(s.roll <= s.rollMax + 1e-9, 'Roll innerhalb der Amplitude');
  check(s.label.includes('/ 0:06'), `Zeitlabel: ${s.label}`);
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
await test('Frames-Regeneration: Quelle der Wahrheit für Cache/Dispose', async () => {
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
  check(s1.cards === 7, 'Genau 7 Karten nach schnellen Änderungen');
  check(s1.stats.texturesDisposed >= s0.stats.texturesDisposed && s1.stats.geometriesDisposed > s0.stats.geometriesDisposed, `Dispose-Zähler: ${JSON.stringify(s1.stats)}`);
  check(s1.atlas <= 2, `Atlas-Texturen nicht angeschwollen: ${s1.atlas}`);
});

section('Stress: 210 Fotos');
let stressInfo = null;
await test('210 Fotos (gemischt hoch/quer) ohne Crash: Upload, Rahmen, Atlas, Layout, Vorschau', async () => {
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
  check(s.photos === 217 && s.frames === 217 && s.cards === 217, `Anzahl: ${s.photos}/${s.frames}/${s.cards}`);
  check(s.atlas >= 3 && s.atlas <= 6, `Atlas-Seiten: ${s.atlas}`);
  check(s.allFinite, 'Alle Kartenpositionen endlich');
  check(s.atlasInfo.includes('217 Karten'), `Szenen-Info: ${s.atlasInfo}`);
  check(s.listItems === 217 && s.selected === '217 / 400', 'Liste und Zähler');
  // Play for a moment with 217 cards and confirm playback advances.
  await page.evaluate(() => { const c = window.__polaroidApp.controller; c.seek(0); c.play(); });
  await page.waitForFunction(() => { const c = window.__polaroidApp.controller; return c.playing && c.time > 0.3; }, null, { timeout: 8000 });
  const t = await state(() => ({ time: window.__polaroidApp.controller.time, playing: window.__polaroidApp.controller.playing }));
  check(t.playing && t.time > 0.3, `Wiedergabe mit 217 Karten: ${JSON.stringify(t)}`);
  await page.evaluate(() => window.__polaroidApp.controller.pause());
  await page.evaluate(() => window.__polaroidApp.controller.seek(1.4));
  await page.waitForTimeout(400);
  await snap('09_217_photos.png');
});
await test('Große Menge reduzieren: 217 → 5 Fotos, Dispose und Neustart ohne Fehler', async () => {
  await page.evaluate(() => window.__polaroidApp.controller.clearPhotos());
  await page.waitForFunction(() => window.__polaroidApp.controller.photos.length === 0 && !window.__polaroidApp.controller.busyFrames, null, { timeout: 10000 });
  await page.setInputFiles('#file-input', fixtureFiles.slice(0, 5));
  await waitFramesReady(5);
  const s = await state(() => {
    const c = window.__polaroidApp.controller;
    return { cards: c.scene.getCardCount(), atlas: c.scene.getAtlasTextureCount(), frames: c.frames.length, dispose: c.scene.getStats(), meshCount: c.scene.getMeshCount() };
  });
  check(s.cards === 5 && s.frames === 5 && s.atlas === 1, `Nach Neustart: ${JSON.stringify(s)}`);
  // Tunnel mode: every card exists twice (original + loop copy at z - period).
  check(s.meshCount === 10, `Meshes im Tunnel (5 Karten + 5 Loop-Kopien): ${s.meshCount}`);
  check(s.atlas === 1, `Atlas wieder klein: ${s.atlas}`);
});

await test('1 Foto: Einzelbild bis Wiedergabe ohne Fehler', async () => {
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
  check(s.photos === 1 && s.frames === 1 && s.cards === 1 && s.meshes === 2 && s.atlas === 1, `1 Foto: ${JSON.stringify(s)}`);
  check(s.aspect < 0.8 && near(s.period, 3.4, 1e-6), `1 Foto Rahmen/Periode: ${JSON.stringify(s)}`);
  await page.evaluate(() => { const c = window.__polaroidApp.controller; c.seek(0); c.play(); });
  await page.waitForFunction(() => { const c = window.__polaroidApp.controller; return c.playing && c.time > 0.2; }, null, { timeout: 6000 });
  const t = await state(() => ({ playing: window.__polaroidApp.controller.playing, time: window.__polaroidApp.controller.time }));
  check(t.playing && t.time > 0.2, `Wiedergabe mit 1 Foto: ${JSON.stringify(t)}`);
  await page.evaluate(() => window.__polaroidApp.controller.pause());
  await page.waitForTimeout(200);
  await snap('11_single_photo.png');
});

section('Lizenz, Tastatur & Barrierefreiheit');
await test('Lizenz & Danksagung: Dialog, Einträge, Lizenztexte, Meta und Footer', async () => {
  const head = await state(() => ({
    metaLicense: document.querySelector('meta[name="license"]')?.getAttribute('content') ?? '',
    metaAuthor: document.querySelector('meta[name="author"]')?.getAttribute('content') ?? '',
    comment: document.documentElement.previousSibling?.textContent ?? '',
    footer: document.querySelector('.panel-footer .license-line')?.textContent ?? '',
    empty: document.getElementById('empty-state')?.textContent ?? '',
  }));
  check(head.metaLicense === 'MIT' && head.metaAuthor.includes('Polaroid Flythrough'), `Head-Meta: ${JSON.stringify(head)}`);
  check(head.comment.includes('SPDX-License-Identifier: MIT'), 'SPDX-Kommentar im HTML-Kopf');
  check(head.footer.includes('MIT-Lizenz') && head.footer.includes('three.js (MIT)') && head.footer.includes('mediabunny (MPL-2.0)'), `Footer: ${head.footer}`);
  check(head.empty.includes('MIT-Lizenz') && head.empty.includes('Lizenz & Danksagung'), 'Hinweis im leeren Zustand');
  check(await page.locator('#license-dialog').evaluate((d) => !d.open), 'Lizenz-Dialog zunächst geschlossen');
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
  check(info.title === 'Lizenz & Danksagung', `Titel: ${info.title}`);
  check(/MIT-Lizenz/.test(info.text) && info.text.includes('Polaroid Flythrough contributors') && info.text.includes('2026'), 'App-Lizenz im Dialog');
  check(info.entries.length === 2, `Laufzeit-Einträge: ${info.entries.length}`);
  check(info.entries[0].includes('three.js') && info.entries[0].includes('MIT') && info.entries[0].includes('0.188.0'), `three.js: ${info.entries[0]}`);
  check(info.entries[1].includes('mediabunny') && info.entries[1].includes('MPL-2.0') && info.entries[1].includes('1.66.8') && info.entries[1].includes('github.com/Vanilagy/mediabunny'), `mediabunny: ${info.entries[1]}`);
  check(info.dev.length === 5 && info.dev.some((t) => t.includes('TypeScript') && t.includes('Apache-2.0')), `Entwicklungswerkzeuge: ${JSON.stringify(info.dev)}`);
  await snap('12_license_dialog.png');
  // Every license text linked in the dialog must be served by the mini server.
  const linked = new Set(info.internalLinks);
  check(linked.has('./licenses/LICENSE.txt') && linked.has('./licenses/three.js-LICENSE.txt') && linked.has('./licenses/mediabunny-LICENSE.txt'), `Lizenzlinks: ${JSON.stringify([...linked])}`);
  for (const rel of linked) {
    const res = await fetch(new URL(rel, BASE).toString());
    const body = await res.text();
    check(res.ok && (res.headers.get('content-type') ?? '').includes('text/plain'), `${rel}: HTTP ${res.status} ${res.headers.get('content-type')}`);
    check(body.length > 500, `${rel} zu kurz: ${body.length}`);
    if (rel === './licenses/LICENSE.txt') check(body.includes('MIT License') && body.includes('Polaroid Flythrough contributors'), 'App-Lizenztext');
    if (rel === './licenses/three.js-LICENSE.txt') check(body.includes('three.js authors') && body.includes('Permission is hereby granted'), 'three.js-Lizenztext');
    if (rel === './licenses/mediabunny-LICENSE.txt') check(body.includes('Mozilla Public License Version 2.0'), 'mediabunny-Lizenztext');
  }
  for (const rel of ['./licenses/THIRD_PARTY_NOTICES.txt', './licenses/LICENSE.txt']) {
    const res = await fetch(new URL(rel, BASE).toString());
    check(res.ok, `${rel} nicht erreichbar: ${res.status}`);
  }
  const notices = await (await fetch(new URL('./licenses/THIRD_PARTY_NOTICES.txt', BASE).toString())).text();
  check(notices.includes('three.js 0.188.0') && notices.includes('mediabunny 1.66.8') && notices.includes('Mozilla Public License 2.0'), 'Drittenhinweise im Build');
  check(info.externalLinks.includes('https://threejs.org/') && info.externalLinks.includes('https://mediabunny.dev/'), 'Projektlinks vorhanden');
  // While the dialog is open the app shortcuts are inactive; Escape closes it.
  const before = await state(() => ({ playing: window.__polaroidApp.controller.playing, loop: window.__polaroidApp.controller.loop }));
  await page.keyboard.press('l');
  const during = await state(() => ({ playing: window.__polaroidApp.controller.playing, loop: window.__polaroidApp.controller.loop }));
  check(during.loop === before.loop && during.playing === before.playing, 'Shortcuts dürfen im Lizenz-Dialog nicht wirken');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('license-dialog').open);
});
await test('Tastatur: Leertaste aktiviert einen fokussierten Button (kein Play-Toggle)', async () => {
  await page.evaluate(() => window.__polaroidApp.controller.pause());
  const expandedBefore = await page.evaluate(() => document.getElementById('btn-panel').getAttribute('aria-expanded'));
  check(expandedBefore === 'true', 'Panel muss ausgeklappt sein');
  await page.focus('#btn-panel');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.getElementById('app').classList.contains('panel-collapsed'));
  const pressed = await state(() => ({ playing: window.__polaroidApp.controller.playing, expanded: document.getElementById('btn-panel').getAttribute('aria-expanded') }));
  check(pressed.expanded === 'false', 'Leertaste muss den fokussierten Panel-Button auslösen');
  check(pressed.playing === false, 'Leertaste auf einem Button darf die Wiedergabe nicht starten');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.getElementById('btn-panel').getAttribute('aria-expanded') === 'true');
  check((await state(() => window.__polaroidApp.controller.playing)) === false, 'Weiterhin pausiert');
  // Without a focused control (stage click) Space still toggles playback.
  await page.locator('#stage').click({ position: { x: 30, y: 80 } });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__polaroidApp.controller.playing === true, null, { timeout: 4000 });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__polaroidApp.controller.playing === false, null, { timeout: 4000 });
});

section('Handy, LAN & Mobil');
await test('LAN-Modus: Server meldet Handy-Adressen und liefert App, Manifest und Icons', async () => {
  const lanPort = Number(process.env.E2E_LAN_PORT || 5205);
  const proc = spawn(process.execPath, [path.join(root, 'server', 'serve.mjs'), `--port=${lanPort}`, '--lan', '--no-open'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  proc.stdout.on('data', (d) => { out += String(d); });
  try {
    for (let i = 0; i < 80 && !(out.includes('Handy:') || out.includes('keine Netzwerkadresse')); i++) await new Promise((r) => setTimeout(r, 100));
    check(out.includes(`http://127.0.0.1:${lanPort}/`), `Lokale URL in der Ausgabe: ${out}`);
    check(out.includes('im gleichen WLAN öffnen'), `Handy-Hinweis in der Ausgabe: ${out}`);
    check(out.includes('Firewall'), `Firewall-Hinweis in der Ausgabe: ${out}`);
    const urls = [...out.matchAll(/(https?:\/\/[^\s]+)\s+\(im gleichen WLAN öffnen\)/g)].map((m) => m[1].replace(/\/$/, ''));
    console.log(`        LAN-Adressen: ${urls.join(', ') || '(keine)'}`);
    const base = `http://127.0.0.1:${lanPort}`;
    const local = await fetch(`${base}/`);
    const html = await local.text();
    check(local.ok && (local.headers.get('content-type') ?? '').includes('text/html') && html.includes('Polaroid Flythrough'), `Lokal: ${local.status}`);
    const asset = html.match(/assets\/index-[^"']+\.js/)?.[0];
    check(Boolean(asset), 'JS-Asset im HTML');
    const js = await fetch(`${base}/${asset}`);
    check(js.ok && (js.headers.get('content-type') ?? '').includes('text/javascript'), `JS: ${js.status}`);
    const man = await fetch(`${base}/manifest.webmanifest`);
    check(man.ok && (man.headers.get('content-type') ?? '').includes('application/manifest+json'), `Manifest: ${man.status} ${man.headers.get('content-type')}`);
    const icon = await fetch(`${base}/icons/icon-192.png`);
    check(icon.ok && (icon.headers.get('content-type') ?? '').startsWith('image/png'), `Icon: ${icon.status}`);
    const outside = await fetch(`${base}/package.json`);
    check(outside.status === 404, `Kein Zugriff außerhalb von dist/: ${outside.status}`);
    const method = await fetch(`${base}/`, { method: 'POST' });
    check(method.status === 405, `Nur GET/HEAD: ${method.status}`);
    // Real LAN access from this machine. Some sandboxed shells force Node sockets
    // to loopback (NODE_OPTIONS preload); then this is an environment limit, not a bug.
    const loopbackForced = /node-loopback/.test(process.env.NODE_OPTIONS ?? '');
    if (urls.length > 0) {
      try {
        const lan = await fetch(`${urls[0]}/`);
        check(lan.ok, `LAN-Adresse ${urls[0]}: HTTP ${lan.status}`);
        console.log(`        LAN-Zugriff über ${urls[0]} bestätigt`);
      } catch (err) {
        if (!loopbackForced) throw err;
        console.log('        Hinweis: LAN-Zugriff hier nicht möglich (NODE_OPTIONS-Loopback-Preload der Umgebung) – nicht als Fehler gewertet');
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
mob.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[mobil] ${m.text()}`); });
mob.on('pageerror', (e) => pageErrors.push(`[mobil] ${e.message}`));
mob.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) externalRequests.push(`[mobil] ${u}`);
});
const mobState = (fn, arg) => mob.evaluate(fn, arg);
const mobSnap = (name) => mob.screenshot({ path: path.join(artifacts, name) });
const mobWaitFrames = (n) => mob.waitForFunction((count) => {
  const c = window.__polaroidApp?.controller;
  return c && c.photos.length === count && !c.busyFrames && c.frames.length === count && c.scene.getCardCount() === count;
}, n, { timeout: 60000 });

await test('Mobil: Start mit eingeklapptem Panel, Drawer mit Backdrop, kein Überlauf, Manifest & Icons', async () => {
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
  check(start.collapsed && start.aria === 'false', `Panel eingeklappt: ${JSON.stringify(start)}`);
  check(start.panelWidth < 2 && !start.backdropShown, `Panel zu, kein Backdrop: ${JSON.stringify(start)}`);
  check(start.scrollW <= start.innerW && start.stageW === start.innerW, `Kein Überlauf, Bühne volle Breite: ${JSON.stringify(start)}`);
  check(start.mobileHint !== 'none', 'Handy-Hinweis im leeren Zustand sichtbar');
  check(start.viewport.includes('viewport-fit=cover'), `Viewport-Meta: ${start.viewport}`);
  check(start.manifest === './manifest.webmanifest' && start.appleIcon === './icons/apple-touch-icon.png' && start.themeColor === '#0f0f13', `Manifest/Theme: ${JSON.stringify(start)}`);
  const man = await fetch(new URL('./manifest.webmanifest', BASE).toString());
  const manJson = await man.json();
  check(man.ok && (man.headers.get('content-type') ?? '').includes('application/manifest+json'), `Manifest: ${man.status} ${man.headers.get('content-type')}`);
  check(manJson.short_name === 'Polaroid' && manJson.display === 'standalone' && manJson.icons.length === 3, `Manifest-Inhalt: ${JSON.stringify(manJson)}`);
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
  check(open.width > 280 && open.right <= open.innerW + 0.5 && open.left >= 0, `Drawer passt: ${JSON.stringify(open)}`);
  check(open.backdrop && open.backdropW >= open.innerW - 1, `Backdrop: ${JSON.stringify(open)}`);
  check(open.scrollW <= open.innerW, 'Kein Überlauf bei offenem Drawer');
  const sizes = await mobState(() => {
    const h = (sel) => { const el = document.querySelector(sel); return el ? Math.round(el.getBoundingClientRect().height) : -1; };
    const fs = (sel) => { const el = document.querySelector(sel); return el ? parseFloat(getComputedStyle(el).fontSize) : -1; };
    return {
      add: h('#btn-add-photos'), select: h('[data-setting="layout.mode"]'), selectFont: fs('[data-setting="layout.mode"]'),
      seed: h('[data-setting="layout.seed"]'), inputFont: fs('[data-setting="layout.seed"]'), range: h('[data-setting="frame.border"]'),
      clear: h('[data-action="clear-photos"]'),
    };
  });
  check(sizes.add >= 34 && sizes.clear >= 34 && sizes.select >= 38 && sizes.seed >= 38, `Touch-Ziele: ${JSON.stringify(sizes)}`);
  check(sizes.selectFont >= 16 && sizes.inputFont >= 16, `Schriftgröße Formular (kein iOS-Zoom): ${JSON.stringify(sizes)}`);
  check(sizes.range >= 24, `Schieberegler: ${sizes.range}`);
  await mob.waitForTimeout(300);
  await mobSnap('14_mobile_panel.png');
  // Tapping the backdrop closes the drawer again.
  await mob.tap('#panel-backdrop', { position: { x: 16, y: 300 } });
  await mob.waitForFunction(() => document.getElementById('app').classList.contains('panel-collapsed'));
  check(!(await mobState(() => getComputedStyle(document.getElementById('panel-backdrop')).display !== 'none')), 'Backdrop aus nach Schließen');
});

await test('Mobil: Fotos, Transport per Touch, Sortieren, Rahmen-Schalter und Export im Hochformat', async () => {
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
  check(after.collapsed && !after.transportHidden, `Nach Upload: ${JSON.stringify(after)}`);
  check(after.transportW <= after.innerW - 10, `Transport passt: ${after.transportW} <= ${after.innerW}`);
  check(after.info.includes('3 Karten'), `Szenen-Info: ${after.info}`);
  await mob.tap('#btn-play');
  await mob.waitForFunction(() => { const c = window.__polaroidApp.controller; return c.playing && c.time > 0.15; }, null, { timeout: 5000 });
  await mob.tap('#btn-play');
  check((await mobState(() => window.__polaroidApp.controller.playing)) === false, 'Pause per Touch');
  // Open drawer and reorder with the touch buttons (drag & drop is mouse-only).
  await mob.tap('#btn-panel');
  await mob.waitForFunction(() => !document.getElementById('app').classList.contains('panel-collapsed') && document.getElementById('panel').getBoundingClientRect().width > 280);
  const beforeNames = await mobState(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  await mob.locator('#photo-list .photo-item').nth(1).locator('[data-move="-1"]').tap();
  await mob.waitForFunction(() => window.__polaroidApp.controller.photos[0].name === 'photo_portrait_02.jpg', null, { timeout: 5000 });
  await mobWaitFrames(3);
  const movedNames = await mobState(() => window.__polaroidApp.controller.photos.map((p) => p.name));
  check(movedNames[0] === 'photo_portrait_02.jpg' && movedNames[1] === beforeNames[0] && movedNames[2] === beforeNames[2], `Reihenfolge: ${movedNames}`);
  // Frame on/off via the switch (labelled checkbox) with touch.
  const frameLabel = mob.locator('label.check', { hasText: 'Rahmen an' });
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
  check(dlg.fits, `Dialog passt ins Hochformat: ${JSON.stringify(dlg)}`);
  check(dlg.startH >= 38 && dlg.startW >= 80, `Start-Button groß genug: ${dlg.startW}x${dlg.startH}`);
  check(dlg.summary.includes('1280×720') && dlg.hint.includes('Transparenz aktiv'), `Plan: ${dlg.summary} / ${dlg.hint}`);
  check(dlg.scrollW <= dlg.innerW, 'Kein Überlauf im Dialog');
  await mobSnap('15_mobile_export_dialog.png');
  const dlPromise = mob.waitForEvent('download', { timeout: 120000 });
  await mob.tap('#btn-export-start');
  const dl = await dlPromise;
  const out = path.join(artifacts, 'mobile_hd_720p_vp9_alpha.webm');
  await dl.saveAs(out);
  check(dl.suggestedFilename() === 'polaroid-flythrough_1280x720_24fps_webm-vp9_alpha.webm', `Dateiname: ${dl.suggestedFilename()}`);
  await mob.waitForFunction(() => !window.__polaroidApp.controller.exporting, null, { timeout: 60000 });
  if (HAS_FFMPEG) {
    const v = ffprobe(out).streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9' && v.width === 1280 && v.height === 720 && Number(v.nb_read_frames) === 24 && v.tags?.alpha_mode === '1', `Mobiler Export: ${JSON.stringify({ codec: v.codec_name, w: v.width, h: v.height, frames: v.nb_read_frames, tags: v.tags })}`);
  }
  await mob.tap('#btn-export-close');
  await mob.waitForFunction(() => !document.getElementById('export-dialog').open);
  await mobSnap('16_mobile_stage.png');
  await mobile.close();
});

section('Langexport, Dateigröße & Tab-Hinweis');
await test('Export 7: Langexport – geschätzte Dateigröße, Panel-Summary live, Tab im Hintergrund (WebCodecs läuft weiter)', async () => {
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
  check(before.estimatedBytes === Math.round((before.bitrate * 4) / 8), `Geschätzte Größe: ${before.estimatedBytes} bei ${before.bitrate} bit/s`);
  check(/Dateigröße ≈ \d+,\d{2} MB \(geschätzt\)/.test(before.summary), `Plan mit geschätzter Größe: ${before.summary}`);
  check(/≈ \d+,\d{2} MB/.test(before.quick) && before.quick === before.quickPlan, `Panel-Summary vor Export: ${before.quick}`);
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
  check(mid.hintVisible && mid.hintInDialog && mid.hint.includes('läuft weiter') && mid.hint.includes('WebCodecs') && !mid.hintWarn, `Hinweis bei verstecktem Tab (sichtbar im Dialog: ${mid.hintInDialog}): ${mid.hint}`);
  check(mid.quick.includes('Export läuft:') && /\d+ %/.test(mid.quick) && mid.quick.includes('Tab im Hintergrund'), `Panel während Export: ${mid.quick}`);
  check(mid.panelExportDisabled && mid.dialogExportDisabled, `Export-Einstellungen während des Exports gesperrt (Panel ${mid.panelExportDisabled}, Dialog ${mid.dialogExportDisabled})`);
  await snap('18_export_tab_hidden.png');
  // The export keeps running while the tab is hidden and finishes with a download.
  const download = await downloadPromise;
  const file = path.join(artifacts, 'long_hd_720p_vp9_alpha.webm');
  await download.saveAs(file);
  check(download.suggestedFilename() === 'polaroid-flythrough_1280x720_30fps_webm-vp9_alpha.webm', `Dateiname: ${download.suggestedFilename()}`);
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
  check(done.result.includes('Fertig') && /MB/.test(done.result), `Ergebnis: ${done.result}`);
  check(done.quick.startsWith('Zuletzt exportiert: polaroid-flythrough_1280x720_30fps_webm-vp9_alpha.webm') && /MB/.test(done.quick), `Panel nach Export: ${done.quick}`);
  check(!done.startDisabled && !done.panelExportDisabled && done.tabHint === '', `Zustand nach Export: ${JSON.stringify(done)}`);
  if (HAS_FFMPEG) {
    const v = ffprobe(file).streams.find((s) => s.codec_type === 'video');
    check(v.codec_name === 'vp9' && v.width === 1280 && v.height === 720 && Number(v.nb_read_frames) === 120 && v.tags?.alpha_mode === '1', `Langexport: ${JSON.stringify({ codec: v.codec_name, w: v.width, h: v.height, f: v.nb_read_frames, tags: v.tags })}`);
  }
  // A changed plan replaces the result note in the panel; the dialog resets to the plan.
  await setSetting('camera.duration', 2);
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.frames === 60 && document.getElementById('export-quick-panel').textContent === p.quickSummary; }, null, { timeout: 10000 });
  const afterChange = await state(() => ({ quick: document.getElementById('export-quick-panel').textContent }));
  check(afterChange.quick.includes('60 Frames') && afterChange.quick.includes('≈'), `Panel folgt neuem Plan: ${afterChange.quick}`);
  await closeDialog();
});

await test('Export 8: Tab im Hintergrund bei MediaRecorder – deutlicher Warnhinweis', async () => {
  await setSetting('camera.duration', 2);
  await setExport('hd', 24, 'mediarecorder', 'auto');
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.profile.id === 'mediarecorder' && p.frames === 48; }, null, { timeout: 30000 });
  await openDialog();
  const before = await state(() => ({ hintHidden: document.getElementById('export-tab-hint').hidden, quick: document.getElementById('export-quick-panel').textContent }));
  check(before.hintHidden === true, 'Kein Tab-Hinweis ohne laufenden Export');
  check(before.quick.includes('MediaRecorder') && before.quick.includes('≈'), `Panel-Summary MediaRecorder: ${before.quick}`);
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
  check(mid.hintWarn && mid.hint.includes('Echtzeitaufnahme') && (mid.hint.includes('stocken') || mid.hint.includes('Frames verlieren')), `MediaRecorder-Hinweis: ${mid.hint}`);
  check(mid.quick.includes('Tab im Hintergrund') && mid.quick.includes('stocken'), `Panel-Hinweis MediaRecorder: ${mid.quick}`);
  // Back to the foreground: the warning goes away and the export is cancelled cleanly.
  await state(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.getElementById('export-tab-hint')?.hidden === true);
  await page.click('#btn-export-cancel');
  await page.waitForFunction(() => window.__polaroidApp.controller.exporting === false, null, { timeout: 30000 });
  const after = await state(() => ({ hintHidden: document.getElementById('export-tab-hint').hidden, result: document.getElementById('export-result').textContent }));
  check(after.hintHidden && after.result.includes('abgebrochen'), `Nach Abbruch: ${JSON.stringify(after)}`);
  await closeDialog();
  await setExport('hd', 30, 'auto', 'auto');
  await setSetting('camera.duration', 6);
});

section('Geschwindigkeit, Hintergrund & Parallax');
await test('Geschwindigkeit: Tempo-Faktor verkürzt Flugdauer, Plan und Zeitachse; Loop bleibt nahtlos', async () => {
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
  check(fast.speed === 2 && fast.slider === '2', `Speed-Steuerelement: ${JSON.stringify({ speed: fast.speed, slider: fast.slider })}`);
  check(fast.out === '2.00×', `Tempo-Anzeige: ${fast.out}`);
  check(near(fast.rigSpeed, fast.period / 7, 1e-6), `Kamera-Tempo: ${fast.rigSpeed} vs ${fast.period / 7}`);
  check(fast.wraps < 1e-6, `Loop nach 7 s nahtlos: Abstand ${fast.wraps}`);
  check(fast.timelineMax === '7' && fast.label.includes('/ 0:07'), `Zeitachse: max ${fast.timelineMax}, Label ${fast.label}`);
  check(fast.info.includes('bei 7.0 s') && fast.info.includes('Tempo 2.00×'), `Infozeile: ${fast.info}`);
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
  check(slow.slider === '0.5' && slow.out === '0.50×' && slow.timelineMax === '28' && slow.label.includes('/ 0:28'), `Halbes Tempo: ${JSON.stringify(slow)}`);
  check(slow.info.includes('bei 28.0 s') && slow.info.includes('Tempo 0.50×'), `Infozeile halbes Tempo: ${slow.info}`);
  // Back to normal for the following tests.
  await state(() => { const c = window.__polaroidApp.controller; c.setSetting('camera.speed', 1); c.setSetting('camera.duration', 6); });
  await page.waitForFunction(() => { const p = window.__polaroidApp.controller.getPlan(); return p && p.duration === 6 && p.frames === 180; }, null, { timeout: 30000 });
});

await test('Hintergrundbild steht aufrecht (oben = oben)', async () => {
  if (!HAS_FFMPEG) return;
  const bgPath = path.join(artifacts, 'bg_topred_botblue.png');
  const gen = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x180', '-f', 'lavfi', '-i', 'color=c=blue:s=320x180', '-filter_complex', 'vstack=inputs=2', '-frames:v', '1', bgPath]);
  check(gen.status === 0, `Testbild: ${gen.stderr}`);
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
  check(px.top[0] > 180 && px.top[2] < 70, `Oben muss rot sein (Testbild oben rot): ${JSON.stringify(px)}`);
  check(px.bottom[2] > 180 && px.bottom[0] < 70, `Unten muss blau sein (Testbild unten blau): ${JSON.stringify(px)}`);
  await page.locator('#btn-bg-clear').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap === null, null, { timeout: 5000 });
});

await test('Parallax verschiebt das Hintergrundbild sichtbar entgegen der Kamerabewegung', async () => {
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
  check(Math.abs(m.x.par1.camX) > 0.2, `Kamera muss seitlich ausschwingen (Sway): camX=${m.x.par1.camX}`);
  check(Math.abs(m.x.par0.meshX) < 1e-9 && Math.abs(m.x.par0.meshY) < 1e-9, `Parallax 0 = fest: ${JSON.stringify(m.x.par0)}`);
  check(m.x.par1.meshX * m.x.par1.camX < 0, `Parallax muss entgegen der Kamera verschieben: ${JSON.stringify({ camX: m.x.par1.camX, meshX: m.x.par1.meshX })}`);
  check(Math.abs(m.x.par1.fracX) > 0.05 && Math.abs(m.x.par1.fracX) <= 0.125, `Parallax sichtbar (Anteil der halben Sichtbreite): ${m.x.par1.fracX}`);
  check(Math.abs(m.x.par05.fracX) > 0.02 && Math.abs(m.x.par1.fracX) > Math.abs(m.x.par05.fracX) + 0.02, `Parallax skaliert mit dem Regler: ${JSON.stringify([m.x.par0.fracX, m.x.par05.fracX, m.x.par1.fracX])}`);
  check(Math.abs(m.y.par0.meshY) < 1e-9 && Math.abs(m.y.par1.fracY) > 0.03 && Math.abs(m.y.par1.fracY) <= 0.097 && m.y.par1.meshY * m.y.par1.camY < 0, `Vertikale Verschiebung: ${JSON.stringify({ camY: m.y.par1.camY, fracY: m.y.par1.fracY })}`);
  check(m.x.par1.scaleX > m.x.par0.scaleX, 'Rand-Reserve wächst mit dem Parallax-Wert');
  await state(() => window.__polaroidApp.controller.setSetting('backdrop.parallax', 0.5));
  await page.locator('#btn-bg-clear').click();
  await page.waitForFunction(() => window.__polaroidApp.controller.backgroundBitmap === null, null, { timeout: 5000 });
});

section('Abschluss');
await test('Keine unerwarteten Konsolen-/Seitenfehler, keine externen Requests', async () => {
  check(pageErrors.length === 0, `Page-Errors: ${pageErrors.join(' | ')}`);
  // Console errors are only tolerated for expected negative probes (invalid file / export failures).
  check(consoleErrors.length === 0, `Console-Errors: ${consoleErrors.slice(0, 5).join(' | ')}`);
  check(externalRequests.length === 0, `Externe Requests: ${externalRequests.slice(0, 5).join(' | ')}`);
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
console.log(`\nErgebnis: ${summary.passed}/${summary.total} Tests bestanden, ${failed} fehlgeschlagen.`);
if (VIDEO.alphaHd) console.log(`Artefakte: ${artifacts}`);
process.exit(failed ? 1 : 0);
