'use strict';

/**
 * Active game sessions keyed by gameId ("game1" | "game2").
 * Populated by startGameSession(gameId) and consumed by submitGameScore(gameId, score).
 */
const activeSessions = {
  game1: null,
  game2: null,
};

let currentUser = null;
let nextEmissionIso = null;
let selectedGameLeaderboard = 'game1';
const GAME_NAMES = {
  game1: 'Snake Phobia',
  game2: 'Space Shooter',
};

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 3500);
}

function formatHL(value) {
  return Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

/**
 * Plug-and-play helper #1: Start a verified game session before gameplay begins.
 * Call this when the player clicks "Play" in your game.
 *
 * @param {'game1'|'game2'} gameId
 * @returns {Promise<{ sessionId: string, gameId: string, startedAt: string, minDurationMs: number }>}
 */
async function startGameSession(gameId) {
  const res = await fetch('/api/game/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ gameId }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to start game session');
  }

  activeSessions[gameId] = data;
  return data;
}

/**
 * Plug-and-play helper #2: Submit a score at the end of a game round.
 * Automatically uses the active sessionId for `gameId` (or pass explicit sessionId).
 *
 * @param {'game1'|'game2'} gameId
 * @param {number} score
 * @param {string} [explicitSessionId]
 * @returns {Promise<object>}
 */
async function submitGameScore(gameId, score, explicitSessionId) {
  const sessionId = explicitSessionId || activeSessions[gameId]?.sessionId;
  if (!sessionId) {
    throw new Error(`No active session for ${gameId}. Call startGameSession('${gameId}') first.`);
  }

  const res = await fetch('/api/game/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ sessionId, gameId, score }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Score submission rejected');
  }

  activeSessions[gameId] = null;
  await Promise.all([loadProfile(), loadLeaderboard()]);
  return data;
}

// Expose globally for easy integration with external game scripts
window.startGameSession = startGameSession;
window.submitGameScore = submitGameScore;

async function loadProfile() {
  const res = await fetch('/api/me', { credentials: 'include' });
  const data = await res.json();

  const authSection = document.getElementById('authSection');
  const avatarEl = document.getElementById('userAvatar');
  const userNameEl = document.getElementById('userName');
  const userSubEl = document.getElementById('userSubtitle');
  const balanceEl = document.getElementById('userBalance');
  const webScoreEl = document.getElementById('todayWebScore');
  const discordScoreEl = document.getElementById('todayDiscordScore');
  const totalEarnedEl = document.getElementById('totalEarnedHL');
  const walletInput = document.getElementById('walletInput');
  const saveWalletBtn = document.getElementById('saveWalletBtn');

  const linkDiscordBtn = document.getElementById('linkDiscordBtn');

  if (!data.authenticated || !data.user) {
    currentUser = null;
    let providers = { discord: true, google: false, emailOtp: false };
    try {
      const pRes = await fetch('/api/auth/providers');
      if (pRes.ok) providers = await pRes.json();
    } catch {
      // ignore
    }
    authSection.innerHTML = `
      ${providers.google ? '<a href="/auth/google" class="btn btn-google">Login with Gmail</a>' : ''}
      ${providers.emailOtp ? '<button type="button" class="btn btn-google" id="openEmailOtpBtn">Login with Email</button>' : ''}
      <a href="/auth/discord" class="btn btn-discord">Login with Discord</a>
    `;
    const otpBtn = document.getElementById('openEmailOtpBtn');
    if (otpBtn) {
      otpBtn.addEventListener('click', () => {
        document.getElementById('emailOtpModal').classList.remove('hidden');
      });
    }
    avatarEl.classList.add('hidden');
    linkDiscordBtn.classList.add('hidden');
    userNameEl.textContent = 'Connect Gmail or Discord to Play';
    userSubEl.textContent = 'Sign in to track your scores and earn daily HL Tokens.';
    balanceEl.textContent = '0.0000 HL';
    webScoreEl.textContent = '0';
    discordScoreEl.textContent = '0';
    totalEarnedEl.textContent = '0.0000 HL';
    walletInput.disabled = true;
    saveWalletBtn.disabled = true;
    renderRewardHistory([]);
    return;
  }

  currentUser = data.user;
  authSection.innerHTML = `
    <span class="muted">${escapeHtml(currentUser.username)}</span>
    <button class="btn btn-ghost" id="logoutBtn">Logout</button>
  `;
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST', credentials: 'include' });
    window.location.reload();
  });

  if (currentUser.avatar) {
    avatarEl.src = currentUser.avatar;
    avatarEl.classList.remove('hidden');
  } else {
    avatarEl.classList.add('hidden');
  }

  userNameEl.textContent = currentUser.username;
  userSubEl.textContent = currentUser.discordId
    ? `Discord ID: ${currentUser.discordId}`
    : `Gmail: ${currentUser.email || 'Connected'}`;

  if (!currentUser.discordId) {
    linkDiscordBtn.classList.remove('hidden');
  } else {
    linkDiscordBtn.classList.add('hidden');
  }
  balanceEl.textContent = `${formatHL(currentUser.hlBalance)} HL`;
  webScoreEl.textContent = Number(currentUser.todayWebScore || 0).toLocaleString();
  discordScoreEl.textContent = Number(currentUser.todayDiscordScore || 0).toLocaleString();
  totalEarnedEl.textContent = `${formatHL(currentUser.totalEarnedHL)} HL`;

  walletInput.disabled = false;
  saveWalletBtn.disabled = false;
  if (document.activeElement !== walletInput) {
    walletInput.value = currentUser.walletAddress || '';
  }
  await loadMyRewards();
}

