import React from 'react';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {createMockERPContext,mockSuperAdminUser} from './mocks/ERPContextMock';
import Finance from '@/components/modules/Finance';
import Receivables from '@/components/modules/ReceivablesCenter';
import Payables from '@/components/modules/PayablesCenter';
import Banking from '@/components/modules/BankingCenter';
import Assets from '@/components/modules/FixedAssetsCenter';
import Statements from '@/components/modules/FinancialStatements';
import Accounting from '@/components/modules/Accounting';
import Procurement from '@/components/modules/Procurement';
import Requests from '@/components/modules/FinanceRequestWorkflow';
import LPO from '@/components/modules/LPOSystem';
import Calendar from '@/components/ui/CalendarView';
const state=vi.hoisted(()=>({view:'dashboard'}));
vi.mock('@/context/ERPContext',()=>({useERP:vi.fn()}));
import {useERP} from '@/context/ERPContext';
vi.mock('@/lib/use-module-view',()=>({useModuleView:()=>[state.view,vi.fn(),(v:string)=>'/finance/'+v]}));
vi.mock('@/lib/api-client',()=>({
 apiJson:vi.fn(async(url:string,opts?:RequestInit)=>{
   if(opts?.method && opts.method!=='GET')throw Error('Writes disabled in form audit');
   if(url === '/api/finance/petty-cash')return {entries:[],openingBalance:0,balance:0};
   if(url.includes('trial-balance'))return {rows:[]};
   if(url.includes('aging'))return {aging:[]};
   if(url.includes('workflow')||url.includes('notifications'))return {items:[],unread:0};
   return [];
 }),
 apiFetch:vi.fn(async()=>new Response(JSON.stringify([]),{status:200}))
}));
beforeEach(()=>{
 const map=new Map<string,string>();const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k),clear:()=>map.clear()};
 Object.defineProperty(window,'localStorage',{value:storage,configurable:true});
 vi.stubGlobal('localStorage',storage);
 vi.mocked(useERP).mockReturnValue(createMockERPContext({currentUser:mockSuperAdminUser}));
 state.view='dashboard';
});
afterEach(cleanup);
const cases:[string,React.ComponentType<any>,string|null,RegExp,string?][]=[
 ['budget',Finance,null,/Create Budget/,'budget'],
 ['purchase',Finance,null,/New Purchase Request/,'purchases'],
 ['petty topup',Finance,null,/Replenish Petty Cash/,'pettycash'],
 ['petty expense',Finance,null,/Record Expense/,'pettycash'],
 ['customer',Receivables,'Customers',/New Customer/],
 ['sales invoice',Receivables,null,/New Customer Invoice/],
 ['receipt',Receivables,'Receipts',/Record Customer Receipt/],
 ['supplier',Payables,'Suppliers',/New Supplier/],
 ['supplier invoice',Payables,null,/New Supplier Bill/],
 ['payment',Payables,'Payments',/Record Supplier Payment/],
 ['bank account',Banking,null,/Add Bank Account/],
 ['statement import',Banking,'Statements',/Import Statement/],
 ['asset',Assets,null,/New Asset/],
 ['depreciation',Assets,'Depreciation',/Calculate Depreciation/],
 ['asset request',Assets,'Approvals',/New Asset Request/],
 ['asset disposal',Assets,'Disposal',/Dispose Asset/],
 ['period',Statements,'Period Close',/New Period/],
 ['exchange rate',Statements,'FX & Cost Centers',/Add Rate/],
 ['cost center',Statements,'FX & Cost Centers',/Add Cost Center/],
 ['ledger account',Accounting,null,/New Chart Account/],
 ['ledger',Accounting,'General Ledger',/^New Ledger$/],
 ['requisition',Procurement,null,/New Purchase Requisition/],
 ['finance request',Requests,null,/New Finance Request/],
 ['LPO',LPO,null,/Create LPO/],
 ['calendar',()=> <Calendar moduleName="Finance" lsKey="audit-calendar" eventTypes={[{type:'Audit',color:'#000'}]}/>,null,/Add Event/],
];
it.each(cases)('%s opens a data-entry form',async(_name,Component,tab,button,view)=>{
 if(view)state.view=view; if(_name==='budget')window.history.pushState({},'','/finance/budget?legacy');
 render(<Component/>);
 if(tab){
  const candidate=await screen.findAllByRole('button',{name:new RegExp(tab)});
  fireEvent.click(candidate[0]);
 }
 // A screen can expose the same command twice (dashboard quick action and
 // the action line); either one must open the form.
 const launches=await screen.findAllByRole('button',{name:button});
 const launch=launches[0];
 await waitFor(()=>expect(launch).toBeEnabled());
 fireEvent.click(launch);
 await waitFor(()=>expect(document.querySelector('.form-window,.modal-overlay .modal,.form-overlay .form-card')).not.toBeNull());
 expect(document.querySelector('.form-window input,.form-window select,.form-window textarea,.modal-overlay input,.modal-overlay select,.modal-overlay textarea,.form-overlay input,.form-overlay select')).not.toBeNull();
});
import {apiJson} from '@/lib/api-client';
it('keeps a negative customer receipt in the form and never sends it to the API',async()=>{
 vi.mocked(apiJson).mockClear();
 render(<Receivables/>);
 fireEvent.click(screen.getByRole('button',{name:/Receipts/}));
 fireEvent.click(screen.getByRole('button',{name:/Record Customer Receipt/}));
 const amount=document.querySelector('.finance-entry-form input[type="number"]')!;
 fireEvent.change(amount,{target:{value:'-10'}});
 const save=document.querySelector('.finance-entry-form .btn-submit')!;
 fireEvent.click(save);
 await screen.findAllByText('Select a customer and enter a positive receipt amount.');
 expect(vi.mocked(apiJson).mock.calls.some(([,options])=>options?.method==='POST')).toBe(false);
});
it('requires a purpose when submitting a finance request, while leaving the form open',async()=>{
 render(<Requests/>);
 fireEvent.click(screen.getByRole('button',{name:/New Finance Request/}));
 fireEvent.change(screen.getByPlaceholderText('Request title'),{target:{value:'Office equipment'}});
 fireEvent.click(screen.getByRole('button',{name:'Submit Request'}));
 expect(screen.getByRole('alert')).toHaveTextContent('Explain why this request is needed.');
 expect(document.querySelector('.finance-entry-form')).not.toBeNull();
});
