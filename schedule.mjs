import { encodeTrace } from './docs/trace.mjs';
import { readFile } from 'node:fs/promises';

const bytes = await readFile(new URL('./docs/bloodrush.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(bytes);
const engine = instance.exports;
engine.__wasm_call_ctors?.();

export function count(agents) {
  // Check before crossing the i32 ABI, which would otherwise wrap large values.
  if (!Number.isInteger(agents) || agents < 1 || agents > 10) {
    throw new RangeError('Choose between 1 and 10 agents');
  }
  return Number(engine.schedule_count(agents));
}

// The default booking example uses eight agents.
export const orderCount = count(8);

export function schedule(agents, order) {
  const total = count(agents);
  if (!Number.isSafeInteger(order) || order < 1 || order > total) {
    throw new RangeError('Order must be an integer from 1 to ' + total);
  }
  return Array.from({ length: 2 * agents }, (_, i) => {
    const id = engine.schedule_event(agents, BigInt(order), i + 1);
    if (!id) throw new Error('Invalid event returned by the scheduler');
    return { agent: Math.abs(id), action: id > 0 ? 'check' : 'attempt' };
  });
}

export function orderOf(agents, trace) {
  return encodeTrace(engine, agents, trace);
}

/**
 * Run one schedule against a fresh test fixture. Order and agent IDs start at
 * one. The second callback receives exactly what the first returned, even if
 * the state has changed since. The test owns setup, cleanup and assertions.
 */
export async function replayOrder(order, { agents = 8, check, attempt }) {
  const events = schedule(agents, order);
  if (typeof check !== 'function' || typeof attempt !== 'function') {
    throw new TypeError('Provide check and attempt callbacks');
  }
  const snapshots = new Map();
  const results = [];
  for (const [i, { agent, action }] of events.entries()) {
    if (action === 'check') {
      snapshots.set(agent, await check(agent));
    } else {
      const result = await attempt(agent, snapshots.get(agent));
      results.push({ step: i + 1, agent, result });
    }
  }
  return results;
}
