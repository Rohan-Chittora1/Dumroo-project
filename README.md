# Mini Clinical Data Platform

Turns four raw CSV files into one pseudonymised SQLite database that can only be queried for patient counts.

## Setup and run
Requires Node.js 22 or later.

```bash
npm ci
node src/index.js --data-dir ./coherent-clinical-data-csv
```

This one command builds `out/clinical.db`, prints the cleaning report and answers the research question
(66 patients on the hackathon data; about 40 seconds on one core).

| Command | What it does |
|---|---|
| `npm run demo -- <data-dir>` | Cleaning report, answer with and without date shifting, bad inputs, API attacks |
| `npm test` | Tests on invented data |
| `npm run verify -- <data-dir>` | Recomputes the answer from the raw CSVs, sharing no code with the pipeline |
| `node src/index.js --data-dir <dir> --serve` | Builds, then serves the API on 127.0.0.1:3000 |

Options: `--out <folder>`, `--port <n>`, `--no-shift` (testing only: keeps real dates).
The pseudonym key is `CLINICAL_SALT`, or else a random key saved in `out/.salt`. Never commit it.

## Query API
`POST /count` with any of these filters, combined with AND:

```bash
curl -s http://127.0.0.1:3000/count -H 'Content-Type: application/json' -d '{
  "diagnosis": "44054006",
  "drug": "metformin",
  "min_age_at_first_drug": 18,
  "lab": { "code": "4548-4", "op": ">", "value": 5.7, "after_first_drug": true }
}'
```

Also: `max_age_at_first_drug`, `gender` (`M` or `F`). On Windows PowerShell, use `Invoke-RestMethod`.
The reply is `{"status":"ok","count":N}` or `{"status":"refused","reason":"..."}`.

## Outputs
`out/clinical.db` (data and audit table), `out/audit.csv` (rejected, removed, changed and flagged rows),
`out/report.json` (counts per rule), `out/ledger.db` (answered cohorts).
The database is record-level: give researchers the API, not the file.

## Layout
`src/pipeline` ingest and clean, `src/query` filters and guard, `src/api` HTTP, `config` unit and drug rules.

Data: Coherent Data Set, MITRE, CC BY 4.0. Not included in this repository.
