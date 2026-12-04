/* Placement Data Analysis dashboard.
 * Loads the normalized dataset (data/placements.json, built by scripts/normalize.py),
 * filters it in a single pass on every change and redraws only what changed.
 * People can swap in their own CSV files; those are cleaned in the browser by normalize.js
 * (loaded on demand) and kept in localStorage, never sent anywhere.
 */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const el = {
    batchGroup: $('batchGroup'), search: $('search'), tier: $('tier'), offer: $('offer'),
    family: $('family'), ctcMin: $('ctcMin'), ctcMax: $('ctcMax'), score: $('score'),
    hideInterns: $('hideInterns'), onlyHired: $('onlyHired'), reset: $('reset'), status: $('status'),
    kDrives: $('kDrives'), kDrivesNote: $('kDrivesNote'), kCompanies: $('kCompanies'),
    kSelected: $('kSelected'), kSelectedNote: $('kSelectedNote'), kRate: $('kRate'), kRateNote: $('kRateNote'),
    kMedian: $('kMedian'), kMedianNote: $('kMedianNote'), kMax: $('kMax'), kMaxNote: $('kMaxNote'),
    chartTier: $('chartTier'), chartTop: $('chartTop'), chartCtc: $('chartCtc'), chartCtcFoot: $('chartCtcFoot'),
    chartMonth: $('chartMonth'), thead: document.querySelector('#table thead'), tbody: $('tbody'),
    tableCount: $('tableCount'), showMore: $('showMore'), exportCsv: $('exportCsv'),
    tooltip: $('tooltip'), loading: $('loading'), aboutFlags: $('aboutFlags'), tierList: $('tierList'),
    subtitleYears: $('subtitleYears'), aboutSource: $('aboutSource'),
    datasetBanner: $('datasetBanner'), datasetText: $('datasetText'), editUpload: $('editUpload'), useBundled: $('useBundled'),
    openUpload: $('openUpload'), uploadDialog: $('uploadDialog'), uploadForm: $('uploadForm'), fileInput: $('fileInput'),
    dropzone: $('dropzone'), fileList: $('fileList'), applyUpload: $('applyUpload'), downloadTemplate: $('downloadTemplate'),
    dropOverlay: $('dropOverlay'),
  };

  const PAGE = 100;
  const nf = new Intl.NumberFormat('en-IN');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const CTC_BANDS = [[0, 4, '< 4'], [4, 6, '4–6'], [6, 8, '6–8'], [8, 10, '8–10'], [10, 15, '10–15'], [15, 25, '15–25'], [25, Infinity, '25+']];
  const NUMERIC_SORT = new Set(['ctc', 'elig', 'applied', 'selected', 'rate', 'level']);

  let BUNDLED = [];      // records from data/placements.json
  let ALL = [];          // records currently shown (bundled, uploaded, or both)
  let custom = null;     // { mode: 'replace' | 'add', files: [{ name, year, text }] } when uploads are in use
  let view = [];         // filtered + sorted
  let shown = PAGE;
  const state = { batch: 'all', q: '', tier: '', offer: '', family: '', ctcMin: null, ctcMax: null, score: null, hideInterns: false, onlyHired: false, sort: 'date', dir: -1 };

  // ------------------------------------------------------------- helpers
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (n == null ? '–' : nf.format(n));
  const fmtCtc = (n) => (n == null ? '–' : (Math.round(n * 100) / 100).toString());
  const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
  const fmtPct = (p) => (p == null ? '–' : p >= 10 ? `${p.toFixed(1)}%` : `${p.toFixed(2)}%`);
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  function median(arr) {
    if (!arr.length) return null;
    const s = arr.slice().sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  const tierKey = (r) => `${r.level || 0}|${r.tier || 'Uncategorised'}`;
  const tierName = (key) => { const [l, n] = key.split('|'); return l === '0' ? n : `L${l} · ${n}`; };
  const fmtDate = (iso) => { if (!iso) return null; const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS[+m - 1]} ${y}`; };

  // ------------------------------------------------------------- load
  async function load() {
    const res = await fetch('data/placements.json');
    if (!res.ok) throw new Error(`data/placements.json: HTTP ${res.status}`);
    const data = await res.json();
    const f = Object.fromEntries(data.fields.map((k, i) => [k, i]));
    BUNDLED = data.rows.map((row) => ({
      year: row[f.year], company: data.companies[row[f.company]], date: row[f.date], role: row[f.role],
      family: row[f.family], level: row[f.level], tier: row[f.tier], offer: row[f.offer], intern: !!row[f.intern],
      ctc: row[f.ctc], ctcLabel: row[f.ctcLabel], elig: row[f.elig], applied: row[f.applied], selected: row[f.selected],
      flags: row[f.flags].map((i) => data.flags[i]),
    }));
  }

  /** Add the derived fields the filters and charts use. */
  function ingest(records) {
    return records.map((src, i) => {
      const r = { ...src, id: i };
      r.rate = r.applied > 0 && r.selected != null ? (r.selected / r.applied) * 100 : null;
      r.tierKey = tierKey(r);
      r.hay = `${r.company} ${r.role}`.toLowerCase();
      return r;
    });
  }

  // ------------------------------------------------------------- filter options
  function buildOptions() {
    const tiers = new Map(), families = new Map();
    for (const r of ALL) {
      if (!tiers.has(r.tierKey)) tiers.set(r.tierKey, []);
      if (r.ctc != null) tiers.get(r.tierKey).push(r.ctc);
      families.set(r.family, (families.get(r.family) || 0) + 1);
    }
    const tierKeys = [...tiers.keys()].sort(tierSort);
    el.tier.length = 1; el.family.length = 1;   // keep the "All …" option, drop the rest
    el.tier.insertAdjacentHTML('beforeend', tierKeys.map((k) => `<option value="${esc(k)}">${esc(tierName(k))}</option>`).join(''));
    const famOrder = [...families.keys()].sort((a, b) => (a === 'Other') - (b === 'Other') || a.startsWith('Unspecified') - b.startsWith('Unspecified') || families.get(b) - families.get(a));
    el.family.insertAdjacentHTML('beforeend', famOrder.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join(''));

    el.tierList.innerHTML = tierKeys.map((k) => {
      const [l, n] = k.split('|');
      const m = median(tiers.get(k));
      return `<dt>${l === '0' ? '—' : `Level ${l}`}</dt><dd>${esc(n)}</dd><dd class="med">${m == null ? '–' : `${fmtCtc(m)} LPA`}</dd>`;
    }).join('');

    const flagCounts = new Map();
    for (const r of ALL) for (const fl of r.flags) flagCounts.set(fl, (flagCounts.get(fl) || 0) + 1);
    el.aboutFlags.innerHTML = [...flagCounts.keys()].sort().map((label) =>
      `<li><strong>${fmt(flagCounts.get(label))}</strong> ${esc(/^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label)}</li>`).join('');

    // batch switcher and subtitle follow whichever years are loaded
    const years = [...new Set(ALL.map((r) => r.year))].sort((a, b) => a - b);
    el.batchGroup.innerHTML = [['all', 'All batches'], ...years.map((y) => [String(y), String(y)])]
      .map(([v, t]) => `<button type="button" role="radio" data-batch="${v}" aria-checked="${v === state.batch}">${t}</button>`).join('');
    el.subtitleYears.textContent = !years.length ? 'no drives loaded'
      : years.length === 1 ? `batch ${years[0]}` : `batches ${years[0]}–${years[years.length - 1]}`;
  }
  function tierSort(a, b) {
    const [la, na] = a.split('|'), [lb, nb] = b.split('|');
    if (la === '0' || lb === '0') {
      if (la !== lb) return la === '0' ? 1 : -1;
      return (na === 'Uncategorised') - (nb === 'Uncategorised') || na.localeCompare(nb);
    }
    return la - lb || na.localeCompare(nb);
  }

  // ------------------------------------------------------------- filtering
  function readState() {
    state.q = el.search.value.trim().toLowerCase();
    state.tier = el.tier.value; state.offer = el.offer.value; state.family = el.family.value;
    state.ctcMin = num(el.ctcMin.value); state.ctcMax = num(el.ctcMax.value);
    state.score = num(el.score.value);
    state.hideInterns = el.hideInterns.checked; state.onlyHired = el.onlyHired.checked;
  }

  function matches(r, s, terms) {
    if (s.batch !== 'all' && r.year !== +s.batch) return false;
    if (s.tier && r.tierKey !== s.tier) return false;
    if (s.offer && r.offer !== s.offer) return false;
    if (s.family && r.family !== s.family) return false;
    if (s.hideInterns && r.intern) return false;
    if (s.onlyHired && !(r.selected > 0)) return false;
    if (s.ctcMin != null || s.ctcMax != null) {
      if (r.ctc == null) return false;
      if (s.ctcMin != null && r.ctc < s.ctcMin) return false;
      if (s.ctcMax != null && r.ctc > s.ctcMax) return false;
    }
    if (s.score != null && r.elig != null && r.elig > s.score) return false;
    for (let i = 0; i < terms.length; i++) if (!r.hay.includes(terms[i])) return false;
    return true;
  }

  function sortView() {
    const { sort, dir } = state;
    const isNum = NUMERIC_SORT.has(sort);
    view.sort((a, b) => {
      let x = a[sort], y = b[sort];
      if (sort === 'level') { x = a.level || 99; y = b.level || 99; }
      // blanks always sink to the bottom regardless of direction
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      const c = isNum ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: 'base' });
      return c * dir || (b.date || '').localeCompare(a.date || '');
    });
  }

  function update({ resetPage = true } = {}) {
    readState();
    const terms = state.q ? state.q.split(/\s+/) : [];
    view = [];
    for (let i = 0; i < ALL.length; i++) if (matches(ALL[i], state, terms)) view.push(ALL[i]);
    sortView();
    if (resetPage) shown = PAGE;
    markActive();
    renderStatus();
    renderKpis();
    renderCharts();
    renderTable();
  }
  const updateDebounced = debounce(update, 120);

  function markActive() {
    const on = (node, v) => node.classList.toggle('is-active', !!v);
    on(el.search, state.q); on(el.tier, state.tier); on(el.offer, state.offer); on(el.family, state.family);
    on(el.ctcMin, state.ctcMin != null); on(el.ctcMax, state.ctcMax != null); on(el.score, state.score != null);
  }

  function renderStatus() {
    const scope = state.batch === 'all' ? ALL : ALL.filter((r) => r.year === +state.batch);
    const parts = [`Showing <strong>${fmt(view.length)}</strong> of ${fmt(scope.length)} drives${state.batch === 'all' ? '' : ` in the ${state.batch} batch`}`];
    if (state.ctcMin != null || state.ctcMax != null) parts.push('drives with undisclosed CTC are hidden while a CTC range is set');
    if (state.score != null) parts.push(`eligible at ${state.score}% (drives with unknown cutoff kept)`);
    el.status.innerHTML = parts.join(' · ');
  }

  // ------------------------------------------------------------- KPIs
  function renderKpis() {
    const companies = new Set();
    let selected = 0, selKnown = 0, rateApplied = 0, rateSelected = 0, top = null;
    const ctcs = [];
    for (const r of view) {
      companies.add(r.company);
      if (r.selected != null) { selected += r.selected; selKnown++; }
      if (r.applied > 0 && r.selected != null) { rateApplied += r.applied; rateSelected += r.selected; }
      if (r.ctc != null) { ctcs.push(r.ctc); if (!top || r.ctc > top.ctc) top = r; }
    }
    const missingSel = view.length - selKnown;
    el.kDrives.textContent = fmt(view.length);
    el.kDrivesNote.textContent = view.length ? `${fmt(view.filter((r) => r.intern).length)} are internships` : ' ';
    el.kCompanies.textContent = fmt(companies.size);
    el.kSelected.textContent = fmt(selected);
    el.kSelectedNote.textContent = missingSel ? `${missingSel} drive${missingSel > 1 ? 's' : ''} without a count` : 'all drives reported';
    el.kRate.textContent = fmtPct(pct(rateSelected, rateApplied));
    el.kRateNote.textContent = rateApplied ? `out of ${rateApplied >= 1e5 ? `${(rateApplied / 1e5).toFixed(2)} lakh` : fmt(rateApplied)} applicants` : ' ';
    const med = median(ctcs);
    el.kMedian.innerHTML = med == null ? '–' : `${fmtCtc(med)}<small>LPA</small>`;
    el.kMedianNote.textContent = ctcs.length ? `across ${fmt(ctcs.length)} drives with CTC` : 'no CTC disclosed';
    el.kMax.innerHTML = top ? `${fmtCtc(top.ctc)}<small>LPA</small>` : '–';
    el.kMaxNote.textContent = top ? `${top.company} · ${top.year}` : ' ';
    el.kMaxNote.title = top ? `${top.company} — ${top.role}` : '';
  }

  // ------------------------------------------------------------- charts
  function hbars(container, items, { clickable = false } = {}) {
    if (!items.length) { container.innerHTML = '<p class="empty">No drives match these filters</p>'; return; }
    const max = Math.max(1, ...items.map((d) => d.value));
    const tag = clickable ? 'button' : 'div';
    container.innerHTML = items.map((d, i) => `
      <${tag} class="hbar" ${clickable ? 'type="button"' : 'tabindex="0"'} data-i="${i}" aria-label="${esc(d.aria)}">
        <span class="hbar-label" title="${esc(d.label)}">${d.html || esc(d.label)}</span>
        <span class="hbar-track"><span class="hbar-fill" style="width:${(d.value / max) * 82}%"></span><span class="hbar-val">${fmt(d.value)}</span></span>
      </${tag}>`).join('');
    container._items = items;
  }

  function columns(container, items, { labelEvery = 1, valueLabels = 'all' } = {}) {
    if (!items.length || items.every((d) => !d.value)) { container.innerHTML = '<p class="empty">No drives match these filters</p>'; nextAxis(container, ''); return; }
    const max = Math.max(1, ...items.map((d) => d.value));
    const maxIdx = items.findIndex((d) => d.value === max);
    container.innerHTML = items.map((d, i) => {
      const showVal = valueLabels === 'all' ? d.value > 0 : i === maxIdx;
      return `<div class="col" tabindex="0" data-i="${i}" aria-label="${esc(d.aria)}">${showVal ? `<span class="col-val">${fmt(d.value)}</span>` : ''}<span class="col-fill" style="height:${d.value ? Math.max(2, (d.value / max) * 85) : 0}%"></span></div>`;
    }).join('');
    container._items = items;
    nextAxis(container, items.map((d, i) => `<span>${i % labelEvery === 0 ? esc(d.axis) : ''}</span>`).join(''));
  }
  function nextAxis(container, html) {
    let axis = container.nextElementSibling;
    if (!axis || !axis.classList.contains('col-axis')) { axis = document.createElement('div'); axis.className = 'col-axis'; container.after(axis); }
    axis.innerHTML = html;
  }

  function renderCharts() {
    // tier
    const byTier = new Map();
    const byCompany = new Map();
    const bands = CTC_BANDS.map(() => 0);
    let undisclosed = 0;
    const byMonth = new Map();
    for (const r of view) {
      let t = byTier.get(r.tierKey);
      if (!t) byTier.set(r.tierKey, (t = { drives: 0, selected: 0, applied: 0, rateA: 0, rateS: 0, ctcs: [] }));
      t.drives++; t.selected += r.selected || 0; t.applied += r.applied || 0;
      if (r.applied > 0 && r.selected != null) { t.rateA += r.applied; t.rateS += r.selected; }
      if (r.ctc != null) t.ctcs.push(r.ctc);

      let c = byCompany.get(r.company);
      if (!c) byCompany.set(r.company, (c = { drives: 0, selected: 0, ctcs: [] }));
      c.drives++; c.selected += r.selected || 0; if (r.ctc != null) c.ctcs.push(r.ctc);

      if (r.ctc == null) undisclosed++;
      else for (let i = 0; i < CTC_BANDS.length; i++) if (r.ctc >= CTC_BANDS[i][0] && r.ctc < CTC_BANDS[i][1]) { bands[i]++; break; }

      if (r.date) {
        const m = r.date.slice(0, 7);
        let mm = byMonth.get(m);
        if (!mm) byMonth.set(m, (mm = { drives: 0, selected: 0 }));
        mm.drives++; mm.selected += r.selected || 0;
      }
    }

    hbars(el.chartTier, [...byTier.keys()].sort(tierSort).map((k) => {
      const t = byTier.get(k), [l, n] = k.split('|');
      const med = median(t.ctcs);
      return {
        label: tierName(k), value: t.selected,
        html: l === '0' ? esc(n) : `<span class="lvl">L${l}</span>${esc(n)}`,
        aria: `${tierName(k)}: ${t.selected} students selected across ${t.drives} drives`,
        tip: [tierName(k), ['Students selected', fmt(t.selected)], ['Drives', fmt(t.drives)], ['Selection rate', fmtPct(pct(t.rateS, t.rateA))], ['Median CTC', med == null ? '–' : `${fmtCtc(med)} LPA`]],
      };
    }));

    const top = [...byCompany.entries()].filter(([, c]) => c.selected > 0).sort((a, b) => b[1].selected - a[1].selected || a[0].localeCompare(b[0])).slice(0, 10);
    hbars(el.chartTop, top.map(([name, c]) => {
      const med = median(c.ctcs);
      return {
        label: name, value: c.selected, company: name,
        aria: `${name}: ${c.selected} students selected. Click to filter`,
        tip: [name, ['Students selected', fmt(c.selected)], ['Drives', fmt(c.drives)], ['Median CTC', med == null ? '–' : `${fmtCtc(med)} LPA`], 'Click to filter the table'],
      };
    }), { clickable: true });

    const withCtc = view.length - undisclosed;
    columns(el.chartCtc, CTC_BANDS.map(([, , label], i) => ({
      axis: label, value: bands[i],
      aria: `${label} LPA: ${bands[i]} drives`,
      tip: [`${label} LPA`, ['Drives', fmt(bands[i])], ['Share of drives with CTC', fmtPct(pct(bands[i], withCtc))]],
    })));
    el.chartCtcFoot.textContent = undisclosed ? `${fmt(undisclosed)} drive${undisclosed > 1 ? 's' : ''} did not disclose a CTC and ${undisclosed > 1 ? 'are' : 'is'} not shown.` : '';

    // month series: fill gaps so time is evenly spaced
    const keys = [...byMonth.keys()].sort();
    const months = [];
    if (keys.length) {
      let [y, m] = keys[0].split('-').map(Number);
      const [ey, em] = keys[keys.length - 1].split('-').map(Number);
      while (y < ey || (y === ey && m <= em)) {
        const k = `${y}-${String(m).padStart(2, '0')}`;
        const v = byMonth.get(k) || { drives: 0, selected: 0 };
        months.push({
          axis: m === 1 || months.length === 0 ? `${MONTHS[m - 1]} ’${String(y).slice(2)}` : '',
          value: v.drives, aria: `${MONTHS[m - 1]} ${y}: ${v.drives} drives`,
          tip: [`${MONTHS[m - 1]} ${y}`, ['Drives', fmt(v.drives)], ['Students selected', fmt(v.selected)]],
        });
        if (++m > 12) { m = 1; y++; }
      }
    }
    // dense: label only year boundaries (and the first month) so labels never clip
    const dense = months.length > 12;
    if (!dense) for (const d of months) d.axis = d.aria.split(':')[0].split(' ')[0];
    columns(el.chartMonth, months, { valueLabels: 'max' });
  }

  // ------------------------------------------------------------- table
  function rowHtml(r) {
    const flags = r.flags.length ? `<span class="flag" title="${esc(r.flags.join('\n'))}" aria-label="Data note: ${esc(r.flags.join('; '))}">!</span>` : '';
    const tier = r.level ? `<span class="tier-badge"><b>L${r.level}</b>${esc(r.tier || '')}</span>`
      : r.tier ? `<span class="tier-badge">${esc(r.tier)}</span>` : '<span class="na">Uncategorised</span>';
    const offer = r.offer === 'Not specified' ? '' : `<span class="cell-sub">${r.offer === 'ILP' ? 'ILP' : 'Placement'}</span>`;
    const ctc = r.ctc == null ? '<span class="na">Not disclosed</span>' : esc(r.ctcLabel || fmtCtc(r.ctc));
    return `<tr>
      <td class="cell-company">${esc(r.company)}${flags}<span class="cell-sub">${r.year} batch</span></td>
      <td class="cell-role">${esc(r.role)}<span class="cell-sub">${esc(r.family)}${r.intern ? ' · Internship' : ''}</span></td>
      <td>${tier}${offer}</td>
      <td class="num">${ctc}</td>
      <td class="num">${r.elig == null ? '<span class="na">–</span>' : `${r.elig}%`}</td>
      <td class="num">${r.applied == null ? '<span class="na">–</span>' : fmt(r.applied)}</td>
      <td class="num">${r.selected == null ? '<span class="na">–</span>' : fmt(r.selected)}</td>
      <td class="num">${r.rate == null ? '<span class="na">–</span>' : fmtPct(r.rate)}</td>
      <td class="num nowrap">${fmtDate(r.date) || '<span class="na">–</span>'}</td>
    </tr>`;
  }

  function renderTable() {
    const n = Math.min(shown, view.length);
    el.tbody.innerHTML = view.length
      ? view.slice(0, n).map(rowHtml).join('')
      : '<tr><td colspan="9" class="empty">No drives match these filters. Try clearing a filter or <button type="button" class="btn btn-ghost" data-action="reset">reset all</button>.</td></tr>';
    el.tableCount.textContent = view.length ? `Showing ${fmt(n)} of ${fmt(view.length)}` : '';
    el.showMore.hidden = n >= view.length;
    el.showMore.textContent = `Show ${fmt(Math.min(PAGE, view.length - n))} more`;
    for (const th of el.thead.querySelectorAll('th[data-sort]')) {
      if (th.dataset.sort === state.sort) th.setAttribute('aria-sort', state.dir === 1 ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    }
  }

  // ------------------------------------------------------------- tooltip (one shared, event-delegated)
  function showTip(target, evt) {
    const items = target.parentElement._items;
    const d = items && items[+target.dataset.i];
    if (!d || !d.tip) return;
    el.tooltip.innerHTML = d.tip.map((t, i) => (i === 0 ? `<strong>${esc(t)}</strong>` : Array.isArray(t) ? `<div class="tt-row"><span>${esc(t[0])}</span><span>${esc(t[1])}</span></div>` : `<div style="opacity:.7;margin-top:2px">${esc(t)}</div>`)).join('');
    el.tooltip.hidden = false;
    placeTip(target, evt);
  }
  function placeTip(target, evt) {
    const tw = el.tooltip.offsetWidth, th = el.tooltip.offsetHeight;
    let x, y;
    if (evt && evt.clientX) { x = evt.clientX + 14; y = evt.clientY + 14; }
    else { const b = target.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top - th - 8; }
    if (x + tw > window.innerWidth - 8) x = (evt && evt.clientX ? evt.clientX - 14 : x) - tw;
    if (y + th > window.innerHeight - 8) y = (evt && evt.clientY ? evt.clientY : y) - th - 14;
    el.tooltip.style.left = `${Math.max(8, x)}px`;
    el.tooltip.style.top = `${Math.max(8, y)}px`;
  }
  const hideTip = () => { el.tooltip.hidden = true; };
  for (const c of [el.chartTier, el.chartTop, el.chartCtc, el.chartMonth]) {
    c.addEventListener('pointermove', (e) => { const t = e.target.closest('[data-i]'); if (t) showTip(t, e); else hideTip(); });
    c.addEventListener('pointerleave', hideTip);
    c.addEventListener('focusin', (e) => { const t = e.target.closest('[data-i]'); if (t) showTip(t); });
    c.addEventListener('focusout', hideTip);
  }

  // ------------------------------------------------------------- CSV export
  function exportCsv() {
    const head = ['Batch', 'Company', 'Visit Date', 'Role', 'Role Family', 'Level', 'Tier', 'Offer Type', 'Internship', 'CTC (LPA)', 'Eligibility (%)', 'Students Applied', 'Students Selected', 'Selection Rate (%)', 'Data Notes'];
    const q = (v) => {
      let s = v == null ? '' : String(v);
      // a cell starting with = + - @ would run as a formula in Excel / Sheets
      if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [head.join(',')].concat(view.map((r) => [r.year, r.company, r.date, r.role, r.family, r.level, r.tier, r.offer, r.intern ? 'Yes' : 'No', r.ctcLabel || r.ctc, r.elig, r.applied, r.selected, r.rate == null ? '' : r.rate.toFixed(2), r.flags.join('; ')].map(q).join(',')));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `placements_${custom ? 'custom_' : ''}${state.batch}_filtered.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ------------------------------------------------------------- events
  function setBatch(b) {
    state.batch = b;
    for (const btn of el.batchGroup.querySelectorAll('button')) btn.setAttribute('aria-checked', String(btn.dataset.batch === b));
    update();
  }
  function resetAll() {
    el.search.value = ''; el.tier.value = ''; el.offer.value = ''; el.family.value = '';
    el.ctcMin.value = ''; el.ctcMax.value = ''; el.score.value = '';
    el.hideInterns.checked = false; el.onlyHired.checked = false;
    state.sort = 'date'; state.dir = -1;
    setBatch('all');
  }

  el.batchGroup.addEventListener('click', (e) => { const b = e.target.closest('button[data-batch]'); if (b) setBatch(b.dataset.batch); });
  el.batchGroup.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const btns = [...el.batchGroup.querySelectorAll('button')];
    const i = btns.findIndex((b) => b.dataset.batch === state.batch);
    const next = btns[(i + (e.key === 'ArrowRight' ? 1 : btns.length - 1)) % btns.length];
    next.focus(); setBatch(next.dataset.batch);
  });
  for (const node of [el.search, el.ctcMin, el.ctcMax, el.score]) node.addEventListener('input', () => updateDebounced());
  for (const node of [el.tier, el.offer, el.family, el.hideInterns, el.onlyHired]) node.addEventListener('change', () => update());
  el.reset.addEventListener('click', resetAll);
  el.tbody.addEventListener('click', (e) => { if (e.target.closest('[data-action="reset"]')) resetAll(); });
  el.showMore.addEventListener('click', () => { shown += PAGE; renderTable(); });
  el.exportCsv.addEventListener('click', exportCsv);
  el.chartTop.addEventListener('click', (e) => {
    const t = e.target.closest('[data-i]');
    const d = t && el.chartTop._items[+t.dataset.i];
    if (!d) return;
    el.search.value = d.company;
    hideTip();
    update();
    document.querySelector('.table-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  el.thead.addEventListener('click', (e) => {
    const th = e.target.closest('th[data-sort]');
    if (!th) return;
    const key = th.dataset.sort;
    if (state.sort === key) state.dir = -state.dir;
    else { state.sort = key; state.dir = NUMERIC_SORT.has(key) || key === 'date' ? -1 : 1; if (key === 'level') state.dir = 1; }
    sortView();
    renderTable();
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dialog]');
    if (b) { e.preventDefault(); $(b.dataset.dialog).showModal(); }
  });

  // ------------------------------------------------------------- your own data (CSV upload)
  const STORE_KEY = 'pda.custom.v1';
  const MAX_BYTES = 10 * 1024 * 1024;
  const aboutDefault = el.aboutSource.innerHTML;
  let normalizerPromise = null;
  let draft = [];          // files in the open dialog: { id, name, year, text, report }
  let draftId = 0;

  function loadNormalizer() {
    if (window.PlacementNormalizer) return Promise.resolve(window.PlacementNormalizer);
    if (!normalizerPromise) {
      normalizerPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'normalize.js';
        s.onload = () => resolve(window.PlacementNormalizer);
        s.onerror = () => { normalizerPromise = null; s.remove(); reject(new Error('Could not load normalize.js')); };
        document.head.append(s);
      });
    }
    return normalizerPromise;
  }

  const usable = (f) => f.report && !f.report.error && !f.report.needsYear;
  function combine(N, mode, files) {
    const mine = files.filter(usable).flatMap((f) => f.report.records);
    return N.finalize(mode === 'add' ? BUNDLED.concat(mine) : mine).records;
  }
  const runFile = (N, f) => { f.report = N.processFile({ name: f.name, text: f.text, year: f.year }); return f; };

  function showDataset(records) {
    ALL = ingest(records);
    state.batch = 'all';
    buildOptions();
    renderBanner();
    resetAll();
  }

  function fileNames(files) {
    const first = `<strong>${esc(files[0].name)}</strong>`;
    return files.length === 1 ? first : `${first} and ${files.length - 1} more file${files.length > 2 ? 's' : ''}`;
  }
  function renderBanner() {
    el.datasetBanner.hidden = !custom;
    if (!custom) { el.aboutSource.innerHTML = aboutDefault; return; }
    const names = fileNames(custom.files);
    const add = custom.mode === 'add';
    el.datasetText.innerHTML = `${add ? 'Bundled data plus your files' : 'Your data'}: ${names} &middot; <strong>${fmt(ALL.length)}</strong> drives`
      + (custom.saved ? '' : ' &middot; <span title="The browser has no room to keep these files, so they will be gone after a reload">not saved for next visit</span>');
    el.aboutSource.innerHTML = `These numbers come from ${names}${add ? ' combined with the bundled 2024&ndash;2026 exports' : ''}. `
      + 'The files were cleaned in this browser by <code>normalize.js</code>, which applies the same rules as <code>scripts/normalize.py</code>: company names merged, tiers, roles, salaries and dates standardised, exact duplicates dropped. '
      + 'Values a file didn&rsquo;t contain are left blank and the row is flagged. Nothing was uploaded anywhere.';
  }

  function saveCustom() {
    try {
      if (custom) localStorage.setItem(STORE_KEY, JSON.stringify({ mode: custom.mode, files: custom.files }));
      else localStorage.removeItem(STORE_KEY);
      return true;
    } catch (err) {
      try { localStorage.removeItem(STORE_KEY); } catch (e) { /* storage unavailable */ }
      return false;
    }
  }
  function readSaved() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE_KEY));
      return v && Array.isArray(v.files) && v.files.length ? v : null;
    } catch (err) { return null; }
  }

  async function readText(file) {
    const buf = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (err) { return new TextDecoder('windows-1252').decode(buf); }  // Excel's "CSV" on Windows
  }

  const mode = () => el.uploadForm.elements.uploadMode.value;

  async function openUpload(files) {
    let N;
    try { N = await loadNormalizer(); }
    catch (err) { el.status.textContent = 'Could not load the CSV reader (normalize.js). Check your connection and try again.'; return; }
    if (!el.uploadDialog.open) {
      draft = custom ? custom.files.map((f) => runFile(N, { ...f, id: ++draftId })) : [];
      el.uploadForm.elements.uploadMode.value = custom ? custom.mode : 'replace';
      renderDraft();
      el.uploadDialog.showModal();
    }
    if (files && files.length) await addFiles(N, files);
  }

  async function addFiles(N, files) {
    for (const file of files) {
      const f = { id: ++draftId, name: file.name, year: null, text: '' };
      if (file.size > MAX_BYTES) f.report = { error: `This file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 10 MB.`, records: [] };
      else runFile(N, Object.assign(f, { text: await readText(file) }));
      draft.push(f);
    }
    renderDraft();
  }

  function renderDraft() {
    const N = window.PlacementNormalizer;
    el.fileList.innerHTML = draft.map((f) => {
      const r = f.report;
      const ext = esc((/\.([a-z0-9]{1,4})$/i.exec(f.name) || [, 'csv'])[1].toUpperCase());
      let body;
      if (r.error) body = `<p class="file-error">${esc(r.error)}</p>`;
      else if (r.needsYear) {
        body = `<div class="file-year"><label for="year-${f.id}">No batch column or year in the file name. Which batch is this?</label>
          <input id="year-${f.id}" type="number" min="1990" max="2100" value="${r.guessYear}" data-year="${f.id}">
          <button type="button" class="btn btn-small" data-use-year="${f.id}">Use this batch</button></div>`;
      } else {
        const n = r.records.length;
        const flagged = r.records.filter((x) => x.flags.length).length;
        const years = [...new Set(r.records.map((x) => x.year))].sort();
        const yearFromColumn = r.format === 'columns' && 'year' in r.map;
        body = `<p class="file-meta">${r.format === 'raw' ? 'Placement-cell export' : 'Read by column name'} &middot; <b>${fmt(n)}</b> drive${n === 1 ? '' : 's'}`
          + `${yearFromColumn ? ` &middot; batch ${years.join(', ')}` : ''}`
          + `${flagged ? ` &middot; ${fmt(flagged)} with a data note` : ''}${r.skipped ? ` &middot; ${fmt(r.skipped)} without a company skipped` : ''}</p>`
          + (yearFromColumn ? '' : `<div class="file-year"><label for="year-${f.id}">Batch</label><input id="year-${f.id}" type="number" min="1990" max="2100" value="${r.year}" data-year="${f.id}" data-live></div>`)
          + (r.missing.length ? `<p class="file-warn">No ${esc(r.missing.join(', '))} column${r.missing.length > 1 ? 's' : ''}: shown as blank</p>` : '');
      }
      const kind = r.error ? ' is-error' : r.needsYear ? ' is-pending' : '';
      return `<li class="file-item${kind}"><span class="file-icon" aria-hidden="true">${ext}</span><span class="file-name">${esc(f.name)}</span>
        <button type="button" class="file-remove" data-remove="${f.id}" aria-label="Remove ${esc(f.name)}" title="Remove">&times;</button>${body}</li>`;
    }).join('');
    updateApply(N);
  }

  function updateApply(N) {
    const ready = draft.filter(usable);
    const pending = draft.some((f) => f.report && f.report.needsYear);
    const n = ready.length && N ? combine(N, mode(), ready).length : 0;
    el.applyUpload.disabled = !n || pending;
    el.applyUpload.textContent = pending ? 'Choose a batch first' : n ? `Show ${fmt(n)} drives` : 'Show drives';
  }

  function setDraftYear(id, value) {
    const f = draft.find((x) => x.id === +id);
    const y = parseInt(value, 10);
    if (!f || !(y >= 1990 && y <= 2100)) return;
    f.year = y;
    runFile(window.PlacementNormalizer, f);
    renderDraft();
  }

  function applyUpload() {
    const N = window.PlacementNormalizer;
    const ready = draft.filter(usable);
    if (!N || !ready.length) return;
    const records = combine(N, mode(), ready);
    custom = { mode: mode(), files: ready.map(({ name, year, text }) => ({ name, year: year || null, text })) };
    custom.saved = saveCustom();
    el.uploadDialog.close();
    showDataset(records);
    window.scrollTo({ top: 0 });
  }

  function useBundled() {
    custom = null;
    saveCustom();
    showDataset(BUNDLED);
  }

  el.openUpload.addEventListener('click', () => openUpload());
  el.editUpload.addEventListener('click', () => openUpload());
  el.useBundled.addEventListener('click', useBundled);
  el.fileInput.addEventListener('change', () => { const files = [...el.fileInput.files]; el.fileInput.value = ''; openUpload(files); });
  el.applyUpload.addEventListener('click', applyUpload);
  el.uploadForm.addEventListener('change', (e) => {
    if (e.target.name === 'uploadMode') updateApply(window.PlacementNormalizer);
    else if (e.target.matches('[data-year][data-live]')) setDraftYear(e.target.dataset.year, e.target.value);
  });
  // Enter in a field would submit the method="dialog" form and close it; only Cancel may do that
  el.uploadForm.addEventListener('submit', (e) => { if (!e.submitter || e.submitter.value !== 'cancel') e.preventDefault(); });
  el.uploadForm.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('input[data-year]')) return;
    e.preventDefault();
    setDraftYear(e.target.dataset.year, e.target.value);
  });
  el.fileList.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if (rm) { draft = draft.filter((f) => f.id !== +rm.dataset.remove); renderDraft(); return; }
    const use = e.target.closest('[data-use-year]');
    if (use) setDraftYear(use.dataset.useYear, $(`year-${use.dataset.useYear}`).value);
  });
  el.downloadTemplate.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([window.PlacementNormalizer.TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    a.download = 'placement-data-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // drop files anywhere on the page
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const endDrag = () => { dragDepth = 0; el.dropOverlay.hidden = true; el.dropzone.classList.remove('is-over'); };
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    if (el.uploadDialog.open) el.dropzone.classList.add('is-over'); else el.dropOverlay.hidden = false;
  });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  window.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) endDrag(); });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    endDrag();
    openUpload([...e.dataTransfer.files]);
  });

  // ------------------------------------------------------------- boot
  async function restoreSaved() {
    const saved = readSaved();
    if (!saved) return false;
    try {
      const N = await loadNormalizer();
      const files = saved.files.map((f) => runFile(N, { ...f }));
      const records = combine(N, saved.mode, files);
      if (!records.length) return false;
      custom = { mode: saved.mode === 'add' ? 'add' : 'replace', files: saved.files, saved: true };
      showDataset(records);
      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  load()
    .then(restoreSaved)
    .then((restored) => { if (!restored) showDataset(BUNDLED); el.loading.classList.add('done'); })
    .catch((err) => {
      console.error(err);
      el.loading.classList.add('error');
      el.loading.textContent = location.protocol === 'file:'
        ? 'Open this page through a local server (e.g. python3 -m http.server), browsers block file:// data loading.'
        : `Could not load placement data: ${err.message}`;
    });
})();
