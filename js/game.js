// Dead Ground – Spielsystem: Runden, Gold, Perks, Schild, Gesundheit, Wiederbelebung, Türen, Kiste, Verstärker, Strom, XP, Speichern
import { THREE, G, clamp, lerp, damp, rnd, pick, TAU, canvasTex, persist, boxGeo, pbr, Q } from './core.js';
import { DOORS, SPAWNS, SPOTS, LAMPS, openDoor, closeDoor, zoneAt, groundAt, ZONES, ARCS, prop } from './world.js';
import { cloneModel, MODELS, flattenGroup } from './assets.js';
import { P, resetPlayer, camDir } from './player.js';
import { I, setUseVisible } from './input.js';
import { ZB, reachable, spawnZombie, spawnBoss, clearZombies, killAll, invalidateFlow } from './zombies.js';
import { WDEF, BOX_POOL, SKINS, INV, cur, giveWeapon, hasWeapon, refillAmmo, maxAmmoAll, upgradeCurrent, resetInventory, stat, wName, buildPreview, WS } from './weapons.js';
import { explosion, sparks, FX, glowPuff, bolt, dustBurst } from './fx.js';
import { W as WEATHER, setBossWeather } from './weather.js';

export const PERKS = {
  leben: { name: 'Lebensverstärkung', price: 2500, col: 0xff3030, desc: 'Du hältst 7 statt 3 Treffer aus.' },
  revive: { name: 'Wiederbelebung', price: 500, col: 0x40a0ff, desc: 'Steh nach dem Niederschlag von selbst wieder auf. Wird dabei verbraucht und kann neu gekauft werden: 500, 1500, 2500, 3250, danach immer 5000 G.' },
  tempo: { name: 'Schnelleres Laufen', price: 2500, col: 0xffd030, desc: 'Schneller laufen und länger sprinten.' },
  doppel: { name: 'Doppelschuss', price: 2500, col: 0xff8a20, desc: 'Jeder Schuss feuert 2 Projektile.' },
  schild: { name: 'Schutzschild', price: 5000, col: 0x40ff90, desc: 'Schild mit 3 Punkten (rot/gelb/grün). Lädt nur durch Kills auf.' },
};
// Wiederbelebung wird pro Kauf teurer: 500, 1500, 2500, 3250, danach immer 5000
const REVIVE_PRICES = [500, 1500, 2500, 3250, 5000];
export function perkPrice(id) { if (id !== 'revive') return PERKS[id].price; const n = (GAME.run && GAME.run.reviveBuys) || 0; return REVIVE_PRICES[Math.min(n, REVIVE_PRICES.length - 1)]; }
export const GAME = {
  run: null, instaKill: false, roundSpeedMul: 1,
  onShotResult, onDeath, damagePlayer, bossSummon,
};
const R = () => GAME.run;
export const LEVEL_UNLOCKS = [
  { lvl: 3, text: 'Kriegskasse: +250 Startgold', key: 'gold250' },
  { lvl: 5, text: 'Revolver als Startwaffe', key: 'revolverStart' },
  { lvl: 7, text: 'Kampfmesser: +50 % Messerschaden', key: 'knife' },
  { lvl: 10, text: 'Kriegskasse II: +500 Startgold', key: 'gold500' },
  { lvl: 13, text: 'Schnellladen: 10 % schneller nachladen', key: 'reload' },
  { lvl: 18, text: 'Nachschub: +25 % Reservemunition beim Kauf', key: 'ammo' },
];
export const ACHIEVEMENTS = [
  ['erster', 'Erstes Blut', 'Töte deinen ersten Zombie'], ['r5', 'Überlebender', 'Erreiche Runde 5'], ['r10', 'Veteran', 'Erreiche Runde 10'], ['r20', 'Unaufhaltsam', 'Erreiche Runde 20'], ['r30', 'Legende', 'Erreiche Runde 30'],
  ['koloss', 'Kolossbezwinger', 'Besiege den Koloss'], ['brut', 'Brutzerstörer', 'Besiege die Brutmutter'], ['waechter', 'Wächterfall', 'Besiege den Wächter'],
  ['kopf100', 'Scharfschütze', '100 Kopfschüsse insgesamt'], ['upgrade', 'Verstärkt', 'Verstärke eine Waffe'], ['alleperks', 'Voll aufgerüstet', 'Besitze alle 5 Perks gleichzeitig'], ['wunder', 'Göttlicher Zorn', 'Hol dir den Blitzwerfer'], ['strom', 'Elektriker', 'Aktiviere alle 3 Generatoren'],
];
export const hasUnlock = k => { const u = LEVEL_UNLOCKS.find(x => x.key === k); return u && G.save.level >= u.lvl; };
export const xpNeed = L => 400 + L * 200;

// ---------- Mods für Spieler/Waffen ----------
export function gameMods() {
  const r = R(); if (!r) return {};
  return { speedMul: (r.perks.tempo ? 1.13 : 1) * (cur() && WDEF[cur().id].slow || 1), sprintTime: r.perks.tempo ? 9 : 5, doubleShot: !!r.perks.doppel, reloadMul: hasUnlock('reload') ? 0.9 : 1, meleeMul: hasUnlock('knife') ? 1.5 : 1, onStep: s => G.sfx && G.sfx('step', null, s ? 0.5 : 0.32), onLand: v => G.sfx && G.sfx('land', null, 0.5), onJump: () => G.sfx && G.sfx('jump', null, 0.3) };
}

// ---------- Interaktionen ----------
const INTER = [];
function inter(o) { INTER.push(o); return o; }

