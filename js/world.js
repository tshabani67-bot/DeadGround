// Dead Ground – Spielwelt: Karte, Bereiche, Raster (Kollision/Höhe/Wegfindung), Lichter, Requisiten
import { THREE, G, pbr, boxGeo, planeGeo, clamp, lerp, rnd, pick, TAU, canvasTex, fbmT, noise2, Q } from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODELS, cloneModel, bakeGeo, flattenGroup } from './assets.js';

// ---------- Raster ----------
export const GRID = { x0: -66, z0: -106, cs: 0.5, w: 300, h: 346 };
const N = GRID.w * GRID.h;
export const solid = new Uint8Array(N).fill(1);   // 0 frei, 1 Wand, 2 Tür (zu)
export const floorY = new Float32Array(N);        // Bodenhöhe
export const topY = new Float32Array(N).fill(99);  // Oberkante Hindernis (für Schüsse)
export const zoneOf = new Uint8Array(N);          // Bereich
export const ceilY = new Float32Array(N).fill(99); // Decke (für Regen/Innen)
export const botY = new Float32Array(N).fill(-99); // Unterkante fester Wand (für Schüsse)
export const capB = new Float32Array(N).fill(99);  // Sturz/Oberwand über Öffnungen: von capB bis capT dicht
export const capT = new Float32Array(N).fill(-99);
export const cellIdx = (x, z) => { const i = Math.floor((x - GRID.x0) / GRID.cs), j = Math.floor((z - GRID.z0) / GRID.cs); return (i < 0 || j < 0 || i >= GRID.w || j >= GRID.h) ? -1 : j * GRID.w + i; };
export const cellCenter = (i, out) => { out.x = GRID.x0 + ((i % GRID.w) + 0.5) * GRID.cs; out.z = GRID.z0 + (((i / GRID.w) | 0) + 0.5) * GRID.cs; return out; };
function forRect(x0, z0, x1, z1, fn) {
  if (x0 > x1)[x0, x1] = [x1, x0]; if (z0 > z1)[z0, z1] = [z1, z0];
  const i0 = Math.max(0, Math.floor((x0 - GRID.x0) / GRID.cs + 1e-4)), i1 = Math.min(GRID.w - 1, Math.ceil((x1 - GRID.x0) / GRID.cs - 1e-4) - 1);
  const j0 = Math.max(0, Math.floor((z0 - GRID.z0) / GRID.cs + 1e-4)), j1 = Math.min(GRID.h - 1, Math.ceil((z1 - GRID.z0) / GRID.cs - 1e-4) - 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * GRID.w + i, GRID.x0 + (i + 0.5) * GRID.cs, GRID.z0 + (j + 0.5) * GRID.cs);
}
export function isSolid(x, z) { const i = cellIdx(x, z); return i < 0 || solid[i] !== 0; }
export function groundAt(x, z) {
  // bilineare Interpolation der Bodenhöhe
  const fx = (x - GRID.x0) / GRID.cs - 0.5, fz = (z - GRID.z0) / GRID.cs - 0.5;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const g = (a, b) => { if (a < 0 || b < 0 || a >= GRID.w || b >= GRID.h) return 0; const k = b * GRID.w + a; return solid[k] === 1 ? NaN : floorY[k]; };
  let a = g(i, j), b = g(i + 1, j), c = g(i, j + 1), d = g(i + 1, j + 1);
  const ref = [a, b, c, d].find(x => !isNaN(x)) ?? 0;
  if (isNaN(a)) a = ref; if (isNaN(b)) b = ref; if (isNaN(c)) c = ref; if (isNaN(d)) d = ref;
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function zoneAt(x, z) { const i = cellIdx(x, z); return i < 0 ? 0 : zoneOf[i]; }
export function indoorAt(x, z) { const i = cellIdx(x, z); return i >= 0 && ceilY[i] < 90; }

// niedrigste Decke/Sturz über Höhe y im Umkreis r
export function headroom(x, z, r, y) {
  let c = 99;
  for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
    const k = cellIdx(x + a, z + b); if (k < 0) continue;
    if (ceilY[k] < c && ceilY[k] > y + 0.3) c = ceilY[k];
    if (capB[k] < c && capB[k] > y + 0.3 && capT[k] > y) c = capB[k];
  }
  return c;
}
// Kreis aus festen Zellen schieben
export function collide(p, r) {
  for (let it = 0; it < 2; it++) {
    const i0 = Math.floor((p.x - r - GRID.x0) / GRID.cs), i1 = Math.floor((p.x + r - GRID.x0) / GRID.cs);
    const j0 = Math.floor((p.z - r - GRID.z0) / GRID.cs), j1 = Math.floor((p.z + r - GRID.z0) / GRID.cs);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const s = (i < 0 || j < 0 || i >= GRID.w || j >= GRID.h) ? 1 : solid[j * GRID.w + i];
      if (!s) continue;
      const cx0 = GRID.x0 + i * GRID.cs, cz0 = GRID.z0 + j * GRID.cs;
      const nx = clamp(p.x, cx0, cx0 + GRID.cs), nz = clamp(p.z, cz0, cz0 + GRID.cs);
      let dx = p.x - nx, dz = p.z - nz; const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 < 1e-8) { dx = p.x - (cx0 + GRID.cs / 2); dz = p.z - (cz0 + GRID.cs / 2); const l = Math.hypot(dx, dz) || 1; p.x += dx / l * r * 0.5; p.z += dz / l * r * 0.5; continue; }
        const d = Math.sqrt(d2); p.x += dx / d * (r - d); p.z += dz / d * (r - d);
      }
    }
  }
}
// Strahl durch das Raster (Schüsse / Sichtlinie). Gibt Distanz zur Wand oder Infinity
export function rayGrid(o, dir, maxD, out) {
  let x = (o.x - GRID.x0) / GRID.cs, z = (o.z - GRID.z0) / GRID.cs;
  const dx = dir.x, dz = dir.z, len2 = Math.hypot(dx, dz);
  if (len2 < 1e-6) return Infinity;
  let i = Math.floor(x), j = Math.floor(z);
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = Math.abs(GRID.cs / dx), tdz = Math.abs(GRID.cs / dz);
  let tx = dx !== 0 ? ((dx > 0 ? (i + 1 - x) : (x - i)) * GRID.cs) / Math.abs(dx) : Infinity;
  let tz = dz !== 0 ? ((dz > 0 ? (j + 1 - z) : (z - j)) * GRID.cs) / Math.abs(dz) : Infinity;
  let t = 0, axis = 0;
  while (t < maxD) {
    if (tx < tz) { t = tx; tx += tdx; i += sx; axis = 0; } else { t = tz; tz += tdz; j += sz; axis = 1; }
    if (t > maxD) break;
    if (i < 0 || j < 0 || i >= GRID.w || j >= GRID.h) return t;
    const k = j * GRID.w + i, y = o.y + dir.y * t;
    if ((solid[k] && y < topY[k] && y > botY[k]) || (y > capB[k] && y < capT[k]) || (ceilY[k] < 90 && o.y < ceilY[k] && y > ceilY[k])) {
      if (out) { out.axis = axis; out.sx = sx; out.sz = sz; out.k = k; } return t;
    }
  }
  return Infinity;
}

// ---------- Bereiche ----------
export const ZONES = [
  null,
  { id: 1, name: 'Landezone', out: true },
  { id: 2, name: 'Kaserne', out: true },
  { id: 3, name: 'Schlachtfeld', out: true },
  { id: 4, name: 'Kirche', out: true },
  { id: 5, name: 'Maschinenhalle', out: false },
  { id: 6, name: 'Tunnel', out: false },
  { id: 7, name: 'Bunker', out: false },
  { id: 8, name: 'Geheimlabor', out: false },
  { id: 9, name: 'Bossarena', out: true },
];
export const SPAWNS = [];    // {x,z,zone}
export const DOORS = [];     // Türen zum Freikaufen
export const LAMPS = [];     // Lichtquellen {p,color,int,dist,flick}
export const INTERACT = [];  // Interaktionspunkte (Automaten etc., von game.js gefüllt)
export const FIRES = [];     // Feuerstellen (Partikel)
export const ARCS = [];      // elektrische Entladungen
export const DYN = [];       // animierte Objekte {obj, fn}
export const SPOTS = {};     // benannte Orte

