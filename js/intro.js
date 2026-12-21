// Dead Ground – Intro-Kamerafahrt (überspringbar) und Menü-Hintergrund
import { THREE, G, clamp, smooth, lerp, rnd, persist } from './core.js';
import { groundAt, SPOTS } from './world.js';
import { W } from './weather.js';
import { explosion, bolt, sparks, dustBurst } from './fx.js';
import { spawnZombie, clearZombies, updateZombies } from './zombies.js';
import { P, resetPlayer } from './player.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const $ = s => document.querySelector(s);
let shots = [], T = 0, total = 0, mode = null, cues = [], cueI = 0, ended = false;
const look = new THREE.Vector3(), tmp = new THREE.Vector3();

function gy(x, z) { return groundAt(x, z); }
function buildShots() {
  const sy = gy(0, 55);
  shots = [
    { d: 6, from: [V(-90, 40, -120), V(-80, 38, -100)], at: [V(-40, 0, -60), V(-40, 0, -60)], black: 1 },
    { d: 8, from: [V(-78, 30, -12), V(-24, 16, -14)], at: [V(-38, 0, -46), V(-30, 0, -50)] },
    { d: 7.5, orbit: { c: V(-43, 6, -82), r: 34, h: 15, a0: -0.6, a1: 0.5 }, at: [V(-43, 5, -82), V(-43, 4, -82)] },
    { d: 7.5, from: [V(48, 7.5, -12), V(40, 5, -19)], at: [V(32, 4, -28), V(32, 5, -28)] },
    { d: 8, from: [V(9, sy + 3.2, 38), V(1.2, sy + 1.9, 58.5)], at: [V(0, sy + 1.0, 51.5), V(0, sy + 1.3, 51.5)] },
    { d: 2.6, from: [V(1.2, sy + 1.9, 58.5), V(0, sy + 1.62, 55)], at: [V(0, sy + 1.3, 51.5), V(0, sy + 1.55, 45)], fadeOut: true },
  ];
  total = shots.reduce((a, s) => a + s.d, 0);
  let t = 0; const st = []; for (const s of shots) { st.push(t); t += s.d; }
  const S = i => st[i];
  cues = [
    [0.3, () => text('Herbst 1944. Irgendwo hinter der Front.')],
    [1.2, () => G.sfx && G.sfx('thunder', null, 0.5)],
    [2.5, () => G.sfx && G.sfx('explosion', null, 0.25)],
    [3.6, () => text('Ein geheimes Projekt sollte den Krieg beenden …')],
    [S(1), () => { text(''); fadeBlack(0); }],
    [S(1) + 0.8, () => boom(V(-34, 0, -44))], [S(1) + 2.6, () => boom(V(-46, 0, -30))], [S(1) + 3.4, () => text('Ein Gewitter zog auf. Dann begann der Beschuss.')], [S(1) + 4.5, () => { W.nextBolt = 0; boom(V(-22, 0, -52)); }], [S(1) + 6.2, () => boom(V(-40, 0, -56))],
    [S(2), () => text('Als die Glocken der Kirche verstummten,')], [S(2) + 3.3, () => text('standen die Toten wieder auf.')], [S(2) + 2.5, () => { W.nextBolt = 0; }],
    [S(3), () => text('Tief unter der Anlage läuft die Maschine noch immer.')], [S(3) + 1, () => arcs()], [S(3) + 3, () => arcs()], [S(3) + 4.2, () => text('Und sie ruft sie alle zu sich.')], [S(3) + 5.2, () => { arcs(); W.nextBolt = 0; }],
    [S(4), () => text('')], [S(4) + 1.2, () => riser()], [S(4) + 3.6, () => text('Du bist der Letzte deiner Einheit.')], [S(4) + 6.2, () => text('Überlebe.')],
    [S(5), () => { text(''); }], [S(5) + 1.2, () => fadeBlack(1, 1.2)],
  ];
}
function text(t) { const e = $('#introTxt'); if (!e) return; if (!t) { e.style.opacity = 0; return; } e.style.opacity = 0; clearTimeout(e._t); e._t = setTimeout(() => { e.textContent = t; e.style.opacity = 1; }, e.textContent ? 450 : 0); }
function fadeBlack(a, dur = 1.5) { const e = $('#introBlack'); if (!e) return; e.style.transition = `opacity ${dur}s`; e.style.opacity = a; }
function boom(p) { p.y = gy(p.x, p.z); explosion(p, 5, [1, 0.5, 0.18]); dustBurst(p, 16, 2.4); G.sfx && G.sfx('explosion', p, 1.2); }
function arcs() { const c = SPOTS.machine || V(32, 6, -28); for (let i = 0; i < 4; i++) { const a = V(c.x + rnd(-3, 3), c.y + rnd(-2, 4), c.z + rnd(-3, 3)), b = V(c.x + rnd(-7, 7), c.y + rnd(-4, 1), c.z + rnd(-7, 7)); bolt(a, b, 0.3, [0.6, 0.85, 1], 0.8, 3); sparks(b, 10, [0.6, 0.85, 1], 4); } G.sfx && G.sfx('zap', c, 1); }
let introZ = null;
function riser() { const sm = { slow: true, runChance: 0 }; introZ = spawnZombie('normal', { x: 0, z: 51.5 }, 500, sm); introZ.root.rotation.y = 0; G.introHold = true; G.sfx && G.sfx('zscream', introZ.pos, 1); }