// ---------- 3D: Perk-Automaten ----------
const PERK_SPOTS = { revive: [-16.9, 44, Math.PI / 2], leben: [-22.9, 14, Math.PI / 2], tempo: [-60.8, -22, Math.PI / 2], doppel: [-50.9, -80, Math.PI / 2], schild: [52.9, -30, -Math.PI / 2] };
function perkIcon(id, g, s, col) {
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = s * 0.06; g.lineCap = 'round'; g.lineJoin = 'round'; const c = s / 2;
  g.beginPath();
  if (id === 'leben') { g.moveTo(c, s * 0.78); g.bezierCurveTo(s * 0.1, s * 0.45, s * 0.25, s * 0.12, c, s * 0.32); g.bezierCurveTo(s * 0.75, s * 0.12, s * 0.9, s * 0.45, c, s * 0.78); g.fill(); }
  else if (id === 'revive') { g.fillRect(c - s * 0.08, s * 0.2, s * 0.16, s * 0.6); g.fillRect(s * 0.2, c - s * 0.08, s * 0.6, s * 0.16); }
  else if (id === 'tempo') { g.moveTo(s * 0.55, s * 0.12); g.lineTo(s * 0.3, s * 0.52); g.lineTo(s * 0.5, s * 0.52); g.lineTo(s * 0.42, s * 0.88); g.lineTo(s * 0.72, s * 0.42); g.lineTo(s * 0.52, s * 0.42); g.closePath(); g.fill(); }
  else if (id === 'doppel') { for (const x of [0.36, 0.64]) { g.beginPath(); g.moveTo(s * x - s * 0.08, s * 0.8); g.lineTo(s * x - s * 0.08, s * 0.38); g.quadraticCurveTo(s * x, s * 0.12, s * x + s * 0.08, s * 0.38); g.lineTo(s * x + s * 0.08, s * 0.8); g.closePath(); g.fill(); } }
  else if (id === 'schild') { g.moveTo(c, s * 0.12); g.lineTo(s * 0.82, s * 0.25); g.quadraticCurveTo(s * 0.8, s * 0.7, c, s * 0.9); g.quadraticCurveTo(s * 0.2, s * 0.7, s * 0.18, s * 0.25); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(c, s * 0.25); g.lineTo(c, s * 0.75); g.stroke(); }
}
export function perkIconURL(id, size = 64) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); perkIcon(id, g, size, '#' + new THREE.Color(PERKS[id].col).getHexString()); return c.toDataURL(); }
const machines = {};
function buildPerkMachine(id) {
  const D = PERKS[id]; const [x, z, ry] = PERK_SPOTS[id]; const y = groundAt(x, z);
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = ry;
  const col = new THREE.Color(D.col);
  const body = new THREE.MeshStandardMaterial({ color: col.clone().multiplyScalar(0.45), metalness: 0.6, roughness: 0.45, map: G.rustTex });
  const trim = new THREE.MeshStandardMaterial({ color: 0x2a2826, metalness: 0.9, roughness: 0.35 });
  const add = (m, px, py, pz) => { m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; };
  add(new THREE.Mesh(boxGeo(1.1, 2.0, 0.75, 1), body), 0, 1.0, 0);
  add(new THREE.Mesh(boxGeo(1.18, 0.12, 0.82, 1), trim), 0, 2.06, 0); add(new THREE.Mesh(boxGeo(1.18, 0.1, 0.82, 1), trim), 0, 0.05, 0);
  // Schild oben (leuchtend)
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  const drawSign = price => {
  g.fillStyle = '#0b0a09'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#' + col.getHexString(); g.lineWidth = 8; g.strokeRect(10, 10, 492, 236);
  g.save(); g.translate(20, 40); perkIcon(id, g, 176, '#' + col.getHexString()); g.restore();
  g.fillStyle = '#f4ecd8'; g.font = 'bold 40px Georgia, serif'; const words = D.name.split(/(?=verstärkung|belebung|Laufen|schuss|schild)/i);
  let yy = 95; for (const w0 of (D.name.length > 14 ? [D.name.slice(0, Math.ceil(D.name.length / 2)), D.name.slice(Math.ceil(D.name.length / 2))] : [D.name])) { g.fillText(w0.replace(/^\s+/, ''), 210, yy); yy += 46; }
  g.fillStyle = '#' + col.getHexString(); g.font = 'bold 44px monospace'; g.fillText(price + ' G', 210, 210);
  };
  drawSign(D.price);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const signM = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.4 });
  const sign = add(new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.53, 0.06), [trim, trim, trim, trim, signM, trim]), 0, 1.62, 0.38);
  // Glasfront mit Flaschen
  const glass = new THREE.MeshStandardMaterial({ color: 0x223040, metalness: 0.3, roughness: 0.05, transparent: true, opacity: 0.35 });
  add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.02), glass), 0, 0.95, 0.38);
  const bottleM = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6, roughness: 0.15, transparent: true, opacity: 0.85 });
  const bg = new THREE.LatheGeometry([[0, 0], [0.045, 0], [0.05, 0.02], [0.05, 0.16], [0.022, 0.21], [0.018, 0.26], [0.02, 0.27], [0, 0.27]].map(p => new THREE.Vector2(p[0], p[1])), 12);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) add(new THREE.Mesh(bg, bottleM), -0.27 + i * 0.18, 0.66 + r * 0.33, 0.2);
  add(new THREE.Mesh(boxGeo(0.4, 0.14, 0.1, 1), trim), 0, 0.34, 0.37);
  for (let i = 0; i < 8; i++) add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 2 })), -0.48 + (i % 2) * 0.96, 0.3 + Math.floor(i / 2) * 0.45, 0.39);
  flattenGroup(grp, [BOX.show, BOX.beam, BOX.lid]); G.scene.add(grp);
  const fwd = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
  const lamp = { p: new THREE.Vector3(x, y + 1.7, z).addScaledVector(fwd, 0.9), color: col.clone(), int: 3.5, dist: 6, flick: 0.04, ph: rnd(TAU), prio: 5 }; LAMPS.push(lamp);
  // Kollision
  G.blockBox && G.blockBox(x - 0.62, z - 0.62, x + 0.62, z + 0.62, y + 2.1);
  const m = { id, grp, signM, lamp, fwd, pos: new THREE.Vector3(x, y + 1, z).addScaledVector(fwd, 0.8), bottleM, shown: D.price, setPrice: p => { if (m.shown === p) return; m.shown = p; drawSign(p); tex.needsUpdate = true; } };
  machines[id] = m;
  inter({
    pos: m.pos, r: 1.6, kind: 'perk', text: () => { const r = R(); if (r.perks[id]) return D.name + ' – bereits gekauft'; return D.name + ' kaufen – ' + perkPrice(id) + ' G'; },
    use: () => buyPerk(id),
  });
}
function buyPerk(id) {
  const r = R(), D = PERKS[id]; const m = machines[id];
  if (r.perks[id]) { G.sfx('deny'); G.ui.toast('Bereits gekauft'); return; }
  const price = perkPrice(id);
  if (r.gold < price) { G.sfx('deny'); G.ui.toast('Nicht genug Gold'); m.signM.emissiveIntensity = 0.2; setTimeout(() => m.signM.emissiveIntensity = 1.3, 250); return; }
  r.gold -= price; r.perks[id] = true; G.sfx('buy'); G.sfx('perkjingle'); G.ui.goldPop(-price);
  if (id === 'revive') { r.reviveBuys = (r.reviveBuys || 0) + 1; updatePerkSigns(); }
  m.flash = 1; drink(D.col);
  if (id === 'leben') { r.maxHp = 7; r.hp = 7; }
  if (id === 'schild') { r.shield = 3; r.shieldKills = 0; }
  G.ui.toast(D.name + ' aktiviert!', '#' + new THREE.Color(D.col).getHexString());
  if (Object.keys(PERKS).every(k => r.perks[k])) achieve('alleperks');
  G.ui.perks();
}
export function updatePerkSigns() { for (const k in machines) machines[k].setPrice && machines[k].setPrice(perkPrice(k)); }
// Trink-Animation in der Ansicht
let bottle = null;
function drink(col) {
  if (!bottle) {
    const bg = new THREE.LatheGeometry([[0, 0], [0.045, 0], [0.05, 0.02], [0.05, 0.16], [0.022, 0.21], [0.018, 0.26], [0.02, 0.27], [0, 0.27]].map(p => new THREE.Vector2(p[0], p[1])), 16);
    bottle = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ roughness: 0.1, transparent: true, opacity: 0.9, emissiveIntensity: 0.8 })); bottle.frustumCulled = false; bottle.scale.setScalar(0.82); G.vmScene.add(bottle);
  }
  bottle.material.color.set(col); bottle.material.emissive = new THREE.Color(col); G.drinkT = 1.6; bottle.visible = true;
}
function updateDrink(dt) {
  if (!bottle) return;
  if (G.drinkT > 0) {
    G.drinkT -= dt; const k = 1 - G.drinkT / 1.6; const up = Math.sin(clamp(k, 0, 1) * Math.PI);
    const tip = smooth01((k - 0.22) / 0.33) * (k < 0.8 ? 1 : Math.max(0, 1 - (k - 0.8) * 5));
    // Flasche hoch zum Mund: Hals zeigt zur Kamera, Boden kippt nach oben weg
    bottle.position.set(0.1 - tip * 0.04, -0.4 + up * 0.22 + tip * 0.12, -0.42 + tip * 0.06); bottle.rotation.set(0.15 + tip * 0.55, 0, -0.1 + tip * 2.05);
    G.drinkK = up; if (k > 0.35 && k < 0.42 && !G.drinkSnd) { G.drinkSnd = true; G.sfx('drink'); }
    if (G.drinkT <= 0) { bottle.visible = false; G.drinkK = 0; G.drinkSnd = false; G.sfx('burp', null, 0.4); }
  }
}
const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ---------- Wandwaffen ----------
const WALLBUYS = [['repetier', 17.75, 50, -Math.PI / 2], ['mp', -7.75, 9, Math.PI / 2], ['flinte', 7.65, -45, -Math.PI / 2], ['sturm', -34.45, -86, -Math.PI / 2]];
function buildWallBuy(id, x, z, ry) {
  const y = groundAt(x, z); const grp = new THREE.Group(); grp.position.set(x, y + 1.5, z); grp.rotation.y = ry;
  // Kreideumriss
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(235,230,215,.85)'; g.lineWidth = 5; g.setLineDash([14, 6]); g.strokeRect(14, 14, 484, 228);
  g.fillStyle = 'rgba(235,230,215,.9)'; g.font = 'bold 34px Georgia,serif'; g.fillText(WDEF[id].name, 30, 225); g.font = 'bold 30px monospace'; g.textAlign = 'right'; g.fillText(WDEF[id].price + ' G', 480, 52);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 })); grp.add(pl);
  const W = buildPreview(id, 'militaer', false); const wg = W.group; wg.rotation.y = Math.PI / 2; const s = 1.15; wg.scale.setScalar(s); wg.position.set(0.05, 0.02, 0.06);
  wg.traverse(o => { o.frustumCulled = true; if (o.isMesh) o.castShadow = true; }); grp.add(wg);
  flattenGroup(grp, [BOX.show, BOX.beam, BOX.lid]); G.scene.add(grp);
  const fwd = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
  LAMPS.push({ p: new THREE.Vector3(x, y + 2.2, z).addScaledVector(fwd, 0.6), color: new THREE.Color(0xffe2b0), int: 1.5, dist: 4, flick: 0.1, ph: rnd(TAU) });
  const pos = new THREE.Vector3(x, y + 1, z).addScaledVector(fwd, 0.7);
  inter({
    pos, r: 1.7, kind: 'wall', text: () => { const own = INV.slots.find(s => s.id === id); return own ? 'Munition ' + WDEF[id].name + ' – ' + ammoPrice(id) + ' G' : WDEF[id].name + ' kaufen – ' + WDEF[id].price + ' G'; },
    use: () => {
      const r = R(); const own = INV.slots.find(s => s.id === id);
      const price = own ? ammoPrice(id) : WDEF[id].price;
      if (r.gold < price) { G.sfx('deny'); G.ui.toast('Nicht genug Gold'); return; }
      if (own && own.res >= stat(own, 'res')) { G.ui.toast('Munition voll'); return; }
      r.gold -= price; G.ui.goldPop(-price); G.sfx('buy');
      if (own) { refillAmmo(own); own.mag = stat(own, 'mag'); if (hasUnlock('ammo')) own.res = Math.round(own.res * 1.25); }
      else { giveWeapon(id); if (hasUnlock('ammo')) cur().res = Math.round(cur().res * 1.25); }
    },
  });
}
const ammoPrice = id => { const own = INV.slots.find(s => s.id === id); return own && own.up ? 4500 : Math.round(WDEF[id].price / 2); };

