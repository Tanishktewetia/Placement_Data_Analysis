# Placement Data Analysis Dashboard

**Live demo:** [placement-data-analysis.vercel.app](https://placement-data-analysis.vercel.app)

A fast, dependency-free dashboard for campus placement drives across the 2024, 2025 and 2026 batches: who recruited, which tier, what they paid, the eligibility cutoff, and how many students applied and were selected.

## Features

- **Batch switcher**: all batches together, or one at a time.
- **Instant filters**, no Apply button. Every filter combines with the others:
  - search by company or role
  - tier (Level 1 International … Level 7 Internships), with an explainer of each tier and its median CTC
  - offer type (Placement / ILP / not specified)
  - role family (Software & IT, Core Engineering, Data & AI, …)
  - CTC range in LPA
  - **Your score (%)**, which shows only drives whose eligibility cutoff you meet
  - hide internships, or show only drives that hired
- **Summary**: drives, unique companies, students selected, selection rate, median CTC, highest CTC.
- **Charts that follow the filters**: students selected by tier, top recruiters (click one to filter), salary spread, drives per month.
- **Sortable table**: click any column header. Rows with gaps in the source data carry a "!" marker explaining what is missing.
- **Download CSV** of exactly what is currently filtered.
- Responsive layout, plus light and dark mode that follows the system setting.

## Data pipeline

```
data/raw/2024.csv ┐
data/raw/2025.csv ├─ scripts/normalize.py ─┬─ data/placements.json       (loaded by the site)
data/raw/2026.csv ┘                        └─ data/placements_clean.csv  (flat cleaned export)
```

The raw exports have problems that `normalize.py` fixes:

| Problem in raw CSVs | What the script does |
|---|---|
| Commas inside values (e.g. `₹ 5,00,000.00 per Annum`, role lists) split text across columns, shifting CTC, eligibility and counts into the wrong place | Re-parses each row by what each token looks like (category, salary, %, count, eligibility note), not by its position |
| "Selected" larger than "Applied" because an extra eligibility value pushed the counts one column to the right | Recovers the applied count; marks selected as missing |
| Same category written many ways (`Level 4 - Dream`, `Level 4 - Dream (Placement)`, `IT / Non- Engineering`) | Splits it into **level**, **tier** and **offer type** (Placement / ILP / Not specified) |
| Same company spelled differently across years (`Valeo` / `Valeo India Pvt Ltd`, `WellsFargo` / `Wells Fargo`, SHOUTING CASE) | Alias table plus consistent casing, giving 552 unique companies |
| CTC as `0 LPA`, `NIL`, `NA`, `-`, ranges (`9-18LPA`) or rupees typed as LPA (`1225000.00 LPA`) | Stores a number in LPA, or *not disclosed*; converts rupees to LPA |
| Free-text roles (`INTERN`, `Intern`, `INTERNSHIP`, `GET/PGET`, `GET & PGET`) | Cleans the text and assigns a **role family** |
| Dates as `DD-MM-YYYY` | ISO `YYYY-MM-DD` |
| Exact duplicate rows | Dropped |

Nothing is invented: if a value can't be recovered with confidence it is left blank, and the row lists why in its data notes. Selection rate only counts drives where both applied and selected are known.

To rebuild the data after editing a raw CSV:

```bash
python3 scripts/normalize.py
```

## Run locally

The page loads its data with `fetch`, so serve it over HTTP instead of opening the file directly:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

- `index.html`, `index.css`, `app.js`: the dashboard (vanilla HTML/CSS/JS, no external libraries)
- `data/raw/*.csv`: original exports, kept untouched
- `data/placements.json`, `data/placements_clean.csv`: normalized output
- `scripts/normalize.py`: the cleaning script (Python 3 standard library only)

## License

MIT
