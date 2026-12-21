// Klein hulpmiddel: statische server + headless browser + CDP. Geen npm-afhankelijkheden.
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, extname } from 'node:path';

export const WERK = new URL('../werk/', import.meta.url).pathname;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
};

export function server(poorten = 6) {
  const dir = WERK;
  const srv = createServer((req, res) => {
    const pad = join(dir, decodeURIComponent((req.url || '/').split('?')[0]));
    if (!pad.startsWith(dir) || !existsSync(pad)) {
      res.writeHead(404).end('niet gevonden');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(pad)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(pad));
  });
  return new Promise((klaar) => {
    const poging = (n) => {
      srv.once('error', () => (n > 0 ? poging(n - 1) : klaar(null)));
      srv.listen(0, '127.0.0.1', () => klaar(srv.address().port));
    };
    poging(poorten);
  });
}

export function kiesBrowser() {
  const kandidaten = [
    process.env.CHROME,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/local/bin/chromium',
  ].filter(Boolean);
  for (const k of kandidaten) if (existsSync(k)) return k;
  return null;
}

export async function startBrowser(pad, profiel) {
  mkdirSync(profiel, { recursive: true });
  const poort = 9333 + Math.floor(Math.random() * 400);
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu-sandbox',
    `--remote-debugging-port=${poort}`,
    `--user-data-dir=${profiel}`,
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--window-size=1280,800',
    '--no-first-run',
    '--disable-extensions',
    '--disable-background-networking',
    'about:blank',
  ];
  const proc = spawn(pad, args, { stdio: 'ignore', detached: true });
  const basis = `http://127.0.0.1:${poort}`;
  const eind = Date.now() + 30000;
  while (Date.now() < eind) {
    try {
      const antwoord = await fetch(basis + '/json/version', { signal: AbortSignal.timeout(3000) });
      if (antwoord.ok) {
        await antwoord.json();
        return { proc, basis, poort };
      }
    } catch (e) {
      /* nog niet wakker */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  try { process.kill(-proc.pid, 'SIGKILL'); } catch (e) { /* niets */ }
  throw new Error('browser kwam niet op gang');
}

export async function stopBrowser(proc) {
  try { process.kill(-proc.pid, 'SIGKILL'); } catch (e) { /* niets */ }
  try { proc.kill('SIGKILL'); } catch (e) { /* niets */ }
}

export async function openTab(basis, url) {
  const antwoord = await fetch(`${basis}/json/new?${encodeURIComponent(url)}`, { method: 'PUT', signal: AbortSignal.timeout(10000) });
  const tab = await antwoord.json();
  return tab;
}

export async function closeTab(basis, id) {
  // best effort: nooit blijven hangen als de browser niet meer antwoordt
  try {
    await fetch(`${basis}/json/close/${id}`, { signal: AbortSignal.timeout(3000) });
  } catch (e) { /* niets */ }
}

export class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nr = 0;
    this.wacht = new Map();
    this.log = [];
    ws.addEventListener('message', (bericht) => {
      let data;
      try { data = JSON.parse(bericht.data); } catch (e) { return; }
      if (data.id && this.wacht.has(data.id)) {
        const { klaar, fout } = this.wacht.get(data.id);
        this.wacht.delete(data.id);
        if (data.error) fout(new Error(JSON.stringify(data.error)));
        else klaar(data.result);
      } else if (data.method === 'Runtime.consoleAPICalled') {
        this.log.push((data.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (data.method === 'Runtime.exceptionThrown') {
        this.log.push('EXCEPTIE ' + (data.params.exceptionDetails?.exception?.description || ''));
      }
    });
  }

  stuur(method, params = {}) {
    const id = (this.nr += 1);
    return new Promise((klaar, fout) => {
      this.wacht.set(id, { klaar, fout });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.wacht.has(id)) {
          this.wacht.delete(id);
          fout(new Error(`CDP timeout: ${method}`));
        }
      }, 30000);
    });
  }

  async eval(uitdrukking) {
    const r = await this.stuur('Runtime.evaluate', {
      expression: uitdrukking,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'fout in de pagina');
    return r.result?.value;
  }

  sluit() {
    try { this.ws.close(); } catch (e) { /* niets */ }
  }
}

export async function verbind(tab) {
  if (typeof WebSocket === 'undefined') {
    throw new Error('deze node heeft geen globale WebSocket; gebruik node 22 of --experimental-websocket');
  }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((klaar, fout) => {
    const noodrem = setTimeout(() => fout(new Error('WS ging niet open binnen 15 s')), 15000);
    ws.addEventListener('open', () => { clearTimeout(noodrem); klaar(); }, { once: true });
    ws.addEventListener('error', () => { clearTimeout(noodrem); fout(new Error('kon niet verbinden met de tab')); }, { once: true });
  });
  const cdp = new Cdp(ws);
  await cdp.stuur('Runtime.enable');
  await cdp.stuur('Page.enable');
  return cdp;
}

export async function wachtTot(cdp, uitdrukking, ms = 15000, stap = 200) {
  const eind = Date.now() + ms;
  let laatste;
  while (Date.now() < eind) {
    try {
      laatste = await cdp.eval(uitdrukking);
      if (laatste) return laatste;
    } catch (e) {
      laatste = String(e.message || e);
    }
    await new Promise((r) => setTimeout(r, stap));
  }
  throw new Error(`niet waar geworden binnen ${ms} ms: ${uitdrukking} (laatste: ${JSON.stringify(laatste)})`);
}

export function bewaarPng(cdp, naam) {
  return cdp.stuur('Page.captureScreenshot', { format: 'png' }).then((r) => {
    writeFileSync(join(WERK, naam), Buffer.from(r.data, 'base64'));
    return join(WERK, naam);
  });
}
