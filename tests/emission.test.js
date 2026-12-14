'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateEmissionSettlement } = require('../emission-engine');
const { formatEmissionReport } = require('../discord-reporter');
const { EVM_ADDRESS_REGEX, round4 } = require('../models');

test('calculateEmissionSettlement distributes pro-rata web and discord pools accurately', () => {
  const users = [
    { discordId: '101', username: 'Alice', todayWebScore: 300, todayDiscordScore: 100 },
    { discordId: '102', username: 'Bob', todayWebScore: 700, todayDiscordScore: 0 },
    { discordId: '103', username: 'Charlie', todayWebScore: 0, todayDiscordScore: 100 },
  ];

  const config = {
    dailyWebGamePool: 35000,
    dailyDiscordPool: 15000,
    remainingSupply: 500000000,
  };

  const result = calculateEmissionSettlement(users, config);

  assert.equal(result.webAllocation, 35000);
  assert.equal(result.discordAllocation, 15000);
  assert.equal(result.totalEmission, 50000);
  assert.equal(result.remainingSupplyAfter, 499950000);

  const byId = Object.fromEntries(result.rewards.map((r) => [r.discordId, r]));
  // Alice: 30% of 35000 (10500) + 50% of 15000 (7500) = 18000
  assert.equal(byId['101'].earnedHL, 18000);
  // Bob: 70% of 35000 = 24500
  assert.equal(byId['102'].earnedHL, 24500);
  // Charlie: 50% of 15000 = 7500
  assert.equal(byId['103'].earnedHL, 7500);
});

test('calculateEmissionSettlement skips unused pools and respects remainingSupply cap', () => {
  const users = [
    { discordId: '201', username: 'Solo', todayWebScore: 100, todayDiscordScore: 0 },
  ];
  const config = {
    dailyWebGamePool: 35000,
    dailyDiscordPool: 15000,
    remainingSupply: 10000,
  };

  const result = calculateEmissionSettlement(users, config);
  assert.equal(result.discordAllocation, 0);
  assert.equal(result.webAllocation, 10000);
  assert.equal(result.totalEmission, 10000);
  assert.equal(result.remainingSupplyAfter, 0);
});

test('formatEmissionReport matches exact Discord report template', () => {
  const report = formatEmissionReport({
    season: 1,
    day: 5,
    daysLeft: 85,
    date: new Date('2026-12-13T02:30:00Z'),
    totalEmission: 50000,
    discordAllocation: 15000,
    webAllocation: 35000,
    remainingSupply: 499750000,
    topGamers: [
      { discordId: '111222333', username: 'Alice', earnedHL: 18000.1234 },
      { discordId: null, username: 'GmailPlayer', earnedHL: 500 },
    ],
  });

  assert.match(report, /^\*\*SEASON 1: DAY 5\*\*/);
  assert.match(report, /\*85 days left in the season!\*/);
  assert.match(report, /\*\*Total Emission: 50,000 HL!\*\*/);
  assert.match(report, /\*\*Total Discord Game Allocation: 15,000 HL\*\*/);
  assert.match(report, /\*\*Total Web Game Allocation: 35,000 HL\*\*/);
  assert.match(report, /\*\*Remaining Supply: 499,750,000 HL\*\*/);
  assert.match(report, /<@111222333> earned \*\*18,000\.1234 HL!\*\*/);
  assert.match(report, /\*\*GmailPlayer\*\* earned \*\*500 HL!\*\*/);
});

test('EVM_ADDRESS_REGEX and round4 validate properly', () => {
  assert.equal(EVM_ADDRESS_REGEX.test('0x1234567890abcdef1234567890ABCDEF12345678'), true);
  assert.equal(EVM_ADDRESS_REGEX.test('0x1234'), false);
  assert.equal(EVM_ADDRESS_REGEX.test('not-an-address'), false);
  assert.equal(round4(1.23456), 1.2346);
});
