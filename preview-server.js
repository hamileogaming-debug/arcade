'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { calculateEmissionSettlement } = require('./emission-engine');
const { formatEmissionReport } = require('./discord-reporter');
const { EVM_ADDRESS_REGEX, round4 } = require('./models');

const PORT = Number(process.env.PREVIEW_PORT) || 3001;
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// In-memory demo state
const season = {
  seasonNumber: 1,
  currentDay: 14,
  totalSeasonDays: 100,
  totalSupply: 1000000,
  remainingSupply: 870000,
  dailyWebGamePool: 7000,
  dailyDiscordPool: 3000,
};

let loggedIn = true;
const demoUsers = [
  {
    discordId: '884210934812094464',
    username: 'HL_Champion (You)',
    avatar: null,
    walletAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    hlBalance: 14250.5432,
    totalEarnedHL: 14250.5432,
    todayWebScore: 4200,
    todayDiscordScore: 320,
  },
  {
    discordId: '771920384712345601',
    username: 'CyberNova',
    avatar: null,
    walletAddress: '',
    hlBalance: 19820.11,
    totalEarnedHL: 19820.11,
    todayWebScore: 6850,
    todayDiscordScore: 410,
  },
  {
    discordId: '662819203847561234',
    username: 'PixelVanguard',
    avatar: null,
    walletAddress: '',
    hlBalance: 8410.75,
    totalEarnedHL: 8410.75,
    todayWebScore: 3100,
    todayDiscordScore: 190,
  },
  {
    discordId: '551928374650192837',
    username: 'ArcadeKnight',
    avatar: null,
    walletAddress: '',
    hlBalance: 5120.0,
    totalEarnedHL: 5120.0,
    todayWebScore: 1950,
    todayDiscordScore: 120,
  },
];

const sessions = new Map();

app.get('/auth/discord', (_req, res) => {
  loggedIn = true;
  res.redirect('/');
});

app.post('/auth/logout', (_req, res) => {
  loggedIn = false;
  res.json({ ok: true });
});

app.get('/auth/google', (_req, res) => {
  loggedIn = true;
  res.redirect('/');
});

app.get('/api/my-rewards', (_req, res) => {
  if (!loggedIn) return res.status(401).json({ error: 'Login required.' });
  res.json({
    rewards: [
      { season: 1, day: 13, webScore: 3800, discordScore: 250, earnedHL: 2410.55 },
      { season: 1, day: 12, webScore: 2950, discordScore: 180, earnedHL: 1890.25 },
    ],
  });
});

app.get('/api/auth/providers', (_req, res) => {
  res.json({ discord: true, google: true });
});

app.get('/api/me', (_req, res) => {
  if (!loggedIn) return res.json({ authenticated: false, user: null });
  return res.json({ authenticated: true, user: demoUsers[0] });
});

app.post('/api/wallet', (req, res) => {
  if (!loggedIn) return res.status(401).json({ error: 'Login required.' });
  const raw = typeof req.body?.walletAddress === 'string' ? req.body.walletAddress.trim() : '';
  if (raw !== '' && !EVM_ADDRESS_REGEX.test(raw)) {
    return res.status(400).json({ error: 'Invalid EVM wallet address. Expected 0x followed by 40 hex chars.' });
  }
  demoUsers[0].walletAddress = raw;
  return res.json({ ok: true, walletAddress: raw });
});

app.get('/api/season', (_req, res) => {
  const next = new Date();
  next.setUTCHours(2, 30, 0, 0);
  if (next.getTime() <= Date.now()) next.setUTCDate(next.getUTCDate() + 1);

  res.json({
    ...season,
    daysLeft: Math.max(0, season.totalSeasonDays - season.currentDay + 1),
    nextEmissionUtc: next.toISOString(),
  });
});

app.get('/api/leaderboard', (_req, res) => {
  const totalWeb = demoUsers.reduce((acc, u) => acc + u.todayWebScore, 0);
  const totalDiscord = demoUsers.reduce((acc, u) => acc + u.todayDiscordScore, 0);

  const leaderboard = demoUsers
    .map((u) => {
      const estWeb = totalWeb > 0 ? (u.todayWebScore / totalWeb) * season.dailyWebGamePool : 0;
      const estDiscord = totalDiscord > 0 ? (u.todayDiscordScore / totalDiscord) * season.dailyDiscordPool : 0;
      return {
        discordId: u.discordId,
        username: u.username,
        avatar: u.avatar,
        todayWebScore: u.todayWebScore,
        todayDiscordScore: u.todayDiscordScore,
        totalScoreToday: u.todayWebScore + u.todayDiscordScore,
        estimatedHL: round4(estWeb + estDiscord),
      };
    })
    .sort((a, b) => b.totalScoreToday - a.totalScoreToday);

  res.json({
    totalWebScoreToday: totalWeb,
    totalDiscordScoreToday: totalDiscord,
    leaderboard,
    recentEmissions: [],
  });
});

app.post('/api/game/start', (req, res) => {
  if (!loggedIn) return res.status(401).json({ error: 'Login required.' });
  const { gameId } = req.body || {};
  if (gameId !== 'game1' && gameId !== 'game2') {
    return res.status(400).json({ error: 'Invalid gameId.' });
  }
  const sessionId = crypto.randomUUID();
  const startedAt = Date.now();
  sessions.set(sessionId, { sessionId, gameId, startedAt, used: false });
  res.status(201).json({ sessionId, gameId, startedAt: new Date(startedAt).toISOString(), minDurationMs: 5000 });
});

app.post('/api/game/submit', (req, res) => {
  if (!loggedIn) return res.status(401).json({ error: 'Login required.' });
  const { sessionId, gameId, score } = req.body || {};
  const sess = sessions.get(sessionId);
  if (!sess) return res.status(404).json({ error: 'Session not found.' });
  if (sess.used) return res.status(409).json({ error: 'Session already used.' });
  if (sess.gameId !== gameId) return res.status(400).json({ error: 'gameId mismatch.' });

  const durationMs = Date.now() - sess.startedAt;
  if (durationMs < 5000) {
    return res.status(400).json({ error: `Play duration too short (${durationMs}ms). Minimum required is 5000ms.` });
  }

  sess.used = true;
  const pts = Math.floor(Number(score) || 0);
  demoUsers[0].todayWebScore += pts;
  res.json({
    ok: true,
    sessionId,
    gameId,
    verifiedScore: pts,
    durationMs,
    todayWebScore: demoUsers[0].todayWebScore,
  });
});

app.get('/api/preview/discord-report', (_req, res) => {
  const settlement = calculateEmissionSettlement(demoUsers, season);
  const report = formatEmissionReport({
    season: season.seasonNumber,
    day: season.currentDay,
    daysLeft: season.totalSeasonDays - season.currentDay,
    date: new Date(),
    totalEmission: settlement.totalEmission,
    discordAllocation: settlement.discordAllocation,
    webAllocation: settlement.webAllocation,
    remainingSupply: settlement.remainingSupplyAfter,
    topGamers: settlement.topGamers,
  });
  res.type('text/plain').send(report);
});

app.listen(PORT, () => {
  console.log(`[HL Arcade PREVIEW] Interactive demo running at http://localhost:${PORT}`);
});
