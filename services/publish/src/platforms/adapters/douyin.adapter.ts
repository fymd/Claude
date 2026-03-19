import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PlatformAdapter, PublishRequest, PublishResult } from '../interfaces/platform-adapter.interface';
import { PlatformType, PlatformAccount } from '@media-platform/shared';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import { Readable } from 'stream';

/**
 * 抖音API响应结构
 */
interface DouyinApiResponse<T = any> {
  data?: T;
  error_code?: number;
  description?: string;
}

/**
 * 抖音Access Token响应
 */
interface DouyinTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  scope: string;
  refresh_expires_in: number;
}

/**
 * 抖音用户信息
 */
interface DouyinUserInfo {
  open_id: string;
  union_id?: string;
  nickname: string;
  avatar: string;
  gender: number;
  country: string;
  province: string;
  city: string;
}

/**
 * 抖音视频上传初始化响应
 */
interface DouyinVideoInitResponse {
  video_id: string;
  upload_url: string;
  upload_token?: string;
  upload_urls?: Array<{ index: number; url: string }>;
}

/**
 * 抖音视频发布参数
 */
interface DouyinPublishParams {
  video_id: string;
  text?: string;
  at_users?: Array<{ user_id: string; type: number }>;
  cover_image_url?: string;
  poi_id?: string;
  poi_name?: string;
  extra: {
    create_time: number;
    share_desc?: string;
    share_title?: string;
  };
}

/**
 * 抖音视频统计数据
 */
interface DouyinVideoStats {
  item_id: string;
  statistics: {
    digg_count: number;      // 点赞数
    comment_count: number;   // 评论数
    share_count: number;     // 分享数
    play_count: number;      // 播放数
  };
}

/**
 * 抖音用户统计数据
 */
interface DouyinUserStats {
  data: {
    statistics: {
      aweme_count: number;     // 作品数
    };
    follower_count: number;     // 粉丝数
    following_count: number;    // 关注数
    favoriting_count: number;   // 获赞数
  };
}

@Injectable()
export class DouyinAdapter implements PlatformAdapter {
  private readonly logger = new Logger(DouyinAdapter.name);
  private readonly baseUrl = 'https://open.douyin.com';
  private readonly apiVersion = 'v1.5';
  private readonly chunkSize = 5 * 1024 * 1024; // 5MB chunks for large file upload

  // Access token缓存
  private accessTokenCache: Map<string, { token: string; expiresAt: number; refreshToken?: string }> = new Map();

  constructor(private httpService: HttpService) {}

  getPlatformType(): PlatformType {
    return PlatformType.DOUYIN;
  }

