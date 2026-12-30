// SO totals come from the SO Breakdown tab of the Warehouse Dashboard sheet.
dash.calc('status_breakdown', {
  inputs: ['so_summary'],
  title: 'Breakdown Status SO',
  description: 'Counts of waiting SOs, from the SO Breakdown tab.',
  fn: (rows) => [
    ['waiting', 'Menunggu diproses'],
    ['req_close', 'Pengajuan Tutup Tapi Belum Ditutup'],
    ['after_cutoff', 'SO Masuk Setelah Cut Off'],
    ['not_approved', 'Belum Approve'],
    ['ready', 'SO Yang Bisa Diproses'],
  ].map(([key, label]) => ({key, label, n: (rows.find((r) => r.label === label) || {n: null}).n})),
});
dash.calc('by_category', {
  inputs: ['so_summary'],
  title: 'Ready to process by category',
  description: 'SO Yang Bisa Diproses by Cat, from the SO Breakdown tab.',
  fn: (rows) => ['Ch Jantho', 'Ch SBG', 'Ch PDJ', 'Ch SGL', 'Ch MBO', 'HORECA', 'MT/GT/KIOS']
    .map((category) => ({category, n: (rows.find((r) => r.label === category) || {n: null}).n})),
});
// Counted from the SO list, with CS IIA/IIB and CT IIIA/IIIB merged (wrhStore in loaders.js).
dash.calc('by_gudang', {
  inputs: ['so_waiting'],
  title: 'Ready to process by gudang',
  description: 'SO Yang Bisa Diproses (approved, no close request) counted by Gudang.',
  fn: (so) => {
    const ready = so.filter((r) => String(r.approved).toUpperCase() === 'TRUE' && r.req_close !== 'Req Close');
    const list = ['CS I', 'CS II', 'CT I', 'CT III', 'CT IV', 'CT V', 'DRIED', 'YPT'];
    return list.map((gudang) => ({gudang, n: ready.filter((r) => window.wrhStore(r.gudang) === gudang).length}));
  },
});

window.wrh = window.wrh || {sel: {pick: 'status', k: 'ready'}, q: ''};
window.wrh.rule = (r, sel) => {
  const approved = String(r.approved).toUpperCase() === 'TRUE';
  const rc = r.req_close === 'Req Close';
  const inList = r.in_so_list === 'Ada';
  if (sel.pick === 'category') return approved && !rc && r.category === sel.k;
  if (sel.pick === 'gudang') return approved && !rc && window.wrhStore(r.gudang) === sel.k;
  switch (sel.k) {
    case 'waiting': return true;
    case 'req_close': return rc;
    case 'after_cutoff': return !rc && !inList;
    case 'not_approved': return !approved && !rc && inList;
    default: return approved && !rc;
  }
};
window.wrh.labels = {waiting: 'Menunggu diproses', req_close: 'Pengajuan Tutup Tapi Belum Ditutup', after_cutoff: 'SO Masuk Setelah Cut Off', not_approved: 'Belum Approve', ready: 'SO Yang Bisa Diproses'};
window.wrh.rp = (n) => (typeof n === 'number' ? 'Rp' + Math.round(n).toLocaleString('id-ID') : '');
window.wrh.parseDate = (s) => { s = String(s || '').trim(); return window.wrhFmt.parseDate(s); };
window.wrh.date = (s) => { if (!s) return ''; const d = window.wrh.parseDate(s); return d ? window.wrhFmt.day(d) : String(s); };

