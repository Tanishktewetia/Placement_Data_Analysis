/* Placement data normalizer, shared by the browser (CSV upload) and Node (scripts/check_normalizer.mjs).
 *
 * The raw-export path (`parseRawRow`) is a line-for-line port of scripts/normalize.py, so an uploaded
 * export is cleaned exactly like the bundled data. scripts/check_normalizer.mjs fails if the two drift.
 * Files with any other column layout are read by header name (`parseMappedRow`) with the same
 * cleaning helpers. Nothing is ever invented: unreadable values become blank and the row is flagged.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlacementNormalizer = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- categories
  const TIER_NAMES = {
    'international': 'International',
    'marquee': 'Marquee',
    'super dream': 'Super Dream',
    'dream': 'Dream',
    'core': 'Core',
    'day 1/ day2': 'Day 1 / Day 2',
    'day 1/day 2': 'Day 1 / Day 2',
    'it / non- engineering': 'IT / Non-Engineering',
    'it / non-engineering': 'IT / Non-Engineering',
    'regular internship': 'Regular Internship',
    'summer internship': 'Summer Internship',
  };
  // used only when an uploaded file names a tier but not its level
  const TIER_LEVELS = {
    'International': 1, 'Marquee': 2, 'Super Dream': 3, 'Dream': 4, 'Core': 4, 'Day 1 / Day 2': 5,
    'IT / Non-Engineering': 6, 'Regular Internship': 7, 'Summer Internship': 7,
  };
  const CATEGORY_RE = /^Level\s*(\d)\s*-\s*(.+?)\s*(?:\((ILP|Placement)\))?\s*$/i;
  const OFFER_TYPES = { ilp: 'ILP', placement: 'Placement' };

  // ---------------------------------------------------------------- companies
  const COMPANY_ALIASES = {
    'FORD MOTORS PVT LTD': 'Ford',
    'KPIT-Technologies': 'KPIT Technologies',
    'NILKAMAL': 'Nilkamal',
    'Nilkamal Ltd.': 'Nilkamal',
    'pando': 'Pando',
    'PandoCorp': 'Pando',
    'Renault Nissan Technology and Business Center India': 'Renault Nissan Tech',
    'Valeo India Pvt Ltd': 'Valeo',
    'Wabtec Corporation': 'Wabtec',
    'WellsFargo': 'Wells Fargo',
    'ZSAssociatesIndia Pvt. Ltd.': 'ZS Associates',
    'Stratbeans Consulting': 'Stratbeans',
    'Scaler Academy': 'Scaler',
    'Coffee Day Beverages': 'Coffee Day',
    'Coffee Day Global Ltd': 'Coffee Day',
    'Camsonline': 'CAMS',
    'Deloitte India': 'Deloitte',
    'HONEYWELL (CORE)': 'Honeywell',
    'HONEYWELL Phase II': 'Honeywell',
    'Genpact (Service Now)': 'Genpact',
    'Yuzhan Technology': 'Foxconn Yuzhan Technology',
    'TATA Technologies': 'Tata Technologies',
    'Tata Technologies ER&D': 'Tata Technologies',
    'TATA Electronics': 'Tata Electronics',
    'Schlumberger (SLB)': 'SLB',
    'SLB (Cameron Manufacturing India Pvt Ltd)': 'SLB',
    'ZF India Technology Center': 'ZF Group',
    'AstraZeneca`s': 'AstraZeneca',
    'Byjus`s': "BYJU'S",
    'Navin`s': "Navin's",
    'Hyundai R&D.': 'Hyundai R&D',
    'L&T Technology Services.': 'L&T Technology Services',
    'Subros Lmited': 'Subros Limited',
    'Samsung Electromechanisam': 'Samsung Electro-Mechanics',
    'Electronic Arts (Ea)': 'Electronic Arts (EA)',
    'zoom Rx': 'ZoomRx',
    'ZOOM INFO': 'ZoomInfo',
    'DEVREV-Prograd': 'DevRev (Prograd)',
    'Red bus': 'redBus',
    'Happy fox': 'HappyFox',
    'Cradle point': 'Cradlepoint',
    'Jk Fenner': 'JK Fenner',
    'Bahwan cybertek': 'Bahwan CyberTek',
    'ISIEINDIA': 'ISIE India',
    'LMTEQ': 'LMTEQ',
    'Citi Bank': 'Citibank',
    'HeroMotors': 'Hero Motors',
    'OptimEyes. AI': 'OptimEyes AI',
    'EY - India': 'EY India',
  };
  const SMALL_WORDS = new Set(['and', 'of', 'for', 'the', 'in', 'on', 'with', 'to', 'a']);
  const SUFFIX_CASE = { PVT: 'Pvt', LTD: 'Ltd', INC: 'Inc', ROLE: 'Role', ROLES: 'Roles' };
  const ACRONYMS = new Set(['LMTEQ', 'XCMG', 'ZETA', 'CAMS', 'GAVS', 'ARCON', 'HSBC', 'KPMG', 'EPAM', 'PGET',
    'SDET', 'ACON', 'QCML', 'VLSI', 'ADAS', 'NTPC', 'BHEL', 'ISRO']);

  // words passed in are runs of ASCII letters, so these match Python's str.isupper/islower/capitalize
  const isUpper = (w) => w === w.toUpperCase() && w !== w.toLowerCase();
  const isLower = (w) => w === w.toLowerCase() && w !== w.toUpperCase();
  const capitalize = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  // Python's float formatting with :g (6 significant digits, no trailing zeros)
  const g = (x) => String(parseFloat(Number(x).toPrecision(6)));

  function smartCase(text, minLen = 5) {
    let first = true;
    return text.replace(/(?<![A-Za-z'])[A-Za-z]+(?![A-Za-z])/g, (w) => {
      const isFirst = first; first = false;
      if (Object.prototype.hasOwnProperty.call(SUFFIX_CASE, w)) return SUFFIX_CASE[w];
      if (SMALL_WORDS.has(w.toLowerCase()) && !isFirst && (isUpper(w) || isLower(w))) return w.toLowerCase();
      if (isUpper(w) && w.length >= minLen && !ACRONYMS.has(w)) return capitalize(w);
      if (isLower(w) && w.length > 2) return capitalize(w);
      return w;
    });
  }

  function cleanCompany(name) {
    name = name.replace(/\s+/g, ' ').trim();
    if (Object.prototype.hasOwnProperty.call(COMPANY_ALIASES, name)) return COMPANY_ALIASES[name];
    return smartCase(name);
  }

  // ---------------------------------------------------------------- roles
  const ROLE_FIXES = [
    [/\bINTERNSHIP\b/g, 'Internship'],
    [/\bINTERN\b/g, 'Intern'],
    [/\s*\/\s*/g, ' / '],
    [/\s*\|\s*/g, ' / '],
    [/\bGET\s*&\s*PGET\b/gi, 'GET / PGET'],
    [/\s+/g, ' '],
  ];
  const ROLE_FAMILIES = [
    ['Unspecified (Intern / Trainee)', '^(?:(?:summer|winter|h2|india|engineering|general|graduate hiring\\s*:)?\\s*'
      + '(?:intern(?:ship)?s?|trainee(?:s)?|ppo|fte|apprentice(?:ship)?|internship program|gt)'
      + '(?:\\s*(?:/|-|&|\\+)\\s*)?)+$|^engineer$'],
    ['Education', 'professor|lecturer|educator|counsel|teacher|academic|faculty|tutor'],
    ['Data & AI', '\\bdata\\b|analytic|machine learning|\\bml\\b|\\bai\\b|\\bai/ml\\b|decision scien|deep learning|scientist|imagineer|\\bbi\\b'],
    ['Software & IT', 'software|\\bsde\\b|sdet|developer|software develop|full ?stack|backend|back end|front ?end|java|\\.net|dot net|devops|cloud|\\bqa\\b|test|programmer|application|technology analyst|\\bit\\b|servicenow|salesforce|\\bsap\\b|\\bweb\\b|mobile|android|cyber|security|network|technical|tech\\b|engineer.*(platform|system|solution)|\\bmts\\b|\\bswe\\b|coder|ui ?/ ?ux|\\bux\\b|\\bmdr\\b|\\bgrc\\b|foss|system|platform|delivery engineer|mern|\\bdsa\\b|hack|genc|infy|technology intern|digital|\\bse intern|product engineer'],
    ['Core Engineering', '\\bget\\b|\\bpget\\b|\\bmet\\b|graduate engineer|engineer(ing)?\\W*trainee|trainee engineer|graduate trainee|mechanical|electrical|electronic|embedded|hardware|vlsi|design|manufactur|plant|production|quality|civil|\\bsite\\b|construction|automation|robotic|instrumentation|process|chemical|r&d|service engineer|maintenance|project engineer|planning|metallurg|firmware|\\beee\\b|\\bece\\b|semiconductor|analog|validation|verification|automotive|\\bgte\\b|pgte|biomedical|aeronautical|bioinformatics'],
    ['Sales & Business', 'sales|business development|\\bbda\\b|marketing|customer|success|operations|\\bhr\\b|human resource|account|relationship|executive|growth|associate product|product manager|program manag|project manag|support|management trainee|manager|specialist|product|supply chain|recruit|\\bbd\\b|content|evangelist|enterprise relations'],
    ['Consulting & Finance', 'consult|analyst|finance|financial|banking|investment|audit|risk|research|associate'],
  ].map(([name, rx]) => [name, new RegExp(rx, 'i')]);
  const FAMILY_NAMES = ROLE_FAMILIES.map(([n]) => n).concat('Other');

  const count = (s, ch) => s.split(ch).length - 1;
  const stripChars = (s, chars) => { let a = 0, b = s.length; while (a < b && chars.includes(s[a])) a++; while (b > a && chars.includes(s[b - 1])) b--; return s.slice(a, b); };
  const rstripChars = (s, chars) => { let b = s.length; while (b > 0 && chars.includes(s[b - 1])) b--; return s.slice(0, b); };

  function cleanRole(text) {
    text = stripChars(text.trim(), ',');
    for (const [rx, rep] of ROLE_FIXES) text = text.replace(rx, rep);
    if (count(text, '(') > count(text, ')')) text = rstripChars(text, ' &,') + ')';
    return smartCase(text.trim(), 4);
  }

  function roleFamily(role) {
    for (const [name, rx] of ROLE_FAMILIES) if (rx.test(role)) return name;
    return 'Other';
  }

  // ---------------------------------------------------------------- token classifiers
  const LPA_RE = /^(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*LPA\b(.*)$/i;
  const PCT_RE = /^(\d{1,3})%$/;
  const INT_RE = /^\d+$/;
  const DEC_RE = /^\d+\.\d+$/;
  const CTC_UNKNOWN = new Set(['nil', 'na', '-', 'not mentioned', 'refer jd for ctc', '']);
  const SALARY_FRAGMENT_RE = /per annum|per month|₹/i;
  const ELIG_NOTE_RE = /\b(12th|cgpa|ug|b\.?tech|diploma|dip|eligible)\b/i;
  const ELIG_LIKE = new Set([50, 55, 60, 65, 70, 75, 80, 85, 90]);
  const round2 = (x) => Math.round(x * 100) / 100;

  /** [value, label], [null, null] for a "not disclosed" placeholder, or null when not a salary. */
  function parseCtc(tok) {
    const t = tok.trim();
    const m = LPA_RE.exec(t);
    if (!m || t.startsWith('000')) return null;
    let lo = parseFloat(m[1]);
    const hi = m[2] ? parseFloat(m[2]) : null;
    if (lo < 0.1) return [null, null];
    if (lo >= 1000) lo = round2(lo / 100000);
    let label = hi ? `${g(lo)}–${g(hi)}` : g(lo);
    const suffix = m[3].trim();
    if (suffix) label += ` ${suffix}`;
    return [lo, label];
  }

  // ---------------------------------------------------------------- dates
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  function isoDate(y, m, d) {
    y = +y; m = +m; d = +d;
    if (y < 100) y += 2000;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100)) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return null; // 31-02-2024
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  /** Day-first like the source exports: 22-11-2023, 22/11/23, 2023-11-22, 22 Nov 2023, Nov 22, 2023. */
  function parseDate(s) {
    s = (s || '').trim();
    if (!s) return null;
    let m;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s))) return isoDate(m[1], m[2], m[3]);
    if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s))) return isoDate(m[3], m[2], m[1]);
    if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[-\s/.]*([A-Za-z]{3,9})[-\s/.,]*(\d{2}|\d{4})$/.exec(s))) {
      const mon = MONTHS[m[2].slice(0, 4).toLowerCase()] || MONTHS[m[2].slice(0, 3).toLowerCase()];
      return mon ? isoDate(m[3], mon, m[1]) : null;
    }
    if ((m = /^([A-Za-z]{3,9})[-\s/.]*(\d{1,2})(?:st|nd|rd|th)?[-\s/.,]+(\d{4})$/.exec(s))) {
      const mon = MONTHS[m[1].slice(0, 4).toLowerCase()] || MONTHS[m[1].slice(0, 3).toLowerCase()];
      return mon ? isoDate(m[3], mon, m[2]) : null;
    }
    return null;
  }

  function finishRecord(rec) {
    rec.family = rec.family || roleFamily(rec.role);
    if (rec.intern == null) rec.intern = rec.level === 7 || /intern/i.test(rec.role);
    return rec;
  }

  // ---------------------------------------------------------------- raw export rows (port of parse_row)
  /** One row of the placement cell's 8-column export, repaired by token shape. */
  function parseRawRow(raw, year) {
    const flags = [];
    const companyRaw = raw[0], dateRaw = raw[1];
    const rest = raw.slice(2).map((c) => c.trim());

    const roleParts = [rest[0]];
    let category = null, ctc = null, ctcLabel = null, ctcSeen = false;
    let eligibility = null, eligSeen = false;
    const ints = [];
    let salaryCorrupt = false, ctcRecovered = false, prevWasLateCategory = false;

    for (const tok of rest.slice(1)) {
      const low = tok.toLowerCase();
      const afterCat = prevWasLateCategory;
      prevWasLateCategory = false;
      let m;

      if (category === null && CATEGORY_RE.test(tok)) {
        category = tok;
        prevWasLateCategory = eligSeen;
        continue;
      }
      if ((m = PCT_RE.exec(tok)) && !eligSeen) {
        eligSeen = true;
        eligibility = parseInt(m[1], 10);
        continue;
      }
      if (SALARY_FRAGMENT_RE.test(tok)) { salaryCorrupt = true; continue; }
      const parsed = parseCtc(tok);
      if (parsed !== null) {
        if (!ctcSeen || ctc === null) {
          if (ctcSeen) ctcRecovered = true;
          [ctc, ctcLabel] = parsed;
          ctcSeen = true;
        }
        continue;
      }
      if (CTC_UNKNOWN.has(low)) { ctcSeen = true; continue; }
      if (afterCat && (DEC_RE.test(tok) || INT_RE.test(tok)) && ctc === null) {
        ctc = parseFloat(tok); ctcLabel = g(ctc);
        ctcSeen = ctcRecovered = true;
        continue;
      }
      if (DEC_RE.test(tok) && eligSeen && ctc === null) {
        ctc = parseFloat(tok); ctcLabel = g(ctc);
        ctcSeen = ctcRecovered = true;
        continue;
      }
      if (INT_RE.test(tok) && eligSeen) { ints.push(parseInt(tok, 10)); continue; }
      if (ELIG_NOTE_RE.test(tok) || (eligSeen && !INT_RE.test(tok))) continue;
      if (!eligSeen && !ctcSeen) { roleParts.push(tok); continue; }
    }

    if (eligibility !== null && (salaryCorrupt || !(eligibility >= 30 && eligibility <= 100))) {
      flags.push('Eligibility unreadable in source');
      eligibility = null;
    }

    let applied = null, selected = null;
    if (ints.length >= 2 && ints[1] <= ints[0]) { applied = ints[0]; selected = ints[1]; }
    else if (ints.length >= 2) { applied = ints[ints.length - 1]; flags.push('Selected count missing in source'); }
    else if (ints.length === 1) {
      const n = ints[0];
      if (ELIG_LIKE.has(n) || salaryCorrupt || ctcRecovered) flags.push('Applied & selected counts missing in source');
      else { applied = n; flags.push('Selected count missing in source'); }
    } else flags.push('Applied & selected counts missing in source');

    if (roleParts.length > 1) flags.push('Role rebuilt from split columns');
    if (ctc === null) flags.push('CTC not disclosed');
    else if (ctcRecovered) flags.push('CTC recovered from shifted column');

    let level = null, tier = null, offer = 'Not specified', cm;
    if (category && (cm = CATEGORY_RE.exec(category))) {
      level = parseInt(cm[1], 10);
      const t = cm[2].trim();
      tier = TIER_NAMES[t.toLowerCase()] || smartCase(t);
      if (cm[3]) offer = OFFER_TYPES[cm[3].toLowerCase()];
    } else flags.push('Category missing in source');

    const date = parseDate(dateRaw);
    if (!date) flags.push(dateRaw.trim() ? 'Visit date unreadable in source' : 'Visit date missing in source');
    const role = cleanRole(roleParts.filter((p) => p).join(', '));

    return finishRecord({
      year: +year, company: cleanCompany(companyRaw), date, role, family: null,
      level, tier, offer, intern: null, ctc, ctcLabel, elig: eligibility, applied, selected, flags,
    });
  }

  // ---------------------------------------------------------------- any other layout: columns by header name
  const normHeader = (h) => h.replace(/^﻿/, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
  const RAW_HEADER = ['company name', 'date of visit', 'role', 'category', 'ctc', 'eligibility percentage', 'student applied', 'student selected'];

  // exact names first, then a looser pattern for whatever is still unassigned
  const COLUMNS = [
    ['year', ['batch', 'year', 'batch year', 'passing year', 'graduation year'], /\bbatch\b|passing|graduat/],
    ['company', ['company', 'company name', 'companies', 'organisation', 'organization', 'employer', 'recruiter'], /compan|employer|organi[sz]ation|recruiter/],
    ['date', ['date', 'visit date', 'date of visit', 'drive date', 'visited', 'date of drive'], /date|visited/],
    ['family', ['role family', 'job family', 'function'], /role family/],
    ['role', ['role', 'roles', 'job role', 'designation', 'position', 'profile', 'job title', 'job profile'], /\brole\b|designation|position|profile|job title/],
    ['category', ['category', 'tier category'], /categor/],
    ['level', ['level', 'tier level'], /^level\b/],
    ['tier', ['tier', 'tier name'], /\btier\b/],
    ['offer', ['offer type', 'offer', 'type'], /offer type/],
    ['intern', ['internship', 'intern', 'is internship'], /^internship$/],
    ['ctcLabel', ['ctc label'], /ctc label/],
    ['ctc', ['ctc', 'ctc lpa', 'ctc in lpa', 'package', 'package lpa', 'salary', 'salary lpa', 'lpa'], /ctc|package|salary|\blpa\b/],
    ['elig', ['eligibility', 'eligibility %', 'eligibility percentage', 'cutoff', 'cut off', 'eligibility criteria', 'min percentage'], /eligib|cut ?off|percentage|criteria/],
    ['applied', ['applied', 'students applied', 'student applied', 'no of students applied', 'applicants', 'registered'], /appl|registered|registration/],
    ['selected', ['selected', 'students selected', 'student selected', 'no of students selected', 'offers', 'hired', 'placed'], /select|offers\b|hired|placed/],
    ['notes', ['data notes', 'notes', 'remarks'], /\bnotes?\b|remark/],
  ];
  const COLUMN_LABELS = {
    year: 'Batch', company: 'Company', date: 'Visit date', family: 'Role family', role: 'Role', category: 'Category',
    level: 'Level', tier: 'Tier', offer: 'Offer type', intern: 'Internship', ctcLabel: 'CTC label', ctc: 'CTC',
    elig: 'Eligibility', applied: 'Applied', selected: 'Selected', notes: 'Notes',
  };

  function mapHeader(header) {
    const names = header.map(normHeader);
    const map = {};
    const used = new Set();
    for (const [key, exact] of COLUMNS) {
      const i = names.findIndex((n, j) => !used.has(j) && exact.includes(n));
      if (i >= 0) { map[key] = i; used.add(i); }
    }
    for (const [key, , loose] of COLUMNS) {
      if (key in map) continue;
      const i = names.findIndex((n, j) => !used.has(j) && n && loose.test(n));
      if (i >= 0) { map[key] = i; used.add(i); }
    }
    return map;
  }

  const toInt = (s) => {
    const t = (s || '').replace(/[,\s]/g, '');
    if (!t) return { v: null, ok: true };
    if (/^\d+(\.0+)?$/.test(t)) return { v: parseInt(t, 10), ok: true };
    return { v: null, ok: CTC_UNKNOWN.has(t.toLowerCase()) };
  };

  /** CTC written any common way: "12", "12 LPA", "6-8 LPA", "4.5–6", "₹12,00,000", "1200000", "12 L + bonus". */
  function parseCtcLoose(s) {
    s = (s || '').trim();
    if (CTC_UNKNOWN.has(s.toLowerCase())) return { ctc: null, label: null, ok: true };
    const strict = parseCtc(s);
    if (strict) return { ctc: strict[0], label: strict[1], ok: true };
    const t = s.replace(/₹|\bINR\b|\bRs\b\.?/gi, '').replace(/(\d),(?=\d)/g, '$1').trim();
    const m = /^(\d+(?:\.\d+)?)\s*(?:(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(?:LPA|lakhs?|lacs?|L)?\b\.?\s*(.*)$/i.exec(t);
    if (!m) return { ctc: null, label: null, ok: false };
    let lo = parseFloat(m[1]);
    let hi = m[2] ? parseFloat(m[2]) : null;
    if (/month|\bpm\b/i.test(m[3])) return { ctc: null, label: null, ok: false }; // a monthly stipend, not an annual CTC
    if (lo < 0.1) return { ctc: null, label: null, ok: true };
    if (lo >= 1000) { lo = round2(lo / 100000); if (hi != null && hi >= 1000) hi = round2(hi / 100000); }
    let label = hi ? `${g(lo)}–${g(hi)}` : g(lo);
    const suffix = m[3].replace(/^(per annum|p\.?a\.?|pa|per year|annual)$/i, '').trim();
    if (suffix) label += ` ${suffix}`;
    return { ctc: lo, label, ok: true };
  }

  function parseCategoryParts(get) {
    let level = null, tier = null, offer = 'Not specified';
    const cat = get('category');
    let cm;
    if (cat && (cm = CATEGORY_RE.exec(cat))) {
      level = parseInt(cm[1], 10);
      const t = cm[2].trim();
      tier = TIER_NAMES[t.toLowerCase()] || smartCase(t);
      if (cm[3]) offer = OFFER_TYPES[cm[3].toLowerCase()];
    } else if (cat) {
      tier = TIER_NAMES[cat.toLowerCase()] || smartCase(cat);
    }
    const lv = get('level');
    if (level == null && lv) { const m = /(\d+)/.exec(lv); if (m) level = parseInt(m[1], 10); }
    const tr = get('tier');
    if (tier == null && tr) tier = TIER_NAMES[tr.toLowerCase()] || smartCase(tr);
    if (level == null && tier && TIER_LEVELS[tier]) level = TIER_LEVELS[tier];
    const of = get('offer').toLowerCase();
    if (/ilp|internship.?linked/.test(of)) offer = 'ILP';
    else if (/placement|full.?time|fte/.test(of)) offer = 'Placement';
    return { level, tier, offer };
  }

  function parseMappedRow(cells, map, fileYear) {
    const get = (k) => (k in map ? (cells[map[k]] || '').trim() : '');
    const flags = [];
    const add = (f) => { if (!flags.includes(f)) flags.push(f); };

    const notes = get('notes');
    if (notes) for (const n of notes.split(';')) if (n.trim()) add(n.trim());

    const company = cleanCompany(get('company'));
    if (!company) return null;

    let year = fileYear;
    const yv = get('year');
    if (yv) { const m = /(19|20)\d{2}/.exec(yv); if (m) year = +m[0]; }

    const dateRaw = get('date');
    const date = parseDate(dateRaw);
    if (!date) add(dateRaw ? 'Visit date unreadable in source' : 'Visit date missing in source');

    const roleRaw = get('role');
    const role = roleRaw ? cleanRole(roleRaw) : 'Not specified';

    const { level, tier, offer } = parseCategoryParts(get);
    if (level == null && tier == null) add('Category missing in source');

    let { ctc, label: ctcLabel, ok } = parseCtcLoose(get('ctc'));
    if (!ok) add('CTC unreadable in source');
    const lab = get('ctcLabel');
    if (ctc != null && lab) ctcLabel = lab;
    if (ctc == null) add('CTC not disclosed');

    let elig = null;
    const ev = get('elig');
    if (ev) {
      const m = /^(\d{1,3}(?:\.\d+)?)\s*%?$/.exec(ev);
      if (m && +m[1] <= 100) elig = +m[1];
      else if (!CTC_UNKNOWN.has(ev.toLowerCase())) add('Eligibility unreadable in source');
    }

    const a = toInt(get('applied')), s = toInt(get('selected'));
    let applied = a.v, selected = s.v;
    if (applied != null && selected != null && selected > applied) {
      selected = null;
      add('Selected count exceeds applied in source');
    }
    if (applied == null && selected == null) add('Applied & selected counts missing in source');
    else if (selected == null) add('Selected count missing in source');
    else if (applied == null) add('Applied count missing in source');

    const fam = get('family');
    const iv = get('intern').toLowerCase();
    return finishRecord({
      year, company, date, role, family: FAMILY_NAMES.includes(fam) ? fam : (fam ? smartCase(fam) : null),
      level, tier, offer, intern: iv ? /^(y|yes|true|1)$/.test(iv) : null,
      ctc, ctcLabel, elig, applied, selected, flags,
    });
  }

  // ---------------------------------------------------------------- CSV text
  function detectDelimiter(text) {
    const nl = text.search(/\r?\n/);
    const line = nl < 0 ? text : text.slice(0, nl);
    let best = ',', bestN = 0;
    for (const d of [',', ';', '\t', '|']) {
      let n = 0, q = false;
      for (const c of line) { if (c === '"') q = !q; else if (c === d && !q) n++; }
      if (n > bestN) { best = d; bestN = n; }
    }
    return best;
  }

  /** RFC 4180 reader that, like Python's csv module, keeps stray quotes inside unquoted fields. */
  function parseCsv(text, delim) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    delim = delim || detectDelimiter(text);
    const rows = [];
    let row = [], field = '', i = 0, quoted = false, atStart = true;
    const n = text.length;
    while (i < n) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          quoted = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"' && atStart) { quoted = true; atStart = false; i++; continue; }
      if (c === delim) { row.push(field); field = ''; atStart = true; i++; continue; }
      if (c === '\n' || c === '\r') {
        row.push(field); rows.push(row); row = []; field = ''; atStart = true;
        i += c === '\r' && text[i + 1] === '\n' ? 2 : 1;
        continue;
      }
      field += c; atStart = false; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  // ---------------------------------------------------------------- whole files
  const yearFromName = (name) => { const m = /(?:^|[^0-9])((?:19|20)\d{2})(?![0-9])/.exec(name || ''); return m ? +m[1] : null; };

  /**
   * Read one CSV file. `year` is the batch to use for rows without a Batch column
   * (defaults to a year in the file name). Returns a report; `records` is empty when `error` is set.
   */
  function processFile({ name = '', text = '', year = null } = {}) {
    const out = { name, format: null, year: year || yearFromName(name), needsYear: false, guessYear: null, records: [], skipped: 0, columns: {}, missing: [], error: null };
    if (/^PK\u0003\u0004/.test(text) || /\.(xlsx|xls|ods|numbers)$/i.test(name)) {
      out.error = 'This looks like a spreadsheet file. Open it in Excel or Sheets and save it as CSV first.';
      return out;
    }
    const rows = parseCsv(text).filter((r) => r.some((c) => c.trim()));
    if (rows.length < 2) { out.error = rows.length ? 'The file has a header row but no data rows.' : 'The file is empty.'; return out; }
    const header = rows[0];
    const body = rows.slice(1);
    const names = header.map(normHeader);
    const isRaw = RAW_HEADER.every((h, i) => names[i] === h);

    if (isRaw) {
      out.format = 'raw';
      out.columns = Object.fromEntries(RAW_HEADER.map((h, i) => [h, header[i].trim()]));
    } else {
      out.format = 'columns';
      const map = mapHeader(header);
      out.map = map;
      out.columns = Object.fromEntries(Object.entries(map).map(([k, i]) => [COLUMN_LABELS[k], header[i].trim()]));
      if (!('company' in map)) {
        out.error = `No Company column found. Columns in this file: ${header.map((h) => h.trim()).filter(Boolean).join(', ')}.`;
        return out;
      }
      out.missing = ['role', 'date', 'ctc', 'applied', 'selected'].filter((k) => !(k in map)).map((k) => COLUMN_LABELS[k]);
      if (!('category' in map) && !('tier' in map) && !('level' in map)) out.missing.push('Category / Tier');
    }

    const hasYearCol = out.format === 'columns' && 'year' in out.map;
    const rowsNeedYear = !hasYearCol || body.some((r) => !/(19|20)\d{2}/.test((r[out.map.year] || '')));
    if (rowsNeedYear && !out.year) {
      // suggest the year of the latest visit; the person confirms it in the dialog
      let latest = null;
      const di = out.format === 'raw' ? 1 : out.map.date;
      if (di != null) for (const r of body) { const d = parseDate(r[di] || ''); if (d && (!latest || d > latest)) latest = d; }
      out.needsYear = true;
      out.guessYear = latest ? +latest.slice(0, 4) : new Date().getFullYear();
      return out;
    }

    for (const r of body) {
      if (out.format === 'raw') {
        const raw = r.concat(Array(8).fill('')).slice(0, 8);
        if (!raw[0].trim()) { out.skipped++; continue; }
        out.records.push(parseRawRow(raw, out.year));
      } else {
        const rec = parseMappedRow(r, out.map, out.year);
        if (rec) out.records.push(rec); else out.skipped++;
      }
    }
    if (!out.records.length) out.error = 'No rows with a company name were found.';
    return out;
  }

  // ---------------------------------------------------------------- dataset
  const dedupeKey = (r) => JSON.stringify([r.year, r.company, r.date, r.role, r.ctc, r.applied, r.selected]);
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  /** Drop exact duplicates and sort like normalize.py (batch, date, company). */
  function finalize(records) {
    const seen = new Set(), unique = [];
    for (const r of records) {
      const k = dedupeKey(r);
      if (seen.has(k)) continue;
      seen.add(k); unique.push(r);
    }
    unique.sort((a, b) => a.year - b.year || cmp(a.date || '', b.date || '') || cmp(a.company, b.company));
    return { records: unique, dropped: records.length - unique.length };
  }

  const FIELDS = ['year', 'company', 'date', 'role', 'family', 'level', 'tier', 'offer', 'intern', 'ctc', 'ctcLabel', 'elig', 'applied', 'selected', 'flags'];

  /** Compact form used by data/placements.json (and for saving uploads in the browser). */
  function toPayload(records) {
    const flagList = [...new Set(records.flatMap((r) => r.flags))].sort(cmp);
    const companies = [...new Set(records.map((r) => r.company))]
      .map((c, i) => [c, i]).sort((a, b) => cmp(a[0].toLowerCase(), b[0].toLowerCase()) || a[1] - b[1]).map(([c]) => c);
    const ci = new Map(companies.map((c, i) => [c, i]));
    const fi = new Map(flagList.map((f, i) => [f, i]));
    return {
      fields: FIELDS, companies, flags: flagList,
      rows: records.map((r) => FIELDS.map((f) => (f === 'company' ? ci.get(r.company) : f === 'intern' ? (r.intern ? 1 : 0) : f === 'flags' ? r.flags.map((x) => fi.get(x)) : r[f]))),
    };
  }

  function fromPayload(data) {
    const f = Object.fromEntries(data.fields.map((k, i) => [k, i]));
    return data.rows.map((row) => {
      const r = {};
      for (const k of FIELDS) r[k] = row[f[k]] === undefined ? null : row[f[k]];
      r.company = data.companies[r.company];
      r.intern = !!r.intern;
      r.flags = (r.flags || []).map((i) => data.flags[i]);
      return r;
    });
  }

  const TEMPLATE = [
    'Batch,Company,Visit Date,Role,Category,CTC (LPA),Eligibility (%),Students Applied,Students Selected',
    '2027,Example Systems,14-08-2026,Software Engineer,Level 3 - Super Dream (Placement),12.5,70,420,9',
    '2027,Sample Motors,02-09-2026,Graduate Engineer Trainee,Level 4 - Core (Placement),6.5 LPA,60%,310,14',
    '2027,Demo Analytics,20-01-2027,Data Analyst Intern,Level 7 - Summer Internship,,65,180,6',
  ].join('\r\n') + '\r\n';

  return {
    parseCsv, processFile, finalize, toPayload, fromPayload, parseRawRow, parseMappedRow, mapHeader,
    parseCtc, parseCtcLoose, parseDate, cleanCompany, cleanRole, roleFamily, smartCase, yearFromName,
    FIELDS, TEMPLATE,
  };
});