  /**
   * 发布视频到抖音
   */
  async publish(request: PublishRequest): Promise<PublishResult> {
    try {
      const { content, account } = request;

      this.logger.log(`Starting Douyin video publish for account: ${account.accountId}`);

      // 验证必需参数
      if (!content.videos || content.videos.length === 0) {
        throw new Error('Video content is required for Douyin');
      }

      const videoUrl = content.videos[0];
      const accessToken = await this.getAccessToken(account);

      // 上传视频文件
      this.logger.log('Uploading video to Douyin...');
      const videoId = await this.uploadVideo(videoUrl, accessToken);

      // 准备发布参数
      const publishParams: DouyinPublishParams = {
        video_id: videoId,
        text: this.formatDescription(content.description, content.tags),
        at_users: content.mentions || [],
        cover_image_url: content.cover_url,
        extra: {
          create_time: Math.floor(Date.now() / 1000),
          share_desc: content.share_desc || content.description?.substring(0, 100),
          share_title: content.share_title || content.title || '',
        },
      };

      // 发布视频
      this.logger.log('Publishing video to Douyin...');
      const publishResult = await this.publishVideo(publishParams, accessToken);

      if (publishResult.error_code === 0 && publishResult.data?.item_id) {
        this.logger.log(`Video published successfully with item_id: ${publishResult.data.item_id}`);
        return {
          success: true,
          postId: publishResult.data.item_id,
          url: `https://www.douyin.com/video/${publishResult.data.item_id}`,
          message: '视频发布成功',
          metadata: {
            video_id: videoId,
            item_id: publishResult.data.item_id,
            create_time: publishParams.extra.create_time,
          },
        };
      } else {
        throw new Error(publishResult.description || 'Video publish failed');
      }
    } catch (error) {
      this.logger.error('Failed to publish to Douyin:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 更新已发布的视频
   */
  async updatePost(postId: string, content: any, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      // 抖音不支持直接更新视频，需要删除后重新发布
      // 先删除原视频
      const deleteResult = await this.deletePost(postId, account);
      if (!deleteResult.success) {
        return deleteResult;
      }

      // 重新发布
      return await this.publish({ content, account });
    } catch (error) {
      this.logger.error('Failed to update Douyin post:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 删除视频
   */
  async deletePost(postId: string, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/${this.apiVersion}/video/delete/`,
          {
            item_id: postId,
          },
          {
            headers: {
              'access-token': accessToken,
              'Content-Type': 'application/json',
            },
          }
        )
      );

      const result = response.data as DouyinApiResponse;

      if (result.error_code === 0) {
        this.logger.log(`Successfully deleted Douyin video: ${postId}`);
        return {
          success: true,
          message: '视频删除成功',
        };
      } else {
        throw new Error(result.description || 'Delete failed');
      }
    } catch (error) {
      this.logger.error('Failed to delete Douyin post:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 获取视频统计数据
   */
  async getPostMetrics(postId: string, account: PlatformAccount): Promise<any> {
    try {
      const accessToken = await this.getAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/${this.apiVersion}/video/data/`, {
          headers: {
            'access-token': accessToken,
          },
          params: {
            item_ids: postId,
          },
        })
      );

      const result = response.data as DouyinApiResponse<DouyinVideoStats[]>;

      if (result.error_code === 0 && result.data && result.data.length > 0) {
        const stats = result.data[0].statistics;
        return {
          views: stats.play_count || 0,
          likes: stats.digg_count || 0,
          comments: stats.comment_count || 0,
          shares: stats.share_count || 0,
          engagement: this.calculateEngagement(stats.play_count, stats.digg_count, stats.share_count),
        };
      } else {
        throw new Error(result.description || 'Get metrics failed');
      }
    } catch (error) {
      this.logger.error('Failed to get Douyin metrics:', error);
      throw error;
    }
  }

  /**
   * 获取用户信息
   */
  async getUserInfo(account: PlatformAccount): Promise<DouyinUserInfo> {
    try {
      const accessToken = await this.getAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/${this.apiVersion}/user/info/`, {
          headers: {
            'access-token': accessToken,
          },
          params: {
            open_id: account.accountId,
          },
        })
      );

      const result = response.data as DouyinApiResponse<DouyinUserInfo>;

      if (result.error_code === 0 && result.data) {
        return result.data;
      } else {
        throw new Error(result.description || 'Get user info failed');
      }
    } catch (error) {
      this.logger.error('Failed to get Douyin user info:', error);
      throw error;
    }
  }

  /**
   * 获取用户统计数据
   */
  async getUserStats(account: PlatformAccount): Promise<any> {
    try {
      const accessToken = await this.getAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/${this.apiVersion}/user/data/`, {
          headers: {
            'access-token': accessToken,
          },
          params: {
            open_id: account.accountId,
          },
        })
      );

      const result = response.data as DouyinApiResponse<DouyinUserStats>;

      if (result.error_code === 0 && result.data) {
        return {
          followers: result.data.follower_count || 0,
          following: result.data.following_count || 0,
          posts: result.data.data?.statistics?.aweme_count || 0,
          totalLikes: result.data.favoriting_count || 0,
        };
      } else {
        throw new Error(result.description || 'Get user stats failed');
      }
    } catch (error) {
      this.logger.error('Failed to get Douyin user stats:', error);
      throw error;
    }
  }

  /**
   * 验证凭证
   */
  async validateCredentials(account: PlatformAccount): Promise<boolean> {
    try {
      const accessToken = await this.getAccessToken(account);

      // 测试API调用 - 获取用户信息
      await this.getUserInfo(account);

      return true;
    } catch (error) {
      this.logger.error('Failed to validate Douyin credentials:', error);
      return false;
    }
  }

