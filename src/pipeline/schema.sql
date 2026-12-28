-- Holds pseudonymised records only. Researchers reach it through the query layer.
CREATE TABLE patients (
  patient_id TEXT PRIMARY KEY,
  birth_date TEXT,            -- shifted; blank for ages over 89
  death_date TEXT,            -- shifted
  gender TEXT, race TEXT, ethnicity TEXT, marital TEXT, state TEXT,
  name_token TEXT, address_token TEXT, ssn_token TEXT, drivers_token TEXT, passport_token TEXT
);
CREATE TABLE conditions (
  patient_id TEXT NOT NULL REFERENCES patients, encounter_id TEXT,
  start_date TEXT NOT NULL, stop_date TEXT,
  code TEXT NOT NULL, description TEXT, age_at_start INTEGER
);
CREATE TABLE medications (
  patient_id TEXT NOT NULL REFERENCES patients, encounter_id TEXT,
  start_date TEXT NOT NULL, stop_date TEXT,
  code TEXT NOT NULL, generic_name TEXT NOT NULL, description TEXT,
  reason_code TEXT, age_at_start INTEGER
);
CREATE TABLE observations (
  patient_id TEXT NOT NULL REFERENCES patients, encounter_id TEXT,
  obs_date TEXT NOT NULL,
  code TEXT NOT NULL, description TEXT,
  value_num REAL, value_text TEXT, unit TEXT
);
-- One line for each row rejected, removed or changed. Never holds raw values.
CREATE TABLE audit (file TEXT, row_number INTEGER, action TEXT, reason TEXT);
CREATE TABLE file_stats (file TEXT PRIMARY KEY, rows_read INTEGER, rows_loaded INTEGER);
-- Counts for rules that touch too many rows to list one by one.
CREATE TABLE rule_counts (file TEXT, rule TEXT, rows INTEGER, PRIMARY KEY (file, rule));
