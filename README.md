<div align="center">

<img src="docs/assets/banner.svg" width="100%" alt="Placement Data Analysis: clean data, instant filters, honest numbers. 927 drives, 552 companies, 14,731 students selected.">

<br>

<a href="https://placement-data-analysis.vercel.app"><img src="https://img.shields.io/badge/live%20demo-online-34d399?style=flat-square&labelColor=0b1426&logo=vercel&logoColor=white" alt="Live demo"></a>
<img src="https://img.shields.io/badge/JavaScript-vanilla-f7df1e?style=flat-square&labelColor=0b1426&logo=javascript&logoColor=f7df1e" alt="Vanilla JavaScript">
<img src="https://img.shields.io/badge/Python-3%20stdlib-6ea8ff?style=flat-square&labelColor=0b1426&logo=python&logoColor=white" alt="Python 3 standard library">
<img src="https://img.shields.io/badge/runtime%20deps-0-38bdf8?style=flat-square&labelColor=0b1426" alt="Zero runtime dependencies">
<img src="https://img.shields.io/badge/data-927%20drives%20%C2%B7%203%20batches-5eead4?style=flat-square&labelColor=0b1426" alt="927 drives across 3 batches">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-a78bfa?style=flat-square&labelColor=0b1426" alt="MIT License"></a>

<a href="https://placement-data-analysis.vercel.app"><img src="https://img.shields.io/badge/Open%20the%20dashboard-%E2%86%92-2563eb?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open the live dashboard"></a>

<sub><a href="https://placement-data-analysis.vercel.app">Live demo</a> · <a href="#-use-your-own-data">Use your own data</a> · <a href="#-data-cleaning">How the data is cleaned</a> · <a href="#-quick-start">Run it locally</a> · <a href="https://github.com/Tanishktewetia/Placement_Data_Analysis/issues">Report a bug</a></sub>

<br>

<img src="docs/assets/tour.svg" width="94%" alt="Animated tour of the dashboard: overview, instant filters, interactive charts, sortable table, tier guide and dark mode">

</div>

Every campus placement drive from the **2024, 2025 and 2026 batches** in one fast dashboard: who recruited, which tier, what they paid, the eligibility cutoff, and how many students applied and got selected. The raw exports were messy (values split across columns, impossible counts, the same company spelled several ways), so the data is **cleaned once by a script** and then **filtered instantly in your browser**. Nothing is guessed: where the source is missing a number, the dashboard shows a gap and tells you why. Have data for another batch or college? **Upload your own CSV**, and it is cleaned the same way, right in your browser.

<img src="docs/assets/divider.svg" width="100%" alt="">

## ✨ Highlights

<table>
<tr>
<td width="33%" valign="top">

### ⚡ Instant filters
Nine filters that combine: batch, search, tier, offer type, role family, CTC range, your score, internships and hired-only. Results update as you type, in about 2–20 ms.

</td>
<td width="33%" valign="top">

### 🧹 Normalized data
About 70 broken rows repaired, categories split into level, tier and offer type, and 552 companies merged from their many spellings.

</td>
<td width="33%" valign="top">

### 🎯 Am I eligible?
Enter your percentage in **Your score** and see only the drives whose cutoff you meet, along with what they paid and how many got in.

</td>
</tr>
<tr>
<td valign="top">

### 📊 Charts that follow you
Students selected by tier, top recruiters, salary spread and drives per month all recalculate for whatever you've filtered. Click a recruiter to jump to its drives.

</td>
<td valign="top">

### 🔎 Honest gaps
Rows with missing source data carry a **!** marker that says exactly what's missing. The selection rate only counts drives where both numbers are known.

</td>
<td valign="top">

### 📱 Anywhere, light or dark
Responsive down to phone width, dark mode that follows your system, and a sortable table. Charts work with the keyboard too.

</td>
</tr>
<tr>
<td valign="top">

### 📤 Your own CSVs
Drop in the export for a new batch, or any CSV with a Company column. It is cleaned with the same rules, and every chart and filter switches to it.

</td>
<td valign="top">

