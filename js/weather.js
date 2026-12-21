// Dead Ground – Wetter: Himmel (Wolken, Mond), Regen, Gewitter, Nebelschwaden, Wind, Staub
import { THREE, G, Q, rnd, clamp, lerp, damp, TAU } from './core.js';
import { indoorAt, zoneAt, groundAt } from './world.js';
import { FX, bolt } from './fx.js';

export const W = { rain: 0.6, storm: 0.3, fog: 0.5, flash: 0, nextBolt: 8, mode: 'regen', modeT: 90, tint: new THREE.Color(1, 1, 1), boss: 0, indoorK: 0 };
let sky, rain, rainMat;
const fogBase = new THREE.Color(0x161a22), fogBoss = new THREE.Color(0x2a0d0a), fogIn = new THREE.Color(0x0f1116);

export function initWeather() {
  G.weather = W;
  G.wind = new THREE.Vector3(1.5, 0, 0.6);
  // Himmel
  sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uT: { value: 0 }, uFlash: { value: 0 }, uBoss: { value: 0 }, uMoon: { value: new THREE.Vector3(-0.45, 0.55, 0.3).normalize() } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform float uT, uFlash, uBoss; uniform vec3 uMoon;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
      void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0);
        vec3 col = mix(vec3(0.075,0.085,0.11), vec3(0.018,0.024,0.04), pow(y,0.5));
        col = mix(col, vec3(0.19,0.08,0.05), uBoss * (1.0 - y) * 0.8);
        // Mond
        float m = max(dot(d, uMoon), 0.0); col += vec3(0.55,0.62,0.8) * pow(m, 900.0) * 3.0 + vec3(0.15,0.18,0.26) * pow(m, 18.0) * 0.6;
        // Wolken
        vec2 uv = d.xz / (d.y + 0.12) * 1.6 + vec2(uT * 0.012, uT * 0.006);
        float c = fbm(uv); float c2 = fbm(uv * 2.3 - uT * 0.01);
        float cov = smoothstep(0.38, 0.8, c * 0.75 + c2 * 0.35);
        vec3 cc = mix(vec3(0.05,0.055,0.07), vec3(0.14,0.15,0.18), c2) + vec3(0.2,0.24,0.32) * pow(m, 6.0) * 0.5;
        cc = mix(cc, vec3(0.3,0.1,0.06), uBoss * 0.6);
        col = mix(col, cc, cov * smoothstep(0.0, 0.15, y));
        col += vec3(0.6,0.65,0.85) * uFlash * (0.4 + cov);
        // Horizont-Dunst
        col = mix(col, vec3(0.085,0.095,0.12) + vec3(0.12,0.04,0.02) * uBoss, exp(-y * 9.0) * 0.9);
        gl_FragColor = vec4(col, 1.0); }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; G.scene.add(sky);
  // Regen (GPU, wiederholt sich um die Kamera)
  const N = 2600; const g = new THREE.BufferGeometry(); const pos = new Float32Array(N * 2 * 3), seed = new Float32Array(N * 2 * 4);
  for (let i = 0; i < N; i++) { const x = Math.random(), y = Math.random(), z = Math.random(), s = Math.random(); for (let j = 0; j < 2; j++) { seed.set([x, y, z, j], (i * 2 + j) * 4); } }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  rainMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() }, uA: { value: 0.5 }, uFlash: { value: 0 } },
    vertexShader: `attribute vec4 seed; uniform float uT; uniform vec3 uCam, uWind; varying float vA;
      void main(){ const vec3 B = vec3(36.0, 22.0, 36.0); float sp = 15.0 + seed.y * 4.0;
        vec3 p = seed.xyz * B; p.y -= uT * sp; p.xz += uWind.xz * uT * 0.9;
        vec3 o = uCam - B * 0.5; p = mod(p - o, B) + o;
        vec3 v = normalize(vec3(uWind.x * 0.9, -sp, uWind.z * 0.9));
        p += v * seed.w * 0.55; vA = 1.0 - seed.w * 0.7;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vA *= smoothstep(30.0, 4.0, -mv.z) * smoothstep(0.3, 1.5, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uA, uFlash; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.55,0.6,0.7) * (1.0 + uFlash*2.0) * vA * uA, 1.0); }`,
  });
  rain = new THREE.LineSegments(g, rainMat); rain.frustumCulled = false; rain.renderOrder = 4; G.scene.add(rain);
}