function wrhMarkSelected() {
  const sel = window.wrh.sel;
  document.querySelectorAll('.wrh [data-pick]').forEach((b) => {
    const on = b.dataset.pick === sel.pick && b.dataset.k === sel.k;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
document.querySelectorAll('.wrh [data-pick]').forEach((b) => {
  b.addEventListener('click', () => {
    window.wrh.sel = {pick: b.dataset.pick, k: b.dataset.k};
    wrhMarkSelected();
    dash.draw('detail_title');
    dash.draw('detail_rows');
    const list = document.getElementById('so-list');
    if (list && window.matchMedia('(max-width: 900px)').matches) list.scrollIntoView({behavior: 'smooth', block: 'start'});
  });
});
document.querySelectorAll('#wrh-q').forEach((inp) => {
  inp.addEventListener('input', () => { window.wrh.q = inp.value; dash.draw('detail_rows'); dash.draw('detail_title'); });
});
wrhMarkSelected();
const WRH_SETS = ['so_summary', 'space', 'opname', 'inventory', 'inout', 'so_waiting'];
function wrhRefreshAll() { WRH_SETS.forEach((id) => dash.refresh(id)); }
document.querySelectorAll('#wrh-refresh').forEach((btn) => {
  btn.addEventListener('click', () => { wrhRefreshAll(); dash.refresh('weekly'); });
});
// Re-read the sheet every 5 minutes while the page is open and visible.
setInterval(() => { if (document.visibilityState === 'visible') wrhRefreshAll(); }, 5 * 60 * 1000);
// The weekly slides are a bigger file and change once a week, so once an hour is enough.
setInterval(() => { if (document.visibilityState === 'visible') dash.refresh('weekly'); }, 60 * 60 * 1000);
dash.onData(() => {
  const busy = WRH_SETS.map((id) => dash.data(id)).some((d) => d.status === 'loading' || d.refreshing);
  document.querySelectorAll('#wrh-refresh').forEach((b) => { b.disabled = busy; });
});
dash.draw('freshness', (el) => {
  const all = WRH_SETS.map((id) => dash.data(id));
  if (all.some((d) => d.status === 'loading' || d.refreshing)) { el.textContent = 'Reading the sheets…'; return; }
  if (all.some((d) => d.status === 'missing')) { el.textContent = 'Sheet link not set yet'; return; }
  if (all.some((d) => d.status !== 'ok')) { el.textContent = 'Could not read a sheet'; return; }
  const at = all.map((d) => d.at).reduce((a, b) => (a < b ? a : b));
  el.textContent = (all.some((d) => d.stale) ? 'Last read at ' : 'Live from Google Sheets · read at ') + window.wrhFmt.hm(at);
});

function wrhNum(el, src, key, field) {
  const d = dash.data(src);
  if (d.status === 'loading') return;
  el.classList.remove('dash-skeleton');
  if (d.status !== 'ok' || !Array.isArray(d.data)) { el.textContent = '—'; return null; }
  const row = d.data.find((r) => r[field] === key);
  if (row && row.n == null) { el.textContent = '—'; return null; }
  el.textContent = row ? String(row.n) : '0';
  return row ? row.n : 0;
}
dash.draw('stat', (el) => { wrhNum(el, 'status_breakdown', el.dataset.k, 'key'); });
dash.draw('ready', (el) => { wrhNum(el, 'status_breakdown', 'ready', 'key'); });
dash.draw('waiting', (el) => { wrhNum(el, 'status_breakdown', 'waiting', 'key'); });
dash.draw('cnt', (el) => {
  const src = el.dataset.of === 'gudang' ? 'by_gudang' : 'by_category';
  const n = wrhNum(el, src, el.dataset.k, el.dataset.of);
  const chip = el.closest('.wrh-chip');
  if (chip) chip.classList.toggle('is-zero', n === 0);
});

function wrhSelected() {
  const d = dash.data('so_waiting');
  if (d.status !== 'ok') return {status: d.status, rows: []};
  const q = (window.wrh.q || '').trim().toLowerCase();
  let rows = d.data.filter((r) => window.wrh.rule(r, window.wrh.sel));
  const all = rows.length;
  if (q) rows = rows.filter((r) => [r.so_no, r.customer, r.item, r.remark, r.kec].some((v) => String(v || '').toLowerCase().includes(q)));
  const t = (r) => { const d = window.wrh.parseDate(r.so_date); return d ? +d : 0; };
  rows.sort((a, b) => t(a) - t(b) || String(a.so_no).localeCompare(String(b.so_no)));
  return {status: 'ok', rows, all};
}

dash.draw('detail_title', (el) => {
  const sel = window.wrh.sel;
  const name = sel.pick === 'status' ? window.wrh.labels[sel.k] : sel.k;
  const res = wrhSelected();
  el.replaceChildren();
  const a = document.createElement('span'); a.className = 'wrh-accent'; a.textContent = name;
  el.append(a);
  if (res.status === 'ok') {
    const shown = res.rows.length === res.all ? `${res.all} SO` : `${res.rows.length} of ${res.all} SO`;
    el.append(document.createTextNode(` · ${shown}`));
  }
});

dash.draw('detail_rows', (tb) => {
  const res = wrhSelected();
  tb.replaceChildren();
  const cols = 12;
  if (res.status !== 'ok') {
    const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = cols; td.className = 'wrh-empty';
    td.textContent = res.status === 'loading' ? 'Loading SOs…' : 'The SO list did not load.';
    return;
  }
  if (!res.rows.length) {
    const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = cols; td.className = 'wrh-empty';
    td.textContent = window.wrh.q ? 'No SO matches this search.' : 'No SO in this group.';
    return;
  }
  for (const r of res.rows) {
    const tr = tb.insertRow();
    const cell = (text, cls) => { const td = tr.insertCell(); if (cls) td.className = cls; td.textContent = text == null ? '' : String(text); return td; };
    cell(r.so_no, 'mono');
    cell(r.customer, 'wrap');
    cell(window.wrh.date(r.so_date), 'mono');
    cell(window.wrh.rp(r.total), 'num');
    cell(r.category);
    cell(r.area);
    cell(r.pic);
    cell(r.gudang);
    cell(r.item, 'wrap muted');
    const c = tr.insertCell();
    if (r.cutoff) { const t = document.createElement('span'); t.className = 'wrh-tag ' + (/after/i.test(r.cutoff) ? 'after' : 'before'); t.textContent = r.cutoff; c.append(t); }
    const rc = tr.insertCell();
    if (r.req_close) { const t = document.createElement('span'); t.className = 'wrh-tag close'; t.textContent = r.req_close; rc.append(t); }
    cell(r.remark, 'wrap muted');
  }
});

// Section 2: Space Occupancy
window.wrhSpace = window.wrhSpace || {sel: null};
window.wrhSpace.level = (p) => (p > 100 ? 'over' : p >= 85 ? 'high' : '');
window.wrhSpace.icon = (name) => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '26'); svg.setAttribute('height', '26'); svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
  const cold = /^CS/i.test(name);
  const paths = name === 'DRIED'
    ? ['M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z', 'M3.5 7.5L12 12l8.5-4.5', 'M12 12v9', 'M7.7 5.3l8.5 4.5']
    : cold
    ? ['M4 4h16v16H4z', 'M12 7v10', 'M7.7 9.5l8.6 5', 'M16.3 9.5l-8.6 5', 'M10.5 7.5L12 9l1.5-1.5', 'M10.5 16.5L12 15l1.5 1.5']
    : ['M2.5 7.5h19v10h-19z', 'M2.5 7.5L5 5h14l2.5 2.5', 'M6 10v5', 'M9.3 10v5', 'M12.6 10v5', 'M15.9 10v5', 'M19 10v5'];
  for (const d of paths) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
};
window.wrhSpace.rows = () => { const d = dash.data('space'); return d.status === 'ok' && Array.isArray(d.data) ? d.data : null; };
window.wrhSpace.fmt = (v, dp) => (typeof v === 'number' ? v.toLocaleString('en-US', {minimumFractionDigits: dp, maximumFractionDigits: dp}) : '—');

function wrhOverall() { const r = window.wrhSpace.rows(); return r ? r.find((x) => x.kind === 'overall') || null : null; }
function wrhSpaceSkel(el) { if (dash.data('space').status !== 'loading') el.classList.remove('dash-skeleton'); }
dash.draw('space_overall_pct', (el) => { wrhSpaceSkel(el); const o = wrhOverall(); el.textContent = o ? window.wrhSpace.fmt(o.pct, 1) + '%' : '—'; });
dash.draw('space_overall_used', (el) => { wrhSpaceSkel(el); const o = wrhOverall(); el.textContent = o ? window.wrhSpace.fmt(o.used_m3, 1) : '—'; });
dash.draw('space_overall_cap', (el) => { wrhSpaceSkel(el); const o = wrhOverall(); el.textContent = o ? window.wrhSpace.fmt(o.capacity_m3, 1) : '—'; });
dash.draw('space_overall_bar', (el) => {
  const o = wrhOverall();
  el.replaceChildren();
  const i = document.createElement('i');
  const p = o ? o.pct : 0;
  i.style.width = Math.min(100, Math.max(0, p)) + '%';
  el.className = 'wrh-bar ' + window.wrhSpace.level(p);
  el.append(i);
});

dash.draw('space_cards', (el) => {
  const d = dash.data('space');
  el.replaceChildren();
  if (d.status !== 'ok') {
    const p = document.createElement('p'); p.className = 'wrh-foot';
    p.textContent = d.status === 'loading' ? 'Reading the warehouse sheet…' : 'The warehouse sheet did not load.';
    el.append(p); return;
  }
  const stores = d.data.filter((r) => r.kind === 'storage');
  if (!window.wrhSpace.sel && stores.length) window.wrhSpace.sel = stores.slice().sort((a, b) => b.pct - a.pct)[0].storage;
  for (const s of stores) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wrh-store' + (s.storage === window.wrhSpace.sel ? ' is-on' : '');
    b.setAttribute('aria-pressed', s.storage === window.wrhSpace.sel ? 'true' : 'false');
    const top = document.createElement('div'); top.className = 'top';
    const ic = document.createElement('span'); ic.className = 'wrh-ico'; ic.append(window.wrhSpace.icon(s.storage));
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = s.storage;
    const kd = document.createElement('span'); kd.className = 'kind'; kd.textContent = /^CS/i.test(s.storage) ? 'Cold storage' : s.storage === 'DRIED' ? 'Dry goods' : 'Container';
    nm.append(kd); top.append(ic, nm);
    const sized = s.pct != null; // DRIED has no space size in the sheet, so it shows m³ only
    const lvl = window.wrhSpace.level(s.pct);
    const pct = document.createElement('div'); pct.className = 'pct ' + lvl;
    pct.dataset.source = 'space'; pct.dataset.field = sized ? 'pct' : 'used_m3';
    pct.dataset.where = 'kind=storage&storage=' + encodeURIComponent(s.storage);
    pct.textContent = sized ? window.wrhSpace.fmt(s.pct, 1) + '%' : window.wrhSpace.fmt(s.used_m3, 1) + ' m³';
    const bar = document.createElement('div'); bar.className = 'wrh-bar ' + lvl;
    if (!sized) bar.style.visibility = 'hidden';
    const fill = document.createElement('i'); fill.style.width = Math.min(100, Math.max(0, s.pct)) + '%'; bar.append(fill);
    const sub = document.createElement('div'); sub.className = 'sub';
    const a = document.createElement('span'); a.textContent = sized ? window.wrhSpace.fmt(s.used_m3, 2) + ' / ' + window.wrhSpace.fmt(s.capacity_m3, 2) + ' m³' : 'Space size not in the sheet';
    const st = document.createElement('span'); st.textContent = lvl === 'over' ? 'Over the limit' : lvl === 'high' ? 'Almost full' : '';
    sub.append(a, st);
    const br = document.createElement('div'); br.className = 'brands'; br.textContent = s.brands || ' ';
    if (s.brands) br.title = s.brands;
    b.append(top, pct, bar, sub, br);
    b.addEventListener('click', () => {
      window.wrhSpace.sel = s.storage;
      el.querySelectorAll('.wrh-store').forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      dash.draw('space_title'); dash.draw('space_rows');
      const list = document.getElementById('space-list');
      if (list && window.matchMedia('(max-width: 900px)').matches) list.scrollIntoView({behavior: 'smooth', block: 'start'});
    });
    el.append(b);
  }
});