async function loadMyRewards() {
  try {
    const res = await fetch('/api/my-rewards', { credentials: 'include' });
    if (!res.ok) return renderRewardHistory([]);
    const data = await res.json();
    renderRewardHistory(data.rewards || []);
  } catch {
    renderRewardHistory([]);
  }
}

function renderRewardHistory(rewards) {
  const tbody = document.getElementById('rewardHistoryBody');
  if (!tbody) return;
  if (!currentUser) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">Sign in to view your daily HL payouts.</td></tr>';
    return;
  }
  if (!rewards || rewards.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">No daily emissions settled for your account yet.</td></tr>';
    return;
  }
  tbody.innerHTML = rewards
    .map(
      (r) => `
      <tr>
        <td class="mono-value">S${r.season} · Day ${r.day}</td>
        <td class="mono-value">${Number(r.webScore || 0).toLocaleString()}</td>
        <td class="mono-value">${Number(r.discordScore || 0).toLocaleString()}</td>
        <td class="mono-value accent-cyan">+${formatHL(r.earnedHL)} HL</td>
      </tr>
    `
    )
    .join('');
}

async function loadSeason() {
  const res = await fetch('/api/season');
  const s = await res.json();

  document.getElementById('seasonBadge').textContent = `SEASON ${s.seasonNumber} · DAY ${s.currentDay} / ${s.totalSeasonDays}`;
  document.getElementById('daysLeft').textContent = `${s.daysLeft} days`;
  document.getElementById('dailyWebPool').textContent = `${Number(s.dailyWebGamePool).toLocaleString()} HL`;
  document.getElementById('dailyDiscordPool').textContent = `${Number(s.dailyDiscordPool).toLocaleString()} HL`;
  document.getElementById('remainingSupply').textContent = `${Number(s.remainingSupply).toLocaleString()} HL`;
  nextEmissionIso = s.nextEmissionUtc;
}

async function loadLeaderboard() {
  const res = await fetch('/api/leaderboard');
  const data = await res.json();
  const tbody = document.getElementById('leaderboardBody');

  if (!data.leaderboard || data.leaderboard.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">No verified scores recorded today yet. Be the first!</td></tr>';
    return;
  }

  tbody.innerHTML = data.leaderboard
    .map(
      (row, idx) => `
      <tr>
        <td class="mono-value">#${idx + 1}</td>
        <td>
          <div class="player-cell">
            ${
              row.avatar
                ? `<img src="${escapeHtml(row.avatar)}" class="mini-avatar" alt="" />`
                : '<span class="mini-avatar"></span>'
            }
            <span>${escapeHtml(row.username)}</span>
          </div>
        </td>
        <td class="mono-value">${Number(row.todayWebScore).toLocaleString()}</td>
        <td class="mono-value">${Number(row.todayDiscordScore).toLocaleString()}</td>
        <td class="mono-value">${Number(row.totalScoreToday).toLocaleString()}</td>
        <td class="mono-value accent-cyan">${formatHL(row.estimatedHL)} HL</td>
      </tr>
    `
    )
    .join('');
}

