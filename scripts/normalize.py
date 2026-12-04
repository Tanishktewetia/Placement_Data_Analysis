#!/usr/bin/env python3
"""Normalize the raw placement CSVs into one clean dataset.

Reads  data/raw/<year>.csv  (one file per placement batch)
Writes data/placements.json      compact dataset the dashboard loads
       data/placements_clean.csv flat, human-readable cleaned export

The raw exports have rows where a comma inside a field (e.g. "₹ 5,00,000.00
per Annum" or a role list) split the text across columns, so values sit in
the wrong column. Each row is re-parsed by classifying every token by what it
looks like rather than by its position. Values that cannot be recovered with
confidence are left empty and the row is flagged; nothing is invented.

normalize.js (in the repo root) ports these rules to JavaScript for CSV
uploads in the browser. Keep the two in step and check them with
scripts/check_normalizer.mjs.

Usage:  python3 scripts/normalize.py
"""
import csv
import json
import re
import statistics
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT_JSON = ROOT / "data" / "placements.json"
OUT_CSV = ROOT / "data" / "placements_clean.csv"

# ---------------------------------------------------------------- categories
# Level number -> human label. Level 4 has two distinct tiers (Dream, Core)
# and Level 7 two internship kinds, so the tier name is kept from the source.
TIER_NAMES = {
    "international": "International",
    "marquee": "Marquee",
    "super dream": "Super Dream",
    "dream": "Dream",
    "core": "Core",
    "day 1/ day2": "Day 1 / Day 2",
    "day 1/day 2": "Day 1 / Day 2",
    "it / non- engineering": "IT / Non-Engineering",
    "it / non-engineering": "IT / Non-Engineering",
    "regular internship": "Regular Internship",
    "summer internship": "Summer Internship",
}
CATEGORY_RE = re.compile(r"^Level\s*(\d)\s*-\s*(.+?)\s*(?:\((ILP|Placement)\))?\s*$", re.I)
OFFER_TYPES = {"ilp": "ILP", "placement": "Placement"}

# ---------------------------------------------------------------- companies
# Same employer spelled differently across years -> one canonical name.
COMPANY_ALIASES = {
    "FORD MOTORS PVT LTD": "Ford",
    "KPIT-Technologies": "KPIT Technologies",
    "NILKAMAL": "Nilkamal",
    "Nilkamal Ltd.": "Nilkamal",
    "pando": "Pando",
    "PandoCorp": "Pando",
    "Renault Nissan Technology and Business Center India": "Renault Nissan Tech",
    "Valeo India Pvt Ltd": "Valeo",
    "Wabtec Corporation": "Wabtec",
    "WellsFargo": "Wells Fargo",
    "ZSAssociatesIndia Pvt. Ltd.": "ZS Associates",
    "Stratbeans Consulting": "Stratbeans",
    "Scaler Academy": "Scaler",
    "Coffee Day Beverages": "Coffee Day",
    "Coffee Day Global Ltd": "Coffee Day",
    "Camsonline": "CAMS",
    "Deloitte India": "Deloitte",
    "HONEYWELL (CORE)": "Honeywell",
    "HONEYWELL Phase II": "Honeywell",
    "Genpact (Service Now)": "Genpact",
    "Yuzhan Technology": "Foxconn Yuzhan Technology",
    "TATA Technologies": "Tata Technologies",
    "Tata Technologies ER&D": "Tata Technologies",
    "TATA Electronics": "Tata Electronics",
    "Schlumberger (SLB)": "SLB",
    "SLB (Cameron Manufacturing India Pvt Ltd)": "SLB",
    "ZF India Technology Center": "ZF Group",
    "AstraZeneca`s": "AstraZeneca",
    "Byjus`s": "BYJU'S",
    "Navin`s": "Navin's",
    "Hyundai R&D.": "Hyundai R&D",
    "L&T Technology Services.": "L&T Technology Services",
    "Subros Lmited": "Subros Limited",
    "Samsung Electromechanisam": "Samsung Electro-Mechanics",
    "Electronic Arts (Ea)": "Electronic Arts (EA)",
    "zoom Rx": "ZoomRx",
    "ZOOM INFO": "ZoomInfo",
    "DEVREV-Prograd": "DevRev (Prograd)",
    "Red bus": "redBus",
    "Happy fox": "HappyFox",
    "Cradle point": "Cradlepoint",
    "Jk Fenner": "JK Fenner",
    "Bahwan cybertek": "Bahwan CyberTek",
    "ISIEINDIA": "ISIE India",
    "LMTEQ": "LMTEQ",
    "Citi Bank": "Citibank",
    "HeroMotors": "Hero Motors",
    "OptimEyes. AI": "OptimEyes AI",
    "EY - India": "EY India",
}
SMALL_WORDS = {"and", "of", "for", "the", "in", "on", "with", "to", "a"}
SUFFIX_CASE = {"PVT": "Pvt", "LTD": "Ltd", "INC": "Inc", "ROLE": "Role", "ROLES": "Roles"}
# acronyms that must stay upper-case even though they are 4+ letters
ACRONYMS = {"LMTEQ", "XCMG", "ZETA", "CAMS", "GAVS", "ARCON", "HSBC", "KPMG", "EPAM", "PGET",
            "SDET", "ACON", "QCML", "VLSI", "ADAS", "NTPC", "BHEL", "ISRO"}