dash.draw('space_title', (el) => {
  const rows = window.wrhSpace.rows();
  el.replaceChildren();
  if (!rows) { el.textContent = '—'; return; }
  const sel = window.wrhSpace.sel || (rows.find((r) => r.kind === 'storage') || {}).storage;
  const n = rows.filter((r) => r.kind === 'item' && r.storage === sel).length;
  const a = document.createElement('span'); a.className = 'wrh-accent'; a.textContent = sel || '';
  el.append(a, document.createTextNode(' · ' + n + ' items, most space first'));
});

dash.draw('space_rows', (tb) => {
  const d = dash.data('space');
  tb.replaceChildren();
  const msg = (t) => { const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = 5; td.className = 'wrh-empty'; td.textContent = t; };
  if (d.status !== 'ok') { msg(d.status === 'loading' ? 'Loading goods…' : 'The warehouse sheet did not load.'); return; }
  const sel = window.wrhSpace.sel || (d.data.find((r) => r.kind === 'storage') || {}).storage;
  const rows = d.data.filter((r) => r.kind === 'item' && r.storage === sel).sort((a, b) => b.used_m3 - a.used_m3);
  if (!rows.length) { msg('No goods with a size in this storage.'); return; }
  rows.forEach((r, i) => {
    const tr = tb.insertRow();
    tr.dataset.key = r.key;
    const c = (t, cls) => { const td = tr.insertCell(); if (cls) td.className = cls; td.textContent = t == null ? '' : String(t); return td; };
    c(i + 1, 'num muted');
    c(r.item, 'wrap');
    c(r.multi || (r.qty != null ? r.qty + ' ' + r.unit : ''), 'mono');
    c(window.wrhSpace.fmt(r.used_m3, 3), 'num');
    const td = tr.insertCell();
    const w = document.createElement('div'); w.className = 'wrh-share';
    const bar = document.createElement('div'); bar.className = 'wrh-bar';
    const fill = document.createElement('i'); fill.style.width = Math.min(100, r.share_pct || 0) + '%'; bar.append(fill);
    const sp = document.createElement('span'); sp.textContent = window.wrhSpace.fmt(r.share_pct, 1) + '%';
    w.append(bar, sp); td.append(w);
  });
});

// Overview cards open one section at a time.
function wrhOpen(id, scroll) {
  const secs = document.querySelectorAll('.wrh .wrh-section');
  if (![...secs].some((x) => x.id === id)) return;
  secs.forEach((x) => { x.hidden = x.id !== id; });
  document.querySelectorAll('.wrh [data-open]').forEach((b) => {
    const on = b.dataset.open === id;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-expanded', on ? 'true' : 'false');
  });
  if (id === 'sec-inventory') dash.draw('inv_chart'); // its width is only known once the section shows
  // Only after a click: a link set while the page loads makes the browser jump past the cards.
  if (scroll) dash.setLink(id);
  if (scroll) { const el = document.getElementById(id); if (el) el.scrollIntoView({behavior: 'smooth', block: 'start'}); }
}
document.querySelectorAll('.wrh [data-open]').forEach((b) => b.addEventListener('click', () => wrhOpen(b.dataset.open, true)));
wrhOpen(['sec-space', 'sec-opname', 'sec-inventory', 'sec-inout', 'sec-weekly'].find((id) => id === location.hash.slice(1)) || 'sec-so', false);
if (location.hash === '#sec-so') history.replaceState(null, '', location.pathname + location.search); // the first section is open anyway: start at the cards

dash.draw('space_mini', (el) => {
  const d = dash.data('space');
  el.replaceChildren();
  if (d.status !== 'ok') return;
  const stores = d.data.filter((r) => r.kind === 'storage').sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
  for (const s of stores) {
    const r = document.createElement('span'); r.className = 'r';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = s.storage;
    const lvl = window.wrhSpace.level(s.pct);
    const bar = document.createElement('span'); bar.className = 'wrh-bar ' + lvl;
    const fill = document.createElement('i'); fill.style.width = Math.min(100, Math.max(0, s.pct)) + '%'; bar.append(fill);
    const p = document.createElement('span'); p.className = 'p ' + lvl;
    p.dataset.source = 'space'; p.dataset.field = 'pct'; p.dataset.where = 'kind=storage&storage=' + encodeURIComponent(s.storage);
    p.textContent = window.wrhSpace.fmt(s.pct, 1) + '%';
    if (s.pct == null) {
      p.dataset.field = 'used_m3'; p.style.gridColumn = '2 / -1';
      p.textContent = window.wrhSpace.fmt(s.used_m3, 1) + ' m³ used';
      r.append(nm, p);
    } else r.append(nm, bar, p);
    el.append(r);
  }
});
dash.draw('space_alert', (el) => {
  const d = dash.data('space');
  if (d.status !== 'ok') { el.textContent = '—'; return; }
  const over = d.data.filter((r) => r.kind === 'storage' && r.pct > 100).length;
  const high = d.data.filter((r) => r.kind === 'storage' && r.pct >= 85 && r.pct <= 100).length;
  const parts = [];
  if (over) parts.push(over + ' over the limit');
  if (high) parts.push(high + ' almost full');
  el.textContent = parts.length ? parts.join(', ') : 'all storages under 85%';
});

