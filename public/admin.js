'use strict';

function getSecret() {
  return document.getElementById('adminSecretInput').value.trim();
}

function setFeedback(id, msg, ok = true) {
  const el = document.getElementById(id);
  el.textContent = msg;
  el.className = `form-feedback ${ok ? 'ok' : 'err'}`;
}

async function loadConfig() {
  const secret = getSecret();
  if (!secret) {
    setFeedback('authFeedback', 'Please enter ADMIN_SECRET.', false);
    return;
  }

  try {
    const res = await fetch('/api/admin/config', {
      headers: { 'x-admin-secret': secret },
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback('authFeedback', data.error || 'Unauthorized', false);
      return;
    }

    document.getElementById('dailyWebGamePool').value = data.dailyWebGamePool ?? 7000;
    document.getElementById('dailyDiscordPool').value = data.dailyDiscordPool ?? 3000;
    document.getElementById('totalSeasonDays').value = data.totalSeasonDays ?? 100;
    document.getElementById('totalSupply').value = data.totalSupply ?? 1000000;
    document.getElementById('remainingSupply').value = data.remainingSupply ?? 1000000;
    document.getElementById('emissionChannelId').value = data.emissionChannelId || '';

    const lastBox = document.getElementById('lastEmissionBox');
    if (data.lastEmission && data.lastEmission.settledAt) {
      const le = data.lastEmission;
      lastBox.textContent = JSON.stringify(
        {
          season: le.season,
          day: le.day,
          settledAt: le.settledAt,
          totalEmission: le.totalEmission,
          discordPosted: le.posted,
          via: le.via,
          reason: le.reason,
          channelId: le.channelId,
        },
        null,
        2
      );
    } else {
      lastBox.textContent = 'No daily emission has been settled yet.';
    }

    setFeedback('authFeedback', `Loaded Season ${data.seasonNumber} (Day ${data.currentDay}/${data.totalSeasonDays}).`, true);
  } catch (err) {
    setFeedback('authFeedback', err.message, false);
  }
}

async function saveConfig() {
  const secret = getSecret();
  if (!secret) {
    setFeedback('configFeedback', 'Enter ADMIN_SECRET first.', false);
    return;
  }

  const payload = {
    dailyWebGamePool: Number(document.getElementById('dailyWebGamePool').value),
    dailyDiscordPool: Number(document.getElementById('dailyDiscordPool').value),
    totalSeasonDays: Number(document.getElementById('totalSeasonDays').value),
    totalSupply: Number(document.getElementById('totalSupply').value),
    remainingSupply: Number(document.getElementById('remainingSupply').value),
    emissionChannelId: document.getElementById('emissionChannelId').value.trim(),
  };

  try {
    const res = await fetch('/api/admin/config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-secret': secret,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback('configFeedback', data.error || 'Failed to save config.', false);
      return;
    }
    setFeedback('configFeedback', 'Season settings updated successfully!', true);
  } catch (err) {
    setFeedback('configFeedback', err.message, false);
  }
}

async function runEmission() {
  const secret = getSecret();
  if (!secret) {
    setFeedback('configFeedback', 'Enter ADMIN_SECRET first.', false);
    return;
  }

  try {
    const res = await fetch('/api/admin/run-emission', {
      method: 'POST',
      headers: { 'x-admin-secret': secret },
    });
    const data = await res.json();
    const pre = document.getElementById('emissionResult');
    pre.textContent = JSON.stringify(data, null, 2);
    pre.classList.remove('hidden');

    if (!res.ok) {
      setFeedback('configFeedback', data.error || 'Emission failed.', false);
      return;
    }
    setFeedback('configFeedback', `Emission status: ${data.status}`, true);
  } catch (err) {
    setFeedback('configFeedback', err.message, false);
  }
}

document.getElementById('loadConfigBtn').addEventListener('click', loadConfig);
document.getElementById('saveConfigBtn').addEventListener('click', saveConfig);
document.getElementById('runEmissionBtn').addEventListener('click', runEmission);
