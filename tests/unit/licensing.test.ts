// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import lock from '../../package-lock.json';
import { APP_AUTHOR, APP_CREATOR, APP_LICENSE, DEV_SOFTWARE, RUNTIME_SOFTWARE, SOFTWARE } from '../../src/licensing';

describe('license information', () => {
  it('app license is MIT, names the creator and matches package.json', () => {
    expect(APP_LICENSE.spdx).toBe('MIT');
    expect(pkg.license).toBe(APP_LICENSE.spdx);
    expect(APP_AUTHOR).toBe('cblinde');
    expect(APP_CREATOR).toBe('Christian Blinde');
    expect(pkg.author).toBe(`${APP_AUTHOR} (${APP_CREATOR})`);
    expect(APP_LICENSE.holder).toBe(APP_AUTHOR);
    expect(APP_LICENSE.textFile).toBe('./licenses/LICENSE.txt');
  });

  it('lists exactly the runtime and development dependencies of package.json', () => {
    expect(RUNTIME_SOFTWARE.map((s) => s.id).sort()).toEqual(Object.keys(pkg.dependencies).sort());
    expect(DEV_SOFTWARE.map((s) => s.id).sort()).toEqual(Object.keys(pkg.devDependencies).sort());
  });

  it('states the exact versions pinned in package-lock.json', () => {
    for (const s of SOFTWARE) {
      const locked = (lock.packages as Record<string, { version?: string }>)[`node_modules/${s.id}`]?.version;
      expect(locked, `lockfile entry for ${s.id}`).toBe(s.version);
    }
  });

  it('names the shipped license text and SPDX id for every runtime library', () => {
    expect(
      RUNTIME_SOFTWARE.map((s) => [s.id, s.spdx, s.textFile]).sort(),
    ).toEqual([
      ['mediabunny', 'MPL-2.0', './licenses/mediabunny-LICENSE.txt'],
      ['three', 'MIT', './licenses/three.js-LICENSE.txt'],
    ]);
    // The MPL-2.0 entry must point to the source code (license obligation).
    const mediabunny = RUNTIME_SOFTWARE.find((s) => s.id === 'mediabunny');
    expect(mediabunny?.note).toContain('https://github.com/Vanilagy/mediabunny');
  });

  it('every entry states a version, an SPDX license, an https URL and a note', () => {
    for (const s of SOFTWARE) {
      expect(s.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(s.spdx.length).toBeGreaterThan(1);
      expect(s.url).toMatch(/^https:\/\//);
      expect(s.note.length).toBeGreaterThan(10);
    }
  });
});
