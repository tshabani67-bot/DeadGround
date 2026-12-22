// Dead Ground – Zombies: prozedurale Skelett-Modelle, Animation, KI (Flussfeld), Typen, Bosse, Trefferzonen
import { THREE, G, Q, clamp, lerp, damp, smooth, rnd, pick, TAU, fbmT, noise2, tmpV, tmpV2 } from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { MODELS } from './assets.js';
import { GRID, solid, cellIdx, groundAt, collide, rayGrid, zoneAt, SPAWNS } from './world.js';
import { P } from './player.js';
import { FX, bloodHit, bloodPool, sparks, bolt, explosion, dustBurst, glowPuff } from './fx.js';
import { GAME } from './game.js';

export const ZB = { list: [], alive: 0, pool: [], mpool: {}, bosses: [] };

// ---------- Textur-Atlas (4x4 Felder) ----------
// 0 Haut fahl, 1 Haut dunkel, 2 Uniform feldgrau, 3 Uniform oliv, 4 Laborkittel, 5 Arbeiter blau, 6 Hemd kariert, 7 Hose braun,
// 8 Rüstung rostig, 9 Leder/Stiefel, 10 Helm, 11 Mutant, 12 Knochen, 13 Augen (leuchtend), 14 Gummi/Gasmaske, 15 Blutstoff
const RG = { skin: 0, skin2: 1, uni: 2, olive: 3, lab: 4, work: 5, shirt: 6, pants: 7, armor: 8, boot: 9, helm: 10, mut: 11, bone: 12, eye: 13, mask: 14, blood: 15 };
let MAT_Z, MAT_ZE;
function paint(k, u, v) {
  const n = fbmT(u * 6 + k, v * 6, 4, 6), n2 = fbmT(u * 24 + k * 3, v * 24, 3, 24), fine = (noise2(u * 90, v * 90) + noise2(u * 170 + 3, v * 170)) * 0.5;
  const blood = n > 0.22 ? (n - 0.22) * 4 : 0; let c, h = n * 0.5 + fine * 0.3;
  switch (k) {
    case 0: c = [118 + n2 * 40, 120 + n2 * 30, 98 + n2 * 20]; { const vein = Math.abs(Math.sin((u * 7 + n * 3) * 9)) < 0.05 ? 1 : 0; c = [c[0] - vein * 40, c[1] - vein * 30, c[2] - vein * 10]; } break;
    case 1: c = [82 + n2 * 25, 74 + n2 * 20, 62 + n2 * 15]; break;
    case 2: c = [74 + n2 * 14, 78 + n2 * 14, 74 + n2 * 12]; h += Math.sin(v * 600) * 0.1; break;
    case 3: { const cam = n2 > 0.1 ? [58, 62, 42] : n2 < -0.15 ? [38, 36, 28] : [78, 80, 56]; c = cam; h += Math.sin(u * 700) * 0.08; } break;
    case 4: c = [196 + n2 * 30, 194 + n2 * 30, 182 + n2 * 25]; break;
    case 5: c = [48 + n2 * 14, 64 + n2 * 18, 92 + n2 * 20]; h += Math.sin(v * 500) * 0.1; break;
    case 6: { const pl = ((Math.floor(u * 16) + Math.floor(v * 16)) % 2) ? 1 : 0.7; const st = (Math.floor(u * 64) % 4 === 0 || Math.floor(v * 64) % 4 === 0) ? 0.75 : 1; c = [130 * pl * st, 46 * pl * st, 40 * pl * st]; } break;
    case 7: c = [78 + n2 * 18, 62 + n2 * 14, 46 + n2 * 10]; break;
    case 8: { const rust = n2 > 0 ? n2 : 0; c = [88 + rust * 120, 84 + rust * 50, 78 + rust * 10]; const rv = (Math.floor(u * 8) % 2 === 0 && Math.abs(v * 8 % 1 - 0.5) < 0.06) ? 1 : 0; h = rv * 2 + n2; } break;
    case 9: c = [42 + n2 * 10, 32 + n2 * 8, 24 + n2 * 6]; break;
    case 10: c = [70 + n2 * 18, 76 + n2 * 18, 62 + n2 * 14]; break;
    case 11: { const pus = Math.abs(Math.sin(u * 40 + n * 5) * Math.sin(v * 40)) > 0.92 ? 1 : 0; c = [86 + n2 * 36 + pus * 70, 84 + n2 * 26 + pus * 90, 92 + n2 * 34 - pus * 30]; h += pus; } break;
    case 12: c = [196 + n2 * 20, 186 + n2 * 20, 156 + n2 * 15]; break;
    case 13: c = [255, 170, 40]; break;
    case 14: c = [30 + n2 * 10, 32 + n2 * 10, 30 + n2 * 10]; break;
    case 15: c = [90 + n2 * 20, 20, 18]; break;
  }
  if (k !== 13 && k !== 12) { const bk = Math.min(1, blood) * (k === 4 ? 1 : 0.8); c = [c[0] * (1 - bk) + 95 * bk, c[1] * (1 - bk) + 10 * bk, c[2] * (1 - bk) + 12 * bk]; }
  const dirt = Math.max(0, -n) * 0.4; c = [c[0] * (1 - dirt), c[1] * (1 - dirt), c[2] * (1 - dirt)];
  return [c[0], c[1], c[2], h];
}
function buildAtlas() {
  const S = 512, R = 128;
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const img = g.createImageData(S, S); const d = img.data;
  const H = new Float32Array(S * S);
  const e = document.createElement('canvas'); e.width = e.height = 64; const eg = e.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, 64, 64);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = (Math.floor(y / R)) * 4 + Math.floor(x / R); const u = (x % R) / R, v = (y % R) / R;
    const o = paint(k, u, v); const i = y * S + x; d[i * 4] = o[0]; d[i * 4 + 1] = o[1]; d[i * 4 + 2] = o[2]; d[i * 4 + 3] = 255; H[i] = o[3];
  }
  g.putImageData(img, 0, 0);
  const n = document.createElement('canvas'); n.width = n.height = S; const ng = n.getContext('2d'); const ni = ng.createImageData(S, S); const nd = ni.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const l = H[y * S + Math.max(0, x - 1)], r = H[y * S + Math.min(S - 1, x + 1)], u = H[Math.max(0, y - 1) * S + x], dn = H[Math.min(S - 1, y + 1) * S + x]; let nx = (l - r) * 2.5, ny = (u - dn) * 2.5; const L = Math.hypot(nx, ny, 1); const i = (y * S + x) * 4; nd[i] = (nx / L * 0.5 + 0.5) * 255; nd[i + 1] = (-ny / L * 0.5 + 0.5) * 255; nd[i + 2] = (1 / L * 0.5 + 0.5) * 255; nd[i + 3] = 255; }
  ng.putImageData(ni, 0, 0);
  // Leuchtkarte: nur Augen (Feld 13) und Mutant-Pusteln schwach
  const em = document.createElement('canvas'); em.width = em.height = 64; const emg = em.getContext('2d'); emg.fillStyle = '#000'; emg.fillRect(0, 0, 64, 64); emg.fillStyle = '#ffb040'; emg.fillRect(16, 48, 16, 16); emg.fillStyle = '#301818'; emg.fillRect(48, 32, 16, 16);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const nmap = new THREE.CanvasTexture(n);
  const emap = new THREE.CanvasTexture(em); emap.colorSpace = THREE.SRGBColorSpace; emap.magFilter = THREE.NearestFilter; emap.minFilter = THREE.NearestFilter;
  MAT_Z = new THREE.MeshStandardMaterial({ map, normalMap: nmap, emissiveMap: emap, emissive: 0xffffff, emissiveIntensity: 2.5, roughness: 0.82, metalness: 0.05 });
  MAT_Z.userData.atlas = true;
}

// ---------- Skelett ----------
const BDEF = [
  ['hips', -1, [0, 0.98, 0]], ['spine', 0, [0, 0.14, 0]], ['chest', 1, [0, 0.2, 0]], ['neck', 2, [0, 0.22, 0]], ['head', 3, [0, 0.1, 0]],
  ['shL', 2, [0.1, 0.15, 0]], ['uaL', 5, [0.1, 0, 0]], ['faL', 6, [0, -0.3, 0]], ['hdL', 7, [0, -0.27, 0]],
  ['shR', 2, [-0.1, 0.15, 0]], ['uaR', 9, [-0.1, 0, 0]], ['faR', 10, [0, -0.3, 0]], ['hdR', 11, [0, -0.27, 0]],
  ['thL', 0, [0.1, -0.05, 0]], ['knL', 13, [0, -0.44, 0]], ['ftL', 14, [0, -0.44, 0]],
  ['thR', 0, [-0.1, -0.05, 0]], ['knR', 16, [0, -0.44, 0]], ['ftR', 17, [0, -0.44, 0]],
];
const BI = {}; BDEF.forEach((b, i) => BI[b[0]] = i);
const BW = []; // Weltposition im Ruhezustand
BDEF.forEach((b, i) => { const p = new THREE.Vector3(...b[2]); if (b[1] >= 0) p.add(BW[b[1]]); BW.push(p); });
function makeBones() {
  const bones = BDEF.map(b => { const o = new THREE.Bone(); o.name = b[0]; o.position.set(...b[2]); return o; });
  BDEF.forEach((b, i) => { if (b[1] >= 0) bones[b[1]].add(bones[i]); });
  return bones;
}

