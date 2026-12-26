// Starts Chromium with the extension. Pages are stand-ins, no real site is contacted.
import { createRequire } from 'node:module';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');

export async function start(pages) {
  const dir = mkdtempSync(`${tmpdir()}/fd-`);
  const ext = `${dir}/extension`;
  cpSync(new URL('../extension', import.meta.url), ext, { recursive: true });
  // A real right-click grants access to that one tab. Tests cannot right-click
  // the browser's own menu, so this copy gets the access up front.
  const manifest = JSON.parse(readFileSync(`${ext}/manifest.json`));
  writeFileSync(`${ext}/manifest.json`, JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }));
  const ctx = await chromium.launchPersistentContext(`${dir}/profile`, {
    channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 850 }, deviceScaleFactor: 2,
  });
  const errors = [];
  ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
  await ctx.route(/^https?:/, (r) => {
    const body = pages[new URL(r.request().url()).hostname];
    return body ? r.fulfill({ contentType: 'text/html; charset=utf-8', body }) : r.abort();
  });
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  return { ctx, worker, errors, studyUrl: `chrome-extension://${new URL(worker.url()).host}/study.html`, get: (key) => worker.evaluate((k) => chrome.storage.local.get(k).then((o) => o[k]), key) };
}
