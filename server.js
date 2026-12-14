'use strict';

require('dotenv').config();

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const cron = require('node-cron');

const {
  User,
  GameSession,
  DailyEmissionLog,
  UserRewardLog,
  EVM_ADDRESS_REGEX,
  round4,
} = require('./models');
const { ensureSeasonConfig, runDailyEmission } = require('./emission-engine');
const { DiscordReporter } = require('./discord-reporter');

const PORT = Number(process.env.PORT) || 3000;
const MIN_GAME_DURATION_MS = Number(process.env.MIN_GAME_DURATION_MS) || 5000;
const MAX_SCORES = {
  game1: Number(process.env.MAX_SCORE_GAME1) || 100000,
  game2: Number(process.env.MAX_SCORE_GAME2) || 100000,
};
const VALID_GAME_IDS = new Set(['game1', 'game2']);
const EMISSION_CRON_UTC = process.env.EMISSION_CRON_UTC || '0 2 * * *';

const app = express();
const discordReporter = new DiscordReporter();

// Security & middleware
app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https://cdn.discordapp.com', 'https://lh3.googleusercontent.com'],
        frameSrc: ["'self'"],
        connectSrc: ["'self'"],
      },
    },
  })
);
app.use(
  cors({
    origin: process.env.FRONTEND_URL || true,
    credentials: true,
  })
);
app.use(express.json({ limit: '64kb' }));

app.use(
  session({
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);

const gameLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many game requests. Please slow down.' },
});

// Serve static frontend (including /games/game1 and /games/game2)
app.use(express.static(path.join(__dirname, 'public')));

// ─── Auth Helpers ─────────────────────────────────────────────────────────────

function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({ error: 'Authentication required. Please log in with Google or Discord.' });
  }
  return next();
}

function requireAdmin(req, res, next) {
  const configuredSecret = process.env.ADMIN_SECRET;
  if (!configuredSecret) {
    return res.status(503).json({ error: 'ADMIN_SECRET is not configured on the server.' });
  }

  const headerSecret =
    req.get('x-admin-secret') ||
    (req.get('authorization')?.startsWith('Bearer ') ? req.get('authorization').slice(7).trim() : '');

  if (!headerSecret) {
    return res.status(403).json({ error: 'Missing admin secret.' });
  }

  const a = Buffer.from(headerSecret);
  const b = Buffer.from(configuredSecret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'Invalid admin secret.' });
  }

  return next();
}

function getNextUtcCronTimestamp(cronExpr) {
  const parts = String(cronExpr).trim().split(/\s+/);
  const minute = Number.isInteger(Number(parts[0])) ? Number(parts[0]) : 0;
  const hour = Number.isInteger(Number(parts[1])) ? Number(parts[1]) : 2;

  const now = new Date();
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute, 0, 0)
  );
  if (next.getTime() <= now.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.toISOString();
}

// ─── Discord OAuth2 Routes (Login & Link) ─────────────────────────────────────

app.get('/auth/discord', (req, res) => {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const callbackUrl = process.env.DISCORD_CALLBACK_URL;

  if (!clientId || !callbackUrl || clientId === 'your_discord_client_id') {
    return res.status(503).json({
      error: 'Discord OAuth2 is not configured. Set DISCORD_CLIENT_ID and DISCORD_CALLBACK_URL in .env.',
    });
  }

  const state = crypto.randomBytes(16).toString('hex');
  req.session.oauthState = state;
  req.session.oauthMode = req.query.link === '1' && req.session.userId ? 'link' : 'login';

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    response_type: 'code',
    scope: 'identify',
    state,
  });

  return res.redirect(`https://discord.com/api/oauth2/authorize?${params.toString()}`);
});

