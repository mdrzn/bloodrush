// Run with Node.js 22.13+ from a checkout. Only temporary databases are used.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { count, replayOrder } from '../schedule.mjs';

async function run(agents, order, atomic) {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE seats (id TEXT PRIMARY KEY, holder INTEGER);
      INSERT INTO seats VALUES ('81B', NULL);
      CREATE TABLE passes (agent INTEGER PRIMARY KEY, seat TEXT);
    `);
    const read = db.prepare("SELECT holder FROM seats WHERE id = '81B'");
    // A stale check lets the next writer silently replace a previous holder.
    const book = db.prepare("UPDATE seats SET holder = ? WHERE id = '81B'" +
      (atomic ? ' AND holder IS NULL' : ''));
    const issue = db.prepare("INSERT INTO passes VALUES (?, '81B')");

    const attempts = await replayOrder(order, {
      agents,
      check: () => read.get().holder === null,
      attempt(agent, sawFree) {
        if (!sawFree) return false;
        db.exec('BEGIN IMMEDIATE');
        try {
          const won = book.run(agent).changes === 1;
          if (won) issue.run(agent);
          db.exec('COMMIT');
          return won;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      }
    });
    const winners = attempts.filter(x => x.result).map(x => x.agent);
    const passes = db.prepare('SELECT agent FROM passes ORDER BY rowid').all();
    assert.deepEqual(passes.map(p => p.agent), [...winners].sort((a,b) => a-b));
    assert.equal(read.get().holder, winners.at(-1));
    return winners;
  } finally {
    db.close();
  }
}

const selected = process.argv[2];
const agents = Number(process.argv[3] ?? 8);
const orderCount = count(agents);
const orders = selected === undefined ? [1, orderCount] : [Number(selected)];
for (const order of orders) {
  const stale = await run(agents, order, false);
  const guarded = await run(agents, order, true);
  assert.deepEqual(guarded, [stale[0]]);
  if (order === 1) assert.equal(stale.length, agents);
  if (order === orderCount) assert.equal(stale.length, 1);
  console.log('Order #' + order + ' with ' + agents + ' agents');
  console.log('  Stale check    ' + stale.length + ' issued  (holder IDs ' + stale.join(', ') + ')');
  console.log('  Atomic update  ' + guarded.length + ' issued  (holder ID ' + guarded[0] + ')');
}