export function initIntro() { buildShots(); menuCam(); }
export function playIntro(fromMenu) {
  mode = fromMenu ? 'menu' : 'game'; T = 0; cueI = 0; ended = false; G.state = 'intro';
  G.camera.fov = 55; G.camera.updateProjectionMatrix();
  W.mode = 'gewitter'; W.modeT = 50; W.rain = 0.8; W.storm = 0.6;
  clearZombies(); resetPlayer(0, 58, 0); // Zombie bleibt nah vor der Kamera
  const e = $('#introBlack'); e.style.transition = 'none'; e.style.opacity = 1; $('#introTxt').textContent = ''; $('#introTxt').style.opacity = 0;
  G.music && G.music('intro');
}
G.introSeek = t => { T = t; cueI = 0; while (cueI < cues.length && cues[cueI][0] < t - 0.5) cueI++; fadeBlack(t > 6 ? 0 : 1, 0.1); };
export function skipIntro() { if (G.state === 'intro') finish(); }
function finish() {
  if (ended) return; ended = true; text(''); fadeBlack(0, 0.6);
  G.introHold = false; clearZombies(); introZ = null;
  G.camera.fov = G.settings.fov; G.camera.updateProjectionMatrix();
  G.save.introSeen = true; persist();
  if (mode === 'game') { G.ui && G.afterIntro && G.afterIntro(); }
  else { G.toMenu && G.toMenu(); }
}
function camAt(t) {
  let i = 0; while (i < shots.length - 1 && t > shots[i].d) { t -= shots[i].d; i++; }
  const s = shots[i]; const k = smooth(clamp(t / s.d, 0, 1));
  if (s.orbit) { const o = s.orbit, a = lerp(o.a0, o.a1, k); G.camera.position.set(o.c.x + Math.sin(a) * o.r, o.c.y + o.h, o.c.z + Math.cos(a) * o.r); }
  else G.camera.position.lerpVectors(s.from[0], s.from[1], k);
  look.lerpVectors(s.at[0], s.at[1], k);
  // leichtes Handkamera-Wackeln
  G.camera.position.y += Math.sin(G.t * 1.3) * 0.08; G.camera.position.x += Math.sin(G.t * 0.9) * 0.06;
  G.camera.lookAt(look);
  if (W.flash > 0.5) G.camera.position.y += (Math.random() - 0.5) * 0.05;
}
export function updateIntro(dt, menu) {
  if (menu) { menuUpdate(dt); return; }
  if (ended) return;
  T += dt;
  while (cueI < cues.length && T >= cues[cueI][0]) { try { cues[cueI][1](); } catch (e) { console.warn(e); } cueI++; }
  camAt(T);
  if (introZ) { P.pos.set(0, gy(0, 58), 58); updateZombies(dt); }
  if (T >= total) finish();
}
// ---------- Menü-Hintergrund ----------
let mt = 0;
export function menuCam() { mt = rnd(100); }
function menuUpdate(dt) {
  mt += dt * 0.025;
  const c = V(-30, 0, -36); const a = mt; const r = 20;
  const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
  G.camera.position.set(x, Math.max(gy(x, z), 0) + 5.5 + Math.sin(mt * 3) * 0.8, z);
  tmp.set(c.x, 1.5, c.z); G.camera.lookAt(tmp);
  // Kamera nach rechts verschieben, damit das Menü links Platz hat
  G.camera.rotateY(0.28);
}