let mistT = 0, dustT = 0, dripT = 0;
export function setBossWeather(on) { W.boss = on ? 1 : 0; if (on) { W.mode = 'gewitter'; W.modeT = 60; W.nextBolt = 1; } }
export function updateWeather(dt, t) {
  const cam = G.camera.position;
  // Wetterwechsel
  W.modeT -= dt;
  if (W.modeT <= 0) { W.mode = W.boss ? 'gewitter' : ['nebel', 'regen', 'gewitter', 'regen', 'nebel'][(Math.random() * 5) | 0]; W.modeT = rnd(70, 140); }
  const tgt = { nebel: [0.15, 0, 0.9], regen: [0.75, 0.25, 0.5], gewitter: [1, 1, 0.45] }[W.mode];
  W.rain = damp(W.rain, tgt[0], 0.2, dt); W.storm = damp(W.storm, tgt[1], 0.2, dt); W.fog = damp(W.fog, tgt[2], 0.2, dt);
  W.bossK = damp(W.bossK || 0, W.boss, 0.6, dt);
  // Wind böig
  const gust = 1 + Math.sin(t * 0.3) * 0.5 + Math.sin(t * 1.7) * 0.25;
  G.wind.set(1.6 * gust * (0.6 + W.storm), 0, 0.7 * gust);
  // Innen?
  const inside = indoorAt(cam.x, cam.z) || cam.y < -3;
  W.indoorK = damp(W.indoorK, inside ? 1 : 0, 4, dt);
  // Blitze
  W.nextBolt -= dt * (0.15 + W.storm);
  if (W.nextBolt <= 0) {
    W.nextBolt = rnd(6, 18); W.flash = 1;
    const a = rnd(TAU), r = rnd(60, 140); const top = new THREE.Vector3(cam.x + Math.cos(a) * r, 120, cam.z + Math.sin(a) * r);
    if (Math.random() < 0.6) bolt(top, new THREE.Vector3(top.x + rnd(-20, 20), 0, top.z + rnd(-20, 20)), 0.25, [0.75, 0.82, 1], 0.35, 3);
    const dist = r; setTimeout(() => G.sfx && G.sfx('thunder', null, 0.6 + W.storm * 0.4), 300 + dist * 8);
  }
  if (W.flash > 0) W.flash = Math.max(0, W.flash - dt * (W.flash > 0.5 ? 3 : 1.5));
  const fl = W.flash > 0 ? W.flash * (0.6 + 0.4 * Math.sin(t * 60)) : 0;
  // Himmel
  sky.position.copy(cam);
  sky.material.uniforms.uT.value = t; sky.material.uniforms.uFlash.value = fl * (1 - W.indoorK * 0.6); sky.material.uniforms.uBoss.value = W.bossK;
  // Nebel
  const f = G.scene.fog; const q = Q();
  const dens = lerp(0.011, 0.028, W.fog) + W.rain * 0.004 + W.bossK * 0.006;
  f.density = damp(f.density, dens * (q.viewDist < 90 ? 1.25 : 1), 1, dt);
  f.color.copy(fogBase).lerp(fogBoss, W.bossK * 0.7).lerp(fogIn, W.indoorK * 0.6).multiplyScalar(1 + fl * 1.5);
  // Licht
  G.moon.intensity = (1.55 + fl * 5) * (1 - W.storm * 0.25);
  G.moon.color.setRGB(0.62 + W.bossK * 0.3, 0.7 - W.bossK * 0.2, 0.88 - W.bossK * 0.4);
  G.hemi.intensity = (0.95 - W.indoorK * 0.25) + fl * 2.5;
  // Regen
  rain.visible = W.rain > 0.02 && q.rain > 0;
  const rc = Math.min(2600, q.rain) * 2; rain.geometry.setDrawRange(0, rc);
  rainMat.uniforms.uT.value = t; rainMat.uniforms.uCam.value.copy(cam); rainMat.uniforms.uWind.value.copy(G.wind);
  rainMat.uniforms.uA.value = W.rain * 0.55 * (1 - W.indoorK); rainMat.uniforms.uFlash.value = fl;
  // Nebelschwaden am Boden
  mistT -= dt; const m = q.particles;
  if (mistT <= 0 && !inside) {
    mistT = 0.25 / (q.fogParts / 14) / (0.4 + W.fog);
    const a = rnd(TAU), r = rnd(6, 30); const x = cam.x + Math.cos(a) * r, z = cam.z + Math.sin(a) * r;
    if (!indoorAt(x, z)) FX.smoke.emit({ x, y: groundAt(x, z) + rnd(0.2, 1.2), z, vx: G.wind.x * 0.4, vy: 0.02, vz: G.wind.z * 0.4, life: rnd(8, 14), s0: rnd(4, 6), s1: rnd(7, 10), r: 0.42 + W.bossK * 0.2, g: 0.45, b: 0.52 - W.bossK * 0.2, a: 0.09 + W.fog * 0.08, drag: 0.2, vr: rnd(-0.05, 0.05), fadeIn: 0.35 });
  }
  // Staub in Innenräumen (Lichtkegel)
  dustT -= dt;
  if (dustT <= 0 && inside) { dustT = 0.06 / m; const x = cam.x + rnd(-8, 8), z = cam.z + rnd(-8, 8); FX.glow.emit({ x, y: cam.y + rnd(-1, 3), z, vx: rnd(-0.05, 0.05), vy: rnd(-0.03, 0.03), vz: rnd(-0.05, 0.05), life: rnd(4, 8), s0: 0.025, s1: 0.025, r: 0.5, g: 0.48, b: 0.42, fadeIn: 0.3 }); }
  // Tropfen von Decken bei Regen
  dripT -= dt;
  if (dripT <= 0 && inside && W.rain > 0.3) { dripT = 0.15; const x = cam.x + rnd(-6, 6), z = cam.z + rnd(-6, 6); FX.glow.emit({ x, y: cam.y + 2.2, z, vy: -6, life: 0.4, s0: 0.03, s1: 0.03, r: 0.4, g: 0.45, b: 0.55, grav: 4, floor: groundAt(x, z) }); }
  W.flashNow = fl;
}
