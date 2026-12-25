// SPDX-License-Identifier: MIT
/**
 * License and attribution data.
 *
 * This file is the single source of truth for what the in-app dialog
 * "Lizenz & Danksagung" shows. The full license texts live in public/licenses/
 * (copied to dist/licenses/ by Vite) and in licenses/ at the repository root.
 * tests/unit/licensing.test.ts checks that this list matches package.json and
 * that every referenced license text exists.
 */

export type SoftwareRole = 'runtime' | 'development';

export interface AppLicenseInfo {
  /** Human readable name, e.g. "MIT-Lizenz". */
  name: string;
  /** SPDX identifier, e.g. "MIT". */
  spdx: string;
  year: number;
  holder: string;
  /** One-sentence summary in simple German. */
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

export const APP_NAME_FOR_LICENSE = 'Polaroid Flythrough';

export const APP_LICENSE: AppLicenseInfo = {
  name: 'MIT-Lizenz',
  spdx: 'MIT',
  year: 2026,
  holder: 'Polaroid Flythrough contributors',
  summary: 'Du darfst die App frei nutzen, ändern und weitergeben. Die App kommt ohne Gewährleistung.',
  textFile: './licenses/LICENSE.txt',
};

export const MEDIABUNNY_SOURCE_URL = 'https://github.com/Vanilagy/mediabunny';

export const SOFTWARE: SoftwareEntry[] = [
  {
    id: 'three',
    name: 'three.js',
    version: '0.188.0',
    license: 'MIT-Lizenz',
    spdx: 'MIT',
    role: 'runtime',
    url: 'https://threejs.org/',
    textFile: './licenses/three.js-LICENSE.txt',
    note: '3D-Darstellung im Browser (WebGL): Szene, Kamera, Texturen und Lichter.',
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
    note: `Verpackt die Videospuren in WebM/MP4 und kodiert Alpha für VP8/VP9. Unverändert eingebunden; den Quelltext gibt es unter ${MEDIABUNNY_SOURCE_URL} und im npm-Paket mediabunny@1.66.8.`,
  },
  {
    id: 'vite',
    name: 'Vite',
    version: '8.4.6',
    license: 'MIT-Lizenz',
    spdx: 'MIT',
    role: 'development',
    url: 'https://vite.dev/',
    note: 'Entwicklungsserver und Produktions-Build.',
  },
  {
    id: 'vitest',
    name: 'Vitest',
    version: '5.1.2',
    license: 'MIT-Lizenz',
    spdx: 'MIT',
    role: 'development',
    url: 'https://vitest.dev/',
    note: 'Unit-Tests.',
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    version: '5.9.3',
    license: 'Apache License 2.0',
    spdx: 'Apache-2.0',
    role: 'development',
    url: 'https://www.typescriptlang.org/',
    note: 'Typprüfung und Kompilierung.',
  },
  {
    id: 'playwright-core',
    name: 'playwright-core',
    version: '1.66.1',
    license: 'Apache License 2.0',
    spdx: 'Apache-2.0',
    role: 'development',
    url: 'https://playwright.dev/',
    note: 'Browser-Tests mit dem lokal installierten Chrome/Edge.',
  },
  {
    id: '@types/three',
    name: '@types/three',
    version: '0.188.0',
    license: 'MIT-Lizenz',
    spdx: 'MIT',
    role: 'development',
    url: 'https://github.com/DefinitelyTyped/DefinitelyTyped',
    note: 'TypeScript-Typen für three.js.',
  },
];

export const RUNTIME_SOFTWARE = SOFTWARE.filter((s) => s.role === 'runtime');
export const DEV_SOFTWARE = SOFTWARE.filter((s) => s.role === 'development');
