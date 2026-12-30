// Google Sheets the page reads, shared as "Anyone with the link can view".
// dataUrl:   "Warehouse Dashboard" sheet as Excel: SO Breakdown tab (SO totals), CBM tab (space occupancy)
//            Opname tab (stock count history), Nilai Persediaan tab (inventory value per date)
//            and In-Out Weekly tab (goods received and sent).
// soListUrl: old "WRH - Dashboard" sheet as Excel. Only its Source Transit tab is used, for the list of SOs
//            behind each total and the per-gudang counts, because the new sheet holds totals only.
// cbmUrl:    "CBM Project Warehouse" sheet as Excel. Its CBM Barang tab gives the m³ of each item per unit.
// cartonItem: In and Out are also shown as cartons of this item, so different goods can be compared.
window.WRH_CONFIG = {
  dataUrl: 'https://docs.google.com/spreadsheets/d/1tZu5Bk-bjXvagP5_LMuNfBsZNT9kGt67Km6OLFvbxdI/export?format=xlsx',
  soListUrl: 'https://docs.google.com/spreadsheets/d/1K0LeyGgUqvx9g0XjuB6IZldNvgo2gUrzOPhykOY5AQ8/export?format=xlsx',
  cbmUrl: 'https://docs.google.com/spreadsheets/d/1xpEtz2wnKa11lAnPKLr6P_NjrqD1ZGy_XD56WXsiVbE/export?format=xlsx',
  cartonItem: 'KANZLER BEEF WIENER 20 x 360 GR',
  cartonName: 'Kanzler sosis',
};
