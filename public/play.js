'use strict';

const GAMES = {
  game1: {
    id: 'game1',
    name: 'Snake Phobia',
    genre: 'ARCADE · HL WEB POOL',
    url: '/games/game1/snake-phobia/index.html',
  },
  game2: {
    id: 'game2',
    name: 'Space Shooter',
    genre: 'SHOOTER · HL WEB POOL',
    url: '/games/game2/space-shooter/index.html',
  },
};

const params = new URLSearchParams(window.location.search);
const gameId = GAMES[params.get('game')] ? params.get('game') : 'game1';
const gameInfo = GAMES[gameId];

let currentUser = null;
let activeSessionId = null;
let allRows = [];
let currentPage = 1;
const PAGE_SIZE = 10;

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 3500);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderAvatar(avatar, username) {
  if (avatar) {
    return `<img src="${escapeHtml(avatar)}" class="mini-avatar" alt="${escapeHtml(username)}" />`;
  }
  const letter = escapeHtml((username || 'P').trim().charAt(0).toUpperCase() || 'P');
  return `<span class="mini-avatar avatar-fallback">${letter}</span>`;
}

async function loadAuth() {
  const res = await fetch('/api/me', { credentials: 'include' });
  const data = await res.json();
  const authSection = document.getElementById('authSection');
  const statusEl = document.getElementById('playStatusText');

  if (!data.authenticated || !data.user) {
    currentUser = null;
    authSection.innerHTML = `<a href="/auth/discord" class="btn btn-discord">Login with Discord</a>`;
    statusEl.textContent = 'PRACTICE MODE — LOG IN TO SUBMIT SCORES FOR HL';
    return;
  }

  currentUser = data.user;
  authSection.innerHTML = `
    <span class="muted">${escapeHtml(currentUser.username)}</span>
    <a href="/" class="btn btn-ghost btn-sm">Dashboard</a>
  `;
  statusEl.textContent = 'READY WHEN YOU ARE — START PLAYING TO SUBMIT SCORE';
}

async function loadGameLeaderboard() {
  const res = await fetch(`/api/leaderboard/game/${encodeURIComponent(gameId)}?period=daily`);
  const data = await res.json();

  document.getElementById('statPlays').textContent = Number(data.totalPlays || 0).toLocaleString();
  document.getElementById('statDailyBest').textContent = Number(data.dailyBest || 0).toLocaleString();
  document.getElementById('statYourBest').textContent =
    data.yourBest !== null && data.yourBest !== undefined ? Number(data.yourBest).toLocaleString() : '—';

  allRows = data.leaderboard || [];
  renderTablePage(1);
}

function renderTablePage(page) {
  const totalPages = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const slice = allRows.slice(start, start + PAGE_SIZE);

  const tbody = document.getElementById('dailyGameLbBody');
  if (!slice.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-cell">No verified scores for ${escapeHtml(gameInfo.name)} today yet. Be the first!</td></tr>`;
  } else {
    tbody.innerHTML = slice
      .map(
        (r, i) => `
        <tr>
          <td class="mono-value accent-cyan">${start + i + 1}</td>
          <td>
            <div class="player-cell">
              ${renderAvatar(r.avatar, r.username)}
              <span>${escapeHtml(r.username)}</span>
            </div>
          </td>
          <td class="mono-value">${Number(r.plays).toLocaleString()}</td>
          <td class="mono-value" style="text-align:right;">${Number(r.bestScore).toLocaleString()}</td>
        </tr>
      `
      )
      .join('');
  }

  document.getElementById('pageIndicator').textContent = `Page ${currentPage} of ${totalPages}`;
  document.getElementById('prevPageBtn').disabled = currentPage <= 1;
  document.getElementById('nextPageBtn').disabled = currentPage >= totalPages;
}

async function startSession() {
  if (!currentUser) return;
  const res = await fetch('/api/game/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ gameId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to start session');
  activeSessionId = data.sessionId;
  document.getElementById('playStatusText').textContent = `PLAYING — SESSION ACTIVE (${activeSessionId.slice(0, 8)}...)`;
}

async function submitScore(score) {
  if (!currentUser || !activeSessionId) return;
  const res = await fetch('/api/game/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ sessionId: activeSessionId, gameId, score }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Score submission rejected');
  activeSessionId = null;

  document.getElementById('playStatusText').textContent = `SCORE SUBMITTED! (+${data.verifiedScore} pts)`;
  showToast(`Score Submitted! +${data.verifiedScore} pts`);
  await loadGameLeaderboard();
}

function initPage() {
  document.title = `${gameInfo.name} — HL Arcade`;
  document.getElementById('playGameTitle').textContent = gameInfo.name.toUpperCase();
  document.getElementById('gameGenreBadge').textContent = gameInfo.genre;
  document.getElementById('lbGameHeading').textContent = gameInfo.name.toUpperCase();

  const frame = document.getElementById('gameStageFrame');
  frame.src = gameInfo.url;
  // Auto-fit iframe height to its content so there is only ONE page scroll
  frame.addEventListener('load', () => {
    try {
      const doc = frame.contentDocument || frame.contentWindow?.document;
      if (doc) {
        const h = Math.max(700, doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0);
        document.getElementById('stageWrap').style.height = `${h}px`;
      }
    } catch {
      // Fallback height already set in CSS
    }
  });

  document.getElementById('fullscreenBtn').addEventListener('click', () => {
    const stage = document.getElementById('stageWrap');
    if (stage.requestFullscreen) stage.requestFullscreen();
  });

  document.getElementById('refreshGameLbBtn').addEventListener('click', loadGameLeaderboard);
  document.getElementById('prevPageBtn').addEventListener('click', () => renderTablePage(currentPage - 1));
  document.getElementById('nextPageBtn').addEventListener('click', () => renderTablePage(currentPage + 1));

  window.addEventListener('message', async (event) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'HL_RESIZE' && typeof msg.height === 'number') {
      document.getElementById('stageWrap').style.height = `${Math.max(700, msg.height + 16)}px`;
      return;
    }

    if (msg.gameId !== gameId) return;

    try {
      if (msg.type === 'HL_GAME_START') {
        if (!currentUser) {
          document.getElementById('playStatusText').textContent = 'PRACTICE MODE — LOG IN TO SUBMIT SCORES FOR HL';
          return;
        }
        await startSession();
      } else if (msg.type === 'HL_GAME_OVER') {
        if (!currentUser) {
          document.getElementById('playStatusText').textContent = `PRACTICE SCORE (${Number(msg.score || 0).toLocaleString()}) NOT SUBMITTED — LOG IN TO EARN HL`;
          showToast('Log in to submit your score and earn HL!');
          return;
        }
        await submitScore(msg.score);
      }
    } catch (err) {
      document.getElementById('playStatusText').textContent = err.message;
      showToast(err.message);
    }
  });
}

(async () => {
  initPage();
  await Promise.all([loadAuth(), loadGameLeaderboard()]);
})();