// ---------- Geometrie sammeln & zusammenführen ----------
const batches = new Map(); // material -> [geometries]
function add(geo, mat, x, y, z, ry = 0) {
  geo.rotateY(ry); geo.translate(x, y, z);
  if (!batches.has(mat)) batches.set(mat, []); batches.get(mat).push(geo);
}
function flush(scene) {
  for (const [mat, list] of batches) {
    // in Blöcke teilen, damit Frustum-Culling greift
    const cells = new Map();
    for (const g of list) {
      g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3());
      const key = Math.floor(c.x / 30) + ',' + Math.floor(c.z / 30);
      if (!cells.has(key)) cells.set(key, []); cells.get(key).push(g);
    }
    for (const gl of cells.values()) {
      for (const g of gl) { if (g.index) { } for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); }
      const nonIdx = gl.map(g => g.index ? g.toNonIndexed() : g);
      const m = new THREE.Mesh(mergeGeometries(nonIdx, false), mat);
      m.receiveShadow = true; m.castShadow = !mat.userData.noShadow; m.matrixAutoUpdate = false; m.updateMatrix();
      scene.add(m);
    }
  }
  batches.clear();
}

// Bausteine ------------------------------------------------------------
let M = {}; // Materialien
function block(x0, z0, x1, z1, y0, y1, mat, tile = 2, opt = {}) {
  if (x0 > x1)[x0, x1] = [x1, x0]; if (z0 > z1)[z0, z1] = [z1, z0];
  const w = x1 - x0, d = z1 - z0, h = y1 - y0;
  if (!opt.noMesh) add(boxGeo(w, h, d, tile), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  if (!opt.noBlock) forRect(x0, z0, x1, z1, k => { const first = solid[k] !== 1 || topY[k] === 99; solid[k] = 1; topY[k] = Math.max(y1, first ? -99 : topY[k]); botY[k] = first ? y0 : Math.min(botY[k], y0); });
  else if (!opt.noMesh && !opt.thru && w > 0.05 && d > 0.05 && h > 0.05) forRect(x0, z0, x1, z1, k => { capB[k] = Math.min(capB[k], y0); capT[k] = Math.max(capT[k], y1); });
}
function wall(x0, z0, x1, z1, h, mat, opt = {}) {
  // Wand entlang einer Achse mit Dicke t
  const t = opt.t ?? 0.4, y0 = opt.y0 ?? 0;
  if (Math.abs(z1 - z0) < 1e-3) block(Math.min(x0, x1), z0 - t / 2, Math.max(x0, x1), z0 + t / 2, y0, y0 + h, mat, opt.tile ?? 2, opt);
  else block(x0 - t / 2, Math.min(z0, z1), x0 + t / 2, Math.max(z0, z1), y0, y0 + h, mat, opt.tile ?? 2, opt);
}
// Wand mit Öffnungen: holes = [[von,bis,(oben)]] entlang der Wand
function wallH(x0, z0, x1, z1, h, mat, holes, opt = {}) {
  const horiz = Math.abs(z1 - z0) < 1e-3; const a0 = horiz ? Math.min(x0, x1) : Math.min(z0, z1), a1 = horiz ? Math.max(x0, x1) : Math.max(z0, z1);
  const y0 = opt.y0 ?? 0;
  const seg = (s, e, yb, yt, nb) => { if (e - s < 0.01 || yt - yb < 0.01) return; if (horiz) wall(s, z0, e, z0, yt - yb, mat, { ...opt, y0: yb, noBlock: nb }); else wall(x0, s, x0, e, yt - yb, mat, { ...opt, y0: yb, noBlock: nb }); };
  let cur = a0;
  for (const [s, e, top = 2.6, bottom = 0] of holes.slice().sort((a, b) => a[0] - b[0])) {
    seg(cur, s, y0, y0 + h); seg(s, e, y0 + top, y0 + h, true);
    if (bottom > 0) seg(s, e, y0, y0 + bottom);
    cur = e;
  }
  seg(cur, a1, y0, y0 + h);
}
function floor(x0, z0, x1, z1, y, mat, zone, tile = 2, opt = {}) {
  if (x0 > x1)[x0, x1] = [x1, x0]; if (z0 > z1)[z0, z1] = [z1, z0];
  if (!opt.noMesh) add(planeGeo(x1 - x0, z1 - z0, tile), mat, (x0 + x1) / 2, y, (z0 + z1) / 2);
  forRect(x0, z0, x1, z1, k => { solid[k] = 0; floorY[k] = y; zoneOf[k] = zone; topY[k] = y; ceilY[k] = 99; });
}
function ceiling(x0, z0, x1, z1, y, mat, tile = 2, thick = 0.4) {
  if (x0 > x1)[x0, x1] = [x1, x0]; if (z0 > z1)[z0, z1] = [z1, z0];
  add(boxGeo(x1 - x0, thick, z1 - z0, tile), mat, (x0 + x1) / 2, y + thick / 2, (z0 + z1) / 2);
  forRect(x0, z0, x1, z1, k => { ceilY[k] = y; });
}
// Gelände mit Höhenfunktion (z. B. Krater)
function terrain(x0, z0, x1, z1, mat, zone, hf, tile = 3, res = 1) {
  const w = x1 - x0, d = z1 - z0, sx = Math.max(1, Math.round(w / res)), sz = Math.max(1, Math.round(d / res));
  const g = new THREE.PlaneGeometry(w, d, sx, sz); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i) + (x0 + x1) / 2, Z = p.getZ(i) + (z0 + z1) / 2; p.setY(i, hf(X, Z)); uv.setXY(i, X / tile, Z / tile); }
  g.computeVertexNormals();
  add(g, mat, (x0 + x1) / 2, 0, (z0 + z1) / 2);
  forRect(x0, z0, x1, z1, (k, X, Z) => { solid[k] = 0; floorY[k] = hf(X, Z); zoneOf[k] = zone; topY[k] = floorY[k]; ceilY[k] = 99; });
}
// Rampe (Bodenhöhe ändert sich linear entlang einer Achse)
function ramp(x0, z0, x1, z1, ya, yb, axis, mat, zone, tile = 2) {
  if (x0 > x1)[x0, x1] = [x1, x0]; if (z0 > z1)[z0, z1] = [z1, z0];
  const w = x1 - x0, d = z1 - z0;
  const g = new THREE.PlaneGeometry(w, d, 1, 1); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i) + (x0 + x1) / 2, Z = p.getZ(i) + (z0 + z1) / 2;
    const t = axis === 'x' ? (X - x0) / w : (Z - z0) / d; p.setY(i, lerp(ya, yb, t)); uv.setXY(i, X / tile, Z / tile);
  }
  g.computeVertexNormals(); add(g, mat, (x0 + x1) / 2, 0, (z0 + z1) / 2);
  forRect(x0, z0, x1, z1, (k, X, Z) => { const t = axis === 'x' ? (X - x0) / w : (Z - z0) / d; solid[k] = 0; floorY[k] = lerp(ya, yb, t); zoneOf[k] = zone; topY[k] = floorY[k]; ceilY[k] = 99; });
}
function lamp(x, y, z, color, int, dist, flick = 0, opt = {}) { LAMPS.push({ p: new THREE.Vector3(x, y, z), color: new THREE.Color(color), int, dist, flick, ph: rnd(TAU), ...opt }); }