// Section 3: Opname History
dash.calc('opname_sessions', {
  inputs: ['opname'],
  title: 'Opname history',
  description: 'One line per opname Code, newest first.',
  fn: (rows) => {
    const by = new Map();
    for (const r of rows) {
      let s = by.get(r.code);
      if (!s) by.set(r.code, s = {code: r.code, from: '', to: '', items: 0, match: 0, short: 0, over: 0, none: 0, short_rp: 0, over_rp: 0, unpriced: 0});
      if (r.date) {
        if (!s.from || r.date < s.from) s.from = r.date;
        if (r.date > s.to) s.to = r.date;
      }
      s.items++;
      s[r.result]++;
      if (r.result === 'short' || r.result === 'over') {
        if (r.value == null) s.unpriced++;
        else if (r.value < 0) s.short_rp += r.value;
        else s.over_rp += r.value;
      }
    }
    return [...by.values()].map((s) => {
      const compared = s.items - s.none;
      const priced = s.short + s.over - s.unpriced;
      // Accuracy: share of items whose system quantity is exactly the actual count.
      return {...s, compared, acc: compared ? (s.match / compared) * 100 : null, net: priced || (compared && !s.unpriced) ? s.short_rp + s.over_rp : null};
    }).sort((a, b) => b.to.localeCompare(a.to) || b.code.localeCompare(a.code, 'en', {numeric: true}));
  },
});

window.wrhOpname = {sel: null, result: 'all', q: '', storage: '', month: ''};
// Storage name out of a Code: "04 CS II 2 - JUL" is CS II, "21 CTIIIA - DES" is CT III, "12 Kanz 4th - OCT" is KANZ.
window.wrhOpname.storage_of = (code) => {
  const name = code.replace(/^\d+\s*/, '').replace(/\s*-\s*[A-Za-z]{3,}(\s*\d+)?\s*$/, '').toUpperCase();
  const m = /^(CS|CT)\s*([IV]+)\s*([AB])?(?![A-Z])/.exec(name);
  if (m) return window.wrhStore(m[1] + ' ' + m[2] + (m[3] || ''));
  return name.replace(/\s+\d+(ST|ND|RD|TH)?$/, '').trim() || code;
};
window.wrhOpname.month_of = (s) => s.to.slice(0, 7);
window.wrhOpname.month_label = (m) => (m ? window.wrh.date(m + '-01').slice(3) : 'No date');
window.wrhOpname.shown = () => {
  const O = window.wrhOpname, list = O.sessions();
  return list && list.filter((s) => (!O.storage || O.storage_of(s.code) === O.storage) && (!O.month || O.month_of(s) === O.month));
};
window.wrhOpname.rp = (n) => (n == null ? '—' : (Math.round(n) < 0 ? '-' : '') + 'Rp' + Math.abs(Math.round(n)).toLocaleString('id-ID'));
window.wrhOpname.qty = (n) => (n == null ? '—' : n.toLocaleString('id-ID', {maximumFractionDigits: 3}));
window.wrhOpname.plus = (n) => (n > 0 ? '+' : '') + window.wrhOpname.qty(n);
window.wrhOpname.tone = (n) => (n == null || Math.round(n) === 0 ? '' : n < 0 ? ' neg' : ' pos');
window.wrhOpname.dates = (s) => {
  const from = window.wrh.date(s.from), to = window.wrh.date(s.to);
  return from === to ? to : (from.slice(-4) === to.slice(-4) ? from.slice(0, -5) : from) + ' - ' + to;
};
window.wrhOpname.sessions = () => { const d = dash.data('opname_sessions'); return d.status === 'ok' ? d.data : null; };
window.wrhOpname.current = () => {
  const list = window.wrhOpname.shown();
  return (list && (list.find((s) => s.code === window.wrhOpname.sel) || list[0])) || null;
};

window.wrhOpname.pc = (n) => (n == null ? '—' : window.wrhSpace.fmt(n, 1) + '%');
dash.draw('opname_acc', (el) => { const s = (window.wrhOpname.sessions() || [])[0]; el.textContent = window.wrhOpname.pc(s ? s.acc : null); });
dash.draw('opname_latest', (el) => { const s = (window.wrhOpname.sessions() || [])[0]; el.textContent = s ? s.code : '—'; });
dash.draw('opname_latest_date', (el) => { const s = (window.wrhOpname.sessions() || [])[0]; el.textContent = s ? window.wrhOpname.dates(s) : ''; });
dash.draw('opname_mini', (el) => {
  el.replaceChildren();
  for (const s of (window.wrhOpname.sessions() || []).slice(0, 5)) {
    const r = document.createElement('span'); r.className = 'r';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = s.code;
    const b = document.createElement('b'); b.className = 'wrh-rp' + window.wrhOpname.tone(s.net); b.textContent = window.wrhOpname.rp(s.net);
    const a = document.createElement('b'); a.textContent = window.wrhOpname.pc(s.acc);
    r.append(nm, a, b); el.append(r);
  }
});

dash.draw('opname_sessions', (tb) => {
  const d = dash.data('opname_sessions');
  const hadFocus = tb.contains(document.activeElement) ? document.activeElement.dataset.code : null;
  tb.replaceChildren();
  if (d.status !== 'ok') {
    const td = tb.insertRow().insertCell(); td.colSpan = 7; td.className = 'wrh-empty';
    td.textContent = d.status === 'loading' ? 'Loading opnames…' : 'The Opname tab did not load.';
    return;
  }
  const cur = window.wrhOpname.current();
  const shown = window.wrhOpname.shown();
  if (!shown.length) {
    const td = tb.insertRow().insertCell(); td.colSpan = 7; td.className = 'wrh-empty';
    td.textContent = 'No opname for this storage and month.';
    return;
  }
  for (const s of shown) {
    const tr = tb.insertRow();
    tr.className = 'pick' + (s === cur ? ' is-on' : '');
    const c = (t, cls) => { const td = tr.insertCell(); if (cls) td.className = cls; td.textContent = t; return td; };
    const b = document.createElement('button'); b.type = 'button'; b.className = 'wrh-link'; b.textContent = s.code; b.dataset.code = s.code;
    b.setAttribute('aria-pressed', s === cur ? 'true' : 'false');
    c('', 'mono').append(b);
    c(window.wrhOpname.dates(s), 'mono');
    c(s.items, 'num');
    const w = document.createElement('div'); w.className = 'wrh-share';
    const bar = document.createElement('div'); bar.className = 'wrh-bar';
    const fill = document.createElement('i'); fill.style.width = (s.acc || 0) + '%'; bar.append(fill);
    const sp = document.createElement('span'); sp.textContent = window.wrhOpname.pc(s.acc);
    w.append(bar, sp); c('').append(w);
    c(s.net == null ? '—' : window.wrhOpname.rp(s.short_rp), 'num');
    c(s.net == null ? '—' : window.wrhOpname.rp(s.over_rp), 'num');
    c(window.wrhOpname.rp(s.net), 'num wrh-rp' + window.wrhOpname.tone(s.net));
    tr.addEventListener('click', () => {
      window.wrhOpname.sel = s.code;
      ['opname_sessions', 'opname_title', 'opname_filters', 'opname_rows'].forEach((n) => dash.draw(n));
      document.getElementById('opname-list').scrollIntoView({behavior: 'smooth', block: 'nearest'});
    });
    if (hadFocus === s.code) b.focus({preventScroll: true});
  }
});

