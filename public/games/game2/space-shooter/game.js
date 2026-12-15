'use strict';
/* =====================================================================
   SPACE SHOOTER — Hamileo Game
   ===================================================================== */

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC_MAP[c]);

const BEST_KEY = 'sp_shooter_best';
const SOUND_KEY = 'sp_shooter_sound';
let personalBest = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
let soundOn = localStorage.getItem(SOUND_KEY) !== '0';

// ---------- Web Audio SFX ----------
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
    g.gain.setValueAtTime(vol || 0.04, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(AC.destination);
    o.start(t0); o.stop(t0 + d + 0.03);
  } catch (e) {}
}
function noise(dur, vol, freq, q) {
  if (!soundOn || !AC || !noiseBuf) return;
  try {
    const t0 = AC.currentTime;
    const src = AC.createBufferSource(); src.buffer = noiseBuf;
    const flt = AC.createBiquadFilter(); flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freq || 900, t0); flt.Q.setValueAtTime(q || 1.2, t0);
    const g = AC.createGain(); g.gain.setValueAtTime(vol || 0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + (dur || 0.2));
    src.connect(flt); flt.connect(g); g.connect(AC.destination);
    src.start(t0); src.stop(t0 + (dur || 0.2));
  } catch (e) {}
}
function sfx(name) {
  if (!soundOn || !AC) return;
  switch (name) {
    case 'click':   tone(720, 0.04, 'triangle', 0.035); break;
    case 'shoot':   tone(880, 0.055, 'sawtooth', 0.022, 320); break;
    case 'hit':     noise(0.08, 0.05, 1400, 1.5); break;
    case 'boom':    noise(0.24, 0.11, 420, 0.9); tone(140, 0.22, 'sawtooth', 0.07, 45); break;
    case 'power':   tone(520, 0.08, 'sine', 0.06); tone(780, 0.12, 'sine', 0.06, null, 0.07); break;
    case 'damage':  noise(0.22, 0.12, 300, 0.8); tone(180, 0.25, 'square', 0.07, 65); break;
    case 'emp':     noise(0.42, 0.16, 650, 0.7); tone(480, 0.45, 'sawtooth', 0.09, 60); break;
    case 'boss':
      // Intimidating deep alien dreadnought roar + war-horn + sub-bass rumble
      noise(0.95, 0.2, 160, 0.6);
      tone(95, 0.85, 'sawtooth', 0.14, 42);
      tone(64, 0.95, 'square', 0.09, 32, 0.05);
      tone(190, 0.45, 'sawtooth', 0.08, 72, 0.18);
      break;
    case 'die':     noise(0.5, 0.16, 260, 0.7); tone(260, 0.6, 'sawtooth', 0.11, 40); break;
  }
}

// ---------- Ship & Sector Palettes (evolve every 2-3 waves) ----------
const SHIP_THEMES = [
  { name: 'Solar Valkyrie',  top: '#ffffff', mid: '#f2e4c2', dark: '#6e5218', stroke: '#ffcf3d', bullet: '#ffcf3d', trail: '#ff8a00' },
  { name: 'Emerald Phantom', top: '#e2ffe8', mid: '#3dffa0', dark: '#0e6b3d', stroke: '#9effc8', bullet: '#7cf0ff', trail: '#3dffa0' },
  { name: 'Cyan Striker',    top: '#ffffff', mid: '#47f3ff', dark: '#0b6e8c', stroke: '#a8fbff', bullet: '#3dffa0', trail: '#00e5ff' },
  { name: 'Void Violet',     top: '#f2e8ff', mid: '#a870ff', dark: '#421c82', stroke: '#d2b5ff', bullet: '#ff8ad8', trail: '#8b5cff' },
  { name: 'Crimson Fury',    top: '#ffe6eb', mid: '#ff4d6d', dark: '#7a0e25', stroke: '#ff9eb0', bullet: '#ffcf3d', trail: '#ff4d6d' }
];
const NEBULA_THEMES = [
  { label: '☀️ Solar Flare',     bg0: '#0b0503', bg1: '#1d0b06', c1: 'rgba(255, 145, 35, 0.28)', c2: 'rgba(205, 45, 35, 0.22)',  c3: 'rgba(255, 200, 75, 0.20)', sun: true },
  { label: '🔴 Crimson Rift',    bg0: '#14050c', bg1: '#260a18', c1: 'rgba(255, 77, 109, 0.26)', c2: 'rgba(255, 165, 60, 0.22)', c3: 'rgba(120, 40, 160, 0.18)', sun: false },
  { label: '🟣 Void Nebula',     bg0: '#070518', bg1: '#140e34', c1: 'rgba(155, 85, 255, 0.26)', c2: 'rgba(255, 85, 145, 0.20)', c3: 'rgba(55, 175, 235, 0.18)', sun: false },
  { label: '🌌 Cosmic Nebula',   bg0: '#030616', bg1: '#0a1233', c1: 'rgba(255, 145, 50, 0.24)', c2: 'rgba(65, 115, 255, 0.28)', c3: 'rgba(140, 75, 255, 0.20)', sun: false }
];

const W = 720, H = 580;
let bgCanvas = null, bgScroll = 0, bgThemeIdx = -1;
let solarBgImg = null, rockSprite = null, playerSprite = null, enemySprite = null, bossSprite = null;

function stripBlackBg(img, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const cx = c.getContext('2d');
  cx.drawImage(img, 0, 0, size, size);
  const id = cx.getImageData(0, 0, size, size), d = id.data;
  const seen = new Uint8Array(size * size);
  const q = [];
  const push = idx => { if (!seen[idx]) { seen[idx] = 1; q.push(idx); } };
  for (let x = 0; x < size; x++) { push(x); push((size - 1) * size + x); }
  for (let y = 1; y < size - 1; y++) { push(y * size); push(y * size + size - 1); }
  let head = 0;
  while (head < q.length) {
    const p = q[head++], i = p * 4;
    const lum = d[i] + d[i + 1] + d[i + 2];
    if (lum < 48) {
      d[i + 3] = 0;
      const x = p % size, y = (p / size) | 0;
      if (x > 0) push(p - 1);
      if (x < size - 1) push(p + 1);
      if (y > 0) push(p - size);
      if (y < size - 1) push(p + size);
    } else if (lum < 95) {
      d[i + 3] = Math.min(d[i + 3], Math.round(((lum - 48) / 47) * 255));
    }
  }
  cx.putImageData(id, 0, 0);
  return c;
}