app.get('/auth/discord/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code || !state || state !== req.session.oauthState) {
      return res.status(400).send('Invalid OAuth2 state or missing authorization code.');
    }
    const mode = req.session.oauthMode || 'login';
    delete req.session.oauthState;
    delete req.session.oauthMode;

    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code: String(code),
        redirect_uri: process.env.DISCORD_CALLBACK_URL,
      }),
    });

    if (!tokenRes.ok) {
      return res.status(502).send('Failed to exchange Discord authorization code.');
    }

    const tokenData = await tokenRes.json();
    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userRes.ok) {
      return res.status(502).send('Failed to fetch Discord user profile.');
    }

    const discordUser = await userRes.json();
    const displayUsername = discordUser.global_name || discordUser.username;
    const avatarUrl = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png`
      : null;

    if (mode === 'link' && req.session.userId) {
      const existingOwner = await User.findOne({ discordId: discordUser.id }).lean();
      if (existingOwner && String(existingOwner._id) !== String(req.session.userId)) {
        return res.status(409).send('This Discord account is already linked to another HL Arcade profile.');
      }
      await User.findByIdAndUpdate(req.session.userId, {
        $set: {
          discordId: discordUser.id,
          ...(avatarUrl ? { avatar: avatarUrl } : {}),
        },
      });
      return res.redirect(process.env.FRONTEND_URL || '/');
    }

    const user = await User.findOneAndUpdate(
      { discordId: discordUser.id },
      {
        $set: {
          username: displayUsername,
          avatar: avatarUrl,
        },
        $setOnInsert: {
          discordId: discordUser.id,
          hlBalance: 0,
          totalEarnedHL: 0,
          todayWebScore: 0,
          todayDiscordScore: 0,
        },
      },
      { upsert: true, new: true }
    );

    req.session.userId = String(user._id);
    req.session.discordId = user.discordId;
    return res.redirect(process.env.FRONTEND_URL || '/');
  } catch (err) {
    console.error('[Discord OAuth2] Callback error:', err);
    return res.status(500).send('Discord authentication error.');
  }
});

// ─── Google (Gmail) OAuth2 Routes ─────────────────────────────────────────────

app.get('/auth/google', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const callbackUrl = process.env.GOOGLE_CALLBACK_URL;

  if (!clientId || !callbackUrl || clientId === 'your_google_client_id') {
    return res.status(503).json({
      error: 'Google OAuth2 is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CALLBACK_URL in .env.',
    });
  }

  const state = crypto.randomBytes(16).toString('hex');
  req.session.googleOauthState = state;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

app.get('/auth/google/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code || !state || state !== req.session.googleOauthState) {
      return res.status(400).send('Invalid Google OAuth2 state or missing code.');
    }
    delete req.session.googleOauthState;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code: String(code),
        redirect_uri: process.env.GOOGLE_CALLBACK_URL,
      }),
    });

    if (!tokenRes.ok) {
      return res.status(502).send('Failed to exchange Google authorization code.');
    }

    const tokenData = await tokenRes.json();
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userRes.ok) {
      return res.status(502).send('Failed to fetch Google user profile.');
    }

    const googleUser = await userRes.json();
    const displayName = googleUser.name || (googleUser.email ? googleUser.email.split('@')[0] : 'Player');

    const user = await User.findOneAndUpdate(
      { googleId: googleUser.id },
      {
        $set: {
          email: googleUser.email || null,
          username: displayName,
          avatar: googleUser.picture || null,
        },
        $setOnInsert: {
          googleId: googleUser.id,
          hlBalance: 0,
          totalEarnedHL: 0,
          todayWebScore: 0,
          todayDiscordScore: 0,
        },
      },
      { upsert: true, new: true }
    );

    req.session.userId = String(user._id);
    req.session.discordId = user.discordId || null;
    return res.redirect(process.env.FRONTEND_URL || '/');
  } catch (err) {
    console.error('[Google OAuth2] Callback error:', err);
    return res.status(500).send('Google authentication error.');
  }
});

app.post('/auth/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to log out.' });
    }
    res.clearCookie('connect.sid');
    return res.json({ ok: true });
  });
});

// ─── User Profile, Reward History & Wallet Binding ────────────────────────────

app.get('/api/me', async (req, res) => {
  try {
    if (!req.session?.userId) {
      return res.json({ authenticated: false, user: null });
    }

    const user = await User.findById(req.session.userId).lean();
    if (!user) {
      return res.json({ authenticated: false, user: null });
    }

    return res.json({
      authenticated: true,
      user: {
        userId: String(user._id),
        discordId: user.discordId || null,
        googleLinked: Boolean(user.googleId),
        email: user.email || null,
        username: user.username,
        avatar: user.avatar,
        walletAddress: user.walletAddress || '',
        hlBalance: round4(user.hlBalance),
        totalEarnedHL: round4(user.totalEarnedHL),
        todayWebScore: user.todayWebScore,
        todayDiscordScore: user.todayDiscordScore,
      },
    });
  } catch (err) {
    console.error('[API /api/me] Error:', err);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});

app.get('/api/my-rewards', requireAuth, async (req, res) => {
  try {
    const rewards = await UserRewardLog.find({ userId: req.session.userId })
      .sort({ season: -1, day: -1 })
      .limit(30)
      .lean();
    return res.json({ rewards });
  } catch (err) {
    console.error('[API /api/my-rewards] Error:', err);
    return res.status(500).json({ error: 'Failed to fetch reward history.' });
  }
});

app.post('/api/wallet', requireAuth, async (req, res) => {
  try {
    const raw = typeof req.body?.walletAddress === 'string' ? req.body.walletAddress.trim() : '';

    if (raw !== '' && !EVM_ADDRESS_REGEX.test(raw)) {
      return res.status(400).json({
        error: 'Invalid EVM wallet address. Expected 0x followed by 40 hexadecimal characters.',
      });
    }

    const updated = await User.findByIdAndUpdate(
      req.session.userId,
      { $set: { walletAddress: raw === '' ? null : raw } },
      { new: true, runValidators: true }
    ).lean();

    return res.json({
      ok: true,
      walletAddress: updated?.walletAddress || '',
    });
  } catch (err) {
    console.error('[API /api/wallet] Error:', err);
    return res.status(500).json({ error: 'Failed to update wallet address.' });
  }
});

// ─── Season & Live Leaderboard ────────────────────────────────────────────────

app.get('/api/season', async (_req, res) => {
  try {
    const config = await ensureSeasonConfig();
    const daysLeft = Math.max(0, config.totalSeasonDays - config.currentDay + 1);

    return res.json({
      seasonNumber: config.seasonNumber,
      currentDay: config.currentDay,
      totalSeasonDays: config.totalSeasonDays,
      daysLeft,
      totalSupply: config.totalSupply,
      remainingSupply: round4(config.remainingSupply),
      dailyWebGamePool: config.dailyWebGamePool,
      dailyDiscordPool: config.dailyDiscordPool,
      nextEmissionUtc: getNextUtcCronTimestamp(EMISSION_CRON_UTC),
    });
  } catch (err) {
    console.error('[API /api/season] Error:', err);
    return res.status(500).json({ error: 'Failed to fetch season config.' });
  }
});

app.get('/api/leaderboard', async (_req, res) => {
  try {
    const config = await ensureSeasonConfig();
    const activeUsers = await User.find({
      $or: [{ todayWebScore: { $gt: 0 } }, { todayDiscordScore: { $gt: 0 } }],
    })
      .select('discordId username avatar todayWebScore todayDiscordScore')
      .lean();

    const totalWeb = activeUsers.reduce((acc, u) => acc + (u.todayWebScore || 0), 0);
    const totalDiscord = activeUsers.reduce((acc, u) => acc + (u.todayDiscordScore || 0), 0);

    const leaderboard = activeUsers
      .map((u) => {
        const estWeb = totalWeb > 0 ? (u.todayWebScore / totalWeb) * config.dailyWebGamePool : 0;
        const estDiscord = totalDiscord > 0 ? (u.todayDiscordScore / totalDiscord) * config.dailyDiscordPool : 0;
        return {
          discordId: u.discordId || null,
          username: u.username,
          avatar: u.avatar,
          todayWebScore: u.todayWebScore,
          todayDiscordScore: u.todayDiscordScore,
          totalScoreToday: u.todayWebScore + u.todayDiscordScore,
          estimatedHL: round4(estWeb + estDiscord),
        };
      })
      .sort((a, b) => b.totalScoreToday - a.totalScoreToday)
      .slice(0, 20);

    const recentLogs = await DailyEmissionLog.find()
      .sort({ season: -1, day: -1 })
      .limit(5)
      .lean();

    return res.json({
      totalWebScoreToday: totalWeb,
      totalDiscordScoreToday: totalDiscord,
      leaderboard,
      recentEmissions: recentLogs,
    });
  } catch (err) {
    console.error('[API /api/leaderboard] Error:', err);
    return res.status(500).json({ error: 'Failed to fetch leaderboard.' });
  }
});

// ─── Secure Game Score Submission (Anti-Cheat) ────────────────────────────────

app.post('/api/game/start', requireAuth, gameLimiter, async (req, res) => {
  try {
    const { gameId } = req.body || {};
    if (!VALID_GAME_IDS.has(gameId)) {
      return res.status(400).json({ error: 'Invalid gameId. Expected "game1" or "game2".' });
    }

    const sessionId = crypto.randomUUID();
    const startedAt = new Date();

    await GameSession.create({
      sessionId,
      userId: req.session.userId,
      discordId: req.session.discordId || null,
      gameId,
      startedAt,
      endedAt: null,
      score: 0,
      verified: false,
    });

    return res.status(201).json({
      sessionId,
      gameId,
      startedAt: startedAt.toISOString(),
      minDurationMs: MIN_GAME_DURATION_MS,
    });
  } catch (err) {
    console.error('[API /api/game/start] Error:', err);
    return res.status(500).json({ error: 'Failed to start game session.' });
  }
});

app.post('/api/game/submit', requireAuth, gameLimiter, async (req, res) => {
  try {
    const { sessionId, gameId, score } = req.body || {};

    if (!sessionId || typeof sessionId !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid sessionId.' });
    }
    if (!VALID_GAME_IDS.has(gameId)) {
      return res.status(400).json({ error: 'Invalid gameId. Expected "game1" or "game2".' });
    }

    const numericScore = Number(score);
    if (!Number.isFinite(numericScore) || numericScore < 0) {
      return res.status(400).json({ error: 'Score must be a non-negative finite number.' });
    }

    const maxAllowed = MAX_SCORES[gameId] ?? 100000;
    if (numericScore > maxAllowed) {
      return res.status(400).json({
        error: `Score ${numericScore} exceeds maximum realistic cap (${maxAllowed}) for ${gameId}.`,
      });
    }

    const existing = await GameSession.findOne({ sessionId }).lean();
    if (!existing) {
      return res.status(404).json({ error: 'Game session not found.' });
    }
    if (String(existing.userId) !== String(req.session.userId)) {
      return res.status(403).json({ error: 'Game session does not belong to the logged-in user.' });
    }
    if (existing.gameId !== gameId) {
      return res.status(400).json({ error: 'gameId does not match the started session.' });
    }
    if (existing.verified || existing.endedAt) {
      return res.status(409).json({ error: 'Game session has already been submitted.' });
    }

    const now = new Date();
    const durationMs = now.getTime() - new Date(existing.startedAt).getTime();
    if (durationMs < MIN_GAME_DURATION_MS) {
      return res.status(400).json({
        error: `Play duration too short (${durationMs}ms). Minimum required is ${MIN_GAME_DURATION_MS}ms.`,
      });
    }

    const claimed = await GameSession.findOneAndUpdate(
      {
        sessionId,
        userId: req.session.userId,
        verified: false,
        endedAt: null,
      },
      {
        $set: {
          endedAt: now,
          score: Math.floor(numericScore),
          verified: true,
        },
      },
      { new: true }
    );

    if (!claimed) {
      return res.status(409).json({ error: 'Game session was already claimed.' });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.session.userId,
      { $inc: { todayWebScore: claimed.score } },
      { new: true }
    ).lean();

    return res.json({
      ok: true,
      sessionId: claimed.sessionId,
      gameId: claimed.gameId,
      verifiedScore: claimed.score,
      durationMs,
      todayWebScore: updatedUser?.todayWebScore ?? claimed.score,
    });
  } catch (err) {
    console.error('[API /api/game/submit] Error:', err);
    return res.status(500).json({ error: 'Failed to submit game score.' });
  }
});

// ─── hl-bot Bridge Endpoints ──────────────────────────────────────────────────

app.post('/api/bot/discord-score', requireAdmin, async (req, res) => {
  try {
    const { discordId, username, avatar, points } = req.body || {};
    if (!discordId || typeof discordId !== 'string') {
      return res.status(400).json({ error: 'discordId is required.' });
    }
    const pts = Number(points);
    if (!Number.isFinite(pts) || pts <= 0) {
      return res.status(400).json({ error: 'points must be a positive finite number.' });
    }

    const user = await User.findOneAndUpdate(
      { discordId: discordId.trim() },
      {
        $set: {
          ...(username ? { username: String(username).trim() } : {}),
          ...(avatar ? { avatar: String(avatar).trim() } : {}),
        },
        $setOnInsert: {
          discordId: discordId.trim(),
          username: username ? String(username).trim() : `Discord_${discordId.slice(-4)}`,
          hlBalance: 0,
          totalEarnedHL: 0,
          todayWebScore: 0,
        },
        $inc: { todayDiscordScore: Math.floor(pts) },
      },
      { upsert: true, new: true }
    ).lean();

    return res.json({
      ok: true,
      discordId: user.discordId,
      todayDiscordScore: user.todayDiscordScore,
    });
  } catch (err) {
    console.error('[Bot Bridge /api/bot/discord-score] Error:', err);
    return res.status(500).json({ error: 'Failed to record Discord score.' });
  }
});

app.get('/api/bot/user/:discordId', requireAdmin, async (req, res) => {
  try {
    const user = await User.findOne({ discordId: req.params.discordId }).lean();
    if (!user) {
      return res.status(404).json({ error: 'User not found in HL Arcade.' });
    }
    return res.json({
      discordId: user.discordId,
      username: user.username,
      hlBalance: round4(user.hlBalance),
      totalEarnedHL: round4(user.totalEarnedHL),
      todayWebScore: user.todayWebScore,
      todayDiscordScore: user.todayDiscordScore,
    });
  } catch (err) {
    console.error('[Bot Bridge /api/bot/user] Error:', err);
    return res.status(500).json({ error: 'Failed to fetch user.' });
  }
});

// ─── Admin Config & Emission Trigger ──────────────────────────────────────────

app.get('/api/admin/config', requireAdmin, async (_req, res) => {
  try {
    const config = await ensureSeasonConfig();
    return res.json(config);
  } catch (err) {
    console.error('[Admin Config GET] Error:', err);
    return res.status(500).json({ error: 'Failed to load season config.' });
  }
});

app.put('/api/admin/config', requireAdmin, async (req, res) => {
  try {
    const config = await ensureSeasonConfig();
    const {
      totalSeasonDays,
      totalSupply,
      remainingSupply,
      dailyWebGamePool,
      dailyDiscordPool,
      emissionChannelId,
    } = req.body || {};

    if (totalSeasonDays !== undefined) {
      const days = Number(totalSeasonDays);
      if (!Number.isInteger(days) || days < 1) {
        return res.status(400).json({ error: 'totalSeasonDays must be an integer >= 1.' });
      }
      config.totalSeasonDays = days;
    }
    if (totalSupply !== undefined) {
      const sup = Number(totalSupply);
      if (!Number.isFinite(sup) || sup < 0) {
        return res.status(400).json({ error: 'totalSupply must be >= 0.' });
      }
      config.totalSupply = sup;
    }
    if (remainingSupply !== undefined) {
      const rem = Number(remainingSupply);
      if (!Number.isFinite(rem) || rem < 0) {
        return res.status(400).json({ error: 'remainingSupply must be >= 0.' });
      }
      config.remainingSupply = rem;
    }
    if (dailyWebGamePool !== undefined) {
      const webPool = Number(dailyWebGamePool);
      if (!Number.isFinite(webPool) || webPool < 0) {
        return res.status(400).json({ error: 'dailyWebGamePool must be >= 0.' });
      }
      config.dailyWebGamePool = webPool;
    }
    if (dailyDiscordPool !== undefined) {
      const discPool = Number(dailyDiscordPool);
      if (!Number.isFinite(discPool) || discPool < 0) {
        return res.status(400).json({ error: 'dailyDiscordPool must be >= 0.' });
      }
      config.dailyDiscordPool = discPool;
    }
    if (typeof emissionChannelId === 'string') {
      config.emissionChannelId = emissionChannelId.trim();
    }

    await config.save();
    return res.json({ ok: true, config });
  } catch (err) {
    console.error('[Admin Config PUT] Error:', err);
    return res.status(500).json({ error: 'Failed to update season config.' });
  }
});

app.post('/api/admin/run-emission', requireAdmin, async (_req, res) => {
  try {
    const result = await runDailyEmission(discordReporter);
    return res.json(result);
  } catch (err) {
    console.error('[Admin Emission] Error:', err);
    return res.status(500).json({ error: err.message || 'Emission failed.' });
  }
});

// ─── Health & Auth Providers ─────────────────────────────────────────────────

app.get('/api/auth/providers', (_req, res) => {
  const discord = Boolean(
    process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_ID !== 'your_discord_client_id'
  );
  const google = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID !== 'your_google_client_id'
  );
  res.json({ discord, google });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mongoState: mongoose.connection.readyState,
    discordReady: discordReporter.ready,
  });
});

// ─── Bootstrap ────────────────────────────────────────────────────────────────

async function startServer() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('[Startup] MONGODB_URI is required in .env');
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  console.log('[MongoDB] Connected to MongoDB Atlas.');

  await ensureSeasonConfig();
  await discordReporter.start();

  if (cron.validate(EMISSION_CRON_UTC)) {
    cron.schedule(
      EMISSION_CRON_UTC,
      async () => {
        console.log(`[Cron] Triggering scheduled daily emission (${EMISSION_CRON_UTC} UTC)...`);
        try {
          const result = await runDailyEmission(discordReporter);
          console.log('[Cron] Daily emission result:', result.status, result.totalEmission ?? '');
        } catch (err) {
          console.error('[Cron] Daily emission failed:', err);
        }
      },
      { timezone: 'UTC' }
    );
    console.log(`[Cron] Daily emission scheduled for "${EMISSION_CRON_UTC}" UTC.`);
  } else {
    console.warn(`[Cron] Invalid EMISSION_CRON_UTC expression: "${EMISSION_CRON_UTC}"`);
  }

  app.listen(PORT, () => {
    console.log(`[HL Arcade] Server running at http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[Startup] Fatal error:', err);
    process.exit(1);
  });
}

module.exports = { app, startServer };
