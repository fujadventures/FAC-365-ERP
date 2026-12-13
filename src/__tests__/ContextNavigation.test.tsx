import React from 'react';
import {afterEach,describe,expect,it} from 'vitest';
import {cleanup,render,screen,waitFor} from '@testing-library/react';
import ContextNavigation from '@/components/ui/ContextNavigation';
afterEach(()=>{cleanup();document.getElementById('sidebar')?.remove()});
function sidebar(href:string){const node=document.createElement('aside');node.id='sidebar';const a=document.createElement('a');a.href=href;node.append(a);document.body.append(node);return a;}
describe('route-aware contextual navigation',()=>{
 it('keeps local navigation when no sidebar exists',()=>{render(<ContextNavigation><nav><a href="/hr">HR details</a></nav></ContextNavigation>);expect(screen.getByText('HR details')).toBeInTheDocument()});
 it('removes a fully duplicated route menu and restores it when the sidebar changes',async()=>{const a=sidebar('/hr');render(<ContextNavigation><nav><a href="/hr">HR details</a></nav></ContextNavigation>);await waitFor(()=>expect(screen.queryByText('HR details')).toBeNull());a.href='/finance';await waitFor(()=>expect(screen.getByText('HR details')).toBeInTheDocument())});
 it('retains the complete menu when a query-specific destination is missing',()=>{sidebar('/finance/accounting?tx=payments');render(<ContextNavigation><nav><a href="/finance/accounting?tx=receipts">Receipts details</a></nav></ContextNavigation>);expect(screen.getByText('Receipts details')).toBeInTheDocument()});
});