(function loadAssets() {
  const bg = new Image();
  bg.onload = () => { solarBgImg = bg; };
  bg.src = 'assets/solar-bg.jpg';
  const loadSprite = (src, sz, cb) => {
    const im = new Image();
    im.onload = () => { try { cb(stripBlackBg(im, sz)); } catch (e) { cb(im); } };
    im.src = src;
  };
  loadSprite('assets/solar-rock.jpg', 220, c => { rockSprite = c; });
  loadSprite('assets/solar-player.jpg', 220, c => { playerSprite = c; });
  loadSprite('assets/solar-enemy.jpg', 180, c => { enemySprite = c; });
  loadSprite('assets/solar-boss.jpg', 320, c => { bossSprite = c; });
})();

function buildNebulaCanvas(themeIdx) {
  bgThemeIdx = themeIdx;
  const neb = NEBULA_THEMES[themeIdx % NEBULA_THEMES.length];
  if (!bgCanvas) { bgCanvas = document.createElement('canvas'); bgCanvas.width = W; bgCanvas.height = H; }
  const c = bgCanvas.getContext('2d');
  // Deep royal-indigo space base
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, neb.bg0); g.addColorStop(0.5, neb.bg1); g.addColorStop(1, neb.bg0);
  c.fillStyle = g; c.fillRect(0, 0, W, H);

  // Seamless vertical cloud helper (draws wrapped at y +/- H so scrolling has zero seam)
  const puff = (x, y, r, col) => {
    [y - H, y, y + H].forEach(yy => {
      if (yy + r < 0 || yy - r > H) return;
      const rg = c.createRadialGradient(x, yy, r * 0.05, x, yy, r);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = rg; c.beginPath(); c.arc(x, yy, r, 0, 6.28); c.fill();
    });
  };
  // Deterministic cosmic dust clouds: blue/violet core rift + warm golden-orange side clouds
  let seed = 1337 + themeIdx * 97;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 28; i++) {
    const side = i % 2 === 0;
    const x = side ? (W * 0.32 + rnd() * W * 0.36) : (rnd() < 0.5 ? rnd() * W * 0.28 : W * 0.72 + rnd() * W * 0.28);
    const y = rnd() * H;
    const r = 90 + rnd() * 140;
    puff(x, y, r, side ? (i % 4 === 0 ? neb.c3 : neb.c2) : neb.c1);
  }
  // Distant fine starfield baked into nebula
  for (let i = 0; i < 220; i++) {
    const x = rnd() * W, y = rnd() * H, r = rnd() < 0.15 ? 1.5 : 0.8;
    c.fillStyle = rnd() < 0.2 ? 'rgba(255, 220, 170, 0.75)' : 'rgba(200, 230, 255, 0.65)';
    c.beginPath(); c.arc(x, y, r, 0, 6.28); c.fill();
  }
}
let cv, ctx, dpr = 1;
let G = null, state = 'ready', hudCache = {};
const keys = { up: false, down: false, left: false, right: false };

function shipTheme(wave) { return SHIP_THEMES[Math.floor((wave - 1) / 2) % SHIP_THEMES.length]; }
function nebulaTheme(wave) { return NEBULA_THEMES[Math.floor((wave - 1) / 4) % NEBULA_THEMES.length]; }

function makeStars() {
  const s = [];
  for (let i = 0; i < 115; i++) {
    const layer = (i % 3) + 1;
    s.push({
      x: Math.random() * W, y: Math.random() * H,
      r: layer === 3 ? 2.6 : layer === 2 ? 1.7 : 1.15,
      sp: layer * 28 + 16,
      a: rand(0.45, 0.98),
      glint: layer === 3 && i % 4 === 0
    });
  }
  return s;
}

function newGame() {
  G = {
    px: W / 2, py: H - 72,
    hp: 100, maxHp: 100, lives: 3, invulnUntil: 0,
    score: 0, wave: 1, bombs: 2, maxBombs: 3,
    tripleUntil: 0, shieldUntil: 0, rapidUntil: 0,
    time: 0, fireAcc: 0, nextRockAt: 1400,
    stars: makeStars(),
    bullets: [], eBullets: [], missiles: [],
    enemies: [], asteroids: [], capsules: [],
    boss: null, bossPendingAt: 0, bossCapsuleDropped: false,
    particles: [], shockwaves: [], banner: null, shake: 0, flash: 0,
    newBest: false
  };
  spawnWave(1);
  state = 'ready';
  hudCache = {};
  $('#overOverlay').hidden = true;
  $('#pauseOverlay').hidden = true;
  $('#btnPause').textContent = '⏸';
  $('#btnStart').hidden = false;
  updateHud();
}

function spawnAsteroid() {
  const r = rand(22, 38);
  const verts = [];
  for (let i = 0; i < 10; i++) verts.push(0.75 + Math.random() * 0.28);
  G.asteroids.push({
    x: rand(r + 16, W - r - 16), y: -r - 12,
    vx: rand(-28, 28), vy: rand(65, 120) + G.wave * 4,
    r, hp: Math.ceil(r / 8), maxHp: Math.ceil(r / 8),
    rot: rand(0, 6.28), vrot: rand(-1.5, 1.5), verts
  });
}

function spawnWave(wave) {
  const g = G;
  g.wave = wave;
  g.enemies = [];
  g.boss = null;
  g.bossPendingAt = 0;
  g.bossCapsuleDropped = false;

  // +1 EMP Bomb every 2 waves (up to 3 max)
  if (wave > 1 && wave % 2 === 1 && g.bombs < g.maxBombs) {
    g.bombs = Math.min(g.maxBombs, g.bombs + 1);
    banner('+1 EMP BOMB!', '#ffcf3d');
  }

  // Boss every 4 waves (4, 8, 12...)
  if (wave % 4 === 0) {
    g.bossPendingAt = g.time + 2200;
    banner('WARNING: BOSS INCOMING!', '#ff4d6d');
    sfx('boss');
    return;
  }

  const rows = Math.min(4, 2 + Math.floor((wave + 1) / 3));
  const cols = Math.min(8, 5 + Math.floor(wave / 2));
  const gapX = (W - 140) / Math.max(1, cols - 1);
  const kinds = [
    { col: '#ff5277', core: '#ffcf3d', hp: 2 + Math.floor(wave / 3), pts: 35 },
    { col: '#ff4d6d', core: '#ff8a00', hp: 1 + Math.floor(wave / 3), pts: 25 },
    { col: '#d95bff', core: '#ff4d6d', hp: 1 + Math.floor(wave / 4), pts: 20 }
  ];
  for (let r = 0; r < rows; r++) {
    const kd = kinds[r % kinds.length];
    for (let c = 0; c < cols; c++) {
      g.enemies.push({
        x: 70 + c * gapX, y: -40 - (rows - 1 - r) * 56,
        targetY: 82 + r * 54, baseX: 70 + c * gapX,
        hp: kd.hp, maxHp: kd.hp, pts: kd.pts,
        col: kd.col, core: kd.core,
        phase: rand(0, 6.28),
        fireAt: g.time + rand(900, 3200),
        bombAt: g.time + rand(2800, 6500)
      });
    }
  }
  const st = shipTheme(wave);
  if (wave > 1 && wave % 2 === 1) banner('WAVE ' + wave + ' · ' + st.name.toUpperCase(), st.mid);
  else banner('WAVE ' + wave, '#ffcf3d');
}

