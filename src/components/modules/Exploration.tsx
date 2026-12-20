'use client';
import DeptHome, { isLegacyView } from '@/components/ui/DeptHome';
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { USE_PROTO_DASHBOARD } from '@/components/proto/registry';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import { Plus, ClipboardList, FileText, CalendarDays, MapPin, Compass, Mountain, Image as ImageIcon, Users, CheckCircle2, AlertTriangle, Coins, Map as MapIcon, Camera, Activity, Wallet, X } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageSummary, type SummaryItem } from '@/components/ui/PageSummary';
import { useState, useMemo, useEffect } from 'react';
import { EXPLORATION_VIEWS, type ExplorationView } from '@/data/exploration-navigation';
import { useModuleView } from '@/lib/use-module-view';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useServerTable, ServerTableNotice } from '@/hooks/useServerTable';
import CalendarView from '@/components/ui/CalendarView';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import DeptEmployees from '@/components/ui/DeptEmployees';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface } from "@/components/ui/DashboardPrimitives";
import { Button } from '@/components/ui/FAC360Buttons';


type MissionStatus = 'Planning'|'Active'|'Completed'|'Cancelled';
type MissionType = 'Trail Discovery'|'Heritage Survey'|'GIS Mapping'|'Photography'|'Geological Survey'|'Marine Exploration'|'Archaeological'|'General Recon';
type SiteType = 'Trail'|'Heritage'|'Petroglyph'|'Natural Attraction'|'Archaeological'|'Cave'|'Water Source'|'Viewpoint';
type Difficulty = 'Easy'|'Moderate'|'Hard'|'Extreme';
type SiteStatus = 'Draft'|'Submitted'|'Under Review'|'Approved'|'Rejected';
type ProtectionLevel = 'Unprotected'|'Watch List'|'Protected'|'Restricted';

interface Mission2 {
  id:string; title:string; type:MissionType; teamLead:string; teamMembers:string[];
  goals:string; targetArea:string; status:MissionStatus; progress:number;
  startDate:string; endDate:string; budget:number; actualCost:number;
  notes:string; findings:string; description?:string; files?:Attachment[];
}
interface Site2 {
  id:string; missionId:string; name:string; type:SiteType; gpsLat:number; gpsLng:number;
  difficulty:Difficulty; distance:number; elevation:number; terrain:string;
  safetyRisk:'Low'|'Medium'|'High'|'Extreme'; description:string; flora:string; fauna:string;
  culturalSignificance:string; protection:ProtectionLevel; status:SiteStatus;
  submittedAt:string; approvedAt:string; waterAccess:boolean; emergencyAccess:string;
  seasonality:string; restrictions:string; files?:Attachment[];
}
interface Petroglyph2 {
  id:string; siteId:string; name:string; image:string; description:string;
  eraEstimate:string; significance:'Local'|'Regional'|'National'|'International';
  condition:'Excellent'|'Good'|'Fair'|'Poor'|'Critical';
  dimensions:string; material:string; discoveredAt:string; researcher:string; files?:Attachment[];
}
interface FieldReport2 {
  id:string; missionId:string; author:string; date:string; content:string;
  gpsLat:number; gpsLng:number; hazards:string; weather:string; visibility:string;
  photos:string[]; notes:string; files?:Attachment[];
}
interface Media2 {
  id:string; siteId:string; type:'Photo'|'Video'|'Drone'|'Audio'|'Document';
  dataUrl:string; caption:string; tags:string; uploadedAt:string; photographer:string;
  resolution:string; size:number; description?:string; files?:Attachment[];
}
interface TeamMember2 {
  id:string; name:string; role:string; expertise:string; phone:string;
  active:boolean; missions:number; certs:string; description?:string; files?:Attachment[];
}
interface WarningEntry {
  id:string; title:string; person:string; date:string; reason:string; issuedBy:string; file:string; fileName:string;
}
interface FineEntry {
  id:string; title:string; person:string; date:string; amount:number; reason:string; issuedBy:string; file:string; fileName:string;
}

const today=()=>new Date().toISOString().slice(0,10);
const uid=()=>Math.random().toString(36).slice(2,8).toUpperCase();
const num=(n:number)=>n.toLocaleString();

const M_TYPES:MissionType[]=['Trail Discovery','Heritage Survey','GIS Mapping','Photography','Geological Survey','Marine Exploration','Archaeological','General Recon'];
const M_STATS:MissionStatus[]=['Planning','Active','Completed','Cancelled'];
const S_TYPES:SiteType[]=['Trail','Heritage','Petroglyph','Natural Attraction','Archaeological','Cave','Water Source','Viewpoint'];
const DIFFS:Difficulty[]=['Easy','Moderate','Hard','Extreme'];
const S_STATS:SiteStatus[]=['Draft','Submitted','Under Review','Approved','Rejected'];
const PROTS:ProtectionLevel[]=['Unprotected','Watch List','Protected','Restricted'];
const SIGS=['Local','Regional','National','International'];
const CONS=['Excellent','Good','Fair','Poor','Critical'];
const M_ROLES=['Field Lead','GIS Specialist','Photographer','Researcher','Safety Officer','Guide'];

const stC=(s:string)=>({Planning:'#767266',Active:'#C46A34',Completed:'#1F6E43',Cancelled:'#C4332A',Draft:'#005172',Submitted:'#2779A2','Under Review':'#A85622',Approved:'#4B471A',Rejected:'#C6BC89',Low:'#3C3625',Medium:'#CB8A5E',High:'#86814E',Extreme:'#7E9FB0',Easy:'#1F6E43',Moderate:'#A85622',Hard:'#C46A34',Excellent:'#1F6E43',Good:'#2779A2',Fair:'#A85622',Poor:'#C4332A',Critical:'#A32A22',Local:'#767266',Regional:'#2779A2',National:'#A85622',International:'#C46A34',Unprotected:'#C4332A','Watch List':'#A85622',Protected:'#1F6E43',Restricted:'#A32A22',Trail:'#1F6E43',Heritage:'#A85622',Petroglyph:'#C46A34','Natural Attraction':'#126B93',Archaeological:'#A32A22',Cave:'#7A3B13','Water Source':'#2779A2',Viewpoint:'#0A3E56'}[s]||'#888');
const tyC=(t:string)=>({'Trail Discovery':'#1F6E43','Heritage Survey':'#A85622','GIS Mapping':'#2779A2',Photography:'#0A3E56','Geological Survey':'#282313','Marine Exploration':'#005172',Archaeological:'#A32A22','General Recon':'#7A3B13'}[t]||'#888');


