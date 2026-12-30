# WRH Dashboard

Static dashboard (GitHub Pages) for the warehouse: SO Breakdown, Space Occupancy and Opname History.
It reads its Google Sheets straight from Google, every 5 minutes and on Refresh.

## Sheets

Set in `config.js`, both shared as **Anyone with the link can view** and read as whole Excel files:

- **Warehouse Dashboard** (`dataUrl`): `SO Breakdown` tab for the SO totals, `CBM` tab for Space Occupancy, `Opname` tab for Opname History.
- **WRH - Dashboard** (`soListUrl`): `Source Transit` tab, for the list of SOs and the per-gudang counts.

To try other links without editing: `index.html?data=<link 1>&list=<link 2>`.

## Files

- `index.html`: layout and styles
- `config.js`: the sheet links
- `dash.js`: loads the sheets and redraws the page
- `loaders.js`: turns the sheets into rows
- `app.js`: counts, lists and cards