// ---------- Geometrie ----------
function regionUV(g, k, inset = 0.03) {
  const uv = g.attributes.uv; const u0 = (k % 4) / 4, v0 = 1 - (Math.floor(k / 4) + 1) / 4, s = 0.25;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (inset + uv.getX(i) * (1 - inset * 2)) * s, v0 + (inset + uv.getY(i) * (1 - inset * 2)) * s);
}
// Teil: Geometrie (in Ruhepose), Knochen, Bereich, optional Mischung mit Elternknochen (entlang y)
function part(list, geo, bone, reg, opt = {}) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  regionUV(geo, reg);
  const n = geo.attributes.position.count; const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const b = BI[bone], pb = opt.blend !== undefined ? BI[opt.blend] : -1; const pos = geo.attributes.position;
  for (let i = 0; i < n; i++) {
    si[i * 4] = b; sw[i * 4] = 1;
    if (pb >= 0) {
      const y = pos.getY(i); const t = clamp((opt.y1 - y) / (opt.y1 - opt.y0), 0, 1); // 0 oben (am Gelenk)
      const w = t < 0.25 ? 0.5 + t * 2 : 1; si[i * 4 + 1] = pb; sw[i * 4] = w; sw[i * 4 + 1] = 1 - w;
    }
  }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  list.push(geo); return geo;
}
const cyl = (r1, r2, h, x, y, z, seg = 10, hs = 4) => new THREE.CylinderGeometry(r1, r2, h, seg, hs).translate(x, y, z);
const sph = (sx, sy, sz, x, y, z, w = 12, h = 9) => new THREE.SphereGeometry(1, w, h).scale(sx, sy, sz).translate(x, y, z);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d, 1, 2, 1).translate(x, y, z);

// Variante: {top, bottom, arms('skin'|reg), head extras}
function buildBody(v) {
  const L = [];
  const top = v.top, bot = v.bot, skin = v.skin ?? RG.skin, sleeve = v.sleeve ?? top, w = v.w ?? 1;
  part(L, sph(0.165 * w, 0.12, 0.12, 0, 0.96, 0), 'hips', bot);
  part(L, cyl(0.145 * w, 0.15 * w, 0.24, 0, 1.12, 0.0), 'spine', top, { blend: 'hips', y0: 1.0, y1: 1.24 });
  part(L, sph(0.2 * w, 0.19, 0.13 * w, 0, 1.36, 0.01), 'chest', top, { blend: 'spine', y0: 1.17, y1: 1.55 });
  part(L, cyl(0.048, 0.055, 0.16, 0, 1.56, 0.0, 8, 3), 'neck', skin, { blend: 'chest', y0: 1.48, y1: 1.64 });
  // Kopf
  part(L, sph(0.098, 0.12, 0.108, 0, 1.73, 0.0), 'head', skin);
  part(L, box(0.085, 0.045, 0.08, 0, 1.635, 0.04), 'head', skin);
  part(L, box(0.06, 0.012, 0.015, 0, 1.63, 0.085), 'head', RG.bone); // Zähne
  part(L, box(0.022, 0.04, 0.03, 0, 1.71, 0.1), 'head', skin); // Nase
  for (const s of [-1, 1]) part(L, sph(0.017, 0.014, 0.01, s * 0.036, 1.745, 0.096, 6, 4), 'head', RG.eye);
  part(L, box(0.1, 0.025, 0.03, 0, 1.775, 0.09), 'head', skin); // Brauen
  if (v.hair) part(L, sph(0.104, 0.07, 0.112, 0, 1.79, -0.01, 10, 6), 'head', RG.boot);
  if (v.helm) { part(L, new THREE.SphereGeometry(0.135, 14, 7, 0, TAU, 0, Math.PI / 2).scale(1, 0.85, 1.05).translate(0, 1.76, -0.005), 'head', v.helmReg ?? RG.helm); part(L, cyl(0.15, 0.15, 0.012, 0, 1.765, -0.005, 16, 1), 'head', v.helmReg ?? RG.helm); }
  if (v.mask) { part(L, sph(0.08, 0.07, 0.06, 0, 1.68, 0.07), 'head', RG.mask); part(L, cyl(0.03, 0.035, 0.06, 0, 1.64, 0.13, 10, 1).rotateX(Math.PI / 2 * 0).translate(0, 0, 0), 'head', RG.mask); for (const s of [-1, 1]) part(L, cyl(0.022, 0.022, 0.012, s * 0.036, 1.745, 0.1, 10, 1).rotateX(0), 'head', RG.armor); }
  if (v.hat) part(L, sph(0.13, 0.06, 0.13, 0, 1.79, 0, 12, 6), 'head', v.hat);
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    part(L, sph(0.07 * w, 0.07, 0.07, s * 0.19 * w, 1.46, 0), 'ua' + S, sleeve);
    part(L, cyl(0.055 * w, 0.046 * w, 0.3, s * 0.2 * w, 1.32, 0), 'ua' + S, sleeve, { blend: 'sh' + S, y0: 1.17, y1: 1.47 });
    const fa = v.torn ? skin : sleeve;
    part(L, cyl(0.045 * w, 0.034 * w, 0.28, s * 0.2 * w, 1.035, 0), 'fa' + S, fa, { blend: 'ua' + S, y0: 0.9, y1: 1.18 });
    part(L, box(0.035, 0.09, 0.07, s * 0.2 * w, 0.85, 0.0), 'hd' + S, skin);
    for (let f = 0; f < 3; f++) part(L, cyl(0.01, 0.007, 0.08, s * 0.2 * w, 0.78, -0.025 + f * 0.025, 5, 1), 'hd' + S, v.claws ? RG.bone : skin);
    part(L, cyl(0.082 * w, 0.064 * w, 0.46, s * 0.1 * w, 0.71, 0), 'th' + S, bot, { blend: 'hips', y0: 0.48, y1: 0.95 });
    part(L, cyl(0.06 * w, 0.046 * w, 0.44, s * 0.1 * w, 0.27, 0), 'kn' + S, v.boots ? RG.boot : bot, { blend: 'th' + S, y0: 0.05, y1: 0.5 });
    part(L, box(0.095, 0.075, 0.23, s * 0.1 * w, 0.035, 0.05), 'ft' + S, v.barefoot ? skin : RG.boot);
  }
  // Extras
  if (v.belt) { part(L, cyl(0.17 * w, 0.17 * w, 0.05, 0, 1.03, 0, 14, 1), 'hips', RG.boot); for (const s of [-1, 1]) part(L, box(0.07, 0.08, 0.05, s * 0.1, 1.03, 0.15), 'hips', RG.boot); }
  if (v.pack) part(L, box(0.28, 0.32, 0.14, 0, 1.3, -0.17), 'chest', RG.olive);
  if (v.coat) { part(L, box(0.36 * w, 0.4, 0.22, 0, 0.78, -0.01), 'hips', RG.lab); }
  if (v.armor) { part(L, box(0.42 * w, 0.36, 0.08, 0, 1.33, 0.13), 'chest', RG.armor); part(L, box(0.4 * w, 0.32, 0.06, 0, 1.33, -0.13), 'chest', RG.armor); for (const s of [-1, 1]) { part(L, sph(0.09, 0.06, 0.09, s * 0.21 * w, 1.5, 0), 'ua' + (s > 0 ? 'L' : 'R'), RG.armor); part(L, box(0.13, 0.2, 0.05, s * 0.1 * w, 0.72, 0.08), 'th' + (s > 0 ? 'L' : 'R'), RG.armor); } }
  if (v.spikes) for (let i = 0; i < 7; i++) part(L, new THREE.ConeGeometry(0.03, 0.16, 6).rotateX(-0.6).translate(rnd(-0.12, 0.12), 1.3 + rnd(-0.12, 0.15), -0.15), 'chest', RG.bone);
  if (v.ribs) for (let i = 0; i < 4; i++) part(L, new THREE.TorusGeometry(0.15, 0.012, 4, 12, Math.PI * 0.6).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.8).translate(0, 1.26 + i * 0.05, 0.03), 'chest', RG.bone);
  const g = mergeGeometries(L, false); g.computeBoundingSphere(); g.boundingSphere.radius = 2.2;
  return g;
}
const VARIANTS = {
  soldat: () => ({ top: RG.uni, bot: RG.uni, boots: 1, helm: Math.random() < 0.7, belt: 1, pack: Math.random() < 0.4, torn: Math.random() < 0.4 }),
  infanterie: () => ({ top: RG.olive, bot: RG.olive, boots: 1, helm: 1, belt: 1, mask: Math.random() < 0.35, torn: Math.random() < 0.3 }),
  forscher: () => ({ top: RG.lab, bot: RG.pants, sleeve: RG.lab, coat: 1, hair: 1, torn: 0 }),
  arbeiter: () => ({ top: RG.work, bot: RG.work, boots: 1, hat: Math.random() < 0.5 ? RG.helm : 0, hair: 1, torn: Math.random() < 0.5 }),
  zivilist: () => ({ top: RG.shirt, bot: RG.pants, hair: 1, torn: Math.random() < 0.6, barefoot: Math.random() < 0.3 }),
  verwundet: () => ({ top: RG.blood, bot: RG.uni, skin: RG.skin2, torn: 1, ribs: 1, hair: 0 }),
  verfallen: () => ({ top: RG.uni, bot: RG.olive, skin: RG.skin2, helm: 1, helmReg: RG.armor, torn: 1, ribs: 1, boots: 1 }),
  schwer: () => ({ top: RG.uni, bot: RG.uni, w: 1.35, boots: 1, helm: 1, belt: 1, torn: 1 }),
  gepanzert: () => ({ top: RG.uni, bot: RG.olive, armor: 1, helm: 1, helmReg: RG.armor, boots: 1, mask: 1 }),
  mutant: () => ({ top: RG.mut, bot: RG.mut, skin: RG.mut, sleeve: RG.mut, claws: 1, spikes: 1, barefoot: 1, w: 1.1 }),
  schnell: () => ({ top: RG.blood, bot: RG.pants, skin: RG.skin, torn: 1, barefoot: 1, claws: 1 }),
};
const GEO = {};
function geoFor(kind) { const arr = GEO[kind] || (GEO[kind] = []); if (arr.length < 3) { const g = buildBody(VARIANTS[kind]()); arr.push(g); return g; } return pick(arr); }

