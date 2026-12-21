// Dead Ground – Start, Renderer, Hauptschleife
import { THREE, G, Q, TEX as TEX_, loadSave, idbRestore, persist, clamp, damp } from './core.js';
import { loadAll, getEnv } from './assets.js';
import { buildWorld, updateWorld, LAMPS, groundAt, SPOTS } from './world.js';
import { I, layoutRoot, buildButtons, placeButtons, pollKeys, consume } from './input.js';
import { P, updatePlayer, applyCamera, resetPlayer } from './player.js';
import { initWeather, updateWeather } from './weather.js';
import { initGame, updateGame, gameMods, startRun, quitRun, saveRun, xpNeed, PERKS, LEVEL_UNLOCKS, ACHIEVEMENTS, GAME, perkIconURL } from './game.js';
import { initUI, updateUI, showScreen, loadProgress, bindModules } from './ui.js';
import { initAudio, updateAudio, setVolumes } from './audio.js';
import { initIntro, updateIntro, playIntro, skipIntro, menuCam } from './intro.js';
import { initFX, updateFX } from './fx.js';
import { initWeapons, updateWeapons, renderViewmodel, preAim, WDEF, SKINS, clearVMCache, WS, buildPreview, animateSkins } from './weapons.js';
import { initZombies, updateZombies } from './zombies.js';

loadSave();
idbRestore(() => { });
layoutRoot();

// ---------- Renderer ----------
const canvas = document.createElement('canvas'); canvas.id = 'gl';
document.getElementById('root').prepend(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q().aa, powerPreference: 'high-performance', stencil: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.4;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
G.renderer = renderer;
const scene = new THREE.Scene(); G.scene = scene;
scene.fog = new THREE.FogExp2(0x161a22, 0.02);
scene.background = new THREE.Color(0x0d1016);
const camera = new THREE.PerspectiveCamera(G.settings.fov, 16 / 9, 0.05, 400); G.camera = camera;
scene.add(camera);
// Waffenansicht (eigene Szene, eigener Tiefenpuffer)
G.vmScene = new THREE.Scene(); G.vmCamera = new THREE.PerspectiveCamera(52, 16 / 9, 0.01, 10);

// Licht
const moon = new THREE.DirectionalLight(0xa8bce6, 1.7); moon.position.set(-40, 60, 25); moon.castShadow = true;
moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.04;
const SH = 42; Object.assign(moon.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 180 });
scene.add(moon, moon.target); G.moon = moon;
const hemi = new THREE.HemisphereLight(0x6a7898, 0x2a2018, 1.0); scene.add(hemi); G.hemi = hemi;
// Gepoolte Punktlichter
const POOL = []; for (let i = 0; i < 8; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 1.6); l.visible = false; scene.add(l); POOL.push(l); }
G.lightPool = POOL;

export function applyQuality() {
  const q = Q();
  G.pixelBase = Math.min(window.devicePixelRatio || 1, 3) * q.pr * (G.isMobile ? 0.62 : 0.85);
  moon.castShadow = q.shadow > 0; moon.shadow.mapSize.set(q.shadowSize, q.shadowSize);
  if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; }
  renderer.shadowMap.type = q.shadow > 1 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  camera.far = q.viewDist + 120; camera.updateProjectionMatrix();
  G.dynScale = 1; resize();
}
G.isMobile = /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
function resize() {
  layoutRoot();
  const pr = clamp((G.pixelBase || 1) * G.dynScale, 0.4, 3);
  renderer.setPixelRatio(pr); renderer.setSize(I.W, I.H, false);
  canvas.style.width = I.W + 'px'; canvas.style.height = I.H + 'px';
  camera.aspect = I.W / I.H; camera.updateProjectionMatrix();
  G.vmCamera.aspect = I.W / I.H; G.vmCamera.updateProjectionMatrix();
  placeButtons();
}
G.resize = resize; G.applyQuality = applyQuality;
addEventListener('resize', () => setTimeout(resize, 60));
addEventListener('orientationchange', () => setTimeout(resize, 250));

// Lichter den nächsten Lampen zuweisen
let lightT = 0; const lampDist = [];
function updateLights(dt, t) {
  const q = Q(), n = Math.min(q.lights, POOL.length);
  lightT -= dt;
  if (lightT <= 0) {
    lightT = 0.2; lampDist.length = 0;
    const c = camera.position;
    for (const L of LAMPS) { if (L.off) continue; const d = L.p.distanceToSquared(c) / (L.int + 1) - (L.always ? 400 : 0) - (L.prio || 0); lampDist.push([d, L]); }
    lampDist.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < POOL.length; i++) POOL[i].userData.L = i < n && lampDist[i] ? lampDist[i][1] : null;
  }
  for (const l of POOL) {
    const L = l.userData.L;
    if (!L) { l.visible = false; continue; }
    l.visible = true; l.position.copy(L.p); l.color.copy(L.color); l.distance = L.dist;
    let k = 1; if (L.flick) { const f = Math.sin(t * 13 + L.ph) * Math.sin(t * 7.3 + L.ph * 2) + Math.sin(t * 31 + L.ph); k = f > 1.4 - L.flick * 1.2 ? 0.15 : 1 - L.flick * 0.15 * Math.random(); }
    l.intensity = L.int * k * (L.mul ?? 1) * 1.4;
  }
}
G.updateLights = updateLights;