// Requisiten (Poly-Haven-Modelle) -----------------------------------------
const propBatch = new Map();
function flushProps(scene) {
  for (const [mat, list] of propBatch) {
    const cells = new Map();
    for (const it of list) { it.g.computeBoundingBox(); const c = it.g.boundingBox.getCenter(new THREE.Vector3()); const key = Math.floor(c.x / 30) + ',' + Math.floor(c.z / 30) + (it.shadow ? 's' : ''); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(it); }
    for (const gl of cells.values()) {
      const m = new THREE.Mesh(mergeGeometries(gl.map(i => i.g), false), mat);
      m.castShadow = gl[0].shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m);
    }
  }
  propBatch.clear();
}
export function prop(name, x, z, ry = 0, o = {}) {
  const src = MODELS[name]; if (!src) return null;
  const obj = cloneModel(name, o.part);
  const s = o.s ?? 1; obj.scale.setScalar(s); obj.rotation.y = ry;
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj);
  const y = (o.y ?? groundAt(x, z)) - bb.min.y + (o.dy ?? 0);
  obj.position.set(x - (o.center ? (bb.min.x + bb.max.x) / 2 : 0), y, z - (o.center ? (bb.min.z + bb.max.z) / 2 : 0));
  obj.updateMatrixWorld(true);
  if (o.dynamic) { obj.traverse(m => { if (m.isMesh) { m.castShadow = o.shadow ?? true; m.receiveShadow = true; } }); G.scene.add(obj); }
  else obj.traverse(m => { if (m.isMesh) { const k = m.material; if (!propBatch.has(k)) propBatch.set(k, []); propBatch.get(k).push({ g: bakeGeo(m.geometry, m.matrixWorld), shadow: o.shadow ?? true }); } });
  if (o.block !== false) {
    const b = new THREE.Box3().setFromObject(obj); const sh = o.shrink ?? 0.08;
    forRect(b.min.x + sh, b.min.z + sh, b.max.x - sh, b.max.z - sh, k => { if (solid[k] === 0) { solid[k] = 1; topY[k] = b.max.y; } });
  }
  return obj;
}

// ---------- Eigene Modelle ----------
function sandbagRow(x0, z0, x1, z1, rows = 3) {
  const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0), n = Math.max(1, Math.round(len / 0.62));
  const geo = new THREE.CapsuleGeometry(0.17, 0.36, 4, 10); geo.rotateZ(Math.PI / 2); geo.scale(1, 0.62, 1.05);
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const t = (i + 0.5 + (r % 2) * 0.5) / n; if (t > 1) continue;
    const x = lerp(x0, x1, t), z = lerp(z0, z1, t), y = groundAt(x, z) + 0.11 + r * 0.205;
    const g = geo.clone(); g.rotateY(-ang + rnd(-0.08, 0.08)); g.rotateZ(rnd(-0.05, 0.05)); g.translate(x, y, z); add(g, M.sand, 0, 0, 0);
  }
  const t = 0.3; const nx = -(z1 - z0) / len * t, nz = (x1 - x0) / len * t;
  forRect(Math.min(x0, x1) - Math.abs(nx), Math.min(z0, z1) - Math.abs(nz), Math.max(x0, x1) + Math.abs(nx), Math.max(z0, z1) + Math.abs(nz), k => { solid[k] = 1; topY[k] = floorY[k] + rows * 0.2 + 0.05; });
}
function barbedWire(x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len * 3);
  const pts = []; for (let i = 0; i <= n * 4; i++) { const t = i / (n * 4), a = t * n * TAU; const x = lerp(x0, x1, t), z = lerp(z0, z1, t); pts.push(new THREE.Vector3(x + Math.cos(a) * 0.05, groundAt(x, z) + 0.45 + Math.sin(a) * 0.4, z + Math.cos(a) * 0.35)); }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 16, 0.012, 4); add(g, M.wire, 0, 0, 0);
  for (let i = 0; i <= len / 2.5; i++) { const t = i / Math.max(1, len / 2.5); const x = lerp(x0, x1, t), z = lerp(z0, z1, t); const p = new THREE.CylinderGeometry(0.03, 0.04, 1.1, 5); add(p, M.woodDark, x, groundAt(x, z) + 0.5, z); }
}
function crater(x, z, r, d) { return (X, Z) => { const q = Math.hypot(X - x, Z - z) / r; if (q > 1.35) return 0; return q < 1 ? -d * (Math.cos(q * Math.PI) * 0.5 + 0.5) + d * 0.15 * Math.max(0, q - 0.7) * 3 : d * 0.35 * Math.cos((q - 1) / 0.35 * Math.PI / 2) ** 2; }; }

function tankWreck(x, z, ry) {
  const grp = new THREE.Group(); const m = M.tank, md = M.metalDark;
  const hull = new THREE.Mesh(boxGeo(3.4, 1.0, 6.2, 1.5), m); hull.position.y = 1.05; grp.add(hull);
  const glacis = new THREE.Mesh(boxGeo(3.4, 0.9, 1.4, 1.5), m); glacis.position.set(0, 1.25, -3.3); glacis.rotation.x = 0.6; grp.add(glacis);
  for (const s of [-1, 1]) {
    const tr = new THREE.Mesh(boxGeo(0.7, 1.0, 6.6, 1), md); tr.position.set(s * 1.95, 0.55, 0); grp.add(tr);
    for (let i = 0; i < 6; i++) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.5, 16), md); wh.rotation.z = Math.PI / 2; wh.position.set(s * 1.95, 0.45, -2.5 + i); grp.add(wh); }
  }
  const tur = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.85, 20), m); tur.position.set(0.15, 1.95, 0.3); tur.rotation.z = 0.12; grp.add(tur);
  const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.6, 10), md); gun.rotation.x = Math.PI / 2 - 0.25; gun.rotation.z = 0.3; gun.position.set(-0.6, 2.1, -1.8); grp.add(gun);
  grp.position.set(x, groundAt(x, z) - 0.15, z); grp.rotation.set(rnd(-0.05, 0.05), ry, 0.08);
  grp.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); flattenGroup(grp); G.scene.add(grp);
  const c = Math.cos(ry), s = Math.sin(ry);
  for (let a = -1.9; a <= 1.9; a += 0.4) for (let b = -3.2; b <= 3.2; b += 0.4) { const k = cellIdx(x + a * c + b * s, z - a * s + b * c); if (k >= 0) { solid[k] = 1; topY[k] = floorY[k] + 2.3; } }
  FIRES.push({ p: new THREE.Vector3(x + 0.3, groundAt(x, z) + 2.4, z + 0.4), s: 0.8, smoke: true });
  lamp(x, groundAt(x, z) + 3, z, 0xff7a30, 5, 12, 0.5);
}
function pew(x, z, len = 3.2) {
  add(boxGeo(len, 0.08, 0.45, 1), M.wood, x, 0.48, z); add(boxGeo(len, 0.55, 0.06, 1), M.wood, x, 0.8, z + 0.22);
  for (const s of [-1, 1]) add(boxGeo(0.07, 0.9, 0.5, 1), M.woodDark, x + s * (len / 2 - 0.05), 0.45, z);
  forRect(x - len / 2, z - 0.25, x + len / 2, z + 0.27, k => { solid[k] = 1; topY[k] = 1.1; });
}
function pillar(x, z, r, h, mat, y0 = 0) {
  const g = new THREE.CylinderGeometry(r, r * 1.08, h, 18, 1); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * TAU / 2, uv.getY(i) * h / 2);
  add(g, mat, x, y0 + h / 2, z); forRect(x - r, z - r, x + r, z + r, k => { solid[k] = 1; topY[k] = y0 + h; });
}
function lightBeam(x, y, z, r0, r1, h, col = 0xbcd2ff, op = 0.06, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(r0, r1, h, 20, 1, true); g.translate(0, -h / 2, 0);
  const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz); G.scene.add(mesh); return mesh;
}

