'use strict';
/* =====================================================================
   SNAKE PHOBIA — Minimal Single-Mode Survival Engine
   ===================================================================== */

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC_MAP[c]);

const BEST_KEY = 'sp_simple_best';
const SOUND_KEY = 'sp_simple_sound';

let personalBest = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
let soundOn = localStorage.getItem(SOUND_KEY) !== '0';

// ---------- audio ----------
let AC = null, noiseBuf = null;
function initAudio() {
  if (!soundOn) return;
  try {
    if (!AC) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      AC = new C();
      const sr = AC.sampleRate;
      noiseBuf = AC.createBuffer(1, sr * 0.5, sr);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (AC.state === 'suspended') AC.resume();
  } catch (e) {}
}
function tone(f, d, type, vol, slide, delay) {
  if (!soundOn || !AC) return;
  try {
    const t0 = AC.currentTime + (delay || 0);
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + d);
    g.gain.setValueAtTime(vol || 0.05, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(AC.destination);
    o.start(t0); o.stop(t0 + d + 0.03);
  } catch (e) {}
}
function noise(dur, vol, freq, q, type) {
  if (!soundOn || !AC || !noiseBuf) return;
  try {
    const t0 = AC.currentTime;
    const src = AC.createBufferSource(); src.buffer = noiseBuf;
    const flt = AC.createBiquadFilter(); flt.type = type || 'bandpass';
    flt.frequency.setValueAtTime(freq || 3200, t0); flt.Q.setValueAtTime(q || 2.5, t0);
    const g = AC.createGain(); g.gain.setValueAtTime(vol || 0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + (dur || 0.18));
    src.connect(flt); flt.connect(g); g.connect(AC.destination);
    src.start(t0); src.stop(t0 + (dur || 0.18));
  } catch (e) {}
}
function sfx(name, arg) {
  if (!soundOn || !AC) return;
  switch (name) {
    case 'click':    tone(700, 0.04, 'triangle', 0.04); break;
    case 'hiss':     noise(0.16, 0.06); break;
    case 'spit':     noise(0.22, 0.12); tone(600, 0.12, 'sawtooth', 0.05, 180); break;
    case 'croak':    tone(140, 0.09, 'sawtooth', 0.06, 220); tone(130, 0.11, 'sawtooth', 0.05, 95, 0.1); break;
    case 'squeak':   tone(1400, 0.06, 'sine', 0.05, 2100); break;
    case 'eat':      tone(320 + (arg || 1) * 65, 0.1, 'triangle', 0.09, 780 + (arg || 1) * 90); noise(0.05, 0.04, 900, 1); break;
    case 'gold':     tone(660, 0.08, 'triangle', 0.09); tone(880, 0.08, 'triangle', 0.09, null, 0.08); tone(1320, 0.14, 'triangle', 0.09, null, 0.16); break;
    case 'power':    tone(500, 0.08, 'sine', 0.06); tone(750, 0.12, 'sine', 0.06, null, 0.08); break;
    case 'brave':    tone(180, 0.55, 'sawtooth', 0.08, 880); tone(90, 0.6, 'square', 0.04, 440); break;
    case 'shield':   tone(320, 0.18, 'square', 0.07, 70); break;
    case 'level':    tone(520, 0.09, 'triangle', 0.08); tone(660, 0.09, 'triangle', 0.08, null, 0.09); tone(880, 0.16, 'triangle', 0.08, null, 0.18); break;
    case 'gulp':     tone(280, 0.14, 'sawtooth', 0.09, 110); break;
    case 'beat':     tone(65, 0.09, 'sine', 0.12, 40); tone(58, 0.11, 'sine', 0.09, 35, 0.12); break;
    case 'eagle':    tone(1800, 0.28, 'sawtooth', 0.07, 750); tone(2400, 0.2, 'sine', 0.04, 1200, 0.05); break;
    case 'strike':   noise(0.28, 0.16); tone(120, 0.25, 'sawtooth', 0.14, 42); break;
    case 'mongoose': noise(0.35, 0.12, 420, 6); tone(95, 0.4, 'sawtooth', 0.07, 70); break;
    case 'stun':     tone(900, 0.1, 'square', 0.05, 300); tone(600, 0.12, 'square', 0.04, 200, 0.08); break;
    case 'die':      tone(300, 0.55, 'sawtooth', 0.11, 50); noise(0.5, 0.08, 600, 1, 'lowpass'); break;
  }
}

// ---------- procedural tension music ----------
const Music = {
  n: null,
  start() {
    if (!AC || !soundOn || this.n) return;
    try {
      const now = AC.currentTime;
      const master = AC.createGain(); master.gain.setValueAtTime(0, now); master.connect(AC.destination);
      const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 4;
      const droneG = AC.createGain(); droneG.gain.value = 0.045;
      const o1 = AC.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
      const o2 = AC.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55.35;
      o1.connect(lp); o2.connect(lp); lp.connect(droneG); droneG.connect(master);
      const lfo = AC.createOscillator(); lfo.frequency.value = 0.08; const lfoG = AC.createGain(); lfoG.gain.value = 180;
      lfo.connect(lfoG); lfoG.connect(lp.frequency);
      const pO = AC.createOscillator(); pO.type = 'square'; pO.frequency.value = 110;
      const pLp = AC.createBiquadFilter(); pLp.type = 'lowpass'; pLp.frequency.value = 600;
      const pulse = AC.createGain(); pulse.gain.value = 0.5;
      const pl = AC.createOscillator(); pl.type = 'square'; pl.frequency.value = 3.2; const plG = AC.createGain(); plG.gain.value = 0.5;
      pl.connect(plG); plG.connect(pulse.gain);
      const tension = AC.createGain(); tension.gain.value = 0;
      pO.connect(pLp); pLp.connect(pulse); pulse.connect(tension); tension.connect(master);
      const bO = AC.createOscillator(); bO.type = 'triangle'; bO.frequency.value = 440;
      const bl = AC.createOscillator(); bl.frequency.value = 6; const blG = AC.createGain(); blG.gain.value = 14;
      bl.connect(blG); blG.connect(bO.frequency);
      const braveG = AC.createGain(); braveG.gain.value = 0;
      bO.connect(braveG); braveG.connect(master);
      [o1, o2, lfo, pO, pl, bO, bl].forEach(o => o.start(now));
      master.gain.setTargetAtTime(0.85, now, 1.2);
      this.n = { master, o1, o2, tension, braveG, oscs: [o1, o2, lfo, pO, pl, bO, bl], pO };
    } catch (e) { this.n = null; }
  },
  update(danger, brave, biome) {
    const n = this.n; if (!n || !AC) return;
    const now = AC.currentTime;
    n.tension.gain.setTargetAtTime(clamp(danger, 0, 1) * 0.04, now, 0.3);
    n.braveG.gain.setTargetAtTime(brave ? 0.016 : 0, now, 0.2);
    const f = biome === 'abyss' ? 36.7 : biome === 'cave' ? 41.2 : biome === 'desert' ? 49 : 55;
    n.o1.frequency.setTargetAtTime(f, now, 0.8); n.o2.frequency.setTargetAtTime(f * 1.0064, now, 0.8);
    n.pO.frequency.setTargetAtTime(f * 2, now, 0.8);
  },
  stop() {
    const n = this.n; if (!n || !AC) return;
    this.n = null;
    try {
      const now = AC.currentTime;
      n.master.gain.cancelScheduledValues(now);
      n.master.gain.setTargetAtTime(0, now, 0.3);
      n.oscs.forEach(o => { try { o.stop(now + 1.8); } catch (e) {} });
      setTimeout(() => { try { n.master.disconnect(); } catch (e) {} }, 2000);
    } catch (e) {}
  }
};

// ---------- game constants ----------
const BASE = 14;
let COLS = 16, ROWS = 12;
const DIRS = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];
const DIRMAP = { UP: DIRS[0], DOWN: DIRS[1], LEFT: DIRS[2], RIGHT: DIRS[3] };
// Snake evolves on levels 2, 4, 5, 7, 9, 10, 11... (every level-up that is not a world change)
const SKINS = [
  { name: 'Green Tree Viper', base: '#4f9b3d', belly: '#a8d982', dark: '#1d4a1b', outline: '#0b1f0e', eye: '#e7c93a', pattern: 'diamond', hood: false },
  { name: 'Golden Python',    base: '#c99a1e', belly: '#f2dc8a', dark: '#5a3d08', outline: '#241702', eye: '#fff3c4', pattern: 'blotch',  hood: false },
  { name: 'Copperhead',       base: '#b0683a', belly: '#e8b48c', dark: '#5a2a12', outline: '#200d04', eye: '#f2c14e', pattern: 'band',    hood: false },
  { name: 'Blue Krait',       base: '#2f5f9e', belly: '#c9d8ee', dark: '#0d1d36', outline: '#050b16', eye: '#e8f0ff', pattern: 'band',    hood: false },
  { name: 'King Cobra',       base: '#6d7b3a', belly: '#d8d49a', dark: '#2c3212', outline: '#11140a', eye: '#f5c542', pattern: 'band',    hood: true  },
  { name: 'Coral Snake',      base: '#c9302c', belly: '#f0a07a', dark: '#141414', outline: '#1a0606', eye: '#f2f2f2', pattern: 'coral',   hood: false },
  { name: 'Black Mamba',      base: '#3c4048', belly: '#9aa0a8', dark: '#16181c', outline: '#06070a', eye: '#ff3d5a', pattern: 'diamond', hood: true  },
  { name: 'Albino Python',    base: '#e8dcc0', belly: '#fff8ea', dark: '#d4a74a', outline: '#6b5530', eye: '#ff5a6e', pattern: 'blotch',  hood: false }
];
const BG_LEVELS = [3, 6, 8];   // world changes on these levels
const BIOME_META = {
  jungle: { label: '🌴 Emerald Jungle', bg: '#091912' },
  desert: { label: '🏜️ Golden Desert', bg: '#24190e' },
  cave:   { label: '🕳️ Dark Cavern',   bg: '#060810' },
  abyss:  { label: '🔥 Crimson Abyss', bg: '#18080e' }
};

