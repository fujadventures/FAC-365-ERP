import React from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {DashboardMetric,DashboardMetricGrid,DashboardPanel,DashboardStat} from '@/components/ui/DashboardPrimitives';
afterEach(cleanup);
describe('shared department dashboard interactions',()=>{
 it('opens a metric once with Enter and Space without losing the existing icon or value',()=>{const click=vi.fn();render(<DashboardStat label="Pending approvals" value={3} icon={<svg data-testid="original-icon"/>} onClick={click}/>);const tile=screen.getByRole('button',{name:/Pending approvals/});fireEvent.keyDown(tile,{key:'Enter'});fireEvent.keyDown(tile,{key:' '});expect(click).toHaveBeenCalledTimes(2);expect(screen.getByTestId('original-icon')).toBeInTheDocument();expect(tile).toHaveTextContent('3')});
 it('preserves an existing keyboard handler without activating the workflow twice',()=>{const click=vi.fn();render(<DashboardMetric onClick={click} onKeyDown={e=>{if(e.key==='Enter')click()}}>Open work orders</DashboardMetric>);fireEvent.keyDown(screen.getByRole('button'),{key:'Enter'});expect(click).toHaveBeenCalledTimes(1)});
 it('keeps noninteractive metrics out of the button/tab order and preserves unavailable values',()=>{render(<DashboardMetricGrid><DashboardStat label="System uptime" value="—" caption="No telemetry recorded"/></DashboardMetricGrid>);expect(screen.queryByRole('button')).not.toBeInTheDocument();expect(screen.getByText('System uptime').closest('[data-dashboard-metric]')).not.toHaveAttribute('tabindex');expect(screen.getByText('No telemetry recorded')).toBeInTheDocument()});
 it('preserves existing panel actions and table records',()=>{const action=vi.fn();render(<DashboardPanel><h3>Department spending</h3><button onClick={action}>View records</button><table><tbody><tr><td>Recorded purchase</td><td>AED 125</td></tr></tbody></table></DashboardPanel>);fireEvent.click(screen.getByRole('button'));expect(action).toHaveBeenCalledOnce();expect(screen.getByRole('cell',{name:'AED 125'})).toBeInTheDocument()});
});