const SEED_MISSIONS:Mission2[]=[
  {id:'MIS-001',title:'Northern Hajar Trail Survey',type:'Trail Discovery',teamLead:'Abdulrahman Al Awdah',teamMembers:['Ali Al Dhanhani','Manei Al Sereidi'],goals:'Discover and map 5 new hiking trails in the Northern Hajar range',targetArea:'Northern Hajar Mountains',status:'Active',progress:65,startDate:'2026-01-15',endDate:'2026-06-30',budget:85000,actualCost:42000,notes:'Good weather conditions, local guides cooperative',findings:'3 potential trails identified, 2 with water sources'},
  {id:'MIS-002',title:'Wadi Discovery Phase 3',type:'Trail Discovery',teamLead:'Ali Al Dhanhani',teamMembers:['Salem Al Dhanhani'],goals:'Complete mapping of Wadi system and identify heritage sites',targetArea:'Wadi Wurayah region',status:'Active',progress:40,startDate:'2026-03-01',endDate:'2026-08-31',budget:65000,actualCost:18000,notes:'Drone survey completed for upper wadi',findings:'2 petroglyph sites discovered'},
  {id:'MIS-003',title:'East Coast Heritage Survey',type:'Heritage Survey',teamLead:'Manei Al Sereidi',teamMembers:['Omar Abdulaziz'],goals:'Document heritage sites along the East Coast from Dibba to Khor Fakkan',targetArea:'East Coast shoreline',status:'Planning',progress:10,startDate:'2026-07-01',endDate:'2026-12-31',budget:95000,actualCost:0,notes:'Awaiting permit from Municipality',findings:''},
  {id:'MIS-004',title:'Summit Ridge Photo Documentation',type:'Photography',teamLead:'Omar Abdulaziz Farouq',teamMembers:['Ramy Osama'],goals:'Complete photographic survey of all major summit ridges for marketing',targetArea:'Jebel Qihwi, Jebel Yibir, Jebel Al Abyadh',status:'Completed',progress:100,startDate:'2026-01-10',endDate:'2026-04-15',budget:28000,actualCost:26500,notes:'All summits documented, aerial footage captured',findings:'1200+ photos, 15 drone videos archived'},
  {id:'MIS-005',title:'Petroglyph Documentation Project',type:'Archaeological',teamLead:'Abdulrahman Al Awdah',teamMembers:['Manei Al Sereidi'],goals:'Document, catalog and assess all known petroglyph sites in Fujairah',targetArea:'Multiple sites across Fujairah',status:'Active',progress:55,startDate:'2026-02-01',endDate:'2026-09-30',budget:120000,actualCost:55000,notes:'Collaboration with Fujairah Museum',findings:'8 sites catalogued, 45 individual petroglyphs recorded'},
];
const SEED_SITES:Site2[]=[
  {id:'SIT-001',missionId:'MIS-001',name:'Wadi Al Bih Ridge Trail',type:'Trail',gpsLat:25.3456,gpsLng:56.1234,difficulty:'Moderate',distance:8.5,elevation:620,terrain:'Rocky wadi bed and ridgeline',safetyRisk:'Medium',description:'Scenic ridge trail with panoramic views of the wadi and Gulf of Oman',flora:'Acacia, Ghaf, Date palms',fauna:'Mountain gazelle, Fox, Rock hyrax',culturalSignificance:'Historical trade route',protection:'Watch List',status:'Submitted',submittedAt:'2026-04-10',approvedAt:'',waterAccess:true,emergencyAccess:'Vehicle access at wadi entrance',seasonality:'Oct-Apr best',restrictions:'No camping on ridge'},
  {id:'SIT-002',missionId:'MIS-001',name:'Jebel Qihwi Summit Route',type:'Trail',gpsLat:25.4123,gpsLng:56.2345,difficulty:'Hard',distance:6.2,elevation:980,terrain:'Steep scree slopes and rock scrambles',safetyRisk:'High',description:'Challenging summit route to the highest peak in Fujairah',flora:'Mountain juniper, Wild olive',fauna:'Mountain goat, Eagle',culturalSignificance:'Summit used as watch point historically',protection:'Unprotected',status:'Draft',submittedAt:'',approvedAt:'',waterAccess:false,emergencyAccess:'Helicopter only',seasonality:'Nov-Mar',restrictions:'Experienced hikers only'},
  {id:'SIT-003',missionId:'MIS-005',name:'Wadi Saham Petroglyph Complex',type:'Petroglyph',gpsLat:25.2678,gpsLng:56.3456,difficulty:'Easy',distance:0.5,elevation:180,terrain:'Flat wadi floor',safetyRisk:'Low',description:'Concentration of over 15 petroglyph panels depicting animals, weapons and early writing',flora:'Date palms, Reeds',fauna:'None significant',culturalSignificance:'Major archaeological site from Bronze Age',protection:'Protected',status:'Approved',submittedAt:'2026-03-15',approvedAt:'2026-04-20',waterAccess:true,emergencyAccess:'Road access nearby',seasonality:'Year-round',restrictions:'No touching of petroglyphs'},
  {id:'SIT-004',missionId:'MIS-002',name:'Al Aqah Marine Cave',type:'Cave',gpsLat:25.4567,gpsLng:56.3678,difficulty:'Moderate',distance:2.1,elevation:15,terrain:'Rocky coast and cave interior',safetyRisk:'Medium',description:'Sea cave with unique limestone formations and underwater entrance at high tide',flora:'Marine algae',fauna:'Bats, Marine life',culturalSignificance:'Used by fishermen historically',protection:'Unprotected',status:'Draft',submittedAt:'',approvedAt:'',waterAccess:true,emergencyAccess:'Boat access',seasonality:'Low tide only',restrictions:'Life jacket required'},
  {id:'SIT-005',missionId:'MIS-003',name:'Dibba Heritage Watchtower',type:'Heritage',gpsLat:25.6234,gpsLng:56.2789,difficulty:'Easy',distance:0.3,elevation:45,terrain:'Paved path and stone steps',safetyRisk:'Low',description:'18th century watchtower with restored interior and panoramic coastal views',flora:'Cultivated gardens',fauna:'None',culturalSignificance:'Key defensive structure in Fujairah history',protection:'Protected',status:'Under Review',submittedAt:'2026-03-01',approvedAt:'',waterAccess:true,emergencyAccess:'Road access to base',seasonality:'Year-round',restrictions:'Entry fee applies'},
];
const SEED_PETROS:Petroglyph2[]=[
  {id:'PET-001',siteId:'SIT-003',name:'Warrior Panel',image:'',description:'Petroglyph panel depicting armed warriors with shields and spears, possibly a battle scene',eraEstimate:'2000-1500 BCE',significance:'National',condition:'Fair',dimensions:'3.2m x 1.8m',material:'Limestone',discoveredAt:'2018-03-15',researcher:'Dr. Sarah Al Mazroui'},
  {id:'PET-002',siteId:'SIT-003',name:'Animal Hunt Scene',image:'',description:'Depiction of a hunting scene with oryx, gazelles and hunters with bows',eraEstimate:'1500-1000 BCE',significance:'Regional',condition:'Good',dimensions:'2.5m x 1.2m',material:'Limestone',discoveredAt:'2018-03-15',researcher:'Dr. Sarah Al Mazroui'},
  {id:'PET-003',siteId:'SIT-003',name:'Geometric Symbols',image:'',description:'Abstract geometric patterns and symbols, possibly early writing or astronomical markers',eraEstimate:'1000-500 BCE',significance:'International',condition:'Poor',dimensions:'1.8m x 0.9m',material:'Sandstone',discoveredAt:'2019-11-20',researcher:'Abdulrahman Al Awdah'},
];
const SEED_REPORTS:FieldReport2[]=[
  {id:'RPT-001',missionId:'MIS-001',author:'Ali Al Dhanhani',date:'2026-03-10',content:'Day 1 of Northern Hajar survey. Explored the eastern ridge of Wadi Al Bih. Found potential trail following an old goat path with moderate difficulty. Water source identified at midpoint. No safety hazards observed.',gpsLat:25.3456,gpsLng:56.1234,hazards:'None',weather:'Clear, 28C',visibility:'Excellent',photos:[],notes:'Recommended for intermediate hikers'},
  {id:'RPT-002',missionId:'MIS-001',author:'Abdulrahman Al Awdah',date:'2026-04-05',content:'Upper section survey complete. Found possible connection to existing trail network near Jebel Qihwi base. Steep sections will require safety rails. Spectacular views of the Gulf.',gpsLat:25.3890,gpsLng:56.1890,hazards:'Loose scree on switchbacks',weather:'Partly cloudy, 26C',visibility:'Good',photos:[],notes:'Safety assessment needed for steep section'},
  {id:'RPT-003',missionId:'MIS-005',author:'Abdulrahman Al Awdah',date:'2026-04-20',content:'Visited Wadi Saham petroglyph site for detailed documentation. Weathering is affecting some panels. Conservation assessment recommended for the Geometric Symbols panel.',gpsLat:25.2678,gpsLng:56.3456,hazards:'Uneven ground near panels',weather:'Hot, 34C',visibility:'Good',photos:[],notes:'Shading structures recommended for visitor viewing'},
];
const SEED_MEDIA:Media2[]=[
  {id:'MED-001',siteId:'SIT-001',type:'Photo',dataUrl:'',caption:'Wadi Al Bih Ridge Panorama',tags:'trail,ridge,panorama',uploadedAt:'2026-03-12',photographer:'Omar Abdulaziz',resolution:'4K',size:3.2},
  {id:'MED-002',siteId:'SIT-003',type:'Photo',dataUrl:'',caption:'Warrior Panel Petroglyph Detail',tags:'petroglyph,archaeology,panel',uploadedAt:'2026-04-22',photographer:'Ramy Osama',resolution:'4K',size:5.1},
  {id:'MED-003',siteId:'SIT-002',type:'Drone',dataUrl:'',caption:'Jebel Qihwi Summit Aerial',tags:'summit,drone,aerial,routing',uploadedAt:'2026-03-28',photographer:'Omar Abdulaziz',resolution:'4K',size:35},
  {id:'MED-004',siteId:'SIT-001',type:'Video',dataUrl:'',caption:'Trail Walkthrough Eastern Ridge',tags:'trail,video,walkthrough',uploadedAt:'2026-03-15',photographer:'Omar Abdulaziz',resolution:'1080p',size:120},
];
const SEED_TEAM:TeamMember2[]=[
  {id:'MEM-001',name:'Abdulrahman Al Awdah',role:'Field Lead',expertise:'Trail Discovery,Navigation,Archaeology',phone:'+971501234567',active:true,missions:8,certs:'WTGA Guide, Archaeology Field Technician'},
  {id:'MEM-002',name:'Ali Al Dhanhani',role:'GIS Specialist',expertise:'GIS Mapping,Drone Survey,GPS Tracking',phone:'+971502345678',active:true,missions:5,certs:'Drone Pilot License, GIS Professional'},
  {id:'MEM-003',name:'Manei Al Sereidi',role:'Researcher',expertise:'Heritage Documentation,Petroglyph Analysis,History',phone:'+971503456789',active:true,missions:6,certs:'MA Archaeology, Heritage Management'},
  {id:'MEM-004',name:'Omar Abdulaziz Farouq',role:'Photographer',expertise:'Photography,Videography,Drone Operation',phone:'+971504567890',active:true,missions:4,certs:'Professional Photography Diploma'},
  {id:'MEM-005',name:'Ramy Osama',role:'Safety Officer',expertise:'First Aid,Risk Assessment,Search & Rescue',phone:'+971505678901',active:true,missions:3,certs:'EMT, Wilderness First Responder'},
];

