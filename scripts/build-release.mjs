#!/usr/bin/env node
// SPDX-License-Identifier: MIT
/**
 * Builds the release zip: release/Polaroid-Flythrough-<major>.<minor>.zip
 * Includes source, prebuilt dist/, mini server, installer scripts, docs and tests
 * (without node_modules, release/, logs/ and test artifacts).
 *
 *   node scripts/build-release.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const shortVersion = pkg.version.split('.').slice(0, 2).join('.');
const folder = `Polaroid-Flythrough-${shortVersion}`;
const zipName = `${folder}.zip`;
const releaseDir = path.join(root, 'release');
const zipPath = path.join(releaseDir, zipName);

const includeFiles = [
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  '.gitignore',
  'README.md',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'Polaroid-Flythrough.cmd',
  'Handy.cmd',
  'Install.cmd',
  'Start.cmd',
];
const includeDirs = ['src', 'public', 'licenses', 'server', 'scripts', 'docs', 'dist'];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) copyRecursive(path.join(src, entry), path.join(dest, entry));
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  if (res.status !== 0) {
    console.error(`FEHLER: ${cmd} ${args.join(' ')}\n${res.stderr || res.stdout}`);
    process.exit(1);
  }
  return res;
}

if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  console.error('dist/index.html fehlt. Zuerst "npm run build" ausführen.');
  process.exit(1);
}
for (const required of ['README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'Handy.cmd', 'dist/manifest.webmanifest', 'dist/icons/icon-192.png', 'dist/licenses/LICENSE.txt', 'dist/licenses/three.js-LICENSE.txt', 'dist/licenses/mediabunny-LICENSE.txt']) {
  if (!fs.existsSync(path.join(root, required))) {
    console.error(`${required} fehlt. Zuerst "npm run build" ausführen und Lizenzdateien prüfen.`);
    process.exit(1);
  }
}

const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'polaroid-release-'));
const stageRoot = path.join(staging, folder);
fs.mkdirSync(stageRoot, { recursive: true });

for (const file of includeFiles) {
  const src = path.join(root, file);
  if (fs.existsSync(src)) copyRecursive(src, path.join(stageRoot, file));
  else console.warn(`Hinweis: ${file} fehlt und wird nicht eingepackt.`);
}
for (const dir of includeDirs) {
  const src = path.join(root, dir);
  if (fs.existsSync(src)) copyRecursive(src, path.join(stageRoot, dir));
}
// Tests without large artifacts.
for (const testPath of ['tests/unit', 'tests/fixtures', 'tests/e2e/run-e2e.mjs']) {
  const src = path.join(root, testPath);
  if (fs.existsSync(src)) copyRecursive(src, path.join(stageRoot, testPath));
}
// Remove __pycache__-like leftovers or .DS_Store if any slipped in.
fs.writeFileSync(
  path.join(stageRoot, 'VERSION'),
  `${pkg.name} ${pkg.version}\nBuild: ${new Date().toISOString()}\n`,
  'utf8',
);

fs.mkdirSync(releaseDir, { recursive: true });
if (fs.existsSync(zipPath)) fs.rmSync(zipPath);

if (process.platform === 'win32') {
  run('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    `Compress-Archive -Path '${path.join(staging, folder)}' -DestinationPath '${zipPath}' -CompressionLevel Optimal -Force`,
  ]);
} else {
  run('zip', ['-r', '-q', zipPath, folder], { cwd: staging });
}
fs.rmSync(staging, { recursive: true, force: true });

const size = fs.statSync(zipPath).size;
console.log(`Release erstellt: ${zipPath} (${(size / (1024 * 1024)).toFixed(2)} MB)`);
