#!/usr/bin/env node
// SPDX-License-Identifier: MIT
/**
 * Generates deterministic test images for the browser tests with ffmpeg.
 * Usage: node tests/fixtures/make-fixtures.mjs
 * The browser test imports the lists from here and runs the generator when files are missing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));

export const fixtureImages = [
  { file: 'photo_landscape_01.jpg', w: 1600, h: 1067, c0: '0x2b5876', c1: '0xe96443', seed: 11, args: ['-q:v', '3'] },
  { file: 'photo_portrait_02.jpg', w: 1067, h: 1600, c0: '0x8e2de2', c1: '0xf7b267', seed: 21, args: ['-q:v', '3'] },
  { file: 'photo_square_03.png', w: 1200, h: 1200, c0: '0x134e5e', c1: '0x71b280', seed: 31, args: [] },
  { file: 'photo_wide_04.webp', w: 1920, h: 800, c0: '0x42275a', c1: '0x734b6d', seed: 41, args: ['-c:v', 'libwebp', '-quality', '82'] },
  { file: 'photo_portrait_05.webp', w: 800, h: 1400, c0: '0x0f2027', c1: '0x2c5364', seed: 51, args: ['-c:v', 'libwebp', '-quality', '82'] },
  { file: 'photo_avif_06.avif', w: 1400, h: 933, c0: '0x1f4037', c1: '0x99f2c8', seed: 61, args: ['-c:v', 'libaom-av1', '-crf', '34', '-b:v', '0'] },
  { file: 'photo_landscape_07.jpg', w: 1280, h: 720, c0: '0xf12711', c1: '0xf5af19', seed: 71, args: ['-q:v', '3'] },
  { file: 'bg_sky.jpg', w: 1920, h: 1080, c0: '0x0b1d3a', c1: '0x3a6ea5', seed: 81, args: ['-q:v', '3'], bg: true },
];

/** The seven photo files (without the background image and the invalid file). */
export const photoFiles = fixtureImages.filter((img) => !img.bg).map((img) => img.file);

/** All files the browser test needs (images + the invalid text file). */
export const fixtureFiles = [...fixtureImages.map((img) => img.file), 'not_an_image.txt'];

/** Creates all fixture files. Returns the number of failures (0 = all ok). */
export function generateFixtures(quiet = false) {
  let failed = 0;
  for (const img of fixtureImages) {
    const out = path.join(dir, img.file);
    const res = spawnSync(
      'ffmpeg',
      [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'lavfi', '-i', `gradients=s=${img.w}x${img.h}:c0=${img.c0}:c1=${img.c1}:nb_colors=4:seed=${img.seed}`,
        '-frames:v', '1', ...img.args, out,
      ],
      { encoding: 'utf8' },
    );
    if (res.status !== 0 || !fs.existsSync(out)) {
      failed++;
      console.error(`FAILED ${img.file}: ${res.stderr?.trim()}`);
    } else if (!quiet) {
      console.log(`ok ${img.file} (${fs.statSync(out).size} bytes)`);
    }
  }
  fs.writeFileSync(path.join(dir, 'not_an_image.txt'), 'Dies ist kein Bild.\n', 'utf8');
  return failed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(generateFixtures() > 0 ? 1 : 0);
}