### 🔁 CSV in, CSV out
Download the current view as a CSV and upload it again unchanged. A template shows which columns the dashboard reads.

</td>
<td valign="top">

### 🔒 Private by design
No backend and no tracking. Uploaded files are cleaned on your device and remembered only in your browser.

</td>
</tr>
</table>

<img src="docs/assets/divider.svg" width="100%" alt="">

## 📤 Use your own data

Have the export for a newer batch, or another college's numbers? Click **Upload CSV** (or drop files anywhere on the page). Every chart, filter and KPI then runs on your files, either on their own or added to the bundled 2024–2026 data.

- **Private.** Files are cleaned in your browser by [`normalize.js`](normalize.js) and never leave your device. The dashboard remembers them for your next visit until you click *Back to original data*.
- **Same cleaning rules.** `normalize.js` applies the same rules as `scripts/normalize.py`, including the repair of comma-split rows in the placement cell's export. [`scripts/check_normalizer.mjs`](scripts/check_normalizer.mjs) checks that both produce identical output on the bundled files.
- **Flexible columns.** Any other CSV is read by column name, in any order. It can be comma-, semicolon- or tab-separated, and it accepts dates like `14/08/26` or `14 Aug 2026` and salaries like `6-8 LPA` or `₹12,00,000`. Only a **Company** column is required. If there's no batch column, the dialog asks for one.
- **Round-trips.** The dashboard's own *Download CSV* file can be uploaded again unchanged, and the dialog offers a template to start from.

<table>
<tr>
<td width="55%"><img src="docs/screenshots/08-upload.webp" alt="Upload dialog with a placement-cell export and a second file that is asking which batch it belongs to"><p align="center"><sub><b>Upload dialog</b>: each file is checked before anything changes</sub></p></td>
<td width="45%"><img src="docs/screenshots/09-custom-data.webp" alt="Dashboard showing uploaded data, with a banner naming the files and buttons to edit them or go back to the original data"><p align="center"><sub><b>Your data</b>: batches, charts and KPIs follow the files</sub></p></td>
</tr>
</table>

<img src="docs/assets/divider.svg" width="100%" alt="">

## 🖼️ Screenshots

<table>
<tr>
<td width="50%"><img src="docs/screenshots/01-overview.webp" alt="Dashboard overview with summary tiles and charts"><p align="center"><sub><b>Overview</b> of all 927 drives</sub></p></td>
<td width="50%"><img src="docs/screenshots/02-overview-dark.webp" alt="The same overview in dark mode"><p align="center"><sub><b>Dark mode</b> follows your system</sub></p></td>
</tr>
<tr>
<td><img src="docs/screenshots/03-filtered.webp" alt="Filtered to the 2025 batch, Software and IT roles, internships hidden"><p align="center"><sub><b>Instant filters</b>: 2025 · Software &amp; IT · no internships</sub></p></td>
<td><img src="docs/screenshots/06-tier-guide.webp" alt="Tier guide dialog listing each tier with its median CTC"><p align="center"><sub><b>Tier guide</b> with median CTC per tier</sub></p></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/04-charts.webp" alt="Four charts: students selected by tier, top recruiters with a tooltip, salary spread and drives per month"><p align="center"><sub><b>Interactive charts</b>: hover for details, click a recruiter to filter</sub></p></td>
</tr>
</table>

<table>
<tr>
<td width="68%"><img src="docs/screenshots/05-table.webp" alt="Table of drives sorted by CTC, with data-quality markers"><p align="center"><sub><b>Sortable table</b>, with a <b>!</b> on rows that have source gaps</sub></p></td>
<td width="32%" align="center"><img src="docs/screenshots/07-mobile.webp" alt="Dashboard on a phone-sized screen"><p align="center"><sub><b>Phone layout</b></sub></p></td>
</tr>
</table>

<img src="docs/assets/divider.svg" width="100%" alt="">

## 🏗️ Architecture

<p align="center"><img src="docs/assets/architecture.svg" width="100%" alt="Architecture: three raw CSVs are cleaned by scripts/normalize.py into placements.json and placements_clean.csv, served as static files; in the browser app.js fetches the JSON once, filters in a single pass, aggregates and renders KPIs, charts and the table. An optional lane shows an uploaded CSV cleaned in the browser by normalize.js and handed to app.js"></p>

