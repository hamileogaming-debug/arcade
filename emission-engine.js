'use strict';

const { SeasonConfig, User, DailyEmissionLog, UserRewardLog, round4 } = require('./models');

let emissionRunning = false;

/**
 * Pure calculation for daily pro-rata HL Token distribution.
 * Separates math from DB I/O so it is deterministic and easy to unit-test.
 *
 * @param {Array<{ _id?: any, discordId?: string, username: string, todayWebScore: number, todayDiscordScore: number }>} activeUsers
 * @param {{ dailyWebGamePool: number, dailyDiscordPool: number, remainingSupply: number }} seasonConfig
 * @param {number} [topLimit=10]
 */
function calculateEmissionSettlement(activeUsers, seasonConfig, topLimit = 10) {
  const remainingSupply = Math.max(0, round4(seasonConfig.remainingSupply || 0));

  let totalWebScoreToday = 0;
  let totalDiscordScoreToday = 0;

  for (const user of activeUsers) {
    totalWebScoreToday += Math.max(0, Number(user.todayWebScore) || 0);
    totalDiscordScoreToday += Math.max(0, Number(user.todayDiscordScore) || 0);
  }

  let effectiveWebPool = totalWebScoreToday > 0 ? Math.max(0, Number(seasonConfig.dailyWebGamePool) || 0) : 0;
  let effectiveDiscordPool = totalDiscordScoreToday > 0 ? Math.max(0, Number(seasonConfig.dailyDiscordPool) || 0) : 0;

  const requestedTotal = effectiveWebPool + effectiveDiscordPool;
  if (requestedTotal > remainingSupply && requestedTotal > 0) {
    const scale = remainingSupply / requestedTotal;
    effectiveWebPool = effectiveWebPool * scale;
    effectiveDiscordPool = effectiveDiscordPool * scale;
  }

  const rewards = [];
  let actualWebAllocation = 0;
  let actualDiscordAllocation = 0;
  let actualTotalEmission = 0;

  for (const user of activeUsers) {
    const webScore = Math.max(0, Number(user.todayWebScore) || 0);
    const discordScore = Math.max(0, Number(user.todayDiscordScore) || 0);

    const webShare = totalWebScoreToday > 0 ? (webScore / totalWebScoreToday) * effectiveWebPool : 0;
    const discordShare = totalDiscordScoreToday > 0 ? (discordScore / totalDiscordScoreToday) * effectiveDiscordPool : 0;

    const webEarned = round4(webShare);
    const discordEarned = round4(discordShare);
    const earnedHL = round4(webEarned + discordEarned);

    if (earnedHL > 0) {
      rewards.push({
        userId: String(user._id || user.discordId || user.username),
        discordId: user.discordId || null,
        username: user.username,
        webScore,
        discordScore,
        webEarned,
        discordEarned,
        earnedHL,
      });
      actualWebAllocation = round4(actualWebAllocation + webEarned);
      actualDiscordAllocation = round4(actualDiscordAllocation + discordEarned);
      actualTotalEmission = round4(actualTotalEmission + earnedHL);
    }
  }

  // Guard against micro-rounding exceeding remainingSupply
  if (actualTotalEmission > remainingSupply && rewards.length > 0) {
    const excess = round4(actualTotalEmission - remainingSupply);
    rewards.sort((a, b) => b.earnedHL - a.earnedHL);
    rewards[0].earnedHL = round4(Math.max(0, rewards[0].earnedHL - excess));
    actualTotalEmission = round4(Math.min(remainingSupply, actualTotalEmission - excess));
  }

  rewards.sort((a, b) => b.earnedHL - a.earnedHL);

  const topGamers = rewards.slice(0, topLimit).map((r) => ({
    userId: r.userId,
    discordId: r.discordId,
    username: r.username,
    earnedHL: r.earnedHL,
  }));

  const remainingSupplyAfter = round4(Math.max(0, remainingSupply - actualTotalEmission));

  return {
    rewards,
    topGamers,
    webAllocation: actualWebAllocation,
    discordAllocation: actualDiscordAllocation,
    totalEmission: actualTotalEmission,
    remainingSupplyAfter,
  };
}

/**
 * Ensures an active SeasonConfig document exists in MongoDB.
 * Defaults to 1,000,000 HL free supply over 100 days (7,000 Web + 3,000 Discord daily).
 */
async function ensureSeasonConfig() {
  let config = await SeasonConfig.findOne({ isActive: true }).sort({ seasonNumber: -1 });
  if (!config) {
    config = await SeasonConfig.create({
      seasonNumber: 1,
      currentDay: 1,
      totalSeasonDays: 30,
      totalSupply: 1000000,
      remainingSupply: 1000000,
      dailyWebGamePool: 21000,
      dailyDiscordPool: 9000,
      emissionChannelId: process.env.EMISSION_CHANNEL_ID || '',
      isActive: true,
    });
  }
  return config;
}

/**
 * Executes the daily emission settlement:
 * 1. Computes pro-rata HL rewards for web and discord scores.
 * 2. Credits user balances, saves per-user reward logs, and resets today's scores to 0.
 * 3. Deducts emitted HL from SeasonConfig.remainingSupply and increments currentDay.
 * 4. Persists DailyEmissionLog and posts top 10 to Discord.
 */