function spawnBoss() {
  const g = G, hp = 55 + g.wave * 18;
  g.boss = {
    x: W / 2, y: -80, targetY: 112, vx: 85 + g.wave * 4,
    hp, maxHp: hp, w: 128, h: 68,
    fireAt: g.time + 900, missileAt: g.time + 1600
  };
  banner('BOSS DREADNOUGHT!', '#ff4d6d');
}

function dropCapsule(x, y, forceType) {
  const types = ['triple', 'shield', 'rapid'];
  const type = forceType || types[(Math.random() * types.length) | 0];
  G.capsules.push({ x: clamp(x, 28, W - 28), y, vy: 95, type });
}

function banner(text, color) { G.banner = { text, color: color || '#47f3ff', born: G.time, dur: 1700 }; }
function burst(x, y, color, n) {
  for (let i = 0; i < (n || 14); i++) {
    const a = Math.random() * Math.PI * 2, sp = rand(40, 210);
    G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.28, 0.65), max: 0.65, color, r: rand(1.8, 4.2) });
  }
}
function addScore(pts) {
  G.score += pts;
  if (G.score > personalBest) {
    if (personalBest > 0) G.newBest = true;
    personalBest = G.score;
    localStorage.setItem(BEST_KEY, String(personalBest));
  }
}

function damagePlayer(dmg) {
  const g = G;
  if (g.time < g.invulnUntil || state !== 'playing') return;
  if (g.time < g.shieldUntil) {
    g.shieldUntil = 0;
    g.invulnUntil = g.time + 700;
    burst(g.px, g.py, '#47f3ff', 18);
    sfx('hit');
    return;
  }
  g.hp -= dmg;
  g.shake = 10; g.flash = 0.35;
  sfx('damage');
  burst(g.px, g.py, '#ff4d6d', 16);
  if (g.hp <= 0) {
    g.lives--;
    if (g.lives <= 0) {
      g.hp = 0;
      die();
    } else {
      g.hp = g.maxHp;
      g.invulnUntil = g.time + 2200;
      banner('LIFE LOST! (' + g.lives + ' LEFT)', '#ff4d6d');
    }
  } else {
    g.invulnUntil = g.time + 850;
  }
}

function triggerBomb() {
  const g = G;
  if (!g || state !== 'playing' || g.bombs <= 0) return;
  g.bombs--;
  sfx('emp');
  g.shake = 14; g.flash = 0.45;
  g.shockwaves.push({ x: g.px, y: g.py, r: 10, maxR: 760, life: 0.55, max: 0.55 });
  // Clear all enemy projectiles & missiles
  g.eBullets.forEach(b => burst(b.x, b.y, '#47f3ff', 4));
  g.eBullets = [];
  g.missiles.forEach(m => burst(m.x, m.y, '#ffcf3d', 8));
  g.missiles = [];
  // Damage/destroy asteroids & enemies
  for (let i = g.asteroids.length - 1; i >= 0; i--) {
    const a = g.asteroids[i]; burst(a.x, a.y, '#9aa6bd', 12); addScore(15); g.asteroids.splice(i, 1);
  }
  for (let i = g.enemies.length - 1; i >= 0; i--) {
    const e = g.enemies[i]; e.hp -= 4;
    if (e.hp <= 0) { burst(e.x, e.y, e.col, 16); addScore(e.pts); g.enemies.splice(i, 1); }
  }
  if (g.boss) {
    g.boss.hp -= 18;
    burst(g.boss.x, g.boss.y, '#47f3ff', 24);
    if (g.boss.hp <= 0) defeatBoss();
  }
}

function defeatBoss() {
  const g = G, b = g.boss;
  burst(b.x, b.y, '#ffcf3d', 45);
  burst(b.x - 30, b.y + 10, '#ff4d6d', 25);
  addScore(250 + g.wave * 30);
  g.shake = 16; sfx('boom');
  g.boss = null;
  dropCapsule(b.x, b.y);
  spawnWave(g.wave + 1);
}

function die() {
  if (state === 'over') return;
  state = 'over';
  sfx('die');
  burst(G.px, G.py, '#ffffff', 34);
  burst(G.px, G.py, '#ff4d6d', 26);
  setTimeout(() => {
    if (state !== 'over') return;
    $('#oScore').textContent = G.score.toLocaleString('en-US');
    $('#oBest').textContent = personalBest.toLocaleString('en-US');
    $('#oWave').textContent = G.wave;
    $('#oBadge').hidden = !(G.newBest && G.score > 0);
    $('#overOverlay').hidden = false;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'HL_GAME_OVER', gameId: 'game2', score: G.score }, window.location.origin);
    }
  }, 750);
}

function firePlayerBullets() {
  const g = G, st = shipTheme(g.wave);
  const triple = g.time < g.tripleUntil;
  const spd = -590;
  g.bullets.push({ x: g.px - 11, y: g.py - 20, vx: 0, vy: spd, col: st.bullet, trail: st.trail });
  g.bullets.push({ x: g.px + 11, y: g.py - 20, vx: 0, vy: spd, col: st.bullet, trail: st.trail });
  if (triple) {
    g.bullets.push({ x: g.px, y: g.py - 26, vx: -135, vy: spd * 0.96, col: '#ffcf3d', trail: '#ff8a00' });
    g.bullets.push({ x: g.px, y: g.py - 26, vx: 135, vy: spd * 0.96, col: '#ffcf3d', trail: '#ff8a00' });
  }
  sfx('shoot');
}

