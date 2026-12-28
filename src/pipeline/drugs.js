'use strict';
const overrides = require('../../config/drug_overrides.json');

// Salt and ester words dropped from the end of an ingredient name.
const SALT = /\s+(hydrochloride|hydrocholoride|hydrobromide|sulfate|sodium|potassium|maleate|bitartrate|citrate|monohydrate|acetate|propionate)(\s+porcine)?$/;
// Names where that word is part of the drug itself.
const KEEP = new Set(['ferrous sulfate', 'sodium chloride']);
const FORM = /\s+(oral|injectable|injection|topical|inhalant|inhalation|metered|dry|transdermal|intrauterine|drug|extended|delayed|auto-injector|prefilled|pen|mucosal|vaginal|chewable)\b.*$/;

function cleanIngredient(part) {
  let name = part
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^nda\d+ /, '')
    .replace(/^abuse-deterrent /, '')
    .replace(/^([\d.]+ (hr|ml|actuat) )+/, '')
    .replace(/\s*\d.*$/, '') // strength and everything after it
    .replace(FORM, '');
  while (SALT.test(name) && !KEEP.has(name)) name = name.replace(SALT, '');
  return name.trim();
}

/**
 * Generic name for a prescription. Known brand-only or irregular codes come from
 * config/drug_overrides.json; everything else is parsed from the description, so a
 * new folder with unseen codes still works.
 */
function genericName(code, description) {
  if (overrides[code]) return overrides[code];
  const parts = description.replace(/\[[^\]]*\]/g, '').split(' / ').map(cleanIngredient);
  return [...new Set(parts.filter(Boolean))].sort().join(' / ') || null;
}

module.exports = { genericName };
