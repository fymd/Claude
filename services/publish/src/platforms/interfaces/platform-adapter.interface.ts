import { PlatformType, PlatformAccount } from '@media-platform/shared';

export interface PublishRequest {
  content: any;
  account: PlatformAccount;
}

export interface PublishResult {
  success: boolean;
  postId?: string;
  url?: string;
  message?: string;
  error?: string;
  metadata?: any;
}

export interface PlatformAdapter {
  getPlatformType(): PlatformType;

  /**
   * Publish content to the platform
   */
  publish(request: PublishRequest): Promise<PublishResult>;

  /**
   * Update an existing post
   */
  updatePost(postId: string, content: any, account: PlatformAccount): Promise<PublishResult>;

  /**
   * Delete a post
   */
  deletePost(postId: string, account: PlatformAccount): Promise<PublishResult>;

  /**
   * Get post metrics/analytics
   */
  getPostMetrics(postId: string, account: PlatformAccount): Promise<any>;

  /**
   * Validate platform credentials
   */
  validateCredentials(account: PlatformAccount): Promise<boolean>;
}