import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PlatformAdapter, PublishRequest, PublishResult } from '../interfaces/platform-adapter.interface';
import { PlatformType, PlatformAccount } from '@media-platform/shared';

@Injectable()
export class ToutiaoAdapter implements PlatformAdapter {
  private readonly logger = new Logger(ToutiaoAdapter.name);
  private readonly baseUrl = 'https://mp.toutiao.com/mp/api';
  private readonly apiVersion = 'v1';

  constructor(private readonly httpService: HttpService) {}

  getPlatformType(): PlatformType {
    return PlatformType.TOUTIAO;
  }

  async publish(request: PublishRequest): Promise<PublishResult> {
    try {
      const { content, account } = request;

      // 处理图文发布
      if (content.type === 'article') {
        return await this.publishArticle(content, account);
      }

      // 处理视频发布
      if (content.type === 'video') {
        return await this.publishVideo(content, account);
      }

      throw new Error(`Unsupported content type: ${content.type}`);
    } catch (error) {
      this.logger.error('Failed to publish to Toutiao:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  private async publishArticle(content: any, account: PlatformAccount): Promise<PublishResult> {
    const accessToken = await this.getValidAccessToken(account);

    // 先上传图片
    const imageUrls = [];
    if (content.images && content.images.length > 0) {
      for (const image of content.images) {
        const uploadResult = await this.uploadMedia(image, accessToken);
        if (uploadResult.success) {
          imageUrls.push(uploadResult.url);
        }
      }
    }

    // 创建文章
    const articleData = {
      title: content.title,
      content: content.content,
      media_type: 1, // 图文
      article_type: 0, // 普通
      cover_images: imageUrls.map(url => ({ url })),
      tag: content.tags || [],
      publish_time: content.publishTime || Date.now(),
      need_comment: content.allowComments !== false,
      is_original: content.isOriginal || false,
      original_url: content.originalUrl,
    };

    const response = await firstValueFrom(
      this.httpService.post(
        `${this.baseUrl}/${this.apiVersion}/article/create`,
        articleData,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      )
    );

    const result = response.data;

    if (result.code === 0 && result.data) {
      return {
        success: true,
        postId: result.data.item_id,
        url: `https://www.toutiao.com/a${result.data.item_id}`,
        message: 'Article published successfully',
      };
    } else {
      throw new Error(result.message || 'Publish failed');
    }
  }

  private async publishVideo(content: any, account: PlatformAccount): Promise<PublishResult> {
    const accessToken = await this.getValidAccessToken(account);

    // 上传视频
    if (!content.videos || content.videos.length === 0) {
      throw new Error('Video file is required');
    }

    const uploadResult = await this.uploadMedia(content.videos[0], accessToken);
    if (!uploadResult.success) {
      throw new Error('Failed to upload video');
    }

    // 上传封面图
    let coverUrl = '';
    if (content.coverImage) {
      const coverResult = await this.uploadMedia(content.coverImage, accessToken);
      if (coverResult.success) {
        coverUrl = coverResult.url;
      }
    }

    // 创建视频
    const videoData = {
      title: content.title,
      description: content.description || content.content,
      video_url: uploadResult.url,
      cover_url: coverUrl,
      duration: content.duration || 0,
      size: content.size || 0,
      tag: content.tags || [],
      publish_time: content.publishTime || Date.now(),
      need_comment: content.allowComments !== false,
      is_original: content.isOriginal || false,
    };

    const response = await firstValueFrom(
      this.httpService.post(
        `${this.baseUrl}/${this.apiVersion}/video/create`,
        videoData,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      )
    );

    const result = response.data;

    if (result.code === 0 && result.data) {
      return {
        success: true,
        postId: result.data.item_id,
        url: `https://www.toutiao.com/a${result.data.item_id}`,
        message: 'Video published successfully',
      };
    } else {
      throw new Error(result.message || 'Publish failed');
    }
  }

  async updatePost(postId: string, content: any, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getValidAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.put(
          `${this.baseUrl}/${this.apiVersion}/item/update`,
          {
            item_id: postId,
            ...content,
          },
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        )
      );

      const result = response.data;

      if (result.code === 0) {
        return {
          success: true,
          postId,
          url: `https://www.toutiao.com/a${postId}`,
          message: 'Updated successfully',
        };
      } else {
        throw new Error(result.message || 'Update failed');
      }
    } catch (error) {
      this.logger.error('Failed to update Toutiao post:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async deletePost(postId: string, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getValidAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.delete(
          `${this.baseUrl}/${this.apiVersion}/item/delete`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
            params: {
              item_id: postId,
            },
          }
        )
      );

      const result = response.data;

      if (result.code === 0) {
        return {
          success: true,
          message: 'Deleted successfully',
        };
      } else {
        throw new Error(result.message || 'Delete failed');
      }
    } catch (error) {
      this.logger.error('Failed to delete Toutiao post:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async getPostMetrics(postId: string, account: PlatformAccount): Promise<any> {
    try {
      const accessToken = await this.getValidAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.get(
          `${this.baseUrl}/${this.apiVersion}/item/stats`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
            params: {
              item_id: postId,
            },
          }
        )
      );

      const result = response.data;

      if (result.code === 0 && result.data) {
        return result.data;
      } else {
        throw new Error(result.message || 'Get metrics failed');
      }
    } catch (error) {
      this.logger.error('Failed to get Toutiao metrics:', error);
      throw error;
    }
  }

  async validateCredentials(account: PlatformAccount): Promise<boolean> {
    try {
      const accessToken = await this.getValidAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.get(
          `${this.baseUrl}/${this.apiVersion}/user/info`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        )
      );

      return response.data.code === 0;
    } catch (error) {
      this.logger.error('Failed to validate Toutiao credentials:', error);
      return false;
    }
  }

  private async getValidAccessToken(account: PlatformAccount): Promise<string> {
    // Check if token is expired
    if (account.tokenExpiresAt && account.tokenExpiresAt < new Date()) {
      // Refresh token
      if (account.refreshToken) {
        return await this.refreshAccessToken(account);
      } else {
        throw new Error('Access token expired and no refresh token available');
      }
    }

    return account.accessToken;
  }

  private async refreshAccessToken(account: PlatformAccount): Promise<string> {
    try {
      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/${this.apiVersion}/oauth/token`, {
          grant_type: 'refresh_token',
          refresh_token: account.refreshToken,
          client_id: process.env.TOUTIAO_CLIENT_ID,
          client_secret: process.env.TOUTIAO_CLIENT_SECRET,
        })
      );

      // Update account with new tokens
      // This should be done in the platform account service
      return response.data.access_token;
    } catch (error) {
      this.logger.error('Failed to refresh Toutiao token:', error);
      throw new Error('Failed to refresh access token');
    }
  }

  private async uploadMedia(file: any, accessToken: string): Promise<{ success: boolean; url?: string; error?: string }> {
    try {
      const formData = new FormData();
      formData.append('media', file);

      const response = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/${this.apiVersion}/media/upload`,
          formData,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'multipart/form-data',
            },
          }
        )
      );

      const result = response.data;

      if (result.code === 0 && result.data) {
        return {
          success: true,
          url: result.data.url,
        };
      } else {
        return {
          success: false,
          error: result.message || 'Upload failed',
        };
      }
    } catch (error) {
      this.logger.error('Failed to upload media to Toutiao:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}