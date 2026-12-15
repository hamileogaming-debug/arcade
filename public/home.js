'use strict';

let nextEmissionIso = null;

function updateCountdown() {
  if (!nextEmissionIso) return;
  const diff = Math.max(0, new Date(nextEmissionIso).getTime() - Date.now());
  const hrs = String(Math.floor(diff / 3600000)).padStart(2, '0');
  const mins = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
  const secs = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
  const el = document.getElementById('emissionCountdown');
  if (el) el.textContent = `${hrs}:${mins}:${secs}`;
}

async function initHome() {
  HLShared.bindEmailOtpModal();
  await HLShared.initAuthHeader();

  try {
    const res = await fetch('/api/season');
    const s = await res.json();
    document.getElementById('seasonBadge').textContent = `SEASON ${s.seasonNumber} · DAY ${s.currentDay} / ${s.totalSeasonDays}`;
    nextEmissionIso = s.nextEmissionUtc;
    updateCountdown();
    setInterval(updateCountdown, 1000);
  } catch {}
}

initHome();
