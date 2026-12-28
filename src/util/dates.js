'use strict';
const DAY = 86400000;

/**
 * Accepts 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM:SS(Z|+hh:mm)' and returns the calendar
 * date as written (no timezone conversion). Returns null for impossible dates.
 */
function parseDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(text || '');
  if (!m) return null;
  const [, y, mo, d] = m;
  const date = new Date(Date.UTC(+y, +mo - 1, +d));
  // JavaScript rolls 30 Feb over into March, so compare the parts back.
  if (+y < 1850 || date.getUTCMonth() !== +mo - 1 || date.getUTCDate() !== +d) return null;
  return `${y}-${mo}-${d}`;
}

const shiftDate = (iso, days) =>
  iso === null ? null : new Date(Date.parse(iso) + days * DAY).toISOString().slice(0, 10);

/** Completed years between two ISO dates. */
function ageOn(birth, on) {
  const years = +on.slice(0, 4) - +birth.slice(0, 4);
  return on.slice(5) < birth.slice(5) ? years - 1 : years;
}

module.exports = { parseDate, shiftDate, ageOn };
