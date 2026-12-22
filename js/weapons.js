// Dead Ground – Waffen: 3D-Modelle, Hände/Arme, Animationen, Skins, Schießen, Treffer, Zielhilfe
import { THREE, G, TEX, clamp, lerp, damp, smooth, rnd, pick, TAU, canvasTex, fbmT, noise2, Q, tmpV, tmpV2 } from './core.js';
import { MODELS, cloneModel, getEnv } from './assets.js';
import { rayGrid, groundAt, cellIdx, ceilY } from './world.js';
import { I } from './input.js';
import { P, camDir } from './player.js';
import { impact, tracerLine, muzzleWorld, bloodHit, explosion, bolt, FX, sparks, glowPuff } from './fx.js';
import { ZB, raycastZombies, damageZombie } from './zombies.js';
import { GAME, gameMods } from './game.js';

// ---------- Waffendaten ----------
export const WDEF = {
  pistole: { name: 'P08 Luger', cls: 'Pistole', dmg: 70, rpm: 400, mag: 8, res: 40, reload: 1.5, spread: 0.004, hip: 0.022, recoil: 0.028, range: 70, pierce: 1, adsFov: 58, snd: 'pistol', up: 'Höllenhund P08', price: 0, upFx: 'explo' },
  revolver: { name: 'Revolver .44', cls: 'Pistole', dmg: 230, rpm: 150, mag: 6, res: 30, reload: 2.3, spread: 0.003, hip: 0.03, recoil: 0.06, range: 90, pierce: 2, adsFov: 55, snd: 'revolver', up: 'Richter .44', price: 0 },
  mp: { name: 'MP-40 Maschinenpistole', cls: 'Maschinenpistole', dmg: 48, rpm: 720, auto: true, mag: 32, res: 96, reload: 2.0, spread: 0.012, hip: 0.035, recoil: 0.012, range: 60, pierce: 1, adsFov: 58, snd: 'smg', up: 'Wespenschwarm', price: 1000 },
  sturm: { name: 'Sturmgewehr 44', cls: 'Sturmgewehr', dmg: 75, rpm: 560, auto: true, mag: 30, res: 90, reload: 2.3, spread: 0.006, hip: 0.035, recoil: 0.016, range: 110, pierce: 2, adsFov: 52, snd: 'ar', up: 'Sturmbringer', price: 1400 },
  flinte: { name: 'Grabenflinte', cls: 'Schrotflinte', dmg: 55, pellets: 8, rpm: 75, mag: 6, res: 30, reload: 0.5, shell: true, spread: 0.05, hip: 0.07, recoil: 0.07, range: 30, pierce: 1, adsFov: 62, snd: 'shotgun', up: 'Grabräumer', price: 1500 },
  mg: { name: 'MG-42 Sturmwalze', cls: 'Leichtes MG', dmg: 85, rpm: 650, auto: true, mag: 49, res: 125, reload: 4.2, spread: 0.01, hip: 0.045, recoil: 0.015, range: 110, pierce: 2, adsFov: 54, snd: 'lmg', up: 'Knochensäge', price: 0, slow: 0.88 },
  repetier: { name: 'Repetiergewehr K98', cls: 'Scharfschützengewehr', dmg: 520, rpm: 50, mag: 5, res: 25, reload: 2.8, spread: 0.0005, hip: 0.06, recoil: 0.09, range: 200, pierce: 4, adsFov: 20, scope: true, headMul: 4, snd: 'sniper', bolt: true, up: 'Totenwache', price: 500 },
  rakete: { name: 'Raketenwerfer', cls: 'Schwere Spezialwaffe', dmg: 1400, rpm: 45, mag: 1, res: 8, reload: 2.6, spread: 0.002, hip: 0.01, recoil: 0.11, range: 200, rocket: true, radius: 4.5, adsFov: 55, snd: 'rocket', up: 'Weltenbrand', price: 0, slow: 0.9 },
  blitz: { name: 'Blitzwerfer', cls: 'Wunderwaffe', dmg: 4000, rpm: 85, mag: 8, res: 52, upMag: 12, upRes: 128, reload: 2.6, spread: 0, hip: 0, recoil: 0.05, range: 45, chain: 6, adsFov: 58, snd: 'zapgun', up: 'Donnergott', price: 0, wonder: true },
  strahl: { name: 'Strahlenpistole', cls: 'Wunderwaffe', dmg: 1500, rpm: 190, mag: 20, res: 160, upMag: 40, upRes: 240, reload: 3.0, spread: 0.002, hip: 0.012, recoil: 0.035, range: 120, plasma: true, radius: 2.6, adsFov: 56, snd: 'raygun', up: 'Atomstrahler', price: 0, wonder: true, rl: 'cell' },
  frost: { name: 'Frostkanone', cls: 'Wunderwaffe', dmg: 1100, rpm: 160, mag: 20, res: 160, upMag: 40, upRes: 240, reload: 3.2, spread: 0.002, hip: 0.012, recoil: 0.03, range: 120, plasma: true, frost: 3.5, radius: 3.2, adsFov: 56, snd: 'frostgun', up: 'Eiszeit', price: 0, wonder: true, rl: 'tank' },
};
export const BOX_POOL = ['mp', 'sturm', 'flinte', 'mg', 'repetier', 'revolver', 'rakete', 'blitz', 'strahl', 'frost'];
export const SKINS = [
  { id: 'militaer', name: 'Militärisch', lvl: 1 }, { id: 'dunkelstahl', name: 'Dunkelstahl', lvl: 2 }, { id: 'rost', name: 'Rost', lvl: 4 },
  { id: 'wueste', name: 'Wüste', lvl: 6 }, { id: 'schnee', name: 'Schnee', lvl: 9 }, { id: 'blutrot', name: 'Blutrot', lvl: 12 },
  { id: 'elektrisch', name: 'Elektrisch', lvl: 16 }, { id: 'elementar', name: 'Elementar', lvl: 20 }, { id: 'gold', name: 'Gold', lvl: 25 }, { id: 'legendaer', name: 'Legendär', lvl: 30 },
];

// Inventar
export const INV = { slots: [], cur: 0 };
export const cur = () => INV.slots[INV.cur];
export function stat(w, k) {
  const d = WDEF[w.id]; let v = d[k];
  if (w.up) {
    if (k === 'dmg') v *= w.id === 'blitz' ? 1.6 : w.id === 'rakete' ? 1.8 : 2.2;
    if (k === 'mag') v = d.upMag ?? (w.id === 'rakete' ? 3 : Math.round(v * 1.5)); if (k === 'res') v = d.upRes ?? Math.round(v * 1.6);
    if (k === 'rpm') v *= 1.12; if (k === 'pierce') v = (v || 1) + 1; if (k === 'chain') v = 10; if (k === 'radius') v *= 1.3; if (k === 'frost') v *= 1.6;
    if (k === 'reload') v *= 0.85;
  }
  return v;
}
export function wName(w) { return w.up ? WDEF[w.id].up : WDEF[w.id].name; }

// ---------- Materialien ----------
const MAT = {};
const animMats = [];
function camo(cols, scale = 6, seed = 0) {
  return canvasTex(256, (u, v) => { const n1 = fbmT(u * scale + seed, v * scale, 3, scale), n2 = fbmT(u * scale * 1.7 + 9 + seed, v * scale * 1.7, 3, Math.round(scale * 1.7)); const k = n1 > 0.12 ? 0 : n2 > 0.05 ? 1 : n1 < -0.15 ? 3 : 2; const c = cols[k]; const g = fbmT(u * 64, v * 64, 2, 64) * 14; return [c[0] + g, c[1] + g, c[2] + g, 0]; }).map;
}
function lines(col, bg, seed = 1) {
  return canvasTex(256, (u, v) => { const n = fbmT(u * 5 + seed, v * 5, 4, 5); const s = Math.abs(Math.sin(n * 18)); const k = s < 0.12 ? 1 : s < 0.3 ? 0.3 : 0; return [bg[0] + (col[0] - bg[0]) * k, bg[1] + (col[1] - bg[1]) * k, bg[2] + (col[2] - bg[2]) * k, 0]; }).map;
}
function initMats() {
  const mn = TEX.metal_plate_n?.clone(); if (mn) { mn.repeat.set(3, 3); mn.needsUpdate = true; }
  const wd = TEX.worn_planks_d?.clone(), wn = TEX.worn_planks_n?.clone(); if (wd) { wd.repeat.set(1, 0.35); wd.needsUpdate = true; wn.repeat.set(1, 0.35); wn.needsUpdate = true; }
  MAT.steel = new THREE.MeshStandardMaterial({ color: 0x2c2e31, metalness: 0.9, roughness: 0.38, normalMap: mn, normalScale: new THREE.Vector2(0.25, 0.25) });
  MAT.dark = new THREE.MeshStandardMaterial({ color: 0x18191b, metalness: 0.7, roughness: 0.55, normalMap: mn, normalScale: new THREE.Vector2(0.15, 0.15) });
  MAT.olive = new THREE.MeshStandardMaterial({ color: 0x3e4233, metalness: 0.55, roughness: 0.55, normalMap: mn, normalScale: new THREE.Vector2(0.3, 0.3) });
  MAT.wood = new THREE.MeshStandardMaterial({ color: 0xa8714a, map: wd, normalMap: wn, roughness: 0.55, metalness: 0 });
  MAT.bake = new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.6 });
  MAT.brass = new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 1, roughness: 0.3 });
  MAT.copper = new THREE.MeshStandardMaterial({ color: 0xc2673a, metalness: 1, roughness: 0.32 });
  MAT.rubber = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.9 });
  MAT.grate = new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 0.85, roughness: 0.5, map: TEX.metal_grate_rusty_d, side: THREE.DoubleSide });
  MAT.glow = new THREE.MeshStandardMaterial({ color: 0x9fe6ff, emissive: 0x3cb4ff, emissiveIntensity: 3, roughness: 0.2, transparent: true, opacity: 0.9 });
  MAT.glass = new THREE.MeshStandardMaterial({ color: 0x88aacc, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.35 });
  MAT.warhead = new THREE.MeshStandardMaterial({ color: 0x4a5236, metalness: 0.5, roughness: 0.5 });
  const gl = canvasTex(128, (u, v) => { const n = fbmT(u * 10, v * 10, 4, 10); const c = 78 + n * 34; return [c * 1.05, c * 0.85, c * 0.7, n]; }, { normal: 6 });
  MAT.glove = new THREE.MeshStandardMaterial({ map: gl.map, normalMap: gl.normal, roughness: 0.75, color: 0x8a7a6a });
  const sl = canvasTex(256, (u, v) => { const n1 = fbmT(u * 6, v * 6, 3, 6); const k = n1 > 0.15 ? [72, 70, 50] : n1 < -0.12 ? [40, 44, 32] : [88, 92, 66]; const wv = Math.sin(u * 256 * 1.6) * Math.sin(v * 256 * 1.6) * 6; return [k[0] + wv, k[1] + wv, k[2] + wv, wv / 6]; }, { normal: 2 });
  MAT.sleeve = new THREE.MeshStandardMaterial({ map: sl.map, normalMap: sl.normal, roughness: 0.95, side: THREE.DoubleSide });
  MAT.skinTex = {
    wueste: camo([[178, 152, 108], [150, 122, 84], [120, 98, 66], [196, 176, 134]], 5, 3),
    schnee: camo([[226, 230, 234], [180, 186, 194], [120, 126, 136], [240, 242, 245]], 6, 7),
    blutrot: canvasTex(256, (u, v) => { const n = fbmT(u * 7, v * 7, 4, 7); const s = n > 0.18 ? 0.35 : 1; return [120 * s, 14 * s, 16 * s, 0]; }).map,
    elektrisch: lines([90, 200, 255], [0, 0, 0], 2), elementar: lines([255, 140, 40], [0, 0, 0], 5),
    legendaer: canvasTex(256, (u, v) => { const n = fbmT(u * 8, v * 8, 4, 8); const k = Math.abs(Math.sin(n * 22)) < 0.1 ? 1 : 0; const st = Math.random() < 0.004 ? 1 : 0; return [k * 180 + st * 255, k * 120 + st * 220, k * 255 + st * 150, 0]; }).map,
    verstaerkt: lines([190, 90, 255], [0, 0, 0], 9),
  };
}
export function skinMat(base, skin, up) {
  const m = base.clone(); m.userData = { skin };
  const T = MAT.skinTex;
  switch (skin) {
    case 'dunkelstahl': m.color.set(0x262c38); m.metalness = 0.95; m.roughness = 0.22; m.map = null; break;
    case 'rost': m.map = TEX.rusty_metal_02_d; m.normalMap = TEX.rusty_metal_02_n; m.color.set(0xffffff); m.metalness = 0.55; m.roughness = 0.8; break;
    case 'wueste': m.map = T.wueste; m.color.set(0xffffff); m.metalness = 0.15; m.roughness = 0.7; break;
    case 'schnee': m.map = T.schnee; m.color.set(0xffffff); m.metalness = 0.1; m.roughness = 0.55; break;
    case 'blutrot': m.map = T.blutrot; m.color.set(0xffffff); m.metalness = 0.75; m.roughness = 0.3; break;
    case 'elektrisch': m.map = null; m.color.set(0x0e1118); m.metalness = 0.85; m.roughness = 0.3; m.emissiveMap = T.elektrisch; m.emissive = new THREE.Color(0x46b4ff); m.emissiveIntensity = 2; m.userData.anim = 'elec'; break;
    case 'elementar': m.map = null; m.color.set(0x1a0d08); m.metalness = 0.6; m.roughness = 0.4; m.emissiveMap = T.elementar; m.emissive = new THREE.Color(0xff7a20); m.emissiveIntensity = 2.2; m.userData.anim = 'elem'; break;
    case 'gold': m.map = null; m.color.set(0xffc35a); m.metalness = 1; m.roughness = 0.18; break;
    case 'legendaer': m.map = null; m.color.set(0x120c1a); m.metalness = 0.9; m.roughness = 0.25; m.emissiveMap = T.legendaer; m.emissive = new THREE.Color(0xd8a0ff); m.emissiveIntensity = 2; m.userData.anim = 'leg'; break;
  }
  if (up && !m.emissiveMap) { m.emissiveMap = T.verstaerkt; m.emissive = new THREE.Color(0xa050ff); m.emissiveIntensity = 1.6; m.userData.anim = 'up'; }
  if (m.emissiveMap) { m.emissiveMap = m.emissiveMap.clone(); m.emissiveMap.wrapS = m.emissiveMap.wrapT = THREE.RepeatWrapping; m.emissiveMap.needsUpdate = true; animMats.push(m); }
  return m;
}