dash.draw('opname_heading', (el) => {
  const all = window.wrhOpname.sessions(), shown = window.wrhOpname.shown();
  if (!all) { el.textContent = 'Opnames, newest first'; return; }
  if (shown.length === all.length) { el.textContent = 'All ' + all.length + ' opnames, newest first'; return; }
  const priced = shown.filter((s) => s.net != null);
  el.textContent = shown.length + ' of ' + all.length + ' opnames' + (priced.length ? ' · net ' + window.wrhOpname.rp(priced.reduce((t, s) => t + s.net, 0)) : '');
});
// Each dropdown counts the opnames left by the other one.
dash.draw('opname_pickers', () => {
  const O = window.wrhOpname, list = O.sessions();
  if (!list) return;
  const fill = (id, key, of, other, otherOf, sort, label, allText) => {
    const el = document.getElementById(id);
    const values = [...new Set(list.map(of))].sort(sort);
    if (O[key] && !values.includes(O[key])) O[key] = '';
    const pool = list.filter((s) => !O[other] || otherOf(s) === O[other]);
    const want = [['', allText + ' (' + pool.length + ')'], ...values.map((v) => [v, label(v) + ' (' + pool.filter((s) => of(s) === v).length + ')'])];
    const sig = JSON.stringify(want);
    if (el.dataset.sig !== sig) { el.replaceChildren(...want.map(([v, t]) => new Option(t, v))); el.dataset.sig = sig; }
    el.value = O[key];
    el.classList.toggle('is-on', !!O[key]);
  };
  const store = (s) => O.storage_of(s.code);
  fill('wrh-ostore', 'storage', store, 'month', O.month_of, (a, b) => /^C[ST] /.test(b) - /^C[ST] /.test(a) || a.localeCompare(b), (v) => v, 'All storages');
  fill('wrh-omonth', 'month', O.month_of, 'storage', store, (a, b) => b.localeCompare(a), O.month_label, 'All months');
  document.getElementById('wrh-oclear').hidden = !O.storage && !O.month;
});
function wrhOpnameFilter(patch) {
  Object.assign(window.wrhOpname, patch);
  ['opname_pickers', 'opname_heading', 'opname_sessions', 'opname_title', 'opname_filters', 'opname_rows'].forEach((n) => dash.draw(n));
}
document.getElementById('wrh-ostore').addEventListener('change', (e) => wrhOpnameFilter({storage: e.target.value}));
document.getElementById('wrh-omonth').addEventListener('change', (e) => wrhOpnameFilter({month: e.target.value}));
document.getElementById('wrh-oclear').addEventListener('click', () => { wrhOpnameFilter({storage: '', month: ''}); document.getElementById('wrh-ostore').focus(); });

