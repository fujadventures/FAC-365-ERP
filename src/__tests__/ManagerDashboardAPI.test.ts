// @vitest-environment node
import { beforeEach,describe,expect,it,vi } from 'vitest';
import { NextRequest,NextResponse } from 'next/server';
const mocks=vi.hoisted(()=>({auth:vi.fn(),csrf:vi.fn(),viewer:vi.fn(),load:vi.fn(),save:vi.fn(),audit:vi.fn()}));
vi.mock('@/lib/auth',()=>({authenticate:mocks.auth,authenticateCsrf:mocks.csrf}));
vi.mock('@/lib/manager-source',()=>({managerViewer:mocks.viewer,loadManagerSource:mocks.load}));
vi.mock('@/lib/settings-store',()=>({setSettings:mocks.save}));
vi.mock('@/lib/audit-store',()=>({writeAudit:mocks.audit}));
import {GET,PUT} from '@/app/api/dashboard/manager/route';
beforeEach(()=>{vi.clearAllMocks();mocks.auth.mockResolvedValue({user:{username:'m',role:'Manager'}});mocks.viewer.mockResolvedValue({username:'m',name:'Manager',role:'Manager',dept:'HR',modules:['dashboard','hr'],approveModules:[]});mocks.load.mockResolvedValue({data:{employees:[],attendance:[]},rules:{overdueCritical:5,riskCritical:1,kpiAttention:80,approvalDays:5,dueDays:30},currency:'AED'})});
describe('manager dashboard API authorization',()=>{
 it('rejects anonymous requests before reading any database records',async()=>{mocks.auth.mockResolvedValue(new NextResponse(null,{status:401}));const r=await GET(new NextRequest('http://localhost/api/dashboard/manager'));expect(r.status).toBe(401);expect(mocks.load).not.toHaveBeenCalled()});
 it('rejects a role without dashboard access',async()=>{mocks.viewer.mockResolvedValue({modules:[]});const r=await GET(new NextRequest('http://localhost/api/dashboard/manager'));expect(r.status).toBe(403);expect(mocks.load).not.toHaveBeenCalled()});
 it('rejects invalid global filters',async()=>{const r=await GET(new NextRequest('http://localhost/api/dashboard/manager?period=2026-99'));expect(r.status).toBe(400);expect(mocks.load).not.toHaveBeenCalled()});
 it('does not serialize restricted financial data',async()=>{mocks.load.mockResolvedValue({data:{employees:[],attendance:[],finance_budgets:[{id:'sensitive',status:'Active',allocated:99999,spent:12345}]},currency:'AED'});const r=await GET(new NextRequest('http://localhost/api/dashboard/manager?period=2026-10'));const body=await r.json();expect(body.metrics.find((m:{id:string})=>m.id==='budget').value).toBeNull();expect(JSON.stringify(body)).not.toContain('99999');expect(r.headers.get('cache-control')).toContain('no-store')});
 it('requires Super Admin and CSRF for rule configuration',async()=>{mocks.csrf.mockResolvedValue(new NextResponse(null,{status:403}));const r=await PUT(new NextRequest('http://localhost/api/dashboard/manager',{method:'PUT',body:'{}'}));expect(r.status).toBe(403);expect(mocks.csrf).toHaveBeenCalledWith(expect.anything(),['Super Admin']);expect(mocks.save).not.toHaveBeenCalled()});
 it('returns a controlled error when data loading fails',async()=>{mocks.load.mockRejectedValue(Error('private connection detail'));const spy=vi.spyOn(console,'error').mockImplementation(()=>{});const r=await GET(new NextRequest('http://localhost/api/dashboard/manager'));expect(r.status).toBe(503);expect(JSON.stringify(await r.json())).not.toContain('private connection detail');spy.mockRestore()});
});
