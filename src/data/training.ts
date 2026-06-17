import type { Course } from '@/types';

export const INITIAL_COURSES: Course[] = [
  { id: 'CRS-001', name: 'Rock Climbing Fundamentals', type: 'Outdoor Skills', instructor: 'Noura Al Ketbi', duration: '2 days', capacity: 12, enrolled: 8, status: 'Active', startDate: '2025-06-20', endDate: '2025-06-21', price: 450, revenue: 3600, completion: 0, location: 'Climbing Wall' },
  { id: 'CRS-002', name: 'Wilderness First Aid', type: 'Safety', instructor: 'Safety Team', duration: '3 days', capacity: 20, enrolled: 15, status: 'Active', startDate: '2025-07-05', endDate: '2025-07-07', price: 800, revenue: 12000, completion: 0, location: 'Training Centre' },
  { id: 'CRS-003', name: 'Mountain Biking Intermediate', type: 'Sports', instructor: 'Faisal Al Bloushi', duration: '1 day', capacity: 10, enrolled: 10, status: 'Completed', startDate: '2025-05-15', endDate: '2025-05-15', price: 300, revenue: 3000, completion: 100, location: 'MTB Trail' },
  { id: 'CRS-004', name: 'Trail Guide Certification', type: 'Professional', instructor: 'Salem Al Dhanhani', duration: '5 days', capacity: 8, enrolled: 6, status: 'Active', startDate: '2025-07-14', endDate: '2025-07-18', price: 1200, revenue: 7200, completion: 0, location: 'Wadi Wurayah' },
  { id: 'CRS-005', name: 'Kayaking & Water Safety', type: 'Water Sports', instructor: 'Saeed Al Mansoori', duration: '1 day', capacity: 15, enrolled: 12, status: 'Active', startDate: '2025-06-28', endDate: '2025-06-28', price: 350, revenue: 4200, completion: 0, location: 'Water Sports Shed' },
  { id: 'CRS-006', name: 'Navigation & Orienteering', type: 'Outdoor Skills', instructor: 'Abdulrahman Al Awdah', duration: '2 days', capacity: 16, enrolled: 9, status: 'Active', startDate: '2025-08-02', endDate: '2025-08-03', price: 550, revenue: 4950, completion: 0, location: 'Hajar Mountains' },
];
