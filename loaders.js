// Turns the published Google Sheet files into rows. Same rules as the Claude version of the dashboard.

// ---------- helpers: CSV and XLSX ----------
window.wrhFile = (function () {
  const td = new TextDecoder('utf-8');
  const isZip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;

  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&amp;/g, '&');

  // Excel and PowerPoint files are both zip files. read gives a file inside as text, readBytes as bytes.
  function openZip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 70000); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('The file from Google could not be opened.');
    const total = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entries = {};
    for (let n = 0; n < total; n++) {
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      const name = td.decode(bytes.subarray(p + 46, p + 46 + nlen));
      entries[name] = {method, csize, off};
      p += 46 + nlen + xlen + clen;
    }
    const readBytes = async (name) => {
      const e = entries[name];
      if (!e) return null;
      const lnlen = dv.getUint16(e.off + 26, true);
      const lxlen = dv.getUint16(e.off + 28, true);
      const start = e.off + 30 + lnlen + lxlen;
      const raw = bytes.subarray(start, start + e.csize);
      if (e.method === 0) return raw;
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    };
    const read = async (name) => { const b = await readBytes(name); return b && td.decode(b); };
    return {read, readBytes};
  }

  async function openXlsx(bytes) {
    const readEntry = openZip(bytes).read;
    const wbXml = await readEntry('xl/workbook.xml');
    const relXml = await readEntry('xl/_rels/workbook.xml.rels');
    if (!wbXml || !relXml) throw new Error('The Excel file has no workbook inside.');
    const rels = {};
    for (const m of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = (m[0].match(/\bId="([^"]+)"/) || [])[1];
      const t = (m[0].match(/\bTarget="([^"]+)"/) || [])[1];
      if (id && t) rels[id] = t.replace(/^\/?xl\//, '').replace(/^\//, '');
    }
    const sheetFile = {};
    const sheetNames = [];
    for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
      const nm = (m[0].match(/\bname="([^"]+)"/) || [])[1];
      const rid = (m[0].match(/\br:id="([^"]+)"/) || [])[1];
      if (nm && rid && rels[rid]) { sheetFile[unxml(nm)] = 'xl/' + rels[rid]; sheetNames.push(unxml(nm)); }
    }
    const ssXml = await readEntry('xl/sharedStrings.xml');
    const shared = [];
    if (ssXml) {
      for (const m of ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
        shared.push(unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
      }
    }
    const colNum = (letters) => { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
    // Returns {rowNumber: {colIndex: value}}
    const readSheet = async (name, wantCols) => {
      const file = sheetFile[name];
      const xml = file ? await readEntry(file) : null;
      if (!xml) throw new Error('The tab "' + name + '" was not found in the published file.');
      const grid = {};
      for (const m of xml.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = colNum(m[1]);
        if (wantCols && !wantCols.includes(col)) continue;
        const inner = m[4] || '';
        const t = (m[3].match(/\bt="([^"]+)"/) || [])[1];
        let val = null;
        if (t === 'inlineStr') { val = unxml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')); }
        else {
          const v = inner.match(/<v>([\s\S]*?)<\/v>/);
          if (!v) continue;
          if (t === 's') val = shared[+v[1]];
          else if (t === 'str' || t === 'e') val = unxml(v[1]);
          else if (t === 'b') val = v[1] === '1';
          else val = Number(v[1]);
        }
        const r = +m[2];
        (grid[r] = grid[r] || {})[col] = val;
      }
      return grid;
    };
    return {sheetNames, readSheet};
  }

  return {td, isZip, parseCsv, unxml, openZip, openXlsx};
})();

// CS IIA and CS IIB are shown as one storage, CS II. CT IIIA and CT IIIB are shown as CT III.
window.wrhStore = (name) => String(name == null ? '' : name).trim().replace(/^(CS II|CT III)\s*[AB]\b.*$/i, '$1').replace(/^dried$/i, 'DRIED');

// ---------- Section 1: SOs waiting (Source Transit) ----------
dash.loader('so_waiting', {
  description: 'Reads the Source Transit tab (published CSV, or the Excel file of the whole sheet) and keeps SOs with status Menunggu diproses.',
  fn: async ({bytes}) => {
    const F = window.wrhFile;
    let rows;
    const serialDate = (v) => {
      if (typeof v !== 'number' || v < 20000 || v > 80000) return v;
      const d = new Date(Math.round((v - 25569) * 86400000));
      return d.toISOString().slice(0, 10);
    };
    if (F.isZip(bytes)) {
      const wb = await F.openXlsx(bytes);
      const name = wb.sheetNames.includes('Source Transit') ? 'Source Transit' : wb.sheetNames[0];
      const grid = await wb.readSheet(name);
      const nums = Object.keys(grid).map(Number).sort((a, b) => a - b);
      rows = nums.map((rn) => {
        const r = grid[rn]; const arr = [];
        for (const [c, v] of Object.entries(r)) {
          let val = v;
          if (+c === 2 || +c === 17 || +c === 23) val = serialDate(v);
          if (+c === 5 && typeof v === 'number') val = String(Math.round(v));
          arr[+c] = val == null ? '' : (typeof val === 'boolean' ? (val ? 'TRUE' : 'FALSE') : String(val));
        }
        return arr;
      });
    } else {
      const text = F.td.decode(bytes);
      if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('The Source Transit link gave a web page, not a CSV. Use the "Publish to web" link with CSV format.');
      rows = F.parseCsv(text);
    }
    const h = rows.findIndex((r) => String(r[0] || '').trim() === 'SO No');
    if (h < 0) throw new Error('The Source Transit header row (SO No) was not found.');
    const g = (r, i) => (r[i] == null ? '' : String(r[i]).trim());
    const out = [];
    for (const r of rows.slice(h + 1)) {
      if (!r || !g(r, 0) || g(r, 9).toLowerCase() !== 'menunggu diproses') continue;
      const digits = g(r, 5).replace(/[^0-9-]/g, '');
      out.push({
        so_no: g(r, 0), so_date: g(r, 2), total: digits ? Number(digits) : null, customer: g(r, 7),
        kec: g(r, 11), remark: g(r, 13).replace(/\s+/g, ' '), lok: g(r, 15), created: g(r, 17),
        do_no: g(r, 21), do_date: g(r, 23), area: g(r, 26), category: g(r, 27), pic: g(r, 28),
        approved: g(r, 30).toUpperCase(), reason: g(r, 31), req_close: g(r, 35), in_so_list: g(r, 36),
        item: g(r, 38), gudang: g(r, 39), cutoff: g(r, 40),
      });
    }
    return {rows: out};
  },
});

// ---------- Section 1 totals: SO Breakdown tab of Warehouse Dashboard ----------
dash.loader('so_summary', {
  description: 'Reads the SO Breakdown tab: a label in column A and its count in column B.',
  fn: async ({bytes}) => {
    const F = window.wrhFile;
    if (!F.isZip(bytes)) throw new Error('The Warehouse Dashboard link must give the whole sheet as Microsoft Excel (.xlsx).');
    const wb = await F.openXlsx(bytes);
    const grid = await wb.readSheet('SO Breakdown', [0, 1]);
    const rows = Object.values(grid)
      .filter((r) => typeof r[0] === 'string' && typeof r[1] === 'number')
      .map((r) => ({label: r[0].trim(), n: r[1]}));
    if (!rows.some((r) => r.label === 'Menunggu diproses')) throw new Error('The SO totals were not found in the SO Breakdown tab.');
    return {rows};
  },
});

// ---------- Section 2: Space Occupancy (CBM tab of Warehouse Dashboard) ----------
// Same rule as the "Multi Satuan" formula in Raw Stock(!), which the CBM tab does not include.
window.wrhMulti = (item, qty) => {
  if (typeof qty !== 'number') return '';
  const m = /(\d+)\s*[xX]/.exec(item);
  const per = /BITES/.test(item) ? 108 : /NAMI|JEJU|DAEGU|SINGLES/.test(item) ? 120 : m ? Number(m[1]) : 0;
  if (!per) return '';
  const rest = Math.round((qty - Math.floor(qty / per) * per) * 1000) / 1000;
  return Math.trunc(qty / per) + ' CTN ' + rest + ' PCS';
};
dash.loader('space', {
  description: 'Reads the CBM tab: storage totals in columns A-H, stock per item from column J.',
  fn: async ({bytes}) => {
    const F = window.wrhFile;
    if (!F.isZip(bytes)) throw new Error('The Warehouse Dashboard link must give the whole sheet as Microsoft Excel (.xlsx).');
    const wb = await F.openXlsx(bytes);
    const NAME = 0, USED = 2, CAP = 3, BRANDS = [4, 5, 6, 7];
    const ITEM = 9, UNIT = 10, QTY = 24, STORE = 29, CBM = 34;
    const grid = await wb.readSheet('CBM', [NAME, USED, CAP, ...BRANDS, ITEM, UNIT, QTY, STORE, CBM]);
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const str = (v) => (v == null ? '' : String(v).trim());
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const r1 = (v) => Math.round(v * 10) / 10;
    const lines = Object.keys(grid).map(Number).sort((a, b) => a - b).map((n) => grid[n]);
    const storeRow = (key, kind, storage, {u, cap, brands}) => ({key, kind, storage, item: '', used_m3: r3(u), capacity_m3: cap ? r3(cap) : null, pct: cap ? r1((u / cap) * 100) : null, share_pct: null, qty: null, unit: '', multi: '', brands: brands.join(', ')});

    const used = {};
    const stores = new Map(), items = new Map();
    const out = [];
    for (const r of lines) {
      const name = str(r[NAME]), u = num(r[USED]), cap = num(r[CAP]);
      if (!name || u == null || !cap) continue;
      const overall = /^overall/i.test(name);
      const brands = BRANDS.map((c) => str(r[c])).filter(Boolean);
      if (overall) { out.push(storeRow('overall', 'overall', name, {u, cap, brands})); continue; }
      const store = window.wrhStore(name);
      const s = stores.get(store) || {u: 0, cap: 0, brands: []};
      s.u += u; s.cap += cap; s.brands.push(...brands);
      stores.set(store, s);
      used[store] = s.u;
    }
    // DRIED has stock but no row (no space size) in the table: show its volume without a percentage.
    // Once the table gets a DRIED row with a size, that row is used instead.
    if (!stores.has('DRIED')) {
      let u = 0;
      for (const r of lines) if (window.wrhStore(r[STORE]) === 'DRIED' && num(r[CBM]) > 0) u += r[CBM];
      if (u > 0) { stores.set('DRIED', {u, cap: null, brands: []}); used.DRIED = u; }
    }
    for (const [store, s] of stores) out.push(storeRow('storage|' + store, 'storage', store, s));
    if (!Object.keys(used).length) throw new Error('No storage was found in the CBM tab.');
    for (const r of lines) {
      const store = window.wrhStore(r[STORE]), item = str(r[ITEM]), cbm = num(r[CBM]);
      if (!item || !(store in used) || cbm == null || cbm <= 0) continue;
      // The same item in both halves of a merged storage is one line.
      const key = store + '|' + item + '|' + str(r[UNIT]);
      const qty = num(r[QTY]), it = items.get(key);
      if (it) { it.cbm += cbm; it.qty = it.qty == null || qty == null ? null : it.qty + qty; }
      else items.set(key, {store, item, cbm, qty, unit: str(r[UNIT])});
    }
    for (const [key, {store, item, cbm, qty, unit}] of items) {
      out.push({key, kind: 'item', storage: store, item, used_m3: r3(cbm), capacity_m3: null, pct: null, share_pct: used[store] > 0 ? r1((cbm / used[store]) * 100) : null, qty, unit, multi: window.wrhMulti(item, qty), brands: ''});
    }
    return {rows: out};
  },
});

// ---------- Section 3: Opname History (Opname tab of Warehouse Dashboard) ----------
dash.loader('opname', {
  description: 'Reads the Opname tab: one row per counted item, grouped by Code. Codes starting with 00 (separators, tests) are skipped.',
  fn: async ({bytes}) => {
    const F = window.wrhFile;
    if (!F.isZip(bytes)) throw new Error('The Warehouse Dashboard link must give the whole sheet as Microsoft Excel (.xlsx).');
    const wb = await F.openXlsx(bytes);
    const CODE = 0, DATE = 1, ACTUAL = 8, SYSTEM = 9, GAP = 10, ITEM = 12, UNIT = 13, PRICE = 14, TOTAL = 15;
    const grid = await wb.readSheet('Opname', [CODE, DATE, ACTUAL, SYSTEM, GAP, ITEM, UNIT, PRICE, TOTAL]);
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const str = (v) => (v == null ? '' : String(v).trim());
    const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
    const day = (v) => {
      if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
      const d = window.wrhFmt.parseDate(str(v));
      return d ? d.toISOString().slice(0, 10) : '';
    };
    const out = [];
    for (const n of Object.keys(grid).map(Number).sort((a, b) => a - b)) {
      const r = grid[n];
      const code = str(r[CODE]), item = str(r[ITEM]);
      if (n === 1 || !code || !item || /^00\b/.test(code)) continue;
      const gap = r3(num(r[GAP])), price = num(r[PRICE]);
      const value = num(r[TOTAL]);
      out.push({
        key: String(n), code, date: day(r[DATE]), item, unit: str(r[UNIT]),
        actual: r3(num(r[ACTUAL])), system: r3(num(r[SYSTEM])), gap, price, value,
        result: gap == null ? 'none' : gap < 0 ? 'short' : gap > 0 ? 'over' : 'match',
      });
    }
    if (!out.length) throw new Error('No counted items were found in the Opname tab.');
    return {rows: out};
  },
});

// ---------- Section 4: Nilai Persediaan (Nilai Persediaan tab of Warehouse Dashboard) ----------
dash.loader('inventory', {
  description: 'Reads the Nilai Persediaan tab: a date in column A and the inventory value in Rupiah in column B.',
  fn: async ({bytes}) => {
    const F = window.wrhFile;
    if (!F.isZip(bytes)) throw new Error('The Warehouse Dashboard link must give the whole sheet as Microsoft Excel (.xlsx).');
    const wb = await F.openXlsx(bytes);
    const name = wb.sheetNames.find((n) => n.trim().toLowerCase() === 'nilai persediaan') || 'Nilai Persediaan';
    const grid = await wb.readSheet(name, [0, 1]);
    const out = Object.values(grid)
      .filter((r) => typeof r[0] === 'number' && r[0] > 20000 && r[0] < 80000 && typeof r[1] === 'number' && isFinite(r[1]))
      .map((r) => ({date: new Date(Math.floor(r[0] - 25569) * 86400000).toISOString().slice(0, 10), value: r[1]}))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!out.length) throw new Error('No dates with a value were found in the Nilai Persediaan tab.');
    out.forEach((r, i) => {
      const prev = out[i - 1];
      r.change = prev ? r.value - prev.value : null;
      r.pct = prev && prev.value ? (r.change / prev.value) * 100 : null;
    });
    return {rows: out};
  },
});

