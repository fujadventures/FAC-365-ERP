import { DEPT_NAMES } from './names';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  LATE_AFTER, openAt, str, num, live, day, is, isDate, daysBetween, money, pctLabel, sumBy, upcoming, ageDays, sortDecisions, REVIEW, APPROVE,
} from './core';
import { approvedMoney } from './budget';
import { enrich, monthly } from './period';

export function buildFinance(read: Reader, ctx: DeptCtx): DeptData {
  const { today, fiscalYear } = ctx;
  const { lines: budgets, approved: allocated, spent, committed, available } = approvedMoney(read, ctx, 'all');
  const lpos = read('lpos', ['id', 'lpoNo', 'desc', 'supplier', 'amount', 'dept', 'date', 'status', 'managerApproval', 'paymentStatus', 'deliveryDate', 'isDeleted'])
    .filter(live).filter(p => !is(p.status, /cancel|reject|void/i));
  const { cash, banks, unlinked } = ctx.cash ?? { cash: null, banks: 0, unlinked: 0 };
  const inv = read('supplier_invoices', ['id', 'invoiceNo', 'date', 'dueDate', 'totalAmount', 'paidAmount', 'status', 'supplierId']);
  // Owed from the day Finance approves the bill; a draft or a bill still waiting is not a debt yet.
  const unpaid = inv.filter(i => !is(i.status, /^(draft|submitted|rejected|paid|cancel+ed|void)$/i) && num(i.totalAmount) - num(i.paidAmount) > 0);
  const payable = unpaid.reduce((s, i) => s + num(i.totalAmount) - num(i.paidAmount), 0);
  const overdueInv = unpaid.filter(i => isDate(day(i.dueDate)) && day(i.dueDate) < today);
  const prs = read('purchase_requests', ['id', 'item', 'desc', 'estCost', 'dept', 'requester', 'date', 'status', 'priority', 'isDeleted']).filter(live);
  const prWaiting = prs.filter(p => is(p.status, /^(pending|pending manager approval|submitted|under review|manager approved|new)$/i));
  const pays = read('supplier_payments', ['id', 'paymentNo', 'amount', 'status', 'date', 'approvedBy']);
  const payWaiting = pays.filter(p => !str(p.approvedBy) && is(p.status, /^(unallocated|pending|pending allocation|submitted|draft)$/i));
  const lpoWaiting = lpos.filter(p => is(p.managerApproval, /^pending$/i) || is(p.status, /^(pending|submitted)$/i));
  const invWaiting = inv.filter(i => is(i.status, /^(pending|submitted|awaiting approval)$/i));

  // What customers still owe: posted invoices less the receipts allocated to them.
  const received = new Map(sumBy(read('receipt_allocations', ['invoiceId', 'amount']), a => str(a.invoiceId), a => num(a.amount)));
  const names = new Map(read('customers', ['id', 'name']).map(c => [str(c.id), str(c.name)]));
  const owed = read('customer_invoices', ['id', 'invoiceNo', 'customerId', 'dueDate', 'totalAmount', 'status'])
    .filter(i => is(i.status, /^(sent|partial|partially paid|overdue)$/i))
    .map(i => ({ id: str(i.id), no: str(i.invoiceNo), who: names.get(str(i.customerId)) || '—', due: day(i.dueDate), left: num(i.totalAmount) - (received.get(str(i.id)) || 0) }))
    .filter(i => i.left > 0.005).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const owedLate = owed.filter(i => isDate(i.due) && i.due < today);

  const decisions: DeptDecision[] = [
    ...prWaiting.map(p => ({ key: 'pr' + p.id, title: L(`Purchase request · ${str(p.item)}`, `طلب شراء · ${str(p.item)}`), meta: [`AED ${money(num(p.estCost))}`, str(p.dept), str(p.requester)].filter(Boolean).join(' · '), date: day(p.date), late: ageDays(str(p.date), today) > 5, go: '/finance/purchase-requests', action: APPROVE, tone: 'amb' as const })),
    ...lpoWaiting.map(p => ({ key: 'lpo' + p.id, title: L(`Purchase order ${str(p.lpoNo)}`, `أمر شراء ${str(p.lpoNo)}`), meta: [`AED ${money(num(p.amount))}`, str(p.supplier), str(p.dept)].filter(Boolean).join(' · '), date: day(p.date), late: ageDays(str(p.date), today) > LATE_AFTER, go: openAt('/finance/lpos', p.id), action: APPROVE, tone: 'amb' as const })),
    ...invWaiting.map(i => ({ key: 'inv' + i.id, title: L(`Supplier invoice ${str(i.invoiceNo)}`, `فاتورة مورد ${str(i.invoiceNo)}`), meta: [`AED ${money(num(i.totalAmount))}`, day(i.dueDate) ? `due ${day(i.dueDate)}` : ''].filter(Boolean).join(' · '), date: day(i.date), late: isDate(day(i.dueDate)) && day(i.dueDate) < today, go: '/finance/payables', action: REVIEW, tone: 'gry' as const })),
    ...payWaiting.map(p => ({ key: 'pay' + p.id, title: L(`Payment ${str(p.paymentNo)}`, `دفعة ${str(p.paymentNo)}`), meta: `AED ${money(num(p.amount))}`, date: day(p.date), late: ageDays(str(p.date), today) > LATE_AFTER, go: openAt('/finance/payables', p.id), action: APPROVE, tone: 'amb' as const })),
  ];

  const byDept = sumBy(budgets, b => str(b.dept), b => num(b.allocated));
  const spentDept = new Map(sumBy(budgets, b => str(b.dept), b => num(b.spent)));
  const aging = [
    { label: L('Not yet due', 'لم يستحق بعد'), f: (d: number) => d <= 0 },
    { label: L('1–30 days late', 'متأخر 1–30 يومًا'), f: (d: number) => d > 0 && d <= 30 },
    { label: L('31–60 days late', 'متأخر 31–60 يومًا'), f: (d: number) => d > 30 && d <= 60 },
    { label: L('Over 60 days late', 'متأخر أكثر من 60 يومًا'), f: (d: number) => d > 60 },
  ].map(b => { const rows = unpaid.filter(i => b.f(isDate(day(i.dueDate)) ? daysBetween(day(i.dueDate), today) : -1)); const amt = rows.reduce((s, i) => s + num(i.totalAmount) - num(i.paidAmount), 0); return { label: b.label, value: amt, display: money(amt), note: L(`${rows.length} invoices`, `${rows.length} فواتير`) }; })
    .filter(r => r.value > 0);
  const acts = read('finance_activities', ['id', 'date', 'type', 'amount', 'dept', 'description', 'paidBy', 'isDeleted']).filter(live)
    .sort((a, b) => day(b.date).localeCompare(day(a.date)));
  const cal = read('finance_calendar', ['id', 'title', 'date', 'type', 'dept', 'isDeleted', 'status']).filter(live);

  const alertEn: string[] = [], alertAr: string[] = [];
  const over90 = budgets.filter(b => num(b.allocated) > 0 && num(b.spent) / num(b.allocated) > 0.9);
  if (over90.length) { alertEn.push(`${over90.length} budget ${over90.length === 1 ? 'line is' : 'lines are'} over 90% used`); alertAr.push(`${over90.length} بند ميزانية تجاوز 90%`); }
  if (overdueInv.length) { alertEn.push(`${overdueInv.length} supplier ${overdueInv.length === 1 ? 'invoice' : 'invoices'} past due`); alertAr.push(`${overdueInv.length} فاتورة مورد متأخرة`); }

  if (owedLate.length) { alertEn.push(`${owedLate.length} customer ${owedLate.length === 1 ? 'invoice' : 'invoices'} past due`); alertAr.push(`${owedLate.length} فاتورة عميل متأخرة`); }

  return {
    dept: 'finance', today, fiscalYear,
    title: DEPT_NAMES.finance.title,
    subtitle: L(`Budget, purchasing, payables and cash · FY ${fiscalYear}`, `الميزانية والمشتريات والدائنون والنقد · ${fiscalYear}`),
    kpis: enrich(ctx, [
      { key: 'budget', label: L('Approved budget', 'الميزانية المعتمدة'), value: money(allocated), unit: 'AED', meta: L(`${budgets.length} budget lines · FY ${fiscalYear}`, `${budgets.length} بنود · ${fiscalYear}`), color: '#005172' },
      { key: 'commit', label: L('Open commitments', 'الالتزامات المفتوحة'), value: money(committed), unit: 'AED', meta: L('Held on budget lines and open orders', 'محجوز على البنود وأوامر مفتوحة'), color: '#9A6B0F' },
      { key: 'actual', label: L('Actual spending', 'الصرف الفعلي'), value: money(spent), unit: 'AED', meta: L(`${pctLabel(spent, allocated)} of budget used`, `${pctLabel(spent, allocated)} من الميزانية`), color: '#A85622' },
      { key: 'avail', label: L('Available budget', 'الميزانية المتاحة'), value: available < 0 ? `−${money(-available)}` : money(available), unit: 'AED', meta: L('Budget less spending and commitments', 'الميزانية بعد الصرف والالتزامات'), color: '#2F6B3A', tone: available < 0 ? 'red' : undefined },
      { key: 'cash', label: L('Cash position', 'الوضع النقدي'), value: cash === null ? null : cash < 0 ? `−${money(-cash)}` : money(cash), unit: 'AED', meta: unlinked ? L(`${unlinked} bank ${unlinked === 1 ? 'account is' : 'accounts are'} not linked to the ledger`, `${unlinked} حساب بنكي غير مرتبط بدفتر الأستاذ`) : banks ? L(`${banks} bank ${banks === 1 ? 'account' : 'accounts'}, posted entries`, `${banks} حسابات بنكية، القيود المرحّلة`) : L('No bank account recorded', 'لا حساب بنكي مسجل'), color: '#4B471A' },
      { key: 'payable', label: L('Payables due', 'المستحق للموردين'), value: money(payable), unit: 'AED', meta: L(`${unpaid.length} unpaid · ${overdueInv.length} past due`, `${unpaid.length} غير مدفوعة · ${overdueInv.length} متأخرة`), color: '#8E2A22', tone: overdueInv.length ? 'red' : undefined },
      { key: 'pr', label: L('Requests waiting', 'طلبات بالانتظار'), value: prWaiting.length + lpoWaiting.length + invWaiting.length + payWaiting.length, meta: L('Purchases, orders, invoices, payments', 'مشتريات وأوامر وفواتير ودفعات'), color: '#5A5750' },
    ], {
      budget: { go: '/finance/budget', raw: allocated, yearly: true },
      commit: { go: '/finance/lpos', raw: committed, of: { part: committed, whole: allocated, limit: true } },
      actual: { go: '/finance/budget', raw: spent, yearly: true, of: { part: spent, whole: allocated, limit: true } },
      avail: { go: '/finance/budget', better: 'up', raw: available, yearly: true, of: { part: available, whole: allocated } },
      cash: { go: '/finance/banking', better: 'up', raw: cash },
      payable: { go: '/finance/payables', better: 'down', raw: payable },
      pr: { go: '/finance/approvals' },
    }),
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'bars', key: 'by-dept', title: L('Budget by department', 'الميزانية حسب الوحدة'), sub: L('Allocated AED · share used', 'المخصص بالدرهم · نسبة الاستخدام'), empty: L('No budget lines for this fiscal year.', 'لا بنود ميزانية لهذه السنة.'), go: '/finance/budget',
        rows: byDept.slice(0, 6).map(([k, n]) => ({ label: L(k, k), value: n, display: money(n), note: L(`${pctLabel(spentDept.get(k) || 0, n)} used`, `${pctLabel(spentDept.get(k) || 0, n)} مستخدم`), tone: (spentDept.get(k) || 0) > n ? 'red' as const : undefined })) },
      { kind: 'cols', key: 'po-month', title: L('Purchase orders by month', 'أوامر الشراء حسب الشهر'), sub: L('Value issued, AED, last 6 months', 'القيمة الصادرة بالدرهم، آخر 6 أشهر'), empty: L('No purchase orders in the last 6 months.', 'لا أوامر شراء في آخر 6 أشهر.'), legend: [L('AED issued', 'درهم صادر')], go: '/finance/lpos',
        cols: monthly(lpos, ctx, r => day(r.date), undefined, r => num(r.amount)) },
      { kind: 'bars', key: 'aging', title: L('Payables aging', 'أعمار الدائنين'), sub: L('Unpaid supplier invoices by days past due', 'فواتير الموردين غير المدفوعة حسب التأخير'), empty: L('No unpaid supplier invoices.', 'لا فواتير موردين غير مدفوعة.'), go: '/finance/payables', rows: aging },
      { kind: 'list', key: 'owed', title: L('Customers owe us', 'المستحق من العملاء'), sub: L(`AED ${money(owed.reduce((sum, i) => sum + i.left, 0))} unpaid, oldest due first`, `${money(owed.reduce((sum, i) => sum + i.left, 0))} درهم غير محصّل، الأقدم أولًا`), empty: L('Customers owe nothing.', 'لا مبالغ مستحقة على العملاء.'), go: '/finance/receivables',
        items: owed.slice(0, 5).map(i => ({ key: i.id, title: i.who, meta: [i.no, i.due].filter(Boolean).join(' · '), pill: L(`AED ${money(i.left)}`, `${money(i.left)} درهم`), tone: isDate(i.due) && i.due < today ? 'red' as const : 'amb' as const })) },
      { kind: 'table', key: 'activity', title: L('Recent finance activity', 'آخر الحركات المالية'), sub: L('Latest entries in the finance log', 'أحدث القيود في السجل المالي'), empty: L('No finance activity recorded.', 'لا حركات مالية مسجلة.'), go: '/finance/activity',
        head: [L('Date', 'التاريخ'), L('Type', 'النوع'), L('Description', 'الوصف'), L('Unit', 'الوحدة'), L('AED', 'درهم')],
        rows: acts.slice(0, 6).map(a => [day(a.date), str(a.type), str(a.description).slice(0, 70), str(a.dept) || '—', money(num(a.amount))]) },
    ],
    deadlines: upcoming([
      ...unpaid.map(i => ({ date: day(i.dueDate), title: `${str(i.invoiceNo)} · AED ${money(num(i.totalAmount) - num(i.paidAmount))}`, source: L('Supplier invoice due', 'استحقاق فاتورة مورد'), go: openAt('/finance/payables', i.id), due: true })),
      ...owed.map(i => ({ date: i.due, title: `${i.who} · AED ${money(i.left)}`, source: L('Customer payment due', 'موعد دفعة عميل'), go: openAt('/finance/receivables', i.id), due: true })),
      ...cal.map(c => ({ date: day(c.date), title: str(c.title) || str(c.type), source: L(str(c.type) || 'Finance calendar', str(c.type) || 'التقويم المالي') })),
      ...lpos.filter(p => !is(p.status, /closed|completed|delivered/i)).map(p => ({ date: day(p.deliveryDate), title: `${str(p.lpoNo)} · ${str(p.supplier)}`, source: L('Delivery due', 'موعد التسليم'), go: openAt('/finance/lpos', p.id), due: !is(p.paymentStatus, /^paid$/i) })),
    ], today),
    note: null,
  };
}
