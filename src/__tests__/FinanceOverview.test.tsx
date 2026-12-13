import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import FinanceOverview from '@/components/modules/FinanceOverview';
import { FinanceReportScope } from '@/components/reports/FinanceReportDownloads';
import { downloadReportTable } from '@/lib/report-export';
import type { FinanceBudget } from '@/types';

vi.mock('@/lib/report-export', () => ({ downloadReportTable: vi.fn().mockResolvedValue(undefined) }));
afterEach(cleanup);

it('downloads the department totals shown for the selected fiscal year in both formats', async () => {
  const budgets = [
    { department: 'HR', totalAllocated: 100, usedAmount: 20, pendingAmount: 10, remainingAmount: 70 },
    { department: 'HR', totalAllocated: 200, usedAmount: 50, pendingAmount: 20, remainingAmount: 130 },
  ] as FinanceBudget[];
  render(<FinanceReportScope fallback={() => null}>
    <FinanceOverview year={2026} years={[2026]} setYear={() => {}} budgets={budgets}
      canViewFinance={false} pending={0} readyToOrder={0} today="2026-11-06"
      links={{ budget: '/budget', approvals: '/approvals', ordering: '/ordering', payables: '/payables', receivables: '/receivables', close: '/close' }} />
  </FinanceReportScope>);
  const table = screen.getByRole('table', { name: 'Department budgets for 2026' });
  expect(within(table).getByRole('rowheader', { name: 'HR' })).toBeInTheDocument();
  expect(within(table).getAllByText('AED 200')).toHaveLength(2);
  for (const [label, format] of [['Excel', 'xlsx'], ['PDF', 'pdf']]) {
    const button = screen.getByRole('button', { name: 'Download ' + label });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(downloadReportTable).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Department Budgets - 2026', rows: [['HR', 300, 70, 30, 200], ['Total', 300, 70, 30, 200]] }),
      format, 'Finance',
    ));
  }
});
