'use strict';
const config = require('../../config/lab_units.json');

const round = (n) => Math.round(n * 100) / 100;

/**
 * Bring one numeric result to the canonical unit for its LOINC code.
 * Returns { value, unit, rule } or { error }.
 */
function normaliseLab(code, value, unit) {
  const lab = config.labs[code];
  let rule = null;
  let u = unit;
  if (config.aliases[u]) {
    u = config.aliases[u];
    rule = 'unit_synonym_renamed';
  }
  if (!lab) return { value, unit: u, rule };

  let v = value;
  if (u !== lab.unit) {
    const conversion = lab.convert?.[u];
    if (lab.relabel?.includes(u)) {
      rule = 'unit_relabelled_same_scale';
    } else if (conversion && conversion.onlyIfAbove !== undefined && v <= conversion.onlyIfAbove) {
      // The label says g/L but the number is already on the g/dL scale.
      rule = 'unit_label_wrong_value_kept';
    } else if (conversion) {
      v = round(v * conversion.multiply + conversion.add);
      rule = 'unit_converted';
    } else {
      return { error: 'wrong_unit_for_test' };
    }
  }
  if (lab.min !== undefined && (v < lab.min || v > lab.max)) return { error: 'value_out_of_range' };
  return { value: v, unit: lab.unit, rule };
}

module.exports = { normaliseLab };
