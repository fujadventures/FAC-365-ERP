import type { Employee } from '@/types';

/*
 * Bootstrap directory used before HR data reaches the server. Personal details
 * (phone, nationality, visa status) are deliberately blank here: this file is
 * in source control, and the real values live only in the HR tables.
 */

const COLORS = ['#005172','#1F6E43','#D27033','#3585AE','#A85622','#6E6934','#CF3F34','#4B471A'];

export const EMPLOYEES: Employee[] = [
  { id: 'E001', name: 'Amr Zain Al-Din', dept: 'Management', role: 'Director of Fujairah Adventures Centre', nationality: '', visa: '', status: 'Active', email: 'omar.zain@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[0], access: {} },
  { id: 'E002', name: 'Mozoun Mohammed Al-Kaabi', dept: 'Administration', role: 'Performance Office', nationality: '', visa: '', status: 'Active', email: 'mozoun.ak@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[1], access: {} },
  { id: 'E003', name: 'Shorouq Al Zeyoudi', dept: 'Strategy', role: 'Senior Administrative Specialist / Strategic Planning & Performance Unit Head', nationality: '', visa: '', status: 'Active', email: 'Shorouq@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[2], access: {} },
  { id: 'E004', name: 'Bainah Humaid Khameis Al Yammahi', dept: 'Strategy', role: 'Quality and Institutional Excellence', nationality: '', visa: '', status: 'Active', email: 'bainah@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[3], access: {} },
  { id: 'E006', name: 'Halima Khameis Al-Kaabi', dept: 'HR', role: 'Human Resources Unit Head', nationality: '', visa: '', status: 'Active', email: 'halima@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[5], access: {} },
  { id: 'E007', name: 'Aishah Al-Kindi', dept: 'Marketing', role: 'Senior Marketing and Events Executive', nationality: '', visa: '', status: 'Active', email: 'aishah.ak@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[6], access: {} },
  { id: 'E008', name: 'Ramy Osama Mohammed', dept: 'Marketing', role: 'Marketing and Events Office Director', nationality: '', visa: '', status: 'Active', email: 'ramy@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[7], access: {} },
  { id: 'E009', name: 'Halima Al-Kindi', dept: 'Finance', role: 'Financial & Administrative Resources Unit', nationality: '', visa: '', status: 'Active', email: 'h.alkendi@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[0], access: {} },
  { id: 'E011', name: 'Asma Ali Al Kaabi', dept: 'Finance', role: 'Assets Specialist', nationality: '', visa: '', status: 'Active', email: 'asma@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[2], access: {} },
  { id: 'E012', name: 'Mohammed Arshed', dept: 'IT', role: 'Senior IT Executive', nationality: '', visa: '', status: 'Active', email: 'arshed@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[3], access: {} },
  { id: 'E013', name: 'Abdulbaset Mohammed Keilani', dept: 'Events', role: 'Events and Activities Coordinator', nationality: '', visa: '', status: 'Active', email: 'a.alkeilani@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[4], access: {} },
  { id: 'E014', name: 'Mohammed Ahmed Diaa', dept: 'Designers', role: 'Senior Graphic Designer Executive', nationality: '', visa: '', status: 'Active', email: 'diaa@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[5], access: {} },
  { id: 'E015', name: 'Omar Abdulaziz Farouq', dept: 'Photographers', role: 'Photographer', nationality: '', visa: '', status: 'Active', email: 'omar.az@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[6], access: {} },
  { id: 'E016', name: 'Mohammed Abu Bakr Mohammed', dept: 'Services', role: 'Senior Permits Executive', nationality: '', visa: '', status: 'Active', email: 'm.abubaker@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[7], access: {} },
  { id: 'E017', name: 'Mustafa Ahmed Bakhsh', dept: 'Destination', role: 'Administrative Inspector', nationality: '', visa: '', status: 'Active', email: 'm.bakhsh@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[0], access: {} },
  { id: 'E018', name: 'Haitham Abdulkarim', dept: 'Training', role: 'Development Unit Head', nationality: '', visa: '', status: 'Active', email: 'hitham@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[1], access: {} },
  { id: 'E019', name: 'Abdulrahman Al Awdah', dept: 'Projects', role: 'Senior Projects Executive / Exploration Office Manager', nationality: '', visa: '', status: 'Active', email: 'abdelrahman@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[2], access: {} },
  { id: 'E020', name: 'Saif Ahmed Al-Hefeiti', dept: 'Rangers', role: 'Inspector', nationality: '', visa: '', status: 'Active', email: 's.alhefeti@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[3], access: {} },
  { id: 'E021', name: 'Mateen Ahmed Mohammed', dept: 'Rangers', role: 'Inspector', nationality: '', visa: '', status: 'Active', email: 'mateen.a@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[4], access: {} },
  { id: 'E022', name: 'Salem Hassan Abdullah Al Dhanhani', dept: 'Rangers', role: 'Inspector', nationality: '', visa: '', status: 'Active', email: 'salimaldhanhani@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[5], access: {} },
  { id: 'E023', name: 'Ali Abdullah Al Dhanhani', dept: 'Exploration', role: 'Explorer', nationality: '', visa: '', status: 'Active', email: 'aliabdulla@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[6], access: {} },
  { id: 'E024', name: 'Manei Rabie Al Sereidi', dept: 'Exploration', role: 'Explorer', nationality: '', visa: '', status: 'Active', email: 'm.alsereidi@adventures.fujairah.ae', phone: '', join: '2023-01-01', tasks: 0, perf: 0, color: COLORS[7], access: {} },
];