let G = null, state = 'ready', hudCache = {};
let cv, ctx, cell = 20, dpr = 1, cssW = 360, cssH = 360;

function getBiome(lv) { return lv >= 8 ? 'abyss' : lv >= 6 ? 'cave' : lv >= 3 ? 'desert' : 'jungle'; }
function skinIndex(lv) { let n = 0; for (let L = 2; L <= lv; L++) if (!BG_LEVELS.includes(L)) n++; return n % SKINS.length; }
function currentSkin() { return SKINS[skinIndex(G ? G.level : 1)]; }

function newGame() {
  layoutGrid();
  const grass = [];
  for (let i = 0; i < 30; i++) grass.push({ x: rand(0, COLS), y: rand(0, ROWS), s: rand(0.45, 1.0), a: rand(0, 6.28) });
  const midY = Math.floor(ROWS / 2);
  G = {
    snake: [{ x: 5, y: midY }, { x: 4, y: midY }, { x: 3, y: midY }],
    prev: null, dir: { x: 1, y: 0 }, queue: [],
    score: 0, level: 1, biome: getBiome(1), eaten: 0, combo: 1, lastEat: -99999,
    time: 0, acc: 0, ui: 0, tickCount: 0, lastShadowTick: 0, lastBeat: 0,
    rocks: [], shadows: [], pending: [], lumps: [], venoms: [], grass,
    food: null, mouse: null, bug: null, gold: null, power: null, eagle: null, mongoose: null,
    nextGold: rand(11000, 17000), nextPower: rand(8000, 13000),
    nextMouse: rand(6000, 10000), nextBug: rand(9000, 15000),
    nextEagle: rand(13000, 19000), nextMongoose: rand(6000, 12000),
    courage: 0, braveUntil: 0, shieldUntil: 0, slowUntil: 0, doubleUntil: 0,
    venomCdUntil: 0, boosting: false,
    shake: 0, particles: [], floaters: [], banner: null, deathAt: 0, flash: 0,
    newBest: false
  };
  G.prev = G.snake.map(s => ({ x: s.x, y: s.y }));
  spawnFood();
  state = 'ready';
  hudCache = {};
  Music.stop();
  $('#overOverlay').hidden = true;
  $('#pauseOverlay').hidden = true;
  $('#btnPause').textContent = '⏸';
  $('#btnStart').hidden = false;
}

function occupiedSet() {
  const o = new Set(), g = G;
  g.snake.forEach(s => o.add(s.x + ',' + s.y));
  g.rocks.forEach(s => o.add(s.x + ',' + s.y));
  g.shadows.forEach(s => o.add(s.x + ',' + s.y));
  [g.food, g.mouse, g.bug, g.gold, g.power, g.mongoose].forEach(i => { if (i) o.add(i.x + ',' + i.y); });
  return o;
}
function pickFree(minDist) {
  const occ = occupiedSet(), h = G.snake[0], out = [];
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
    if (occ.has(x + ',' + y)) continue;
    if (Math.abs(x - h.x) + Math.abs(y - h.y) < (minDist || 0)) continue;
    out.push({ x, y });
  }
  return out.length ? out[(Math.random() * out.length) | 0] : null;
}
function makePrey(x, y, kind) {
  return {
    x, y, px: x, py: y, hopT: -9999, kind, born: G.time,
    face: Math.floor(Math.random() * 4) * Math.PI / 2,
    nextHop: G.tickCount + (kind === 'mouse' ? 1 : 2) + Math.floor(Math.random() * 2)
  };
}
function spawnFood() { const c = pickFree(2); G.food = c ? makePrey(c.x, c.y, 'frog') : null; }

function hopPrey(f) {
  const g = G, h = g.snake[0], occ = occupiedSet(), opts = [];
  for (let i = 0; i < 4; i++) {
    const nx = f.x + DIRS[i].x, ny = f.y + DIRS[i].y;
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || occ.has(nx + ',' + ny)) continue;
    opts.push({ x: nx, y: ny, d: DIRS[i] });
  }
  if (!opts.length) return;
  const dist = Math.abs(f.x - h.x) + Math.abs(f.y - h.y);
  let pick;
  if (dist <= 5 && Math.random() < 0.75) {
    pick = opts.slice().sort((a, b) => (Math.abs(b.x - h.x) + Math.abs(b.y - h.y)) - (Math.abs(a.x - h.x) + Math.abs(a.y - h.y)))[0];
    if (f.kind === 'frog' && Math.random() < 0.35) sfx('croak');
    if (f.kind === 'mouse' && Math.random() < 0.4) sfx('squeak');
  } else pick = opts[(Math.random() * opts.length) | 0];
  f.px = f.x; f.py = f.y; f.x = pick.x; f.y = pick.y; f.hopT = g.ui; f.face = Math.atan2(pick.d.y, pick.d.x);
}
function moveAllPrey() {
  const g = G;
  [g.food, g.gold, g.mouse, g.bug].forEach(f => {
    if (f && g.tickCount >= f.nextHop) {
      hopPrey(f);
      f.nextHop = g.tickCount + (f.kind === 'mouse' ? 1 : f.kind === 'gold' ? 2 : 3) + Math.floor(Math.random() * 2);
    }
  });
}

function reachableAll() {
  const g = G, rocks = new Set(g.rocks.map(r => r.x + ',' + r.y));
  const h = g.snake[0], seen = new Set([h.x + ',' + h.y]), st = [h];
  while (st.length) {
    const c = st.pop();
    for (let i = 0; i < 4; i++) {
      const nx = c.x + DIRS[i].x, ny = c.y + DIRS[i].y;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const k = nx + ',' + ny;
      if (rocks.has(k) || seen.has(k)) continue;
      seen.add(k); st.push({ x: nx, y: ny });
    }
  }
  return seen.size === COLS * ROWS - rocks.size;
}
function addRocks(n) {
  for (let i = 0; i < n; i++) {
    for (let tries = 0; tries < 30; tries++) {
      const c = pickFree(5); if (!c) break;
      G.rocks.push({ x: c.x, y: c.y, born: G.ui });
      if (reachableAll()) break;
      G.rocks.pop();
    }
  }
}
function spawnShadow() { const c = pickFree(7); if (c) G.shadows.push({ x: c.x, y: c.y, px: c.x, py: c.y, dx: 0, dy: 0, born: G.ui }); }
function rockCap() { return Math.round(COLS * ROWS / 12); }
function wantedShadows() { const L = G.level; return L >= 10 ? 5 : L >= 8 ? 4 : L >= 6 ? 3 : L >= 4 ? 2 : 1; }
// Levels 1-3 are gentle; speed ramps up from level 4
function baseTick() { const L = G.level; return L <= 3 ? 172 - (L - 1) * 8 : Math.max(56, 150 - (L - 4) * 9); }
function isSlow() { return G.time < G.slowUntil; }
function tickMs() { return baseTick() * (isSlow() ? 1.65 : 1) * (G.boosting ? 0.55 : 1); }
function isBrave() { return G.time < G.braveUntil; }
function hasShield() { return G.time < G.shieldUntil; }

function addScore(p, gx, gy, color) {
  const pts = Math.max(0, Math.min(500, Math.floor(Number(p) || 0)));
  G.score += pts;
  floater(gx, gy, '+' + pts, color || '#fff');
  if (G.score > personalBest) {
    if (personalBest > 0) G.newBest = true;
    personalBest = G.score;
    localStorage.setItem(BEST_KEY, String(personalBest));
  }
}
function floater(gx, gy, text, color) { G.floaters.push({ x: gx + 0.5, y: gy + 0.3, text, color, life: 900, max: 900 }); }
function burst(gx, gy, color, n) {
  for (let i = 0; i < (n || 14); i++) {
    const a = Math.random() * Math.PI * 2, s = rand(0.003, 0.012);
    G.particles.push({ x: gx + 0.5, y: gy + 0.5, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(400, 800), max: 800, color, size: rand(0.06, 0.14) });
  }
}
function shake(v) { G.shake = Math.max(G.shake, v); }
function banner(text, color) { G.banner = { text, color: color || '#3dffa0', born: G.ui, dur: 1600 }; }
function burstSnake() { const h = G.snake[0]; burst(h.x, h.y, currentSkin().base, 24); burst(h.x, h.y, '#ffffff', 10); G.flash = Math.max(G.flash, 0.16); }
function addCourage(v) {
  if (isBrave()) return;
  G.courage = Math.min(100, G.courage + v);
  if (G.courage >= 100) startBrave();
}
function startBrave() {
  G.braveUntil = G.time + 7500; G.courage = 100;
  banner('BRAVE!', '#ffcf3d'); sfx('brave'); shake(6); G.flash = 0.35;
}