// ---------- Schleife ----------
let last = performance.now(), fpsAcc = 0, fpsN = 0, dynT = 0; G.fps = 60;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.1) dt = 0.1; if (dt <= 0) return;
  G.dt = dt; G.t += dt; G.frame++;
  // dynamische Auflösung
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 1) {
    G.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    if (G.state === 'play') {
      const old = G.dynScale;
      if (G.fps < 50) G.dynScale = Math.max(0.6, G.dynScale - 0.08); else if (G.fps > 58 && G.dynScale < 1) G.dynScale = Math.min(1, G.dynScale + 0.04);
      if (old !== G.dynScale) resize();
    }
  }
  pollKeys();
  if (G.state === 'play' || G.state === 'down') {
    const mods = gameMods();
    if (G.state === 'play') preAim(dt);
    updatePlayer(dt, mods);
    applyCamera(camera, G.t);
    updateGame(dt);
    updateZombies(dt);
    updateWeapons(dt);
  } else if (G.state === 'intro') {
    updateIntro(dt);
  } else if (G.state === 'menu' || G.state === 'pause' || G.state === 'over') {
    if (G.state === 'menu') updateIntro(dt, true);
  }
  if (G.world) {
    updateWorld(dt, G.t);
    updateWeather(dt, G.t);
    updateFX(dt);
    updateLights(dt, G.t);
    moon.position.set(camera.position.x - 40, 60, camera.position.z + 25); moon.target.position.set(camera.position.x, 0, camera.position.z);
    moon.shadow.camera.updateProjectionMatrix();
  }
  updateAudio(dt);
  updateUI(dt);
  consume();
  renderer.clear();
  if (G.world && G.state !== 'load') {
    renderer.render(scene, camera);
    if ((G.state === 'play' || G.state === 'down' || G.state === 'pause') && !G.hideVM) { renderer.clearDepth(); renderViewmodel(renderer); }
    if (G.state === 'menu' && G.preview) { prevScene.environment = scene.environment; animateSkins(G.t); renderPreview(); }
  }
}

// ---------- Waffen-Vorschau im Menü ----------
const prevScene = new THREE.Scene(), prevCam = new THREE.PerspectiveCamera(30, 1, 0.01, 20); prevCam.position.set(0, 0.12, 1.6);
prevScene.add(new THREE.HemisphereLight(0xcfd8ff, 0x302418, 1.2)); const pl = new THREE.DirectionalLight(0xffe2c0, 2.4); pl.position.set(1, 2, 2); prevScene.add(pl);
const pl2 = new THREE.DirectionalLight(0x6080ff, 1.2); pl2.position.set(-2, 0.5, -1); prevScene.add(pl2);
let prevKey = '', prevObj = null;
function renderPreview() {
  const p = G.preview; if (!p) return;
  const key = p.id + '|' + p.skin;
  if (key !== prevKey) {
    if (prevObj) prevScene.remove(prevObj); prevKey = key;
    const W = buildPreview(p.id, p.skin, false); const g = new THREE.Group(); g.add(W.group);
    const bb = new THREE.Box3().setFromObject(W.group), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    W.group.position.sub(c); g.scale.setScalar(0.95 / Math.max(sz.x, sz.y, sz.z)); prevObj = g; prevScene.add(g);
  }
  prevObj.rotation.y = G.t * 0.5; prevObj.rotation.x = Math.sin(G.t * 0.7) * 0.12;
  const w = I.W * 0.38, h = I.H * 0.42, x = I.W * 0.57, y = I.H * 0.45;
  prevCam.aspect = w / h; prevCam.updateProjectionMatrix();
  renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true);
  renderer.clearDepth(); renderer.render(prevScene, prevCam);
  renderer.setScissorTest(false); renderer.setViewport(0, 0, I.W, I.H);
}

// ---------- Laden ----------
async function boot() {
  initUI();
  bindModules({ playIntro, skipIntro, menuCam, startRun, quitRun, saveRun, xpNeed, PERKS, LEVEL_UNLOCKS, ACHIEVEMENTS, GAME, perkIconURL, WDEF, SKINS, clearVMCache, WS, setVolumes });
  buildButtons();
  applyQuality();
  initAudio();
  await loadAll(p => loadProgress(p * 0.85));
  scene.environment = getEnv(); scene.environmentIntensity = 0.45;
  loadProgress(0.88);
  await new Promise(r => setTimeout(r, 20));
  buildWorld(); G.world = true;
  loadProgress(0.93); await new Promise(r => setTimeout(r, 20));
  G.rustTex = TEX_.rusty_metal_02_d; G.machinePos = SPOTS.machine;
  initWeather(); initFX(); initWeapons(); initZombies(); initGame(); initIntro();
  // Shader vorkompilieren
  resetPlayer(0, 55, Math.PI); applyCamera(camera, 0);
  try { renderer.compile(scene, camera); } catch (e) { }
  loadProgress(1);
  G.state = 'menu';
  requestAnimationFrame(frame);
}
boot().catch(e => { console.error(e); const el = document.getElementById('loadErr'); if (el) el.textContent = 'Fehler: ' + e.message; });
window.__G = G;
import * as WPN from './weapons.js'; import * as GM from './game.js'; import * as ZM from './zombies.js'; import * as PL from './player.js';
window.__D = { I, WPN, GM, ZM, PL };