function wrhOpnameItems() {
  const d = dash.data('opname'), cur = window.wrhOpname.current();
  return d.status === 'ok' && cur ? d.data.filter((r) => r.code === cur.code) : [];
}
dash.draw('opname_title', (el) => {
  const s = window.wrhOpname.current();
  el.replaceChildren();
  if (!s) { el.textContent = '—'; return; }
  const a = document.createElement('span'); a.className = 'wrh-accent'; a.textContent = s.code;
  el.append(a, document.createTextNode(' · ' + window.wrhOpname.dates(s) + (s.acc == null ? '' : ' · ' + window.wrhOpname.pc(s.acc) + ' accurate') + ' · net ' + window.wrhOpname.rp(s.net)));
});
dash.draw('opname_filters', (el) => {
  const s = window.wrhOpname.current();
  el.querySelectorAll('[data-result]').forEach((b) => {
    const k = b.dataset.result, on = k === window.wrhOpname.result;
    b.querySelector('.wrh-c').textContent = s ? (k === 'all' ? s.items : s[k]) : '—';
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
});
document.querySelectorAll('.wrh [data-result]').forEach((b) => b.addEventListener('click', () => {
  window.wrhOpname.result = b.dataset.result;
  dash.draw('opname_filters'); dash.draw('opname_rows');
}));
document.getElementById('wrh-oq').addEventListener('input', (e) => { window.wrhOpname.q = e.target.value; dash.draw('opname_rows'); });

dash.draw('opname_rows', (tb) => {
  const d = dash.data('opname'), O = window.wrhOpname;
  tb.replaceChildren();
  const msg = (t) => { const td = tb.insertRow().insertCell(); td.colSpan = 7; td.className = 'wrh-empty'; td.textContent = t; };
  if (d.status !== 'ok') { msg(d.status === 'loading' ? 'Loading items…' : 'The Opname tab did not load.'); return; }
  const q = O.q.trim().toLowerCase();
  const rows = wrhOpnameItems().filter((r) => (O.result === 'all' || r.result === O.result) && (!q || r.item.toLowerCase().includes(q)));
  if (!rows.length) { msg(O.current() ? 'No items match this filter.' : 'No opname selected.'); return; }
  // Biggest value first; gaps without a price next, then matches, then items without a result.
  const rank = (r) => (r.result === 'none' ? 3 : r.result === 'match' ? 2 : r.value == null ? 1 : 0);
  rows.sort((a, b) => rank(a) - rank(b) || Math.abs(b.value || 0) - Math.abs(a.value || 0) || Math.abs(b.gap || 0) - Math.abs(a.gap || 0) || a.item.localeCompare(b.item));
  for (const r of rows) {
    const tr = tb.insertRow();
    const c = (t, cls) => { const td = tr.insertCell(); if (cls) td.className = cls; td.textContent = t; return td; };
    c(r.item, 'wrap');
    c(O.qty(r.actual), 'num');
    c(O.qty(r.system), 'num');
    c(r.gap == null ? '—' : O.plus(r.gap), 'num wrh-rp' + (r.gap < 0 ? ' neg' : r.gap > 0 ? ' pos' : ''));
    c(r.unit, 'muted');
    c(O.rp(r.price), 'num muted');
    c(O.rp(r.value), 'num wrh-rp' + O.tone(r.value));
  }
});

// Section 4: Nilai Persediaan
window.wrhInv = {
  rows: () => { const d = dash.data('inventory'); return d.status === 'ok' ? d.data : null; },
  last: () => { const r = window.wrhInv.rows(); return r ? r[r.length - 1] : null; },
  short: (n) => 'Rp' + (n / 1e9).toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' miliar',
  signed: (n) => (Math.round(n) > 0 ? '+' : '') + window.wrhOpname.rp(n),
  pct: (n) => (n > 0 ? '+' : '') + n.toLocaleString('id-ID', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + '%',
};
dash.draw('inv_short', (el) => { const r = window.wrhInv.last(); el.textContent = r ? window.wrhInv.short(r.value) : '—'; });
dash.draw('inv_full', (el) => { const r = window.wrhInv.last(); el.textContent = r ? window.wrhOpname.rp(r.value) : '—'; });
dash.draw('inv_date', (el) => { const r = window.wrhInv.last(); el.textContent = r ? window.wrh.date(r.date) : '—'; });
dash.draw('inv_change', (el) => {
  const rows = window.wrhInv.rows(), r = window.wrhInv.last();
  if (!r) { el.textContent = '—'; return; }
  el.textContent = r.change == null ? 'First date in the sheet'
    : window.wrhInv.signed(r.change) + (r.pct == null ? '' : ' (' + window.wrhInv.pct(r.pct) + ')') + ' since ' + window.wrh.date(rows[rows.length - 2].date);
});
dash.draw('inv_mini', (el) => {
  el.replaceChildren();
  for (const x of (window.wrhInv.rows() || []).slice(-5).reverse()) {
    const r = document.createElement('span'); r.className = 'r';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = window.wrh.date(x.date);
    const b = document.createElement('b'); b.textContent = window.wrhOpname.rp(x.value);
    r.append(nm, b); el.append(r);
  }
});
dash.draw('inv_rows', (tb) => {
  const d = dash.data('inventory');
  tb.replaceChildren();
  if (d.status !== 'ok') {
    const td = tb.insertRow().insertCell(); td.colSpan = 4; td.className = 'wrh-empty';
    td.textContent = d.status === 'loading' ? 'Loading inventory value…' : 'The Nilai Persediaan tab did not load.';
    return;
  }
  for (const r of d.data.slice().reverse()) {
    const tr = tb.insertRow();
    const c = (t, cls) => { const td = tr.insertCell(); td.className = cls; td.textContent = t; };
    c(window.wrh.date(r.date), 'mono');
    c(window.wrhOpname.rp(r.value), 'num');
    c(r.change == null ? '—' : window.wrhInv.signed(r.change), 'num');
    c(r.pct == null ? '—' : window.wrhInv.pct(r.pct), 'num');
  }
});
// Line over real time, so uneven gaps between dates stay visible.
dash.draw('inv_chart', (el) => {
  const rows = window.wrhInv.rows();
  const W = el.clientWidth;
  if (!rows) { el.textContent = dash.data('inventory').status === 'loading' ? 'Loading inventory value…' : 'The Nilai Persediaan tab did not load.'; return; }
  if (!W) return;
  el.replaceChildren();
  const H = 280, L = 52, R = 24, T = 30, B = 32;
  const svgEl = (tag, at, text) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in at) n.setAttribute(k, at[k]);
    if (text != null) n.textContent = text;
    return n;
  };
  const svg = svgEl('svg', {width: W, height: H, role: 'img', 'aria-label': 'Inventory value per date, in miliar Rupiah. The table below has every value.'});
  const t = rows.map((r) => Date.parse(r.date)), v = rows.map((r) => r.value / 1e9);
  const lo = Math.min(...v), hi = Math.max(...v);
  const raw = ((hi - lo) || Math.abs(hi) || 1) / 3, p10 = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p10).find((s) => s >= raw);
  // The newest value is written under the line when the line falls to it, above it otherwise.
  const last = v.length - 1, falls = last > 0 && v[last] < v[last - 1];
  let y0 = Math.floor(lo / step) * step;
  if (falls && v[last] - y0 < step / 2) y0 -= step;
  const y1 = Math.max(Math.ceil(hi / step) * step, y0 + step);
  const dp = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const x = (i) => (t[0] === t[t.length - 1] ? (L + W - R) / 2 : L + 14 + ((t[i] - t[0]) / (t[t.length - 1] - t[0])) * (W - L - R - 28));
  const y = (n) => H - B - ((n - y0) / (y1 - y0)) * (H - T - B);
  for (let k = 0; k <= Math.round((y1 - y0) / step); k++) {
    const n = y0 + k * step;
    svg.append(svgEl('line', {x1: L, x2: W - R, y1: y(n), y2: y(n), class: 'grid'}));
    svg.append(svgEl('text', {x: L - 10, y: y(n) + 4, 'text-anchor': 'end'}, n.toLocaleString('id-ID', {minimumFractionDigits: dp, maximumFractionDigits: dp})));
  }
  // Date labels from the newest back, dropping any that would touch the next one.
  let edge = Infinity;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (x(i) + 26 > edge) continue;
    svg.append(svgEl('text', {x: x(i), y: H - 10, 'text-anchor': 'middle'}, window.wrh.date(rows[i].date).slice(0, 6)));
    edge = x(i) - 26;
  }
  const cross = svgEl('line', {y1: T, y2: H - B, class: 'cross', visibility: 'hidden'});
  svg.append(cross, svgEl('path', {d: v.map((n, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(n)).join(''), class: 'line'}));
  const dots = v.map((n, i) => { const c = svgEl('circle', {cx: x(i), cy: y(n), r: rows.length > 40 && i < rows.length - 1 ? 0 : 5, class: 'dot'}); svg.append(c); return c; });
  svg.append(svgEl('text', {x: x(last) + 8, y: y(v[last]) + (falls ? 22 : -12), 'text-anchor': 'end', class: 'end'}, window.wrhInv.short(rows[last].value)));
  const tip = document.createElement('div'); tip.className = 'wrh-tip'; tip.hidden = true;
  el.append(svg, tip);
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dots.forEach((c) => c.classList.remove('is-on')); };
  const show = (ev) => {
    const px = ev.clientX - svg.getBoundingClientRect().left;
    let i = 0;
    rows.forEach((_, k) => { if (Math.abs(x(k) - px) < Math.abs(x(i) - px)) i = k; });
    dots.forEach((c, k) => c.classList.toggle('is-on', k === i));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    const b = document.createElement('b'); b.textContent = window.wrhOpname.rp(rows[i].value);
    const s = document.createElement('span'); s.textContent = window.wrh.date(rows[i].date) + (rows[i].pct == null ? '' : ' · ' + window.wrhInv.pct(rows[i].pct));
    tip.replaceChildren(b, s); tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = (x(i) + 14 + w > W ? Math.max(0, x(i) - 14 - w) : x(i) + 14) + 'px';
    tip.style.top = Math.min(y(v[i]) + 10, H - B - tip.offsetHeight) + 'px';
  };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', hide);
});

