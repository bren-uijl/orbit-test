// De muis-module, gemeten aan wat er bij de client binnenkomt (nagebootste client).
import { bewaarPng, wachtTot } from './lib.mjs';

export const naam = 'muis: geen lock, camera stil, klik komt aan';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function muis(cdp, type, x, y, extra = {}) {
  await cdp.stuur('Input.dispatchMouseEvent', Object.assign({ type, x, y, button: 'none', clickCount: 0 }, extra));
}

export async function run(ctx) {
  const cdp = await ctx.tab('nepper.html');
  // wachten tot de shim klaar is met opstarten (paneelknop bestaat pas dan)
  await wachtTot(cdp, 'document.readyState === "complete" && !!document.getElementById("mini-muis") && !!window.__nepper', 20000);

  // 1. De client denkt dat hij de muis heeft, de browser niet.
  const lock = await cdp.eval(`(() => {
    const c = document.getElementById('doek');
    c.requestPointerLock();
    return { verg: window.__orbitMath.state.vergrendeld, zelfde: document.pointerLockElement === c, vrij: window.__orbitMath.state.muisVrij };
  })()`);
  if (!lock.vrij) throw new Error('muisVrij staat niet aan');
  if (!lock.verg || !lock.zelfde) throw new Error(`veilige lock niet actief: ${JSON.stringify(lock)}`);

  // 2. Bewegen mag de camera niet draaien: de client moet netto nul beweging zien.
  await cdp.eval('window.__reset()');
  await muis(cdp, 'mouseMoved', 100, 300);
  for (const [x, y] of [[140, 310], [180, 300], [220, 320]]) {
    await muis(cdp, 'mouseMoved', x, y);
    await sleep(30);
  }
  const naBewegen = await cdp.eval('({ dx: window.__nepper.dx, dy: window.__nepper.dy, n: window.__nepper.bewegingen })');
  if (naBewegen.n < 3) throw new Error(`te weinig bewegingen gezien (${JSON.stringify(naBewegen)})`);
  if (Math.abs(naBewegen.dx) > 2 || Math.abs(naBewegen.dy) > 2) {
    throw new Error(`camera zou gedraaid zijn: netto ${naBewegen.dx},${naBewegen.dy}`);
  }

  // 3. Een klik zonder slepen moet als klik bij de client aankomen, in het midden.
  await cdp.eval('window.__reset()');
  const doek = await cdp.eval('window.__doek()');
  await muis(cdp, 'mouseMoved', 300, 200);
  await muis(cdp, 'mousePressed', 300, 200, { button: 'left', buttons: 1, clickCount: 1 });
  await sleep(40);
  await muis(cdp, 'mouseReleased', 300, 200, { button: 'left', buttons: 0, clickCount: 1 });
  await sleep(120);
  const naKlik = await cdp.eval('window.__nepper.kliks');
  if (!naKlik || naKlik.length !== 1) throw new Error(`verwachtte 1 klik, kreeg ${JSON.stringify(naKlik)}`);
  if (Math.abs(naKlik[0].x - doek.mx) > 2 || Math.abs(naKlik[0].y - doek.my) > 2) {
    throw new Error(`klik niet in het midden: ${naKlik[0].x},${naKlik[0].y} i.p.v. ${doek.mx},${doek.my}`);
  }
  if (naKlik[0].knop !== 0) throw new Error('klik had knop 0 moeten zijn');

  await bewaarPng(cdp, 'muis-na-klik.png');

  // 4. Slepen = kijken: beweging gaat door, maar er wordt geen blok geplaatst.
  await cdp.eval('window.__reset()');
  await muis(cdp, 'mouseMoved', 150, 300);
  await muis(cdp, 'mousePressed', 150, 300, { button: 'left', buttons: 1, clickCount: 1 });
  for (const [x, y] of [[180, 300], [220, 305], [260, 310]]) {
    await muis(cdp, 'mouseMoved', x, y, { button: 'left', buttons: 1 });
    await sleep(30);
  }
  await muis(cdp, 'mouseReleased', 260, 310, { button: 'left', buttons: 0, clickCount: 1 });
  await sleep(120);
  const naSleep = await cdp.eval('({ dx: window.__nepper.dx, kliks: window.__nepper.kliks.length })');
  if (Math.abs(naSleep.dx) < 10) throw new Error(`kijken tijdens slepen werkt niet (dx ${naSleep.dx})`);
  if (naSleep.kliks !== 0) throw new Error(`tijdens slepen is er een klik doorgestuurd (${naSleep.kliks})`);

  // 5. GUI open (lock los) -> alles gaat ongewijzigd door, op de echte positie.
  await cdp.eval('document.exitPointerLock()');
  await sleep(80);
  await cdp.eval('window.__reset()');
  await muis(cdp, 'mouseMoved', 200, 250);
  await muis(cdp, 'mousePressed', 200, 250, { button: 'left', buttons: 1, clickCount: 1 });
  await muis(cdp, 'mouseReleased', 200, 250, { button: 'left', buttons: 0, clickCount: 1 });
  await sleep(120);
  const naGui = await cdp.eval('window.__nepper.kliks');
  if (!naGui || naGui.length !== 1) throw new Error(`GUI-klik niet doorgegeven (${JSON.stringify(naGui)})`);
  if (Math.abs(naGui[0].x - 200) > 2) throw new Error(`GUI-klik verschoof naar ${naGui[0].x}`);

  return 'lock veilig \u00b7 bewegen netto 0 \u00b7 klik in midden \u00b7 slepen = kijken \u00b7 GUI ongewijzigd';
}
