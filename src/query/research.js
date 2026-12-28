'use strict';

/** Adults (at first metformin) with diabetes and a later HbA1c above 5.7%. */
module.exports = {
  diagnosis: '44054006',
  drug: 'metformin',
  min_age_at_first_drug: 18,
  lab: { code: '4548-4', op: '>', value: 5.7, after_first_drug: true },
};