// ---------- Nachschubkiste (Zufallswaffe) ----------
const BOX_LOCS = [[12, 22, 0], [20, -26, Math.PI / 2], [50, 8, 0]];
const BOX = { loc: 0, uses: 0, state: 'idle', t: 0, weapon: null, grp: null, lid: null, show: null, light: null, beam: null };
function buildBox() {
  const grp = new THREE.Group(); BOX.grp = grp;
  const crate = MODELS.wooden_military_crate ? cloneModel('wooden_military_crate', /^wooden_military_crate$|latch/) : new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 0.7), new THREE.MeshStandardMaterial({ color: 0x5a4630 }));
  const bb = new THREE.Box3().setFromObject(crate); const sx = 1.5 / (bb.max.x - bb.min.x); crate.scale.setScalar(sx); const bb2 = new THREE.Box3().setFromObject(crate); crate.position.y = -bb2.min.y; grp.add(crate);
  const lid = MODELS.wooden_military_crate ? cloneModel('wooden_military_crate', /lid/) : new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.7), new THREE.MeshStandardMaterial({ color: 0x5a4630 }));
  lid.scale.setScalar(sx); const lb = new THREE.Box3().setFromObject(lid); const piv = new THREE.Group(); piv.position.set(0, bb2.max.y - bb2.min.y, -(lb.max.z - lb.min.z) / 2); lid.position.set(0, -lb.min.y * 0 - (lb.min.y), (lb.max.z - lb.min.z) / 2); piv.add(lid); grp.add(piv); BOX.lid = piv;
  // Symbol
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, 256, 128); g.fillStyle = '#e8d8a8'; g.font = 'bold 54px Georgia,serif'; g.textAlign = 'center'; g.fillText('? ? ?', 128, 82);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshStandardMaterial({ map: tex, transparent: true, emissive: 0xffd890, emissiveMap: tex, emissiveIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })); lbl.position.set(0, 0.32, 0.36); grp.add(lbl);
  BOX.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 40, 16, 1, true).translate(0, 20, 0), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); grp.add(BOX.beam);
  BOX.show = new THREE.Group(); grp.add(BOX.show);
  grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); BOX.beam.castShadow = false;
  flattenGroup(grp, [BOX.show, BOX.beam, BOX.lid]); G.scene.add(grp);
  BOX.light = { p: new THREE.Vector3(), color: new THREE.Color(0xffd890), int: 2.5, dist: 5, flick: 0, ph: 0, prio: 4 }; LAMPS.push(BOX.light);
  BOX.pos = new THREE.Vector3(); placeBox(0); // Bedienpunkt direkt vor der Kiste
  inter({ pos: BOX.pos, r: 1.9, kind: 'box', text: () => BOX.state === 'ready' ? (WDEF[BOX.weapon].name + ' nehmen') : BOX.state === 'idle' ? 'Nachschubkiste – 950 G' : '', use: useBox });
}
const BOXPREV = {};
function boxPrev(id) {
  if (!BOXPREV[id]) {
    const W = buildPreview(id, 'militaer', false); W.group.rotation.y = Math.PI / 2; const h = new THREE.Group(); h.add(W.group); flattenGroup(h);
    // mittig über der Kiste, gut sichtbare Größe (ca. 1,1 m lang) und leichtes Leuchten
    const bb = new THREE.Box3().setFromObject(h), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    const k = 1.1 / Math.max(sz.x, sz.y, sz.z, 0.01); for (const ch of h.children) ch.position.sub(c);
    const o = new THREE.Group(); h.scale.setScalar(k); o.add(h);
    h.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xffe0a0); m.material.emissiveIntensity = 0.22; m.castShadow = false; } });
    BOXPREV[id] = o;
  }
  return BOXPREV[id];
}
function placeBox(i) {
  BOX.loc = i; const [x, z, ry] = BOX_LOCS[i]; const y = groundAt(x, z); BOX.grp.position.set(x, y, z); BOX.grp.rotation.y = ry; BOX.light.p.set(x, y + 1.4, z);
  const fwd = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)); if (BOX.pos) BOX.pos.set(x, y + 0.7, z).addScaledVector(fwd, 0.6);
  G.blockBox && G.blockBox(x - 0.8, z - 0.45, x + 0.8, z + 0.45, y + 0.7, 'box');
}
function useBox() {
  const r = R();
  if (BOX.state === 'ready') { giveWeapon(BOX.weapon); if (WDEF[BOX.weapon].wonder) achieve('wunder'); BOX.state = 'closing'; BOX.t = 0; BOX.show.clear(); G.sfx('buy'); return; }
  if (BOX.state !== 'idle') return;
  if (r.gold < 950) { G.sfx('deny'); G.ui.toast('Nicht genug Gold'); return; }
  r.gold -= 950; G.ui.goldPop(-950); BOX.uses++;
  // faire Auswahl: keine Waffe, die man schon trägt; Wunderwaffe & Rakete seltener
  const pool = BOX_POOL.filter(id => !hasWeapon(id));
  const weights = pool.map(id => WDEF[id].wonder ? 0.5 : id === 'rakete' ? 0.7 : 1);
  let s = weights.reduce((a, b) => a + b, 0) * Math.random(); let pickId = pool[0];
  for (let i = 0; i < pool.length; i++) { s -= weights[i]; if (s <= 0) { pickId = pool[i]; break; } }
  // Umzug (Pech): ab 4 Nutzungen 1/10, Gold zurück
  BOX.move = BOX.uses > 4 && Math.random() < 0.1;
  BOX.weapon = pickId; BOX.state = 'rolling'; BOX.t = 0; BOX.cycleT = 0; G.sfx('boxopen'); G.sfx('boxmusic');
}
function updateBox(dt) {
  if (!BOX.grp) return;
  BOX.beam.material.opacity = 0.06 + Math.sin(G.t * 2) * 0.02;
  if (BOX.state === 'idle') { BOX.lid.rotation.x = damp(BOX.lid.rotation.x, 0, 6, dt); return; }
  BOX.t += dt; BOX.lid.rotation.x = damp(BOX.lid.rotation.x, -1.9, 5, dt);
  if (BOX.state === 'rolling') {
    BOX.cycleT -= dt; const k = BOX.t / 4.5;
    if (BOX.cycleT <= 0) { BOX.cycleT = 0.08 + k * k * 0.35; BOX.show.clear(); const id = k > 0.97 ? BOX.weapon : pick(BOX_POOL); BOX.show.add(boxPrev(id)); G.sfx('tick', BOX.grp.position, 0.3); }
    BOX.show.position.set(0, 0.6 + Math.min(1, BOX.t / 3) * 0.7, 0);
    BOX.light.int = 3 + Math.sin(G.t * 20) * 1.5;
    if (BOX.t > 4.5) {
      if (BOX.move) { BOX.state = 'moving'; BOX.t = 0; BOX.show.clear(); R().gold += 950; G.ui.goldPop(950); G.ui.toast('Die Kiste wandert weiter …'); G.sfx('boxmove'); return; }
      BOX.state = 'ready'; BOX.t = 0; BOX.show.clear(); BOX.show.add(boxPrev(BOX.weapon));
    }
  } else if (BOX.state === 'ready') { BOX.show.rotation.y = Math.sin(G.t) * 0.3; BOX.show.position.y = 1.25 - Math.min(1, BOX.t / 9) * 0.6; if (BOX.t > 9) { BOX.state = 'closing'; BOX.t = 0; BOX.show.clear(); } }
  else if (BOX.state === 'closing') { BOX.lid.rotation.x = damp(BOX.lid.rotation.x, 0, 8, dt); if (BOX.t > 0.8) BOX.state = 'idle'; }
  else if (BOX.state === 'moving') { BOX.grp.position.y += dt * 3; BOX.grp.rotation.y += dt * 4; if (BOX.t > 2.5) { BOX.uses = 0; let n; do n = (Math.random() * BOX_LOCS.length) | 0; while (n === BOX.loc); G.unblock && G.unblock('box'); placeBox(n); BOX.state = 'idle'; } }
}

