'use strict';
const crypto = require('crypto');
const Database = require('better-sqlite3');

const MIN_COUNT = 10;

/**
 * Differencing guard. Keeps the membership of every answered cohort and refuses a new
 * one that differs from any of them by 1 to 9 patients, because subtracting the two
 * answers would describe that handful of people.
 *
 * Membership is compared, not just the totals: two unrelated groups of 40 and 42 are
 * safe, while two groups of 40 that swap one patient are not.
 */
function openGuard(ledgerPath) {
  const db = new Database(ledgerPath);
  db.exec(`CREATE TABLE IF NOT EXISTS ledger (
    cohort_hash TEXT PRIMARY KEY, query_hash TEXT, size INTEGER, members TEXT)`);
  const all = db.prepare('SELECT cohort_hash, members FROM ledger');
  const insert = db.prepare('INSERT OR IGNORE INTO ledger VALUES (?, ?, ?, ?)');
  const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

  /** True when the two sets differ by at least one but fewer than MIN_COUNT members. */
  const tooClose = (set, other) => {
    let shared = 0;
    for (const id of other) if (set.has(id)) shared += 1;
    const difference = set.size + other.length - 2 * shared;
    return difference > 0 && difference < MIN_COUNT;
  };

  return {
    /** Check and record in one transaction so two requests cannot slip past each other. */
    admit: db.transaction((filters, members) => {
      const sorted = [...members].sort();
      const cohortHash = sha(sorted.join());
      const set = new Set(sorted);
      for (const row of all.iterate()) {
        if (row.cohort_hash === cohortHash) return true; // nothing new is revealed
        if (tooClose(set, JSON.parse(row.members))) return false;
      }
      insert.run(cohortHash, sha(JSON.stringify(filters)), sorted.length, JSON.stringify(sorted));
      return true;
    }),
    close: () => db.close(),
  };
}

module.exports = { openGuard, MIN_COUNT };
