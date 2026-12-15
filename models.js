'use strict';

const mongoose = require('mongoose');

const EVM_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;

/**
 * Rounds a number to 4 decimal places to maintain HL Token precision.
 * @param {number} value
 * @returns {number}
 */
function round4(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

const seasonConfigSchema = new mongoose.Schema(
  {
    seasonNumber: {
      type: Number,
      required: true,
      unique: true,
      default: 1,
      min: 1,
    },
    currentDay: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    totalSeasonDays: {
      type: Number,
      required: true,
      default: 30,
      min: 1,
    },
    totalSupply: {
      type: Number,
      required: true,
      default: 1000000,
      min: 0,
    },
    remainingSupply: {
      type: Number,
      required: true,
      default: 1000000,
      min: 0,
      set: round4,
    },
    dailyWebGamePool: {
      type: Number,
      required: true,
      default: 21000,
      min: 0,
    },
    dailyDiscordPool: {
      type: Number,
      required: true,
      default: 9000,
      min: 0,
    },
    emissionChannelId: {
      type: String,
      default: '',
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    lastEmission: {
      settledAt: { type: Date, default: null },
      season: { type: Number, default: null },
      day: { type: Number, default: null },
      totalEmission: { type: Number, default: 0 },
      posted: { type: Boolean, default: false },
      via: { type: String, default: null },
      reason: { type: String, default: null },
      channelId: { type: String, default: null },
    },
  },
  { timestamps: true }
);

const userSchema = new mongoose.Schema(
  {
    discordId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      default: undefined,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      default: undefined,
    },
    email: {
      type: String,
      default: null,
      trim: true,
    },
    username: {
      type: String,
      required: true,
      trim: true,
    },
    avatar: {
      type: String,
      default: null,
    },
    walletAddress: {
      type: String,
      default: null,
      trim: true,
      validate: {
        validator(v) {
          return v === null || v === '' || EVM_ADDRESS_REGEX.test(v);
        },
        message: 'Invalid EVM wallet address format (expected 0x followed by 40 hex chars).',
      },
    },
    hlBalance: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      set: round4,
    },
    totalEarnedHL: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      set: round4,
    },
    todayWebScore: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      index: true,
    },
    todayDiscordScore: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      index: true,
    },
  },
  { timestamps: true }
);

const gameSessionSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    discordId: {
      type: String,
      default: null,
      index: true,
    },
    gameId: {
      type: String,
      required: true,
      enum: ['game1', 'game2'],
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    score: {
      type: Number,
      default: 0,
      min: 0,
    },
    verified: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

const topGamerSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    discordId: { type: String, default: null },
    username: { type: String, required: true },
    earnedHL: { type: Number, required: true, set: round4 },
  },
  { _id: false }
);

const dailyEmissionLogSchema = new mongoose.Schema(
  {
    season: {
      type: Number,
      required: true,
      min: 1,
    },
    day: {
      type: Number,
      required: true,
      min: 1,
    },
    date: {
      type: Date,
      required: true,
      default: Date.now,
    },
    totalEmission: {
      type: Number,
      required: true,
      min: 0,
      set: round4,
    },
    webAllocation: {
      type: Number,
      required: true,
      min: 0,
      set: round4,
    },
    discordAllocation: {
      type: Number,
      required: true,
      min: 0,
      set: round4,
    },
    remainingSupplyAfter: {
      type: Number,
      required: true,
      min: 0,
      set: round4,
    },
    topGamers: {
      type: [topGamerSchema],
      default: [],
    },
  },
  { timestamps: true }
);

dailyEmissionLogSchema.index({ season: 1, day: 1 }, { unique: true });

const userRewardLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    season: { type: Number, required: true },
    day: { type: Number, required: true },
    date: { type: Date, required: true, default: Date.now },
    webScore: { type: Number, default: 0 },
    discordScore: { type: Number, default: 0 },
    earnedHL: { type: Number, required: true, set: round4 },
  },
  { timestamps: true }
);

userRewardLogSchema.index({ userId: 1, season: -1, day: -1 });

const SeasonConfig = mongoose.model('SeasonConfig', seasonConfigSchema);
const User = mongoose.model('User', userSchema);
const GameSession = mongoose.model('GameSession', gameSessionSchema);
const DailyEmissionLog = mongoose.model('DailyEmissionLog', dailyEmissionLogSchema);
const UserRewardLog = mongoose.model('UserRewardLog', userRewardLogSchema);

module.exports = {
  SeasonConfig,
  User,
  GameSession,
  DailyEmissionLog,
  UserRewardLog,
  EVM_ADDRESS_REGEX,
  round4,
};
