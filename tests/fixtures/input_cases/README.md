# Input test fixtures

These files reflect the current upload/API validation rules.

## Upload files

Use files in uploads/ on the Your File Analysis page, or send the file bytes to POST /api/v1/test-cases/predict.

- Valid schema: 26 numeric columns in this order: unit, cycle, op1, op2, op3, s1 through s21. Header is optional. With a header, all required columns must exist; extra columns are ignored. Comma, semicolon, spaces, and tabs are accepted separators.
- A file must be UTF-8 text and no larger than 5 MiB.
- Maximum 60,000 data rows and 200 distinct engines.
- unit and cycle values must be whole numbers; values must be present and numeric.
- Duplicate unit/cycle rows are rejected during feature building.
- Planning thresholds are integers: critical 1–124, attention 2–125, and attention must be greater than critical.

Expected upload outcomes:

- valid_fd001_header.csv, valid_fd001_headerless.txt, valid_fd001_semicolon.csv, valid_header_extra_column.csv: accepted; HTTP 200 when the model is ready.
- valid_200_engines_boundary.csv: valid engine-count boundary; HTTP 200.
- invalid_missing_sensor_column.csv, invalid_nonnumeric_value.csv, invalid_missing_value.csv, invalid_fractional_cycle.csv, invalid_duplicate_unit_cycle.csv, invalid_201_engines.csv, invalid_60001_rows.csv, invalid_empty.txt and invalid_non_utf8.txt: rejected with HTTP 422.
- invalid_over_5_mib.txt is 5 MiB plus one byte and should be rejected with HTTP 413.

The valid sensor readings are sampled from the NASA C-MAPSS FD001 test sensor file and contain no official RUL labels.

`uploads/fd001_reserved_20_engine_test_case.csv` is the reproducible full-history upload sample. It contains 20 engine IDs selected with seed 42 from the official 100-engine test input. Those IDs are reserved from the default 80-engine Fleet and Model Performance cohort. It is also downloadable from **Your File Analysis** in the running UI.

After a successful upload, the API returns a `dataset_id`. Pass it to `/api/v1/fleet`, `/api/v1/engines/{engine_id}`, or `/api/v1/cost-scenarios` to read the same uploaded predictions across the app. The frontend stores the active ID for the current browser tab; **Clear** restores the default 80-engine cohort. Uploaded datasets live in backend memory and expire when the API restarts.

## Planning threshold cases

planning_threshold_cases.json lists valid lower/upper boundaries plus invalid ranges and relationships. Enter the values on the upload page, or use them as query values on the API.

## Cost scenario payloads

Each JSON file in cost_scenarios/ is a request body for POST /api/v1/cost-scenarios. The request requires exactly these fields:

- attention_threshold_cycles: integer 1–125
- scenario_horizon_cycles: integer 1–10,000
- preventive_cost_usd: finite number 0–1,000,000,000
- failure_cost_usd: finite number 0–1,000,000,000
- fixed_interval_cycles: integer 1–100,000

Files starting with valid_ should return HTTP 200. Files starting with invalid_ should return HTTP 422. Extra fields are forbidden, and all five fields are required.
