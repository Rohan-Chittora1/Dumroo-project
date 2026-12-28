'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/** Secret key for pseudonyms: CLINICAL_SALT, else a random one kept in <outDir>/.salt. */
function loadSalt(outDir) {
  if (process.env.CLINICAL_SALT) return process.env.CLINICAL_SALT;
  const file = path.join(outDir, '.salt');
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  return fs.readFileSync(file, 'utf8').trim();
}

function makePseudonymiser(salt, { maxShiftDays, shift }) {
  const hmac = (value) => crypto.createHmac('sha256', salt).update(value).digest();
  return {
    /** Stable made-up ID. Keyed, so it cannot be rebuilt by hashing a list of SSNs. */
    token: (kind, value) =>
      value ? `${kind}_${hmac(`${kind}:${value}`).toString('hex').slice(0, 20)}` : null,
    /** Per-patient offset in [-max, -1] or [1, max] days. Never stored. */
    offsetDays(patientId) {
      if (!shift) return 0;
      const n = hmac(`shift:${patientId}`).readUInt32BE(0) % (2 * maxShiftDays);
      return n < maxShiftDays ? n - maxShiftDays : n - maxShiftDays + 1;
    },
  };
}

const words = (text) => String(text).toLowerCase().match(/[a-z0-9-]+/g) || [];

/**
 * Remembers every identifying value seen in patients.csv so that free text from any
 * file can be screened, and the finished database can be checked, against it.
 */
function makeIdentifierScreen() {
  const single = new Set(); // names and ID numbers
  const phrases = new Set(); // street addresses
  return {
    add(row) {
      for (const col of ['Id', 'SSN', 'DRIVERS', 'PASSPORT', 'FIRST', 'LAST', 'MAIDEN']) {
        const v = (row[col] || '').trim().toLowerCase();
        if (v.length >= 3) single.add(v);
      }
      if (row.ADDRESS) phrases.add(words(row.ADDRESS).join(' '));
    },
    leaks(text) {
      if (!text) return false;
      const w = words(text);
      if (w.some((x) => single.has(x))) return true;
      if (w.length < 3) return false;
      for (let i = 0; i + 2 < w.length; i++) {
        // A street address starts with a house number; only then search the address list.
        if (/^\d+$/.test(w[i])) {
          for (let j = i + 3; j <= Math.min(w.length, i + 8); j++) {
            if (phrases.has(w.slice(i, j).join(' '))) return true;
          }
        }
      }
      return false;
    },
  };
}

module.exports = { loadSalt, makePseudonymiser, makeIdentifierScreen };
