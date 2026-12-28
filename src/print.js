'use strict';
const path = require('path');
const Database = require('better-sqlite3');

function printReport(outDir) {
  const db = new Database(path.join(outDir, 'clinical.db'), { readonly: true });
  console.log('\nRows per file');
  console.table(db.prepare('SELECT * FROM file_stats').all());
  console.log('Cleaning rules and rows affected');
  console.table(db.prepare(`SELECT file, rule, rows FROM rule_counts
    WHERE rule <> 'loaded' ORDER BY file, rule`).all());
  db.close();
}

module.exports = { printReport };