// Riesige Maschine (Zentrum der Maschinenhalle) -------------------------------
function giantMachine(x, z) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z);
  const mm = M.metal, mr = M.rust, md = M.metalDark;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 7.2, 1.4, 40), M.concrete); base.position.y = 0.7; grp.add(base);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 9, 32), mr); core.position.y = 5.8; grp.add(core);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 5, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x66ccff, emissive: 0x2a7dff, emissiveIntensity: 2.2, transparent: true, opacity: 0.85, roughness: 0.2 }));
  glass.position.y = 6; grp.add(glass);
  const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 3), new THREE.MeshBasicMaterial({ color: 0xbfe8ff })); inner.position.y = 6; grp.add(inner);
  const rings = [];
  for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(3.4 + i * 0.25, 0.22, 12, 48), i % 2 ? mm : md); r.position.y = 3.2 + i * 1.9; r.rotation.x = Math.PI / 2; grp.add(r); rings.push(r); }
  const top = new THREE.Mesh(new THREE.ConeGeometry(2.9, 3.2, 32), mr); top.position.y = 11.9; grp.add(top);
  const coil = new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 16), mm); coil.position.y = 13.8; grp.add(coil);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU, px = Math.cos(a), pz = Math.sin(a);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 8, 14), i % 2 ? mr : mm); pipe.position.set(px * 4.6, 4.5, pz * 4.6); grp.add(pipe);
    const el = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.35, 10, 16, Math.PI / 2), mr); el.position.set(px * 3.4, 8.5, pz * 3.4); el.rotation.y = -a; el.rotation.x = 0; grp.add(el);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 2.6, 18), md); tank.position.set(px * 6, 2.7, pz * 6); grp.add(tank);
  }
  grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  flattenGroup(grp, [...rings, inner, glass]); G.scene.add(grp);
  forRect(x - 7, z - 7, x + 7, z + 7, (k, X, Z) => { if (Math.hypot(X - x, Z - z) < 6.9) { solid[k] = 1; topY[k] = 14; } });
  DYN.push({ fn: (t) => { rings.forEach((r, i) => r.rotation.z = t * (0.4 + i * 0.25) * (i % 2 ? -1 : 1)); inner.scale.setScalar(1 + Math.sin(t * 6) * 0.08); inner.material.color.setHSL(0.56, 0.8, 0.7 + Math.sin(t * 13) * 0.1); } });
  lamp(x, 6, z, 0x5ab0ff, 14, 26, 0.15, { always: true });
  for (let i = 0; i < 3; i++) ARCS.push({ a: new THREE.Vector3(x, 13.8, z), r: 9, t: rnd(2) });
  SPOTS.machine = new THREE.Vector3(x, 6, z);
  return grp;
}

// Tür-Modelle --------------------------------------------------------------
function makeDoor(id, x0, z0, x1, z1, cost, zones, kind, label) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, horiz = Math.abs(z1 - z0) < Math.abs(x1 - x0);
  const w = horiz ? Math.abs(x1 - x0) : Math.abs(z1 - z0), y = groundAt(cx, cz);
  const grp = new THREE.Group(); grp.position.set(cx, y, cz); grp.rotation.y = horiz ? 0 : Math.PI / 2;
  if (kind === 'rubble') {
    for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(0.25, 0.6), 0), pick([M.concrete, M.brick, M.rock])); b.position.set(rnd(-w / 2, w / 2), rnd(0.2, 1.8), rnd(-0.4, 0.4)); b.rotation.set(rnd(TAU), rnd(TAU), 0); b.scale.y = 0.7; grp.add(b); }
    for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(boxGeo(w * 0.9, 0.12, 0.25, 1), M.wood); p.position.set(rnd(-0.3, 0.3), 0.6 + i * 0.7, rnd(-0.3, 0.3)); p.rotation.z = rnd(-0.4, 0.4); grp.add(p); }
  } else if (kind === 'gate' && MODELS.large_iron_gate) {
    const g = cloneModel('large_iron_gate'); const bb = new THREE.Box3().setFromObject(g); const s = w / (bb.max.x - bb.min.x); g.scale.set(s, 1, 1); g.position.y = -bb.min.y; grp.add(g);
  } else if (kind === 'wood' && MODELS.large_castle_door) {
    const g = cloneModel('large_castle_door'); const bb = new THREE.Box3().setFromObject(g); const s = w / (bb.max.x - bb.min.x); g.scale.set(s, 3 / (bb.max.y - bb.min.y), 1); const bb2 = new THREE.Box3().setFromObject(g); g.position.y = -bb2.min.y; grp.add(g);
  } else {
    const d = new THREE.Mesh(boxGeo(w, 2.8, 0.22, 1.5), M.metalDoor); d.position.y = 1.4; grp.add(d);
    for (const yy of [0.5, 1.4, 2.3]) { const r = new THREE.Mesh(boxGeo(w, 0.12, 0.3, 1), M.metalDark); r.position.y = yy; grp.add(r); }
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 8, 20), M.metal); wheel.position.set(0, 1.4, 0.17); grp.add(wheel);
  }
  grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  flattenGroup(grp); G.scene.add(grp);
  const t = 0.6, cells = [];
  forRect(horiz ? Math.min(x0, x1) : cx - t, horiz ? cz - t : Math.min(z0, z1), horiz ? Math.max(x0, x1) : cx + t, horiz ? cz + t : Math.max(z0, z1), k => { if (solid[k] === 0) { solid[k] = 2; topY[k] = y + 3; cells.push(k); } });
  const door = { id, pos: new THREE.Vector3(cx, y + 1.2, cz), cost, zones, open: false, obj: grp, cells, label, kind, t: 0, y0: y, home: grp.children.map(c => [c.position.clone(), c.rotation.clone()]) };
  DOORS.push(door); return door;
}
export function closeDoor(d) {
  d.open = false; d.anim = undefined; for (const k of d.cells) { solid[k] = 2; topY[k] = d.y0 + 3; }
  d.obj.visible = true; d.obj.scale.setScalar(1); d.obj.position.y = d.y0;
  d.obj.children.forEach((c, i) => { const h = d.home[i]; if (h) { c.position.copy(h[0]); c.rotation.copy(h[1]); } });
}
// Feste Hindernisse für Automaten, Kiste usw.
const BLOCKS = {};
export function blockBox(x0, z0, x1, z1, top, tag) {
  const list = []; forRect(x0, z0, x1, z1, k => { if (solid[k] === 0) { solid[k] = 1; topY[k] = top; list.push(k); } });
  if (tag) (BLOCKS[tag] = BLOCKS[tag] || []).push(...list);
}
export function unblock(tag) { for (const k of BLOCKS[tag] || []) { solid[k] = 0; topY[k] = floorY[k]; botY[k] = -99; } BLOCKS[tag] = []; }
G.blockBox = blockBox; G.unblock = unblock;
export function openDoor(d) {
  if (d.open) return; d.open = true; for (const k of d.cells) { solid[k] = 0; topY[k] = floorY[k]; }
  d.anim = 0;
}