function fireVenom() {
  if (!G || state !== 'playing' || G.time < G.venomCdUntil) return;
  G.venomCdUntil = G.time + 3200;
  const h = G.snake[0];
  G.venoms.push({ x: h.x + 0.5, y: h.y + 0.5, vx: G.dir.x * 0.024, vy: G.dir.y * 0.024, life: 900 });
  sfx('spit');
}
function updateVenoms(dt) {
  const g = G;
  for (let i = g.venoms.length - 1; i >= 0; i--) {
    const v = g.venoms[i]; v.x += v.vx * dt; v.y += v.vy * dt; v.life -= dt;
    const gx = Math.floor(v.x), gy = Math.floor(v.y);
    if (gx < 0 || gy < 0 || gx >= COLS || gy >= ROWS || v.life <= 0) { g.venoms.splice(i, 1); continue; }
    const ri = g.rocks.findIndex(r => r.x === gx && r.y === gy);
    if (ri >= 0) { burst(gx, gy, '#3dffa0', 18); g.rocks.splice(ri, 1); addScore(5, gx, gy, '#3dffa0'); sfx('gulp'); shake(4); g.venoms.splice(i, 1); continue; }
    const si = g.shadows.findIndex(s => s.x === gx && s.y === gy);
    if (si >= 0) { killShadow(si, true); g.venoms.splice(i, 1); continue; }
    const mg = g.mongoose;
    if (mg && !mg.dead && mg.x === gx && mg.y === gy) {
      mg.stunUntil = g.time + 3000; floater(gx, gy, 'STUNNED!', '#7cf0ff'); burst(gx, gy, '#7cf0ff', 16);
      sfx('stun'); g.venoms.splice(i, 1); continue;
    }
  }
}

function eatPrey(item, basePts, courageGain, col) {
  const g = G, within = (g.time - g.lastEat) < 4200;
  g.combo = within ? Math.min(g.combo + 1, 5) : 1; g.lastEat = g.time;
  const mult = g.combo * (g.time < g.doubleUntil ? 2 : 1);
  addScore(basePts * mult, item.x, item.y, col);
  g.eaten++; addCourage(courageGain); burst(item.x, item.y, col, 16);
  g.lumps.push({ idx: 0 }); sfx(basePts >= 50 ? 'gold' : 'eat', g.combo);
  checkLevel();
}
function takePower() {
  const g = G, p = g.power;
  if (p.type === 'shield') g.shieldUntil = g.time + 14000;
  if (p.type === 'slow') g.slowUntil = g.time + 6500;
  if (p.type === 'double') g.doubleUntil = g.time + 10000;
  const col = p.type === 'shield' ? '#4db8ff' : p.type === 'slow' ? '#7cf0ff' : '#ff8ad8';
  const label = p.type === 'shield' ? 'Shield' : p.type === 'slow' ? 'Slow-mo' : 'Double x2';
  floater(p.x, p.y, label, col); burst(p.x, p.y, col, 18);
  sfx('power'); g.power = null;
}
function killShadow(i, eaten) {
  const s = G.shadows[i]; burst(s.x, s.y, eaten ? '#7fd6ff' : '#8b5cff', 20);
  G.shadows.splice(i, 1); G.pending.push(G.time + 4500);
  if (eaten) { addScore(30 * (G.time < G.doubleUntil ? 2 : 1), s.x, s.y, '#7fd6ff'); sfx('gulp'); shake(5); }
}
function checkLevel() {
  const g = G, target = 1 + Math.floor(g.eaten / 5);
  if (target <= g.level) return;
  g.level = target; g.biome = getBiome(g.level);
  if (BG_LEVELS.includes(g.level)) banner('Level ' + g.level + ' — ' + BIOME_META[g.biome].label.replace(/^[^\s]+\s/, ''), '#3dffa0');
  else { banner('Level ' + g.level + ' — ' + currentSkin().name, '#ffcf3d'); burstSnake(); }
  sfx('level');
  const rockAdd = g.level <= 3 ? 1 : 3;
  if (g.rocks.length < rockCap()) addRocks(Math.min(rockAdd, rockCap() - g.rocks.length));
  while (g.shadows.length + g.pending.length < wantedShadows()) {
    const before = g.shadows.length; spawnShadow(); if (g.shadows.length === before) break;
  }
}

// ---------- mongoose (level 5+) ----------
function spawnMongoose() {
  const g = G, edges = [];
  for (let x = 0; x < COLS; x++) { edges.push({ x, y: 0 }); edges.push({ x, y: ROWS - 1 }); }
  for (let y = 1; y < ROWS - 1; y++) { edges.push({ x: 0, y }); edges.push({ x: COLS - 1, y }); }
  const occ = occupiedSet(), h = g.snake[0];
  const free = edges.filter(c => !occ.has(c.x + ',' + c.y) && Math.abs(c.x - h.x) + Math.abs(c.y - h.y) >= 8);
  if (!free.length) return;
  const c = free[(Math.random() * free.length) | 0];
  g.mongoose = { x: c.x, y: c.y, px: c.x, py: c.y, born: g.time, dur: 14000, stunUntil: 0, lastMove: g.tickCount, leaving: false, dead: false, face: 0 };
  banner('MONGOOSE!', '#ff8a3d'); sfx('mongoose');
}
function moveMongoose() {
  const g = G, m = g.mongoose; if (!m || m.dead) return;
  const every = g.level >= 7 ? 2 : 3;
  if (g.tickCount - m.lastMove < every) return;
  m.px = m.x; m.py = m.y; m.lastMove = g.tickCount;
  if (g.time < m.stunUntil) return;
  if (!m.leaving && g.time - m.born > m.dur) m.leaving = true;
  const h = g.snake[0], rocks = new Set(g.rocks.map(r => r.x + ',' + r.y)), body = new Set();
  for (let i = 1; i < g.snake.length; i++) body.add(g.snake[i].x + ',' + g.snake[i].y);
  if (m.leaving && (m.x === 0 || m.y === 0 || m.x === COLS - 1 || m.y === ROWS - 1)) { g.mongoose = null; return; }
  const opts = [];
  for (let i = 0; i < 4; i++) {
    const nx = m.x + DIRS[i].x, ny = m.y + DIRS[i].y, k = nx + ',' + ny;
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || rocks.has(k) || body.has(k)) continue;
    opts.push({ x: nx, y: ny, d: DIRS[i] });
  }
  if (!opts.length) return;
  let pick;
  if (m.leaving) {
    const edgeDist = c => Math.min(c.x, c.y, COLS - 1 - c.x, ROWS - 1 - c.y);
    pick = opts.sort((a, b) => edgeDist(a) - edgeDist(b))[0];
  } else if (Math.random() < 0.8) {
    pick = opts.sort((a, b) => (Math.abs(a.x - h.x) + Math.abs(a.y - h.y)) - (Math.abs(b.x - h.x) + Math.abs(b.y - h.y)))[0];
  } else pick = opts[(Math.random() * opts.length) | 0];
  m.x = pick.x; m.y = pick.y; m.face = Math.atan2(pick.d.y, pick.d.x);
}
function mongooseHitsHead() {
  const g = G, m = g.mongoose, h = g.snake[0];
  if (!m || m.dead || m.x !== h.x || m.y !== h.y) return false;
  if (isBrave()) {
    m.dead = true; burst(m.x, m.y, '#ffcf3d', 28); addScore(100 * (g.time < g.doubleUntil ? 2 : 1), m.x, m.y, '#ffcf3d');
    sfx('gold'); shake(8); g.mongoose = null; return false;
  }
  if (g.time < m.stunUntil) { m.dead = true; burst(m.x, m.y, '#e0c097', 20); addScore(40, m.x, m.y, '#e0c097'); g.mongoose = null; sfx('gulp'); return false; }
  if (hasShield()) { g.shieldUntil = 0; sfx('shield'); shake(8); m.stunUntil = g.time + 3000; return false; }
  return true;
}

function updateTimers(dt) {
  const g = G;
  if (!g.gold && g.time >= g.nextGold) { const c = pickFree(3); if (c) { g.gold = makePrey(c.x, c.y, 'gold'); g.gold.ttl = 7000; } g.nextGold = g.time + rand(14000, 22000); }
  if (g.gold && g.time - g.gold.born > g.gold.ttl) g.gold = null;
  if (!g.mouse && g.time >= g.nextMouse) { const c = pickFree(4); if (c) { g.mouse = makePrey(c.x, c.y, 'mouse'); g.mouse.ttl = 8500; } g.nextMouse = g.time + rand(11000, 17000); }
  if (g.mouse && g.time - g.mouse.born > g.mouse.ttl) g.mouse = null;
  if (!g.bug && g.time >= g.nextBug) { const c = pickFree(3); if (c) { g.bug = makePrey(c.x, c.y, 'bug'); g.bug.ttl = 8000; } g.nextBug = g.time + rand(12000, 18000); }
  if (g.bug && g.time - g.bug.born > g.bug.ttl) g.bug = null;
  if (!g.power && g.time >= g.nextPower) { const c = pickFree(3); if (c) { g.power = { x: c.x, y: c.y, born: g.time, ttl: 9000, type: ['shield', 'slow', 'double'][(Math.random() * 3) | 0] }; } g.nextPower = g.time + rand(12000, 19000); }
  if (g.power && g.time - g.power.born > g.power.ttl) g.power = null;

  if (g.level >= 4 && !g.eagle && g.time >= g.nextEagle) {
    const h = g.snake[0];
    g.eagle = { x: clamp(h.x + Math.round(rand(-2, 2)), 1, COLS - 2), y: clamp(h.y + Math.round(rand(-2, 2)), 1, ROWS - 2), born: g.time, dur: Math.max(1100, 2200 - g.level * 100), struck: false, second: false };
    sfx('eagle'); banner('EAGLE STRIKE!', '#ff4d6d'); g.nextEagle = g.time + rand(10000, 17000);
  }
  if (g.eagle) {
    const e = g.eagle, el = g.time - e.born;
    if (el >= e.dur && !e.struck) {
      e.struck = true; sfx('strike'); shake(10); burst(e.x, e.y, '#ff4d6d', 24);
      const h = g.snake[0];
      if (Math.hypot(h.x - e.x, h.y - e.y) <= 1.6) {
        if (hasShield()) { g.shieldUntil = 0; sfx('shield'); }
        else if (!isBrave()) { die(); return; }
      }
    }
    if (el >= e.dur + 450) {
      if (!e.second && g.level >= 6) {
        const h = g.snake[0];
        g.eagle = { x: clamp(h.x, 1, COLS - 2), y: clamp(h.y, 1, ROWS - 2), born: g.time, dur: 1050, struck: false, second: true };
        sfx('eagle');
      } else g.eagle = null;
    }
  }
  if (g.level >= 5 && !g.mongoose && g.time >= g.nextMongoose) {
    spawnMongoose(); g.nextMongoose = g.time + rand(22000, 32000);
  }
  if (g.pending.length) {
    for (let i = g.pending.length - 1; i >= 0; i--) {
      if (g.pending[i] <= g.time) { g.pending.splice(i, 1); if (g.shadows.length < wantedShadows()) spawnShadow(); }
    }
  }
  if (g.courage >= 100 && g.time >= g.braveUntil) g.courage = 0;
  else if (!isBrave() && g.courage > 0 && g.time - g.lastEat > 3500) g.courage = Math.max(0, g.courage - dt * 0.003);
  if (g.combo > 1 && g.time - g.lastEat >= 4200) g.combo = 1;
  updateVenoms(dt);
}

