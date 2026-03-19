// Content management types

export enum ContentType {
  ARTICLE = 'article',
  IMAGE = 'image',
  VIDEO = 'video',
  AUDIO = 'audio',
  MIXED = 'mixed'
}

export enum ContentStatus {
  DRAFT = 'draft',
  REVIEWING = 'reviewing',
  SCHEDULED = 'scheduled',
  PUBLISHED = 'published',
  FAILED = 'failed',
  DELETED = 'deleted'
}

export interface Content {
  id: string;
  title: string;
  description?: string;
  type: ContentType;
  status: ContentStatus;
  authorId: string;
  teamId: string;
  thumbnail?: string;
  tags: string[];
  category?: string;
  metadata: Record<string, any>;
  scheduledAt?: Date;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateContentData {
  title: string;
  description?: string;
  type: ContentType;
  authorId: string;
  teamId: string;
  tags?: string[];
  category?: string;
  metadata?: Record<string, any>;
  scheduledAt?: Date;
}

export interface UpdateContentData {
  title?: string;
  description?: string;
  status?: ContentStatus;
  thumbnail?: string;
  tags?: string[];
  category?: string;
  metadata?: Record<string, any>;
  scheduledAt?: Date;
}

export interface MediaAsset {
  id: string;
  type: string;
  url: string;
  thumbnail?: string;
  size: number;
  mimeType: string;
  metadata: Record<string, any>;
  contentId: string;
  uploadedAt: Date;
}

export interface ContentVersion {
  id: string;
  contentId: string;
  version: number;
  data: Record<string, any>;
  createdBy: string;
  createdAt: Date;
}