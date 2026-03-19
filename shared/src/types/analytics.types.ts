// Analytics and statistics types

import { PlatformType } from './platform.types';

export interface ContentStatistics {
  id: string;
  contentId: string;
  platformType: PlatformType;
  platformPostId: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves?: number;
  followers?: number;
  engagement: number;
  reach?: number;
  impressions?: number;
  clickRate?: number;
  revenue?: number;
  collectedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlatformMetrics {
  id: string;
  userId: string;
  platformType: PlatformType;
  accountId: string;
  followers: number;
  following?: number;
  posts: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  avgEngagement: number;
  growthRate: number;
  collectedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserActivity {
  id: string;
  userId: string;
  teamId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, any>;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

export interface AnalyticsQuery {
  contentIds?: string[];
  platformTypes?: PlatformType[];
  userIds?: string[];
  teamId?: string;
  dateRange: {
    start: Date;
    end: Date;
  };
  metrics: (keyof ContentStatistics)[];
  aggregation?: 'sum' | 'avg' | 'max' | 'min';
  groupBy?: ('day' | 'week' | 'month' | 'platform' | 'content');
}

export interface AnalyticsReport {
  query: AnalyticsQuery;
  data: AnalyticsDataPoint[];
  summary: AnalyticsSummary;
  generatedAt: Date;
}

export interface AnalyticsDataPoint {
  date?: string;
  platform?: PlatformType;
  contentId?: string;
  metrics: Partial<ContentStatistics>;
}

export interface AnalyticsSummary {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  avgEngagement: number;
  topPerformingContent?: {
    contentId: string;
    score: number;
  }[];
  growthRate?: number;
}

export interface TrendAnalysis {
  period: 'daily' | 'weekly' | 'monthly';
  metrics: {
    views: number[];
    likes: number[];
    comments: number[];
    shares: number[];
  };
  dates: string[];
  trends: {
    [key in keyof Omit<ContentStatistics, 'id' | 'contentId' | 'platformType' | 'platformPostId' | 'collectedAt' | 'createdAt' | 'updatedAt'>]: 'up' | 'down' | 'stable';
  };
  predictions?: {
    nextPeriod: Partial<ContentStatistics>;
    confidence: number;
  };
}