function moveShadows() {
  const g = G, h = g.snake[0], body = new Set(), rocks = new Set(g.rocks.map(r => r.x + ',' + r.y));
  for (let i = 1; i < g.snake.length; i++) body.add(g.snake[i].x + ',' + g.snake[i].y);
  g.shadows.forEach(s => {
    s.px = s.x; s.py = s.y; const opts = [];
    for (let i = 0; i < 4; i++) {
      const nx = s.x + DIRS[i].x, ny = s.y + DIRS[i].y, k = nx + ',' + ny;
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && !rocks.has(k) && !body.has(k)) opts.push(DIRS[i]);
    }
    if (!opts.length) return;
    const straight = opts.find(d => d.x === s.dx && d.y === s.dy);
    const pick = (g.level >= 4 && Math.random() < 0.38)
      ? opts.slice().sort((a, b) => (Math.abs(s.x + a.x - h.x) + Math.abs(s.y + a.y - h.y)) - (Math.abs(s.x + b.x - h.x) + Math.abs(s.y + b.y - h.y)))[0]
      : (straight && Math.random() < 0.65) ? straight : opts[(Math.random() * opts.length) | 0];
    s.dx = pick.x; s.dy = pick.y; s.x += pick.x; s.y += pick.y;
  });
}
function shadowHitsHead() {
  const g = G, h = g.snake[0], i = g.shadows.findIndex(s => s.x === h.x && s.y === h.y);
  if (i < 0) return false;
  if (isBrave()) { killShadow(i, true); return false; }
  if (hasShield()) { g.shieldUntil = 0; sfx('shield'); shake(8); killShadow(i, false); return false; }
  return true;
}

function step() {
  const g = G; g.tickCount++;
  if (g.queue.length) { g.dir = g.queue.shift(); if (Math.random() < 0.45) sfx('hiss'); }
  const head = g.snake[0];
  let nx = head.x + g.dir.x, ny = head.y + g.dir.y, hit = null;
  const brave = isBrave();
  if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) hit = 'wall';
  if (!hit) {
    if (g.rocks.some(r => r.x === nx && r.y === ny)) hit = 'rock';
    else if (!brave) { for (let i = 0; i < g.snake.length - 1; i++) if (g.snake[i].x === nx && g.snake[i].y === ny) { hit = 'self'; break; } }
  }
  if (hit) {
    if (hasShield()) {
      g.shieldUntil = 0; sfx('shield'); shake(8);
      if (hit === 'wall') {
        nx = (nx + COLS) % COLS; ny = (ny + ROWS) % ROWS;
        // Also clear a rock on the wrapped destination cell so the snake never overlaps it
        const ri = g.rocks.findIndex(r => r.x === nx && r.y === ny);
        if (ri >= 0) { burst(nx, ny, '#8fa0c4', 16); g.rocks.splice(ri, 1); }
      }
      else if (hit === 'rock') { burst(nx, ny, '#8fa0c4', 16); g.rocks = g.rocks.filter(r => !(r.x === nx && r.y === ny)); }
    } else { die(); return; }
  }
  const si = g.shadows.findIndex(s => s.x === nx && s.y === ny);
  if (si >= 0) {
    if (brave) killShadow(si, true);
    else if (hasShield()) { g.shieldUntil = 0; sfx('shield'); shake(8); killShadow(si, false); }
    else { g.snake.unshift({ x: nx, y: ny }); g.prev = g.snake.map(s => ({ x: s.x, y: s.y })); die(); return; }
  }
  g.lumps.forEach(l => l.idx++);
  g.prev = g.snake.map(s => ({ x: s.x, y: s.y }));
  g.snake.unshift({ x: nx, y: ny });
  let grow = false;
  if (g.food && g.food.x === nx && g.food.y === ny) { eatPrey(g.food, 10, 18, '#7ed957'); spawnFood(); grow = true; }
  if (g.gold && g.gold.x === nx && g.gold.y === ny) { eatPrey(g.gold, 50, 32, '#ffcf3d'); g.gold = null; grow = true; }
  if (g.mouse && g.mouse.x === nx && g.mouse.y === ny) { eatPrey(g.mouse, 25, 24, '#e0c097'); g.mouse = null; grow = true; }
  if (g.bug && g.bug.x === nx && g.bug.y === ny) { eatPrey(g.bug, 15, 22, '#00f5d4'); g.bug = null; grow = true; }
  if (g.power && g.power.x === nx && g.power.y === ny) takePower();
  if (!grow) g.snake.pop();
  g.lumps = g.lumps.filter(l => l.idx < g.snake.length - 1);
  if (mongooseHitsHead()) { die(); return; }
  moveAllPrey();
  moveMongoose();
  if (mongooseHitsHead()) { die(); return; }
  if (g.tickCount % (g.level <= 3 ? 3 : 2) === 0) { moveShadows(); g.lastShadowTick = g.tickCount; if (shadowHitsHead()) { die(); return; } }
}

function die() {
  if (state === 'over' || !G) return;
  state = 'over'; G.boosting = false; $('#btnBoost').classList.remove('active');
  const g = G, h = g.snake[0];
  g.deathAt = g.ui; g.flash = 0.5;
  sfx('die'); shake(14); burst(h.x, h.y, '#ffffff', 26);
  Music.stop();
  setTimeout(() => {
    if (state !== 'over') return;
    $('#oScore').textContent = g.score;
    $('#oBest').textContent = personalBest;
    $('#oLevel').textContent = g.level;
    $('#oBadge').hidden = !(g.newBest && g.score > 0);
    $('#overOverlay').hidden = false;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'HL_GAME_OVER', gameId: 'game1', score: g.score }, window.location.origin);
    }
  }, 850);
}

function steer(d) {
  if (!G || !d) return;
  if (state === 'ready') {
    if (d.x === -G.dir.x && d.y === -G.dir.y) return;
    if (!(d.x === G.dir.x && d.y === G.dir.y)) G.queue.push(d);
    state = 'playing'; $('#btnStart').hidden = true; initAudio(); Music.start();
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'HL_GAME_START', gameId: 'game1' }, window.location.origin);
    }
    return;
  }
  if (state !== 'playing') return;
  const ref = G.queue.length ? G.queue[G.queue.length - 1] : G.dir;
  if ((d.x === ref.x && d.y === ref.y) || (d.x === -ref.x && d.y === -ref.y)) return;
  if (G.queue.length < 2) G.queue.push(d);
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  if (G) G.boosting = false;
  $('#btnBoost').classList.remove('active');
  $('#btnPause').textContent = '▶';
  $('#pauseOverlay').hidden = false;
  Music.stop();
  sfx('click');
}
function resumeGame() {
  if (state !== 'paused') return;
  $('#pauseOverlay').hidden = true;
  $('#btnPause').textContent = '⏸';
  state = 'playing';
  initAudio(); Music.start();
  sfx('click');
}

// ---------- layout ----------
function layoutGrid() {
  const r = $('#stage').getBoundingClientRect(), w = Math.max(r.width, 120), h = Math.max(r.height, 120);
  const c = Math.max(10, Math.floor(Math.min(w, h) / BASE));
  COLS = clamp(Math.floor(w / c), 11, 22); ROWS = clamp(Math.floor(h / c), 11, 16);
  resize();
}
function resize() {
  const r = $('#stage').getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  cell = Math.max(8, Math.floor(Math.min(r.width / COLS, r.height / ROWS)));
  cssW = cell * COLS; cssH = cell * ROWS;
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
  cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
}

// ---------- drawing ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function hexRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function mix(a, b, k) { const A = hexRgb(a), B = hexRgb(b); return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * k) + ',' + Math.round(A[1] + (B[1] - A[1]) * k) + ',' + Math.round(A[2] + (B[2] - A[2]) * k) + ')'; }
const cx = gx => (gx + 0.5) * cell;
function el(x, y, rx, ry, rot, fill, stroke) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, 6.2832); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.3; ctx.stroke(); } }

