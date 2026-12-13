import React from 'react';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup,within} from '@testing-library/react';
import Picker,{type RequestBudgetChoice} from '@/components/modules/RequestBudgetChoice';
import Workflow from '@/components/modules/FinanceRequestWorkflow';
import {lpoToRecord,recordToLPO} from '@/lib/lpo-store';
import {apiJson} from '@/lib/api-client';
import {useERP} from '@/context/ERPContext';
import {createMockERPContext,mockSuperAdminUser} from './mocks/ERPContextMock';
vi.mock('@/lib/api-client',()=>({apiJson:vi.fn(),apiFetch:vi.fn()}));
vi.mock('@/context/ERPContext',()=>({useERP:vi.fn()}));
const active={id:'B1',dept:'Finance',fiscalYear:'2026',allocated:1000,spent:100,remaining:700,status:'Active',notes:'Office operations',data:JSON.stringify({fiscalMonth:11,pendingAmount:200})};
beforeEach(()=>{
 const map=new Map<string,string>();const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k),clear:()=>map.clear()};
 Object.defineProperty(window,'localStorage',{value:storage,configurable:true});vi.stubGlobal('localStorage',storage);
 vi.mocked(useERP).mockReturnValue(createMockERPContext({currentUser:mockSuperAdminUser}));
 vi.mocked(apiJson).mockReset();vi.mocked(apiJson).mockImplementation((async(url: string,options?: RequestInit)=>{
   if(url.includes('/workflow'))return options?.method==='POST'?{...JSON.parse(String(options.body)).data,_version:1}:[];
   return [active,{...active,id:'B2',status:'Frozen'}];
 }) as any);
});
afterEach(cleanup);
it('reads budgets and saves only reference metadata, with an informational insufficient-funds warning',async()=>{
 const save=vi.fn();render(<Picker amount={800} department="Finance" userName="Test Finance" onSave={save}/>);
 fireEvent.change(await screen.findByLabelText('Budget year'),{target:{value:'2026'}});
 const list=screen.getByLabelText('Budget line');expect(within(list).queryByText(/B2/)).toBeNull();
 fireEvent.change(list,{target:{value:'B1'}});
 expect(screen.getByText(/request exceeds/)).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Save Budget Selection'}));
 expect(save).toHaveBeenCalledWith(expect.objectContaining({budgetId:'B1',availableAtSelection:700,selectedBy:'Test Finance'}));
 expect(apiJson).toHaveBeenCalledTimes(1);
 expect(apiJson).toHaveBeenCalledWith('/api/data?table=finance_budgets');
});
it('keeps failed loading distinct from no active budgets and offers retry',async()=>{
 vi.mocked(apiJson).mockRejectedValueOnce(new Error('Denied'));
 render(<Picker amount={100} department="Finance" userName="Finance" onSave={vi.fn()}/>);
 expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 expect(await screen.findByLabelText('Budget line')).toBeInTheDocument();
});
it('retains the choice through the existing forward-to-manager action without touching budgets',async()=>{
 localStorage.setItem('finwf_dashboard','finance');
 localStorage.setItem('fin_wf_reqs_v2',JSON.stringify([{id:'R1',title:'Test purchase',type:'lpo',status:'Under Finance Review',dept:'Finance',date:'2026-11-07',estimatedAmount:100,priority:'Medium',submittedBy:'employee',submittedName:'Employee',assignedToName:'Finance',assignedTo:'finance',managerApproval:'Pending',history:[],comments:[],attachments:[],lastUpdated:'2026-11-07'}]));
 render(<Workflow/>);fireEvent.click(screen.getByRole('button',{name:'View'}));
 fireEvent.change(await screen.findByLabelText('Budget year'),{target:{value:'2026'}});
 fireEvent.change(screen.getByLabelText('Budget line'),{target:{value:'B1'}});
 fireEvent.click(screen.getByRole('button',{name:'Save Budget Selection'}));
 let saved=JSON.parse(localStorage.getItem('fin_wf_reqs_v2')!)[0];
 expect(saved.status).toBe('Under Finance Review');expect(saved.budgetChoice.budgetId).toBe('B1');
 fireEvent.click(screen.getByRole('button',{name:'Forward to Manager'}));
 saved=JSON.parse(localStorage.getItem('fin_wf_reqs_v2')!)[0];
 expect(saved.status).toBe('Pending Manager Approval');expect(saved.budgetChoice.budgetId).toBe('B1');
 expect(vi.mocked(apiJson).mock.calls.filter(([url,options])=>String(url).includes('finance_budgets')&&options?.method==='POST')).toHaveLength(0);
});
it('carries the saved reference through LPO conversion without changing approvals',()=>{
 const budgetChoice:RequestBudgetChoice={budgetId:'B1',department:'Finance',fiscalYear:2026,description:'Office',availableAtSelection:700,selectedAt:'2026-11-07',selectedBy:'Finance'};
 const base={id:'L1',supplier:'Test supplier',amount:100,status:'Generated',date:'2026-11-07',dept:'Finance',managerApproval:'Approved',financeApproval:'Approved',paymentStatus:'Pending',budgetChoice} as any;
 const doc=lpoToRecord(base);expect(doc.budgetChoice).toEqual(budgetChoice);
 const result=recordToLPO(doc,base);expect(result.budgetChoice).toEqual(budgetChoice);expect(result.managerApproval).toBe('Approved');expect(result.paymentStatus).toBe('Pending');
});