// ---------- Strom & Generatoren ----------
const GENS = [{ id: 'g1', x: -21.6, z: 0.5, ry: Math.PI / 2, zone: 2 }, { id: 'g2', x: -32, z: -40.6, ry: 0, zone: 3 }, { id: 'g3', x: -49.2, z: -95.5, ry: Math.PI / 2, zone: 4 }];
function buildGenerators() {
  for (const g of GENS) {
    const y = groundAt(g.x, g.z); const obj = MODELS.portable_generator ? prop('portable_generator', g.x, g.z, g.ry, { dynamic: true, s: 1.4 }) : null;
    const lightCol = new THREE.Color(0xff2020);
    g.lamp = { p: new THREE.Vector3(g.x, y + 1.3, g.z), color: lightCol, int: 1.5, dist: 4, flick: 0.5, ph: rnd(TAU), prio: 3 }; LAMPS.push(g.lamp);
    g.on = false; g.hold = 0;
    inter({ pos: new THREE.Vector3(g.x, y + 0.8, g.z), r: 1.8, kind: 'gen', hold: true, text: () => g.on ? 'Generator läuft' : 'Generator starten (halten)', use: () => { }, holdFn: (dt) => { if (g.on) return; g.hold += dt; G.ui.progress(g.hold / 2); if (g.hold >= 2) genOn(g); }, release: () => { g.hold = 0; G.ui.progress(0); } });
  }
}
function genOn(g, silent) {
  g.on = true; g.lamp.color.set(0x40ff80); g.lamp.flick = 0.05; G.ui.progress(0);
  if (!silent) { G.sfx('generator', null, 1); sparks(g.lamp.p, 20, [0.6, 0.9, 1], 3); }
  const n = GENS.filter(x => x.on).length;
  if (!silent) G.ui.toast('Generator ' + n + '/3 aktiv');
  R().gens = GENS.filter(x => x.on).map(x => x.id);
  if (n === 3) {
    const d = DOORS.find(d => d.id === 'labor'); if (d && !d.open) { openDoor(d); unlockZones(d.zones); invalidateFlow(); }
    if (!silent) { G.ui.toast('Strom wiederhergestellt – Geheimlabor offen!', '#7cf'); G.sfx('power'); achieve('strom'); }
    LAMPS.forEach(l => { if (l.powerOn) l.off = false; });
  }
}

// ---------- Verstärker & Wunderwaffen-Werkbank ----------
const UPG = { state: 'idle', t: 0, w: null };
function buildUpgrade() {
  const p = SPOTS.upgrade; const grp = new THREE.Group(); grp.position.set(p.x, p.y, p.z);
  const metal = new THREE.MeshStandardMaterial({ color: 0x2e3238, metalness: 0.9, roughness: 0.35 }), cop = new THREE.MeshStandardMaterial({ color: 0xb86a3a, metalness: 1, roughness: 0.3 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xc080ff, emissive: 0xa050ff, emissiveIntensity: 3 });
  const base = new THREE.Mesh(boxGeo(2.2, 1.0, 1.1, 1), metal); base.position.y = 0.5; grp.add(base);
  const top = new THREE.Mesh(boxGeo(2.2, 0.4, 0.4, 1), metal); top.position.set(0, 2.2, -0.35); grp.add(top);
  for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.3, 14), cop); c.position.set(s * 0.95, 1.6, -0.35); grp.add(c); for (let i = 0; i < 5; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 8, 16), cop); t.rotation.x = Math.PI / 2; t.position.set(s * 0.95, 1.1 + i * 0.25, -0.35); grp.add(t); } }
  const slot = new THREE.Mesh(boxGeo(1.4, 0.08, 0.5, 1), glow); slot.position.set(0, 1.02, 0.05); grp.add(slot); UPG.slot = slot;
  UPG.show = new THREE.Group(); UPG.show.position.set(0, 1.25, 0.05); grp.add(UPG.show);
  grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  flattenGroup(grp, [UPG.show]); G.scene.add(grp); UPG.grp = grp;
  LAMPS.push({ p: new THREE.Vector3(p.x, p.y + 1.6, p.z - 0.8), color: new THREE.Color(0xb070ff), int: 4, dist: 8, flick: 0.2, ph: 0, prio: 3 });
  ARCS.push({ a: new THREE.Vector3(p.x - 0.95, p.y + 2.3, p.z - 0.35), to: new THREE.Vector3(p.x + 0.95, p.y + 2.3, p.z - 0.35), r: 2, t: 1, col: [0.8, 0.5, 1], rate: 1.5 });
  G.blockBox && G.blockBox(p.x - 1.15, p.z - 0.6, p.x + 1.15, p.z + 0.6, p.y + 1);
  inter({ pos: new THREE.Vector3(p.x, p.y + 1, p.z + 1.0), r: 1.8, kind: 'upg', text: () => UPG.state === 'ready' ? wNameUp(UPG.w) + ' nehmen' : UPG.state === 'idle' ? (cur() && cur().up ? 'Waffe bereits verstärkt' : 'Verstärker – Waffe aufwerten: 5000 G') : 'Verstärkung läuft …', use: useUpgrade });
  // Wunderwaffen-Werkbank
  const w = SPOTS.wonder; const bench = new THREE.Group(); bench.position.set(w.x, w.y, w.z); bench.rotation.y = Math.PI / 2;
  const tb = new THREE.Mesh(boxGeo(1.6, 0.9, 0.8, 1), metal); tb.position.y = 0.45; bench.add(tb);
  const W = buildPreview('blitz', 'militaer', false); W.group.scale.setScalar(1.6); W.group.position.set(0, 1.05, 0); W.group.rotation.set(0, Math.PI / 2, 0.15); bench.add(W.group); UPG.wonder = W.group;
  bench.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); flattenGroup(UPG.wonder); flattenGroup(bench, [UPG.wonder]); G.scene.add(bench);
  LAMPS.push({ p: new THREE.Vector3(w.x + 0.6, w.y + 1.8, w.z), color: new THREE.Color(0x60c0ff), int: 3, dist: 6, flick: 0.3, ph: 0, prio: 3 });
  G.blockBox && G.blockBox(w.x - 0.45, w.z - 0.85, w.x + 0.45, w.z + 0.85, w.y + 0.9);
  inter({ pos: new THREE.Vector3(w.x + 0.9, w.y + 1, w.z), r: 1.6, kind: 'wonder', text: () => hasWeapon('blitz') ? 'Blitzwerfer – Munition 2500 G' : 'Blitzwerfer bauen – 3000 G', use: () => { const r = R(); const own = INV.slots.find(s => s.id === 'blitz'); const price = own ? 2500 : 3000; if (r.gold < price) { G.sfx('deny'); G.ui.toast('Nicht genug Gold'); return; } r.gold -= price; G.ui.goldPop(-price); G.sfx('buy'); if (own) { refillAmmo(own); own.mag = stat(own, 'mag'); } else { giveWeapon('blitz'); achieve('wunder'); } } });
}
const wNameUp = w => WDEF[w.id].up;
function useUpgrade() {
  const r = R();
  if (UPG.state === 'ready') { const w = UPG.w; giveWeapon(w.id, true); UPG.state = 'idle'; UPG.show.clear(); G.sfx('buy'); achieve('upgrade'); return; }
  if (UPG.state !== 'idle') return;
  const w = cur(); if (!w) return; if (w.up) { G.ui.toast('Bereits verstärkt'); G.sfx('deny'); return; }
  if (r.gold < 5000) { G.sfx('deny'); G.ui.toast('Nicht genug Gold'); return; }
  r.gold -= 5000; G.ui.goldPop(-5000); UPG.w = { ...w };
  // Waffe abgeben
  INV.slots.splice(INV.cur, 1); if (!INV.slots.length) giveWeaponSilently('pistole'); INV.cur = 0; WS.switchT = 0.22; WS.switchDir = 1;
  UPG.state = 'working'; UPG.t = 0; UPG.show.clear(); const W = buildPreview(w.id, 'militaer', false); W.group.rotation.y = Math.PI / 2; W.group.scale.setScalar(1.4); UPG.show.add(W.group);
  G.sfx('upgrade');
}
function giveWeaponSilently(id) { INV.slots.push({ id, up: false, mag: WDEF[id].mag, res: Math.round(WDEF[id].res / 2) }); }
function updateUpgrade(dt) {
  if (!UPG.grp) return;
  UPG.slot.material.emissiveIntensity = 2 + Math.sin(G.t * 4) * 0.8 + (UPG.state === 'working' ? 3 : 0);
  if (UPG.wonder) UPG.wonder.position.y = 1.05 + Math.sin(G.t * 1.5) * 0.04;
  if (UPG.state === 'working') {
    UPG.t += dt; UPG.show.rotation.y += dt * 3; UPG.show.position.y = 1.25 + Math.sin(UPG.t * 3) * 0.1;
    if (Math.random() < dt * 12) { const p = UPG.grp.position; bolt(new THREE.Vector3(p.x + rnd(-1, 1), p.y + 2.2, p.z - 0.35), new THREE.Vector3(p.x + rnd(-0.4, 0.4), p.y + 1.3, p.z + 0.05), 0.12, [0.8, 0.5, 1], 0.5, 1); }
    if (UPG.t > 4) { UPG.state = 'ready'; UPG.t = 0; UPG.show.clear(); const W = buildPreview(UPG.w.id, G.save.skin[UPG.w.id] || 'militaer', true); W.group.rotation.y = Math.PI / 2; W.group.scale.setScalar(1.4); UPG.show.add(W.group); G.sfx('upgradedone'); }
  } else if (UPG.state === 'ready') { UPG.t += dt; UPG.show.rotation.y = Math.sin(G.t) * 0.4; if (UPG.t > 15) { /* Waffe bleibt liegen, bis sie geholt wird */ } }
}

