// Application constants

export const APP_CONFIG = {
  NAME: 'Media Platform',
  VERSION: '1.0.0',
  DESCRIPTION: '自媒体多平台发布系统',
  API_PREFIX: '/api/v1',
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
} as const;

export const PLATFORM_CONFIG = {
  // 小红书
  XIAOHONGSHU: {
    MAX_IMAGE_SIZE: 10 * 1024 * 1024, // 10MB
    MAX_VIDEO_SIZE: 500 * 1024 * 1024, // 500MB
    SUPPORTED_IMAGE_FORMATS: ['jpg', 'jpeg', 'png', 'webp'],
    SUPPORTED_VIDEO_FORMATS: ['mp4', 'mov', 'avi'],
    MAX_IMAGES_PER_POST: 9,
    MAX_TAGS: 10,
    MAX_TITLE_LENGTH: 100,
    MAX_CONTENT_LENGTH: 1000,
  },
  // 微信公众号
  WECHAT: {
    MAX_IMAGE_SIZE: 2 * 1024 * 1024, // 2MB
    MAX_VOICE_SIZE: 5 * 1024 * 1024, // 5MB
    MAX_VIDEO_SIZE: 10 * 1024 * 1024, // 10MB
    SUPPORTED_IMAGE_FORMATS: ['jpg', 'jpeg', 'png', 'gif', 'bmp'],
    SUPPORTED_VOICE_FORMATS: ['mp3', 'wma', 'wav', 'amr'],
    SUPPORTED_VIDEO_FORMATS: ['mp4'],
    MAX_TITLE_LENGTH: 64,
  },
  // 抖音
  DOUYIN: {
    MAX_VIDEO_SIZE: 100 * 1024 * 1024, // 100MB
    SUPPORTED_VIDEO_FORMATS: ['mp4', 'mov'],
    VIDEO_DURATION: {
      MIN: 15,
      MAX: 15 * 60, // 15 minutes
    },
    RESOLUTION: {
      MIN_WIDTH: 720,
      MIN_HEIGHT: 1280,
    },
    MAX_COVER_SIZE: 2 * 1024 * 1024, // 2MB
    MAX_TITLE_LENGTH: 100,
    MAX_DESCRIPTION_LENGTH: 2000,
    MAX_TAGS: 10,
  },
  // 快手
  KUAISHOU: {
    MAX_VIDEO_SIZE: 200 * 1024 * 1024, // 200MB
    SUPPORTED_VIDEO_FORMATS: ['mp4', 'mov', 'avi'],
    VIDEO_DURATION: {
      MIN: 10,
      MAX: 57, // 57 seconds for free users
    },
    MAX_TITLE_LENGTH: 60,
    MAX_DESCRIPTION_LENGTH: 2000,
    MAX_TAGS: 10,
  },
} as const;

export const PUBLISH_CONFIG = {
  RETRY: {
    MAX_ATTEMPTS: 3,
    INITIAL_DELAY: 1000, // 1 second
    MAX_DELAY: 60000, // 1 minute
    BACKOFF_FACTOR: 2,
  },
  QUEUE: {
    CONCURRENCY: {
      MEDIA_PROCESSING: 2,
      CONTENT_PUBLISH: 5,
      DATA_SYNC: 3,
      ANALYTICS: 2,
    },
    DELAY: {
      FAILED_RETRY: 5000, // 5 seconds
      SCHEDULED_CHECK: 30000, // 30 seconds
    },
  },
  RATE_LIMIT: {
    PUBLISH_PER_MINUTE: 10,
    API_REQUESTS_PER_MINUTE: 100,
  },
} as const;

export const MEDIA_CONFIG = {
  THUMBNAIL: {
    SIZES: [
      { width: 200, height: 200, name: 'small' },
      { width: 400, height: 400, name: 'medium' },
      { width: 800, height: 600, name: 'large' },
    ],
    QUALITY: 80,
    FORMAT: 'jpeg',
  },
  VIDEO: {
    PRESET: 'medium',
    CODEC: 'libx264',
    AUDIO_CODEC: 'aac',
    AUDIO_BITRATE: '128k',
    QUALITY: {
      HIGH: { crf: 23, preset: 'medium' },
      MEDIUM: { crf: 25, preset: 'medium' },
      LOW: { crf: 28, preset: 'fast' },
    },
  },
  WATERMARK: {
    POSITION: {
      X: 10,
      Y: 10,
      TYPE: 'top-left',
    },
    OPACITY: 0.7,
    SIZE: 0.1, // 10% of image width
  },
} as const;

export const CACHE_KEYS = {
  USER_SESSION: 'user:session:',
  PLATFORM_TOKEN: 'platform:token:',
  CONTENT_CACHE: 'content:',
  ANALYTICS_CACHE: 'analytics:',
  RATE_LIMIT: 'rate-limit:',
  PUBLISH_QUEUE: 'queue:publish:',
} as const;

export const ERROR_CODES = {
  // Authentication errors
  AUTH_INVALID_CREDENTIALS: 'AUTH_001',
  AUTH_TOKEN_EXPIRED: 'AUTH_002',
  AUTH_ACCESS_DENIED: 'AUTH_003',

  // Content errors
  CONTENT_NOT_FOUND: 'CONTENT_001',
  CONTENT_INVALID_TYPE: 'CONTENT_002',
  CONTENT_TOO_LARGE: 'CONTENT_003',

  // Platform errors
  PLATFORM_NOT_SUPPORTED: 'PLATFORM_001',
  PLATFORM_API_ERROR: 'PLATFORM_002',
  PLATFORM_AUTH_FAILED: 'PLATFORM_003',
  PLATFORM_RATE_LIMIT: 'PLATFORM_004',

  // Publish errors
  PUBLISH_FAILED: 'PUBLISH_001',
  PUBLISH_INVALID_SCHEDULE: 'PUBLISH_002',
  PUBLISH_QUEUE_FULL: 'PUBLISH_003',

  // Media errors
  MEDIA_NOT_FOUND: 'MEDIA_001',
  MEDIA_PROCESSING_FAILED: 'MEDIA_002',
  MEDIA_UNSUPPORTED_FORMAT: 'MEDIA_003',

  // System errors
  SYSTEM_ERROR: 'SYSTEM_001',
  DATABASE_ERROR: 'SYSTEM_002',
  CACHE_ERROR: 'SYSTEM_003',
} as const;

export const LOG_LEVELS = {
  ERROR: 'error',
  WARN: 'warn',
  INFO: 'info',
  DEBUG: 'debug',
} as const;