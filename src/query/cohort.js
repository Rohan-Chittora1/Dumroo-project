'use strict';

const OPERATORS = { '>': '>', '>=': '>=', '<': '<', '<=': '<=', '=': '=' };
const ALLOWED = ['diagnosis', 'drug', 'lab', 'gender', 'min_age_at_first_drug', 'max_age_at_first_drug'];

class QueryError extends Error {}

const need = (ok, message) => { if (!ok) throw new QueryError(message); };

/**
 * Turn a filter object into parameterised SQL returning the matching patient IDs.
 * The IDs are used only inside the server and are never sent to a caller.
 *
 * { diagnosis: '44054006', drug: 'metformin', min_age_at_first_drug: 18,
 *   lab: { code: '4548-4', op: '>', value: 5.7, after_first_drug: true }, gender: 'F' }
 */
function buildCohortQuery(filters) {
  need(filters && typeof filters === 'object' && !Array.isArray(filters), 'Filters must be an object.');
  // An ignored, misspelt filter would silently give a wrong answer, so reject it.
  for (const key of Object.keys(filters)) need(ALLOWED.includes(key), `Unknown filter: ${key}`);
  need(Object.keys(filters).length > 0, 'At least one filter is required.');

  const where = [];
  const params = {};
  const { diagnosis, drug, lab, gender } = filters;
  const { min_age_at_first_drug: minAge, max_age_at_first_drug: maxAge } = filters;

  if (diagnosis !== undefined) {
    need(typeof diagnosis === 'string' && diagnosis, 'diagnosis must be a SNOMED code string.');
    where.push('p.patient_id IN (SELECT patient_id FROM conditions WHERE code = @diagnosis)');
    params.diagnosis = diagnosis;
  }

  let firstDrug = '';
  if (drug !== undefined) {
    need(typeof drug === 'string' && /^[a-z0-9 -]+$/i.test(drug), 'drug must be a generic name.');
    params.drug = `% / ${drug.toLowerCase()} / %`;
    // Matches the ingredient on its own or inside a combination product.
    firstDrug = `WITH first_drug AS (
      SELECT patient_id, MIN(start_date) AS first_date, MIN(age_at_start) AS age
      FROM medications WHERE ' / ' || generic_name || ' / ' LIKE @drug
      GROUP BY patient_id) `;
    where.push('p.patient_id IN (SELECT patient_id FROM first_drug)');
  }

  for (const [value, op, name] of [[minAge, '>=', 'minAge'], [maxAge, '<=', 'maxAge']]) {
    if (value === undefined) continue;
    need(drug !== undefined, 'An age-at-first-drug filter needs a drug.');
    need(Number.isInteger(value) && value >= 0 && value <= 89, 'Ages must be whole numbers from 0 to 89.');
    where.push(`p.patient_id IN (SELECT patient_id FROM first_drug WHERE age ${op} @${name})`);
    params[name] = value;
  }

  if (lab !== undefined) {
    need(lab && typeof lab === 'object', 'lab must be an object.');
    for (const key of Object.keys(lab)) {
      need(['code', 'op', 'value', 'after_first_drug'].includes(key), `Unknown lab filter: ${key}`);
    }
    need(typeof lab.code === 'string' && lab.code, 'lab.code must be a LOINC code string.');
    need(Object.hasOwn(OPERATORS, lab.op), 'lab.op must be one of > >= < <= =');
    need(Number.isFinite(lab.value), 'lab.value must be a number.');
    let sql = `SELECT o.patient_id FROM observations o`;
    let condition = `o.code = @labCode AND o.value_num ${OPERATORS[lab.op]} @labValue`;
    if (lab.after_first_drug) {
      need(drug !== undefined, 'after_first_drug needs a drug.');
      sql += ' JOIN first_drug f ON f.patient_id = o.patient_id';
      condition += ' AND o.obs_date > f.first_date'; // strictly a later day
    }
    where.push(`p.patient_id IN (${sql} WHERE ${condition})`);
    params.labCode = lab.code;
    params.labValue = lab.value;
  }

  if (gender !== undefined) {
    need(['M', 'F'].includes(gender), "gender must be 'M' or 'F'.");
    where.push('p.gender = @gender');
    params.gender = gender;
  }

  return { sql: `${firstDrug}SELECT p.patient_id FROM patients p WHERE ${where.join(' AND ')}`, params };
}

module.exports = { buildCohortQuery, QueryError };