// ---------- Section 5: In-Out Weekly (In-Out Weekly tab of Warehouse Dashboard) ----------
// m³ per unit comes from the CBM Barang tab, matched on item name and unit.
dash.loader('inout', {
  description: 'Reads the In-Out Weekly tab: goods in (columns A-M) and out (columns O-AA). Volume = quantity × m³ per unit.',
  also: 'cbm',
  fn: async ({bytes, extra}) => {
    const F = window.wrhFile, cfg = window.WRH_CONFIG;
    if (!F.isZip(bytes) || !F.isZip(extra)) throw new Error('The sheet links must give the whole sheet as Microsoft Excel (.xlsx).');
    const [wb, cb] = await Promise.all([F.openXlsx(bytes), F.openXlsx(extra)]);
    const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase();
    const pos = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);

    const size = {}; // item -> unit -> m³
    for (const r of Object.values(await cb.readSheet('CBM Barang', [3, 4, 5, 6, 7, 8, 9, 10]))) {
      const item = norm(r[3]);
      if (!item) continue;
      const s = size[item] = size[item] || {};
      for (const c of [5, 7, 9]) { const u = norm(r[c + 1]); if (u && pos(r[c]) && !s[u]) s[u] = r[c]; }
      // "8 x 10 x 55 GR" with 80 pcs per carton means 8 boxes of 10.
      const m = /(\d+) X (\d+) X /.exec(item);
      if (!s.BOX && s.CTN && m && m[1] * m[2] === r[4]) s.BOX = s.CTN / m[1];
    }
    // Items missing there may still have a size next to the stock list.
    for (const r of Object.values(await wb.readSheet('CBM', [9, 10, 33]))) {
      const item = norm(r[9]), u = norm(r[10]);
      if (item && u && pos(r[33])) { const s = size[item] = size[item] || {}; if (!s[u]) s[u] = r[33]; }
    }
    const carton = (size[norm(cfg.cartonItem)] || {}).CTN;
    if (!carton) throw new Error('The carton size of ' + cfg.cartonItem + ' was not found in the CBM Barang tab.');

    const grid = await wb.readSheet('In-Out Weekly', [2, 6, 8, 10, 16, 18, 20, 24]);
    const out = [];
    for (const n of Object.keys(grid).map(Number).sort((a, b) => a - b)) {
      for (const [dir, D, ITEM, QTY, UNIT] of [['in', 2, 6, 8, 10], ['out', 24, 16, 18, 20]]) {
        const r = grid[n], item = String(r[ITEM] == null ? '' : r[ITEM]).trim(), qty = r[QTY];
        if (n === 1 || !item || typeof qty !== 'number') continue;
        const parsed = typeof r[D] === 'number' ? new Date(Math.floor(r[D] - 25569) * 86400000) : window.wrhFmt.parseDate(String(r[D] || ''));
        if (!parsed) continue;
        // Weeks run Saturday to Friday, as in the sheet.
        const week = new Date(parsed.getTime() - ((parsed.getUTCDay() + 1) % 7) * 86400000);
        const unit = norm(r[UNIT]), per = (size[norm(item)] || {})[unit] || null;
        out.push({
          dir, item, qty, unit, date: parsed.toISOString().slice(0, 10), week: week.toISOString().slice(0, 10),
          m3: per == null ? null : per * qty, carton,
          // One kg or one pack cannot fill 20 litres: the sheet has a carton's size on a single piece.
          odd: per != null && per > 0.02 && ['KG', 'PACK', 'PCS'].includes(unit),
        });
      }
    }
    if (!out.length) throw new Error('No goods in or out were found in the In-Out Weekly tab.');
    return {rows: out};
  },
});