function update(dt) {
  const g = G, sec = dt / 1000;
  g.time += dt;
  bgScroll = (bgScroll + 26 * sec) % H;

  // Moving stars
  g.stars.forEach(s => { s.y += s.sp * sec; if (s.y > H) { s.y = -2; s.x = Math.random() * W; } });

  if (state !== 'playing') return;

  // Keyboard / D-pad movement
  const moveSpd = 320 * sec;
  if (keys.left) g.px -= moveSpd;
  if (keys.right) g.px += moveSpd;
  if (keys.up) g.py -= moveSpd;
  if (keys.down) g.py += moveSpd;
  g.px = clamp(g.px, 28, W - 28);
  g.py = clamp(g.py, 70, H - 36);

  // Auto-fire
  const fireInterval = g.time < g.rapidUntil ? 110 : 210;
  g.fireAcc += dt;
  if (g.fireAcc >= fireInterval) { g.fireAcc = 0; firePlayerBullets(); }

  // Continuous drifting asteroids (1-4 active)
  if (g.time >= g.nextRockAt && g.asteroids.length < 4) {
    spawnAsteroid();
    g.nextRockAt = g.time + rand(1300, 2600);
  }
  for (let i = g.asteroids.length - 1; i >= 0; i--) {
    const a = g.asteroids[i];
    a.x += a.vx * sec; a.y += a.vy * sec; a.rot += a.vrot * sec;
    if (a.y > H + a.r + 20) { g.asteroids.splice(i, 1); continue; }
    if (Math.hypot(a.x - g.px, a.y - g.py) < a.r + 18) {
      damagePlayer(45);
      burst(a.x, a.y, '#9aa6bd', 16);
      g.asteroids.splice(i, 1);
    }
  }

  // Boss arrival + pre-boss capsule drop (1.5s before boss)
  if (g.bossPendingAt > 0) {
    if (!g.bossCapsuleDropped && g.time >= g.bossPendingAt - 1500) {
      g.bossCapsuleDropped = true;
      dropCapsule(W / 2, -20);
    }
    if (g.time >= g.bossPendingAt) {
      g.bossPendingAt = 0;
      spawnBoss();
    }
  }

  // Enemies
  for (let i = g.enemies.length - 1; i >= 0; i--) {
    const e = g.enemies[i];
    if (e.y < e.targetY) e.y = Math.min(e.targetY, e.y + 130 * sec);
    e.x = clamp(e.baseX + Math.sin(g.time / 700 + e.phase) * 28, 30, W - 30);

    // Enemy bullet
    if (g.time >= e.fireAt && e.y >= 40) {
      e.fireAt = g.time + rand(1700, 3400) - Math.min(800, g.wave * 60);
      g.eBullets.push({ x: e.x, y: e.y + 16, vx: rand(-25, 25), vy: 245 + g.wave * 12, kind: 'bullet' });
    }
    // Enemy bomb (occasional)
    if (g.time >= e.bombAt && e.y >= 40 && g.wave >= 2) {
      e.bombAt = g.time + rand(4800, 8500);
      g.eBullets.push({ x: e.x, y: e.y + 16, vx: 0, vy: 155 + g.wave * 8, kind: 'bomb' });
    }
  }

  // Boss update + Rocket Missiles
  if (g.boss) {
    const b = g.boss;
    if (b.y < b.targetY) b.y = Math.min(b.targetY, b.y + 90 * sec);
    else {
      b.x += b.vx * sec;
      if (b.x < 75 || b.x > W - 75) b.vx *= -1;
    }
    if (g.time >= b.fireAt) {
      b.fireAt = g.time + 1150;
      [-90, 0, 90].forEach(vx => g.eBullets.push({ x: b.x + vx * 0.25, y: b.y + 28, vx, vy: 265, kind: 'bullet' }));
    }
    if (g.time >= b.missileAt) {
      b.missileAt = g.time + 2200;
      [-38, 38].forEach(ox => {
        const dx = g.px - (b.x + ox), dy = g.py - (b.y + 24), len = Math.max(1, Math.hypot(dx, dy));
        g.missiles.push({ x: b.x + ox, y: b.y + 24, vx: (dx / len) * 210, vy: (dy / len) * 210, ang: Math.atan2(dy, dx) });
      });
    }
  }

  // Player bullets
  for (let i = g.bullets.length - 1; i >= 0; i--) {
    const b = g.bullets[i];
    b.x += b.vx * sec; b.y += b.vy * sec;
    if (b.y < -25) { g.bullets.splice(i, 1); continue; }
    let hit = false;
    // Check asteroids
    for (let j = g.asteroids.length - 1; j >= 0; j--) {
      const a = g.asteroids[j];
      if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + 4) {
        a.hp--; hit = true; burst(b.x, b.y, '#9aa6bd', 4);
        if (a.hp <= 0) {
          burst(a.x, a.y, '#9aa6bd', 16); addScore(20); sfx('boom');
          if (Math.random() < 0.22) dropCapsule(a.x, a.y);
          g.asteroids.splice(j, 1);
        } else sfx('hit');
        break;
      }
    }
    if (hit) { g.bullets.splice(i, 1); continue; }
    // Check enemies
    for (let j = g.enemies.length - 1; j >= 0; j--) {
      const e = g.enemies[j];
      if (Math.abs(b.x - e.x) < 22 && Math.abs(b.y - e.y) < 18) {
        e.hp--; hit = true; burst(b.x, b.y, e.core, 5);
        if (e.hp <= 0) {
          burst(e.x, e.y, e.col, 18); addScore(e.pts); sfx('boom');
          if (Math.random() < 0.14) dropCapsule(e.x, e.y);
          g.enemies.splice(j, 1);
        } else sfx('hit');
        break;
      }
    }
    if (hit) { g.bullets.splice(i, 1); continue; }
    // Check boss
    if (g.boss && Math.abs(b.x - g.boss.x) < g.boss.w * 0.5 && Math.abs(b.y - g.boss.y) < g.boss.h * 0.5) {
      g.boss.hp--; g.bullets.splice(i, 1); burst(b.x, b.y, '#ffcf3d', 5); sfx('hit');
      if (g.boss.hp <= 0) defeatBoss();
    }
  }

  // Enemy bullets & bombs
  for (let i = g.eBullets.length - 1; i >= 0; i--) {
    const b = g.eBullets[i];
    b.x += b.vx * sec; b.y += b.vy * sec;
    if (b.y > H + 20) { g.eBullets.splice(i, 1); continue; }
    const hitR = b.kind === 'bomb' ? 24 : 18;
    if (Math.hypot(b.x - g.px, b.y - g.py) < hitR) {
      g.eBullets.splice(i, 1);
      damagePlayer(b.kind === 'bomb' ? 50 : 35);
    }
  }

  // Boss rocket missiles
  for (let i = g.missiles.length - 1; i >= 0; i--) {
    const m = g.missiles[i];
    m.x += m.vx * sec; m.y += m.vy * sec;
    // Smoke/flame particles at missile tail
    if (Math.random() < 0.7) {
      g.particles.push({ x: m.x - Math.cos(m.ang) * 14, y: m.y - Math.sin(m.ang) * 14, vx: rand(-20, 20), vy: rand(-20, 20), life: 0.25, max: 0.25, color: Math.random() < 0.5 ? '#ff8a00' : '#ff4d6d', r: 3 });
    }
    if (m.y > H + 30 || m.x < -30 || m.x > W + 30) { g.missiles.splice(i, 1); continue; }
    if (Math.hypot(m.x - g.px, m.y - g.py) < 22) {
      g.missiles.splice(i, 1);
      damagePlayer(55);
    }
  }

  // Power-up capsules
  for (let i = g.capsules.length - 1; i >= 0; i--) {
    const c = g.capsules[i];
    c.y += c.vy * sec;
    if (c.y > H + 25) { g.capsules.splice(i, 1); continue; }
    if (Math.hypot(c.x - g.px, c.y - g.py) < 28) {
      if (c.type === 'triple') { g.tripleUntil = g.time + 9500; banner('TRIPLE SHOT!', '#ffcf3d'); }
      if (c.type === 'shield') { g.shieldUntil = g.time + 11000; banner('SHIELD ACTIVE!', '#47f3ff'); }
      if (c.type === 'rapid')  { g.rapidUntil = g.time + 9000; banner('RAPID FIRE!', '#3dffa0'); }
      sfx('power'); burst(c.x, c.y, '#ffffff', 14);
      g.capsules.splice(i, 1);
    }
  }

  // Next wave check
  if (!g.boss && g.bossPendingAt === 0 && g.enemies.length === 0) {
    spawnWave(g.wave + 1);
  }

  // FX
  for (let i = g.particles.length - 1; i >= 0; i--) {
    const p = g.particles[i]; p.x += p.vx * sec; p.y += p.vy * sec; p.life -= sec;
    if (p.life <= 0) g.particles.splice(i, 1);
  }
  for (let i = g.shockwaves.length - 1; i >= 0; i--) {
    const s = g.shockwaves[i]; s.r += (s.maxR / s.max) * sec; s.life -= sec;
    if (s.life <= 0) g.shockwaves.splice(i, 1);
  }
  g.shake *= Math.pow(0.88, dt / 16); if (g.shake < 0.3) g.shake = 0;
  g.flash = Math.max(0, g.flash - sec * 1.4);
  if (g.banner && g.time - g.banner.born > g.banner.dur) g.banner = null;
}

