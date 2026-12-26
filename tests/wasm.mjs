import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const bytes = await readFile(new URL('../docs/bloodrush.wasm', import.meta.url));
const { module, instance } = await WebAssembly.instantiate(bytes);
assert.deepEqual(WebAssembly.Module.imports(module), []);
const engine = instance.exports;
engine.__wasm_call_ctors?.();

function orders(n) {
  return n === 0n ? 1n : n * (2n * n - 1n) * orders(n - 1n);
}

const total = orders(8n);
for (const fixed of [0, 1]) {
  assert.equal(engine.booking_stats(8, 0, fixed), total);
  assert.equal(engine.booking_stats(8, 1, fixed), fixed ? 0n : total - total / 15n);
  assert.equal(engine.booking_stats(8, 2, fixed), fixed ? 129n : 339n);
}
assert.equal(engine.booking_frame(8, total, 1, 0), 0n);
assert.equal(engine.booking_frame(8, 0n, 17, 0), 0n);

// Reconstruct the rank independently. Each prefix leaves k! / 2^u suffixes
// for k events with u untouched agents, regardless of booking outcomes.
const fact = [1n];
for (let i = 1; i <= 16; i++) fact.push(fact[i-1] * BigInt(i));
function verifyOrder(rank, fixed) {
  let index = 0n, issued = 0;
  const states = Array(8).fill(0);
  assert.equal(engine.booking_frame(8, rank, 0, fixed), 0n);
  const trace = [];
  for (let i = 1; i <= 16; i++) {
    const packed = engine.booking_frame(8, rank, i, fixed);
    const id = Number((packed >> 32n) & 15n) - 1;
    const unread = states.filter(x => x === 0).length;
    const ids = states.map((_, j) => j);
    const choices = [
      ...ids.filter(j => states[j] === 0),
      ...ids.filter(j => [1, 2].includes(states[j]))
    ];
    assert.ok(choices.includes(id));
    for (const other of choices) {
      if (other === id) break;
      index += fact[16 - i] >> BigInt(unread - Number(states[other] === 0));
    }
    trace.push(id);
    if (!states[id]) states[id] = issued === 0 ? 1 : 2;
    else if (states[id] === 1 && (!fixed || !issued)) states[id] = ++issued === 1 ? 3 : 4;
    else states[id] = 5;
    assert.equal(Number(packed >> 36n), issued);
    for (const j of ids) {
      assert.equal(Number((packed >> BigInt(4 * j)) & 15n), states[j]);
    }
  }
  assert.equal(index, rank);
  if (fixed) assert.equal(issued, 1);
  if (!fixed && rank === 0n) assert.equal(issued, 8);
  if (rank === total - 1n) assert.equal(issued, 1);
  return trace.join('');
}

const samples = new Set([0n, 1n, total / 15n, total - 2n, total - 1n]);
for (let i = 1n; i < 1000n; i++) samples.add(total * i / 1000n);
for (const rank of samples) {
  assert.equal(verifyOrder(rank, 0), verifyOrder(rank, 1));
}
console.log('Verified both counters and ' + samples.size + ' replay orders under both policies.');

for (let n = 1; n <= 10; n++) {
  const size = BigInt(n);
  const ways = orders(size);
  const safe = ways / (2n * size - 1n);
  for (const policy of [0, 1]) {
    assert.equal(engine.booking_stats(n, 0, policy), ways);
    assert.equal(engine.booking_stats(n, 1, policy), policy ? 0n : ways - safe);
    assert.equal(engine.booking_frame(n, ways, n, policy), 0n);
    assert.equal(engine.booking_frame(n, 0n, 2 * n + 1, policy), 0n);
    for (const rank of [0n, ways / 2n, ways - 1n]) {
      let issued = 0;
      const seen = new Map();
      for (let step = 1; step <= 2 * n; step++) {
        const word = engine.booking_frame(n, rank, step, policy);
        const id = engine.schedule_event(n, rank + 1n, step);
        if (id > 0) seen.set(id, issued === 0);
        else if (seen.get(-id) && (!policy || issued === 0)) issued++;
        assert.equal(Number((word >> (4n * size)) & 15n), Math.abs(id));
        assert.equal(Number(word >> (4n * (size + 1n))), issued);
      }
    }
  }
}
console.log('Matched booking counts and frames to scheduler events for all sizes.');