// ---------- Flussfeld (Wegfindung) ----------
const N = GRID.w * GRID.h; const dist = new Uint16Array(N).fill(65535); const queue = new Int32Array(N);
let flowCell = -1, flowT = 0;
function buildFlow(tx, tz) {
  const start = cellIdx(tx, tz); if (start < 0) return; flowCell = start;
  dist.fill(65535); let h = 0, t = 0; dist[start] = 0; queue[t++] = start;
  const W = GRID.w;
  while (h < t) {
    const c = queue[h++]; const d = dist[c] + 1; const i = c % W, j = (c / W) | 0;
    if (d > 900) continue;
    if (i > 0 && !solid[c - 1] && dist[c - 1] > d) { dist[c - 1] = d; queue[t++] = c - 1; }
    if (i < W - 1 && !solid[c + 1] && dist[c + 1] > d) { dist[c + 1] = d; queue[t++] = c + 1; }
    if (j > 0 && !solid[c - W] && dist[c - W] > d) { dist[c - W] = d; queue[t++] = c - W; }
    if (j < GRID.h - 1 && !solid[c + W] && dist[c + W] > d) { dist[c + W] = d; queue[t++] = c + W; }
  }
}
export function reachable(x, z) { if (flowCell < 0) return true; const c = cellIdx(x, z); return c >= 0 && dist[c] < 65535; }
export function invalidateFlow() { flowCell = -1; }
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function flowDir(x, z, out) {
  const c = cellIdx(x, z); if (c < 0) return false;
  const W = GRID.w; const i = c % W, j = (c / W) | 0; let best = dist[c], bi = -1;
  for (let k = 0; k < 8; k++) {
    const ii = i + NB[k][0], jj = j + NB[k][1]; if (ii < 0 || jj < 0 || ii >= W || jj >= GRID.h) continue;
    const n = jj * W + ii; if (solid[n]) continue;
    if (k >= 4 && (solid[j * W + ii] || solid[jj * W + i])) continue;
    const dv = dist[n] + (k >= 4 ? 0.4 : 0); if (dv < best) { best = dv; bi = n; }
  }
  if (bi < 0) return false;
  out.x = GRID.x0 + ((bi % W) + 0.5) * GRID.cs - x; out.z = GRID.z0 + (((bi / W) | 0) + 0.5) * GRID.cs - z;
  const l = Math.hypot(out.x, out.z); if (l < 1e-4) return false; out.x /= l; out.z /= l; return true;
}

// Freier Laufweg (Bodenhöhe, mit Körperbreite): auch niedrige Mauern, Fensterbänke und Sandsäcke blockieren.
function walkLine(x0, z0, x1, z1, r) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz); if (L < 1e-3) return true;
  const nx = -dz / L * r, nz = dx / L * r, n = Math.ceil(L / (GRID.cs * 0.5));
  for (let s = 1; s <= n; s++) {
    const t = s / n, x = x0 + dx * t, z = z0 + dz * t;
    for (const o of [0, 1, -1]) { const c = cellIdx(x + nx * o, z + nz * o); if (c < 0 || solid[c]) return false; }
  }
  return true;
}
// ---------- Zombie ----------
const TYPES = {
  normal: { kinds: ['soldat', 'infanterie', 'forscher', 'arbeiter', 'zivilist', 'verwundet', 'verfallen'], hp: 1, speedW: 1, scale: 1, dmg: 1 },
  schnell: { kinds: ['schnell'], hp: 0.7, fast: true, scale: 0.95, dmg: 1, encircle: true }, // etwas schneller als normale, nicht übertrieben
  schwer: { kinds: ['schwer'], hp: 3.2, walk: 1.25, run: 2.3, scale: 1.18, dmg: 2 },
  gepanzert: { kinds: ['gepanzert'], hp: 1.8, scale: 1.05, dmg: 1, armored: true },
  mutant: { kinds: ['mutant'], hp: 2.2, run: 4.4, scale: 1.12, dmg: 1, leap: true },
};
class Zombie {
  constructor() {
    this.bones = makeBones(); this.skel = new THREE.Skeleton(this.bones);
    this.root = new THREE.Group(); this.mesh = null; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.spheres = Array.from({ length: 9 }, () => ({ c: new THREE.Vector3(), r: 0.1, part: 'body' }));
    this.root.add(this.bones[0]);
  }
  setup(type, kind, x, z, hp, speedMode) {
    const T = TYPES[type]; this.type = type; this.T = T; this.kind = kind;
    const geo = geoFor(kind);
    this.bones.forEach((b, i) => { b.position.set(...BDEF[i][2]); b.rotation.set(0, 0, 0); b.scale.set(1, 1, 1); });
    if (!this.mesh) { this.mesh = new THREE.SkinnedMesh(geo, MAT_Z); this.mesh.frustumCulled = false; this.root.add(this.mesh); this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.scale.set(1, 1, 1); this.root.updateMatrixWorld(true); this.mesh.bind(this.skel); }
    else this.mesh.geometry = geo;
    this.mesh.castShadow = true;
    this.scale = T.scale * rnd(0.95, 1.06); this.root.scale.setScalar(this.scale);
    this.pos.set(x, groundAt(x, z), z); this.root.position.copy(this.pos); this.root.rotation.set(0, rnd(TAU), 0);
    this.hp = this.maxHp = hp * T.hp; this.alive = true; this.dead = 0; this.rise = 1; this.state = 'rise'; this.phase = rnd(TAU);
    this.crawl = false; this.legDmg = 0; this.headless = false; this.attackT = 0; this.attackCd = 0; this.hitT = 0; this.hitDir = 0; this.stun = 0; this.shock = 0; this.frost = 0;
    this.armored = !!T.armored; this.dmg = T.dmg; this.boss = null; this.weak = null;
    // Tempo je nach Runde
    const r = speedMode;
    const fk = T.fast ? 1.1 : 1; // schnelle: 10 % schneller als normale, damit sie nicht im Haufen kommen
    this.walkSpeed = (T.walk || rnd(0.75, 1.15)) * (r.slow ? 0.85 : 1) * fk;
    this.runSpeed = (T.run || rnd(3.2, 4.1)) * fk;
    this.running = T.fast ? !r.slow : T.run ? true : Math.random() < r.runChance; // schnelle: in Runde 1–5 zügiges Gehen, danach Laufen
    this.sprintRun = type === 'schnell';
    this.armsUp = Math.random() < 0.65; this.limp = Math.random() < 0.3 ? rnd(0.3, 0.7) : 0;
    this.groanT = rnd(2, 8); this.circle = rnd(-1, 1); this.speedK = 0; this.leapCd = rnd(3, 6); this.leap = 0;
    this.lodSkip = 0; this.stuck = 0; this.lastPos = this.pos.clone();
    G.scene.add(this.root);
    dustBurst(this.pos, 10, 0.8); G.sfx && G.sfx('zrise', this.pos, 0.6);
    return this;
  }
  aimPoint(out) { const s = this.spheres[this.headless ? 1 : 0]; return out.copy(s.c); }
}
function updateSpheres(z) {
  if (z.mix) return mixSpheres(z);
  const B = z.bones; const S = z.spheres; z.root.updateMatrixWorld(true);
  const set = (i, b, x, y, zz, r, part) => { S[i].c.set(x, y, zz).applyMatrix4(B[BI[b]].matrixWorld); S[i].r = r * z.scale; S[i].part = part; };
  set(0, 'head', 0, 0.09, 0.02, 0.125, 'head');
  set(1, 'chest', 0, 0.04, 0.01, 0.21, 'body');
  set(2, 'spine', 0, 0.0, 0, 0.17, 'body');
  set(3, 'hips', 0, -0.02, 0, 0.17, 'body');
  set(4, 'thL', 0, -0.22, 0, 0.1, 'leg'); set(5, 'thR', 0, -0.22, 0, 0.1, 'leg');
  set(6, 'knL', 0, -0.22, 0, 0.08, 'leg'); set(7, 'knR', 0, -0.22, 0, 0.08, 'leg');
  if (z.weak) set(8, z.weak.bone, ...z.weak.off, z.weak.r, 'weak'); else S[8].r = 0;
  if (z.headless) S[0].r = 0;
}