async function runDailyEmission(discordReporter = null) {
  if (emissionRunning) {
    throw new Error('Daily emission settlement is already in progress.');
  }
  emissionRunning = true;

  try {
    const seasonConfig = await ensureSeasonConfig();

    if (seasonConfig.currentDay > seasonConfig.totalSeasonDays) {
      return {
        status: 'skipped',
        reason: `Season ${seasonConfig.seasonNumber} has already completed (${seasonConfig.totalSeasonDays} days).`,
      };
    }

    if (seasonConfig.remainingSupply <= 0) {
      return {
        status: 'skipped',
        reason: 'Remaining HL Token supply is 0.',
      };
    }

    const existingLog = await DailyEmissionLog.findOne({
      season: seasonConfig.seasonNumber,
      day: seasonConfig.currentDay,
    });

    if (existingLog) {
      return {
        status: 'skipped',
        reason: `Emission for Season ${seasonConfig.seasonNumber} Day ${seasonConfig.currentDay} was already settled.`,
        log: existingLog,
      };
    }

    const activeUsers = await User.find({
      $or: [{ todayWebScore: { $gt: 0 } }, { todayDiscordScore: { $gt: 0 } }],
    })
      .select('_id discordId username todayWebScore todayDiscordScore hlBalance totalEarnedHL')
      .lean();

    const topLimit = Number(process.env.DISCORD_TOP_LIMIT) || 10;
    const settlement = calculateEmissionSettlement(activeUsers, seasonConfig, topLimit);

    const settledDay = seasonConfig.currentDay;
    const daysLeft = Math.max(0, seasonConfig.totalSeasonDays - settledDay);
    const settledAt = new Date();

    // 1. Credit rewards to active earners + record individual UserRewardLog entries
    if (settlement.rewards.length > 0) {
      const bulkOps = settlement.rewards.map((r) => ({
        updateOne: {
          filter: { _id: r.userId },
          update: {
            $inc: {
              hlBalance: r.earnedHL,
              totalEarnedHL: r.earnedHL,
            },
          },
        },
      }));
      await User.bulkWrite(bulkOps);

      await UserRewardLog.insertMany(
        settlement.rewards.map((r) => ({
          userId: r.userId,
          season: seasonConfig.seasonNumber,
          day: settledDay,
          date: settledAt,
          webScore: r.webScore,
          discordScore: r.discordScore,
          earnedHL: r.earnedHL,
        }))
      );
    }

    // 2. Reset all daily scores to 0
    await User.updateMany(
      { $or: [{ todayWebScore: { $gt: 0 } }, { todayDiscordScore: { $gt: 0 } }] },
      { $set: { todayWebScore: 0, todayDiscordScore: 0 } }
    );

    // 3. Create DailyEmissionLog
    const emissionLog = await DailyEmissionLog.create({
      season: seasonConfig.seasonNumber,
      day: settledDay,
      date: settledAt,
      totalEmission: settlement.totalEmission,
      webAllocation: settlement.webAllocation,
      discordAllocation: settlement.discordAllocation,
      remainingSupplyAfter: settlement.remainingSupplyAfter,
      topGamers: settlement.topGamers,
    });

    // 4. Update SeasonConfig
    seasonConfig.remainingSupply = settlement.remainingSupplyAfter;
    seasonConfig.currentDay = settledDay + 1;
    await seasonConfig.save();

    // 5. Post to Discord #daily-emissions
    let discordPostResult = { posted: false, reason: 'No discordReporter provided' };
    const channelId = seasonConfig.emissionChannelId || process.env.EMISSION_CHANNEL_ID || null;
    if (discordReporter && typeof discordReporter.postDailyEmission === 'function') {
      discordPostResult = await discordReporter.postDailyEmission({
        channelId,
        season: seasonConfig.seasonNumber,
        day: settledDay,
        daysLeft,
        date: settledAt,
        totalEmission: settlement.totalEmission,
        discordAllocation: settlement.discordAllocation,
        webAllocation: settlement.webAllocation,
        remainingSupply: settlement.remainingSupplyAfter,
        topGamers: settlement.topGamers,
      });
    }

    // Persist last emission post status so Admin Panel & /api/health can surface failures
    seasonConfig.lastEmission = {
      settledAt,
      season: seasonConfig.seasonNumber,
      day: settledDay,
      totalEmission: settlement.totalEmission,
      posted: Boolean(discordPostResult?.posted),
      via: discordPostResult?.via || null,
      reason: discordPostResult?.reason || (discordPostResult?.posted ? 'Posted successfully' : 'Unknown error'),
      channelId: discordPostResult?.channelId || channelId,
    };
    await seasonConfig.save();

    return {
      status: 'settled',
      season: seasonConfig.seasonNumber,
      day: settledDay,
      daysLeft,
      totalEmission: settlement.totalEmission,
      webAllocation: settlement.webAllocation,
      discordAllocation: settlement.discordAllocation,
      remainingSupplyAfter: settlement.remainingSupplyAfter,
      earnersCount: settlement.rewards.length,
      topGamers: settlement.topGamers,
      emissionLogId: emissionLog._id,
      discordPost: discordPostResult,
    };
  } finally {
    emissionRunning = false;
  }
}

module.exports = {
  calculateEmissionSettlement,
  ensureSeasonConfig,
  runDailyEmission,
};