// Section 5: In-Out Weekly
window.wrhIO = {
  week: null, q: '',
  m3: (n) => n.toLocaleString('id-ID', {minimumFractionDigits: 1, maximumFractionDigits: 1}),
  m3s: (n) => n.toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 2}),
  int: (n) => Math.round(n).toLocaleString('id-ID'),
  plus: (n, f) => (n > 0 ? '+' : '') + f(n),
};
dash.calc('inout_weeks', {inputs: ['inout'], fn: (rows) => {
  const weeks = {};
  for (const r of rows) {
    const w = weeks[r.week] = weeks[r.week] || {week: r.week, carton: r.carton, in: 0, out: 0, days: {}, items: {}, missing: {}};
    const day = w.days[r.date] = w.days[r.date] || {date: r.date, in: 0, out: 0};
    if (r.m3 == null) {
      const k = r.item + '|' + r.unit;
      const m = w.missing[k] = w.missing[k] || {item: r.item, unit: r.unit, in: 0, out: 0};
      m[r.dir] += r.qty;
      continue;
    }
    const it = w.items[r.item] = w.items[r.item] || {item: r.item, in: 0, out: 0, odd: false};
    for (const x of [w, day, it]) x[r.dir] += r.m3;
    it.odd = it.odd || r.odd;
  }
  return Object.values(weeks).sort((a, b) => b.week.localeCompare(a.week)).map((w) => {
    const days = Object.values(w.days).sort((a, b) => a.date.localeCompare(b.date));
    return {...w, days, from: days[0].date, to: days[days.length - 1].date,
      items: Object.values(w.items).sort((a, b) => (b.in + b.out) - (a.in + a.out)),
      missing: Object.values(w.missing).sort((a, b) => a.item.localeCompare(b.item))};
  });
}});
window.wrhIO.all = () => { const d = dash.data('inout_weeks'); return d.status === 'ok' ? d.data : []; };
window.wrhIO.cur = () => { const a = window.wrhIO.all(); return a.find((w) => w.week === window.wrhIO.week) || a[0] || null; };
window.wrhIO.label = (w) => window.wrh.date(w.from).slice(0, 6) + ' – ' + window.wrh.date(w.to);
window.wrhIO.wait = () => (dash.data('inout_weeks').status === 'loading' ? 'Loading In-Out Weekly…' : 'The In-Out Weekly data did not load.');

// data-k: in, out or net. data-u: m3 or ctn. The overview card always shows the newest week.
dash.draw('io_n', (el) => {
  const IO = window.wrhIO, w = el.dataset.newest ? IO.all()[0] : IO.cur();
  if (!w) { el.textContent = '—'; return; }
  const net = el.dataset.k === 'net', v = net ? w.in - w.out : w[el.dataset.k];
  const f = el.dataset.u === 'ctn' ? (n) => IO.int(n / w.carton) : IO.m3;
  el.textContent = net ? IO.plus(v, f) : f(v);
});
dash.draw('io_label', (el) => { const w = el.dataset.newest ? window.wrhIO.all()[0] : window.wrhIO.cur(); el.textContent = w ? window.wrhIO.label(w) : '—'; });
dash.draw('io_net_words', (el) => {
  const w = window.wrhIO.cur();
  el.textContent = !w ? '' : w.in > w.out ? 'More came in than went out' : 'More went out than came in';
});
dash.draw('io_carton', (el) => {
  const w = window.wrhIO.cur();
  el.textContent = w ? '1 CTN = one ' + window.WRH_CONFIG.cartonName + ' carton, ' + w.carton.toLocaleString('id-ID', {maximumFractionDigits: 5}) + ' m³' : '';
});
dash.draw('io_week', (el) => {
  const IO = window.wrhIO, all = IO.all(), w = IO.cur();
  el.closest('label').hidden = all.length < 2;
  el.replaceChildren(...all.map((x) => new Option(IO.label(x), x.week, false, x === w)));
});
document.querySelectorAll('#wrh-ioweek').forEach((s) => s.addEventListener('change', () => { window.wrhIO.week = s.value; wrhIoDraw(); }));
document.querySelectorAll('#wrh-ioq').forEach((s) => s.addEventListener('input', () => { window.wrhIO.q = s.value; dash.draw('io_items'); }));
function wrhIoDraw() { ['io_n', 'io_label', 'io_net_words', 'io_carton', 'io_week', 'io_days', 'io_items', 'io_missing'].forEach((n) => dash.draw(n)); }

function wrhIoBar(value, max, dir, text) {
  const row = document.createElement('div'); row.className = 'wrh-iobar ' + dir;
  const bar = document.createElement('i'); bar.style.width = 'calc((100% - 44px) * ' + (max ? value / max : 0) + ')';
  const n = document.createElement('span'); n.className = 'n'; n.textContent = text;
  row.append(bar, n);
  return row;
}
function wrhIoEmpty(tb, span, text) {
  const td = tb.insertRow().insertCell(); td.colSpan = span; td.className = 'wrh-empty'; td.textContent = text;
}
dash.draw('io_mini', (el) => {
  const IO = window.wrhIO, w = IO.all()[0];
  el.replaceChildren();
  if (!w) return;
  for (const [k, name] of [['in', 'In'], ['out', 'Out']]) {
    const r = document.createElement('span'); r.className = 'r';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = name;
    const b = document.createElement('b'); b.textContent = IO.m3(w[k]) + ' m³ · ' + IO.int(w[k] / w.carton) + ' CTN';
    r.append(nm, b); el.append(r);
  }
});
dash.draw('io_days', (tb) => {
  const IO = window.wrhIO, w = IO.cur();
  tb.replaceChildren();
  if (!w) { wrhIoEmpty(tb, 5, IO.wait()); return; }
  const max = Math.max(...w.days.flatMap((d) => [d.in, d.out]));
  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  for (const d of w.days) {
    const tr = tb.insertRow();
    const c = (t, cls) => { const td = tr.insertCell(); td.className = cls; td.textContent = t; return td; };
    c(DAY[new Date(d.date).getUTCDay()] + ', ' + window.wrh.date(d.date).slice(0, 6), 'mono');
    c('', 'bars').append(wrhIoBar(d.in, max, 'in', IO.m3(d.in)), wrhIoBar(d.out, max, 'out', IO.m3(d.out)));
    c(IO.plus(d.in - d.out, IO.m3), 'num');
    c(IO.int(d.in / w.carton), 'num');
    c(IO.int(d.out / w.carton), 'num');
  }
});
dash.draw('io_items', (tb) => {
  const IO = window.wrhIO, w = IO.cur();
  tb.replaceChildren();
  if (!w) { wrhIoEmpty(tb, 5, IO.wait()); return; }
  const q = IO.q.trim().toLowerCase();
  const items = w.items.filter((r) => !q || r.item.toLowerCase().includes(q));
  if (!items.length) { wrhIoEmpty(tb, 5, 'No item matches this search.'); return; }
  for (const r of items) {
    const tr = tb.insertRow();
    const c = (t, cls) => { const td = tr.insertCell(); td.className = cls; td.textContent = t; return td; };
    const name = c(r.item, 'wrap');
    if (r.odd) { const t = document.createElement('span'); t.className = 'wrh-tag after'; t.textContent = 'Check size'; name.append(' ', t); }
    c(r.in ? IO.m3s(r.in) : '—', 'num');
    c(r.out ? IO.m3s(r.out) : '—', 'num');
    c(r.in ? IO.m3(r.in / w.carton) : '—', 'num');
    c(r.out ? IO.m3(r.out / w.carton) : '—', 'num');
  }
});
dash.draw('io_missing', (el) => {
  const IO = window.wrhIO, w = IO.cur();
  el.hidden = !w || !w.missing.length;
  if (el.hidden) return;
  el.querySelector('summary').textContent = 'Not counted: ' + w.missing.length + ' items without a size in CBM Barang';
  const q = (n) => n.toLocaleString('id-ID', {maximumFractionDigits: 2});
  el.querySelector('ul').replaceChildren(...w.missing.map((m) => {
    const li = document.createElement('li');
    li.textContent = m.item + ': ' + [m.in && 'in ' + q(m.in), m.out && 'out ' + q(m.out)].filter(Boolean).join(', ') + ' ' + m.unit;
    return li;
  }));
});

