'use strict';

let nextEmissionIso = null;

function updateCountdown() {
  if (!nextEmissionIso) return;
  const diff = Math.max(0, new Date(nextEmissionIso).getTime() - Date.now());
  const hrs = String(Math.floor(diff / 3600000)).padStart(2, '0');
  const mins = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
  const secs = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
  document.getElementById('emissionCountdown').textContent = `${hrs}:${mins}:${secs}`;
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

async function loadEmissionLeaderboard() {
  const res = await fetch('/api/leaderboard');
  const data = await res.json();
  const tbody = document.getElementById('emissionLbBody');

  if (!data.leaderboard || data.leaderboard.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">No verified scores recorded today yet.</td></tr>';
    return;
  }

  tbody.innerHTML = data.leaderboard
    .map(
      (row, idx) => `
      <tr>
        <td class="mono-value">#${idx + 1}</td>
        <td>
          <div class="player-cell">
            ${HLShared.renderAvatar(row.avatar, row.username)}
            <span>${HLShared.escapeHtml(row.username)}</span>
          </div>
        </td>
        <td class="mono-value">${Number(row.todayWebScore).toLocaleString()}</td>
        <td class="mono-value">${Number(row.todayDiscordScore).toLocaleString()}</td>
        <td class="mono-value">${Number(row.totalScoreToday).toLocaleString()}</td>
        <td class="mono-value accent-cyan">${HLShared.formatHL(row.estimatedHL)} HL</td>
      </tr>
    `
    )
    .join('');
}

(async () => {
  await HLShared.initAuthHeader();
  await Promise.all([loadSeason(), loadEmissionLeaderboard()]);
  updateCountdown();
  setInterval(updateCountdown, 1000);
  setInterval(loadEmissionLeaderboard, 30000);
  document.getElementById('refreshEmissionLbBtn').addEventListener('click', loadEmissionLeaderboard);
})();
