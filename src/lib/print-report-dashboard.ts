/** Adds a dashboard to sanitized register printouts, using only the printed rows. */
export function withPrintReportDashboard(html: string, title: string): string {
  const template = document.createElement('template');
  template.innerHTML = html;

  let count = 0;
  let hasRegister = false;
  const statusCounts = new Map<string, number>();

  for (const table of template.content.querySelectorAll('table')) {
    const header = table.tHead?.rows[0] ?? table.rows[0];
    if (!header || header.cells.length < 2 ||
      !Array.from(header.cells).every(cell => cell.tagName === 'TH')) continue;

    hasRegister = true;
    const statusIndex = Array.from(header.cells).findIndex(cell => /^(status|الحالة)$/i.test(cell.textContent.trim()));
    for (const body of table.tBodies) {
      for (const row of body.rows) {
        if (row === header || row.cells.length !== header.cells.length ||
          Array.from(row.cells).some(cell => cell.tagName !== 'TD')) continue;
        count++;
        const status = row.cells[statusIndex]?.textContent.trim();
        if (status) statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);
      }
    }
  }
  if (!hasRegister) return html;

  const arabic = /[\u0600-\u06ff]/.test(title);
  const dashboard = document.createElement('section');
  dashboard.setAttribute('style', 'margin:14px 0;padding:12px;border:1px solid #dad7cb;border-radius:6px;break-inside:avoid');
  dashboard.dir = arabic ? 'rtl' : 'ltr';
  const heading = document.createElement('h2');
  heading.setAttribute('style', 'font-size:16px;color:#005172;margin:0 0 8px');
  heading.textContent = arabic ? 'ملخص التقرير' : 'Report Dashboard';
  dashboard.append(heading);

  const metrics = document.createElement('div');
  metrics.setAttribute('style', 'display:flex;gap:8px;flex-wrap:wrap');
  dashboard.append(metrics);
  const addMetric = (label: string, value: number) => {
    const tile = document.createElement('div');
    tile.setAttribute('style', 'border:1px solid #e5e4e0;border-radius:4px;padding:6px 10px;min-width:105px;font-size:12px');
    tile.append(label, document.createElement('br'));
    const total = document.createElement('strong');
    total.textContent = value.toLocaleString('en-AE');
    tile.append(total);
    metrics.append(tile);
  };

  addMetric(arabic ? 'السجلات المصدرة' : 'Exported records', count);
  if (statusCounts.size > 1) {
    const statuses = [...statusCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    statuses.slice(0, 4).forEach(([status, total]) => addMetric(status, total));
    if (statuses.length > 4) {
      addMetric(arabic ? 'حالات أخرى' : 'Other statuses', statuses.slice(4).reduce((sum, [, total]) => sum + total, 0));
    }
  }
  return dashboard.outerHTML + html;
}