// ---------- Mixamo-Zombie (Yakuzombie mit echten Animationen) ----------
const MIX = { ready: false, chars: [], C: {} };
const MB = { hips: 'Hips', spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head', shL: 'LeftShoulder', uaL: 'LeftArm', faL: 'LeftForeArm', hdL: 'LeftHand', shR: 'RightShoulder', uaR: 'RightArm', faR: 'RightForeArm', hdR: 'RightHand', thL: 'LeftUpLeg', knL: 'LeftLeg', ftL: 'LeftFoot', thR: 'RightUpLeg', knR: 'RightLeg', ftR: 'RightFoot', spine1: 'Spine1', top: 'HeadTop_End' };
const CLIPSPD = { walk: 0.342, run: 3.095, sprint: 3.329, crawl: 0.433 };
function zb(z, n) { return z.mix ? z.mixB[n] : z.bones[BI[n]]; }
function initMix() {
  for (const cn of ['yaku', 'zgirl', 'parasite', 'mutant']) {
    const s = MODELS[cn]; if (!s || !s.userData.anims || !s.userData.anims.length) continue;
    const C = { clips: {} };
    for (const c of s.userData.anims) {
      // nur Drehungen + Hüfthöhe; Skalierung/Position der übrigen Knochen weg (Kopf/Bein abtrennen bleibt sichtbar)
      c.tracks = c.tracks.filter(t => t.name.endsWith('.quaternion') || (t.name.endsWith('.position') && /Hips\.position$/.test(t.name)));
      C.clips[c.name] = c;
    }
    if (!C.clips.walk || !C.clips.idle) continue;
    s.traverse(o => { if (o.isMesh) { const m = o.material; const nm = new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.6 }); if (nm.map) nm.map.anisotropy = 4; o.material = nm; } });
    s.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(s); const h = bb.max.y - bb.min.y;
    C.k = ({ zgirl: 1.68, mutant: 1.95 }[cn] || 1.78) / (h > 0.5 ? h : 1.8); C.y0 = -bb.min.y * C.k; C.src = s; C.bulk = cn === 'mutant' ? 1.35 : 1;
    MIX.C[cn] = C; if (cn !== 'mutant') MIX.chars.push(cn);
  }
  MIX.ready = MIX.chars.length > 0;
  // nur Spuren für Knochen, die die Figur hat (Mutant hat weniger)
  for (const C of Object.values(MIX.C)) { const names = new Set(); C.src.traverse(o => names.add(o.name)); for (const c of Object.values(C.clips)) c.tracks = c.tracks.filter(t => names.has(t.name.split('.')[0])); }
}
const boneBy = (root, n) => { let f = null; root.traverse(o => { if (!f && o.isBone && (o.name === 'mixamorig' + n || o.name === 'mixamorig:' + n || o.name.endsWith(n) && o.name.length - n.length <= 10 && /mixamo/.test(o.name))) f = o; }); return f; };
class MZombie extends Zombie {
  constructor(cn) {
    super(); this.root.remove(this.bones[0]); const C = MIX.C[cn]; this.cn = cn; this.C = C;
    this.mix = true; this.model = skClone(C.src); this.model.scale.multiplyScalar(C.k); this.model.position.y = C.y0; this.root.add(this.model);
    const meshes = []; this.model.traverse(o => { if (o.isMesh) { o.frustumCulled = false; meshes.push(o); } });
    this.mesh = { set castShadow(v) { for (const m of meshes) m.castShadow = v; }, geometry: null };
    this.mixB = {}; for (const [k, n] of Object.entries(MB)) this.mixB[k] = boneBy(this.model, n);
    this.mixer = new THREE.AnimationMixer(this.model); this.acts = {};
    for (const [n, c] of Object.entries(C.clips)) { const a = this.mixer.clipAction(c); this.acts[n] = a; }
    for (const n of ['attack', 'bite', 'bite2', 'neckbite', 'death', 'dying', 'scream']) if (this.acts[n]) { this.acts[n].setLoop(THREE.LoopOnce, 1); this.acts[n].clampWhenFinished = true; }
  }
  setup(...a) {
    super.setup(...a);
    for (const b of Object.values(this.mixB)) if (b) b.scale.set(1, 1, 1);
    this.mixer.stopAllAction(); this.cur = null; this.mixAtk = false; this.mixDead = false;
    this.untint(); this.follow = null; this.play('idle', 0); this.mixer.setTime(Math.random() * 3); this.model.position.y = this.C.y0; this.screamP = false; this.screamT = 0; // kein Schrei nach dem Aufstehen: sofort los
    return this;
  }
  tint(col) {
    // eigene Materialien je Boss: Farbstich + Glühen
    if (!this.tinted) { this.tinted = []; this.model.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); this.tinted.push(o.material); } }); }
    for (const m of this.tinted) { m.color.set(col).lerp(new THREE.Color(1, 1, 1), 0.8); m.emissive.set(col); m.emissiveIntensity = 0.04; }
  }
  untint() { if (this.tinted) for (const m of this.tinted) { m.color.set(1, 1, 1); m.emissiveIntensity = 0; } }
  play(n, fade = 0.25, ts = 1) {
    const a = this.acts[n]; if (!a) return; a.timeScale = ts;
    if (this.cur === a) return;
    a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (this.cur && fade > 0) this.cur.crossFadeTo(a, fade, false); else if (this.cur) this.cur.stop();
    this.cur = a; this.curN = n;
  }
}
function animMix(z, dt) {
  const ms = z.moveSpeed || 0;
  if (z.state === 'dead') {
    if (!z.mixDead) { z.mixDead = true; if (z.crawl) { z.cur && (z.cur.timeScale = 0); } else z.play(z.deathDir > 0 ? 'dying' : 'death', 0.15, z.blast ? 1.6 : 1.2); }
    if (z.blast && !z.crawl) z.model.position.y = z.C.y0 + Math.sin(clamp(z.dead / 0.75, 0, 1) * Math.PI) * 0.8;
  } else if (z.boss && (z.boss.wind > 0 || z.boss.charge > 0)) {
    z.play('scream', 0.15, 1.6);
  } else if (z.attackT > 0) {
    if (!z.mixAtk) { z.mixAtk = true; const n = z.crawl ? 'crawl' : pick(['attack', 'bite2', 'attack']); const c = z.C.clips[n]; z.play(n, 0.12, c ? c.duration / z.attackDur : 1); if (z.crawl) z.cur.timeScale = 2; }
  } else if (z.screamT > 0 || (z.screamP && z.rise <= 0 && !z.crawl)) {
    // Schrei nach dem Aufstehen (manche Zombies)
    if (z.screamP) { z.screamP = false; z.screamT = z.C.clips.scream.duration / 1.3; z.stun = z.screamT; z.play('scream', 0.2, 1.3); G.sfx && G.sfx('zscream', z.pos, 0.7); }
    z.screamT -= dt;
  } else {
    z.mixAtk = false;
    if (z.crawl) z.play('crawl', 0.3, clamp(ms / CLIPSPD.crawl, 0.5, 1.8));
    else if (ms < 0.12) z.play('idle', 0.35, 1);
    else if (ms > 1.4 || (z.running && ms > 1)) { const rn = z.type === 'schnell' && z.acts.sprint ? 'sprint' : 'run'; z.play(rn, 0.25, clamp(ms / CLIPSPD[rn], 0.7, 1.45)); }
    else z.play('walk', 0.3, clamp(Math.sqrt(ms / CLIPSPD.walk), 0.7, 1.9));
  }
  z.mixer.update(dt);
  if (z.follow) { z.root.updateMatrixWorld(true); for (const f of z.follow) { if (!f.b) continue; f.b.getWorldPosition(_wa); z.root.worldToLocal(_wa); f.m.position.copy(_wa).add(f.off); } }
  // Treffer-Zucken und Schock zusätzlich auf die Animation
  const B = z.mixB;
  if (z.hitT > 0 && B.chest && z.state !== 'dead') { const k = z.hitT / 0.25; B.chest.rotateX(-k * 0.3); B.head && B.head.rotateX(-k * 0.25); }
  if ((z.shock > 0 || z.shockDeath > 0) && B.chest) { const s = Math.max(z.shock, z.shockDeath || 0); for (const n of ['uaL', 'uaR', 'faL', 'faR', 'head', 'chest']) { const o = B[n]; if (o) { o.rotateX(rnd(-0.25, 0.25) * s); o.rotateZ(rnd(-0.25, 0.25) * s); } } }
}
const _wa = new THREE.Vector3(), _wb = new THREE.Vector3();
function mixSpheres(z) {
  const B = z.mixB, S = z.spheres, s = z.scale; z.root.updateMatrixWorld(true);
  const bk = z.C.bulk || 1;
  const at = (i, a, b, r, part) => { B[a].getWorldPosition(_wa); if (b && B[b]) { B[b].getWorldPosition(_wb); _wa.lerp(_wb, 0.5); } S[i].c.copy(_wa); S[i].r = r * s * (part === 'head' ? 1 : bk); S[i].part = part; };
  at(0, 'head', 'top', 0.13, 'head'); at(1, 'chest', null, 0.2, 'body'); at(2, 'spine1', null, 0.17, 'body'); at(3, 'hips', null, 0.17, 'body');
  at(4, 'thL', 'knL', 0.1, 'leg'); at(5, 'thR', 'knR', 0.1, 'leg'); at(6, 'knL', 'ftL', 0.08, 'leg'); at(7, 'knR', 'ftR', 0.08, 'leg');
  S[8].r = 0;
  if (z.weak) { const w = z.weak; const bn = B[w.bone] || B.chest; bn.getWorldPosition(_wa); _wb.set(w.off[0], w.off[1], w.off[2] * bk).multiplyScalar(s).applyAxisAngle(_up, z.root.rotation.y); S[8].c.copy(_wa).add(_wb); S[8].r = w.r * s; S[8].part = 'weak'; }
  if (z.headless) S[0].r = 0;
}
const _up = new THREE.Vector3(0, 1, 0);

