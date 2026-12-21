// Dead Ground – Eingabe: Touch (frei verschiebbare Tasten), Tastatur/Maus, Querformat-Drehung
import { THREE, G, clamp, persist } from './core.js';

export const I = {
  mx: 0, my: 0, lookX: 0, lookY: 0, fire: false, ads: false, sprint: false,
  jumpP: false, reloadP: false, switchP: false, interact: false, interactP: false, meleeP: false, pauseP: false,
  touch: false, rotated: false, W: innerWidth, H: innerHeight, adsHold: false,
};

// ---------- Querformat ----------
const root = document.getElementById('root');
export function layoutRoot() {
  const portrait = innerHeight > innerWidth;
  I.rotated = portrait;
  if (portrait) { root.classList.add('rot'); I.W = innerHeight; I.H = innerWidth; }
  else { root.classList.remove('rot'); I.W = innerWidth; I.H = innerHeight; }
  root.style.width = I.W + 'px'; root.style.height = I.H + 'px';
  root.style.setProperty('--vw', (I.W / 100) + 'px'); root.style.setProperty('--vh', (I.H / 100) + 'px');
}
// Bildschirm -> Spielkoordinaten
export function toLocal(sx, sy) { return I.rotated ? [sy, innerWidth - sx] : [sx, sy]; }

