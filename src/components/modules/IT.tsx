'use client';
import { useState, useMemo, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import DeptEmployees from '@/components/ui/DeptEmployees';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import type { CalEventType } from '@/components/ui/CalendarView';

type ITTab = 'dashboard'|'tickets'|'projects'|'digital'|'assets'|'security'|'requests'|'calendar'|'notifs';
type TicketStatus = 'Open'|'Assigned'|'In Progress'|'Pending User Reply'|'Resolved'|'Closed';
type ITProjectStatus = 'Planning'|'Development'|'Testing'|'Deployment'|'Monitoring'|'Completed';
type DigitalArea = 'Paperless Office'|'Automation'|'QR Systems'|'Mobile App'|'GIS Mapping'|'Cloud Migration'|'Data Integration';
type Priority = 'Low'|'Medium'|'High'|'Critical';
type TicketType = 'Password Reset'|'System Access'|'Email Setup'|'Software Installation'|'Hardware Issue'|'Network Issue'|'Printer Issue'|'ERP Bug Report'|'Website Issue'|'Other';

interface ITTicket { id:string; empName:string; dept:string; type:TicketType; priority:Priority; description:string; location:string; status:TicketStatus; assignee:string; created:string; updated:string; resolved:string; notes:string; files?:Attachment[]; }
interface ITProjectItem { id:string; name:string; dept:string; pm:string; budget:number; startDate:string; endDate:string; status:ITProjectStatus; priority:Priority; desc:string; completion:number; files?:Attachment[]; }
interface DigitalAreaItem { id:string; area:DigitalArea; progress:number; status:'Not Started'|'In Progress'|'Live'; targetDate:string; systemsCount:number; notes:string; }
interface ITAssetItem { id:string; name:string; type:string; assignedTo:string; dept:string; location:string; status:'Active'|'Maintenance'|'Retired'|'Available'; purchaseDate:string; warrantyEnd:string; qrCode:string; notes:string; files?:Attachment[]; }
interface AccessLog { id:string; user:string; action:string; timestamp:string; ip:string; status:'Success'|'Failed'; }
interface ITRequest { id:string; empName:string; type:'Software'|'Hardware'|'Access'|'Data'; description:string; priority:Priority; status:'Pending'|'Approved'|'In Progress'|'Completed'|'Rejected'; created:string; resolved:string; notes:string; files?:Attachment[]; }
interface ITEvent { id:string; title:string; date:string; type:'Maintenance'|'Backup'|'Deadline'|'Audit'|'Update'; description:string; files?:Attachment[]; }
interface ITNotif { id:string; message:string; read:boolean; date:string; type:'ticket'|'project'|'alert'|'reminder'; }

const today = () => new Date().toISOString().slice(0,10);
const uid = () => Math.random().toString(36).slice(2,8).toUpperCase();
const num = (n:number) => n.toLocaleString();

const priorityColor = (p:string) => ({Critical:'#C53030',High:'#EA580C',Medium:'#B8860B',Low:'#1A6B4A'}[p]||'#888');
const statusColor = (s:string) => ({Open:'#EA580C',Assigned:'#005172','In Progress':'#2563EB','Pending User Reply':'#A85622',Resolved:'#1A6B4A',Closed:'#6B7280',Planning:'#6B7280',Development:'#005172',Testing:'#A85622',Deployment:'#0D9488',Monitoring:'#2563EB',Completed:'#1A6B4A',Pending:'#A85622',Approved:'#0D9488',Rejected:'#C53030',Active:'#1A6B4A',Maintenance:'#EA580C',Retired:'#C53030',Available:'#0D9488',Success:'#1A6B4A',Failed:'#C53030',Live:'#1A6B4A','Not Started':'#6B7280'}[s]||'#888');
const catColor = (t:string) => ({'Password Reset':'#6366F1','System Access':'#A85622','Email Setup':'#005172','Software Installation':'#0D9488','Hardware Issue':'#C53030','Network Issue':'#DC2626','Printer Issue':'#6E6A28','ERP Bug Report':'#4B471A','Website Issue':'#2563EB',Other:'#888'}[t]||'#888');

const TICKET_TYPES:TicketType[]=['Password Reset','System Access','Email Setup','Software Installation','Hardware Issue','Network Issue','Printer Issue','ERP Bug Report','Website Issue','Other'];
const TICKET_STATUSES:TicketStatus[]=['Open','Assigned','In Progress','Pending User Reply','Resolved','Closed'];
const ITEM_STATUSES:ITProjectStatus[]=['Planning','Development','Testing','Deployment','Monitoring','Completed'];
const PRIORITIES:Priority[]=['Low','Medium','High','Critical'];
const ASSET_TYPES=['Laptop','Desktop','Server','Router','Switch','Printer','CCTV'];

const SEED_TICKETS:ITTicket[]=[
  {id:'TKT-001',empName:'Fatima Al Mazroui',dept:'HR',type:'System Access',priority:'High',description:'Cannot access ERP Rangers module after role update',location:'Office 3',status:'Open',assignee:'Mohammed Arshed',created:'2026-06-10',updated:'2026-06-10',resolved:'',notes:''},
  {id:'TKT-002',empName:'Ahmed Al Malek',dept:'Finance',type:'Hardware Issue',priority:'Medium',description:'Printer offline in Admin Office - HP LaserJet Pro',location:'Admin Office',status:'In Progress',assignee:'Mohammed Arshed',created:'2026-06-09',updated:'2026-06-11',resolved:'',notes:'Ordered replacement toner'},
  {id:'TKT-003',empName:'Mona Al Shehhi',dept:'Marketing',type:'Email Setup',priority:'Low',description:'Email signature update with new logo',location:'',status:'Resolved',assignee:'Mohammed Arshed',created:'2026-06-05',updated:'2026-06-06',resolved:'2026-06-06',notes:''},
  {id:'TKT-004',empName:'Saeed Al Mansoori',dept:'Operations',type:'Network Issue',priority:'High',description:'VPN connection drops every 30 mins for remote staff',location:'Remote',status:'Assigned',assignee:'Mohammed Arshed',created:'2026-06-12',updated:'2026-06-12',resolved:'',notes:''},
  {id:'TKT-005',empName:'Noura Al Hosani',dept:'Tourism',type:'System Access',priority:'Medium',description:'New user account setup - HR onboarding request',location:'HR Dept',status:'In Progress',assignee:'Mohammed Arshed',created:'2026-06-11',updated:'2026-06-12',resolved:'',notes:'Awaiting approval form'},
  {id:'TKT-006',empName:'Rashid Al Balushi',dept:'IT',type:'Software Installation',priority:'High',description:'Backup verification software for server room',location:'Server Room',status:'Pending User Reply',assignee:'Mohammed Arshed',created:'2026-06-08',updated:'2026-06-10',resolved:'',notes:'Asked for license key'},
  {id:'TKT-007',empName:'Hind Al Dhaheri',dept:'Marketing',type:'Hardware Issue',priority:'Low',description:'Monitor replacement request - cracked screen',location:'Marketing Floor',status:'Open',assignee:'Mohammed Arshed',created:'2026-06-13',updated:'2026-06-13',resolved:'',notes:''},
  {id:'TKT-008',empName:'Khalid Al Suwaidi',dept:'IT',type:'ERP Bug Report',priority:'Critical',description:'Finance module GL posting not reflecting in trial balance',location:'',status:'Open',assignee:'Mohammed Arshed',created:'2026-06-14',updated:'2026-06-14',resolved:'',notes:''},
];

const SEED_IT_PROJECTS:ITProjectItem[]=[
  {id:'ITP-001',name:'ERP Mobile App Development',dept:'IT',pm:'Mohammed Arshed',budget:180000,startDate:'2026-01-15',endDate:'2026-09-30',status:'Development',priority:'High',desc:'Develop mobile app for employee self-service and approvals',completion:55},
  {id:'ITP-002',name:'Network Infrastructure Upgrade',dept:'IT',pm:'Mohammed Arshed',budget:95000,startDate:'2026-03-01',endDate:'2026-07-15',status:'Testing',priority:'High',desc:'Upgrade core switches and firewall for all departments',completion:80},
  {id:'ITP-003',name:'GIS Integration Project',dept:'IT',pm:'Mohammed Arshed',budget:120000,startDate:'2026-04-01',endDate:'2026-12-31',status:'Planning',priority:'Medium',desc:'Integrate GIS mapping with trail management system',completion:10},
  {id:'ITP-004',name:'Cyber Security Audit',dept:'IT',pm:'Mohammed Arshed',budget:60000,startDate:'2026-06-01',endDate:'2026-08-30',status:'Development',priority:'High',desc:'Penetration testing and security hardening of all systems',completion:35},
  {id:'ITP-005',name:'Cloud Migration - HR System',dept:'IT',pm:'Mohammed Arshed',budget:75000,startDate:'2025-11-01',endDate:'2026-06-30',status:'Monitoring',priority:'Medium',desc:'Migrate HR module to cloud infrastructure',completion:95},
  {id:'ITP-006',name:'Digital Transformation Roadmap',dept:'IT',pm:'Mohammed Arshed',budget:200000,startDate:'2026-02-01',endDate:'2027-01-31',status:'Development',priority:'High',desc:'Enterprise-wide digital transformation initiative',completion:42},
];

const SEED_DIGITAL:DigitalAreaItem[]=[
  {id:'DIG-001',area:'Paperless Office',progress:65,status:'In Progress',targetDate:'2026-12-31',systemsCount:8,notes:'HR and Finance processes digitized'},
  {id:'DIG-002',area:'Automation',progress:40,status:'In Progress',targetDate:'2027-03-31',systemsCount:5,notes:'Automated permit renewals and leave requests'},
  {id:'DIG-003',area:'QR Systems',progress:80,status:'In Progress',targetDate:'2026-09-30',systemsCount:12,notes:'Asset QR tracking live, trail QR in testing'},
  {id:'DIG-004',area:'Mobile App',progress:30,status:'In Progress',targetDate:'2027-06-30',systemsCount:1,notes:'Employee self-service module in development'},
  {id:'DIG-005',area:'GIS Mapping',progress:25,status:'In Progress',targetDate:'2027-03-31',systemsCount:3,notes:'Trail mapping pilot completed'},
  {id:'DIG-006',area:'Cloud Migration',progress:50,status:'In Progress',targetDate:'2027-06-30',systemsCount:4,notes:'HR system migrated, Finance in progress'},
  {id:'DIG-007',area:'Data Integration',progress:35,status:'In Progress',targetDate:'2027-09-30',systemsCount:6,notes:'Oracle ERP sync live for Finance'},
];

const SEED_IT_ASSETS:ITAssetItem[]=[
  {id:'ITA-001',name:'Dell OptiPlex 7090',type:'Desktop',assignedTo:'Fatima Al Mazroui',dept:'HR',location:'Office 3',status:'Active',purchaseDate:'2024-03-15',warrantyEnd:'2027-03-15',qrCode:'QR-A001',notes:''},
  {id:'ITA-002',name:'HP ProBook 450 G10',type:'Laptop',assignedTo:'Mohammed Arshed',dept:'IT',location:'IT Office',status:'Active',purchaseDate:'2025-01-20',warrantyEnd:'2028-01-20',qrCode:'QR-A002',notes:''},
  {id:'ITA-003',name:'Cisco Catalyst 9200',type:'Switch',assignedTo:'IT Dept',dept:'IT',location:'Server Room',status:'Active',purchaseDate:'2024-06-01',warrantyEnd:'2029-06-01',qrCode:'QR-A003',notes:'Core network switch'},
  {id:'ITA-004',name:'HP LaserJet Pro M404',type:'Printer',assignedTo:'Admin Office',dept:'Admin',location:'Admin Office',status:'Maintenance',purchaseDate:'2023-09-10',warrantyEnd:'2026-09-10',qrCode:'QR-A004',notes:'Toner replacement needed'},
  {id:'ITA-005',name:'Dell PowerEdge R740',type:'Server',assignedTo:'IT Dept',dept:'IT',location:'Server Room',status:'Active',purchaseDate:'2023-01-01',warrantyEnd:'2028-01-01',qrCode:'QR-A005',notes:'Primary ERP server'},
  {id:'ITA-006',name:'HikVision DS-7608NI',type:'CCTV',assignedTo:'Security',dept:'Admin',location:'Building A',status:'Active',purchaseDate:'2025-05-15',warrantyEnd:'2028-05-15',qrCode:'QR-A006',notes:'8-channel NVR'},
];

const SEED_ACCESS_LOGS:AccessLog[]=[
  {id:'LOG-001',user:'Fatima Al Mazroui',action:'Login Failed - Invalid Password',timestamp:'2026-06-14 08:23:15',ip:'192.168.1.45',status:'Failed'},
  {id:'LOG-002',user:'Mohammed Arshed',action:'Login Successful',timestamp:'2026-06-14 08:30:00',ip:'192.168.1.10',status:'Success'},
  {id:'LOG-003',user:'Ahmed Al Malek',action:'Password Change',timestamp:'2026-06-14 09:15:42',ip:'192.168.1.22',status:'Success'},
  {id:'LOG-004',user:'Unknown',action:'Login Failed - Account Locked',timestamp:'2026-06-14 09:45:11',ip:'10.0.0.55',status:'Failed'},
  {id:'LOG-005',user:'Mona Al Shehhi',action:'Login Successful',timestamp:'2026-06-14 10:00:33',ip:'192.168.1.67',status:'Success'},
  {id:'LOG-006',user:'Saeed Al Mansoori',action:'Admin Activity - Exported Report',timestamp:'2026-06-13 14:22:18',ip:'192.168.1.33',status:'Success'},
];

const SEED_IT_REQUESTS:ITRequest[]=[
  {id:'REQ-001',empName:'Fatima Al Mazroui',type:'Software',description:'Request Adobe Creative Cloud license for Marketing team',priority:'Medium',status:'Approved',created:'2026-06-10',resolved:'2026-06-11',notes:'License purchased and deployed'},
  {id:'REQ-002',empName:'Ahmed Al Malek',type:'Hardware',description:'Request additional monitor for dual-screen setup',priority:'Low',status:'Pending',created:'2026-06-12',resolved:'',notes:'Awaiting budget approval'},
  {id:'REQ-003',empName:'Mona Al Shehhi',type:'Access',description:'Request VPN access for remote work',priority:'High',status:'In Progress',created:'2026-06-13',resolved:'',notes:'IT team configuring VPN profile'},
  {id:'REQ-004',empName:'Saeed Al Mansoori',type:'Data',description:'Request access to Trail Usage Reports in BI Dashboard',priority:'Medium',status:'Pending',created:'2026-06-14',resolved:'',notes:'Needs manager approval'},
];

const SEED_IT_EVENTS:ITEvent[]=[
  {id:'EVT-001',title:'Weekly Server Backup',date:'2026-06-15',type:'Backup',description:'Full system backup - all servers'},
  {id:'EVT-002',title:'ERP Mobile App Sprint Review',date:'2026-06-20',type:'Deadline',description:'Monthly sprint review for mobile app project'},
  {id:'EVT-003',title:'Firewall Rule Review',date:'2026-06-22',type:'Audit',description:'Quarterly firewall security audit'},
  {id:'EVT-004',title:'Server OS Patch Update',date:'2026-06-28',type:'Maintenance',description:'Apply critical security patches to all servers - planned downtime 2hrs'},
  {id:'EVT-005',title:'Network Switch Firmware Upgrade',date:'2026-07-05',type:'Update',description:'Upgrade firmware on core switches - planned downtime 1hr'},
];

const SEED_IT_NOTIFS:ITNotif[]=[
  {id:'NTF-001',message:'New ticket TKT-008 raised - Critical ERP Bug Report',read:false,date:'2026-06-14',type:'ticket'},
  {id:'NTF-002',message:'IT Project ITP-002 ready for testing phase',read:false,date:'2026-06-13',type:'project'},
  {id:'NTF-003',message:'Server backup completed successfully',read:true,date:'2026-06-14',type:'alert'},
  {id:'NTF-004',message:'Ticket TKT-006 awaiting user reply for 3 days',read:false,date:'2026-06-13',type:'reminder'},
  {id:'NTF-005',message:'Scheduled maintenance: Server OS patches June 28',read:true,date:'2026-06-12',type:'reminder'},
];

const LS_KEYS={TICKETS:'it_tickets',PROJECTS:'it_projects',DIGITAL:'it_digital',ASSETS:'it_assets',LOGS:'it_logs',REQUESTS:'it_requests',EVENTS:'it_events',NOTIFS:'it_notifs'};
function loadP<T>(key:string,fallback:T):T{try{const d=localStorage.getItem(key);return d?JSON.parse(d):fallback}catch{return fallback}}
function saveP(key:string,data:any){try{localStorage.setItem(key,JSON.stringify(data))}catch{}}

function badge(s:string){
  const c=statusColor(s);
  return <span style={{background:c+'18',color:c,fontWeight:600,fontSize:10,padding:'2px 8px',borderRadius:10,whiteSpace:'nowrap'}}>{s}</span>;
}

const thStyle:React.CSSProperties={textAlign:'left',padding:'10px 10px',fontSize:11,fontWeight:700,color:'var(--text-sub)',textTransform:'uppercase',letterSpacing:'0.04em'};
const tdStyle:React.CSSProperties={padding:'8px 10px',fontSize:12};

export default function IT(){
  const ctx=useERP();
  const {currentUser}=ctx;
  const userName=currentUser?.name||'';

  const [tickets,setTickets]=useState<ITTicket[]>(()=>loadP(LS_KEYS.TICKETS,SEED_TICKETS));
  const [itProjects,setItProjects]=useState<ITProjectItem[]>(()=>loadP(LS_KEYS.PROJECTS,SEED_IT_PROJECTS));
  const [digital,setDigital]=useState<DigitalAreaItem[]>(()=>loadP(LS_KEYS.DIGITAL,SEED_DIGITAL));
  const [itAssets,setItAssets]=useState<ITAssetItem[]>(()=>loadP(LS_KEYS.ASSETS,SEED_IT_ASSETS));
  const [logs,setLogs]=useState<AccessLog[]>(()=>loadP(LS_KEYS.LOGS,SEED_ACCESS_LOGS));
  const [itRequests,setItRequests]=useState<ITRequest[]>(()=>loadP(LS_KEYS.REQUESTS,SEED_IT_REQUESTS));
  const [itEvents,setItEvents]=useState<ITEvent[]>(()=>loadP(LS_KEYS.EVENTS,SEED_IT_EVENTS));
  const [itNotifs,setItNotifs]=useState<ITNotif[]>(()=>loadP(LS_KEYS.NOTIFS,SEED_IT_NOTIFS));

  useEffect(()=>{saveP(LS_KEYS.TICKETS,tickets)},[tickets])
  useEffect(()=>{saveP(LS_KEYS.PROJECTS,itProjects)},[itProjects])
  useEffect(()=>{saveP(LS_KEYS.DIGITAL,digital)},[digital])
  useEffect(()=>{saveP(LS_KEYS.ASSETS,itAssets)},[itAssets])
  useEffect(()=>{saveP(LS_KEYS.LOGS,logs)},[logs])
  useEffect(()=>{saveP(LS_KEYS.REQUESTS,itRequests)},[itRequests])
  useEffect(()=>{saveP(LS_KEYS.EVENTS,itEvents)},[itEvents])
  useEffect(()=>{saveP(LS_KEYS.NOTIFS,itNotifs)},[itNotifs])

  const [tab,setTab]=useState<ITTab>('dashboard');
  useEffect(()=>{setFilterS('');setFilterT('');setQ('');setSelTicket(null);setSelProject(null)},[tab])
  const [showForm,setShowForm]=useState<{ticket?:boolean;project?:boolean;asset?:boolean;request?:boolean;event?:boolean}>({});
  const [selTicket,setSelTicket]=useState<string|null>(null);
  const [selProject,setSelProject]=useState<string|null>(null);
  const [filterS,setFilterS]=useState('');
  const [filterT,setFilterT]=useState('');
  const [q,setQ]=useState('');

  const [ticketForm,setTicketForm]=useState({empName:'',dept:'',type:'Other'as TicketType,priority:'Medium'as Priority,description:'',location:'',assignee:'IT Support',files:[]as Attachment[],filesB:[]as Attachment[],filesC:[]as Attachment[]});
  const [projectForm,setProjectForm]=useState({name:'',dept:'IT',pm:'',budget:0,startDate:today(),endDate:'',status:'Planning'as ITProjectStatus,priority:'Medium'as Priority,desc:'',completion:0,files:[]as Attachment[],filesB:[]as Attachment[],filesC:[]as Attachment[]});
  const [assetForm,setAssetForm]=useState({name:'',type:'Laptop'as string,assignedTo:'',dept:'IT',location:'',status:'Active'as'Active'|'Maintenance'|'Retired'|'Available',purchaseDate:today(),warrantyEnd:'',qrCode:'',notes:'',description:'',files:[]as Attachment[],filesB:[]as Attachment[],filesC:[]as Attachment[]});
  const [requestForm,setRequestForm]=useState({empName:'',type:'Software'as'Software'|'Hardware'|'Access'|'Data',description:'',priority:'Medium'as Priority,files:[]as Attachment[],filesB:[]as Attachment[],filesC:[]as Attachment[]});
  const [eventForm,setEventForm]=useState({title:'',date:today(),type:'Maintenance'as'Maintenance'|'Backup'|'Deadline'|'Audit'|'Update',description:'',files:[]as Attachment[],filesB:[]as Attachment[],filesC:[]as Attachment[]});

  const stats=useMemo(()=>{
    const open=tickets.filter(t=>t.status==='Open').length;
    const inProg=tickets.filter(t=>t.status==='In Progress').length;
    const resolved=tickets.filter(t=>t.status==='Resolved').length;
    const activeProj=itProjects.filter(p=>p.status!=='Completed').length;
    const digProg=Math.round(digital.reduce((s,d)=>s+d.progress,0)/Math.max(1,digital.length));
    const maintAssets=itAssets.filter(a=>a.status==='Maintenance').length;
    const pendingReqs=itRequests.filter(r=>r.status==='Pending').length;
    const failedLogs=logs.filter(l=>l.status==='Failed').length;
    const unread=itNotifs.filter(n=>!n.read).length;
    return{open,inProg,resolved,activeProj,digProg,maintAssets,pendingReqs,failedLogs,unread,total:tickets.length};
  },[tickets,itProjects,digital,itAssets,itRequests,logs,itNotifs]);

  const addNotif=(msg:string,type:ITNotif['type']='alert')=>{setItNotifs(prev=>[{id:uid(),message:msg,read:false,date:today(),type},...prev])};

  const TABS=[
    {id:'dashboard'as ITTab,label:'Dashboard',icon:''},
    {id:'tickets'as ITTab,label:'Tickets',icon:''},
    {id:'projects'as ITTab,label:'Projects',icon:''},
    {id:'digital'as ITTab,label:'Digital',icon:''},
    {id:'assets'as ITTab,label:'Assets',icon:''},
    {id:'security'as ITTab,label:'Security',icon:''},
    {id:'requests'as ITTab,label:'Requests',icon:''},
    {id:'calendar'as ITTab,label:'Calendar',icon:''},
    {id:'notifs'as ITTab,label:'Notifs'+(stats.unread?' ('+stats.unread+')':''),icon:''},
  ];

  return(<div>
    <ModuleHeader moduleId="it">
      <div style={{ display: 'flex', gap: 14 }}>
        <div style={{ borderLeft: '2px solid #4B471A30', paddingLeft: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#EA580C' }}>{stats.open}</div>
          <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Open</div>
        </div>
        <div style={{ borderLeft: '2px solid #4B471A30', paddingLeft: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#2563EB' }}>{stats.inProg}</div>
          <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>In Progress</div>
        </div>
        <div style={{ borderLeft: '2px solid #4B471A30', paddingLeft: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#1A6B4A' }}>{stats.resolved}</div>
          <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Resolved</div>
        </div>
        <div style={{ borderLeft: '2px solid #4B471A30', paddingLeft: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#005172' }}>{stats.activeProj}</div>
          <div style={{ fontSize: 11, opacity: .7, textTransform: 'uppercase', letterSpacing: '.05em' }}>Active Projects</div>
        </div>
      </div>
    </ModuleHeader>
    <div style={{display:'flex',gap:20}}>
      <nav className="module-nav">
        <div className="mn-label">IT</div>
        {TABS.map(t => (
          <div key={t.id} className={`mn-item${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
              {t.id === 'dashboard' && <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>}
              {t.id === 'tickets' && <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5" /><path d="M7 8h6M7 11h6" /></>}
              {t.id === 'projects' && <><rect x="3" y="3" width="14" height="14" rx="2" /><path d="M3 10h14M10 3v14" /></>}
              {t.id === 'digital' && <><circle cx="10" cy="10" r="7" /><path d="M10 6v4l3 2" /></>}
              {t.id === 'assets' && <><rect x="4" y="3" width="12" height="14" rx="1" /><path d="M8 10l2 2 4-4" /></>}
              {t.id === 'security' && <><path d="M10 2l6 3v4c0 4-3 8-6 9-3-1-6-5-6-9V5l6-3z" /></>}
              {t.id === 'requests' && <><path d="M3 7h5l1-2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z" /></>}
              {t.id === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              {t.id === 'notifs' && <><circle cx="10" cy="10" r="7" /><path d="M10 6v4" /><circle cx="10" cy="13" r="1" fill="currentColor" stroke="none" /></>}
            </svg>
            <span>{t.label}</span>
            {t.id === 'notifs' && stats.unread > 0 && <span className="mn-count">{stats.unread}</span>}
          </div>
        ))}
      </nav>
      <div style={{flex:1,minWidth:0}}>
    {tab==='dashboard'&&(<div style={{display:'flex',flexDirection:'column',gap:16}}>
      {/* Premium warm header */}
      <div style={{background:'linear-gradient(135deg,#4B2E15,#8B5E3C,#A67B5B)',borderRadius:16,padding:'20px 24px',color:'#fff',position:'relative',overflow:'hidden'}}>
        <div style={{position:'absolute',top:0,right:0,width:200,height:200,background:'rgba(255,255,255,0.05)',borderRadius:'50%',transform:'translate(40%,-40%)'}} />
        <div style={{position:'absolute',bottom:0,left:0,width:150,height:150,background:'rgba(255,255,255,0.04)',borderRadius:'50%',transform:'translate(-30%,30%)'}} />
        <div style={{fontSize:22,fontWeight:800,fontFamily:'Poppins,sans-serif',marginBottom:4}}>IT Operations</div>
        <div style={{fontSize:12,opacity:0.85,marginBottom:12}}>{today()} · {stats.total} total tickets · {stats.activeProj} active projects</div>
        <div style={{display:'flex',gap:8}}>
          <button onClick={()=>{setTicketForm({empName:userName,dept:'',type:'Other'as TicketType,priority:'Medium'as Priority,description:'',location:'',assignee:'IT Support',files:[],filesB:[],filesC:[]});setShowForm(p=>({...p,ticket:true}))}} style={{background:'rgba(255,255,255,0.22)',border:'1px solid rgba(255,255,255,0.25)',borderRadius:20,padding:'6px 16px',color:'#fff',fontSize:11,fontWeight:600,cursor:'pointer',backdropFilter:'blur(4px)',WebkitBackdropFilter:'blur(4px)'}}>+ New Ticket</button>
          <button onClick={()=>{setProjectForm({name:'',dept:'IT',pm:userName,budget:0,startDate:today(),endDate:'',status:'Planning'as ITProjectStatus,priority:'Medium'as Priority,desc:'',completion:0,files:[],filesB:[],filesC:[]});setShowForm(p=>({...p,project:true}))}} style={{background:'rgba(255,255,255,0.12)',border:'1px solid rgba(255,255,255,0.25)',borderRadius:20,padding:'6px 16px',color:'#fff',fontSize:11,fontWeight:600,cursor:'pointer',backdropFilter:'blur(4px)',WebkitBackdropFilter:'blur(4px)'}}>+ New Project</button>
          <button onClick={()=>setTab('tickets')} style={{background:'rgba(255,255,255,0.12)',border:'1px solid rgba(255,255,255,0.25)',borderRadius:20,padding:'6px 16px',color:'#fff',fontSize:11,fontWeight:600,cursor:'pointer',backdropFilter:'blur(4px)',WebkitBackdropFilter:'blur(4px)'}}>View Tickets</button>
          <button onClick={()=>setTab('projects')} style={{background:'rgba(255,255,255,0.12)',border:'1px solid rgba(255,255,255,0.25)',borderRadius:20,padding:'6px 16px',color:'#fff',fontSize:11,fontWeight:600,cursor:'pointer',backdropFilter:'blur(4px)',WebkitBackdropFilter:'blur(4px)'}}>View Projects</button>
        </div>
      </div>
      {/* Glass KPI cards */}
      <div className="kpi-grid">
        {[
          {cl:'k1',label:'Open Tickets',val:stats.open,icon:'<path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M11 3v5h5"/>',on:()=>setTab('tickets')},
          {cl:'k2',label:'In Progress',val:stats.inProg,icon:'<circle cx="10" cy="10" r="7"/><path d="M10 6v4"/><circle cx="10" cy="13.5" r=".7" fill="currentColor" stroke="none"/>',on:()=>setTab('tickets')},
          {cl:'k3',label:'Resolved',val:stats.resolved,icon:'<path d="M14 6l-6 6-3-3"/><circle cx="10" cy="10" r="7"/>',on:()=>setTab('tickets')},
          {cl:'k4',label:'Active Projects',val:stats.activeProj,icon:'<circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/>',on:()=>setTab('projects')},
          {cl:'k5',label:'Pending Requests',val:stats.pendingReqs,icon:'<path d="M3 7h5l1-2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z"/>',on:()=>setTab('requests')},
          {cl:'k6',label:'Failed Logins',val:stats.failedLogs,icon:'<path d="M10 2l6 3v4c0 4-3 8-6 9-3-1-6-5-6-9V5l6-3z"/><path d="M8 11l4 4M12 11l-4 4"/>',on:()=>setTab('security')},
          {cl:'k7',label:'Maintenance',val:stats.maintAssets,icon:'<rect x="4" y="3" width="12" height="14" rx="1"/><path d="M8 10l2 2 4-4"/>',on:()=>setTab('assets')},
          {cl:'k8',label:'Digital Progress',val:stats.digProg+'%',icon:'<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/>',on:()=>setTab('digital')},
        ].map(k=>(
          <div key={k.label} className={`kpi-card ${k.cl}`} onClick={k.on} style={{cursor:'pointer',background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
            <div className="kpi-top">
              <div className="kpi-icon"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" width="18" height="18" dangerouslySetInnerHTML={{__html:k.icon}} /></div>
            </div>
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value">{k.val}</div>
          </div>
        ))}
        <BudgetSummaryCard dept="IT" />
      </div>
      {/* Section: Tickets & Projects */}
      <div className="section-header" style={{marginTop:4,marginBottom:12}}>
        <div className="section-title">Tickets &amp; Projects</div>
        <div className="section-sub">Support activity and project progress</div>
      </div>
      <div className="panel-row">
        <div className="panel" style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
          <div className="panel-head"><div><div className="panel-title">Ticket Status</div><div className="panel-sub">Distribution by status</div></div><button className="btn-sm btn-ghost" onClick={()=>setTab('tickets')}>View All</button></div>
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {[
              {label:'Open',val:tickets.filter(t=>t.status==='Open').length,c:'#EA580C'},
              {label:'Assigned',val:tickets.filter(t=>t.status==='Assigned').length,c:'#005172'},
              {label:'In Progress',val:tickets.filter(t=>t.status==='In Progress').length,c:'#2563EB'},
              {label:'Pending Reply',val:tickets.filter(t=>t.status==='Pending User Reply').length,c:'#A85622'},
              {label:'Resolved',val:tickets.filter(t=>t.status==='Resolved').length,c:'#1A6B4A'},
              {label:'Closed',val:tickets.filter(t=>t.status==='Closed').length,c:'#6B7280'},
            ].map(s=>{const pct=stats.total>0?Math.round(s.val/stats.total*100):0;return(
              <div key={s.label} style={{padding:'4px 0'}}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:3}}>
                  <span style={{fontSize:10.5,fontWeight:600}}>{s.label}</span>
                  <span style={{fontSize:10.5,fontWeight:700,color:s.c}}>{s.val} ({pct}%)</span>
                </div>
                <div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}>
                  <div style={{height:'100%',width:pct+'%',background:s.c,borderRadius:2}}/>
                </div>
              </div>
            )})}
          </div>
        </div>
        <div className="panel" style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
          <div className="panel-head"><div><div className="panel-title">Active Projects</div><div className="panel-sub">{stats.activeProj} projects in progress</div></div><button className="btn-sm btn-ghost" onClick={()=>setTab('projects')}>View All</button></div>
          <div style={{display:'flex',flexDirection:'column',gap:4}}>
            {itProjects.filter(p=>p.status!=='Completed').slice(0,5).map(p=>(
              <div key={p.id} style={{padding:'5px 0'}}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:2}}>
                  <span style={{fontSize:11,fontWeight:600,flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.name}</span>
                  <span style={{fontSize:10,fontWeight:700,color:p.completion>=80?'#1A6B4A':p.completion>=40?'#005172':'#EA580C',marginLeft:8}}>{p.completion}%</span>
                </div>
                <div style={{height:3,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}>
                  <div style={{height:'100%',width:p.completion+'%',background:p.completion>=80?'#1A6B4A':p.completion>=40?'#005172':'#EA580C',borderRadius:2}}/>
                </div>
                <div style={{fontSize:9,color:'var(--text-sub)',marginTop:2}}>{badge(p.status)} · {p.pm}</div>
              </div>
            ))}
            {itProjects.filter(p=>p.status!=='Completed').length===0&&<div style={{fontSize:11,color:'var(--text-sub)',textAlign:'center',padding:12}}>No active projects</div>}
          </div>
        </div>
        <div className="panel" style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
          <div className="panel-head"><div><div className="panel-title">Pending Requests</div><div className="panel-sub">Awaiting processing</div></div><button className="btn-sm btn-ghost" onClick={()=>setTab('requests')}>View All</button></div>
          <div>
            {itRequests.slice(0,5).map(r=>(
              <div key={r.id} style={{padding:'7px 0',borderBottom:'1px solid var(--border)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:11,fontWeight:600}}>{r.empName}</div>
                  <div style={{fontSize:9.5,color:'var(--text-sub)'}}>{r.type} · {r.description.slice(0,30)}{r.description.length>30?'…':''}</div>
                </div>
                <div style={{textAlign:'right',marginLeft:8}}>
                  <div style={{fontSize:9,marginBottom:2}}>{badge(r.status)}</div>
                  <span style={{fontSize:9,color:priorityColor(r.priority),fontWeight:600}}>{r.priority}</span>
                </div>
              </div>
            ))}
            {itRequests.length===0&&<div style={{fontSize:11,color:'var(--text-sub)',textAlign:'center',padding:12}}>No requests</div>}
          </div>
        </div>
      </div>
      {/* Section: System & Digital */}
      <div className="section-header" style={{marginTop:4,marginBottom:12}}>
        <div className="section-title">System &amp; Digital</div>
        <div className="section-sub">Infrastructure health and digital transformation</div>
      </div>
      <div className="panel-row">
        <div className="panel" style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
          <div className="panel-head"><div><div className="panel-title">System Health</div><div className="panel-sub">Current infrastructure status</div></div></div>
          <div>
            {[{label:'ERP System',val:98,color:'#1A6B4A'},{label:'Email Server',val:100,color:'#1A6B4A'},{label:'Database',val:96,color:'#0D9488'},{label:'Network',val:99,color:'#1A6B4A'},{label:'File Server',val:97,color:'#0D9488'}].map(s=>(
              <div key={s.label} style={{marginBottom:10}}>
                <div style={{display:'flex',justifyContent:'space-between',fontSize:11,marginBottom:2}}>
                  <span>{s.label}</span>
                  <span style={{fontWeight:700,color:s.color}}>{s.val}%</span>
                </div>
                <div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}>
                  <div style={{height:'100%',width:s.val+'%',background:s.color,borderRadius:2}}/>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="panel" style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
          <div className="panel-head"><div><div className="panel-title">Digital Areas</div><div className="panel-sub">Transformation progress</div></div><button className="btn-sm btn-ghost" onClick={()=>setTab('digital')}>View All</button></div>
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {digital.slice(0,5).map(d=>(
              <div key={d.id} style={{padding:'4px 0'}}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:2}}>
                  <span style={{fontSize:10.5,fontWeight:600}}>{d.area}</span>
                  <div style={{display:'flex',alignItems:'center',gap:4}}>
                    {badge(d.status)}
                    <span style={{fontSize:10.5,fontWeight:700,color:d.progress>=80?'#1A6B4A':d.progress>=40?'#005172':'#EA580C'}}>{d.progress}%</span>
                  </div>
                </div>
                <div style={{height:3,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}>
                  <div style={{height:'100%',width:d.progress+'%',background:d.progress>=80?'#1A6B4A':d.progress>=40?'#005172':'#EA580C',borderRadius:2}}/>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="panel" style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
          <div className="panel-head"><div><div className="panel-title">Events &amp; Notifications</div><div className="panel-sub">Upcoming and unread</div></div></div>
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            <div style={{display:'flex',flexDirection:'column',gap:2}}>
              <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',color:'var(--text-sub)',letterSpacing:'0.04em',marginBottom:4}}>Upcoming Events</div>
              {itEvents.slice(0,3).map(e=>(
                <div key={e.id} style={{display:'flex',alignItems:'center',gap:6,padding:'3px 0'}}>
                  <div style={{width:4,height:4,borderRadius:'50%',background:{Maintenance:'#A85622',Backup:'#005172',Deadline:'#C53030',Audit:'#4B471A',Update:'#2563EB'}[e.type]||'#888',flexShrink:0}}/>
                  <div style={{fontSize:10.5,flex:1}}>{e.title}</div>
                  <span style={{fontSize:9,color:'var(--text-sub)',whiteSpace:'nowrap'}}>{e.date}</span>
                </div>
              ))}
            </div>
            <div style={{borderTop:'1px solid var(--border)',paddingTop:6,display:'flex',flexDirection:'column',gap:2}}>
              <div style={{fontSize:9,fontWeight:700,textTransform:'uppercase',color:'var(--text-sub)',letterSpacing:'0.04em',marginBottom:4}}>Notifications ({stats.unread} unread)</div>
              {itNotifs.filter(n=>!n.read).slice(0,3).map(n=>(
                <div key={n.id} style={{display:'flex',alignItems:'center',gap:6,padding:'3px 0'}}>
                  <div style={{width:4,height:4,borderRadius:'50%',background:{ticket:'#2563EB',project:'#0D9488',alert:'#EA580C',reminder:'#A85622'}[n.type]||'#888',flexShrink:0}}/>
                  <div style={{fontSize:10.5,flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{n.message}</div>
                  <span style={{fontSize:9,color:'var(--text-sub)',whiteSpace:'nowrap'}}>{n.date}</span>
                </div>
              ))}
              {itNotifs.filter(n=>!n.read).length===0&&<div style={{fontSize:10,color:'var(--text-sub)',padding:'2px 0'}}>All caught up!</div>}
            </div>
          </div>
        </div>
      </div>
      <DeptEmployees dept="IT" />
    </div>)}
    {tab==='tickets'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={filterS} onChange={e=>setFilterS(e.target.value)}><option value=''>All Status</option>{TICKET_STATUSES.map(s=><option key={s}>{s}</option>)}</select>
          <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={filterT} onChange={e=>setFilterT(e.target.value)}><option value=''>All Types</option>{TICKET_TYPES.map(t=><option key={t}>{t}</option>)}</select>
          <input className='form-input' style={{width:160,padding:'4px 8px',fontSize:11}} placeholder='Search...' value={q} onChange={e=>setQ(e.target.value)}/>
        </div>
        <button className='btn-primary' onClick={()=>{setTicketForm({empName:userName,dept:'',type:'Other'as TicketType,priority:'Medium'as Priority,description:'',location:'',assignee:'IT Support',files:[],filesB:[],filesC:[]});setShowForm(p=>({...p,ticket:true}))}}>+ New Ticket</button>
      </div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}><th style={thStyle}>ID</th><th style={thStyle}>Employee</th><th style={thStyle}>Type</th><th style={{...thStyle,textAlign:'center'}}>Priority</th><th style={{...thStyle,textAlign:'center'}}>Status</th><th style={{...thStyle,textAlign:'center'}}>Assignee</th><th style={{...thStyle,textAlign:'center'}}>Created</th><th style={{...thStyle,textAlign:'center'}}>Files</th><th style={{...thStyle,textAlign:'center'}}>Actions</th></tr></thead>
        <tbody>{tickets.filter(t=>(!filterS||t.status===filterS)&&(!filterT||t.type===filterT)&&(!q||t.empName.toLowerCase().includes(q.toLowerCase())||t.description.toLowerCase().includes(q.toLowerCase())||t.id.toLowerCase().includes(q.toLowerCase()))).map(t=>(<tr key={t.id} style={{borderBottom:'1px solid var(--border)',cursor:'pointer'}} onClick={()=>setSelTicket(selTicket===t.id?null:t.id)}>
          <td style={tdStyle}><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:10}}>{t.id}</span></td>
          <td style={tdStyle}>{t.empName}<div style={{fontSize:9,color:'var(--text-sub)'}}>{t.dept}</div></td>
          <td style={tdStyle}><span style={{background:catColor(t.type)+'18',color:catColor(t.type),padding:'2px 6px',borderRadius:6,fontSize:10,fontWeight:600}}>{t.type}</span></td>
          <td style={{...tdStyle,textAlign:'center'}}><span style={{background:priorityColor(t.priority)+'18',color:priorityColor(t.priority),padding:'2px 8px',borderRadius:8,fontSize:10,fontWeight:700}}>{t.priority}</span></td>
          <td style={{...tdStyle,textAlign:'center'}}>{badge(t.status)}</td>
          <td style={{...tdStyle,textAlign:'center',fontSize:11}}>{t.assignee}</td>
          <td style={{...tdStyle,textAlign:'center',fontSize:11}}>{t.created}</td>
          <td style={{...tdStyle,textAlign:'center',fontSize:10}}>{t.files?.length||'—'}</td>
          <td style={{...tdStyle,textAlign:'center'}}><select className='form-select' style={{padding:'2px 4px',fontSize:10,width:100}} value={t.status} onClick={e=>e.stopPropagation()} onChange={e=>{e.stopPropagation();const ns=e.target.value as TicketStatus;setTickets(prev=>prev.map(x=>x.id===t.id?{...x,status:ns,updated:today(),resolved:ns==='Resolved'||ns==='Closed'?today():x.resolved}:x));if(ns==='Resolved')addNotif('Ticket '+t.id+' resolved','ticket')}}>{TICKET_STATUSES.map(s=><option key={s}>{s}</option>)}</select></td>
        </tr>))}</tbody></table></div>
      {selTicket&&(()=>{const t=tickets.find(x=>x.id===selTicket);if(!t)return null;
        return(<div className='modal-overlay' onClick={()=>setSelTicket(null)}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:500,background:'var(--card)',borderRadius:16,padding:20}}>
          <div style={{display:'flex',justifyContent:'space-between',marginBottom:14}}><div><strong style={{fontSize:16}}>{t.type}</strong> <span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:10}}>{t.id}</span></div><button onClick={()=>setSelTicket(null)} style={{background:'none',border:'none',cursor:'pointer',fontSize:18,color:'var(--text-sub)'}}></button></div>
          <div style={{fontSize:13,marginBottom:12,padding:10,background:'var(--input-bg)',borderRadius:8}}>{t.description}</div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6,fontSize:12,marginBottom:12}}><div><strong>Employee:</strong> {t.empName} ({t.dept})</div><div><strong>Status:</strong> {badge(t.status)}</div><div><strong>Priority:</strong> <span style={{color:priorityColor(t.priority),fontWeight:700}}>{t.priority}</span></div><div><strong>Assignee:</strong> {t.assignee}</div><div><strong>Created:</strong> {t.created}</div><div><strong>Updated:</strong> {t.updated}</div>{t.location?<div style={{gridColumn:'1/-1'}}><strong>Location:</strong> {t.location}</div>:null}{t.resolved?<div style={{gridColumn:'1/-1'}}><strong>Resolved:</strong> {t.resolved}</div>:null}</div>
          <div style={{marginBottom:12}}><strong style={{fontSize:12}}>Notes</strong><textarea className='form-input' style={{width:'100%',marginTop:4,fontSize:12,minHeight:60}} value={t.notes} onChange={e=>setTickets(prev=>prev.map(x=>x.id===t.id?{...x,notes:e.target.value}:x))} placeholder='Add internal notes...'/></div>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>{TICKET_STATUSES.filter(s=>s!==t.status).map(s=>(<button key={s} className='btn-sm' style={{background:statusColor(s),color:'#fff',fontSize:10}} onClick={()=>{setTickets(prev=>prev.map(x=>x.id===t.id?{...x,status:s as TicketStatus,updated:today(),resolved:s==='Resolved'||s==='Closed'?today():x.resolved}:x));if(s==='Resolved')addNotif('Ticket '+t.id+' resolved','ticket')}}>{s==='Resolved'?'':s==='Closed'?'':'→'} {s}</button>))}</div>
        </div></div>)})()}</div>)}
    {tab==='projects'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={filterS} onChange={e=>setFilterS(e.target.value)}><option value=''>All Status</option>{ITEM_STATUSES.map(s=><option key={s}>{s}</option>)}</select>
        <button className='btn-primary' onClick={()=>{setProjectForm({name:'',dept:'IT',pm:userName,budget:0,startDate:today(),endDate:'',status:'Planning'as ITProjectStatus,priority:'Medium'as Priority,desc:'',completion:0,files:[],filesB:[],filesC:[]});setShowForm(p=>({...p,project:true}))}}>+ New Project</button>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:12}}>
        {itProjects.filter(p=>!filterS||p.status===filterS).map(p=>(<div key={p.id} className='card' style={{cursor:'pointer',borderLeft:'3px solid '+statusColor(p.status)}} onClick={()=>setSelProject(selProject===p.id?null:p.id)}>
          <div style={{display:'flex',justifyContent:'space-between',marginBottom:6}}><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:9}}>{p.id}</span><span className='badge' style={{background:priorityColor(p.priority),color:'#fff',fontSize:9}}>{p.priority}</span></div>
          <div style={{fontSize:13,fontWeight:600,marginBottom:4}}>{p.name}</div>
          <div style={{fontSize:10,color:'var(--text-sub)',marginBottom:6}}>PM: {p.pm} · {p.dept}</div>
          <div style={{marginBottom:4}}><div style={{display:'flex',justifyContent:'space-between',fontSize:10}}><span>Progress</span><span style={{fontWeight:700,color:p.completion>=80?'#1A6B4A':p.completion>=40?'#005172':'#EA580C'}}>{p.completion}%</span></div><div style={{height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:p.completion+'%',background:p.completion>=80?'#1A6B4A':p.completion>=40?'#005172':'#EA580C',borderRadius:2}}/></div></div>
          <div style={{fontSize:9,color:'var(--text-sub)'}}>{p.startDate} → {p.endDate}</div>
          {selProject===p.id&&(<div style={{marginTop:8,padding:8,background:'var(--input-bg)',borderRadius:8,fontSize:11}}><p style={{margin:'0 0 6px'}}>{p.desc}</p><div><strong>Budget:</strong> AED {num(p.budget)}</div>
            <div style={{marginTop:6,display:'flex',gap:4,flexWrap:'wrap'}}>{ITEM_STATUSES.map(s=>(<button key={s} className='btn-sm' style={{background:statusColor(s),color:'#fff',fontSize:9,padding:'2px 6px'}} onClick={()=>setItProjects(prev=>prev.map(x=>x.id===p.id?{...x,status:s as ITProjectStatus}:x))}>{s}</button>))}</div>
            <div style={{marginTop:6}}><input type='range' min={0} max={100} value={p.completion} onChange={e=>setItProjects(prev=>prev.map(x=>x.id===p.id?{...x,completion:Number(e.target.value),status:Number(e.target.value)>=100?'Completed' as ITProjectStatus:x.status}:x))} style={{width:'100%'}}/><div style={{textAlign:'center',fontSize:10,fontWeight:700}}>{p.completion}%</div></div>
          </div>)}</div>))}
      </div></div>)})
    {tab==='digital'&&(<div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(160px, 1fr))',gap:12,marginBottom:16}}>
        {[{label:'Overall Progress',val:stats.digProg+'%',icon:'',color:'#4B471A'},{label:'Areas Live',val:digital.filter(d=>d.status==='Live').length,icon:'',color:'#1A6B4A'},{label:'In Progress',val:digital.filter(d=>d.status==='In Progress').length,icon:'',color:'#005172'},{label:'Systems Converted',val:digital.reduce((s,d)=>s+d.systemsCount,0),icon:'',color:'#0D9488'}].map(k=>(<div key={k.label} style={{background:k.color+'10',borderRadius:10,padding:'12px',border:'1px solid '+k.color+'20',textAlign:'center'}}><div style={{fontSize:18}}>{k.icon}</div><div style={{fontSize:20,fontWeight:800,color:k.color}}>{k.val}</div><div style={{fontSize:9,color:'var(--text-sub)',textTransform:'uppercase'}}>{k.label}</div></div>))}
      </div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}><th style={thStyle}>Area</th><th style={{...thStyle,textAlign:'center'}}>Progress</th><th style={{...thStyle,textAlign:'center'}}>Status</th><th style={{...thStyle,textAlign:'center'}}>Systems</th><th style={{...thStyle,textAlign:'center'}}>Target</th><th style={thStyle}>Notes</th></tr></thead>
        <tbody>{digital.map(d=>(<tr key={d.id} style={{borderBottom:'1px solid var(--border)'}}><td style={tdStyle}><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:9}}>{d.area}</span></td>
          <td style={{...tdStyle,textAlign:'center'}}><div style={{display:'flex',alignItems:'center',gap:6,justifyContent:'center'}}><div style={{width:60,height:4,background:'var(--input-bg)',borderRadius:2,overflow:'hidden'}}><div style={{height:'100%',width:d.progress+'%',background:d.progress>=80?'#1A6B4A':d.progress>=40?'#005172':'#EA580C',borderRadius:2}}/></div><span style={{fontSize:11,fontWeight:700}}>{d.progress}%</span></div>
            <input type='range' min={0} max={100} value={d.progress} onChange={e=>setDigital(prev=>prev.map(x=>x.id===d.id?{...x,progress:Number(e.target.value),status:Number(e.target.value)>=100?'Live' as any:'In Progress' as any}:x))} style={{width:80,marginTop:2}}/></td>
          <td style={{...tdStyle,textAlign:'center'}}>{badge(d.status)}</td><td style={{...tdStyle,textAlign:'center',fontSize:12}}>{d.systemsCount}</td><td style={{...tdStyle,textAlign:'center',fontSize:11}}>{d.targetDate}</td><td style={{...tdStyle,fontSize:10,color:'var(--text-sub)'}}>{d.notes}</td>
        </tr>))}</tbody></table></div></div>)}
    {tab==='assets'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{display:'flex',gap:6}}><select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={filterS} onChange={e=>setFilterS(e.target.value)}><option value=''>All</option><option>Active</option><option>Maintenance</option><option>Retired</option><option>Available</option></select>
        <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={filterT} onChange={e=>setFilterT(e.target.value)}><option value=''>All Types</option>{ASSET_TYPES.map(t=><option key={t}>{t}</option>)}</select></div>
        <button className='btn-primary' onClick={()=>{setAssetForm({name:'',type:'Laptop',assignedTo:'',dept:'IT',location:'',status:'Active',purchaseDate:today(),warrantyEnd:'',qrCode:'QR-'+uid(),notes:'',description:'',files:[],filesB:[],filesC:[]});setShowForm(p=>({...p,asset:true}))}}>+ Add Asset</button></div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}><th style={thStyle}>ID</th><th style={thStyle}>Name</th><th style={thStyle}>Type</th><th style={thStyle}>Assigned To</th><th style={{...thStyle,textAlign:'center'}}>Status</th><th style={{...thStyle,textAlign:'center'}}>Files</th><th style={{...thStyle,textAlign:'center'}}>QR</th><th style={{...thStyle,textAlign:'center'}}>Warranty</th></tr></thead>
        <tbody>{itAssets.filter(a=>(!filterS||a.status===filterS)&&(!filterT||a.type===filterT)).map(a=>(<tr key={a.id} style={{borderBottom:'1px solid var(--border)'}}><td style={tdStyle}><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:9}}>{a.id}</span></td><td style={tdStyle}>{a.name}</td><td style={tdStyle}><span style={{background:statusColor(a.type)+'18',color:statusColor(a.type),padding:'2px 6px',borderRadius:6,fontSize:10}}>{a.type}</span></td><td style={tdStyle}>{a.assignedTo}</td><td style={{...tdStyle,textAlign:'center'}}>{badge(a.status)}</td><td style={{...tdStyle,textAlign:'center',fontSize:10}}>{a.files?.length||'—'}</td><td style={{...tdStyle,textAlign:'center',fontSize:10}}>{a.qrCode}</td><td style={{...tdStyle,textAlign:'center',fontSize:10}}>{a.warrantyEnd}</td></tr>))}</tbody></table></div></div>)}
    {tab==='security'&&(<div>
      <div style={{display:'flex',gap:6,marginBottom:12}}>
        <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={filterS} onChange={e=>setFilterS(e.target.value)}><option value=''>All</option><option>Success</option><option>Failed</option></select>
        <input className='form-input' style={{width:200,padding:'4px 8px',fontSize:11}} placeholder='Search user/action...' value={q} onChange={e=>setQ(e.target.value)}/>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:16}}>
        <div style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:12,padding:16,textAlign:'center'}}><div style={{fontSize:24,fontWeight:800,color:'#1A6B4A'}}>{logs.filter(l=>l.status==='Success').length}</div><div style={{fontSize:11,color:'var(--text-sub)',textTransform:'uppercase'}}>Successful Logins</div></div>
        <div style={{background:'var(--card)',border:'1px solid var(--card-border)',borderRadius:12,padding:16,textAlign:'center'}}><div style={{fontSize:24,fontWeight:800,color:'#C53030'}}>{stats.failedLogs}</div><div style={{fontSize:11,color:'var(--text-sub)',textTransform:'uppercase'}}>Failed Attempts</div></div>
      </div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}><th style={thStyle}>User</th><th style={thStyle}>Action</th><th style={{...thStyle,textAlign:'center'}}>Timestamp</th><th style={{...thStyle,textAlign:'center'}}>IP</th><th style={{...thStyle,textAlign:'center'}}>Status</th></tr></thead>
        <tbody>{logs.filter(l=>(!filterS||l.status===filterS)&&(!q||l.user.toLowerCase().includes(q.toLowerCase())||l.action.toLowerCase().includes(q.toLowerCase()))).map(l=>(<tr key={l.id} style={{borderBottom:'1px solid var(--border)',background:l.status==='Failed'?'rgba(197,48,48,0.04)':'transparent'}}><td style={tdStyle}>{l.user}</td><td style={tdStyle}>{l.action}</td><td style={{...tdStyle,textAlign:'center',fontSize:10}}>{l.timestamp}</td><td style={{...tdStyle,textAlign:'center',fontSize:10}}>{l.ip}</td><td style={{...tdStyle,textAlign:'center'}}>{badge(l.status)}</td></tr>))}</tbody></table></div></div>)}
    {tab==='requests'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div style={{display:'flex',gap:6}}>
          <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={filterS} onChange={e=>setFilterS(e.target.value)}><option value=''>All Status</option><option>Pending</option><option>Approved</option><option>In Progress</option><option>Completed</option><option>Rejected</option></select>
          <select className='form-select' style={{width:'auto',padding:'4px 8px',fontSize:11}} value={filterT} onChange={e=>setFilterT(e.target.value)}><option value=''>All Types</option><option>Software</option><option>Hardware</option><option>Access</option><option>Data</option></select></div>
        <button className='btn-primary' onClick={()=>{setRequestForm({empName:userName,type:'Software',description:'',priority:'Medium'as Priority,files:[],filesB:[],filesC:[]});setShowForm(p=>({...p,request:true}))}}>+ New Request</button></div>
      <div className='table-wrap'><table style={{width:'100%',borderCollapse:'collapse'}}>
        <thead><tr style={{background:'var(--table-head)',borderBottom:'2px solid var(--card-border)'}}><th style={thStyle}>ID</th><th style={thStyle}>Employee</th><th style={thStyle}>Type</th><th style={{...thStyle,textAlign:'center'}}>Priority</th><th style={{...thStyle,textAlign:'center'}}>Status</th><th style={{...thStyle,textAlign:'center'}}>Created</th><th style={{...thStyle,textAlign:'center'}}>Files</th><th style={{...thStyle,textAlign:'center'}}>Actions</th></tr></thead>
        <tbody>{itRequests.filter(r=>(!filterS||r.status===filterS)&&(!filterT||r.type===filterT)).map(r=>(<tr key={r.id} style={{borderBottom:'1px solid var(--border)'}}><td style={tdStyle}><span className='badge' style={{background:'#4B471A',color:'#fff',fontSize:9}}>{r.id}</span></td><td style={tdStyle}>{r.empName}</td><td style={tdStyle}><span style={{background:priorityColor(r.priority)+'18',color:priorityColor(r.priority),padding:'2px 6px',borderRadius:6,fontSize:10}}>{r.type}</span></td><td style={{...tdStyle,textAlign:'center'}}><span style={{color:priorityColor(r.priority),fontWeight:700,fontSize:11}}>{r.priority}</span></td><td style={{...tdStyle,textAlign:'center'}}>{badge(r.status)}</td><td style={{...tdStyle,textAlign:'center',fontSize:11}}>{r.created}</td><td style={{...tdStyle,textAlign:'center',fontSize:10}}>{r.files?.length||'—'}</td><td style={{...tdStyle,textAlign:'center'}}><select className='form-select' style={{padding:'2px 4px',fontSize:10,width:110}} value={r.status} onChange={e=>setItRequests(prev=>prev.map(x=>x.id===r.id?{...x,status:e.target.value as any,resolved:e.target.value==='Completed'?today():x.resolved}:x))}><option>Pending</option><option>Approved</option><option>In Progress</option><option>Completed</option><option>Rejected</option></select></td></tr>))}</tbody></table></div></div>)}
    {tab==='calendar'&&(
      <CalendarView
        moduleName="IT"
        lsKey="it_calendar"
        eventTypes={[
          { type: 'Maintenance', color: '#A85622', icon: '' },
          { type: 'Ticket Due', color: '#C53030', icon: '' },
          { type: 'Upgrade', color: '#005172', icon: '' },
          { type: 'Meeting', color: '#4B471A', icon: '' },
        ]}
      />
    )}
    {tab==='notifs'&&(<div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:12}}>
        <div className='section-label' style={{margin:0}}> Notifications</div>
        <button className='btn-sm' style={{background:'#005172',color:'#fff'}} onClick={()=>setItNotifs(prev=>prev.map(n=>({...n,read:true})))}>Mark All Read</button>
      </div>
      {itNotifs.map(n=>(<div key={n.id} style={{padding:'10px 12px',marginBottom:6,background:n.read?'var(--card)':'rgba(75,71,26,0.06)',border:'1px solid var(--card-border)',borderRadius:8,opacity:n.read?0.6:1,cursor:'pointer'}} onClick={()=>setItNotifs(prev=>prev.map(x=>x.id===n.id?{...x,read:true}:x))}>
        <div style={{fontSize:12,fontWeight:n.read?400:600}}>{n.message}</div>
        <div style={{fontSize:10,color:'var(--text-sub)',marginTop:4}}>{n.date} · {n.type}</div>
      </div>))}
      {itNotifs.length===0&&<div style={{fontSize:12,color:'var(--text-sub)',textAlign:'center',padding:40}}>No notifications.</div>}
    </div>)}
    {showForm.ticket&&(<div className='modal-overlay' onClick={()=>setShowForm(p=>({...p,ticket:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:480,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}> New Ticket</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:12}}><input className='form-input' value={ticketForm.empName} onChange={e=>setTicketForm(p=>({...p,empName:e.target.value}))} placeholder='Employee Name' style={{fontSize:12}}/><input className='form-input' value={ticketForm.dept} onChange={e=>setTicketForm(p=>({...p,dept:e.target.value}))} placeholder='Department' style={{fontSize:12}}/></div>
        <select className='form-select' style={{width:'100%',marginBottom:8,fontSize:12}} value={ticketForm.type} onChange={e=>setTicketForm(p=>({...p,type:e.target.value as TicketType}))}>{TICKET_TYPES.map(t=><option key={t}>{t}</option>)}</select>
        <div style={{display:'flex',gap:6,marginBottom:8}}>{PRIORITIES.map(p=>(<button key={p} onClick={()=>setTicketForm(pr=>({...pr,priority:p as Priority}))} style={{padding:'4px 12px',borderRadius:10,fontSize:10,border:'1px solid '+priorityColor(p),background:ticketForm.priority===p?priorityColor(p):'transparent',color:ticketForm.priority===p?'#fff':priorityColor(p),cursor:'pointer',fontWeight:600}}>{p}</button>))}</div>
        <textarea className='form-input' style={{width:'100%',marginBottom:8,fontSize:12,minHeight:70}} value={ticketForm.description} onChange={e=>setTicketForm(p=>({...p,description:e.target.value}))} placeholder='Describe the issue...'/>
        <input className='form-input' value={ticketForm.location} onChange={e=>setTicketForm(p=>({...p,location:e.target.value}))} placeholder='Location (optional)' style={{fontSize:12,width:'100%',marginBottom:12}}/>
        <FileUpload files={ticketForm.files} setFiles={(fn)=>setTicketForm(s=>({...s,files:typeof fn==='function'?fn(s.files):fn}))} color="#A85622"/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setShowForm(p=>({...p,ticket:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!ticketForm.empName.trim()||!ticketForm.description.trim())return;const newId='TKT-'+String(tickets.length+1).padStart(3,'0');setTickets(prev=>[{id:newId,...ticketForm,files:[...ticketForm.files,...ticketForm.filesB,...ticketForm.filesC],status:'Open'as TicketStatus,created:today(),updated:today(),resolved:'',notes:''},...prev]);addNotif('New ticket '+newId+' created','ticket');setShowForm(p=>({...p,ticket:false}))}}>Submit</button></div>
      </div></div>)}
    {showForm.project&&(<div className='modal-overlay' onClick={()=>setShowForm(p=>({...p,project:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:480,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}> New IT Project</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={projectForm.name} onChange={e=>setProjectForm(p=>({...p,name:e.target.value}))} placeholder='Project Name'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}><input className='form-input' value={projectForm.pm} onChange={e=>setProjectForm(p=>({...p,pm:e.target.value}))} placeholder='PM' style={{fontSize:12}}/><input className='form-input' type='number' value={projectForm.budget||''} onChange={e=>setProjectForm(p=>({...p,budget:Number(e.target.value)}))} placeholder='Budget AED' style={{fontSize:12}}/></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}><input className='form-input' type='date' value={projectForm.startDate} onChange={e=>setProjectForm(p=>({...p,startDate:e.target.value}))} style={{fontSize:12}}/><input className='form-input' type='date' value={projectForm.endDate} onChange={e=>setProjectForm(p=>({...p,endDate:e.target.value}))} style={{fontSize:12}}/></div>
        <textarea className='form-input' style={{width:'100%',marginBottom:8,fontSize:12,minHeight:60}} value={projectForm.desc} onChange={e=>setProjectForm(p=>({...p,desc:e.target.value}))} placeholder='Description'/>
        <FileUpload files={projectForm.files} setFiles={(fn)=>setProjectForm(s=>({...s,files:typeof fn==='function'?fn(s.files):fn}))} color="#A85622"/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setShowForm(p=>({...p,project:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!projectForm.name.trim())return;const newId='ITP-'+String(itProjects.length+1).padStart(3,'0');setItProjects(prev=>[{id:newId,...projectForm,files:[...projectForm.files,...projectForm.filesB,...projectForm.filesC]},...prev]);addNotif('New project '+newId+' created','project');setShowForm(p=>({...p,project:false}))}}>Create</button></div>
      </div></div>)}
    {showForm.asset&&(<div className='modal-overlay' onClick={()=>setShowForm(p=>({...p,asset:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:480,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}> New Asset</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}><input className='form-input' value={assetForm.name} onChange={e=>setAssetForm(p=>({...p,name:e.target.value}))} placeholder='Asset Name' style={{fontSize:12}}/><select className='form-select' style={{fontSize:12}} value={assetForm.type} onChange={e=>setAssetForm(p=>({...p,type:e.target.value}))}>{ASSET_TYPES.map(t=><option key={t}>{t}</option>)}</select></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}><input className='form-input' value={assetForm.assignedTo} onChange={e=>setAssetForm(p=>({...p,assignedTo:e.target.value}))} placeholder='Assigned To' style={{fontSize:12}}/><input className='form-input' value={assetForm.dept} onChange={e=>setAssetForm(p=>({...p,dept:e.target.value}))} placeholder='Dept' style={{fontSize:12}}/></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:12}}><input className='form-input' value={assetForm.location} onChange={e=>setAssetForm(p=>({...p,location:e.target.value}))} placeholder='Location' style={{fontSize:12}}/><input className='form-input' type='date' value={assetForm.warrantyEnd} onChange={e=>setAssetForm(p=>({...p,warrantyEnd:e.target.value}))} style={{fontSize:12}}/></div>
        <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={assetForm.description} onChange={e=>setAssetForm(p=>({...p,description:e.target.value}))} placeholder="Describe in detail" /></div>
        <FileUpload files={assetForm.files} setFiles={(fn)=>setAssetForm(s=>({...s,files:typeof fn==='function'?fn(s.files):fn}))} color="#A85622"/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setShowForm(p=>({...p,asset:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!assetForm.name.trim())return;const newId='ITA-'+String(itAssets.length+1).padStart(3,'0');setItAssets(prev=>[{id:newId,...assetForm,files:[...assetForm.files,...assetForm.filesB,...assetForm.filesC]},...prev]);addNotif('New asset '+newId+' registered','alert');setShowForm(p=>({...p,asset:false}))}}>Add</button></div>
      </div></div>)}
    {showForm.request&&(<div className='modal-overlay' onClick={()=>setShowForm(p=>({...p,request:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:480,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}> New Request</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={requestForm.empName} onChange={e=>setRequestForm(p=>({...p,empName:e.target.value}))} placeholder='Your Name'/>
        <select className='form-select' style={{width:'100%',marginBottom:8,fontSize:12}} value={requestForm.type} onChange={e=>setRequestForm(p=>({...p,type:e.target.value as any}))}><option>Software</option><option>Hardware</option><option>Access</option><option>Data</option></select>
        <div style={{display:'flex',gap:6,marginBottom:8}}>{PRIORITIES.map(p=>(<button key={p} onClick={()=>setRequestForm(pr=>({...pr,priority:p as Priority}))} style={{padding:'4px 12px',borderRadius:10,fontSize:10,border:'1px solid '+priorityColor(p),background:requestForm.priority===p?priorityColor(p):'transparent',color:requestForm.priority===p?'#fff':priorityColor(p),cursor:'pointer',fontWeight:600}}>{p}</button>))}</div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:70}} value={requestForm.description} onChange={e=>setRequestForm(p=>({...p,description:e.target.value}))} placeholder='Describe your request...'/>
        <FileUpload files={requestForm.files} setFiles={(fn)=>setRequestForm(s=>({...s,files:typeof fn==='function'?fn(s.files):fn}))} color="#A85622"/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setShowForm(p=>({...p,request:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!requestForm.empName.trim()||!requestForm.description.trim())return;const newId='REQ-'+String(itRequests.length+1).padStart(3,'0');setItRequests(prev=>[{id:newId,...requestForm,files:[...requestForm.files,...requestForm.filesB,...requestForm.filesC],status:'Pending'as const,created:today(),resolved:'',notes:''},...prev]);const ticketType={'Software':'Software Installation','Hardware':'Hardware Issue','Access':'System Access','Data':'Other'}[requestForm.type] as TicketType;const tktId='TKT-'+String(tickets.length+1).padStart(3,'0');setTickets(prev=>[{id:tktId,empName:requestForm.empName,dept:'IT',type:ticketType,priority:requestForm.priority,description:'[From Request '+newId+'] '+requestForm.description,location:'',status:'Open' as TicketStatus,assignee:'IT Support',created:today(),updated:today(),resolved:'',notes:''},...prev]);addNotif('New request '+newId+' submitted → ticket '+tktId+' created','ticket');setShowForm(p=>({...p,request:false}))}}>Submit</button></div>
      </div></div>)}
    {showForm.event&&(<div className='modal-overlay' onClick={()=>setShowForm(p=>({...p,event:false}))}><div className='modal' onClick={e=>e.stopPropagation()} style={{maxWidth:480,background:'var(--card)',borderRadius:16,padding:20}}>
        <div style={{fontSize:16,fontWeight:700,marginBottom:14}}> New Event</div>
        <input className='form-input' style={{width:'100%',marginBottom:8,fontSize:12}} value={eventForm.title} onChange={e=>setEventForm(p=>({...p,title:e.target.value}))} placeholder='Event Title'/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}><input className='form-input' type='date' value={eventForm.date} onChange={e=>setEventForm(p=>({...p,date:e.target.value}))} style={{fontSize:12}}/><select className='form-select' style={{fontSize:12}} value={eventForm.type} onChange={e=>setEventForm(p=>({...p,type:e.target.value as any}))}><option>Maintenance</option><option>Backup</option><option>Deadline</option><option>Audit</option><option>Update</option></select></div>
        <textarea className='form-input' style={{width:'100%',marginBottom:12,fontSize:12,minHeight:60}} value={eventForm.description} onChange={e=>setEventForm(p=>({...p,description:e.target.value}))} placeholder='Event description'/>
        <FileUpload files={eventForm.files} setFiles={(fn)=>setEventForm(s=>({...s,files:typeof fn==='function'?fn(s.files):fn}))} color="#A85622"/>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button className='btn-sm' style={{background:'#6B7280',color:'#fff'}} onClick={()=>setShowForm(p=>({...p,event:false}))}>Cancel</button>
          <button className='btn-sm' style={{background:'#4B471A',color:'#fff'}} onClick={()=>{if(!eventForm.title.trim())return;const newId='EVT-'+String(itEvents.length+1).padStart(3,'0');setItEvents(prev=>[{id:newId,...eventForm,files:[...eventForm.files,...eventForm.filesB,...eventForm.filesC]},...prev]);addNotif('New event: '+eventForm.title,'reminder');setShowForm(p=>({...p,event:false}))}}>Add Event</button></div>
      </div></div>)}
      </div>
    </div>
  </div>)
}