// ---------- Section 6: Weekly Report (Google Slides, read as a PowerPoint file) ----------
// The graphs in the slides are pictures, so they are shown as they are. Slides without a graph give their table.
dash.loader('weekly', {
  description: 'Takes the graph (or the table) of the slides listed in weeklySlides, plus the period of each week.',
  fn: async ({bytes}) => {
    const F = window.wrhFile, cfg = window.WRH_CONFIG;
    if (!F.isZip(bytes)) throw new Error('The Weekly Report link must give the slides as Microsoft PowerPoint (.pptx).');
    const zip = F.openZip(bytes);
    const relsOf = async (file) => {
      const out = {};
      for (const m of ((await zip.read(file)) || '').matchAll(/<Relationship\b[^>]*>/g)) {
        const at = (n) => (m[0].match(new RegExp('\\b' + n + '="([^"]+)"')) || [])[1];
        out[at('Id')] = at('Target').replace(/^(\.\.\/|\/ppt\/)/, '');
      }
      return out;
    };
    const order = ((await zip.read('ppt/presentation.xml')) || '').match(/<p:sldId\b[^>]*>/g) || [];
    const deck = await relsOf('ppt/_rels/presentation.xml.rels');
    if (!order.length) throw new Error('No slides were found in the Weekly Report.');
    const texts = (xml) => [...xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)]
      .map((p) => F.unxml([...p[1].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join('')).replace(/\s+/g, ' ').trim())
      .filter((t) => t && t !== '‹#›');
    const open = async (n) => {
      const file = order[n - 1] && deck[(order[n - 1].match(/\br:id="([^"]+)"/) || [])[1]];
      if (!file) return null;
      return {xml: await zip.read('ppt/' + file), rels: await relsOf('ppt/' + file.replace('slides/', 'slides/_rels/') + '.rels')};
    };

    const wanted = Object.keys(cfg.weeklySlides).map(Number);
    const slides = await Promise.all(order.map((_, i) => open(i + 1)));
    // The side photo and the logo are on many slides; a graph is on one only.
    const pics = slides.map((s) => [...s.xml.matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)].map((m) => s.rels[(m[0].match(/r:embed="([^"]+)"/) || [])[1]]).filter(Boolean));
    const uses = {};
    pics.forEach((p) => new Set(p).forEach((f) => { uses[f] = (uses[f] || 0) + 1; }));

    const all = slides.flatMap((s) => texts(s.xml));
    const cover = texts(slides[0].xml);
    const out = [{
      key: 'info', kind: 'info', week: cover.find((t) => /week/i.test(t)) || cover[cover.length - 1] || '',
      periods: [...new Set(all.map((t) => /^>?\s*(Week-\d+)\s*\((.+)\)$/i.exec(t)).filter(Boolean).map((m) => m[1] + ': ' + m[2].replace(/\s*-\s*/, ' - ')))],
    }];
    for (const n of wanted) {
      const s = slides[n - 1];
      if (!s) { out.push({key: 'slide ' + n, kind: 'slide', slide: n, title: 'Slide ' + n, target: [], images: [], stats: [], notes: []}); continue; }
      const own = texts(s.xml.replace(/<a:tbl>[\s\S]*?<\/a:tbl>/g, ''));
      const images = [];
      for (const f of pics[n - 1].filter((p) => uses[p] === 1)) {
        const b = await zip.readBytes('ppt/' + f);
        const type = {png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif'}[f.split('.').pop().toLowerCase()];
        if (!b || !type) continue;
        let bin = '';
        for (let i = 0; i < b.length; i += 8192) bin += String.fromCharCode(...b.subarray(i, i + 8192));
        images.push('data:image/' + type + ';base64,' + btoa(bin));
      }
      // Table: one value per column, except the last two columns, which are a list of names and values.
      const rows = [...s.xml.matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].map((r) => [...r[0].matchAll(/<a:tc\b[^>]*?(?:\/>|>[\s\S]*?<\/a:tc>)/g)].map((c) => texts(c[0]).join(' ')));
      const stats = [], notes = [];
      if (rows.length > 1 && rows[0].length > 2) {
        const last = rows[0].length - 1, body = rows.slice(1);
        for (let c = 0; c < last - 1; c++) stats.push({label: rows[0][c], value: (body.find((r) => r[c]) || [])[c] || '—'});
        for (const r of body) {
          if (r[last - 1] && r[last]) stats.push({label: r[last - 1], value: r[last]});
          else if (r[last - 1]) notes.push(r[last - 1]);
        }
      }
      const target = own.find((t) => /^target\s*:/i.test(t));
      out.push({
        key: 'slide ' + n, kind: 'slide', slide: n, title: own.find((t) => t !== target) || 'Slide ' + n,
        target: target ? target.replace(/^target\s*:\s*/i, '').split(' ') : [], images, stats, notes,
      });
    }
    if (!out.some((r) => r.kind === 'slide' && (r.images.length || r.stats.length))) throw new Error('No graphs were found in the Weekly Report slides.');
    return {rows: out};
  },
});