def smart_case(text, min_len=5):
    """Title-case SHOUTED or all-lowercase words; keep acronyms and mixed case."""
    first = [True]

    def fix(m):
        w = m.group(0)
        is_first, first[0] = first[0], False
        if w in SUFFIX_CASE:
            return SUFFIX_CASE[w]
        if w.lower() in SMALL_WORDS and not is_first and (w.isupper() or w.islower()):
            return w.lower()
        if w.isupper() and len(w) >= min_len and w not in ACRONYMS:
            return w.capitalize()
        if w.islower() and len(w) > 2:
            return w.capitalize()
        return w

    # a "word" is a run of letters; punctuation/digits around it are left alone
    return re.sub(r"(?<![A-Za-z'])[A-Za-z]+(?![A-Za-z])", fix, text)


def clean_company(name):
    name = re.sub(r"\s+", " ", name).strip()
    if name in COMPANY_ALIASES:
        return COMPANY_ALIASES[name]
    return smart_case(name)


# ---------------------------------------------------------------- roles
ROLE_FIXES = [
    (re.compile(r"\bINTERNSHIP\b"), "Internship"),
    (re.compile(r"\bINTERN\b"), "Intern"),
    (re.compile(r"\s*/\s*"), " / "),
    (re.compile(r"\s*\|\s*"), " / "),
    (re.compile(r"\bGET\s*&\s*PGET\b", re.I), "GET / PGET"),
    (re.compile(r"\s+"), " "),
]

ROLE_FAMILIES = [
    # postings that only say "Intern", "Trainee", "PPO"... with no function named
    ("Unspecified (Intern / Trainee)", r"^(?:(?:summer|winter|h2|india|engineering|general|graduate hiring\s*:)?\s*"
     r"(?:intern(?:ship)?s?|trainee(?:s)?|ppo|fte|apprentice(?:ship)?|internship program|gt)"
     r"(?:\s*(?:/|-|&|\+)\s*)?)+$|^engineer$"),
    ("Education", r"professor|lecturer|educator|counsel|teacher|academic|faculty|tutor"),
    ("Data & AI", r"\bdata\b|analytic|machine learning|\bml\b|\bai\b|\bai/ml\b|decision scien|deep learning|scientist|imagineer|\bbi\b"),
    ("Software & IT", r"software|\bsde\b|sdet|developer|software develop|full ?stack|backend|back end|front ?end|java|\.net|dot net|devops|cloud|\bqa\b|test|programmer|application|technology analyst|\bit\b|servicenow|salesforce|\bsap\b|\bweb\b|mobile|android|cyber|security|network|technical|tech\b|engineer.*(platform|system|solution)|\bmts\b|\bswe\b|coder|ui ?/ ?ux|\bux\b|\bmdr\b|\bgrc\b|foss|system|platform|delivery engineer|mern|\bdsa\b|hack|genc|infy|technology intern|digital|\bse intern|product engineer"),
    ("Core Engineering", r"\bget\b|\bpget\b|\bmet\b|graduate engineer|engineer(ing)?\W*trainee|trainee engineer|graduate trainee|mechanical|electrical|electronic|embedded|hardware|vlsi|design|manufactur|plant|production|quality|civil|\bsite\b|construction|automation|robotic|instrumentation|process|chemical|r&d|service engineer|maintenance|project engineer|planning|metallurg|firmware|\beee\b|\bece\b|semiconductor|analog|validation|verification|automotive|\bgte\b|pgte|biomedical|aeronautical|bioinformatics"),
    ("Sales & Business", r"sales|business development|\bbda\b|marketing|customer|success|operations|\bhr\b|human resource|account|relationship|executive|growth|associate product|product manager|program manag|project manag|support|management trainee|manager|specialist|product|supply chain|recruit|\bbd\b|content|evangelist|enterprise relations"),
    ("Consulting & Finance", r"consult|analyst|finance|financial|banking|investment|audit|risk|research|associate"),
]
ROLE_FAMILY_RES = [(name, re.compile(rx, re.I)) for name, rx in ROLE_FAMILIES]