// ---------- Geometrie-Helfer (vorne = -Z) ----------
function rrect(w, h, r) { const s = new THREE.Shape(); const x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
function rbox(w, h, d, mat, x, y, z, r = 0.004) {
  const rr = Math.min(r, w / 2.2, h / 2.2);
  const g = new THREE.ExtrudeGeometry(rrect(w - rr, h - rr, rr * 0.8), { depth: Math.max(0.001, d - rr), bevelEnabled: true, bevelSize: rr * 0.5, bevelThickness: rr * 0.5, bevelSegments: 1, curveSegments: 3 });
  g.translate(0, 0, -(d - rr) / 2); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); return m;
}
function tube(r1, r2, z0, z1, mat, x = 0, y = 0, seg = 16, open = false) { const g = new THREE.CylinderGeometry(r1, r2, Math.abs(z1 - z0), seg, 1, open); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set(x, y, (z0 + z1) / 2); return m; }
// Seitenprofil: Punkte [z, y] (z nach hinten positiv), Breite in x
function profile(pts, width, mat, r = 0.003) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: width - r * 2, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 1 });
  g.translate(0, 0, -(width - r * 2) / 2); g.rotateY(-Math.PI / 2); // Form-x -> +z
  return new THREE.Mesh(g, mat);
}

// ---------- Waffenmodelle ----------
function build(id, skin, up) {
  const g = new THREE.Group(); const S = (m) => skinMat(m, skin, up);
  const sk = S(MAT.olive), st = S(MAT.steel), wd = skin === 'militaer' && !up ? MAT.wood : S(MAT.wood);
  const W = { group: g, parts: {}, id };
  const add = (m, tag) => { g.add(m); if (tag) W.parts[tag] = m; return m; };
  if (id === 'pistole' && MODELS.p08) {
    // P08 Luger (Low-Poly P08 Luger von TastyTony, CC-BY 4.0): Gehäuse, Kniegelenk+Lauf, Magazin
    const src = MODELS.p08; const pm = mn => mn === 'Material.008' ? S(MAT.bake) : /Material\.0(09|10|11)/.test(mn) ? MAT.brass : /Material\.00[23]/.test(mn) ? S(MAT.dark) : st;
    const part = n => { const o = src.getObjectByName('part_' + n).clone(true); o.traverse(m => { if (m.isMesh) m.material = pm(m.material.name); }); return o; };
    const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; inner.position.z = -0.065;
    inner.add(part('body')); const tg = part('toggle'); inner.add(tg); g.add(inner); W.parts.slide = tg; W.slideAmt = 0.008;
    const mw = new THREE.Group(); const mi = new THREE.Group(); mi.rotation.y = Math.PI / 2; mi.position.z = -0.065; mi.add(part('mag')); mw.add(mi); g.add(mw); W.parts.mag = mw; W.magHome = mw.position.clone();
    W.muzzle = new THREE.Vector3(0, 0.057, -0.18); W.sightY = 0.074;
    W.hands = { R: { p: [0.0, -0.015, 0.028], r: [0.3, 0, 0] }, L: { p: [-0.02, -0.032, 0.022], r: [0.3, 0.6, 0.25] } };
    W.hip = [0.1, -0.125, -0.32]; W.ads = [0, -0.074, -0.34];
  } else if (id === 'pistole') {
    const inner = cloneModel('service_pistol', /_a$/); inner.rotation.y = Math.PI / 2;
    const src = MODELS.service_pistol; inner.children.forEach(c => { const o = src.children.find(s => s.name === c.name); if (o) c.position.copy(o.position); });
    inner.traverse(o => { if (o.isMesh) o.material = S(o.material); });
    g.add(inner); W.parts.slide = inner.children.find(c => /slide/.test(c.name));
    const mag = cloneModel('service_pistol', /magazine_loaded/); mag.traverse(o => { if (o.isMesh) o.material = S(o.material); }); mag.rotation.y = Math.PI / 2;
    const mw = new THREE.Group(); mw.add(mag); mw.position.set(0, -0.01, 0.025); g.add(mw); W.parts.mag = mw; W.magHome = mw.position.clone();
    W.muzzle = new THREE.Vector3(0, 0.055, -0.18); W.sightY = 0.083;
    W.hands = { R: { p: [0.0, -0.015, 0.028], r: [0.3, 0, 0] }, L: { p: [-0.02, -0.032, 0.022], r: [0.3, 0.6, 0.25] } };
    W.hip = [0.1, -0.125, -0.32]; W.ads = [0, -0.083, -0.34];
  } else if (id === 'revolver') {
    add(rbox(0.026, 0.05, 0.11, st, 0, 0.035, -0.01, 0.006));
    const cyl = new THREE.Group(); cyl.add(tube(0.022, 0.022, -0.02, 0.025, st, 0, 0, 18));
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; cyl.add(tube(0.005, 0.005, -0.021, 0.026, MAT.dark, Math.cos(a) * 0.022, Math.sin(a) * 0.022, 6)); }
    cyl.position.set(0, 0.033, -0.01); add(cyl, 'cyl');
    add(tube(0.009, 0.009, -0.06, -0.2, st, 0, 0.045, 14)); add(rbox(0.012, 0.012, 0.14, st, 0, 0.035, -0.13, 0.003));
    add(rbox(0.004, 0.012, 0.008, st, 0, 0.058, -0.195));
    const grip = rbox(0.03, 0.1, 0.04, wd, 0, -0.03, 0.045, 0.01); grip.rotation.x = 0.35; add(grip);
    add(rbox(0.006, 0.02, 0.012, st, 0, 0.065, 0.04));
    W.muzzle = new THREE.Vector3(0, 0.045, -0.21); W.sightY = 0.064;
    W.hands = { R: { p: [0.003, -0.025, 0.05], r: [0.4, 0, 0] }, L: { p: [-0.022, -0.04, 0.045], r: [0.4, 0.6, 0.25] } };
    W.hip = [0.11, -0.115, -0.32]; W.ads = [0, -0.064, -0.33];
  } else if (id === 'mp' && MODELS.mp40) {
    // MP40: „WW2 German MP40“ von Tactical_Gamer (Tactical_Beard), CC-BY 4.0
    const src = MODELS.mp40; const sc = 0.8;
    const wrap = n => { const w = new THREE.Group(); const t = new THREE.Group(); t.rotation.y = Math.PI / 2; t.scale.setScalar(sc); t.position.set(0, -0.02, -0.003); const o = src.getObjectByName(n).clone(true); o.traverse(m => { if (m.isMesh) m.material = S(m.material); }); t.add(o); w.add(t); g.add(w); return w; };
    wrap('body'); const mw = wrap('mag'); W.parts.mag = mw; W.magHome = mw.position.clone(); W.parts.bolt = wrap('bolt');
    W.muzzle = new THREE.Vector3(0, 0.04, -0.255); W.sightY = 0.058;
    W.hands = { R: { p: [0.003, -0.035, 0.085], r: [0.35, 0, 0] }, L: { p: [-0.004, -0.03, -0.1], r: [0.15, 0.3, 0.1] } };
    W.hip = [0.11, -0.11, -0.3]; W.ads = [0, -0.058, -0.29];
  } else if (id === 'mp') {
    add(tube(0.02, 0.02, 0.12, -0.17, sk, 0, 0.03, 18));
    add(tube(0.011, 0.011, -0.17, -0.33, st, 0, 0.03, 12)); add(tube(0.014, 0.014, -0.17, -0.22, MAT.dark, 0, 0.026, 12));
    add(rbox(0.024, 0.03, 0.16, MAT.rubber, 0, 0.003, -0.05, 0.008));
    add(rbox(0.03, 0.032, 0.05, sk, 0, 0.0, -0.1, 0.004));
    const mw = new THREE.Group(); mw.add(rbox(0.022, 0.2, 0.03, st, 0, -0.1, -0.1, 0.003)); add(mw, 'mag'); W.magHome = mw.position.clone();
    const pg = rbox(0.028, 0.1, 0.04, MAT.bake, 0, -0.04, 0.08, 0.01); pg.rotation.x = 0.3; add(pg);
    add(rbox(0.006, 0.02, 0.02, st, 0, 0.058, -0.32)); add(rbox(0.016, 0.016, 0.02, st, 0, 0.055, 0.09));
    add(tube(0.004, 0.004, 0.1, 0.38, st, 0.016, 0.0, 6)); add(tube(0.004, 0.004, 0.1, 0.38, st, -0.016, 0.0, 6)); add(rbox(0.05, 0.05, 0.012, st, 0, -0.01, 0.39, 0.006));
    add(rbox(0.03, 0.008, 0.008, st, -0.025, 0.04, 0.05, 0.002), 'bolt');
    W.muzzle = new THREE.Vector3(0, 0.03, -0.34); W.sightY = 0.065;
    W.hands = { R: { p: [0.003, -0.035, 0.085], r: [0.35, 0, 0] }, L: { p: [-0.004, -0.03, -0.1], r: [0.15, 0.3, 0.1] } };
    W.hip = [0.11, -0.11, -0.3]; W.ads = [0, -0.065, -0.29];
  } else if (id === 'sturm') {
    add(rbox(0.04, 0.06, 0.32, sk, 0, 0.02, 0.0, 0.006));
    add(rbox(0.036, 0.03, 0.2, sk, 0, 0.022, -0.25, 0.008));
    add(tube(0.008, 0.008, -0.33, -0.5, st, 0, 0.03, 12)); add(tube(0.006, 0.006, -0.12, -0.38, st, 0, 0.06, 8));
    add(tube(0.012, 0.012, -0.48, -0.53, MAT.dark, 0, 0.03, 12));
    add(rbox(0.006, 0.03, 0.012, st, 0, 0.065, -0.47)); add(rbox(0.024, 0.014, 0.05, st, 0, 0.058, -0.05));
    add(profile([[0.16, 0.05], [0.47, 0.03], [0.47, -0.08], [0.16, -0.01]], 0.036, wd));
    const curve = new THREE.Group(); for (let i = 0; i < 5; i++) { const s = rbox(0.026, 0.045, 0.034, st, 0, -0.02 - i * 0.04, -0.07 - i * i * 0.004, 0.003); s.rotation.x = -i * 0.08; curve.add(s); }
    const mw = new THREE.Group(); mw.add(curve); add(mw, 'mag'); W.magHome = mw.position.clone();
    const pg = rbox(0.028, 0.09, 0.04, MAT.bake, 0, -0.04, 0.1, 0.01); pg.rotation.x = 0.28; add(pg);
    add(rbox(0.008, 0.012, 0.03, st, 0.024, 0.03, 0.02), 'bolt');
    W.muzzle = new THREE.Vector3(0, 0.03, -0.54); W.sightY = 0.072;
    W.hands = { R: { p: [0.003, -0.03, 0.105], r: [0.35, 0, 0] }, L: { p: [-0.005, -0.005, -0.25], r: [1.4, 0, 0] } };
    W.hip = [0.12, -0.115, -0.32]; W.ads = [0, -0.072, -0.25];
  } else if (id === 'flinte') {
    add(rbox(0.036, 0.055, 0.17, st, 0, 0.02, 0.0, 0.006));
    add(tube(0.011, 0.011, -0.08, -0.62, st, 0, 0.035, 14)); add(tube(0.009, 0.009, -0.08, -0.5, st, 0, 0.012, 12));
    add(tube(0.017, 0.017, -0.1, -0.5, MAT.grate, 0, 0.036, 14, true));
    const pump = new THREE.Group(); pump.add(tube(0.019, 0.019, -0.2, -0.36, wd, 0, 0.012, 14)); for (let i = 0; i < 6; i++) pump.add(tube(0.0195, 0.0195, -0.22 - i * 0.025, -0.23 - i * 0.025, MAT.bake, 0, 0.012, 14));
    add(pump, 'pump');
    add(profile([[0.08, 0.04], [0.42, 0.0], [0.42, -0.11], [0.12, -0.03], [0.08, -0.02]], 0.034, wd));
    add(rbox(0.005, 0.008, 0.008, MAT.brass, 0, 0.05, -0.6));
    W.muzzle = new THREE.Vector3(0, 0.035, -0.63); W.sightY = 0.054;
    W.hands = { R: { p: [0.003, -0.015, 0.1], r: [0.5, 0, 0] }, L: { p: [0, -0.005, -0.28], r: [1.45, 0, 0] } };
    W.hip = [0.12, -0.12, -0.3]; W.ads = [0, -0.054, -0.24];
  } else if (id === 'mg') {
    add(rbox(0.045, 0.075, 0.34, sk, 0, 0.02, 0.0, 0.006));
    add(tube(0.022, 0.022, -0.17, -0.55, MAT.grate, 0, 0.03, 16, true)); add(tube(0.008, 0.008, -0.17, -0.66, st, 0, 0.03, 10));
    add(tube(0.017, 0.012, -0.62, -0.7, MAT.dark, 0, 0.03, 12));
    for (const s of [-1, 1]) add(tube(0.005, 0.005, -0.5, -0.25, st, s * 0.02, -0.0, 6));
    add(profile([[0.17, 0.05], [0.48, 0.02], [0.48, -0.08], [0.17, -0.02]], 0.04, MAT.bake));
    const box = new THREE.Group(); box.add(rbox(0.07, 0.11, 0.11, MAT.olive, -0.065, -0.06, -0.04, 0.006)); box.add(rbox(0.04, 0.012, 0.05, st, -0.03, 0.01, -0.04)); add(box, 'mag'); W.magHome = box.position.clone();
    for (let i = 0; i < 6; i++) add(rbox(0.006, 0.008, 0.03, MAT.brass, -0.03 + i * 0.008, 0.03 - i * 0.004, -0.04));
    const pg = rbox(0.03, 0.09, 0.04, MAT.bake, 0, -0.05, 0.12, 0.01); pg.rotation.x = 0.3; add(pg);
    add(rbox(0.012, 0.012, 0.06, st, 0, 0.068, -0.1)); add(rbox(0.006, 0.03, 0.01, st, 0, 0.075, -0.6));
    add(rbox(0.012, 0.012, 0.04, st, 0.028, 0.04, -0.02), 'bolt');
    W.muzzle = new THREE.Vector3(0, 0.03, -0.71); W.sightY = 0.082;
    W.hands = { R: { p: [0.003, -0.04, 0.125], r: [0.35, 0, 0] }, L: { p: [-0.02, -0.03, -0.14], r: [1.2, 0.3, 0.3] } };
    W.hip = [0.13, -0.13, -0.33]; W.ads = [0, -0.082, -0.25];
  } else if (id === 'repetier') {
    const inner = cloneModel('bolt_action_rifle_7_62', /scope|_wrap$|7_62$|bolt_a|trigger/); inner.rotation.y = Math.PI / 2;
    const src = MODELS.bolt_action_rifle_7_62; inner.children.forEach(c => { const o = src.children.find(s => s.name === c.name); if (o) c.position.copy(o.position); });
    inner.traverse(o => { if (o.isMesh) o.material = S(o.material); });
    g.add(inner); W.parts.bolt = inner.children.find(c => /bolt_a/.test(c.name));
    W.muzzle = new THREE.Vector3(0, 0.03, -0.6); W.sightY = 0.071;
    W.hands = { R: { p: [0.003, -0.05, 0.33], r: [0.45, 0, 0] }, L: { p: [0, -0.06, -0.12], r: [1.45, 0, 0] } };
    W.hip = [0.12, -0.1, -0.42]; W.ads = [0, -0.071, -0.42];
  } else if (id === 'rakete') {
    add(tube(0.045, 0.045, 0.5, -0.6, sk, 0, 0.0, 22, true)); const inn = add(tube(0.042, 0.042, 0.5, -0.6, MAT.dark, 0, 0.0, 22, true)); inn.material = MAT.dark.clone(); inn.material.side = THREE.BackSide;
    add(tube(0.05, 0.05, -0.58, -0.62, st, 0, 0, 22, true)); add(tube(0.05, 0.05, 0.48, 0.52, st, 0, 0, 22, true));
    const war = new THREE.Group(); const cone = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 18).rotateX(-Math.PI / 2), MAT.warhead); cone.position.z = -0.68; war.add(cone); war.add(tube(0.041, 0.041, -0.6, -0.62, MAT.warhead, 0, 0, 18)); add(war, 'mag');
    W.magHome = war.position.clone();
    add(rbox(0.17, 0.19, 0.008, sk, -0.135, 0.02, -0.2, 0.01)); add(rbox(0.05, 0.04, 0.012, MAT.glass, -0.12, 0.06, -0.2, 0.004));
    add(rbox(0.026, 0.08, 0.04, MAT.bake, 0, -0.07, 0.05, 0.01)); add(rbox(0.026, 0.08, 0.04, MAT.bake, 0, -0.07, -0.2, 0.01));
    add(rbox(0.004, 0.04, 0.004, st, 0, 0.075, -0.45)); add(rbox(0.03, 0.004, 0.004, st, 0, 0.06, 0.1));
    W.muzzle = new THREE.Vector3(0, 0, -0.62); W.sightY = 0.065;
    W.hands = { R: { p: [0.003, -0.07, 0.055], r: [0.15, 0, 0] }, L: { p: [0.0, -0.07, -0.2], r: [0.15, 0, 0] } };
    W.hip = [0.15, -0.09, -0.2]; W.ads = [0.0, -0.065, -0.22];
  } else if (id === 'blitz') {
    add(rbox(0.05, 0.07, 0.24, st, 0, 0.02, 0, 0.012));
    add(tube(0.018, 0.018, 0.05, -0.2, MAT.glow.clone(), 0, 0.065, 14), 'core'); add(tube(0.026, 0.026, 0.06, -0.21, MAT.glass, 0, 0.065, 14, true));
    for (let i = 0; i < 7; i++) add(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 8, 18), MAT.copper)).position.set(0, 0.065, 0.04 - i * 0.04);
    add(tube(0.016, 0.022, -0.12, -0.32, MAT.copper, 0, 0.02, 16));
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; add(tube(0.004, 0.002, -0.3, -0.42, MAT.brass, Math.cos(a) * 0.025, 0.02 + Math.sin(a) * 0.025, 6)); }
    add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), MAT.glow)).position.set(0, 0.02, -0.43);
    const pg = rbox(0.028, 0.09, 0.04, MAT.bake, 0, -0.05, 0.08, 0.01); pg.rotation.x = 0.3; add(pg);
    add(rbox(0.03, 0.04, 0.08, MAT.copper, 0, -0.03, -0.07, 0.008));
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 16).rotateZ(Math.PI / 2), MAT.brass)).position.set(0.028, 0.03, 0.0);
    W.muzzle = new THREE.Vector3(0, 0.02, -0.44); W.sightY = 0.1;
    W.hands = { R: { p: [0.003, -0.035, 0.085], r: [0.35, 0, 0] }, L: { p: [-0.005, -0.04, -0.07], r: [1.4, 0, 0] } };
    W.hip = [0.12, -0.12, -0.3]; W.ads = [0, -0.13, -0.3];
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3));
    add(new THREE.LineSegments(ag, new THREE.LineBasicMaterial({ color: 0xaee6ff, transparent: true, blending: THREE.AdditiveBlending })), 'arc');
  }
  else if ((id === 'strahl' || id === 'frost') && MODELS[id === 'strahl' ? 'raygun_retro' : 'raygun_steam']) {
    // Strahlenwaffen: „Retro ray-gun“ von Daniel Santalla / „Steampunk Raygun“ von Jacob_Schrader (beide CC-BY 4.0)
    const src = MODELS[id === 'strahl' ? 'raygun_retro' : 'raygun_steam'];
    const upTint = m => { m = m.clone(); m.color.lerp(new THREE.Color(0x9a6cff), 0.3); m.emissive.set(0x6a2cff); m.emissiveIntensity = m.emissiveMap ? 2.5 : 0.25; return m; };
    const part = (n, own) => { const o = src.getObjectByName(n); if (!o) return null; const c = o.clone(true); c.traverse(m => { if (m.isMesh) { if (up) m.material = upTint(m.material); else if (own) m.material = m.material.clone(); } }); return c; };
    const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; g.add(inner);
    inner.add(part('body')); const cell = part('cell', true); inner.add(cell); const ring = part('ring'); if (ring) inner.add(ring);
    const glowM = []; cell.traverse(m => { if (m.isMesh) glowM.push(m.material); });
    W.parts.rcell = cell; W.parts.rring = ring; W.glowM = glowM;
    const sc = id === 'strahl' ? 0.78 : 0.82; inner.scale.setScalar(sc);
    const V = (x, y, z) => new THREE.Vector3(x * sc, y * sc, z * sc), A = a => a.map(v => v * sc);
    if (id === 'strahl') {
      inner.position.copy(V(0, 0.04, -0.09));
      W.rl = { home: cell.position.clone(), dir: new THREE.Vector3(-0.854, 0.52, 0), dist: 0.07, col: up ? [0.85, 0.45, 1] : [1, 0.65, 0.2], glow: up ? 0xb070ff : 0xffa030 };
      W.muzzle = V(0, 0.073, -0.245); W.sightY = 0.105 * sc;
      W.hands = { R: { p: A([0.0, -0.025, 0.035]), r: [0.55, 0, 0] }, L: { p: A([-0.02, -0.04, 0.03]), r: [0.45, 0.6, 0.25] } };
      W.hip = [0.11, -0.12, -0.36]; W.ads = [0, -0.105 * sc - 0.02, -0.37];
    } else {
      inner.position.copy(V(-0.0274, 0.035, -0.08));
      W.rl = { home: cell.position.clone(), dir: new THREE.Vector3(-1, 0, 0), dist: 0.2, ring: ring ? ring.position.clone() : null, col: up ? [0.8, 0.55, 1] : [0.55, 0.85, 1], glow: up ? 0xb070ff : 0x7fd0ff };
      W.muzzle = V(0, 0.049, -0.265); W.sightY = 0.1 * sc;
      W.hands = { R: { p: A([0.0, -0.025, 0.035]), r: [0.35, 0, 0] }, L: { p: A([-0.005, -0.055, -0.055]), r: [1.2, 0, 0] } };
      W.hip = [0.11, -0.115, -0.35]; W.ads = [0, -0.1 * sc - 0.015, -0.36];
    }
  }
  g.traverse(o => { o.frustumCulled = false; if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return W;
}

// ---------- Hände ----------
function fist(side) {
  const h = new THREE.Group(); const s = side;
  const back = rbox(0.03, 0.085, 0.075, MAT.glove, s * 0.026, 0.0, 0.025, 0.012); back.rotation.y = s * -0.15; h.add(back);
  for (let i = 0; i < 4; i++) {
    const y = 0.03 - i * 0.021;
    const f1 = rbox(0.019, 0.018, 0.04, MAT.glove, s * 0.022, y, -0.02, 0.007); f1.rotation.y = s * 0.7; h.add(f1);
    const f2 = rbox(0.018, 0.017, 0.032, MAT.glove, s * -0.003, y, -0.03, 0.007); f2.rotation.y = s * -0.5; h.add(f2);
    const f3 = rbox(0.016, 0.016, 0.025, MAT.glove, s * -0.022, y, -0.012, 0.006); f3.rotation.y = s * -1.4; h.add(f3);
  }
  const th = rbox(0.02, 0.02, 0.05, MAT.glove, s * -0.018, 0.05, 0.01, 0.008); th.rotation.set(-0.5, s * 0.6, 0); h.add(th);
  h.add(tube(0.032, 0.03, 0.06, 0.1, MAT.glove, s * 0.018, 0, 12));
  h.traverse(o => { o.frustumCulled = false; });
  h.userData.wrist = new THREE.Vector3(s * 0.018, 0, 0.1);
  return h;
}
function arm() {
  const g = new THREE.Group();
  const fa = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 1, 12, 1, true).translate(0, 0.5, 0), MAT.sleeve); g.add(fa);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.012, 8, 14).rotateX(Math.PI / 2), MAT.sleeve); g.add(cuff);
  g.traverse(o => { o.frustumCulled = false; }); g.userData.fa = fa;
  return g;
}
const UPY = new THREE.Vector3(0, 1, 0), _ad = new THREE.Vector3();
function placeArm(a, wrist, shoulder) {
  _ad.subVectors(shoulder, wrist); const L = _ad.length(); _ad.normalize();
  a.position.copy(wrist); a.quaternion.setFromUnitVectors(UPY, _ad); a.userData.fa.scale.set(1, L, 1);
}

