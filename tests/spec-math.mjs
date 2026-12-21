// Rekenkundige invarianten van de orbit-matrix. Leest de echte functies uit orbit.js,
// dus geen kopie die uit de pas kan lopen.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const naam = 'rekenwerk: horizon waterpas en draaipunt vast';

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function viewMatrix(C, yaw, pitch) {
  const f = norm([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]);
  const right = norm(cross(f, [0, 1, 0]));
  const up = cross(right, f);
  const R = [
    [right[0], up[0], -f[0]],
    [right[1], up[1], -f[1]],
    [right[2], up[2], -f[2]],
  ];
  const V = new Float32Array(16);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) V[j * 4 + i] = R[j][i];
  for (let i = 0; i < 3; i++) V[12 + i] = -(V[i] * C[0] + V[4 + i] * C[1] + V[8 + i] * C[2]);
  V[15] = 1;
  return V;
}

const pas = (M, v, w = 0) => [
  M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12] * w,
  M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13] * w,
  M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14] * w,
];

export async function run(ctx) {
  const bron = readFileSync(join(ctx.werk, 'orbit.js'), 'utf8');
  const van = bron.indexOf('  function mul4');
  const tot = bron.indexOf('  function patchRecords(');
  if (van < 0 || tot < 0) throw new Error('kon de matrixfuncties niet in orbit.js vinden');
  const code = bron.slice(van, tot) + '\nreturn { wereldOrbit: wereldOrbit, camUitMv: camUitMv, mul4: mul4 };';
  const { wereldOrbit, camUitMv, mul4 } = new Function(code)();

  // De shim moet de rotatie ACHTER ModelViewMat zetten (wereldruimte), niet ervoor.
  if (!bron.includes("'$1 * uOrbit'")) throw new Error('shader-patch zet uOrbit niet achter ModelViewMat');
  if (bron.includes("'uOrbit * $1'")) throw new Error('oude (cameraruimte) shader-patch zit er nog in');

  let scheef = 0;
  let verschoven = 0;
  let camFout = 0;
  for (const camPitch of [-0.5, -0.2, 0, 0.3]) {
    for (const camYaw of [0, 0.8, -1.9]) {
      for (const yaw of [-1, -0.5, 0, 0.5, 1]) {
        for (const pitch of [-0.45, 0, 0.45]) {
          const C = [12, 64, -7];
          const V = viewMatrix(C, camYaw, camPitch);
          const cam = camUitMv(V);
          camFout = Math.max(camFout, Math.hypot(cam.pos[0] - C[0], cam.pos[1] - C[1], cam.pos[2] - C[2]));
          const O = wereldOrbit({ yaw, pitch, dist: 6 }, cam);
          const VO = mul4(V, O);
          const up = pas(VO, [0, 1, 0], 0);
          scheef = Math.max(scheef, Math.abs(up[0] / (Math.hypot(up[0], up[1], up[2]) || 1)));
          const p = [C[0] + cam.forward[0] * 6, C[1] + cam.forward[1] * 6, C[2] + cam.forward[2] * 6];
          const a = pas(V, p, 1);
          const b = pas(VO, p, 1);
          verschoven = Math.max(verschoven, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
        }
      }
    }
  }

  if (camFout > 1e-3) throw new Error(`camera uit ModelView klopt niet (fout ${camFout.toFixed(4)})`);
  if (scheef > 1e-4) throw new Error(`horizon niet waterpas (${scheef.toFixed(4)})`);
  if (verschoven > 1e-3) throw new Error(`draaipunt verschuift (${verschoven.toFixed(4)})`);

  return `scheefheid ${scheef.toFixed(6)} \u00b7 draaipunt ${verschoven.toFixed(6)} \u00b7 60 combinaties`;
}