def clean_role(text):
    text = text.strip().strip(",")
    for rx, rep in ROLE_FIXES:
        text = rx.sub(rep, text)
    # dangling open bracket from a split field: "Interns (Fronted, Backend, QA &" -> close it
    if text.count("(") > text.count(")"):
        text = text.rstrip(" &,") + ")"
    return smart_case(text.strip(), min_len=4)


def role_family(role):
    for name, rx in ROLE_FAMILY_RES:
        if rx.search(role):
            return name
    return "Other"


# ---------------------------------------------------------------- token classifiers
LPA_RE = re.compile(r"^(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*LPA\b(.*)$", re.I)
PCT_RE = re.compile(r"^(\d{1,3})%$")
INT_RE = re.compile(r"^\d+$")
DEC_RE = re.compile(r"^\d+\.\d+$")
CTC_UNKNOWN = {"nil", "na", "-", "not mentioned", "refer jd for ctc", ""}
SALARY_FRAGMENT_RE = re.compile(r"per annum|per month|₹", re.I)
ELIG_NOTE_RE = re.compile(r"\b(12th|cgpa|ug|b\.?tech|diploma|dip|eligible)\b", re.I)
ELIG_LIKE = {50, 55, 60, 65, 70, 75, 80, 85, 90}


def parse_ctc(tok):
    """Return (value_lpa, label) or None when the token is not a salary."""
    m = LPA_RE.match(tok.strip())
    if not m or tok.strip().startswith("000"):
        return None
    lo = float(m.group(1))
    hi = float(m.group(2)) if m.group(2) else None
    if lo < 0.1:  # "0 LPA" / "0.01 LPA" are placeholders for "not disclosed"
        return (None, None)
    if lo >= 1000:  # "1225000.00 LPA" is rupees per annum entered as LPA
        lo = round(lo / 100000, 2)
    label = f"{lo:g}–{hi:g}" if hi else f"{lo:g}"
    suffix = m.group(3).strip()
    if suffix:
        label += f" {suffix}"
    return (lo, label)


def parse_row(raw, year):
    """Turn one raw 8-column row into a normalized record + quality flags."""
    flags = []
    company_raw, date_raw = raw[0], raw[1]
    rest = [c.strip() for c in raw[2:]]

    role_parts = [rest[0]]
    category = None
    ctc = ctc_label = None
    ctc_seen = False
    eligibility = None
    elig_seen = False
    ints = []
    salary_corrupt = False
    elig_note = False
    ctc_recovered = False
    prev_was_late_category = False

    for tok in rest[1:]:
        low = tok.lower()
        after_cat = prev_was_late_category
        prev_was_late_category = False

        if category is None and CATEGORY_RE.match(tok):
            category = tok
            prev_was_late_category = elig_seen  # category displaced past eligibility
            continue
        if (m := PCT_RE.match(tok)) and not elig_seen:
            elig_seen = True
            eligibility = int(m.group(1))
            continue
        if SALARY_FRAGMENT_RE.search(tok):
            salary_corrupt = True
            continue
        parsed = parse_ctc(tok)
        if parsed is not None:
            if not ctc_seen or ctc is None:
                if ctc_seen:
                    ctc_recovered = True
                ctc, ctc_label = parsed
                ctc_seen = True
            continue
        if low in CTC_UNKNOWN:
            ctc_seen = True
            continue
        if after_cat and (DEC_RE.match(tok) or INT_RE.match(tok)) and ctc is None:
            ctc, ctc_label = float(tok), f"{float(tok):g}"
            ctc_seen = ctc_recovered = True
            continue
        if DEC_RE.match(tok) and elig_seen and ctc is None:
            ctc, ctc_label = float(tok), f"{float(tok):g}"
            ctc_seen = ctc_recovered = True
            continue
        if INT_RE.match(tok) and elig_seen:
            ints.append(int(tok))
            continue
        if ELIG_NOTE_RE.search(tok) or (elig_seen and not INT_RE.match(tok)):
            elig_note = True
            continue
        if not elig_seen and not ctc_seen:
            role_parts.append(tok)  # role text that was split by a comma
            continue
        elig_note = True

    # ---- eligibility: fragments of a split salary can masquerade as "20%"
    if eligibility is not None and (salary_corrupt or not 30 <= eligibility <= 100):
        flags.append("Eligibility unreadable in source")
        eligibility = None

    # ---- applied / selected
    applied = selected = None
    if len(ints) >= 2 and ints[1] <= ints[0]:
        applied, selected = ints[0], ints[1]
    elif len(ints) >= 2:
        # "60%, 60, 953": an extra eligibility value pushed "applied" into the
        # "selected" column and the real selected count was lost.
        applied = ints[-1]
        flags.append("Selected count missing in source")
    elif len(ints) == 1:
        n = ints[0]
        if n in ELIG_LIKE or salary_corrupt or ctc_recovered:
            flags.append("Applied & selected counts missing in source")
        else:
            applied = n
            flags.append("Selected count missing in source")
    else:
        flags.append("Applied & selected counts missing in source")

    if len(role_parts) > 1:
        flags.append("Role rebuilt from split columns")
    if ctc is None:
        flags.append("CTC not disclosed")
    elif ctc_recovered:
        flags.append("CTC recovered from shifted column")

    # ---- category
    level = tier = None
    offer = "Not specified"
    if category and (m := CATEGORY_RE.match(category)):
        level = int(m.group(1))
        tier = TIER_NAMES.get(m.group(2).strip().lower(), smart_case(m.group(2).strip()))
        if m.group(3):
            offer = OFFER_TYPES[m.group(3).lower()]
    else:
        flags.append("Category missing in source")

    date = datetime.strptime(date_raw.strip(), "%d-%m-%Y").date()
    role = clean_role(", ".join(p for p in role_parts if p))

    return {
        "year": int(year),
        "company": clean_company(company_raw),
        "date": date.isoformat(),
        "role": role,
        "family": role_family(role),
        "level": level,
        "tier": tier,
        "offer": offer,
        "intern": bool(level == 7 or re.search(r"intern", role, re.I)),
        "ctc": ctc,
        "ctcLabel": ctc_label,
        "elig": eligibility,
        "applied": applied,
        "selected": selected,
        "flags": flags,
    }