// ---------- Ansicht ----------
let VM = null, holder, handR, handL, armR, armL, knife, knifeHand, knifeArm, flash, vmLight, vmHemi, vmDir; const shells = [];
const vmCache = {};
export function initWeapons() {
  initMats();
  const vs = G.vmScene; vs.environment = getEnv(); vs.environmentIntensity = 0.5;
  vmHemi = new THREE.HemisphereLight(0x8b98b8, 0x2a2018, 0.8); vs.add(vmHemi);
  vmDir = new THREE.DirectionalLight(0xc8d4ff, 1.4); vmDir.position.set(-0.5, 1, 0.6); vs.add(vmDir);
  vmLight = new THREE.PointLight(0xffb060, 0, 2, 2); vs.add(vmLight);
  holder = new THREE.Group(); vs.add(holder);
  handR = fist(1); handL = fist(-1); vs.add(handR, handL);
  armR = arm(); armL = arm(); vs.add(armR, armL);
  knife = new THREE.Group();
  const blade = new THREE.Shape(); blade.moveTo(0, 0); blade.lineTo(0.17, 0.004); blade.lineTo(0.2, 0.018); blade.lineTo(0.15, 0.026); blade.lineTo(0, 0.026); blade.lineTo(0, 0);
  const bg = new THREE.ExtrudeGeometry(blade, { depth: 0.004, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1 }); bg.translate(0, -0.013, -0.002); bg.rotateY(Math.PI / 2);
  knife.add(new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 1, roughness: 0.2 })));
  knife.add(tube(0.012, 0.013, 0.0, 0.11, MAT.bake, 0, 0, 10)); knife.add(rbox(0.04, 0.008, 0.012, MAT.steel, 0, 0, 0.0));
  knifeHand = fist(1); knife.add(knifeHand); knifeHand.position.set(0, 0, 0.05); knifeHand.rotation.set(Math.PI / 2, 0, 0);
  knife.traverse(o => { o.frustumCulled = false; });
  knife.visible = false; vs.add(knife); knifeArm = arm(); knifeArm.visible = false; vs.add(knifeArm);
  const ft = canvasTex(128, (u, v) => { const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y) * 2, a = Math.atan2(y, x); const spikes = Math.pow(Math.abs(Math.cos(a * 3.5)), 8) * 0.7; const k = Math.max(0, 1 - r / (0.35 + spikes)); return [255, 200 + k * 55, 120 + k * 135, 0, Math.min(255, k * k * 400)]; });
  const fm = new THREE.MeshBasicMaterial({ map: ft.map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  flash = new THREE.Group(); flash.add(new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), fm));
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.26).translate(0, 0.1, 0), fm); f2.rotation.x = -Math.PI / 2; flash.add(f2);
  const f3 = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.26).translate(0, 0.1, 0), fm); f3.rotation.set(-Math.PI / 2, 0, Math.PI / 2); flash.add(f3);
  flash.traverse(o => { o.frustumCulled = false; }); flash.visible = false; holder.add(flash);
  const sg = new THREE.CylinderGeometry(0.0045, 0.0045, 0.02, 8).rotateZ(Math.PI / 2);
  for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(sg, MAT.brass); m.visible = false; m.frustumCulled = false; vs.add(m); shells.push({ m, t: 0, v: new THREE.Vector3(), w: new THREE.Vector3() }); }
  G.weaponsReady = true;
}
function getVM(w) {
  const skin = (G.save.skin || {})[w.id] || 'militaer'; const key = w.id + '|' + skin + '|' + (w.up ? 1 : 0);
  if (!vmCache[key]) vmCache[key] = build(w.id, skin, w.up);
  return vmCache[key];
}
export function clearVMCache() { for (const k in vmCache) { holder.remove(vmCache[k].group); delete vmCache[k]; } animMats.length = 0; VM = null; }

