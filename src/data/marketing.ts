import type { Campaign, SocialPlatform, SocialPost } from '@/types';

export const INITIAL_CAMPAIGNS: Campaign[] = [];

export const SOCIAL_MEDIA: SocialPlatform[] = [
  { platform: 'Instagram', followers: 48200, engagement: 4.8, posts: 312, color: '#E1306C' },
  { platform: 'Facebook', followers: 31500, engagement: 2.1, posts: 428, color: '#1877F2' },
  { platform: 'TikTok', followers: 22800, engagement: 7.2, posts: 94, color: '#010101' },
  { platform: 'YouTube', followers: 8400, engagement: 3.5, posts: 47, color: '#FF0000' },
];

export const INITIAL_SOCIAL_POSTS: SocialPost[] = [
  { country: 'UAE', platform: 'Instagram', count: 24, engagement: 5.2, month: 6, year: 2025 },
  { country: 'UAE', platform: 'Facebook', count: 18, engagement: 2.4, month: 6, year: 2025 },
  { country: 'Saudi Arabia', platform: 'Instagram', count: 8, engagement: 4.1, month: 6, year: 2025 },
  { country: 'Saudi Arabia', platform: 'TikTok', count: 12, engagement: 8.5, month: 6, year: 2025 },
  { country: 'UK', platform: 'Instagram', count: 6, engagement: 3.8, month: 6, year: 2025 },
  { country: 'Germany', platform: 'YouTube', count: 4, engagement: 4.2, month: 6, year: 2025 },
  { country: 'India', platform: 'Instagram', count: 10, engagement: 6.1, month: 6, year: 2025 },
];