  /**
   * 上传视频文件（支持大文件分段上传）
   */
  private async uploadVideo(videoUrl: string, accessToken: string): Promise<string> {
    try {
      // 读取视频文件
      let videoBuffer: Buffer;
      if (videoUrl.startsWith('http')) {
        const imageResponse = await firstValueFrom(this.httpService.get(videoUrl, { responseType: 'arraybuffer' }));
        videoBuffer = Buffer.from(imageResponse.data);
      } else {
        videoBuffer = await fs.readFile(videoUrl);
      }

      const fileSize = videoBuffer.length;

      this.logger.log(`Video size: ${(fileSize / 1024 / 1024).toFixed(2)}MB`);

      // 检查文件大小限制
      const maxSize = 100 * 1024 * 1024; // 100MB
      if (fileSize > maxSize) {
        throw new Error('Video size exceeds the 100MB limit');
      }

      // 如果文件较大，使用分段上传
      if (fileSize > this.chunkSize) {
        return await this.uploadVideoInChunks(videoBuffer, accessToken, fileSize);
      }

      // 单次上传
      return await this.uploadVideoSingle(videoBuffer, accessToken);
    } catch (error) {
      this.logger.error('Failed to upload video to Douyin:', error);
      throw error;
    }
  }

  /**
   * 单次上传视频
   */
  private async uploadVideoSingle(videoBuffer: Buffer, accessToken: string): Promise<string> {
    try {
      // 初始化上传
      const initResponse = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/${this.apiVersion}/video/upload/`,
          {
            video: {
              size: videoBuffer.length,
            },
          },
          {
            headers: {
              'access-token': accessToken,
              'Content-Type': 'application/json',
            },
          }
        )
      );

      const initResult = initResponse.data as DouyinApiResponse<DouyinVideoInitResponse>;

      if (initResult.error_code !== 0 || !initResult.data?.upload_url) {
        throw new Error(initResult.description || 'Initialize upload failed');
      }

      // 上传视频文件
      const uploadResponse = await firstValueFrom(
        this.httpService.put(initResult.data.upload_url, videoBuffer, {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': videoBuffer.length.toString(),
          },
          maxContentLength: Infinity,
          maxBodyLength: Infinity,
        })
      );

      if (uploadResponse.status !== 200) {
        throw new Error('Video upload failed');
      }

      this.logger.log('Video uploaded successfully');
      return initResult.data.video_id;
    } catch (error) {
      this.logger.error('Failed to upload video (single):', error);
      throw error;
    }
  }

  /**
   * 分段上传视频
   */
  private async uploadVideoInChunks(videoBuffer: Buffer, accessToken: string, fileSize: number): Promise<string> {
    try {
      // 计算分片数量
      const chunkCount = Math.ceil(fileSize / this.chunkSize);

      this.logger.log(`Uploading video in ${chunkCount} chunks...`);

      // 初始化分段上传
      const initResponse = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/${this.apiVersion}/video/upload/init/`,
          {
            video: {
              size: fileSize,
              chunk_size: this.chunkSize,
            },
          },
          {
            headers: {
              'access-token': accessToken,
              'Content-Type': 'application/json',
            },
          }
        )
      );

      const initResult = initResponse.data as DouyinApiResponse<DouyinVideoInitResponse>;

      if (initResult.error_code !== 0 || !initResult.data?.video_id) {
        throw new Error(initResult.description || 'Initialize chunked upload failed');
      }

      const videoId = initResult.data.video_id;

      // 逐个上传分片
      for (let i = 0; i < chunkCount; i++) {
        const start = i * this.chunkSize;
        const end = Math.min(start + this.chunkSize, fileSize);
        const chunk = videoBuffer.slice(start, end);

        this.logger.log(`Uploading chunk ${i + 1}/${chunkCount}...`);

        await this.uploadChunk(videoId, i, chunk, accessToken);
      }

