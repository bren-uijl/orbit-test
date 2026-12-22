// Orkestreert de rooktest. Zonder argumenten: alles wat kan.
//   node tests/run.mjs            -> math + browser
//   node tests/run.mjs --client   -> ook de echte client op uijl.org
import { copyFileSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { WERK, server, startBrowser, stopBrowser, openTab, closeTab, verbind, kiesBrowser } from './lib.mjs';

const ORBIT_URL = process.env.ORBIT_URL || 'https://uijl.org/orbit/orbit.js';
const ORBIT_FILE = process.env.ORBIT_FILE || '';
const CLIENT_URL = process.env.ORBIT_CLIENT_URL || 'https://uijl.org/orbit/?v=ci&nomacro';
const args = process.argv.slice(2);
const alleenRekenwerk = args.includes('--geen-browser');
const metClient = args.includes('--client') || (!args.includes('--browser') && !!process.env.ORBIT_CLIENT_URL);

const groen = (t) => `\u001b[32m${t}\u001b[0m`;
const rood = (t) => `\u001b[31m${t}\u001b[0m`;

function haalOrbit() {
  mkdirSync(WERK, { recursive: true });
  const doel = join(WERK, 'orbit.js');
  if (ORBIT_FILE && existsSync(ORBIT_FILE)) {
    copyFileSync(ORBIT_FILE, doel);
    return `lokaal bestand ${ORBIT_FILE}`;
  }
  return fetch(ORBIT_URL).then(async (antwoord) => {
    if (!antwoord.ok) throw new Error(`kon orbit.js niet ophalen (${antwoord.status})`);
    const tekst = await antwoord.text();
    if (!tekst.includes('uOrbit')) throw new Error('opgehaalde orbit.js ziet er niet uit');
    writeFileSync(doel, tekst);
    return `${ORBIT_URL} (${tekst.length} bytes)`;
  });
}

function kopieerPaginas() {
  const van = new URL('./pages/', import.meta.url).pathname;
  for (const naam of readdirSync(van)) copyFileSync(join(van, naam), join(WERK, naam));
}

setTimeout(() => {
  console.log(rood('WATCHDOG: afgebroken na 5 minuten'));
  process.exit(3);
}, 300000).unref();

async function main() {
  const herkomst = await haalOrbit();
  kopieerPaginas();
  console.log(`orbit.js: ${herkomst}`);

  const uitslagen = [];
  const math = await import('./spec-math.mjs');
  uitslagen.push(await draai(math, { werk: WERK }));

  if (alleenRekenwerk) {
    const fout = uitslagen.filter((u) => !u.ok);
    for (const u of uitslagen) console.log(`${u.ok ? groen('OK  ') : rood('FOUT')} ${u.naam}${u.detail ? ' \u2014 ' + u.detail : ''}`);
    process.exit(fout.length ? 1 : 0);
  }

  const browserPad = kiesBrowser();
  if (!browserPad) {
    console.log(rood('geen browser gevonden (zet CHROME naar chrome/chromium)'));
    process.exit(1);
  }
  console.log(`browser: ${browserPad}`);

  const poort = await server();
  if (!poort) throw new Error('kon geen lokale server starten');
  const { proc, basis } = await startBrowser(browserPad, join(WERK, 'profiel'));
  const ctx = {
    werk: WERK,
    basis: `http://127.0.0.1:${poort}`,
    tabs: [],
    async tab(pad) {
      const t = await openTab(basis, `${this.basis}/${pad}`);
      const cdp = await verbind(t);
      this.tabs.push({ cdp, id: t.id });
      return cdp;
    },
  };
  try {
    for (const naam of metClient ? ['./spec-gl.mjs', './spec-muis.mjs', './spec-client.mjs'] : ['./spec-gl.mjs', './spec-muis.mjs']) {
      const spec = await import(naam);
      uitslagen.push(await draai(spec, ctx));
    }
  } finally {
    for (const t of ctx.tabs) {
      t.cdp.sluit();
      await closeTab(basis, t.id);
    }
    await stopBrowser(proc);
  }

  const fout = uitslagen.filter((u) => !u.ok);
  console.log('');
  for (const u of uitslagen) console.log(`${u.ok ? groen('OK  ') : rood('FOUT')} ${u.naam}${u.detail ? ' \u2014 ' + u.detail : ''}`);
  if (fout.length) {
    console.log(rood(`\n${fout.length} van ${uitslagen.length} mislukt`));
    process.exit(1);
  }
  console.log(groen(`\nalles groen (${uitslagen.length} onderdelen)`));
  process.exit(0);
}

async function draai(spec, ctx) {
  const naam = spec.naam || 'naamloos';
  console.log('-> ' + naam);
  try {
    const detail = await Promise.race([
      spec.run(ctx),
      new Promise((_, fout) => setTimeout(() => fout(new Error('duurde langer dan ' + Math.round((spec.tijd || 120000) / 1000) + ' s')), spec.tijd || 120000)),
    ]);
    return { naam, ok: true, detail: typeof detail === 'string' ? detail : '' };
  } catch (e) {
    return { naam, ok: false, detail: String(e && e.message ? e.message : e) };
  }
}

main().catch((e) => {
  console.error(rood('afgebroken: ' + (e && e.stack ? e.stack : e)));
  process.exit(1);
});

export { readFileSync };
