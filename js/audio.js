// Dead Ground – Audio: alle Klänge werden im Spiel selbst erzeugt (keine fremden Dateien). Raumklang (HRTF), Hall, Umgebung, Musik
import { G, clamp, rnd, pick } from './core.js';
import { W as WEATHER } from './weather.js';

const A = { ctx: null, master: null, sfx: null, music: null, amb: null, rev: null, buf: {}, voices: {}, ready: false, muted: false };
export const AU = A;
let SR = 44100;
const noise = () => Math.random() * 2 - 1;
function mk(dur, fn) { const n = Math.floor(dur * SR); const b = A.ctx.createBuffer(1, n, SR); const d = b.getChannelData(0); const st = {}; for (let i = 0; i < n; i++) d[i] = fn(i / SR, st, i); let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); if (m > 0) for (let i = 0; i < n; i++) d[i] /= m * 1.05; return b; }
const lp = (st, k, x, key = 'l') => (st[key] = (st[key] || 0) + (x - (st[key] || 0)) * k);
const env = (t, a, d) => t < a ? t / a : Math.exp(-(t - a) * d);
function gun(dur, cut0, cut1, dec, thumpF, thump, crack = 0.6) {
  return mk(dur, (t, st) => { const k = Math.exp(-t * 8); const cut = cut1 + (cut0 - cut1) * k; const n = lp(st, cut, noise()) * env(t, 0.001, dec); const th = Math.sin(2 * Math.PI * thumpF * t * (1 - t * 0.8)) * Math.exp(-t * 22) * thump; const cr = (t < 0.004 ? noise() * crack : 0); const tail = lp(st, 0.05, noise(), 't') * Math.exp(-t * 5) * 0.5; return n + th + cr + tail; });
}
function growl(dur, f0, f1, rough, form = [600, 1100], vib = 6) {
  return mk(dur, (t, st) => {
    const k = t / dur; const f = f0 + (f1 - f0) * k + Math.sin(t * vib * 6.28) * f0 * 0.06 + noise() * rough * 8;
    st.ph = (st.ph || 0) + f / SR; const saw = (st.ph % 1) * 2 - 1 + noise() * rough;
    const b1 = bp(st, 'a', saw, form[0], 6), b2 = bp(st, 'b', saw, form[1], 8);
    return (b1 + b2 * 0.6) * Math.sin(Math.PI * Math.min(1, k * 1.2)) * (0.7 + 0.3 * Math.sin(t * 13));
  });
}
function bp(st, key, x, f, q) { // einfacher Bandpass (State-Variable)
  const F = 2 * Math.sin(Math.PI * Math.min(f, SR / 6) / SR); const lowK = key + 'L', bandK = key + 'B';
  const low = (st[lowK] || 0) + F * (st[bandK] || 0); const high = x - low - (st[bandK] || 0) / q; const band = F * high + (st[bandK] || 0);
  st[lowK] = low; st[bandK] = band; return band;
}
const tone = (f, dur, dec = 4, type = 'sin') => mk(dur, t => { const p = 2 * Math.PI * f * t; const w = type === 'sq' ? Math.sign(Math.sin(p)) * 0.5 : type === 'tri' ? Math.asin(Math.sin(p)) : Math.sin(p) + Math.sin(p * 2) * 0.2; return w * env(t, 0.005, dec); });
const arp = (notes, step, dur, dec = 5, type = 'sin') => mk(dur, t => { let s = 0; notes.forEach((f, i) => { const tt = t - i * step; if (tt > 0) { const p = 2 * Math.PI * f * tt; s += (type === 'bell' ? Math.sin(p) + Math.sin(p * 2.76) * 0.3 + Math.sin(p * 5.4) * 0.1 : Math.sin(p) + Math.sin(p * 2) * 0.15) * Math.exp(-tt * dec); } }); return s; });
function clicks(times, dur, f = 3000, dec = 300) { return mk(dur, (t, st) => { let s = 0; for (const c of times) { const tt = t - c; if (tt > 0 && tt < 0.08) s += (noise() * 0.6 + Math.sin(2 * Math.PI * f * tt) * 0.8) * Math.exp(-tt * dec); } return lp(st, 0.6, s); }); }

