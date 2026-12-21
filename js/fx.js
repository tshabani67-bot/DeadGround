// Dead Ground – Effekte: Partikel (Feuer, Rauch, Funken, Blut, Staub), Einschusslöcher, Leuchtspuren, Blitze, Explosionen
import { THREE, G, Q, rnd, clamp, TAU, canvasTex } from './core.js';
import { FIRES, ARCS, groundAt } from './world.js';

// ---------- Sprite-Texturen ----------
function spriteTex(fn, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); fn(g, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const softT = () => spriteTex((g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); });
const smokeT = () => spriteTex((g, s) => {
  for (let i = 0; i < 26; i++) { const x = s / 2 + (Math.random() - 0.5) * s * 0.45, y = s / 2 + (Math.random() - 0.5) * s * 0.45, r = s * (0.12 + Math.random() * 0.2); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }
}, 128);
const sparkT = () => spriteTex((g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.15, 'rgba(255,240,200,.9)'); r.addColorStop(0.4, 'rgba(255,160,60,.25)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); });

// ---------- Partikelsystem ----------
const VS = `attribute vec4 pcol; attribute float psize; attribute float prot; varying vec4 vCol; varying float vRot; varying float vFog;
uniform float uScale; uniform float uFogD;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
 gl_PointSize = clamp(psize * uScale / max(d,0.05), 0.0, 900.0); vCol = pcol; vRot = prot; float f = uFogD * d; vFog = 1.0 - exp(-f*f); }`;
const FS = `uniform sampler2D map; uniform vec3 fogColor; uniform float uAdd; varying vec4 vCol; varying float vRot; varying float vFog;
void main(){ vec2 c = gl_PointCoord - 0.5; float s = sin(vRot), co = cos(vRot); c = vec2(c.x*co - c.y*s, c.x*s + c.y*co) + 0.5;
 vec4 t = texture2D(map, c); vec4 col = t * vCol; if (col.a < 0.003) discard;
 if (uAdd > 0.5) { col.rgb *= col.a * (1.0 - vFog); gl_FragColor = vec4(col.rgb, 1.0); } else { col.rgb = mix(col.rgb, fogColor, vFog); gl_FragColor = col; } }`;
class PSys {
  constructor(max, tex, additive) {
    this.max = max; this.n = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max); this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('prot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uScale: { value: 400 }, uFogD: { value: 0.02 }, fogColor: { value: new THREE.Color() }, uAdd: { value: additive ? 1 : 0 } },
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
    });
    if (additive) { this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.OneFactor; }
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = additive ? 3 : 2;
    this.P = []; // Partikel-Daten
    G.scene.add(this.pts);
  }
  emit(o) {
    if (this.P.length >= this.max) { if (o.important) this.P.shift(); else return; }
    this.P.push({ x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: 0, max: o.life || 1, s0: o.s0 ?? 0.3, s1: o.s1 ?? o.s0 ?? 0.3, r: o.r ?? 1, g: o.g ?? 1, b: o.b ?? 1, a: o.a ?? 1, grav: o.grav || 0, drag: o.drag ?? 0, rot: o.rot ?? rnd(TAU), vr: o.vr ?? rnd(-1, 1), fadeIn: o.fadeIn ?? 0.1, cool: o.cool || 0, floor: o.floor, onFloor: o.onFloor });
  }
  update(dt) {
    const P = this.P; let w = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i]; p.life += dt; if (p.life >= p.max) continue;
      const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr - p.grav * dt;
      p.x += (p.vx + (G.wind ? G.wind.x * p.drag * 0.1 : 0)) * dt; p.y += p.vy * dt; p.z += (p.vz + (G.wind ? G.wind.z * p.drag * 0.1 : 0)) * dt; p.rot += p.vr * dt;
      if (p.floor !== undefined && p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; if (p.onFloor) { p.onFloor(p); p.onFloor = null; p.life = p.max; continue; } }
      P[w++] = p;
    }
    P.length = w;
    const n = Math.min(w, this.max);
    for (let i = 0; i < n; i++) {
      const p = P[i], k = p.life / p.max;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      const fade = Math.min(1, p.life / Math.max(0.001, p.fadeIn * p.max)) * (1 - k * k);
      let r = p.r, g = p.g, b = p.b;
      if (p.cool) { const c = Math.min(1, k * p.cool); r = r * (1 - c) + 0.2 * c; g = g * (1 - c) + 0.18 * c; b = b * (1 - c) + 0.17 * c; }
      this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = p.a * fade;
      this.size[i] = p.s0 + (p.s1 - p.s0) * k; this.rot[i] = p.rot;
    }
    const geo = this.pts.geometry; geo.setDrawRange(0, n);
    for (const k of ['position', 'pcol', 'psize', 'prot']) { geo.attributes[k].needsUpdate = true; geo.attributes[k].clearUpdateRanges?.(); }
    this.mat.uniforms.uScale.value = G.renderer.domElement.height / (2 * Math.tan(G.camera.fov * Math.PI / 360));
    if (G.scene.fog) { this.mat.uniforms.uFogD.value = G.scene.fog.density; this.mat.uniforms.fogColor.value.copy(G.scene.fog.color); }
  }
}