// ---------- Strahltest ----------
const _oc = new THREE.Vector3();
export function raycastZombies(o, d, maxD) {
  const out = [];
  for (const z of ZB.list) {
    if (!z.alive || z.rise > 0.85) continue;
    const s1 = z.spheres[1]; _oc.subVectors(s1.c, o); const tc = _oc.dot(d); if (tc < -2 || tc > maxD + 2.5 * z.scale) continue;
    const perp2 = _oc.lengthSq() - tc * tc; if (perp2 > (1.6 * z.scale) ** 2) continue;
    let best = null;
    for (const s of z.spheres) {
      if (s.r <= 0) continue; _oc.subVectors(s.c, o); const t = _oc.dot(d); const p2 = _oc.lengthSq() - t * t; const r2 = s.r * s.r; if (p2 > r2) continue;
      const th = t - Math.sqrt(r2 - p2); if (th < 0 || th > maxD) continue;
      // Kopf / Schwachpunkt bevorzugen, wenn fast gleich weit
      const pri = s.part === 'weak' ? -0.15 : s.part === 'head' ? -0.05 : 0;
      if (!best || th + pri < best.t + best.pri) best = { z, part: s.part, t: th, pri, p: o.clone().addScaledVector(d, th) };
    }
    if (best) out.push(best);
  }
  out.sort((a, b) => a.t - b.t); return out;
}

// ---------- Schaden ----------
export function damageZombie(z, dmg, info) {
  if (!z.alive) return null;
  let mul = 1;
  if (z.boss) mul = info.part === 'weak' ? 3 : (z.boss.armorMul ?? 0.5);
  else if (z.armored && info.part !== 'head' && !info.explo) mul = 0.35;
  if (GAME.instaKill && !z.boss) mul = 999;
  const dd = dmg * mul; z.hp -= dd; z.hitT = 0.25; z.hitDir = info.dir ? Math.atan2(info.dir.x, info.dir.z) : 0;
  if (info.shock) z.shock = 1.2;
  if (info.frost) { z.frost = Math.max(z.frost || 0, info.frost); }
  if (info.part === 'leg') z.legDmg += dd;
  const bc = z.type === 'mutant' || z.boss?.kind === 'brut' ? [0.3, 0.35, 0.05] : [0.42, 0.02, 0.03];
  if (info.point) { if (z.armored && info.part !== 'head' && !z.boss) sparks(info.point, 6, [1, 0.8, 0.5], 3); else bloodHit(info.point, info.dir || tmpV.set(0, 0, 1), info.part === 'head' ? 1.5 : 1, bc); }
  if (z.boss && info.part === 'weak') { z.boss.weakFlash = 0.15; sparks(info.point, 10, [1, 0.5, 0.2], 4); }
  G.sfx && G.sfx(z.armored && info.part !== 'head' && !z.boss ? 'hitmetal' : 'zhit', z.pos, 0.5);
  G.hitmarker && G.hitmarker(info.part === 'head' || info.part === 'weak');
  if (z.hp <= 0) { killZombie(z, info); return { killed: true }; }
  // Beine zerschossen -> Kriecher
  if (!z.boss && !z.crawl && z.type !== 'schwer' && z.legDmg > z.maxHp * 0.45 && Math.random() < 0.5) { z.crawl = true; const s = Math.random() < 0.5 ? 'L' : 'R'; zb(z, 'kn' + s).scale.setScalar(0.001); bloodPool(z.pos.x, z.pos.z, 0.8); }
  if (!z.boss && dd > z.maxHp * 0.3) z.stun = 0.35;
  return { killed: false };
}
function killZombie(z, info) {
  z.alive = false; z.dead = 0; z.state = 'dead'; ZB.alive--;
  z.deathDir = Math.random() < 0.5 ? 1 : -1; if (info.dir) { const f = Math.sin(z.root.rotation.y) * info.dir.x + Math.cos(z.root.rotation.y) * info.dir.z; z.deathDir = f > 0 ? 1 : -1; }
  if (info.part === 'head' && !z.boss && !info.explo) { z.headless = true; zb(z, 'head').scale.setScalar(0.001); z.gush = 1.2; bloodHit(z.spheres[0].c, tmpV.set(0, 1, 0), 2.5); G.sfx && G.sfx('headpop', z.pos, 0.8); }
  if (info.explo && !z.boss) { z.deathDir = -1; z.blast = 1; }
  if (info.shock) { z.shockDeath = 1.0; }
  G.sfx && G.sfx(z.boss ? 'bossdie' : 'zdie', z.pos, z.boss ? 1 : 0.7);
  bloodPool(z.pos.x, z.pos.z, z.boss ? 3 : rnd(0.8, 1.3));
  GAME.onDeath(z, info);
  if (z.boss) ZB.bosses = ZB.bosses.filter(b => b !== z);
}
export function killAll(byNuke) { for (const z of [...ZB.list]) if (z.alive && !z.boss) { killZombie(z, { explo: true, weapon: 'nuke', nuke: byNuke }); explosionLite(z); } }
function explosionLite(z) { FX.add.emit({ x: z.pos.x, y: z.pos.y + 1, z: z.pos.z, life: 0.6, s0: 1.5, s1: 2.5, r: 1, g: 0.6, b: 0.2 }); }

// ---------- Erzeugen ----------
export function spawnZombie(type, sp, hp, speedMode) {
  const useMix = (MIX.ready && (type === 'normal' || type === 'schnell')) || (type === 'mutant' && MIX.C.mutant);
  const cn = !useMix ? null : type === 'mutant' ? 'mutant' : pick(MIX.chars); // Männer und Frauen gemischt
  let z = useMix ? (ZB.mpool[cn].pop() || new MZombie(cn)) : (ZB.pool.pop() || new Zombie());
  const kind = pick(TYPES[type].kinds);
  z.setup(type, kind, sp.x + rnd(-0.8, 0.8), sp.z + rnd(-0.8, 0.8), hp, speedMode);
  ZB.list.push(z); ZB.alive++;
  return z;
}
function recycle(z) { G.scene.remove(z.root); if (z.extra) { z.extra.forEach(e => e.parent && e.parent.remove(e)); z.extra = null; } z.weak = null; z.boss = null; const i = ZB.list.indexOf(z); if (i >= 0) ZB.list.splice(i, 1); if (z.bossMesh) { G.scene.remove(z.bossMesh); } (z.mix ? ZB.mpool[z.cn] : ZB.pool).push(z); }
export function clearZombies() { for (const z of [...ZB.list]) recycle(z); ZB.alive = 0; ZB.bosses = []; acids.length = 0; }

