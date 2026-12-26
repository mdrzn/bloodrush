// Encode a complete log of application events as a replay number. The ABI
// represents a check by a positive byte and an attempt by a negative byte.
export function encodeTrace(engine, agents, trace) {
  if (!Number.isInteger(agents) || agents < 1 || agents > 10) {
    throw new RangeError('Expected a complete trace for 1 to 10 agents');
  }
  if (!Array.isArray(trace) || trace.length !== agents * 2) {
    throw new RangeError('Expected two events per agent');
  }
  const events = new Int8Array(trace.length);
  for (const [i, event] of trace.entries()) {
    const { agent, action } = event ?? {};
    if (!Number.isInteger(agent) || agent < 1 || agent > agents ||
        (action !== 'check' && action !== 'attempt')) {
      throw new TypeError('Invalid event at index ' + i);
    }
    events[i] = action === 'check' ? agent : -agent;
  }
  const ptr = engine.blood_alloc(events.length, 16) >>> 0;
  try {
    new Int8Array(engine.memory.buffer, ptr, events.length).set(events);
    const order = engine.schedule_order(agents, ptr, events.length);
    if (!order) throw new RangeError('Each agent must check once before attempting once');
    return Number(order);
  } finally {
    engine.blood_free(ptr, events.length);
  }
}