def main():
    records = []
    raw_counts = {}
    for path in sorted(RAW.glob("*.csv")):
        year = path.stem
        with path.open(encoding="utf-8-sig", newline="") as fh:
            reader = csv.reader(fh)
            header = next(reader)
            assert header[0] == "Company Name", f"unexpected header in {path}"
            rows = [r for r in reader if any(c.strip() for c in r)]
        raw_counts[year] = len(rows)
        for raw in rows:
            raw = (raw + [""] * 8)[:8]
            records.append(parse_row(raw, year))

    # exact duplicates (same drive listed twice) are dropped
    seen, unique = set(), []
    for r in records:
        key = (r["year"], r["company"], r["date"], r["role"], r["ctc"], r["applied"], r["selected"])
        if key in seen:
            continue
        seen.add(key)
        unique.append(r)
    dropped = len(records) - len(unique)
    records = sorted(unique, key=lambda r: (r["year"], r["date"], r["company"]))

    # ---- compact JSON: dictionary-encode repeated strings, rows as arrays
    fields = ["year", "company", "date", "role", "family", "level", "tier", "offer",
              "intern", "ctc", "ctcLabel", "elig", "applied", "selected", "flags"]
    flag_list = sorted({f for r in records for f in r["flags"]})
    companies = sorted({r["company"] for r in records}, key=str.lower)
    comp_idx = {c: i for i, c in enumerate(companies)}
    flag_idx = {f: i for i, f in enumerate(flag_list)}
    rows = []
    for r in records:
        row = [r[f] for f in fields]
        row[1] = comp_idx[r["company"]]
        row[8] = 1 if r["intern"] else 0
        row[14] = [flag_idx[f] for f in r["flags"]]
        rows.append(row)
    payload = {
        "generated": datetime.now().strftime("%Y-%m-%d"),
        "fields": fields,
        "companies": companies,
        "flags": flag_list,
        "rows": rows,
    }
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    with OUT_CSV.open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["Batch", "Company", "Visit Date", "Role", "Role Family", "Level", "Tier",
                    "Offer Type", "Internship", "CTC (LPA)", "CTC Label", "Eligibility (%)",
                    "Students Applied", "Students Selected", "Data Notes"])
        for r in records:
            w.writerow([r["year"], r["company"], r["date"], r["role"], r["family"], r["level"] or "",
                        r["tier"] or "", r["offer"], "Yes" if r["intern"] else "No",
                        "" if r["ctc"] is None else r["ctc"], r["ctcLabel"] or "",
                        "" if r["elig"] is None else r["elig"],
                        "" if r["applied"] is None else r["applied"],
                        "" if r["selected"] is None else r["selected"], "; ".join(r["flags"])])

    # ---- report
    print(f"raw rows: {raw_counts}  -> {len(records)} records ({dropped} exact duplicates dropped)")
    print(f"companies: {len(companies)}")
    for f in flag_list:
        print(f"  {sum(f in r['flags'] for r in records):4d}  {f}")
    ctcs = [r["ctc"] for r in records if r["ctc"] is not None]
    print(f"ctc: n={len(ctcs)} median={statistics.median(ctcs):.2f} max={max(ctcs)}")
    print(f"wrote {OUT_JSON.relative_to(ROOT)} ({OUT_JSON.stat().st_size/1024:.1f} KB) and {OUT_CSV.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
