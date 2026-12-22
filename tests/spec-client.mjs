// De echte client op uijl.org: laadt de shim, patcht hij de shaders, staan de muis-instellingen
// goed en blijven de shaders foutloos? Dit is de test die op de Pi nooit lukte.
export const naam = 'echte client: shim actief, shaders gezond, muis vrij';
export const tijd = 420000;

const CLIENT_URL = process.env.ORBIT_CLIENT_URL || 'https://uijl.org/orbit/?v=ci&nomacro';

export async function run(ctx) {
  const cdp = await ctx.tab(CLIENT_URL);
  cdp.stuur('Page.enable').catch(() => {});

  // Wachten tot de client geboot is en de shim shaders heeft gepatcht.
  const eind = Date.now() + 240000;
  let stats = null;
  while (Date.now() < eind) {
    try {
      stats = await cdp.eval('window.__orbitMath ? JSON.stringify(window.__orbitMath.stats) : ""');
      if (stats) {
        const s = JSON.parse(stats);
        if (s.ctx >= 1 && s.shaders >= 20) break;
      }
    } catch (e) {
      /* pagina nog bezig */
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (!stats) throw new Error('de shim is nooit actief geworden');
  const s = JSON.parse(stats);
  if (s.ctx < 1) throw new Error('geen WebGL-context gezien');
  if (s.shaders < 20) throw new Error(`te weinig gepatchte shaders (${s.shaders})`);
  if (s.shaderFouten > 0) throw new Error(`shaderfouten: ${s.hersteld || 0} hersteld, ${s.shaderFouten} fout`);

  // Geen echte muisvergrendeling, muis-vrij staat aan.
  const muis = await cdp.eval(`(() => {
    const st = window.__orbitMath.state;
    return { vrij: st.muisVrij, pl: document.pointerLockElement ? document.pointerLockElement.tagName : null };
  })()`);
  if (!muis.vrij) throw new Error('muisVrij staat niet aan in de client');
  if (muis.pl) throw new Error('de browser heeft de muis toch vast');

  const titel = await cdp.eval('document.title');
  return `${s.shaders} shaders \u00b7 ${s.draws} draws \u00b7 titel "${titel}"`;
}
