'use strict';
const fs = require('fs');
const csv = require('csv-parser');
const { pipeline } = require('stream');

/** Stream a CSV file row by row. Fails fast if a required column is missing. */
async function readCsv(file, required, onRow) {
  if (!fs.existsSync(file)) throw new Error(`Missing input file: ${file}`);
  let columns = null;
  const parser = csv({ mapHeaders: ({ header }) => header.replace(/^\uFEFF/, '').trim() });
  parser.on('headers', (headers) => {
    columns = headers.length;
    const missing = required.filter((c) => !headers.includes(c));
    if (missing.length) parser.destroy(new Error(`${file}: missing column(s) ${missing.join(', ')}`));
  });
  const stream = pipeline(fs.createReadStream(file), parser, () => {});
  let rowNumber = 1; // the header is row 1
  for await (const row of stream) {
    rowNumber += 1;
    onRow(row, rowNumber, Object.keys(row).length === columns);
  }
  return rowNumber - 1;
}

module.exports = { readCsv };
