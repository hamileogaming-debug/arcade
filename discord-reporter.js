'use strict';

const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } = require('discord.js');
const { User, SeasonConfig } = require('./models');

/**
 * Formats a number with commas and up to 4 decimal places.
 * @param {number} num
 * @returns {string}
 */
function formatHL(num) {
  return Number(num || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

/**
 * Formats a Date into a clean GMT/UTC string, e.g., "December 13, 2026 at 02:30 GMT".
 * @param {Date} date
 * @returns {string}
 */
function formatGMTDateTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  const formatted = d.toLocaleString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${formatted} GMT`;
}

/**
 * Builds the exact Discord #daily-emissions report message.
 * @param {object} payload
 * @returns {string}
 */
function formatEmissionReport({
  season,
  day,
  daysLeft,
  date,
  totalEmission,
  discordAllocation,
  webAllocation,
  remainingSupply,
  topGamers,
}) {
  const gmtDate = formatGMTDateTime(date);
  const topLines =
    topGamers && topGamers.length > 0
      ? topGamers
          .map((g) => {
            const label = g.discordId ? `<@${g.discordId}>` : `**${g.username}**`;
            return `${label} earned **${formatHL(g.earnedHL)} HL!**`;
          })
          .join('\n')
      : '*No eligible gamers recorded today.*';

  return [
    `**SEASON ${season}: DAY ${day}**`,
    `🏆 **${gmtDate}** 🏆`,
    `*${daysLeft} days left in the season!*`,
    `====================================`,
    `**Total Emission: ${formatHL(totalEmission)} HL!**`,
    `**Total Discord Game Allocation: ${formatHL(discordAllocation)} HL**`,
    `**Total Web Game Allocation: ${formatHL(webAllocation)} HL**`,
    `**Remaining Supply: ${formatHL(remainingSupply)} HL**`,
    `====================================`,
    `**Top Gamers Today:**`,
    topLines,
  ].join('\n');
}

class DiscordReporter {
  constructor() {
    this.client = new Client({
      intents: [GatewayIntentBits.Guilds],
    });
    this.ready = false;
    this._restCache = {
      checkedAt: 0,
      ok: false,
      botTag: null,
      error: 'Not checked yet',
    };
    this._bindEvents();
  }

  async verifyRestConnection(force = false) {
    const now = Date.now();
    if (!force && now - this._restCache.checkedAt < 60_000) {
      return this._restCache;
    }

    const token = process.env.DISCORD_BOT_TOKEN;
    if (!token || token === 'your_discord_bot_token') {
      this._restCache = {
        checkedAt: now,
        ok: false,
        botTag: null,
        error: 'DISCORD_BOT_TOKEN is not configured',
      };
      return this._restCache;
    }

    try {
      const res = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: `Bot ${token}` },
      });
      if (!res.ok) {
        this._restCache = {
          checkedAt: now,
          ok: false,
          botTag: null,
          error: `Discord REST /users/@me returned HTTP ${res.status}`,
        };
        return this._restCache;
      }
      const botUser = await res.json();
      const tag = botUser.discriminator && botUser.discriminator !== '0'
        ? `${botUser.username}#${botUser.discriminator}`
        : botUser.username;
      this._restCache = {
        checkedAt: now,
        ok: true,
        botTag: tag || botUser.id,
        error: null,
      };
      return this._restCache;
    } catch (err) {
      this._restCache = {
        checkedAt: now,
        ok: false,
        botTag: null,
        error: err.message || 'Discord REST request failed',
      };
      return this._restCache;
    }
  }

  _bindEvents() {
    this.client.once('ready', async () => {
      this.ready = true;
      console.log(`[Discord Bot] Logged in as ${this.client.user.tag}`);
      await this._registerSlashCommands();
    });

    this.client.on('interactionCreate', async (interaction) => {
      if (!interaction.isChatInputCommand()) return;

      try {
        if (interaction.commandName === 'hl-balance') {
          const user = await User.findOne({ discordId: interaction.user.id }).lean();
          if (!user) {
            await interaction.reply({
              content: 'You have not linked your Discord account on HL Arcade yet! Log in on the web dashboard to start earning HL.',
              ephemeral: true,
            });
            return;
          }
          await interaction.reply({
            content:
              `**HL Arcade Profile — ${user.username}**\n` +
              `• **Balance:** \`${formatHL(user.hlBalance)} HL\`\n` +
              `• **Total Earned:** \`${formatHL(user.totalEarnedHL)} HL\`\n` +
              `• **Today's Web Score:** \`${user.todayWebScore}\`\n` +
              `• **Today's Discord Score:** \`${user.todayDiscordScore}\``,
            ephemeral: true,
          });
        } else if (interaction.commandName === 'hl-leaderboard') {
          const topUsers = await User.find({
            $or: [{ todayWebScore: { $gt: 0 } }, { todayDiscordScore: { $gt: 0 } }],
          })
            .lean();

          const sorted = topUsers
            .map((u) => ({
              discordId: u.discordId,
              totalToday: (u.todayWebScore || 0) + (u.todayDiscordScore || 0),
            }))
            .sort((a, b) => b.totalToday - a.totalToday)
            .slice(0, 10);

          const lines =
            sorted.length > 0
              ? sorted.map((u, idx) => `**#${idx + 1}** <@${u.discordId}> — \`${u.totalToday.toLocaleString()} pts\``).join('\n')
              : '*No scores recorded today yet.*';

          const season = await SeasonConfig.findOne({ isActive: true }).lean();
          const header = season ? `**HL Arcade Live Leaderboard — Season ${season.seasonNumber}, Day ${season.currentDay}**` : '**HL Arcade Live Leaderboard**';

          await interaction.reply({
            content: `${header}\n${lines}`,
          });
        } else if (interaction.commandName === 'hl-roll') {
          // Example Discord mini-game that awards todayDiscordScore in the shared MongoDB
          const points = Math.floor(Math.random() * 50) + 10;
          await User.findOneAndUpdate(
            { discordId: interaction.user.id },
            {
              $setOnInsert: {
                discordId: interaction.user.id,
                username: interaction.user.username,
                avatar: interaction.user.avatar,
              },
              $inc: { todayDiscordScore: points },
            },
            { upsert: true, new: true }
          );

          await interaction.reply({
            content: `🎲 <@${interaction.user.id}> rolled **${points} pts** toward today's **Discord HL Pool**!`,
          });
        }
      } catch (err) {
        console.error('[Discord Bot] Interaction error:', err);
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({ content: 'An error occurred processing your command.', ephemeral: true }).catch(() => {});
        }
      }
    });
  }

  async _registerSlashCommands() {
    const token = process.env.DISCORD_BOT_TOKEN;
    const clientId = process.env.DISCORD_CLIENT_ID;
    if (!token || !clientId) return;

    const commands = [
      new SlashCommandBuilder().setName('hl-balance').setDescription('Check your HL Token balance and today\'s scores'),
      new SlashCommandBuilder().setName('hl-leaderboard').setDescription('View today\'s live HL Arcade leaderboard'),
      new SlashCommandBuilder().setName('hl-roll').setDescription('Play the Discord daily roll to earn Discord Pool score'),
    ].map((cmd) => cmd.toJSON());

    try {
      const rest = new REST({ version: '10' }).setToken(token);
      await rest.put(Routes.applicationCommands(clientId), { body: commands });
      console.log('[Discord Bot] Slash commands registered.');
    } catch (err) {
      console.warn('[Discord Bot] Failed to register slash commands:', err.message);
    }
  }

  async start() {
    if (process.env.DISCORD_REST_ONLY === 'true') {
      const restStatus = await this.verifyRestConnection(true);
      console.log(
        `[Discord Reporter] DISCORD_REST_ONLY=true — REST check: ${restStatus.ok ? `OK (${restStatus.botTag})` : `FAILED (${restStatus.error})`}`
      );
      return restStatus.ok;
    }
    const token = process.env.DISCORD_BOT_TOKEN;
    if (!token || token === 'your_discord_bot_token') {
      console.warn('[Discord Bot] DISCORD_BOT_TOKEN not configured. Running without live Discord bot connection.');
      return false;
    }
    await this.client.login(token);
    return true;
  }

  async postDailyEmission(payload) {
    const message = formatEmissionReport(payload);
    const channelId = payload.channelId || process.env.EMISSION_CHANNEL_ID;
    const token = process.env.DISCORD_BOT_TOKEN;

    if (!channelId) {
      console.warn('[Discord Reporter] No EMISSION_CHANNEL_ID configured.');
      return { posted: false, reason: 'No emissionChannelId configured', preview: message };
    }

    // If Gateway client is connected, send via discord.js
    if (this.ready) {
      try {
        const channel = await this.client.channels.fetch(channelId);
        if (!channel || !channel.isTextBased()) {
          return { posted: false, reason: `Channel ${channelId} not found or not text-based` };
        }
        const sent = await channel.send({ content: message });
        return { posted: true, via: 'gateway', messageId: sent.id, channelId };
      } catch (err) {
        console.error('[Discord Reporter] Gateway send failed, trying REST fallback:', err.message);
      }
    }

    // REST API send: works seamlessly even when hl-bot owns the Gateway connection
    if (!token || token === 'your_discord_bot_token') {
      console.warn('[Discord Reporter] DISCORD_BOT_TOKEN not set; skipping Discord post. Preview:\n' + message);
      return { posted: false, reason: 'DISCORD_BOT_TOKEN not configured', preview: message };
    }

    try {
      const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bot ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: message }),
      });

      if (!res.ok) {
        const errText = await res.text();
        return { posted: false, via: 'rest', reason: `Discord REST ${res.status}: ${errText}` };
      }

      const sent = await res.json();
      return { posted: true, via: 'rest', messageId: sent.id, channelId };
    } catch (err) {
      console.error('[Discord Reporter] REST post failed:', err);
      return { posted: false, via: 'rest', reason: err.message };
    }
  }
}

module.exports = {
  DiscordReporter,
  formatEmissionReport,
  formatGMTDateTime,
  formatHL,
};
