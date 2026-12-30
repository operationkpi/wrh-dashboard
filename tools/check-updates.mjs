// Notes when the data of each section last changed. Run by .github/workflows/last-updated.yml.
// Usage: node tools/check-updates.mjs <last-updated.json>
// Test with local files: DATA_FILE=a.xlsx LIST_FILE=b.xlsx CBM_FILE=c.xlsx SLIDES_FILE=d.pptx node tools/check-updates.mjs out.json
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const out = process.argv[2];
const root = new URL('../', import.meta.url);
const FILES = ['config.js', 'dash.js', 'loaders.js', 'updated.js'];
const src = Object.fromEntries(FILES.map((f) => [f, readFileSync(new URL(f, root), 'utf8')]));
const code = createHash('sha256').update(FILES.map((f) => src[f]).join('\n')).digest('hex').slice(0, 24);

// Run the page's own scripts, so the rows are exactly the ones the page shows.
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.location = {search: '', pathname: '/'};
const run = (f) => vm.runInThisContext(src[f], {filename: f});
run('config.js'); run('dash.js');
const urls = globalThis.dash.urls;
const loaders = {};
globalThis.dash = {loader: (id, def) => { loaders[id] = def; }};
run('loaders.js'); run('updated.js');
const {SECTIONS, fingerprint} = globalThis.wrhUpdated;

const cfg = globalThis.WRH_CONFIG;
const local = {[cfg.dataUrl]: process.env.DATA_FILE, [cfg.soListUrl]: process.env.LIST_FILE, [cfg.cbmUrl]: process.env.CBM_FILE, [cfg.weeklyUrl]: process.env.SLIDES_FILE};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function download(url) {
  if (local[url]) return new Uint8Array(readFileSync(local[url]));
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url, {signal: AbortSignal.timeout(90000)});
      if (!res.ok) throw new Error('Google answered ' + res.status);
      return new Uint8Array(await res.arrayBuffer());
    } catch (e) { if (n === 3) throw e; await sleep(n * 5000); }
  }
}

async function readAll() {
  const files = {}, sets = {};
  const get = (url) => (files[url] = files[url] || download(url));
  for (const id of Object.values(SECTIONS).flat()) {
    try {
      const def = loaders[id];
      const [bytes, extra] = await Promise.all([get(urls[id]), def.also ? get(urls[def.also]) : null]);
      sets[id] = await fingerprint((await def.fn({bytes, extra})).rows);
    } catch (e) { console.error(id + ': ' + e.message); process.exitCode = 1; }
  }
  return sets;
}

const old = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {sets: {}};
const sameCode = old.code === code;
let now = await readAll();
const differs = (id) => old.sets[id] && now[id] && old.sets[id].hash !== now[id];
// Formulas can be half loaded for a moment. Only a difference that is still there on a second read counts.
if (sameCode && Object.keys(now).some(differs)) {
  if (!process.env.DATA_FILE) await sleep(20000);
  now = {...now, ...(await readAll())};
}

const time = new Date().toISOString();
const sets = {...old.sets};
for (const [id, hash] of Object.entries(now)) {
  const prev = old.sets[id];
  if (!prev) sets[id] = {hash, since: time, changed: false};
  else if (prev.hash === hash) continue;
  // After an edit to the scripts the same data can give another fingerprint, so keep the old time.
  else sets[id] = sameCode ? {hash, since: time, changed: true} : {...prev, hash};
  console.log(id + ': ' + (!prev ? 'started watching' : sameCode ? 'changed' : 'scripts changed, time kept'));
}
const text = JSON.stringify({code, sets}, null, 2) + '\n';
if (!existsSync(out) || readFileSync(out, 'utf8') !== text) writeFileSync(out, text);
else console.log('No change');
