'use strict';
// Builds a small invented data folder: 60 patients, then deliberately bad rows.
const fs = require('fs');
const path = require('path');

const pid = (i) => `fake-patient-${String(i).padStart(3, '0')}`;
const EXPECTED_ANSWER = 25; // patients 1-25

const HEADERS = {
  patients: 'Id,BIRTHDATE,DEATHDATE,SSN,DRIVERS,PASSPORT,FIRST,LAST,MAIDEN,MARITAL,RACE,ETHNICITY,GENDER,ADDRESS,STATE',
  conditions: 'START,STOP,PATIENT,ENCOUNTER,CODE,DESCRIPTION',
  medications: 'START,STOP,PATIENT,ENCOUNTER,CODE,DESCRIPTION,REASONCODE',
  observations: 'DATE,PATIENT,ENCOUNTER,CODE,DESCRIPTION,VALUE,UNITS,TYPE',
};

const hba1c = (patient, date, value, unit = '%') =>
  `${date}T09:00:00Z,${patient},enc-1,4548-4,Hemoglobin A1c,${value},${unit},numeric`;

/** Each bad input, what it tries to break and the audit reason expected. */
const BAD_INPUTS = [
  { name: 'HbA1c in the wrong unit (mg/dL)', file: 'observations', row: hba1c(pid(30), '2016-01-01', 140, 'mg/dL'), reason: 'wrong_unit_for_test' },
  { name: 'Impossible date (30 February)', file: 'observations', row: hba1c(pid(30), '2016-02-30', 8), reason: 'invalid_date' },
  { name: 'Record for an unknown patient', file: 'observations', row: hba1c('fake-nobody', '2016-01-01', 8), reason: 'unknown_patient' },
  { name: 'Result dated in the future', file: 'observations', row: hba1c(pid(30), '2999-01-01', 8), reason: 'date_in_future' },
  { name: 'Result dated before birth', file: 'observations', row: hba1c(pid(30), '1901-01-01', 8), reason: 'date_before_birth' },
  { name: 'HbA1c of 650% (slipped decimal)', file: 'observations', row: hba1c(pid(30), '2016-03-01', 650), reason: 'value_out_of_range' },
  { name: 'Text where a number belongs', file: 'observations', row: hba1c(pid(30), '2016-03-02', 'high'), reason: 'non_numeric_value' },
  { name: 'The same row twice', file: 'observations', row: hba1c(pid(1), '2015-06-01', 6.5), reason: 'duplicate_row' },
  { name: 'Patient name hidden in a diagnosis', file: 'conditions', row: `2016-01-01,,${pid(31)},enc-1,1234,Seen with Zelda31 Quill31`, reason: 'identifier_in_description_removed' },
  { name: 'Row with missing fields', file: 'medications', row: `2016-01-01,,${pid(31)}`, reason: 'wrong_number_of_fields' },
];

function patientRow(i) {
  const born = i === 27 ? '2006-03-04' : '1960-03-04'; // patient 27 starts metformin as a child
  return [pid(i), born, '', `999-00-${1000 + i}`, `S99${1000 + i}`, `X99${1000 + i}X`,
    `Zelda${i}`, `Quill${i}`, '', 'M', 'white', 'nonhispanic', i % 2 ? 'F' : 'M',
    `${i} Invented Test Lane`, 'Nowhere'].join(',');
}

function writeFixtures(dir, { withBadInputs = true } = {}) {
  const rows = { patients: [], conditions: [], medications: [], observations: [] };
  for (let i = 1; i <= 60; i++) {
    rows.patients.push(patientRow(i));
    if (i > 30) continue;
    rows.conditions.push(`2014-05-01,,${pid(i)},enc-1,44054006,Diabetes`);
    rows.medications.push(`2015-01-10T08:00:00Z,,${pid(i)},enc-1,860975,24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet,44054006`);
  }
  for (let i = 1; i <= 24; i++) rows.observations.push(hba1c(pid(i), '2015-06-01', 6.5));
  rows.observations.push(
    hba1c(pid(25), '2015-06-01', 48, 'mmol/mol'), // converts to 6.54% and counts
    `2015-01-10T23:00:00Z,${pid(26)},enc-1,4548-4,Hemoglobin A1c,9,%,numeric`, // same day: no
    hba1c(pid(27), '2015-06-01', 7), // child at first metformin: no
    hba1c(pid(28), '2015-06-01', 5.7), // not ABOVE 5.7: no
    hba1c(pid(29), '2014-06-01', 8), // before metformin: no
  );
  if (withBadInputs) for (const bad of BAD_INPUTS) rows[bad.file].push(bad.row);

  fs.mkdirSync(dir, { recursive: true });
  for (const [name, list] of Object.entries(rows)) {
    fs.writeFileSync(path.join(dir, `${name}.csv`), [HEADERS[name], ...list, ''].join('\n'));
  }
  return dir;
}

module.exports = { writeFixtures, BAD_INPUTS, EXPECTED_ANSWER };