// ---------- Tastenlayout ----------
export const BTN_DEFS = [
  { id: 'fire', label: 'FEUER', x: 0.87, y: 0.66, s: 1.35, icon: 'fire' },
  { id: 'fire2', label: '', name: 'Feuer links', x: 0.10, y: 0.36, s: 0.8, icon: 'fire' },
  { id: 'ads', label: 'ZIELEN', x: 0.74, y: 0.80, s: 1, icon: 'ads' },
  { id: 'jump', label: 'SPRUNG', x: 0.93, y: 0.40, s: 0.85, icon: 'jump' },
  { id: 'reload', label: 'LADEN', x: 0.77, y: 0.50, s: 0.85, icon: 'reload' },
  { id: 'switch', label: 'WECHSEL', x: 0.62, y: 0.88, s: 0.8, icon: 'switch' },
  { id: 'melee', label: 'MESSER', x: 0.94, y: 0.18, s: 0.75, icon: 'melee' },
  { id: 'use', label: 'AKTION', x: 0.62, y: 0.62, s: 1, icon: 'use' },
  { id: 'sprint', label: 'SPRINT', x: 0.08, y: 0.86, s: 0.7, icon: 'sprint' },
];
const ICONS = {
  fire: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="9" fill="none" stroke="currentColor" stroke-width="3"/><path d="M24 4v10M24 34v10M4 24h10M34 24h10" stroke="currentColor" stroke-width="3"/></svg>',
  ads: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="14" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="24" cy="24" r="3" fill="currentColor"/></svg>',
  jump: '<svg viewBox="0 0 48 48"><path d="M10 30l14-14 14 14" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  reload: '<svg viewBox="0 0 48 48"><path d="M36 18a13 13 0 1 0 2 10" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M38 8v11H27" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  switch: '<svg viewBox="0 0 48 48"><path d="M8 18h28l-7-7M40 30H12l7 7" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  melee: '<svg viewBox="0 0 48 48"><path d="M10 38l20-20 4-10 4 4-10 4-20 20z" fill="currentColor"/></svg>',
  use: '<svg viewBox="0 0 48 48"><path d="M18 22V10a3 3 0 0 1 6 0v10M24 20v-3a3 3 0 0 1 6 0v5M30 22v-1a3 3 0 0 1 6 0v9c0 8-5 12-11 12s-9-3-12-9l-3-6a3 3 0 0 1 5-3l3 4V22" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>',
  sprint: '<svg viewBox="0 0 48 48"><path d="M14 36l6-10 6 4 4 8M20 26l4-10 8 4 4 6M28 10a3 3 0 1 0 .1 0" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
const btnEls = {};
const hud = document.getElementById('touch');
let editMode = false;
function lay(id) { const d = BTN_DEFS.find(b => b.id === id); const l = (G.settings.layout || {})[id]; return { x: l?.x ?? d.x, y: l?.y ?? d.y, s: l?.s ?? d.s, a: l?.a ?? null, hide: l?.hide ?? false }; }
export const btnName = id => { const d = BTN_DEFS.find(b => b.id === id); return d ? (d.name || d.label.charAt(0) + d.label.slice(1).toLowerCase()) : ''; };
export const btnInfo = id => { const l = lay(id); return { size: Math.round(l.s / (BTN_DEFS.find(b => b.id === id).s) * 100), alpha: Math.round((l.a ?? G.settings.btnAlpha) * 100), hide: l.hide }; };
let selBtn = null;
export function selectBtn(id) { selBtn = id; for (const k in btnEls) btnEls[k].classList.toggle('sel', k === id); }
export function buildButtons() {
  hud.querySelectorAll('.tb').forEach(e => e.remove());
  for (const d of BTN_DEFS) {
    const e = document.createElement('div'); e.className = 'tb tb-' + d.id; e.dataset.id = d.id;
    e.innerHTML = ICONS[d.icon] + (d.label ? '<span>' + d.label + '</span>' : '');
    hud.appendChild(e); btnEls[d.id] = e;
  }
  placeButtons();
}
export function placeButtons() {
  const base = Math.min(I.W, I.H) * 0.15 * G.settings.btnScale;
  for (const d of BTN_DEFS) {
    const e = btnEls[d.id]; if (!e) continue; const l = lay(d.id); const sz = base * l.s;
    e.style.width = e.style.height = sz + 'px'; e.style.left = (l.x * I.W - sz / 2) + 'px'; e.style.top = (l.y * I.H - sz / 2) + 'px';
    const al = l.a ?? G.settings.btnAlpha; e.style.opacity = editMode ? Math.max(0.35, al) : al; e.style.display = (l.hide && !editMode) ? 'none' : '';
    e.classList.toggle('hidden-btn', !!l.hide);
  }
}
export function setUseVisible(v, text) {
  const e = btnEls.use; if (!e) return; e.classList.toggle('show', !!v);
  if (text !== undefined) { const s = e.querySelector('span'); if (s && s.textContent !== text) s.textContent = text; }
}
export function setBtnActive(id, on) { btnEls[id] && btnEls[id].classList.toggle('on', !!on); }

// ---------- Touch ----------
const touches = new Map(); // id -> {kind, sx, sy, lx, ly, btn}
let joy = null; // {id, ox, oy}
const joyEl = document.getElementById('joy'), joyKnob = document.getElementById('joyKnob');
function hitBtn(lx, ly) {
  let best = null, bd = 1e9;
  for (const d of BTN_DEFS) {
    const e = btnEls[d.id]; if (!e || e.style.display === 'none') continue; if (d.id === 'use' && !e.classList.contains('show') && !editMode) continue;
    const l = lay(d.id); const r = Math.min(I.W, I.H) * 0.15 * G.settings.btnScale * l.s * 0.62;
    const dd = Math.hypot(lx - l.x * I.W, ly - l.y * I.H); if (dd < r && dd < bd) { bd = dd; best = d.id; }
  }
  return best;
}
let lastJoyTap = 0;
function onStart(e) {
  if (G.state !== 'play' && !editMode) return;
  I.touch = true;
  for (const t of e.changedTouches) {
    const [lx, ly] = toLocal(t.clientX, t.clientY);
    const b = hitBtn(lx, ly);
    if (editMode) { if (b) { touches.set(t.identifier, { kind: 'edit', btn: b, lx, ly }); selectBtn(b); } continue; }
    if (b) {
      touches.set(t.identifier, { kind: 'btn', btn: b, lx, ly });
      press(b, true);
      if (b === 'fire' || b === 'fire2') touches.get(t.identifier).look = true; // Feuer + Umsehen
    } else if (lx < I.W * 0.42 && ly > I.H * 0.25) {
      if (!joy) {
        joy = { id: t.identifier, ox: lx, oy: ly }; touches.set(t.identifier, { kind: 'joy', lx, ly });
        joyEl.style.display = 'block'; joyEl.style.left = lx + 'px'; joyEl.style.top = ly + 'px'; joyKnob.style.transform = 'translate(-50%,-50%)';
        const now = performance.now(); if (now - lastJoyTap < 300) I.sprintLatch = true; lastJoyTap = now;
      }
    } else touches.set(t.identifier, { kind: 'look', lx, ly });
  }
  e.preventDefault();
}
function onMove(e) {
  for (const t of e.changedTouches) {
    const o = touches.get(t.identifier); if (!o) continue;
    const [lx, ly] = toLocal(t.clientX, t.clientY);
    if (o.kind === 'edit') {
      const l = { ...lay(o.btn) }; l.x = clamp(lx / I.W, 0.03, 0.97); l.y = clamp(ly / I.H, 0.05, 0.95);
      G.settings.layout = G.settings.layout || {}; G.settings.layout[o.btn] = { ...(G.settings.layout[o.btn] || {}), x: l.x, y: l.y }; placeButtons();
    } else if (o.kind === 'joy') {
      const R = Math.min(I.W, I.H) * 0.13; let dx = lx - joy.ox, dy = ly - joy.oy; const d = Math.hypot(dx, dy);
      if (d > R * 1.6) { joy.ox += dx / d * (d - R * 1.6); joy.oy += dy / d * (d - R * 1.6); joyEl.style.left = joy.ox + 'px'; joyEl.style.top = joy.oy + 'px'; dx = lx - joy.ox; dy = ly - joy.oy; }
      const k = Math.min(1, Math.hypot(dx, dy) / R); const a = Math.atan2(dy, dx);
      I.mx = Math.cos(a) * k; I.my = -Math.sin(a) * k;
      joyKnob.style.transform = `translate(calc(-50% + ${Math.cos(a) * k * R}px), calc(-50% + ${Math.sin(a) * k * R}px))`;
      I.joySprint = (I.my > 0.9 && Math.hypot(dx, dy) > R * 1.25);
    } else if (o.kind === 'look' || o.look) {
      I.lookX += (lx - o.lx) * 0.0052; I.lookY += (ly - o.ly) * 0.0052;
    }
    o.lx = lx; o.ly = ly;
  }
  e.preventDefault();
}
function onEnd(e) {
  for (const t of e.changedTouches) {
    const o = touches.get(t.identifier); if (!o) continue;
    if (o.kind === 'btn') press(o.btn, false);
    if (o.kind === 'joy') { joy = null; I.mx = I.my = 0; I.joySprint = false; I.sprintLatch = false; joyEl.style.display = 'none'; }
    if (o.kind === 'edit') persist();
    touches.delete(t.identifier);
  }
  e.preventDefault();
}
function press(b, down) {
  setBtnActive(b, down);
  switch (b) {
    case 'fire': case 'fire2': I.fire = down; if (down) I.fireP = true; break;
    case 'ads': if (G.settings.adsMode === 'halten') I.ads = down; else if (down) I.ads = !I.ads; break;
    case 'jump': if (down) I.jumpP = true; break;
    case 'reload': if (down) I.reloadP = true; break;
    case 'switch': if (down) I.switchP = true; break;
    case 'melee': if (down) I.meleeP = true; break;
    case 'use': I.interact = down; if (down) I.interactP = true; break;
    case 'sprint': if (down) I.sprintLatch = !I.sprintLatch; break;
  }
  if (down && G.settings.vibration && navigator.vibrate) try { navigator.vibrate(8); } catch (e) { }
}
hud.addEventListener('touchstart', onStart, { passive: false });
hud.addEventListener('touchmove', onMove, { passive: false });
hud.addEventListener('touchend', onEnd, { passive: false });
hud.addEventListener('touchcancel', onEnd, { passive: false });
export function releaseAll() { touches.clear(); joy = null; I.mx = I.my = 0; I.fire = false; if (G.settings?.adsMode === 'halten') I.ads = false; I.interact = false; joyEl.style.display = 'none'; for (const d of BTN_DEFS) setBtnActive(d.id, false); }

// Bearbeitungsmodus für das Tastenlayout
export function setEditMode(on) { editMode = on; hud.classList.toggle('edit', on); if (!on) selectBtn(null); placeButtons(); }
export function scaleBtn(id, f) { G.settings.layout = G.settings.layout || {}; const l = lay(id); G.settings.layout[id] = { ...(G.settings.layout[id] || {}), s: clamp(l.s * f, 0.5, 2.2) }; placeButtons(); persist(); }
export function toggleHideBtn(id) { G.settings.layout = G.settings.layout || {}; const l = lay(id); G.settings.layout[id] = { ...(G.settings.layout[id] || {}), hide: !l.hide }; placeButtons(); persist(); }
export function resetLayout() { G.settings.layout = null; placeButtons(); persist(); }
export function alphaBtn(id, d) { G.settings.layout = G.settings.layout || {}; const l = lay(id); G.settings.layout[id] = { ...(G.settings.layout[id] || {}), a: clamp(Math.round(((l.a ?? G.settings.btnAlpha) + d) * 20) / 20, 0.1, 1) }; placeButtons(); persist(); }
export function resetBtn(id) { if (G.settings.layout) delete G.settings.layout[id]; placeButtons(); persist(); }
export function lastEdited() { return [...touches.values()].find(o => o.kind === 'edit')?.btn; }

// ---------- Tastatur & Maus ----------
const keys = {};
addEventListener('keydown', e => {
  if (e.repeat) return; keys[e.code] = true; I.touch = false;
  if (e.code === 'Space') I.jumpP = true; if (e.code === 'KeyR') I.reloadP = true; if (e.code === 'KeyQ' || e.code === 'Digit1' || e.code === 'Digit2') I.switchP = true;
  if (e.code === 'KeyE' || e.code === 'KeyF') { I.interact = true; I.interactP = true; } if (e.code === 'KeyV') I.meleeP = true;
  if (e.code === 'Escape' || e.code === 'KeyP') I.pauseP = true;
});
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyE' || e.code === 'KeyF') I.interact = false; });
const cvs = () => G.renderer?.domElement;
addEventListener('mousedown', e => {
  if (G.state !== 'play' || I.touchOnly) return;
  if (document.pointerLockElement !== cvs() && e.target === cvs()) { try { cvs().requestPointerLock?.(); } catch (er) { } }
  if (e.button === 0) { I.fire = true; I.fireP = true; } if (e.button === 2) I.adsHold = true;
});
addEventListener('mouseup', e => { if (e.button === 0) I.fire = false; if (e.button === 2) I.adsHold = false; });
addEventListener('mousemove', e => { if (document.pointerLockElement === cvs()) { I.lookX += e.movementX * 0.0022; I.lookY += e.movementY * 0.0022; } });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { for (const k in keys) keys[k] = false; releaseAll(); I.adsHold = false; });