// ---------- Rendering ----------
function drawShip(x, y, theme, shield, invuln) {
  if (invuln && Math.floor(G.time / 90) % 2 === 0) return;
  ctx.save(); ctx.translate(x, y);
  // Twin fiery jet exhaust flames
  const fl = 20 + Math.sin(G.time / 35) * 6;
  ctx.shadowColor = theme.trail; ctx.shadowBlur = 18;
  [-10, 10].forEach(ox => {
    const fg = ctx.createLinearGradient(ox, 20, ox, 22 + fl);
    fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.28, theme.bullet); fg.addColorStop(0.7, theme.trail); fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.moveTo(ox - 4.5, 20); ctx.lineTo(ox + 4.5, 20); ctx.lineTo(ox, 24 + fl); ctx.closePath(); ctx.fill();
  });
  ctx.shadowBlur = 0;

  if (playerSprite) {
    ctx.drawImage(playerSprite, -38, -42, 76, 84);
  } else {

  // Rear stabilizers & swept main wings (2.5D shaded metallic fighter jet)
  ctx.beginPath();
  ctx.moveTo(0, -35); ctx.lineTo(7, -18); ctx.lineTo(14, -8); ctx.lineTo(35, 12);
  ctx.lineTo(33, 21); ctx.lineTo(16, 17); ctx.lineTo(13, 24); ctx.lineTo(5, 21);
  ctx.lineTo(-5, 21); ctx.lineTo(-13, 24); ctx.lineTo(-16, 17); ctx.lineTo(-33, 21);
  ctx.lineTo(-35, 12); ctx.lineTo(-14, -8); ctx.lineTo(-7, -18); ctx.closePath();
  const wg = ctx.createLinearGradient(-35, 0, 35, 0);
  wg.addColorStop(0, theme.dark); wg.addColorStop(0.35, '#7e8da3'); wg.addColorStop(0.5, '#d7e3f4'); wg.addColorStop(0.65, '#6a798f'); wg.addColorStop(1, theme.dark);
  ctx.fillStyle = wg; ctx.fill();
  ctx.strokeStyle = '#a8bbd4'; ctx.lineWidth = 1.4; ctx.stroke();

  // Glowing cyan/theme wingtip strips & wing cannons
  ctx.shadowColor = theme.mid; ctx.shadowBlur = 10;
  ctx.strokeStyle = theme.mid; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-33, 12); ctx.lineTo(-17, -4); ctx.moveTo(33, 12); ctx.lineTo(17, -4); ctx.stroke();
  ctx.shadowBlur = 0;

  // Central beveled fuselage spine
  ctx.beginPath();
  ctx.moveTo(0, -35); ctx.lineTo(8, -6); ctx.lineTo(10, 20); ctx.lineTo(-10, 20); ctx.lineTo(-8, -6); ctx.closePath();
  const fg2 = ctx.createLinearGradient(-10, 0, 10, 0);
  fg2.addColorStop(0, theme.dark); fg2.addColorStop(0.5, theme.top); fg2.addColorStop(1, theme.dark);
  ctx.fillStyle = fg2; ctx.fill();

  // 2.5D Glass cockpit canopy with highlight
  ctx.fillStyle = '#071522';
  ctx.beginPath(); ctx.ellipse(0, -8, 4.6, 12, 0, 0, 6.28); ctx.fill();
  ctx.fillStyle = theme.mid;
  ctx.beginPath(); ctx.ellipse(0, -10, 2.5, 6.5, 0, 0, 6.28); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.ellipse(-1.4, -13, 1.1, 3.2, -0.2, 0, 6.28); ctx.fill();
  }
  ctx.restore();

  if (shield) {
    ctx.save(); ctx.strokeStyle = 'rgba(71, 243, 255, 0.85)'; ctx.lineWidth = 2.6;
    ctx.shadowColor = '#47f3ff'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(x, y, 40, 0, 6.28); ctx.stroke(); ctx.restore();
  }
}