// ---------- Bosse ----------
const BOSSDEF = {
  koloss: { name: 'Der Koloss', scale: 2.35, mscale: 1.45, hpMul: 1, speed: 2.1, armorMul: 0.3, kind: 'gepanzert', weak: { bone: 'chest', off: [0, 0.02, 0.17], r: 0.11 }, col: 0xff6a20 },
  brut: { name: 'Die Brutmutter', scale: 2.0, mscale: 1.3, hpMul: 0.9, speed: 3.0, armorMul: 0.45, kind: 'mutant', weak: { bone: 'chest', off: [0, 0.06, -0.2], r: 0.13 }, col: 0x9aff40 },
  waechter: { name: 'Der Wächter', scale: 2.6, mscale: 1.5, hpMul: 1.15, speed: 2.4, armorMul: 0.4, kind: 'verfallen', weak: { bone: 'head', off: [0, 0.2, 0], r: 0.11 }, col: 0x50c8ff },
};
export function spawnBoss(kind, sp, hp) {
  const D = BOSSDEF[kind];
  const mz = !!MIX.C.mutant; // Boss = Mutant-Figur
  const z = mz ? (ZB.mpool.mutant.pop() || new MZombie('mutant')) : (ZB.pool.pop() || new Zombie());
  z.setup(kind === 'brut' ? 'mutant' : 'gepanzert', D.kind, sp.x, sp.z, 1, { runChance: 0 });
  if (mz) z.tint(D.col);
  z.T = { ...z.T, dmg: 2 }; z.dmg = 2;
  z.scale = z.mix ? D.mscale : D.scale; z.root.scale.setScalar(z.scale); z.hp = z.maxHp = hp * D.hpMul;
  z.boss = { kind, name: D.name, armorMul: D.armorMul, atkT: 4, special: 6, weakFlash: 0, col: D.col }; z.weak = D.weak;
  z.walkSpeed = D.speed; z.running = false; z.armsUp = kind !== 'waechter'; z.rise = 1; z.armored = true;
  // Anbauten an Knochen
  const ex = []; z.follow = []; const B = (n) => z.mix ? { add: m => { z.root.add(m); z.follow.push({ m, b: zb(z, n), off: m.position.clone() }); } } : z.bones[BI[n]];
  const glow = new THREE.MeshStandardMaterial({ color: D.col, emissive: D.col, emissiveIntensity: 4, roughness: 0.3 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3632, metalness: 0.9, roughness: 0.45, map: G.metalTex || null });
  if (kind === 'koloss') {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), glow); core.position.set(0, 0.02, 0.16); B('chest').add(core); ex.push(core);
    const cage = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 8, 20), metal); cage.position.set(0, 0.02, 0.17); B('chest').add(cage); ex.push(cage);
    for (const s of ['L', 'R']) { const pad = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8, 0, TAU, 0, Math.PI / 2), metal); pad.position.set(s === 'L' ? 0.05 : -0.05, 0.03, 0); B('ua' + s).add(pad); ex.push(pad); const fist = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.13), metal); fist.position.set(0, -0.06, 0); B('hd' + s).add(fist); ex.push(fist); }
    for (let i = 0; i < 2; i++) { const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8), metal); pipe.position.set(i ? 0.09 : -0.09, 0.15, -0.16); pipe.rotation.x = 0.3; B('chest').add(pipe); ex.push(pipe); }
    z.boss.light = { p: new THREE.Vector3(), color: new THREE.Color(D.col), int: 6, dist: 9, flick: 0.1, ph: 0, always: true, prio: 900 };
  } else if (kind === 'brut') {
    for (let i = 0; i < 3; i++) { const sac = new THREE.Mesh(new THREE.SphereGeometry(0.11 - i * 0.015, 14, 10), new THREE.MeshStandardMaterial({ color: 0x5a8a20, emissive: 0x7aff30, emissiveIntensity: 1.6, roughness: 0.25, transparent: true, opacity: 0.92 })); sac.position.set((i - 1) * 0.11, 0.06 + (i % 2) * 0.06, -0.18); B('chest').add(sac); ex.push(sac); }
    z.limp = 0.2;
    z.boss.light = { p: new THREE.Vector3(), color: new THREE.Color(D.col), int: 4, dist: 8, flick: 0.2, ph: 0, always: true, prio: 900 };
  } else {
    const coil = new THREE.Group(); for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.07 - i * 0.012, 0.012, 8, 16), new THREE.MeshStandardMaterial({ color: 0xc2673a, metalness: 1, roughness: 0.3 })); r.rotation.x = Math.PI / 2; r.position.y = 0.12 + i * 0.035; coil.add(r); }
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), glow); orb.position.y = 0.27; coil.add(orb); B('head').add(coil); ex.push(coil);
    for (const s of ['L', 'R']) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.008, 0.5, 6), metal); rod.position.set(s === 'L' ? 0.05 : -0.05, 0.25, -0.1); rod.rotation.z = s === 'L' ? -0.3 : 0.3; B('chest').add(rod); ex.push(rod); }
    z.boss.light = { p: new THREE.Vector3(), color: new THREE.Color(D.col), int: 7, dist: 11, flick: 0.4, ph: 0, always: true, prio: 900 };
    z.boss.arc = 0;
  }
  ex.forEach(m => { m.castShadow = true; });
  z.extra = ex; ZB.bosses.push(z); ZB.list.push(z); ZB.alive++;
  G.lamps && G.lamps.push(z.boss.light);
  G.sfx && G.sfx('bossroar', z.pos, 1);
  return z;
}

// ---------- Säure der Brutmutter ----------
const acids = [];
let acidMesh;
function spitAcid(z) {
  if (!acidMesh) acidMesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), new THREE.MeshStandardMaterial({ color: 0x8aff30, emissive: 0x6aff20, emissiveIntensity: 2 }));
  const m = acidMesh.clone(); const p = z.spheres[0].c.clone(); m.position.copy(p); G.scene.add(m);
  const tgt = P.pos.clone(); tgt.y += 0.8; const d = tgt.clone().sub(p); const T = Math.max(0.6, d.length() / 14);
  acids.push({ m, v: new THREE.Vector3(d.x / T, d.y / T + 4.9 * T, d.z / T), t: 0 });
  G.sfx && G.sfx('spit', p, 0.9);
}
function updateAcid(dt) {
  for (let i = acids.length - 1; i >= 0; i--) {
    const a = acids[i]; a.t += dt; a.v.y -= 9.8 * dt; a.m.position.addScaledVector(a.v, dt);
    FX.glow.emit({ x: a.m.position.x, y: a.m.position.y, z: a.m.position.z, life: 0.4, s0: 0.3, s1: 0.1, r: 0.4, g: 1, b: 0.2 });
    const g = groundAt(a.m.position.x, a.m.position.z);
    const dp = Math.hypot(a.m.position.x - P.pos.x, a.m.position.y - (P.pos.y + 1), a.m.position.z - P.pos.z);
    if (dp < 0.8 || a.m.position.y < g || a.t > 4) {
      for (let k = 0; k < 14; k++) FX.blood.emit({ x: a.m.position.x, y: Math.max(g, a.m.position.y), z: a.m.position.z, vx: rnd(-3, 3), vy: rnd(1, 4), vz: rnd(-3, 3), life: 0.6, s0: 0.15, s1: 0.05, r: 0.4, g: 0.9, b: 0.1, grav: 10 });
      if (Math.hypot(a.m.position.x - P.pos.x, a.m.position.z - P.pos.z) < 2) GAME.damagePlayer(1, 'acid');
      G.sfx && G.sfx('splat', a.m.position, 0.7);
      G.scene.remove(a.m); acids.splice(i, 1);
    }
  }
}

// ---------- Animation ----------
const e = (b, x, y, z) => b.rotation.set(x, y, z);
function animate(z, dt) {
  if (z.mix) return animMix(z, dt);
  const B = z.bones, b = n => B[BI[n]];
  const t = (z.phase += dt * (z.moveSpeed || 0) * (z.crawl ? 2.2 : z.running ? 2.6 : 3.6) / Math.max(0.6, z.scale));
  const s = Math.sin(t), c = Math.cos(t);
  const hip = b('hips');
  hip.position.set(0, 0.98, 0); hip.rotation.set(0, 0, 0);
  if (z.state === 'dead') return animDead(z, dt);
  const run = z.running && !z.crawl, amp = run ? 0.75 : 0.45;
  if (z.crawl) {
    hip.position.y = 0.28; hip.rotation.x = 1.45;
    e(b('spine'), -0.15, s * 0.1, 0); e(b('chest'), -0.15, 0, s * 0.05); e(b('neck'), -0.9, 0, 0); e(b('head'), -0.3, 0, 0);
    e(b('uaL'), -1.6 + s * 0.7, 0, 0.3); e(b('faL'), -0.3 - Math.max(0, c) * 0.8, 0, 0); e(b('uaR'), -1.6 - s * 0.7, 0, -0.3); e(b('faR'), -0.3 - Math.max(0, -c) * 0.8, 0, 0);
    e(b('thL'), -0.1 + s * 0.15, 0, 0.1); e(b('knL'), 0.3, 0, 0); e(b('thR'), -0.1 - s * 0.15, 0, -0.1); e(b('knR'), 0.4, 0, 0); e(b('ftL'), 0.6, 0, 0); e(b('ftR'), 0.6, 0, 0);
  } else {
    const limp = z.limp;
    hip.position.y = 0.98 - Math.abs(c) * (run ? 0.06 : 0.035) - (run ? 0.04 : 0) - limp * 0.03 * Math.max(0, s);
    hip.rotation.set(0, s * 0.12, c * 0.06 + limp * 0.08);
    const lean = run ? 0.42 : 0.22;
    e(b('spine'), lean * 0.6 + Math.sin(t * 2) * 0.03, -s * 0.15, 0); e(b('chest'), lean * 0.4, -s * 0.1, c * 0.04);
    e(b('neck'), -0.1, Math.sin(G.t * 0.7 + z.phase * 0.1) * 0.2, 0); e(b('head'), -0.2 + Math.sin(G.t * 1.3 + z.phase) * 0.1, 0, Math.sin(G.t * 0.9) * 0.15 + 0.1);
    e(b('thL'), -s * amp * (1 - limp * 0.5), 0, 0.02); e(b('knL'), Math.max(0, c) * amp * 1.3 + 0.1, 0, 0); e(b('ftL'), Math.max(0, -c) * 0.3, 0, 0);
    e(b('thR'), s * amp, 0, -0.02); e(b('knR'), Math.max(0, -c) * amp * 1.3 + 0.1, 0, 0); e(b('ftR'), Math.max(0, c) * 0.3, 0, 0);
    if (z.armsUp && !run) { e(b('uaL'), -1.35 + s * 0.12, 0.05, 0.15); e(b('faL'), -0.25 + c * 0.1, 0, 0); e(b('uaR'), -1.3 - s * 0.12, -0.05, -0.15); e(b('faR'), -0.3 - c * 0.1, 0, 0); }
    else { e(b('uaL'), s * 0.6 * (run ? 1.3 : 0.6) - (run ? 0.2 : 0), 0, 0.12); e(b('faL'), -0.3 - (run ? 0.9 : 0.2), 0, 0); e(b('uaR'), -s * 0.6 * (run ? 1.3 : 0.6) - (run ? 0.2 : 0), 0, -0.12); e(b('faR'), -0.3 - (run ? 0.9 : 0.2), 0, 0); }
    if (z.moveSpeed < 0.1) { e(b('thL'), 0, 0, 0.04); e(b('thR'), 0, 0, -0.04); e(b('knL'), 0.1, 0, 0); e(b('knR'), 0.15, 0, 0); hip.position.y = 0.96 + Math.sin(G.t * 1.5 + z.phase) * 0.01; }
  }
  e(b('hdL'), 0, 0, 0); e(b('hdR'), 0, 0, 0);
  // Angriff
  if (z.attackT > 0) {
    const k = 1 - z.attackT / z.attackDur; const sw = k < 0.45 ? smooth(k / 0.45) : 1 - smooth((k - 0.45) / 0.55);
    const ch = b('chest'); ch.rotation.x += sw * 0.25; ch.rotation.y += (k < 0.45 ? -0.4 : 0.5) * sw;
    if (z.crawl) { b('uaR').rotation.x = -2.2 + sw * 0.6; }
    else { b('uaR').rotation.set(-1.8 - sw * 0.9 + (k > 0.45 ? 1.6 * smooth((k - 0.45) / 0.3) : 0), 0, -0.3); b('faR').rotation.x = -0.9 + sw * 0.5; b('uaL').rotation.set(-1.4 - sw * 0.5, 0, 0.3); b('neck').rotation.x += sw * 0.4; b('head').rotation.x += sw * 0.3; }
  }
  // Trefferreaktion
  if (z.hitT > 0) { const k = z.hitT / 0.25; const ch = b('chest'); ch.rotation.x -= k * 0.35; ch.rotation.y += Math.sin(z.hitDir - z.root.rotation.y) * k * 0.4; b('head').rotation.x -= k * 0.3; }
  if (z.shock > 0) { for (const n of ['uaL', 'uaR', 'faL', 'faR', 'head', 'chest']) { const o = b(n).rotation; o.x += rnd(-0.25, 0.25) * z.shock; o.z += rnd(-0.25, 0.25) * z.shock; } }
  // Aufstehen aus dem Boden
  if (z.rise > 0) { const k = 1 - z.rise; hip.position.y -= (1 - smooth(k)) * 1.7; b('uaL').rotation.set(-2.8 + k * 1.4, 0, 0.3); b('uaR').rotation.set(-2.6 + k * 1.3, 0, -0.3); b('spine').rotation.x = 0.5 * (1 - k); }
  // Boss-Spezialposen
  if (z.boss && z.boss.wind > 0) { const k = z.boss.wind; b('uaL').rotation.set(-2.9 * k, 0, 0.4); b('uaR').rotation.set(-2.9 * k, 0, -0.4); b('spine').rotation.x -= 0.3 * k; }
}
function animDead(z, dt) {
  const B = z.bones, b = n => B[BI[n]];
  const k = smooth(clamp(z.dead / 0.75, 0, 1)); const dirS = z.deathDir;
  const hip = b('hips');
  if (z.crawl) { hip.position.y = 0.2; hip.rotation.x = 1.5; return; }
  hip.position.y = lerp(0.98, 0.2, k) + (z.blast ? Math.sin(k * Math.PI) * 0.8 : 0);
  hip.rotation.set(-dirS * 1.45 * k, 0, 0.2 * k);
  e(b('spine'), -dirS * 0.2 * k, 0, 0); e(b('chest'), -dirS * 0.15 * k, 0.2 * k, 0); e(b('neck'), -dirS * 0.4 * k, 0.5 * k, 0); e(b('head'), 0, 0.3 * k, 0);
  e(b('uaL'), -dirS * (0.6 + 1.6 * k) * (dirS < 0 ? 1 : 0.4), 0, 0.3 + 0.9 * k); e(b('uaR'), -dirS * (0.2 + 1.4 * k) * 0.6, 0, -0.3 - 0.8 * k);
  e(b('faL'), -0.4 * k, 0, 0); e(b('faR'), -0.6 * k, 0, 0);
  const knee = Math.sin(clamp(z.dead / 0.4, 0, 1) * Math.PI) * 1.1;
  e(b('thL'), -0.4 * knee + dirS * 0.2 * k, 0, 0.15 * k); e(b('knL'), knee + 0.2 * k, 0, 0); e(b('thR'), -0.2 * knee, 0, -0.1 * k); e(b('knR'), knee * 0.8, 0, 0);
  if (z.shockDeath > 0) { for (const n of ['uaL', 'uaR', 'head', 'chest', 'thL', 'thR']) { const o = b(n).rotation; o.x += rnd(-0.3, 0.3) * z.shockDeath; o.z += rnd(-0.3, 0.3) * z.shockDeath; } }
}