The heavy work happens **once, at build time**, in `scripts/normalize.py`. The site is just static files: the browser downloads one 116 KB JSON file and does all filtering and charting in memory. There is no server, no database and no third-party script.

Uploads take a second path through the same pipeline. When you add a file, the page loads `normalize.js`, a JavaScript port of the cleaning script. It cleans the file on your device, then hands the records to `app.js` exactly as if they had come from `placements.json`. `scripts/check_normalizer.mjs` keeps the two cleaners in step: the JavaScript port has to rebuild `placements.json` byte for byte.

### What happens when you change a filter

```mermaid
sequenceDiagram
    autonumber
    actor U as 🧑‍🎓 You
    participant F as 🎛️ Filters
    participant A as ⚙️ app.js
    participant D as 🗂️ 927 drives in memory
    participant V as 📊 KPIs, charts, table
    U->>F: Pick 2025, type "amazon", set CTC ≥ 10
    F->>A: input event (typing is debounced 120 ms)
    A->>D: One pass over every drive, checking all 9 filters
    D-->>A: Matching drives
    A->>A: Sort, then aggregate tiers, recruiters, CTC bands, months
    A->>V: Render 6 KPIs, 4 charts and the first 100 rows
    Note over A,V: About 2–20 ms in total. No network request.
```

<img src="docs/assets/divider.svg" width="100%" alt="">

## 🧹 Data cleaning

The three raw exports in [`data/raw/`](data/raw) are kept exactly as they were. [`scripts/normalize.py`](scripts/normalize.py) reads them and writes the cleaned dataset.

| Problem in the raw CSVs | What the script does |
| --- | --- |
| A comma inside a value (`₹ 5,00,000.00 per Annum`, a list of roles) split it across columns, so salary, eligibility and counts landed in the wrong place | Re-parses every row by what each value **looks like** (category, salary, %, count, eligibility note), not by which column it's in |
| 27 rows had more students selected than applied, because an extra value pushed the counts one column right | Recovers the applied count and marks selected as missing |
| One category, many spellings: `Level 4 - Dream`, `Level 4 - Dream (Placement)`, `IT / Non- Engineering` | Splits it into **level**, **tier** and **offer type** (Placement, ILP or not specified) |
| The same company spelled differently across years: `Valeo` / `Valeo India Pvt Ltd`, `WellsFargo` / `Wells Fargo`, ALL CAPS names | Alias table plus consistent casing, giving **552** unique companies |
| CTC written as `0 LPA`, `NIL`, `NA`, `-`, a range (`9-18LPA`) or rupees typed as LPA (`1225000.00 LPA`) | A number in LPA, or *not disclosed*; rupees converted to LPA |
| Free-text roles: `INTERN`, `Intern`, `INTERNSHIP`, `GET/PGET`, `GET & PGET` | Cleaned text plus one of 8 **role families** |
| Dates as `DD-MM-YYYY`, and 3 exact duplicate rows | ISO dates; duplicates dropped |

<details>
<summary><b>▶ See one broken row get repaired</b></summary>

<br>

**Raw** (`data/raw/2024.csv`, line 242): the role contained commas, so it spilled into the Category and CTC columns and pushed everything else right.

```csv
New Street Tech,03-12-2023,Engineering Interns (Fronted,Backend,QA &,60%,Level 3 - Super Dream (ILP),10 LPA
```

**Cleaned** (`data/placements_clean.csv`):

| Company | Role | Tier | Offer | CTC | Cutoff | Applied | Selected | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| New Street Tech | Engineering Interns (Fronted, Backend, QA) | L3 Super Dream | ILP | 10 LPA | 60% | – | – | Role rebuilt from split columns; counts missing in source |

The student counts were lost in the original export, so they stay empty and flagged instead of being guessed.

</details>

### 📊 The dataset at a glance

