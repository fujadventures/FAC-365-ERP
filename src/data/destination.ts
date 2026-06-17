import type { Trail } from '@/types';

export const TRAILS: Trail[] = [
  { id: 'TR-001', name: 'Wadi Wurayah Main Trail', type: 'Hiking', difficulty: 'Moderate', length: 8.5, elevation: 420, duration: '4-5 hrs', visitors: 2840, status: 'Active', color: '#4B471A', rating: 4.7, incidents: 2 },
  { id: 'TR-002', name: 'Jabal Al Jais Ridge', type: 'Trekking', difficulty: 'Hard', length: 14.2, elevation: 1180, duration: '7-9 hrs', visitors: 1260, status: 'Active', color: '#7A3B15', rating: 4.9, incidents: 1 },
  { id: 'TR-003', name: 'Al Bithnah MTB Circuit', type: 'Mountain Bike', difficulty: 'Intermediate', length: 22.0, elevation: 280, duration: '2-3 hrs', visitors: 980, status: 'Active', color: '#006B97', rating: 4.5, incidents: 0 },
  { id: 'TR-004', name: 'Mangrove Kayak Route', type: 'Kayaking', difficulty: 'Easy', length: 5.5, elevation: 0, duration: '2-3 hrs', visitors: 1640, status: 'Active', color: '#005172', rating: 4.8, incidents: 0 },
  { id: 'TR-005', name: 'East Coast Camping Circuit', type: 'Camping', difficulty: 'Easy', length: 3.0, elevation: 80, duration: 'Overnight', visitors: 720, status: 'Seasonal', color: '#6E6A28', rating: 4.6, incidents: 1 },
  { id: 'TR-006', name: 'Hajar Bouldering Zone', type: 'Climbing', difficulty: 'Hard', length: 1.2, elevation: 150, duration: 'Half day', visitors: 460, status: 'Active', color: '#A85622', rating: 4.4, incidents: 3 },
];