// ---------- Karte aufbauen ----------
export function buildWorld() {
  const sc = G.scene;
  M = {
    mud: pbr('brown_mud_leaves_01', { ns: 1.2 }), mud2: pbr('muddy_tracks', { ns: 1.3 }), gravel: pbr('gravel_ground_01'), burnt: pbr('burned_ground_01'),
    concrete: pbr('concrete_wall_008'), concreteF: pbr('concrete_floor_worn_001'), concreteD: pbr('damaged_concrete_floor'), precast: pbr('precast_concrete_wall'),
    brick: pbr('church_bricks_03'), stoneF: pbr('monastery_stone_floor'), slate: pbr('castle_wall_slates'),
    rust: pbr('rusty_metal_02', { metal: 1, env: 0.8 }), grate: pbr('metal_grate_rusty', { metal: 1 }), corr: pbr('rusty_corrugated_iron', { metal: 1 }),
    tank: pbr('green_metal_rust', { metal: 1, env: 0.7 }), wood: pbr('weathered_planks'), woodDark: pbr('worn_planks', { color: 0x8a7a6a }),
    painted: pbr('painted_concrete'), tiles: pbr('dirty_tiles'), rock: pbr('rock_wall_08', { ns: 1.4 }), rebar: pbr('rebar_reinforced_concrete'),
    metal: pbr('metal_plate', { metal: 1, env: 1 }),
  };
  M.metalDark = pbr('metal_plate', { metal: 1, color: 0x55524e }); M.metalDoor = pbr('rusty_metal_02', { metal: 1, color: 0x9aa49a });
  M.wire = new THREE.MeshStandardMaterial({ color: 0x6b6560, metalness: 0.9, roughness: 0.5 }); M.wire.userData.noShadow = true;
  const sandT = canvasTex(256, (u, v) => { const n = fbmT(u * 8, v * 8, 4, 8), w = Math.sin(u * 512 * 0.9) * Math.sin(v * 512 * 0.9) * 0.08; const c = 128 + n * 60 + w * 120; return [c * 0.92, c * 0.82, c * 0.62, n + w]; }, { normal: 3 });
  M.sand = new THREE.MeshStandardMaterial({ map: sandT.map, normalMap: sandT.normal, roughness: 0.95, color: 0xb8a888 });

  // ===== 1 Landezone (Start) ===== x[-18,18] z[34,62]
  const hStart = (X, Z) => 0.25 * noise2(X * 0.2, Z * 0.2) + crater(8, 52, 3, 0.8)(X, Z) + crater(-9, 40, 2.4, 0.6)(X, Z);
  terrain(-18, 34, 18, 62, M.mud, 1, hStart, 3, 0.8);
  // Erdwälle & Grabenwände
  block(-21, 34, -18, 62, -0.5, 3.4, M.rock, 3); block(18, 34, 21, 62, -0.5, 3.4, M.rock, 3); block(-21, 62, 21, 65, -0.5, 3.4, M.rock, 3);
  wallH(-18, 34, 18, 34, 3.4, M.precast, [[-2, 2, 3.4]], { t: 0.6 });
  for (const x of [-17.6, 17.6]) for (let z = 36; z < 62; z += 2.2) add(new THREE.CylinderGeometry(0.09, 0.11, 3.2, 6), M.woodDark, x + (x < 0 ? 0.35 : -0.35), 1.5, z);
  wall(-17.7, 34.5, -17.7, 61.5, 2.4, M.wood, { t: 0.08, noBlock: true, thru: true }); wall(17.7, 34.5, 17.7, 61.5, 2.4, M.wood, { t: 0.08, noBlock: true, thru: true });
  sandbagRow(-12, 46, -5, 47.5, 3); sandbagRow(5, 44, 12, 42.5, 3); sandbagRow(-3, 58, 3, 58, 2);
  barbedWire(-16, 38, -6, 37); barbedWire(6, 37.5, 16, 38.5);
  SPOTS.start = new THREE.Vector3(0, 0, 55);
  lamp(-10, 2.6, 52, 0xffa860, 6, 14, 0.35); lamp(12, 2.6, 40, 0xffb070, 5, 13, 0.6);
  FIRES.push({ p: new THREE.Vector3(10, hStart(10, 56) + 0.3, 56), s: 1, smoke: true }); lamp(10, 1.4, 56, 0xff7b2e, 7, 14, 0.6);
  SPAWNS.push({ x: -15, z: 60, zone: 1 }, { x: 15, z: 60, zone: 1 }, { x: -15, z: 40, zone: 1 }, { x: 15, z: 38, zone: 1 }, { x: 0, z: 61, zone: 1 });

  // ===== 2 Kaserne ===== x[-24,24] z[-6,34]
  floor(-24, -6, 24, 33.7, 0, M.gravel, 2, 2.5);
  floor(-24, 4, -8, 24, 0.05, M.concreteF, 2, 2); floor(8, -6, 24, 10, 0.05, M.tiles, 2, 1.5);
  // Außenmauer
  wallH(-24, -6, -24, 34, 4, M.precast, [], { t: 0.6 }); wallH(24, -6, 24, 34, 4, M.precast, [[14, 18]], { t: 0.6 });
  wallH(-24, -6, 24, -6, 4, M.precast, [[-12, -8, 3.2], [14, 18]], { t: 0.6 });
  wall(-62, -6, -24, -6, 4, M.rock, { t: 1.2, tile: 3 });
  // Baracke West x[-24,-8] z[4,24]
  wallH(-24, 4, -8, 4, 3.6, M.concrete, [], { t: 0.35 }); wallH(-24, 24, -8, 24, 3.6, M.concrete, [], { t: 0.35 });
  wallH(-8, 4, -8, 24, 3.6, M.concrete, [[12, 15], [6, 8, 2.6, 1.1], [18, 20, 2.6, 1.1]], { t: 0.35 });
  ceiling(-24.2, 3.8, -7.8, 24.2, 3.6, M.concreteD, 2);
  lamp(-16, 3.2, 9, 0xffe0a0, 6, 11, 0.08); lamp(-16, 3.2, 19, 0xffd890, 5, 11, 0.5);
  // Kommandogebäude Ost x[8,24] z[-6,10]
  wallH(8, 10, 24, 10, 3.6, M.painted, [[18, 20, 2.6, 1.1]], { t: 0.35 }); wallH(8, -6, 8, 10, 3.6, M.painted, [[2, 5]], { t: 0.35 });
  ceiling(7.8, -6.2, 24.2, 10.2, 3.6, M.concreteD, 2);
  lamp(16, 3.2, 2, 0xfff0c0, 7, 12, 0.05);
  // Hof
  sandbagRow(-4, 20, 4, 20, 3); sandbagRow(0, 8, 0, 14, 2);
  barbedWire(-6, 28, 6, 28.5);
  lamp(0, 5.5, 26, 0xdfe8ff, 6, 20, 0.04); lamp(-4, 5.5, -2, 0xdfe8ff, 5, 18, 0.3);
  SPAWNS.push({ x: -22, z: 30, zone: 2 }, { x: 22, z: 30, zone: 2 }, { x: 4, z: -4, zone: 2 }, { x: -20, z: 22, zone: 2 }, { x: 22, z: 8, zone: 2 }, { x: -6, z: 0, zone: 2 });

  // ===== 3 Schlachtfeld ===== x[-62,8] z[-60,-6]
  const cr = [crater(-20, -25, 5, 1.4), crater(-40, -15, 4, 1.1), crater(-48, -45, 6, 1.6), crater(-8, -45, 4, 1.2), crater(-30, -52, 3.5, 1), crater(-55, -28, 3, 0.9)];
  const hField = (X, Z) => 0.35 * noise2(X * 0.08, Z * 0.08) + 0.12 * noise2(X * 0.4, Z * 0.4) + cr.reduce((s, f) => s + f(X, Z), 0);
  terrain(-62, -60, 8, -6, M.mud2, 3, hField, 3.5, 1);
  block(-65, -62, -62, -4, -1, 4, M.rock, 3); block(-65, -63, 10, -60, -1, 4, M.rock, 3, { noBlock: true, thru: true });
  wallH(-62, -60, 8, -60, 4, M.rock, [[-46, -40]], { t: 1.2, tile: 3 });
  wallH(8, -60, 8, -6, 4, M.precast, [[-32, -28]], { t: 0.6 });
  tankWreck(-24, -36, 0.7); tankWreck(-52, -12, -1.1);
  // Bunker-Stellung (Pillbox)
  block(-36, -44, -28, -38, 0, 0.1, M.concreteF, 2, { noBlock: true, thru: true });
  wallH(-36, -44, -28, -44, 2.6, M.concrete, [[-34, -30, 2.6, 1.3]], { t: 0.5 }); wallH(-36, -38, -28, -38, 2.6, M.concrete, [[-31, -29]], { t: 0.5 });
  wall(-36, -44, -36, -38, 2.6, M.concrete, { t: 0.5 }); wall(-28, -44, -28, -38, 2.6, M.concrete, { t: 0.5 });
  ceiling(-36.3, -44.3, -27.7, -37.7, 2.6, M.concrete, 2, 0.5);
  sandbagRow(-58, -34, -50, -36, 3); sandbagRow(-14, -18, -6, -22, 3); sandbagRow(-40, -28, -34, -27, 2); sandbagRow(-12, -54, -2, -52, 3);
  barbedWire(-58, -50, -50, -56); barbedWire(-18, -10, -4, -12); barbedWire(-46, -30, -38, -34);
  lamp(-24, 3, -36, 0xff8040, 6, 14, 0.5); lamp(-32, 2.2, -41, 0xffd08a, 4, 9, 0.4);
  FIRES.push({ p: new THREE.Vector3(-10, hField(-10, -30) + 0.3, -30), s: 1.2, smoke: true }); lamp(-10, 1.5, -30, 0xff7a30, 6, 14, 0.7);
  FIRES.push({ p: new THREE.Vector3(-44, hField(-44, -54) + 0.3, -54), s: 0.9, smoke: true });
  SPAWNS.push({ x: -58, z: -8, zone: 3 }, { x: -58, z: -56, zone: 3 }, { x: -30, z: -58, zone: 3 }, { x: 4, z: -56, zone: 3 }, { x: -14, z: -8, zone: 3 }, { x: -40, z: -40, zone: 3 }, { x: 2, z: -22, zone: 3 });

  // ===== 4 Kirche ===== Gelände x[-62,-26] z[-104,-60], Schiff x[-52,-34] z[-98,-66]
  const hChurch = (X, Z) => (X > -53 && X < -33 && Z > -99 && Z < -65) ? -0.05 : 0.15 * noise2(X * 0.15, Z * 0.15);
  terrain(-62, -104, -26, -60, M.mud, 4, hChurch, 3, 1.5);
  block(-65, -107, -62, -58, -1, 4, M.rock, 3); block(-26, -107, -23, -60, -1, 4, M.rock, 3); block(-65, -107, -23, -104, -1, 4, M.rock, 3);
  floor(-52, -98, -34, -66, 0.05, M.stoneF, 4, 2);
  const CH = 9;
  wallH(-52, -66, -34, -66, CH, M.brick, [[-45, -41, 3.4]], { t: 0.8, tile: 2.5 });
  wallH(-52, -98, -34, -98, CH, M.brick, [], { t: 0.8, tile: 2.5 });
  wallH(-52, -98, -52, -66, CH, M.brick, [[-92, -90, 6.5, 2.2], [-84, -82, 6.5, 2.2], [-76, -74, 6.5, 2.2], [-71, -69]], { t: 0.8, tile: 2.5 });
  wallH(-34, -98, -34, -66, CH, M.brick, [[-92, -90, 6.5, 2.2], [-84, -82, 6.5, 2.2], [-76, -74, 6.5, 2.2]], { t: 0.8, tile: 2.5 });
  // Dach (teilweise eingestürzt)
  ceiling(-52.4, -98.4, -33.6, -84, CH, M.slate, 2.5, 0.5); ceiling(-52.4, -76, -33.6, -65.6, CH, M.slate, 2.5, 0.5);
  for (const z of [-92, -84, -76, -70]) { pillar(-48, z + 1, 0.45, CH, M.brick); pillar(-38, z + 1, 0.45, CH, M.brick); }
  for (let z = -88; z <= -70; z += 2.4) { pew(-44.5, z, 4); pew(-39.5 + 0.5, z, 3.2); }
  block(-46, -97, -40, -94.5, 0.05, 0.9, M.stoneF, 1); // Altar-Podest
  lightBeam(-43, CH + 0.2, -80, 3.2, 4.4, CH, 0xa8c4ff, 0.05);
  for (const z of [-91, -83, -75]) { lightBeam(-52.5, 6.4, z, 0.5, 1.6, 6, 0xb8ccff, 0.045, 0, 0.5); }
  lamp(-43, 1.5, -95.5, 0xffb060, 5, 10, 0.25); lamp(-48, 1.3, -72, 0xffa050, 3, 8, 0.4);
  FIRES.push({ p: new THREE.Vector3(-41.5, 1.05, -95.6), s: 0.25 }, { p: new THREE.Vector3(-44.5, 1.05, -95.6), s: 0.25 });
  // Friedhof: Grabsteine
  for (let i = 0; i < 26; i++) {
    const x = rnd(-60, -54), z = rnd(-102, -62); if (i > 13) { const x2 = rnd(-32, -28), z2 = rnd(-102, -62); block(x2 - 0.35, z2 - 0.1, x2 + 0.35, z2 + 0.1, hChurch(x2, z2) - 0.3, hChurch(x2, z2) + rnd(0.7, 1.2), M.concrete, 1); continue; }
    block(x - 0.35, z - 0.1, x + 0.35, z + 0.1, hChurch(x, z) - 0.3, hChurch(x, z) + rnd(0.7, 1.2), M.concrete, 1);
  }
  SPAWNS.push({ x: -58, z: -100, zone: 4 }, { x: -29, z: -100, zone: 4 }, { x: -58, z: -64, zone: 4 }, { x: -29, z: -64, zone: 4 }, { x: -43, z: -100.5, zone: 4 });

  // ===== 5 Maschinenhalle ===== x[10,54] z[-50,-6]
  floor(10, -50, 54, -6, 0.02, M.concreteD, 5, 2.5);
  const MH = 14;
  wallH(10, -50, 54, -50, MH, M.precast, [[30, 34, 3.2]], { t: 0.6, tile: 3 });
  wallH(10, -50, 10, -6, MH, M.precast, [[-32, -28]], { t: 0.6, tile: 3 });
  wallH(54, -50, 54, -6, MH, M.precast, [[-14, -10]], { t: 0.6, tile: 3 });
  wall(24, -6, 54, -6, MH, M.precast, { t: 0.6, tile: 3 }); wall(10, -6, 24, -6, MH - 4, M.precast, { t: 0.6, tile: 3, y0: 4, noBlock: true });
  floor(8, -32, 10.3, -28, 0.02, M.concreteF, 5);
  // Dach mit Oberlichtern
  for (let x = 10; x < 54; x += 11) { ceiling(x, -50.3, x + 7.5, -5.7, MH, M.corr, 3, 0.3); }
  for (let x = 17.5; x < 54; x += 11) { ceiling(x, -50.3, x + 3.5, -40, MH, M.corr, 3, 0.3); ceiling(x, -16, x + 3.5, -5.7, MH, M.corr, 3, 0.3); }
  for (let x = 17.5; x < 54; x += 11) lightBeam(x + 1.75, MH, -28, 1.6, 2.4, MH, 0xb8ccff, 0.035, 0, 0);
  for (let x = 14; x <= 50; x += 12) { pillar(x, -46, 0.5, MH, M.concrete); pillar(x, -10, 0.5, MH, M.concrete); }
  giantMachine(32, -28);
  // Laufstege & Rohre an den Wänden
  for (const z of [-49.4, -6.6]) add(new THREE.CylinderGeometry(0.4, 0.4, 44, 14).rotateZ(Math.PI / 2), M.rust, 32, 9, z);
  lamp(14, 9, -46, 0xffd7a0, 5, 18, 0.2); lamp(50, 9, -10, 0xffd7a0, 5, 18, 0.6); lamp(50, 9, -46, 0xff9060, 4, 16, 0.9);
  SPAWNS.push({ x: 12, z: -48, zone: 5 }, { x: 52, z: -48, zone: 5 }, { x: 52, z: -8, zone: 5 }, { x: 12, z: -8, zone: 5 }, { x: 32, z: -48.5, zone: 5 });

  // ===== 6 Tunnel ===== T1: x[24,44] z[14,18] Rampe 0 -> -6 ; T2: von Halle Ost
  floor(24, 14, 28, 18, 0, M.concreteF, 6);
  ramp(28, 14, 42, 18, 0, -6, 'x', M.concreteF, 6);
  floor(42, 14, 44.2, 18, -6, M.concreteF, 6);
  wall(24, 14, 44, 14, 4, M.rock, { t: 0.6, y0: -6.5 }); wall(24, 18, 44, 18, 4, M.rock, { t: 0.6, y0: -6.5 });
  wall(24, 14, 44, 14, 6.5, M.rock, { t: 0.6, y0: -2.5, noBlock: true }); wall(24, 18, 44, 18, 6.5, M.rock, { t: 0.6, y0: -2.5, noBlock: true });
  for (let x = 24; x < 44; x += 4) { const y = x < 28 ? 0 : x > 42 ? -6 : lerp(0, -6, (x - 28) / 14); ceiling(x, 13.7, x + 4, 18.3, y + 3.2, M.rock, 2.5, 0.6); }
  for (let x = 26; x < 44; x += 4.5) { const y = x < 28 ? 0 : x > 42 ? -6 : lerp(0, -6, (x - 28) / 14); lamp(x, y + 2.8, 16, 0xffc070, 3, 8, x > 35 ? 0.7 : 0.1); }
  // T2: x[54,62] z[-14,-10] (eben), dann x[58,62] z[-10,0] Rampe 0 -> -6
  floor(54, -14, 62, -10, 0, M.grate, 6, 1.5);
  ramp(58, -10, 62, 0.2, 0, -6, 'z', M.grate, 6, 1.5);
  wall(54, -14, 62, -14, 4, M.rock, { t: 0.6 }); wall(54, -10, 58, -10, 4, M.rock, { t: 0.6 }); wall(62, -14, 62, 0, 10.5, M.rock, { t: 0.6, y0: -6.5 });
  wall(58, -10, 58, 0, 10.5, M.rock, { t: 0.6, y0: -6.5 });
  ceiling(54, -14.3, 62.3, -9.7, 3.4, M.rock, 2.5, 0.5); for (let z = -10; z < 0; z += 2.5) ceiling(57.7, z, 62.3, z + 2.5, lerp(0, -6, (z + 10) / 10) + 3.4, M.rock, 2.5, 0.6);
  lamp(58, 2.8, -12, 0xffc070, 3, 9, 0.3); lamp(60, -2.5, -4, 0xff9a50, 3, 9, 0.8);
  SPAWNS.push({ x: 60, z: -13, zone: 6 }, { x: 26, z: 16, zone: 6 });

  // ===== 7 Bunker (unterirdisch, y=-6) ===== x[44,80] z[0,36]
  const BY = -6, BH = 3.6;
  floor(44, 0, 80, 36, BY, M.concreteF, 7, 2);
  wallH(44, 0, 80, 0, BH, M.rebar, [[58, 62]], { t: 0.6, y0: BY }); wallH(44, 36, 80, 36, BH, M.rebar, [[70, 74, 3.0]], { t: 0.6, y0: BY });
  wallH(44, 0, 44, 36, BH, M.rebar, [[14, 18]], { t: 0.6, y0: BY }); wall(80, 0, 80, 36, BH, M.rebar, { t: 0.6, y0: BY });
  ceiling(43.7, -0.3, 80.3, 36.3, BY + BH, M.concrete, 2, 0.5);
  // Innenwände: Labor (x 62-80, z 0-14), Lager (x 44-56, z 24-36), Generatorraum (x 66-80, z 22-36)
  wallH(62, 0, 62, 14, BH, M.painted, [[5, 8]], { t: 0.3, y0: BY }); wallH(62, 14, 80, 14, BH, M.painted, [[70, 73]], { t: 0.3, y0: BY });
  wallH(44, 24, 56, 24, BH, M.painted, [[49, 52]], { t: 0.3, y0: BY }); wallH(56, 24, 56, 36, BH, M.painted, [[28, 31]], { t: 0.3, y0: BY });
  wallH(66, 22, 80, 22, BH, M.painted, [[71, 74]], { t: 0.3, y0: BY }); wallH(66, 22, 66, 36, BH, M.painted, [[30, 33]], { t: 0.3, y0: BY });
  for (const [x, z, f] of [[53, 6, 0.1], [71, 7, 0.05], [50, 30, 0.6], [73, 29, 0.3], [60, 18, 0.15], [75, 18, 0.9], [50, 15, 0.2]]) lamp(x, BY + 3.1, z, 0xfff2d0, 5, 11, f);
  SPAWNS.push({ x: 46, z: 2, zone: 7 }, { x: 78, z: 2, zone: 7 }, { x: 46, z: 34, zone: 7 }, { x: 64, z: 34, zone: 7 }, { x: 78, z: 20, zone: 7 }, { x: 58, z: 20, zone: 7 });

  // ===== 8 Geheimlabor ===== x[64,80] z[36,50]
  floor(64, 36.3, 80, 50, BY, M.tiles, 8, 1.5); floor(70, 35.6, 74, 36.4, BY, M.concreteF, 7, 1.5, { noMesh: true });
  wall(64, 50, 80, 50, BH, M.rebar, { t: 0.6, y0: BY }); wall(64, 36, 64, 50, BH, M.rebar, { t: 0.6, y0: BY }); wall(80, 36, 80, 50, BH, M.rebar, { t: 0.6, y0: BY });
  ceiling(63.7, 35.7, 80.3, 50.3, BY + BH, M.concrete, 2, 0.5);
  lamp(72, BY + 3, 43, 0x9affc8, 6, 14, 0.2, { always: false });
  SPOTS.upgrade = new THREE.Vector3(72, BY, 48.2); SPOTS.wonder = new THREE.Vector3(67, BY, 44);
  SPAWNS.push({ x: 78, z: 48, zone: 8 });

  // ===== 9 Bossarena ===== x[12,52] z[-98,-50]
  const hArena = (X, Z) => { const d = Math.hypot(X - 32, Z - 74); return d < 9 ? -0.6 + d * 0.05 : 0.1 * noise2(X * 0.2, Z * 0.2); };
  terrain(12, -98, 52, -50.3, M.burnt, 9, (X, Z) => hArena(X, -Z), 3, 1);
  block(9, -101, 12, -50, -1, 5, M.rock, 3); block(52, -101, 55, -50, -1, 5, M.rock, 3); block(9, -101, 55, -98, -1, 5, M.rock, 3);
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; pillar(32 + Math.cos(a) * 15, -74 + Math.sin(a) * 15, 0.7, rnd(3.5, 7), M.slate, -0.2); }
  const runes = new THREE.Mesh(new THREE.RingGeometry(7, 7.6, 64), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
  runes.rotation.x = -Math.PI / 2; runes.position.set(32, groundAt(32, -74) + 0.12, -74); sc.add(runes); DYN.push({ fn: t => { runes.material.opacity = 0.45 + Math.sin(t * 2) * 0.2; } });
  lamp(32, 2, -74, 0xff4020, 8, 20, 0.3, { always: true });
  SPOTS.arena = new THREE.Vector3(32, 0, -74);
  SPAWNS.push({ x: 14, z: -96, zone: 9 }, { x: 50, z: -96, zone: 9 }, { x: 32, z: -97, zone: 9 }, { x: 14, z: -52, zone: 9 }, { x: 50, z: -52, zone: 9 });

  // ===== Türen =====
  makeDoor('start', -2, 34, 2, 34, 750, [1, 2], 'rubble', 'Schutt räumen');
  makeDoor('feld', -12, -6, -8, -6, 1000, [2, 3], 'gate', 'Tor zum Schlachtfeld');
  makeDoor('halle', 14, -6, 18, -6, 1000, [2, 5], 'metal', 'Tor zur Maschinenhalle');
  makeDoor('tunnel', 24, 14, 24, 18, 1000, [2, 6, 7], 'metal', 'Tunnel öffnen');
  makeDoor('kirche', -45, -66, -41, -66, 1250, [3, 4], 'wood', 'Kirchentür');
  makeDoor('kirchhof', -46, -60, -40, -60, 750, [3, 4], 'rubble', 'Kirchhof');
  makeDoor('feldhalle', 10, -32, 10, -28, 1250, [3, 5], 'metal', 'Seitentor');
  makeDoor('arena', 30, -50, 34, -50, 2000, [5, 9], 'metal', 'Arena-Tor');
  makeDoor('tunnel2', 54, -14, 54, -10, 1250, [5, 6, 7], 'metal', 'Wartungstunnel');
  makeDoor('labor', 70, 36, 74, 36, 0, [8], 'metal', 'Tresortür (Strom nötig)');
  for (const d of DOORS) if (d.id === 'labor') d.needsPower = true;
  // Durchgang Kirche Seitenausgang zum Friedhof ist offen (Laufwege)

  flush(sc);
  // Requisiten werden in placeProps() gesetzt (nach dem Zusammenführen, weil groundAt bereits gilt)
  placeProps();
  flushProps(sc);
  buildBackdrop();
}

