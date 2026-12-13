import React from 'react';import {render,screen,fireEvent,cleanup,act} from '@testing-library/react';import {describe,it,expect,vi,afterEach} from 'vitest';import {useERP} from '@/context/ERPContext';import {Sidebar} from '@/components/layout/Sidebar';import {navigateTo} from '@/lib/erp-routes';import {FINANCE_VIEWS,FINANCE_VIEW_GROUPS,financeViewHref} from '@/data/finance-navigation';import {createMockERPContext,mockManagerUser} from './mocks/ERPContextMock';
vi.mock('@/context/ERPContext',()=>({useERP:vi.fn()}));vi.mock('@/lib/api-client',()=>({apiFetch:vi.fn(async()=>({ok:true,json:async()=>({ok:true,modules:[{id:'finance'}]})}))}));
const store=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)||null,setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>store.delete(k)});
function renderAt(path:string){window.history.pushState({},'',path);(useERP as any).mockReturnValue(createMockERPContext({currentUser:{...mockManagerUser,dept:'Finance'}}));return render(<Sidebar/>);}
const screens=FINANCE_VIEWS.filter(v=>!['dashboard','hr-dashboard'].includes(v.id));
describe('Finance flat workspace menu',()=>{afterEach(()=>{cleanup();store.clear();window.history.pushState({},'','/')});
 it('retains every screen in the navigation metadata exactly once',()=>{const ids=FINANCE_VIEW_GROUPS.flatMap(g=>g.views);expect(new Set(ids).size).toBe(ids.length);expect([...ids].sort()).toEqual(screens.map(v=>v.id).sort())});
 it('shows every permitted screen in a flat searchable menu',()=>{renderAt('/finance');const links=[...screen.getByRole('navigation',{name:'Finance & Accounts menu'}).querySelectorAll('a')].map(a=>a.getAttribute('href'));for(const view of screens)expect(links).toContain(financeViewHref(view.id));expect(new Set(links).size).toBe(links.length);expect(screen.getByRole('searchbox',{name:'Search workspace menu'})).toBeInTheDocument()});
 it('highlights the active page',()=>{renderAt('/finance/pettycash');expect(screen.getByRole('link',{name:'Petty Cash'})).toHaveAttribute('aria-current','page')});
 it('shows the requested Finance menu order after the dashboard', () => {
   renderAt('/finance');
   const labels = [...screen.getByRole('navigation', { name: 'Finance & Accounts menu' }).querySelectorAll('a')]
     .slice(1).map(link => link.textContent?.trim());
   expect(labels).toEqual([
     'My Approvals', 'Budgets', 'Receipts', 'Payments', 'Purchase Invoice', 'LPO Ledger', 'LPO Documents',
     'Accounting', 'Event Finance', 'Project Budgets', 'Requests', 'Petty Cash', 'Purchase Requests',
     'Contra Entries', 'Sales Invoice', 'Journal Entries', 'Procurement', 'Receivables',
     'Payables', 'Suppliers', 'VAT Compliance', 'Banking', 'Statements', 'Fixed Assets', 'Calendar', 'Activity Log',
   ]);
 });
 it('filters the current workspace without removing its routes',()=>{renderAt('/finance');fireEvent.change(screen.getByRole('searchbox'),{target:{value:'Banking'}});expect(screen.getByRole('link',{name:'Banking'})).toBeInTheDocument();fireEvent.change(screen.getByRole('searchbox'),{target:{value:''}});expect(screen.getByRole('link',{name:'Petty Cash'})).toBeInTheDocument()});
 it('follows deep-link navigation',()=>{renderAt('/finance');act(()=>navigateTo('/finance/banking'));expect(screen.getByRole('link',{name:'Banking'})).toHaveAttribute('aria-current','page')});
 it('keeps registry-hidden pages out of the menu',()=>{store.set('erp_hidden_modules',JSON.stringify(['finance-banking', 'finance-statements']));renderAt('/finance');expect(screen.queryByRole('link',{name:'Statements'})).not.toBeInTheDocument()});
});
