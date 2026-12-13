import React from 'react';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import NativeTableExports from '@/components/ui/NativeTableExports';
import {downloadReportTable} from '@/lib/report-export';
import {readTableReport} from '@/components/ui/ViewExport';
vi.mock('@/lib/report-export',()=>({downloadReportTable:vi.fn(async()=>{})}));
afterEach(()=>{cleanup();vi.clearAllMocks()});
it('exports each legacy table from its own visible rows, excluding action columns',async()=>{
 render(<main id="content"><div><table aria-label="Orders"><thead><tr><th>Reference</th><th>Amount</th><th>Actions</th></tr></thead><tbody><tr><td>PO-1</td><td>125</td><td>Edit</td></tr><tr hidden><td>PRIVATE-HIDDEN</td><td>999</td><td>Edit</td></tr></tbody></table><table aria-label="Invoices"><thead><tr><th>Invoice</th></tr></thead><tbody><tr><td>INV-2</td></tr></tbody></table></div><NativeTableExports scope="finance"/></main>);
 fireEvent.click(await screen.findByTitle('Download visible Orders rows as Excel'));
 await waitFor(()=>expect(downloadReportTable).toHaveBeenCalledWith({title:'Orders',headers:['Reference','Amount'],rows:[['PO-1','125']]},'xlsx','ERP'));
 fireEvent.click(screen.getByTitle('Download visible Invoices rows as PDF'));
 await waitFor(()=>expect(downloadReportTable).toHaveBeenCalledWith({title:'Invoices',headers:['Invoice'],rows:[['INV-2']]},'pdf','ERP'));
});
it('does not add another export pair to a shared register, form or explicit custom table',async()=>{
 render(<main id="content"><div data-erp-register><table><thead><tr><th>Name</th></tr></thead></table></div><form><table><thead><tr><th>Name</th></tr></thead></table></form><table data-table-design="custom"><thead><tr><th>Day</th></tr></thead></table><NativeTableExports scope="hr"/></main>);
 await new Promise(resolve=>setTimeout(resolve,30));expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
it('reads current editable values rather than exporting blank cells',()=>{
 const {container}=render(<table><thead><tr><th>Amount</th><th>Action</th></tr></thead><tbody><tr><td><input defaultValue="180"/></td><td>Edit</td></tr></tbody></table>);
 expect(readTableReport(container.querySelector('table'),'Draft')).toEqual({title:'Draft',headers:['Amount'],rows:[['180']]});
});
