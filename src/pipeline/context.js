'use strict';
const crypto = require('crypto');

/** Shared helpers for the four loaders: audit trail, counters and duplicate detection. */
function makeContext(db, options) {
  const insertAudit = db.prepare('INSERT INTO audit VALUES (?, ?, ?, ?)');
  const counts = new Map();

  return {
    ...options,
    db,
    count(file, rule) {
      const key = `${file}|${rule}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    },
    audit(file, row, action, reason) {
      insertAudit.run(file, row, action, reason);
      this.count(file, `${action}:${reason}`);
    },
    flushCounts() {
      const insert = db.prepare('INSERT INTO rule_counts VALUES (?, ?, ?)');
      for (const [key, n] of counts) insert.run(...key.split('|'), n);
    },
    /** Returns a function that is true when an identical row was seen before. */
    duplicateDetector() {
      const seen = new Set();
      return (values) => {
        const digest = crypto.createHash('sha1').update(values.join('\u001f')).digest('base64');
        if (seen.has(digest)) return true;
        seen.add(digest);
        return false;
      };
    },
  };
}

module.exports = { makeContext };