// ---------- Zustand ----------
const S = { fireCd: 0, reloadT: 0, reloadDur: 0, reloading: false, switchT: 0, switchDir: 0, meleeT: 0, inspectT: 0, adsK: 0, sprintK: 0, rec: 0, recRot: 0, swayX: 0, swayY: 0, lastYaw: 0, lastPitch: 0, flashT: 0, boltT: 0, pumpT: 0, burst: 0, triggerHeld: false, scopeK: 0, emptyClick: 0, shotCount: 0 };
export const WS = S;
export function resetInventory(start = 'pistole') {
  INV.slots = [{ id: start, up: false, mag: WDEF[start].mag, res: WDEF[start].res }]; INV.cur = 0;
  Object.assign(S, { reloading: false, switchT: 0, meleeT: 0, inspectT: 0, fireCd: 0, adsK: 0, boltT: 0, pumpT: 0 }); I.ads = false;
}
export function hasWeapon(id) { return INV.slots.some(s => s.id === id); }
export function giveWeapon(id, up = false) {
  const nw = { id, up, mag: 0, res: 0 }; nw.mag = stat(nw, 'mag'); nw.res = stat(nw, 'res');
  const i = INV.slots.findIndex(s => s.id === id);
  if (i >= 0) { INV.slots[i] = nw; INV.cur = i; }
  else if (INV.slots.length < 2) { INV.slots.push(nw); INV.cur = INV.slots.length - 1; }
  else INV.slots[INV.cur] = nw;
  S.reloading = false; S.switchT = 0.22; S.switchDir = 1; S.boltT = S.pumpT = 0;
  G.sfx && G.sfx('switch');
}
export function refillAmmo(w) { (w ? [w] : INV.slots).forEach(s => { s.res = stat(s, 'res'); }); }
export function maxAmmoAll() { INV.slots.forEach(s => { s.res = stat(s, 'res'); }); }
export function upgradeCurrent() { const w = cur(); if (!w || w.up) return false; w.up = true; w.mag = stat(w, 'mag'); w.res = stat(w, 'res'); S.switchT = 0.22; S.switchDir = 1; S.reloading = false; return true; }