// ---------- Türen ----------
function buildDoorInteractions() {
  for (const d of DOORS) {
    if (d.needsPower) { inter({ pos: d.pos, r: 2.2, kind: 'door', text: () => d.open ? '' : 'Tresortür – Strom nötig (3 Generatoren)', use: () => { G.sfx('deny'); } }); continue; }
    inter({ pos: d.pos, r: 2.3, kind: 'door', text: () => d.open ? '' : d.label + ' – ' + d.cost + ' G', use: () => buyDoor(d) });
  }
}
function buyDoor(d) {
  const r = R(); if (d.open) return;
  if (r.gold < d.cost) { G.sfx('deny'); G.ui.toast('Nicht genug Gold'); return; }
  r.gold -= d.cost; G.ui.goldPop(-d.cost); openDoor(d); unlockZones(d.zones); r.doors.push(d.id); invalidateFlow();
  G.sfx(d.kind === 'rubble' ? 'rubble' : 'door', d.pos, 1); dustBurst(d.pos, 25, 1.5);
}
function unlockZones(zs) { const r = R(); for (const z of zs) if (!r.zones.includes(z)) { r.zones.push(z); if (G.ui.zone) G.ui.zone(ZONES[z].name); } }

// ---------- Power-ups ----------
const PU_DEF = { munition: { name: 'Max. Munition', col: 0x60ff60, icon: 'M' }, atom: { name: 'Atombombe', col: 0xffa020, icon: '☢' }, insta: { name: 'Sofort-Tod', col: 0xff4040, icon: '☠' }, schild: { name: 'Schildladung', col: 0x40c0ff, icon: '◆' } };
const pups = [];
// Drop-Embleme: leuchtendes Abzeichen mit Motiv und Schriftband (je Art einmal gezeichnet)
const embTex = {};
const EMB = {
  munition: { glow: [110, 255, 110], rim: '#8dff6a', bg: ['#3b4a2a', '#141a0e'], label: 'MAX', lc: '#b9ff9c', draw: (g, m) => {
    const bullet = (x, y, w, h) => {
      const ch = h * 0.58, tip = h - ch;
      let bg = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); bg.addColorStop(0, '#7a5414'); bg.addColorStop(0.35, '#ffd977'); bg.addColorStop(0.6, '#e0a830'); bg.addColorStop(1, '#6b4810');
      g.fillStyle = bg; g.fillRect(x - w / 2, y - ch, w, ch);
      g.fillStyle = '#5a3d0c'; g.fillRect(x - w / 2 - 2, y - 7, w + 4, 7); g.fillStyle = '#c99a3c'; g.fillRect(x - w / 2, y - 12, w, 3);
      bg = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); bg.addColorStop(0, '#6e2e12'); bg.addColorStop(0.4, '#f0915a'); bg.addColorStop(1, '#5a2410');
      g.fillStyle = bg; g.beginPath(); g.moveTo(x - w / 2, y - ch); g.bezierCurveTo(x - w / 2, y - ch - tip * 0.6, x - w * 0.15, y - h, x, y - h); g.bezierCurveTo(x + w * 0.15, y - h, x + w / 2, y - ch - tip * 0.6, x + w / 2, y - ch); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2; g.strokeRect(x - w / 2, y - ch, w, ch);
    };
    bullet(m - 34, m + 40, 24, 88); bullet(m + 34, m + 40, 24, 88); bullet(m, m + 44, 27, 104);
  } },
  atom: { glow: [255, 170, 40], rim: '#ffb02e', bg: ['#4a3410', '#1a1006'], label: 'ATOM', lc: '#ffd27a', draw: (g, m) => {
    const cy = m - 8; let gr = g.createRadialGradient(m - 12, cy - 14, 6, m, cy, 52); gr.addColorStop(0, '#fff27a'); gr.addColorStop(1, '#e0a400');
    g.fillStyle = gr; g.beginPath(); g.arc(m, cy, 50, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = '#3a2600'; g.stroke();
    g.fillStyle = '#1a1206';
    for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 3; g.beginPath(); g.moveTo(m + Math.cos(a - 0.52) * 13, cy + Math.sin(a - 0.52) * 13); g.arc(m, cy, 44, a - 0.52, a + 0.52); g.arc(m, cy, 13, a + 0.52, a - 0.52, true); g.closePath(); g.fill(); }
    g.beginPath(); g.arc(m, cy, 9, 0, Math.PI * 2); g.fill();
  } },
  insta: { glow: [255, 60, 60], rim: '#ff4a4a', bg: ['#4a1414', '#180606'], label: 'SOFORT-TOD', lc: '#ffb0b0', small: true, draw: (g, m) => {
    const cy = m - 10; g.fillStyle = '#efe6d6';
    // Knochen hinter dem Schädel
    g.save(); g.translate(m, cy + 14); for (const r of [0.7, -0.7]) { g.save(); g.rotate(r); g.fillRect(-46, -6, 92, 12); for (const sx of [-46, 46]) for (const sy of [-7, 7]) { g.beginPath(); g.arc(sx, sy, 8, 0, Math.PI * 2); g.fill(); } g.restore(); } g.restore();
    g.beginPath(); g.ellipse(m, cy - 8, 34, 32, 0, 0, Math.PI * 2); g.fill(); g.fillRect(m - 20, cy + 14, 40, 20);
    g.fillStyle = '#2a0808'; g.beginPath(); g.ellipse(m - 13, cy - 4, 10, 11, 0, 0, Math.PI * 2); g.ellipse(m + 13, cy - 4, 10, 11, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(m, cy + 8); g.lineTo(m - 5, cy + 17); g.lineTo(m + 5, cy + 17); g.closePath(); g.fill();
    g.fillRect(m - 14, cy + 24, 2.5, 10); g.fillRect(m - 5, cy + 24, 2.5, 10); g.fillRect(m + 4, cy + 24, 2.5, 10); g.fillRect(m + 12, cy + 24, 2.5, 10);
    g.fillStyle = 'rgba(255,40,40,.9)'; g.beginPath(); g.arc(m - 13, cy - 3, 3.5, 0, Math.PI * 2); g.arc(m + 13, cy - 3, 3.5, 0, Math.PI * 2); g.fill();
  } },
  schild: { glow: [60, 190, 255], rim: '#4ac8ff', bg: ['#123248', '#06121c'], label: 'SCHILD', lc: '#a8e4ff', draw: (g, m) => {
    const cy = m - 4, sh = () => { g.beginPath(); g.moveTo(m, cy - 56); g.lineTo(m + 44, cy - 40); g.quadraticCurveTo(m + 44, cy + 18, m, cy + 48); g.quadraticCurveTo(m - 44, cy + 18, m - 44, cy - 40); g.closePath(); };
    let gr = g.createLinearGradient(m - 44, 0, m + 44, 0); gr.addColorStop(0, '#2a7fb8'); gr.addColorStop(0.5, '#8fe0ff'); gr.addColorStop(1, '#1e5f8c');
    sh(); g.fillStyle = gr; g.fill(); g.lineWidth = 5; g.strokeStyle = '#d8f4ff'; g.stroke();
    const cols = ['#ff4a3a', '#ffd23a', '#4aff6a'];
    cols.forEach((c, k) => { g.fillStyle = c; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(m, cy - 28 + k * 24, 9, 0, Math.PI * 2); g.fill(); g.stroke(); });
  } },
};
function emblem(kind) {
  if (embTex[kind]) return embTex[kind];
  const E = EMB[kind], S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), m = S / 2, [r, gg, b] = E.glow;
  let gr = g.createRadialGradient(m, m, 40, m, m, m); gr.addColorStop(0, `rgba(${r},${gg},${b},.85)`); gr.addColorStop(0.6, `rgba(${r},${gg},${b},.33)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  g.beginPath(); g.arc(m, m, 82, 0, Math.PI * 2); gr = g.createLinearGradient(0, m - 82, 0, m + 82); gr.addColorStop(0, E.bg[0]); gr.addColorStop(1, E.bg[1]); g.fillStyle = gr; g.fill();
  g.lineWidth = 9; g.strokeStyle = E.rim; g.stroke(); g.lineWidth = 2.5; g.strokeStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(m, m, 71, 0, Math.PI * 2); g.stroke();
  g.save(); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 6; g.shadowOffsetY = 3; E.draw(g, m); g.restore();
  g.font = `bold ${E.small ? 17 : 24}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.max(92, g.measureText(E.label).width + 22); g.fillStyle = 'rgba(8,8,8,.85)'; g.fillRect(m - w / 2, m + 44, w, 28); g.fillStyle = E.lc; g.fillText(E.label, m, m + 59);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (embTex[kind] = t);
}
function spawnPowerup(kind, p) {
  const D = PU_DEF[kind];
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emblem(kind), transparent: true, depthWrite: false, fog: false })); sp.scale.setScalar(1.05);
  sp.position.set(p.x, groundAt(p.x, p.z) + 1, p.z); G.scene.add(sp);
  const lamp = { p: sp.position, color: new THREE.Color(D.col), int: 3, dist: 5, flick: 0, ph: 0, prio: 50 }; LAMPS.push(lamp);
  pups.push({ kind, sp, t: 0, lamp }); G.sfx('pupspawn', sp.position, 0.8);
}
function updatePowerups(dt) {
  for (let i = pups.length - 1; i >= 0; i--) {
    const u = pups[i]; u.t += dt; u.sp.position.y += Math.sin(G.t * 3) * 0.003; u.sp.material.rotation = Math.sin(G.t * 2) * 0.2;
    if (u.t > 20) u.sp.visible = Math.sin(u.t * (u.t > 25 ? 30 : 15)) > 0;
    const d = Math.hypot(u.sp.position.x - P.pos.x, u.sp.position.z - P.pos.z);
    if (d < 1.3 && Math.abs(u.sp.position.y - P.pos.y - 1) < 1.5) { collectPU(u.kind); remove(); continue; }
    if (u.t > 30) remove();
    function remove() { G.scene.remove(u.sp); u.lamp.off = true; const k = LAMPS.indexOf(u.lamp); if (k >= 0) LAMPS.splice(k, 1); pups.splice(i, 1); }
  }
  if (GAME.instaT > 0) { GAME.instaT -= dt; GAME.instaKill = GAME.instaT > 0; }
}
function collectPU(kind) {
  const r = R(); G.sfx('pup'); G.ui.toast(PU_DEF[kind].name + '!', '#' + new THREE.Color(PU_DEF[kind].col).getHexString(), true);
  if (kind === 'munition') maxAmmoAll();
  else if (kind === 'atom') { killAll(true); G.ui.flash('#fff', 0.8); G.sfx('nuke'); r.gold += 400; G.ui.goldPop(400); }
  else if (kind === 'insta') { GAME.instaT = 30; GAME.instaKill = true; }
  else if (kind === 'schild') { if (r.perks.schild) { r.shield = 3; r.shieldKills = 0; } else { r.gold += 200; G.ui.goldPop(200); } }
}

