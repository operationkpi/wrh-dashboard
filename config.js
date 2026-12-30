// Google Sheets the page reads, shared as "Anyone with the link can view".
// dataUrl:   "Warehouse Dashboard" sheet as Excel: SO Breakdown tab (SO totals), CBM tab (space occupancy)
//            Opname tab (stock count history) and Nilai Persediaan tab (inventory value per date).
// soListUrl: old "WRH - Dashboard" sheet as Excel. Only its Source Transit tab is used, for the list of SOs
//            behind each total and the per-gudang counts, because the new sheet holds totals only.
window.WRH_CONFIG = {
  dataUrl: 'https://docs.google.com/spreadsheets/d/1tZu5Bk-bjXvagP5_LMuNfBsZNT9kGt67Km6OLFvbxdI/export?format=xlsx',
  soListUrl: 'https://docs.google.com/spreadsheets/d/1K0LeyGgUqvx9g0XjuB6IZldNvgo2gUrzOPhykOY5AQ8/export?format=xlsx',
};