function drawBoard(now) {
  const biome = G ? G.biome : 'jungle';
  const bgCol = (BIOME_META[biome] && BIOME_META[biome].bg) || '#091912';
  rr(0, 0, cssW, cssH, 12); ctx.fillStyle = bgCol; ctx.fill();
  ctx.save(); rr(0, 0, cssW, cssH, 12); ctx.clip();
  ctx.fillStyle = biome === 'desert' ? 'rgba(255,200,110,.035)' : biome === 'abyss' ? 'rgba(255,77,109,.035)' : biome === 'cave' ? 'rgba(130,150,220,.03)' : 'rgba(140,220,150,.03)';
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) if ((x + y) & 1) ctx.fillRect(x * cell, y * cell, cell, cell);
  if (biome === 'jungle') {
    ctx.save(); ctx.strokeStyle = 'rgba(61,215,255,0.08)'; ctx.lineWidth = cell * 1.35; ctx.lineCap = 'round'; ctx.beginPath();
    for (let x = 0; x <= cssW; x += 16) { const wy = cssH * 0.52 + Math.sin(x * 0.025 + now / 700) * cell * 1.4; if (x === 0) ctx.moveTo(x, wy); else ctx.lineTo(x, wy); }
    ctx.stroke(); ctx.restore();
  }
  if (G && G.grass) {
    ctx.strokeStyle = biome === 'desert' ? 'rgba(210,170,95,.22)' : biome === 'abyss' ? 'rgba(255,77,109,.2)' : biome === 'cave' ? 'rgba(110,130,180,.15)' : 'rgba(75,185,100,.28)';
    ctx.lineWidth = 1.5; ctx.beginPath();
    G.grass.forEach(gr => {
      const gx = gr.x * cell, gy = gr.y * cell, sway = Math.sin(now / 520 + gr.a) * 3.2;
      ctx.moveTo(gx, gy); ctx.lineTo(gx + sway, gy - cell * 0.38 * gr.s);
      ctx.moveTo(gx, gy); ctx.lineTo(gx - sway * 0.7 + 3, gy - cell * 0.3 * gr.s);
    });
    ctx.stroke();
  }
  ctx.restore();
}
function drawBorder(brave) {
  ctx.save(); ctx.lineWidth = 2.5;
  ctx.strokeStyle = brave ? '#ffcf3d' : '#2c4a36';
  if (brave) { ctx.shadowColor = '#ffcf3d'; ctx.shadowBlur = 14; }
  rr(1.5, 1.5, cssW - 3, cssH - 3, 12); ctx.stroke(); ctx.restore();
}
function drawRock(r) {
  const k = clamp((G.ui - r.born) / 300, 0, 1), s = cell * 0.88 * k, o = (cell - s) / 2, x = r.x * cell + o, y = r.y * cell + o;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rr(x + 2, y + 3, s, s, cell * 0.22); ctx.fill();
  rr(x, y, s, s, cell * 0.22); ctx.fillStyle = G.biome === 'desert' ? '#6e5536' : '#3a4560'; ctx.fill();
  ctx.lineWidth = 1.8; ctx.strokeStyle = G.biome === 'desert' ? '#9c7a52' : '#56668c'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.14)'; rr(x + s * 0.14, y + s * 0.14, s * 0.36, s * 0.22, cell * 0.08); ctx.fill();
}
function preyPose(f) { const k = clamp((G.ui - f.hopT) / 240, 0, 1), e = k * k * (3 - 2 * k); return { x: cx(f.px + (f.x - f.px) * e), y: cx(f.py + (f.y - f.py) * e), lift: Math.sin(k * Math.PI) * cell * 0.3, k }; }
function drawPrey(f, now) {
  const P2 = preyPose(f), u = cell * 1.28;
  ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.beginPath(); ctx.ellipse(P2.x, P2.y + u * 0.1, u * 0.28, u * 0.16, 0, 0, 6.2832); ctx.fill();
  if (f.kind === 'mouse') {
    ctx.save(); ctx.translate(P2.x, P2.y - P2.lift * 0.5); ctx.rotate(f.face);
    ctx.strokeStyle = '#d89ca8'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-0.25 * u, 0); ctx.quadraticCurveTo(-0.45 * u, Math.sin(now / 80) * u * 0.12, -0.58 * u, 0); ctx.stroke();
    el(0, 0, 0.28 * u, 0.17 * u, 0, '#a89f94', '#4a433d');
    el(0.14 * u, -0.13 * u, 0.07 * u, 0.09 * u, 0.3, '#d89ca8', '#4a433d'); el(0.14 * u, 0.13 * u, 0.07 * u, 0.09 * u, -0.3, '#d89ca8', '#4a433d');
    el(0.28 * u, 0, 0.035 * u, 0.035 * u, 0, '#ff6b8b');
    ctx.restore(); return;
  }
  if (f.kind === 'bug') {
    ctx.save(); ctx.translate(P2.x, P2.y); ctx.rotate(f.face + Math.sin(now / 70) * 0.1);
    ctx.shadowColor = '#00f5d4'; ctx.shadowBlur = 8;
    el(0, 0, 0.24 * u, 0.18 * u, 0, '#00bbf9', '#003554'); el(-0.05 * u, 0, 0.16 * u, 0.12 * u, 0, '#00f5d4');
    ctx.restore(); return;
  }
  const gold = f.kind === 'gold', base = gold ? '#ffcf2e' : '#5fbb46', limb = gold ? '#e0aa00' : '#3f9436', line = gold ? '#7a5a00' : '#245e22', spot = gold ? '#2b1f00' : '#2f7a2c';
  if (gold) {
    const life = clamp(1 - (G.time - f.born) / f.ttl, 0, 1);
    ctx.save(); ctx.strokeStyle = 'rgba(255,207,61,.85)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx(f.x), cx(f.y), u * 0.52, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * life); ctx.stroke(); ctx.restore();
  }
  ctx.save(); ctx.translate(P2.x, P2.y - P2.lift); ctx.rotate(f.face);
  const st = Math.sin(P2.k * Math.PI); ctx.scale(1 + 0.18 * st, 1 - 0.1 * st);
  el(-0.16 * u, -0.3 * u, 0.22 * u, 0.085 * u, 0.55, limb, line); el(-0.16 * u, 0.3 * u, 0.22 * u, 0.085 * u, -0.55, limb, line);
  el(0.2 * u, -0.23 * u, 0.1 * u, 0.05 * u, 0.4, limb, line); el(0.2 * u, 0.23 * u, 0.1 * u, 0.05 * u, -0.4, limb, line);
  el(0, 0, 0.3 * u, 0.24 * u, 0, base, line); el(-0.06 * u, -0.07 * u, 0.055 * u, 0.04 * u, 0, spot);
  for (let sd = -1; sd <= 1; sd += 2) { el(0.2 * u, sd * 0.13 * u, 0.08 * u, 0.08 * u, 0, gold ? '#1a1200' : '#e6d34b', line); el(0.21 * u, sd * 0.13 * u, 0.03 * u, 0.05 * u, 0, gold ? '#ffe98a' : '#0b0b0b'); }
  ctx.restore();
}
function drawEagle(e) {
  const x = cx(e.x), y = cx(e.y), k = clamp((G.time - e.born) / e.dur, 0, 1), r = cell * 1.65;
  ctx.save(); ctx.strokeStyle = 'rgba(255,77,109,' + (0.35 + k * 0.55) + ')'; ctx.fillStyle = 'rgba(255,77,109,' + (0.08 + k * 0.22) + ')'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * (1 - k), 0, 6.2832); ctx.stroke();
  const sc = 1.9 - k * 0.9, a = (0.25 + k * 0.45);
  ctx.translate(x, y); ctx.rotate(-0.3); ctx.fillStyle = 'rgba(0,0,0,' + a + ')';
  ctx.beginPath();
  ctx.moveTo(0, -cell * 0.18 * sc);
  ctx.quadraticCurveTo(cell * 0.55 * sc, -cell * 0.55 * sc, cell * 1.05 * sc, -cell * 0.1 * sc);
  ctx.quadraticCurveTo(cell * 0.5 * sc, -cell * 0.05 * sc, cell * 0.2 * sc, cell * 0.2 * sc);
  ctx.lineTo(0, cell * 0.5 * sc); ctx.lineTo(-cell * 0.2 * sc, cell * 0.2 * sc);
  ctx.quadraticCurveTo(-cell * 0.5 * sc, -cell * 0.05 * sc, -cell * 1.05 * sc, -cell * 0.1 * sc);
  ctx.quadraticCurveTo(-cell * 0.55 * sc, -cell * 0.55 * sc, 0, -cell * 0.18 * sc);
  ctx.fill(); ctx.restore();
}
function drawMongoose(m, now) {
  const g = G, every = g.level >= 8 ? 2 : 3;
  const a = clamp(((g.tickCount - m.lastMove) + (state === 'playing' ? g.acc / tickMs() : 1)) / every, 0, 1);
  const x = cx(m.px + (m.x - m.px) * a), y = cx(m.py + (m.y - m.py) * a), u = cell;
  const stunned = g.time < m.stunUntil;
  ctx.save(); ctx.translate(x, y); ctx.rotate(m.face);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(2, 4, u * 0.55, u * 0.25, 0, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = u * 0.18; ctx.lineCap = 'round'; ctx.beginPath();
  ctx.moveTo(-u * 0.35, 0); ctx.quadraticCurveTo(-u * 0.7, Math.sin(now / 90) * u * 0.3, -u * 0.95, Math.sin(now / 90 + 1) * u * 0.15); ctx.stroke();
  el(0, 0, u * 0.48, u * 0.24, 0, stunned ? '#9db6c9' : '#a07a52', '#3d2a17');
  el(u * 0.42, 0, u * 0.2, u * 0.17, 0, stunned ? '#b3c8d8' : '#b48a5f', '#3d2a17');
  el(u * 0.3, -u * 0.14, u * 0.06, u * 0.06, 0, '#5c4129'); el(u * 0.3, u * 0.14, u * 0.06, u * 0.06, 0, '#5c4129');
  el(u * 0.5, -u * 0.07, u * 0.04, u * 0.04, 0, stunned ? '#ffffff' : '#ff3d3d'); el(u * 0.5, u * 0.07, u * 0.04, u * 0.04, 0, stunned ? '#ffffff' : '#ff3d3d');
  el(u * 0.62, 0, u * 0.035, u * 0.035, 0, '#1a1a1a');
  ctx.restore();
  if (stunned) {
    ctx.save(); ctx.fillStyle = '#7cf0ff'; ctx.font = 'bold ' + Math.round(cell * 0.5) + 'px system-ui,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('✦', x + Math.cos(now / 150) * cell * 0.4, y - cell * 0.55); ctx.fillText('✦', x - Math.cos(now / 150) * cell * 0.4, y - cell * 0.55); ctx.restore();
  }
}
function drawPower(p, now) {
  const x = cx(p.x), y = cx(p.y), r = cell * 0.36 * (1 + Math.sin(now / 200) * 0.06), col = p.type === 'shield' ? '#4db8ff' : p.type === 'slow' ? '#7cf0ff' : '#ff8ad8';
  ctx.save(); ctx.fillStyle = '#0b1424'; ctx.beginPath(); ctx.arc(x, y, r * 1.1, 0, 7); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.stroke(); ctx.restore();
  ctx.fillStyle = col; ctx.font = 'bold ' + Math.round(cell * 0.38) + 'px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(p.type === 'shield' ? '🛡️' : p.type === 'slow' ? '⏱️' : 'x2', x, y + 1);
}
function drawShadow(s, now, brave) {
  const g = G, tm = tickMs(), a = clamp(((g.tickCount - g.lastShadowTick) * tm + g.acc) / (2 * tm), 0, 1);
  const x = cx(s.px + (s.x - s.px) * a), y = cx(s.py + (s.y - s.py) * a), r = cell * 0.42, bob = Math.sin(now / 200 + s.x * 1.7) * cell * 0.04;
  ctx.save(); ctx.shadowColor = brave ? '#7fd6ff' : '#8b5cff'; ctx.shadowBlur = cell * 0.7;
  ctx.fillStyle = brave ? 'rgba(170,225,255,.9)' : '#231442'; ctx.beginPath(); ctx.arc(x, y + bob, r, 0, 6.2832); ctx.fill();
  ctx.fillStyle = brave ? '#ffffff' : '#ff3d5a'; ctx.beginPath(); ctx.arc(x - r * 0.34, y + bob - r * 0.1, r * 0.18, 0, 7); ctx.arc(x + r * 0.34, y + bob - r * 0.1, r * 0.18, 0, 7); ctx.fill(); ctx.restore();
}

function snakePts(alpha) {
  const g = G, pts = [];
  for (let i = 0; i < g.snake.length; i++) {
    const c = g.snake[i], p = g.prev[Math.min(i, g.prev.length - 1)];
    let fx = p.x + (c.x - p.x) * alpha, fy = p.y + (c.y - p.y) * alpha;
    if (Math.abs(c.x - p.x) > 1.5 || Math.abs(c.y - p.y) > 1.5) { fx = c.x; fy = c.y; }
    pts.push({ x: cx(fx), y: cx(fy) });
  }
  return pts;
}
function gap(i) { const a = G.snake[i], b = G.snake[i + 1]; return Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1; }
const SUB = 6;
function catmull(p0, p1, p2, p3, tt) {
  const t2 = tt * tt, t3 = t2 * tt;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * tt + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * tt + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
  };
}
function buildBody(pts) {
  const n = pts.length, out = []; let start = 0;
  while (start < n) {
    let end = start; while (end < n - 1 && !gap(end)) end++;
    const Pp = pts.slice(start, end + 1), m = Pp.length, chain = [];
    if (m === 1) chain.push({ x: Pp[0].x, y: Pp[0].y, u: start, seg: start, c: true });
    else {
      for (let j = 0; j < m - 1; j++) {
        const p1 = Pp[j], p2 = Pp[j + 1], p0 = j > 0 ? Pp[j - 1] : { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y }, p3 = j < m - 2 ? Pp[j + 2] : { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y };
        for (let s = 0; s < SUB; s++) { const q = catmull(p0, p1, p2, p3, s / SUB); chain.push({ x: q.x, y: q.y, u: start + j + s / SUB, seg: start + j, c: s === 0 }); }
      }
      const l = Pp[m - 1]; chain.push({ x: l.x, y: l.y, u: start + m - 1, seg: start + m - 1, c: true });
    }
    for (let k = 0; k < chain.length; k++) { const a = chain[Math.max(0, k - 1)], b = chain[Math.min(chain.length - 1, k + 1)]; chain[k].ang = Math.atan2(b.y - a.y, b.x - a.x); }
    out.push(chain); start = end + 1;
  }
  return out;
}
function polyAt(x, y, ang, pts) {
  const c = Math.cos(ang), s = Math.sin(ang);
  pts.forEach((p, i) => { const px = x + p[0] * c - p[1] * s, py = y + p[0] * s + p[1] * c; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
  ctx.closePath();
}
function drawSnake(alpha, now, brave, scared) {
  const g = G, sk = currentSkin(), pts = snakePts(alpha), n = pts.length, chains = buildBody(pts), w0 = cell * 0.86;
  const tint = c => brave ? mix(c, '#ffcf3d', 0.35) : c;
  const base = tint(sk.base), dark = tint(sk.dark), belly = tint(sk.belly), outline = sk.outline;
  const moving = state === 'playing';
  // the body wave is driven by distance travelled, so it slithers forward like a real snake
  const travel = (g.tickCount + (moving ? alpha : 0)) * 1.25;
  chains.forEach(ch => ch.forEach(s => {
    const k = clamp((n - 1 - s.u) / 7, 0, 1); let bump = 0;
    for (let i = 0; i < g.lumps.length; i++) { const d = s.u - (g.lumps[i].idx - (1 - alpha)); bump += 0.34 * Math.exp(-d * d / 0.5); }
    const env = clamp(s.u / 2.2, 0, 1) * (0.55 + 0.45 * k);           // head stays on track, body swings
    const amp = cell * (moving ? 0.13 : 0.035);
    const phase = moving ? travel - s.u * 1.05 : now / 650 - s.u * 0.9;  // idle: slow breathing
    const wave = Math.sin(phase) * amp * env;
    s.x += Math.cos(s.ang + 1.5708) * wave; s.y += Math.sin(s.ang + 1.5708) * wave;
    s.w = w0 * (0.2 + 0.8 * Math.pow(k, 0.6)) * (1 + bump) * (s.u < 0.6 ? 0.9 : 1);
  }));
  const each = fn => chains.forEach(ch => ch.forEach(fn));
  // ground shadow
  ctx.fillStyle = 'rgba(0,0,0,.40)'; ctx.beginPath();
  each(s => { const r = s.w / 2 + 1; ctx.moveTo(s.x + 2 + r, s.y + 3.5); ctx.arc(s.x + 2, s.y + 3.5, r, 0, 6.2832); }); ctx.fill();
  // outline + base body
  ctx.fillStyle = outline; ctx.beginPath();
  each(s => { const r = s.w / 2 + 1.4; ctx.moveTo(s.x + r, s.y); ctx.arc(s.x, s.y, r, 0, 6.2832); }); ctx.fill();
  ctx.fillStyle = base; ctx.beginPath();
  each(s => { const r = s.w / 2; ctx.moveTo(s.x + r, s.y); ctx.arc(s.x, s.y, r, 0, 6.2832); }); ctx.fill();
  // pale belly side (gives a round, 3D body)
  ctx.globalAlpha = 0.45; ctx.fillStyle = belly; ctx.beginPath();
  each(s => { const r = s.w * 0.3, ox = s.w * 0.12, oy = s.w * 0.14; ctx.moveTo(s.x + ox + r, s.y + oy); ctx.arc(s.x + ox, s.y + oy, r, 0, 6.2832); }); ctx.fill();
  ctx.globalAlpha = 1;
  // markings
  const L = cell;
  ctx.beginPath();
  if (sk.pattern === 'diamond') {
    each(s => { if (s.c && s.seg >= 1 && s.seg < n - 2) { const hw = s.w * 0.34; polyAt(s.x, s.y, s.ang, [[L * 0.3, 0], [0, hw], [-L * 0.3, 0], [0, -hw]]); } });
  } else if (sk.pattern === 'band') {
    each(s => { if (s.c && s.seg >= 1 && s.seg % 2 === 0 && s.seg < n - 1) { const hw = s.w * 0.47; polyAt(s.x, s.y, s.ang, [[-L * 0.15, -hw], [L * 0.15, -hw], [L * 0.15, hw], [-L * 0.15, hw]]); } });
  } else if (sk.pattern === 'blotch') {
    each(s => { if (s.c && s.seg >= 1 && s.seg < n - 1) { const hw = s.w * 0.36, sd = s.seg % 2 ? 0.08 : -0.08; polyAt(s.x, s.y, s.ang, [[L * 0.26, sd * L], [L * 0.1, hw], [-L * 0.16, hw * 0.8], [-L * 0.26, sd * L], [-L * 0.1, -hw], [L * 0.16, -hw * 0.8]]); } });
  } else {
    each(s => { if (s.c && s.seg >= 1 && s.seg % 3 === 0 && s.seg < n - 1) { const hw = s.w * 0.48; polyAt(s.x, s.y, s.ang, [[-L * 0.2, -hw], [L * 0.2, -hw], [L * 0.2, hw], [-L * 0.2, hw]]); } });
  }
  ctx.fillStyle = dark; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
  // scale texture along the spine
  ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = Math.max(1, cell * 0.06); ctx.setLineDash([cell * 0.1, cell * 0.12]);
  chains.forEach(ch => { ctx.beginPath(); ch.forEach((s, i) => { if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); }); ctx.stroke(); });
  ctx.restore();
  // glossy highlight
  ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = Math.max(1, cell * 0.08);
  chains.forEach(ch => { ctx.beginPath(); ch.forEach((s, i) => { const ox = -s.w * 0.16, oy = -s.w * 0.18; if (i) ctx.lineTo(s.x + ox, s.y + oy); else ctx.moveTo(s.x + ox, s.y + oy); }); ctx.stroke(); });

  // ---- realistic head ----
  const h = pts[0], u = cell, dead = (state === 'over');
  let ang = (n > 1 && !gap(0)) ? Math.atan2(pts[0].y - pts[1].y, pts[0].x - pts[1].x) : Math.atan2(g.dir.y, g.dir.x);
  if (moving) ang += Math.sin(travel + 0.6) * 0.07;   // small searching sway
  if (hasShield()) { ctx.save(); ctx.strokeStyle = 'rgba(77,184,255,.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(h.x, h.y, cell * 0.78, 0, 6.2832); ctx.stroke(); ctx.restore(); }
  ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(ang);
  if (sk.hood && (brave || scared || g.boosting)) {
    ctx.beginPath(); ctx.ellipse(-0.42 * u, 0, 0.5 * u, 0.74 * u, 0, 0, 6.2832);
    ctx.fillStyle = base; ctx.fill(); ctx.strokeStyle = outline; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(-0.42 * u, 0, 0.18 * u, 0.4 * u, 0, 0, 6.2832); ctx.fill();
  }
  // wedge-shaped viper head: wide jaw, narrow snout
  ctx.beginPath();
  ctx.moveTo(0.8 * u, 0);
  ctx.bezierCurveTo(0.74 * u, -0.2 * u, 0.44 * u, -0.38 * u, 0.06 * u, -0.46 * u);
  ctx.bezierCurveTo(-0.26 * u, -0.5 * u, -0.5 * u, -0.3 * u, -0.5 * u, 0);
  ctx.bezierCurveTo(-0.5 * u, 0.3 * u, -0.26 * u, 0.5 * u, 0.06 * u, 0.46 * u);
  ctx.bezierCurveTo(0.44 * u, 0.38 * u, 0.74 * u, 0.2 * u, 0.8 * u, 0);
  ctx.closePath();
  const hg = ctx.createRadialGradient(-0.05 * u, -0.15 * u, u * 0.05, 0, 0, u * 0.8);
  hg.addColorStop(0, mix(sk.base, '#ffffff', 0.25)); hg.addColorStop(0.6, base); hg.addColorStop(1, dark);
  ctx.fillStyle = hg; ctx.fill(); ctx.strokeStyle = outline; ctx.lineWidth = 1.6; ctx.stroke();
  // dark crown marking
  ctx.fillStyle = dark; ctx.globalAlpha = 0.75; ctx.beginPath();
  ctx.moveTo(-0.45 * u, -0.12 * u); ctx.lineTo(0.12 * u, -0.05 * u); ctx.lineTo(0.12 * u, 0.05 * u); ctx.lineTo(-0.45 * u, 0.12 * u); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  // eyes: slit pupils + glint
  for (let sd = -1; sd <= 1; sd += 2) {
    const ex = 0.3 * u, ey = sd * 0.27 * u;
    el(ex, ey, u * 0.1, u * 0.09, 0, brave ? '#ff7a3a' : sk.eye, outline);
    if (scared) el(ex, ey, u * 0.065, u * 0.065, 0, '#0a0a0a'); else el(ex + 0.005 * u, ey, u * 0.024, u * 0.08, 0, '#0a0a0a');
    el(ex + 0.03 * u, ey - sd * 0.03 * u, u * 0.022, u * 0.022, 0, 'rgba(255,255,255,.9)');
    el(0.66 * u, sd * 0.09 * u, u * 0.022, u * 0.016, 0, outline);   // nostril
  }
  // tongue flicks in short bursts
  if (!dead && Math.sin(now / 240) > 0.55) {
    const ext = 0.3 * u + 0.22 * u * Math.sin(now / 40);
    ctx.strokeStyle = '#ff2a4b'; ctx.lineWidth = Math.max(1.2, cell * 0.07); ctx.lineCap = 'round'; ctx.beginPath();
    ctx.moveTo(0.8 * u, 0); ctx.lineTo(0.8 * u + ext, 0);
    ctx.moveTo(0.8 * u + ext, 0); ctx.lineTo(0.8 * u + ext + 0.11 * u, -0.08 * u);
    ctx.moveTo(0.8 * u + ext, 0); ctx.lineTo(0.8 * u + ext + 0.11 * u, 0.08 * u);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFx() {
  const g = G;
  g.particles.forEach(p => { ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x * cell, p.y * cell, p.size * cell, 0, 7); ctx.fill(); });
  ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  g.floaters.forEach(f => {
    const k = 1 - f.life / f.max; ctx.globalAlpha = clamp(f.life / f.max * 1.6, 0, 1); ctx.fillStyle = f.color;
    ctx.font = 'bold ' + Math.round(cell * 0.62) + 'px system-ui,sans-serif';
    ctx.fillText(f.text, f.x * cell, (f.y - k * 1.2) * cell);
  });
  ctx.globalAlpha = 1;
}
function updateFx(dt) {
  const g = G;
  for (let i = g.particles.length - 1; i >= 0; i--) { const p = g.particles[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; if (p.life <= 0) g.particles.splice(i, 1); }
  for (let i = g.floaters.length - 1; i >= 0; i--) { g.floaters[i].life -= dt; if (g.floaters[i].life <= 0) g.floaters.splice(i, 1); }
  g.shake *= Math.pow(0.9, dt / 16); if (g.shake < 0.3) g.shake = 0;
  g.flash = Math.max(0, g.flash - dt * 0.0012);
  if (g.banner && g.ui - g.banner.born > g.banner.dur) g.banner = null;
}

function render(now) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cssW, cssH);
  const g = G, brave = isBrave();
  ctx.save();
  if (g.shake > 0) ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
  if (state === 'over' && g.deathAt) {
    const k = clamp((g.ui - g.deathAt) / 900, 0, 1), e = 1 - Math.pow(1 - k, 3), z = 1 + 0.28 * e, h = g.snake[0];
    ctx.translate(cssW / 2, cssH / 2); ctx.scale(z, z); ctx.translate(-(cssW / 2 + (cx(h.x) - cssW / 2) * e * 0.6), -(cssH / 2 + (cx(h.y) - cssH / 2) * e * 0.6));
  }
  drawBoard(now);
  ctx.save(); rr(0, 0, cssW, cssH, 12); ctx.clip();
  if (g.eagle) drawEagle(g.eagle);
  g.rocks.forEach(drawRock);
  [g.food, g.gold, g.mouse, g.bug].forEach(p => { if (p) drawPrey(p, now); });
  if (g.power) drawPower(g.power, now);
  g.venoms.forEach(v => { ctx.save(); ctx.shadowColor = '#3dffa0'; ctx.shadowBlur = 10; ctx.fillStyle = '#3dffa0'; ctx.beginPath(); ctx.arc(v.x * cell, v.y * cell, cell * 0.22, 0, 6.2832); ctx.fill(); ctx.restore(); });
  g.shadows.forEach(s => drawShadow(s, now, brave));
  if (g.mongoose) drawMongoose(g.mongoose, now);

  let dmin = 99; const h = g.snake[0];
  g.shadows.forEach(s => { dmin = Math.min(dmin, Math.abs(s.x - h.x) + Math.abs(s.y - h.y)); });
  if (g.mongoose) dmin = Math.min(dmin, Math.abs(g.mongoose.x - h.x) + Math.abs(g.mongoose.y - h.y));
  const scared = !brave && state === 'playing' && dmin <= 3;
  if (scared && now - g.lastBeat > 550) { g.lastBeat = now; sfx('beat'); }
  if (state === 'playing') {
    let danger = dmin <= 6 ? (6 - dmin) / 5 : 0;
    if (g.eagle && !g.eagle.struck) danger = Math.max(danger, 0.8);
    Music.update(danger, brave, g.biome);
  }

  drawSnake((state === 'playing' || state === 'paused') ? clamp(g.acc / tickMs(), 0, 1) : 1, now, brave, scared);
  if ((g.biome === 'cave' || g.biome === 'abyss') && !brave) {
    const hx = cx(h.x), hy = cx(h.y), gr = ctx.createRadialGradient(hx, hy, cell * 2.2, hx, hy, cell * 6.5);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, g.biome === 'abyss' ? 'rgba(18,4,10,0.93)' : 'rgba(2,4,10,0.92)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, cssW, cssH);
  }
  drawFx();
  if (g.flash > 0) { ctx.fillStyle = state === 'over' ? 'rgba(255,40,70,' + g.flash + ')' : 'rgba(255,207,61,' + g.flash + ')'; ctx.fillRect(0, 0, cssW, cssH); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (g.banner) {
    const k = clamp((g.ui - g.banner.born) / 220, 0, 1), sc = 0.7 + 0.3 * (1 - Math.pow(1 - k, 3));
    ctx.save(); ctx.translate(cssW / 2, cssH * 0.28); ctx.scale(sc, sc);
    ctx.fillStyle = g.banner.color; ctx.shadowColor = g.banner.color; ctx.shadowBlur = 14;
    ctx.font = '900 ' + Math.round(cssW * 0.068) + 'px system-ui,sans-serif';
    ctx.fillText(g.banner.text, 0, 0); ctx.restore();
  }
  ctx.restore(); ctx.restore(); drawBorder(brave);
}

// ---------- HUD ----------
function updateHud() {
  const g = G;
  const set = (id, v) => { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } };
  set('#vScore', g.score);
  set('#vBest', Math.max(personalBest, g.score));
  set('#vLevel', g.level);
  set('#vCombo', 'x' + g.combo);
  $('#btnVenom').classList.toggle('cd', g.time < g.venomCdUntil);
  $('#btnPause').disabled = (state !== 'playing' && state !== 'paused');
  if (hudCache.biome !== g.biome) {
    hudCache.biome = g.biome;
    const bp = $('#biomePill'), m = BIOME_META[g.biome] || BIOME_META.jungle;
    bp.textContent = m.label;
    bp.className = 'biome-pill ' + g.biome;
  }

  const brave = isBrave(), pct = brave ? clamp((g.braveUntil - g.time) / 7500 * 100, 0, 100) : g.courage;
  const w = Math.round(pct) + '%';
  if (hudCache.cw !== w) {
    hudCache.cw = w;
    $('#courageFill').style.width = w;
    $('#couragePct').textContent = brave ? 'BRAVE' : w;
  }
  $('#courageBar').classList.toggle('brave', brave);

  const items = [];
  if (hasShield()) items.push(['#4db8ff', 'Shield', Math.ceil((g.shieldUntil - g.time) / 1000)]);
  if (isSlow()) items.push(['#7cf0ff', 'Slow-mo', Math.ceil((g.slowUntil - g.time) / 1000)]);
  if (g.time < g.doubleUntil) items.push(['#ff8ad8', 'Double x2', Math.ceil((g.doubleUntil - g.time) / 1000)]);
  const sig = items.map(i => i.join('|')).join(';');
  if (hudCache.chips !== sig) {
    hudCache.chips = sig;
    $('#chips').innerHTML = items.map(i => '<span class="chip"><i style="background:' + i[0] + '"></i>' + esc(i[1]) + ' ' + i[2] + 's</span>').join('');
  }
}

// ---------- main loop ----------
let lastT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = clamp(now - lastT, 0, 100); lastT = now;
  if (G) {
    G.ui += dt;
    if (state === 'playing') {
      G.time += dt; G.acc += dt; updateTimers(dt);
      let guard = 0;
      while (state === 'playing' && G.acc >= tickMs() && guard++ < 5) { G.acc -= tickMs(); step(); }
      if (guard >= 5) G.acc = 0;
    }
    const slow = state === 'over' && G.deathAt && (G.ui - G.deathAt) < 900 ? 0.35 : 1;
    updateFx(dt * slow);
    render(now);
    updateHud();
  }
}

// ---------- input ----------
let sw = null;
function bindInput() {
  const stage = $('#stage');
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    initAudio();
    sw = { x: e.clientX, y: e.clientY, moved: false };
  });
  document.addEventListener('pointermove', e => {
    if (!sw) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 22) {
      steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? DIRMAP.RIGHT : DIRMAP.LEFT) : (dy > 0 ? DIRMAP.DOWN : DIRMAP.UP));
      sw.x = e.clientX; sw.y = e.clientY; sw.moved = true;
    }
  });
  const endSwipe = () => { if (sw && !sw.moved && state === 'ready' && G) steer(G.dir); sw = null; };
  document.addEventListener('pointerup', endSwipe);
  document.addEventListener('pointercancel', () => { sw = null; });

  document.addEventListener('keydown', e => {
    const k = e.key;
    const map = { ArrowUp: 'UP', w: 'UP', W: 'UP', ArrowDown: 'DOWN', s: 'DOWN', S: 'DOWN', ArrowLeft: 'LEFT', a: 'LEFT', A: 'LEFT', ArrowRight: 'RIGHT', d: 'RIGHT', D: 'RIGHT' };
    if (map[k] && (state === 'ready' || state === 'playing')) { e.preventDefault(); initAudio(); steer(DIRMAP[map[k]]); return; }
    if ((k === ' ' || k === 'f' || k === 'F' || k === 'v' || k === 'V') && (state === 'ready' || state === 'playing')) {
      e.preventDefault(); initAudio();
      if (state === 'playing') fireVenom(); else steer(G.dir);
      return;
    }
    if ((k === 'Shift' || k === 'Control') && G && state === 'playing') { e.preventDefault(); G.boosting = true; $('#btnBoost').classList.add('active'); return; }
    if (k === 'p' || k === 'P') {
      if (state === 'playing') { e.preventDefault(); pauseGame(); }
      else if (state === 'paused') { e.preventDefault(); resumeGame(); }
      return;
    }
    if (k === 'Escape') {
      // In real fullscreen the browser itself uses Esc to exit; otherwise Esc enters fullscreen
      if (!(document.fullscreenElement || document.webkitFullscreenElement)) { e.preventDefault(); toggleFullscreen(); }
      return;
    }
    if (k === 'Enter' && state === 'over') { sfx('click'); newGame(); }
  });
  document.addEventListener('keyup', e => {
    if ((e.key === 'Shift' || e.key === 'Control') && G) { G.boosting = false; $('#btnBoost').classList.remove('active'); }
  });
  window.addEventListener('blur', () => { if (G) { G.boosting = false; $('#btnBoost').classList.remove('active'); } });

  $('#btnVenom').addEventListener('pointerdown', e => { e.preventDefault(); initAudio(); if (state === 'ready' && G) steer(G.dir); else fireVenom(); });
  const bBoost = $('#btnBoost');
  const boostOn = e => { e.preventDefault(); if (G && state === 'playing') { G.boosting = true; bBoost.classList.add('active'); } };
  const boostOff = () => { if (G) G.boosting = false; bBoost.classList.remove('active'); };
  bBoost.addEventListener('pointerdown', boostOn);
  ['pointerup', 'pointerleave', 'pointercancel', 'lostpointercapture'].forEach(ev => bBoost.addEventListener(ev, boostOff));
  $$('#dpad .dpad-btn').forEach(b => {
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); initAudio(); b.classList.add('pressed');
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch (err) {} }
      if (state === 'ready' || state === 'playing') steer(DIRMAP[b.dataset.d]);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => b.classList.remove('pressed')));
  });

  const updateSoundBtn = () => { $('#btnSound').textContent = soundOn ? '🔊' : '🔇'; $('#btnSound').title = soundOn ? 'Sound: On' : 'Sound: Off'; };
  updateSoundBtn();
  $('#btnSound').addEventListener('click', () => {
    soundOn = !soundOn; localStorage.setItem(SOUND_KEY, soundOn ? '1' : '0');
    if (soundOn) { initAudio(); if (state === 'playing') Music.start(); }
    else Music.stop();
    sfx('click'); updateSoundBtn();
  });
  $('#btnPause').addEventListener('click', () => { if (state === 'playing') pauseGame(); else if (state === 'paused') resumeGame(); });
  $('#btnResume').addEventListener('click', resumeGame);
  $('#btnPauseRestart').addEventListener('click', () => { sfx('click'); newGame(); });
  $('#btnFullscreen').addEventListener('click', () => { sfx('click'); toggleFullscreen(); });
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  $('#btnNewGame').addEventListener('click', () => { sfx('click'); newGame(); });
  const btnHowTo = $('#btnHowTo');
  const howtoCard = $('#howtoCard');
  if (btnHowTo && howtoCard) {
    btnHowTo.addEventListener('click', () => {
      howtoCard.hidden = !howtoCard.hidden;
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'HL_RESIZE', height: document.documentElement.scrollHeight }, window.location.origin);
      }
    });
  }
  $('#btnAgain').addEventListener('click', () => { sfx('click'); newGame(); });
  $('#btnStart').addEventListener('click', () => { if (state === 'ready' && G) { sfx('click'); steer(G.dir); } });
}

function init() {
  cv = $('#cv'); ctx = cv.getContext('2d');
  bindInput();
  if (window.ResizeObserver) new ResizeObserver(resize).observe($('#stage'));
  window.addEventListener('resize', resize);
  newGame();
  requestAnimationFrame(t0 => { lastT = t0; requestAnimationFrame(loop); });
}
// ---------- fullscreen (Esc on PC, ⛶ button on phones) ----------
function realFs() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function updateFsBtn() { const on = document.body.classList.contains('fs'); $('#btnFullscreen').textContent = on ? '✕ Exit' : '⛶ Fullscreen'; }
function afterFsLayout() {
  updateFsBtn();
  setTimeout(() => { if (state === 'ready') newGame(); else resize(); }, 160);
}
function toggleFullscreen() {
  if (realFs()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) ex.call(document); return; }
  if (document.body.classList.contains('fs')) { document.body.classList.remove('fs'); afterFsLayout(); return; }
  document.body.classList.add('fs');
  const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (req) { try { const p = req.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
  afterFsLayout();
}
function onFsChange() {
  document.body.classList.toggle('fs', realFs());
  afterFsLayout();
}

init();
