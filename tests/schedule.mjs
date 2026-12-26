import assert from 'node:assert/strict';
import { replayOrder, orderCount } from '../schedule.mjs';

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