const PARTS = { old_military_crate: /_a$/, metal_trash_can: /^metal_trash_can(_handle_left|_handle_right|_lid)?$/, rock_moss_set_01: /rock0[1-3]$/, wooden_barrels_01: /barrel0[12]$|piece0[1-3]$/, mounted_fluorescent_lights: /_a$/, industrial_caged_sconce: /_a$|mount|elbow|light|pipe_short/ };
function placeProps() {
  const P = (n, x, z, r = 0, o = {}) => prop(n, x, z, r, { ...(PARTS[n] ? { part: PARTS[n] } : {}), ...o });
  const POLE = { part: /^preset_01/, shrink: 0.3 }, POLE2 = { part: /^preset_03/, shrink: 0.3 };
  // Start
  P('wooden_military_crate', -6, 50, 0.3); P('old_military_crate', -7.5, 51.5, 1.2); P('Barrel_01', 14, 48, 0); P('barrel_03', 15, 49, 0.4); P('metal_jerrycan_green', 13.5, 47, 1);
  P('portable_generator', -14, 56, 0.5); P('cement_bag', 3, 60, 0.2); P('old_tyre', -3, 39, 0, { block: false }); P('dead_tree_trunk', -10, 60, 0.4); P('trashbag', 6, 61, 0);
  P('modular_electricity_poles', 16, 59, 0, POLE); P('modular_electricity_poles', -16, 36, 0, POLE2);
  // Kaserne
  P('covered_car', 6, 26, 0.3); P('concrete_road_barrier', -5, 30, 0); P('concrete_road_barrier', 10, 14, 1.5); P('concrete_road_barrier', -2, -2, 0.2);
  P('flood_lights', 0, 25.5, Math.PI, { part: /standing_double_a/ }); P('flood_lights', -4.5, -3, 0.4, { part: /standing_single/ }); P('flood_lights', 16, 6, 2.6, { part: /floor_double_b/, block: false });
  P('wooden_military_crate', 18, 20, 0.2); P('ammo_box', 18.3, 20, 0, { y: groundAt(18, 20) + 0.42, block: false }); P('old_military_crate', 19, 22, 1.2); P('Barrel_01', 22, 26, 0); P('Barrel_01', 22.5, 27, 1);
  P('metal_office_desk', -20, 12, Math.PI / 2); P('vintage_radio_transceiver', -20, 12, Math.PI / 2, { y: 0.8, block: false }); P('steel_frame_shelves_01', -23.4, 18, Math.PI / 2, { s: 0.1 });
  P('metal_stool_01', -18.5, 12.5); P('WoodenTable_01', -14, 20, 0); P('old_gas_mask', -14, 20, 0.6, { y: 0.55, block: false }); P('medical_box', -12, 5, 0.3);
  P('metal_office_desk', 20, -3, 0); P('binoculars', 20, -3, 0.5, { y: 0.8, block: false }); P('tool_cart', 11, 7, 0.4); P('utility_box_01', 23.5, 4, -Math.PI / 2);
  // Schlachtfeld
  P('dead_tree_trunk_02', -40, -22, 0.7); P('dead_tree_trunk_02', -14, -50, 2.1); P('rock_moss_set_01', -56, -40, 1); P('tree_stump_01', -6, -14, 0.5); P('tree_stump_01', -50, -54, 2);
  P('covered_car', -2, -36, 1.2); P('rusted_wheel_rim_01', -22, -30, 0, { block: false }); P('old_tyre', -26, -31, 0.7, { block: false });
  P('wooden_military_crate', -32, -40, 0.1); P('ammo_box', -33, -42, 0.6); P('stick_grenade', -32.5, -40, 0.8, { y: groundAt(-32, -40) + 0.42, block: false });
  P('portable_searchlight', -11, -20, 0.6, { y: groundAt(-11, -20) + 0.6, block: false }); P('Barrel_01', -45, -42, 0.2); P('wooden_barrels_01', -8, -24, 0.6);
  P('modular_electricity_poles', -30, -20, 0.5, POLE); P('modular_electricity_poles', -58, -26, 0.5, POLE2);
  // Kirche
  P('gothic_statue', -43, -96, 0, { y: 0.9, s: 1.1 }); P('gothic_statue', -55, -66, 0.8, { s: 0.9 });
  P('wooden_crate_01', -36, -96, 0.3); P('trashbag', -50, -64, 0); P('dead_tree_trunk', -30, -80, 1.4); P('tree_stump_01', -58, -90, 0.2);
  // Maschinenhalle
  P('old_military_compressor', 14, -20, 0); P('old_drill_press', 13, -40, 1.5); P('tool_cart', 22, -46, 0); P('portable_generator', 46, -20, 0.6);
  P('propane_tank', 50, -30, 0); P('propane_tank', 50.6, -31, 0); P('wooden_military_crate', 40, -44, 0.2); P('steel_frame_shelves_01', 53.2, -36, -Math.PI / 2, { s: 0.1 });
  P('metal_trash_can', 20, -8, 0); P('Barrel_01', 44, -8, 0); P('barrel_03', 45, -9, 0);
  // Bunker / Labor
  P('metal_office_desk', 70, 4, 0); P('vintage_microscope', 69.5, 4, 0.3, { y: BYv() + 0.8, block: false }); P('chemistry_set', 71, 4.2, 0, { y: BYv() + 0.8, block: false });
  P('metal_office_desk', 76, 10, Math.PI / 2); P('chemistry_set', 76, 10, 0.5, { y: BYv() + 0.8, block: false }); P('medical_box', 65, 12, 0.3, { y: BYv() });
  P('steel_frame_shelves_01', 45, 30, Math.PI / 2, { s: 0.1, y: BYv() }); P('steel_frame_shelves_01', 52, 35, 0, { s: 0.1, y: BYv() });
  P('wooden_military_crate', 50, 28, 0, { y: BYv() }); P('old_military_crate', 53, 32, 1, { y: BYv() }); P('ammo_box', 48, 34, 0, { y: BYv() });
  P('portable_generator', 72, 30, 0, { y: BYv() }); P('utility_box_01', 79.5, 26, -Math.PI / 2, { y: BYv() }); P('metal_toolbox', 70, 34, 0, { y: BYv(), block: false });
  P('metal_office_desk', 68, 48, Math.PI, { y: BYv() }); P('vintage_radio_transceiver', 68, 48, Math.PI, { y: BYv() + 0.8, block: false });
  // Arena
  P('rock_moss_set_01', 16, -90, 0.3); P('rock_moss_set_01', 48, -58, 2); P('dead_tree_trunk_02', 46, -92, 0.4);
}
const BYv = () => -6;

