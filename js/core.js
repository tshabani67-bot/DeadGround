// Dead Ground – Kern: gemeinsamer Zustand, Renderer, Materialien, Hilfsfunktionen
import * as THREE from 'three';
export { THREE };

export const G = {
  state: 'load', t: 0, dt: 0, frame: 0,
  renderer: null, scene: null, camera: null, vmScene: null, vmCamera: null,
  settings: null, save: null, run: null,
  pixelScale: 1, dynScale: 1,
};

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = t => t * t * (3 - 2 * t);
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[(Math.random() * a.length) | 0];
export const TAU = Math.PI * 2;
export const $ = s => document.querySelector(s);

// ---------- Einstellungen & Speicher ----------
const SKEY = 'deadground_save_v1';
export const DEFAULT_SETTINGS = {
  quality: 'hoch', // niedrig | hoch | ultra
  sens: 1.0, adsSens: 0.75, scopeSens: 0.55, invertX: false, invertY: false,
  gyro: 'aus', // aus | zielen | immer
  gyroSens: 1.0, gyroAdsSens: 0.8, gyroScopeSens: 0.5, gyroInvX: false, gyroInvY: false,
  aim: 'mittel', // schwach | mittel | stark | aus
  adsMode: 'tippen', // tippen = an/aus, halten = nur solange gedrückt
  autoFire: 'ziel', // aus | ziel (schießt, wenn ein Zombie im Fadenkreuz ist) | immer (schießt, solange man zielt)
  musicVol: 0.7, sfxVol: 0.9, master: 1.0,
  btnScale: 1.0, btnAlpha: 0.75, layout: null,
  fov: 75, fpsMax: 60, showFps: false, vibration: true, shieldKills: 10,
};
export function defaultSave() {
  return {
    v: 1, level: 1, xp: 0, kills: 0, bestRound: 0, games: 0, playTime: 0,
    unlocked: { skins: ['militaer'], weapons: [] },
    skin: {}, // weaponId -> skinId
    achievements: {}, settings: { ...DEFAULT_SETTINGS }, run: null, introSeen: false,
  };
}
export function loadSave() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { }
  const d = defaultSave();
  if (!s || typeof s !== 'object') s = d;
  for (const k in d) if (s[k] === undefined) s[k] = d[k];
  s.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
  s.unlocked = { skins: ['militaer'], weapons: [], ...(s.unlocked || {}) };
  if (!s.unlocked.skins.includes('militaer')) s.unlocked.skins.push('militaer');
  G.save = s; G.settings = s.settings;
  return s;
}
let saveT = 0;
export function persist(now = false) {
  if (!G.save) return;
  const doIt = () => { try { localStorage.setItem(SKEY, JSON.stringify(G.save)); } catch (e) { } idbPut(G.save); };
  clearTimeout(saveT); if (now) doIt(); else saveT = setTimeout(doIt, 250);
}
// IndexedDB-Sicherung (falls localStorage gelöscht wird)
let IDB = null;
function idb(cb) {
  if (IDB) return cb(IDB);
  try { const r = indexedDB.open('deadground', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => { IDB = r.result; cb(IDB); }; } catch (e) { }
}
function idbPut(s) { idb(db => { try { db.transaction('s', 'readwrite').objectStore('s').put(JSON.stringify(s), 'save'); } catch (e) { } }); }
export function idbRestore(done) {
  idb(db => {
    try {
      const q = db.transaction('s').objectStore('s').get('save');
      q.onsuccess = () => {
        try {
          const o = q.result && JSON.parse(q.result);
          if (o && (!G.save || (o.xp + o.level * 1e6) > (G.save.xp + G.save.level * 1e6))) { localStorage.setItem(SKEY, q.result); loadSave(); done && done(true); }
        } catch (e) { }
      };
    } catch (e) { }
  });
}

// ---------- Qualitätsstufen ----------
export const QUALITY = {
  niedrig: { pr: 0.75, shadow: 0, shadowSize: 512, aa: false, lights: 3, particles: 0.4, rain: 500, fogParts: 6, viewDist: 70, aniso: 1 },
  hoch: { pr: 1.0, shadow: 1, shadowSize: 1024, aa: true, lights: 6, particles: 0.75, rain: 1200, fogParts: 14, viewDist: 110, aniso: 4 },
  ultra: { pr: 1.35, shadow: 2, shadowSize: 2048, aa: true, lights: 8, particles: 1, rain: 2200, fogParts: 22, viewDist: 150, aniso: 8 },
};
export const Q = () => QUALITY[G.settings.quality] || QUALITY.hoch;

// ---------- Texturen / Materialien ----------
const TL = new THREE.TextureLoader();
export const TEX = {};
const texCache = {};
export function loadTex(url, srgb, onDone) {
  if (texCache[url]) { onDone && onDone(); return texCache[url]; }
  const t = TL.load(url, () => onDone && onDone(), undefined, () => onDone && onDone());
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache[url] = t; return t;
}
export const MATS = {};
// PBR-Material aus Poly-Haven-Texturen (ARM: R=AO G=Rauheit B=Metall)
export function pbr(name, o = {}) {
  const key = name + JSON.stringify(o);
  if (MATS[key]) return MATS[key];
  const base = 'assets/tex/' + name;
  const m = new THREE.MeshStandardMaterial({
    map: TEX[name + '_d'], normalMap: TEX[name + '_n'],
    aoMap: TEX[name + '_a'], roughnessMap: TEX[name + '_a'], metalnessMap: o.metal ? TEX[name + '_a'] : null,
    roughness: o.rough ?? 1, metalness: o.metal ? 1 : 0, color: o.color ?? 0xffffff,
    normalScale: new THREE.Vector2(o.ns ?? 1, o.ns ?? 1), aoMapIntensity: 1,
    envMapIntensity: o.env ?? 0.6,
  });
  if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.ei ?? 1; }
  MATS[key] = m; return m;
}
export const TEXNAMES = ['brown_mud_leaves_01', 'muddy_tracks', 'gravel_ground_01', 'concrete_wall_008', 'damaged_concrete_floor', 'concrete_floor_worn_001', 'precast_concrete_wall', 'church_bricks_03', 'monastery_stone_floor', 'rusty_metal_02', 'metal_grate_rusty', 'rusty_corrugated_iron', 'green_metal_rust', 'weathered_planks', 'worn_planks', 'painted_concrete', 'dirty_tiles', 'rock_wall_08', 'burned_ground_01', 'castle_wall_slates', 'rebar_reinforced_concrete', 'metal_plate'];

