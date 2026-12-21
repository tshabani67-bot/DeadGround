// Dead Ground – Spielerbewegung & Kamera
import { THREE, G, clamp, lerp, damp } from './core.js';
import { groundAt, collide, isSolid, headroom } from './world.js';
import { I, isSprint } from './input.js';

export const P = {
  pos: new THREE.Vector3(0, 0, 55), vel: new THREE.Vector3(), yaw: Math.PI, pitch: 0, vy: 0,
  onGround: true, r: 0.32, eye: 1.62, eyeCur: 1.62, bob: 0, bobAmt: 0, speed: 0, sprinting: false, sprintT: 0, stamina: 1,
  shake: 0, kickP: 0, kickY: 0, landDip: 0, hitTilt: 0, hitDir: 0,
  alive: true, down: false, adsK: 0, moveK: 0, lastStep: 0, zone: 1,
};
export function resetPlayer(x, z, yaw) {
  P.pos.set(x, groundAt(x, z), z); P.vel.set(0, 0, 0); P.vy = 0; P.yaw = yaw; P.pitch = 0; P.onGround = true; P.alive = true; P.down = false; P.shake = 0; P.landDip = 0; P.stamina = 1;
}
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), want = new THREE.Vector3();
export function updatePlayer(dt, mods) {
  // Umsehen
  const S = G.settings, ads = P.adsK > 0.5, scoped = (G.scopeK || 0) > 0.5;
  const sens = S.sens * (scoped ? S.scopeSens ?? 0.55 : ads ? S.adsSens : 1);
  P.yaw -= I.lookX * sens * (S.invertX ? -1 : 1); P.pitch -= I.lookY * sens * (S.invertY ? -1 : 1);
  // Gyroskop: „zielen“ = nur beim Zielen, „immer“ = dauerhaft
  if (S.gyro === 'immer' || (S.gyro === 'zielen' && ads)) {
    const gs = S.gyroSens * (scoped ? S.gyroScopeSens ?? 0.5 : ads ? S.gyroAdsSens ?? 0.8 : 1);
    P.yaw += I.gyroX * gs * (S.gyroInvX ? -1 : 1); P.pitch += I.gyroY * gs * (S.gyroInvY ? -1 : 1);
  }
  P.pitch = clamp(P.pitch, -1.45, 1.45);
  if (P.down) { I.mx = I.my = 0; }
  // Bewegung
  fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); right.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  let base = 4.4 * (mods.speedMul || 1);
  const canSprint = isSprint() && !P.down && P.adsK < 0.3 && P.stamina > 0.05;
  P.sprinting = canSprint && (I.my > 0.3);
  if (P.sprinting) { base *= 1.55; P.stamina -= dt / (mods.sprintTime || 5); } else P.stamina = Math.min(1, P.stamina + dt * 0.25);
  if (P.stamina <= 0.05) P.sprintLock = 1.2; if (P.sprintLock > 0) { P.sprintLock -= dt; P.sprinting = false; base = 4.4 * (mods.speedMul || 1); }
  const back = I.my < 0 ? 0.72 : 1;
  base *= lerp(1, 0.55, P.adsK) * (P.down ? 0.2 : 1) * (mods.slow || 1);
  want.set(0, 0, 0).addScaledVector(fwd, I.my * back).addScaledVector(right, I.mx * 0.92);
  const wl = want.length(); if (wl > 1) want.divideScalar(wl);
  want.multiplyScalar(base);
  const acc = P.onGround ? 14 : 3;
  P.vel.x = damp(P.vel.x, want.x, acc, dt); P.vel.z = damp(P.vel.z, want.z, acc, dt);
  const ox = P.pos.x, oz = P.pos.z;
  // in kleinen Schritten bewegen, damit man nie durch eine Wand rutscht
  const mx = P.vel.x * dt, mz = P.vel.z * dt, nSt = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.08));
  for (let s = 0; s < nSt; s++) {
    const sx = P.pos.x, sz = P.pos.z;
    P.pos.x += mx / nSt; P.pos.z += mz / nSt;
    collide(P.pos, P.r);
    // Stufen: zu hohe Kante -> zurück; Decke zu niedrig -> zurück
    const gs = groundAt(P.pos.x, P.pos.z);
    if ((P.onGround && gs - P.pos.y > 0.65) || headroom(P.pos.x, P.pos.z, P.r, Math.max(gs, P.pos.y)) < Math.max(gs, P.pos.y) + 1.7) { P.pos.x = sx; P.pos.z = sz; break; }
  }
  if (isSolid(P.pos.x, P.pos.z)) { P.pos.x = ox; P.pos.z = oz; }
  P.speed = Math.hypot(P.pos.x - ox, P.pos.z - oz) / Math.max(dt, 1e-4);
  // Springen / Schwerkraft
  if (I.jumpP && P.onGround && !P.down) { P.vy = 5.0; P.onGround = false; mods.onJump && mods.onJump(); }
  const g = groundAt(P.pos.x, P.pos.z);
  if (!P.onGround) {
    P.vy -= 15 * dt; P.pos.y += P.vy * dt;
    const hc = headroom(P.pos.x, P.pos.z, P.r + 0.05, P.pos.y);
    if (P.pos.y + 1.85 > hc) { P.pos.y = hc - 1.85; if (P.vy > 0) P.vy = 0; }
    if (P.pos.y <= g) { if (P.vy < -6) { P.landDip = Math.min(0.25, -P.vy * 0.02); mods.onLand && mods.onLand(-P.vy); } P.pos.y = g; P.vy = 0; P.onGround = true; }
  } else {
    if (g < P.pos.y - 0.45) { P.onGround = false; P.vy = 0; }
    else P.pos.y = damp(P.pos.y, g, 25, dt);
  }
  // Kopfwippen
  P.moveK = damp(P.moveK, P.onGround ? clamp(P.speed / 4.4, 0, 1.6) : 0, 10, dt);
  P.bob += dt * (P.sprinting ? 11 : 8) * Math.min(1.2, P.moveK + 0.001) * (P.moveK > 0.05 ? 1 : 0);
  const stepPhase = Math.floor(P.bob / Math.PI);
  if (stepPhase !== P.lastStep && P.moveK > 0.2) { P.lastStep = stepPhase; mods.onStep && mods.onStep(P.sprinting); }
  P.landDip = damp(P.landDip, 0, 6, dt);
  P.shake = Math.max(0, P.shake - dt * 2.2);
  P.kickP = damp(P.kickP, 0, 9, dt); P.kickY = damp(P.kickY, 0, 9, dt);
  P.hitTilt = damp(P.hitTilt, 0, 5, dt);
  P.eyeCur = damp(P.eyeCur, P.down ? 0.55 : P.eye, 5, dt);
}
export function applyCamera(cam, t) {
  const bobA = 0.045 * P.moveK * (1 - P.adsK * 0.85) * (P.sprinting ? 1.5 : 1);
  const by = Math.abs(Math.sin(P.bob)) * bobA - bobA * 0.5, bx = Math.cos(P.bob) * bobA * 0.6;
  const sh = P.shake * P.shake;
  const sx = (Math.sin(t * 47) + Math.sin(t * 31)) * 0.02 * sh, sy = (Math.sin(t * 53) + Math.cos(t * 37)) * 0.02 * sh;
  cam.position.set(P.pos.x + Math.cos(P.yaw) * bx, P.pos.y + P.eyeCur + by - P.landDip, P.pos.z - Math.sin(P.yaw) * bx);
  cam.rotation.order = 'YXZ';
  cam.rotation.y = P.yaw + sx + P.kickY;
  cam.rotation.x = P.pitch + sy + P.kickP;
  cam.rotation.z = Math.sin(P.bob * 0.5) * 0.004 * P.moveK + P.hitTilt + (P.down ? 0.25 : 0);
}
export function camDir(out) { return out.set(-Math.sin(P.yaw) * Math.cos(P.pitch + P.kickP), Math.sin(P.pitch + P.kickP), -Math.cos(P.yaw) * Math.cos(P.pitch + P.kickP)); }