// ---------- Gold, Treffer, Kills ----------
function onShotResult(hs) {
  const r = R(); if (!r || !hs || !hs.size) return;
  const g = 10 * hs.size; r.gold += g; r.stats.hits += hs.size; G.ui.goldPop(g);
}
function onDeath(z, info) {
  const r = R(); if (!r) return;
  r.killed++;
  const byPlayer = info.weapon && info.weapon !== 'nuke';
  if (byPlayer) {
    r.gold += 60; G.ui.goldPop(60); r.stats.kills++; G.save.kills++;
    addXP(10 + (info.head ? 5 : 0)); if (info.head) { r.stats.heads++; G.save.heads = (G.save.heads || 0) + 1; if (G.save.heads >= 100) achieve('kopf100'); }
    achieve('erster');
    // Schild lädt nur durch Kills
    if (r.perks.schild && r.shield < 3) { r.shieldKills++; const need = G.settings.shieldKills || 10; const pts = r.shieldKills >= need ? 3 : r.shieldKills >= Math.round(need * 0.7) ? 2 : r.shieldKills >= Math.round(need * 0.4) ? 1 : 0; if (pts > r.shield) { r.shield = pts; G.sfx('shieldup'); } if (r.shield >= 3) r.shieldKills = 0; }
  }
  if (z.boss) {
    r.bossesKilled = (r.bossesKilled || 0) + 1; addXP(1000); achieve(z.boss.kind); G.ui.toast(z.boss.name + ' besiegt!', '#fc6', true); G.sfx('bossdown');
    if (z.boss.light) z.boss.light.off = true;
    r.bossDone = r.round; spawnPowerup('munition', z.pos); rewardCrate(z.pos); saveRun(); // Boss dieser Runde gilt als besiegt – auch nach Speichern & Weiterspielen
    setBossWeather(false); G.bossTint = 0; G.music && G.music('play');
  } else if (byPlayer && r.puCount < 4 && Math.random() < 0.025) { r.puCount++; spawnPowerup(pick(r.perks.schild ? ['munition', 'munition', 'atom', 'insta', 'schild'] : ['munition', 'munition', 'atom', 'insta']), z.pos); }
}
// Belohnung des Bosses: Kiste mit verstärkter Zufallswaffe
function rewardCrate(p, wid) {
  wid = wid || pick(['sturm', 'mg', 'flinte', 'repetier']); R().reward = { id: wid, x: p.x, z: p.z }; // offene Belohnung wird mitgespeichert
  const grp = new THREE.Group(); const W = buildPreview(wid, 'gold', true); W.group.scale.setScalar(1.6); grp.add(W.group); flattenGroup(grp); grp.position.set(p.x, groundAt(p.x, p.z) + 1.2, p.z); G.scene.add(grp);
  const lamp = { p: grp.position, color: new THREE.Color(0xffc040), int: 4, dist: 6, flick: 0, ph: 0, prio: 60 }; LAMPS.push(lamp);
  const it = inter({ pos: grp.position, r: 2, kind: 'reward', text: () => 'Boss-Belohnung: ' + WDEF[W.id].up + ' (Gold-Skin) nehmen', use: () => { delete R().reward; giveWeapon(W.id, true); G.save.skin[W.id] = G.save.skin[W.id] || 'militaer'; G.scene.remove(grp); lamp.off = true; INTER.splice(INTER.indexOf(it), 1); G.sfx('buy'); } });
  const spin = () => { grp.rotation.y += 0.02; }; DYN_G.push(spin);
  RESET_HOOKS.push(function h() { G.scene.remove(grp); lamp.off = true; const k = INTER.indexOf(it); if (k >= 0) INTER.splice(k, 1); const j = DYN_G.indexOf(spin); if (j >= 0) DYN_G.splice(j, 1); RESET_HOOKS.splice(RESET_HOOKS.indexOf(h), 1); });
}
const DYN_G = [];

// ---------- Zentrales Schadenssystem ----------
function damagePlayer(n, src) {
  const r = R(); if (!r || P.down || r.invuln > 0 || G.state !== 'play') return;
  r.invuln = 0.55; // ein Angriff zählt nur einmal
  r.lastHit = 0;
  let rest = n;
  if (r.perks.schild && r.shield > 0) { const take = Math.min(r.shield, rest); r.shield -= take; rest -= take; G.sfx('shieldhit'); G.ui.shieldFlash(); r.shieldKills = 0; }
  if (rest > 0) { r.hp -= rest; G.sfx('hurt'); G.ui.hurt(r.hp / r.maxHp, src && src.pos ? src.pos : null); }
  P.hitTilt = rnd(-0.06, 0.06); P.shake = Math.max(P.shake, 0.35); P.kickP -= 0.04;
  if (navigator.vibrate && G.settings.vibration) try { navigator.vibrate(40); } catch (e) { }
  if (r.hp <= 0) goDown();
}
function goDown() {
  const r = R(); r.hp = 0; P.down = true; G.state = 'play'; I.fire = false; I.ads = false;
  if (r.perks.revive) { r.perks.revive = false; r.reviveT = 3.2; G.ui.toast('Wiederbelebung …', '#4af', true); G.sfx('down'); G.ui.perks(); }
  else { r.deathT = 2.2; G.sfx('down'); G.music && G.music('stop'); }
}
function bossSummon(z, n) { const sm = speedMode(R().round); for (let i = 0; i < n; i++) { const a = rnd(TAU); const sp = { x: z.pos.x + Math.cos(a) * 3, z: z.pos.z + Math.sin(a) * 3 }; const c = spawnZombie('normal', sp, zHP(R().round) * 0.6, sm); c.crawl = true; } }