// ---------- KI & Bewegung ----------
const fd = { x: 0, z: 0 }, toP = new THREE.Vector3(), los = new THREE.Vector3(), eyeP = new THREE.Vector3();
let groanGlobal = 0;
export function updateZombies(dt) {
  if (!MAT_Z) return;
  const pp = P.pos;
  // Flussfeld aktualisieren
  flowT -= dt; const pc = cellIdx(pp.x, pp.z);
  if (pc >= 0 && !solid[pc] && (pc !== flowCell && flowT <= 0)) { buildFlow(pp.x, pp.z); flowT = 0.35; }
  groanGlobal -= dt;
  const camP = G.camera.position; let shadowN = 0; const shadowMax = Q().shadow ? 8 : 0;
  // nach Entfernung sortieren für Schatten
  const L = ZB.list;
  for (const z of L) z.dCam = z.pos.distanceToSquared(camP);
  for (let i = 0; i < L.length; i++) {
    const z = L[i];
    if (z.state === 'dead') {
      z.dead += dt; if (z.gush > 0) { z.gush -= dt; const nb = zb(z, 'neck'); nb.getWorldPosition(tmpV); for (let k = 0; k < 2; k++) FX.blood.emit({ x: tmpV.x, y: tmpV.y, z: tmpV.z, vx: rnd(-0.5, 0.5), vy: rnd(1.5, 3), vz: rnd(-0.5, 0.5), life: 0.6, s0: 0.06, s1: 0.03, r: 0.45, g: 0.02, b: 0.03, grav: 9 }); }
      if (z.shockDeath > 0) { z.shockDeath -= dt; if (Math.random() < 0.3) { z.spheres[1].c && sparks(z.spheres[1].c, 3, [0.6, 0.85, 1], 2); } }
      animate(z, dt);
      if (z.dead > (z.boss ? 8 : 5)) { z.root.position.y -= dt * 0.4; if (z.dead > (z.boss ? 11 : 7.5)) { recycle(z); i--; } }
      continue;
    }
    // Schatten nur für nahe
    z.mesh.castShadow = shadowN++ < shadowMax && z.dCam < 900;
    // LOD: ferne seltener animieren
    const far = z.dCam > 40 * 40; z.lodSkip = far ? (z.lodSkip + 1) % 2 : 0;
    if (z.rise > 0) { z.rise -= dt / (z.boss ? 2.5 : 1.5); if (Math.random() < 0.3) dustBurst(z.pos, 1, z.boss ? 2 : 0.6); if (z.rise < 0) z.rise = 0; z.moveSpeed = 0; animate(z, dt); z.root.position.copy(z.pos); if (z.mix) { z.root.position.y -= (1 - smooth(1 - z.rise)) * 1.7 * z.scale; updateSpheres(z); } continue; }
    z.hitT = Math.max(0, z.hitT - dt); z.shock = Math.max(0, z.shock - dt); z.attackCd -= dt;
    if (z.frost > 0) { z.frost -= dt; if (Math.random() < 0.15 && z.spheres[1].c) glowPuff(z.spheres[1].c, [0.6, 0.85, 1], 0.5 * z.scale, 0.5); }
    if (z.stun > 0) z.stun -= dt;
    toP.set(pp.x - z.pos.x, 0, pp.z - z.pos.z); const dP = toP.length(); toP.divideScalar(dP || 1);
    const yDiff = Math.abs(pp.y - z.pos.y);
    // Richtung bestimmen
    let mx = 0, mz = 0;
    // Direkt auf den Spieler zu nur, wenn der Weg am Boden frei ist – sonst dem Wegfeld um Hindernisse herum folgen
    z.walkT = (z.walkT || 0) - dt;
    if (z.walkT <= 0) { z.walkT = 0.15 + Math.random() * 0.1; z.walkOk = dP < 14 && walkLine(z.pos.x, z.pos.z, pp.x, pp.z, 0.28 * (z.scale || 1)); }
    let direct = z.walkOk && dP < 2.2 && yDiff < 1.5;
    if (!direct && z.walkOk && dP < 14 && yDiff < 1.2) { eyeP.set(z.pos.x, z.pos.y + 1.2, z.pos.z); los.set(toP.x, 0, toP.z); direct = rayGrid(eyeP, los, dP) >= dP - 0.3; }
    if (direct) { mx = toP.x; mz = toP.z; }
    else if (flowDir(z.pos.x, z.pos.z, fd)) { mx = fd.x; mz = fd.z; }
    else { mx = toP.x; mz = toP.z; }
    // Einkreisen (schnelle Zombies)
    if (z.T.encircle && dP > 3 && dP < 16 && direct) { const a = z.circle * 0.9 * clamp((dP - 3) / 8, 0, 1); const ca = Math.cos(a), sa = Math.sin(a); const nx = mx * ca - mz * sa, nz = mx * sa + mz * ca; mx = nx; mz = nz; }
    // Abstand zu anderen
    for (let j = 0; j < L.length; j++) { const o = L[j]; if (o === z || !o.alive) continue; const dx = z.pos.x - o.pos.x, dz = z.pos.z - o.pos.z; const d2 = dx * dx + dz * dz; const rr = 0.55 * (z.scale + o.scale) * 0.5 + (o.boss || z.boss ? 0.6 : 0); if (d2 < rr * rr && d2 > 1e-5) { const d = Math.sqrt(d2); const push = (rr - d) / rr; mx += dx / d * push * 1.5; mz += dz / d * push * 1.5; } }
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    // Tempo
    let sp = z.crawl ? 0.7 : z.running ? z.runSpeed : z.walkSpeed;
    if (GAME.roundSpeedMul) sp *= GAME.roundSpeedMul;
    if (z.stun > 0 || z.attackT > 0) sp *= 0.25; if (z.shock > 0) sp *= 0.2; if (z.frost > 0) sp *= 0.25;
    if (dP < (z.boss ? 1.6 : 0.85) * z.scale * 0.8) sp = 0;
    if (P.down && dP < 3) sp *= 0.3;
    z.speedK = sp / 4;
    // Sprungangriff (Mutant)
    if (z.T.leap && !z.crawl) { z.leapCd -= dt; if (z.leapCd <= 0 && dP < 7 && dP > 3 && direct) { z.leap = 0.55; z.leapCd = rnd(4, 7); G.sfx && G.sfx('zscream', z.pos, 0.8); } }
    if (z.leap > 0) { z.leap -= dt; sp = 9; }
    z.moveSpeed = damp(z.moveSpeed || 0, sp, 6, dt);
    z.pos.x += mx * z.moveSpeed * dt; z.pos.z += mz * z.moveSpeed * dt;
    collide(z.pos, 0.28 * Math.min(z.scale, 1.4));
    const g = groundAt(z.pos.x, z.pos.z); z.pos.y = damp(z.pos.y, g, 12, dt);
    // Steckenbleiben vermeiden
    z.stuck += dt; if (z.stuck > 2) { if (z.pos.distanceTo(z.lastPos) < 0.3 && dP > 3) { z.pos.x += rnd(-0.4, 0.4); z.pos.z += rnd(-0.4, 0.4); } z.lastPos.copy(z.pos); z.stuck = 0; }
    // Blickrichtung
    const faceA = dP < 3 ? Math.atan2(toP.x, toP.z) : Math.atan2(mx, mz);
    let da = faceA - z.root.rotation.y; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
    z.root.rotation.y += da * Math.min(1, dt * (z.running ? 8 : 5));
    // Angriff
    const reach = (z.boss ? 1.5 : 1.25) * Math.max(1, z.scale * 0.75);
    if (z.attackT > 0) {
      z.attackT -= dt;
      if (!z.attackHit && z.attackT < z.attackDur * 0.5) { z.attackHit = true; if (dP < reach + 0.5 && yDiff < 1.6 && !P.down) { GAME.damagePlayer(z.dmg, z); G.sfx && G.sfx('zbite', z.pos, 0.9); } else G.sfx && G.sfx('swingz', z.pos, 0.4); }
    } else if (dP < reach && z.attackCd <= 0 && yDiff < 1.6 && !P.down && (z.walkOk || dP < 0.8)) { z.attackDur = z.boss ? 1.2 : z.mix ? (z.running ? 1.0 : 1.2) : z.running ? 0.75 : 0.95; z.attackT = z.attackDur; z.attackHit = false; z.attackCd = z.attackDur + rnd(0.2, 0.6); G.sfx && G.sfx('zattack', z.pos, 0.8); }
    // Boss-Fähigkeiten
    if (z.boss) bossAI(z, dt, dP, direct);
    // Stöhnen
    z.groanT -= dt; if (z.groanT <= 0) { z.groanT = rnd(3, 9); if (groanGlobal <= 0 && z.dCam < 30 * 30) { G.sfx && G.sfx(z.running ? 'zrun' : 'zgroan', z.pos, 0.7); groanGlobal = 0.6; } }
    // Schritte (schwere)
    if ((z.boss || z.type === 'schwer') && Math.floor(z.phase / Math.PI) !== z.lastStep) { z.lastStep = Math.floor(z.phase / Math.PI); if (z.moveSpeed > 0.3) { G.sfx && G.sfx('stomp', z.pos, z.boss ? 1 : 0.5); if (z.boss) { const d = z.pos.distanceTo(pp); P.shake = Math.max(P.shake, clamp(1 - d / 25, 0, 0.5)); dustBurst(z.pos, 3, 1.2); } } }
    if (!z.lodSkip) animate(z, dt * (far ? 2 : 1));
    z.root.position.copy(z.pos);
    updateSpheres(z);
    if (z.boss && z.boss.light) { z.spheres[8].r > 0 ? z.boss.light.p.copy(z.spheres[8].c) : z.boss.light.p.copy(z.pos); }
  }
  updateAcid(dt);
}
function bossAI(z, dt, dP, direct) {
  const B = z.boss; B.special -= dt; B.weakFlash = Math.max(0, B.weakFlash - dt);
  if (z.extra) for (const m of z.extra) if (m.material && m.material.emissive) m.material.emissiveIntensity = (B.kind === 'brut' ? 1.6 : 4) + Math.sin(G.t * 6) * 0.8 + B.weakFlash * 20;
  if (B.kind === 'koloss') {
    if (B.wind > 0) { B.wind += dt * 1.1; z.moveSpeed = 0; if (B.wind >= 1) { B.wind = 0; // Bodenstoß
        explosion(z.pos.clone().add(new THREE.Vector3(Math.sin(z.root.rotation.y) * 2, 0.2, Math.cos(z.root.rotation.y) * 2)), 3, [1, 0.6, 0.3]); dustBurst(z.pos, 30, 3); G.sfx && G.sfx('slam', z.pos, 1); P.shake = 1;
        const d = Math.hypot(P.pos.x - z.pos.x, P.pos.z - z.pos.z); if (d < 7 && P.onGround) GAME.damagePlayer(2, z); B.special = rnd(6, 9); } }
    else if (B.special <= 0 && dP < 9) { B.wind = 0.01; G.sfx && G.sfx('bossroar', z.pos, 0.8); }
    else if (B.special <= -4 && dP > 12) { z.running = true; z.runSpeed = 5; B.special = 3; setTimeout(() => { z.running = false; }, 2500); }
  } else if (B.kind === 'brut') {
    if (B.special <= 0) {
      if (dP > 4 && direct && Math.random() < 0.7) { spitAcid(z); B.special = rnd(2.5, 4); }
      else { GAME.bossSummon && GAME.bossSummon(z, 3); B.special = rnd(10, 14); G.sfx && G.sfx('bossroar', z.pos, 0.7); }
    }
  } else if (B.kind === 'waechter') {
    B.arc -= dt; if (B.arc <= 0) { B.arc = rnd(0.1, 0.4); const h = z.spheres[8].c; if (h) bolt(h, h.clone().add(new THREE.Vector3(rnd(-2, 2), rnd(-1, 2), rnd(-2, 2))), 0.12, [0.5, 0.8, 1], 0.5, 1); }
    if (B.charge > 0) { B.charge -= dt; z.moveSpeed = 0; if (Math.random() < 0.5) glowPuff(z.spheres[8].c, [0.5, 0.8, 1], 0.6, 0.2); if (B.charge <= 0) {
        const h = z.spheres[8].c; eyeP.copy(G.camera.position); const d = eyeP.clone().sub(h); const dl = d.length(); d.normalize();
        const blocked = rayGrid(h, d, dl) < dl - 0.5; bolt(h, blocked ? h.clone().addScaledVector(d, rayGrid(h, d, dl)) : eyeP.clone().add(new THREE.Vector3(0, -0.3, 0)), 0.35, [0.6, 0.85, 1], 0.4, 3); G.sfx && G.sfx('zap', h, 1);
        if (!blocked && dl < 40) GAME.damagePlayer(1, z); B.special = rnd(3, 5); } }
    else if (B.special <= 0) {
      if (dP > 18 || Math.random() < 0.2) { // Teleport
        const a = rnd(TAU); const nx = P.pos.x + Math.cos(a) * 7, nz = P.pos.z + Math.sin(a) * 7; const k = cellIdx(nx, nz);
        if (k >= 0 && !solid[k] && Math.abs(groundAt(nx, nz) - P.pos.y) < 1.5) { sparks(z.pos.clone().setY(z.pos.y + 2), 30, [0.5, 0.8, 1], 6); z.pos.set(nx, groundAt(nx, nz), nz); sparks(z.pos.clone().setY(z.pos.y + 2), 30, [0.5, 0.8, 1], 6); G.sfx && G.sfx('teleport', z.pos, 1); }
        B.special = 2;
      } else if (dP < 4.5) { // Nova
        for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; bolt(z.spheres[1].c, z.pos.clone().add(new THREE.Vector3(Math.cos(a) * 5, 0.3, Math.sin(a) * 5)), 0.3, [0.6, 0.85, 1], 0.5, 1); }
        G.sfx && G.sfx('zap', z.pos, 1); if (dP < 4.5) GAME.damagePlayer(2, z); B.special = rnd(5, 7);
      } else { B.charge = 0.9; G.sfx && G.sfx('charge', z.pos, 0.9); }
    }
  }
}
export const bossList = () => ZB.bosses;

export function initZombies() {
  buildAtlas();
  // Varianten vorbereiten
  for (const k of Object.keys(VARIANTS)) geoFor(k);
  // Vorrat
  for (let i = 0; i < 12; i++) ZB.pool.push(new Zombie());
  initMix(); for (const cn of Object.keys(MIX.C)) { ZB.mpool[cn] = []; for (let i = 0; i < 6; i++) ZB.mpool[cn].push(new MZombie(cn)); }
}
