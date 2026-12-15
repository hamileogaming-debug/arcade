'use strict';

async function loadPlayersLeaderboard() {
  const res = await fetch('/api/leaderboard/players');
  const data = await res.json();
  const tbody = document.getElementById('playersLbBody');

  if (!data.players || !data.players.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">No players registered yet.</td></tr>';
    return;
  }

  tbody.innerHTML = data.players
    .map(
      (p, idx) => `
      <tr>
        <td class="mono-value accent-cyan">#${idx + 1}</td>
        <td>
          <div class="player-cell">
            ${HLShared.renderAvatar(p.avatar, p.username)}
            <span>${HLShared.escapeHtml(p.username)}</span>
          </div>
        </td>
        <td class="mono-value muted">${p.walletAddress ? HLShared.escapeHtml(p.walletAddress) : 'Not bound'}</td>
        <td class="mono-value">${Number(p.todayPoints || 0).toLocaleString()}</td>
        <td class="mono-value accent-cyan" style="text-align:right;">${HLShared.formatHL(p.totalEarnedHL)} HL</td>
      </tr>
    `
    )
    .join('');
}

(async () => {
  await HLShared.initAuthHeader();
  await loadPlayersLeaderboard();
  document.getElementById('refreshPlayersBtn').addEventListener('click', loadPlayersLeaderboard);
})();