export default function Exploration() {
  const { budgetData, currentUser } = useERP();
  const [tab,setTab]=useModuleView<ExplorationView>('exploration', 'dashboard', EXPLORATION_VIEWS);
  // Registers live in the ERP database (19 Dec 2026). SEED_* rows are the old
  // built-in samples: never saved, only used to skip untouched samples when this
  // browser's old localStorage copy is moved up.
  const missionsT=useServerTable<Mission2>('exploration_missions',{legacyKey:'exp_missions',samples:SEED_MISSIONS});
  const {rows:missions,setRows:setMissions}=missionsT;
  const sitesT=useServerTable<Site2>('exploration_sites',{legacyKey:'exp_sites',samples:SEED_SITES,normalize:r=>({...r,waterAccess:!!Number(r.waterAccess)})});
  const {rows:sites,setRows:setSites}=sitesT;
  const petrosT=useServerTable<Petroglyph2>('exploration_petroglyphs',{legacyKey:'exp_petros',samples:SEED_PETROS});
  const {rows:petros,setRows:setPetros}=petrosT;
  const reportsT=useServerTable<FieldReport2>('exploration_reports',{legacyKey:'exp_reports',samples:SEED_REPORTS});
  const {rows:reports,setRows:setReports}=reportsT;
  const mediaT=useServerTable<Media2>('exploration_media',{legacyKey:'exp_media',samples:SEED_MEDIA});
  const {rows:media,setRows:setMedia}=mediaT;
  const teamT=useServerTable<TeamMember2>('exploration_team',{legacyKey:'exp_team',samples:SEED_TEAM,normalize:r=>({...r,active:!!Number(r.active)})});
  const {rows:team,setRows:setTeam}=teamT;
  const warnsT=useServerTable<WarningEntry>('exploration_warnings',{legacyKey:'exp_warnings'});
  const {rows:warns,setRows:setWarns}=warnsT;
  const finesT=useServerTable<FineEntry>('exploration_fines',{legacyKey:'exp_fines'});
  const {rows:fines,setRows:setFines}=finesT;
  const expTables=[missionsT,sitesT,petrosT,reportsT,mediaT,teamT,warnsT,finesT];
  const [sf,setSf]=useState<Record<string,boolean>>({});
  const [selMis,setSelMis]=useState<string|null>(null);
  const [selSite,setSelSite]=useState<Site2|null>(null);
  const [selPetro,setSelPetro]=useState<Petroglyph2|null>(null);
  const [selReport,setSelReport]=useState<FieldReport2|null>(null);
  const [selMedia,setSelMedia]=useState<Media2|null>(null);
  const [selMember,setSelMember]=useState<TeamMember2|null>(null);
  const [fStat,setFStat]=useState('All');
  const [fType,setFType]=useState('All');
  const [q,setQ]=useState('');
  const [editId,setEditId]=useState<string|null>(null);

  const [fmMis,setFmMis]=useState<Mission2>({id:'',title:'',type:'Trail Discovery',teamLead:'',teamMembers:[],goals:'',targetArea:'',status:'Planning',progress:0,startDate:'',endDate:'',budget:0,actualCost:0,notes:'',findings:'',description:'',files:[]as Attachment[]});
  const [fmSite,setFmSite]=useState<Site2>({id:'',missionId:'',name:'',type:'Trail',gpsLat:0,gpsLng:0,difficulty:'Moderate',distance:0,elevation:0,terrain:'',safetyRisk:'Low',description:'',flora:'',fauna:'',culturalSignificance:'',protection:'Unprotected',status:'Draft',submittedAt:'',approvedAt:'',waterAccess:false,emergencyAccess:'',seasonality:'',restrictions:'',files:[]as Attachment[]});
  const [fmPetro,setFmPetro]=useState<Petroglyph2>({id:'',siteId:'',name:'',image:'',description:'',eraEstimate:'',significance:'Local',condition:'Good',dimensions:'',material:'',discoveredAt:'',researcher:'',files:[]as Attachment[]});
  const [fmReport,setFmReport]=useState<FieldReport2>({id:'',missionId:'',author:'',date:today(),content:'',gpsLat:0,gpsLng:0,hazards:'',weather:'',visibility:'',photos:[],notes:'',files:[]as Attachment[]});
  const [fmMedia,setFmMedia]=useState<Media2>({id:'',siteId:'',type:'Photo',dataUrl:'',caption:'',tags:'',uploadedAt:today(),photographer:'',resolution:'',size:0,description:'',files:[]as Attachment[]});
  const [fmMember,setFmMember]=useState<TeamMember2>({id:'',name:'',role:'Field Lead',expertise:'',phone:'',active:true,missions:0,certs:'',description:'',files:[]as Attachment[]});

  useEffect(()=>{setFStat('All');setFType('All');setQ('');setSelMis(null);setSelSite(null)},[tab]);

  const activeMis=missions.filter(m=>m.status==='Active');
  const compMis=missions.filter(m=>m.status==='Completed');
  const planningMis=missions.filter(m=>m.status==='Planning');
  const pendSites=sites.filter(s=>s.status==='Submitted'||s.status==='Under Review');
  const approvedSites=sites.filter(s=>s.status==='Approved');
  const totalDist=sites.reduce((s,x)=>s+x.distance,0);
  const highRisk=sites.filter(s=>s.safetyRisk==='High'||s.safetyRisk==='Extreme').length;

  const misMap=useMemo(()=>{const m:Record<string,Mission2>={};missions.forEach(x=>{m[x.id]=x});return m},[missions]);

  const expPending: PendingItem[] = [
    ...pendSites.slice(0, 2).map(s => ({
      id: `site-review-${s.id}`,
      title: s.name,
      refNo: s.id,
      owner: misMap[s.missionId]?.teamLead,
      submitted: s.submittedAt || undefined,
      priority: s.safetyRisk,
      status: s.status,
      onClick: () => { setTab('sites'); setSelSite(s); },
    })),
    ...sites.filter(s => ['High', 'Extreme'].includes(s.safetyRisk) && s.protection === 'Unprotected').slice(0, 2).map(s => ({
      id: `site-risk-${s.id}`,
      title: `${s.name} — unprotected`,
      refNo: s.id,
      owner: misMap[s.missionId]?.teamLead,
      priority: s.safetyRisk,
      status: s.protection,
      onClick: () => { setTab('sites'); setSelSite(s); },
    })),
  ].slice(0, 5);

  const expActions: DashboardAction[] = [
    { label: 'New Mission', icon: <Plus size={16} />, primary: true, tone: 'teal', onClick: () => { setEditId(null); setFmMis({ id: '', title: '', type: 'Trail Discovery', teamLead: '', teamMembers: [], goals: '', targetArea: '', status: 'Planning', progress: 0, startDate: '', endDate: '', budget: 0, actualCost: 0, notes: '', findings: '', files: [] }); setSf(s => ({ ...s, mis: true })); } },
    { label: 'Missions', icon: <ClipboardList size={16} />, tone: 'orange', onClick: () => setTab('missions') },
    { label: 'Sites & Trails', icon: <MapPin size={16} />, tone: 'green', onClick: () => setTab('sites') },
    { label: 'Petroglyphs', icon: <FileText size={16} />, tone: 'teal', onClick: () => setTab('petroglyphs') },
    { label: 'Field Reports', icon: <CalendarDays size={16} />, tone: 'ghost', onClick: () => setTab('reports') },
  ];

  const filteredMis=missions.filter(m=>(fStat==='All'||m.status===fStat)&&(fType==='All'||m.type===fType)&&(!q||m.title.toLowerCase().includes(q.toLowerCase())||m.targetArea.toLowerCase().includes(q.toLowerCase())));

  const handleMis=(e:React.FormEvent)=>{e.preventDefault();const ex=missions.find(x=>x.id===editId);if(ex){setMissions(missions.map(x=>x.id===editId?{...fmMis}:x))}else{setMissions([{...fmMis,id:'MIS-'+uid()},...missions])};setSf(s=>({...s,mis:false}));setEditId(null)};
  const handleSite=(e:React.FormEvent)=>{e.preventDefault();const ex=sites.find(x=>x.id===editId);if(ex){setSites(sites.map(x=>x.id===editId?{...fmSite}:x))}else{setSites([{...fmSite,id:'SIT-'+uid()},...sites])};setSf(s=>({...s,site:false}));setEditId(null)};
  const handlePetro=(e:React.FormEvent)=>{e.preventDefault();const ex=petros.find(x=>x.id===editId);if(ex){setPetros(petros.map(x=>x.id===editId?{...fmPetro}:x))}else{setPetros([{...fmPetro,id:'PET-'+uid()},...petros])};setSf(s=>({...s,pet:false}));setEditId(null)};
  const handleReport=(e:React.FormEvent)=>{e.preventDefault();const ex=reports.find(x=>x.id===editId);if(ex){setReports(reports.map(x=>x.id===editId?{...fmReport}:x))}else{setReports([{...fmReport,id:'RPT-'+uid()},...reports])};setSf(s=>({...s,rpt:false}));setEditId(null)};
  const handleMedia=(e:React.FormEvent)=>{e.preventDefault();const ex=media.find(x=>x.id===editId);if(ex){setMedia(media.map(x=>x.id===editId?{...fmMedia}:x))}else{setMedia([{...fmMedia,id:'MED-'+uid()},...media])};setSf(s=>({...s,med:false}));setEditId(null)};
  const handleMember=(e:React.FormEvent)=>{e.preventDefault();const ex=team.find(x=>x.id===editId);if(ex){setTeam(team.map(x=>x.id===editId?{...fmMember}:x))}else{setTeam([{...fmMember,id:'MEM-'+uid()},...team])};setSf(s=>({...s,mem:false}));setEditId(null)};

  const siteMap=useMemo(()=>{const m:Record<string,Site2>={};sites.forEach(s=>{m[s.id]=s});return m},[sites]);

  const statsArray = [
    { l:'Total Missions', v:missions.length, ic:'', c:'#C46A34' },
    { l:'Active Missions', v:activeMis.length, ic:'', c:'#C46A34' },
    { l:'Completed', v:compMis.length, ic:'', c:'#1F6E43' },
    { l:'Sites Found', v:sites.length, ic:'', c:'#1F6E43' },
    { l:'Petroglyphs', v:petros.length, ic:'', c:'#C46A34' },
  ];

  /* Page head: icon, one-line purpose and a summary of real figures (Dec 2026). */
  const yr=String(new Date().getFullYear());
  const aedN=(n:number)=>'AED '+Math.round(n).toLocaleString('en-US');
  const ic=(I:typeof Compass)=><I size={22} />;
  const pageHead=():{icon:React.ReactNode;subtitle:string;summary?:SummaryItem[]}|null=>{switch(tab){
    case 'missions':return{icon:ic(Compass),subtitle:'Planned field trips with their team, area, dates, budget and progress',summary:[
      {label:'Missions',value:missions.length,caption:`${missions.filter(m=>String(m.startDate).startsWith(yr)).length} this year`},
      {label:'Active',value:activeMis.length,caption:'In the field now'},
      {label:'Planning',value:missions.filter(m=>m.status==='Planning').length,caption:'Not started yet'},
      {label:'Completed',value:compMis.length,caption:`${missions.length?Math.round(compMis.length/missions.length*100):0}% of all missions`},
      {label:'Budget used',value:aedN(missions.reduce((n,m)=>n+(Number(m.actualCost)||0),0)),caption:`of ${aedN(missions.reduce((n,m)=>n+(Number(m.budget)||0),0))}`}]};
    case 'sites':return{icon:ic(MapPin),subtitle:'Trails, heritage sites and viewpoints found on missions, with GPS and protection level',summary:[
      {label:'Sites',value:sites.length,caption:'In the register'},
      {label:'Approved',value:sites.filter(x=>x.status==='Approved').length,caption:'Reviewed and open'},
      {label:'Waiting review',value:pendSites.length,caption:'Submitted or under review',tone:pendSites.length?'warn':undefined},
      {label:'High risk',value:sites.filter(x=>x.safetyRisk==='High'||x.safetyRisk==='Extreme').length,caption:'Extreme or high risk'},
      {label:'Protected',value:sites.filter(x=>x.protection==='Protected'||x.protection==='Restricted').length,caption:'Protected or restricted'}]};
    case 'petroglyphs':return{icon:ic(Mountain),subtitle:'Rock carvings with their site, era, significance and condition',summary:[
      {label:'Petroglyphs',value:petros.length,caption:'Recorded'},
      {label:'National or higher',value:petros.filter(x=>x.significance==='National'||x.significance==='International').length,caption:'Significance'},
      {label:'Poor or critical',value:petros.filter(x=>x.condition==='Poor'||x.condition==='Critical').length,caption:'Need protection',tone:petros.some(x=>x.condition==='Critical')?'crit':undefined},
      {label:'Sites with carvings',value:new Set(petros.map(x=>x.siteId).filter(Boolean)).size,caption:'Distinct sites'}]};
    case 'reports':return{icon:ic(FileText),subtitle:'Reports filed after each mission, with GPS, hazards and weather',summary:[
      {label:'Field reports',value:reports.length,caption:'Filed'},
      {label:'This year',value:reports.filter(r=>String(r.date).startsWith(yr)).length,caption:yr},
      {label:'With hazards',value:reports.filter(r=>String(r.hazards||'').trim()).length,caption:'Hazard noted',tone:reports.some(r=>String(r.hazards||'').trim())?'warn':undefined},
      {label:'Missions reported',value:new Set(reports.map(r=>r.missionId).filter(Boolean)).size,caption:`of ${missions.length} missions`}]};
    case 'media':return{icon:ic(Camera),subtitle:'Photos, videos and drone footage from the field, linked to their site',summary:[
      {label:'Media items',value:media.length,caption:'In the library'},
      {label:'Photos',value:media.filter(m=>m.type==='Photo').length,caption:'Still images'},
      {label:'Video and drone',value:media.filter(m=>m.type==='Video'||m.type==='Drone').length,caption:'Footage'},
      {label:'Sites covered',value:new Set(media.map(m=>m.siteId).filter(Boolean)).size,caption:`of ${sites.length} sites`}]};
    case 'team':return{icon:ic(Users),subtitle:'Field leads, guides and specialists who join missions',summary:[
      {label:'Team members',value:team.length,caption:'In the unit'},
      {label:'Active',value:team.filter(t=>t.active).length,caption:'Available for missions'},
      {label:'With certificates',value:team.filter(t=>String(t.certs||'').trim()).length,caption:'Certificates on file'}]};
    case 'approvals':return{icon:ic(CheckCircle2),subtitle:'New sites waiting for review before they open',summary:[
      {label:'Waiting',value:pendSites.length,caption:'Submitted or under review',tone:pendSites.length?'warn':undefined},
      {label:'Approved',value:sites.filter(x=>x.status==='Approved').length,caption:'All time'},
      {label:'Sites',value:sites.length,caption:'In the register'}]};
    case 'analytics':return{icon:ic(Activity),subtitle:'Mission success, site mix, protection and budget against actual'};
    case 'calendar':return{icon:ic(CalendarDays),subtitle:'Missions, site visits, reports and reviews by date'};
    case 'warnings':return{icon:ic(AlertTriangle),subtitle:'Warnings given to visitors or operators who broke a site rule',summary:[
      {label:'Warnings',value:warns.length,caption:'All time'},
      {label:'This year',value:warns.filter(w=>String(w.date).startsWith(yr)).length,caption:yr},
      {label:'People warned',value:new Set(warns.map(w=>w.person).filter(Boolean)).size,caption:'Distinct people'}]};
    case 'fines':return{icon:ic(Coins),subtitle:'Fines issued when a warning was not enough',summary:[
      {label:'Fines',value:fines.length,caption:'All time'},
      {label:'Total amount',value:aedN(fines.reduce((n,f)=>n+(Number(f.amount)||0),0)),caption:'Issued'},
      {label:'This year',value:fines.filter(f=>String(f.date).startsWith(yr)).length,caption:yr},
      {label:'People fined',value:new Set(fines.map(f=>f.person).filter(Boolean)).size,caption:'Distinct people'}]};
    case 'my-budget':return{icon:ic(Wallet),subtitle:'Exploration budget lines, spending and requests'};
    default:return null;}};
  const head=pageHead();

  return (<div className="fac-exploration-workspace">
      <ModuleHeader moduleId="exploration" title={tab === 'dashboard' ? undefined : (EXPLORATION_VIEWS.find(v => v.id === tab)?.label)} display={head ? true : undefined} displayIcon={head?.icon} subtitle={head?.subtitle} />
      {head?.summary && <div style={{ margin: '0 0 16px' }}><PageSummary label={(EXPLORATION_VIEWS.find(v => v.id === tab)?.label || 'Exploration') + ' summary'} items={head.summary} /></div>}
      {tab !== 'dashboard' && <ServerTableNotice errors={expTables.map(t => t.error)} onClose={() => expTables.forEach(t => t.clearError())} />}

    <div style={{ display: 'flex', gap: 20 }}>

      <div style={{ flex: 1, minWidth: 0 }}>
        

    {/* === DASHBOARD === */}
    {tab==='dashboard'&&!isLegacyView()&&<DeptHome id="exploration" />}
    {tab==='dashboard'&&isLegacyView()&&USE_PROTO_DASHBOARD&&<ProtoDashboard module="exploration" />}
    {tab==='dashboard'&&isLegacyView()&&!USE_PROTO_DASHBOARD&&(<DashboardSurface><div>
      <DeptEmployees dept="Exploration" />

      <EnterpriseDashboard
        department="Exploration"
        sources={{missions,sites,reports,petroglyphs:petros,exposedSites:sites.filter(r=>['High','Extreme'].includes(r.safetyRisk)&&r.protection==='Unprotected')}}
        scope="Current module records"
        description="Coordinate exploration missions, discovered sites, petroglyph archives and field reports, with sites awaiting review and high-risk unprotected locations called out below."
        pending={expPending}
        quickActions={expActions}
      />

      {sites.length>0&&(<DashboardPanel className="panel" style={{marginBottom:16}}>
        <div style={{fontSize:12,fontWeight:700,color: 'var(--fac-text)',marginBottom:10}}>Safety Risk Distribution</div>
        <div>
          {['Low','Medium','High','Extreme'].map(r=>{const cnt=sites.filter(s=>s.safetyRisk===r).length;const pct=sites.length?((cnt/sites.length)*100)+'%':'0%';return(<div key={r} style={{marginBottom:6}}><div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:2}}><span>{r}</span><span style={{fontWeight:700,color:stC(r)}}>{cnt}</span></div><div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:pct,background:stC(r),borderRadius:2}}/></div></div>)})}
        </div>
      </DashboardPanel>)}
    </div></DashboardSurface>)}

    {/* === MISSIONS === */}
    {tab==='missions'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          {['All',...M_STATS].map(s=>(<button key={s} onClick={()=>{setFStat(s)}} style={{padding:'4px 10px',borderRadius:6,border:'none',cursor:'pointer',fontSize:12,fontWeight:fStat===s?700:400,background:fStat===s?'#C46A34':'var(--input-bg)',color:fStat===s?'#fff':'var(--text-main)'}}>{s}</button>))}
          {['All',...M_TYPES].slice(0,5).map(t=>(<button key={t} onClick={()=>{setFType(t)}} style={{padding:'4px 10px',borderRadius:6,border:'none',cursor:'pointer',fontSize:12,fontWeight:fType===t?700:400,background:fType===t?'#C46A34':'var(--input-bg)',color:fType===t?'#fff':'var(--text-main)'}}>{t}</button>))}
          <input placeholder='Search missions...' value={q} onChange={e=>setQ(e.target.value)} style={{padding:'4px 8px',borderRadius:6,border:'1px solid var(--card-border)',background:'var(--input-bg)',color:'var(--text-main)',fontSize:12,width:160}}/>
        </div>
        <Button variant="primary" style={{background:'#C46A34'}} onClick={()=>{setEditId(null);setFmMis({id:'',title:'',type:'Trail Discovery',teamLead:'',teamMembers:[],goals:'',targetArea:'',status:'Planning',progress:0,startDate:'',endDate:'',budget:0,actualCost:0,notes:'',findings:'',files:[]});setSf(s=>({...s,mis:true}))}}>+ New Mission</Button>
      </div>
      {filteredMis.length===0&&<EmptyState icon={<Compass />} title={missions.length?'No missions match these filters':'No missions yet'} desc={missions.length?'Change the status or type filter, or clear the search.':'A mission is a planned field trip: trail discovery, heritage survey, GIS mapping or photography. Start with “+ New mission” at the top right.'} />}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(300px, 1fr))',gap:12}}>
        {filteredMis.map(m=>{
          const siteCnt=sites.filter(s=>s.missionId===m.id).length;
          return(<div key={m.id} style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:14,cursor:'pointer'}} onClick={()=>setSelMis(m.id)}>
            <div style={{display:'flex',justifyContent:'space-between',marginBottom:6}}>
              <span style={{background:tyC(m.type)+'20',color:tyC(m.type),padding:'2px 8px',borderRadius:6,fontSize:12,fontWeight:600}}>{m.type}</span>
              <span style={{background:stC(m.status)+'20',color:stC(m.status),padding:'2px 8px',borderRadius:6,fontSize:12,fontWeight:600}}>{m.status}</span>
            </div>
            <div style={{fontWeight:700,fontSize:14,marginBottom:2}}>{m.title}</div>
            <div style={{fontSize:12,color:'var(--text-sub)',marginBottom:4}}> {m.teamLead} ·  {m.targetArea}</div>
            <div style={{marginBottom:4}}><div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:2}}><span>Progress</span><span>{m.progress}%</span></div><div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:m.progress+'%',background:stC(m.status),borderRadius:2}}/></div></div>
            <div style={{display:'flex',gap:8,fontSize:12,color:'var(--text-sub)'}}>
              <span> {siteCnt} sites</span>
              <span> {m.startDate} → {m.endDate}</span>
              <span> AED {num(m.budget)}</span>
            </div>
          </div>)
        })}
      </div>
      {selMis&&(()=>{
        const m=missions.find(x=>x.id===selMis);if(!m)return null;
        const misSites=sites.filter(s=>s.missionId===m.id);
        const misRp=reports.filter(r=>r.missionId===m.id);
        return(<div className='modal-overlay' onClick={()=>setSelMis(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:600,background:'var(--card)',borderRadius:14,padding:20}}>
          <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}><div><div style={{fontSize:16,fontWeight:700}}>{m.title}</div><div style={{fontSize:12,color:'var(--text-sub)'}}>{m.type} · {m.status}</div></div><button onClick={()=>setSelMis(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:20}} aria-label="Close"><X size={16} aria-hidden="true" /></button></div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,fontSize:12,marginBottom:8}}>
            <div><span style={{color:'var(--text-sub)'}}>Team Lead:</span> {m.teamLead}</div><div><span style={{color:'var(--text-sub)'}}>Target Area:</span> {m.targetArea}</div>
            <div><span style={{color:'var(--text-sub)'}}>Start:</span> {m.startDate}</div><div><span style={{color:'var(--text-sub)'}}>End:</span> {m.endDate}</div>
            <div><span style={{color:'var(--text-sub)'}}>Budget:</span> AED {num(m.budget)}</div><div><span style={{color:'var(--text-sub)'}}>Cost:</span> AED {num(m.actualCost)}</div>
          </div>
          <div style={{fontSize:12,marginBottom:6}}><span style={{color:'var(--text-sub)'}}>Goals:</span> {m.goals}</div>
          {m.findings&&<div style={{fontSize:12,marginBottom:6,padding:8,background:'var(--input-bg)',borderRadius:6}}><span style={{color:'var(--text-sub)'}}>Findings:</span> {m.findings}</div>}
          <div style={{display:'flex',gap:12,fontSize:12,color:'var(--text-sub)',borderTop:'1px solid var(--border)',paddingTop:8,marginTop:8}}>
            <span> {misSites.length} sites</span><span> {misRp.length} reports</span><span> {m.teamMembers.length} members</span>
          </div>
        </div></div>)
      })()}
      {sf.mis&&(<div className='modal-overlay' onClick={()=>setSf(s=>({...s,mis:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:600,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:12}}>{editId?'Edit Mission':'New Exploration Mission'}</div>
        <form onSubmit={handleMis}>
          <div className="form-group"><label className="form-label">Mission Title</label><input className="form-input" value={fmMis.title} onChange={e=>setFmMis(p=>({...p,title:e.target.value}))} required/></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Type</label><select className="form-select" value={fmMis.type} onChange={e=>setFmMis(p=>({...p,type:e.target.value as MissionType}))}>{M_TYPES.map(t=>(<option key={t}>{t}</option>))}</select></div>
          <div className="form-group"><label className="form-label">Status</label><select className="form-select" value={fmMis.status} onChange={e=>setFmMis(p=>({...p,status:e.target.value as MissionStatus}))}>{M_STATS.map(s=>(<option key={s}>{s}</option>))}</select></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Team Lead</label><input className="form-input" value={fmMis.teamLead} onChange={e=>setFmMis(p=>({...p,teamLead:e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Target Area</label><input className="form-input" value={fmMis.targetArea} onChange={e=>setFmMis(p=>({...p,targetArea:e.target.value}))}/></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Start Date</label><input type="date" className="form-input" value={fmMis.startDate} onChange={e=>setFmMis(p=>({...p,startDate:e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">End Date</label><input type="date" className="form-input" value={fmMis.endDate} onChange={e=>setFmMis(p=>({...p,endDate:e.target.value}))}/></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Budget (AED)</label><input type="number" className="form-input" value={fmMis.budget} onChange={e=>setFmMis(p=>({...p,budget:+e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Progress %</label><input type="number" min="0" max="100" className="form-input" value={fmMis.progress} onChange={e=>setFmMis(p=>({...p,progress:+e.target.value}))}/></div></div>
          <div className="form-group"><label className="form-label">Goals</label><textarea className="form-input" rows={2} value={fmMis.goals} onChange={e=>setFmMis(p=>({...p,goals:e.target.value}))} style={{resize:'vertical'}}/></div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" rows={2} value={fmMis.notes} onChange={e=>setFmMis(p=>({...p,notes:e.target.value}))} style={{resize:'vertical'}}/></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={fmMis.description} onChange={e=>setFmMis(p=>({...p,description:e.target.value}))} placeholder="Describe in detail" /></div>
          <FileUpload files={fmMis.files||[]} setFiles={(fn)=>setFmMis(p=>({...p,files:typeof fn==='function'?fn(p.files||[]):fn}))} color="#C46A34" />
          <div className="form-actions"><Button variant="secondary" onClick={()=>setSf(s=>({...s,mis:false}))}>Cancel</Button><Button variant="primary" type="submit" style={{background:'#C46A34'}}>{editId?'Save':'Create Mission'}</Button></div>
        </form>
      </div></div>)}
    </div>)}

    {/* === SITES & TRAILS === */}
    {tab==='sites'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          {['All',...S_TYPES].slice(0,6).map(t=>(<button key={t} onClick={()=>setFType(t)} style={{padding:'4px 10px',borderRadius:6,border:'none',cursor:'pointer',fontSize:12,fontWeight:fType===t?700:400,background:fType===t?'#C46A34':'var(--input-bg)',color:fType===t?'#fff':'var(--text-main)'}}>{t}</button>))}
          <input placeholder='Search sites...' value={q} onChange={e=>setQ(e.target.value)} style={{padding:'4px 8px',borderRadius:6,border:'1px solid var(--card-border)',background:'var(--input-bg)',color:'var(--text-main)',fontSize:12,width:160}}/>
        </div>
        <Button variant="primary" style={{background:'#C46A34'}} onClick={()=>{setEditId(null);setFmSite({id:'',missionId:'',name:'',type:'Trail',gpsLat:0,gpsLng:0,difficulty:'Moderate',distance:0,elevation:0,terrain:'',safetyRisk:'Low',description:'',flora:'',fauna:'',culturalSignificance:'',protection:'Unprotected',status:'Draft',submittedAt:'',approvedAt:'',waterAccess:false,emergencyAccess:'',seasonality:'',restrictions:'',files:[]});setSf(s=>({...s,site:true}))}}>+ New Site</Button>
      </div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
          <th style={{textAlign:'left',padding:'8px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase'}}>Name</th>
          <th style={{textAlign:'left',padding:'8px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase'}}>Type</th>
          <th style={{textAlign:'center',padding:'8px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase'}}>Difficulty</th>
          <th style={{textAlign:'center',padding:'8px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase'}}>Dist (km)</th>
          <th style={{textAlign:'center',padding:'8px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase'}}>Elev (m)</th>
          <th style={{textAlign:'center',padding:'8px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase'}}>Risk</th>
          <th style={{textAlign:'center',padding:'8px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase'}}>Status</th>
          <th style={{textAlign:'center',padding:'8px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase'}}>Actions</th>
        </tr></thead>
        {sites.length===0&&<caption style={{captionSide:'bottom',padding:0}}><EmptyState icon={<MapPin />} title='No sites or trails yet' desc='Each trail, heritage site or viewpoint found on a mission, with GPS, difficulty and protection level. Start with “+ New site” at the top right.' /></caption>}
        <tbody>{sites.filter(s=>(fType==='All'||s.type===fType)&&(!q||s.name.toLowerCase().includes(q.toLowerCase())||s.description.toLowerCase().includes(q.toLowerCase()))).map(s=>{
          const m=misMap[s.missionId];
          return(<tr key={s.id} style={{borderBottom:'1px solid var(--border)',cursor:'pointer'}} onClick={()=>setSelSite(s)}>
            <td style={{padding:'8px 10px',fontWeight:600,fontSize:12}}>{s.name}</td>
            <td style={{padding:'8px 10px'}}><span style={{background:stC(s.type)+'20',color:stC(s.type),padding:'2px 8px',borderRadius:6,fontSize:12,fontWeight:600}}>{s.type}</span></td>
            <td style={{textAlign:'center',padding:'8px 10px',fontSize:12}}><span style={{color:stC(s.difficulty),fontWeight:600}}>{s.difficulty}</span></td>
            <td style={{textAlign:'center',padding:'8px 10px',fontSize:12}}>{s.distance}</td>
            <td style={{textAlign:'center',padding:'8px 10px',fontSize:12}}>{s.elevation}</td>
            <td style={{textAlign:'center',padding:'8px 10px'}}><span style={{color:stC(s.safetyRisk),fontWeight:600,fontSize:12}}>{s.safetyRisk}</span></td>
            <td style={{textAlign:'center',padding:'8px 10px'}}><span style={{background:stC(s.status)+'20',color:stC(s.status),padding:'2px 8px',borderRadius:6,fontSize:12,fontWeight:600}}>{s.status}</span></td>
            <td style={{textAlign:'center',padding:'8px 10px'}}><Button size="sm" onClick={e=>{e.stopPropagation();setEditId(s.id);setFmSite({...s,files:s.files||[]});setSf(s=>({...s,site:true}))}}>Edit</Button></td>
          </tr>)
        })}</tbody>
      </table></div>
      {selSite&&(<div className='modal-overlay' onClick={()=>setSelSite(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:600,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}><div style={{fontSize:16,fontWeight:700}}>{selSite.name}</div><button onClick={()=>setSelSite(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:20}} aria-label="Close"><X size={16} aria-hidden="true" /></button></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:8,fontSize:12,marginBottom:8}}>
          <div><span style={{color:'var(--text-sub)'}}>Type:</span> {selSite.type}</div><div><span style={{color:'var(--text-sub)'}}>Difficulty:</span> {selSite.difficulty}</div><div><span style={{color:'var(--text-sub)'}}>Status:</span> {selSite.status}</div>
          <div><span style={{color:'var(--text-sub)'}}>Distance:</span> {selSite.distance} km</div><div><span style={{color:'var(--text-sub)'}}>Elevation:</span> {selSite.elevation} m</div><div><span style={{color:'var(--text-sub)'}}>Risk:</span> {selSite.safetyRisk}</div>
          <div><span style={{color:'var(--text-sub)'}}>Protection:</span> {selSite.protection}</div><div><span style={{color:'var(--text-sub)'}}>Water:</span> {selSite.waterAccess?'Yes':'No'}</div><div><span style={{color:'var(--text-sub)'}}>GPS:</span> {selSite.gpsLat},{selSite.gpsLng}</div>
        </div>
        <div style={{fontSize:12,marginBottom:4}}><span style={{color:'var(--text-sub)'}}>Terrain:</span> {selSite.terrain}</div>
        <div style={{fontSize:12,marginBottom:4}}><span style={{color:'var(--text-sub)'}}>Description:</span> {selSite.description}</div>
        {selSite.flora&&<div style={{fontSize:12,marginBottom:2}}><span style={{color:'var(--text-sub)'}}>Flora:</span> {selSite.flora}</div>}
        {selSite.fauna&&<div style={{fontSize:12,marginBottom:2}}><span style={{color:'var(--text-sub)'}}>Fauna:</span> {selSite.fauna}</div>}
        {selSite.culturalSignificance&&<div style={{fontSize:12,marginTop:4,padding:8,background:'#C46A3410',borderRadius:6,borderLeft:'3px solid #C46A34'}}><span style={{color:'var(--text-sub)'}}>Cultural Significance:</span> {selSite.culturalSignificance}</div>}
        <div style={{marginTop:8,borderTop:'1px solid var(--border)',paddingTop:8,fontSize:12,color:'var(--text-sub)',display:'flex',gap:16}}>
          <span> {misMap[selSite.missionId]?.title||'—'}</span><span> {selSite.restrictions||'No restrictions'}</span><span> {selSite.seasonality||'Year-round'}</span>
        </div>
      </div></div>)}
      {sf.site&&(<div className='modal-overlay' onClick={()=>setSf(s=>({...s,site:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:600,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:12}}>{editId?'Edit Site':'Register New Site'}</div>
        <form onSubmit={handleSite}>
          <div className="form-group"><label className="form-label">Site Name</label><input className="form-input" value={fmSite.name} onChange={e=>setFmSite(p=>({...p,name:e.target.value}))} required/></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Type</label><select className="form-select" value={fmSite.type} onChange={e=>setFmSite(p=>({...p,type:e.target.value as SiteType}))}>{S_TYPES.map(t=>(<option key={t}>{t}</option>))}</select></div>
          <div className="form-group"><label className="form-label">Difficulty</label><select className="form-select" value={fmSite.difficulty} onChange={e=>setFmSite(p=>({...p,difficulty:e.target.value as Difficulty}))}>{DIFFS.map(d=>(<option key={d}>{d}</option>))}</select></div></div>
          <div className="form-group"><label className="form-label">Mission</label><select className="form-select" value={fmSite.missionId} onChange={e=>setFmSite(p=>({...p,missionId:e.target.value}))}><option value=''>Select Mission</option>{missions.map(m=>(<option key={m.id} value={m.id}>{m.title}</option>))}</select></div>
          <div className="form-row"><div className="form-group"><label className="form-label">GPS Lat</label><input type="number" step="0.0001" className="form-input" value={fmSite.gpsLat} onChange={e=>setFmSite(p=>({...p,gpsLat:+e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">GPS Lng</label><input type="number" step="0.0001" className="form-input" value={fmSite.gpsLng} onChange={e=>setFmSite(p=>({...p,gpsLng:+e.target.value}))}/></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Distance (km)</label><input type="number" step="0.1" className="form-input" value={fmSite.distance} onChange={e=>setFmSite(p=>({...p,distance:+e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Elevation (m)</label><input type="number" className="form-input" value={fmSite.elevation} onChange={e=>setFmSite(p=>({...p,elevation:+e.target.value}))}/></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Safety Risk</label><select className="form-select" value={fmSite.safetyRisk} onChange={e=>setFmSite(p=>({...p,safetyRisk:e.target.value as any}))}><option>Low</option><option>Medium</option><option>High</option><option>Extreme</option></select></div>
          <div className="form-group"><label className="form-label">Protection</label><select className="form-select" value={fmSite.protection} onChange={e=>setFmSite(p=>({...p,protection:e.target.value as ProtectionLevel}))}>{PROTS.map(p=>(<option key={p}>{p}</option>))}</select></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Status</label><select className="form-select" value={fmSite.status} onChange={e=>setFmSite(p=>({...p,status:e.target.value as SiteStatus}))}>{S_STATS.map(s=>(<option key={s}>{s}</option>))}</select></div>
          <div className="form-group"><label className="form-label">Water Access</label><select className="form-select" value={String(fmSite.waterAccess)} onChange={e=>setFmSite(p=>({...p,waterAccess:e.target.value==='true'}))}><option value='true'>Yes</option><option value='false'>No</option></select></div></div>
          <div className="form-group"><label className="form-label">Terrain</label><input className="form-input" value={fmSite.terrain} onChange={e=>setFmSite(p=>({...p,terrain:e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={fmSite.description} onChange={e=>setFmSite(p=>({...p,description:e.target.value}))} style={{resize:'vertical'}}/></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Flora</label><input className="form-input" value={fmSite.flora} onChange={e=>setFmSite(p=>({...p,flora:e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Fauna</label><input className="form-input" value={fmSite.fauna} onChange={e=>setFmSite(p=>({...p,fauna:e.target.value}))}/></div></div>
          <div className="form-group"><label className="form-label">Cultural Significance</label><textarea className="form-input" rows={2} value={fmSite.culturalSignificance} onChange={e=>setFmSite(p=>({...p,culturalSignificance:e.target.value}))} style={{resize:'vertical'}}/></div>
          <FileUpload files={fmSite.files||[]} setFiles={(fn)=>setFmSite(p=>({...p,files:typeof fn==='function'?fn(p.files||[]):fn}))} color="#C46A34" />
          <div className="form-actions"><Button variant="secondary" onClick={()=>setSf(s=>({...s,site:false}))}>Cancel</Button><Button variant="primary" type="submit" style={{background:'#C46A34'}}>{editId?'Save':'Register Site'}</Button></div>
        </form>
      </div></div>)}
    </div>)}

    {/* === PETROGLYPHS === */}
    {tab==='petroglyphs'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div><span style={{fontWeight:600,fontSize:14}}> Petroglyph Archive ({petros.length})</span></div>
        <Button variant="primary" style={{background:'#C46A34'}} onClick={()=>{setEditId(null);setFmPetro({id:'',siteId:'',name:'',image:'',description:'',eraEstimate:'',significance:'Local',condition:'Good',dimensions:'',material:'',discoveredAt:'',researcher:'',files:[]});setSf(s=>({...s,pet:true}))}}>+ Record Petroglyph</Button>
      </div>
      {petros.length===0&&<EmptyState icon={<Mountain />} title='No petroglyphs recorded yet' desc='Record each rock carving with its site, era, condition and photo. Start with “+ Record petroglyph” at the top right.' />}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(280px, 1fr))',gap:12}}>
        {petros.map(p=>{
          const site=siteMap[p.siteId];
          return(<div key={p.id} style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:14,cursor:'pointer'}} onClick={()=>setSelPetro(p)}>
            <div style={{height:120,background:'var(--input-bg)',borderRadius:10,marginBottom:8,display:'flex',alignItems:'center',justifyContent:'center',fontSize:40}}></div>
            <div style={{display:'flex',justifyContent:'space-between',marginBottom:4}}>
              <span style={{fontWeight:700,fontSize:14}}>{p.name}</span>
              <span style={{background:stC(p.significance)+'20',color:stC(p.significance),padding:'2px 6px',borderRadius:6,fontSize:12,fontWeight:600}}>{p.significance}</span>
            </div>
            <div style={{fontSize:12,color:'var(--text-sub)',marginBottom:4}}>{site?.name||p.siteId} · {p.eraEstimate}</div>
            <div style={{fontSize:12}}>Condition: <span style={{color:stC(p.condition),fontWeight:600}}>{p.condition}</span> · {p.material}</div>
          </div>)
        })}
      </div>
      {selPetro&&(<div className='modal-overlay' onClick={()=>setSelPetro(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}><div style={{fontSize:16,fontWeight:700}}>{selPetro.name}</div><button onClick={()=>setSelPetro(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:20}} aria-label="Close"><X size={16} aria-hidden="true" /></button></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,fontSize:12,marginBottom:8}}>
          <div><span style={{color:'var(--text-sub)'}}>Site:</span> {siteMap[selPetro.siteId]?.name||selPetro.siteId}</div>
          <div><span style={{color:'var(--text-sub)'}}>Era:</span> {selPetro.eraEstimate}</div>
          <div><span style={{color:'var(--text-sub)'}}>Significance:</span> {selPetro.significance}</div>
          <div><span style={{color:'var(--text-sub)'}}>Condition:</span> {selPetro.condition}</div>
          <div><span style={{color:'var(--text-sub)'}}>Dimensions:</span> {selPetro.dimensions}</div>
          <div><span style={{color:'var(--text-sub)'}}>Material:</span> {selPetro.material}</div>
          <div><span style={{color:'var(--text-sub)'}}>Discovered:</span> {selPetro.discoveredAt}</div>
          <div><span style={{color:'var(--text-sub)'}}>Researcher:</span> {selPetro.researcher}</div>
        </div>
        <div style={{fontSize:12}}><span style={{color:'var(--text-sub)'}}>Description:</span> {selPetro.description}</div>
      </div></div>)}
      {sf.pet&&(<div className='modal-overlay' onClick={()=>setSf(s=>({...s,pet:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:12}}>{editId?'Edit Petroglyph':'Record Petroglyph'}</div>
        <form onSubmit={handlePetro}>
          <div className="form-group"><label className="form-label">Name</label><input className="form-input" value={fmPetro.name} onChange={e=>setFmPetro(p=>({...p,name:e.target.value}))} required/></div>
          <div className="form-group"><label className="form-label">Site</label><select className="form-select" value={fmPetro.siteId} onChange={e=>setFmPetro(p=>({...p,siteId:e.target.value}))} required><option value=''>Select Site</option>{sites.filter(s=>s.type==='Petroglyph'||s.type==='Archaeological').map(s=>(<option key={s.id} value={s.id}>{s.name}</option>))}</select></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Era Estimate</label><input className="form-input" value={fmPetro.eraEstimate} onChange={e=>setFmPetro(p=>({...p,eraEstimate:e.target.value}))} placeholder="e.g. 2000-1500 BCE"/></div>
          <div className="form-group"><label className="form-label">Significance</label><select className="form-select" value={fmPetro.significance} onChange={e=>setFmPetro(p=>({...p,significance:e.target.value as any}))}>{SIGS.map(s=>(<option key={s}>{s}</option>))}</select></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Condition</label><select className="form-select" value={fmPetro.condition} onChange={e=>setFmPetro(p=>({...p,condition:e.target.value as any}))}>{CONS.map(c=>(<option key={c}>{c}</option>))}</select></div>
          <div className="form-group"><label className="form-label">Material</label><input className="form-input" value={fmPetro.material} onChange={e=>setFmPetro(p=>({...p,material:e.target.value}))}/></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Dimensions</label><input className="form-input" value={fmPetro.dimensions} onChange={e=>setFmPetro(p=>({...p,dimensions:e.target.value}))} placeholder="e.g. 3.2m x 1.8m"/></div>
          <div className="form-group"><label className="form-label">Discovered</label><input type="date" className="form-input" value={fmPetro.discoveredAt} onChange={e=>setFmPetro(p=>({...p,discoveredAt:e.target.value}))}/></div></div>
          <div className="form-group"><label className="form-label">Researcher</label><input className="form-input" value={fmPetro.researcher} onChange={e=>setFmPetro(p=>({...p,researcher:e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={fmPetro.description} onChange={e=>setFmPetro(p=>({...p,description:e.target.value}))} style={{resize:'vertical'}}/></div>
          <FileUpload files={fmPetro.files||[]} setFiles={(fn)=>setFmPetro(p=>({...p,files:typeof fn==='function'?fn(p.files||[]):fn}))} color="#C46A34" />
          <div className="form-actions"><Button variant="secondary" onClick={()=>setSf(s=>({...s,pet:false}))}>Cancel</Button><Button variant="primary" type="submit" style={{background:'#C46A34'}}>{editId?'Save':'Record'}</Button></div>
        </form>
      </div></div>)}
    </div>)}

    {/* === FIELD REPORTS === */}
    {tab==='reports'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div><span style={{fontWeight:600,fontSize:14}}> Field Reports ({reports.length})</span></div>
        <Button variant="primary" style={{background:'#C46A34'}} onClick={()=>{setEditId(null);setFmReport({id:'',missionId:'',author:'',date:today(),content:'',gpsLat:0,gpsLng:0,hazards:'',weather:'',visibility:'',photos:[],notes:'',files:[]});setSf(s=>({...s,rpt:true}))}}>+ New Report</Button>
      </div>
      {reports.length===0&&<EmptyState icon={<FileText />} title='No field reports yet' desc='After each mission the team lead files a report with GPS, hazards, weather and photos. Start with “+ New report” at the top right.' />}
      <div style={{display:'grid',gridTemplateColumns:'1fr',gap:12}}>
        {reports.map(r=>{
          const m=misMap[r.missionId];
          return(<div key={r.id} style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:14,cursor:'pointer'}} onClick={()=>setSelReport(r)}>
            <div style={{display:'flex',justifyContent:'space-between',marginBottom:6}}>
              <div><span style={{fontWeight:600,fontSize:14}}>{r.author}</span> <span style={{fontSize:12,color:'var(--text-sub)'}}>· {r.date} · {m?.title||r.missionId}</span></div>
              <span style={{fontSize:12,color:'var(--text-sub)'}}> {r.gpsLat},{r.gpsLng}</span>
            </div>
            <div style={{fontSize:12,marginBottom:4}}> {r.weather} ·  {r.visibility}</div>
            <div style={{fontSize:12,color:'var(--text-sub)',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{r.content}</div>
            {r.hazards&&<div style={{fontSize:12,marginTop:4,color:r.hazards!=='None'?'#C4332A':'var(--text-sub)'}}> Hazards: {r.hazards}</div>}
          </div>)
        })}
      </div>
      {selReport&&(<div className='modal-overlay' onClick={()=>setSelReport(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:550,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}><div><div style={{fontSize:16,fontWeight:700}}>{selReport.author}</div><div style={{fontSize:12,color:'var(--text-sub)'}}>{selReport.date} · {misMap[selReport.missionId]?.title||selReport.missionId}</div></div><button onClick={()=>setSelReport(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:20}} aria-label="Close"><X size={16} aria-hidden="true" /></button></div>
        <div style={{display:'flex',gap:16,fontSize:12,color:'var(--text-sub)',marginBottom:8}}>
          <span> {selReport.gpsLat},{selReport.gpsLng}</span>
          <span> {selReport.weather}</span>
          <span> {selReport.visibility}</span>
        </div>
        <div style={{fontSize:12,marginBottom:8,lineHeight:1.6,whiteSpace:'pre-wrap'}}>{selReport.content}</div>
        {selReport.hazards&&<div style={{fontSize:12,padding:8,background:selReport.hazards!=='None'?'#C4332A10':'var(--input-bg)',borderRadius:6,borderLeft:selReport.hazards!=='None'?'3px solid #C4332A':'3px solid transparent'}}> <strong>Hazards:</strong> {selReport.hazards}</div>}
        {selReport.notes&&<div style={{fontSize:12,marginTop:8,color:'var(--text-sub)'}}> {selReport.notes}</div>}
      </div></div>)}
      {sf.rpt&&(<div className='modal-overlay' onClick={()=>setSf(s=>({...s,rpt:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:550,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:12}}>{editId?'Edit Report':'New Field Report'}</div>
        <form onSubmit={handleReport}>
          <div className="form-row"><div className="form-group"><label className="form-label">Author</label><input className="form-input" value={fmReport.author} onChange={e=>setFmReport(p=>({...p,author:e.target.value}))} required/></div>
          <div className="form-group"><label className="form-label">Date</label><input type="date" className="form-input" value={fmReport.date} onChange={e=>setFmReport(p=>({...p,date:e.target.value}))}/></div></div>
          <div className="form-group"><label className="form-label">Mission</label><select className="form-select" value={fmReport.missionId} onChange={e=>setFmReport(p=>({...p,missionId:e.target.value}))} required><option value=''>Select</option>{missions.map(m=>(<option key={m.id} value={m.id}>{m.title}</option>))}</select></div>
          <div className="form-row"><div className="form-group"><label className="form-label">GPS Lat</label><input type="number" step="0.0001" className="form-input" value={fmReport.gpsLat} onChange={e=>setFmReport(p=>({...p,gpsLat:+e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">GPS Lng</label><input type="number" step="0.0001" className="form-input" value={fmReport.gpsLng} onChange={e=>setFmReport(p=>({...p,gpsLng:+e.target.value}))}/></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Weather</label><input className="form-input" value={fmReport.weather} onChange={e=>setFmReport(p=>({...p,weather:e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Visibility</label><select className="form-select" value={fmReport.visibility} onChange={e=>setFmReport(p=>({...p,visibility:e.target.value}))}><option>Excellent</option><option>Good</option><option>Fair</option><option>Poor</option></select></div></div>
          <div className="form-group"><label className="form-label">Hazards</label><input className="form-input" value={fmReport.hazards} onChange={e=>setFmReport(p=>({...p,hazards:e.target.value}))} placeholder="None or describe hazards"/></div>
          <div className="form-group"><label className="form-label">Report Content</label><textarea className="form-input" rows={4} value={fmReport.content} onChange={e=>setFmReport(p=>({...p,content:e.target.value}))} required style={{resize:'vertical'}}/></div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" rows={2} value={fmReport.notes} onChange={e=>setFmReport(p=>({...p,notes:e.target.value}))} style={{resize:'vertical'}}/></div>
          <FileUpload files={fmReport.files||[]} setFiles={(fn)=>setFmReport(p=>({...p,files:typeof fn==='function'?fn(p.files||[]):fn}))} color="#C46A34" />
          <div className="form-actions"><Button variant="secondary" onClick={()=>setSf(s=>({...s,rpt:false}))}>Cancel</Button><Button variant="primary" type="submit" style={{background:'#C46A34'}}>{editId?'Save':'Submit Report'}</Button></div>
        </form>
      </div></div>)}
    </div>)}

    {/* === MEDIA === */}
    {tab==='media'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div><span style={{fontWeight:600,fontSize:14}}> Media Library ({media.length})</span></div>
        <Button variant="primary" style={{background:'#C46A34'}} onClick={()=>{setEditId(null);setFmMedia({id:'',siteId:'',type:'Photo',dataUrl:'',caption:'',tags:'',uploadedAt:today(),photographer:'',resolution:'',size:0,description:'',files:[]});setSf(s=>({...s,med:true}))}}>+ Add Media</Button>
      </div>
      {media.length===0&&<EmptyState icon={<ImageIcon />} title='No media yet' desc='Photos, videos and drone footage from the field, linked to their site. Start with “+ Add media” at the top right.' />}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(200px, 1fr))',gap:12}}>
        {media.map(m=>{
          const site=siteMap[m.siteId];
          const icons:{[k:string]:string}={Photo:'',Video:'',Drone:'',Audio:'',Document:''};
          return(<div key={m.id} style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:12,cursor:'pointer'}} onClick={()=>setSelMedia(m)}>
            <div style={{height:100,background:'var(--input-bg)',borderRadius:10,marginBottom:6,display:'flex',alignItems:'center',justifyContent:'center',fontSize:36}}>{icons[m.type]||''}</div>
            <div style={{fontWeight:600,fontSize:12,marginBottom:2}}>{m.caption||'Untitled'}</div>
            <div style={{fontSize:12,color:'var(--text-sub)'}}>{m.type} · {site?.name||m.siteId} · {m.photographer}</div>
            <div style={{fontSize:12,color:'var(--text-sub)'}}>{m.resolution} · {m.size}MB</div>
          </div>)
        })}
      </div>
      {selMedia&&(<div className='modal-overlay' onClick={()=>setSelMedia(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}><div><div style={{fontSize:16,fontWeight:700}}>{selMedia.caption||'Media'}</div><div style={{fontSize:12,color:'var(--text-sub)'}}>{selMedia.type}</div></div><button onClick={()=>setSelMedia(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:20}} aria-label="Close"><X size={16} aria-hidden="true" /></button></div>
        <div style={{height:160,background:'var(--input-bg)',borderRadius:10,marginBottom:8,display:'flex',alignItems:'center',justifyContent:'center',fontSize:48}}></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,fontSize:12}}>
          <div><span style={{color:'var(--text-sub)'}}>Site:</span> {siteMap[selMedia.siteId]?.name||selMedia.siteId}</div>
          <div><span style={{color:'var(--text-sub)'}}>Photographer:</span> {selMedia.photographer}</div>
          <div><span style={{color:'var(--text-sub)'}}>Resolution:</span> {selMedia.resolution}</div>
          <div><span style={{color:'var(--text-sub)'}}>Size:</span> {selMedia.size}MB</div>
          <div><span style={{color:'var(--text-sub)'}}>Uploaded:</span> {selMedia.uploadedAt}</div>
        </div>
        {selMedia.tags&&<div style={{fontSize:12,marginTop:8,color:'var(--text-sub)'}}> {selMedia.tags}</div>}
      </div></div>)}
      {sf.med&&(<div className='modal-overlay' onClick={()=>setSf(s=>({...s,med:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:12}}>Add Media Record</div>
        <form onSubmit={handleMedia}>
          <div className="form-group"><label className="form-label">Caption</label><input className="form-input" value={fmMedia.caption} onChange={e=>setFmMedia(p=>({...p,caption:e.target.value}))} required/></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Type</label><select className="form-select" value={fmMedia.type} onChange={e=>setFmMedia(p=>({...p,type:e.target.value as any}))}><option>Photo</option><option>Video</option><option>Drone</option><option>Audio</option><option>Document</option></select></div>
          <div className="form-group"><label className="form-label">Site</label><select className="form-select" value={fmMedia.siteId} onChange={e=>setFmMedia(p=>({...p,siteId:e.target.value}))} required><option value=''>Select</option>{sites.map(s=>(<option key={s.id} value={s.id}>{s.name}</option>))}</select></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Photographer</label><input className="form-input" value={fmMedia.photographer} onChange={e=>setFmMedia(p=>({...p,photographer:e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Resolution</label><input className="form-input" value={fmMedia.resolution} onChange={e=>setFmMedia(p=>({...p,resolution:e.target.value}))} placeholder="e.g. 4K"/></div></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Size (MB)</label><input type="number" step="0.1" className="form-input" value={fmMedia.size} onChange={e=>setFmMedia(p=>({...p,size:+e.target.value}))}/></div>
          <div className="form-group"><label className="form-label">Tags</label><input className="form-input" value={fmMedia.tags} onChange={e=>setFmMedia(p=>({...p,tags:e.target.value}))} placeholder="comma,separated,tags"/></div></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={fmMedia.description} onChange={e=>setFmMedia(p=>({...p,description:e.target.value}))} placeholder="Describe in detail" /></div>
          <FileUpload files={fmMedia.files||[]} setFiles={(fn)=>setFmMedia(p=>({...p,files:typeof fn==='function'?fn(p.files||[]):fn}))} color="#C46A34" />
          <div className="form-actions"><Button variant="secondary" onClick={()=>setSf(s=>({...s,med:false}))}>Cancel</Button><Button variant="primary" type="submit" style={{background:'#C46A34'}}>Add Media</Button></div>
        </form>
      </div></div>)}
    </div>)}

    {/* === TEAM === */}
    {tab==='team'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div><span style={{fontWeight:600,fontSize:14}}> Exploration Team ({team.filter(t=>t.active).length} active)</span></div>
        <Button variant="primary" style={{background:'#C46A34'}} onClick={()=>{setEditId(null);setFmMember({id:'',name:'',role:'Field Lead',expertise:'',phone:'',active:true,missions:0,certs:'',description:'',files:[]});setSf(s=>({...s,mem:true}))}}>+ Add Member</Button>
      </div>
      {team.length===0&&<EmptyState icon={<Users />} title='No team members yet' desc='Add the field leads, guides and specialists who join missions, with their certificates. Start with “+ Add member” at the top right.' />}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(260px, 1fr))',gap:12}}>
        {team.map(m=>(<div key={m.id} style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:14,cursor:'pointer'}} onClick={()=>setSelMember(m)}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:6}}>
            <div style={{display:'flex',alignItems:'center',gap:8}}>
              <div style={{width:36,height:36,borderRadius:'50%',background:'#C46A34',display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontWeight:700,fontSize:14}}>{m.name.split(' ').map(w=>w[0]).join('').slice(0,2)}</div>
              <div><div style={{fontWeight:700,fontSize:14}}>{m.name}</div><div style={{fontSize:12,color:'var(--text-sub)'}}>{m.role}</div></div>
            </div>
            <span style={{background:stC(m.active?'Active':'Cancelled')+'20',color:stC(m.active?'Active':'Cancelled'),padding:'2px 6px',borderRadius:6,fontSize:12,fontWeight:600}}>{m.active?'Active':'Inactive'}</span>
          </div>
          <div style={{fontSize:12,color:'var(--text-sub)',marginBottom:4}}> {m.expertise}</div>
          <div style={{fontSize:12,color:'var(--text-sub)'}}> {m.missions} missions · {m.phone}</div>
        </div>))}
      </div>
      {selMember&&(<div className='modal-overlay' onClick={()=>setSelMember(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}><div style={{fontSize:16,fontWeight:700}}>{selMember.name}</div><button onClick={()=>setSelMember(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:20}} aria-label="Close"><X size={16} aria-hidden="true" /></button></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,fontSize:12,marginBottom:8}}>
          <div><span style={{color:'var(--text-sub)'}}>Role:</span> {selMember.role}</div><div><span style={{color:'var(--text-sub)'}}>Phone:</span> {selMember.phone}</div>
          <div><span style={{color:'var(--text-sub)'}}>Missions:</span> {selMember.missions}</div><div><span style={{color:'var(--text-sub)'}}>Status:</span> {selMember.active?'Active':'Inactive'}</div>
        </div>
        <div style={{fontSize:12,marginBottom:4}}><span style={{color:'var(--text-sub)'}}>Expertise:</span> {selMember.expertise}</div>
        {selMember.certs&&<div style={{fontSize:12}}><span style={{color:'var(--text-sub)'}}>Certifications:</span> {selMember.certs}</div>}
      </div></div>)}
      {sf.mem&&(<div className='modal-overlay' onClick={()=>setSf(s=>({...s,mem:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:12}}>{editId?'Edit Member':'Add Team Member'}</div>
        <form onSubmit={handleMember}>
          <div className="form-group"><label className="form-label">Name</label><input className="form-input" value={fmMember.name} onChange={e=>setFmMember(p=>({...p,name:e.target.value}))} required/></div>
          <div className="form-row"><div className="form-group"><label className="form-label">Role</label><select className="form-select" value={fmMember.role} onChange={e=>setFmMember(p=>({...p,role:e.target.value}))}>{M_ROLES.map(r=>(<option key={r}>{r}</option>))}</select></div>
          <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={fmMember.phone} onChange={e=>setFmMember(p=>({...p,phone:e.target.value}))}/></div></div>
          <div className="form-group"><label className="form-label">Expertise</label><input className="form-input" value={fmMember.expertise} onChange={e=>setFmMember(p=>({...p,expertise:e.target.value}))} placeholder="e.g. Trail Discovery,Navigation,GIS"/></div>
          <div className="form-group"><label className="form-label">Certifications</label><textarea className="form-input" rows={2} value={fmMember.certs} onChange={e=>setFmMember(p=>({...p,certs:e.target.value}))} style={{resize:'vertical'}}/></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={fmMember.description} onChange={e=>setFmMember(p=>({...p,description:e.target.value}))} placeholder="Describe in detail" /></div>
          <FileUpload files={fmMember.files||[]} setFiles={(fn)=>setFmMember(p=>({...p,files:typeof fn==='function'?fn(p.files||[]):fn}))} color="#C46A34" />
          <div className="form-actions"><Button variant="secondary" onClick={()=>setSf(s=>({...s,mem:false}))}>Cancel</Button><Button variant="primary" type="submit" style={{background:'#C46A34'}}>{editId?'Save':'Add Member'}</Button></div>
        </form>
      </div></div>)}
    </div>)}

    {/* === APPROVALS === */}
    {tab==='approvals'&&(<div>
      <div className='section-label' style={{marginBottom:12}}>Waiting for review ({pendSites.length})</div>
      {pendSites.length===0?<EmptyState icon={<CheckCircle2 />} title='Nothing waiting for approval' desc='New sites found on missions wait here until they are reviewed.' />:
      <div style={{display:'grid',gap:12}}>{pendSites.map(s=>{
        const m=misMap[s.missionId];
        return(<div key={s.id} style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:16}}>
          <div style={{display:'flex',justifyContent:'space-between',marginBottom:6}}>
            <div><div style={{fontWeight:700,fontSize:14}}>{s.name}</div><div style={{fontSize:12,color:'var(--text-sub)'}}>{s.type} · {m?.title||s.missionId} · {s.difficulty}</div></div>
            <span style={{background:stC(s.status)+'20',color:stC(s.status),padding:'2px 8px',borderRadius:6,fontSize:12,fontWeight:600}}>{s.status}</span>
          </div>
          <div style={{display:'flex',gap:16,fontSize:12,color:'var(--text-sub)',marginBottom:8}}>
            <span> {s.gpsLat},{s.gpsLng}</span><span> {s.distance}km</span><span> {s.elevation}m</span><span> {s.safetyRisk}</span>
          </div>
          <div style={{fontSize:12,marginBottom:8}}>{s.description.slice(0,200)}{s.description.length>200?'...':''}</div>
          <div style={{display:'flex',gap:6}}>
            <Button variant="success" size="sm" onClick={()=>{setSites(sites.map(x=>x.id===s.id?{...x,status:'Approved',approvedAt:today()}:x))}}>Approve</Button>
            <Button variant="danger" size="sm" onClick={()=>{setSites(sites.map(x=>x.id===s.id?{...x,status:'Rejected'}:x))}}>Reject</Button>
            <Button size="sm" onClick={()=>{setSites(sites.map(x=>x.id===s.id?{...x,status:'Under Review'}:x))}}>Under Review</Button>
          </div>
        </div>)
      })}</div>}
    </div>)}

    {/* === ANALYTICS === */}
    {tab==='analytics'&&(<div>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16,marginBottom:16}}>
        <div style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:16}}>
          <div className='section-label' style={{marginBottom:12}}> Mission Success Rate</div>
          <div style={{fontSize:24,fontWeight:800,color:'#C46A34',textAlign:'center',marginBottom:8}}>{missions.length?Math.round(compMis.length/missions.length*100):0}%</div>
          <div style={{height:6,background:'var(--input-bg)',borderRadius:3,marginBottom:8}}><div style={{height:'100%',width:missions.length?((compMis.length/missions.length)*100)+'%':'0%',background:'#C46A34',borderRadius:3}}/></div>
          <div style={{fontSize:12,color:'var(--text-sub)',textAlign:'center'}}>{compMis.length} of {missions.length} missions completed</div>
          <div style={{marginTop:12}}>{missions.map(m=>{
            return(<div key={m.id} style={{marginBottom:4}}><div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:2}}><span>{m.title}</span><span style={{fontWeight:700}}>{m.progress}%</span></div><div style={{height:3,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:m.progress+'%',background:stC(m.status),borderRadius:2}}/></div></div>)
          })}</div>
        </div>
        <div style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:16}}>
          <div className='section-label' style={{marginBottom:12}}> Sites by Difficulty</div>
          {DIFFS.map(d=>{const cnt=sites.filter(s=>s.difficulty===d).length;const pct=sites.length?((cnt/sites.length)*100)+'%':'0%';return(<div key={d} style={{marginBottom:8}}><div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:2}}><span>{d}</span><span style={{fontWeight:700,color:stC(d)}}>{cnt}</span></div><div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:pct,background:stC(d),borderRadius:2}}/></div></div>)})}
          <div style={{borderTop:'1px solid var(--border)',paddingTop:8,marginTop:8}}>
            <div className='section-label' style={{marginBottom:8}}> Protection Status</div>
            {PROTS.map(p=>{const cnt=sites.filter(s=>s.protection===p).length;const pct=sites.length?((cnt/sites.length)*100)+'%':'0%';return(<div key={p} style={{marginBottom:4}}><div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:2}}><span>{p}</span><span style={{fontWeight:700,color:stC(p)}}>{cnt}</span></div><div style={{height:3,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:pct,background:stC(p),borderRadius:2}}/></div></div>)})}
          </div>
        </div>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
        <div style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:16}}>
          <div className='section-label' style={{marginBottom:8}}> Site Type Distribution</div>
          {S_TYPES.map(t=>{const cnt=sites.filter(s=>s.type===t).length;const pct=sites.length?((cnt/sites.length)*100)+'%':'0%';return(<div key={t} style={{marginBottom:6}}><div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:2}}><span>{t}</span><span style={{fontWeight:700,color:stC(t)}}>{cnt}</span></div><div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:pct,background:stC(t),borderRadius:2}}/></div></div>)})}
        </div>
        <div style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:16}}>
          <div className='section-label' style={{marginBottom:8}}> Budget vs Actual</div>
          <div style={{fontSize:24,fontWeight:800,color:'#C46A34',textAlign:'center',marginBottom:4}}>AED {num(missions.reduce((s,m)=>s+m.actualCost,0))}</div>
          <div style={{fontSize:12,color:'var(--text-sub)',textAlign:'center',marginBottom:8}}>of AED {num(missions.reduce((s,m)=>s+m.budget,0))} budget used</div>
          <div style={{height:6,background:'var(--input-bg)',borderRadius:3,marginBottom:12}}><div style={{height:'100%',width:missions.reduce((s,m)=>s+m.budget,0)?Math.min(100,(missions.reduce((s,m)=>s+m.actualCost,0)/missions.reduce((s,m)=>s+m.budget,0))*100)+'%':'0%',background:'#C46A34',borderRadius:3}}/></div>
          {missions.slice(0,4).map(m=>(<div key={m.id} style={{marginBottom:4}}><div style={{display:'flex',justifyContent:'space-between',fontSize:12}}><span>{m.title}</span><span style={{fontWeight:600}}>AED {num(m.actualCost)} / {num(m.budget)}</span></div></div>))}
        </div>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16,marginTop:16}}>
        <div style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:16}}>
          <div className='section-label' style={{marginBottom:8}}> Petroglyph Condition Overview</div>
          {CONS.map(c=>{const cnt=petros.filter(p=>p.condition===c).length;const pct=petros.length?((cnt/petros.length)*100)+'%':'0%';return(<div key={c} style={{marginBottom:6}}><div style={{display:'flex',justifyContent:'space-between',fontSize:12,marginBottom:2}}><span>{c}</span><span style={{fontWeight:700,color:stC(c)}}>{cnt}</span></div><div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:pct,background:stC(c),borderRadius:2}}/></div></div>)})}
        </div>
        <div style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:14,padding:16}}>
          <div className='section-label' style={{marginBottom:8}}> Mission Timeline</div>
          {missions.sort((a,b)=>a.startDate.localeCompare(b.startDate)).map(m=>(<div key={m.id} style={{display:'flex',alignItems:'center',gap:8,marginBottom:6,fontSize:12}}>
            <span style={{background:stC(m.status)+'20',color:stC(m.status),padding:'2px 6px',borderRadius:3,fontSize:12,fontWeight:600,width:70,textAlign:'center'}}>{m.status}</span>
            <span style={{fontWeight:600,flex:1}}>{m.title}</span>
            <span style={{color:'var(--text-sub)'}}>{m.startDate}</span>
          </div>))}
        </div>
      </div>
    </div>)}
    {tab==='calendar'&&(<div><CalendarView moduleName="Exploration" lsKey="exp_calendar" eventTypes={[
      {type:'Mission',color:'#C46A34',icon:''},{type:'Site Visit',color:'#1F6E43',icon:''},
      {type:'Field Report',color:'#A85622',icon:''},{type:'Media',color:'#7A3B13',icon:''},
      {type:'Review',color:'#005172',icon:''},
    ]} /></div>)}

    {/* === WARNINGS === */}
    {tab==='warnings'&&<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{fontSize:14,fontWeight:700,color: 'var(--fac-ink)'}}>Warnings ({warns.length})</div>
        <Button variant="accent" size="sm" onClick={()=>setSf(p=>({...p,warn:true}))}>+ Add Warning</Button>
      </div>
      {warns.length===0?<EmptyState icon={<AlertTriangle />} title='No warnings recorded' desc='A warning is given to a visitor or operator who breaks a site rule. It is kept here with the site, the person and the officer.' />:
      <div className="table-wrap"><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Title</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Person</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Date</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Reason</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Issued By</th>
          <th style={{textAlign:'center',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>File</th>
          <th style={{textAlign:'center',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Actions</th>
        </tr></thead>
        <tbody>{warns.map(w=>(<tr key={w.id} style={{borderBottom:'1px solid var(--border)'}}>
          <td style={{padding:'8px 10px',fontSize:12}}><strong>{w.title}</strong></td>
          <td style={{padding:'8px 10px',fontSize:12}}>{w.person}</td>
          <td style={{padding:'8px 10px',fontSize:12}}>{w.date}</td>
          <td style={{padding:'8px 10px',fontSize:12,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{w.reason}</td>
          <td style={{padding:'8px 10px',fontSize:12}}>{w.issuedBy}</td>
          <td style={{padding:'8px 10px',textAlign:'center'}}>{w.fileName?<a href={w.file} download={w.fileName} style={{color: 'var(--fac-accent)',fontWeight:600,fontSize:12}}>{w.fileName}</a>:'—'}</td>
          <td style={{padding:'8px 10px',textAlign:'center'}}>
            <Button variant="danger" size="sm" onClick={()=>{if(confirm('Delete this warning?'))setWarns(prev=>prev.filter(x=>x.id!==w.id))}}>×</Button>
          </td>
        </tr>))}</tbody></table></div>}
    </div>}

    {/* === FINES === */}
    {tab==='fines'&&<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{fontSize:14,fontWeight:700,color: 'var(--fac-ink)'}}>Fines ({fines.length})</div>
        <Button variant="danger" size="sm" onClick={()=>setSf(p=>({...p,fine:true}))}>+ Add Fine</Button>
      </div>
      {fines.length===0?<EmptyState icon={<Coins />} title='No fines recorded' desc='A fine is issued when a warning is not enough. It is kept here with the amount, the reason and whether it is paid.' />:
      <div className="table-wrap"><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Title</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Person</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Date</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Amount</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Reason</th>
          <th style={{textAlign:'left',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Issued By</th>
          <th style={{textAlign:'center',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>File</th>
          <th style={{textAlign:'center',padding:'10px 10px',fontSize:12,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'}}>Actions</th>
        </tr></thead>
        <tbody>{fines.map(f=>(<tr key={f.id} style={{borderBottom:'1px solid var(--border)'}}>
          <td style={{padding:'8px 10px',fontSize:12}}><strong>{f.title}</strong></td>
          <td style={{padding:'8px 10px',fontSize:12}}>{f.person}</td>
          <td style={{padding:'8px 10px',fontSize:12}}>{f.date}</td>
          <td style={{padding:'8px 10px',fontWeight:700,color: 'var(--fac-danger)'}}>AED {f.amount.toLocaleString()}</td>
          <td style={{padding:'8px 10px',fontSize:12,maxWidth:150,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.reason}</td>
          <td style={{padding:'8px 10px',fontSize:12}}>{f.issuedBy}</td>
          <td style={{padding:'8px 10px',textAlign:'center'}}>{f.fileName?<a href={f.file} download={f.fileName} style={{color: 'var(--fac-danger)',fontWeight:600,fontSize:12}}>{f.fileName}</a>:'—'}</td>
          <td style={{padding:'8px 10px',textAlign:'center'}}>
            <Button variant="danger" size="sm" onClick={()=>{if(confirm('Delete this fine?'))setFines(prev=>prev.filter(x=>x.id!==f.id))}}>×</Button>
          </td>
        </tr>))}</tbody></table></div>}
    </div>}
    {tab==='my-budget'&&<EnterpriseBudgetModule noHeader department="Exploration" />}

    {/* === WARNING MODAL === */}
    {sf.warn&&(()=>{
      const [f,setF]=useState({title:'',person:'',date:today(),reason:'',file:'',fileName:''});
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,warn:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14,color: 'var(--fac-accent)'}}>New warning</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={f.title} onChange={e=>setF(p=>({...p,title:e.target.value}))} placeholder='Warning Title'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={f.person} onChange={e=>setF(p=>({...p,person:e.target.value}))} placeholder='Person Name'/>
          <input type='date' className='form-input' style={{fontSize:12}} value={f.date} onChange={e=>setF(p=>({...p,date:e.target.value}))}/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:60}} value={f.reason} onChange={e=>setF(p=>({...p,reason:e.target.value}))} placeholder='Reason for warning'/>
        <input type='file' className='form-input' style={{width:'100%',marginBottom:12,fontSize:12}} accept='.pdf,.xls,.xlsx,.csv' onChange={e=>{const fl=e.target.files?.[0];if(fl){const reader=new FileReader();reader.onload=()=>setF(p=>({...p,file:reader.result as string,fileName:fl.name}));reader.readAsDataURL(fl)}}}/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <Button variant="secondary" size="sm" onClick={()=>setSf(p=>({...p,warn:false}))}>Cancel</Button>
          <Button variant="accent" size="sm" onClick={()=>{if(!f.title||!f.person)return;setWarns(prev=>[{...f,id:'WARN-'+uid(),issuedBy:currentUser?.name||'System'},...prev]);setSf(p=>({...p,warn:false}))}}>Save</Button>
        </div>
      </div></div>)})()}

    {/* === FINE MODAL === */}
    {sf.fine&&(()=>{
      const [f,setF]=useState({title:'',person:'',date:today(),amount:0,reason:'',file:'',fileName:''});
      return(<div className='modal-overlay' onClick={()=>setSf(p=>({...p,fine:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:450,background:'var(--card)',borderRadius:14,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14,color: 'var(--fac-danger)'}}>New fine</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={f.title} onChange={e=>setF(p=>({...p,title:e.target.value}))} placeholder='Fine Title'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' style={{fontSize:12}} value={f.person} onChange={e=>setF(p=>({...p,person:e.target.value}))} placeholder='Person Name'/>
          <input type='date' className='form-input' style={{fontSize:12}} value={f.date} onChange={e=>setF(p=>({...p,date:e.target.value}))}/>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
          <input className='form-input' type='number' style={{fontSize:12}} value={f.amount||''} onChange={e=>setF(p=>({...p,amount:Number(e.target.value)}))} placeholder='Amount (AED)'/>
        </div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:60}} value={f.reason} onChange={e=>setF(p=>({...p,reason:e.target.value}))} placeholder='Reason for fine'/>
        <input type='file' className='form-input' style={{width:'100%',marginBottom:12,fontSize:12}} accept='.pdf,.xls,.xlsx,.csv' onChange={e=>{const fl=e.target.files?.[0];if(fl){const reader=new FileReader();reader.onload=()=>setF(p=>({...p,file:reader.result as string,fileName:fl.name}));reader.readAsDataURL(fl)}}}/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <Button variant="secondary" size="sm" onClick={()=>setSf(p=>({...p,fine:false}))}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={()=>{if(!f.title||!f.person)return;setFines(prev=>[{...f,id:'FINE-'+uid(),issuedBy:currentUser?.name||'System'},...prev]);setSf(p=>({...p,fine:false}))}}>Save</Button>
        </div>
      </div></div>)})()}

      </div>
    </div>
  </div>);
}