      // 完成上传
      const completeResponse = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/${this.apiVersion}/video/upload/complete/`,
          {
            video_id: videoId,
          },
          {
            headers: {
              'access-token': accessToken,
              'Content-Type': 'application/json',
            },
          }
        )
      );

      const completeResult = completeResponse.data as DouyinApiResponse;

      if (completeResult.error_code !== 0) {
        throw new Error(completeResult.description || 'Complete upload failed');
      }

      this.logger.log('Video chunked upload completed successfully');
      return videoId;
    } catch (error) {
      this.logger.error('Failed to upload video in chunks:', error);
      throw error;
    }
  }

  /**
   * 上传单个分片
   */
  private async uploadChunk(videoId: string, chunkIndex: number, chunk: Buffer, accessToken: string): Promise<void> {
    try {
      const response = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/${this.apiVersion}/video/upload/part/`,
          chunk,
          {
            headers: {
              'access-token': accessToken,
              'Content-Type': 'application/octet-stream',
              'Content-Range': `bytes ${chunkIndex * this.chunkSize}-${(chunkIndex + 1) * this.chunkSize - 1}`,
            },
            params: {
              video_id,
              part_number: chunkIndex + 1,
            },
          }
        )
      );

      if (response.data.error_code !== 0) {
        throw new Error(`Chunk ${chunkIndex + 1} upload failed`);
      }
    } catch (error) {
      this.logger.error(`Failed to upload chunk ${chunkIndex + 1}:`, error);
      throw error;
    }
  }

  /**
   * 发布视频
   */
  private async publishVideo(params: DouyinPublishParams, accessToken: string): Promise<DouyinApiResponse<{ item_id: string }>> {
    try {
      const response = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/${this.apiVersion}/video/create/`,
          params,
          {
            headers: {
              'access-token': accessToken,
              'Content-Type': 'application/json',
            },
          }
        )
      );

      return response.data;
    } catch (error) {
      this.logger.error('Failed to publish video:', error);
      throw error;
    }
  }

  /**
   * 获取Access Token
   */
  private async getAccessToken(account: PlatformAccount): Promise<string> {
    const cacheKey = `${account.id}`;
    const cached = this.accessTokenCache.get(cacheKey);

    // 检查缓存是否有效（提前5分钟过期）
    if (cached && cached.expiresAt > Date.now() + 5 * 60 * 1000) {
      return cached.token;
    }

    // 如果有refresh token，尝试刷新
    if (cached && cached.refreshToken) {
      try {
        return await this.refreshAccessToken(account, cached.refreshToken);
      } catch (error) {
        this.logger.warn('Failed to refresh access token, getting new one:', error);
      }
    }

    // 从metadata获取或使用环境变量
    const clientId = account.metadata.clientId || process.env.DOUYIN_CLIENT_ID;
    const clientSecret = account.metadata.clientSecret || process.env.DOUYIN_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error('Douyin clientId or clientSecret not configured');
    }

    throw new Error('Access token expired, please re-authorize');
  }

  /**
   * 刷新Access Token
   */
  private async refreshAccessToken(account: PlatformAccount, refreshToken: string): Promise<string> {
    try {
      const clientId = account.metadata.clientId || process.env.DOUYIN_CLIENT_ID;
      const clientSecret = account.metadata.clientSecret || process.env.DOUYIN_CLIENT_SECRET;

      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/${this.apiVersion}/oauth/refresh_token/`, {
          app_key: clientId,
          app_secret: clientSecret,
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        })
      );

      const result = response.data as DouyinApiResponse<DouyinTokenResponse>;

      if (result.error_code === 0 && result.data) {
        const { access_token, expires_in, refresh_token: newRefreshToken } = result.data;

        // 更新缓存
        this.accessTokenCache.set(`${account.id}`, {
          token: access_token,
          expiresAt: Date.now() + expires_in * 1000,
          refreshToken: newRefreshToken,
        });

        this.logger.log(`Access token refreshed for account ${account.id}`);
        return access_token;
      } else {
        throw new Error(result.description || 'Refresh token failed');
      }
    } catch (error) {
      this.logger.error('Failed to refresh Douyin access token:', error);
      throw error;
    }
  }

  /**
   * 设置Access Token（用于OAuth回调后）
   */
  setAccessToken(accountId: string, accessToken: string, expiresAt: number, refreshToken?: string): void {
    this.accessTokenCache.set(accountId, {
      token: accessToken,
      expiresAt: Date.now() + expiresAt * 1000,
      refreshToken,
    });
  }

  /**
   * 格式化描述（处理标签和话题）
   */
  private formatDescription(description?: string, tags?: string[]): string {
    if (!description) return '';

    let formatted = description;

    // 添加话题标签
    if (tags && tags.length > 0) {
      const hashtags = tags.map(tag => `#${tag}`).join(' ');
      formatted = `${formatted} ${hashtags}`;
    }

    // 限制长度
    const maxLength = 2000;
    if (formatted.length > maxLength) {
      formatted = formatted.substring(0, maxLength - 3) + '...';
    }

    return formatted;
  }

  /**
   * 计算互动率
   */
  private calculateEngagement(views: number, likes: number, shares: number): number {
    if (views === 0) return 0;
    return ((likes + shares) / views) * 100;
  }
}