// ---------- Zielhilfe ----------
const AA = { schwach: { cone: 0.05, fr: 0.75, pull: 1.2, snap: 0.25 }, mittel: { cone: 0.08, fr: 0.6, pull: 2.5, snap: 0.5 }, stark: { cone: 0.12, fr: 0.45, pull: 4.5, snap: 0.8 } };
let aaTarget = null, wasAds = false;
const _d = new THREE.Vector3(), _o = new THREE.Vector3(), _t = new THREE.Vector3();
function bestTarget(cone) {
  const cam = G.camera.position; camDir(_d); let best = null, ba = cone;
  for (const z of ZB.list) {
    if (!z.alive || z.rise > 0.3) continue;
    const aim = z.aimPoint(_t); const dx = aim.x - cam.x, dy = aim.y - cam.y, dz = aim.z - cam.z; const dist = Math.hypot(dx, dy, dz); if (dist > 45 || dist < 0.5) continue;
    const a = Math.acos(clamp((dx * _d.x + dy * _d.y + dz * _d.z) / dist, -1, 1)) - Math.atan(0.35 / dist);
    if (a < ba) { _o.set(dx / dist, dy / dist, dz / dist); if (rayGrid(cam, _o, dist) < dist - 0.3) continue; ba = a; best = z; }
  }
  return best;
}
export function preAim(dt) {
  const lvl = AA[G.settings.aim]; if (!lvl || !G.weaponsReady || P.down) { aaTarget = null; wasAds = I.ads; return; }
  aaTarget = bestTarget(lvl.cone * (S.adsK > 0.5 ? 0.8 : 1.3));
  if (aaTarget) {
    I.lookX *= lvl.fr; I.lookY *= lvl.fr;
    const cam = G.camera.position; const aim = aaTarget.aimPoint(_t);
    const yawT = Math.atan2(-(aim.x - cam.x), -(aim.z - cam.z)); const pitT = Math.atan2(aim.y - cam.y, Math.hypot(aim.x - cam.x, aim.z - cam.z));
    let dy = yawT - P.yaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU; const dp = pitT - P.pitch;
    let k = 0;
    if (I.ads && !wasAds) k = lvl.snap;
    else if ((I.fire || S.adsK > 0.6) && I.touch) k = 1 - Math.exp(-lvl.pull * dt);
    else if (I.fire) k = 1 - Math.exp(-lvl.pull * 0.4 * dt);
    P.yaw += dy * k; P.pitch += dp * k;
  }
  wasAds = I.ads;
}