// ---------- Prozedurale Texturen (Rauschen) ----------
const P = new Uint8Array(512); { const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0;[p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
function grad(h, x, y) { const u = h & 1 ? x : -x, v = h & 2 ? y : -y; return (h & 4) ? u + v : (u + v) * 0.7071; }
export function noise2(x, y) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255; x -= Math.floor(x); y -= Math.floor(y);
  const u = fade(x), v = fade(y), a = P[X] + Y, b = P[X + 1] + Y;
  return lerp(lerp(grad(P[a], x, y), grad(P[b], x - 1, y), u), lerp(grad(P[a + 1], x, y - 1), grad(P[b + 1], x - 1, y - 1), u), v);
}
// kachelbares fbm (periodisch über per)
export function fbmT(x, y, oct = 4, per = 8) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    const p = per * f, xx = x * f, yy = y * f;
    // periodisch durch Mischen
    const fx = (xx % p) / p, fy = (yy % p) / p;
    const n = noise2(xx, yy) * (1 - fx) * (1 - fy) + noise2(xx - p, yy) * fx * (1 - fy) + noise2(xx, yy - p) * (1 - fx) * fy + noise2(xx - p, yy - p) * fx * fy;
    s += n * a; a *= 0.5; f *= 2;
  }
  return s;
}
// Höhenfeld -> Farb- und Normal-Canvas
export function canvasTex(size, fn, opts = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size); const d = img.data;
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = fn(x / size, y / size); const i = (y * size + x);
    d[i * 4] = o[0]; d[i * 4 + 1] = o[1]; d[i * 4 + 2] = o[2]; d[i * 4 + 3] = o[4] ?? 255; H[i] = o[3] ?? 0;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
  let nTex = null;
  if (opts.normal) {
    const c2 = document.createElement('canvas'); c2.width = c2.height = size; const g2 = c2.getContext('2d'); const im2 = g2.createImageData(size, size); const e = im2.data;
    const s = opts.normal;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const l = H[y * size + ((x - 1 + size) % size)], r = H[y * size + ((x + 1) % size)], u = H[((y - 1 + size) % size) * size + x], dn = H[((y + 1) % size) * size + x];
      let nx = (l - r) * s, ny = (u - dn) * s, nz = 1; const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
      const i = (y * size + x) * 4; e[i] = (nx * 0.5 + 0.5) * 255; e[i + 1] = (-ny * 0.5 + 0.5) * 255; e[i + 2] = (nz * 0.5 + 0.5) * 255; e[i + 3] = 255;
    }
    g2.putImageData(im2, 0, 0); nTex = new THREE.CanvasTexture(c2); nTex.wrapS = nTex.wrapT = THREE.RepeatWrapping;
  }
  return { map: tex, normal: nTex, canvas: c };
}

// ---------- Geometrie mit Meter-UVs ----------
// Box, deren UVs in Metern skaliert sind (kein Strecken der Texturen)
export function boxGeo(w, h, d, tile = 2, opts = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    let su, sv;
    if (nx > 0.5) { su = d; sv = h; } else if (ny > 0.5) { su = w; sv = d; } else { su = w; sv = h; }
    uv.setXY(i, uv.getX(i) * su / tile + (opts.ou || 0), uv.getY(i) * sv / tile + (opts.ov || 0));
  }
  return g;
}
export function planeGeo(w, d, tile = 2, seg = 1) {
  const g = new THREE.PlaneGeometry(w, d, seg, seg); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile);
  return g;
}
export const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4();