async function loadGameLeaderboard(gameId = selectedGameLeaderboard) {
  selectedGameLeaderboard = gameId;
  document.querySelectorAll('.game-tab-btn').forEach((btn) => {
    const active = btn.dataset.gameId === gameId;
    btn.className = `btn ${active ? 'btn-primary' : 'btn-ghost'} btn-sm game-tab-btn`;
  });

  const tbody = document.getElementById('gameLeaderboardBody');
  if (!tbody) return;

  try {
    const res = await fetch(`/api/leaderboard/game/${encodeURIComponent(gameId)}`);
    const data = await res.json();
    if (!data.leaderboard || data.leaderboard.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-cell">No verified scores for ${GAME_NAMES[gameId] || gameId} yet.</td></tr>`;
      return [];
    }

    tbody.innerHTML = data.leaderboard
      .map(
        (row, idx) => `
        <tr>
          <td class="mono-value">#${idx + 1}</td>
          <td>
            <div class="player-cell">
              ${
                row.avatar
                  ? `<img src="${escapeHtml(row.avatar)}" class="mini-avatar" alt="" />`
                  : `<span class="mini-avatar avatar-fallback">${escapeHtml((row.username || 'P').trim().charAt(0).toUpperCase())}</span>`
              }
              <span>${escapeHtml(row.username)}</span>
            </div>
          </td>
          <td class="mono-value accent-cyan">${Number(row.bestScore).toLocaleString()}</td>
          <td class="mono-value">${Number(row.totalScore).toLocaleString()}</td>
          <td class="mono-value">${Number(row.plays).toLocaleString()}</td>
        </tr>
      `
      )
      .join('');
    return data.leaderboard;
  } catch {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">Failed to load game leaderboard.</td></tr>';
    return [];
  }
}

