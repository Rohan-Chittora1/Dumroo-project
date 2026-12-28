# Design

**Flow:** CSV stream → checks → pseudonymise and shift → SQLite → count-only API. One transaction: a failed run leaves no database.

## Cleaning rules
| Finding | Rule | Rows |
|---|---|---|
| Identical observation rows | Remove | 1,249 |
| Same patient, code and day, different content | Keep (cannot tell which is right) | 8,549 meds, 10,465 obs |
| Globulin labelled g/L, values 2.0–3.5 | Label is wrong: call it g/dL, keep value | 12,773 |
| eGFR mL/min and mL/min/{1.73_m2} | Same LOINC, one label | 14,640 |
| `[iU]/L` and `U/L` | Synonyms | 30 |
| Stop before start | Blank the stop date | 70 |
| Dated after death | Keep and flag (records can be filed late) | 2,222 |
| ECG waveforms and images | Remove the value (could identify a person) | 2,144 |
| Blank optional fields | Store NULL, count | see `report.json` |

Rejected: unknown patient, impossible, future or pre-birth date, blank or non-numeric value, unknown unit, HbA1c outside 2–25%. The hackathon data triggers none of these; the tests do. Dates keep the calendar day as written. Drug names come from the description, with overrides for brands.

## Privacy
Names, address and ID numbers become HMAC tokens with a secret key. Geography below state, costs and payer are dropped. Each patient's dates move by one offset of 1–365 days. Age is computed **before** shifting, because leap days can move a birthday, and is capped at 90. Birth dates are hidden over 89. Free text is screened, and the finished database is checked against every identifier; a hit stops the build.

## Several queries that together reveal one person
Refuse counts under 10, and cohorts that exclude only 1–9 patients. **My feature, the differencing guard:** every answered cohort is stored, and a new one differing from any of them by 1–9 *members* is refused. Comparing totals would block unrelated groups of similar size and miss two equal-sized groups that swap one person. The idea comes from the "tracker" attack on statistical databases, where each answer is safe but the subtraction is not.

It is coded, but it does **not** stop attacks combining three or more cohorts, and a refusal itself hints that a small difference exists. Next steps would be differential privacy (calibrated noise with a budget per user), authentication, rate limits, a fixed list of allowed thresholds and human review of the query log.

## Limits and what I left out
- The guard compares every past cohort, so it slows as the ledger grows. Deleting the ledger resets it.
- Pseudonymised data is not anonymous: rare combinations of race, state and diagnoses remain.
- Name screening can miss misspellings and can over-remove surnames that are ordinary words.
- Unit and range rules cover the labs in `config/lab_units.json`. Other tests with mixed units keep only the majority unit.
- No encryption at rest, authentication or incremental loads; queries count patients only.

## AI log
Used Claude to profile the data and write the code, tests and documents.

| What the AI got wrong or what changed | Fix |
|---|---|
| First guard idea compared cohort totals | Changed to compare members |
| A 100-character text limit meant for images also removed 421 drug descriptions | Separate limit for labels; caught by reading the rule counts |
| A test assumed the simple checker would miss a mmol/mol result; it counted it | Corrected the expectation |
| A clean `npm ci` tried to compile `better-sqlite3` and failed | Added `.npmrc` to use the shipped binaries; found by installing from a fresh unzip |
| `npm test` also ran the standalone checker as a test, which failed | Point the script at the test file |

*My own changes and rejections (fill in before submitting):*
