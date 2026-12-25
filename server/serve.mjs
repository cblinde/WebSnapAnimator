#!/usr/bin/env node
// SPDX-License-Identifier: MIT
/**
 * Mini static web server for the built app (dist/). No dependencies.
 * Binds to 127.0.0.1 by default. With --lan it listens on all interfaces so a
 * phone in the same Wi-Fi network can open the app (read-only file serving).
 * Usage:
 *   node server/serve.mjs [--port=5173] [--dir=dist] [--no-open] [--lan] [--host=<addr>]
 */
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');

const args = process.argv.slice(2);
let port = 5173;
let rootDir = path.join(projectRoot, 'dist');
let openBrowser = true;
let lan = false;
let host = '127.0.0.1';
for (const arg of args) {
  if (arg.startsWith('--port=')) port = Number(arg.slice(7)) || port;
  else if (arg.startsWith('--dir=')) rootDir = path.resolve(projectRoot, arg.slice(6));
  else if (arg.startsWith('--host=')) host = arg.slice(7) || host;
  else if (arg === '--lan') lan = true;
  else if (arg === '--no-open') openBrowser = false;
  else if (arg === '--help' || arg === '-h') {
    console.log('Usage: node server/serve.mjs [--port=5173] [--dir=dist] [--no-open] [--lan] [--host=<addr>]');
    console.log('  --lan        listen on all interfaces so phones in the same Wi-Fi can open the app');
    console.log('  --host=ADDR  bind to a specific address (default 127.0.0.1)');
    process.exit(0);
  }
}
if (lan) host = '0.0.0.0';
const bindHost = host;

/** IPv4 addresses of this computer in local networks (for phone access). */
function lanAddresses() {
  const out = [];
  try {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const info of list ?? []) {
        if (info.family === 'IPv4' && !info.internal) out.push(info.address);
      }
    }
  } catch {
    // Network interfaces may be unavailable in restricted environments.
  }
  return out;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const indexFile = path.join(rootDir, 'index.html');
if (!fs.existsSync(indexFile)) {
  console.error(`[polaroid-flythrough] Build nicht gefunden: ${indexFile}`);
  console.error('Bitte zuerst installieren/bauen:  node scripts/setup.mjs   (oder Polaroid-Flythrough.cmd doppelklicken)');
  process.exit(1);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
      return;
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    // Resolve inside rootDir only (no path traversal).
    const filePath = path.resolve(rootDir, '.' + rel);
    const rootWithSep = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;
    if (filePath !== rootDir && !filePath.startsWith(rootWithSep)) {
      send(res, 403, 'Forbidden');
      return;
    }
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      stat = null;
    }
    let target = filePath;
    if (!stat || !stat.isFile()) {
      // SPA fallback for extension-less unknown paths, 404 for missing assets.
      if (path.extname(rel) === '') target = indexFile;
      else {
        send(res, 404, 'Not Found');
        return;
      }
    }
    stat = fs.statSync(target);
    const ext = path.extname(target).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(target).pipe(res);
  } catch (err) {
    console.error('[polaroid-flythrough] request error:', err);
    send(res, 500, 'Internal Server Error');
  }
});

function openInBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // Opening the browser is optional.
  }
}

let attempts = 0;
function listen() {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempts < 20) {
      attempts++;
      port++;
      listen();
      return;
    }
    console.error('[polaroid-flythrough] Serverfehler:', err.message);
    process.exit(1);
  });
  server.listen(port, bindHost, () => {
    const localUrl = `http://127.0.0.1:${port}/`;
    console.log('');
    console.log('  Polaroid Flythrough – Mini-Webserver');
    console.log('  ------------------------------------');
    console.log(`  URL:    ${localUrl}`);
    if (bindHost !== '127.0.0.1') {
      const addrs = lanAddresses();
      if (addrs.length === 0) {
        console.log('  Handy:  keine Netzwerkadresse gefunden (WLAN/LAN prüfen)');
      }
      for (const addr of addrs) console.log(`  Handy:  http://${addr}:${port}/   (im gleichen WLAN öffnen)`);
      console.log('  Hinweis: Windows kann beim ersten Start eine Firewall-Freigabe abfragen.');
      console.log('  Hinweis: Nur dieses WLAN kann die App lesen. Dateien liegen nur in dist/.');
    }
    console.log(`  Ordner: ${rootDir}`);
    console.log('  Beenden mit Strg+C');
    console.log('');
    if (openBrowser) openInBrowser(localUrl);
  });
}
listen();

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  });
}
