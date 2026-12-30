// "Last updated" per section: when the data itself last changed, not when the page last read it.
// tools/check-updates.mjs runs on GitHub every 15 minutes, compares a fingerprint of each dataset with
// the previous one, and saves the time of each change to last-updated.json (updatesUrl in config.js).
// Until that file has caught up with a newer change, the page uses the time this browser first saw it.
window.wrhUpdated = (function () {
  const SECTIONS = {so: ['so_summary', 'so_waiting'], space: ['space'], opname: ['opname'], inventory: ['inventory'], inout: ['inout'], weekly: ['weekly']};

  // Row order and sheet row numbers are left out, so sorting a sheet does not count as a change.
  async function fingerprint(rows) {
    const text = rows.map((r) => JSON.stringify({...r, key: undefined})).sort().join('\n');
    const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(sum)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Picks the entry {hash, since, changed} to show for data with this fingerprint.
  // changed: false means the data has stayed the same since we started watching it.
  function pick(hash, logged, seen, now) {
    if (logged && logged.hash === hash) return logged;
    if (seen && seen.hash === hash) return seen;
    return {hash, since: now, changed: !!(logged || seen)};
  }

  return {SECTIONS, fingerprint, pick};
})();

if (typeof document !== 'undefined') (function () {
  const U = window.wrhUpdated;
  const STORE = 'wrh-last-updated';
  const IDS = Object.values(U.SECTIONS).flat();
  const done = {}; // dataset -> the rows its entry was worked out from
  const entry = {};
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { /* storage is off: the saved file still works */ }

  async function readLog() {
    try {
      const res = await fetch(window.WRH_CONFIG.updatesUrl + '?_t=' + Date.now(), {cache: 'no-store'});
      return res.ok ? (await res.json()).sets || {} : {};
    } catch (e) { return {}; }
  }
  let log = null, logAt = 0;
  function currentLog() {
    if (!log || Date.now() - logAt > 60000) { log = readLog(); logAt = Date.now(); }
    return log;
  }

  async function work(id, d) {
    const [logged, hash] = await Promise.all([currentLog(), U.fingerprint(d.data)]);
    if (done[id] !== d.data) return; // newer rows arrived meanwhile
    entry[id] = seen[id] = U.pick(hash, logged[id], seen[id], d.at.toISOString());
    try { localStorage.setItem(STORE, JSON.stringify(seen)); } catch (e) { /* storage is off */ }
    dash.draw('updated');
  }
  dash.onData(() => {
    for (const id of IDS) {
      const d = dash.data(id);
      if (d.status !== 'ok' || done[id] === d.data) continue;
      done[id] = d.data;
      work(id, d).catch((e) => console.error('last updated ' + id, e));
    }
  });

  function when(iso) {
    const t = new Date(iso), now = new Date();
    const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const ago = Math.round((day(now) - day(t)) / 86400000);
    return (ago === 0 ? 'today' : ago === 1 ? 'yesterday' : window.wrhFmt.day(new Date(day(t)))) + ', ' + window.wrhFmt.hm(t);
  }
  dash.draw('updated', (el) => {
    const ids = U.SECTIONS[el.dataset.sec];
    const got = ids.map((id) => entry[id]);
    if (got.some((e) => !e)) {
      el.textContent = ids.some((id) => ['error', 'missing'].includes(dash.data(id).status)) ? 'Last updated: not known' : 'Last updated: checking…';
      return;
    }
    const changed = got.filter((e) => e.changed);
    const last = (changed.length ? changed : got).reduce((a, b) => (a.since > b.since ? a : b));
    el.textContent = (last.changed ? 'Last updated ' : 'No change since ') + when(last.since);
    el.title = last.changed ? 'When the data in the sheet last changed' : 'The data has not changed since the dashboard started watching it';
  });
})();