// ---------- Runden ----------
export const zCount = r => r <= 5 ? [6, 8, 10, 12, 14][r - 1] : Math.round(16 + 2.2 * (r - 6) + Math.max(0, r - 20) * 1.5);
export const zHP = r => r <= 10 ? 150 + 75 * (r - 1) : 825 * Math.pow(1.07, r - 10);
export const maxAlive = r => Math.min(Q().lights >= 6 ? 26 : 20, r <= 5 ? 4 + r * 2 : 24);
function speedMode(r) { return { slow: r <= 5, runChance: r <= 5 ? 0 : Math.min(0.85, 0.15 + (r - 6) * 0.08) }; }
const BOSS_ORDER = ['koloss', 'brut', 'waechter'];
function bossFor(r) { if (r < 10 || r % 5 !== 0) return null; const i = (r - 10) / 5; return i < 3 ? BOSS_ORDER[i] : pick(BOSS_ORDER); }
function pickType(r) {
  const x = Math.random();
  if (r >= 14 && x < 0.06) return 'mutant';
  if (r >= 12 && x < 0.14) return 'gepanzert';
  if (r >= 9 && x < 0.22) return 'schwer';
  if (r >= 7 && x < (r >= 12 ? 0.32 : 0.28)) return 'schnell';
  return 'normal';
}
function startRound(n) {
  const r = R(); r.round = n; r.toSpawn = zCount(n); r.killed = 0; r.spawned = 0; r.spawnT = 2; r.puCount = 0; r.roundTotal = r.toSpawn;
  GAME.roundSpeedMul = n <= 5 ? 0.85 : 1 + Math.min(0.15, (n - 6) * 0.01);
  const bk = r.bossDone === n ? null : bossFor(n); r.bossPending = bk;
  if (bk) { r.toSpawn = Math.round(r.toSpawn * 0.5); r.roundTotal = r.toSpawn + 1; }
  G.ui.round(n, !!bk); G.sfx(bk ? 'bossround' : 'roundstart');
  if (n >= 5) achieve('r5'); if (n >= 10) achieve('r10'); if (n >= 20) achieve('r20'); if (n >= 30) achieve('r30');
  if (n > G.save.bestRound) G.save.bestRound = n;
  saveRun();
}
function endRound() {
  const r = R(); r.breakT = 9; addXP(25 * r.round); G.sfx('roundend'); G.ui.roundEnd(r.round);
}
function chooseSpawn() {
  const r = R(); const pz = zoneAt(P.pos.x, P.pos.z) || 1;
  let cand = SPAWNS.filter(s => r.zones.includes(s.zone)); const rc = cand.filter(s => reachable(s.x, s.z)); if (rc.length) cand = rc;
  let best = [], fallback = [];
  for (const s of cand) { const d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z); if (d < 8) continue; if (d < 42 && (s.zone === pz || d < 26)) best.push(s); else if (d < 70) fallback.push(s); }
  return pick(best.length ? best : fallback.length ? fallback : cand.length ? cand : SPAWNS);
}
function updateRound(dt) {
  const r = R();
  r.autoT = (r.autoT || 0) + dt; if (r.autoT > 15) { r.autoT = 0; saveRun(); } // automatisch alle 15 s speichern
  if (r.breakT > 0) { r.breakT -= dt; if (r.breakT <= 0) startRound(r.round + 1); return; }
  // Boss
  if (r.bossPending && r.spawned >= Math.min(4, r.toSpawn)) {
    const kind = r.bossPending; r.bossPending = null;
    const arena = r.zones.includes(9) ? SPOTS.arena : null;
    let sp = chooseSpawn(); if (arena && Math.hypot(arena.x - P.pos.x, arena.z - P.pos.z) < 60) sp = { x: arena.x, z: arena.z };
    const hp = 9000 * (1 + (r.round - 10) * 0.18);
    const b = spawnBoss(kind, sp, hp); G.ui.boss(b); setBossWeather(true); G.bossTint = 1; G.music && G.music('boss'); G.ui.flash('#600', 0.6);
    G.ui.toast(b.boss.name + ' ist erwacht!', '#f64', true);
  }
  r.spawnT -= dt;
  const alive = ZB.list.filter(z => z.alive).length;
  if (r.spawned < r.toSpawn && r.spawnT <= 0 && alive < maxAlive(r.round)) {
    r.spawnT = Math.max(0.5, (r.round <= 5 ? 2.6 : 1.8) - r.round * 0.05) * rnd(0.6, 1.2);
    spawnZombie(pickType(r.round), chooseSpawn(), zHP(r.round), speedMode(r.round)); r.spawned++;
  }
  if (r.spawned >= r.toSpawn && !r.bossPending && ZB.list.every(z => !z.alive)) endRound();
}

// ---------- XP / Level ----------
function addXP(n) {
  const s = G.save; const r = R(); if (r) r.xp += n; s.xp += n;
  while (s.xp >= xpNeed(s.level)) {
    s.xp -= xpNeed(s.level); s.level++;
    const un = [...SKINS.filter(k => k.lvl === s.level).map(k => 'Skin: ' + k.name), ...LEVEL_UNLOCKS.filter(u => u.lvl === s.level).map(u => u.text)];
    for (const k of SKINS) if (s.level >= k.lvl && !s.unlocked.skins.includes(k.id)) s.unlocked.skins.push(k.id);
    G.ui.levelUp(s.level, un); G.sfx('levelup');
  }
  persist();
}
function achieve(id) { const s = G.save; if (s.achievements[id]) return; s.achievements[id] = Date.now(); const a = ACHIEVEMENTS.find(x => x[0] === id); if (a) { G.ui.achievement(a[1], a[2]); G.sfx('achieve'); } persist(); }

