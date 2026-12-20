import type { Campaign, SocialPlatform, SocialPost } from '@/types';

export const INITIAL_CAMPAIGNS: Campaign[] = [];
export const INITIAL_SOCIAL_POSTS: SocialPost[] = [];

export const SOCIAL_MEDIA: SocialPlatform[] = [
  { platform: 'Instagram', followers: 48200, engagement: 4.8, posts: 312, color: '#D9493D' },
  { platform: 'Facebook', followers: 31500, engagement: 2.1, posts: 428, color: '#3686AF' },
  { platform: 'TikTok', followers: 22800, engagement: 7.2, posts: 94, color: '#010100' },
  { platform: 'YouTube', followers: 8400, engagement: 3.5, posts: 47, color: '#E15144' },
];
