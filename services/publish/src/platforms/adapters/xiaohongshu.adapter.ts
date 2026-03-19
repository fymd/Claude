import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PlatformAdapter, PublishRequest, PublishResult } from '../interfaces/platform-adapter.interface';
import { PlatformType, PlatformAccount } from '@media-platform/shared';

@Injectable()
export class XiaohongshuAdapter implements PlatformAdapter {
  private readonly logger = new Logger(XiaohongshuAdapter.name);
  private readonly baseUrl = 'https://api.xiaohongshu.com';
  private readonly apiVersion = 'v2';

  constructor(private readonly httpService: HttpService) {}

  getPlatformType(): PlatformType {
    return PlatformType.XIAOHONGSHU;
  }

  async publish(request: PublishRequest): Promise<PublishResult> {
    try {
      const { content, account } = request;

      // Prepare data for Xiaohongshu API
      const publishData = {
        title: content.title,
        desc: content.content,
        type: this.getContentType(content),
        ati: content.tags || [],
        images: content.images || [],
        videos: content.videos || [],
      };

      // Get access token
      const accessToken = await this.getValidAccessToken(account);

      // Make API request
      const response = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/${this.apiVersion}/notes/publish`,
          publishData,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        )
      );

      const result = response.data;

      if (result.success) {
        return {
          success: true,
          postId: result.data.note_id,
          url: `https://www.xiaohongshu.com/explore/${result.data.note_id}`,
          message: 'Published to Xiaohongshu successfully',
        };
      } else {
        throw new Error(result.message || 'Publish failed');
      }
    } catch (error) {
      this.logger.error('Failed to publish to Xiaohongshu:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async updatePost(postId: string, content: any, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getValidAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.put(
          `${this.baseUrl}/${this.apiVersion}/notes/${postId}`,
          content,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        )
      );

      return {
        success: true,
        postId,
        url: `https://www.xiaohongshu.com/explore/${postId}`,
        message: 'Updated successfully',
      };
    } catch (error) {
      this.logger.error('Failed to update Xiaohongshu post:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async deletePost(postId: string, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getValidAccessToken(account);

      await firstValueFrom(
        this.httpService.delete(
          `${this.baseUrl}/${this.apiVersion}/notes/${postId}`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        )
      );

      return {
        success: true,
        message: 'Deleted successfully',
      };
    } catch (error) {
      this.logger.error('Failed to delete Xiaohongshu post:', error);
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
          `${this.baseUrl}/${this.apiVersion}/notes/${postId}/metrics`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        )
      );

      return response.data.data;
    } catch (error) {
      this.logger.error('Failed to get Xiaohongshu metrics:', error);
      throw error;
    }
  }

  async validateCredentials(account: PlatformAccount): Promise<boolean> {
    try {
      const accessToken = await this.getValidAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.get(
          `${this.baseUrl}/${this.apiVersion}/user/profile`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        )
      );

      return response.data.success;
    } catch (error) {
      this.logger.error('Failed to validate Xiaohongshu credentials:', error);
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
          client_id: process.env.XIAOHONGSHU_CLIENT_ID,
          client_secret: process.env.XIAOHONGSHU_CLIENT_SECRET,
        })
      );

      // Update account with new tokens
      // This should be done in the platform account service
      // For now, just return the new access token
      return response.data.access_token;
    } catch (error) {
      this.logger.error('Failed to refresh Xiaohongshu token:', error);
      throw new Error('Failed to refresh access token');
    }
  }

  private getContentType(content: any): string {
    if (content.videos && content.videos.length > 0) {
      return 'video';
    } else if (content.images && content.images.length > 0) {
      return 'normal';
    } else {
      return 'normal'; // Default to text
    }
  }
}