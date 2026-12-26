// Adapter for integration tests. The Blood module picks the order. Callbacks
// supply the real application logic and decide which operations succeed.
import { readFile } from 'node:fs/promises';

const bytes = await readFile(new URL('./docs/seat81b.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(bytes);
const engine = instance.exports;
engine.__wasm_call_ctors?.();

export const orderCount = Number(engine.seat_stats(0, 0));

/**
 * Run one schedule against a fresh test fixture. Order and agent IDs start at
 * one. The second callback receives exactly what the first returned, even if
 * the state has changed since. The test owns setup, cleanup and assertions.
 */
export async function replayOrder(order, { check, attempt }) {
  if (!Number.isSafeInteger(order) || order < 1 || order > orderCount) {
    throw new RangeError('Order must be an integer from 1 to ' + orderCount);
  }
  if (typeof check !== 'function' || typeof attempt !== 'function') {
    throw new TypeError('Provide check and attempt callbacks');
  }
  const snapshots = new Map();
  const results = [];
  for (let step = 1; step <= 16; step++) {
    const frame = engine.seat_frame(BigInt(order - 1), step, 0);
    const agent = Number((frame >> 32n) & 15n);
    if (!snapshots.has(agent)) {
      snapshots.set(agent, await check(agent));
    } else {
      const result = await attempt(agent, snapshots.get(agent));
      results.push({ step, agent, result });
    }
  }
  return results;
}
