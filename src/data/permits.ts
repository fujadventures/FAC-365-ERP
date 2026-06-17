import type { Permit } from '@/types';

export const INITIAL_PERMITS: Permit[] = [
  { id: 'P-2025-0481', company: 'Desert Trek LLC', type: 'Commercial Hiking', cat: 'One Day One Permit', status: 'Active', expiry: '2025-08-15', revenue: 12500, invoice: 'INV-001', invDate: '2025-06-01' },
  { id: 'P-2025-0482', company: 'Summit Adventures', type: 'Photography Permit', cat: 'Government Entity', status: 'Active', expiry: '2025-07-28', revenue: 3200, invoice: 'INV-002', invDate: '2025-06-15' },
  { id: 'P-2025-0483', company: 'Fujairah Tourism Board', type: 'Group Events', cat: 'Government Entity', status: 'Pending', expiry: '—', revenue: 0, invoice: '', invDate: '' },
  { id: 'P-2025-0484', company: 'Al Hajar Expeditions', type: 'Commercial Hiking', cat: 'One Day One Permit', status: 'Active', expiry: '2025-12-31', revenue: 18000, invoice: 'INV-003', invDate: '2025-05-20' },
  { id: 'P-2025-0485', company: 'UAE Trail Runners', type: 'Sports Event', cat: 'One Day One Permit', status: 'Expiring', expiry: '2025-07-05', revenue: 7500, invoice: 'INV-004', invDate: '2025-06-10' },
  { id: 'P-2025-0486', company: 'Adventure Seekers Co.', type: 'MTB Trail Access', cat: 'One Day One Permit', status: 'Active', expiry: '2025-11-20', revenue: 9800, invoice: 'INV-005', invDate: '2025-06-22' },
  { id: 'P-2025-0487', company: 'Emirates Camping Club', type: 'Overnight Camping', cat: 'Government Entity', status: 'Active', expiry: '2025-09-30', revenue: 14200, invoice: 'INV-006', invDate: '2025-06-05' },
  { id: 'P-2025-0488', company: 'Fujairah Mountain Tours', type: 'Annual Guided Hikes', cat: 'Annual Permit', status: 'Active', expiry: '2026-06-01', revenue: 45000, invoice: 'INV-007', invDate: '2025-06-01' },
  { id: 'P-2025-0489', company: 'East Coast Adventures', type: 'Annual Climbing Access', cat: 'Annual Permit', status: 'Active', expiry: '2026-05-15', revenue: 32000, invoice: 'INV-008', invDate: '2025-05-15' },
  { id: 'P-2025-0490', company: 'Al Badiyah Eco Tours', type: 'Annual Camping Permit', cat: 'Annual Permit', status: 'Expiring', expiry: '2025-07-20', revenue: 28000, invoice: 'INV-009', invDate: '2025-07-10' },
];

export const PERMIT_CATS = ['One Day One Permit', 'Government Entity', 'Annual Permit', 'Special Event'];
export const PERMIT_TYPES = [
  'Commercial Hiking', 'Photography Permit', 'Group Events', 'Sports Event',
  'MTB Trail Access', 'Overnight Camping', 'Annual Guided Hikes', 'Annual Climbing Access',
  'Annual Camping Permit', 'Special Access',
];
