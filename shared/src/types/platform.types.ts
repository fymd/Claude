// Platform integration types

export enum PlatformType {
  XIAOHONGSHU = 'xiaohongshu',
  WECHAT = 'wechat',
  DOUYIN = 'douyin',
  KUAISHOU = 'kuaishou',
  TOUTIAO = 'toutiao',
  WEIBO = 'weibo',
  BILIBILI = 'bilibili',
  ZHIHU = 'zhihu'
}

export enum AccountStatus {
  ACTIVE = 'active',
  EXPIRED = 'expired',
  REVOKED = 'revoked',
  ERROR = 'error'
}

export interface Platform {
  id: string;
  type: PlatformType;
  name: string;
  displayName: string;
  icon: string;
  supportedContentTypes: ContentType[];
  features: PlatformFeatures;
  apiVersion: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlatformFeatures {
  scheduledPublish: boolean;
  draftSupport: boolean;
  mediaUpload: boolean;
  analytics: boolean;
  webhook: boolean;
  batchPublish: boolean;
}

export interface PlatformAccount {
  id: string;
  userId: string;
  platformId: string;
  platformType: PlatformType;
  accountId: string;
  accountName: string;
  avatar?: string;
  status: AccountStatus;
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  metadata: Record<string, any>;
  lastSyncAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlatformOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
  authorizationUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
}