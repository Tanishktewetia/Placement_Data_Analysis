/* Placement Data Analysis dashboard.
 * Loads the normalized dataset (data/placements.json, built by scripts/normalize.py),
 * filters it in a single pass on every change and redraws only what changed.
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
  };

  const PAGE = 100;
  const nf = new Intl.NumberFormat('en-IN');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const CTC_BANDS = [[0, 4, '< 4'], [4, 6, '4–6'], [6, 8, '6–8'], [8, 10, '8–10'], [10, 15, '10–15'], [15, 25, '15–25'], [25, Infinity, '25+']];
  const NUMERIC_SORT = new Set(['ctc', 'elig', 'applied', 'selected', 'rate', 'level']);

  let ALL = [];          // decoded records
  let FLAGS = [];        // flag labels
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
  const tierKey = (r) => (r.level ? `${r.level}|${r.tier}` : '0|Uncategorised');
  const tierName = (key) => { const [l, n] = key.split('|'); return l === '0' ? n : `L${l} · ${n}`; };
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS[+m - 1]} ${y}`; };

  // ------------------------------------------------------------- load
  async function load() {
    const res = await fetch('data/placements.json');
    if (!res.ok) throw new Error(`data/placements.json: HTTP ${res.status}`);
    const data = await res.json();
    const f = Object.fromEntries(data.fields.map((k, i) => [k, i]));
    FLAGS = data.flags;
    ALL = data.rows.map((row, i) => {
      const r = {
        id: i,
        year: row[f.year], company: data.companies[row[f.company]], date: row[f.date], role: row[f.role],
        family: row[f.family], level: row[f.level], tier: row[f.tier], offer: row[f.offer], intern: !!row[f.intern],
        ctc: row[f.ctc], ctcLabel: row[f.ctcLabel], elig: row[f.elig], applied: row[f.applied], selected: row[f.selected],
        flags: row[f.flags],
      };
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
    el.tier.insertAdjacentHTML('beforeend', tierKeys.map((k) => `<option value="${esc(k)}">${esc(tierName(k))}</option>`).join(''));
    const famOrder = [...families.keys()].sort((a, b) => (a === 'Other') - (b === 'Other') || a.startsWith('Unspecified') - b.startsWith('Unspecified') || families.get(b) - families.get(a));
    el.family.insertAdjacentHTML('beforeend', famOrder.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join(''));

    el.tierList.innerHTML = tierKeys.map((k) => {
      const [l, n] = k.split('|');
      const m = median(tiers.get(k));
      return `<dt>${l === '0' ? '—' : `Level ${l}`}</dt><dd>${esc(n)}</dd><dd class="med">${m == null ? '–' : `${fmtCtc(m)} LPA`}</dd>`;
    }).join('');

    el.aboutFlags.innerHTML = FLAGS.map((label, i) => {
      const n = ALL.reduce((c, r) => c + (r.flags.includes(i) ? 1 : 0), 0);
      return `<li><strong>${n}</strong> ${esc(label.charAt(0).toLowerCase() + label.slice(1))}</li>`;
    }).join('');
  }
  function tierSort(a, b) {
    const [la, na] = a.split('|'), [lb, nb] = b.split('|');
    if (la === '0') return 1; if (lb === '0') return -1;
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
      return c * dir || b.date.localeCompare(a.date);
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

      const m = r.date.slice(0, 7);
      let mm = byMonth.get(m);
      if (!mm) byMonth.set(m, (mm = { drives: 0, selected: 0 }));
      mm.drives++; mm.selected += r.selected || 0;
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
    const flags = r.flags.length ? `<span class="flag" title="${esc(r.flags.map((i) => FLAGS[i]).join('\n'))}" aria-label="Data note: ${esc(r.flags.map((i) => FLAGS[i]).join('; '))}">!</span>` : '';
    const tier = r.level ? `<span class="tier-badge"><b>L${r.level}</b>${esc(r.tier)}</span>` : '<span class="na">Uncategorised</span>';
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
      <td class="num nowrap">${fmtDate(r.date)}</td>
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
    const q = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [head.join(',')].concat(view.map((r) => [r.year, r.company, r.date, r.role, r.family, r.level, r.tier, r.offer, r.intern ? 'Yes' : 'No', r.ctcLabel || r.ctc, r.elig, r.applied, r.selected, r.rate == null ? '' : r.rate.toFixed(2), r.flags.map((i) => FLAGS[i]).join('; ')].map(q).join(',')));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `placements_${state.batch}_filtered.csv`;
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

  // ------------------------------------------------------------- boot
  load()
    .then(() => { buildOptions(); update(); el.loading.classList.add('done'); })
    .catch((err) => {
      console.error(err);
      el.loading.classList.add('error');
      el.loading.textContent = location.protocol === 'file:'
        ? 'Open this page through a local server (e.g. python3 -m http.server), browsers block file:// data loading.'
        : `Could not load placement data: ${err.message}`;
    });
})();
