'use strict';
// Independent cross-check: answers the research question straight from the raw CSVs,
// sharing no code with the pipeline. Usage: node test/verify.js <data-dir>
const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');

async function each(dir, file, onRow) {
  for await (const row of fs.createReadStream(path.join(dir, file)).pipe(csv())) onRow(row);
}

async function rawAnswer(dir) {
  const born = new Map();
  const diabetic = new Set();
  const firstMetformin = new Map();
  const matched = new Set();
  await each(dir, 'patients.csv', (r) => born.set(r.Id, r.BIRTHDATE.slice(0, 10)));
  await each(dir, 'conditions.csv', (r) => { if (r.CODE === '44054006') diabetic.add(r.PATIENT); });
  await each(dir, 'medications.csv', (r) => {
    if (!/metformin/i.test(r.DESCRIPTION)) return;
    const day = r.START.slice(0, 10);
    if (!firstMetformin.has(r.PATIENT) || day < firstMetformin.get(r.PATIENT)) {
      firstMetformin.set(r.PATIENT, day);
    }
  });
  await each(dir, 'observations.csv', (r) => {
    const first = firstMetformin.get(r.PATIENT);
    if (r.CODE !== '4548-4' || !first || !(Number(r.VALUE) > 5.7) || r.DATE.slice(0, 10) <= first) return;
    const birth = born.get(r.PATIENT);
    if (!birth || !diabetic.has(r.PATIENT)) return;
    const eighteenth = `${Number(birth.slice(0, 4)) + 18}${birth.slice(4)}`;
    if (first >= eighteenth) matched.add(r.PATIENT);
  });
  return matched.size;
}

module.exports = { rawAnswer };
if (require.main === module) {
  rawAnswer(process.argv[2]).then((n) => console.log(`Independent answer from raw files: ${n}`));
}
