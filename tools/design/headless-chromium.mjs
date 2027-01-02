// HEADLESS CHROMIUM OVER THE DEVTOOLS PROTOCOL — the one launcher the browser tools in this
// directory share (`floor-preview.browser.mjs` its `findChrome()`; `lobby-directory.browser.mjs`, `floor-chrome.browser.mjs`, `floor-fixture.browser.mjs` and `floor-ride.browser.mjs` both). Node, no
// dependencies: Chromium is spawned with a DevTools port and driven over the platform's own WebSocket.
// Hoisted at its second caller (card#11045) rather than copied.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** `--chrome <path>`, else `$CHROME`, else a Playwright-cached Chromium, else `null`. */
export function findChrome() {
  const i = process.argv.indexOf('--chrome');
  const named = (i === -1 ? null : process.argv[i + 1]) || process.env.CHROME;
  if (named) return existsSync(named) ? named : null;
  const cache = join(process.env.HOME || '', '.cache', 'ms-playwright');
  if (!existsSync(cache)) return null;
  for (const d of readdirSync(cache).filter((n) => n.startsWith('chromium'))) {
    for (const sub of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome']) {
      const p = join(cache, d, sub);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

/**
 * The page is ready when its `document.title` reads `ready` — each tool's page sets the title it waits on.
 */
export /**
 * Headless Chromium over the DevTools protocol, one page, at a given VIEWPORT (never the surface's own size).
 * `emulate` — `{ media, timezone, args }` — sets CSS media features (`[{ name, value }]`, e.g. reduced motion) and the
 * page's time zone before anything loads (card#11144's fixture renderer, which needs both fixed), and `args` adds
 * command-line switches to the launch (`floor3d.browser.mjs`'s `--disable-3d-apis`).
 */
async function browser(chrome, width, height, ready = 'drawn', emulate = {}) {
  const proc = spawn(chrome, ['--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--remote-debugging-port=0', ...(emulate.args ?? []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let err = '';
    const timer = setTimeout(() => reject(new Error('Chromium printed no DevTools endpoint')), 30000);
    proc.stderr.on('data', (d) => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', () => reject(new Error('Chromium exited before listening')));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const pending = new Map();
  /** `method → [handler]`: the page's DevTools events a tool listens for (`on()` below). */
  const listeners = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message}`)); else resolve(msg.result);
    } else if (msg.method !== undefined) {
      for (const handler of listeners.get(msg.method) ?? []) handler(msg.params);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  await page('Page.enable');
  await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  if (emulate.media) await page('Emulation.setEmulatedMedia', { features: emulate.media });
  if (emulate.timezone) await page('Emulation.setTimezoneOverride', { timezoneId: emulate.timezone });
  const evaluate = async (expression) => {
    const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`in page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  return {
    /** Opens `url` and waits for its title to read `ready`, for about `within` ms: longer for a page that plays a run first. */
    async load(url, within = 10000) {
      await page('Page.navigate', { url });
      for (let i = 0; i < within / 50; i += 1) {
        if ((await evaluate('document.title')) === ready) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`the page never drew: ${url}`);
    },
    evaluate,
    // The page's own DevTools commands — input events, navigation — for a tool that drives the page itself
    // (`floor-ride.browser.mjs`, card#11795).
    page,
    // A DevTools event on the page — e.g. `Runtime.exceptionThrown` once `Runtime.enable` is sent, the event Playwright's
    // `pageerror` is built on (`floor-ride.browser.mjs`'s `starts` row, card#12326).
    on(method, handler) { listeners.set(method, [...(listeners.get(method) ?? []), handler]); },
    shot: async (clip) => `data:image/png;base64,${(await page('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).data}`,
    close() { ws.close(); proc.kill(); },
  };
}