function buildSounds() {
  const B = A.buf;
  B.pistol = gun(0.5, 0.5, 0.06, 30, 110, 1.0); B.revolver = gun(0.8, 0.45, 0.04, 18, 90, 1.3);
  B.smg = gun(0.32, 0.6, 0.08, 40, 140, 0.7); B.ar = gun(0.45, 0.55, 0.05, 28, 100, 1.0); B.lmg = gun(0.45, 0.5, 0.04, 26, 85, 1.2);
  B.shotgun = gun(0.9, 0.45, 0.03, 14, 70, 1.6, 0.9); B.sniper = gun(1.4, 0.6, 0.02, 10, 60, 1.6, 1);
  B.rocket = mk(1.0, (t, st) => { const f = 0.02 + t * 0.1; return lp(st, f, noise()) * env(t, 0.02, 3) + Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t * 15) * 0.8; });
  B.zapgun = mk(0.7, (t, st) => { st.p = (st.p || 0) + (300 + Math.sin(t * 90) * 200 + noise() * 400) / SR; const saw = (st.p % 1) * 2 - 1; const cr = Math.random() < 0.08 ? noise() : 0; return (saw * 0.6 + cr) * env(t, 0.005, 6); });
  B.raygun = mk(0.45, (t, st) => { const f = 2200 * Math.exp(-t * 9) + 180; st.p = (st.p || 0) + f / SR; const sq = Math.sign(Math.sin(2 * Math.PI * st.p)) * 0.35 + Math.sin(2 * Math.PI * st.p * 1.01) * 0.5; return (sq + lp(st, 0.2, noise()) * 0.25) * env(t, 0.003, 7); });
  B.frostgun = mk(0.6, (t, st) => { const h = noise() - lp(st, 0.25, noise()); const c = Math.sin(2 * Math.PI * (2600 + Math.sin(t * 60) * 300) * t) * 0.25 + Math.sin(2 * Math.PI * 3900 * t) * 0.12; st.p = (st.p || 0) + (900 * Math.exp(-t * 6) + 120) / SR; return (h * 0.55 + c + Math.sin(2 * Math.PI * st.p) * 0.4) * env(t, 0.004, 6); });
  B.freeze = mk(0.7, (t, st) => { let s = 0; if (Math.random() < 0.05 * Math.exp(-t * 4)) s = noise(); return (bp(st, 'f', noise(), 4200, 4) * 0.6 + s * 0.5 + Math.sin(2 * Math.PI * 3100 * t) * 0.15) * env(t, 0.003, 5); });
  B.steam = mk(0.9, (t, st) => bp(st, 's', noise(), 3200, 1.2) * env(t, 0.01, 3.5) * 1.1);
  B.charge = mk(0.75, (t, st) => { const f = 180 + t * t * 2400; st.p = (st.p || 0) + f / SR; return (Math.sin(2 * Math.PI * st.p) * 0.5 + Math.sign(Math.sin(2 * Math.PI * st.p * 0.5)) * 0.15) * (0.6 + 0.4 * Math.sin(t * 70)) * Math.min(1, t * 8) * (t > 0.65 ? Math.max(0, 1 - (t - 0.65) * 10) : 1) * 0.7; });
  B.cell_out = clicks([0, 0.07], 0.3, 700, 45);
  B.explosion = mk(2.4, (t, st) => lp(st, 0.03 + 0.15 * Math.exp(-t * 4), noise()) * env(t, 0.003, 2.2) * 1.4 + Math.sin(2 * Math.PI * 45 * t * (1 - t * 0.2)) * Math.exp(-t * 6));
  B.zap = mk(0.35, (t, st) => (Math.random() < 0.3 ? noise() : 0) * env(t, 0.002, 10) + bp(st, 'z', noise(), 3000, 3) * env(t, 0.002, 14));
  B.thunder = mk(4.5, (t, st) => { const rum = lp(st, 0.012, noise()) * (0.6 + 0.4 * Math.sin(t * 7 + Math.sin(t * 3) * 3)); const crack = t < 0.3 ? lp(st, 0.3, noise(), 'c') * Math.exp(-t * 12) : 0; return (rum * env(t, 0.15, 0.9) * 2 + crack); });
  B.reload_out = clicks([0, 0.06], 0.2, 2200, 120); B.reload_in = clicks([0, 0.09, 0.14], 0.3, 1800, 90); B.bolt = clicks([0, 0.18, 0.34, 0.45], 0.55, 1500, 70);
  B.pump = clicks([0, 0.16], 0.3, 900, 50); B.shell = clicks([0, 0.03], 0.12, 2600, 150); B.empty = clicks([0], 0.08, 4000, 300); B.switch = mk(0.35, (t, st) => lp(st, 0.1, noise()) * env(t, 0.05, 12) * 0.6 + (t > 0.2 && t < 0.24 ? noise() * Math.exp(-(t - 0.2) * 200) : 0));
  B.swing = mk(0.35, (t, st) => bp(st, 's', noise(), 600 + t * 4000, 2) * Math.sin(Math.PI * t / 0.35)); B.stab = mk(0.3, (t, st) => lp(st, 0.08, noise()) * env(t, 0.002, 20) + Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t * 30));
  B.ric = mk(0.35, t => Math.sin(2 * Math.PI * (3200 - t * 6000) * t) * env(t, 0.002, 10) * 0.6);
  B.step = mk(0.14, (t, st) => lp(st, 0.15, noise()) * env(t, 0.004, 40)); B.land = mk(0.25, (t, st) => lp(st, 0.06, noise()) * env(t, 0.004, 18) + Math.sin(2 * Math.PI * 60 * t) * Math.exp(-t * 25) * 0.5); B.jump = mk(0.2, (t, st) => lp(st, 0.2, noise()) * env(t, 0.02, 20) * 0.5);
  B.zgroan = [growl(1.4, 95, 70, 0.4), growl(1.2, 110, 85, 0.5, [500, 1300]), growl(1.6, 80, 60, 0.35, [450, 900], 4)];
  B.zrun = [growl(0.9, 180, 140, 0.6, [800, 1600], 9), growl(0.8, 200, 160, 0.7, [900, 1900], 11)];
  B.zattack = [growl(0.6, 150, 110, 0.7, [700, 1500], 12), growl(0.5, 170, 130, 0.8, [750, 1700], 14)];
  B.zscream = growl(1.0, 320, 220, 0.6, [1200, 2600], 10);
  B.zbite = mk(0.35, (t, st) => lp(st, 0.25, noise()) * env(t, 0.003, 14) + (Math.random() < 0.05 ? noise() : 0) * env(t, 0, 10));
  B.zhit = mk(0.18, (t, st) => lp(st, 0.12, noise()) * env(t, 0.002, 30) + Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 40) * 0.5);
  B.hitmetal = mk(0.3, t => (Math.sin(2 * Math.PI * 2200 * t) + Math.sin(2 * Math.PI * 3400 * t) * 0.5) * env(t, 0.001, 18));
  B.zdie = [growl(1.1, 120, 50, 0.6, [500, 1000], 5), growl(1.3, 100, 40, 0.5, [450, 900], 3)];
  B.headpop = mk(0.4, (t, st) => lp(st, 0.3, noise()) * env(t, 0.002, 12) + Math.sin(2 * Math.PI * 200 * t) * Math.exp(-t * 30));
  B.zrise = mk(1.2, (t, st) => lp(st, 0.04, noise()) * Math.sin(Math.PI * t / 1.2) * (0.6 + 0.4 * Math.sin(t * 30)));
  B.stomp = mk(0.4, (t, st) => Math.sin(2 * Math.PI * 50 * t) * Math.exp(-t * 12) + lp(st, 0.05, noise()) * env(t, 0.002, 15) * 0.5);
  B.swingz = mk(0.3, (t, st) => bp(st, 's', noise(), 400 + t * 2000, 2) * Math.sin(Math.PI * t / 0.3) * 0.6);
  B.bossroar = growl(2.6, 60, 42, 0.8, [300, 700], 3); B.bossdie = growl(3.2, 70, 25, 0.8, [250, 600], 2);
  B.slam = mk(2.0, (t, st) => Math.sin(2 * Math.PI * 38 * t * (1 - t * 0.15)) * Math.exp(-t * 3) * 1.4 + lp(st, 0.05, noise()) * env(t, 0.002, 3));
  B.spit = mk(0.5, (t, st) => bp(st, 'p', noise(), 900, 2) * env(t, 0.01, 8)); B.splat = mk(0.5, (t, st) => lp(st, 0.2, noise()) * env(t, 0.002, 10));
  B.charge = mk(1.0, (t, st) => { st.p = (st.p || 0) + (100 + t * 900) / SR; return Math.sin(st.p * 6.283) * t + (Math.random() < 0.05 * t ? noise() : 0); });
  B.teleport = mk(0.7, t => Math.sin(2 * Math.PI * (1500 - t * 2000) * t) * env(t, 0.01, 5) * (0.5 + noise() * 0.5));
  B.buy = arp([1318, 1760], 0.08, 0.6, 7, 'bell'); B.deny = tone(110, 0.35, 8, 'sq');
  B.perkjingle = arp([392, 494, 587, 784, 988], 0.11, 1.6, 4, 'bell'); B.drink = mk(0.8, (t, st) => { const g = Math.floor(t / 0.2); const tt = t - g * 0.2; return lp(st, 0.1, noise()) * Math.exp(-tt * 25) + Math.sin(2 * Math.PI * (300 - tt * 600) * tt) * Math.exp(-tt * 20) * 0.6; }); B.burp = growl(0.4, 90, 70, 0.3, [400, 800], 20);
  B.boxopen = mk(0.9, (t, st) => { st.p = (st.p || 0) + (200 + Math.sin(t * 40) * 80) / SR; return ((st.p % 1) - 0.5) * env(t, 0.05, 3) * 0.6; });
  B.boxmusic = arp([523, 659, 784, 659, 523, 659, 784, 1047, 988, 784, 659, 784, 587, 698, 880, 1175], 0.27, 4.8, 3, 'bell');
  B.tick = clicks([0], 0.06, 3500, 200); B.boxmove = arp([440, 415, 392, 370, 349], 0.3, 2.2, 2, 'bell');
  B.upgrade = mk(4.2, (t, st) => { st.p = (st.p || 0) + (60 + t * 90) / SR; return (Math.sin(st.p * 6.283) + ((st.p * 3) % 1 - 0.5) * 0.4) * Math.min(1, t * 2) * (t > 3.9 ? (4.2 - t) / 0.3 : 1) + (Math.random() < 0.01 ? noise() : 0); });
  B.upgradedone = arp([523, 784, 1047, 1568], 0.09, 1.4, 3, 'bell');
  B.generator = mk(2.2, (t, st) => { const rpm = t < 0.6 ? 6 + Math.sin(t * 30) * 3 : 22; st.p = (st.p || 0) + rpm / SR; return (Math.sin(st.p * 6.283) > 0.3 ? 1 : -0.3) * lp(st, 0.1, noise()) * 2 * Math.min(1, (2.2 - t) * 2); });
  B.power = mk(3, (t, st) => { st.p = (st.p || 0) + (40 + t * 40) / SR; return Math.sin(st.p * 6.283) * Math.min(1, t) * (t > 2.5 ? (3 - t) * 2 : 1) + (t < 0.05 ? noise() : 0); });
  B.door = mk(1.6, (t, st) => { st.p = (st.p || 0) + (70 + Math.sin(t * 9) * 25) / SR; return (((st.p % 1) - 0.5) + lp(st, 0.05, noise()) * 0.6) * env(t, 0.1, 1.5); });
  B.rubble = mk(1.4, (t, st) => { let s = lp(st, 0.1, noise()) * env(t, 0.01, 2.5); if (Math.random() < 0.002) st.hit = 1; st.hit = (st.hit || 0) * 0.995; return s + st.hit * noise(); });
  B.pup = arp([784, 988, 1175, 1568], 0.06, 1.0, 5, 'bell'); B.pupspawn = arp([1568, 1175], 0.08, 0.6, 6, 'bell');
  B.nuke = mk(3.5, (t, st) => lp(st, 0.02, noise()) * env(t, 0.01, 1.2) * 1.5 + Math.sin(2 * Math.PI * 35 * t) * Math.exp(-t * 2));
  B.shieldup = arp([660, 880, 1320], 0.07, 0.7, 6, 'bell'); B.shieldhit = mk(0.4, (t, st) => (bp(st, 'g', noise(), 4000, 4) + Math.sin(2 * Math.PI * 1800 * t) * 0.5) * env(t, 0.001, 12));
  B.hurt = mk(0.5, (t, st) => Math.sin(2 * Math.PI * 55 * t) * Math.exp(-t * 10) + lp(st, 0.1, noise()) * env(t, 0.002, 12) * 0.6);
  B.down = mk(2.0, t => Math.sin(2 * Math.PI * (80 - t * 30) * t) * Math.exp(-t * 2));
  B.revive = arp([262, 330, 392, 523], 0.15, 1.6, 2.5); B.roundstart = mk(3.5, t => { const f = 98; return (Math.sin(2 * Math.PI * f * t) + Math.sin(2 * Math.PI * f * 2.01 * t) * 0.5 + Math.sin(2 * Math.PI * f * 3.03 * t) * 0.25) * env(t, 0.02, 1.2); });
  B.bossround = mk(5, t => { const f = 65; return (Math.sin(2 * Math.PI * f * t) + Math.sin(2 * Math.PI * f * 1.5 * t) * 0.6 + Math.sin(2 * Math.PI * f * 2.37 * t) * 0.4) * env(t, 0.01, 0.8) + (Math.floor(t / 0.5) < 6 ? Math.sin(2 * Math.PI * 50 * (t % 0.5)) * Math.exp(-(t % 0.5) * 12) : 0); });
  B.roundend = arp([196, 147], 0.5, 3.0, 1.2, 'bell'); B.levelup = arp([523, 659, 784, 1047, 1319], 0.08, 1.4, 4, 'bell'); B.achieve = arp([880, 1109, 1319], 0.1, 1.2, 4, 'bell');
  B.hitmarker = clicks([0], 0.05, 5000, 400); B.bossdown = arp([196, 247, 294, 392, 494, 587], 0.12, 2.5, 2, 'bell');
  // Umgebungs-Schleifen
  B.wind = mk(6, (t, st, i) => { const g = 0.6 + 0.4 * Math.sin(t / 6 * Math.PI * 2 * 2) * Math.sin(t / 6 * Math.PI * 2); return lp(st, 0.008 + 0.01 * g, noise()) * g; });
  B.rain = mk(4, (t, st) => { const n = noise(); const h = n - lp(st, 0.2, n); return h * 0.6 + (Math.random() < 0.002 ? noise() : 0); });
  B.hum = mk(2, t => Math.sin(2 * Math.PI * 50 * t) * 0.6 + Math.sin(2 * Math.PI * 100 * t) * 0.3 + Math.sin(2 * Math.PI * 150 * t) * 0.15);
  B.fire = mk(3, (t, st) => lp(st, 0.05, noise()) * 0.5 + (Math.random() < 0.004 ? noise() : 0));
}
function makeReverb() {
  const len = SR * 2.6; const b = A.ctx.createBuffer(2, len, SR);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = noise() * Math.pow(1 - i / len, 2.6) * (i < SR * 0.02 ? i / (SR * 0.02) : 1); }
  const cv = A.ctx.createConvolver(); cv.buffer = b; return cv;
}