function drawEnemyShip(e) {
  if (enemySprite) {
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.drawImage(enemySprite, -28, -26, 56, 52);
    ctx.restore();
    return;
  }
  // Procedural fallback
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(0, 20); ctx.lineTo(-9, 10); ctx.lineTo(-22, 16); ctx.lineTo(-26, -4);
  ctx.lineTo(-14, -18); ctx.lineTo(-6, -12); ctx.lineTo(0, -20);
  ctx.lineTo(6, -12); ctx.lineTo(14, -18); ctx.lineTo(26, -4);
  ctx.lineTo(22, 16); ctx.lineTo(9, 10); ctx.closePath();
  const eg = ctx.createLinearGradient(0, -20, 0, 20);
  eg.addColorStop(0, '#362228'); eg.addColorStop(0.55, '#191418'); eg.addColorStop(1, '#090709');
  ctx.fillStyle = eg; ctx.fill();
  ctx.strokeStyle = '#d9383a'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath(); ctx.ellipse(0, 3, 4.5, 8, 0, 0, 6.28); ctx.fill();
  ctx.fillStyle = '#ffcf3d';
  ctx.beginPath(); ctx.arc(0, 2, 2, 0, 6.28); ctx.fill();
  ctx.restore();
}

function drawBoss(b) {
  if (bossSprite) {
    ctx.save(); ctx.translate(b.x, b.y);
    ctx.drawImage(bossSprite, -84, -64, 168, 128);
    ctx.restore();
    const bw = 270, bx = W / 2 - bw / 2, by = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(bx, by, bw, 11);
    ctx.fillStyle = '#ff4d3c'; ctx.fillRect(bx + 1, by + 1, (bw - 2) * clamp(b.hp / b.maxHp, 0, 1), 9);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.strokeRect(bx, by, bw, 11);
    return;
  }
  // Procedural fallback
  ctx.save(); ctx.translate(b.x, b.y);
  ctx.shadowColor = '#ff4d30'; ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.moveTo(0, 48); ctx.lineTo(-16, 36); ctx.lineTo(-24, 14); ctx.lineTo(-66, -2);
  ctx.lineTo(-74, -20); ctx.lineTo(-44, -36); ctx.lineTo(-18, -32); ctx.lineTo(0, -40);
  ctx.lineTo(18, -32); ctx.lineTo(44, -36); ctx.lineTo(74, -20); ctx.lineTo(66, -2);
  ctx.lineTo(24, 14); ctx.lineTo(16, 36); ctx.closePath();
  const bg = ctx.createLinearGradient(0, -40, 0, 48);
  bg.addColorStop(0, '#6e1e22'); bg.addColorStop(0.5, '#3b1218'); bg.addColorStop(1, '#14080a');
  ctx.fillStyle = bg; ctx.fill();
  ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#1f161a';
  ctx.fillRect(-54, -20, 18, 14); ctx.fillRect(36, -20, 18, 14);
  ctx.shadowColor = '#ff8a00'; ctx.shadowBlur = 18;
  ctx.fillStyle = '#ff4d2e'; ctx.beginPath(); ctx.ellipse(0, -2, 14, 14, 0, 0, 6.28); ctx.fill();
  ctx.fillStyle = '#ffcf3d'; ctx.beginPath(); ctx.ellipse(0, -2, 7.5, 7.5, 0, 0, 6.28); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, -2, 3, 0, 6.28); ctx.fill();
  ctx.restore();

  const bw = 270, bx = W / 2 - bw / 2, by = 16;
  ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(bx, by, bw, 11);
  ctx.fillStyle = '#ff4d3c'; ctx.fillRect(bx + 1, by + 1, (bw - 2) * clamp(b.hp / b.maxHp, 0, 1), 9);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.strokeRect(bx, by, bw, 11);
}

function drawAsteroid(a) {
  if (rockSprite) {
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.rot);
    const sz = a.r * 2.35;
    ctx.drawImage(rockSprite, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
    return;
  }
  // Procedural fallback while image loads
  ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.rot);
  ctx.beginPath();
  for (let i = 0; i < a.verts.length; i++) {
    const ang = (i / a.verts.length) * Math.PI * 2, rad = a.r * a.verts[i];
    const px = Math.cos(ang) * rad, py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const ag = ctx.createRadialGradient(a.r * 0.35, a.r * 0.35, a.r * 0.08, 0, 0, a.r);
  ag.addColorStop(0, '#785a42'); ag.addColorStop(0.45, '#3b2e26'); ag.addColorStop(0.85, '#1a1512'); ag.addColorStop(1, '#0c0908');
  ctx.fillStyle = ag; ctx.fill();
  ctx.strokeStyle = 'rgba(255, 195, 105, 0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
  [[-0.25, -0.18, 0.22], [0.22, 0.2, 0.16]].forEach(([cxp, cyp, cr]) => {
    ctx.fillStyle = 'rgba(8, 5, 4, 0.6)';
    ctx.beginPath(); ctx.arc(a.r * cxp, a.r * cyp, a.r * cr, 0, 6.28); ctx.fill();
  });
  ctx.restore();
}

