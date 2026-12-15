'use strict';

async function loadProfilePage() {
  const user = await HLShared.initAuthHeader();
  const avatarEl = document.getElementById('userAvatar');
  const linkDiscordBtn = document.getElementById('linkDiscordBtn');
  const walletInput = document.getElementById('walletInput');
  const saveWalletBtn = document.getElementById('saveWalletBtn');

  if (!user) {
    walletInput.disabled = true;
    saveWalletBtn.disabled = true;
    return;
  }

  if (user.avatar) {
    avatarEl.src = user.avatar;
    avatarEl.classList.remove('hidden');
  }
  document.getElementById('userName').textContent = user.username;
  document.getElementById('userSubtitle').textContent = user.discordId
    ? `Discord ID: ${user.discordId}`
    : `Email: ${user.email || 'Connected'}`;

  if (!user.discordId) {
    linkDiscordBtn.classList.remove('hidden');
  }

  document.getElementById('userBalance').textContent = `${HLShared.formatHL(user.hlBalance)} HL`;
  document.getElementById('totalEarnedHL').textContent = `${HLShared.formatHL(user.totalEarnedHL)} HL`;
  document.getElementById('todayWebScore').textContent = Number(user.todayWebScore || 0).toLocaleString();
  document.getElementById('todayDiscordScore').textContent = Number(user.todayDiscordScore || 0).toLocaleString();
  walletInput.value = user.walletAddress || '';

  const [rewardsRes, statsRes] = await Promise.all([
    fetch('/api/my-rewards', { credentials: 'include' }),
    fetch('/api/me/game-stats', { credentials: 'include' }),
  ]);

  if (rewardsRes.ok) {
    const { rewards } = await rewardsRes.json();
    const tbody = document.getElementById('rewardHistoryBody');
    if (!rewards || !rewards.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">No daily emissions settled for your account yet.</td></tr>';
    } else {
      tbody.innerHTML = rewards
        .map(
          (r) => `
          <tr>
            <td class="mono-value">S${r.season} · Day ${r.day}</td>
            <td class="mono-value">${Number(r.webScore || 0).toLocaleString()}</td>
            <td class="mono-value">${Number(r.discordScore || 0).toLocaleString()}</td>
            <td class="mono-value accent-cyan">+${HLShared.formatHL(r.earnedHL)} HL</td>
          </tr>
        `
        )
        .join('');
    }
  }

  if (statsRes.ok) {
    const { stats } = await statsRes.json();
    const g1 = stats.game1 || { todayScore: 0, bestScore: 0, plays: 0 };
    const g2 = stats.game2 || { todayScore: 0, bestScore: 0, plays: 0 };
    document.getElementById('g1Today').textContent = Number(g1.todayScore).toLocaleString();
    document.getElementById('g1Best').textContent = Number(g1.bestScore).toLocaleString();
    document.getElementById('g1Plays').textContent = Number(g1.plays).toLocaleString();
    document.getElementById('g2Today').textContent = Number(g2.todayScore).toLocaleString();
    document.getElementById('g2Best').textContent = Number(g2.bestScore).toLocaleString();
    document.getElementById('g2Plays').textContent = Number(g2.plays).toLocaleString();

    let topGame = '—';
    if (g1.todayScore > 0 || g2.todayScore > 0) {
      topGame = g1.todayScore >= g2.todayScore ? 'Snake Phobia' : 'Space Shooter';
    }
    document.getElementById('todayTopGame').textContent = topGame;
  }
}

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
    HLShared.showToast('Wallet address updated.');
  } catch (err) {
    feedback.textContent = err.message;
    feedback.classList.add('err');
  }
});

loadProfilePage();