export function initAudio() {
  G.sfx = sfx; G.music = music;
  const unlock = () => { start(); };
  addEventListener('pointerdown', unlock, { once: false, capture: true }); addEventListener('touchend', unlock, { capture: true }); addEventListener('keydown', unlock, { capture: true });
  // Stummschalten bei Verlassen (kein Nachklingen)
  const sleep = (on) => { if (!A.ctx) return; A.muted = on; if (on) { try { A.master.gain.cancelScheduledValues(0); A.master.gain.setValueAtTime(0, A.ctx.currentTime); } catch (e) { } A.ctx.suspend().catch(() => { }); } else if (!document.hidden) { A.ctx.resume().then(() => { applyVol(0.3); }).catch(() => { }); } };
  document.addEventListener('visibilitychange', () => sleep(document.hidden));
  addEventListener('blur', () => sleep(true)); addEventListener('focus', () => sleep(false)); addEventListener('pagehide', () => sleep(true));
  addEventListener('pageshow', () => sleep(false));
  A.sleep = sleep;
}
function start() {
  if (A.ctx) { if (A.ctx.state !== 'running' && !document.hidden) { A.ctx.resume().catch(() => { }); applyVol(0.2); } return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  A.ctx = new C({ latencyHint: 'interactive' }); SR = A.ctx.sampleRate;
  A.master = A.ctx.createGain(); A.master.gain.value = 0;
  const comp = A.ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
  A.master.connect(comp); comp.connect(A.ctx.destination);
  A.sfx = A.ctx.createGain(); A.music = A.ctx.createGain(); A.amb = A.ctx.createGain();
  A.sfx.connect(A.master); A.music.connect(A.master); A.amb.connect(A.master);
  A.rev = makeReverb(); A.revGain = A.ctx.createGain(); A.revGain.gain.value = 0.25; A.rev.connect(A.revGain); A.revGain.connect(A.master);
  A.revSend = A.ctx.createGain(); A.revSend.gain.value = 1; A.revSend.connect(A.rev);
  buildSounds();
  // Umgebung
  A.loops = {};
  for (const k of ['wind', 'rain', 'fire']) { const s = A.ctx.createBufferSource(); s.buffer = A.buf[k]; s.loop = true; const g = A.ctx.createGain(); g.gain.value = 0; const f = A.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = k === 'rain' ? 6000 : 1200; s.connect(f); f.connect(g); g.connect(A.amb); s.start(); A.loops[k] = { s, g, f }; }
  // Maschinensummen (positioniert)
  const hs = A.ctx.createBufferSource(); hs.buffer = A.buf.hum; hs.loop = true; const hp = mkPanner(); hp.refDistance = 4; const hg = A.ctx.createGain(); hg.gain.value = 0.25; hs.connect(hg); hg.connect(hp); hp.connect(A.amb); hs.start(); A.humP = hp;
  A.ready = true; applyVol(0.5);
  startMusic();
  A.ctx.resume().catch(() => { });
}
function applyVol(ramp = 0.1) {
  if (!A.ctx) return; const s = G.settings; const t = A.ctx.currentTime;
  A.master.gain.cancelScheduledValues(t); A.master.gain.setValueAtTime(A.master.gain.value, t); A.master.gain.linearRampToValueAtTime(A.muted ? 0 : s.master, t + ramp);
  A.sfx.gain.value = s.sfxVol; A.music.gain.value = s.musicVol * 0.3; A.amb.gain.value = s.sfxVol * 0.8;
}
export const setVolumes = () => applyVol(0.05);
function mkPanner() { const p = A.ctx.createPanner(); p.panningModel = G.settings.quality === 'niedrig' ? 'equalpower' : 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2.5; p.maxDistance = 80; p.rolloffFactor = 1.2; return p; }
const LIMIT = { zgroan: 4, zrun: 3, zattack: 4, zhit: 5, zdie: 4, step: 2, tick: 2, ric: 3, stomp: 3 };
function sfx(name, pos, vol = 1, alt) {
  if (!A.ready || A.muted) return;
  let b = A.buf[name]; if (!b) return; if (Array.isArray(b)) b = pick(b);
  const lim = LIMIT[name] || 8; const v = A.voices[name] || (A.voices[name] = []);
  for (let i = v.length - 1; i >= 0; i--) if (v[i].end < A.ctx.currentTime) v.splice(i, 1);
  if (v.length >= lim) return;
  const s = A.ctx.createBufferSource(); s.buffer = b;
  s.playbackRate.value = (alt ? 0.85 : 1) * (name.startsWith('z') || name === 'step' || name === 'zhit' ? rnd(0.85, 1.15) : rnd(0.96, 1.04));
  const g = A.ctx.createGain(); g.gain.value = vol;
  let out = g;
  if (pos) { const p = mkPanner(); if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y + 1; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y + 1, pos.z); g.connect(p); out = p; }
  s.connect(g); out.connect(A.sfx);
  const wet = A.ctx.createGain(); wet.gain.value = (WEATHER.indoorK > 0.5 ? 0.6 : 0.25) * (['pistol', 'smg', 'ar', 'lmg', 'shotgun', 'sniper', 'revolver', 'explosion', 'rocket', 'bossroar', 'slam', 'thunder'].includes(name) ? 1 : 0.4); out.connect(wet); wet.connect(A.revSend);
  s.start(); v.push({ end: A.ctx.currentTime + b.duration / s.playbackRate.value });
}