export const FX = {};
let tracer, tracerPos, tracerCol, tracers = [];
let bolts = [], boltGeo, boltPos, boltCol;
let holes, holeI = 0, bloodDecals, bloodI = 0;
const dummy = new THREE.Object3D();
let flashLight, boomLight;

export function initFX() {
  FX.add = new PSys(1400, sparkT(), true);       // Feuer, Funken, Mündungsfeuer
  FX.glow = new PSys(400, softT(), true);        // weiche Leuchtpunkte
  FX.smoke = new PSys(700, smokeT(), false);     // Rauch, Staub, Nebel
  FX.blood = new PSys(500, softT(), false);      // Blut
  // Leuchtspuren
  tracerPos = new Float32Array(64 * 6); tracerCol = new Float32Array(64 * 6);
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tracerPos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tracerCol, 3));
  tracer = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); tracer.frustumCulled = false; G.scene.add(tracer);
  // Blitze / Lichtbögen
  boltPos = new Float32Array(4000 * 3); boltCol = new Float32Array(4000 * 3);
  boltGeo = new THREE.BufferGeometry(); boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPos, 3)); boltGeo.setAttribute('color', new THREE.BufferAttribute(boltCol, 3));
  const bl = new THREE.LineSegments(boltGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); bl.frustumCulled = false; G.scene.add(bl);
  // Einschusslöcher
  const ht = canvasTex(64, (u, v) => { const d = Math.hypot(u - 0.5, v - 0.5) * 2; const a = d < 0.28 ? 255 : d < 0.9 ? 200 * (1 - (d - 0.28) / 0.62) * (0.6 + Math.random() * 0.4) : 0; const c = d < 0.28 ? 8 : 40; return [c, c * 0.95, c * 0.9, 0, a]; });
  holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshStandardMaterial({ map: ht.map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 1 }), 120);
  holes.count = 0; holes.frustumCulled = false; G.scene.add(holes);
  const bt = canvasTex(128, (u, v) => { const a0 = Math.atan2(v - 0.5, u - 0.5); const d = Math.hypot(u - 0.5, v - 0.5) * 2 / (0.75 + 0.25 * Math.sin(a0 * 5 + 1) * Math.cos(a0 * 3)); const a = d < 1 ? 235 * Math.min(1, (1 - d) * 4) : 0; return [70 + Math.random() * 15, 4, 6, 0, a]; });
  bloodDecals = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: bt.map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, roughness: 0.25, metalness: 0.1 }), 60);
  bloodDecals.count = 0; bloodDecals.frustumCulled = false; G.scene.add(bloodDecals);
  flashLight = new THREE.PointLight(0xffc070, 0, 9, 2); G.scene.add(flashLight);
  boomLight = new THREE.PointLight(0xff8030, 0, 22, 1.5); G.scene.add(boomLight);
  FX.flashLight = flashLight;
}

