'use strict';

/**
 * Drop-in bridge helper for `hl-bot` (https://github.com/hamileogaming-debug/hl-bot.git).
 * Copy this file into `hl-bot/src/services/hlArcadeBridge.js` and call
 * `recordDiscordScore({ discordId, username, points })` whenever a user earns
 * Discord game/activity points in hl-bot.
 */

const ARCADE_API_URL = process.env.HL_ARCADE_URL || 'https://arcade.web3gaming.online';
const ADMIN_SECRET = process.env.ADMIN_SECRET || '';

async function recordDiscordScore({ discordId, username, avatar = null, points }) {
  if (!ADMIN_SECRET) {
    console.warn('[HL Arcade Bridge] ADMIN_SECRET not set; skipping score sync.');
    return null;
  }

  const res = await fetch(`${ARCADE_API_URL}/api/bot/discord-score`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-secret': ADMIN_SECRET,
    },
    body: JSON.stringify({ discordId, username, avatar, points }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HL Arcade bridge error ${res.status}: ${text}`);
  }
  return res.json();
}

async function getArcadeBalance(discordId) {
  if (!ADMIN_SECRET) return null;
  const res = await fetch(`${ARCADE_API_URL}/api/bot/user/${encodeURIComponent(discordId)}`, {
    headers: { 'x-admin-secret': ADMIN_SECRET },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HL Arcade balance error ${res.status}`);
  return res.json();
}

module.exports = {
  recordDiscordScore,
  getArcadeBalance,
};
