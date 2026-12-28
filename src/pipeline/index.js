'use strict';
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { loadSalt, makePseudonymiser, makeIdentifierScreen } = require('../util/privacy');
const { makeContext } = require('./context');
const { loadPatients } = require('./patients');
const { loadEvents } = require('./events');
const { enforceOneUnit, reportRepeats, assertNoIdentifiers } = require('./finalise');

const INDEXES = `
  CREATE INDEX idx_cond ON conditions (code, patient_id);
  CREATE INDEX idx_med ON medications (generic_name, patient_id, start_date);
  CREATE INDEX idx_obs ON observations (code, patient_id, obs_date);
`;

/** Build <outDir>/clinical.db from the four CSV files in dataDir. */
async function runPipeline({ dataDir, outDir, shift = true, maxShiftDays = 365 }) {
  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, 'clinical.db');
  const building = `${target}.building`;
  // Remove the previous result first, so a failed run cannot leave stale data behind.
  for (const f of [target, building]) fs.rmSync(f, { force: true });

  const db = new Database(building);
  try {
    db.pragma('journal_mode = MEMORY');
    db.pragma('synchronous = OFF');
    db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    const ctx = makeContext(db, {
      dataDir,
      today: new Date().toISOString().slice(0, 10),
      pseudo: makePseudonymiser(loadSalt(outDir), { shift, maxShiftDays }),
      screen: makeIdentifierScreen(),
    });

    // One transaction: the build is all or nothing, and inserts are fast.
    db.exec('BEGIN');
    const patients = await loadPatients(ctx);
    for (const table of ['conditions', 'medications', 'observations']) {
      await loadEvents(ctx, table, patients);
    }
    ctx.flushCounts();
    db.exec(INDEXES);
    enforceOneUnit(ctx);
    reportRepeats(ctx);
    assertNoIdentifiers(ctx);
    db.exec('COMMIT');
    writeReports(db, outDir);
    db.close();
    fs.renameSync(building, target);
    return target;
  } catch (error) {
    db.close();
    fs.rmSync(building, { force: true });
    throw error;
  }
}

function writeReports(db, outDir) {
  const report = {
    files: db.prepare('SELECT * FROM file_stats').all(),
    rules: db.prepare('SELECT * FROM rule_counts ORDER BY file, rule').all(),
  };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  const out = fs.openSync(path.join(outDir, 'audit.csv'), 'w');
  fs.writeSync(out, 'file,row_number,action,reason\n');
  for (const r of db.prepare('SELECT * FROM audit').iterate()) {
    fs.writeSync(out, `${r.file},${r.row_number ?? ''},${r.action},${r.reason}\n`);
  }
  fs.closeSync(out);
}

module.exports = { runPipeline };