// ---------- Auslöser ----------
const pm = () => Q().particles;
export function muzzleWorld(p, strong = 1) { flashLight.position.copy(p); flashLight.intensity = 6 * strong; flashLight.userData.t = 0.05; }
export function tracerLine(a, b, col = [1, 0.8, 0.45]) { tracers.push({ a: a.clone(), b: b.clone(), t: 0, max: 0.07, col }); if (tracers.length > 64) tracers.shift(); }
export function bolt(a, b, life = 0.15, col = [0.55, 0.8, 1], jag = 0.6, branches = 2) { bolts.push({ a: a.clone(), b: b.clone(), t: 0, max: life, col, jag, br: branches, seed: Math.random() * 1000 }); if (bolts.length > 40) bolts.shift(); }
export function impact(p, n, kind = 'concrete') {
  const m = pm();
  const dust = kind === 'dirt' ? [0.35, 0.3, 0.24] : kind === 'metal' ? [0.5, 0.5, 0.5] : kind === 'wood' ? [0.45, 0.36, 0.26] : [0.55, 0.53, 0.5];
  for (let i = 0; i < 4 * m + 1; i++) FX.smoke.emit({ x: p.x, y: p.y, z: p.z, vx: n.x * rnd(0.4, 1.4) + rnd(-0.4, 0.4), vy: n.y * rnd(0.4, 1.4) + rnd(0, 0.6), vz: n.z * rnd(0.4, 1.4) + rnd(-0.4, 0.4), life: rnd(0.5, 1.1), s0: 0.08, s1: rnd(0.35, 0.6), r: dust[0], g: dust[1], b: dust[2], a: 0.55, drag: 2.5, grav: 0.2 });
  if (kind !== 'dirt') for (let i = 0; i < 5 * m + 1; i++) FX.add.emit({ x: p.x, y: p.y, z: p.z, vx: n.x * rnd(1, 4) + rnd(-2, 2), vy: n.y * rnd(1, 4) + rnd(0, 3), vz: n.z * rnd(1, 4) + rnd(-2, 2), life: rnd(0.12, 0.35), s0: 0.05, s1: 0.01, r: 1, g: 0.75, b: 0.4, grav: 9, drag: 1 });
  // Loch
  if (n.y < 0.7 || kind !== 'dirt') {
    dummy.position.copy(p).addScaledVector(n, 0.01); dummy.lookAt(p.x + n.x, p.y + n.y, p.z + n.z); dummy.rotateZ(rnd(TAU)); dummy.scale.setScalar(rnd(0.7, 1.2)); dummy.updateMatrix();
    holes.setMatrixAt(holeI, dummy.matrix); holeI = (holeI + 1) % 120; holes.count = Math.max(holes.count, holeI === 0 ? 120 : holeI); holes.instanceMatrix.needsUpdate = true;
  }
}
export function bloodHit(p, dir, amt = 1, col = [0.42, 0.02, 0.03]) {
  const m = pm();
  for (let i = 0; i < (6 * amt) * m + 2; i++) FX.blood.emit({ x: p.x, y: p.y, z: p.z, vx: dir.x * rnd(0.5, 2.5) + rnd(-1, 1), vy: rnd(0.2, 2.2), vz: dir.z * rnd(0.5, 2.5) + rnd(-1, 1), life: rnd(0.35, 0.8), s0: rnd(0.06, 0.14), s1: rnd(0.02, 0.05), r: col[0], g: col[1], b: col[2], a: 0.95, grav: 9.5, drag: 0.6, fadeIn: 0 });
  for (let i = 0; i < 2 * m + 1; i++) FX.blood.emit({ x: p.x, y: p.y, z: p.z, vx: dir.x * 0.6 + rnd(-0.3, 0.3), vy: rnd(0, 0.4), vz: dir.z * 0.6 + rnd(-0.3, 0.3), life: rnd(0.4, 0.7), s0: 0.1, s1: rnd(0.45, 0.7), r: col[0] * 0.8, g: col[1], b: col[2], a: 0.45, drag: 3, fadeIn: 0.05 });
  if (amt >= 1 && Math.random() < 0.5) bloodPool(p.x + dir.x * rnd(0.3, 1), p.z + dir.z * rnd(0.3, 1), rnd(0.4, 0.9));
}
export function bloodPool(x, z, s = 1) {
  const y = groundAt(x, z) + 0.02; dummy.position.set(x, y, z); dummy.rotation.set(0, rnd(TAU), 0); dummy.scale.set(s, 1, s * rnd(0.7, 1.2)); dummy.updateMatrix();
  bloodDecals.setMatrixAt(bloodI, dummy.matrix); bloodI = (bloodI + 1) % 60; bloodDecals.count = Math.max(bloodDecals.count, bloodI === 0 ? 60 : bloodI); bloodDecals.instanceMatrix.needsUpdate = true;
}
export function explosion(p, r = 4, col = [1, 0.55, 0.2]) {
  const m = pm();
  boomLight.position.copy(p); boomLight.position.y += 1; boomLight.intensity = 60; boomLight.color.setRGB(col[0], col[1] * 0.9, col[2]); boomLight.userData.t = 0.35;
  for (let i = 0; i < 40 * m + 8; i++) { const a = rnd(TAU), e = rnd(-0.2, 1.2), s = rnd(2, 9) * r / 4; FX.add.emit({ x: p.x, y: p.y + 0.3, z: p.z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s + 1, vz: Math.sin(a) * Math.cos(e) * s, life: rnd(0.25, 0.7), s0: rnd(0.8, 1.8) * r / 4, s1: rnd(1.5, 3) * r / 4, r: col[0], g: col[1], b: col[2], drag: 4, grav: -1, cool: 1.5 }); }
  for (let i = 0; i < 18 * m + 4; i++) { const a = rnd(TAU); FX.smoke.emit({ x: p.x + rnd(-1, 1), y: p.y + rnd(0.2, 1.5), z: p.z + rnd(-1, 1), vx: Math.cos(a) * rnd(1, 3), vy: rnd(1, 3.5), vz: Math.sin(a) * rnd(1, 3), life: rnd(1.8, 3.5), s0: 1, s1: rnd(3, 5) * r / 4, r: 0.13, g: 0.12, b: 0.11, a: 0.7, drag: 1.5, grav: -0.4 }); }
  for (let i = 0; i < 25 * m + 5; i++) { const a = rnd(TAU); FX.add.emit({ x: p.x, y: p.y + 0.5, z: p.z, vx: Math.cos(a) * rnd(4, 14), vy: rnd(3, 11), vz: Math.sin(a) * rnd(4, 14), life: rnd(0.5, 1.4), s0: 0.08, s1: 0.03, r: 1, g: 0.7, b: 0.3, grav: 12, drag: 0.5, floor: groundAt(p.x, p.z) }); }
  G.shakeAt && G.shakeAt(p, r);
}
export function sparks(p, n = 10, col = [1, 0.75, 0.35], speed = 4) {
  for (let i = 0; i < n * pm() + 1; i++) FX.add.emit({ x: p.x, y: p.y, z: p.z, vx: rnd(-1, 1) * speed, vy: rnd(0, 1.5) * speed, vz: rnd(-1, 1) * speed, life: rnd(0.2, 0.7), s0: 0.06, s1: 0.02, r: col[0], g: col[1], b: col[2], grav: 10, drag: 0.5, floor: groundAt(p.x, p.z) });
}
export function glowPuff(p, col, s = 1, life = 0.5) { FX.glow.emit({ x: p.x, y: p.y, z: p.z, life, s0: s, s1: s * 1.6, r: col[0], g: col[1], b: col[2], fadeIn: 0.05 }); }
export function dustBurst(p, n = 12, s = 1) { for (let i = 0; i < n * pm() + 2; i++) { const a = rnd(TAU); FX.smoke.emit({ x: p.x + Math.cos(a) * 0.4, y: p.y + 0.1, z: p.z + Math.sin(a) * 0.4, vx: Math.cos(a) * rnd(0.5, 2) * s, vy: rnd(0.3, 1.5), vz: Math.sin(a) * rnd(0.5, 2) * s, life: rnd(1, 2), s0: 0.3 * s, s1: rnd(1, 1.8) * s, r: 0.32, g: 0.28, b: 0.23, a: 0.6, drag: 2, grav: 0.1 }); } }

