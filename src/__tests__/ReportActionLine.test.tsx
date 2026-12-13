import React, { useState } from 'react';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import {
  FinanceReportScope,
  financeReport,
  useFinanceExtraReport,
} from '@/components/reports/FinanceReportDownloads';
import PageActionBar from '@/components/ui/PageActionBar';
import ViewExport from '@/components/ui/ViewExport';

function SecondaryRegister() {
  /* A builder written inline, exactly like the call sites: it changes identity
     on every render, which must not make the page re-register forever. */
  const [n, setN] = useState(0);
  useFinanceExtraReport('Register', () => financeReport('Register', [{ a: 1 }], [['A', 'a']]));
  return <button type="button" onClick={() => setN(v => v + 1)}>{n}</button>;
}

function Probe({ renders }: { renders: { n: number } }) {
  renders.n += 1;
  return <SecondaryRegister />;
}

describe('action-line report downloads', () => {
  afterEach(cleanup);

  it('puts the page report and a secondary register on one line without looping', () => {
    const renders = { n: 0 };
    render(
      <FinanceReportScope fallback={() => financeReport('Page', [{ a: 1 }], [['A', 'a']])}>
        <PageActionBar title="Ledger">
          <Probe renders={renders} />
        </PageActionBar>
      </FinanceReportScope>
    );
    expect(screen.getByRole('button', { name: /^Download Excel$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Register Excel$/i })).toBeInTheDocument();
    expect(document.querySelectorAll('[data-report-downloads]')).toHaveLength(4);
    /* A registration loop would keep the subtree rendering long after mount. */
    expect(renders.n).toBeLessThan(6);
  });
});

describe('ViewExport on a late-loading screen', () => {
  afterEach(cleanup);

  it('appears when rows arrive after the header has painted', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    render(<ViewExport title="Audit" getRoot={() => root} />);
    expect(screen.queryByRole('button', { name: /^Excel$/i })).not.toBeInTheDocument();

    root.innerHTML = '<table><thead><tr><th>When</th><th>Action</th></tr></thead><tbody><tr><td>today</td><td>Saved</td></tr></tbody></table>';
    await waitFor(() => expect(screen.getByRole('button', { name: /^Excel$/i })).toBeInTheDocument());
    root.remove();
  });
});
