const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { REWARD_CATALOG, spendableBalance, EQUIPPABLE_TYPES } = require('../lib/rewardCatalog.js');

test('the app and the backend list the same rewards at the same prices', async () => {
  const frontend = await import(pathToFileURL(path.join(__dirname, '../../frontend/src/data/rewardsCatalog.js')).href);
  const fromApp = Object.fromEntries(frontend.REWARDS.map((item) => [item.id, { type: item.type, cost: item.cost }]));
  assert.deepEqual(fromApp, { ...REWARD_CATALOG });
  assert.equal(frontend.REWARDS.length, 24);
  const tiers = Object.groupBy(frontend.THEMES, (item) => item.tier);
  assert.deepEqual(tiers.simple.map((item) => [item.id, item.cost]), [['theme-ocean', 100], ['theme-forest', 100], ['theme-sunset', 100], ['theme-lavender', 100]]);
  assert.deepEqual(tiers.premium.map((item) => [item.id, item.cost]), [['theme-bunga-raya', 200], ['theme-orkid', 200], ['theme-teratai', 200], ['theme-melur', 200]], 'premium styles cost double');
  for (const story of frontend.STORIES) {
    assert.ok(story.messages.length >= 3, `${story.id} has a conversation`);
    assert.equal(story.choice.options.filter((option) => option.safe).length, 1, `${story.id} has exactly one safe choice`);
    assert.ok(story.choice.options.every((option) => option.feedback), `${story.id} explains every choice`);
    assert.ok(story.outcome && story.lesson && story.signs.length, `${story.id} ends with what happened, signs and a lesson`);
  }
});

test('prices fit the points a learner can earn, and only profile pictures and colour styles can be switched on', () => {
  const costs = Object.values(REWARD_CATALOG).map((item) => item.cost);
  assert.ok(costs.every((cost) => Number.isSafeInteger(cost) && cost > 0));
  assert.ok(Math.max(...costs) <= 1470, 'every reward is reachable with the points from all 21 levels');
  assert.deepEqual([...EQUIPPABLE_TYPES].sort(), ['avatar', 'theme']);
});

test('spendable balance is points earned minus points spent, never negative, and rejects corrupt values', () => {
  assert.equal(spendableBalance(640, 200), 440);
  assert.equal(spendableBalance(640, undefined), 640);
  assert.equal(spendableBalance(undefined, undefined), 0);
  assert.equal(spendableBalance(100, 150), 0);
  assert.equal(spendableBalance(-5, 0), null);
  assert.equal(spendableBalance(100, 1.5), null);
  assert.equal(spendableBalance('100', 0), null);
});
