// Echte WebGL2: doet de shim de wereld-shader goed en komt het beeld terug als je orbit
// uitzet? Dit draait tegen een browser, niet tegen een mock.
import { bewaarPng, wachtTot } from './lib.mjs';

export const naam = 'webgl: wereld-shader en on/off';

export async function run(ctx) {
  const cdp = await ctx.tab('gl.html');
  // wachten tot de shim klaar is met opstarten (paneelknop bestaat pas dan)
  await wachtTot(cdp, 'document.readyState === "complete" && !!document.getElementById("mini-muis") && !!window.__gl', 20000);

  const bron = await cdp.eval('window.__gl.bron()');
  if (!bron.includes('uniform mat4 uOrbit')) throw new Error('uOrbit ontbreekt in de vertexshader');
  if (!/ModelViewMat\s*\*\s*uOrbit/.test(bron)) throw new Error('uOrbit staat niet achter ModelViewMat');
  if (!/ProjMat\s*\*\s*[^;]*ModelViewMat/.test(bron)) throw new Error('Projection/ModelView niet gevonden');

  const rust = await cdp.eval('window.__gl.teken(0, 0, false)');
  const gedraaid = await cdp.eval('window.__gl.teken(0.6, 0.3, true)');
  await bewaarPng(cdp, 'gl-gedraaid.png');
  const terug = await cdp.eval('window.__gl.teken(0, 0, false)');
  await bewaarPng(cdp, 'gl-rust.png');

  if (!rust || rust.aan < 1000) throw new Error(`driehoek niet zichtbaar (${JSON.stringify(rust)})`);
  if (gedraaid.som === rust.som) throw new Error('orbit aan verandert het beeld niet');
  if (terug.som !== rust.som || terug.aan !== rust.aan) {
    throw new Error(`beeld komt niet terug (${JSON.stringify(rust)} vs ${JSON.stringify(terug)})`);
  }
  return `aan ${gedraaid.aan} px \u00b7 uit ${rust.aan} px \u00b7 herstel exact`;
}