export function pollKeys() {
  if (I.touch) return;
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  I.mx = s; I.my = f; const l = Math.hypot(I.mx, I.my); if (l > 1) { I.mx /= l; I.my /= l; }
  I.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
  I.ads = I.adsHold;
}
export function consume() { I.fireP = false; I.jumpP = I.reloadP = I.switchP = I.interactP = I.meleeP = I.pauseP = false; I.lookX = I.lookY = 0; I.gyroX = I.gyroY = 0; }

// ---------- Gyroskop ----------
// Die Lage des Handys im Raum steuert die Kamera: Handy drehen/neigen = in diese Richtung schauen.
// Aus alpha/beta/gamma wird die Blickrichtung der Handy-Rückseite berechnet; deren Änderung dreht die Kamera.
I.gyroX = 0; I.gyroY = 0; I.gyroLive = false; I.gyroState = 'aus';
let gyroOn = false, gLastYaw = null, gLastPitch = 0;
const _ge = new THREE.Euler(), _gq = new THREE.Quaternion(), _gq0 = new THREE.Quaternion(), _gq1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), _gz = new THREE.Vector3(0, 0, 1), _gf = new THREE.Vector3();
function onOrient(e) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  I.gyroLive = true; if (I.gyroState !== 'an') I.gyroState = 'an';
  const D = Math.PI / 180;
  const orient = (I.rotated ? 90 : (typeof window.orientation === 'number' ? window.orientation : (screen.orientation?.angle ?? 0))) * D;
  _ge.set(e.beta * D, e.alpha * D, -e.gamma * D, 'YXZ'); _gq.setFromEuler(_ge); _gq.multiply(_gq1); _gq.multiply(_gq0.setFromAxisAngle(_gz, -orient));
  _gf.set(0, 0, -1).applyQuaternion(_gq);
  const pitch = Math.asin(clamp(_gf.y, -1, 1)), yaw = Math.atan2(-_gf.x, -_gf.z);
  if (G.state !== 'play' || gLastYaw === null) { gLastYaw = yaw; gLastPitch = pitch; return; }
  let dy = yaw - gLastYaw; if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
  const dp = pitch - gLastPitch; gLastYaw = yaw; gLastPitch = pitch;
  if (Math.abs(_gf.y) > 0.96) dy = 0; // fast senkrecht: Seitwärtsdrehung ist dort ungenau
  if (Math.abs(dy) > 0.6 || Math.abs(dp) > 0.6) return; // Sprünge (z. B. beim Drehen des Bildschirms) ignorieren
  I.gyroX += dy; I.gyroY += dp; // +gyroX = nach links, +gyroY = nach oben
}
// Muss aus einem Tipp/Klick aufgerufen werden (iOS fragt dann nach Erlaubnis).
export async function enableGyro() {
  if (gyroOn) return I.gyroState;
  try {
    if (typeof DeviceOrientationEvent === 'undefined') { I.gyroState = 'fehlt'; return I.gyroState; }
    const ask = DeviceOrientationEvent.requestPermission || (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission);
    if (typeof ask === 'function') {
      const p = await ask.call(DeviceOrientationEvent.requestPermission ? DeviceOrientationEvent : DeviceMotionEvent);
      if (p !== 'granted') { I.gyroState = 'verweigert'; return I.gyroState; }
    }
    addEventListener('deviceorientation', onOrient); gyroOn = true; I.gyroState = 'wartet';
    setTimeout(() => { if (!I.gyroLive) I.gyroState = G.isMobile ? 'blockiert' : 'fehlt'; }, 1500);
  } catch (e) { I.gyroState = 'blockiert'; }
  return I.gyroState;
}
export const isSprint = () => I.touch ? (I.sprintLatch || I.joySprint) && I.my > 0.5 : I.sprint && I.my > 0.3;
