'use strict';
const path = require('path');
const { readCsv } = require('../util/csv');
const { parseDate, shiftDate, ageOn } = require('../util/dates');

const FILE = 'patients.csv';
const REQUIRED = ['Id', 'BIRTHDATE', 'DEATHDATE', 'SSN', 'DRIVERS', 'PASSPORT', 'FIRST', 'LAST',
  'MAIDEN', 'MARITAL', 'RACE', 'ETHNICITY', 'GENDER', 'ADDRESS', 'STATE'];
const CATEGORY = /^[A-Za-z _-]{1,30}$/;

/**
 * Loads patients and returns a Map of raw ID -> { token, birth, death, offset }.
 * The map stays in memory only; raw IDs are never written anywhere.
 */
async function loadPatients(ctx) {
  const insert = ctx.db.prepare(
    `INSERT INTO patients VALUES (@patient_id, @birth_date, @death_date, @gender, @race,
     @ethnicity, @marital, @state, @name_token, @address_token, @ssn_token, @drivers_token,
     @passport_token)`);
  const patients = new Map();
  const isDuplicate = ctx.duplicateDetector();
  const rows = [];

  const total = await readCsv(path.join(ctx.dataDir, FILE), REQUIRED, (row, n, complete) => {
    if (!complete) return ctx.audit(FILE, n, 'rejected', 'wrong_number_of_fields');
    ctx.screen.add(row);
    rows.push([row, n]);
  });

  // Second pass, so text fields are screened against every patient's identifiers.
  for (const [row, n] of rows) {
    if (isDuplicate(Object.values(row))) { ctx.audit(FILE, n, 'removed', 'duplicate_row'); continue; }
    if (!row.Id) { ctx.audit(FILE, n, 'rejected', 'missing_patient_id'); continue; }
    if (patients.has(row.Id)) { ctx.audit(FILE, n, 'rejected', 'conflicting_duplicate_patient_id'); continue; }
    const birth = parseDate(row.BIRTHDATE);
    if (!birth || birth > ctx.today) { ctx.audit(FILE, n, 'rejected', 'invalid_birth_date'); continue; }
    let death = row.DEATHDATE ? parseDate(row.DEATHDATE) : null;
    if (row.DEATHDATE && (!death || death < birth || death > ctx.today)) {
      ctx.audit(FILE, n, 'modified', 'invalid_death_date_blanked');
      death = null;
    }

    const offset = ctx.pseudo.offsetDays(row.Id);
    const token = ctx.pseudo.token('P', row.Id);
    patients.set(row.Id, { token, birth, death, offset });

    const category = (col) => {
      const v = row[col];
      if (!v) { ctx.count(FILE, `blank:${col}`); return null; }
      if (CATEGORY.test(v) && !ctx.screen.leaks(v)) return v;
      ctx.audit(FILE, n, 'modified', `unexpected_text_in_${col.toLowerCase()}_blanked`);
      return null;
    };
    const veryOld = ageOn(birth, death || ctx.today) > 89;
    if (veryOld) ctx.count(FILE, 'birth_date_hidden_age_over_89');

    insert.run({
      patient_id: token,
      birth_date: veryOld ? null : shiftDate(birth, offset),
      death_date: shiftDate(death, offset),
      gender: category('GENDER'), race: category('RACE'), ethnicity: category('ETHNICITY'),
      marital: category('MARITAL'), state: category('STATE'),
      name_token: ctx.pseudo.token('NAME', `${row.FIRST}|${row.LAST}`),
      address_token: ctx.pseudo.token('ADDR', row.ADDRESS),
      ssn_token: ctx.pseudo.token('SSN', row.SSN),
      drivers_token: ctx.pseudo.token('DRV', row.DRIVERS),
      passport_token: ctx.pseudo.token('PASS', row.PASSPORT),
    });
    ctx.count(FILE, 'loaded');
  }
  ctx.db.prepare('INSERT INTO file_stats VALUES (?, ?, ?)').run(FILE, total, patients.size);
  return patients;
}

module.exports = { loadPatients };