// ---------- Schießen ----------
const dir = new THREE.Vector3(), org = new THREE.Vector3(), endP = new THREE.Vector3(), nrm = new THREE.Vector3(), muzW = new THREE.Vector3();
const gOut = {};
const _los = new THREE.Vector3(), _lt = new THREE.Vector3();
// freie Sicht zwischen Punkt p und Zombie (für Explosionen/Blitz)
function losTo(p, z) {
  const a = z.aimPoint ? z.aimPoint(_lt) : _lt.copy(z.pos).setY(z.pos.y + 1.2);
  const d = _los.subVectors(a, p).length(); if (d < 0.6) return true; _los.divideScalar(d);
  return rayGrid(p, _los, d) >= d - 0.35 && groundHit(p, _los, d) >= d - 0.35;
}
export function groundHit(o, d, maxD) {
  for (let t = 0.3; t < maxD; t += 0.35) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < groundAt(x, z)) return t; const k = cellIdx(x, z); if (k >= 0 && ceilY[k] < 90 && y > ceilY[k] && o.y < ceilY[k]) return t; } return Infinity;
}
function muzzleWorldPos(out) {
  if (!VM) return out.copy(G.camera.position);
  out.copy(VM.muzzle).applyMatrix4(holder.matrixWorld); out.applyMatrix4(G.camera.matrixWorld); return out;
}
function hitscan(w, d, spread, hitSet, tr) {
  const cam = G.camera.position; org.copy(cam);
  camDir(dir); if (spread > 0) { const a = rnd(TAU), r = Math.sqrt(Math.random()) * spread; const up = tmpV.set(0, 1, 0), rt = tmpV2.crossVectors(dir, up).normalize(); up.crossVectors(rt, dir).normalize(); dir.addScaledVector(rt, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize(); }
  const range = stat(w, 'range');
  const wallD = rayGrid(org, dir, range, gOut); const gD = groundHit(org, dir, Math.min(range, wallD));
  const maxD = Math.min(range, wallD, gD);
  const hits = raycastZombies(org, dir, maxD);
  let pierce = stat(w, 'pierce') || 1; let stopD = maxD;
  for (const h of hits) {
    if (pierce <= 0) break;
    let dmg = stat(w, 'dmg');
    if (d.pellets) dmg *= clamp(1.25 - h.t / 18, 0.25, 1);
    const head = h.part === 'head'; if (head) dmg *= d.headMul || 2.5; else if (h.part === 'leg') dmg *= 0.85;
    const res = damageZombie(h.z, dmg, { part: h.part, dir, point: h.p, weapon: w.id, head });
    hitSet.add(h.z); if (res && res.killed) hitSet.killed = (hitSet.killed || 0) + 1; if (head) hitSet.head = true;
    if (w.up && d.upFx === 'explo') { explosion(h.p, 1.6, [1, 0.5, 0.9]); splash(h.p, 1.6, dmg * 0.5, hitSet, h.z); }
    pierce--; stopD = h.t; if (h.z.armored && h.part !== 'head' && !w.up) pierce = 0;
  }
  if (pierce > 0) {
    stopD = maxD;
    if (maxD < range) {
      endP.copy(org).addScaledVector(dir, maxD - 0.12);
      if (maxD === gD) nrm.set(0, endP.y > G.camera.position.y ? -1 : 1, 0); else if (gOut.axis === 0) nrm.set(-gOut.sx, 0, 0); else nrm.set(0, 0, -gOut.sz);
      const zone = G.zoneName; const kind = maxD === gD ? (endP.y < -3 || zone === 'Maschinenhalle' || zone === 'Kirche' ? 'concrete' : 'dirt') : (zone === 'Maschinenhalle' || zone === 'Tunnel' ? 'metal' : 'concrete');
      impact(endP, nrm, kind); G.sfx && Math.random() < 0.5 && G.sfx('ric', endP, 0.4);
      if (w.up && d.upFx === 'explo') { explosion(endP, 1.6, [1, 0.5, 0.9]); splash(endP, 1.6, stat(w, 'dmg') * 0.5, hitSet); }
    }
  }
  endP.copy(org).addScaledVector(dir, Math.min(stopD, 80));
  if (tr) tracerLine(muzzleWorldPos(muzW), endP, w.up ? [0.8, 0.5, 1] : [1, 0.8, 0.45]);
}
function splash(p, r, dmg, hitSet, skip) {
  for (const z of ZB.list) { if (!z.alive || z === skip) continue; const d = z.pos.distanceTo(p); if (d < r + 0.4 && losTo(p, z)) { const res = damageZombie(z, dmg * (1 - d / (r + 0.4) * 0.6), { part: 'body', dir: tmpV.subVectors(z.pos, p).normalize(), point: z.pos, weapon: 'explo', explo: true }); hitSet.add(z); if (res && res.killed) hitSet.killed = (hitSet.killed || 0) + 1; } }
}
// Raketen
const rockets = [];
let rocketMesh;
function fireRocket(w) {
  if (!rocketMesh) { rocketMesh = new THREE.Group(); const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 12).rotateX(-Math.PI / 2), MAT.warhead); c.position.z = -0.11; rocketMesh.add(c); rocketMesh.add(tube(0.03, 0.03, 0, 0.3, MAT.steel)); }
  const m = rocketMesh.clone(); G.scene.add(m);
  camDir(dir); muzzleWorldPos(muzW); m.position.copy(muzW);
  rockets.push({ m, v: dir.clone().multiplyScalar(38), t: 0, w });
}
const rdir = new THREE.Vector3();
function updateRockets(dt) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i]; r.t += dt; const p = r.m.position; const step = r.v.length() * dt; rdir.copy(r.v).normalize();
    r.m.lookAt(p.x + rdir.x, p.y + rdir.y, p.z + rdir.z);
    let hitD = Math.min(rayGrid(p, rdir, step + 0.1), groundHit(p, rdir, step + 0.4));
    const zh = raycastZombies(p, rdir, step + 0.3); if (zh.length) hitD = Math.min(hitD, zh[0].t);
    FX.smoke.emit({ x: p.x, y: p.y, z: p.z, vx: rnd(-0.2, 0.2), vy: rnd(0, 0.3), vz: rnd(-0.2, 0.2), life: rnd(0.8, 1.4), s0: 0.15, s1: rnd(0.7, 1.1), r: 0.5, g: 0.5, b: 0.52, a: 0.5, drag: 1 });
    FX.add.emit({ x: p.x, y: p.y, z: p.z, life: 0.08, s0: 0.35, s1: 0.1, r: 1, g: 0.7, b: 0.3 });
    if (hitD < step + 0.3 || r.t > 4) {
      p.addScaledVector(rdir, Math.max(0, Math.min(hitD, step) - 0.2)); const hs = new Set(); const rad = stat(r.w, 'radius');
      explosion(p, rad, r.w.up ? [1, 0.4, 0.9] : [1, 0.55, 0.2]); G.sfx && G.sfx('explosion', p, 1);
      for (const z of ZB.list) { if (!z.alive) continue; const d = z.pos.distanceTo(p); if (d < rad + 0.5 && losTo(p, z)) { const res = damageZombie(z, stat(r.w, 'dmg') * (1 - Math.min(0.7, d / (rad + 0.5))), { part: 'body', dir: tmpV.subVectors(z.pos, p).normalize(), point: z.pos, weapon: 'rakete', explo: true }); hs.add(z); if (res && res.killed) hs.killed = (hs.killed || 0) + 1; } }
      GAME.onShotResult(hs); G.scene.remove(r.m); rockets.splice(i, 1); continue;
    }
    p.addScaledVector(r.v, dt); r.v.y -= dt * 0.6;
  }
}
// Strahlen-Geschosse (Strahlenpistole / Frostkanone)
const plasmas = []; const plasmaMesh = {};
function firePlasma(w) {
  const d = WDEF[w.id]; const fr = !!d.frost; const key = w.id + (w.up ? 'u' : '');
  if (!plasmaMesh[key]) { const col = fr ? (w.up ? 0xc8a0ff : 0x9fe0ff) : (w.up ? 0xc070ff : 0x9cff4a); const gm = new THREE.Group();
    gm.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
    gm.add(new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })));
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.005, 0.7, 8).rotateX(Math.PI / 2).translate(0, 0, 0.35), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })); gm.add(tr);
    plasmaMesh[key] = gm; }
  const m = plasmaMesh[key].clone(); G.scene.add(m); camDir(dir); muzzleWorldPos(muzW); m.position.copy(muzW);
  const sp = lerp(d.hip, d.spread, S.adsK); dir.x += rnd(-sp, sp); dir.y += rnd(-sp, sp); dir.z += rnd(-sp, sp); dir.normalize();
  plasmas.push({ m, v: dir.clone().multiplyScalar(fr ? 55 : 70), t: 0, w, fr });
}
function updatePlasmas(dt) {
  for (let i = plasmas.length - 1; i >= 0; i--) {
    const r = plasmas[i]; r.t += dt; const p = r.m.position; const step = r.v.length() * dt; rdir.copy(r.v).normalize();
    r.m.lookAt(p.x - rdir.x, p.y - rdir.y, p.z - rdir.z);
    const col = r.fr ? (r.w.up ? [0.8, 0.6, 1] : [0.55, 0.85, 1]) : (r.w.up ? [0.8, 0.45, 1] : [0.6, 1, 0.3]);
    FX.add.emit({ x: p.x, y: p.y, z: p.z, life: 0.12, s0: 0.25, s1: 0.05, r: col[0], g: col[1], b: col[2] });
    if (r.fr && Math.random() < 0.5) FX.smoke.emit({ x: p.x, y: p.y, z: p.z, vx: rnd(-0.3, 0.3), vy: rnd(-0.2, 0.2), vz: rnd(-0.3, 0.3), life: rnd(0.4, 0.8), s0: 0.1, s1: 0.4, r: 0.75, g: 0.88, b: 1, a: 0.35, drag: 2 });
    let hitD = Math.min(rayGrid(p, rdir, step + 0.1), groundHit(p, rdir, step + 0.2)); let hz = null;
    const zh = raycastZombies(p, rdir, step + 0.2); if (zh.length && zh[0].t < hitD) { hitD = zh[0].t; hz = zh[0]; }
    if (hitD < step + 0.15 || r.t > 3) {
      p.addScaledVector(rdir, Math.max(0, Math.min(hitD, step) - 0.1)); const hs = new Set(); const rad = stat(r.w, 'radius'); const dmg = stat(r.w, 'dmg'); const frz = r.fr ? stat(r.w, 'frost') : 0;
      if (hz) { const z = hz.z || hz.zombie || hz; const res = damageZombie(z, dmg, { part: hz.part || 'body', dir: rdir, point: p, weapon: r.w.id, explo: true, frost: frz }); hs.add(z); if (res && res.killed) hs.killed = 1; }
      for (const z of ZB.list) { if (!z.alive || hs.has(z)) continue; const d = z.pos.distanceTo(p); if (d < rad + 0.4 && losTo(p, z)) { const res = damageZombie(z, dmg * 0.6 * (1 - Math.min(0.6, d / (rad + 0.4))), { part: 'body', dir: tmpV.subVectors(z.pos, p).normalize(), point: z.pos, weapon: r.w.id, explo: true, frost: frz }); hs.add(z); if (res && res.killed) hs.killed = (hs.killed || 0) + 1; } }
      if (r.fr) { glowPuff(p, col, 2.2, 0.5); sparks(p, 22, [0.8, 0.93, 1], 5); for (let k = 0; k < 14; k++) { const a = rnd(TAU); FX.smoke.emit({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * rnd(1, 3), vy: rnd(0, 1.2), vz: Math.sin(a) * rnd(1, 3), life: rnd(0.8, 1.6), s0: 0.3, s1: rnd(1, 1.8), r: 0.78, g: 0.9, b: 1, a: 0.5, drag: 2.5 }); } G.sfx && G.sfx('freeze', p, 1); }
      else { glowPuff(p, col, 2.0, 0.45); sparks(p, 18, col, 6); explosion(p, rad * 0.55, col); G.sfx && G.sfx('zap', p, 0.8); }
      GAME.onShotResult(hs); G.scene.remove(r.m); plasmas.splice(i, 1); continue;
    }
    p.addScaledVector(r.v, dt);
  }
}
// Kettenblitz
function fireChain(w) {
  const cam = G.camera.position; camDir(dir); muzzleWorldPos(muzW);
  const hs = new Set(); const n = stat(w, 'chain'); const dmg = stat(w, 'dmg');
  let first = null, ba = 0.12;
  for (const z of ZB.list) { if (!z.alive) continue; const a = z.aimPoint(_t); const dx = a.x - cam.x, dy = a.y - cam.y, dz = a.z - cam.z, dd = Math.hypot(dx, dy, dz); if (dd > stat(w, 'range')) continue; const ang = Math.acos(clamp((dx * dir.x + dy * dir.y + dz * dir.z) / dd, -1, 1)); _o.set(dx / dd, dy / dd, dz / dd); if (ang < ba && rayGrid(cam, _o, dd) >= dd - 0.3) { ba = ang; first = z; } }
  const col = w.up ? [0.85, 0.6, 1] : [0.5, 0.8, 1];
  if (!first) { const wd = Math.min(rayGrid(cam, dir, 40), groundHit(cam, dir, 40), 40); endP.copy(cam).addScaledVector(dir, wd); bolt(muzW, endP, 0.25, col, 0.5, 2); sparks(endP, 12, [0.6, 0.85, 1]); return hs; }
  let from = muzW.clone(), z = first; const done = new Set();
  for (let i = 0; i < n && z; i++) {
    const to = z.aimPoint(new THREE.Vector3()); bolt(from, to, 0.3, col, 0.45, 2); glowPuff(to, col, 0.8, 0.3);
    const res = damageZombie(z, dmg, { part: 'body', dir, point: to, weapon: 'blitz', shock: true }); hs.add(z); done.add(z); if (res && res.killed) hs.killed = (hs.killed || 0) + 1;
    from = to; let nb = null, bd = 8;
    for (const o of ZB.list) { if (!o.alive || done.has(o)) continue; const d = o.pos.distanceTo(z.pos); if (d < bd && losTo(to, o)) { bd = d; nb = o; } }
    z = nb;
  }
  return hs;
}
function doFire(w) {
  const d = WDEF[w.id]; const mods = gameMods();
  w.mag--; S.shotCount++;
  const spread = lerp(d.hip, d.spread, S.adsK) * (P.moveK > 0.3 ? 1.35 : 1) * (P.onGround ? 1 : 2) + S.burst * 0.003 * (1 - S.adsK * 0.6);
  const hs = new Set();
  const proj = mods.doubleShot ? 2 : 1;
  if (d.rocket) { fireRocket(w); if (proj > 1) setTimeout(() => fireRocket(w), 70); }
  else if (d.plasma) { firePlasma(w); if (proj > 1) setTimeout(() => firePlasma(w), 70); }
  else if (d.chain) { const h1 = fireChain(w); h1.forEach(z => hs.add(z)); hs.killed = h1.killed || 0; if (proj > 1) { const h2 = fireChain(w); h2.forEach(z => hs.add(z)); hs.killed += h2.killed || 0; } }
  else for (let p = 0; p < proj; p++) for (let i = 0; i < (d.pellets || 1); i++) hitscan(w, d, spread + (p > 0 ? 0.004 : 0), hs, i < 3);
  if (!d.rocket && !d.plasma) GAME.onShotResult(hs);
  const rk = stat(w, 'recoil') * (1 - S.adsK * 0.4);
  P.kickP += rk * rnd(0.7, 1); P.kickY += rk * rnd(-0.35, 0.35); S.rec = Math.min(1.4, S.rec + 1); S.recRot += rk * 4; S.burst = Math.min(4, S.burst + 1);
  P.pitch += rk * 0.3; P.shake = Math.max(P.shake, d.rocket ? 0.6 : d.pellets ? 0.35 : 0.12);
  S.flashT = 0.05; flash.rotation.z = rnd(TAU); flash.scale.setScalar(rnd(0.8, 1.2) * (d.pellets || d.rocket ? 1.6 : 1));
  muzzleWorld(muzzleWorldPos(muzW), d.chain ? 0.6 : 1); FX.flashLight.color.set(d.chain ? 0x7cc8ff : d.frost ? 0x9fe0ff : d.plasma ? 0x9cff4a : 0xffb060);
  G.sfx && G.sfx(d.snd, null, 1, w.up);
  if (d.bolt) S.boltT = 0.0001; if (w.id === 'flinte') S.pumpT = 0.0001;
  if (!d.rocket && !d.chain && !d.plasma) ejectShell();
  G.noise = 1;
}
function ejectShell() {
  const s = shells.find(x => x.t <= 0) || shells[0]; s.t = 1.2; s.m.visible = true;
  s.m.position.copy(VM?.muzzle || tmpV.set(0, 0, -0.3)).applyMatrix4(holder.matrixWorld); s.m.position.z += 0.2; s.m.position.x += 0.02;
  s.v.set(rnd(0.8, 1.4), rnd(0.8, 1.4), rnd(0, 0.3)); s.w.set(rnd(-20, 20), rnd(-20, 20), rnd(-20, 20));
  s.m.scale.setScalar(VM && VM.id === 'flinte' ? 2 : 1);
}
function startReload() {
  const w = cur(); if (!w || S.reloading || w.res <= 0 || w.mag >= stat(w, 'mag')) return;
  S.reloading = true; S.reloadT = 0; S.reloadDur = stat(w, 'reload') * (gameMods().reloadMul || 1); S.inSnd = false;
  if (WDEF[w.id].shell) S.reloadDur = 0.55;
  S.rlStep = 0; G.sfx && G.sfx(WDEF[w.id].rl ? 'cell_out' : 'reload_out');
}
function finishReload() {
  const w = cur(); const d = WDEF[w.id];
  if (d.shell) { if (w.res > 0 && w.mag < stat(w, 'mag')) { w.mag++; w.res--; G.sfx && G.sfx('shell'); } if (w.mag < stat(w, 'mag') && w.res > 0 && !I.fire) { S.reloadT = 0; return; } S.reloading = false; S.pumpT = 0.0001; return; }
  const need = stat(w, 'mag') - w.mag; const take = Math.min(need, w.res); w.mag += take; w.res -= take; S.reloading = false;
}
// Messer
function melee() { S.meleeT = 0.6; S.meleeHit = false; S.reloading = false; G.sfx && G.sfx('swing'); }
function meleeHit() {
  const cam = G.camera.position; camDir(dir); let best = null, bd = 2.2;
  for (const z of ZB.list) { if (!z.alive) continue; const dx = z.pos.x - cam.x, dz = z.pos.z - cam.z; const d = Math.hypot(dx, dz); if (d > bd) continue; const dot = (dx * dir.x + dz * dir.z) / (d * Math.hypot(dir.x, dir.z) + 1e-5); if (dot > 0.5 || d < 0.8) { bd = d; best = z; } }
  if (best) {
    const hs = new Set([best]); const res = damageZombie(best, 160 * (gameMods().meleeMul || 1), { part: 'body', dir, point: best.aimPoint(new THREE.Vector3()), weapon: 'messer', melee: true });
    if (res && res.killed) hs.killed = 1; GAME.onShotResult(hs); G.sfx && G.sfx('stab'); P.shake = Math.max(P.shake, 0.2);
  }
}

