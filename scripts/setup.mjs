#!/usr/bin/env node
// SPDX-License-Identifier: MIT
/**
 * Installer for Polaroid Flythrough (everything stays inside the project folder).
 *
 *   node scripts/setup.mjs [--force] [--rebuild] [--skip-build]
 *
 * 1. Checks Node.js version.
 * 2. Runs "npm ci" (or "npm install" without a lock file) into ./node_modules
 *    when dependencies are missing or --force is given.
 * 3. Builds the app into ./dist with Vite when dist is missing/stale or --rebuild.
 * The full log is written to ./logs/install.log.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const rebuild = args.has('--rebuild') || args.has('--force');
const skipBuild = args.has('--skip-build');
const logDir = path.join(root, 'logs');
fs.mkdirSync(logDir, { recursive: true });
const logFile = path.join(logDir, 'install.log');
const logLines = [];

function log(line = '') {
  console.log(line);
  logLines.push(line);
}
function flushLog() {
  try {
    fs.writeFileSync(logFile, `${logLines.join('\n')}\n`, 'utf8');
  } catch {
    // logging must never break installation
  }
}

function runNpm(npmArgs, title) {
  log(`\n> ${title}: npm ${npmArgs.join(' ')}`);
  const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', npmArgs, {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, npm_config_update_notifier: 'false' },
  });
  const out = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  if (out) log(out);
  return result.status === 0;
}

function newestMtime(target) {
  let newest = 0;
  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    return 0;
  }
  if (stat.isFile()) return stat.mtimeMs;
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    newest = Math.max(newest, newestMtime(path.join(target, entry.name)));
  }
  return newest;
}

function needsBuild() {
  const distIndex = path.join(root, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) return 'dist fehlt';
  const built = fs.statSync(distIndex).mtimeMs;
  const sources = ['src', 'index.html', 'package.json', 'vite.config.ts', 'tsconfig.json'];
  const newest = Math.max(...sources.map((s) => newestMtime(path.join(root, s))));
  if (newest > built) return 'Quellcode ist neuer als der Build';
  return null;
}

log('Polaroid Flythrough – Setup');
log(`Projektordner: ${root}`);
log(`Node.js: ${process.version} (${process.execPath})`);

const major = Number(process.versions.node.split('.')[0]);
if (major < 20) {
  log('FEHLER: Node.js 20 oder neuer wird benötigt.');
  flushLog();
  process.exit(1);
}

// 1) Dependencies
const nodeModules = path.join(root, 'node_modules');
const hasLock = fs.existsSync(path.join(root, 'package-lock.json'));
const installedMarker = path.join(nodeModules, '.package-lock.json');
const depsMissing = !fs.existsSync(nodeModules) || !fs.existsSync(path.join(nodeModules, 'vite')) || !fs.existsSync(installedMarker);
if (depsMissing || force) {
  const ok = hasLock ? runNpm(['ci', '--no-audit', '--no-fund'], 'Abhängigkeiten installieren (npm ci)') : runNpm(['install', '--no-audit', '--no-fund'], 'Abhängigkeiten installieren (npm install)');
  if (!ok) {
    log('\nFEHLER: npm-Installation fehlgeschlagen. Siehe Ausgabe oben / logs/install.log');
    flushLog();
    process.exit(1);
  }
} else {
  log('\n> Abhängigkeiten sind bereits installiert (node_modules vorhanden).');
}

// 2) Build
if (!skipBuild) {
  const reason = rebuild ? 'Neubau angefordert' : needsBuild();
  if (reason) {
    log(`\n> Build starten (${reason}) …`);
    const ok = runNpm(['run', 'build'], 'App bauen (tsc + vite build)');
    if (!ok) {
      log('\nFEHLER: Build fehlgeschlagen. Siehe Ausgabe oben / logs/install.log');
      flushLog();
      process.exit(1);
    }
  } else {
    log('\n> Build ist aktuell (dist/index.html).');
  }
}

const distIndex = path.join(root, 'dist', 'index.html');
if (!fs.existsSync(distIndex)) {
  log('\nFEHLER: dist/index.html fehlt nach dem Build.');
  flushLog();
  process.exit(1);
}
log('\nFertig. Start mit:  node server/serve.mjs   (oder Polaroid-Flythrough.cmd doppelklicken)');
flushLog();
process.exit(0);
