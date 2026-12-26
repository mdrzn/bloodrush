import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { count, schedule, orderOf, replayOrder, orderCount } from '../schedule.mjs';

for (const n of [-1, 0, orderCount + 1, NaN, 1.5, '1']) {
  await assert.rejects(replayOrder(n, {}), RangeError);
}
await assert.rejects(replayOrder(1, {}), TypeError);
assert.equal(orderCount, 81729648000);
for (const order of [1, 18328419, orderCount]) {
  const checks = new Map();
  let time = 0;
  let owned = false;
  const attempts = await replayOrder(order, {
    async check(agent) {
      assert(!checks.has(agent));
      await Promise.resolve();
      const state = { agent, free: !owned, at: ++time };
      checks.set(agent, state);
      return state;
    },
    async attempt(agent, state) {
      assert.equal(state, checks.get(agent));
      assert.equal(state.agent, agent);
      assert(state.at <= time);
      await Promise.resolve();
      time++;
      if (state.free) owned = true;
      return state.free;
    }
  });
  assert.equal(checks.size, 8);
  assert.equal(time, 16);
  assert.equal(new Set(attempts.map(x => x.agent)).size, 8);
  if (order === 1) assert(attempts.every(x => x.result && x.step > 8));
  if (order === orderCount) assert.equal(attempts.filter(x => x.result).length, 1);
}
let calls = 0;
await assert.rejects(replayOrder(1, {
  check() { calls++; throw Error('aborted'); },
  attempt() { assert.fail(); }
}), /aborted/);
assert.equal(calls, 1);
console.log('Verified async callbacks, snapshots, order bounds and error propagation.');

for (const n of [0, -1, 0.1, '1', 11, 2 ** 32 + 2, NaN, Infinity]) {
  assert.throws(() => count(n), RangeError);
  assert.throws(() => schedule(n, 1), RangeError);
  assert.throws(() => orderOf(n, []), RangeError);
}
for (const bad of [[], [{ agent: 1, action: 'check' }], [null, null], Array(2),
    [{ agent: 1, action: 'check' }, { agent: 257, action: 'attempt' }],
    [{ agent: 1, action: 'check' }, { agent: 1, action: 'redeem' }],
    [{ agent: 1, action: 'attempt' }, { agent: 1, action: 'check' }],
    [{ agent: 1, action: 'check' }, { agent: 1, action: 'check' }]]) {
  assert.throws(() => orderOf(1, bad));
}

let total = 1;
for (let n = 1; n <= 10; n++) {
  total *= n * (2 * n - 1);
  assert.equal(count(n), total);
  const orders = n <= 4 ? Array.from({length: total}, (_, i) => i + 1) :
    [1, 2, Math.floor(total / 2), total - 1, total];
  for (const order of orders) {
    const trace = schedule(n, order);
    assert.equal(trace.length, 2 * n);
    for (let agent = 1; agent <= n; agent++) {
      const mine = trace.filter(event => event.agent === agent);
      assert.deepEqual(mine.map(x => x.action), ['check', 'attempt']);
    }
    assert.equal(orderOf(n, trace), order);
  }
}

const recorded = [
  { agent: 1, action: 'check' },
  { agent: 2, action: 'check' },
  { agent: 2, action: 'attempt' },
  { agent: 1, action: 'attempt' }
];
assert.equal(orderOf(2, recorded), 2);
assert.deepEqual(schedule(2, 2), recorded);
const winners = await replayOrder(2, {
  agents: 2,
  check: id => id,
  attempt: (id, value) => value
});
assert.deepEqual(winners, [{step: 3, agent: 2, result: 2}, {step: 4, agent: 1, result: 1}]);
console.log('Verified trace encoding and replay across 1 to 10 agents.');

const fixture = JSON.parse(await readFile(
  new URL('../examples/trace.json', import.meta.url), 'utf8'));
assert.equal(orderOf(8, fixture), 47123899723);
assert.deepEqual(schedule(8, 47123899723), fixture);
console.log('Replayed examples/trace.json from order 47123899723.');