function render() {
  const g = G;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (g.shake > 0) ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);

  // Animated Solar Flare HD Nebula (seamless mirrored scroll + pulsing sun flare + color shimmer)
  const tIdx = Math.floor((g.wave - 1) / 4) % NEBULA_THEMES.length;
  if (tIdx === 0 && solarBgImg) {
    const sy = (g.time * 0.022) % (H * 2);
    const drawMirrored = (offsetY) => {
      if (offsetY > H || offsetY + H < 0) return;
      ctx.drawImage(solarBgImg, 0, offsetY, W, H);
    };
    const drawFlipped = (offsetY) => {
      if (offsetY > H || offsetY + H < 0) return;
      ctx.save(); ctx.translate(0, offsetY + H); ctx.scale(1, -1);
      ctx.drawImage(solarBgImg, 0, 0, W, H); ctx.restore();
    };
    // 2*H seamless cycle: [0..H] normal + [H..2H] vertically flipped
    const y1 = sy % (H * 2);
    drawMirrored(y1);
    drawFlipped(y1 - H);
    drawMirrored(y1 - H * 2);
    drawFlipped(y1 + H);

    // Animated pulsing solar flare & warm color wave
    const pulse = 0.5 + 0.5 * Math.sin(g.time / 950);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const fg = ctx.createRadialGradient(W * 0.86, H * 0.86, 15, W * 0.86, H * 0.86, 230 + pulse * 55);
    fg.addColorStop(0, 'rgba(255, 225, 130, ' + (0.28 + pulse * 0.18) + ')');
    fg.addColorStop(0.45, 'rgba(255, 120, 30, ' + (0.14 + pulse * 0.10) + ')');
    fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H);
    const waveX = W * (0.3 + 0.25 * Math.sin(g.time / 3200));
    const wg = ctx.createRadialGradient(waveX, H * 0.4, 20, waveX, H * 0.4, 260);
    wg.addColorStop(0, 'rgba(255, 90, 50, ' + (0.08 + pulse * 0.06) + ')');
    wg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wg; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else {
    if (!bgCanvas || bgThemeIdx !== tIdx) buildNebulaCanvas(tIdx);
    const sy = Math.floor(bgScroll);
    ctx.drawImage(bgCanvas, 0, sy);
    ctx.drawImage(bgCanvas, 0, sy - H);
  }

  // Bright moving stars + cross-glints
  g.stars.forEach(s => {
    ctx.fillStyle = 'rgba(225,248,255,' + s.a + ')';
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.28); ctx.fill();
    if (s.glint) {
      ctx.strokeStyle = 'rgba(225,248,255,' + (s.a * 0.45) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(s.x - 5, s.y); ctx.lineTo(s.x + 5, s.y);
      ctx.moveTo(s.x, s.y - 5); ctx.lineTo(s.x, s.y + 5); ctx.stroke();
    }
  });

  // Asteroids
  g.asteroids.forEach(drawAsteroid);

  // Power-up capsules (larger & brighter)
  g.capsules.forEach(c => {
    const col = c.type === 'triple' ? '#ffcf3d' : c.type === 'shield' ? '#47f3ff' : '#3dffa0';
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 14;
    ctx.fillStyle = '#0d1522'; ctx.strokeStyle = col; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(c.x, c.y, 16, 0, 6.28); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(c.type === 'triple' ? 'T' : c.type === 'shield' ? 'S' : 'R', c.x, c.y + 1);
    ctx.restore();
  });

  // Player realistic fiery plasma bullets
  g.bullets.forEach(b => {
    ctx.save();
    ctx.shadowColor = b.col; ctx.shadowBlur = 12;
    const tg = ctx.createLinearGradient(b.x, b.y - 10, b.x, b.y + 24);
    tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.3, b.col); tg.addColorStop(0.75, '#ff8a00'); tg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = tg;
    ctx.beginPath(); ctx.moveTo(b.x, b.y - 10); ctx.lineTo(b.x + 4, b.y + 2); ctx.lineTo(b.x + 1.5, b.y + 24);
    ctx.lineTo(b.x - 1.5, b.y + 24); ctx.lineTo(b.x - 4, b.y + 2); ctx.closePath(); ctx.fill();
    ctx.restore();
  });

  // Enemy realistic fiery bullets & bombs
  g.eBullets.forEach(b => {
    ctx.save();
    if (b.kind === 'bomb') {
      ctx.shadowColor = '#ff8a00'; ctx.shadowBlur = 14;
      ctx.fillStyle = '#ff4d6d'; ctx.beginPath(); ctx.arc(b.x, b.y, 9, 0, 6.28); ctx.fill();
      ctx.fillStyle = '#ffcf3d'; ctx.beginPath(); ctx.arc(b.x, b.y, 4.5, 0, 6.28); ctx.fill();
    } else {
      ctx.shadowColor = '#ff5a1f'; ctx.shadowBlur = 10;
      const tg = ctx.createLinearGradient(b.x, b.y + 8, b.x, b.y - 20);
      tg.addColorStop(0, '#fff3b0'); tg.addColorStop(0.35, '#ff6a00'); tg.addColorStop(0.75, '#ff2a4b'); tg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = tg;
      ctx.beginPath(); ctx.moveTo(b.x, b.y + 8); ctx.lineTo(b.x + 3.8, b.y); ctx.lineTo(b.x, b.y - 20); ctx.lineTo(b.x - 3.8, b.y); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  });

  // Boss rocket missiles
  g.missiles.forEach(m => {
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.ang);
    ctx.fillStyle = '#ff8a00'; ctx.beginPath(); ctx.ellipse(-12, 0, 8, 3.5, 0, 0, 6.28); ctx.fill();
    ctx.fillStyle = '#e8eefc'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -4.5); ctx.lineTo(-6, 4.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff4d6d'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(5, -3); ctx.lineTo(5, 3); ctx.closePath(); ctx.fill();
    ctx.restore();
  });

  // Enemies & Boss
  g.enemies.forEach(drawEnemyShip);
  if (g.boss) drawBoss(g.boss);

  // Player ship
  if (state !== 'over') {
    drawShip(g.px, g.py, shipTheme(g.wave), g.time < g.shieldUntil, g.time < g.invulnUntil);
  }

  // Shockwaves & Particles
  g.shockwaves.forEach(s => {
    ctx.save(); ctx.globalAlpha = clamp(s.life / s.max, 0, 1);
    ctx.strokeStyle = '#47f3ff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.28); ctx.stroke(); ctx.restore();
  });
  g.particles.forEach(p => {
    ctx.save(); ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill(); ctx.restore();
  });

  if (g.flash > 0) { ctx.fillStyle = 'rgba(255,77,109,' + g.flash + ')'; ctx.fillRect(0, 0, W, H); }
  if (g.banner) {
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = g.banner.color; ctx.shadowColor = g.banner.color; ctx.shadowBlur = 14;
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillText(g.banner.text, W / 2, H * 0.34);
    ctx.restore();
  }
  ctx.restore();
}