function updateCountdown() {
  if (!nextEmissionIso) return;
  const diff = Math.max(0, new Date(nextEmissionIso).getTime() - Date.now());
  const hrs = String(Math.floor(diff / 3600000)).padStart(2, '0');
  const mins = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
  const secs = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
  document.getElementById('emissionCountdown').textContent = `${hrs}:${mins}:${secs}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bindEvents() {
  document.getElementById('walletForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('walletInput');
    const feedback = document.getElementById('walletFeedback');
    feedback.textContent = '';
    feedback.className = 'form-feedback';

    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ walletAddress: input.value.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        feedback.textContent = data.error || 'Failed to save wallet.';
        feedback.classList.add('err');
        return;
      }
      feedback.textContent = data.walletAddress ? 'EVM wallet bound successfully!' : 'Wallet cleared.';
      feedback.classList.add('ok');
      showToast('Wallet address updated.');
    } catch (err) {
      feedback.textContent = err.message;
      feedback.classList.add('err');
    }
  });

  document.querySelectorAll('.play-game-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!currentUser) {
        showToast('Please log in first to play and earn HL!');
        return;
      }
      const gameTitle = btn.dataset.gameTitle;
      const gameUrl = btn.dataset.gameUrl;
      document.getElementById('gameScoreBanner').classList.add('hidden');
      document.getElementById('gameModalLeaderboardWrap').classList.add('hidden');
      document.getElementById('gameModalTitle').textContent = gameTitle;
      document.getElementById('gameFrame').src = gameUrl;
      document.getElementById('gameModal').classList.remove('hidden');
    });
  });

  const closeGameModal = () => {
    document.getElementById('gameModal').classList.add('hidden');
    document.getElementById('gameFrame').src = 'about:blank';
  };
  document.getElementById('closeGameModalBtn').addEventListener('click', closeGameModal);
  document.getElementById('playAgainCloseBtn').addEventListener('click', closeGameModal);

  document.querySelectorAll('.game-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => loadGameLeaderboard(btn.dataset.gameId));
  });

  // Email OTP Modal Events
  document.getElementById('closeOtpModalBtn').addEventListener('click', () => {
    document.getElementById('emailOtpModal').classList.add('hidden');
  });

  document.getElementById('sendOtpBtn').addEventListener('click', async () => {
    const email = document.getElementById('otpEmailInput').value.trim();
    const feedback = document.getElementById('otpFeedback');
    feedback.textContent = '';
    try {
      const res = await fetch('/auth/email/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        feedback.textContent = data.error || 'Failed to send code.';
        feedback.className = 'form-feedback err';
        return;
      }
      document.getElementById('otpVerifyRow').classList.remove('hidden');
      feedback.textContent = '6-digit code sent! Check your Gmail inbox.';
      feedback.className = 'form-feedback ok';
    } catch (err) {
      feedback.textContent = err.message;
      feedback.className = 'form-feedback err';
    }
  });

  document.getElementById('verifyOtpBtn').addEventListener('click', async () => {
    const email = document.getElementById('otpEmailInput').value.trim();
    const otp = document.getElementById('otpCodeInput').value.trim();
    const feedback = document.getElementById('otpFeedback');
    try {
      const res = await fetch('/auth/email/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        feedback.textContent = data.error || 'Invalid code.';
        feedback.className = 'form-feedback err';
        return;
      }
      window.location.reload();
    } catch (err) {
      feedback.textContent = err.message;
      feedback.className = 'form-feedback err';
    }
  });

  window.addEventListener('message', async (event) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || !msg.type || !msg.gameId) return;

    const statusEl = document.getElementById(`status-${msg.gameId}`);
    if (msg.type === 'HL_GAME_START') {
      document.getElementById('gameScoreBanner').classList.add('hidden');
      document.getElementById('gameModalLeaderboardWrap').classList.add('hidden');
      try {
        const session = await startGameSession(msg.gameId);
        if (statusEl) statusEl.textContent = `Playing (${session.sessionId.slice(0, 8)}...)`;
      } catch (err) {
        showToast(err.message);
      }
    } else if (msg.type === 'HL_GAME_OVER') {
      try {
        const result = await submitGameScore(msg.gameId, msg.score);
        if (statusEl) statusEl.textContent = `Score Submitted! +${result.verifiedScore} pts (Today: ${result.todayWebScore})`;
        showToast(`Score Submitted! +${result.verifiedScore} pts`);

        // Show "Score Submitted" banner + this game's leaderboard inside the modal
        const banner = document.getElementById('gameScoreBanner');
        const bannerText = document.getElementById('gameScoreBannerText');
        bannerText.textContent = ` +${result.verifiedScore} pts added to ${GAME_NAMES[msg.gameId] || msg.gameId}.`;
        banner.classList.remove('hidden');

        const lbRows = await loadGameLeaderboard(msg.gameId);
        const lbWrap = document.getElementById('gameModalLeaderboardWrap');
        const lbTitle = document.getElementById('gameModalLbTitle');
        const lbList = document.getElementById('gameModalLbList');
        lbTitle.textContent = `${(GAME_NAMES[msg.gameId] || msg.gameId).toUpperCase()} TOP SCORES`;
        lbList.innerHTML = (lbRows || [])
          .slice(0, 6)
          .map(
            (r, i) =>
              `<div class="modal-lb-item"><span>#${i + 1} ${escapeHtml(r.username)}</span><strong class="accent-cyan">${Number(r.bestScore).toLocaleString()}</strong></div>`
          )
          .join('');
        lbWrap.classList.remove('hidden');
      } catch (err) {
        if (statusEl) statusEl.textContent = err.message;
        showToast(err.message);
      }
    }
  });

  document.getElementById('refreshLeaderboardBtn').addEventListener('click', loadLeaderboard);
}

async function init() {
  bindEvents();
  await Promise.all([loadProfile(), loadSeason(), loadLeaderboard(), loadGameLeaderboard('game1')]);
  updateCountdown();
  setInterval(updateCountdown, 1000);
  setInterval(loadLeaderboard, 30000);
}

init().catch((err) => console.error('Dashboard init error:', err));
