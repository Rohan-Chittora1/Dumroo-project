'use strict';
const path = require('path');
const Database = require('better-sqlite3');
const { buildCohortQuery } = require('./cohort');
const { openGuard, MIN_COUNT } = require('./guard');

/** The only route to the data: returns a count or a refusal, never records. */
function openQueryService(outDir, ledgerFile = 'ledger.db') {
  const db = new Database(path.join(outDir, 'clinical.db'), { readonly: true, fileMustExist: true });
  const guard = openGuard(path.join(outDir, ledgerFile));
  const population = db.prepare('SELECT COUNT(*) FROM patients').pluck().get();
  const refuse = (reason) => ({ status: 'refused', reason });

  return {
    count(filters) {
      const { sql, params } = buildCohortQuery(filters);
      const members = db.prepare(sql).pluck().all(params);
      if (members.length < MIN_COUNT) {
        return refuse(`Fewer than ${MIN_COUNT} patients match.`);
      }
      // "Everyone except 3" identifies those 3 just as well as a count of 3.
      const excluded = population - members.length;
      if (excluded > 0 && excluded < MIN_COUNT) {
        return refuse(`Fewer than ${MIN_COUNT} patients do not match.`);
      }
      if (!guard.admit(filters, members)) {
        return refuse('Too close to an earlier query; the difference could identify someone.');
      }
      return { status: 'ok', count: members.length };
    },
    close() { db.close(); guard.close(); },
  };
}

module.exports = { openQueryService };