// ---------- Musik (prozedural) ----------
const M = { mode: 'menu', next: 0, step: 0, drone: null };
function startMusic() {
  const c = A.ctx;
  // Dröhnen: zwei verstimmte Sägezähne durch Tiefpass
  const g = c.createGain(); g.gain.value = 0; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 4;
  const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator(); o1.type = o2.type = 'sawtooth'; o3.type = 'sine';
  o1.frequency.value = 55; o2.frequency.value = 55.4; o3.frequency.value = 27.5;
  const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 250; lfo.connect(lg); lg.connect(f.frequency);
  o1.connect(f); o2.connect(f); o3.connect(g); f.connect(g); g.connect(A.music); [o1, o2, o3, lfo].forEach(o => o.start());
  M.drone = { g, f, o1, o2, o3 }; M.next = c.currentTime + 0.5;
  music(G.state === 'play' ? 'play' : 'menu');
}
function music(mode) {
  M.mode = mode; if (!A.ready) return; const c = A.ctx, t = c.currentTime;
  const lvl = { menu: 0.35, play: 0.22, boss: 0.4, over: 0.3, stop: 0, intro: 0.3 }[mode] ?? 0.2;
  M.drone.g.gain.cancelScheduledValues(t); M.drone.g.gain.setValueAtTime(M.drone.g.gain.value, t); M.drone.g.gain.linearRampToValueAtTime(lvl, t + 2);
  const base = mode === 'boss' ? 49 : mode === 'over' ? 41.2 : 55; M.drone.o1.frequency.setTargetAtTime(base, t, 0.5); M.drone.o2.frequency.setTargetAtTime(base * 1.007, t, 0.5); M.drone.o3.frequency.setTargetAtTime(base / 2, t, 0.5);
}
const SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15];
function note(f, t, dur, vol, type = 'sine', dest = A.music) { const c = A.ctx; const o = c.createOscillator(); o.type = type; o.frequency.value = f; const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05); const w = c.createGain(); w.gain.value = 0.5; g.connect(w); w.connect(A.revSend); }
function drum(t, f, vol, dec = 8) { const c = A.ctx; const o = c.createOscillator(); o.frequency.setValueAtTime(f * 2, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08); const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1 / dec * 4); o.connect(g); g.connect(A.music); o.start(t); o.stop(t + 1); }
function tickMusic() {
  const c = A.ctx; if (!M.drone) return;
  while (M.next < c.currentTime + 0.3) {
    const t = M.next; const m = M.mode; M.step++;
    if (m === 'menu' || m === 'intro') { if (Math.random() < 0.55) note(220 * Math.pow(2, pick(SCALE) / 12) * (Math.random() < 0.3 ? 0.5 : 1), t, 3, 0.09, 'triangle'); if (M.step % 8 === 0) drum(t, 40, 0.5, 3); M.next += 0.9; }
    else if (m === 'play') { if (M.step % 4 === 0) drum(t, 45, 0.35, 5); if (M.step % 16 === 8) note(110 * Math.pow(2, pick([0, 3, 7]) / 12), t, 4, 0.05, 'sawtooth'); if (Math.random() < 0.12) note(440 * Math.pow(2, pick(SCALE) / 12), t, 2.5, 0.035, 'sine'); M.next += 0.42; }
    else if (m === 'boss') { drum(t, M.step % 2 ? 55 : 42, M.step % 4 === 0 ? 0.7 : 0.4, 6); if (M.step % 2 === 0) note(55 * Math.pow(2, [0, 0, 3, 1, 0, 0, 6, 5][(M.step / 2) % 8 | 0] / 12), t, 0.35, 0.12, 'sawtooth'); if (M.step % 16 === 0) note(110 * 1.5, t, 3, 0.06, 'square'); M.next += 0.21; }
    else if (m === 'over') { if (M.step % 6 === 0) note(110 * Math.pow(2, pick([0, 3, 7]) / 12), t, 5, 0.07, 'triangle'); M.next += 0.8; }
    else M.next += 0.5;
  }
}

