// SPDX-License-Identifier: MIT
/**
 * In-app dialog "License & Credits": shows the app license, the bundled
 * libraries and the development tools, with links to the shipped license texts.
 * Content comes from src/licensing.ts; the dialog markup lives in index.html.
 */
import {
  APP_AUTHOR,
  APP_CREATOR,
  APP_LICENSE,
  APP_NAME_FOR_LICENSE,
  DEV_SOFTWARE,
  MEDIABUNNY_SOURCE_URL,
  RUNTIME_SOFTWARE,
  type SoftwareEntry,
} from '../licensing';
import { APP_VERSION } from '../version';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function externalLink(href: string, text: string, className = 'license-link'): HTMLAnchorElement {
  const a = el('a', className, text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const box = el('section', 'license-section');
  box.appendChild(el('h3', undefined, title));
  for (const child of children) box.appendChild(child);
  return box;
}

function runtimeEntry(entry: SoftwareEntry): HTMLElement {
  const row = el('article', 'license-entry');
  const head = el('div', 'license-entry-head');
  head.append(
    el('strong', undefined, entry.name),
    el('span', 'license-tag', entry.spdx),
    el('span', 'license-version', `Version ${entry.version}`),
  );
  row.appendChild(head);
  row.appendChild(el('p', 'license-note', entry.note));
  const links = el('p', 'license-links');
  links.appendChild(externalLink(entry.url, 'Project page'));
  if (entry.textFile) links.appendChild(externalLink(entry.textFile, 'License text'));
  if (entry.id === 'mediabunny') links.appendChild(externalLink(MEDIABUNNY_SOURCE_URL, 'Source code (MPL-2.0)'));
  row.appendChild(links);
  return row;
}

function devEntry(entry: SoftwareEntry): HTMLLIElement {
  const li = el('li');
  li.append(
    el('strong', undefined, entry.name),
    document.createTextNode(` ${entry.version} · ${entry.spdx} · `),
    externalLink(entry.url, 'Website'),
  );
  return li;
}

function buildBody(body: HTMLElement): void {
  body.replaceChildren();

  body.appendChild(
    el(
      'p',
      'license-intro',
      `${APP_NAME_FOR_LICENSE} v${APP_VERSION} is free software under the ${APP_LICENSE.name} (SPDX: ${APP_LICENSE.spdx}). ` +
        'No data is uploaded and no external files are loaded.',
    ),
  );

  const appLinks = el('p', 'license-links');
  appLinks.appendChild(externalLink(APP_LICENSE.textFile, 'Full license text (MIT)'));
  body.appendChild(
    section(
      'App license',
      el('p', 'license-note', `© ${APP_LICENSE.year} ${APP_LICENSE.holder}. ${APP_LICENSE.summary}`),
      el('p', 'license-note', `Creator: ${APP_CREATOR} (${APP_AUTHOR})`),
      appLinks,
    ),
  );

  const runtimeBox = el('div', 'license-entries');
  for (const entry of RUNTIME_SOFTWARE) runtimeBox.appendChild(runtimeEntry(entry));
  const noticeLinks = el('p', 'license-links');
  noticeLinks.appendChild(externalLink('./licenses/THIRD_PARTY_NOTICES.txt', 'Third-party notices (overview) as text'));
  noticeLinks.appendChild(externalLink(MEDIABUNNY_SOURCE_URL, 'mediabunny source code (GitHub)'));
  body.appendChild(
    section(
      'Bundled libraries (included in the build)',
      runtimeBox,
      el(
        'p',
        'license-note',
        'These libraries are part of the built JavaScript bundle. Their license texts are in ./licenses/ next to the app and in the release zip.',
      ),
      noticeLinks,
    ),
  );

  const devList = el('ul', 'license-dev-list');
  for (const entry of DEV_SOFTWARE) devList.appendChild(devEntry(entry));
  body.appendChild(
    section('Development and test tools (not in the build)', devList),
  );

  body.appendChild(
    el(
      'p',
      'license-footnote',
      'License texts: ./licenses/LICENSE.txt · ./licenses/three.js-LICENSE.txt · ./licenses/mediabunny-LICENSE.txt · ' +
        'Overview: THIRD_PARTY_NOTICES.md or ./licenses/ in the release zip.',
    ),
  );
}

let initialized = false;

/** Wires the license dialog and all buttons with [data-open-license]. Call once after boot. */
export function initLicenseDialog(): void {
  if (initialized) return;
  initialized = true;

  const dialog = document.getElementById('license-dialog') as HTMLDialogElement | null;
  const body = document.getElementById('license-body');
  if (!dialog || !body) return;
  buildBody(body);

  document.querySelectorAll<HTMLElement>('[data-open-license]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!dialog.open) dialog.showModal();
    });
  });
  const close = (): void => {
    if (dialog.open) dialog.close();
  };
  document.getElementById('btn-license-close')?.addEventListener('click', close);
  document.getElementById('btn-license-x')?.addEventListener('click', close);
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });
}
