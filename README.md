# WRH Dashboard

Static dashboard (GitHub Pages) for the warehouse: SO Breakdown, Space Occupancy, Opname History, Nilai Persediaan and In-Out Weekly.
It reads its Google Sheets straight from Google, every 5 minutes and on Refresh.

## Sheets

Set in `config.js`, all shared as **Anyone with the link can view** and read as whole Excel files:

- **Warehouse Dashboard** (`dataUrl`): `SO Breakdown` tab for the SO totals, `CBM` tab for Space Occupancy, `Opname` tab for Opname History, `Nilai Persediaan` tab for the inventory value per date, `In-Out Weekly` tab for goods in and out.
- **CBM Project Warehouse** (`cbmUrl`): `CBM Barang` tab, for the m³ per unit used by In-Out Weekly. `cartonItem` in `config.js` is the item whose carton size converts m³ to CTN.
- **WRH - Dashboard** (`soListUrl`): `Source Transit` tab, for the list of SOs and the per-gudang counts.

To try other links without editing: `index.html?data=<link 1>&list=<link 2>&cbm=<link 3>`.

## Files

- `index.html`: layout and styles
- `config.js`: the sheet links
- `dash.js`: loads the sheets and redraws the page
- `loaders.js`: turns the sheets into rows
- `app.js`: counts, lists and cards
- `updated.js`: the "Last updated" time of each section
- `tools/check-updates.mjs`: run by the "Last updated" workflow (`.github/workflows/last-updated.yml`) every 15 minutes. Saves the time when a section's data changed to `last-updated.json` on the `last-updated` branch.

When you change any `.js` file, also change the `?v=` number on the script tags in `index.html`. Browsers keep old files for about 10 minutes, and a new page with old scripts shows empty sections.
