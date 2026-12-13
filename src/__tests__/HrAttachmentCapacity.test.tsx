import React,{useState} from 'react';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import FileUpload,{type Attachment} from '@/components/ui/FileUpload';
afterEach(()=>{cleanup();vi.restoreAllMocks()});
function Harness({limit}:{limit?:number}){const [files,setFiles]=useState<Attachment[]>([]);return <><FileUpload files={files} setFiles={setFiles} maxFiles={limit}/><output aria-label="Stored attachments">{files.map(f=>f.name).join(',')}</output></>}
it('preserves the combined capacity of the three former HR upload groups',async()=>{const {container}=render(<Harness limit={30}/>);const files=Array.from({length:11},(_,i)=>new File(['test'],`evidence-${i}.txt`,{type:'text/plain'}));fireEvent.change(container.querySelector('input[type=file]')!,{target:{files}});await waitFor(()=>expect(screen.getByLabelText('Stored attachments')).toHaveTextContent('evidence-10.txt'));expect(screen.getByText('Attachments (11/30)')).toBeInTheDocument()});
it('keeps other modules at the existing ten-file limit',()=>{const alert=vi.spyOn(window,'alert').mockImplementation(()=>{});const {container}=render(<Harness/>);fireEvent.change(container.querySelector('input[type=file]')!,{target:{files:Array.from({length:11},(_,i)=>new File(['test'],`${i}.txt`))}});expect(alert).toHaveBeenCalledWith('Maximum 10 files allowed.');expect(screen.getByLabelText('Stored attachments')).toBeEmptyDOMElement()});
