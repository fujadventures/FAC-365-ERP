import type { Campaign, SocialPlatform, SocialPost } from '@/types';

/* ─── Campaign Types (re-exported from marketing.ts) ─── */
export type { Campaign, SocialPlatform, SocialPost };

export const INITIAL_CAMPAIGNS: Campaign[] = [];
export const INITIAL_SOCIAL_POSTS: SocialPost[] = [];

export const SOCIAL_MEDIA: SocialPlatform[] = [
  { platform: 'Instagram', followers: 48200, engagement: 4.8, posts: 312, color: '#D9493D' },
  { platform: 'Facebook', followers: 31500, engagement: 2.1, posts: 428, color: '#3686AF' },
  { platform: 'TikTok', followers: 22800, engagement: 7.2, posts: 94, color: '#010100' },
  { platform: 'YouTube', followers: 8400, engagement: 3.5, posts: 47, color: '#E15144' },
];

/* ─── Design Request Types ─── */
export interface DesignRequest {
  id: string;
  date: string;
  department: string;
  title: string;
  designType: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  requiredDate: string;
  attachment: string;
  status: 'Pending' | 'Assigned' | 'In Progress' | 'Under Review' | 'Approved' | 'Rejected' | 'Completed';
  assignedTo: string;
  completedDate: string;
  notes: string;
  version: number;
}

export const DESIGN_TYPES = [
  'Social Media Post', 'Banner', 'Flyer', 'Brochure', 'Certificate',
  'Website Graphic', 'Advertisement', 'Event Branding', 'Rollup Banner', 'Other',
];

export const DESIGN_STATUSES: DesignRequest['status'][] = [
  'Pending', 'Assigned', 'In Progress', 'Under Review', 'Approved', 'Rejected', 'Completed',
];

/* ─── Photography Types ─── */
export interface PhotoRequest {
  id: string;
  eventName: string;
  location: string;
  dateTime: string;
  coverageType: 'Photography' | 'Videography' | 'Drone Coverage' | 'Live Streaming';
  description: string;
  staffRequired: number;
  specialInstructions: string;
  attachments: string;
  status: 'Scheduled' | 'On Site' | 'Editing' | 'Review' | 'Published' | 'Completed';
  assignedPhotographer: string;
  assignedVideographer: string;
  assignedDroneOp: string;
  assignedEditor: string;
  photosUploaded: number;
  videosUploaded: number;
  droneFootage: number;
  editedFiles: number;
  gpsLocation: string;
  tags: string;
}

export const COVERAGE_TYPES: PhotoRequest['coverageType'][] = [
  'Photography', 'Videography', 'Drone Coverage', 'Live Streaming',
];

export const PHOTO_STATUSES: PhotoRequest['status'][] = [
  'Scheduled', 'On Site', 'Editing', 'Review', 'Published', 'Completed',
];

/* ─── Event Types ─── */
export interface EventItem {
  id: string;
  name: string;
  category: string;
  description: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  googleMap: string;
  organizer: string;
  coordinator: string;
  expectedParticipants: number;
  budgetAllocation: number;
  objectives: string;
  riskAssessment: string;
  status: 'Draft' | 'Submitted' | 'Under Review' | 'Approved' | 'Rejected' | 'Completed';
  budgetSpent: number;
  revenue: number;
  actualParticipants: number;
  tasks: EventTask[];
  checklist: EventChecklist[];
  assignedTeam: string[];
  assignedEquipment: string[];
  assignedVehicles: string[];
  vendors: EventVendor[];
}

export interface EventTask {
  id: string;
  name: string;
  assignee: string;
  dueDate: string;
  status: 'Pending' | 'In Progress' | 'Completed';
}

export interface EventChecklist {
  id: string;
  item: string;
  completed: boolean;
}

export interface EventVendor {
  name: string;
  service: string;
  amount: number;
  paid: boolean;
}

export const EVENT_CATEGORIES = [
  'Adventure Event', 'Hiking Event', 'Training Program', 'Workshop',
  'Festival', 'Government Event', 'Tourism Event', 'Sports Event',
];

export const EVENT_STATUSES: EventItem['status'][] = [
  'Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected', 'Completed',
];

/* ─── Gallery Types ─── */
export interface GalleryItem {
  id: string;
  eventId: string;
  type: 'Photo' | 'Video' | 'Promotional' | 'Certificate' | 'Press Release';
  title: string;
  url: string;
  date: string;
  tags: string[];
  department: string;
  uploadedBy: string;
}

/* ─── Persistence ─── */
const LS = 'mkt_data_';

export function loadData<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const s = localStorage.getItem(LS + key);
    return s ? JSON.parse(s) : fallback;
  } catch { return fallback; }
}

export function saveData<T>(key: string, data: T) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(LS + key, JSON.stringify(data)); } catch {}
}

export const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
export const today = () => new Date().toISOString().slice(0, 10);
export const num = (n: number) => n.toLocaleString();
