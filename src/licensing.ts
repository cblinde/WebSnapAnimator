// SPDX-License-Identifier: MIT
/**
 * License and attribution data.
 *
 * This file is the single source of truth for what the in-app dialog
 * "License & Credits" shows. The full license texts live in public/licenses/
 * (copied to dist/licenses/ by Vite) and in licenses/ at the repository root.
 * tests/unit/licensing.test.ts checks that this list matches package.json and
 * that every referenced license text exists.
 */

export type SoftwareRole = 'runtime' | 'development';

export interface AppLicenseInfo {
  /** Human readable name, e.g. "MIT License". */
  name: string;
  /** SPDX identifier, e.g. "MIT". */
  spdx: string;
  year: number;
  holder: string;
  /** One-sentence summary in simple English. */
  summary: string;
  /** Path relative to the app page (works in dev and in the built app). */
  textFile: string;
}

export interface SoftwareEntry {
  /** npm package name. */
  id: string;
  name: string;
  version: string;
  /** Human readable license name. */
  license: string;
  /** SPDX identifier. */
  spdx: string;
  role: SoftwareRole;
  url: string;
  /** License text shipped with the app (runtime entries only). */
  textFile?: string;
  note: string;
}

export const APP_NAME_FOR_LICENSE = 'Web Snap Animator';

/** Short creator handle used in the interface. */
export const APP_AUTHOR = 'cblinde';

/** Full creator name, shown only in the info dialog ("License & Credits"). */
export const APP_CREATOR = 'Christian Blinde';

export const APP_LICENSE: AppLicenseInfo = {
  name: 'MIT License',
  spdx: 'MIT',
  year: 2026,
  holder: 'cblinde',
  summary: 'You may use, change and share the app freely. The app comes with no warranty.',
  textFile: './licenses/LICENSE.txt',
};

export const MEDIABUNNY_SOURCE_URL = 'https://github.com/Vanilagy/mediabunny';

export const SOFTWARE: SoftwareEntry[] = [
  {
    id: 'three',
    name: 'three.js',
    version: '0.188.0',
    license: 'MIT License',
    spdx: 'MIT',
    role: 'runtime',
    url: 'https://threejs.org/',
    textFile: './licenses/three.js-LICENSE.txt',
    note: '3D rendering in the browser (WebGL): scene, camera, textures and lights.',
  },
  {
    id: 'mediabunny',
    name: 'mediabunny',
    version: '1.66.8',
    license: 'Mozilla Public License 2.0',
    spdx: 'MPL-2.0',
    role: 'runtime',
    url: 'https://mediabunny.dev/',
    textFile: './licenses/mediabunny-LICENSE.txt',
    note: `Packs the video tracks into WebM/MP4 and encodes alpha for VP8/VP9. Bundled unchanged; the source code is at ${MEDIABUNNY_SOURCE_URL} and in the npm package mediabunny@1.66.8.`,
  },
  {
    id: 'vite',
    name: 'Vite',
    version: '8.4.6',
    license: 'MIT License',
    spdx: 'MIT',
    role: 'development',
    url: 'https://vite.dev/',
    note: 'Development server and production build.',
  },
  {
    id: 'vitest',
    name: 'Vitest',
    version: '5.1.2',
    license: 'MIT License',
    spdx: 'MIT',
    role: 'development',
    url: 'https://vitest.dev/',
    note: 'Unit tests.',
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    version: '5.9.3',
    license: 'Apache License 2.0',
    spdx: 'Apache-2.0',
    role: 'development',
    url: 'https://www.typescriptlang.org/',
    note: 'Type checking and compilation.',
  },
  {
    id: 'playwright-core',
    name: 'playwright-core',
    version: '1.66.1',
    license: 'Apache License 2.0',
    spdx: 'Apache-2.0',
    role: 'development',
    url: 'https://playwright.dev/',
    note: 'Browser tests with the locally installed Chrome/Edge.',
  },
  {
    id: '@types/three',
    name: '@types/three',
    version: '0.188.0',
    license: 'MIT License',
    spdx: 'MIT',
    role: 'development',
    url: 'https://github.com/DefinitelyTyped/DefinitelyTyped',
    note: 'TypeScript types for three.js.',
  },
];

export const RUNTIME_SOFTWARE = SOFTWARE.filter((s) => s.role === 'runtime');
export const DEV_SOFTWARE = SOFTWARE.filter((s) => s.role === 'development');
