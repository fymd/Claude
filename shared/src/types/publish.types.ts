// Publishing related types

import { PlatformType } from './platform.types';

export enum PublishStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  PUBLISHED = 'published',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  RETRYING = 'retrying'
}

export enum PublishPriority {
  LOW = 0.5,
  NORMAL = 1,
  HIGH = 5,
  URGENT = 10
}

export enum ScheduleType {
  IMMEDIATE = 'immediate',
  SCHEDULED = 'scheduled',
  RECURRING = 'recurring'
}

export interface PublishTask {
  id: string;
  contentId: string;
  userId: string;
  teamId: string;
  channels: PublishChannel[];
  status: PublishStatus;
  priority: PublishPriority;
  scheduleType: ScheduleType;
  scheduledAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  errorCount: number;
  maxRetries: number;
  retryAfter?: Date;
  result?: PublishResult;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublishChannel {
  id: string;
  platformType: PlatformType;
  accountId: string;
  content: PlatformSpecificContent;
  status: PublishStatus;
  publishedUrl?: string;
  platformPostId?: string;
  errorMessage?: string;
  retryCount: number;
  publishedAt?: Date;
}

export interface PlatformSpecificContent {
  title?: string;
  content: string;
  tags?: string[];
  images?: string[];
  videos?: string[];
  location?: string;
  visibility?: 'public' | 'friends' | 'private';
  allowComments?: boolean;
  allowDownload?: boolean;
  [key: string]: any; // Platform specific fields
}

export interface PublishResult {
  successCount: number;
  failureCount: number;
  results: ChannelResult[];
  duration: number;
}

export interface ChannelResult {
  channel: PublishChannel;
  success: boolean;
  publishedUrl?: string;
  platformPostId?: string;
  error?: string;
}

export interface CreatePublishTaskData {
  contentId: string;
  channels: Omit<PublishChannel, 'id' | 'status' | 'publishedUrl' | 'platformPostId' | 'errorMessage' | 'retryCount' | 'publishedAt'>[];
  scheduleType?: ScheduleType;
  scheduledAt?: Date;
  priority?: PublishPriority;
}

export interface PublishSchedule {
  id: string;
  name: string;
  userId: string;
  teamId: string;
  cronExpression: string;
  timezone: string;
  isActive: boolean;
  channels: PublishChannel[];
  nextRunAt: Date;
  lastRunAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublishLog {
  id: string;
  taskId: string;
  channelId: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  metadata?: Record<string, any>;
  createdAt: Date;
}