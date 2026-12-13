import {describe,expect,it} from 'vitest';
import {splitKpis,kpiDot} from '@/lib/kpi-layout';
describe('kpi layout',()=>{
 it('splitKpis puts active danger metrics first and caps at six',()=>{
  const m=Array.from({length:10},(_,i)=>({id:i+1,danger:i===6||i===8,value:i===6||i===8?3:i}));
  const {primary,more}=splitKpis(m);
  expect(primary[0].id).toBe(7);expect(primary[1].id).toBe(9);expect(primary).toHaveLength(6);expect(more).toHaveLength(4);
 });
 it('kpiDot only marks danger metrics',()=>{
  expect(kpiDot({danger:false,value:180})).toBeNull();
  expect(kpiDot({danger:true,value:2})).toBe('bad');
  expect(kpiDot({danger:true,value:0})).toBe('ok');
  expect(kpiDot({danger:true,value:null})).toBeNull();
 });
});
