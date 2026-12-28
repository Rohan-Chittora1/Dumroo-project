'use strict';

/** A test code must end up with one unit. Rows in a minority unit are removed. */
function enforceOneUnit(ctx) {
  const mixed = ctx.db.prepare(
    `SELECT code FROM observations WHERE value_num IS NOT NULL
     GROUP BY code HAVING COUNT(DISTINCT IFNULL(unit, '')) > 1`).all();
  for (const { code } of mixed) {
    const { unit } = ctx.db.prepare(
      `SELECT IFNULL(unit, '') AS unit FROM observations WHERE code = ? AND value_num IS NOT NULL
       GROUP BY 1 ORDER BY COUNT(*) DESC, 1 LIMIT 1`).get(code);
    const { changes } = ctx.db.prepare(
      `DELETE FROM observations WHERE code = ? AND value_num IS NOT NULL AND IFNULL(unit, '') <> ?`)
      .run(code, unit);
    ctx.db.prepare('INSERT INTO audit VALUES (?, NULL, ?, ?)')
      .run('observations.csv', 'removed', `unit_conflict code=${code} rows=${changes}`);
    ctx.db.prepare('UPDATE file_stats SET rows_loaded = rows_loaded - ? WHERE file = ?')
      .run(changes, 'observations.csv');
  }
}

/** Kept but worth knowing about: same patient, code and time with different content. */
function reportRepeats(ctx) {
  const queries = {
    'medications.csv': 'medications GROUP BY patient_id, code, start_date',
    'observations.csv': 'observations GROUP BY patient_id, code, obs_date',
  };
  for (const [file, from] of Object.entries(queries)) {
    const { n } = ctx.db.prepare(
      `SELECT IFNULL(SUM(c - 1), 0) AS n FROM (SELECT COUNT(*) AS c FROM ${from} HAVING c > 1)`).get();
    ctx.db.prepare('INSERT INTO rule_counts VALUES (?, ?, ?)')
      .run(file, 'kept:same_patient_code_day_but_not_identical', n);
  }
}

/** Last line of defence: no identifier from patients.csv may be in any stored text. */
function assertNoIdentifiers(ctx) {
  const tables = ['patients', 'conditions', 'medications', 'observations'];
  for (const table of tables) {
    const columns = ctx.db.pragma(`table_info(${table})`)
      .filter((c) => c.type === 'TEXT' && !/_(id|token|date)$/.test(c.name));
    for (const { name } of columns) {
      for (const value of ctx.db.prepare(`SELECT DISTINCT ${name} FROM ${table}`).pluck().iterate()) {
        if (ctx.screen.leaks(value)) {
          throw new Error(`Privacy check failed: identifier found in ${table}.${name}`);
        }
      }
    }
  }
}

module.exports = { enforceOneUnit, reportRepeats, assertNoIdentifiers };