// Section 6: Weekly Report
window.wrhWeekly = () => {
  const d = dash.data('weekly');
  if (d.status !== 'ok') return null;
  return {info: d.data.find((r) => r.kind === 'info'), slides: d.data.filter((r) => r.kind === 'slide')};
};
dash.draw('wk_week', (el) => { const w = window.wrhWeekly(); el.textContent = (w && w.info.week) || '—'; });
dash.draw('wk_periods', (el) => {
  const w = window.wrhWeekly();
  el.replaceChildren(...(w ? w.info.periods : []).map((p) => { const s = document.createElement('span'); s.className = 'wrh-pill'; s.textContent = p; return s; }));
});
dash.draw('wk_pct', (el) => {
  const w = window.wrhWeekly(), s = w && w.slides.flatMap((x) => x.stats).find((x) => /^% proses/i.test(x.label));
  el.textContent = s ? s.value : '—';
});
dash.draw('wk_mini', (el) => {
  const w = window.wrhWeekly(), stats = w ? w.slides.flatMap((x) => x.stats) : [];
  el.replaceChildren(...stats.filter((s) => /^(jumlah so|jumlah do|ditutup)$/i.test(s.label)).map((s) => {
    const r = document.createElement('span'); r.className = 'r';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = s.label + ' (month to date)';
    const b = document.createElement('b'); b.textContent = s.value;
    r.append(nm, b); return r;
  }));
});
// The graphs are pictures drawn by Google Sheets on white. This swaps the white for the card behind it, black text
// and grey lines for light ones, and the colours of Google's graphs for the dashboard's own.
const WRH_INKS = [
  ['4285f4', '5a8cff'], ['ea4335', 'ff5a60'], ['cc0000', 'ff5a60'], ['fbbc04', 'f2b84b'], ['34a853', '3ecf82'],
  ['ff6d01', 'ff9147'], ['46bdc6', '4fd0da'], ['7baaf7', 'b9cfff'],
].map((p) => p.map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))));
function wrhDarkGraph(img) {
  const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  const im = ctx.getImageData(0, 0, W, H), px = im.data, src = px.slice();
  // Only for graphs on white: another kind of picture stays as it is.
  if ([0, W - 1, (H - 1) * W, H * W - 1].some((i) => src[i * 4 + 3] > 0 && Math.min(src[i * 4], src[i * 4 + 1], src[i * 4 + 2]) < 245)) return;
  const FG = [244, 244, 245], known = new Map();
  // Every pixel is an ink over white: find the ink and how much of it, and keep that much of the new colour.
  const swap = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let out = known.get(key);
    if (out) return out;
    const lo = Math.min(r, g, b);
    if (Math.max(r, g, b) - lo < 14) out = [...FG, 255 - (r + g + b) / 3];
    else {
      let best = 900; // further away than this it is some other colour
      for (const [ink, to] of WRH_INKS) {
        const d = ink.map((v) => 255 - v), q = [255 - r, 255 - g, 255 - b];
        const a = Math.min(1, (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]));
        const miss = (d[0] * a - q[0]) ** 2 + (d[1] * a - q[1]) ** 2 + (d[2] * a - q[2]) ** 2;
        if (miss < best) { best = miss; out = [...to, a * 255]; }
      }
      if (!out) { const a = 255 - lo; out = [r, g, b].map((v) => 255 - ((255 - v) * 255) / a).concat(a); }
    }
    known.set(key, out);
    return out;
  };
  const sat = (i) => Math.max(src[i], src[i + 1], src[i + 2]) - Math.min(src[i], src[i + 1], src[i + 2]);
  // Black numbers printed on a coloured bar stay black.
  const onBar = (i, x) => [-4, 4].every((step) => {
    for (let n = 1; n < 40 && x + n * (step / 4) >= 0 && x + n * (step / 4) < W; n++) {
      const j = i + n * step;
      if (sat(j) > 150) return true;
      if (sat(j) < 14 && src[j] > 200) return false;
    }
    return false;
  });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (src[i] === 255 && src[i + 1] === 255 && src[i + 2] === 255) { px[i + 3] = 0; continue; }
    if (Math.max(src[i], src[i + 1], src[i + 2]) < 200 && sat(i) < 14 && onBar(i, x)) continue;
    const out = swap(src[i], src[i + 1], src[i + 2]);
    px[i] = out[0]; px[i + 1] = out[1]; px[i + 2] = out[2]; px[i + 3] = out[3] * src[i + 3] / 255;
  }
  ctx.putImageData(im, 0, 0);
  img.onload = null;
  img.src = c.toDataURL();
}
let wrhWeeklyShown;
dash.draw('wk_graphs', (el) => {
  const w = window.wrhWeekly(), d = dash.data('weekly');
  if (!w) {
    const p = document.createElement('p'); p.className = 'wrh-empty';
    p.textContent = d.status === 'loading' ? 'Loading the Weekly Report…' : 'The Weekly Report did not load.';
    el.replaceChildren(p); wrhWeeklyShown = null; return;
  }
  if (wrhWeeklyShown === d.data) return;
  wrhWeeklyShown = d.data;
  const add = (box, tag, cls, text) => { const x = document.createElement(tag); x.className = cls; if (text) x.textContent = text; box.append(x); return x; };
  el.replaceChildren(...w.slides.map((s) => {
    const card = document.createElement('section'); card.className = 'wrh-tile';
    const about = window.WRH_CONFIG.weeklySlides[s.slide];
    add(card, 'h2', '', s.title);
    add(card, 'p', 'wrh-sub', about);
    for (const src of s.images) {
      const box = add(card, 'div', 'wrh-graph', ''), img = add(box, 'img', '', '');
      img.alt = s.title + '. ' + about;
      img.onload = () => { try { wrhDarkGraph(img); } catch (e) { console.error('graph colours', e); } box.classList.add('is-ready'); };
      img.src = src;
    }
    if (s.stats.length) {
      const box = add(card, 'div', 'wrh-wkstats', '');
      for (const x of s.stats) { const r = add(box, 'div', '', ''); add(r, 'span', '', x.label); add(r, 'b', '', x.value); }
    }
    if (s.target.length) add(card, 'p', 'wrh-foot', 'Target per category, in the order of the graph: ' + s.target.join(' · '));
    if (s.notes.length) add(card, 'p', 'wrh-foot', s.notes.join(' · '));
    if (!s.images.length && !s.stats.length) add(card, 'p', 'wrh-empty', 'No graph on slide ' + s.slide + ' of the report.');
    return card;
  }));
});