function updateHud() {
  const g = G;
  const set = (id, v) => { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } };
  set('#vScore', g.score.toLocaleString('en-US'));
  set('#vBest', Math.max(personalBest, g.score).toLocaleString('en-US'));
  set('#vWave', g.wave);
  set('#vBombs', '💣 ' + g.bombs + '/' + g.maxBombs);
  set('#vLives', '♥'.repeat(Math.max(0, g.lives)) || '0');

  const hpPct = Math.max(0, Math.round((g.hp / g.maxHp) * 100));
  if (hudCache.hp !== hpPct) {
    hudCache.hp = hpPct;
    $('#hpFill').style.width = hpPct + '%';
    $('#hpPct').textContent = hpPct + '%';
    $('#hpBar').classList.toggle('low', hpPct <= 35);
  }
  const neb = nebulaTheme(g.wave);
  set('#sectorPill', neb.label);
  $('#btnPause').disabled = (state !== 'playing' && state !== 'paused');
  $('#btnBomb').disabled = (state !== 'playing' || g.bombs <= 0);

  const items = [];
  if (g.time < g.tripleUntil) items.push(['#ffcf3d', 'Triple Shot', Math.ceil((g.tripleUntil - g.time) / 1000)]);
  if (g.time < g.shieldUntil) items.push(['#47f3ff', 'Shield', Math.ceil((g.shieldUntil - g.time) / 1000)]);
  if (g.time < g.rapidUntil)  items.push(['#3dffa0', 'Rapid Fire', Math.ceil((g.rapidUntil - g.time) / 1000)]);
  const sig = items.map(i => i.join('|')).join(';');
  if (hudCache.chips !== sig) {
    hudCache.chips = sig;
    $('#chips').innerHTML = items.map(i => '<span class="chip"><i style="background:' + i[0] + '"></i>' + esc(i[1]) + ' ' + i[2] + 's</span>').join('');
  }
}

function resize() {
  const r = $('#stage').getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.min(r.width / W, r.height / H);
  cv.style.width = Math.round(W * scale) + 'px';
  cv.style.height = Math.round(H * scale) + 'px';
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
}

let lastT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = clamp(now - lastT, 0, 60); lastT = now;
  if (G) {
    update(dt);
    render();
    updateHud();
  }
}

function startGame() {
  if (state !== 'ready') return;
  state = 'playing';
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'HL_GAME_START', gameId: 'game2' }, window.location.origin);
  }
  $('#btnStart').hidden = true;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  initAudio();
  sfx('click');
}
function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  $('#btnPause').textContent = '▶';
  $('#pauseOverlay').hidden = false;
  sfx('click');
}
function resumeGame() {
  if (state !== 'paused') return;
  $('#pauseOverlay').hidden = true;
  $('#btnPause').textContent = '⏸';
  state = 'playing';
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'HL_GAME_START', gameId: 'game2' }, window.location.origin);
  }
  initAudio(); sfx('click');
}

// ---------- Fullscreen ----------
function realFs() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function afterFsLayout() {
  $('#btnFullscreen').textContent = document.body.classList.contains('fs') ? '✕ Exit' : '⛶ Fullscreen';
  setTimeout(resize, 120);
}
function toggleFullscreen() {
  if (realFs()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) ex.call(document); return; }
  if (document.body.classList.contains('fs')) { document.body.classList.remove('fs'); afterFsLayout(); return; }
  document.body.classList.add('fs');
  const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (req) { try { const p = req.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
  afterFsLayout();
}

function bindInput() {
  // Touch / Mouse drag on canvas
  let drag = null;
  cv.addEventListener('pointerdown', e => {
    initAudio();
    if (state === 'ready') startGame();
    if (state !== 'playing') return;
    const rect = cv.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, sx: W / rect.width, sy: H / rect.height };
  });
  document.addEventListener('pointermove', e => {
    if (!drag || state !== 'playing') return;
    G.px = clamp(G.px + (e.clientX - drag.x) * drag.sx, 28, W - 28);
    G.py = clamp(G.py + (e.clientY - drag.y) * drag.sy, 70, H - 36);
    drag.x = e.clientX; drag.y = e.clientY;
  });
  document.addEventListener('pointerup', () => { drag = null; });
  document.addEventListener('pointercancel', () => { drag = null; });

  // Keyboard (capture-phase guard on keydown/keypress/keyup so Space/Arrows never scroll the page)
  ['keydown', 'keypress', 'keyup'].forEach(ev => {
    window.addEventListener(ev, e => {
      if (e.code === 'Space' || e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
    }, { capture: true, passive: false });
  });
  const kmap = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
  window.addEventListener('keydown', e => {
    if (kmap[e.key]) { e.preventDefault(); initAudio(); if (state === 'ready') startGame(); keys[kmap[e.key]] = true; return; }
    if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); initAudio(); if (state === 'ready') startGame(); else triggerBomb(); return; }
    if (e.key === 'p' || e.key === 'P') { if (state === 'playing') pauseGame(); else if (state === 'paused') resumeGame(); return; }
    if (e.key === 'Escape') { if (!realFs()) { e.preventDefault(); toggleFullscreen(); } return; }
    if (e.key === 'Enter' && state === 'over') newGame();
  });
  document.addEventListener('keyup', e => { if (kmap[e.key]) keys[kmap[e.key]] = false; });
  window.addEventListener('blur', () => { keys.up = keys.down = keys.left = keys.right = false; });

  // Handheld D-pad
  const dmap = { UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right' };
  $$('#dpad .dpad-btn').forEach(b => {
    const dir = dmap[b.dataset.d];
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); initAudio(); b.classList.add('pressed');
      if (state === 'ready') startGame();
      keys[dir] = true;
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => {
      b.classList.remove('pressed'); keys[dir] = false;
    }));
  });

  $('#btnStart').addEventListener('click', startGame);
  $('#btnBomb').addEventListener('pointerdown', e => { e.preventDefault(); initAudio(); triggerBomb(); });
  $('#btnPause').addEventListener('click', () => { if (state === 'playing') pauseGame(); else if (state === 'paused') resumeGame(); });
  $('#btnResume').addEventListener('click', resumeGame);
  $('#btnPauseRestart').addEventListener('click', () => { sfx('click'); newGame(); });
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
  $('#btnFullscreen').addEventListener('click', () => { sfx('click'); toggleFullscreen(); });
  document.addEventListener('fullscreenchange', () => { document.body.classList.toggle('fs', realFs()); afterFsLayout(); });

  const updateSoundBtn = () => { $('#btnSound').textContent = soundOn ? '🔊' : '🔇'; };
  updateSoundBtn();
  $('#btnSound').addEventListener('click', () => { soundOn = !soundOn; localStorage.setItem(SOUND_KEY, soundOn ? '1' : '0'); if (soundOn) initAudio(); sfx('click'); updateSoundBtn(); });
}

function init() {
  cv = $('#cv'); ctx = cv.getContext('2d');
  bindInput();
  if (window.ResizeObserver) new ResizeObserver(resize).observe($('#stage'));
  window.addEventListener('resize', resize);
  newGame();
  resize();
  requestAnimationFrame(t0 => { lastT = t0; requestAnimationFrame(loop); });
}
init();
