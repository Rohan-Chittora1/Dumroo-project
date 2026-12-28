'use strict';
const path = require('path');
const { readCsv } = require('../util/csv');
const { parseDate, shiftDate, ageOn } = require('../util/dates');
const { normaliseLab } = require('./units');
const { genericName } = require('./drugs');

const CODE = /^[A-Za-z0-9-]{1,20}$/;
// Longer text "results" are waveforms or images, which can identify a person.
const MAX_VALUE_TEXT = 100;
const MAX_LABEL_TEXT = 500; // drug and test descriptions can be long
const MAX_AGE = 90; // ages 90 and over are reported as 90

/** Screen a piece of free text; returns null if blank or unsafe. */
function safeText(ctx, file, n, text, field, maxLength = MAX_LABEL_TEXT) {
  if (!text) return null;
  if (text.length > maxLength) { ctx.audit(file, n, 'modified', `long_${field}_removed`); return null; }
  if (ctx.screen.leaks(text)) { ctx.audit(file, n, 'modified', `identifier_in_${field}_removed`); return null; }
  return text;
}

/**
 * Checks shared by conditions, medications and observations. Returns the common
 * values, or null after writing the reason to the audit table.
 */
function commonChecks(ctx, file, n, row, patient, dateColumn) {
  const reject = (reason) => { ctx.audit(file, n, 'rejected', reason); return null; };
  if (!row.PATIENT) return reject('missing_patient_id');
  if (!patient) return reject('unknown_patient');
  if (!row.CODE) return reject('missing_code');
  if (!CODE.test(row.CODE) || ctx.screen.leaks(row.CODE)) return reject('malformed_code');
  const date = parseDate(row[dateColumn]);
  if (!date) return reject('invalid_date');
  if (date > ctx.today) return reject('date_in_future');
  if (date < patient.birth) return reject('date_before_birth');
  if (patient.death && date > patient.death) ctx.audit(file, n, 'flagged', 'dated_after_death');
  if (!row.ENCOUNTER) ctx.count(file, 'blank:ENCOUNTER');
  return {
    patient_id: patient.token,
    encounter_id: ctx.pseudo.token('E', row.ENCOUNTER),
    date,
    shifted: shiftDate(date, patient.offset),
    age: Math.min(ageOn(patient.birth, date), MAX_AGE), // worked out BEFORE shifting
    code: row.CODE,
    description: safeText(ctx, file, n, row.DESCRIPTION, 'description'),
  };
}

function stopDate(ctx, file, n, row, patient, start) {
  if (!row.STOP) { ctx.count(file, 'blank:STOP'); return null; }
  const stop = parseDate(row.STOP);
  if (!stop || stop < start || stop > ctx.today) {
    ctx.audit(file, n, 'modified', !stop ? 'invalid_stop_date_blanked'
      : stop < start ? 'stop_before_start_blanked' : 'future_stop_date_blanked');
    return null;
  }
  return shiftDate(stop, patient.offset);
}

/** Each file differs only in its columns and in how a row becomes a record. */
const LOADERS = {
  conditions: {
    required: ['START', 'STOP', 'PATIENT', 'ENCOUNTER', 'CODE', 'DESCRIPTION'],
    dateColumn: 'START',
    columns: 7,
    build: (ctx, file, n, row, patient, c) =>
      [c.patient_id, c.encounter_id, c.shifted, stopDate(ctx, file, n, row, patient, c.date),
        c.code, c.description, c.age],
  },
  medications: {
    required: ['START', 'STOP', 'PATIENT', 'ENCOUNTER', 'CODE', 'DESCRIPTION', 'REASONCODE'],
    dateColumn: 'START',
    columns: 9,
    build(ctx, file, n, row, patient, c) {
      const generic = genericName(c.code, c.description || '');
      if (!generic) { ctx.audit(file, n, 'rejected', 'no_drug_name'); return null; }
      const reason = row.REASONCODE && CODE.test(row.REASONCODE) ? row.REASONCODE : null;
      if (!reason) ctx.count(file, 'blank:REASONCODE');
      return [c.patient_id, c.encounter_id, c.shifted,
        stopDate(ctx, file, n, row, patient, c.date), c.code, generic, c.description, reason, c.age];
    },
  },
  observations: {
    required: ['DATE', 'PATIENT', 'ENCOUNTER', 'CODE', 'DESCRIPTION', 'VALUE', 'UNITS', 'TYPE'],
    dateColumn: 'DATE',
    columns: 8,
    build(ctx, file, n, row, patient, c) {
      const reject = (reason) => { ctx.audit(file, n, 'rejected', reason); return null; };
      if (row.VALUE.trim() === '') return reject('blank_value');
      let num = null;
      let text = null;
      let unit = safeText(ctx, file, n, row.UNITS, 'unit');
      if (row.TYPE === 'numeric') {
        num = Number(row.VALUE);
        if (!Number.isFinite(num)) return reject('non_numeric_value');
        const result = normaliseLab(c.code, num, unit);
        if (result.error) return reject(result.error);
        ({ value: num, unit } = result);
        if (result.rule) ctx.count(file, result.rule);
      } else {
        text = safeText(ctx, file, n, row.VALUE, 'value', MAX_VALUE_TEXT);
      }
      if (!unit) ctx.count(file, 'blank:UNITS');
      return [c.patient_id, c.encounter_id, c.shifted, c.code, c.description, num, text, unit];
    },
  },
};

async function loadEvents(ctx, table, patients) {
  const file = `${table}.csv`;
  const loader = LOADERS[table];
  const placeholders = Array(loader.columns).fill('?').join(', ');
  const insert = ctx.db.prepare(`INSERT INTO ${table} VALUES (${placeholders})`);
  const isDuplicate = ctx.duplicateDetector();
  let loaded = 0;

  const total = await readCsv(path.join(ctx.dataDir, file), loader.required, (row, n, complete) => {
    if (!complete) return ctx.audit(file, n, 'rejected', 'wrong_number_of_fields');
    if (isDuplicate(Object.values(row))) return ctx.audit(file, n, 'removed', 'duplicate_row');
    const patient = patients.get(row.PATIENT);
    const common = commonChecks(ctx, file, n, row, patient, loader.dateColumn);
    if (!common) return;
    const record = loader.build(ctx, file, n, row, patient, common);
    if (!record) return;
    insert.run(record);
    loaded += 1;
  });
  ctx.db.prepare('INSERT INTO file_stats VALUES (?, ?, ?)').run(file, total, loaded);
}

module.exports = { loadEvents };