// ---------- Aktualisieren ----------
let fireT = 0;
export function updateFX(dt) {
  const m = pm(), cam = G.camera.position;
  // Feuerstellen
  fireT += dt;
  for (const f of FIRES) {
    if (f.p.distanceToSquared(cam) > 70 * 70) continue;
    const s = f.s;
    if (Math.random() < dt * 40 * m * s + 0.1) FX.add.emit({ x: f.p.x + rnd(-0.3, 0.3) * s, y: f.p.y, z: f.p.z + rnd(-0.3, 0.3) * s, vx: rnd(-0.2, 0.2), vy: rnd(0.8, 2) * s, vz: rnd(-0.2, 0.2), life: rnd(0.4, 0.9), s0: rnd(0.5, 0.9) * s, s1: 0.15 * s, r: 1, g: rnd(0.45, 0.6), b: 0.15, drag: 1, cool: 0, fadeIn: 0.15 });
    if (Math.random() < dt * 6 * m * s) FX.add.emit({ x: f.p.x, y: f.p.y + 0.2, z: f.p.z, vx: rnd(-0.6, 0.6), vy: rnd(1.5, 3.5), vz: rnd(-0.6, 0.6), life: rnd(0.8, 1.6), s0: 0.05, s1: 0.02, r: 1, g: 0.6, b: 0.25, drag: 0.4, grav: -0.3 });
    if (f.smoke && Math.random() < dt * 5 * m * s) FX.smoke.emit({ x: f.p.x, y: f.p.y + 1 * s, z: f.p.z, vx: rnd(-0.2, 0.2), vy: rnd(0.8, 1.4), vz: rnd(-0.2, 0.2), life: rnd(4, 7), s0: 0.6 * s, s1: rnd(4, 6) * s, r: 0.1, g: 0.095, b: 0.09, a: 0.55, drag: 0.3, grav: -0.05, vr: rnd(-0.3, 0.3), fadeIn: 0.2 });
  }
  // Lichtbögen der Welt
  for (const a of ARCS) {
    if (a.off) continue;
    a.t -= dt; if (a.t <= 0 && a.a.distanceToSquared(cam) < 80 * 80) {
      a.t = rnd(0.25, 1.6) / (a.rate || 1);
      const b = a.to ? a.to.clone() : a.a.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 0.2), rnd(-1, 1)).normalize().multiplyScalar(rnd(a.r * 0.5, a.r)));
      bolt(a.a, b, rnd(0.08, 0.2), a.col || [0.55, 0.8, 1], 0.5, 2); sparks(b, 6, [0.6, 0.85, 1], 3);
      G.sfx && G.sfx('zap', a.a, 0.5);
      if (a.light) { a.light.mul = 3; }
    }
    if (a.light) a.light.mul = Math.max(1, (a.light.mul || 1) - dt * 10);
  }
  for (const s of [FX.add, FX.glow, FX.smoke, FX.blood]) s.update(dt);
  // Leuchtspuren
  let n = 0;
  tracers = tracers.filter(t => (t.t += dt) < t.max);
  for (const t of tracers) {
    const k = t.t / t.max, a = 1 - k; const d = t.a.distanceTo(t.b), L = Math.min(6, d);
    const s0 = Math.min(1, k * 2.2), s1 = Math.min(1, s0 + L / Math.max(d, 0.01));
    const i = n * 6;
    tracerPos[i] = t.a.x + (t.b.x - t.a.x) * s0; tracerPos[i + 1] = t.a.y + (t.b.y - t.a.y) * s0; tracerPos[i + 2] = t.a.z + (t.b.z - t.a.z) * s0;
    tracerPos[i + 3] = t.a.x + (t.b.x - t.a.x) * s1; tracerPos[i + 4] = t.a.y + (t.b.y - t.a.y) * s1; tracerPos[i + 5] = t.a.z + (t.b.z - t.a.z) * s1;
    for (let j = 0; j < 2; j++) { tracerCol[i + j * 3] = t.col[0] * a; tracerCol[i + j * 3 + 1] = t.col[1] * a; tracerCol[i + j * 3 + 2] = t.col[2] * a; }
    n++;
  }
  tracer.geometry.setDrawRange(0, n * 2); tracer.geometry.attributes.position.needsUpdate = true; tracer.geometry.attributes.color.needsUpdate = true;
  // Blitze (zackig, neu je Bild)
  bolts = bolts.filter(b => (b.t += dt) < b.max);
  let v = 0; const MAXV = 4000;
  const seg = (a, b, c, k) => { if (v + 2 > MAXV) return; boltPos.set([a.x, a.y, a.z, b.x, b.y, b.z], v * 3); for (let j = 0; j < 2; j++) boltCol.set([c[0] * k, c[1] * k, c[2] * k], (v + j) * 3); v += 2; };
  const P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), tmp = new THREE.Vector3();
  const jagLine = (a, b, steps, jag, c, k, br) => {
    P0.copy(a); const d = a.distanceTo(b);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps; P1.lerpVectors(a, b, t); if (i < steps) P1.add(tmp.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(jag * d / steps * 1.4));
      seg(P0, P1, c, k);
      if (br > 0 && Math.random() < 0.18) { const e = P1.clone().add(tmp.set(rnd(-1, 1), rnd(-1, 0.5), rnd(-1, 1)).multiplyScalar(d * 0.25)); const s = P1.clone(); jagLine(s, e, 4, jag, c, k * 0.6, br - 1); }
      P0.copy(P1);
    }
  };
  for (const b of bolts) { const k = 1 - b.t / b.max; const steps = Math.max(4, Math.min(16, Math.round(b.a.distanceTo(b.b) * 2))); jagLine(b.a, b.b, steps, b.jag, b.col, 1.6 * k, b.br); jagLine(b.a, b.b, steps, b.jag * 0.5, [1, 1, 1], 0.8 * k, 0); }
  boltGeo.setDrawRange(0, v); boltGeo.attributes.position.needsUpdate = true; boltGeo.attributes.color.needsUpdate = true;
  // Blitzlichter
  for (const L of [flashLight, boomLight]) { if (L.userData.t > 0) { L.userData.t -= dt; if (L.userData.t <= 0) L.intensity = 0; else if (L === boomLight) L.intensity *= Math.exp(-dt * 6); } }
}