// ---------- Je Bild ----------
let artT = 10;
export function updateAudio(dt) {
  if (!A.ready || A.muted) return;
  const c = A.ctx; const L = c.listener; const cam = G.camera; if (!cam) return;
  const p = cam.position; const f = cam.getWorldDirection(new cam.position.constructor());
  if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
  else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  const ind = WEATHER.indoorK || 0, t = c.currentTime;
  const play = G.state !== 'load';
  A.loops.wind.g.gain.setTargetAtTime(play ? (0.18 + WEATHER.storm * 0.2) * (1 - ind * 0.7) : 0, t, 0.5);
  A.loops.rain.g.gain.setTargetAtTime(play ? WEATHER.rain * 0.22 * (1 - ind * 0.6) : 0, t, 0.5); A.loops.rain.f.frequency.setTargetAtTime(ind > 0.5 ? 1200 : 6000, t, 0.3);
  A.loops.fire.g.gain.setTargetAtTime(play ? 0.05 : 0, t, 0.5);
  if (A.humP && G.machinePos) { const m = G.machinePos; if (A.humP.positionX) { A.humP.positionX.value = m.x; A.humP.positionY.value = m.y; A.humP.positionZ.value = m.z; } }
  // ferne Artillerie
  artT -= dt; if (artT <= 0 && play) { artT = rnd(14, 35); const a = rnd(6.28); sfx('explosion', { x: p.x + Math.cos(a) * 70, y: 0, z: p.z + Math.sin(a) * 70 }, 0.5); }
  tickMusic();
}