// ---------- Lauf starten / speichern ----------
function freshRun() {
  return { round: 0, gold: 500 + (hasUnlock('gold250') ? 250 : 0) + (hasUnlock('gold500') ? 500 : 0), hp: 3, maxHp: 3, shield: 0, shieldKills: 0, perks: {}, zones: [1], doors: [], gens: [], xp: 0, killed: 0, stats: { kills: 0, heads: 0, hits: 0 }, time: 0, invuln: 0, lastHit: 99, breakT: 0, puCount: 0 };
}
function resetWorldState() {
  for (const d of DOORS) if (d.open) closeDoor(d);
  for (const g of GENS) { g.on = false; g.hold = 0; g.lamp.color.set(0xff2020); g.lamp.flick = 0.5; }
  BOX.state = 'idle'; BOX.t = 0; BOX.uses = 0; BOX.show && BOX.show.clear(); if (BOX.lid) BOX.lid.rotation.x = 0;
  if (BOX.loc !== 0) { G.unblock && G.unblock('box'); placeBox(0); } BOX.grp.rotation.y = BOX_LOCS[0][2];
  UPG.state = 'idle'; UPG.t = 0; UPG.w = null; UPG.show && UPG.show.clear();
  for (const u of [...pups]) { G.scene.remove(u.sp); const k = LAMPS.indexOf(u.lamp); if (k >= 0) LAMPS.splice(k, 1); } pups.length = 0;
  GAME.instaT = 0; GAME.instaKill = false; G.drinkT = 0; G.drinkK = 0;
  for (const f of [...RESET_HOOKS]) f();
}
const RESET_HOOKS = [];
export function startRun(cont) {
  const saved = cont && G.save.run;
  clearZombies(); resetWorldState();
  // Welt zurücksetzen (Türen schließen geht nicht ohne Neuaufbau -> beim Neustart Seite neu aufbauen)
  GAME.run = saved ? { ...freshRun(), ...JSON.parse(JSON.stringify(saved)) } : freshRun();
  const r = GAME.run; r.invuln = 2; r.breakT = 0; r.lastHit = 99;
  if (r.maxHp !== 7 && r.perks.leben) r.maxHp = 7;
  updatePerkSigns();
  // Türen/Generatoren des Spielstands wiederherstellen
  for (const id of r.doors) { const d = DOORS.find(x => x.id === id); if (d && !d.open) { openDoor(d); d.anim = 1; d.obj.visible = false; } }
  for (const g of GENS) if (r.gens.includes(g.id) && !g.on) genOn(g, true);
  resetInventory(G.save.startWeapon === 'revolver' && hasUnlock('revolverStart') ? 'revolver' : 'pistole');
  if (saved && saved.slots) { INV.slots = saved.slots.map(s => ({ ...s, mag: Math.min(s.mag, stat(s, 'mag')), res: Math.min(s.res, stat(s, 'res')) })); INV.cur = saved.prog ? Math.min(saved.prog.cur || 0, INV.slots.length - 1) : 0; } // alte Spielstände an neue Munitionsmengen anpassen
  const sp = saved && saved.pos ? saved.pos : [SPOTS.start.x, SPOTS.start.z, 0];
  resetPlayer(sp[0], sp[1], sp[2]);
  G.save.games += saved ? 0 : 1;
  G.state = 'play'; G.ui.hud(true); G.ui.perks();
  invalidateFlow();
  setBossWeather(false); G.bossTint = 0;
  if (saved) {
    r.round = Math.max(0, saved.round - 1); startRound(saved.round); if (r.reward) rewardCrate(r.reward, r.reward.id);
    const g = saved.prog;
    if (g) { // genau dort weitermachen, wo gespeichert wurde
      r.hp = clamp(saved.hp || r.maxHp, 1, r.maxHp); P.pitch = g.pitch || 0;
      r.toSpawn = g.toSpawn; r.spawned = g.spawned; r.killed = g.killed; r.roundTotal = g.roundTotal; r.bossPending = g.bossPending || null; r.breakT = g.breakT || 0;
      const sm = speedMode(r.round);
      for (const s of g.zs || []) { const z = spawnZombie(s.t, s, s.hp, sm); z.pos.set(s.x, groundAt(s.x, s.z), s.z); z.hp = Math.min(z.maxHp, s.hp); z.rise = 0; if (s.run) z.running = true; if (s.crawl) z.crawl = true; }
      for (const s of g.boss || []) { const b = spawnBoss(s.kind, s, 1); b.maxHp = s.maxHp; b.hp = s.hp; b.rise = 0; G.ui.boss(b); setBossWeather(true); G.bossTint = 1; G.music && G.music('boss'); }
      if (g.box && g.box !== BOX.loc) { G.unblock && G.unblock('box'); placeBox(g.box); }
      if (g.upg) { UPG.w = g.upg; UPG.state = 'ready'; UPG.t = 0; UPG.show.clear(); const W = buildPreview(g.upg.id, 'militaer', false); W.group.rotation.y = Math.PI / 2; W.group.scale.setScalar(1.4); UPG.show.add(W.group); }
      for (const u of g.pups || []) spawnPowerup(u.k, u);
      if (g.insta > 0) { GAME.instaT = g.insta; GAME.instaKill = true; }
      if (g.breakT <= 0 && r.spawned >= r.toSpawn && !r.bossPending && !(g.zs || []).length && !(g.boss || []).length) r.breakT = 3; // Runde war schon fertig
      if (g.boss && g.boss.length) G.music && G.music('boss'); else G.music && G.music('play');
      return;
    }
  } else startRound(1);
  G.music && G.music('play');
}
export function saveRun() {
  const r = R(); if (!r || P.down || !P.alive) return;
  // genauer Spielstand: Rundenfortschritt, lebende Zombies, Boss, Kiste, Verstärker, Power-ups, aktuelle Waffe, Blickrichtung
  const zs = [], boss = [];
  for (const z of ZB.list) { if (!z.alive) continue; if (z.boss) boss.push({ kind: z.boss.kind, x: z.pos.x, z: z.pos.z, hp: z.hp, maxHp: z.maxHp }); else zs.push({ t: z.type, x: +z.pos.x.toFixed(2), z: +z.pos.z.toFixed(2), hp: Math.round(z.hp), run: !!z.running, crawl: !!z.crawl }); }
  const prog = { toSpawn: r.toSpawn, spawned: r.spawned, killed: r.killed, roundTotal: r.roundTotal, breakT: r.breakT, bossPending: r.bossPending || null, zs, boss, box: BOX.loc || 0, upg: UPG.state !== 'idle' && UPG.w ? { ...UPG.w } : null, pups: pups.map(u => ({ k: u.kind, x: u.sp.position.x, z: u.sp.position.z })), insta: GAME.instaT > 0 ? GAME.instaT : 0, cur: INV.cur, pitch: P.pitch };
  G.save.run = { round: r.round, gold: r.gold, hp: r.hp, maxHp: r.maxHp, prog, shield: r.shield, shieldKills: r.shieldKills, perks: { ...r.perks }, zones: [...r.zones], doors: [...r.doors], gens: [...r.gens], xp: r.xp, reviveBuys: r.reviveBuys || 0, bossDone: r.bossDone || 0, reward: r.reward ? { ...r.reward } : null, stats: { ...r.stats }, time: r.time, slots: INV.slots.map(s => ({ ...s })), pos: [P.pos.x, P.pos.z, P.yaw] };
  persist(true);
}
export function endRunSave() { G.save.run = null; persist(true); }

// ---------- Interaktion & Hauptupdate ----------
let curInter = null, holdInter = null;
export function initGame() {
  // Kollision für eigene Objekte
  buildDoorInteractions();
  for (const id of Object.keys(PERKS)) buildPerkMachine(id);
  for (const w of WALLBUYS) buildWallBuy(...w);
  buildBox(); buildGenerators(); buildUpgrade();
  G.lamps = LAMPS;
}
const fwdV = new THREE.Vector3();
export function updateGame(dt) {
  const r = R(); if (!r) return;
  r.time += dt; G.save.playTime += dt;
  r.invuln = Math.max(0, r.invuln - dt); r.lastHit += dt;
  G.zoneName = ZONES[zoneAt(P.pos.x, P.pos.z)]?.name || '';
  // Gesundheit regeneriert nach 4 s ohne Treffer
  if (!P.down && r.hp < r.maxHp && r.lastHit > 4) { r.regenT = (r.regenT || 0) + dt; if (r.regenT > 0.9) { r.regenT = 0; r.hp = Math.min(r.maxHp, r.hp + 1); } }
  // Niederschlag
  if (P.down) {
    if (r.reviveT > 0) { r.reviveT -= dt; G.ui.progress(1 - r.reviveT / 3.2, 'Wiederbelebung'); if (r.reviveT <= 0) { P.down = false; r.hp = r.maxHp; r.invuln = 3; G.ui.progress(0); G.sfx('revive'); G.ui.perks(); for (const z of ZB.list) if (z.alive && z.pos.distanceTo(P.pos) < 4) { z.stun = 1.5; z.pos.addScaledVector(new THREE.Vector3(z.pos.x - P.pos.x, 0, z.pos.z - P.pos.z).normalize(), 2.5); } } }
    else if (r.deathT > 0) { r.deathT -= dt; if (r.deathT <= 0) gameOver(); }
  }
  if (!R()) return;
  updateRound(dt); updateBox(dt); updateUpgrade(dt); updatePowerups(dt); updateDrink(dt);
  for (const f of DYN_G) f();
  for (const id in machines) { const m = machines[id]; if (m.flash > 0) { m.flash -= dt; m.lamp.mul = 1 + m.flash * 3; m.signM.emissiveIntensity = 1.3 + m.flash * 3; } }
  // Interaktion suchen
  camDir(fwdV); let best = null, bd = 99;
  if (!P.down) for (const it of INTER) {
    const dx = it.pos.x - P.pos.x, dz = it.pos.z - P.pos.z, dy = it.pos.y - (P.pos.y + 1); const d = Math.hypot(dx, dz); if (d > it.r || Math.abs(dy) > 1.6) continue;
    const txt = it.text(); if (!txt) continue;
    const face = (dx * fwdV.x + dz * fwdV.z) / (d + 1e-4); if (d > 1 && face < 0.2) continue;
    const sc = d - face; if (sc < bd) { bd = sc; best = it; }
  }
  curInter = best; const txt = best ? best.text() : '';
  G.ui.prompt(txt, best && (best.kind === 'perk' ? PERKS[Object.keys(machines).find(k => machines[k].pos === best.pos)]?.col : null));
  setUseVisible(!!best, best ? (best.hold ? 'HALTEN' : best.kind === 'door' ? 'ÖFFNEN' : best.kind === 'box' || best.kind === 'upg' || best.kind === 'reward' ? 'NEHMEN' : 'KAUFEN') : 'AKTION');
  if (best && I.interactP && !best.hold) best.use();
  if (best && best.hold && I.interact) { best.holdFn(dt); holdInter = best; } else if (holdInter) { holdInter.release(); holdInter = null; }
  // HUD
  G.hud = { round: r.round, gold: r.gold, hp: r.hp, maxHp: r.maxHp, shield: r.perks.schild ? r.shield : -1, shieldKills: r.shieldKills, level: G.save.level, xp: G.save.xp, xpNeed: xpNeed(G.save.level), zone: G.zoneName, insta: GAME.instaKill ? GAME.instaT : 0, left: r.roundTotal - r.killed };
  if (I.pauseP) G.ui.pause(true);
}
function gameOver() {
  const r = R(); G.state = 'over'; G.ui.gameOver({ round: r.round, kills: r.stats.kills, heads: r.stats.heads, time: r.time, xp: r.xp, level: G.save.level });
  endRunSave(); GAME.run = null; clearZombies(); G.music && G.music('over');
}
export function quitRun(save) { if (save && R() && !P.down) saveRun(); GAME.run = null; clearZombies(); G.music && G.music('menu'); }
// Test-/Debug-Zugriff
export const DBG = { spawnPowerup, buyPerk, machines, BOX, GENS, UPG, INTER, damagePlayer: (n, s) => damagePlayer(n, s), startRound: n => startRound(n), collectPU: k => collectPU(k), addXP: n => addXP(n) };
