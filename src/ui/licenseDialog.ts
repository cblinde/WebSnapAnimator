// SPDX-License-Identifier: MIT
/**
 * In-app dialog "Lizenz & Danksagung": shows the app license, the bundled
 * libraries and the development tools, with links to the shipped license texts.
 * Content comes from src/licensing.ts; the dialog markup lives in index.html.
 */
import {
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
  links.appendChild(externalLink(entry.url, 'Projektseite'));
  if (entry.textFile) links.appendChild(externalLink(entry.textFile, 'Lizenztext'));
  if (entry.id === 'mediabunny') links.appendChild(externalLink(MEDIABUNNY_SOURCE_URL, 'Quelltext (MPL-2.0)'));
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
      `${APP_NAME_FOR_LICENSE} v${APP_VERSION} ist freie Software unter der ${APP_LICENSE.name} (SPDX: ${APP_LICENSE.spdx}). ` +
        'Es werden keine Daten hochgeladen und keine externen Dateien geladen.',
    ),
  );

  const appLinks = el('p', 'license-links');
  appLinks.appendChild(externalLink(APP_LICENSE.textFile, 'Vollständiger Lizenztext (MIT)'));
  body.appendChild(
    section(
      'Lizenz der App',
      el('p', 'license-note', `© ${APP_LICENSE.year} ${APP_LICENSE.holder}. ${APP_LICENSE.summary}`),
      appLinks,
    ),
  );

  const runtimeBox = el('div', 'license-entries');
  for (const entry of RUNTIME_SOFTWARE) runtimeBox.appendChild(runtimeEntry(entry));
  const noticeLinks = el('p', 'license-links');
  noticeLinks.appendChild(externalLink('./licenses/THIRD_PARTY_NOTICES.txt', 'Drittenhinweise (Übersicht) als Text'));
  noticeLinks.appendChild(externalLink(MEDIABUNNY_SOURCE_URL, 'mediabunny Quelltext (GitHub)'));
  body.appendChild(
    section(
      'Mitgelieferte Bibliotheken (im Build enthalten)',
      runtimeBox,
      el(
        'p',
        'license-note',
        'Diese Bibliotheken stecken im gebauten JavaScript-Bundle. Ihre Lizenztexte liegen unter ./licenses/ neben der App und in der Release-Zip.',
      ),
      noticeLinks,
    ),
  );

  const devList = el('ul', 'license-dev-list');
  for (const entry of DEV_SOFTWARE) devList.appendChild(devEntry(entry));
  body.appendChild(
    section('Werkzeuge für Entwicklung und Test (nicht im Build)', devList),
  );

  body.appendChild(
    el(
      'p',
      'license-footnote',
      'Lizenztexte: ./licenses/LICENSE.txt · ./licenses/three.js-LICENSE.txt · ./licenses/mediabunny-LICENSE.txt · ' +
        'Übersicht: THIRD_PARTY_NOTICES.md bzw. ./licenses/ in der Release-Zip.',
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
