'use client';
import { useState, useMemo, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import DeptEmployees from '@/components/ui/DeptEmployees';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import type { CalEventType } from '@/components/ui/CalendarView';

type DTab = 'dashboard'|'destinations'|'rangers'|'maintenance'|'finance'|'calendar'|'documents'|'warnings'|'fines';
type DestCat = 'Hiking'|'Climbing'|'MTB'|'Camping';
type Difficulty = 'Easy'|'Medium'|'Hard';
type DestStatus = 'Active'|'Inactive';
type RangerStatus = 'Available'|'On Duty'|'Off Duty';
type MaintP = 'Low'|'Medium'|'High';
type MaintS = 'Open'|'In Progress'|'Completed'|'Cancelled';

interface Dest2 {
  id:string; name:string; cat:DestCat; diff:Difficulty; gpsLat:number; gpsLng:number;
  image:string; safety:string; hours:string; status:DestStatus;
  created:string; desc:string; loc:string; contact:string;
}
interface Ranger2 {
  id:string; name:string; empId:string; contact:string; area:string; trails:string; status:RangerStatus;
}
interface Maint2 {
  id:string; did:string; title:string; desc:string; rangerId:string;
  pri:MaintP; status:MaintS; compDate:string; photos:string; cost:number; created:string; loc:string;
}
interface Invoice2 {
  id:string; vendor:string; amount:number; date:string; cat:string; desc:string; status:'Paid'|'Pending'|'Overdue'; did:string;
}
interface Expense2 {
  id:string; vendor:string; amount:number; date:string; cat:string; desc:string; did:string; iid:string;
}
interface Vendor2 {
  id:string; name:string; contact:string; email:string; phone:string; cat:string;
}
interface CalEv2 {
  id:string; title:string; date:string; type:string; desc:string; allDay:boolean;
}
interface Doc2 {
  id:string; name:string; size:number; type:string; upAt:string; upBy:string;
  dest2:string; cat:string; notes:string; ver:number; dataUrl:string;
}
interface WarningEntry {
  id:string; title:string; person:string; date:string; reason:string; issuedBy:string; file:string; fileName:string;
}
interface FineEntry {
  id:string; title:string; person:string; date:string; amount:number; reason:string; issuedBy:string; file:string; fileName:string;
}
interface RLog {
  id:string; rid:string; trail:string; advType:string; visitors:number;
  incidents:string; safetyObs:string; wildlifeObs:string; maintReqs:string; notes:string; date:string;
  status?:'Pending'|'Approved'|'Rejected'; submittedBy?:string; approvedBy?:string; rejectionReason?:string;
}
interface TaskAssignment {
  id:string; rangerId:string; trail:string; date:string; timeSlot:string;
  status:'Assigned'|'In Progress'|'Completed'|'Missed'; assignedBy:string; notes:string;
}
interface VisitorRecord {
  id:string; rangerId:string; rangerName:string; trail:string; date:string;
  hikerName:string; nationality:string; contact:string; hikers:number;
  checkIn:string; checkOut:string; gps:string; photos:string;
}
interface IncidentReport {
  id:string; rangerId:string; rangerName:string; trail:string; date:string; time:string;
  type:string; severity:'Low'|'Medium'|'High'|'Critical';
  description:string; location:string; actionsTaken:string; status:'Open'|'In Progress'|'Resolved';
  reportedBy:string; photos:string;
}
interface ImportedLog {
  id:string; originalFile:string; importDate:string; status:'Imported'|'Validated'|'Approved'|'Rejected';
  rangerName:string; rangerId:string; teamLeader:string; dept:string; assignedLocation:string;
  trailName:string; location:string; date:string; startTime:string; endTime:string; duration:number;
  hikers:number; visitorName:string; nationality:string; checkIn:string; checkOut:string;
  incidentReport:string; sosRequest:boolean; notes:string; rangerRemarks:string; attachments:string;
  validatedBy:string; validationNotes:string;
}

const today = () => new Date().toISOString().slice(0,10);
const uid = () => Math.random().toString(36).slice(2,8).toUpperCase();
const num = (n:number) => n.toLocaleString();

const catC = (c:string) => ({Hiking:'#1A6B4A',Climbing:'#A85622',MTB:'#005172',Camping:'#6E6A28'}[c]||'#888');
const diffC = (d:string) => ({Easy:'#1A6B4A',Medium:'#A85622',Hard:'#C53030'}[d]||'#888');
const priC = (p:string) => ({Low:'#1A6B4A',Medium:'#A85622',High:'#C53030'}[p]||'#888');
const stC = (s:string) => ({Active:'#1A6B4A',Inactive:'#888',Available:'#1A6B4A','On Duty':'#005172','Off Duty':'#888',Open:'#EA580C','In Progress':'#2563EB',Completed:'#1A6B4A',Cancelled:'#C53030',Paid:'#1A6B4A',Pending:'#A85622',Overdue:'#C53030'}[s]||'#888');

const CATS:DestCat[]=['Hiking','Climbing','MTB','Camping'];
const DIFFS:Difficulty[]=['Easy','Medium','Hard'];
const RSTAT:RangerStatus[]=['Available','On Duty','Off Duty'];
const MPRI:MaintP[]=['Low','Medium','High'];
const MSTA:MaintS[]=['Open','In Progress','Completed','Cancelled'];

const SD:Dest2[]=[
  {id:'DEST-001',name:'Wadi Al Wurayah Trail',cat:'Hiking',diff:'Medium',gpsLat:25.395,gpsLng:56.355,image:'',safety:'Carry plenty of water, avoid midday sun',hours:'06:00-18:00',status:'Active',created:'2025-01-15',desc:'Scenic wadi trail with natural pools',loc:'Khor Fakkan',contact:'+971 9 234 5678'},
  {id:'DEST-002',name:'Jebel Hafeet Climb',cat:'Climbing',diff:'Hard',gpsLat:24.058,gpsLng:55.78,image:'',safety:'Professional gear required, check weather',hours:'05:00-12:00',status:'Active',created:'2025-02-01',desc:'Mountain climbing experience with guided tours',loc:'Al Ain',contact:'+971 3 234 5678'},
  {id:'DEST-003',name:'Al Qudra MTB Track',cat:'MTB',diff:'Easy',gpsLat:24.888,gpsLng:55.502,image:'',safety:'Helmet mandatory, bike rental available',hours:'06:00-20:00',status:'Active',created:'2025-03-10',desc:'Family-friendly mountain bike trail',loc:'Dubai',contact:'+971 4 234 5678'},
  {id:'DEST-004',name:'Fujairah Beach Camp',cat:'Camping',diff:'Easy',gpsLat:25.128,gpsLng:56.338,image:'',safety:'Campfires only in designated areas',hours:'24 hours',status:'Active',created:'2025-04-20',desc:'Beachfront camping with facilities',loc:'Fujairah',contact:'+971 9 345 6789'},
  {id:'DEST-005',name:'Hatta Mountain Trail',cat:'Hiking',diff:'Hard',gpsLat:24.8,gpsLng:56.133,image:'',safety:'Guide recommended, emergency kit required',hours:'05:00-17:00',status:'Active',created:'2025-05-05',desc:'Challenging mountain hike with panoramic views',loc:'Hatta',contact:'+971 4 456 7890'},
  {id:'DEST-006',name:'Jebel Jais Climbing',cat:'Climbing',diff:'Medium',gpsLat:25.947,gpsLng:56.133,image:'',safety:'Harness and helmet required, guide available',hours:'06:00-16:00',status:'Active',created:'2025-06-01',desc:'Rock climbing at UAE highest peak',loc:'Ras Al Khaimah',contact:'+971 7 567 8901'},
];

const SR:Ranger2[]=[
  {id:'RNG-001',name:'Ahmed Al Mazroui',empId:'EMP-045',contact:'+971 50 123 4567',area:'Wadi Region',trails:'Wadi Al Wurayah, Hatta Trail',status:'On Duty'},
  {id:'RNG-002',name:'Khalid Al Shehhi',empId:'EMP-078',contact:'+971 52 234 5678',area:'Mountain Region',trails:'Jebel Hafeet, Jebel Jais',status:'Available'},
  {id:'RNG-003',name:'Saeed Al Mansoori',empId:'EMP-112',contact:'+971 55 345 6789',area:'Coastal Region',trails:'Fujairah Beach Camp',status:'On Duty'},
  {id:'RNG-004',name:'Rashid Al Balushi',empId:'EMP-156',contact:'+971 54 456 7890',area:'Desert Region',trails:'Al Qudra MTB Track',status:'Off Duty'},
];

const SRlogs:RLog[]=[
  {id:'RLOG-001',rid:'RNG-001',trail:'Wadi Al Wurayah',advType:'Hiking',visitors:45,incidents:'None',safetyObs:'All visitors had proper gear',wildlifeObs:'Spotted Arabian gazelle',maintReqs:'Signage repair needed at km 3',notes:'Good day, all trails clear',date:'2026-06-15',status:'Approved',submittedBy:'Mateen Ahmed Mohammed'},
  {id:'RLOG-002',rid:'RNG-002',trail:'Jebel Hafeet',advType:'Climbing',visitors:12,incidents:'Minor scrape treated on site',safetyObs:'Some loose rocks on south face',wildlifeObs:'Mountain foxes active',maintReqs:'Anchor points inspection needed',notes:'Completed safety check of all routes',date:'2026-06-15',status:'Pending',submittedBy:'Salem Hassan'},
  {id:'RLOG-003',rid:'RNG-004',trail:'Al Qudra MTB Track',advType:'MTB',visitors:28,incidents:'None',safetyObs:'All clear',wildlifeObs:'None',maintReqs:'None',notes:'Quiet day',date:'2026-06-16',status:'Pending',submittedBy:'Mark Anthony Rivera'},
];

const STasks:TaskAssignment[]=[
  {id:'TASK-001',rangerId:'RNG-001',trail:'Wadi Al Wurayah',date:'2026-07-08',timeSlot:'07:00-10:00',status:'Assigned',assignedBy:'Mustafa Ahmed Bakhsh',notes:'Morning shift'},
  {id:'TASK-002',rangerId:'RNG-002',trail:'Jebel Hafeet',date:'2026-07-08',timeSlot:'08:00-11:00',status:'Assigned',assignedBy:'Mustafa Ahmed Bakhsh',notes:'South face inspection'},
  {id:'TASK-003',rangerId:'RNG-004',trail:'Al Qudra MTB Track',date:'2026-07-08',timeSlot:'06:00-09:00',status:'Assigned',assignedBy:'Mustafa Ahmed Bakhsh',notes:'MTB track patrol'},
  {id:'TASK-004',rangerId:'RNG-003',trail:'Fujairah Beach Camp',date:'2026-07-08',timeSlot:'07:00-10:00',status:'Assigned',assignedBy:'Mustafa Ahmed Bakhsh',notes:'Beach patrol'},
];

const SVisitors:VisitorRecord[]=[
  {id:'VIS-001',rangerId:'RNG-001',rangerName:'Ahmed Al Mazroui',trail:'Wadi Al Wurayah',date:'2026-07-08',hikerName:'John Smith',nationality:'UK',contact:'+44 7700 123456',hikers:4,checkIn:'07:30',checkOut:'10:15',gps:'25.395,56.355',photos:''},
  {id:'VIS-002',rangerId:'RNG-001',rangerName:'Ahmed Al Mazroui',trail:'Wadi Al Wurayah',date:'2026-07-08',hikerName:'Fatima Al Ketbi',nationality:'UAE',contact:'+971 50 123 4567',hikers:2,checkIn:'08:00',checkOut:'09:45',gps:'25.395,56.355',photos:''},
  {id:'VIS-003',rangerId:'RNG-002',rangerName:'Khalid Al Shehhi',trail:'Jebel Hafeet',date:'2026-07-08',hikerName:'Pierre Dubois',nationality:'France',contact:'+33 6 12 34 56 78',hikers:3,checkIn:'08:15',checkOut:'10:30',gps:'24.058,55.78',photos:''},
];

const SIncidents:IncidentReport[]=[
  {id:'INC-001',rangerId:'RNG-001',rangerName:'Ahmed Al Mazroui',trail:'Wadi Al Wurayah',date:'2026-07-07',time:'09:30',type:'Minor Injury',severity:'Low',description:'Visitor slipped on wet rock near pool area. First aid administered on site.',location:'Wadi Al Wurayah km 2',actionsTaken:'Cleaned and bandaged scrape. Visitor declined further medical attention.',status:'Resolved',reportedBy:'Ahmed Al Mazroui',photos:''},
  {id:'INC-002',rangerId:'RNG-002',rangerName:'Khalid Al Shehhi',trail:'Jebel Hafeet',date:'2026-07-08',time:'07:45',type:'Trail Hazard',severity:'Medium',description:'Loose rocks on south face near anchor point 3. Potential danger for climbers.',location:'Jebel Hafeet south face',actionsTaken:'Section cordoned off. Warning signs posted. Maintenance requested.',status:'In Progress',reportedBy:'Khalid Al Shehhi',photos:''},
];

const SImportedLogs: ImportedLog[] = [
  {id:'IMPLOG-001',originalFile:'ranger_logs_july_2026.xlsx',importDate:'2026-07-08',status:'Validated',rangerName:'Ahmed Al Mazroui',rangerId:'RNG-001',teamLeader:'Mustafa Ahmed Bakhsh',dept:'Rangers',assignedLocation:'Wadi Region',trailName:'Wadi Al Wurayah',location:'Khor Fakkan',date:'2026-07-08',startTime:'07:00',endTime:'10:15',duration:195,hikers:45,visitorName:'—',nationality:'Mixed',checkIn:'07:15',checkOut:'10:00',incidentReport:'None',sosRequest:false,notes:'All clear. Trail in good condition.',rangerRemarks:'Good weather, all hikers had proper gear',attachments:'trail_report_01.pdf',validatedBy:'Mustafa Ahmed Bakhsh',validationNotes:'Data verified'},
  {id:'IMPLOG-002',originalFile:'ranger_logs_july_2026.xlsx',importDate:'2026-07-08',status:'Imported',rangerName:'Khalid Al Shehhi',rangerId:'RNG-002',teamLeader:'Mustafa Ahmed Bakhsh',dept:'Rangers',assignedLocation:'Mountain Region',trailName:'Jebel Hafeet',location:'Al Ain',date:'2026-07-08',startTime:'08:00',endTime:'11:30',duration:210,hikers:12,visitorName:'Pierre Dubois',nationality:'France',checkIn:'08:15',checkOut:'11:00',incidentReport:'Loose rocks on south face',sosRequest:false,notes:'Anchor points need inspection',rangerRemarks:'Completed safety check',attachments:'',validatedBy:'',validationNotes:''},
  {id:'IMPLOG-003',originalFile:'ranger_logs_portal_q2.xlsx',importDate:'2026-07-07',status:'Approved',rangerName:'Saeed Al Mansoori',rangerId:'RNG-003',teamLeader:'Mustafa Ahmed Bakhsh',dept:'Rangers',assignedLocation:'Coastal Region',trailName:'Fujairah Beach Camp',location:'Fujairah',date:'2026-07-07',startTime:'06:30',endTime:'09:00',duration:150,hikers:28,visitorName:'Anna Schmidt',nationality:'Germany',checkIn:'07:00',checkOut:'08:45',incidentReport:'None',sosRequest:false,notes:'Busy morning, all facilities clean',rangerRemarks:'Beach area well maintained',attachments:'beach_log.pdf',validatedBy:'Mustafa Ahmed Bakhsh',validationNotes:'Approved'},
  {id:'IMPLOG-004',originalFile:'ranger_logs_july_2026.xlsx',importDate:'2026-07-08',status:'Imported',rangerName:'Rashid Al Balushi',rangerId:'RNG-004',teamLeader:'Mustafa Ahmed Bakhsh',dept:'Rangers',assignedLocation:'Desert Region',trailName:'Al Qudra MTB Track',location:'Dubai',date:'2026-07-08',startTime:'06:00',endTime:'09:00',duration:180,hikers:32,visitorName:'—',nationality:'Mixed',checkIn:'06:30',checkOut:'08:30',incidentReport:'None',sosRequest:false,notes:'MTB track in good condition',rangerRemarks:'All clear',attachments:'',validatedBy:'',validationNotes:''},
  {id:'IMPLOG-005',originalFile:'ranger_logs_june_2026.xlsx',importDate:'2026-07-01',status:'Approved',rangerName:'Ahmed Al Mazroui',rangerId:'RNG-001',teamLeader:'Mustafa Ahmed Bakhsh',dept:'Rangers',assignedLocation:'Wadi Region',trailName:'Hatta Mountain Trail',location:'Hatta',date:'2026-06-28',startTime:'05:00',endTime:'09:30',duration:270,hikers:18,visitorName:'James Wilson',nationality:'UK',checkIn:'05:30',checkOut:'09:00',incidentReport:'Minor scrape - first aid given',sosRequest:false,notes:'Challenging trail, all hikers completed',rangerRemarks:'Group was well prepared',attachments:'incident_report.pdf',validatedBy:'Mustafa Ahmed Bakhsh',validationNotes:'Verified with photo evidence'},
];

const SM:Maint2[]=[
  {id:'MAINT-001',did:'DEST-001',title:'Signage Replacement',desc:'Replace damaged trail markers on Wadi Al Wurayah',rangerId:'RNG-001',pri:'Medium',status:'In Progress',compDate:'',photos:'',cost:0,created:'2026-06-10',loc:'Wadi Al Wurayah km 3'},
  {id:'MAINT-002',did:'DEST-002',title:'Anchor Point Inspection',desc:'Annual safety inspection of climbing anchor points',rangerId:'RNG-002',pri:'High',status:'Open',compDate:'',photos:'',cost:0,created:'2026-06-12',loc:'Jebel Hafeet south face'},
  {id:'MAINT-003',did:'DEST-003',title:'Trail Resurfacing',desc:'Resurface MTB track after recent rains',rangerId:'',pri:'Low',status:'Completed',compDate:'2026-06-14',photos:'',cost:4500,created:'2026-06-08',loc:'Al Qudra MTB Track'},
];

const SI:Invoice2[]=[
  {id:'INV-001',vendor:'Trail Supplies LLC',amount:15000,date:'2026-06-01',cat:'Signage',desc:'Trail markers and signage boards',status:'Paid',did:'DEST-001'},
  {id:'INV-002',vendor:'Safety Gear Co',amount:28000,date:'2026-06-05',cat:'Equipment',desc:'Climbing harnesses and helmets',status:'Pending',did:'DEST-002'},
  {id:'INV-003',vendor:'Al Qudra Services',amount:8500,date:'2026-06-10',cat:'Maintenance',desc:'Trail resurfacing materials',status:'Paid',did:'DEST-003'},
];

const SE:Expense2[]=[
  {id:'EXP-001',vendor:'Trail Supplies LLC',amount:15000,date:'2026-06-02',cat:'Signage',desc:'Trail markers',did:'DEST-001',iid:'INV-001'},
  {id:'EXP-002',vendor:'Safety Gear Co',amount:12000,date:'2026-06-06',cat:'Equipment',desc:'Harnesses partial',did:'DEST-002',iid:'INV-002'},
];

const SV:Vendor2[]=[
  {id:'VND-001',name:'Trail Supplies LLC',contact:'Ali Hassan',email:'ali@trailsupplies.ae',phone:'+971 50 111 2222',cat:'Signage'},
  {id:'VND-002',name:'Safety Gear Co',contact:'Noora Al Ketbi',email:'noora@safetygear.ae',phone:'+971 52 333 4444',cat:'Equipment'},
  {id:'VND-003',name:'Al Qudra Services',contact:'Majid Al Falasi',email:'majid@alqudra.ae',phone:'+971 55 555 6666',cat:'Maintenance'},
];

const SCE:CalEv2[]=[
  {id:'CEVT-001',title:'Ranger Shift - Ahmed',date:'2026-06-18',type:'Ranger Schedule',desc:'Morning shift at Wadi Al Wurayah',allDay:false},
  {id:'CEVT-002',title:'Anchor Point Inspection',date:'2026-06-20',type:'Inspection',desc:'Annual climbing safety inspection',allDay:true},
  {id:'CEVT-003',title:'Fujairah Adventure Festival',date:'2026-07-01',type:'Adventure Event',desc:'Annual adventure sports festival',allDay:true},
  {id:'CEVT-004',title:'Monthly Maintenance Report Due',date:'2026-06-30',type:'Deadline',desc:'Submit monthly maintenance summary',allDay:true},
];

const SDOCS:Doc2[]=[];

const LS = {D:'dest_dests',R:'dest_rangers',RL:'dest_rlogs',M:'dest_maint',I:'dest_invoices',E:'dest_expenses',V:'dest_vendors',CE:'dest_events',DOC:'dest_docs',T:'dest_tasks',VIS:'dest_visitors',INC:'dest_incidents'};
function ld<T>(k:string,fb:T):T{try{const d=localStorage.getItem(k);return d?JSON.parse(d):fb}catch{return fb}}
function sv(k:string,d:any){try{localStorage.setItem(k,JSON.stringify(d))}catch{}}

const bg=(s:string,c?:string)=>{const cl=c||stC(s);return<span style={{background:cl+'18',color:cl,fontWeight:600,fontSize:10,padding:'2px 8px',borderRadius:10,whiteSpace:'nowrap'}}>{s}</span>;};
const th:React.CSSProperties={textAlign:'left',padding:'10px 10px',fontSize:11,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'};
const td:React.CSSProperties={padding:'8px 10px',fontSize:12};

export default function DARO(){
  const ctx=useERP();
  const {currentUser}=ctx;
  const un=currentUser?.name||'';

  const [tab,setTab]=useState<DTab>('dashboard');
  const [ds,setDs]=useState<Dest2[]>(()=>ld(LS.D,SD));
  const [rs,setRs]=useState<Ranger2[]>(()=>ld(LS.R,SR));
  const [rls,setRls]=useState<RLog[]>(()=>ld(LS.RL,SRlogs));
  const [ms,setMs]=useState<Maint2[]>(()=>ld(LS.M,SM));
  const [ivs,setIvs]=useState<Invoice2[]>(()=>ld(LS.I,SI));
  const [exs,setExs]=useState<Expense2[]>(()=>ld(LS.E,SE));
  const [vns,setVns]=useState<Vendor2[]>(()=>ld(LS.V,SV));
  const [evs,setEvs]=useState<CalEv2[]>(()=>ld(LS.CE,SCE));
  const [dcs,setDcs]=useState<Doc2[]>(()=>ld(LS.DOC,SDOCS));
  const [warns,setWarns]=useState<WarningEntry[]>(()=>ld('dest_warnings',[]));
  const [fines,setFines]=useState<FineEntry[]>(()=>ld('dest_fines',[]));
  const [sf,setSf]=useState<Record<string,boolean>>({});
  const [sD,setSD]=useState<string|null>(null);
  const [sM,setSM]=useState<string|null>(null);
  const [f1,setF1]=useState('');const [f2,setF2]=useState('');const [fq,setFq]=useState('');
  const [cv,setCv]=useState<'daily'|'weekly'|'monthly'>('monthly');
  const [cd,setCd]=useState(today());
  const [rSub, setRSub] = useState<'dashboard'|'rangers'|'tasks'|'reports'|'visitors'|'incidents'|'approvals'|'rlogs'>('dashboard');
  const [areaFilter, setAreaFilter] = useState('');
  const [tasks, setTasks] = useState<TaskAssignment[]>(()=>ld(LS.T,STasks));
  const [visitors, setVisitors] = useState<VisitorRecord[]>(()=>ld(LS.VIS,SVisitors));
  const [incidents, setIncidents] = useState<IncidentReport[]>(()=>ld(LS.INC,SIncidents));
  const [importedLogs, setImportedLogs] = useState<ImportedLog[]>(()=>ld('dest_imported_logs',SImportedLogs));
  const [selectedRLog, setSelectedRLog] = useState<ImportedLog|null>(null);
  const [fDest, setFDest] = useState({name:'',cat:'Hiking'as DestCat,diff:'Medium'as Difficulty,gpsLat:0,gpsLng:0,image:'',safety:'',hours:'06:00-18:00',status:'Active'as DestStatus,desc:'',loc:'',contact:'',files:[]as Attachment[]});
  const [fRanger, setFRanger] = useState({name:'',empId:'',contact:'',area:'',trails:'',status:'Available'as RangerStatus,description:'',files:[]as Attachment[]});
  const [fRlog, setFRlog] = useState({rid:'',trail:'',advType:'Hiking',visitors:0,incidents:'',safetyObs:'',wildlifeObs:'',maintReqs:'',notes:'',description:'',date:today(),files:[]as Attachment[]});
  const [fMaint, setFMaint] = useState({did:'',title:'',desc:'',rangerId:'',pri:'Medium'as MaintP,status:'Open'as MaintS,compDate:'',photos:'',cost:0,loc:'',created:today(),files:[]as Attachment[]});
  const [fInv, setFInv] = useState({vendor:'',amount:0,date:today(),cat:'Signage',desc:'',status:'Pending'as'Paid'|'Pending'|'Overdue',did:'',files:[]as Attachment[]});
  const [fExp, setFExp] = useState({vendor:'',amount:0,date:today(),cat:'',desc:'',did:'',iid:'',files:[]as Attachment[]});
  const [fVnd, setFVnd] = useState({name:'',contact:'',email:'',phone:'',cat:'',description:'',files:[]as Attachment[]});
  const [fEvent, setFEvent] = useState({title:'',date:today(),desc:'',type:'Ranger Schedule',allDay:false,files:[]as Attachment[]});
  const [fDoc, setFDoc] = useState({name:'',dest2:'',cat:'',notes:'',file:null as File|null,files:[]as Attachment[]});
  const [fWarn, setFWarn] = useState({title:'',person:'',date:today(),reason:'',file:'',fileName:''});
  const [fFine, setFFine] = useState({title:'',person:'',date:today(),amount:0,reason:'',file:'',fileName:''});
  const [fTask, setFTask] = useState({rangerId:'',trail:'',date:today(),timeSlot:'',notes:''});
  const [fVisitor, setFVisitor] = useState({rangerId:'',rangerName:'',trail:'',date:today(),hikerName:'',nationality:'',contact:'',hikers:1,checkIn:'',checkOut:'',gps:''});
  const [fIncident, setFIncident] = useState({rangerId:'',rangerName:'',trail:'',date:today(),time:'',type:'',severity:'Low'as'Low'|'Medium'|'High'|'Critical',description:'',location:'',actionsTaken:'',reportedBy:un});
  const [rlTab, setRlTab] = useState<'dashboard'|'list'|'profile'>('dashboard');
  const [rlRanger, setRlRanger] = useState('');
  const [rlDateFrom, setRlDateFrom] = useState('');
  const [rlDateTo, setRlDateTo] = useState('');
  const [rlStatus, setRlStatus] = useState('');
  const [rlNationality, setRlNationality] = useState('');
  const [rlTeamLeader, setRlTeamLeader] = useState('');
  const [profileRanger, setProfileRanger] = useState<string|null>(null);

  useEffect(()=>{sv(LS.D,ds)},[ds]);useEffect(()=>{sv(LS.R,rs)},[rs]);useEffect(()=>{sv(LS.RL,rls)},[rls]);
  useEffect(()=>{sv(LS.M,ms)},[ms]);useEffect(()=>{sv(LS.I,ivs)},[ivs]);useEffect(()=>{sv(LS.E,exs)},[exs]);
  useEffect(()=>{sv(LS.V,vns)},[vns]);useEffect(()=>{sv(LS.CE,evs)},[evs]);useEffect(()=>{sv(LS.DOC,dcs)},[dcs]);
  useEffect(()=>{sv('dest_warnings',warns)},[warns]);useEffect(()=>{sv('dest_fines',fines)},[fines]);
  useEffect(()=>{sv(LS.T,tasks)},[tasks]);useEffect(()=>{sv(LS.VIS,visitors)},[visitors]);useEffect(()=>{sv(LS.INC,incidents)},[incidents]);useEffect(()=>{sv('dest_imported_logs',importedLogs)},[importedLogs]);
  useEffect(()=>{setF1('');setF2('');setFq('');setSD(null);setSM(null)},[tab]);

  const st2=useMemo(()=>{
    const td2=ds.length;const tr=rs.length;const ad=ds.filter(d=>d.status==='Active').length;
    const om=ms.filter(m=>m.status!=='Completed'&&m.status!=='Cancelled').length;
    const mex=exs.reduce((s,e)=>s+e.amount,0);const cm=ms.filter(m=>m.status==='Completed').length;
    const ue=evs.filter(e=>e.date>=today()).length;const pi=ivs.filter(i=>i.status==='Pending').length;
    const ti=ivs.reduce((s,i)=>s+i.amount,0);
    let at=0;let atc=0;ms.filter(m=>m.status==='Completed'&&m.compDate).forEach(m=>{at+=new Date(m.compDate).getTime()-new Date(m.created).getTime();atc++});
    const avg=atc?Math.round(at/(atc*86400000)):0;
    return{td2,tr,ad,om,mex,cm,ue,pi,ti,avg,tm:ms.length};
  },[ds,rs,ms,exs,ivs,evs]);

  const tabs:{id:DTab;l:string;ic:string}[]=[
    {id:'dashboard',l:'Dashboard',ic:''},{id:'destinations',l:'Destinations',ic:''},
    {id:'rangers',l:'Rangers',ic:''},{id:'maintenance',l:'Maintenance',ic:''},
    {id:'finance',l:'Finance',ic:''},{id:'calendar',l:'Calendar',ic:''},
    {id:'documents',l:'Documents',ic:''},
    {id:'warnings',l:'Warnings',ic:''},{id:'fines',l:'Fines',ic:''},
  ];

  return(<div>
    <ModuleHeader moduleId="destination">
      <div style={{ display: 'flex', gap: 14 }}>
        <div style={{ borderLeft: '2px solid #4B471A30', paddingLeft: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#4B471A' }}>{st2.td2}</div>
          <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Destinations</div>
        </div>
        <div style={{ borderLeft: '2px solid #4B471A30', paddingLeft: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#005172' }}>{st2.tr}</div>
          <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Rangers</div>
        </div>
        <div style={{ borderLeft: '2px solid #4B471A30', paddingLeft: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#1A6B4A' }}>{st2.ad}</div>
          <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Active</div>
        </div>
        <div style={{ borderLeft: '2px solid #4B471A30', paddingLeft: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#EA580C' }}>{st2.om}</div>
          <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Open Tasks</div>
        </div>
      </div>
    </ModuleHeader>
    <div style={{display:'flex',gap:20}}>
      <nav className="module-nav">
        <div className="mn-label">Destination</div>
        {tabs.map(t => (
          <div key={t.id} className={`mn-item${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
              {t.id === 'dashboard' && <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>}
              {t.id === 'destinations' && <><path d="M2 17l6-10 4 6 3-4 5 8" /></>}
              {t.id === 'rangers' && <><circle cx="10" cy="7" r="3" /><path d="M5 17c0-3 2-6 5-6s5 3 5 6" /></>}
              {t.id === 'maintenance' && <><path d="M16 5l-7 7" /><path d="M5 11l4 4" /><circle cx="16" cy="5" r="3" /><circle cx="5" cy="11" r="3" /></>}
              {t.id === 'finance' && <><rect x="3" y="7" width="14" height="10" rx="1" /><circle cx="10" cy="11" r="2" /><path d="M3 7V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v2" /></>}
              {t.id === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              {t.id === 'documents' && <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5" /></>}
              {t.id === 'warnings' && <><circle cx="10" cy="10" r="7" /><path d="M10 6v4" /><circle cx="10" cy="13.5" r=".7" fill="currentColor" stroke="none" /></>}
              {t.id === 'fines' && <><path d="M3 17l14-7L3 3l3 7-3 7z" /></>}
            </svg>
            <span>{t.l}</span>
          </div>
        ))}
      </nav>
      <div style={{flex:1,minWidth:0}}>

    {/* === DASHBOARD === */}
    {tab==='dashboard'&&(<>
      <DeptEmployees dept="Destination" />
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12}}>
        <div style={{fontSize:18,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Destination Overview</div>
        <div style={{display:'flex',gap:6}}>
          <button className="btn-sm" style={{background:'rgba(161,92,47,0.12)',color:'#A15C2F',border:'1px solid rgba(161,92,47,0.2)',borderRadius:20,padding:'4px 14px',fontSize:11,fontWeight:600,cursor:'pointer'}} onClick={()=>setTab('destinations')}>Destinations</button>
          <button className="btn-sm" style={{background:'rgba(0,81,114,0.12)',color:'#005172',border:'1px solid rgba(0,81,114,0.2)',borderRadius:20,padding:'4px 14px',fontSize:11,fontWeight:600,cursor:'pointer'}} onClick={()=>setTab('maintenance')}>Maintenance</button>
          <button className="btn-sm" style={{background:'rgba(26,107,74,0.12)',color:'#1A6B4A',border:'1px solid rgba(26,107,74,0.2)',borderRadius:20,padding:'4px 14px',fontSize:11,fontWeight:600,cursor:'pointer'}} onClick={()=>setTab('finance')}>Finance</button>
        </div>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:12,marginBottom:16}}>
        {[
          {l:'Total Destinations',v:st2.td2,ic:'M2 17l6-10 4 6 3-4 5 8',c:'#3C3625',bg:'#F7EFDD',onclick:()=>setTab('destinations')},
          {l:'Active Trails',v:st2.ad,ic:'M14 6l-6 6-3-3M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',c:'#1A6B4A',bg:'#E4F2EA',onclick:()=>setTab('destinations')},
          {l:'Total Rangers',v:st2.tr,ic:'M10 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5 17c0-3 2-6 5-6s5 3 5 6',c:'#005172',bg:'#DFEEF3',onclick:()=>setTab('rangers')},
          {l:'Open Maintenance',v:st2.om,ic:'M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM10 6v5l3 2',c:'#A85622',bg:'#F3E3DC',onclick:()=>setTab('maintenance')},
          {l:'Monthly Expenses',v:'AED '+num(st2.mex),ic:'M3 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zM10 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',c:'#6E6A28',bg:'#F7EFDD',onclick:()=>setTab('finance')},
          {l:'Pending Invoices',v:st2.pi,ic:'M6 2a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6l-4-4H6zM10 10h3M10 13h3',c:'#C53030',bg:'#FCE8E8',onclick:()=>setTab('finance')}
        ].map(k=>(
          <div key={k.l} onClick={k.onclick} style={{cursor:'pointer',background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8}}>
              <div style={{width:28,height:28,borderRadius:7,background:k.bg,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                <svg viewBox="0 0 20 20" fill="none" stroke={k.c} strokeWidth="1.5" style={{width:14,height:14}}><path d={k.ic}/></svg>
              </div>
              <span style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>{k.l}</span>
            </div>
            <div style={{fontSize:20,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.2,letterSpacing:'-0.4px'}}>{k.v}</div>
          </div>
        ))}
      <BudgetSummaryCard dept="Destination" />
      </div>
      <div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:4,marginBottom:12}}>
          <div>
            <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Destinations & Maintenance</div>
            <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Overview of trails, tasks and crew</div>
          </div>
        </div>
        <div className="panel-row">
          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
            <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:10}}>Destinations by Category</div>
            {CATS.map(c=>{
              const cnt=ds.filter(d=>d.cat===c).length;
              const pct=ds.length?Math.round((cnt/ds.length)*100)+'%':'0%';
              return (
                <div key={c} style={{marginBottom:8}}>
                  <div style={{display:'flex',justifyContent:'space-between',fontSize:11,marginBottom:2}}>
                    <span>{c}</span>
                    <span style={{fontWeight:700,color:catC(c)}}>{cnt}</span>
                  </div>
                  <div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}>
                    <div style={{height:'100%',width:pct,background:catC(c),borderRadius:2}} />
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
            <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:10}}>Maintenance Status</div>
            {[{l:'Open',c:'#EA580C'},{l:'In Progress',c:'#2563EB'},{l:'Completed',c:'#1A6B4A'},{l:'Cancelled',c:'#C53030'}].map(s=>{
              const cnt=ms.filter(m=>m.status===s.l).length;
              const pct=ms.length?Math.round((cnt/ms.length)*100)+'%':'0%';
              return (
                <div key={s.l} style={{marginBottom:8}}>
                  <div style={{display:'flex',justifyContent:'space-between',fontSize:11,marginBottom:2}}>
                    <span>{s.l}</span>
                    <span style={{fontWeight:700,color:s.c}}>{cnt}</span>
                  </div>
                  <div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}>
                    <div style={{height:'100%',width:pct,background:s.c,borderRadius:2}} />
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
            <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:10}}>Ranger Availability</div>
            {RSTAT.map(s=>{
              const cnt=rs.filter(r=>r.status===s).length;
              const pct=rs.length?Math.round((cnt/rs.length)*100)+'%':'0%';
              return (
                <div key={s} style={{marginBottom:8}}>
                  <div style={{display:'flex',justifyContent:'space-between',fontSize:11,marginBottom:2}}>
                    <span>{s}</span>
                    <span style={{fontWeight:700,color:stC(s)}}>{cnt}</span>
                  </div>
                  <div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}>
                    <div style={{height:'100%',width:pct,background:stC(s),borderRadius:2}} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:4,marginBottom:12}}>
          <div>
            <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Finance & Events</div>
            <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Upcoming events, invoices and vendors</div>
          </div>
        </div>
        <div className="panel-row">
          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
            <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:10}}>Upcoming Events</div>
            {(()=>{const ue=evs.filter(x=>x.date>=today()).sort((a,b)=>a.date.localeCompare(b.date));return ue.length>0?ue.slice(0,5).map(e=>(
              <div key={e.id} style={{display:'flex',alignItems:'center',gap:8,padding:'6px 0',borderBottom:'1px solid rgba(161,92,47,0.07)'}}>
                <div style={{width:32,height:32,borderRadius:8,background:'rgba(0,81,114,0.1)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  <svg viewBox="0 0 20 20" fill="none" stroke="#005172" strokeWidth="1.5" style={{width:14,height:14}}><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v3M13 2v3"/></svg>
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:11,fontWeight:600,color:'#3C3625'}}>{e.title}</div>
                  <div style={{fontSize:9,color:'#8A8670'}}>{e.date} · {e.type}</div>
                </div>
              </div>
            )):<div style={{fontSize:11,color:'#8A8670',textAlign:'center',padding:12}}>No upcoming events</div>;})()}
          </div>
          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
            <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:10}}>Pending Invoices</div>
            {(()=>{const pi=ivs.filter(x=>x.status==='Pending');return pi.length>0?pi.map(i=>(
              <div key={i.id} style={{display:'flex',alignItems:'center',gap:8,padding:'6px 0',borderBottom:'1px solid rgba(161,92,47,0.07)'}}>
                <div style={{width:32,height:32,borderRadius:8,background:'rgba(168,86,34,0.1)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  <svg viewBox="0 0 20 20" fill="none" stroke="#A85622" strokeWidth="1.5" style={{width:14,height:14}}><rect x="3" y="7" width="14" height="10" rx="1"/><path d="M9 10h6M9 13h4"/></svg>
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:11,fontWeight:600,color:'#3C3625'}}>{i.vendor}</div>
                  <div style={{fontSize:9,color:'#8A8670'}}>AED {num(i.amount)} · {i.date}</div>
                </div>
                {bg(i.status)}
              </div>
            )):<div style={{fontSize:11,color:'#8A8670',textAlign:'center',padding:12}}>No pending invoices</div>;})()}
          </div>
          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
            <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:10}}>Recent Vendor Activity</div>
            {(()=>{const recent=exs.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);return recent.length>0?recent.map(e=>(
              <div key={e.id} style={{display:'flex',alignItems:'center',gap:8,padding:'6px 0',borderBottom:'1px solid rgba(161,92,47,0.07)'}}>
                <div style={{width:32,height:32,borderRadius:8,background:'rgba(110,106,40,0.1)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  <svg viewBox="0 0 20 20" fill="none" stroke="#6E6A28" strokeWidth="1.5" style={{width:14,height:14}}><rect x="3" y="7" width="14" height="10" rx="1"/><circle cx="10" cy="11" r="2"/><path d="M3 7V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v2"/></svg>
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:11,fontWeight:600,color:'#3C3625'}}>{e.vendor}</div>
                  <div style={{fontSize:9,color:'#8A8670'}}>AED {num(e.amount)} · {e.cat}</div>
                </div>
              </div>
            )):<div style={{fontSize:11,color:'#8A8670',textAlign:'center',padding:12}}>No recent activity</div>;})()}
          </div>
        </div>
      </div>
    </>)}

    {/* === DESTINATIONS === */}
    {tab==='destinations'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f1} onChange={e=>setF1(e.target.value)}><option value=''>All Categories</option>{CATS.map(c=><option key={c}>{c}</option>)}</select>
          <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f2} onChange={e=>setF2(e.target.value)}><option value=''>All Status</option><option>Active</option><option>Inactive</option></select>
          <input className='form-input' style={{width:160,padding:'4px 8px',fontSize:11}} placeholder='Search...' value={fq} onChange={e=>setFq(e.target.value)}/>
        </div>
        <button className='btn-primary' onClick={()=>setSf(p=>({...p,dest:true}))}>+ Add Destination</button>
      </div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
          <th style={th}>ID</th><th style={th}>Name</th><th style={th}>Category</th><th style={{...th,textAlign:'center'}}>Difficulty</th><th style={{...th,textAlign:'center'}}>GPS</th><th style={{...th,textAlign:'center'}}>Status</th><th style={{...th,textAlign:'center'}}>Hours</th><th style={{...th,textAlign:'center'}}>Actions</th>
        </tr></thead>
        <tbody>{ds.filter(d=>(!f1||d.cat===f1)&&(!f2||d.status===f2)&&(!fq||d.name.toLowerCase().includes(fq)||d.loc.toLowerCase().includes(fq))).map(d=>(<tr key={d.id} style={{borderBottom:'1px solid var(--border)'}}>
          <td style={td}><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:9}}>{d.id}</span></td>
          <td style={td}><strong>{d.name}</strong><div style={{fontSize:9,color:'var(--text-sub)'}}>{d.loc}</div></td>
          <td style={td}>{bg(d.cat,catC(d.cat))}</td>
          <td style={{...td,textAlign:'center'}}>{bg(d.diff,diffC(d.diff))}</td>
          <td style={{...td,textAlign:'center',fontSize:10}}>{d.gpsLat.toFixed(3)}, {d.gpsLng.toFixed(3)}</td>
          <td style={{...td,textAlign:'center'}}>{bg(d.status)}</td>
          <td style={{...td,textAlign:'center',fontSize:10}}>{d.hours}</td>
          <td style={{...td,textAlign:'center'}}>
            <button className='btn-sm' style={{background:'#005172',color:'#fff',marginRight:4}} onClick={()=>{setSD(sD===d.id?null:d.id)}}>{sD===d.id?'−':'+'}</button>
            <button className='btn-sm' style={{background:'#C53030',color:'#fff'}} onClick={()=>{if(confirm('Delete this destination?'))setDs(prev=>prev.filter(x=>x.id!==d.id))}}></button>
          </td>
        </tr>))}</tbody></table></div>
      {sD&&(()=>{const d=ds.find(x=>x.id===sD);if(!d)return null;return(
        <div className='modal-overlay' onClick={()=>setSD(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:16,padding:20}}>
          <div style={{display:'flex',justifyContent:'space-between',marginBottom:14}}><div><strong style={{fontSize:16}}>{d.name}</strong><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:10,marginLeft:8}}>{d.id}</span></div><button onClick={()=>setSD(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:18,color:'var(--text-sub)'}}></button></div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6,fontSize:12,marginBottom:12}}>
            <div><strong>Category:</strong> {bg(d.cat,catC(d.cat))}</div><div><strong>Difficulty:</strong> {bg(d.diff,diffC(d.diff))}</div>
            <div><strong>Location:</strong> {d.loc}</div><div><strong>Contact:</strong> {d.contact}</div>
            <div><strong>GPS:</strong> {d.gpsLat}, {d.gpsLng}</div><div><strong>Hours:</strong> {d.hours}</div>
            <div><strong>Status:</strong> {bg(d.status)}</div>
          </div>
          <div style={{marginBottom:8}}><strong style={{fontSize:12}}>Description</strong><p style={{fontSize:11,margin:'4px 0',color:'var(--text-sub)'}}>{d.desc}</p></div>
          <div style={{marginBottom:8}}><strong style={{fontSize:12}}>Safety Info</strong><p style={{fontSize:11,margin:'4px 0',color:'var(--text-sub)'}}>{d.safety}</p></div>
        </div></div>)})()}</div>)}

    {/* === RANGERS === */}
    {tab==='rangers'&&(()=>{
      const allAreas = [...new Set(rs.map(r => r.area).filter(Boolean))];
      const onDuty = rs.filter(r => r.status === 'On Duty').length;
      const available = rs.filter(r => r.status === 'Available').length;
      const offDuty = rs.filter(r => r.status === 'Off Duty').length;
      const isAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager' || un === 'Mustafa Ahmed Bakhsh';
      const pendingApprovals = rls.filter(l => l.status === 'Pending').length;
      const todayTasks = tasks.filter(t => t.date === today()).length;
      const todayIncidents = incidents.filter(i => i.date === today()).length;
      const todayVisitors = visitors.filter(v => v.date === today()).reduce((s,v)=>s+v.hikers,0);
      return (<div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 42, height: 42, borderRadius: 12, background: 'linear-gradient(135deg,#4B471A,#6E6A28)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', boxShadow: '0 4px 12px rgba(75,71,26,0.25)' }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="22" height="22"><path d="M12 3l7 4v5c0 5-7 9-7 9s-7-4-7-9V7l7-4z"/></svg></div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, color: '#3C3625' }}>Ranger Operations</div>
              <div style={{ fontSize: 10, color: '#8C9A9E', marginTop: 1 }}>Trail monitoring & patrol management</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {(['dashboard','rangers','tasks','reports','visitors','incidents','approvals','rlogs'] as const).map(t => (
              <button key={t} className={`btn-sm`} style={{ background: rSub === t ? '#4B471A' : 'var(--input-bg)', color: rSub === t ? '#fff' : 'var(--text-main)', fontSize: 10, padding: '4px 8px' }} onClick={() => setRSub(t)}>{t.charAt(0).toUpperCase()+t.slice(1)}{t==='approvals'&&pendingApprovals>0?` (${pendingApprovals})`:''}</button>
            ))}
          </div>
        </div>

        {rSub === 'dashboard' ? (<>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
            <div className="kpi-card k1"><div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/></svg></div></div><div className="kpi-label">Total Rangers</div><div className="kpi-value">{rs.length}</div></div>
            <div className="kpi-card k2"><div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3l7 4v5c0 5-7 9-7 9s-7-4-7-9V7l7-4z"/></svg></div></div><div className="kpi-label">On Duty</div><div className="kpi-value">{onDuty}</div></div>
            <div className="kpi-card k3"><div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 12l2.5 2.5L15 9"/><circle cx="12" cy="12" r="9"/></svg></div></div><div className="kpi-label">Available</div><div className="kpi-value">{available}</div></div>
            <div className="kpi-card k4"><div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3v1m0 16v1M3 12h1m16 0h1M5.6 5.6l.7.7m12.1-.7l-.7.7"/><circle cx="12" cy="12" r="3"/></svg></div></div><div className="kpi-label">Off Duty</div><div className="kpi-value">{offDuty}</div></div>
            <div className="kpi-card k5"><div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div></div><div className="kpi-label">Today's Tasks</div><div className="kpi-value">{todayTasks}</div></div>
            <div className="kpi-card k6"><div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 21s7-5.2 7-11a7 7 0 00-14 0c0 5.8 7 11 7 11z"/><circle cx="12" cy="10" r="2"/></svg></div></div><div className="kpi-label">Areas Covered</div><div className="kpi-value">{allAreas.length}</div></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
            <div className="kpi-card k1" style={{borderTop:'3px solid var(--teal)'}}><div className="kpi-top"><div className="kpi-icon" style={{background:'#DFEEF3',color:'var(--teal)'}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></div></div><div className="kpi-label">Reports Pending</div><div className="kpi-value">{pendingApprovals}</div></div>
            <div className="kpi-card k3" style={{borderTop:'3px solid var(--success)'}}><div className="kpi-top"><div className="kpi-icon" style={{background:'#E4F2EA',color:'var(--success)'}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg></div></div><div className="kpi-label">Today's Visitors</div><div className="kpi-value">{todayVisitors}</div></div>
            <div className="kpi-card k5" style={{borderTop:'3px solid var(--rust)'}}><div className="kpi-top"><div className="kpi-icon" style={{background:'#F3E3DC',color:'var(--rust)'}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.29 3.86l-8.1 14c-.6 1.04.15 2.14 1.21 2.14h16.2c1.06 0 1.81-1.1 1.21-2.14l-8.1-14c-.6-1.04-1.82-1.04-2.42 0z"/></svg></div></div><div className="kpi-label">Incidents Today</div><div className="kpi-value">{todayIncidents}</div></div>
            <div className="kpi-card k6" style={{borderTop:'3px solid var(--teal-light)'}}><div className="kpi-top"><div className="kpi-icon" style={{background:'#E4EEF0',color:'var(--teal-light)'}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M8 2v4"/><path d="M16 2v4"/><path d="M2 10h20"/></svg></div></div><div className="kpi-label">Completed Tasks</div><div className="kpi-value">{tasks.filter(t=>t.status==='Completed').length}</div></div>
          </div>
          <div className='section-label' style={{ marginBottom: 8 }}>Recent Activity</div>
          <div className='table-wrap'><table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
              <th style={th}>Date</th><th style={th}>Ranger</th><th style={th}>Trail</th><th style={th}>Visitors</th><th style={th}>Status</th><th style={th}>Notes</th>
            </tr></thead>
            <tbody>{rls.slice(0, 10).map(l => {
              const r = rs.find(x => x.id === l.rid);
              return (
                <tr key={l.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{...td,fontSize:10}}>{l.date}</td>
                  <td style={td}><span style={{fontSize:10}}>{r?.name||'—'}</span></td>
                  <td style={td}>{l.trail}</td>
                  <td style={{...td,textAlign:'center'}}>{l.visitors}</td>
                  <td style={td}>{l.status==='Approved'?<span className='badge badge-green' style={{fontSize:9}}>Approved</span>:l.status==='Rejected'?<span className='badge badge-red' style={{fontSize:9}}>Rejected</span>:<span className='badge badge-gold' style={{fontSize:9}}>Pending</span>}</td>
                  <td style={{...td,fontSize:10,color:'var(--text-sub)'}}>{l.safetyObs||'—'}</td>
                </tr>
              );
            })}</tbody></table></div>
        </>) : rSub === 'rangers' ? (<>
          <div style={{display:'flex',gap:8,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
            <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f1} onChange={e=>setF1(e.target.value)}><option value=''>All Status</option>{RSTAT.map(s=><option key={s}>{s}</option>)}</select>
            <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={areaFilter} onChange={e=>setAreaFilter(e.target.value)}><option value=''>All Areas</option>{allAreas.map(a=><option key={a}>{a}</option>)}</select>
            {isAdmin && <button className='btn-primary' onClick={()=>setSf(p=>({...p,ranger:true}))}>+ Add Ranger</button>}
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(260px, 1fr))',gap:12,marginBottom:16}}>
            {rs.filter(r=>(!f1||r.status===f1)&&(!areaFilter||r.area===areaFilter)).map(r=>{
              const logs=rls.filter(l=>l.rid===r.id);
              const totalVisitors=logs.reduce((s,l)=>s+l.visitors,0);
              return(<div key={r.id} className='card' style={{borderLeft:'3px solid '+stC(r.status),padding:14}}>
                <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:10}}>
                  <div style={{width:40,height:40,borderRadius:'50%',background:'linear-gradient(135deg,#4B471A,#6E6A28)',display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontWeight:700,fontSize:14}}>{r.name.split(' ').slice(0,2).map(w=>w[0]).join('')}</div>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:700,fontSize:13}}>{r.name}</div>
                    <div style={{fontSize:10,color:'#8C9A9E'}}>{r.empId} · {r.contact}</div>
                  </div>
                  <select className='form-select' style={{padding:'2px 4px',fontSize:10,width:95}} value={r.status} onChange={e=>setRs(prev=>prev.map(x=>x.id===r.id?{...x,status:e.target.value as RangerStatus}:x))}>{RSTAT.map(s=><option key={s}>{s}</option>)}</select>
                </div>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:4,fontSize:11,marginBottom:6}}>
                  <div><strong>Area:</strong> {r.area}</div>
                  <div><strong>Trails:</strong> {r.trails}</div>
                  <div><strong>Logs:</strong> {logs.length}</div>
                  <div><strong>Visitors:</strong> {totalVisitors}</div>
                </div>
                <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>{bg(r.status)}{logs.length>0&&<span style={{fontSize:9,color:'#8C9A9E',padding:'2px 6px'}}>Last: {logs[0].date}</span>}</div>
              </div>);
            })}
          </div>
        </>) : rSub === 'tasks' ? (<>
          {isAdmin && <div style={{marginBottom:16}}>
            <div className='section-label' style={{marginBottom:8}}>Assign New Task</div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
              <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={fTask.rangerId} onChange={e=>setFTask(p=>({...p,rangerId:e.target.value}))}><option value=''>Select Ranger</option>{rs.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
              <input className='form-input' style={{width:140,fontSize:11,padding:'4px 8px'}} value={fTask.trail} onChange={e=>setFTask(p=>({...p,trail:e.target.value}))} placeholder='Trail name'/>
              <input className='form-input' type='date' style={{width:130,fontSize:11,padding:'4px 8px'}} value={fTask.date} onChange={e=>setFTask(p=>({...p,date:e.target.value}))}/>
              <input className='form-input' style={{width:100,fontSize:11,padding:'4px 8px'}} value={fTask.timeSlot} onChange={e=>setFTask(p=>({...p,timeSlot:e.target.value}))} placeholder='07:00-10:00'/>
              <input className='form-input' style={{width:140,fontSize:11,padding:'4px 8px'}} value={fTask.notes} onChange={e=>setFTask(p=>({...p,notes:e.target.value}))} placeholder='Notes'/>
              <button className='btn-primary' onClick={()=>{if(!fTask.rangerId||!fTask.trail)return;setTasks(prev=>[{id:'TASK-'+uid(),...fTask,status:'Assigned',assignedBy:un},...prev]);setFTask({rangerId:'',trail:'',date:today(),timeSlot:'',notes:''})}}>Assign</button>
            </div>
          </div>}
          <div className='section-label' style={{marginBottom:8}}>Today's Assignments</div>
          <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
              <th style={th}>Ranger</th><th style={th}>Trail</th><th style={th}>Date</th><th style={th}>Time</th><th style={{...th,textAlign:'center'}}>Status</th><th style={th}>Assigned By</th><th style={th}>Notes</th>
            </tr></thead>
            <tbody>{tasks.map(t=>{const r=rs.find(x=>x.id===t.rangerId);return(<tr key={t.id} style={{borderBottom:'1px solid var(--border)'}}>
              <td style={td}><span style={{fontSize:10}}>{r?.name||'—'}</span></td>
              <td style={td}>{t.trail}</td>
              <td style={{...td,fontSize:10}}>{t.date}</td>
              <td style={{...td,fontSize:10}}>{t.timeSlot}</td>
              <td style={{...td,textAlign:'center'}}>{t.status==='Completed'?<span className='badge badge-green' style={{fontSize:9}}>Completed</span>:t.status==='Missed'?<span className='badge badge-red' style={{fontSize:9}}>Missed</span>:t.status==='In Progress'?<span className='badge badge-blue' style={{fontSize:9}}>In Progress</span>:<span className='badge badge-gold' style={{fontSize:9}}>Assigned</span>}</td>
              <td style={{...td,fontSize:10}}>{t.assignedBy}</td>
              <td style={{...td,fontSize:10,color:'var(--text-sub)'}}>{t.notes||'—'}</td>
            </tr>);})}</tbody></table></div>
          {isAdmin&&<div style={{marginTop:8,display:'flex',gap:6,flexWrap:'wrap'}}>
            <button className='btn-sm' style={{background:'#005172',color:'#fff'}} onClick={()=>setTasks(prev=>prev.map(t=>t.date===today()?{...t,status:'Assigned'}:t))}>Auto-Assign Today</button>
          </div>}
        </>) : rSub === 'reports' ? (<>
          <div style={{display:'flex',gap:6,marginBottom:12,flexWrap:'wrap'}}>
            <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f1} onChange={e=>setF1(e.target.value)}><option value=''>All</option><option value='Pending'>Pending</option><option value='Approved'>Approved</option><option value='Rejected'>Rejected</option></select>
            <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={areaFilter} onChange={e=>setAreaFilter(e.target.value)}><option value=''>All Areas</option>{allAreas.map(a=><option key={a}>{a}</option>)}</select>
            <button className='btn-sm' style={{background:'#A85622',color:'#fff'}} onClick={()=>setSf(p=>({...p,rlog:true}))}>+ Submit Report</button>
          </div>
          <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
              <th style={th}>Date</th><th style={th}>Ranger</th><th style={th}>Trail</th><th style={th}>Type</th><th style={{...th,textAlign:'center'}}>Visitors</th><th style={{...th,textAlign:'center'}}>Status</th><th style={th}>Incidents</th><th style={th}>Observations</th>
            </tr></thead>
            <tbody>{rls.filter(l=>!f1||l.status===f1||(f1==='Pending'&&(!l.status||l.status==='Pending'))).filter(l=>!areaFilter||rs.find(r=>r.id===l.rid)?.area===areaFilter).map(l=>{
              const r=rs.find(x=>x.id===l.rid);
              return(<tr key={l.id} style={{borderBottom:'1px solid var(--border)'}}>
                <td style={{...td,fontSize:10}}>{l.date}</td>
                <td style={td}>{l.submittedBy||r?.name||'—'}</td>
                <td style={td}>{l.trail}</td>
                <td style={td}>{bg(l.advType,catC(l.advType))}</td>
                <td style={{...td,textAlign:'center'}}>{l.visitors}</td>
                <td style={{...td,textAlign:'center'}}>{l.status==='Approved'?<span className='badge badge-green' style={{fontSize:9}}>Approved</span>:l.status==='Rejected'?<span className='badge badge-red' style={{fontSize:9}}>Rejected</span>:<span className='badge badge-gold' style={{fontSize:9}}>Pending</span>}</td>
                <td style={{...td,fontSize:10,color:l.incidents&&l.incidents!=='None'?'#DC2626':'inherit'}}>{l.incidents||'—'}</td>
                <td style={{...td,fontSize:10,color:'var(--text-sub)'}}>{l.safetyObs||l.wildlifeObs||'—'}</td>
              </tr>);
            })}</tbody></table></div>
        </>) : rSub === 'visitors' ? (<>
          <div style={{display:'flex',gap:6,marginBottom:12,flexWrap:'wrap'}}>
            <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f1} onChange={e=>setF1(e.target.value)}><option value=''>All Rangers</option>{rs.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
            <input className='form-input' type='date' style={{width:130,fontSize:11,padding:'4px 8px'}} value={f2} onChange={e=>setF2(e.target.value)}/>
            {isAdmin&&<button className='btn-sm' style={{background:'#1A6B4A',color:'#fff'}} onClick={()=>setSf(p=>({...p,visitor:true}))}>+ Add Visitor Record</button>}
          </div>
          <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
              <th style={th}>Date</th><th style={th}>Hiker</th><th style={th}>Nationality</th><th style={{...th,textAlign:'center'}}>Hikers</th><th style={th}>Trail</th><th style={th}>Ranger</th><th style={th}>Check In</th><th style={th}>Check Out</th>
            </tr></thead>
            <tbody>{visitors.filter(v=>!f1||v.rangerId===f1).filter(v=>!f2||v.date===f2).map(v=>(
              <tr key={v.id} style={{borderBottom:'1px solid var(--border)'}}>
                <td style={{...td,fontSize:10}}>{v.date}</td>
                <td style={td}>{v.hikerName}</td>
                <td style={td}>{v.nationality}</td>
                <td style={{...td,textAlign:'center',fontWeight:700}}>{v.hikers}</td>
                <td style={td}>{v.trail}</td>
                <td style={td}>{v.rangerName}</td>
                <td style={{...td,fontSize:10}}>{v.checkIn}</td>
                <td style={{...td,fontSize:10}}>{v.checkOut}</td>
              </tr>
            ))}</tbody></table></div>
        </>) : rSub === 'incidents' ? (<>
          <div style={{display:'flex',gap:6,marginBottom:12,flexWrap:'wrap'}}>
            <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f1} onChange={e=>setF1(e.target.value)}><option value=''>All Severity</option><option>Low</option><option>Medium</option><option>High</option><option>Critical</option></select>
            <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f2} onChange={e=>setF2(e.target.value)}><option value=''>All Status</option><option>Open</option><option>In Progress</option><option>Resolved</option></select>
            <button className='btn-sm' style={{background:'#DC2626',color:'#fff'}} onClick={()=>setSf(p=>({...p,incident:true}))}>+ Report Incident</button>
          </div>
          <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
              <th style={th}>Date</th><th style={th}>Ranger</th><th style={th}>Trail</th><th style={th}>Type</th><th style={{...th,textAlign:'center'}}>Severity</th><th style={th}>Description</th><th style={{...th,textAlign:'center'}}>Status</th><th style={th}>Actions</th>
            </tr></thead>
            <tbody>{incidents.filter(i=>!f1||i.severity===f1).filter(i=>!f2||i.status===f2).map(inc=>(
              <tr key={inc.id} style={{borderBottom:'1px solid var(--border)'}}>
                <td style={{...td,fontSize:10}}>{inc.date}</td>
                <td style={td}>{inc.rangerName}</td>
                <td style={td}>{inc.trail}</td>
                <td style={td}>{inc.type}</td>
                <td style={{...td,textAlign:'center'}}><span className={`badge ${inc.severity==='Critical'||inc.severity==='High'?'badge-red':inc.severity==='Medium'?'badge-gold':'badge-green'}`} style={{fontSize:9}}>{inc.severity}</span></td>
                <td style={{...td,fontSize:10,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{inc.description}</td>
                <td style={{...td,textAlign:'center'}}>{inc.status==='Resolved'?<span className='badge badge-green' style={{fontSize:9}}>Resolved</span>:inc.status==='In Progress'?<span className='badge badge-blue' style={{fontSize:9}}>In Progress</span>:<span className='badge badge-gold' style={{fontSize:9}}>Open</span>}</td>
                <td style={{...td,textAlign:'center'}}>{isAdmin&&inc.status!=='Resolved'?<button className='btn-sm' style={{background:'#1A6B4A',color:'#fff',fontSize:9,padding:'2px 6px'}} onClick={()=>setIncidents(prev=>prev.map(x=>x.id===inc.id?{...x,status:'Resolved' as const}:x))}>Resolve</button>:'—'}</td>
              </tr>
            ))}</tbody></table></div>
        </>) : rSub === 'approvals' ? (<>
          {isAdmin ? (<>
            <div className='section-label' style={{marginBottom:8}}>Pending Approvals ({pendingApprovals})</div>
            <div style={{display:'grid',gap:10}}>
              {rls.filter(l=>l.status==='Pending'||!l.status).map(l=>{const r=rs.find(x=>x.id===l.rid);return(
                <div key={l.id} className='card' style={{padding:14,display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8}}>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:700,fontSize:13}}>{l.trail}</div>
                    <div style={{fontSize:10,color:'var(--text-sub)'}}>By {l.submittedBy||r?.name||'—'} on {l.date} · {l.visitors} visitors</div>
                    <div style={{fontSize:10,marginTop:4}}><strong>Observations:</strong> {l.safetyObs||l.wildlifeObs||'None'}</div>
                    {l.incidents&&l.incidents!=='None'&&<div style={{fontSize:10,color:'#DC2626'}}><strong>Incidents:</strong> {l.incidents}</div>}
                  </div>
                  <div style={{display:'flex',gap:6}}>
                    <button className='btn-sm' style={{background:'#1A6B4A',color:'#fff'}} onClick={()=>setRls(prev=>prev.map(x=>x.id===l.id?{...x,status:'Approved',approvedBy:un}:x))}>✓ Approve</button>
                    <button className='btn-sm' style={{background:'#DC2626',color:'#fff'}} onClick={()=>{const r=prompt('Rejection reason:');if(r)setRls(prev=>prev.map(x=>x.id===l.id?{...x,status:'Rejected',approvedBy:un,rejectionReason:r}:x))}}>✕ Reject</button>
                  </div>
                </div>
              )})}
              {rls.filter(l=>l.status==='Pending'||!l.status).length===0&&<div style={{textAlign:'center',padding:24,color:'#8C9A9E',fontSize:12}}>No pending approvals</div>}
            </div>
          </>) : <div style={{textAlign:'center',padding:24,color:'#8C9A9E',fontSize:12}}>You do not have approval permissions</div>}
        </>) : rSub === 'rlogs' ? (()=>{
          const teamLeaders = [...new Set(importedLogs.map(l=>l.teamLeader).filter(Boolean))];
          const nationalities = [...new Set(importedLogs.filter(l=>l.nationality!=='Mixed'&&l.nationality!=='—').map(l=>l.nationality))];
          const filtered = importedLogs.filter(l=>(!rlRanger||l.rangerName===rlRanger)&&(!rlDateFrom||l.date>=rlDateFrom)&&(!rlDateTo||l.date<=rlDateTo)&&(!rlStatus||l.status===rlStatus)&&(!rlNationality||l.nationality===rlNationality)&&(!rlTeamLeader||l.teamLeader===rlTeamLeader));
          const totalHikers = importedLogs.reduce((s,l)=>s+l.hikers,0);
          const monthlyData = Array.from({length:12},(_,i)=>{const m=(i+1).toString().padStart(2,'0');return{month:m,count:importedLogs.filter(l=>l.date.slice(5,7)===m).length,hikers:importedLogs.filter(l=>l.date.slice(5,7)===m).reduce((s,l)=>s+l.hikers,0)}});
          const trailStats = [...new Set(importedLogs.map(l=>l.trailName))].map(t=>({trail:t,count:importedLogs.filter(l=>l.trailName===t).length,hikers:importedLogs.filter(l=>l.trailName===t).reduce((s,l)=>s+l.hikers,0)})).sort((a,b)=>b.count-a.count);
          const nations = [...new Set(importedLogs.map(l=>l.nationality))].filter(n=>n!=='Mixed'&&n!=='—').map(n=>({nation:n,count:importedLogs.filter(l=>l.nationality===n).reduce((s,l)=>s+l.hikers,0)})).sort((a,b)=>b.count-a.count);
          return (<div>
            <div style={{display:'flex',gap:4,flexWrap:'wrap',marginBottom:12}}>
              <button className='btn-sm' style={{background:rlTab==='dashboard'?'#4B471A':'var(--input-bg)',color:rlTab==='dashboard'?'#fff':'var(--text-main)',fontSize:10}} onClick={()=>setRlTab('dashboard')}>Dashboard</button>
              <button className='btn-sm' style={{background:rlTab==='list'?'#4B471A':'var(--input-bg)',color:rlTab==='list'?'#fff':'var(--text-main)',fontSize:10}} onClick={()=>setRlTab('list')}>Log List</button>
              <button className='btn-sm' style={{background:rlTab==='profile'?'#4B471A':'var(--input-bg)',color:rlTab==='profile'?'#fff':'var(--text-main)',fontSize:10}} onClick={()=>setRlTab('profile')}>Ranger Profile</button>
            </div>

            {rlTab==='dashboard'&&(<>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(165px, 1fr))',gap:10,marginBottom:14}}>
                <div className='kpi-card k1'><div className='kpi-top'><div className='kpi-icon'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></div></div><div className='kpi-label'>Total Activities</div><div className='kpi-value'>{importedLogs.length}</div></div>
                <div className='kpi-card k2'><div className='kpi-top'><div className='kpi-icon'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg></div></div><div className='kpi-label'>Today's Activities</div><div className='kpi-value'>{importedLogs.filter(l=>l.date===today()).length}</div></div>
                <div className='kpi-card k3'><div className='kpi-top'><div className='kpi-icon'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/></svg></div></div><div className='kpi-label'>Active Rangers</div><div className='kpi-value'>{new Set(importedLogs.filter(l=>l.date===today()).map(l=>l.rangerId)).size}</div></div>
                <div className='kpi-card k4'><div className='kpi-top'><div className='kpi-icon'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg></div></div><div className='kpi-label'>Completed Trails</div><div className='kpi-value'>{new Set(importedLogs.map(l=>l.trailName)).size}</div></div>
                <div className='kpi-card k5'><div className='kpi-top'><div className='kpi-icon'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg></div></div><div className='kpi-label'>Total Hikers</div><div className='kpi-value'>{totalHikers}</div></div>
                <div className='kpi-card k6'><div className='kpi-top'><div className='kpi-icon'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.29 3.86l-8.1 14c-.6 1.04.15 2.14 1.21 2.14h16.2c1.06 0 1.81-1.1 1.21-2.14l-8.1-14c-.6-1.04-1.82-1.04-2.42 0z"/></svg></div></div><div className='kpi-label'>Incidents</div><div className='kpi-value'>{importedLogs.filter(l=>l.incidentReport&&l.incidentReport!=='None').length}</div></div>
              </div>

              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:14}}>
                <div className='card' style={{padding:12}}>
                  <div style={{fontSize:11,fontWeight:700,color:'#4B471A',marginBottom:8,textTransform:'uppercase',letterSpacing:'.04em'}}>Monthly Activity</div>
                  <div style={{display:'flex',alignItems:'flex-end',gap:4,height:80,padding:'4px 0'}}>
                    {monthlyData.map((m,i)=>(<div key={m.month} style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:2}}>
                      <div style={{width:'100%',background:'linear-gradient(to top, #4B471A, #6E6A28)',height:Math.max(4,(m.count/ Math.max(1,...monthlyData.map(x=>x.count)))*70),borderRadius:'4px 4px 0 0',minHeight:4,transition:'height .3s'}}/>
                      <span style={{fontSize:7,color:'#8C9A9E',writingMode:'vertical-lr',textOrientation:'mixed'}}>{['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i]}</span>
                    </div>))}
                  </div>
                </div>
                <div className='card' style={{padding:12}}>
                  <div style={{fontSize:11,fontWeight:700,color:'#4B471A',marginBottom:8,textTransform:'uppercase',letterSpacing:'.04em'}}>Top Trails</div>
                  {trailStats.slice(0,5).map((t,i)=>(<div key={t.trail} style={{display:'flex',alignItems:'center',gap:6,marginBottom:4}}>
                    <span style={{width:14,height:14,borderRadius:'50%',background:['#4B471A','#A85622','#005172','#1A6B4A','#6366F1'][i],display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontSize:7,fontWeight:700}}>{i+1}</span>
                    <span style={{fontSize:10,flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{t.trail}</span>
                    <span style={{fontSize:10,fontWeight:700,color:'#4B471A'}}>{t.hikers}</span>
                  </div>))}
                </div>
              </div>

              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                <div className='card' style={{padding:12}}>
                  <div style={{fontSize:11,fontWeight:700,color:'#4B471A',marginBottom:8,textTransform:'uppercase',letterSpacing:'.04em'}}>Nationality Analysis</div>
                  {nations.slice(0,6).map(n=>(<div key={n.nation} style={{display:'flex',alignItems:'center',gap:6,marginBottom:3}}>
                    <span style={{fontSize:10,minWidth:60}}>{n.nation}</span>
                    <div style={{flex:1,height:12,background:'#DAD7CB',borderRadius:6,overflow:'hidden'}}>
                      <div style={{height:'100%',background:'#005172',borderRadius:6,width:`${Math.min(100,(n.count/Math.max(1,...nations.map(x=>x.count)))*100)}%`,transition:'width .3s'}}/>
                    </div>
                    <span style={{fontSize:9,fontWeight:700,color:'#4B471A',minWidth:24,textAlign:'right'}}>{n.count}</span>
                  </div>))}
                </div>
                <div className='card' style={{padding:12}}>
                  <div style={{fontSize:11,fontWeight:700,color:'#4B471A',marginBottom:8,textTransform:'uppercase',letterSpacing:'.04em'}}>Quick Actions</div>
                  <div style={{display:'flex',flexDirection:'column',gap:6}}>
                    <button className='btn-sm' style={{background:'#005172',color:'#fff',fontSize:10}} onClick={()=>{const inp=document.createElement('input');inp.type='file';inp.accept='.xlsx,.csv,.pdf';inp.onchange=(e)=>{const f=(e.target as HTMLInputElement).files?.[0];if(f){setImportedLogs(prev=>[{id:'IMPLOG-'+uid(),originalFile:f.name,importDate:today(),status:'Imported',rangerName:'New Import',rangerId:'',teamLeader:un,dept:'Rangers',assignedLocation:'',trailName:'',location:'',date:today(),startTime:'',endTime:'',duration:0,hikers:0,visitorName:'',nationality:'',checkIn:'',checkOut:'',incidentReport:'',sosRequest:false,notes:'Imported from '+f.name,rangerRemarks:'',attachments:'',validatedBy:'',validationNotes:''},...prev])}};inp.click()}}>📤 Upload Report from Portal</button>
                    <button className='btn-sm' style={{background:'#A85622',color:'#fff',fontSize:10}} onClick={()=>{const rows=importedLogs.map(l=>[l.date,l.rangerName,l.trailName,l.location,l.hikers,l.nationality,l.status].join(',')).join('\n');const b=new Blob(['Date,Ranger,Trail,Location,Hikers,Nationality,Status\n'+rows],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='ranger_logs_export.csv';a.click()}}>⬇ Export CSV</button>
                    <button className='btn-sm' style={{background:'#1A6B4A',color:'#fff',fontSize:10}} onClick={()=>{const c=confirm('Generate daily report for '+today()+'?');if(c){const dayLogs=importedLogs.filter(l=>l.date===today());alert('Daily Report: '+dayLogs.length+' activities, '+dayLogs.reduce((s,l)=>s+l.hikers,0)+' hikers')}}}>📄 Generate Daily Report</button>
                    <button className='btn-sm' style={{background:'#4B471A',color:'#fff',fontSize:10}} onClick={()=>{const cm=importedLogs.filter(l=>l.date.slice(0,7)===today().slice(0,7));alert('Monthly Report - '+today().slice(0,7)+': '+cm.length+' activities, '+cm.reduce((s,l)=>s+l.hikers,0)+' hikers, '+new Set(cm.map(l=>l.rangerName)).size+' rangers')}}>📊 Generate Monthly Report</button>
                    <button className='btn-sm' style={{background:'#6366F1',color:'#fff',fontSize:10}} onClick={()=>{const cy=importedLogs.filter(l=>l.date.slice(0,4)===today().slice(0,4));alert('Yearly Report - '+today().slice(0,4)+': '+cy.length+' activities, '+cy.reduce((s,l)=>s+l.hikers,0)+' hikers total')}}>📈 Generate Yearly Report</button>
                  </div>
                </div>
              </div>
            </>)}

            {rlTab==='list'&&(<>
              <div style={{display:'flex',gap:6,marginBottom:12,flexWrap:'wrap',alignItems:'center'}}>
                <input className='form-input' type='date' style={{width:130,fontSize:11,padding:'4px 6px'}} value={rlDateFrom} onChange={e=>setRlDateFrom(e.target.value)} placeholder='From'/>
                <input className='form-input' type='date' style={{width:130,fontSize:11,padding:'4px 6px'}} value={rlDateTo} onChange={e=>setRlDateTo(e.target.value)} placeholder='To'/>
                <select className='form-select' style={{width:'auto',padding:'4px 6px',fontSize:11}} value={rlRanger} onChange={e=>setRlRanger(e.target.value)}><option value=''>All Rangers</option>{[...new Set(importedLogs.map(l=>l.rangerName))].map(r=><option key={r}>{r}</option>)}</select>
                <select className='form-select' style={{width:'auto',padding:'4px 6px',fontSize:11}} value={rlTeamLeader} onChange={e=>setRlTeamLeader(e.target.value)}><option value=''>All Team Leaders</option>{teamLeaders.map(t=><option key={t}>{t}</option>)}</select>
                <select className='form-select' style={{width:'auto',padding:'4px 6px',fontSize:11}} value={rlStatus} onChange={e=>setRlStatus(e.target.value)}><option value=''>All Status</option><option>Imported</option><option>Validated</option><option>Approved</option><option>Rejected</option></select>
                <select className='form-select' style={{width:'auto',padding:'4px 6px',fontSize:11}} value={rlNationality} onChange={e=>setRlNationality(e.target.value)}><option value=''>All Nationalities</option>{nationalities.map(n=><option key={n}>{n}</option>)}</select>
                <span style={{fontSize:10,color:'#8C9A9E'}}>{filtered.length} records</span>
              </div>
              <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
                <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
                  <th style={th}>Date</th><th style={th}>Ranger</th><th style={th}>Team Leader</th><th style={th}>Trail</th><th style={th}>Location</th><th style={{...th,textAlign:'center'}}>Hikers</th><th style={{...th,textAlign:'center'}}>Check In</th><th style={{...th,textAlign:'center'}}>Check Out</th><th style={{...th,textAlign:'center'}}>Status</th><th style={{...th,textAlign:'center'}}>Actions</th>
                </tr></thead>
                <tbody>{filtered.map(l=>(
                  <tr key={l.id} style={{borderBottom:'1px solid var(--border)',cursor:'pointer'}} onClick={()=>setSelectedRLog(selectedRLog?.id===l.id?null:l)}>
                    <td style={{...td,fontSize:10}}>{l.date}</td>
                    <td style={td}><span style={{fontSize:10,fontWeight:600}}>{l.rangerName}</span></td>
                    <td style={{...td,fontSize:10}}>{l.teamLeader}</td>
                    <td style={td}>{l.trailName}</td>
                    <td style={{...td,fontSize:10}}>{l.location}</td>
                    <td style={{...td,textAlign:'center',fontWeight:700}}>{l.hikers}</td>
                    <td style={{...td,textAlign:'center',fontSize:10}}>{l.checkIn}</td>
                    <td style={{...td,textAlign:'center',fontSize:10}}>{l.checkOut}</td>
                    <td style={{...td,textAlign:'center'}}>{l.status==='Approved'?<span className='badge badge-green' style={{fontSize:9}}>Approved</span>:l.status==='Rejected'?<span className='badge badge-red' style={{fontSize:9}}>Rejected</span>:l.status==='Validated'?<span className='badge badge-blue' style={{fontSize:9}}>Validated</span>:<span className='badge badge-gold' style={{fontSize:9}}>Imported</span>}</td>
                    <td style={{...td,textAlign:'center'}}>
                      <button className='btn-sm' style={{background:'#005172',color:'#fff',fontSize:9,padding:'2px 6px'}} onClick={e=>{e.stopPropagation();setSelectedRLog(selectedRLog?.id===l.id?null:l)}}>👁</button>
                      {isAdmin&&l.status!=='Approved'&&<button className='btn-sm' style={{background:'#1A6B4A',color:'#fff',fontSize:9,padding:'2px 6px',marginLeft:4}} onClick={e=>{e.stopPropagation();setImportedLogs(prev=>prev.map(x=>x.id===l.id?{...x,status:'Validated',validatedBy:un,validationNotes:'Manually validated'}:x))}}>✓</button>}
                    </td>
                  </tr>
                ))}</tbody></table></div>
              {filtered.length===0&&<div style={{textAlign:'center',padding:24,color:'#8C9A9E',fontSize:12}}>No records match the selected filters</div>}

              {selectedRLog&&(()=>{const l=selectedRLog;const dt=l.date?new Date(l.date.slice(0,10)+'T'+(l.startTime&&l.startTime.length>=5?l.startTime+':00':'00:00:00')):new Date();return(
                <div className='modal-overlay' onClick={()=>setSelectedRLog(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:520,background:'var(--card)',borderRadius:12,padding:0,maxHeight:'80vh',overflow:'auto'}}>
                  <div style={{background:'#2C3E50',color:'#fff',padding:'14px 18px',borderRadius:'12px 12px 0 0',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                    <div style={{fontWeight:700,fontSize:15}}>Ranger Report Details</div>
                    <button onClick={()=>setSelectedRLog(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:16,color:'#fff',opacity:.8}}>✕ Close</button>
                  </div>
                  <div style={{padding:'14px 18px'}}>
                    <div style={{display:'grid',gridTemplateColumns:'auto 1fr',gap:'4px 12px',fontSize:12,marginBottom:16}}>
                      <span style={{color:'#8C9A9E'}}>Trail:</span><span style={{fontWeight:600}}>{l.trailName}</span>
                      <span style={{color:'#8C9A9E'}}>Location:</span><span>{l.location}</span>
                      <span style={{color:'#8C9A9E'}}>Inspection Date:</span><span>{dt.toLocaleString('en-US',{month:'numeric',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true})}</span>
                      <span style={{color:'#8C9A9E'}}>Activity:</span><span>Hiker</span>
                      <span style={{color:'#8C9A9E'}}>Inspection Type:</span><span>Adventurer</span>
                    </div>
                    <div style={{fontWeight:700,fontSize:13,color:'#2C3E50',marginBottom:10,borderBottom:'2px solid #2C3E50',paddingBottom:4}}>Adventurer Details</div>
                    <div style={{display:'grid',gridTemplateColumns:'auto 1fr',gap:'5px 16px',fontSize:12,marginBottom:16}}>
                      <span style={{color:'#555'}}>Adventurer Name</span><span style={{fontWeight:600}}>{l.visitorName||'Not provided'}</span>
                      <span style={{color:'#555'}}>Leader Name</span><span>{l.teamLeader||'Not provided'}</span>
                      <span style={{color:'#555'}}>Number of Leaders</span><span>Not provided</span>
                      <span style={{color:'#555'}}>Company Name</span><span>Not provided</span>
                      <span style={{color:'#555'}}>Permit ID</span><span>{l.id||'Not provided'}</span>
                      <span style={{color:'#555'}}>Nationality</span><span>{l.nationality||'Not provided'}</span>
                      <span style={{color:'#555'}}>Mobile Number</span><span>Not provided</span>
                      <span style={{color:'#555'}}>Email</span><span>Not provided</span>
                      <span style={{color:'#555'}}>Count</span><span style={{fontWeight:700}}>{l.hikers}</span>
                      <span style={{color:'#555',alignSelf:'start'}}>Notes</span><span>{l.notes||'Not provided'}</span>
                    </div>
                  </div>
                </div></div>)})()}
            </>)}

            {rlTab==='profile'&&(<>
              <div style={{display:'flex',gap:6,marginBottom:12,flexWrap:'wrap'}}>
                <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={profileRanger||''} onChange={e=>setProfileRanger(e.target.value||null)}><option value=''>Select Ranger</option>{[...new Set(importedLogs.map(l=>l.rangerName))].map(r=><option key={r}>{r}</option>)}</select>
              </div>
              {profileRanger&&(()=>{
                const rl=importedLogs.filter(l=>l.rangerName===profileRanger);
                const totalActs=rl.length;
                const totalHikers=rl.reduce((s,l)=>s+l.hikers,0);
                const trails=new Set(rl.map(l=>l.trailName)).size;
                const incidents=rl.filter(l=>l.incidentReport&&l.incidentReport!=='None').length;
                const first=rl[0];
                return(<div>
                  <div className='card' style={{padding:16,marginBottom:12}}>
                    <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:12}}>
                      <div style={{width:50,height:50,borderRadius:'50%',background:'linear-gradient(135deg,#4B471A,#6E6A28)',display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontWeight:700,fontSize:18}}>{profileRanger.split(' ').slice(0,2).map(w=>w[0]).join('')}</div>
                      <div>
                        <div style={{fontWeight:700,fontSize:15}}>{profileRanger}</div>
                        <div style={{fontSize:10,color:'var(--text-sub)'}}>{first?.rangerId} · {first?.dept} · Team Leader: {first?.teamLeader}</div>
                        <div style={{fontSize:10,color:'var(--text-sub)'}}>Location: {first?.assignedLocation}</div>
                      </div>
                    </div>
                    <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:8}}>
                      <div style={{textAlign:'center',padding:8,background:'#E4F2EA',borderRadius:8}}><div style={{fontSize:18,fontWeight:800,color:'#1A6B4A'}}>{totalActs}</div><div style={{fontSize:9,color:'#8C9A9E'}}>Activities</div></div>
                      <div style={{textAlign:'center',padding:8,background:'#DFEEF3',borderRadius:8}}><div style={{fontSize:18,fontWeight:800,color:'#005172'}}>{totalHikers}</div><div style={{fontSize:9,color:'#8C9A9E'}}>Hikers</div></div>
                      <div style={{textAlign:'center',padding:8,background:'#F7EFDD',borderRadius:8}}><div style={{fontSize:18,fontWeight:800,color:'#A85622'}}>{trails}</div><div style={{fontSize:9,color:'#8C9A9E'}}>Trails</div></div>
                      <div style={{textAlign:'center',padding:8,background:'#F3E3DC',borderRadius:8}}><div style={{fontSize:18,fontWeight:800,color:'#DC2626'}}>{incidents}</div><div style={{fontSize:9,color:'#8C9A9E'}}>Incidents</div></div>
                    </div>
                  </div>
                  <div className='section-label' style={{marginBottom:8}}>Activity History</div>
                  <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
                    <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
                      <th style={th}>Date</th><th style={th}>Trail</th><th style={th}>Hikers</th><th style={th}>Duration</th><th style={th}>Nationality</th><th style={th}>Incidents</th><th style={{...th,textAlign:'center'}}>Status</th>
                    </tr></thead>
                    <tbody>{rl.map(l=>(<tr key={l.id} style={{borderBottom:'1px solid var(--border)'}}>
                      <td style={{...td,fontSize:10}}>{l.date}</td>
                      <td style={td}>{l.trailName}</td>
                      <td style={{...td,textAlign:'center',fontWeight:700}}>{l.hikers}</td>
                      <td style={{...td,fontSize:10}}>{l.duration}min</td>
                      <td style={{...td,fontSize:10}}>{l.nationality}</td>
                      <td style={{...td,fontSize:10,color:l.incidentReport&&l.incidentReport!=='None'?'#DC2626':'inherit'}}>{l.incidentReport&&l.incidentReport!=='None'?'⚠ Yes':'None'}</td>
                      <td style={{...td,textAlign:'center'}}><span className={`badge ${l.status==='Approved'?'badge-green':l.status==='Rejected'?'badge-red':l.status==='Validated'?'badge-blue':'badge-gold'}`} style={{fontSize:9}}>{l.status}</span></td>
                    </tr>))}</tbody></table></div>
                  <div style={{display:'flex',gap:6,marginTop:12}}>
                    <button className='btn-sm' style={{background:'#4B471A',color:'#fff',fontSize:10}} onClick={()=>{const rows=rl.map(l=>[l.date,l.trailName,l.hikers,l.nationality,l.status].join(',')).join('\n');const b=new Blob(['Date,Trail,Hikers,Nationality,Status\n'+rows],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=profileRanger.replace(/\s/g,'_')+'_performance.csv';a.click()}}>⬇ Export Performance</button>
                  </div>
                </div>)
              })()}
              {!profileRanger&&<div style={{textAlign:'center',padding:32,color:'#8C9A9E',fontSize:12}}>Select a ranger to view their profile</div>}
            </>)}
          </div>);
        })() : null}
      </div>);
    })()}

    {/* === MAINTENANCE === */}
    {tab==='maintenance'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{display:'flex',gap:6}}>
          <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f1} onChange={e=>setF1(e.target.value)}><option value=''>All Status</option>{MSTA.map(s=><option key={s}>{s}</option>)}</select>
          <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={f2} onChange={e=>setF2(e.target.value)}><option value=''>All Priority</option>{MPRI.map(p=><option key={p}>{p}</option>)}</select>
        </div>
        <button className='btn-primary' onClick={()=>setSf(p=>({...p,maint:true}))}>+ New Request</button>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(160px, 1fr))',gap:10,marginBottom:16}}>
        {[{l:'Completed',v:st2.cm,ic:'',c:'#1A6B4A'},{l:'Pending',v:st2.om,ic:'',c:'#EA580C'},{l:'Avg Time',v:st2.avg+'d',ic:'',c:'#005172'},{l:'Total Cost',v:'AED '+num(ms.reduce((s,m)=>s+m.cost,0)),ic:'',c:'#C53030'}].map(k=>(<div key={k.l} style={{background:k.c+'10',borderRadius:10,padding:'10px',textAlign:'center',border:'1px solid '+k.c+'20'}}><div style={{fontSize:16}}>{k.ic}</div><div style={{fontSize:16,fontWeight:800,color:k.c}}>{k.v}</div><div style={{fontSize:9,color:'var(--text-sub)'}}>{k.l}</div></div>))}
      </div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
          <th style={th}>ID</th><th style={th}>Title</th><th style={th}>Destination</th><th style={{...th,textAlign:'center'}}>Priority</th><th style={{...th,textAlign:'center'}}>Status</th><th style={th}>Ranger</th><th style={{...th,textAlign:'center'}}>Cost</th>
        </tr></thead>
        <tbody>{ms.filter(m=>(!f1||m.status===f1)&&(!f2||m.pri===f2)).map(m=>(<tr key={m.id} style={{borderBottom:'1px solid var(--border)'}}>
          <td style={td}><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:9}}>{m.id}</span></td>
          <td style={td}><strong>{m.title}</strong></td>
          <td style={td}>{ds.find(d=>d.id===m.did)?.name||'—'}</td>
          <td style={{...td,textAlign:'center'}}>{bg(m.pri,priC(m.pri))}</td>
          <td style={{...td,textAlign:'center'}}>
            <select className='form-select' style={{padding:'2px 4px',fontSize:10,width:110}} value={m.status} onChange={e=>setMs(prev=>prev.map(x=>x.id===m.id?{...x,status:e.target.value as MaintS,compDate:e.target.value==='Completed'?today():x.compDate}:x))}>{MSTA.map(s=><option key={s}>{s}</option>)}</select>
          </td>
          <td style={{...td,fontSize:11}}>{m.rangerId?rs.find(r=>r.id===m.rangerId)?.name||m.rangerId:'—'}</td>
          <td style={{...td,textAlign:'center',fontSize:11}}>{m.cost?'AED '+num(m.cost):'—'}</td>
        </tr>))}</tbody></table></div>
    </div>)}

    {/* === FINANCE === */}
    {tab==='finance'&&(<div>
      <div style={{display:'flex',gap:6,marginBottom:12,flexWrap:'wrap'}}>
        <button className='btn-sm' style={{background:!f1?'#4B471A':'var(--input-bg)',color:!f1?'#fff':'var(--text-main)',fontSize:11}} onClick={()=>setF1('')}>All</button>
        <button className='btn-sm' style={{background:f1==='inv'?'#4B471A':'var(--input-bg)',color:f1==='inv'?'#fff':'var(--text-main)',fontSize:11}} onClick={()=>setF1('inv')}>Invoices</button>
        <button className='btn-sm' style={{background:f1==='exp'?'#4B471A':'var(--input-bg)',color:f1==='exp'?'#fff':'var(--text-main)',fontSize:11}} onClick={()=>setF1('exp')}>Expenses</button>
        <button className='btn-sm' style={{background:f1==='vnd'?'#4B471A':'var(--input-bg)',color:f1==='vnd'?'#fff':'var(--text-main)',fontSize:11}} onClick={()=>setF1('vnd')}>Vendors</button>
        <button className='btn-primary' onClick={()=>setSf(p=>({...p,inv:true}))}>+ Invoice</button>
        <button className='btn-sm' style={{background:'#A85622',color:'#fff'}} onClick={()=>setSf(p=>({...p,exp:true}))}>+ Expense</button>
        <button className='btn-sm' style={{background:'#005172',color:'#fff'}} onClick={()=>setSf(p=>({...p,vnd:true}))}>+ Vendor</button>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(150px, 1fr))',gap:10,marginBottom:16}}>
        {[{l:'Total Invoiced',v:'AED '+num(ivs.reduce((s,i)=>s+i.amount,0)),ic:'',c:'#4B471A'},{l:'Total Expenses',v:'AED '+num(exs.reduce((s,e)=>s+e.amount,0)),ic:'',c:'#C53030'},{l:'Pending',v:ivs.filter(i=>i.status==='Pending').length,ic:'',c:'#A85622'},{l:'Vendors',v:vns.length,ic:'',c:'#005172'}].map(k=>(<div key={k.l} style={{background:k.c+'10',borderRadius:10,padding:'10px',textAlign:'center',border:'1px solid '+k.c+'20'}}><div style={{fontSize:16}}>{k.ic}</div><div style={{fontSize:16,fontWeight:800,color:k.c}}>{k.v}</div><div style={{fontSize:9,color:'var(--text-sub)'}}>{k.l}</div></div>))}
      </div>
      {(!f1||f1==='inv')&&(<div style={{marginBottom:16}}>
        <div className='section-label' style={{marginBottom:8}}>Invoices</div>
        <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
          <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
            <th style={th}>ID</th><th style={th}>Vendor</th><th style={{...th,textAlign:'right'}}>Amount</th><th style={{...th,textAlign:'center'}}>Date</th><th style={th}>Category</th><th style={{...th,textAlign:'center'}}>Status</th>
          </tr></thead>
          <tbody>{ivs.map(i=>(<tr key={i.id} style={{borderBottom:'1px solid var(--border)'}}>
            <td style={td}><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:9}}>{i.id}</span></td>
            <td style={td}>{i.vendor}</td>
            <td style={{...td,textAlign:'right',fontWeight:700}}>AED {num(i.amount)}</td>
            <td style={{...td,textAlign:'center',fontSize:11}}>{i.date}</td>
            <td style={td}>{bg(i.cat,catC(i.cat))}</td>
            <td style={{...td,textAlign:'center'}}>
              <select className='form-select' style={{padding:'2px 4px',fontSize:10,width:90}} value={i.status} onChange={e=>setIvs(prev=>prev.map(x=>x.id===i.id?{...x,status:e.target.value as any}:x))}><option>Paid</option><option>Pending</option><option>Overdue</option></select>
            </td>
          </tr>))}</tbody></table></div>
      </div>)}
      {(!f1||f1==='exp')&&(<div style={{marginBottom:16}}>
        <div className='section-label' style={{marginBottom:8}}>Expenses</div>
        <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
          <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
            <th style={th}>Vendor</th><th style={{...th,textAlign:'right'}}>Amount</th><th style={{...th,textAlign:'center'}}>Date</th><th style={th}>Category</th><th style={th}>Description</th>
          </tr></thead>
          <tbody>{exs.map(e=>(<tr key={e.id} style={{borderBottom:'1px solid var(--border)'}}>
            <td style={td}>{e.vendor}</td>
            <td style={{...td,textAlign:'right',fontWeight:700,color:'#C53030'}}>AED {num(e.amount)}</td>
            <td style={{...td,textAlign:'center',fontSize:11}}>{e.date}</td>
            <td style={td}>{bg(e.cat,catC(e.cat))}</td>
            <td style={{...td,fontSize:10,color:'var(--text-sub)'}}>{e.desc}</td>
          </tr>))}</tbody></table></div>
      </div>)}
      {(!f1||f1==='vnd')&&(<div>
        <div className='section-label' style={{marginBottom:8}}>Vendors</div>
        <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
          <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
            <th style={th}>Name</th><th style={th}>Contact</th><th style={th}>Email</th><th style={th}>Phone</th><th style={th}>Category</th>
          </tr></thead>
          <tbody>{vns.map(v=>(<tr key={v.id} style={{borderBottom:'1px solid var(--border)'}}>
            <td style={td}><strong>{v.name}</strong></td>
            <td style={td}>{v.contact}</td>
            <td style={{...td,fontSize:10}}>{v.email}</td>
            <td style={{...td,fontSize:10}}>{v.phone}</td>
            <td style={td}>{bg(v.cat,catC(v.cat))}</td>
          </tr>))}</tbody></table></div>
      </div>)}
    </div>)}

    {/* === CALENDAR === */}
    {tab==='calendar'&&(
      <CalendarView
        moduleName="Destination"
        lsKey="dest_calendar"
        eventTypes={[
          { type: 'Tour', color: '#0D9488', icon: '' },
          { type: 'Maintenance', color: '#A85622', icon: '' },
          { type: 'Invoice', color: '#C53030', icon: '' },
          { type: 'Event', color: '#005172', icon: '' },
        ]}
      />
    )}

    {/* === DOCUMENTS === */}
    {tab==='documents'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <input className='form-input' style={{width:200,padding:'4px 8px',fontSize:11}} placeholder='Search documents...' value={fq} onChange={e=>setFq(e.target.value)}/>
        <button className='btn-primary' onClick={()=>setSf(p=>({...p,doc:true}))}>+ Upload Document</button>
      </div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
          <th style={th}>Name</th><th style={th}>Type</th><th style={{...th,textAlign:'center'}}>Version</th><th style={th}>Uploaded By</th><th style={{...th,textAlign:'center'}}>Date</th><th style={{...th,textAlign:'center'}}>Actions</th>
        </tr></thead>
        <tbody>{dcs.filter(d=>!fq||d.name.toLowerCase().includes(fq)||d.notes.toLowerCase().includes(fq)).map(d=>(<tr key={d.id} style={{borderBottom:'1px solid var(--border)'}}>
          <td style={td}><strong>{d.name}</strong></td>
          <td style={td}>{bg(d.type)}</td>
          <td style={{...td,textAlign:'center'}}><span className='badge' style={{background:'#005172',color:'#fff',fontSize:9}}>v{d.ver}</span></td>
          <td style={{...td,fontSize:11}}>{d.upBy}</td>
          <td style={{...td,textAlign:'center',fontSize:10}}>{d.upAt}</td>
          <td style={{...td,textAlign:'center'}}>
            {d.dataUrl&&<button className='btn-sm' style={{background:'#1A6B4A',color:'#fff',marginRight:4}} onClick={()=>{const a=document.createElement('a');a.href=d.dataUrl;a.download=d.name;a.click()}}></button>}
            <button className='btn-sm' style={{background:'#C53030',color:'#fff'}} onClick={()=>{if(confirm('Delete?'))setDcs(prev=>prev.filter(x=>x.id!==d.id))}}></button>
          </td>
        </tr>))}</tbody></table></div>
      {dcs.length===0&&<div style={{textAlign:'center',padding:40,fontSize:12,color:'var(--text-sub)'}}>No documents uploaded yet.</div>}
    </div>)}

    {/* === WARNINGS === */}
    {tab==='warnings'&&<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{fontSize:14,fontWeight:700,color:'#A85622'}}>⚠ Warnings ({warns.length})</div>
        <button className='btn-sm' style={{background:'#A85622',color:'#fff',fontSize:11,padding:'6px 14px',fontWeight:700}} onClick={()=>setSf(p=>({...p,warn:true}))}>+ Add Warning</button>
      </div>
      {warns.length===0?<div className="card" style={{padding:30,textAlign:'center',fontSize:12,color:'var(--text-sub)'}}>No warnings recorded.</div>:
      <div className="table-wrap"><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
          <th style={th}>Title</th><th style={th}>Person</th><th style={th}>Date</th><th style={th}>Reason</th><th style={th}>Issued By</th><th style={{...th,textAlign:'center'}}>File</th><th style={{...th,textAlign:'center'}}>Actions</th>
        </tr></thead>
        <tbody>{warns.map(w=>(<tr key={w.id} style={{borderBottom:'1px solid var(--border)'}}>
          <td style={td}><strong>{w.title}</strong></td>
          <td style={td}>{w.person}</td>
          <td style={{...td,fontSize:10}}>{w.date}</td>
          <td style={{...td,fontSize:11,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{w.reason}</td>
          <td style={td}>{w.issuedBy}</td>
          <td style={{...td,textAlign:'center'}}>{w.fileName?<a href={w.file} download={w.fileName} style={{color:'#A85622',fontWeight:600,fontSize:11}}>{w.fileName}</a>:'—'}</td>
          <td style={{...td,textAlign:'center'}}>
            <button className='btn-sm' style={{background:'#C53030',color:'#fff',fontSize:9}} onClick={()=>{if(confirm('Delete this warning?'))setWarns(prev=>prev.filter(x=>x.id!==w.id))}}>×</button>
          </td>
        </tr>))}</tbody></table></div>}
    </div>}

    {/* === FINES === */}
    {tab==='fines'&&<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{fontSize:14,fontWeight:700,color:'#C53030'}}>💰 Fines ({fines.length})</div>
        <button className='btn-sm' style={{background:'#C53030',color:'#fff',fontSize:11,padding:'6px 14px',fontWeight:700}} onClick={()=>setSf(p=>({...p,fine:true}))}>+ Add Fine</button>
      </div>
      {fines.length===0?<div className="card" style={{padding:30,textAlign:'center',fontSize:12,color:'var(--text-sub)'}}>No fines recorded.</div>:
      <div className="table-wrap"><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
          <th style={th}>Title</th><th style={th}>Person</th><th style={th}>Date</th><th style={th}>Amount</th><th style={th}>Reason</th><th style={th}>Issued By</th><th style={{...th,textAlign:'center'}}>File</th><th style={{...th,textAlign:'center'}}>Actions</th>
        </tr></thead>
        <tbody>{fines.map(f=>(<tr key={f.id} style={{borderBottom:'1px solid var(--border)'}}>
          <td style={td}><strong>{f.title}</strong></td>
          <td style={td}>{f.person}</td>
          <td style={{...td,fontSize:10}}>{f.date}</td>
          <td style={{...td,fontWeight:700,color:'#C53030'}}>AED {num(f.amount)}</td>
          <td style={{...td,fontSize:11,maxWidth:150,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.reason}</td>
          <td style={td}>{f.issuedBy}</td>
          <td style={{...td,textAlign:'center'}}>{f.fileName?<a href={f.file} download={f.fileName} style={{color:'#C53030',fontWeight:600,fontSize:11}}>{f.fileName}</a>:'—'}</td>
          <td style={{...td,textAlign:'center'}}>
            <button className='btn-sm' style={{background:'#C53030',color:'#fff',fontSize:9}} onClick={()=>{if(confirm('Delete this fine?'))setFines(prev=>prev.filter(x=>x.id!==f.id))}}>×</button>
          </td>
        </tr>))}</tbody></table></div>}
    </div>}

    {/* === MODAL FORMS === */}
    {sf.dest&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,dest:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Destination</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fDest.name} onChange={e=>setFDest(p=>({...p,name:e.target.value}))} placeholder='Name'/>
          <select className='form-select' style={{fontSize:12}} value={fDest.cat} onChange={e=>setFDest(p=>({...p,cat:e.target.value as DestCat}))}>{CATS.map(c=><option key={c}>{c}</option>)}</select>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <select className='form-select' style={{fontSize:12}} value={fDest.diff} onChange={e=>setFDest(p=>({...p,diff:e.target.value as Difficulty}))}>{DIFFS.map(d=><option key={d}>{d}</option>)}</select>
          <select className='form-select' style={{fontSize:12}} value={fDest.status} onChange={e=>setFDest(p=>({...p,status:e.target.value as DestStatus}))}><option>Active</option><option>Inactive</option></select>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' type='number' step='0.001' style={{fontSize:12}} value={fDest.gpsLat||''} onChange={e=>setFDest(p=>({...p,gpsLat:Number(e.target.value)}))} placeholder='Latitude'/>
          <input className='form-input' type='number' step='0.001' style={{fontSize:12}} value={fDest.gpsLng||''} onChange={e=>setFDest(p=>({...p,gpsLng:Number(e.target.value)}))} placeholder='Longitude'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fDest.loc} onChange={e=>setFDest(p=>({...p,loc:e.target.value}))} placeholder='Location'/>
          <input className='form-input' style={{fontSize:12}} value={fDest.hours} onChange={e=>setFDest(p=>({...p,hours:e.target.value}))} placeholder='Hours'/>
        </div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fDest.contact} onChange={e=>setFDest(p=>({...p,contact:e.target.value}))} placeholder='Contact'/>
        <textarea className='form-input' style={{width:'100%',marginBottom:8,fontSize:12,minHeight:50}} value={fDest.desc} onChange={e=>setFDest(p=>({...p,desc:e.target.value}))} placeholder='Description'/>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:50}} value={fDest.safety} onChange={e=>setFDest(p=>({...p,safety:e.target.value}))} placeholder='Safety Info'/>
        <FileUpload files={fDest.files} setFiles={(fn)=>setFDest(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#4B471A" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,dest:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!fDest.name)return;const id='DEST-'+String(ds.length+1).padStart(3,'0');setDs(prev=>[{id,...fDest,created:today()}as Dest2,...prev]);setSf(p=>({...p,dest:false}))}}>Create</button>
        </div>
      </div></div>)})()}

    {sf.ranger&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,ranger:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Ranger</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fRanger.name} onChange={e=>setFRanger(p=>({...p,name:e.target.value}))} placeholder='Name'/>
          <input className='form-input' style={{fontSize:12}} value={fRanger.empId} onChange={e=>setFRanger(p=>({...p,empId:e.target.value}))} placeholder='Employee ID'/>
        </div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fRanger.contact} onChange={e=>setFRanger(p=>({...p,contact:e.target.value}))} placeholder='Contact'/>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fRanger.area} onChange={e=>setFRanger(p=>({...p,area:e.target.value}))} placeholder='Assigned Area'/>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fRanger.trails} onChange={e=>setFRanger(p=>({...p,trails:e.target.value}))} placeholder='Assigned Trails'/>
        <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={fRanger.description} onChange={e=>setFRanger(p=>({...p,description:e.target.value}))} placeholder="Describe in detail" /></div>
        <FileUpload files={fRanger.files} setFiles={(fn)=>setFRanger(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#4B471A" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,ranger:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!fRanger.name)return;const id='RNG-'+String(rs.length+1).padStart(3,'0');setRs(prev=>[{id,...fRanger}as Ranger2,...prev]);setSf(p=>({...p,ranger:false}))}}>Add</button>
        </div>
      </div></div>)})()}

    {sf.rlog&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,rlog:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Ranger Log</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <select className='form-select' style={{fontSize:12}} value={fRlog.rid} onChange={e=>setFRlog(p=>({...p,rid:e.target.value}))}><option value=''>Select Ranger</option>{rs.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
          <input className='form-input' style={{fontSize:12}} value={fRlog.trail} onChange={e=>setFRlog(p=>({...p,trail:e.target.value}))} placeholder='Trail Name'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <select className='form-select' style={{fontSize:12}} value={fRlog.advType} onChange={e=>setFRlog(p=>({...p,advType:e.target.value}))}>{CATS.map(c=><option key={c}>{c}</option>)}</select>
          <input className='form-input' type='number' style={{fontSize:12}} value={fRlog.visitors||''} onChange={e=>setFRlog(p=>({...p,visitors:Number(e.target.value)}))} placeholder='Visitor Count'/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:6,fontSize:12,minHeight:40}} value={fRlog.incidents} onChange={e=>setFRlog(p=>({...p,incidents:e.target.value}))} placeholder='Incident Reports'/>
        <textarea className='form-input' style={{width:'100%',marginBottom:6,fontSize:12,minHeight:40}} value={fRlog.safetyObs} onChange={e=>setFRlog(p=>({...p,safetyObs:e.target.value}))} placeholder='Safety Observations'/>
        <textarea className='form-input' style={{width:'100%',marginBottom:6,fontSize:12,minHeight:40}} value={fRlog.wildlifeObs} onChange={e=>setFRlog(p=>({...p,wildlifeObs:e.target.value}))} placeholder='Wildlife Observations'/>
        <textarea className='form-input' style={{width:'100%',marginBottom:6,fontSize:12,minHeight:40}} value={fRlog.maintReqs} onChange={e=>setFRlog(p=>({...p,maintReqs:e.target.value}))} placeholder='Maintenance Requests'/>
        <textarea className='form-input' style={{width:'100%',marginBottom:6,fontSize:12,minHeight:50}} value={fRlog.notes} onChange={e=>setFRlog(p=>({...p,notes:e.target.value}))} placeholder='Daily Notes'/>
        <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={fRlog.description} onChange={e=>setFRlog(p=>({...p,description:e.target.value}))} placeholder="Describe in detail" /></div>
        <FileUpload files={fRlog.files} setFiles={(fn)=>setFRlog(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#A85622" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,rlog:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#A85622',color:'#fff'}} onClick={()=>{if(!fRlog.rid||!fRlog.trail)return;const id='RLOG-'+String(rls.length+1).padStart(3,'0');setRls(prev=>[{id,...fRlog,date:today()}as RLog,...prev]);setSf(p=>({...p,rlog:false}))}}>Save</button>
        </div>
      </div></div>)})()}

    {sf.maint&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,maint:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Maintenance Request</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <select className='form-select' style={{fontSize:12}} value={fMaint.did} onChange={e=>setFMaint(p=>({...p,did:e.target.value}))}><option value=''>Select Destination</option>{ds.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <input className='form-input' style={{fontSize:12}} value={fMaint.title} onChange={e=>setFMaint(p=>({...p,title:e.target.value}))} placeholder='Title'/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:6,fontSize:12,minHeight:50}} value={fMaint.desc} onChange={e=>setFMaint(p=>({...p,desc:e.target.value}))} placeholder='Description'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <select className='form-select' style={{fontSize:12}} value={fMaint.rangerId} onChange={e=>setFMaint(p=>({...p,rangerId:e.target.value}))}><option value=''>Assign Ranger</option>{rs.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
          <select className='form-select' style={{fontSize:12}} value={fMaint.pri} onChange={e=>setFMaint(p=>({...p,pri:e.target.value as MaintP}))}>{MPRI.map(p=><option key={p}>{p}</option>)}</select>
        </div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fMaint.loc} onChange={e=>setFMaint(p=>({...p,loc:e.target.value}))} placeholder='Location'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:12}}>
          <input className='form-input' type='number' style={{fontSize:12}} value={fMaint.cost||''} onChange={e=>setFMaint(p=>({...p,cost:Number(e.target.value)}))} placeholder='Cost (AED)'/>
        </div>
        <FileUpload files={fMaint.files} setFiles={(fn)=>setFMaint(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#4B471A" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,maint:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!fMaint.did||!fMaint.title)return;const id='MAINT-'+String(ms.length+1).padStart(3,'0');setMs(prev=>[{id,...fMaint}as Maint2,...prev]);setSf(p=>({...p,maint:false}))}}>Create</button>
        </div>
      </div></div>)})()}

    {sf.inv&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,inv:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Invoice</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fInv.vendor} onChange={e=>setFInv(p=>({...p,vendor:e.target.value}))} placeholder='Vendor Name'/>
          <input className='form-input' type='number' style={{fontSize:12}} value={fInv.amount||''} onChange={e=>setFInv(p=>({...p,amount:Number(e.target.value)}))} placeholder='Amount'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' type='date' style={{fontSize:12}} value={fInv.date} onChange={e=>setFInv(p=>({...p,date:e.target.value}))}/>
          <input className='form-input' style={{fontSize:12}} value={fInv.cat} onChange={e=>setFInv(p=>({...p,cat:e.target.value}))} placeholder='Category'/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:50}} value={fInv.desc} onChange={e=>setFInv(p=>({...p,desc:e.target.value}))} placeholder='Description'/>
        <FileUpload files={fInv.files} setFiles={(fn)=>setFInv(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#4B471A" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,inv:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!fInv.vendor)return;const id='INV-'+String(ivs.length+1).padStart(3,'0');setIvs(prev=>[{id,...fInv}as Invoice2,...prev]);setSf(p=>({...p,inv:false}))}}>Create</button>
        </div>
      </div></div>)})()}

    {sf.exp&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,exp:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Expense</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fExp.vendor} onChange={e=>setFExp(p=>({...p,vendor:e.target.value}))} placeholder='Vendor'/>
          <input className='form-input' type='number' style={{fontSize:12}} value={fExp.amount||''} onChange={e=>setFExp(p=>({...p,amount:Number(e.target.value)}))} placeholder='Amount'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' type='date' style={{fontSize:12}} value={fExp.date} onChange={e=>setFExp(p=>({...p,date:e.target.value}))}/>
          <input className='form-input' style={{fontSize:12}} value={fExp.cat} onChange={e=>setFExp(p=>({...p,cat:e.target.value}))} placeholder='Category'/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:50}} value={fExp.desc} onChange={e=>setFExp(p=>({...p,desc:e.target.value}))} placeholder='Description'/>
        <FileUpload files={fExp.files} setFiles={(fn)=>setFExp(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#A85622" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,exp:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#A85622',color:'#fff'}} onClick={()=>{if(!fExp.vendor)return;const id='EXP-'+String(exs.length+1).padStart(3,'0');setExs(prev=>[{id,...fExp}as Expense2,...prev]);setSf(p=>({...p,exp:false}))}}>Add</button>
        </div>
      </div></div>)})()}

    {sf.vnd&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,vnd:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Vendor</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fVnd.name} onChange={e=>setFVnd(p=>({...p,name:e.target.value}))} placeholder='Company Name'/>
          <input className='form-input' style={{fontSize:12}} value={fVnd.contact} onChange={e=>setFVnd(p=>({...p,contact:e.target.value}))} placeholder='Contact Person'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:12}}>
          <input className='form-input' style={{fontSize:12}} value={fVnd.email} onChange={e=>setFVnd(p=>({...p,email:e.target.value}))} placeholder='Email'/>
          <input className='form-input' style={{fontSize:12}} value={fVnd.phone} onChange={e=>setFVnd(p=>({...p,phone:e.target.value}))} placeholder='Phone'/>
        </div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fVnd.cat} onChange={e=>setFVnd(p=>({...p,cat:e.target.value}))} placeholder='Category'/>
        <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={fVnd.description} onChange={e=>setFVnd(p=>({...p,description:e.target.value}))} placeholder="Describe in detail" /></div>
        <FileUpload files={fVnd.files} setFiles={(fn)=>setFVnd(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#005172" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,vnd:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#005172',color:'#fff'}} onClick={()=>{if(!fVnd.name)return;const id='VND-'+String(vns.length+1).padStart(3,'0');setVns(prev=>[{id,...fVnd}as Vendor2,...prev]);setSf(p=>({...p,vnd:false}))}}>Add</button>
        </div>
      </div></div>)})()}

    {sf.event&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,event:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Event</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fEvent.title} onChange={e=>setFEvent(p=>({...p,title:e.target.value}))} placeholder='Event Title'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' type='date' style={{fontSize:12}} value={fEvent.date} onChange={e=>setFEvent(p=>({...p,date:e.target.value}))}/>
          <select className='form-select' style={{fontSize:12}} value={fEvent.type} onChange={e=>setFEvent(p=>({...p,type:e.target.value}))}><option>Ranger Schedule</option><option>Maintenance</option><option>Adventure Event</option><option>Inspection</option><option>Deadline</option><option>Reminder</option></select>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:60}} value={fEvent.desc} onChange={e=>setFEvent(p=>({...p,desc:e.target.value}))} placeholder='Description'/>
        <FileUpload files={fEvent.files} setFiles={(fn)=>setFEvent(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#4B471A" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,event:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!fEvent.title)return;const id='CEVT-'+String(evs.length+1).padStart(3,'0');setEvs(prev=>[{id,...fEvent}as CalEv2,...prev]);setSf(p=>({...p,event:false}))}}>Add</button>
        </div>
      </div></div>)})()}

    {sf.doc&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,doc:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>Upload Document</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fDoc.name} onChange={e=>setFDoc(p=>({...p,name:e.target.value}))} placeholder='File Name'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <select className='form-select' style={{fontSize:12}} value={fDoc.dest2} onChange={e=>setFDoc(p=>({...p,dest2:e.target.value}))}><option value=''>All Destinations</option>{ds.map(d=><option key={d.id} value={d.name}>{d.name}</option>)}</select>
          <input className='form-input' style={{fontSize:12}} value={fDoc.cat} onChange={e=>setFDoc(p=>({...p,cat:e.target.value}))} placeholder='Category'/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:8,fontSize:12,minHeight:50}} value={fDoc.notes} onChange={e=>setFDoc(p=>({...p,notes:e.target.value}))} placeholder='Notes'/>
        <input type='file' className='form-input' style={{width:'100%',marginBottom:12,fontSize:12}} onChange={e=>{const file=e.target.files?.[0];if(file){setFDoc(p=>({...p,file,name:p.name||file.name}))}}} accept='.pdf,.xls,.xlsx,.doc,.docx'/>
        <FileUpload files={fDoc.files} setFiles={(fn)=>setFDoc(p=>({...p,files:typeof fn==='function'?fn(p.files):fn}))} color="#4B471A" />
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,doc:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!fDoc.file||!fDoc.name)return;const reader=new FileReader();reader.onload=()=>{const id='DOC-'+String(dcs.length+1).padStart(3,'0');setDcs(prev=>[{id,name:fDoc.name,size:fDoc.file!.size,type:fDoc.file!.name.split('.').pop()||'',upAt:today(),upBy:un,dest2:fDoc.dest2,cat:fDoc.cat,notes:fDoc.notes,ver:1,dataUrl:reader.result as string},...prev]);setFDoc({name:'',dest2:'',cat:'',notes:'',file:null,files:[]})};reader.readAsDataURL(fDoc.file);setSf(p=>({...p,doc:false}))}}>Upload</button>
        </div>
      </div></div>)})()}

    {sf.warn&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,warn:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14,color:'#A85622'}}>⚠ New Warning</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fWarn.title} onChange={e=>setFWarn(p=>({...p,title:e.target.value}))} placeholder='Warning Title'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fWarn.person} onChange={e=>setFWarn(p=>({...p,person:e.target.value}))} placeholder='Person Name'/>
          <input type='date' className='form-input' style={{fontSize:12}} value={fWarn.date} onChange={e=>setFWarn(p=>({...p,date:e.target.value}))}/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:60}} value={fWarn.reason} onChange={e=>setFWarn(p=>({...p,reason:e.target.value}))} placeholder='Reason for warning'/>
        <input type='file' className='form-input' style={{width:'100%',marginBottom:12,fontSize:12}} accept='.pdf,.xls,.xlsx,.csv' onChange={e=>{const fl=e.target.files?.[0];if(fl){const reader=new FileReader();reader.onload=()=>setFWarn(p=>({...p,file:reader.result as string,fileName:fl.name}));reader.readAsDataURL(fl)}}}/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,warn:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#A85622',color:'#fff'}} onClick={()=>{if(!fWarn.title||!fWarn.person)return;setWarns(prev=>[{...fWarn,id:'WARN-'+uid(),issuedBy:un},...prev]);setSf(p=>({...p,warn:false}))}}>Save</button>
        </div>
      </div></div>)})()}

    {sf.fine&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,fine:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14,color:'#C53030'}}>💰 New Fine</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fFine.title} onChange={e=>setFFine(p=>({...p,title:e.target.value}))} placeholder='Fine Title'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fFine.person} onChange={e=>setFFine(p=>({...p,person:e.target.value}))} placeholder='Person Name'/>
          <input type='date' className='form-input' style={{fontSize:12}} value={fFine.date} onChange={e=>setFFine(p=>({...p,date:e.target.value}))}/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' type='number' style={{fontSize:12}} value={fFine.amount||''} onChange={e=>setFFine(p=>({...p,amount:Number(e.target.value)}))} placeholder='Amount (AED)'/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:60}} value={fFine.reason} onChange={e=>setFFine(p=>({...p,reason:e.target.value}))} placeholder='Reason for fine'/>
        <input type='file' className='form-input' style={{width:'100%',marginBottom:12,fontSize:12}} accept='.pdf,.xls,.xlsx,.csv' onChange={e=>{const fl=e.target.files?.[0];if(fl){const reader=new FileReader();reader.onload=()=>setFFine(p=>({...p,file:reader.result as string,fileName:fl.name}));reader.readAsDataURL(fl)}}}/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,fine:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#C53030',color:'#fff'}} onClick={()=>{if(!fFine.title||!fFine.person)return;setFines(prev=>[{...fFine,id:'FINE-'+uid(),issuedBy:un},...prev]);setSf(p=>({...p,fine:false}))}}>Save</button>
        </div>
      </div></div>)})()}

    {sf.visitor&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,visitor:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}>New Visitor Record</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fVisitor.hikerName} onChange={e=>setFVisitor(p=>({...p,hikerName:e.target.value}))} placeholder='Hiker Name'/>
          <input className='form-input' style={{fontSize:12}} value={fVisitor.nationality} onChange={e=>setFVisitor(p=>({...p,nationality:e.target.value}))} placeholder='Nationality'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fVisitor.contact} onChange={e=>setFVisitor(p=>({...p,contact:e.target.value}))} placeholder='Contact Number'/>
          <input className='form-input' type='number' style={{fontSize:12}} value={fVisitor.hikers||''} onChange={e=>setFVisitor(p=>({...p,hikers:Number(e.target.value)}))} placeholder='No. of Hikers'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <select className='form-select' style={{fontSize:12}} value={fVisitor.rangerId} onChange={e=>{const r=rs.find(x=>x.id===e.target.value);setFVisitor(p=>({...p,rangerId:e.target.value,rangerName:r?.name||''}))}}><option value=''>Ranger</option>{rs.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
          <input className='form-input' style={{fontSize:12}} value={fVisitor.trail} onChange={e=>setFVisitor(p=>({...p,trail:e.target.value}))} placeholder='Trail Name'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' type='date' style={{fontSize:12}} value={fVisitor.date} onChange={e=>setFVisitor(p=>({...p,date:e.target.value}))}/>
          <input className='form-input' style={{fontSize:12}} value={fVisitor.gps} onChange={e=>setFVisitor(p=>({...p,gps:e.target.value}))} placeholder='GPS Coordinates'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:12}}>
          <input className='form-input' style={{fontSize:12}} value={fVisitor.checkIn} onChange={e=>setFVisitor(p=>({...p,checkIn:e.target.value}))} placeholder='Check-in (HH:MM)'/>
          <input className='form-input' style={{fontSize:12}} value={fVisitor.checkOut} onChange={e=>setFVisitor(p=>({...p,checkOut:e.target.value}))} placeholder='Check-out (HH:MM)'/>
        </div>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,visitor:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#1A6B4A',color:'#fff'}} onClick={()=>{if(!fVisitor.hikerName||!fVisitor.rangerId)return;setVisitors(prev=>[{id:'VIS-'+uid(),...fVisitor,photos:''},...prev]);setSf(p=>({...p,visitor:false}))}}>Save</button>
        </div>
      </div></div>)})()}

    {sf.incident&&(()=>{
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,incident:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14,color:'#DC2626'}}>Report Incident</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <select className='form-select' style={{fontSize:12}} value={fIncident.rangerId} onChange={e=>{const r=rs.find(x=>x.id===e.target.value);setFIncident(p=>({...p,rangerId:e.target.value,rangerName:r?.name||''}))}}><option value=''>Ranger</option>{rs.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
          <input className='form-input' style={{fontSize:12}} value={fIncident.trail} onChange={e=>setFIncident(p=>({...p,trail:e.target.value}))} placeholder='Trail Name'/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={fIncident.type} onChange={e=>setFIncident(p=>({...p,type:e.target.value}))} placeholder='Incident Type'/>
          <select className='form-select' style={{fontSize:12}} value={fIncident.severity} onChange={e=>setFIncident(p=>({...p,severity:e.target.value as any}))}><option>Low</option><option>Medium</option><option>High</option><option>Critical</option></select>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' type='date' style={{fontSize:12}} value={fIncident.date} onChange={e=>setFIncident(p=>({...p,date:e.target.value}))}/>
          <input className='form-input' style={{fontSize:12}} value={fIncident.time} onChange={e=>setFIncident(p=>({...p,time:e.target.value}))} placeholder='Time'/>
        </div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={fIncident.location} onChange={e=>setFIncident(p=>({...p,location:e.target.value}))} placeholder='Location'/>
        <textarea className='form-input' style={{width:'100%',marginBottom:8,fontSize:12,minHeight:60}} value={fIncident.description} onChange={e=>setFIncident(p=>({...p,description:e.target.value}))} placeholder='Incident Description'/>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:50}} value={fIncident.actionsTaken} onChange={e=>setFIncident(p=>({...p,actionsTaken:e.target.value}))} placeholder='Actions Taken'/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setSf(p=>({...p,incident:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#DC2626',color:'#fff'}} onClick={()=>{if(!fIncident.description||!fIncident.rangerId)return;setIncidents(prev=>[{id:'INC-'+uid(),...fIncident,status:'Open',reportedBy:un,photos:''},...prev]);setSf(p=>({...p,incident:false}))}}>Submit</button>
        </div>
      </div></div>)})()}
      </div>
    </div>
  </div>)
}