// Hintergrund: ferne Silhouetten, Berge, Türme
function buildBackdrop() {
  const m = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 1, fog: true });
  const g = [];
  for (let i = 0; i < 70; i++) {
    const a = i / 70 * TAU, r = rnd(150, 210), h = rnd(8, 40);
    const geo = new THREE.BoxGeometry(rnd(8, 26), h, rnd(8, 20)); geo.translate(Math.cos(a) * r + 8, h / 2 - 2, Math.sin(a) * r - 20); g.push(geo.toNonIndexed());
  }
  for (let i = 0; i < 8; i++) { const a = rnd(TAU), r = rnd(120, 170); const geo = new THREE.CylinderGeometry(1.5, 3, rnd(40, 70), 8); geo.translate(Math.cos(a) * r, 25, Math.sin(a) * r); g.push(geo.toNonIndexed()); }
  const hills = new THREE.Mesh(mergeGeometries(g.map(x => { for (const k of Object.keys(x.attributes)) if (!['position', 'normal'].includes(k)) x.deleteAttribute(k); return x; })), m);
  G.scene.add(hills);
  // Boden außerhalb
  const outer = new THREE.Mesh(new THREE.RingGeometry(60, 400, 48, 1), new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.set(8, -0.6, -20); G.scene.add(outer);
}

// ---------- Dynamik je Bild ----------
export function updateWorld(dt, t) {
  for (const d of DYN) d.fn(t, dt);
  for (const d of DOORS) if (d.open && d.anim !== undefined && d.anim < 1) {
    d.anim = Math.min(1, d.anim + dt * 0.8);
    const k = d.anim;
    if (d.kind === 'rubble') { d.obj.position.y = d.y0 - k * k * 2.2; d.obj.scale.set(1 + k * 0.15, 1 - k * 0.5, 1 + k * 0.15); if (k >= 1) d.obj.visible = false; }
    else { d.obj.position.y = d.pos.y - 1.2 + (k * k) * 3.2; if (k >= 1) d.obj.visible = false; }
  }
}