// ---------- Aktualisierung ----------
const tmpV3 = new THREE.Vector3();
function ev2(k, at, n, fn) { if (k >= at && (S.rlStep || 0) < n) { S.rlStep = n; fn(); } }
const hipV = new THREE.Vector3(), adsV = new THREE.Vector3(), posV = new THREE.Vector3(), eul = new THREE.Euler(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const wristR = new THREE.Vector3(), wristL = new THREE.Vector3(), shR = new THREE.Vector3(0.24, -0.38, 0.22), shL = new THREE.Vector3(-0.26, -0.4, 0.16), lp = new THREE.Vector3(), mp = new THREE.Vector3();
export function updateWeapons(dt) {
  if (!G.weaponsReady) return;
  const w = cur(); if (!w) return;
  const d = WDEF[w.id];
  const W = getVM(w);
  if (VM !== W) { if (VM) holder.remove(VM.group); VM = W; holder.add(W.group); flash.position.copy(W.muzzle); vmLight.position.copy(W.muzzle); }
  S.fireCd -= dt;
  const busy = S.switchT > 0 || S.meleeT > 0;
  if (P.down) I.fire = false;
  if (I.switchP && INV.slots.length > 1 && S.meleeT <= 0 && S.switchT <= 0) { S.switchDir = -1; S.switchT = 0.45; S.reloading = false; S.boltT = S.pumpT = 0; G.sfx && G.sfx('switch'); }
  else if (I.switchP && INV.slots.length === 1 && !busy) S.inspectT = 2.4;
  if (I.meleeP && S.meleeT <= 0 && S.switchT <= 0 && !P.down) melee();
  if (I.reloadP && !busy) { if (w.mag >= stat(w, 'mag') || w.res <= 0) { if (!S.reloading) S.inspectT = 2.4; } else startReload(); }
  if (S.switchT > 0) {
    S.switchT -= dt;
    if (S.switchDir < 0 && S.switchT <= 0.22) { INV.cur = (INV.cur + 1) % INV.slots.length; S.switchDir = 1; S.switchT = 0.22; return; }
    if (S.switchT < 0) S.switchT = 0;
  }
  if (S.meleeT > 0) { S.meleeT -= dt; if (!S.meleeHit && S.meleeT < 0.38) { S.meleeHit = true; meleeHit(); } }
  const canAds = !busy && !P.sprinting && !(S.reloading && !d.shell) && !P.down;
  S.adsK = damp(S.adsK, canAds && I.ads ? 1 : 0, d.scope ? 9 : 12, dt); P.adsK = S.adsK;
  S.sprintK = damp(S.sprintK, P.sprinting && !S.reloading ? 1 : 0, 8, dt);
  const interval = 60 / stat(w, 'rpm');
  // Auto-Feuer beim Zielen (Touch): „ziel“ = schießt, sobald ein Zombie im Fadenkreuz ist; „immer“ = schießt durchgehend
  let autoF = false; const af = G.settings.autoFire;
  if (I.touch && af && af !== 'aus' && I.ads && S.adsK > 0.6 && !busy && !P.down) {
    if (af === 'immer') autoF = true;
    else { org.copy(G.camera.position); camDir(dir); const rg = stat(w, 'range'); const wd = rayGrid(org, dir, rg, gOut); autoF = raycastZombies(org, dir, Math.min(rg, wd)).length > 0; }
  }
  const wantFire = (I.fire || I.fireP || autoF) && !busy && !P.down;
  if (wantFire) { S.inspectT = 0; if (P.sprinting) P.sprintLock = 0.25; }
  if (wantFire && S.reloading && d.shell && w.mag > 0) S.reloading = false;
  if (wantFire && !S.reloading && S.fireCd <= 0 && S.sprintK < 0.35 && S.boltT <= 0 && S.pumpT <= 0) {
    if (d.auto || !S.triggerHeld || autoF) {
      if (w.mag > 0) { doFire(w); S.fireCd = interval; if (w.mag === 0 && w.res > 0) S.autoReload = interval + 0.1; }
      else { if (S.emptyClick <= 0) { G.sfx && G.sfx('empty'); S.emptyClick = 0.3; } if (w.res > 0) startReload(); }
    }
  }
  if (S.autoReload > 0) { S.autoReload -= dt; if (S.autoReload <= 0 && w.mag === 0) startReload(); }
  S.emptyClick -= dt;
  S.triggerHeld = I.fire;
  if (!I.fire) S.burst = Math.max(0, S.burst - dt * 8);
  if (S.reloading) { S.reloadT += dt; const k = S.reloadT / S.reloadDur; if (!d.shell && !d.rl && k > 0.55 && !S.inSnd) { S.inSnd = true; G.sfx && G.sfx('reload_in'); } if (k >= 1) finishReload(); }
  if (S.boltT > 0) { S.boltT += dt; if (S.boltT > 0.12 && !S.boltSnd) { S.boltSnd = true; G.sfx && G.sfx('bolt'); } if (S.boltT > 0.85) { S.boltT = 0; S.boltSnd = false; } }
  if (S.pumpT > 0) { S.pumpT += dt; if (S.pumpT > 0.1 && !S.pumpSnd) { S.pumpSnd = true; G.sfx && G.sfx('pump'); } if (S.pumpT > 0.55) { S.pumpT = 0; S.pumpSnd = false; } }
  if (S.inspectT > 0) { S.inspectT -= dt; if (I.ads || I.fire || P.sprinting) S.inspectT = 0; }
  updateRockets(dt); updatePlasmas(dt);
  S.scopeK = d.scope ? clamp((S.adsK - 0.75) * 4, 0, 1) : 0; G.scopeK = S.scopeK;
  G.hideVM = S.scopeK > 0.95;
  const fovT = lerp(G.settings.fov, d.adsFov, S.adsK) + S.sprintK * 6;
  if (Math.abs(G.camera.fov - fovT) > 0.01) { G.camera.fov = fovT; G.camera.updateProjectionMatrix(); }
  const vf = lerp(52, 42, S.adsK); if (Math.abs(G.vmCamera.fov - vf) > 0.01) { G.vmCamera.fov = vf; G.vmCamera.updateProjectionMatrix(); }
  // ----- Pose -----
  let dyaw = P.yaw - S.lastYaw; while (dyaw > Math.PI) dyaw -= TAU; while (dyaw < -Math.PI) dyaw += TAU; const dpit = P.pitch - S.lastPitch; S.lastYaw = P.yaw; S.lastPitch = P.pitch;
  const swayK = 1 - S.adsK * 0.85;
  S.swayX = damp(S.swayX, clamp(dyaw / Math.max(dt, 0.001) * 0.012, -0.08, 0.08) * swayK, 8, dt);
  S.swayY = damp(S.swayY, clamp(dpit / Math.max(dt, 0.001) * 0.012, -0.08, 0.08) * swayK, 8, dt);
  S.rec = damp(S.rec, 0, 14, dt); S.recRot = damp(S.recRot, 0, 12, dt);
  hipV.fromArray(W.hip); adsV.fromArray(W.ads);
  const a = smooth(S.adsK); posV.lerpVectors(hipV, adsV, a);
  const t = G.t, br = Math.sin(t * 1.6) * 0.003 * (1 - a * 0.8);
  const bobS = P.bob, mk = P.moveK * (1 - a * 0.85);
  posV.x += Math.cos(bobS) * 0.012 * mk + S.swayX * 0.4; posV.y += -Math.abs(Math.sin(bobS)) * 0.012 * mk + br - S.swayY * 0.3 - P.landDip * 0.15;
  posV.z += S.rec * 0.035 * (1 - a * 0.5);
  let rx = S.recRot * 0.6 + S.swayY * 1.5 + Math.sin(bobS * 2) * 0.006 * mk, ry = S.swayX * 2, rz = Math.cos(bobS) * 0.02 * mk - S.swayX * 1.2;
  const sk = smooth(S.sprintK); posV.x += sk * 0.02; posV.y -= sk * 0.04; posV.z += sk * 0.03; rx -= sk * 0.35; ry += sk * 0.75; rz += sk * 0.2;
  let rk = 0; if (S.reloading && !d.shell) { const k = S.reloadT / S.reloadDur; rk = Math.min(1, Math.sin(Math.min(1, k) * Math.PI) * 1.6); }
  if (S.reloading && d.shell) rk = 0.6;
  posV.y -= rk * 0.03; posV.x -= rk * 0.02; rx += rk * 0.25; rz += rk * 0.55; ry -= rk * 0.15;
  const swk = S.switchT > 0 ? (S.switchDir < 0 ? clamp(1 - (S.switchT - 0.22) / 0.23, 0, 1) : S.switchT / 0.22) : 0;
  posV.y -= smooth(clamp(swk, 0, 1)) * 0.3; rx -= swk * 0.8;
  const mkk = S.meleeT > 0 ? Math.sin(clamp((0.6 - S.meleeT) / 0.6, 0, 1) * Math.PI) : 0;
  posV.y -= mkk * 0.25; posV.x -= mkk * 0.05; rz -= mkk * 0.5;
  if (S.inspectT > 0) { const k = 1 - S.inspectT / 2.4; const e = Math.sin(k * Math.PI); posV.x -= e * 0.07; posV.y += e * 0.02; posV.z += e * 0.04; ry += e * 0.9 * (k < 0.5 ? 1 : 0.4); rz += e * 1.1 * smooth(clamp((k - 0.45) * 3, 0, 1)); rx += e * 0.15; }
  if (P.down) { posV.y -= 0.05; rz += 0.3; }
  if (G.drinkK) { posV.y -= G.drinkK * 0.35; rx -= G.drinkK * 0.6; }
  holder.position.copy(posV); holder.rotation.set(rx, ry, rz, 'YXZ'); holder.updateMatrixWorld(true);
  // Teile
  if (W.parts.slide) { const s = W.parts.slide; s.userData.x0 ??= s.position.x; const sa = W.slideAmt ?? 0.025; s.position.x = s.userData.x0 - (S.fireCd > 0 ? (S.fireCd / interval) * sa : 0) - (w.mag === 0 ? sa : 0); }
  if (W.parts.bolt && d.bolt) { const b = W.parts.bolt; b.userData.x0 ??= b.position.x; b.userData.rx0 ??= b.rotation.x; const k = S.boltT > 0 ? Math.sin(clamp(S.boltT / 0.85, 0, 1) * Math.PI) : 0; b.position.x = b.userData.x0 - k * 0.08; b.rotation.x = b.userData.rx0 + Math.min(1, k * 2) * 1.2; }
  else if (W.parts.bolt) { const b = W.parts.bolt; b.userData.z0 ??= b.position.z; b.position.z = b.userData.z0 + (S.fireCd > 0 ? S.fireCd / interval * 0.03 : 0); }
  if (W.parts.pump) { const k = S.pumpT > 0 ? Math.sin(clamp(S.pumpT / 0.55, 0, 1) * Math.PI) : 0; W.parts.pump.position.z = k * 0.09; }
  if (W.parts.cyl) W.parts.cyl.rotation.z = (S.shotCount + (S.fireCd > 0 ? 1 - S.fireCd / interval : 0)) * TAU / 6;
  if (W.parts.core) { W.parts.core.material.emissiveIntensity = 2.5 + Math.sin(t * 9) * 0.8 + (S.fireCd > 0 ? 4 : 0); W.parts.core.scale.set(1, 1, Math.max(0.15, w.mag / stat(w, 'mag'))); }
  if (W.parts.arc) { const ap = W.parts.arc.geometry.attributes.position; let n = 0; if (Math.random() < 0.6) for (let k = 0; k < 3; k++) { const a0 = k / 3 * TAU + 0.5, a1 = a0 + TAU / 3; let px = Math.cos(a0) * 0.025, py = 0.02 + Math.sin(a0) * 0.025; for (let s = 1; s <= 5; s++) { const f = s / 5; const nx = lerp(Math.cos(a0), Math.cos(a1), f) * 0.025 + rnd(-0.008, 0.008), ny = 0.02 + lerp(Math.sin(a0), Math.sin(a1), f) * 0.025 + rnd(-0.008, 0.008); ap.setXYZ(n++, px, py, -0.42); ap.setXYZ(n++, nx, ny, -0.42); px = nx; py = ny; } } W.parts.arc.geometry.setDrawRange(0, n); ap.needsUpdate = true; }
  // Magazin
  let magOff = 0, handLK = 0;
  if (W.parts.mag && S.reloading && !d.shell) {
    const k = S.reloadT / S.reloadDur;
    magOff = k < 0.25 ? smooth(k / 0.25) : k < 0.45 ? 1 + (k - 0.25) * 6 : k < 0.6 ? 2.2 - (k - 0.45) / 0.15 * 1.2 : k < 0.8 ? 1 - smooth((k - 0.6) / 0.2) : 0;
    handLK = k < 0.15 ? k / 0.15 : k < 0.85 ? 1 : 1 - (k - 0.85) / 0.15;
  }
  if (W.parts.mag && W.magHome) {
    W.parts.mag.position.copy(W.magHome); W.parts.mag.position.y -= magOff * 0.12;
    if (w.id === 'pistole') W.parts.mag.visible = S.reloading && magOff > 0.05;
    else if (w.id === 'rakete') W.parts.mag.visible = w.mag > 0 || (S.reloading && S.reloadT / S.reloadDur > 0.6);
    else W.parts.mag.visible = !(S.reloading && !d.shell && magOff > 1.6);
  }
  // Besonderes Nachladen der Strahlenwaffen
  let rlHand = null;
  if (W.rl) {
    const R = W.rl, c = W.parts.rcell; const k = S.reloading ? S.reloadT / S.reloadDur : 1; let out = 0, fall = 0, vis = true, glow = 0;
    if (S.reloading) {
      if (k < 0.12) out = 0; else if (k < 0.3) out = smooth((k - 0.12) / 0.18); else if (k < 0.42) { out = 1; fall = (k - 0.3) / 0.12; } else if (k < 0.55) vis = false; else if (k < 0.75) { out = 1 - smooth((k - 0.55) / 0.2); glow = (k - 0.55) / 0.2; } else glow = 1 - (k - 0.75) / 0.25 * 0.6;
      const st = S.rlStep || 0; const ev = (n, fn) => { if (st < n) { S.rlStep = n; fn(); } };
      const wp = () => { c.getWorldPosition(tmpV2); return tmpV2.applyMatrix4(G.camera.matrixWorld); };
      if (d.frost) {
        ev(1, () => { G.sfx && G.sfx('steam'); });
        if (k > 0.05 && k < 0.4 && Math.random() < 0.7) { const p = wp(); FX.smoke.emit({ x: p.x, y: p.y + 0.05, z: p.z, vx: rnd(-0.4, 0.4), vy: rnd(0.6, 1.4), vz: rnd(-0.4, 0.4), life: rnd(0.6, 1.1), s0: 0.06, s1: rnd(0.3, 0.5), r: 0.9, g: 0.94, b: 1, a: 0.45, drag: 1.5 }); }
        ev2(k, 0.3, 2, () => G.sfx && G.sfx('cell_out')); ev2(k, 0.72, 3, () => { G.sfx && G.sfx('reload_in'); G.sfx && G.sfx('charge'); });
        ev2(k, 0.88, 4, () => { G.sfx && G.sfx('bolt'); const p = wp(); sparks(p, 8, R.col, 2); });
      } else {
        ev2(k, 0.3, 2, () => { const p = wp(); sparks(p, 10, R.col, 3); G.sfx && G.sfx('zap', null, 0.5); });
        ev2(k, 0.72, 3, () => { G.sfx && G.sfx('reload_in'); G.sfx && G.sfx('charge'); });
        if (k > 0.75 && Math.random() < 0.25) { muzzleWorldPos(muzW); bolt(muzW, tmpV.copy(muzW).add(tmpV3.set(rnd(-0.08, 0.08), rnd(-0.06, 0.08), rnd(-0.08, 0.08))), 0.08, R.col, 0.5, 1); }
      }
      if (R.ring && W.parts.rring) { const rr = W.parts.rring; const pk = k < 0.1 ? smooth(k / 0.1) : k < 0.8 ? 1 : k < 0.88 ? 1 - smooth((k - 0.8) / 0.08) : 0; rr.position.copy(R.ring); rr.position.x -= pk * 0.035; }
    } else if (R.ring && W.parts.rring) W.parts.rring.position.copy(R.ring);
    c.visible = vis; c.position.copy(R.home).addScaledVector(R.dir, out * R.dist); c.rotation.set(0, 0, 0);
    if (fall > 0) { c.position.y -= fall * fall * 0.25; c.position.z += fall * 0.05; c.rotation.z = fall * 2.5; c.rotation.x = fall * 1.2; }
    const pulse = (S.reloading ? glow : 0) * (0.7 + Math.sin(t * 30) * 0.3);
    for (const m of W.glowM) { m.userData.e0 ??= m.emissiveIntensity; m.userData.c0 ??= m.emissive.getHex(); if (pulse > 0.01) { m.emissive.setHex(R.glow); m.emissiveIntensity = m.userData.e0 + pulse * 1.6; } else { m.emissive.setHex(m.userData.c0); m.emissiveIntensity = m.userData.e0; } }
    if (S.reloading && vis && k > 0.1 && k < 0.8) { c.updateMatrixWorld(true); c.getWorldPosition(mp); holder.worldToLocal(mp); rlHand = mp; }
    if (S.reloading && pulse > 0.05) { c.getWorldPosition(tmpV3); vmLight.color.setHex(R.glow); vmLight.position.copy(tmpV3); }
  }
  // Hände
  const HR = W.hands.R, HL = W.hands.L;
  holder.getWorldQuaternion(q2);
  handR.position.fromArray(HR.p).applyMatrix4(holder.matrixWorld); q.setFromEuler(eul.set(HR.r[0], HR.r[1], HR.r[2])); handR.quaternion.copy(q2).multiply(q);
  lp.fromArray(HL.p);
  if (handLK > 0 && W.parts.mag) { mp.copy(W.parts.mag.position); mp.y -= 0.06; mp.x -= 0.02; lp.lerp(mp, smooth(handLK)); }
  if (W.rl && S.reloading) { const k = S.reloadT / S.reloadDur; const hk = k < 0.1 ? k / 0.1 : k > 0.85 ? Math.max(0, 1 - (k - 0.85) / 0.15) : 1; if (rlHand) { tmpV3.copy(rlHand); tmpV3.x -= 0.035; tmpV3.y -= 0.02; lp.lerp(tmpV3, smooth(hk)); } else lp.set(-0.12, -0.2, 0.05); }
  if (S.reloading && d.shell) { const k = Math.sin(clamp(S.reloadT / S.reloadDur, 0, 1) * Math.PI); lp.set(lerp(HL.p[0], -0.02, k), lerp(HL.p[1], -0.06, k), lerp(HL.p[2], 0.0, k)); }
  if (W.parts.pump) lp.z += W.parts.pump.position.z;
  handL.position.copy(lp).applyMatrix4(holder.matrixWorld); q.setFromEuler(eul.set(HL.r[0], HL.r[1], HL.r[2])); handL.quaternion.copy(q2).multiply(q);
  wristR.copy(handR.userData.wrist).applyQuaternion(handR.quaternion).add(handR.position);
  wristL.copy(handL.userData.wrist).applyQuaternion(handL.quaternion).add(handL.position);
  placeArm(armR, wristR, shR); placeArm(armL, wristL, shL);
  handL.visible = armL.visible = mkk < 0.5;
  knife.visible = knifeArm.visible = S.meleeT > 0;
  if (S.meleeT > 0) {
    const k = clamp((0.6 - S.meleeT) / 0.6, 0, 1); const s = smooth(k);
    knife.position.set(lerp(0.25, -0.12, s), lerp(-0.12, -0.06, s) + Math.sin(k * Math.PI) * 0.06, lerp(-0.3, -0.42, Math.sin(k * Math.PI)));
    knife.rotation.set(-0.2, lerp(1.2, -0.4, s), lerp(-1.3, -1.6, s), 'YXZ'); knife.updateMatrixWorld(true);
    knifeHand.getWorldQuaternion(q); knifeHand.getWorldPosition(tmpV2);
    tmpV.copy(knifeHand.userData.wrist).applyQuaternion(q).add(tmpV2); placeArm(knifeArm, tmpV, shR);
  }
  S.flashT -= dt; flash.visible = S.flashT > 0 && !d.chain && !d.plasma; vmLight.intensity = S.flashT > 0 ? 4 : 0;
  if (W.rl && S.reloading) { const k = S.reloadT / S.reloadDur; if (k > 0.55) vmLight.intensity = Math.max(vmLight.intensity, (1 - Math.abs(k - 0.75) * 4) * 0.6); } else vmLight.color.setHex(0xffb060), (VM && vmLight.position.copy(VM.muzzle));
  for (const s of shells) { if (s.t <= 0) continue; s.t -= dt; s.v.y -= dt * 6; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; if (s.t <= 0 || s.m.position.y < -0.8) { s.m.visible = false; s.t = 0; } }
  animateSkins(t);
  const wk = G.weather; vmHemi.intensity = 0.6 + (wk ? wk.flashNow * 2 : 0); vmDir.intensity = 1.2 * (1 - (wk ? wk.indoorK : 0) * 0.5);
  G.hudW = { name: wName(w), mag: w.mag, res: w.res, magMax: stat(w, 'mag'), reloading: S.reloading, reloadK: S.reloading ? S.reloadT / S.reloadDur : 0, up: w.up, cls: d.cls, aa: !!aaTarget };
}
export function animateSkins(t) {
  for (const m of animMats) { const e = m.emissiveMap; if (!e) continue; e.offset.x = t * 0.05; if (m.userData.anim === 'elec') m.emissiveIntensity = 1.5 + Math.random() * 1.5; else if (m.userData.anim === 'elem') m.emissive.setHSL(0.03 + Math.sin(t * 0.7) * 0.03 + (Math.sin(t * 0.3) > 0.6 ? 0.5 : 0), 1, 0.55); else if (m.userData.anim === 'leg') m.emissive.setHSL(0.78 + Math.sin(t * 0.5) * 0.06, 0.8, 0.6); else m.emissiveIntensity = 1.2 + Math.sin(t * 3) * 0.5; }
}
export function renderViewmodel(r) { if (!G.weaponsReady || G.hideVM) return; r.render(G.vmScene, G.vmCamera); }
export function buildPreview(id, skin, up) { return build(id, skin, up); }
