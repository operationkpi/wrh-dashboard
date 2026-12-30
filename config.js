// Google Sheets the page reads, shared as "Anyone with the link can view".
// dataUrl:   "Warehouse Dashboard" sheet as Excel: SO Breakdown tab (SO totals), CBM tab (space occupancy)
//            Opname tab (stock count history), Nilai Persediaan tab (inventory value per date)
//            and In-Out Weekly tab (goods received and sent).
// soListUrl: old "WRH - Dashboard" sheet as Excel. Only its Source Transit tab is used, for the list of SOs
//            behind each total and the per-gudang counts, because the new sheet holds totals only.
// cbmUrl:    "CBM Project Warehouse" sheet as Excel. Its CBM Barang tab gives the m³ of each item per unit.
// weeklyUrl: "Warehouse Performance Dashboard" Google Slides as PowerPoint, remade every week.
// weeklySlides: the slides whose graph is shown, by slide number, each with a line that says what it shows.
// cartonItem: In and Out are also shown as cartons of this item, so different goods can be compared.
// updatesUrl: when the data of each section last changed, saved by the "Last updated" GitHub workflow.
window.WRH_CONFIG = {
  dataUrl: 'https://docs.google.com/spreadsheets/d/1tZu5Bk-bjXvagP5_LMuNfBsZNT9kGt67Km6OLFvbxdI/export?format=xlsx',
  soListUrl: 'https://docs.google.com/spreadsheets/d/1K0LeyGgUqvx9g0XjuB6IZldNvgo2gUrzOPhykOY5AQ8/export?format=xlsx',
  cbmUrl: 'https://docs.google.com/spreadsheets/d/1xpEtz2wnKa11lAnPKLr6P_NjrqD1ZGy_XD56WXsiVbE/export?format=xlsx',
  weeklyUrl: 'https://docs.google.com/presentation/d/1zpf5o3Z7JmhdFZf2MqEL8HW8S-YRIVspKutR45IjZWE/export/pptx',
  weeklySlides: {
    4: 'SO and DO totals, last 4 weeks',
    5: 'Why SOs were closed, last 4 weeks',
    6: 'Lead time: share of SOs processed on H+0, H+1 and later',
    7: 'Share of SOs processed within target, per category',
    9: 'SO and DO totals, month to date',
    10: 'Lead time: share of SOs processed on H+0, H+1 and later, month to date',
    11: 'Share of SOs processed within target, per category, month to date',
  },
  updatesUrl: 'https://raw.githubusercontent.com/operationkpi/wrh-dashboard/last-updated/last-updated.json',
  cartonItem: 'KANZLER BEEF WIENER 20 x 360 GR',
  cartonName: 'Kanzler sosis',
};