| Batch | Drives | Companies | Students selected | Selection rate | Median CTC | Highest CTC |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 2024 | 393 | 345 | 3,526 | 0.92% | 7 LPA | 75 LPA · Razorpay |
| 2025 | 332 | 296 | 5,831 | 1.67% | 6.5 LPA | 48 LPA · Virtusa |
| 2026 | 202 | 176 | 5,374 | 1.78% | 8 LPA | 37.4 LPA · Samsung Prism |
| **All** | **927** | **552** | **14,731** | **1.42%** | **7 LPA** | **75 LPA · Razorpay** |

<sub>Selection rate counts only drives where both applied and selected are known. 114 rows carry at least one data note (78 of them just "CTC not disclosed").</sub>

<img src="docs/assets/divider.svg" width="100%" alt="">

## 🚀 Quick start

The page loads its data with `fetch`, so serve the folder over HTTP rather than opening `index.html` directly:

```bash
git clone https://github.com/Tanishktewetia/Placement_Data_Analysis.git
cd Placement_Data_Analysis
python3 -m http.server 8000
```

Then open **http://localhost:8000**.

**Changed a raw CSV?** Rebuild the dataset (Python 3, nothing to install):

```bash
python3 scripts/normalize.py
```

It prints a short report (records, companies, how many rows each data note applies to) and rewrites `data/placements.json` and `data/placements_clean.csv`.

**Changed a cleaning rule?** Make the same change in `normalize.js` (used for uploads in the browser), then confirm that the two still agree (Node 18+):

```bash
python3 scripts/normalize.py && node scripts/check_normalizer.mjs
```

**Deploying:** the site is plain static files. Every push to `main` deploys to [placement-data-analysis.vercel.app](https://placement-data-analysis.vercel.app) through Vercel; any static host works.

<details>
<summary><b>Project structure</b></summary>

<br>

```
index.html                 Page layout: filters, KPI tiles, chart cards, table, tier guide
index.css                  Styles, responsive layout, light and dark themes
app.js                     Loads the dataset, filters, aggregates, renders, exports CSV, handles uploads
normalize.js               In-browser cleaner for uploaded CSVs (same rules as normalize.py)
data/
  raw/2024.csv …           Original exports, untouched
  placements.json          Cleaned dataset the site loads (dictionary-encoded, 116 KB)
  placements_clean.csv     The same data as a flat CSV for Excel or Sheets
scripts/
  normalize.py             The cleaning script (Python 3 standard library)
  check_normalizer.mjs     Checks normalize.js against normalize.py's output
docs/
  assets/                  README banner, divider, architecture diagram, animated tour
  screenshots/             README screenshots
```

</details>

### Built with

<img src="https://img.shields.io/badge/HTML5-0b1426?style=for-the-badge&logo=html5&logoColor=E34F26" alt="HTML5"> <img src="https://img.shields.io/badge/CSS3-0b1426?style=for-the-badge&logo=css&logoColor=1572B6" alt="CSS3"> <img src="https://img.shields.io/badge/JavaScript-0b1426?style=for-the-badge&logo=javascript&logoColor=F7DF1E" alt="JavaScript"> <img src="https://img.shields.io/badge/Python-0b1426?style=for-the-badge&logo=python&logoColor=3776AB" alt="Python"> <img src="https://img.shields.io/badge/Vercel-0b1426?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel">

No frameworks, no chart library, no CDN. Charts are plain HTML and CSS, which keeps the page small and quick to load.

<img src="docs/assets/divider.svg" width="100%" alt="">

## 🤝 Contributing

Found a wrong number or a company that should be merged? [Open an issue](https://github.com/Tanishktewetia/Placement_Data_Analysis/issues) with the batch, the company and what you expected. For data fixes, edit the file in `data/raw/` (or the alias table in `scripts/normalize.py`), run the script, and include the regenerated `data/` files in your pull request. If you change a cleaning rule, change it in `normalize.js` too and run `node scripts/check_normalizer.mjs`.

## License

Released under the [MIT License](LICENSE).

<br>

<p align="center"><sub>Made for students who want to know where they stand before placement season starts.</sub></p>
<p align="center"><a href="#readme"><sub>↑ Back to top</sub></a></p>
